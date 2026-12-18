import {TYPES,inputsOf,fxSettings,clone} from './graph.js';
import {EmitterEngine} from './engine.js';
import {colorAdjustInto,lutInto} from './color-grade.js';
import {shaderInto} from './shaderfx.js';

// The beauty pass replaces 3D sources; frozen flat branches retain their graph placement.
export function stillPostPlan(layers,renderers,properties=new Map()){
  const results=[];
  for(const graph of layers.filter(g=>g.visible&&g.opacity>0)){
    const nodes=new Map(graph.nodes.map(n=>[n.id,n])),incoming=new Map(graph.edges.map(e=>[e.to+':'+e.input,e]));
    const visit=id=>{
      const n=nodes.get(id);if(!n)return null;
      if(renderers.has(id)&&!n.bypass)return {sources:new Set([id]),steps:[],tree:{kind:'trace'},flat:false};
      const type=TYPES[n.type];if(type.engine&&!n.bypass)return null;
      const inputs=inputsOf(n.type),keys=n.type==='merge'?['a','b','c','d']:inputs.image?['image']:inputs.shape?['shape']:[],
        branches=keys.map(k=>({key:k,edge:incoming.get(id+':'+k)})).filter(b=>b.edge).map(b=>({...b,result:visit(b.edge.from)})),
        children=branches.map(b=>b.result).filter(Boolean);
      if(!children.length)return null;
      if(children.length>1&&children.some(c=>c.steps.length))throw Error('For Render still, connect post effects after merging the 3D scene, not on separate object branches');
      const result={sources:new Set(children.flatMap(c=>[...c.sources])),steps:children.flatMap(c=>c.steps),tree:children[0].tree,flat:children.some(c=>c.flat)};
      if(n.bypass||n.type==='output'||inputs.shape&&!inputs.image)return result;
      if(n.type==='merge'){
        const p=properties.get(id)||n.props,first=branches.findIndex(b=>b.result),
          background=(b,i)=>!b.result&&(i<first||nodes.get(b.edge.from)?.type==='background'),
          ordered=p.mode==='source-over'?[...branches.filter(background),...branches.filter(b=>b.result),
            ...branches.filter((b,i)=>!b.result&&!background(b,i))]:branches;
        result.flat||=branches.some(b=>!b.result);
        result.tree={kind:'composite',mode:p.mode,inputs:ordered.map(b=>({
          tree:b.result?.tree||{kind:'flat',key:id+':'+b.key},alpha:p[b.key]
        }))};
        return result;
      }
      if(type.fx||['colorAdjust','lut','shader'].includes(n.type)){
        const step={id:n.id,type:n.type,props:clone(properties.get(id)||n.props)};
        result.steps.push(step);result.tree={kind:'effect',step,input:result.tree};
        return result;
      }
      throw Error(`Render still does not yet support the connected ${type.label} node`);
    };
    const output=graph.nodes.find(n=>n.type==='output'),result=output&&visit(output.id);
    results.push({...result,layer:graph,tree:result?.tree||{kind:'flat',key:graph.id},flat:!result||result.flat});
  }
  const signature=steps=>JSON.stringify(steps.map(({type,props})=>({type,props})));
  const traced=results.filter(r=>r.sources?.size),flat=results.some(r=>r.flat);
  if(traced.some(r=>signature(r.steps)!==signature(traced[0].steps)))
    throw Error('Render still needs the same post-effect stack on each 3D layer; merge the scene into one stack');
  const tree={kind:'composite',mode:'source-over',background:true,inputs:results.map(r=>({
    tree:r.tree,alpha:r.layer.opacity,blend:r.layer.blend==='source-over'?undefined:r.layer.blend
  }))},images=new Set(),collect=node=>{
    if(node.kind==='flat')images.add(node.key);
    if(node.input)collect(node.input);
    node.inputs?.forEach(i=>collect(i.tree));
  };
  collect(tree);
  return {sources:new Set(traced.flatMap(r=>[...r.sources])),
    steps:flat?[...new Map(traced.flatMap(r=>r.steps).map(s=>[s.id,s])).values()]:traced[0]?.steps||[],flat,
    tree,images};
}

export async function createStillPost(steps,{signal,time,audio,histories=new Map(),composition=null,images=new Map(),background='#000000'}){
  signal.throwIfAborted();
  if(!steps.length&&!composition)return {paint:()=>{},dispose:()=>{}};
  let engine,error,closed=false;
  const scratch=document.createElement('canvas'),ctx=scratch.getContext('2d'),trails=new Map(),composites=new Map();
  const dispose=()=>{closed=true;engine?.dispose();engine=null;trails.clear();composites.clear();images.clear();scratch.width=scratch.height=1;};
  signal.addEventListener('abort',dispose,{once:true});
  try{
    if(steps.some(s=>TYPES[s.type].fx)){
      engine=new EmitterEngine('__still-post',message=>{error=Error(message);});
      await engine.ready;signal.throwIfAborted();
      if(error||engine.status!=='ready')throw error||Error('Still post effects could not start');
    }
    const apply=(canvas,{id,type,props:p},index,historyValid)=>{
        const output=canvas.getContext('2d');
        ctx.clearRect(0,0,scratch.width,scratch.height);ctx.drawImage(canvas,0,0);
        if(type==='colorAdjust')colorAdjustInto(output,scratch,p);
        else if(type==='lut'){
          if(p.lutData&&p.amount>0)lutInto(output,scratch,p.lutData,p.amount/100);
        }else if(type==='shader'){
          const failure=shaderInto(output,scratch,p.code,{time,dt:0,frame:1,sig:audio,knobs:[p.k1,p.k2,p.k3,p.k4].map(v=>v/100),feedback:false});
          if(failure)throw failure;
        }else{
          if(error||engine.status!=='ready')throw error||Error('Still post effects stopped');
          const w=engine.w,fx=w.pfxNorm({...fxSettings(type,p),enabled:true});
          w.__agFractureDrive={bass:audio.bands?.bass??0,beat:audio.pulse??0};
          if(w._pfxLayerPipe?._fracLayers)w._pfxLayerPipe._fracLayers.delete(index);
          // Captured trails are screen-space pixels, valid only for their original view and lens.
          const history=historyValid?histories.get(id):null;
          if(history){
            if(!trails.has(index)){
              const cv=document.createElement('canvas');cv.width=scratch.width;cv.height=scratch.height;
              trails.set(index,{cv,ctx:cv.getContext('2d'),tmp:null});
            }
            const trail=trails.get(index);trail.ctx.clearRect(0,0,scratch.width,scratch.height);
            trail.cv._agSub=0; // Freeze the native trail-decay phase as well as its pixels.
            trail.ctx.drawImage(history,0,0,scratch.width,scratch.height);w._layerTrails[index]=trail;
          }else delete w._layerTrails[index];
          const result=w.applyLayerFx(index,scratch,fx);
          if(w._pfxLayerFailed)throw Error('WebGL is unavailable for still post effects');
          if(!result)throw Error(`Still ${TYPES[type].label} did not produce an image`);
          output.clearRect(0,0,canvas.width,canvas.height);output.drawImage(result,0,0,canvas.width,canvas.height);
        }
    };
    return {dispose,paint:(canvas,{historyValid=true}={})=>{
      if(closed)throw Error('Still post effects are closed');
      if(scratch.width!==canvas.width||scratch.height!==canvas.height){scratch.width=canvas.width;scratch.height=canvas.height;}
      if(!composition){steps.forEach((step,index)=>apply(canvas,step,index,historyValid));return;}
      const target=key=>{
        if(!composites.has(key))composites.set(key,document.createElement('canvas'));
        const c=composites.get(key);if(c.width!==canvas.width||c.height!==canvas.height){c.width=canvas.width;c.height=canvas.height;}
        c.getContext('2d').clearRect(0,0,c.width,c.height);return c;
      };
      let traced=false;
      const render=node=>{
        if(node.kind==='trace'){
          if(traced)return null;traced=true;return {canvas};
        }
        if(node.kind==='flat'){
          const image=images.get(node.key);if(!image)throw Error('A connected 2D branch could not be captured');
          return image;
        }
        if(node.kind==='effect'){
          const image=render(node.input);if(!image)return null;
          const c=target(node);c.getContext('2d').drawImage(image.canvas,0,0);
          apply(c,node.step,steps.findIndex(s=>s.id===node.step.id),historyValid);return {canvas:c,blend:image.blend};
        }
        const c=target(node),x=c.getContext('2d'),items=node.inputs.filter(i=>i.alpha>0).map(input=>({...input,image:render(input.tree)})).filter(i=>i.image);
        if(node.background){x.fillStyle=background;x.fillRect(0,0,c.width,c.height);}
        for(const [i,item] of items.entries()){
          x.globalAlpha=item.alpha;x.globalCompositeOperation=item.blend||(i?item.image.blend||node.mode:'source-over');
          x.drawImage(item.image.canvas,0,0,c.width,c.height);
        }
        x.globalAlpha=1;x.globalCompositeOperation='source-over';return items.length?{canvas:c}:null;
      };
      const result=render(composition),output=canvas.getContext('2d');
      if(!result)throw Error('The still composition produced no image');
      output.clearRect(0,0,canvas.width,canvas.height);output.drawImage(result.canvas,0,0);
    }};
  }catch(failure){dispose();throw failure;}
}

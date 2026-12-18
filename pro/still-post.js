import {TYPES,inputsOf,fxSettings,clone} from './graph.js';
import {EmitterEngine} from './engine.js';
import {colorAdjustInto,lutInto} from './color-grade.js';
import {shaderInto} from './shaderfx.js';

// A beauty pass contains the whole 3D scene, so only effects after its scene merge
// can be applied without accidentally affecting another object's branch.
export function stillPostPlan(layers,renderers,properties=new Map()){
  const results=[];
  for(const graph of layers.filter(g=>g.visible&&g.opacity>0)){
    const nodes=new Map(graph.nodes.map(n=>[n.id,n])),incoming=new Map(graph.edges.map(e=>[e.to+':'+e.input,e]));
    const visit=id=>{
      const n=nodes.get(id);if(!n)return null;
      if(renderers.has(id)&&!n.bypass)return {sources:new Set([id]),steps:[]};
      const type=TYPES[n.type];if(type.engine&&!n.bypass)return null;
      const inputs=inputsOf(n.type),keys=n.type==='merge'?['a','b','c','d']:inputs.image?['image']:inputs.shape?['shape']:[],
        children=keys.map(k=>incoming.get(id+':'+k)).filter(Boolean).map(e=>visit(e.from)).filter(Boolean);
      if(!children.length)return null;
      if(children.length>1&&children.some(c=>c.steps.length))throw Error('For Render still, connect post effects after merging the 3D scene, not on separate object branches');
      const result={sources:new Set(children.flatMap(c=>[...c.sources])),steps:children.flatMap(c=>c.steps)};
      if(n.bypass||n.type==='output'||n.type==='merge'||inputs.shape&&!inputs.image)return result;
      if(type.fx||['colorAdjust','lut','shader'].includes(n.type)){
        result.steps.push({id:n.id,type:n.type,props:clone(properties.get(id)||n.props)});
        return result;
      }
      throw Error(`Render still does not yet support the connected ${type.label} node`);
    };
    const output=graph.nodes.find(n=>n.type==='output'),result=output&&visit(output.id);
    if(result)results.push(result);
  }
  const signature=steps=>JSON.stringify(steps.map(({type,props})=>({type,props})));
  if(results.some(r=>signature(r.steps)!==signature(results[0].steps)))
    throw Error('Render still needs the same post-effect stack on each 3D layer; merge the scene into one stack');
  return {sources:new Set(results.flatMap(r=>[...r.sources])),steps:results[0]?.steps||[]};
}

export async function createStillPost(steps,{signal,time,audio,histories=new Map()}){
  signal.throwIfAborted();
  if(!steps.length)return {paint:()=>{},dispose:()=>{}};
  let engine,error,closed=false;
  const scratch=document.createElement('canvas'),ctx=scratch.getContext('2d'),trails=new Map();
  const dispose=()=>{closed=true;engine?.dispose();engine=null;trails.clear();scratch.width=scratch.height=1;};
  signal.addEventListener('abort',dispose,{once:true});
  try{
    if(steps.some(s=>TYPES[s.type].fx)){
      engine=new EmitterEngine('__still-post',message=>{error=Error(message);});
      await engine.ready;signal.throwIfAborted();
      if(error||engine.status!=='ready')throw error||Error('Still post effects could not start');
    }
    return {dispose,paint:(canvas,{historyValid=true}={})=>{
      if(closed)throw Error('Still post effects are closed');
      if(scratch.width!==canvas.width||scratch.height!==canvas.height){scratch.width=canvas.width;scratch.height=canvas.height;}
      const output=canvas.getContext('2d');
      steps.forEach(({id,type,props:p},index)=>{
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
      });
    }};
  }catch(failure){dispose();throw failure;}
}

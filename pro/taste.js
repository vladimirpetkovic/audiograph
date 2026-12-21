import {SCENES} from './scenes.js';
import {rng,BLOCKED_MODES,visualFamily} from './autopilot.js';
import {TYPES} from './graph.js';
import {SCENES as RECIPES} from './pilot.js';

const RETIRED=new Set(['Globe','HUD','Fractal']);
const copy=x=>structuredClone(x),clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const family=visualFamily;
// Read the hand-authored graphs, not their assets or renderer-specific saved code.
export const REFERENCES=SCENES.filter(([name])=>!RETIRED.has(name)).flatMap(([name,layers])=>layers.flatMap(g=>
  g.nodes.filter(n=>['waveform2d','waveform3d','gpuParticles','cloner'].includes(n.type)&&!BLOCKED_MODES.includes(n.props.mode)).map(n=>({
    name,mode:n.type==='cloner'?'simcloner':n.props.mode,family:family(n.type==='cloner'?'simcloner':n.props.mode),stroke:Object.fromEntries(
      ['lineShape','styleSize','outline','outlineStyle','outlineOpacity','outlineWeight','density','height','thick'].filter(k=>n.props[k]!==undefined).map(k=>[k,n.props[k]])),
    colors:g.nodes.find(n=>n.type==='palette')?.props.stops?.map(s=>s.c),
    features:[...new Set(g.nodes.map(n=>n.type))].filter(t=>!['audioIn','output','palette','waveform2d','waveform3d','gpuParticles','spin','spectrum'].includes(t))
  }))));

export function featureCatalog(type){
  if(type&&!TYPES[type])throw Error('Unknown Audiograph feature: '+type);
  return {blocked:BLOCKED_MODES.slice(),rules:['One hero visual; automatic mathematical visuals stay solo',
    'Different families for supporting layers; one signature effect; smoothed audio drives',
    'Commit novelty history only for selected candidates; preserve explicit user intent'],
    nodes:Object.entries(TYPES).filter(([id])=>!type||id===type).map(([id,t])=>({id,label:t.label,description:t.description,
      inputs:t.inputs,outputs:t.outputs,parameters:Object.fromEntries(Object.entries(t.props||{}).map(([key,p])=>[key,{
        kind:p.kind,label:p.label,default:copy(p.value),...(p.kind==='number'?{min:p.min,max:p.max,step:p.step}:{}),...(p.choices?{choices:copy(p.choices)}:{})}]))})),
    recipes:copy(RECIPES),references:copy(REFERENCES)};
}

export function directLayer(l,{seed,role=0,explicit=false}={}){
  const r=rng(seed),refs=REFERENCES.filter(x=>x.mode===l.layout);
  const pool=refs.length?refs:REFERENCES.filter(x=>x.family===family(l.layout));
  const ref=pool[Math.floor(r()*pool.length)],p=l.params;
  if(ref&&!explicit&&role===0&&r()<.7){
    const s=ref.stroke;
    const keys={lineShape:'_lineShape',styleSize:'_styleSize',outline:'_showOutline',outlineStyle:'_outlineStyle',
      outlineOpacity:'_outlineOpacity',outlineWeight:'_outlineWeight'};
    for(const [k,to] of Object.entries(keys))if(s[k]!==undefined)p[to]=s[k];
    if(s.thick!==undefined)p._thick=+clamp(s.thick*(.85+r()*.3),1,12).toFixed(2);
    if(s.density!==undefined)p._lines=Math.round(clamp(s.density*(.85+r()*.3),120,650));
  }
  if(role){l.opacity=role===1?38:24;l.spin*=.55;
    p._height=Math.min(p._height,65);p._thick=Math.min(p._thick,3);p._lines=Math.min(p._lines,240);}
  const solid=family(l.layout)==='solid';
  if(solid&&!explicit){p._height=Math.min(p._height,90);p._thick=Math.min(p._thick,2.25);p._lines=Math.min(p._lines,320);}
  if(!solid&&!explicit&&!/sim/.test(l.layout)){
    p._height=Math.min(p._height,role?55:90);p._amplify=Math.min(p._amplify,1.05);
    p._thick=Math.min(p._thick,role?2.5:4);p._styleSize=Math.min(p._styleSize||100,120);p._lines=Math.min(p._lines,380);
    p._outlineWeight=Math.min(p._outlineWeight||1.5,2.5);
    if(/^(circle|concentric|spiral|phyllotaxis|sacred)$/.test(l.layout))p._zoom=Math.min(p._zoom,125);
  }
  if(family(l.layout)==='math'&&!explicit)Object.assign(p,{_lineShape:'straight',_showOutline:true,_outlineStyle:'connected',
    _outlineWeight:1.5,_outlineOpacity:55,_thick:1.5,_height:Math.min(p._height,45),_lines:Math.min(p._lines,260)});
  const fx=p._postFx;if(fx){
    fx.pfxBloom=Math.min(fx.pfxBloom||0,role?8:solid?12:20);fx.pfxEdgeGlow=Math.min(fx.pfxEdgeGlow||0,role?3:solid?5:8);
    if(role){fx.pfxKaleido=0;fx.pfxFracture=false;fx.pfxFeedback=0;fx.pfxTrails=Math.min(fx.pfxTrails||0,12);}
  }
  l.taste={reference:ref?.name||null,features:ref?.features||[],seed};
  return l;
}

export function canonicalGraph(g,prefix){
  const ids=new Map(g.nodes.map((n,i)=>[n.id,n.id.startsWith('ap-')?n.id:`${prefix}-n${i}`]));
  for(const n of g.nodes)n.id=ids.get(n.id);
  for(const e of g.edges){e.from=ids.get(e.from);e.to=ids.get(e.to);}
  return g;
}
export function slotGraph(graph,k){
  const g=copy(graph),rename=id=>id.replace(/^ap-([Larpyso])\d/,`ap-$1${k}`);
  g.id=rename(g.id);for(const n of g.nodes)n.id=rename(n.id);
  for(const e of g.edges){e.from=rename(e.from);e.to=rename(e.to);}
  return g;
}

export function measure(data,width,height,background='#000000'){
  const bg=[1,3,5].map(i=>parseInt(background.slice(i,i+2),16)||0),N=width*height;
  const luma=new Float32Array(N),strength=new Float32Array(N);let sum=0,sq=0,lit=0,white=0,edge=0,edges=0,gradient=0,cx=0,cy=0,peak=0,power=0,px=0,py=0;
  for(let i=0;i<N;i++){
    const j=i*4,R=data[j],G=data[j+1],B=data[j+2],v=.2126*R+.7152*G+.0722*B;luma[i]=v;sum+=v;sq+=v*v;
    const d=Math.max(Math.abs(R-bg[0]),Math.abs(G-bg[1]),Math.abs(B-bg[2]));strength[i]=d;peak=Math.max(peak,d);
    const weight=d*d;power+=weight;px+=(i%width)*weight;py+=Math.floor(i/width)*weight;
    const fg=d>18;
    if(fg){lit++;cx+=i%width;cy+=Math.floor(i/width);}
    if(R>245&&G>245&&B>245)white++;
    const x=i%width,y=Math.floor(i/width);
    if(x<width*.025||x>=width*.975||y<height*.025||y>=height*.975){edges++;if(fg)edge++;}
    if(x)gradient+=Math.abs(v-luma[i-1]);if(y)gradient+=Math.abs(v-luma[i-width]);
  }
  let minX=width,minY=height,maxX=-1,maxY=-1,strong=0,clipped=0,core=0;
  const mx=power?px/power:width/2,my=power?py/power:height/2;
  for(let i=0;i<N;i++){
    const x=i%width,y=Math.floor(i/width),d=strength[i];
    if(Math.hypot(x-mx,y-my)<height*.12)core+=d*d;
    if(d<=Math.max(18,peak*.2))continue;
    strong++;minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
    const j=i*4;if([data[j],data[j+1],data[j+2]].filter(v=>v>240).length>=2)clipped++;
  }
  const bw=Math.max(0,maxX-minX+1),bh=Math.max(0,maxY-minY+1);
  const mean=sum/N,contrast=Math.sqrt(Math.max(0,sq/N-mean*mean)),occupancy=lit/N;
  return {mean,contrast,occupancy,white:white/N,edge:edge/edges,detail:gradient/(N*2*255),
    center:lit?Math.hypot(cx/lit/width-.5,cy/lit/height-.5):1,
    extent:Math.max(bw,bh)/height,fill:bw*bh?strong/(bw*bh):0,hotspot:power?core/power:0,clipped:strong?clipped/strong:0};
}

export function assess(samples,{prompt='',background='#000000'}={}){
  if(!samples.length)throw Error('No audition frames were rendered');
  const sparse=/minimal|sparse|quiet|delicate|fine|thin|stars/i.test(prompt),bright=/white|bright|light|snow|silver/i.test(prompt)||background!=='#000000';
  const small=/\b(tiny|small|distant|miniature)\b/i.test(prompt);
  const reasons=[];
  if(samples.every(s=>s.occupancy<(sparse?.0015:.006)||s.contrast<1.3))reasons.push('empty');
  if(!bright&&samples.some(s=>s.white>.38||s.mean>205))reasons.push('clipped');
  if(samples.every(s=>s.detail>.22)&&! /noise|glitch|chaos|busy/i.test(prompt))reasons.push('overloaded');
  if(!small&&samples.filter(s=>s.extent<.4).length>=Math.ceil(samples.length*2/3))reasons.push('undersized');
  if(!bright&&samples.some(s=>s.hotspot>.72&&s.extent<.6&&s.fill>.5&&s.clipped>.2))reasons.push('glowing-blob');
  const scores=samples.map(s=>clamp(s.contrast/45,0,1)*20+clamp(s.occupancy/(sparse?.04:.16),0,1)*20+
    clamp(s.extent/(small?.3:.8),0,1)*25+(1-clamp(Math.max(s.white,s.clipped*.35)/(bright?1:.22),0,1))*15+
    (1-clamp(s.detail/.18,0,1))*10+(1-clamp(s.center/.55,0,1))*10-(s.edge>.8&&s.occupancy<.25?12:0));
  const score=scores.reduce((a,b)=>a+b,0)/scores.length-Math.max(0,Math.max(...scores)-Math.min(...scores)-25)*.2;
  return {accepted:!reasons.length,score:+score.toFixed(2),reasons,samples};
}

export class Auditioner{
  constructor(){this.frame=null;this.loading=null;this.serial=0;}
  async ready(){
    if(this.frame?.contentWindow?.__agAudition)return this.frame.contentWindow.__agAudition;
    if(this.loading)return this.loading;
    const f=document.createElement('iframe');f.title='Audiograph offscreen audition';f.setAttribute('aria-hidden','true');
    f.setAttribute('allow',"camera 'none'; microphone 'none'; display-capture 'none'");
    f.style.cssText='position:fixed;left:-10000px;top:0;width:960px;height:640px;pointer-events:none;';
    this.frame=f;
    const loading=new Promise((resolve,reject)=>{
      const start=performance.now(),timer=setInterval(()=>{
        if(this.frame!==f){clearInterval(timer);reject(new DOMException('Audition cancelled','AbortError'));}
        else if(f.contentWindow?.__agAudition){clearInterval(timer);resolve(f.contentWindow.__agAudition);}
        else if(performance.now()-start>25000){clearInterval(timer);reject(Error('Audition renderer did not start'));}
      },50);
      f.onerror=()=>{clearInterval(timer);reject(Error('Audition renderer failed to load'));};
    }).finally(()=>{if(this.loading===loading)this.loading=null;});
    this.loading=loading;
    f.src=new URL('./?audition&notour',location.href).href;document.body.append(f);
    return this.loading;
  }
  async select(candidates,options,valid){
    const serial=++this.serial,worker=await this.ready(),receipts=[],accepted=[],rendered=[];let best=null;
    for(const c of candidates){
      if(serial!==this.serial||!valid())throw new DOMException('Audition cancelled','AbortError');
      let samples,timer,active=true;
      try{samples=await Promise.race([
        worker.render(copy(c.project),copy(options.audio),()=>active&&serial===this.serial&&valid(),
          ms=>new Promise(resolve=>setTimeout(resolve,Math.max(24,ms))),c.fit3d,!!options.capturePreview),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(new DOMException(
          `Candidate ${c.seed} exceeded the audition budget (${JSON.stringify(worker.status())})`,'TimeoutError')),20000);})
      ]);}
      catch(error){
        if(error.name==='AbortError'||error.name==='TimeoutError')throw error;
        console.warn('Autopilot rejected a rendering error',error);
        receipts.push({seed:c.seed,accepted:false,score:0,reasons:['render-error'],error:error.message,samples:[]});continue;
      }finally{active=false;clearTimeout(timer);}
      if(serial!==this.serial||!valid())throw new DOMException('Audition cancelled','AbortError');
      if(!Array.isArray(samples)){if(samples.camera)c.project.settings.camera=copy(samples.camera);if(samples.preview)c.preview=samples.preview;samples=samples.samples;}
      const quality=assess(samples,options);
      const mode=c.st?.roles[0]?.layer.layout,hist=options.recent||[];
      const penalty=mode?(hist.slice(-4).includes(mode)?18:hist.slice(-2).some(m=>visualFamily(m)===visualFamily(mode))?8:0):0;
      quality.visualScore=quality.score;quality.score=+(quality.score-penalty).toFixed(2);quality.noveltyPenalty=penalty;
      receipts.push({seed:c.seed,...quality});
      const candidate={...c,quality};rendered.push(candidate);
      if(quality.accepted){accepted.push(candidate);if(!best||quality.score>best.quality.score)best=candidate;}
    }
    if(!best&&receipts.every(r=>r.error))throw Error(receipts.map(r=>r.error).join('; '));
    return {best,receipts,accepted,rendered};
  }
  dispose(){this.serial++;this.frame?.contentWindow?.__agAudition?.dispose();this.frame?.remove();this.frame=null;this.loading=null;}
}

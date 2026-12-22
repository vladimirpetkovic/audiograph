import {node,TYPES} from './graph.js';
import {rng,hsl2hex} from './autopilot.js';
import {VOCAB} from './curator.js';

export const NATIVE_FAMILIES=['architecture','ribbons','constellation','sculpture','surface','currents','interference','fluid'];
const AFFINITY={
  architecture:['cloner','fieldEffector','soundEffector'],
  ribbons:['cloner','twist','wave','material'],
  constellation:['cloner','links','randomEffector'],
  sculpture:['waveform3d','material','wave','twist'],
  surface:['gpuParticles','waveform3d','flowField'],
  currents:['attractor','trails','feedback'],
  interference:['waveform2d','symmetry','ripple'],
  fluid:['gpuParticles','vorticity','swirl']
};
const NAMES={architecture:'Resonant architecture',ribbons:'Braided ribs',constellation:'Connected matter',
  sculpture:'Elastic sculpture',surface:'Surface currents',currents:'Chaotic filaments',
  interference:'Interference engraving',fluid:'Chromatic advection'};

export function composeNative({seed,energy=60,language={},history=[],family,webgpu=true,role=0}){
  if(!Number.isSafeInteger(seed))throw Error('Native composition requires an integer seed');
  if(family!==undefined&&!NATIVE_FAMILIES.includes(family))throw Error('Unknown native composition family');
  const r=rng(seed+Math.imul(role,0x9e3779b1)),pick=a=>a[Math.floor(r()*a.length)],range=(a,b)=>a+(b-a)*r(),int=(a,b)=>Math.round(range(a,b));
  const e=Math.max(0,Math.min(1,energy/100)),features=language.features||{};
  const choose=(items,weight)=>{
    const weights=items.map(weight);let n=r()*weights.reduce((a,b)=>a+b,0),i=0;
    while(i<items.length-1&&(n-=weights[i])>0)i++;return items[i];
  };
  const learned=t=>1+Math.min(3,6*(features[t]||0)/Math.max(1,language.templates||0));
  const formOf=items=>choose(items,t=>1+Math.min(3,6*(language.forms?.[t]||0)/Math.max(1,language.templates||0)));
  const arrangementOf=items=>choose(items,t=>1+Math.min(3,6*(language.arrangements?.[t]||0)/Math.max(1,language.templates||0)));
  const available=NATIVE_FAMILIES.filter(f=>(webgpu||['currents','interference'].includes(f))&&
    (history.length||!['surface','fluid'].includes(f)));
  family??=choose(available.filter(f=>!history.slice(-Math.min(2,available.length-1)).includes(f)),f=>
    AFFINITY[f].reduce((sum,t)=>sum+learned(t),0)/AFFINITY[f].length);
  if(role)family=role===2?'currents':'interference';
  const hue=range(0,360),spread=pick([35,55,80,150])*pick([-1,1]),sat=range(62,92);
  const colors=[hsl2hex(hue-18,sat,16),hsl2hex(hue,sat,38),
    hsl2hex(hue+spread,sat-8,57),hsl2hex(hue+spread*.65,42,78)];
  const graph={id:'native',name:NAMES[family],visible:true,opacity:role?Math.max(.1,.4-role*.1):1,
    blend:role?'screen':'source-over',nodes:[],edges:[]};
  let serial=0;
  const add=(type,props={},row=0)=>{
    const n={...node(type,40+serial%7*210,70+Math.floor(serial/7)*180+row*90,props),id:'native-'+serial++};
    graph.nodes.push(n);return n;
  };
  const wire=(a,out,b,input)=>graph.edges.push({from:a.id,out,to:b.id,input});
  const sound=add('audioIn'),band=add('audio',{band:pick(['bass','mids'])}),
    smooth=add('smooth',{attack:180,release:850}),response=add('map',{scale:.13,offset:.16});
  wire(sound,'audio',band,'audio');wire(band,'value',smooth,'value');wire(smooth,'value',response,'value');
  const after=(a,type,props={})=>{
    const n=add(type,props);wire(a,Object.keys(TYPES[a.type].outputs)[0],n,Object.keys(TYPES[type].inputs)[0]);
    if(TYPES[type].inputs.audio)wire(sound,'audio',n,'audio');return n;
  };
  const voice=(type,props={})=>{const n=add(type,props);wire(sound,'audio',n,'audio');return n;};
  const palette=a=>after(a,'palette',{mode:'toneramp',fade:1,stops:colors.map(c=>({c,auto:false}))});
  const merge=(a,b,opacity=.55)=>{
    const n=after(a,'merge',{b:opacity});wire(b,Object.keys(TYPES[b.type].outputs)[0],n,'b');return n;
  };
  const material=a=>after(a,'material',{display:pick(['solid','edges']),
    shading:pick(['smooth','flat']),roughness:int(24,48),metallic:int(30,65),rim:int(25,55),emission:int(0,10),
    surface:'palette',edges:'palette',colorBy:pick(['clone','height','sound'])});
  const light=a=>after(a,'light',{key:120,ambient:65,shadow:45,ao:45,bounce:35,angle:int(-85,-20),height:int(28,65)});
  const shape=(m,props={})=>voice('waveform3d',{mode:m,render:'normal',size:65,detail:2,intensity:0,...props});
  const density=Math.min(1.3,Math.max(.85,(language.density||8)/8));
  let primary,hero,driven,spatial=false,frameScale=1;
  if(['architecture','ribbons','constellation'].includes(family)){
    const architecture=family==='architecture',network=family==='constellation';
    const form=shape(formOf(architecture?['cube','frame','cylinder']:network?['ico','cube','sphere']:['cube','cylinder','frame']),
      {size:network?25:65,stretchX:architecture?100:network?100:350,
        stretchY:architecture?int(150,300):network?100:24,stretchZ:architecture?100:network?100:65});
    const layout=architecture?arrangementOf(['grid','sphere']):network?'network':arrangementOf(['helix','ring','spiral']);
    primary=voice('cloner',{layout,countX:network?int(26,38):architecture?int(13,19):int(20,28),
      countY:network?int(20,30):architecture?int(9,14):int(8,12),countZ:network?int(16,26):1,
      spacingX:network?int(550,750):architecture?int(110,155):int(85,115),
      spacingY:network?int(450,650):architecture?int(95,150):int(35,65),
      spacingZ:network?int(350,550):120,twist:architecture||network?0:int(4,12)*pick([-1,1]),
      rotX:architecture?0:network?int(-15,15):int(15,55),rotZ:architecture?int(-12,12):0,
      cloneSpin:network?2:int(3,12),endScale:architecture?100:int(65,130),variety:100,
      opts:{pG3Size:network?int(5,9):architecture?int(35,52):int(35,55)}});
    primary.props.countX=Math.min(60,Math.round(primary.props.countX*density));
    wire(form,'object',primary,'object');
    if(network){
      const accent=shape(formOf(['frame','tetrahedron','cylinder']),{size:20,detail:2});
      wire(accent,'object',primary,'object2');
    }
    let tail=after(primary,'soundEffector',{listen:pick(['index','distance','random']),sensitivity:65,
      attack:90,release:500,burst:25,bass:35,spread:50,scaleX:12,scaleY:architecture?95:30,scaleZ:12,
      rotateY:architecture?0:20,delay:20,
      ...(network?{scaleX:int(150,360),scaleY:-70,scaleZ:-50,rotateX:45,uniformScale:65,release:800}: {})});
    driven=after(tail,'fieldEffector',{field:network?'noise':pick(['wave','ripple']),strength:45,size:int(120,240),speed:int(18,38)});
    tail=driven;
    if(network){
      tail=after(tail,'randomEffector',{seed:seed%999,posX:35,posY:35,posZ:35,size:30,color:25});
      tail=after(tail,'links',{links:3,distance:int(160,240),width:1.2,glow:65,pulse:55});
    }
    hero=palette(light(material(tail)));spatial=true;
    frameScale=network ? .42 : architecture ? .8 : .85;
    wire(response,'value',driven,'strength');
  }else if(family==='sculpture'){
    const form=shape(formOf(['knot','frame']),{detail:5,size:100,stretchX:int(100,155),stretchY:int(85,125)});
    primary=voice('cloner',{layout:arrangementOf(['ring','helix','sphere']),countX:int(12,18),countY:int(3,5),countZ:1,
      spacingX:int(30,60),spacingY:int(25,50),twist:int(12,28),cloneSpin:8,endScale:75});
    wire(form,'object',primary,'object');
    const tail=after(primary,'soundEffector',{listen:'distance',sensitivity:65,attack:100,release:600,
      uniformScale:12,scaleX:35,scaleY:60,scaleZ:25,rotateY:35,rotateZ:15,spread:25,burst:20});
    const surface=material(tail);surface.props.shading='smooth';surface.props.colorBy='clone';
    hero=palette(light(surface));spatial=true;frameScale=.8;
    wire(response,'value',tail,'spread');
  }else if(family==='surface'){
    const form=shape(formOf(['knot','knot','torus']),{size:140,detail:3,
      stretchX:int(100,160),stretchY:int(100,135),opts:{pG3Spin:8}});
    primary=voice('gpuParticles',{mode:'simparticles',space:'3d',particleFloor:false,particleSurfaceFlow:true,
      particleSpread:0,particleResponse:'both',emitColors:'palette',
      opts:{pSpAmount:160,pSpSize:int(3,5),pSpTrail:60,pSpSpeed:0,pSpTurb:14,pSpTurbScale:28}});
    driven=after(primary,'flowField',{perlin:18,curl:8,brownian:0,vortex:0,scale:35,speed:14});
    wire(response,'value',driven,'perlin');
    hero=palette(driven);
    const structure=palette(light(after(form,'material',{display:'wire',opacity:65,roughness:35,metallic:35,
      surface:'palette',edges:'palette',colorBy:'height',emission:15})));
    wire(structure,'shape',primary,'emit');
    hero=merge(structure,hero,.9);spatial=true;frameScale=.7;
  }else if(family==='currents'){
    primary=voice('attractor',{system:pick(['aizawa','thomas','halvorsen','dadras','rossler']),count:role?800:2200,
      morph:38,speed:40,boost:100,kick:4,vibrate:18,spin:7,spinBoost:15,size:125,
      line:.5,glow:50,res:role?1:2,trail:role?16:32,shade:'depth',hud:false,probes:0,color:colors[2]});
    const companion=palette(voice('waveform2d',{mode:pick(['spiral','phyllotaxis']),lineShape:pick(['pins','dotted','cross']),
      outline:true,outlineStyle:'connected',outlineCount:3,outlineSpacing:7,density:300,height:140,
      thick:1.5,scale:125,intensity:80}));
    hero=after(merge(primary,companion,.65),'feedback',{decay:.64,zoom:1.003,rotate:.08,hue:0,smooth:0});
    wire(response,'value',primary,'morph');
  }else if(family==='interference'){
    primary=voice('waveform2d',{mode:pick(['linear','spiral','phyllotaxis']),density:int(350,550),
      lineShape:pick(['cross','pins','dotted']),styleSize:int(35,90),styleDensity:60,
      outline:true,outlineStyle:'connected',outlineCount:int(3,6),outlineSpacing:int(5,14),
      outlineOpacity:85,scale:135,height:200,thick:1.2,intensity:80,contrast:85,varyThick:true});
    let tail=after(primary,'wave',{amount:25,speed:3});
    wire(response,'value',tail,'amount');
    tail=palette(tail);
    if(role)hero=tail;
    else{
      const reflection=after(tail,'liquidGlass',{blobs:int(7,12),size:int(18,30),merge:15,spread:70,
        refraction:28,edge:45,chroma:7,rim:65,highlight:80,bass:80,beat:35,wobble:30});
      hero=merge(after(tail,'tunnel',{scale:75,speed:8,bass:20,kick:5,twist:8,key:85}),reflection,.75);
      hero=after(hero,'trails',{trails:30,feedback:0,smooth:0});
    }
  }else{
    primary=voice('gpuParticles',{mode:'simfluid',space:'2d',
      opts:{pSfEmit:80,pSfDye:65,pSfFade:45,pSfIter:12,pSimSpeed:85}});
    driven=after(primary,'vorticity',{fluid:45,smoke:30});
    hero=palette(after(after(driven,'swirl',{fluidSwirl:int(16,35),fluidSpin:8}),'symmetry',{mode:pick(['x','xy','r3'])}));
    const glass=after(hero,'liquidGlass',{blobs:int(5,9),size:30,merge:55,spread:75,
      refraction:35,edge:45,chroma:5,rim:60,highlight:80,bass:50,beat:25,wobble:35});
    hero=merge(hero,glass,.6);
    wire(response,'value',driven,'fluid');
  }
  if(!role&&['constellation','architecture'].includes(family)&&r()<.65){
    const signatures=['cutter','fracture'].filter(t=>e>=VOCAB[t].E[0]/100-.1);
    if(signatures.length){
      const signature=choose(signatures,t=>learned(t)*(1+(language.connections?.[TYPES[hero.type].engine?hero.type+'>'+t:'palette>'+t]||0)/Math.max(1,language.templates||0)));
      const props=VOCAB[signature].props(r,e,{section:'groove'});
      if(signature==='cutter')Object.assign(props,{recolor:0,shuffle:int(18,36),move:7,gap:2,recut:0,rotate:5});
      if(signature==='fracture')Object.assign(props,{gap:8,disp:8,rot:8,drift:15,bass:20,beat:18,recover:80});
      hero=after(hero,signature,props);
    }
  }
  const finishes=role?['lens']:['lens','bloom','grade'];
  const type=choose(finishes,t=>learned(t)),props=VOCAB[type].props(r,e,{section:e>.75?'drop':'groove'});
  if(type==='lens')Object.assign(props,{chroma:3,vignette:15,grain:2});
  if(type==='bloom')Object.assign(props,{bloom:14,edge:0});
  hero=after(hero,type,props);
  const output=after(hero,'output');
  return {graph,ids:{a:sound.id,r:primary.id,p:band.id,y:smooth.id,s:response.id,o:output.id},
    family,name:NAMES[family],colors,spatial,frameScale,
    camera:{turn:int(-20,20),tilt:family==='architecture'?25:family==='surface'?55:15,motion:'orbit',speed:4,range:15,
      focal:'35',dof:10,focus:50,blur:6,audio:0}};
}

import * as sensors from './sensors.js';import * as lights from './lights.js';
import {OUTPUT_SIZES,VIDEO_QUALITIES,LIVE_FRAME_RATES,SIM_QUALITIES,SCENE_PERFORMANCE,SCENE_CAMERA,SCENE_CAMERA_PROPS,SCENE_DEFAULTS,SCENE_GROUND,SCENE_LIGHTING,routeVisual,legacyCameraNotice} from './graph.js';
import {CAMERA_MOTIONS,CAMERA_ZOOM_MIN,CAMERA_ZOOM_MAX,cameraPose,advanceCamera,frameCamera} from './camera.js';
import {RigidWorld} from './rigid.js';
import {importEnvironment} from './environment.js';
import {directScene,SCENE_RECIPES,SCENE_PALETTES} from './director.js';
import {renderVideo,exportSupported} from './export.js';
import {liveData,liveStatus} from './livedata.js';
import {aiRender,aiStatus,aiClient,AI_DEFAULT_URL} from './ai.js';
import {MASK_KEYS,setTextMesher,HIDDEN_MODES,FORCE_KNOBS,TYPES,defaults,CATEGORIES,MODES,emitterNames,isEngine,engineSpec,nodeTitle,MEDIA_KIND,mediaKind,objectOf,VERSION,PALETTES,PORT_COLORS,EQ_KEYS,EQ_HZ,LIMITS,LAYER_BLENDS,SOLID_PRESETS,paletteStops,stopAlpha,aiStyled,paletteAuto,MAX_STOPS,inputsOf,portType,OPT_PORT,autoDrift,motionFromLook,GEO_PROPS,STYLE_PROPS,geoMods,geoFromLook,compatible,resolveOut,clone,node,layer,project,validate,order,connect,filterFor,modulate,applyShapeNode,fxSettings} from './graph.js';
import {EmitterEngine,WIDTH,HEIGHT,BINS,setCameraProvider,setRenderResolution} from './engine.js';
import {prepareFluid3D} from './fluid3d.js';
import {sceneOf,setScene,composeScene,occludeScene,pruneScenes} from './scene3d.js';
import {shadeScene,pruneSceneLighting,beginSceneLighting,endSceneLighting} from './scene-lighting.js';
import {collisionField} from './colliders.js';
import * as ui from './ui.js';
import {controlTarget,controlId,controlValue,driftControls} from './knob-auto.js';
import {needsWarp,warpInto} from './warp.js';
import {glassInto} from './glass.js';
import {putAsset,getAsset,pruneAssets,zip,unzip,isZip} from './media-store.js';
import {loadUserTemplates,putUserTemplate,deleteUserTemplate} from './template-store.js';
import {colorAdjustInto,lutInto,parseCube,encodeLut} from './color-grade.js';
import {shaderInto,checkShader,dropShaderState,releaseShaders,parseKnobs,knobDefault,knobValues,MELT,TUNNEL,WARP_TUNNEL,RGB_SPLIT,SHADER_EXAMPLES} from './shaderfx.js';
import {cleanView,spinProps,WATER_HEIGHT,midiKnob,COMP_KEYS,MODE_GROUPS} from './graph.js';
import * as MV from './mathviz.js';
import {ATTRACTORS,attractorParams,rk4,seedAttractor} from './attractors.js';
import {Media,drawMedia,analyse,emitterAsset} from './media.js';
import * as mapping from './mapping.js';
import * as map3d from './map3d.js';
import {projectPoint,rotationMatrix,rotatePoint} from './object-transform.js';
import * as songMap from './song.js';
import * as cutter from './cutter.js';
import {hostLink,localLink} from './remote-link.js';
import qrcode from './vendor/qrcode.js';
import {parseCamera} from './camera-import.js';
import {LANDSCAPES,advanceLandscape,drawLandscape} from './landscapes.js';
import * as autopilot from './autopilot.js';
import {Auditioner,directLayer,canonicalGraph,slotGraph,measure,featureCatalog} from './taste.js';
import {Planner,recipePicks,applyRecipe} from './planner.js';
import {DesignKnowledge,designScene} from './designer.js';
import {indexTemplate} from './composition.js';
import {composeNative} from './native-composition.js?v=native-v1';
import {learnTemplates} from './inspiration.js?v=native-v1';
const AUDITION=new URLSearchParams(location.search).has('audition');
import {WORDS as CURATOR_WORDS,VOCAB as CURATOR_VOCAB,clonerRig,recordUsage} from './curator.js';
import {SCENES,SCENE_FILES} from './scenes.js?v=echo-v1';
import {Pilot,Generator,CURATED,SCENES as AP_SCENES,features,durFor,readVibe,vibeText,nameOf,recolor as recolorLook,ROLE_OP,MIN_GAP,isSim,smoother,richRamp} from './pilot.js';
import {ORIGINAL_PRESETS} from './templates.js';
import earcut from './vendor/earcut.js';
import {TemplateMorph,TEMPLATE_NAMES,RETIRED} from './morph.js?v=template-pruning-v1';
import {createTour,startScene} from './tour.js';
import {DepthInput} from './depth-panel.js';
import {depthKey,DepthClient,DEPTH_DEFAULTS} from './depth.js';

const $=id=>document.getElementById(id),el=ui.el;
const catOf=type=>CATEGORIES.find(c=>c.id===TYPES[type].category);
// The simulation a shape-chain node acts on (walks up the shape wires), or null.
function upstreamSim(g,n){
  const seen=new Set();let cur=n;
  while(cur&&!seen.has(cur.id)){seen.add(cur.id);if(cur.type==='gpuParticles')return cur.props.mode;if(cur.type==='cloner')return 'simcloner';if(cur.type==='waveform3d')return 'simrigid';if(isEngine(cur.type))return null;
    const e=g.edges.find(e=>e.to===cur.id&&e.input==='shape');cur=e&&g.nodes.find(m=>m.id===e.from);}
  return null;
}
const SIM_SOURCE={simparticles:'pEmit',simfluid:'fEmit',simsmoke:'sEmit',simsand:'saEmit'};
// Unspecified dimensions retain the source-based behavior of saved scenes.
const spatialParticles=(p,mesh,emit,source)=>p.mode==='simparticles'&&
  (p.space==='3d'||p.space!=='2d'&&(mesh||!emit&&source!=='image'&&source!=='camera'));
const EMPTY_FLUID_SOURCE=[];
const SIM_LOOK=new Set(['pSimExpo','pSimBloom','pSpSize','pSpTrail','pSfShade','pSmLight','pSmLightI','pSmOpac','pSmShadow','pSmEmber']);
const SIM_SOUND=new Set(['pSimSens','pSimAttack','pSimRelease','pSimReact','pSimSwirlSnd','pSimBass','pSimEnergy','pSimBurst','pSimTilt']);
const SIM_CTRL_LABELS={pSpSize:'Particle size',pSfDye:'Dye amount',pSfFade:'Dissipation',pSmEmit:'Smoke amount',pSmOpac:'Opacity'};
function meshEmitter(g,edge){
  while(edge&&(edge.out==='shape'||edge.out==='object')){
    const source=g.nodes.find(n=>n.id===edge.from);
    if(!source)return false;
    if(!source.bypass&&(source.type==='waveform3d'||source.type==='cloner'))return true;
    if(isEngine(source.type))return false;
    edge=g.edges.find(e=>e.to===source.id&&e.input==='shape');
  }
  return false;
}
// Cloner inputs keep their local pose; a standalone Object applies its pose to the whole job.
const PRIM_DEFAULT={shape:'sphere',size:60,detail:4,stretchX:100,stretchY:100,stretchZ:100,prim:true};
const CLONER_KEYS=Object.keys(TYPES.cloner.props).filter(k=>k==='layout'||TYPES.cloner.props[k].group==='Scale'||TYPES.cloner.props[k].key?.startsWith('pG3'));
// A 3D Object drawn Normal is a Cloner of one: itself at the centre, framed with some room around it.
const SINGLE={...defaults('cloner'),countX:1,countY:1,countZ:1};
function cloneObjects(objs,p,shape){
  if(!objs.length)objs.push(PRIM_DEFAULT);
  const names=[],meshes=[],single=p===SINGLE;
  for(const o of objs){if(o.prim&&o.shape!=='knot')names.push(o.shape);else{names.push('mesh'+meshes.length);meshes.push(o.prim?'knot':o.mesh);}}
  const first=(p===SINGLE?objs[0]:objs.find(o=>o.prim))||PRIM_DEFAULT,mods=shape.mods;
  shape.job.cloneSources=single?null:objs.map((o,i)=>({shape:names[i],detail:o.detail,
    scale:['X','Y','Z'].map(a=>o.size/first.size*o['stretch'+a]/100),
    position:(o.position||[0,0,0]).map(v=>v*100/first.size),rotation:o.rotation||[0,0,0]}));
  // Keep the existing size-based layout spacing; source geometry is relative to that size.
  const k=(p.scale??100)/100;
  Object.assign(mods,{pG3Size:first.size*k,pG3Detail:first.detail,pG3ObjX:(single?first.stretchX:100)*(p.scaleX??100)/100,pG3ObjY:(single?first.stretchY:100)*(p.scaleY??100)/100,pG3ObjZ:(single?first.stretchZ:100)*(p.scaleZ??100)/100});
  for(const [k,s] of Object.entries(TYPES.cloner.props))if(s.key?.startsWith('pG3'))mods[s.key]=p[k];
  mods._sim={...mods._sim,g3Mode:p.layout,g3Shape:names.map((name,i)=>single?name:'source'+i).join(',')};
  shape.job.meshes=meshes;
}
// Physics nodes (Forces, Turbulence) only show the knobs for the simulation they are wired after.
const SIM_PROPS=type=>Object.values(TYPES[type].props).some(s=>s.sims);
function simKeys(g,n){
  const t=TYPES[n.type],keys=Object.keys(t.props).filter(k=>!t.props[k].hidden&&
    !(t.props[k].group==='Rigid body'&&!['rigidBody','collide'].includes(k)&&!n.props.rigidBody)&&
    !(n.type==='light'&&['floor','floorHeight'].includes(k)));
  if(n.type==='gpuParticles'){
    return keys.filter(k=>(!t.props[k].sims||t.props[k].sims.includes(n.props.mode))&&
      (!k.startsWith('particle')||n.props.mode==='simparticles'));
  }
  if(n.type==='liveData')return keys.filter(k=>k!=='place'||['ocean','weather'].includes(n.props.source));
  if(!SIM_PROPS(n.type))return keys;
  const mode=upstreamSim(g,n);if(!mode)return keys;
  const own=keys.filter(k=>!t.props[k].sims||t.props[k].sims.includes(mode));return own.length?own:keys;
}
// The studio opens with the scene the First Mile tutorial builds.
let state=validate({format:'audiograph-pro',version:VERSION,layers:startScene(),settings:SCENE_DEFAULTS}),active=state.layers[0].id,selected=null,pending=null,paused=false,pageHidden=false;
let sceneInspector=false;
// Several nodes selected (marquee or Shift-click): `multi` holds them and `selected` is null.
let multi=new Set();
// The UI is drawn with CSS zoom: pointer and rect values are screen pixels, CSS lengths are divided by it.
const uiZ=()=>parseFloat(getComputedStyle(document.body).zoom)||1;
const DATA_INPUTS=new Set(['computer','clock','pointer','midi','liveData']),lastOuts=new Map();
const lastValues=new Map(),history=[],future=[],engines=new Map(),surfaces=new Map(),view={x:20,y:20,zoom:.9},nodeState=new Map(),fxSlots=new Map(),thumbs=new Map();
const shaderErrors=new Map(),SHADER_NODES=new Set(['melt','tunnel','warpTunnel','shader','glitch']);
let plans=new Map(),frame=0,lastTime=0,elapsed=0,renderErrors=[],nodeErrors=new Set(),statusSource='action',liveBefore=null;
let collisionMeshes=new Map();
const groundPlacements=new Map();
const rigidWorld=new RigidWorld();
function rigidProps(n,mods){
  if(n.type!=='cloner'&&n.type!=='waveform3d')return null;
  const p=n.props;
  // Removing a Gravity node stops acceleration without discarding existing motion.
  const gravityBody=mods?._rigidGravity!==undefined||rigidWorld.groups.get(n.id)?.props.gravityBody;
  if(gravityBody)return {...p,gravityBody:true};
  return p.rigidBody?p:null;
}
const collisionCache={};
const preview=$('preview'),previewCtx=preview.getContext('2d');
const graph=()=>state.layers.find(g=>g.id===active)||state.layers[0];
const findNode=id=>{for(const g of state.layers){const n=g.nodes.find(n=>n.id===id);if(n)return n;}};
function message(text,error=false,source='action'){statusSource=source;$('status').textContent=text;$('status').classList.toggle('error',error);}
function attempt(fn){try{return fn();}catch(error){message(error.message,true);return false;}}
const depthInputs=new Map();
const depthSource=new DepthClient(()=>{for(const d of depthInputs.values())d.update();});
function resetDepthSession(url){
  for(const d of depthInputs.values()){d.closePreview();d.calibrating=null;d.calibrationError='';d.displayed=null;d.reason='';if(url)d.url=url;d.renderer?.clearBackground();}
}
function depthFor(id){
  if(!state.mapping?.surfaces.some(s=>s.id===id&&s.kind==='depth'))throw Error('Missing live depth surface');
  if(!depthInputs.has(id))depthInputs.set(id,new DepthInput({
    client:depthSource,getSettings:()=>state.mapping?.surfaces.find(s=>s.id===id)?.depth,
    getTexture:()=>{
      const s=state.mapping?.surfaces.find(s=>s.id===id);
      return s?.source==='ai'?aiTexOf(s):s?.source==='all'?(state.mapping.on?program:preview):
        mappingLayerImages.get(state.layers[s?.source-1]?.id)||null;
    },
    edit:(depth,label)=>mapEdit(m=>{const s=m.surfaces.find(s=>s.id===id);if(!s)throw Error('Missing live depth surface');s.depth=depth;},label),
    message,onConnect:resetDepthSession,onDisconnect:resetDepthSession,
    getOutputIssue:()=>blackout.on?'Blackout is on':outWins.some(w=>!w.closed)?'':'Open projector output',
    onProjector:()=>{if(!openOutput())throw Error('Allow pop-ups to open the projector output');},
    onCalibrate:()=>{
      if(blackout.on)throw Error('Turn Blackout off before calibrating');
      if(!openOutput({focus:false}))throw Error('Allow pop-ups to open the projector output');
      for(const [key,d] of depthInputs)if(key!==id)d.cancel();
      window.focus();
    }
  }));
  return depthInputs.get(id);
}
function selectedDepth(create=false){
  let s=selSurface();if(s?.kind!=='depth')s=state.mapping?.surfaces.find(s=>s.kind==='depth');
  if(!s&&create){addMapDepth();s=selSurface();}
  return s?depthFor(s.id):null;
}
const depthActive=()=>depthSource.running||state.mapping?.surfaces.some(s=>s.kind==='depth'&&s.depth.enabled)||!!depthCalibrating();
const depthCalibrating=()=>[...depthInputs.values()].find(d=>d.calibrating);

// ---------- project state ----------
function reconcile(){
  const depthIDs=new Set(state.mapping?.surfaces.filter(s=>s.kind==='depth').map(s=>s.id));
  for(const [id,d] of depthInputs)if(!depthIDs.has(id)){d.dispose();depthInputs.delete(id);}
  if(!depthIDs.size&&depthSource.running)depthSource.disconnect();
  syncSceneResolution();
  const emitterIDs=new Set(state.layers.flatMap(g=>g.nodes.filter(n=>isEngine(n.type)).map(n=>n.id)));
  if(state.layers.some(g=>g.visible&&g.nodes.some(n=>['waveform3d','cloner'].includes(n.type)&&!n.bypass)))emitterIDs.add('__ground');
  const anyFx=state.layers.some(g=>g.nodes.some(n=>TYPES[n.type].fx));
  const liveSlots=state.layers.some(g=>g.id.startsWith('ap-L'));
  for(const [id,engine] of engines)if(id==='__fx'?(!liveSlots&&(!anyFx||emitterIDs.size>0)):!emitterIDs.has(id)){engine.dispose();engines.delete(id);}
  const nodeIDs=new Set(state.layers.flatMap(g=>g.nodes.map(n=>n.id)));
  for(const map of [surfaces,thumbs])for(const [id,cv] of map)if(!nodeIDs.has(id.split(':')[0])){cv.width=cv.height=1;map.delete(id);}
  for(const id of nodeState.keys())if(!nodeIDs.has(id.split(':')[0]))nodeState.delete(id);
  pruneScenes(new Set([...nodeIDs,'__stage']));
  pruneSceneLighting(new Set([...nodeIDs,'__stage']));
  for(const [id,m] of mediaEls)if(!nodeIDs.has(id)){m.clear();mediaEls.delete(id);}
  dropShaderState(nodeIDs);if(!state.layers.some(g=>g.nodes.some(n=>SHADER_NODES.has(n.type))))releaseShaders();for(const id of shaderErrors.keys())if(!nodeIDs.has(id))shaderErrors.delete(id);
  plans=new Map(state.layers.map(g=>{
    // Outputs (and Lights) and everything feeding them run; data inputs always run (cheap) so their meters stay live.
    const needed=new Set(g.nodes.filter(n=>n.type==='output'||n.type==='lights'||DATA_INPUTS.has(n.type)).map(n=>n.id)),queue=[...needed];
    for(let i=0;i<queue.length;i++)for(const edge of g.edges)if(edge.to===queue[i]&&!needed.has(edge.from)){needed.add(edge.from);queue.push(edge.from);}
    return [g.id,order(g).filter(n=>needed.has(n.id))];
  }));
  layerReaders=new Set(state.layers.flatMap(g=>g.nodes.filter(n=>n.type==='layerIn').map(n=>state.layers[n.props.layer-1]?.id)).filter(Boolean));
  mapLayers=new Set((state.mapping?.surfaces||[]).filter(s=>s.source!=='all').map(s=>state.layers[s.source-1]?.id).filter(Boolean));
  for(const id of layerImages.keys())if(!layerReaders.has(id))layerImages.delete(id);
  for(const id of mappingLayerImages.keys())if(!mapLayers.has(id))mappingLayerImages.delete(id);
  if(mapSel&&!state.mapping?.surfaces.some(s=>s.id===mapSel)){mapSel=null;mapPt=-1;}
  if(!state.layers.some(g=>g.id===active))active=state.layers[0].id;
  if(!graph().nodes.some(n=>n.id===selected))selected=null;
  for(const id of multi)if(!graph().nodes.some(n=>n.id===id))multi.delete(id);if(multi.size<2)multi.clear();
  for(const id of groundPlacements.keys())if(!nodeIDs.has(id))groundPlacements.delete(id);
  releaseCameraIfUnused();
}
function commit(next,label='Updated graph',before=state){
  const clean=validate(next);
  if(JSON.stringify(clean)===JSON.stringify(before))return;
  if(apSelecting)apCancelSelection();
  history.push(clone(before));if(history.length>100)history.shift();future.length=0;state=clean;
  pending=null;reconcile();renderUI();message(label);if(paused)draw(elapsed);
}
function edit(fn,label){return attempt(()=>{const next=clone(state);fn(next,next.layers.find(g=>g.id===active));commit(next,label);return true;});}
// Knob drags update the live state every frame and become one undo step on release.
function live(fn){if(!liveBefore)liveBefore=clone(state);fn(state);updateSummaries();if(paused)draw(elapsed);}
function liveCommit(label){
  const before=liveBefore||clone(state);liveBefore=null;
  try{commit(clone(state),label,before);}catch(error){state=before;reconcile();renderUI();message(error.message,true);if(paused)draw(elapsed);}
}
function restoreSnapshot(snapshot){apCancelSelection();tm.playing=false;groundPlacements.clear();state=validate(snapshot);rigidWorld.reset();pending=null;reconcile();renderUI();if(paused)draw(elapsed);}
function undo(){if(history.length){future.push(clone(state));restoreSnapshot(history.pop());message('Undone');}}
function redo(){if(future.length){history.push(clone(state));restoreSnapshot(future.pop());message('Redone');}}
function importProject(raw,label='Imported project'){
  const clean=validate(raw),notice=legacyCameraNotice(raw);if(!clean.mapping&&state.mapping)clean.mapping=clone(state.mapping);tm.playing=false;sceneInspector=false;collisionMeshes.clear();groundPlacements.clear();rigidWorld.reset();sceneMotion.phase=0;sceneMotion.motion=clean.settings.camera.motion;commit(clean,notice?label+' '+notice:label);active=state.layers[0].id;selected=null;renderUI();fit();requestAnimationFrame(fit);return clone(state);
}
// Chain nodes pass a shape/image (or an audio signal, e.g. Audio EQ) through: they splice into wires and heal when removed.
const isChain=type=>{const t=TYPES[type],i=Object.entries(t.inputs).filter(([key])=>key!=='mask').map(([,type])=>type),o=Object.values(t.outputs);if(t.engine||!o.length)return false;
  if(i.includes('audio')&&o.every(x=>x==='audio'))return true;if(i.includes('any'))return true;return (i.includes('shape')||i.includes('image')||i.includes('visual'))&&o.every(x=>x==='shape'||x==='image');};
const isGenerator=type=>!isChain(type)&&Object.values(TYPES[type].outputs).some(t=>t==='shape'||t==='image');
// Adding a modifier while a node is selected splices it into that node's chain.
function addNode(type,x,y,props={}){
  if(type==='camera3d')throw Error('The universal 3D camera is in Scene settings');
  let made=null;
  const ok=edit((p,g)=>{made=insertNode(p,g,type,x,y,props);},`Added ${TYPES[type].label}`);
  if(ok&&made){selected=made.id;multi.clear();renderUI();return made.id;}
}
// Adds a node to a draft layer. A renderer in a layer without Audio or Output gets both, wired up.
function insertNode(p,g,type,x,y,props={}){
    const firstObject=type==='waveform3d'&&!p.layers.some(layer=>layer.nodes.some(n=>n.type==='waveform3d'||n.type==='cloner'))&&
      !g.nodes.some(n=>n.type==='waveform3d'||n.type==='cloner');
    const sel=g.nodes.find(n=>n.id===selected),n=node(type,0,0,type==='waveform3d'?{render:'normal',...props}:props);let visual=n;
    if(firstObject&&p.settings.camera.zoom===SCENE_CAMERA.zoom&&!p.settings.camera.px&&!p.settings.camera.py){
      const radius=n.props.size/100*n.props.scale/100*Math.max(n.props.stretchX,n.props.stretchY,n.props.stretchZ)/100*Math.sqrt(3)+
        Math.hypot(n.props.moveX||0,n.props.moveY||0,n.props.moveZ||0);
      if(radius>0)p.settings.camera=frameCamera(p.settings.camera,radius,WIDTH/HEIGHT);
    }
    if(x===undefined){
      if(sel&&isChain(type)&&Object.keys(TYPES[sel.type].outputs).length){
        const out=Object.keys(TYPES[sel.type].outputs)[0],inPort=Object.keys(TYPES[type].inputs)[0],outPort=Object.keys(TYPES[type].outputs)[0];
        if(compatible(TYPES[sel.type].outputs[out],TYPES[type].inputs[inPort])){
          for(const m of g.nodes)if(m.x>sel.x+20)m.x+=210;
          n.x=sel.x+210;n.y=sel.y;g.nodes.push(n);
          const downstream=g.edges.filter(e=>e.from===sel.id&&e.out===out);
          g.edges=g.edges.filter(e=>!(e.from===sel.id&&e.out===out));
          g.edges.push({from:sel.id,out,to:n.id,input:inPort});
          for(const e of downstream)if(compatible(TYPES[type].outputs[outPort],inputsOf(g.nodes.find(m=>m.id===e.to).type)[e.input]))g.edges.push({...e,from:n.id,out:outPort});
          return n;
        }
      }
      const vp=$('graphViewport'),cx=(vp.clientWidth/2-view.x)/view.zoom,cy=(vp.clientHeight/3-view.y)/view.zoom;
      if(sel){n.x=sel.x+(['controls','audio','inputs'].includes(TYPES[type].category)&&!isEngine(type)?-210:30);n.y=sel.y+150;}else{n.x=cx-84;n.y=cy;}
    }else{n.x=x;n.y=y;}
    g.nodes.push(n);
    // A new renderer listens to the layer's Audio node straight away (a fresh layer gets one).
    const renderer=isEngine(type)||isGenerator(type);
    let src=TYPES[type].inputs.audio==='audio'&&renderer&&g.nodes.find(m=>m.type==='audioIn');
    if(!src&&TYPES[type].inputs.audio==='audio'&&renderer){src=node('audioIn',n.x-210,type==='cloner'?n.y-130:n.y);g.nodes.push(src);}
    if(src)g.edges.push({from:src.id,out:'audio',to:n.id,input:'audio'});
    // A Cloner always starts with an object; a new object goes into the selected Cloner's first free slot.
    // A Cloner always starts with a Cube object and a Sound effector after it (so the clones move with the music).
    if(type==='cloner'){const o=node('waveform3d',n.x-210,n.y+40,{mode:'cube',render:'normal'});g.nodes.push(o);g.edges.push({from:o.id,out:'object',to:n.id,input:'object'});
      const ground={...SCENE_GROUND,...p.settings?.ground};
      if(ground.enabled&&!Object.hasOwn(props,'moveY')&&n.props.layout==='grid'){
        const radius=o.props.size/100*n.props.scale/100,
          half=['X','Y','Z'].map(a=>radius*((n.props['count'+a]-1)*n.props['spacing'+a]/100+.7*n.props['scale'+a]/100)),
          rotation=rotationMatrix([n.props.rotX,n.props.rotY,n.props.rotZ]);
        n.props.moveY=ground.height+half.reduce((sum,v,i)=>sum+Math.abs(rotation[3+i])*v,0)+Math.max(.01,radius*.01);
        groundPlacements.set(n.id,{y:n.props.moveY,gap:Math.max(.01,radius*.01)});
      }
      const fx=node('soundEffector',n.x+210,n.y);for(const m of g.nodes)if(m!==n&&m.x>n.x+20&&m.y<n.y+120&&m.y>n.y-120)m.x+=210;g.nodes.push(fx);
      const down=g.edges.filter(e=>e.from===n.id&&e.out==='shape');g.edges=g.edges.filter(e=>!down.includes(e));
      g.edges.push({from:n.id,out:'shape',to:fx.id,input:'shape'},...down.map(e=>({...e,from:fx.id})));visual=fx;}
    const cl=TYPES[type].outputs.object&&sel?.type==='cloner'&&sel,slot=cl&&['object','object2','object3'].find(k=>!g.edges.some(e=>e.to===cl.id&&e.input===k));
    if(slot){n.x=cl.x-210;n.y=cl.y+40+130*['object','object2','object3'].indexOf(slot);g.edges.push({from:n.id,out:'object',to:cl.id,input:slot});}
    if(!slot&&isGenerator(type)){
      if(!g.nodes.some(m=>m.type==='output'))g.nodes.push(node('output',Math.max(...g.nodes.map(m=>m.x))+210,visual.y));
      routeVisual(g,visual,TYPES[visual.type].outputs.shape?'shape':'image');
    }
    return n;
}
// New layers start empty: the first renderer added brings its Audio and Output with it.
const emptyLayer=index=>({id:crypto.randomUUID(),name:`Layer ${index}`,visible:true,opacity:1,blend:'source-over',nodes:[],edges:[]});
function addLayer(){
  const next=clone(state),g=emptyLayer(next.layers.length+1);next.layers.push(g);
  return attempt(()=>{commit(next,'Added layer');active=g.id;selected=null;multi.clear();renderUI();fit();return g.id;});
}
// Layer setups in the library. Each call builds fresh IDs, so a setup can be added more than once.
function freshIds(layers){
  const ids=new Map(),id=old=>{if(!ids.has(old))ids.set(old,crypto.randomUUID());return ids.get(old);};
  return layers.map(g=>({...g,id:crypto.randomUUID(),nodes:g.nodes.map(n=>({...n,id:id(n.id)})),edges:g.edges.map(e=>({...e,from:id(e.from),to:id(e.to)}))}));
}
const LAYER_SETUPS=[
  ['Spiral Waveform','The default spiral waveform with Audio, Palette, Merge and Output.',()=>[{...startScene()[0],name:'Spiral Waveform'}]],
  ['Cloner','A Cloner of cubes with a Sound effector and a Palette coloured by the sound.',p=>{
    const g={...emptyLayer(1),name:'Cloner'};
    const c=insertNode(p,g,'cloner',460,80,{paletteBy:'sound'});
    const fx=g.nodes.find(n=>n.type==='soundEffector'),pal=node('palette',fx.x+210,fx.y);
    for(const m of g.nodes)if(m.x>fx.x+20)m.x+=210;g.nodes.push(pal);
    for(const e of g.edges)if(e.from===fx.id&&e.out==='shape')e.from=pal.id;
    g.edges.push({from:fx.id,out:'shape',to:pal.id,input:'shape'});
    return c&&[g];}],
  ['Particles','The Waterfall particle stream with its fluid undertow layer.',()=>TEMPLATES.Waterfall()],
];
function addSetup(name){
  const setup=LAYER_SETUPS.find(s=>s[0]===name);if(!setup)throw Error('Unknown layer setup '+name);
  let first=null;
  const ok=edit(p=>{
    const layers=freshIds(setup[2](p));
    const at=p.layers.findIndex(g=>g.id===active),empty=at>=0&&!p.layers[at].nodes.length;
    if(p.layers.length-(empty?1:0)+layers.length>LIMITS.layers)throw Error(`Limit: ${LIMITS.layers} layers. ${name} needs ${layers.length}.`);
    if(empty)p.layers.splice(at,1,...layers);else p.layers.push(...layers);
    if(p.layers[0]===layers[0])layers[0].blend='source-over';
    first=layers[0].id;
  },`Added ${name} layer`);
  if(ok){active=first;selected=null;multi.clear();renderUI();fit();return first;}
}
// Remove a node's wires; a chain node's input source is reconnected to its downstream inputs.
function detachEdges(g,id){
  const n=g.nodes.find(n=>n.id===id),inE=g.edges.find(e=>e.to===id&&['shape','image','audio'].includes(e.input)),outE=g.edges.filter(e=>e.from===id);
  g.edges=g.edges.filter(e=>e.from!==id&&e.to!==id);
  if(n&&inE&&isChain(n.type))for(const e of outE){const src=g.nodes.find(m=>m.id===inE.from),dst=g.nodes.find(m=>m.id===e.to);if(src&&dst&&compatible(TYPES[src.type].outputs[inE.out],inputsOf(dst.type)[e.input]))g.edges.push({...e,from:inE.from,out:inE.out});}
}
function removeSelected(){
  if(multi.size){const ids=new Set(multi);multi.clear();return edit((p,g)=>{g.edges=g.edges.filter(e=>!ids.has(e.from)&&!ids.has(e.to));g.nodes=g.nodes.filter(n=>!ids.has(n.id));},`Deleted ${ids.size} nodes`);}
  if(!selected)return;const id=selected;
  edit((p,g)=>{detachEdges(g,id);g.nodes=g.nodes.filter(n=>n.id!==id);},'Deleted node');
}
function duplicateSelected(){
  if(multi.size){if(copySel(true))pasteNodes(clip);return;}
  const n=graph().nodes.find(n=>n.id===selected);if(!n)return;
  const id=addNode(n.type,n.x+30,n.y+30,clone(n.props));if(id)selected=id;
}
// ---------- multi-selection, clipboard, custom nodes ----------
let clip=null;try{clip=JSON.parse(localStorage.getItem('agpro.clip')||'null');}catch{}
const selIds=()=>multi.size?[...multi]:selected?[selected]:[];
function setSelection(ids){
  sceneInspector=false;
  ids=[...new Set(ids)];multi=new Set(ids.length>1?ids:[]);selected=ids.length===1?ids[0]:null;
  renderProperties();document.querySelectorAll('#nodes .node').forEach(x=>x.classList.toggle('selected',x.dataset.id===selected||multi.has(x.dataset.id)));updateHint();
}
function snippet(){
  const g=graph(),ids=new Set(selIds());if(!ids.size)return null;
  return {nodes:clone(g.nodes.filter(n=>ids.has(n.id))),edges:clone(g.edges.filter(e=>ids.has(e.from)&&ids.has(e.to)))};
}
function copySel(quiet){
  const c=snippet();if(!c)return false;clip=c;try{localStorage.setItem('agpro.clip',JSON.stringify(c));}catch{}
  if(!quiet)message(`Copied ${c.nodes.length} node${c.nodes.length>1?'s':''}`);return true;
}
// Paste a snippet: fresh ids, internal wires kept, placed at (gx,gy) or offset from where it was copied.
function pasteNodes(c,gx,gy,label='Pasted'){
  if(!c?.nodes?.length)return null;
  const minX=Math.min(...c.nodes.map(n=>n.x)),minY=Math.min(...c.nodes.map(n=>n.y)),dx=gx===undefined?40:Math.round(gx-minX),dy=gy===undefined?40:Math.round(gy-minY),ids=new Map();
  const ok=edit((p,g)=>{
    // A layer has one Output: a pasted Output joins only when the layer has none.
    const hasOut=g.nodes.some(m=>m.type==='output');
    for(const n of c.nodes){if(!Object.hasOwn(TYPES,n.type)||n.type==='output'&&hasOut)continue;const m=node(n.type,n.x+dx,n.y+dy,clone(n.props));if(n.auto)m.auto=[...n.auto];ids.set(n.id,m.id);g.nodes.push(m);}
    for(const e of c.edges)if(ids.has(e.from)&&ids.has(e.to))g.edges.push({...e,from:ids.get(e.from),to:ids.get(e.to)});
    const made=new Set(ids.values()),visual=n=>Object.keys(TYPES[n.type].outputs).find(k=>['shape','image'].includes(resolveOut(g,n,k)));
    for(const source of g.nodes.filter(n=>made.has(n.id)&&isGenerator(n.type))){
      const queue=[source],seen=new Set();
      for(let i=0;i<queue.length;i++){
        const n=queue[i];if(seen.has(n.id))continue;seen.add(n.id);
        const out=visual(n);if(!out)continue;
        const edges=g.edges.filter(e=>e.from===n.id),uses=edges.some(e=>['emit','mask','object','object2','object3'].includes(e.input));
        const next=edges.filter(e=>e.out===out&&!['emit','mask','object','object2','object3'].includes(e.input))
          .map(e=>g.nodes.find(n=>n.id===e.to)).filter(n=>n&&visual(n));
        if(next.length)queue.push(...next);else if(!uses)routeVisual(g,n,out);
      }
    }
  },`${label} ${c.nodes.length} node${c.nodes.length>1?'s':''}`);
  if(ok&&!ids.size)return null;
  if(!ok)return null;
  if(gx===undefined&&clip===c)clip={nodes:c.nodes.map(n=>({...n,x:n.x+40,y:n.y+40})),edges:c.edges};
  const made=[...ids.values()].filter(id=>findNode(id));multi=new Set(made.length>1?made:[]);selected=made.length===1?made[0]:null;renderUI();return made;
}
const CUSTOM_KEY='agpro.custom';
function customNodes(){try{const a=JSON.parse(localStorage.getItem(CUSTOM_KEY)||'[]');return Array.isArray(a)?a.filter(c=>c&&typeof c.name==='string'&&Array.isArray(c.nodes)):[];}catch{return [];}}
function saveCustom(name){
  const c=snippet();name=String(name||'').trim().slice(0,40);if(!c||!name)return false;
  const list=customNodes().filter(x=>x.name!==name);list.push({name,...c});
  try{localStorage.setItem(CUSTOM_KEY,JSON.stringify(list));}catch(e){message('Could not save: '+e.message,true);return false;}
  renderLibrary();message(`Saved “${name}” to Custom`);return true;
}
function removeCustom(name){try{localStorage.setItem(CUSTOM_KEY,JSON.stringify(customNodes().filter(x=>x.name!==name)));}catch{}renderLibrary();message(`Removed “${name}” from Custom`);}
// A custom node drops in where the view is centred.
function insertCustom(c,gx,gy){
  if(gx===undefined){const vp=$('graphViewport');gx=(vp.clientWidth/2-view.x)/view.zoom-120;gy=(vp.clientHeight/2-view.y)/view.zoom-60;}
  return pasteNodes(c,gx,gy,`Added ${c.name}:`);
}
function renderMulti(root){
  const head=el('div','insp-head'),h=el('h3','',`${multi.size} nodes`);head.append(h);root.append(head);
  const a=section(root).appendChild(el('div','insp-actions'));
  for(const [label,fn,prop] of [['Copy',()=>copySel(),'copy'],['Duplicate',duplicateSelected,'duplicate'],['Delete',removeSelected,'delete']]){const b=el('button','mbtn',label);b.type='button';b.dataset.property=prop;b.onclick=fn;a.append(b);}
  const s=section(root,'Save as custom node'),row=el('div','custom-save'),name=el('input');name.type='text';name.maxLength=40;name.placeholder='Name';name.dataset.property='customName';
  const save=el('button','mbtn','Save');save.type='button';save.dataset.property='customSave';save.onclick=()=>{if(saveCustom(name.value))name.value='';else name.focus();};
  name.onkeydown=e=>{if(e.key==='Enter')save.click();};row.append(name,save);s.append(row);
}
// Wiring A into a picture chain node B whose output goes nowhere yet splices B in when A fed the Output:
// A → Output becomes A → B → Output instead of leaving B dangling (one undo step; branching elsewhere is untouched).
function connection(from,out,to,input){
  let spliced=false;
  const ok=edit((p,g)=>{
    connect(g,from,out,to,input);
    const tn=g.nodes.find(n=>n.id===to);
    if(tn&&(input==='emit'||['object','object2','object3'].includes(input))){
      const sources=new Set([from]);
      for(const id of sources)for(const e of g.edges)if(e.from===id&&!e.auto&&e.input!=='mask'){
        const target=g.nodes.find(n=>n.id===e.to),spec=target&&TYPES[target.type];
        if(spec&&isChain(target.type)&&['shape','image'].includes(TYPES[g.nodes.find(n=>n.id===id).type].outputs[e.out])&&
          Object.entries(spec.inputs).filter(([k,t])=>k!=='mask'&&['shape','image','visual'].includes(t)).length===1)sources.add(e.to);
      }
      g.edges=g.edges.filter(e=>!(sources.has(e.from)&&e.auto));
    }
    if(!tn||!isChain(tn.type)||g.edges.some(e=>e.from===to))return;
    const down=g.edges.filter(e=>e.from===from&&e.out===out&&e.to!==to);
    if(!down.length||!down.every(e=>g.nodes.find(m=>m.id===e.to)?.type==='output'||e.auto&&g.nodes.find(m=>m.id===e.to)?.type==='merge')||    Object.values(TYPES[tn.type].outputs).includes('audio'))return;
    const outs=Object.entries(TYPES[tn.type].outputs),before=g.edges;
    const moved=down.map(e=>{const t=inputsOf(g.nodes.find(m=>m.id===e.to).type)[e.input],o=outs.find(([,ty])=>compatible(ty,t));return o&&{...e,from:to,out:o[0]};});
    if(moved.some(m=>!m))return;
    try{const trial={...g,edges:[...g.edges.filter(e=>!down.includes(e)),...moved]};order(trial);g.edges=trial.edges;spliced=true;}catch{g.edges=before;}
  },'Connected');
  if(ok&&spliced)message(`${TYPES[findNode(to).type].label} spliced into the chain`);
  return ok;
}

// ---------- audio ----------
const audio={context:null,buffer:null,source:null,live:null,analyser:null,monitor:null,dest:null,startedAt:0,offset:0,name:''};
// While a video export runs it supplies the sound frame by frame (see renderVideo) and owns the clock.
let exporting=null;
let midiLearnOn=false,midiArmed=null,midiBefore=null,midiTimer=0;
const A={freq:new Uint8Array(BINS),wave:new Float32Array(2048),rate:48000,bands:{bass:0,mids:0,high:0,full:0},beat:0,beatPulse:0,avg:0,lastBeat:0,live:false};
// Routing: source → analyser → dest (recording) and analyser → monitor → speakers.
// The monitor is muted for mic / system input so it never feeds back.
function audioContext(){
  if(!audio.context||audio.context.state==='closed'){
    const c=audio.context=new AudioContext({latencyHint:'interactive'}),a=c.createAnalyser();a.fftSize=BINS*2;a.smoothingTimeConstant=.5;a.minDecibels=-100;a.maxDecibels=-30;
    audio.analyser=a;audio.monitor=c.createGain();audio.dest=c.createMediaStreamDestination();
    a.connect(audio.monitor);audio.monitor.connect(c.destination);a.connect(audio.dest);
  }
  return audio.context;
}
// Browsers only start audio inside a user gesture: create/resume synchronously in the click itself.
function unlockAudio(){const c=audioContext();if(c.state!=='running')c.resume().catch(()=>{});return c;}
document.addEventListener('pointerdown',()=>{if(audio.context&&audio.context.state==='suspended'&&(audio.source||audio.live))audio.context.resume().catch(()=>{});},true);
async function ensureRunning(){
  const c=audioContext();if(c.state!=='running')await Promise.race([c.resume(),new Promise(r=>setTimeout(r,400))]);
  if(c.state!=='running')message('The browser blocked sound · click anywhere on the page to enable it',true);
}
// Until a sound is chosen the visuals are silent and the Audio node asks for one; ?demo (tests) uses a synthetic beat instead.
const SHARED_AT_LOAD=/#scene=/.test(location.hash),DEMO_BEAT=new URLSearchParams(location.search).has('demo');
const NO_SOUND='Select your audio source';const TEST_TRACK='Test track (tutorial)';
const ownSound=()=>{audio.loop=false;};
function stopAudio(keepOffset=false){
  if(audio.source){audio.source.onended=null;try{audio.source.stop();}catch{}audio.source.disconnect();if(keepOffset)audio.offset+=audio.context.currentTime-audio.startedAt;audio.source=null;}
  if(!keepOffset)audio.offset=0;syncPlay();
}
// Source buttons live in the Audio node's inspector, so they may not exist right now.
function sourceName(){return audio.live?(audio.live.kind==='mic'?'Microphone':'System audio'):audio.name&&audio.buffer?audio.name:DEMO_BEAT?'Demo beat':NO_SOUND;}
const placeholderSound=name=>name==='Demo beat'||name===NO_SOUND;
const needsSound=()=>!DEMO_BEAT&&!audio.live&&!audio.buffer;
function updateAudioUI(){
  for(const k of ['mic','system'])$(k)?.classList.toggle('on',audio.live?.kind===k);syncPlay();
  const name=sourceName();$('audioName').textContent=name==='Demo beat'?name+' · add audio':name;$('audioName').classList.toggle('needs-sound',needsSound());for(const b of document.querySelectorAll('label:has(#audioFile),#mic,#system'))b.classList.toggle('needs-sound',needsSound());
  const cur=document.querySelector('.audio-source');if(cur)cur.textContent='Now: '+name+(audio.live||audio.source||placeholderSound(name)?'':' (stopped)');
  updateSummaries();
}
function stopLive(){
  if(!audio.live)return;const {kind,stream,node}=audio.live;audio.live=null;
  stream.getTracks().forEach(t=>t.stop());node.disconnect();if(audio.monitor)audio.monitor.gain.value=1;updateAudioUI();
}
// Play shows Pause while something runs: the audio file if one is loaded, else the visuals.
function syncPlay(){const on=audio.buffer&&!audio.live?!!audio.source:!paused;$('play').classList.toggle('on',on);$('play').setAttribute('aria-label',on?'Pause':'Play');}
// Mastered songs run far hotter than the looks are tuned for and pin the spectrum at full scale: what the visuals hear
// of a loud file is brought down to a reference loudness (the sound you hear is unchanged).
const LOUD_REF=.18,trims=new WeakMap();
function trimDb(buf){
  if(!buf)return 0;let v=trims.get(buf);if(v!==undefined)return v;
  let sum=0,n=0;const step=Math.max(1,Math.floor(buf.length/400000));
  for(let c=0;c<buf.numberOfChannels;c++){const d=buf.getChannelData(c);for(let i=0;i<d.length;i+=step){sum+=d[i]*d[i];n++;}}
  v=Math.min(10,Math.max(0,20*Math.log10(Math.sqrt(sum/Math.max(1,n))/LOUD_REF)));trims.set(buf,v);return v;
}
function hearAt(db){audio.trim=db;if(audio.analyser){audio.analyser.minDecibels=-100+db;audio.analyser.maxDecibels=-30+db;}}
function setPaused(v){if(v&&apSelecting)apCancelSelection();paused=v;lastTime=0;syncPlay();}
async function play(){
  if(!audio.buffer)throw Error('Load an audio file first (or use Mic / System)');
  if(audio.source){stopAudio(true);message('Paused audio');return;}
  stopLive();unlockAudio();audio.monitor.gain.value=1;
  const source=audio.context.createBufferSource();source.buffer=audio.buffer;source.loop=!!audio.loop;source.connect(audio.analyser);audio.source=source;hearAt(trimDb(audio.buffer));
  const offset=audio.offset%audio.buffer.duration;audio.startedAt=audio.context.currentTime;audio.offset=offset;
  source.onended=()=>{if(audio.source===source){audio.source=null;audio.offset=0;syncPlay();}};
  source.start(0,offset);syncPlay();message('Playing '+audio.name);updateAudioUI();
  await ensureRunning();
}
async function startLive(kind,getStream){
  if(audio.live?.kind===kind){stopLive();message(kind==='mic'?'Microphone off':'System audio off');return;}
  stopAudio();stopLive();unlockAudio();ownSound();
  if(!navigator.mediaDevices)throw Error('needs HTTPS or localhost');
  const stream=await getStream(),tracks=stream.getAudioTracks();
  stream.getVideoTracks().forEach(t=>{t.stop();stream.removeTrack(t);});
  if(!tracks.length){stream.getTracks().forEach(t=>t.stop());throw Error(kind==='system'?'no audio was shared · tick “Share system audio” (or share a tab with its audio)':'no microphone found');}
  const node=audio.context.createMediaStreamSource(stream);node.connect(audio.analyser);hearAt(0);audio.monitor.gain.value=0;
  audio.live={kind,stream,node};setPaused(false);updateAudioUI();
  tracks[0].addEventListener('ended',()=>{if(audio.live?.stream===stream){stopLive();message(kind==='mic'?'Microphone disconnected':'System audio sharing ended');}});
  await ensureRunning();
  audio.live.label=tracks[0].label||'';
  message(kind==='mic'?`Listening to ${tracks[0].label||'the microphone'}`:`System audio connected${LOOPBACK.test(tracks[0].label)?' via '+tracks[0].label:''} · the visuals follow whatever your computer plays`);
}
// Input devices: the chosen one is remembered. A loopback device (BlackHole, Loopback, VB-Cable, Stereo Mix…)
// carries the computer's sound, so System uses it directly: one click, no screen-share picker.
const RAW={echoCancellation:false,noiseSuppression:false,autoGainControl:false};
const LOOPBACK=/blackhole|loopback|soundflower|vb-?audio|vb-?cable|cable output|voicemeeter|stereo mix|what u hear|wave out|monitor of|aggregate|multi-output|background music|soundsource|audio hijack|ishowu/i;
let inputDevices=[];
const savedInput=()=>localStorage.getItem('ag.inputDevice')||'';
async function listInputs(){
  try{inputDevices=(await navigator.mediaDevices?.enumerateDevices()||[]).filter(d=>d.kind==='audioinput'&&d.deviceId&&d.deviceId!=='default'&&d.deviceId!=='communications');}catch{inputDevices=[];}
  const sel=$('inputDevice');if(!sel)return inputDevices;
  const cur=savedInput(),opts=[['','Default input'],...inputDevices.map((d,i)=>[d.deviceId,(d.label||'Input '+(i+1))+(LOOPBACK.test(d.label)?' · system audio':'')])];
  sel.replaceChildren(...opts.map(([v,t])=>{const o=el('option',null,t);o.value=v;return o;}));
  sel.value=opts.some(o=>o[0]===cur)?cur:'';
  return inputDevices;
}
navigator.mediaDevices?.addEventListener?.('devicechange',()=>listInputs());
const loopbackInput=()=>{const cur=inputDevices.find(d=>d.deviceId===savedInput());return cur&&LOOPBACK.test(cur.label)?cur:inputDevices.find(d=>LOOPBACK.test(d.label));};
async function inputStream(id){
  if(id)try{return await navigator.mediaDevices.getUserMedia({audio:{...RAW,deviceId:{exact:id}}});}catch(e){if(e.name==='NotAllowedError')throw e;}
  return navigator.mediaDevices.getUserMedia({audio:RAW});
}
const toggleMic=()=>startLive('mic',()=>inputStream(savedInput())).then(()=>listInputs());
const toggleSystem=async()=>{
  if(audio.live?.kind!=='system'&&navigator.mediaDevices?.enumerateDevices){await listInputs();const lb=loopbackInput();
    if(lb)return startLive('system',()=>inputStream(lb.deviceId));}
  return startLive('system',()=>{
  if(!navigator.mediaDevices.getDisplayMedia)throw Error('not supported in this browser · use desktop Chrome or Edge, or install a loopback device (BlackHole on Mac, VB-Cable on Windows)');
  message('Pick Entire screen and turn on “Share system audio” (or pick a tab and “Share tab audio”)');
  return navigator.mediaDevices.getDisplayMedia({audio:{suppressLocalAudioPlayback:false,echoCancellation:false,noiseSuppression:false,autoGainControl:false},video:true,systemAudio:'include',selfBrowserSurface:'exclude',monitorTypeSurfaces:'include'});
  });
};
const audioError=(label,e)=>message(`${label}: ${e.name==='NotAllowedError'?'permission denied · allow it in the address bar and try again':e.message}`,true);
// Demo signal: a 120 BPM groove so everything moves before audio is loaded.
// Demo signal: a 120 BPM groove with a music-like (dB-scaled, pink) spectrum so everything moves before audio is loaded.
const toByte=db=>Math.max(0,Math.min(255,(db+100)/70*255));
function musicDb(f,kick,hat,pad,i,t){
  const lf=Math.log2(Math.max(20,f)/200);
  return -40-8.5*Math.max(0,lf)+kick*16*Math.exp(-f/160)+pad*9*Math.exp(-((lf-1.8)**2)/2)+hat*12*Math.exp(-((lf-5.5)**2)/.8)+3*Math.sin(i*.37+t*3)+2*Math.sin(i*.071-t*1.7);
}
function demoSpectrum(t){
  const beatT=t%.5,kick=Math.exp(-beatT*9),hat=Math.exp(-((t+.25)%.5)*22),pad=.5+.3*Math.sin(t*.9)+.2*Math.sin(t*2.3),hz=A.rate/(BINS*2);
  for(let i=0;i<BINS;i++)A.freq[i]=toByte(musicDb(i*hz,kick,hat,pad,i,t)-(i<2?30:0));
  for(let i=0;i<A.wave.length;i++)A.wave[i]=kick*.8*Math.sin(i/48000*2*Math.PI*55)+pad*.15*Math.sin(i*.09+t);
}
function readAudio(t){
  A.live=!!(audio.analyser&&(audio.source||audio.live));
  if(exporting?.sound){const x=exporting.sound;A.live=true;A.rate=x.rate;A.freq.set(x.freq);A.wave.set(x.wave);if(exporting.trim){const g=10**(-exporting.trim/20);for(let i=0;i<A.wave.length;i++)A.wave[i]*=g;}}
  else if(A.live){A.rate=audio.context.sampleRate;audio.analyser.getByteFrequencyData(A.freq);audio.analyser.getFloatTimeDomainData(A.wave);if(audio.trim){const g=10**(-audio.trim/20);for(let i=0;i<A.wave.length;i++)A.wave[i]*=g;}}
  else if(DEMO_BEAT){A.rate=48000;demoSpectrum(t);}
  else{A.rate=48000;A.freq.fill(0);A.wave.fill(0);}
  A.bands=bandsOf(A.freq);
  const b=A.bands.bass;A.avg=A.avg*.95+b*.05;
  // Capped halfway to full scale so loud (near-saturated) bass still registers beats.
  if(b>Math.min(A.avg*1.25+.04,A.avg+(1-A.avg)*.5)&&t-A.lastBeat>.22){A.lastBeat=t;A.beat++;A.beatPulse=1;clockHit(t);}
  A.beatPulse*=.86;clock.now=t;if(t<clock.t0)clock.t0=t;
  // A loaded song's own map (analysed once, in the background) sets the tempo and puts the bars exactly where they are in the song.
  const ss=songSignal(),S=ss&&songOf(ss.buffer);songNow=null;
  if(S){songNow=songMap.at(S,ss.time,songPrev);songNow.map=S;songNow.time=ss.time;if(clock.source==='song'){clock.bpm=S.bpm;clock.t0=t-(ss.time-S.beat0);}}
  songPrev=ss?ss.time:-1;
}
// An external MIDI clock leads the beat clock while its ticks keep coming (Tempo: MIDI clock).
const midiClock={last:-1e9,bpm:0,beat:0};
sensors.onMidiClock(m=>{midiClock.last=performance.now();midiClock.beat=m.beat;if(m.bpm)midiClock.bpm=m.bpm;
  if(clock.source==='midi'&&midiClock.bpm){clock.bpm=Math.min(200,Math.max(60,midiClock.bpm));clock.t0=clock.now-m.beat*60/clock.bpm;}});
const songMaps=new WeakMap();let songNow=null,songPrev=-1;
function songOf(buffer){const m=songMaps.get(buffer);if(m)return m==='busy'?null:m;songMaps.set(buffer,'busy');
  setTimeout(()=>{try{songMaps.set(buffer,songMap.analyse(buffer));}catch(e){console.warn('Song analysis failed',e);}},0);return null;}
// Beat clock: counts beats and bars steadily at the song's tempo (from the gaps between detected beats, or Tap), nudged onto the beats.
// Resync makes now beat 1 of a bar. The mapping Autopilot changes looks on its bars.
const clock={bpm:120,t0:0,now:0,last:-1,gaps:[],taps:[],manual:false,source:'song'};
const clockBeat=(t=clock.now)=>(t-clock.t0)*clock.bpm/60;
function clockSet(bpm,t=clock.now){const b=clockBeat(t);clock.bpm=Math.min(200,Math.max(60,bpm));clock.t0=t-b*60/clock.bpm;}
function clockHit(t){const g=t-clock.last;clock.last=t;if(clock.manual||clock.source!=='beats'&&clockLocked())return;
  const gap=g>=.3&&g<=1?g:g/2>=.3&&g/2<=1?g/2:0;if(gap){clock.gaps.push(gap);if(clock.gaps.length>16)clock.gaps.shift();}
  if(clock.gaps.length>=4){const m=[...clock.gaps].sort((a,b)=>a-b)[clock.gaps.length>>1];if(Math.abs(60/m-clock.bpm)>1.5)clockSet(60/m,t);}
  const b=clockBeat(t),err=b-Math.round(b);clock.t0+=err*60/clock.bpm*.2;}
// Song: the song's own map leads while one plays; MIDI: an external clock (24 ticks a beat) leads; Beats: follow the detected beats.
const clockLocked=()=>clock.source==='song'&&!!songNow||clock.source==='midi'&&performance.now()-midiClock.last<1000;
function clockTap(){const t=clock.now;clock.taps=clock.taps.filter(x=>t-x<2.5);clock.taps.push(t);clock.manual=true;if(clock.source==='song')clock.source='beats';
  if(clock.taps.length>=2){const g=(t-clock.taps[0])/(clock.taps.length-1);clockSet(60/g,t);}const b=clockBeat(t);clock.t0+=(b-Math.round(b))*60/clock.bpm;}
function clockResync(){clock.t0=clock.now;}
function bandsOf(freq){
  const hz=A.rate/(BINS*2),band=(a,b)=>{let s=0,c=0;for(let i=Math.max(1,Math.floor(a/hz));i<Math.min(BINS,Math.ceil(b/hz));i++){s+=freq[i]/255;c++;}return c?s/c:0;};
  return {bass:band(30,250),mids:band(250,2500),high:band(2500,14000),full:band(30,14000)};
}
// The value on an "audio" wire. Unwired audio inputs hear the project sound.
// Amplify: a louder copy of an audio signal (spectrum and waveform, clipped like a real gain stage).
function ampSignal(a,g){
  // Spectrum bytes are dB-scaled (-100…-30 dB over 0…255): a gain shifts them; the float waveform scales.
  const f=new Uint8Array(a.freq.length),w=new Float32Array(a.wave.length),shift=g>0?20*Math.log10(g)*255/70:-255;
  for(let i=0;i<f.length;i++)f[i]=a.freq[i]?Math.max(0,Math.min(255,a.freq[i]+shift)):0;
  for(let i=0;i<w.length;i++)w[i]=Math.max(-1,Math.min(1,a.wave[i]*g));
  return {...a,freq:f,wave:w,bands:bandsOf(f),pulse:Math.min(1,(a.pulse??0)*g)};
}
// A loaded song travels with the signal so the original's engines can draw it the way the regular app does
// (each line is a slice of the whole song, scaled by the current loudness) instead of a live spectrum.
// Loaded songs are read like the classic app (whole-song lines); the tutorial's test track drives the visuals from its live spectrum.
const songSignal=()=>exporting?exporting.song:audio.buffer&&!audio.live&&audio.name!==TEST_TRACK?{buffer:audio.buffer,time:playhead()}:null;
const projectSignal=()=>({freq:A.freq,wave:A.wave,bands:A.bands,beat:A.beat,pulse:A.beatPulse,song:songSignal()});
// Pictures (image, video, camera) stay still until audio is wired in.
const SILENT={freq:new Uint8Array(BINS),wave:new Float32Array(2048),bands:{bass:0,mids:0,high:0,full:0},beat:0,pulse:0};
// An emitter driven by a number: a synthetic spectrum whose loudness follows the number.
function driveSpectrum(level,t){
  const freq=new Uint8Array(BINS),wave=new Float32Array(2048),hz=A.rate/(BINS*2),l=Math.max(0,level),gain=l>0?20*Math.log10(l):-100;
  for(let i=0;i<BINS;i++)freq[i]=toByte(musicDb(i*hz,Math.min(1,l),0,.5,i,t)+gain+6);
  for(let i=0;i<wave.length;i++)wave[i]=Math.min(1,l)*.7*Math.sin(i/48000*2*Math.PI*60);
  return {freq,wave};
}
const eqCache=new Map();
function eqGains(props){
  const key=JSON.stringify(props);if(eqCache.has(key))return eqCache.get(key);
  const g=new Float32Array(BINS),hz=A.rate/(BINS*2),logs=EQ_HZ.map(Math.log2);
  for(let i=0;i<BINS;i++){
    const lf=Math.log2(Math.max(16,i*hz));let k=0;while(k<logs.length-1&&lf>logs[k+1])k++;
    const t=Math.max(0,Math.min(1,(lf-logs[k])/((logs[k+1]??logs[k]+1)-logs[k]))),a=props[EQ_KEYS[k]],b=props[EQ_KEYS[Math.min(k+1,9)]];
    g[i]=(a+(b-a)*t)/100*props.gain/100;
  }
  if(eqCache.size>40)eqCache.clear();eqCache.set(key,g);return g;
}

// ---------- evaluation ----------
// Palette on pixels: gradient-map luminance through the palette, then blend over the source.
const lutCache=new Map();
function paletteLut(p){
  const {tone,simple}=paletteStops(p),key=p.mode+'|'+(p.mode==='solid'?p.solid:(p.mode==='simpleramp'?simple:tone).join());
  if(lutCache.has(key))return lutCache.get(key);
  const c=document.createElement('canvas');c.width=256;c.height=1;const x=c.getContext('2d',{willReadFrequently:true});
  if(p.mode==='solid'){x.fillStyle=p.solid;x.fillRect(0,0,256,1);}
  else{const stops=p.mode==='simpleramp'?simple:tone,gr=x.createLinearGradient(0,0,256,0);stops.forEach((s,i)=>gr.addColorStop(i/Math.max(1,stops.length-1),s));x.fillStyle=gr;x.fillRect(0,0,256,1);}
  const lut=x.getImageData(0,0,256,1).data;if(lutCache.size>64)lutCache.clear();lutCache.set(key,lut);return lut;
}
const mapped=new Map();
function recolor(id,src,p){
  const {canvas,ctx}=surface(id);if(!src)return canvas;
  if(!mapped.has(id)){const c=document.createElement('canvas');c.width=WIDTH;c.height=HEIGHT;mapped.set(id,c);}
  const m=mapped.get(id),mx=m.getContext('2d',{willReadFrequently:true}),lut=paletteLut(p);
  const replace=p.blend==='normal'&&p.mix>=1;
  const opaque=p.opacity>=1&&(!replace||lut.every((v,i)=>i%4!==3||v===255));
  return colorScene(src,canvas,()=>{
    mx.clearRect(0,0,WIDTH,HEIGHT);mx.drawImage(src,0,0,WIDTH,HEIGHT);
    const img=mx.getImageData(0,0,WIDTH,HEIGHT),d=img.data;
    for(let i=0;i<d.length;i+=4){const a=d[i+3];if(!a)continue;const l=((d[i]*54+d[i+1]*183+d[i+2]*19)>>8)*4;
      d[i]=lut[l];d[i+1]=lut[l+1];d[i+2]=lut[l+2];d[i+3]=a*lut[l+3]/255;}
    mx.putImageData(img,0,0);
    ctx.clearRect(0,0,WIDTH,HEIGHT);if(!replace)ctx.drawImage(src,0,0,WIDTH,HEIGHT);
    ctx.globalCompositeOperation=p.blend==='normal'?'source-over':p.blend;ctx.globalAlpha=p.mix;
    ctx.drawImage(m,0,0);
    if(p.opacity<1){ctx.globalCompositeOperation='destination-in';ctx.globalAlpha=Math.max(0,p.opacity);ctx.fillRect(0,0,WIDTH,HEIGHT);}
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
  },opaque);
}
function hueImage(id,src,deg){const {canvas,ctx}=surface(id);if(!src)return canvas;
  return colorScene(src,canvas,()=>{ctx.clearRect(0,0,WIDTH,HEIGHT);ctx.filter=`hue-rotate(${deg%360}deg)`;ctx.drawImage(src,0,0,WIDTH,HEIGHT);ctx.filter='none';});}
// Echo: the history drawn zoomed/rotated (one step), then — with Smooth — the new frame stamped at in-between
// zoom/rotation steps so it bridges the gap to the previous echo instead of leaving separate rings.
const xf=(ctx,zoom,rotate,f)=>{ctx.translate(WIDTH/2,HEIGHT/2);ctx.rotate(rotate*f*Math.PI/180);const z=Math.pow(zoom,f);ctx.scale(z,z);ctx.translate(-WIDTH/2,-HEIGHT/2);};
function echo(ctx,hist,{zoom=1,rotate=0,alpha=1,hue=0}){
  ctx.save();ctx.globalAlpha=alpha;xf(ctx,zoom,rotate,1);
  if(hue)ctx.filter=`hue-rotate(${hue}deg)`;
  ctx.drawImage(hist,0,0);ctx.restore();ctx.filter='none';
}
function bridge(ctx,src,{zoom=1,rotate=0,alpha=1,smooth=0}){
  const moving=Math.abs(zoom-1)>.002||Math.abs(rotate)>.05,steps=smooth>0&&moving?1+Math.round(smooth/100*7):1;
  ctx.save();ctx.globalCompositeOperation='lighten';
  for(let i=steps-1;i>=1;i--){const f=i/steps;ctx.save();ctx.globalAlpha=1-(1-alpha)*f;xf(ctx,zoom,rotate,f);ctx.drawImage(src,0,0,WIDTH,HEIGHT);ctx.restore();}
  ctx.globalAlpha=1;ctx.drawImage(src,0,0,WIDTH,HEIGHT);ctx.restore();
}
function surface(id){
  if(!surfaces.has(id)){const cv=document.createElement('canvas');cv.width=WIDTH;cv.height=HEIGHT;surfaces.set(id,cv);}
  const canvas=surfaces.get(id),ctx=canvas.getContext('2d');ctx.resetTransform();ctx.clearRect(0,0,WIDTH,HEIGHT);ctx.filter='none';ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
  setScene(canvas,null);
  return {canvas,ctx};
}
function colorScene(src,canvas,paint,opaque=true){
  paint();
  const meta=sceneOf(src);
  const {composition,lightingComposition,...base}=meta||{};
  if(meta)setScene(canvas,{...base,...(!opaque&&{opaque:null,
    roots:meta.roots.map(r=>r.kind==='geometry'?{...r,opaque:null}:r)}),
    refresh:()=>{meta.refresh?.();paint();}});
  return canvas;
}
function compositeInputs(id,canvas,ctx,inputs,mode,blendOf,occlusion=true,lighting=false){
  let images=inputs.filter(({img,alpha})=>img&&alpha>0);
  if(!images.length)return;
  if(mode==='source-over'){
    const expanded=[];
    for(const item of images){
      const composition=item.alpha===1&&(!blendOf?.get(item.img)||blendOf.get(item.img)==='source-over')&&sceneOf(item.img)?.composition;
      expanded.push(...(composition||[item]));
      if(expanded.length>LIMITS.edges*LIMITS.layers)throw Error('Too many shared scene contributors');
    }
    images=expanded;
  }
  const spatial=images.some(({img})=>sceneOf(img));
  if(spatial&&mode==='source-over'){
    const foreground=images.findIndex(({img})=>sceneOf(img)?.roots.some(r=>r.id!=='__ground'));
    const first=foreground<0?images.findIndex(({img})=>sceneOf(img)):foreground;
    images=images.map((item,i)=>sceneOf(item.img)?item:{...item,role:item.background?'background':item.role||(i<first?'background':'overlay')});
    images=[...images.filter(i=>!sceneOf(i.img)&&i.role==='background'),
      ...images.filter(i=>sceneOf(i.img)),...images.filter(i=>!sceneOf(i.img)&&i.role==='overlay')];
  }
  if(spatial&&occlusion){
    const excluded=new Set(images.filter(({alpha})=>alpha<1)
      .flatMap(({img})=>sceneOf(img)?.roots.filter(r=>r.kind==='geometry')||[]));
    occludeScene(images.map(({img})=>img),excluded);
  }
  const light=state.settings.lighting;
  if(lighting&&spatial&&mode==='source-over'&&(light.ambientOcclusion&&light.aoStrength>0||light.depthHaze&&light.hazeStrength>0)){
    const geometry=surface(id+':lightingGeometry');
    compositeInputs(id+':lightingGeometry',geometry.canvas,geometry.ctx,images.filter(({img})=>sceneOf(img)),mode,blendOf,false);
    let lit;
    if(images.some(({img})=>sceneOf(img)?.lightingComposition)){
      const target=surface(id+':litGeometry'),depth=sceneOf(geometry.canvas)?.depth;
      const shaded=images.filter(({img})=>sceneOf(img)).map((item,i)=>({...item,img:lightTree(id+':lightTree'+i,item.img,depth)}));
      compositeInputs(id+':litGeometry',target.canvas,target.ctx,shaded,mode,blendOf,false);
      lit=target.canvas;
    }else lit=shadeScene(id+':lighting',geometry.canvas,light,rigidChanged);
    colorScene(lit,canvas,()=>{
      ctx.clearRect(0,0,WIDTH,HEIGHT);
      const flat=role=>{
        for(const {img,alpha} of images.filter(i=>!sceneOf(i.img)&&i.role===role)){
          ctx.globalAlpha=alpha;ctx.globalCompositeOperation=blendOf?.get(img)||'source-over';ctx.drawImage(img,0,0);
        }
      };
      flat('background');ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.drawImage(lit,0,0);
      flat('overlay');ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
    });
    return;
  }
  const normal=spatial&&mode==='source-over'&&images.every(({img,alpha})=>
    alpha===1&&(!blendOf?.get(img)||blendOf.get(img)==='source-over'));
  let acc;
  if(normal){
    const lastSpatial=images.findLastIndex(({img})=>sceneOf(img));
    const shade=(image,i)=>lighting&&i===lastSpatial?shadeScene(id+':lighting',image,state.settings.lighting,rigidChanged):image;
    acc=shade(images[0].img,0);
    for(let i=1;i<images.length;i++){
      const next=surface(id+':scene'+i).canvas,img=images[i].img;
      if(!composeScene(id+':scene'+i,acc,img,next,true,rigidChanged)){const x=next.getContext('2d');x.drawImage(acc,0,0);x.drawImage(img,0,0);}
      acc=shade(next,i);
    }
  }else if(spatial){
    const depth=images.map(({img,alpha},i)=>{
      if(alpha===1||!sceneOf(img))return img;
      const {canvas:c,ctx:x}=surface(id+':weight'+i);
      return colorScene(img,c,()=>{x.clearRect(0,0,WIDTH,HEIGHT);x.drawImage(img,0,0);},false);
    });
    acc=depth[0];
    for(let i=1;i<depth.length;i++){
      const next=surface(id+':depth'+i).canvas;
      composeScene(id+':depth'+i,acc,depth[i],next,false,rigidChanged);acc=next;
    }
  }
  colorScene(acc,canvas,()=>{
    ctx.clearRect(0,0,WIDTH,HEIGHT);
    if(normal)ctx.drawImage(acc,0,0);
    else for(const [i,{img,alpha}] of images.entries()){
      ctx.globalAlpha=alpha;
      ctx.globalCompositeOperation=i?(blendOf?.get(img)||mode):'source-over';
      ctx.drawImage(img,0,0);
    }
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
  });
  if(spatial&&mode==='source-over'&&images.every(({img})=>!blendOf?.get(img)||blendOf.get(img)==='source-over')&&sceneOf(canvas))
    setScene(canvas,{...sceneOf(canvas),composition:images});
  if(spatial&&mode!=='source-over'&&images.some(({img})=>!sceneOf(img))&&sceneOf(canvas))
    setScene(canvas,{...sceneOf(canvas),lightingComposition:{images,mode,blendOf}});
}
function lightTree(id,image,depth){
  const meta=sceneOf(image),tree=meta?.lightingComposition||(meta?.composition?{images:meta.composition,mode:'source-over'}:null);
  if(!tree)return shadeScene(id,image,state.settings.lighting,rigidChanged,depth);
  const target=surface(id+':tree'),blends=tree.blendOf?new Map():undefined;
  const inputs=tree.images.map((item,i)=>{
    const img=lightTree(id+':child'+i,item.img,depth);
    if(blends)blends.set(img,tree.blendOf.get(item.img));
    return {...item,img};
  });
  compositeInputs(id+':tree',target.canvas,target.ctx,inputs,tree.mode,blends,false);
  return target.canvas;
}
// Text (Inputs): plain letters (font, weight, colour), scaled by the sound with Bounce. A picture, not an emitter.
function plainText(id,p,sig){
  const {canvas,ctx}=surface(id),txt=String(p.text||'').trim();if(!txt)return canvas;
  const lines=txt.split(/\n/),font=s=>`${p.weight} ${s}px "${p.font}", sans-serif`;
  ctx.font=font(100);const w=Math.max(...lines.map(l=>ctx.measureText(l).width),1);
  const size=Math.min(WIDTH*.84/w*100,HEIGHT*.7/lines.length/1.1)*(1+(p.bounce||0)/100*.35*(sig.bands?.full||0));
  ctx.font=font(size);ctx.fillStyle=p.color;ctx.textAlign='center';ctx.textBaseline='middle';
  lines.forEach((l,i)=>ctx.fillText(l,WIDTH/2,HEIGHT/2+(i-(lines.length-1)/2)*size*1.1));
  if(p.font==='Impact'&&p.weight!=='700'){// Impact has one weight: thin or thicken it like the EQ text does.
    ctx.lineJoin='round';ctx.globalCompositeOperation=p.weight==='400'?'destination-out':'source-over';ctx.strokeStyle=p.color;ctx.lineWidth=size*(p.weight==='400'?.07:.05);
    lines.forEach((l,i)=>ctx.strokeText(l,WIDTH/2,HEIGHT/2+(i-(lines.length-1)/2)*size*1.1));ctx.globalCompositeOperation='source-over';}
  return canvas;
}
// Tech Lines (Waveforms): one straight-line path on a lattice (only 0/45/90° runs, 45°/90° turns) that turns with
// the sound and never crosses itself (visited points and used diagonals are blocked; a move is only taken while the
// start stays reachable). After its turns it routes home, closes, fills solid, flashes, holds and starts again.
const TL_DIRS=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
function techLines(id,p,sig,dt){
  const {canvas,ctx}=surface(id),k=HEIGHT/1080,ah=HEIGHT*p.size/100,aw=p.area==='frame'?WIDTH*p.size/100:ah;
  // The spacing fits the area exactly, so corners land on fractional pixels (labels read like 431.2).
  const rows=Math.max(5,Math.round(ah/Math.max(4,p.grid*k))+1),g=ah/(rows-1),cols=Math.max(5,Math.floor(aw/g)+1),ox=(WIDTH-(cols-1)*g)/2,oy=(HEIGHT-(rows-1)*g)/2;
  const s=nstate(id,()=>({key:'',shape:0,beat:sig.beat,hit:false,marks:[],meter:0}));
  const key=cols+'x'+rows+'|'+g.toFixed(3),N=cols*rows;
  const at=(i,j)=>j*cols+i,inb=(i,j)=>i>=0&&j>=0&&i<cols&&j<rows;
  const free=(i,j,r)=>{for(let y=j-r;y<=j+r;y++)for(let x=i-r;x<=i+r;x++)if(!inb(x,y)||s.taken[at(x,y)])return false;return true;};
  // Finished shapes stay; each new shape starts in a free spot (room around it) and the canvas clears when it's full enough.
  const begin=()=>{s.occ=new Int32Array(N);s.diag=new Set();s.phase='draw';s.t=0;s.prog=0;s.run=0;s.turns=0;s.steps=1;s.len=0;s.home=null;s.due=0;s.next=undefined;s.marks=[];
    const spots=[];for(let j=3;j<rows-3;j++)for(let i=3;i<cols-3;i++)if(free(i,j,3))spots.push([i,j]);
    if(!spots.length||s.cover>=p.fill/100){s.phase='final';s.t=0;return;}
    [s.i,s.j]=spots[Math.floor(Math.random()*spots.length)];s.si=s.i;s.sj=s.j;s.occ[at(s.i,s.j)]=1;s.verts=[[s.i,s.j]];s.shape++;
    const dirs=[0,2,4,6].filter(d=>free(s.i+TL_DIRS[d][0]*3,s.j+TL_DIRS[d][1]*3,0));s.d=dirs.length?dirs[Math.floor(Math.random()*dirs.length)]:0;};
  const reset=()=>{s.key=key;s.taken=new Uint8Array(N);s.shapes=[];s.cover=0;begin();};
  if(s.key!==key)reset();
  const diagKey=(i,j,d)=>{const [dx,dy]=TL_DIRS[d];return dx&&dy?at(Math.min(i,i+dx),Math.min(j,j+dy)):-1;};
  const isStart=(i,j)=>i===s.si&&j===s.sj;
  const reachMax=Math.max(4,Math.round(p.reach/100*rows));
  // A step is legal into a free point (or the start, when closing) without crossing a used diagonal.
  // The start's surroundings stay a free doorway that only the way home may use, so the shape can always close.
  const legal=(i,j,d,closing)=>{const [dx,dy]=TL_DIRS[d],x=i+dx,y=j+dy;if(!inb(x,y)||s.taken[at(x,y)])return false;
    if(!closing&&(s.steps>2&&Math.max(Math.abs(x-s.si),Math.abs(y-s.sj))<=2||Math.max(Math.abs(x-s.si),Math.abs(y-s.sj))>reachMax))return false;
    if(s.occ[at(x,y)]&&!(closing&&isStart(x,y)))return false;const q=diagKey(i,j,d);return q<0||!s.diag.has(q);};
  // The free room (i,j) opens onto, or 0 when the start can no longer be reached from it.
  const reach=(i,j)=>{const seen=new Uint8Array(N),q=[at(i,j)];seen[q[0]]=1;let home=false;
    for(let h=0;h<q.length;h++){const c=q[h],ci=c%cols,cj=(c-ci)/cols;
      for(let d=0;d<8;d++){if(!legal(ci,cj,d,true))continue;const x=ci+TL_DIRS[d][0],y=cj+TL_DIRS[d][1];if(isStart(x,y)){home=true;continue;}const c2=at(x,y);if(!seen[c2]){seen[c2]=1;q.push(c2);}}}
    return home?q.length:0;};
  // Route home: cheapest path with only straight/45°/90° moves (turns cost extra so runs stay long).
  const route=wide=>{const cost=new Float32Array(N*8).fill(1e9),prev=new Int32Array(N*8).fill(-1),heap=[];
    const push=(c,v)=>{heap.push([v,c]);let x=heap.length-1;while(x){const pa=(x-1)>>1;if(heap[pa][0]<=heap[x][0])break;[heap[pa],heap[x]]=[heap[x],heap[pa]];x=pa;}};
    const pop=()=>{const top=heap[0],last=heap.pop();if(heap.length){heap[0]=last;let x=0;for(;;){const l=2*x+1,r=l+1;let m=x;if(l<heap.length&&heap[l][0]<heap[m][0])m=l;if(r<heap.length&&heap[r][0]<heap[m][0])m=r;if(m===x)break;[heap[m],heap[x]]=[heap[x],heap[m]];x=m;}}return top;};
    const s0=at(s.i,s.j)*8+s.d;cost[s0]=0;push(s0,0);
    while(heap.length){const [v,c]=pop();if(v>cost[c])continue;const d=c%8,cell=(c-d)/8,ci=cell%cols,cj=(cell-ci)/cols;
      for(const t of wide?[0,1,-1,2,-2,3,-3]:[0,1,-1,2,-2]){const nd=(d+t+8)%8;if(!legal(ci,cj,nd,true))continue;const x=ci+TL_DIRS[nd][0],y=cj+TL_DIRS[nd][1];
        if(isStart(x,y)){const m=[nd];for(let z=c;z!==s0;z=prev[z])m.push(z%8);return m.reverse();}
        const c2=at(x,y)*8+nd,v2=v+1+(t?Math.abs(t)*3:0);if(v2<cost[c2]){cost[c2]=v2;prev[c2]=c;push(c2,v2);}}}
    return wide?null:route(true);};
  // Closing: the shape's inside and outline (plus the Gap around it) become taken, so later shapes go around it.
  const close=()=>{s.verts.push([s.i,s.j]);s.phase='fill';s.t=0;s.shapes.push({pts:tlPoints(s.verts,ox,oy,g,p.chamfer/100,true),born:0});
    const V=s.verts,inside=(x,y)=>{let c=false;for(let a=0,b=V.length-1;a<V.length;b=a++){const [xa,ya]=V[a],[xb,yb]=V[b];if((ya>y)!==(yb>y)&&x<(xb-xa)*(y-ya)/(yb-ya)+xa)c=!c;}return c;};
    const mark=new Uint8Array(N);for(let j=0;j<rows;j++)for(let i=0;i<cols;i++)if(s.occ[at(i,j)]||inside(i,j))mark[at(i,j)]=1;
    const gap=Math.max(0,p.gap|0);for(let j=0;j<rows;j++)for(let i=0;i<cols;i++)if(mark[at(i,j)])for(let y=j-gap;y<=j+gap;y++)for(let x=i-gap;x<=i+gap;x++)if(inb(x,y))s.taken[at(x,y)]=1;
    let n=0;for(let c=0;c<N;c++)n+=s.taken[c];s.cover=n/N;};
  const step=d=>{const [dx,dy]=TL_DIRS[d];if(d!==s.d){s.verts.push([s.i,s.j]);s.turns++;s.run=0;s.d=d;}
    const q=diagKey(s.i,s.j,d);if(q>=0)s.diag.add(q);s.i+=dx;s.j+=dy;s.run++;s.steps++;s.len+=g*(dx&&dy?Math.SQRT2:1);
    if(isStart(s.i,s.j))close();else s.occ[at(s.i,s.j)]=s.steps;};
  // Sound: every hit (a beat, or the chosen band jumping past its threshold) turns the line at once (Turn chance),
  // and loudness sets how fast it draws, so silence crawls and a busy track zig-zags quickly.
  const lvl=p.react==='beat'?(sig.pulse??0):(sig.bands?.[p.react]??0);s.meter=Math.max(lvl,s.meter-dt*2);
  let hit=false;if(p.react==='beat'){if(sig.beat!==s.beat){s.beat=sig.beat;hit=true;}}
  else{const on=lvl>1-p.thresh/100*.85;hit=on&&!s.hit;s.hit=on;}
  if(hit&&Math.random()*100<p.sens)s.due=.35;else s.due=Math.max(0,s.due-dt);
  const decide=()=>{
    if(s.home){const d=s.home.shift();if(d!==undefined&&legal(s.i,s.j,d,true))return d;s.home=null;}
    if(s.turns>=p.turns){s.home=route();if(s.home?.length)return s.home.shift();return null;}
    // Only moves that keep the way home open and don't squeeze into a much smaller pocket than the best move.
    const room={};for(const t of [0,1,-1,2,-2,3,-3]){const d=(s.d+t+8)%8;room[t]=legal(s.i,s.j,d,false)?reach(s.i+TL_DIRS[d][0],s.j+TL_DIRS[d][1]):0;}
    const best=Math.max(...Object.values(room)),ok=t=>room[t]>0&&room[t]>=best*.5;
    if(s.steps<3&&ok(0))return s.d;
    if(s.turns>=4&&s.turns>=p.turns*.75&&Math.max(Math.abs(s.i-s.si),Math.abs(s.j-s.sj))<=4){s.home=route();if(s.home?.length)return s.home.shift();}
    const wantTurn=s.run>=p.minRun&&(s.due>0||Math.random()<p.wander/100*.15);
    const turns=[1,-1,2,-2].filter(ok);
    if((wantTurn||!ok(0))&&turns.length){const heard=s.due>0;s.due=0;
      // Hug: turns that run alongside earlier lines (not the last few steps) weigh more, so paths nest like insets.
      const w=turns.map(t=>{const d=(s.d+t+8)%8,x=s.i+TL_DIRS[d][0],y=s.j+TL_DIRS[d][1];let c=0;
        for(const [dx,dy] of TL_DIRS){const v=inb(x+dx,y+dy)?(s.occ[at(x+dx,y+dy)]||s.taken[at(x+dx,y+dy)]*1):0;if(v&&v<s.steps-3)c++;}return 1+c*p.hug/12;});
      let r=Math.random()*w.reduce((a,b)=>a+b,0),q=0;while(q<turns.length-1&&(r-=w[q])>0)q++;
      if(heard)s.marks.push({i:s.i,j:s.j,t:0});return (s.d+turns[q]+8)%8;}
    if(ok(0))return s.d;
    const sharp=[3,-3].filter(ok);if(sharp.length)return (s.d+sharp[Math.floor(Math.random()*sharp.length)]+8)%8;
    s.home=route();return s.home?.length?s.home.shift():null;};
  for(const m of s.marks)m.t+=dt;s.marks=s.marks.filter(m=>m.t<.6);for(const sh of s.shapes)sh.born+=dt;
  if(s.phase==='draw'){s.prog+=dt*p.speed*(.15+p.boost/100*Math.min(1.5,(sig.bands?.full??0)*2.5));
    let guard=0;while(s.prog>=1&&s.phase==='draw'&&guard++<200){s.prog-=1;if(s.next==null)s.next=decide();
      if(s.next===null){close();break;}step(s.next);s.next=s.phase==='draw'?decide():null;if(s.next===null&&s.phase==='draw')close();}}
  else if(s.phase==='fill'){s.t+=dt;if(s.t>=p.pause)begin();}
  else{s.t+=dt;if(s.t>p.flash*.14+p.hold+.5)reset();}
  // Drawing: the finished shapes solid (a touch brighter on each beat), then the live line, its labels and hit marks.
  const lw=Math.max(.5,p.line*k),col=p.color||'#ffffff',pulse=sig.pulse??0;ctx.lineJoin='miter';ctx.lineCap='butt';ctx.fillStyle=col;ctx.strokeStyle=col;
  const poly=pts=>{ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));};
  let all=1;if(s.phase==='final'){const t=s.t,fl=t<p.flash*.14;all=fl?(Math.floor(t/.07)%2?.15:1):Math.max(0,1-(t-p.flash*.14-p.hold)/.5);}
  for(const sh of s.shapes){const pop=sh.born<.12?(Math.floor(sh.born/.04)%2?.3:1):1;ctx.globalAlpha=all*pop*(.82+.18*pulse);poly(sh.pts);ctx.closePath();ctx.fill('evenodd');}
  ctx.globalAlpha=1;
  const head=s.phase==='draw'&&s.next!=null?[s.i+TL_DIRS[s.next][0]*Math.min(1,s.prog),s.j+TL_DIRS[s.next][1]*Math.min(1,s.prog)]:[s.i,s.j];
  if(s.phase==='draw'){ctx.lineWidth=lw;MV.lineDash(ctx,p.lineStyle,lw);poly(tlPoints([...s.verts,[s.i,s.j],head],ox,oy,g,p.chamfer/100,false));ctx.stroke();ctx.setLineDash([]);ctx.lineCap='butt';
    const hx=ox+head[0]*g,hy=oy+head[1]*g,r=(3+5*s.meter)*k;ctx.fillRect(hx-r/2,hy-r/2,r,r);
    for(const m of s.marks){const a=1-m.t/.6,x=ox+m.i*g,y=oy+m.j*g,r=(6+22*m.t)*k;ctx.globalAlpha=a;ctx.lineWidth=lw;ctx.strokeRect(x-r,y-r,r*2,r*2);ctx.beginPath();ctx.moveTo(x-r*1.6,y);ctx.lineTo(x+r*1.6,y);ctx.moveTo(x,y-r*1.6);ctx.lineTo(x,y+r*1.6);ctx.stroke();}
    ctx.globalAlpha=1;}
  const font=sz=>`600 ${sz}px "Helvetica Neue", Arial, sans-serif`;
  if(p.labels>0&&s.phase==='draw'){const sz=p.labels*k;ctx.font=font(sz);ctx.globalAlpha=.85;ctx.textAlign='center';ctx.textBaseline='bottom';
    for(const [i,j] of [...s.verts,[s.i,s.j]]){const x=ox+i*g,y=oy+j*g;ctx.fillText(x.toFixed(1),x,y-sz*1.3);ctx.fillText(y.toFixed(1),x,y-sz*.25);}ctx.globalAlpha=1;}
  if(p.hud){const sz=11*k,y=oy-g-sz*3,pad=(n,w)=>String(Math.round(n)).padStart(w,'0'),hx=ox+head[0]*g,hy=oy+head[1]*g,L=ox-g,R=ox+(cols-1)*g+g;
    ctx.font=font(sz);ctx.textBaseline='top';
    const two=(a,b,x,al)=>{ctx.textAlign=al;ctx.fillText(a,x,y);ctx.fillText(b,x,y+sz*1.15);};
    two('STATUS: '+({draw:s.home?'CLOSING':'DRAWING',fill:'FINISHED',final:'COMPLETE'})[s.phase],'ACTIVE: '+pad(s.shape,4)+'.SVG',L,'left');
    two(`GN: (X${hx.toFixed(1)}, Y${hy.toFixed(1)})`,'T-POINTS: '+pad(s.steps,5)+'  AREA: '+pad(s.cover*100,3)+'%',WIDTH/2,'center');
    two('TURNS: '+pad(s.turns,6),'PIXEL: '+pad(s.len,6),R,'right');
    // Signal meter under the status: what the line is listening to, lit on every hit.
    const lab=({beat:'BEATS',bass:'BASS',mids:'MIDS',high:'HIGHS',full:'LEVEL'})[p.react]||'',my=y+sz*2.6,mw=60*k;ctx.textAlign='left';ctx.fillText('SIGNAL: '+lab,L,my);
    const mx=L+ctx.measureText('SIGNAL: '+lab).width+6*k;ctx.lineWidth=k;ctx.strokeRect(mx,my+1*k,mw,sz*.8);ctx.fillRect(mx,my+1*k,mw*Math.min(1,s.meter),sz*.8);}
  return canvas;
}
// Strange Attractor (Waveforms · Math): thousands of points flowing through a chaotic 3D system (RK4), drawn as
// glowing trails. A band of the sound morphs the system's parameters (the HUD prints the live equations), loudness
// speeds the flow and the spin, and each beat kicks the points outward before the attractor pulls them back.
function strangeAttractor(id,p,sig,dt){
  const {canvas,ctx}=surface(id),k=HEIGHT/1080,sys=ATTRACTORS[p.system]||ATTRACTORS.lorenz,N=Math.max(50,Math.round(p.count)),full=sig.bands?.full??0;
  const s=nstate(id,()=>({key:'',beat:sig.beat,m:0,ang:0,kick:0,meter:0,t:0,steps:0,c:null,r:1,vref:0}));
  const lvl=sig.bands?.[p.react]??0;s.meter=Math.max(lvl,s.meter-dt*2);
  s.m+=(Math.min(1,lvl*1.6)*p.morph/100-s.m)*Math.min(1,dt*3);
  const prm=attractorParams(sys,s.m),key=p.system+'|'+N;
  if(s.key!==key){s.key=key;s.P=seedAttractor(sys,prm,N);s.X=new Float32Array(N*2);s.V=new Float32Array(N);s.c=null;s.Hn=0;}
  // Tails: each point keeps its last positions in 3D, re-projected every frame so they stay sharp while the view turns.
  // Resolution: tail samples per frame (the flow is split into that many chunks), so tails curve instead of zig-zagging.
  const RS=Math.max(1,Math.min(8,Math.round(p.res??2))),Hn=Math.max(2,Math.round((2+p.trail/100*30)*RS));
  if(s.Hn!==Hn||s.hist?.length!==N*Hn*3){s.Hn=Hn;s.hist=new Float32Array(N*Hn*3);for(let h=0;h<Hn;h++)s.hist.set(s.P,h*N*3);s.head=0;}
  const P=s.P,X=s.X,V=s.V,H=s.hist;
  // Fit: the centre and the radius holding most points, measured every frame over all points and eased over
  // a few seconds, so lobe switches, morphs and kicks never bob the frame.
  {const m=[0,0,0];for(let i=0;i<N*3;i+=3){m[0]+=P[i];m[1]+=P[i+1];m[2]+=P[i+2];}m[0]/=N;m[1]/=N;m[2]/=N;
    const d=new Float32Array(N);for(let i=0;i<N;i++)d[i]=Math.hypot(P[i*3]-m[0],P[i*3+1]-m[1],P[i*3+2]-m[2]);d.sort();const r=d[Math.floor(N*.96)]||1;
    if(!s.c){s.c=m;s.r=r;}else{const e=1-Math.exp(-dt*.5);for(let c=0;c<3;c++)s.c[c]+=(m[c]-s.c[c])*e;s.r+=(r-s.r)*e;}}
  if(sig.beat!==s.beat){s.beat=sig.beat;if(p.kick>0){s.kick=1;const push=p.kick/100*.25*s.r;
    for(let i=0;i<N;i++){const j=i*3,dx=P[j]-s.c[0],dy=P[j+1]-s.c[1],dz=P[j+2]-s.c[2],l=Math.hypot(dx,dy,dz)||1,a=push*Math.random()/l;P[j]+=dx*a;P[j+1]+=dy*a;P[j+2]+=dz*a;}}}
  s.kick=Math.max(0,s.kick-dt*3);
  // Flow: the system's own time step, sped up by Flow and loudness, in a few stable RK4 substeps.
  const span=dt*30*sys.dt*2.5*p.speed/40*(.3+p.boost/100*Math.min(1.5,full*2.5)),sub0=Math.max(1,Math.min(8,Math.ceil(span/(sys.dt*2.5)))),sub=Math.max(1,Math.ceil(sub0/RS)),h=span/(sub*RS);
  // Vibrate: the sound shakes each point off its route (only where it's drawn, so the flow itself never breaks):
  // its own direction and rate, a fast wobble scaled by the chosen band, with a jolt on each beat.
  if(s.ph?.length!==N*4){s.ph=new Float32Array(N*4);for(let i=0;i<N*4;i++)s.ph[i]=i%4===3?25+Math.random()*45:Math.random()*2-1;}
  const vl=sig.bands?.[p.vibeFrom]??full;s.vib=Math.max(Math.min(1.5,vl*2),(s.vib||0)-dt*4);
  const amp=p.vibrate/100*.07*s.r*(s.vib+s.kick*.5),PH=s.ph;
  for(let r=0;r<RS;r++){s.head=(s.head+1)%Hn;s.sn=(s.sn||0)+1;const hb=s.head*N*3,tt=s.t+dt*(r+1)/RS;
  for(let i=0;i<N;i++){const j=i*3;let v=0;for(let q=0;q<sub;q++)v=rk4(sys,prm,P,j,h);
    if(!(Math.abs(P[j])+Math.abs(P[j+1])+Math.abs(P[j+2])<1e4)){const o=((i+1+Math.floor(Math.random()*(N-1)))%N)*3;P[j]=P[o];P[j+1]=P[o+1];P[j+2]=P[o+2];for(let a=0;a<Hn;a++)H.set(P.subarray(j,j+3),a*N*3+j);}
    V[i]=Math.sqrt(v);if(amp>0){const q=i*4,w=amp*Math.sin(tt*PH[q+3]+i);H[hb+j]=P[j]+PH[q]*w;H[hb+j+1]=P[j+1]+PH[q+1]*w;H[hb+j+2]=P[j+2]+PH[q+2]*w;}else{H[hb+j]=P[j];H[hb+j+1]=P[j+1];H[hb+j+2]=P[j+2];}}}
  s.steps+=sub*RS;s.t+=dt;
  // View: spin about the vertical axis (loudness adds spin), then tilt, with a touch of perspective.
  s.ang+=dt*(p.spin+p.spinBoost/100*full*60)*Math.PI/180;
  const ca=Math.cos(s.ang),sa=Math.sin(s.ang),tl=p.tilt*Math.PI/180,ct=Math.cos(tl),st=Math.sin(tl),S=HEIGHT*p.size/100/2/(s.r*1.15),pers=p.depth/100*.45;
  const Q=s.Q?.length===N*Hn*2?s.Q:(s.Q=new Float32Array(N*Hn*2)),cx=s.c[0],cy=s.c[1],cz=s.c[2],W2=WIDTH/2,H2=HEIGHT/2;
  for(let a=0,o=0;a<N*Hn*3;a+=3,o+=2){const x=H[a]-cx,y=H[a+1]-cy,z=H[a+2]-cz,b=x*sa+y*ca,yy=b*ct-z*st,zz=b*st+z*ct,f=1/(1+yy/s.r*pers);Q[o]=W2+(x*ca-y*sa)*S*f;Q[o+1]=H2-zz*S*f;}
  for(let i=0;i<N;i++){X[i*2]=Q[(s.head*N+i)*2];X[i*2+1]=Q[(s.head*N+i)*2+1];}
  // Shade: each point gets a grey level from its speed or depth (Glow adds them up instead), and tails fade with
  // age, so a Palette after it spreads its whole ramp over the attractor rather than clipping dense parts to the top colour.
  const G=p.shade==='glow'?1:8,T=new Uint8Array(N);
  if(G>1){let vm=0;for(let i=0;i<N;i++)vm=Math.max(vm,V[i]);s.vref=s.vref?s.vref+(vm-s.vref)*(1-Math.exp(-dt*2)):vm;
    for(let i=0;i<N;i++){let t;if(p.shade==='depth'){const x=P[i*3]-cx,y=P[i*3+1]-cy,z=P[i*3+2]-cz,yy=(x*sa+y*ca)*ct-z*st;t=.5-yy/s.r*.5;}else t=V[i]/(s.vref*.8||1);
      T[i]=Math.max(0,Math.min(G-1,Math.floor(Math.max(0,Math.min(1,t))*G)));}}
  const rgb=(c=>{const h=/^#?([\da-f]{6})$/i.exec(c||'')?.[1]||'ffffff';return [0,2,4].map(o=>parseInt(h.slice(o,o+2),16));})(p.color);
  const B=5,glow=p.glow/100*(1+s.kick*.6),jump=HEIGHT*.25;ctx.globalCompositeOperation=G>1?'lighten':'lighter';ctx.lineWidth=Math.max(.5,p.line*k);ctx.lineCap='round';
  // Line style: each tail sample is on, off or a dot by its place in time, so dashes stay pinned to the trail.
  const PAT={dashed:[3,-2],long:[8,-3],dotted:[0,-2],dashdot:[4,-2,0,-2]}[p.lineStyle],pat=PAT&&[];
  if(pat)for(const v of PAT){if(v===0)pat.push(2);else for(let q=0;q<Math.abs(v)*RS;q++)pat.push(v>0?1:0);}
  for(let g=0;g<G;g++){const tone=G>1?.18+.82*(g+1)/G:1;ctx.strokeStyle=`rgb(${rgb.map(v=>Math.round(v*tone)).join(',')})`;
    for(let b=0;b<B;b++){const path=new Path2D(),dots=pat?new Path2D():null,a0=Math.floor(b*(Hn-1)/B),a1=Math.floor((b+1)*(Hn-1)/B);if(a1<=a0)continue;
      for(let a=a0;a<a1;a++){const n0=((s.head-a+Hn)%Hn)*N*2,n1=((s.head-a-1+Hn)%Hn)*N*2,code=pat?pat[(((s.sn-a)%pat.length)+pat.length)%pat.length]:1;if(!code)continue;
        for(let i=0;i<N;i++){if(T[i]!==g)continue;const x0=Q[n0+i*2],y0=Q[n0+i*2+1],x1=Q[n1+i*2],y1=Q[n1+i*2+1];if(Math.abs(x1-x0)+Math.abs(y1-y0)>jump)continue;if(code===2){dots.moveTo(x0,y0);dots.lineTo(x0+.01,y0);}else{path.moveTo(x0,y0);path.lineTo(x1,y1);}}}
      ctx.globalAlpha=Math.min(1,(G>1?.35+.65*glow:glow)*Math.pow(1-b/B,1.4));ctx.stroke(path);if(dots){const lw0=ctx.lineWidth;ctx.lineWidth=lw0*2.5;ctx.stroke(dots);ctx.lineWidth=lw0;}}}
  ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
  const col=p.color||'#ffffff',font=sz=>`600 ${sz}px "Helvetica Neue", Arial, sans-serif`,lw=Math.max(.5,k);ctx.fillStyle=col;ctx.strokeStyle=col;ctx.lineWidth=lw;
  // Probes: a few points followed with a crosshair and their live x, y, z.
  for(let n=0;n<Math.min(6,p.probes|0);n++){const i=Math.floor(n*N/Math.max(1,p.probes|0)),j=i*3,x=X[i*2],y=X[i*2+1],r=9*k,sz=11*k;
    if(x<0||y<0||x>WIDTH||y>HEIGHT)continue;ctx.globalAlpha=.9;ctx.strokeRect(x-r,y-r,r*2,r*2);ctx.beginPath();ctx.moveTo(x-r*1.8,y);ctx.lineTo(x-r,y);ctx.moveTo(x+r,y);ctx.lineTo(x+r*1.8,y);ctx.moveTo(x,y-r*1.8);ctx.lineTo(x,y-r);ctx.moveTo(x,y+r);ctx.lineTo(x,y+r*1.8);
    ctx.moveTo(x+r,y-r);ctx.lineTo(x+r*3,y-r*3);ctx.lineTo(x+r*3+60*k,y-r*3);ctx.stroke();ctx.font=font(sz);ctx.textAlign='left';const t2=`${P[j].toFixed(2)}, ${P[j+1].toFixed(2)}, ${P[j+2].toFixed(2)}`;
    
    ctx.textBaseline='bottom';ctx.fillText('P'+String(i).padStart(4,'0'),x+r*3,y-r*3-2*k);ctx.textBaseline='top';ctx.fillText(t2,x+r*3,y-r*3+3*k);}
  ctx.globalAlpha=1;
  if(p.hud){const sz=12*k,m=40*k,lh=sz*1.35,pad=(v,w)=>String(Math.round(v)).padStart(w,'0');ctx.font=font(sz);ctx.textBaseline='top';
    ctx.textAlign='left';const eq=sys.eq(prm);[`SYSTEM: ${sys.label.toUpperCase()} ATTRACTOR`,'',...eq,'',sys.names.map((nm,i)=>nm+' '+prm[i].toFixed(3)).join('   ')].forEach((l,i)=>ctx.fillText(l,m,m+i*lh));
    ctx.textAlign='right';[`PARTICLES: ${pad(N,5)}`,`Δt: ${(h||sys.dt).toFixed(4)} · RK4 × ${sub}`,`STEPS: ${pad(s.steps,8)}`,`T: ${s.t.toFixed(2).padStart(8,'0')}`].forEach((l,i)=>ctx.fillText(l,WIDTH-m,m+i*lh));
    // Bottom left: what morphs it, with a meter; bottom right: the view's axes.
    const lab=({bass:'BASS',mids:'MIDS',high:'HIGHS',full:'LEVEL'})[p.react]||'',y=HEIGHT-m-sz*2.4;ctx.textAlign='left';ctx.fillText('MORPH: '+lab,m,y);
    const mx=m+ctx.measureText('MORPH: '+lab).width+6*k,mw=70*k;ctx.strokeRect(mx,y+1*k,mw,sz*.8);ctx.fillRect(mx,y+1*k,mw*Math.min(1,s.meter),sz*.8);
    ctx.fillText(`MIX: ${pad(s.m*100,3)}%   KICK: ${s.kick>.5?'■':'□'}`,m,y+lh);
    const gx=WIDTH-m-40*k,gy=HEIGHT-m-40*k,L=32*k;ctx.textAlign='center';ctx.textBaseline='middle';
    for(const [nm,x,y,z] of [['X',1,0,0],['Y',0,1,0],['Z',0,0,1]]){const a=x*ca-y*sa,b=x*sa+y*ca,zz=b*st+z*ct;ctx.beginPath();ctx.moveTo(gx,gy);ctx.lineTo(gx+a*L,gy-zz*L);ctx.stroke();ctx.fillText(nm,gx+a*L*1.3,gy-zz*L*1.3);}}
  return canvas;
}
// Lattice vertices to pixels, with 90° (and sharper) corners cut by a chamfer of `ch` grid steps.
function tlPoints(verts,ox,oy,g,ch,closed){
  const P=verts.map(([i,j])=>[ox+i*g,oy+j*g]).filter((q,i,a)=>!i||q[0]!==a[i-1][0]||q[1]!==a[i-1][1]);
  if(closed&&P.length>1&&P[0][0]===P[P.length-1][0]&&P[0][1]===P[P.length-1][1])P.pop();
  const n=P.length;if(ch<=0||n<3)return P;const out=[];
  for(let i=0;i<n;i++){const b=P[i];if(!closed&&(i===0||i===n-1)){out.push(b);continue;}const a=P[(i+n-1)%n],c=P[(i+1)%n];
    const ux=a[0]-b[0],uy=a[1]-b[1],vx=c[0]-b[0],vy=c[1]-b[1],lu=Math.hypot(ux,uy),lv=Math.hypot(vx,vy),cos=(ux*vx+uy*vy)/(lu*lv);
    if(cos>-.5){const r=Math.min(ch*g,lu/2,lv/2);out.push([b[0]+ux/lu*r,b[1]+uy/lu*r],[b[0]+vx/lv*r,b[1]+vy/lv*r]);}else out.push(b);}
  return out;
}
// 3D text: the letters' outlines (traced from a large antialiased raster with marching squares, simplified),
// capped front and back with earcut and joined by smooth side walls (sharp corners stay crisp). y up, like an OBJ.
// raw goes to the original's 3D Object (it normalises it; edges are the outline wireframe); norm is for the Cloner / Normal render.
const textMeshes=new Map();
function traceOutlines(alpha,W,H){
  // alpha: (W+2)x(H+2) grid with a zero border. Points sit on grid edges, linearly interpolated at 0.5.
  const GW=W+2,GH=H+2,A=(x,y)=>alpha[y*GW+x],pt=new Map(),adj=new Map();
  const hId=(x,y)=>(y*GW+x)*2,vId=(x,y)=>(y*GW+x)*2+1;
  const hPt=(x,y)=>{const a=A(x,y),b=A(x+1,y);return [x+(.5-a)/(b-a),y];},vPt=(x,y)=>{const a=A(x,y),b=A(x,y+1);return [x,y+(.5-a)/(b-a)];};
  const link=(p,q)=>{for(const [i,j] of [[p,q],[q,p]]){const l=adj.get(i);if(l)l.push(j);else adj.set(i,[j]);}};
  for(let y=0;y<GH-1;y++)for(let x=0;x<GW-1;x++){
    const tl=A(x,y)>=.5,tr=A(x+1,y)>=.5,br=A(x+1,y+1)>=.5,bl=A(x,y+1)>=.5;
    if(tl===tr&&tr===br&&br===bl)continue;
    const T=hId(x,y),R=vId(x+1,y),B=hId(x,y+1),L=vId(x,y);
    if(tl!==tr&&!pt.has(T))pt.set(T,hPt(x,y));if(tr!==br&&!pt.has(R))pt.set(R,vPt(x+1,y));
    if(bl!==br&&!pt.has(B))pt.set(B,hPt(x,y+1));if(tl!==bl&&!pt.has(L))pt.set(L,vPt(x,y));
    const cut=[];if(tl!==tr)cut.push(T);if(tr!==br)cut.push(R);if(br!==bl)cut.push(B);if(bl!==tl)cut.push(L);
    if(cut.length===2){link(cut[0],cut[1]);continue;}
    // Saddle: isolate the two corners that differ from the cell centre.
    const mid=(A(x,y)+A(x+1,y)+A(x+1,y+1)+A(x,y+1))/4>=.5;
    if(tl!==mid){link(L,T);link(R,B);}else{link(T,R);link(B,L);}
  }
  const loops=[],seen=new Set();
  for(const start of adj.keys()){if(seen.has(start))continue;
    const loop=[];let prev=-1,cur=start;
    while(cur!==undefined&&!seen.has(cur)){seen.add(cur);loop.push(pt.get(cur));const n=adj.get(cur);const next=n[0]!==prev?n[0]:n[1];prev=cur;cur=next;}
    if(loop.length>=3)loops.push(loop);}
  return loops;
}
function simplifyLoop(pts,tol){
  // Douglas–Peucker on a closed loop, split at the point farthest from the first.
  let far=0,fd=-1;for(let i=1;i<pts.length;i++){const d=(pts[i][0]-pts[0][0])**2+(pts[i][1]-pts[0][1])**2;if(d>fd){fd=d;far=i;}}
  const keep=new Uint8Array(pts.length);keep[0]=keep[far]=1;
  const dp=(i,j)=>{const stack=[[i,j]];while(stack.length){const [a,b]=stack.pop(),A=pts[a],B=pts[b%pts.length],dx=B[0]-A[0],dy=B[1]-A[1],L=Math.hypot(dx,dy)||1;
    let m=-1,md=tol;for(let k=a+1;k<b;k++){const P=pts[k],d=Math.abs((P[0]-A[0])*dy-(P[1]-A[1])*dx)/L;if(d>md){md=d;m=k;}}
    if(m>=0){keep[m]=1;stack.push([a,m],[m,b]);}}};
  dp(0,far);dp(far,pts.length);
  return pts.filter((_,i)=>keep[i]);
}
const loopArea=l=>{let a=0;for(let i=0,j=l.length-1;i<l.length;j=i++)a+=(l[j][0]-l[i][0])*(l[j][1]+l[i][1]);return a/2;};
const insideLoop=(p,l)=>{let c=false;for(let i=0,j=l.length-1;i<l.length;j=i++){const a=l[i],b=l[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])c=!c;}return c;};
setTextMesher((words,font,depth)=>{
  const txt=String(words||'').trim()||' ',key=txt+'|'+font+'|'+depth;
  if(textMeshes.has(key))return textMeshes.get(key);
  const lines=txt.split(/\n/).slice(0,6),cv=document.createElement('canvas'),ctx=cv.getContext('2d',{willReadFrequently:true}),fs=150,f=`900 ${fs}px "${font}", sans-serif`;
  ctx.font=f;const tw=Math.ceil(Math.max(...lines.map(l=>ctx.measureText(l).width),1))+8,th=Math.ceil(lines.length*fs*1.1)+8;
  cv.width=Math.min(tw,2400);cv.height=th;ctx.font=f;ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';
  lines.forEach((l,i)=>ctx.fillText(l,cv.width/2,th/2+(i-(lines.length-1)/2)*fs*1.1,cv.width-8));
  const W=cv.width,H=th,px=ctx.getImageData(0,0,W,H).data,alpha=new Float32Array((W+2)*(H+2));
  for(let y=0;y<H;y++)for(let x=0;x<W;x++)alpha[(y+1)*(W+2)+x+1]=px[(y*W+x)*4+3]/255;
  // Outlines in y-up units: outer loops counter-clockwise, holes clockwise (nesting depth decides which is which).
  let loops=traceOutlines(alpha,W,H).map(l=>simplifyLoop(l,.45)).filter(l=>l.length>=3&&Math.abs(loopArea(l))>4).map(l=>l.map(([x,y])=>[x-1-W/2,H/2-(y-1)]));
  if(!loops.length){textMeshes.set(key,null);return null;}
  const areas=loops.map(l=>Math.abs(loopArea(l))),parent=loops.map((l,i)=>{let best=-1;loops.forEach((m,j)=>{if(j!==i&&areas[j]>areas[i]&&insideLoop(l[0],m)&&(best<0||areas[j]<areas[best]))best=j;});return best;});
  const depthOf=i=>{let d=0;for(let p=parent[i];p>=0;p=parent[p])d++;return d;};
  loops=loops.map((l,i)=>{const outer=depthOf(i)%2===0,ccw=loopArea(l)<0;return outer===ccw?l:l.slice().reverse();});
  const verts=[],faces=[],edges=[],dz=depth/100*fs/2;
  const tri=(a,b,c,n)=>{const A=verts[a],B=verts[b],C=verts[c],e1=[B[0]-A[0],B[1]-A[1],B[2]-A[2]],e2=[C[0]-A[0],C[1]-A[1],C[2]-A[2]];
    const d=(e1[1]*e2[2]-e1[2]*e2[1])*n[0]+(e1[2]*e2[0]-e1[0]*e2[2])*n[1]+(e1[0]*e2[1]-e1[1]*e2[0])*n[2];faces.push(d>=0?[a,b,c]:[a,c,b]);};
  // Caps: each outer loop with the holes directly inside it.
  loops.forEach((l,i)=>{if(depthOf(i)%2)return;
    const rings=[l,...loops.filter((m,j)=>parent[j]===i)],flat=[],holes=[];
    for(const r of rings){if(flat.length)holes.push(flat.length/2);for(const p of r)flat.push(p[0],p[1]);}
    const t=earcut(flat,holes);
    for(const z of [dz,-dz]){const o=verts.length;for(let k=0;k<flat.length;k+=2)verts.push([flat[k],flat[k+1],z]);
      for(let k=0;k<t.length;k+=3)tri(o+t[k],o+t[k+1],o+t[k+2],[0,0,Math.sign(z)]);}
  });
  // Side walls: one vertex pair per outline point, two where the outline turns sharply (crisp corners).
  for(const l of loops){const n=l.length,dir=i=>{const a=l[(i+n)%n],b=l[(i+1)%n],L=Math.hypot(b[0]-a[0],b[1]-a[1])||1;return [(b[0]-a[0])/L,(b[1]-a[1])/L];};
    const pairs=[];
    for(let i=0;i<n;i++){const d0=dir(i-1),d1=dir(i),sharp=d0[0]*d1[0]+d0[1]*d1[1]<.8,o=verts.length;
      verts.push([l[i][0],l[i][1],dz],[l[i][0],l[i][1],-dz]);
      if(sharp){verts.push([l[i][0],l[i][1],dz],[l[i][0],l[i][1],-dz]);pairs.push({in:o,out:o+2,sharp});}else pairs.push({in:o,out:o,sharp});
      // The wireframe keeps depth lines at corners and every few points on curves.
      if(sharp||i%6===0)edges.push([o,o+1]);}
    for(let i=0;i<n;i++){const a=pairs[i].out,b=pairs[(i+1)%n].in,d=dir(i),nm=[d[1],-d[0],0];
      tri(a,b,b+1,nm);tri(a,b+1,a+1,nm);edges.push([a,b],[a+1,b+1]);}
  }
  let mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9];for(const v of verts)for(let k=0;k<3;k++){mn[k]=Math.min(mn[k],v[k]);mx[k]=Math.max(mx[k],v[k]);}
  const sc=Math.max(mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2])||1,nv=verts.map(v=>[(v[0]-(mn[0]+mx[0])/2)/sc*2,-(v[1]-(mn[1]+mx[1])/2)/sc*2,-(v[2]-(mn[2]+mx[2])/2)/sc*2]);
  const nm=nv.map(()=>[0,0,0]);for(const t of faces){const [a,b,c]=t.map(i=>nv[i]),e1=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],e2=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
    const n=[e1[1]*e2[2]-e1[2]*e2[1],e1[2]*e2[0]-e1[0]*e2[2],e1[0]*e2[1]-e1[1]*e2[0]];for(const i of t)for(let k=0;k<3;k++)nm[i][k]+=n[k];}
  const m={norm:{verts:nv,faces,edges,normals:nm.map(v=>{const l=Math.hypot(...v)||1;return v.map(x=>x/l);})}};
  if(textMeshes.size>24)textMeshes.delete(textMeshes.keys().next().value);
  textMeshes.set(key,m);return m;
});
// Built-in mask: keep the picture only where the mask is bright (Brightness) or drawn (Alpha); Invert keeps the rest.
let maskTmp=null;
function maskInto(canvas,m){
  let k=m.img;
  if(m.by!=='alpha'){
    maskTmp||=document.createElement('canvas');const w=WIDTH>>1,h=HEIGHT>>1;if(maskTmp.width!==w||maskTmp.height!==h){maskTmp.width=w;maskTmp.height=h;}
    const c=maskTmp.getContext('2d',{willReadFrequently:true});c.clearRect(0,0,w,h);c.drawImage(m.img,0,0,w,h);
    const d=c.getImageData(0,0,w,h),a=d.data;
    for(let i=0;i<a.length;i+=4){const l=(a[i]*.299+a[i+1]*.587+a[i+2]*.114)*a[i+3]/255;a[i]=a[i+1]=a[i+2]=255;a[i+3]=Math.min(255,l*1.15);}
    c.putImageData(d,0,0);k=maskTmp;
  }
  const ctx=canvas.getContext('2d');ctx.save();ctx.resetTransform();ctx.globalCompositeOperation=m.inv?'destination-out':'destination-in';
  if(m.f)ctx.filter=`blur(${m.f}px)`;ctx.drawImage(k,0,0,canvas.width,canvas.height);ctx.restore();
}
// Glitch: slices, RGB split, blocks and stutter on a rendered frame, scaled by how hard the sound hits (g.k, 0–1).
let glitchTmp=null;const glitchHist=new Map();
function glitchInto(canvas,g){
  const W=canvas.width,H=canvas.height,ctx=canvas.getContext('2d');
  let hist=glitchHist.get(g.id);if(!hist||hist.width!==W||hist.height!==H){hist=document.createElement('canvas');hist.width=W;hist.height=H;glitchHist.set(g.id,hist);}
  const hc=hist.getContext('2d');
  if(g.k>.003){
    let seed=(g.seed*2654435761>>>0)||1;const rnd=()=>{seed^=seed<<13;seed>>>=0;seed^=seed>>>17;seed^=seed<<5;seed>>>=0;return seed/4294967296;};
    glitchTmp||=document.createElement('canvas');if(glitchTmp.width!==W||glitchTmp.height!==H){glitchTmp.width=W;glitchTmp.height=H;}
    const tc=glitchTmp.getContext('2d');tc.clearRect(0,0,W,H);tc.drawImage(canvas,0,0);
    ctx.save();ctx.resetTransform();
    // Stutter: bands of the previous frame stay frozen.
    const st=Math.round(g.stutter/100*g.k*6);for(let i=0;i<st;i++){const y=rnd()*H,h=(.02+rnd()*.12)*H;ctx.clearRect(0,y,W,h);ctx.drawImage(hist,0,y,W,h,0,y,W,h);}
    // Blocks: rectangles copied from elsewhere in the frame.
    const nb=Math.round(g.blocks/100*g.k*18);
    for(let i=0;i<nb;i++){const w=(.04+rnd()*.25)*W,h=(.01+rnd()*.08)*H,sx=rnd()*(W-w),sy=rnd()*(H-h),dx=Math.min(W-w,Math.max(0,sx+(rnd()-.5)*W*.3)),dy=Math.min(H-h,Math.max(0,sy+(rnd()-.5)*H*.1));
      ctx.clearRect(dx,dy,w,h);ctx.drawImage(glitchTmp,sx,sy,w,h,dx,dy,w,h);}
    ctx.restore();
    // Slices and RGB split, drawn on the GPU (no pixel readback): shifted strips, then each colour channel offset and added back.
    const ns=Math.round(g.slices/100*g.k*14),rs=g.rgb/100*g.k;
    if(ns||rs){
      tc.clearRect(0,0,W,H);tc.drawImage(canvas,0,0);
      ctx.save();ctx.resetTransform();
      for(let i=0;i<ns;i++){const y=Math.floor(rnd()*H),h=Math.max(1,Math.floor((.005+rnd()*.07)*H)),dx=Math.round((rnd()-.5)*2*W*.12*g.k);ctx.clearRect(0,y,W,h);ctx.drawImage(glitchTmp,0,y,W,h,dx,y,W,h);if(dx>0)ctx.drawImage(glitchTmp,0,y,1,h,0,y,dx,h);else if(dx<0)ctx.drawImage(glitchTmp,W-1,y,1,h,W+dx,y,-dx,h);}
      ctx.restore();
      if(rs){
        tc.clearRect(0,0,W,H);tc.drawImage(canvas,0,0);
        const error=shaderInto(ctx,glitchTmp,RGB_SPLIT,{id:g.id+':rgb',knobs:[rs]});
        if(error)throw error;
      }
    }
  }
  // Stutter history: the last clean frame, refreshed now and then while glitching so it never goes stale.
  if(g.k<=.003||g.seed%4===0){hc.clearRect(0,0,W,H);hc.drawImage(canvas,0,0);}
}
function engineFor(id){if(!engines.has(id))engines.set(id,new EmitterEngine(id,m=>message(m,true,'render'),rigidChanged));return engines.get(id);}
let rigidRedrawPending=false;
function rigidChanged(){
  if(!paused||rigidRedrawPending)return;
  rigidRedrawPending=true;
  requestAnimationFrame(()=>{rigidRedrawPending=false;if(paused)draw(elapsed,0);});
}
function fxEngine(){
  for(const e of engines.values())if(e.status==='ready')return e;
  if(!engines.size)engineFor('__fx');return null;
}
const nstate=(id,init)=>{if(!nodeState.has(id))nodeState.set(id,init());return nodeState.get(id);};
const waves={sine:p=>.5+.5*Math.sin(p*2*Math.PI),triangle:p=>1-Math.abs((p%1)*2-1),saw:p=>p%1,square:p=>(p%1)<.5?1:0};
// Preview: one node's picture fills the viewport instead of the composition (not saved; Esc or V again returns).
let previewId=null,previewImg=null;
const canPreview=n=>!!n&&Object.values(TYPES[n.type].outputs).some(t=>VISUAL_OUT.has(t));
const VISUAL_OUT=new Set(['image','shape']);
function setPreview(id){
  previewId=previewId===id?null:id;const n=previewId&&graph().nodes.find(m=>m.id===previewId);
  document.querySelectorAll('.node').forEach(e=>e.classList.toggle('previewing',e.dataset.id===previewId));
  const b=$('previewBadge');if(b){b.hidden=!previewId;b.querySelector('span').textContent=previewId?'Previewing '+(n?nodeTitle(n):'node'):'';}
  if(id!==null)message(previewId?`Previewing ${n?nodeTitle(n):'node'} — V or Esc returns to the output`:'Showing the output');
}
function toggleBypass(ids){
  const g=graph(),list=ids.map(id=>g.nodes.find(n=>n.id===id)).filter(n=>n&&n.type!=='output');if(!list.length)return;
  const on=!list.every(n=>n.bypass);
  edit((p,g)=>{for(const n of g.nodes)if(ids.includes(n.id)&&n.type!=='output'){if(on)n.bypass=true;else delete n.bypass;}},on?'Bypassed':'Enabled');
}
// Bypass: each output passes on the first input of the same kind (pictures to pictures, numbers to numbers);
// a bypassed emitter or source with nothing to pass draws an empty frame so the chain after it keeps running.
const VISUAL=new Set(['image','shape','visual','source']);let blankCv=null;
function blank(){if(!blankCv||blankCv.width!==WIDTH||blankCv.height!==HEIGHT){blankCv=document.createElement('canvas');blankCv.width=WIDTH;blankCv.height=HEIGHT;}return blankCv;}
function passThrough(n,input,asImage){
  const t=TYPES[n.type],ins=t.engine?[]:Object.entries(t.inputs),r={};
  for(const [key,type] of Object.entries(t.outputs)){
    const vis=VISUAL.has(type),from=ins.find(([,t])=>vis?VISUAL.has(t):t===type);
    const v=from?input(n,from[0]):undefined;
    if(v!==undefined)r[key]=type==='image'?asImage(v,n.id)||blank():v;else if(vis)r[key]=blank();
  }
  return r;
}
// A previewed node that doesn't feed the Output still runs, with whatever feeds it (failures there never stop the layer).
function previewExtra(g,plan){
  if(!previewId||!g.nodes.some(n=>n.id===previewId)||plan.some(n=>n.id===previewId))return null;
  const have=new Set(plan.map(n=>n.id)),extra=new Set([previewId]),queue=[previewId];
  for(let i=0;i<queue.length;i++)for(const e of g.edges)if(e.to===queue[i]&&!have.has(e.from)&&!extra.has(e.from)){extra.add(e.from);queue.push(e.from);}
  return extra;
}
function execute(g,time,dt,collisions,colliderIds,nextColliders,sceneCamera){
  layerView.delete(g.id);layerZoom.delete(g.id);layerBlend.delete(g.id);
  const performanceSettings=state.settings?.performance;
  const sceneGround={...SCENE_GROUND,...state.settings?.ground,shadows:state.settings.lighting.shadows};
  // blendOf: a visual source's Compositing blend, carried with its picture to the Merge or layer stack that lays it over others.
  const outputs=new Map(),byInput=new Map(g.edges.map(e=>[e.to+':'+e.input,e])),rendered=new Map(),sourceSnapshots=new Map(),blendOf=new Map();let image=null;
  const input=(n,key)=>{const e=byInput.get(n.id+':'+key);return e?outputs.get(e.from)?.[e.out]:undefined;};
  const props=n=>{
    const p={...n.props};
    if(n.auto)for(const k of n.auto){const s=TYPES[n.type].props[k];if(s){p[k]=autoDrift(s,p[k],n.id+k,autoClock);autoValues.set(n.id+':'+k,p[k]);}}
    for(const [k,s] of Object.entries(TYPES[n.type].props))if(s.kind==='number'&&!s.noPort&&byInput.has(n.id+':'+k))p[k]=modulate(s,p[k],input(n,k));
    if(n.type==='palette'){const live=input(n,'colors');if(Array.isArray(live)&&live.length>1)p.stops=live.map(c=>({c,a:1,auto:false}));}
    const evaluated=n.type==='palette'?paletteAuto(p,n.id,autoClock):p;
    frameProperties.set(n.id,evaluated);return evaluated;
  };
  // A shape becomes an image by rendering its emitter with the accumulated overrides.
  const asImage=(v,consumer)=>{
    if(!v||v instanceof HTMLCanvasElement)return v;
    const volume=v.job.mode==='simfluid3d';
    const shared=!!sceneCamera&&(volume||v.job.sceneObject||v.job.mode==='simcloner'||v.job.mode==='simsplat'||v.job.mode==='simparticles'&&v.mods?._sim?.pSpace==='3d');
    if(shared){sharedViewLayers.add(g.id);sharedRenderers.add(v.emitter.id);}
    const mods=shared?{...applyShapeNode('camera3d',sceneCamera,v.mods),_sceneYaw:sceneCamera.yaw}:v.mods;
    const view=shared?{...VIEW0,px:sceneCamera.px||0,py:sceneCamera.py||0}:g.view;
    const placement=groundPlacements.get(v.emitter.id),placementSource=engines.get(v.emitter.id)?.w?.__agScene;
    if(placement&&placementSource?.nativeBounds){
      groundPlacements.delete(v.emitter.id);
      const current=findNode(v.emitter.id),ground=state.settings.ground;
      if(current?.props.moveY===placement.y&&ground.enabled){
        const bottom=placementSource.nativeBounds.min[1];
        if(!Number.isFinite(bottom))throw Error('Cloner has no valid ground-placement geometry');
        const y=current.props.moveY+ground.height+placement.gap-bottom,range=TYPES.cloner.props.moveY;
        if(y<range.min-.0001||y>range.max+.0001)message('Cloner is too tall for automatic ground placement. Reduce count, spacing or scale.',true);
        else{
          current.props.moveY=Math.max(range.min,Math.min(range.max,y));
          v.job.objectTransform.position[1]=current.props.moveY;
          queueMicrotask(()=>{renderUI();rigidChanged();});
        }
      }
    }
    const key=v.emitter.id+'|'+JSON.stringify(v.mods)+'|'+v.hue+'|'+(v.amp??1)+(v.mask?'|'+v.mask.key:'')+'|'+(v.comp?.o??100)+'|'+!!v.job.sharedScene+'|'+!!v.job.wantSource+'|'+(v.job.surfaceFlowTime!=null);
    const wantCollision=colliderIds.has(v.emitter.id),wantBounds=groundPlacements.has(v.emitter.id);
    if(rendered.has(key)){const poses=sourceSnapshots.get(key);Object.assign(v,poses);if(poses.collider)nextColliders.set(v.emitter.id,poses.collider);return rendered.get(key);}
    const physics=rigidProps(v.emitter,mods);
    const e=engineFor(v.emitter.id),job={...v.job,mods,hue:v.hue,view,wantCollision,wantBounds,sharedCamera:!!shared,renderOnly:paused,paused,
      environment:state.settings?.environment??null,ground:{...sceneGround,...(sceneCamera?{visible:false,shadowOnly:sceneGround.visible&&sceneGround.shadows}:{})},
      onGeometry:wantBounds?rigidChanged:null,
      rigid:physics?{id:v.emitter.id,world:rigidWorld,props:physics,mods,audio:v.job.audio,object:v.job.sceneObject,onUpdate:rigidChanged}:null,
      wantDepth:!!v.job.sceneObject||v.job.mode==='simcloner'&&mods?._sceneYaw!=null||v.job.sharedScene||!!shared&&v.job.mode==='simparticles'},
      out=e.draw(job,performanceSettings);
    if(e.viewMode)layerView.set(g.id,e.viewMode);
    if(e.viewZoom&&e.viewZoom!==1)layerZoom.set(g.id,e.viewZoom);
    if(!out)return null;
    const sourceApi=e.w.__agScene;
    v.gpuSurface=null;
    if(!volume&&sourceApi.sourceValid){
      const c=surface(consumer+':surface').canvas;c.width=sourceApi.source.width;c.height=sourceApi.source.height;
      c.getContext('2d').imageSmoothingEnabled=false;c.getContext('2d').drawImage(sourceApi.source,0,0);
      v.gpuSurface={image:c,key:v.emitter.id+':'+sourceApi.sourceEpoch,token:sourceApi.sourceSerial,time};
    }
    v.meshSurface=job.wantSource?sourceApi.surfaceMesh:null;v.surfaceMapper=job.wantSource?sourceApi.mapper():null;
    const collider=wantCollision?sourceApi.colliderMesh(job.sceneObject):null;
    if(wantBounds&&sourceApi.boundsError)throw Error('Cloner placement: '+sourceApi.boundsError);
    if(collider)nextColliders.set(v.emitter.id,collider);
    sourceSnapshots.set(key,{gpuSurface:v.gpuSurface,meshSurface:v.meshSurface,surfaceMapper:v.surfaceMapper,collider});
    const {canvas,ctx}=surface(consumer+':r');
    let root=null;
    const capture=out=>{
    ctx.resetTransform();ctx.clearRect(0,0,WIDTH,HEIGHT);ctx.globalCompositeOperation='source-over';
    // Renderers that ignore the classic deformers (simulations, Cloner, Growth...) get them as an image warp.
    ctx.globalAlpha=(v.comp?.o??100)/100;
    if(!(needsWarp(v.mods)&&e.w?.AG_LAYOUT_NA?.rowRipple?.includes(e.mode)&&warpInto(ctx,out,v.mods,time,e.w?.agPond?.drops('def'))))ctx.drawImage(out,0,0,WIDTH,HEIGHT);
    ctx.globalAlpha=1;if(v.comp?.b&&v.comp.b!=='source-over')blendOf.set(canvas,v.comp.b);
    if(v.mask)maskInto(canvas,v.mask);
    const sym=v.mods?._symmetryMode;
    if(sym&&sym!=='none'&&e.mode?.startsWith('sim')&&e.w?.applySymmetry){const sc=e.w.applySymmetry(canvas,sym,v.mods._symGap||0,'proSym');ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(sc,0,0);}
    if(volume){
      const cm=mods,camera=shared?sceneSignature(sceneCamera):JSON.stringify([(cm.pG3Yaw||0)+(cm._sceneYaw??0),cm.pG3Tilt??18,cm.pG3Zoom??(job.sharedScene?55:100),cm.pG3Focal??28,cm.pG3Orbit||0,cm.pG3OrbitSnd||0,view||{}]);
      const {canvas:depth,ctx:x}=surface(consumer+':depth');x.clearRect(0,0,WIDTH,HEIGHT);x.imageSmoothingEnabled=false;x.drawImage(e.fluid.depthCanvas,0,0,WIDTH,HEIGHT);
      if(v.mask)maskInto(depth,v.mask);
      if(!root)root={id:consumer,camera,kind:'particles',depth,occlusion:'',
        refresh:maps=>{const out=e.draw({...job,renderOnly:true,occluders:maps},performanceSettings);if(out)capture(out);}};
      setScene(canvas,{camera,distance:e.fluid.distance,depth,opaque:null,roots:[root]});
    }else if(e.w.__agScene.valid){
      const depth=surface(consumer+':depth').canvas,opaque=surface(consumer+':opaque').canvas;
      for(const [c,raw] of [[depth,e.w.__agScene.depth],[opaque,e.w.__agScene.opaque]]){
        c.getContext('2d').imageSmoothingEnabled=false;c.getContext('2d').drawImage(raw,0,0,WIDTH,HEIGHT);
        if(v.mask)maskInto(c,v.mask);
        if(sym&&sym!=='none'&&e.w.applySymmetry){const sc=e.w.applySymmetry(c,sym,v.mods._symGap||0,'proDepth'+(c===opaque?'o':'d'));const x=c.getContext('2d');x.clearRect(0,0,WIDTH,HEIGHT);x.drawImage(sc,0,0);}
      }
      const common=job.sceneObject||job.sharedScene||job.emitObject,cm=mods||{},camera=shared?sceneSignature(sceneCamera):JSON.stringify([(cm.pG3Yaw||0)+(cm._sceneYaw??0),cm.pG3Tilt??18,cm.pG3Zoom??(common?55:100),cm.pG3Focal??28,cm.pG3Orbit||0,cm.pG3OrbitSnd||0,view||{}]);
      const particles=e.mode==='simparticles';
      if(!root)root={id:consumer,camera,kind:particles?'particles':'geometry',depth,opaque:particles||(v.comp?.o??100)<100?null:opaque,occlusion:'',
        refresh:maps=>{const out=e.draw({...job,renderOnly:true,occluders:maps},performanceSettings);if(out)capture(out);}};
      setScene(canvas,{camera,distance:e.w.__agScene.distance,depth,opaque:root.opaque,roots:[root]});
    }
    };
    capture(out);
    rendered.set(key,canvas);return canvas;
  };
  const need=(n,key,label)=>{const v=input(n,key);if(v===undefined){nodeErrors.add(n.id);throw Error(`${g.name}: connect ${label} to ${TYPES[n.type].label}`);}return v;};
  const plan=plans.get(g.id)||[],extra=previewExtra(g,plan);
  for(const n of extra?order(g).filter(n=>plan.includes(n)||extra.has(n.id)):plan){try{
    const t=TYPES[n.type],p=props(n);let r={};
    if(n.bypass)r=passThrough(n,input,asImage);
    else if(t.engine){
      const sig=input(n,'audio')??(t.category==='inputs'?SILENT:projectSignal()),driven=byInput.has(n.id+':drive');let freq=sig.freq,wave=sig.wave;
      if(driven){const d=driveSpectrum(Math.max(0,input(n,'drive')??0),time);freq=d.freq;wave=d.wave;}
      const lvl=driven?Math.max(0,input(n,'drive')??0):sig.bands.bass,spec=engineSpec(n);
      const emit=n.type==='gpuParticles'&&byInput.get(n.id+':emit'),mesh=emit&&meshEmitter(g,emit);
      spec.wiredEmit=!!emit;
      let opts=p.opts;
      if(n.auto)for(const k of n.auto){if(!k.startsWith('opt:'))continue;const id=k.slice(4),range=engines.get(n.id)?.optRange(jobOf(n),id);
        if(range){if(opts===p.opts)opts={...opts};opts[id]=autoDrift(range,opts[id]??range.value,n.id+k,autoClock);autoValues.set(n.id+':'+k,opts[id]);}}
      for(const e of g.edges)if(e.to===n.id&&OPT_PORT.test(e.input)){
        const id=e.input.slice(4),range=engines.get(n.id)?.optRange(jobOf(n),id);
        if(range){if(opts===p.opts)opts={...opts};opts[id]=modulate(range,opts[id]??range.value,input(n,e.input));}
      }
      r.shape={emitter:n,comp:{o:p.compOpacity??100,b:p.compBlend??'source-over'},mods:{...geoMods(p),...(spec.mode==='simfluid3d'||p.look?._colorMode||p.look?._toneStops?{}:MEDIA_KIND[n.type]==='image'||MEDIA_KIND[n.type]==='video'?GRAY_MEDIA:GRAY)},hue:0,job:{...spec,label:nodeTitle(n),opts,chips:p.chips,look:p.look,response:{intensity:p.intensity,punch:p.punch,release:p.release,dynamics:p.dynamics},text:p.text,audio:{freq,wave,rate:A.rate,song:driven?null:sig.song||null,drive:{bass:lvl,beat:driven?lvl:sig.pulse}}}};
      if(n.type==='templateMorph'){r.shape.mods={};r.shape.job.templateMorph={from:p.from,to:p.to,mix:p.mix};}
      if(n.type==='waveform3d'){const e=engines.get(n.id);if(e?.anim&&p.mode==='model')e.animate(time,p.animSpeed,p.clip-1);r.object=objectOf({...p,size:p.size*p.scale/100},e?.mediaKind==='object'&&e.w?.objModelData);r.object.faceted=p.shading==='flat';r.shape.job.faceted=r.object.faceted;r.shape.object=r.object;r.shape.job.sceneObject=r.object;if(p.render==='normal'){cloneObjects([r.object],SINGLE,r.shape);Object.assign(r.shape.mods,{pG3Zoom:55,pG3ScX:0,pG3ScY:0,pG3ScZ:0});}}
      if(n.type==='cloner'){const objs=['object','object2','object3'].map(k=>input(n,k)).filter(Boolean);r.shape.job.faceted=objs.some(o=>o.faceted);cloneObjects(objs,p,r.shape);}
      if(n.type==='waveform3d'||n.type==='cloner'){
        const rotation=n.type==='cloner'?[p.rotX,p.rotY,p.rotZ]:[p.tilt,p.turn,-p.rotation];
        r.shape.job.objectTransform={position:['X','Y','Z'].map(a=>p['move'+a]||0),rotation};
        Object.assign(r.shape.mods,{_zoom:100,_dragRotX:0,_dragRotY:0,_rotation:0,pG3GrX:rotation[0],pG3GrY:rotation[1],pG3GrZ:rotation[2]});
      }
      if(n.type==='cloner')r.shape.job.paletteBy=p.paletteBy;
      if(n.type==='waveform3d'&&p.render==='normal'&&(p.mode!=='model'||p.modelMaterials==='palette'))
        r.shape.job.paletteMapping={mode:p.paletteMap,axis:p.paletteAxis,tiling:p.paletteTiling,offset:p.paletteOffset,rotation:p.paletteRotation,primitive:r.object.prim?r.object.shape:null};
      const key=n.type==='gpuParticles'&&SIM_SOURCE[p.mode],eng=key&&engines.get(n.id);
      const source=!emit&&key&&eng?.simSource(r.shape.job,key);
      const particles3d=n.type==='gpuParticles'&&spatialParticles(p,mesh,emit,source);
      if(particles3d)r.shape.job.particlePose={
        position:['X','Y','Z'].map(a=>p['move'+a]),
        rotation:['X','Y','Z'].map(a=>p['rot'+a]),
        scale:['X','Y','Z'].map(a=>p['scale'+a]/100*p.uniformScale/100)};
      const fluid3d=n.type==='gpuParticles'&&p.mode==='simfluid3d';
      if(source==='image')r.shape.job.emitAsset=nodeState.get(n.id+':emitImage')?.asset??null;
      if(source==='camera'){
        const cam=emitterCameras.get(n.id),video=cam?.media.el,now=performance.now();
        if(cam?.media.ready()&&(!cam.asset||now-cam.at>=100)){
          cam.asset=eng.w.agEmitterImageAsset(video,video.videoWidth,video.videoHeight,'Webcam',true);cam.at=now;
        }
        // Feed the shared camera samples through the image input, without toggling the iframe's webcam effects.
        r.shape.mods._sim={...r.shape.mods._sim,[key]:'image'};
        r.shape.job.emitAsset=cam?.asset?.points.length?cam.asset:null;
      }
      if(emit){
        // 3D particles take mesh geometry; other simulations sample the source's live render.
        const src=emit,v=input(n,'emit');
        let shape=src.out==='object'?outputs.get(src.from)?.shape:v;
        const object=src.out==='object'?v:shape?.object;
        if(fluid3d){
          if(mesh&&shape?.emitter){
            shape={...shape,job:{...shape.job,wantSource:true}};
            asImage(shape,n.id+'e');
            if(shape.meshSurface)r.shape.job.emitObject={object:{mesh:shape.meshSurface}};
            else if(object&&shape.surfaceMapper)r.shape.job.emitObject={object,mapper:shape.surfaceMapper};
            for(const k of ['pG3Yaw','pG3Tilt','pG3Zoom','pG3Focal','pG3Orbit','pG3OrbitSnd','_sceneYaw'])if(shape.mods[k]!=null)r.shape.mods[k]=shape.mods[k];
            r.shape.job.flatFluid=EMPTY_FLUID_SOURCE;
          }else{
            const img=asImage(shape,n.id+'e');
            r.shape.job.flatFluid=(img&&emitterAsset(nstate(n.id+':emit',()=>({name:'Picture'})),img,time))?.points??EMPTY_FLUID_SOURCE;
          }
        }else if(particles3d&&mesh){
          if(!v||(!object&&shape?.job?.mode!=='simcloner'))throw Error('The 3D emitter object is not ready');
          if(shape?.emitter){
            const flow=p.particleSurfaceFlow?time:null;
            if(shape.job.wantSource&&(shape.job.surfaceFlowTime!=null)!==(flow!=null))shape={...shape,job:{...shape.job}};
            Object.assign(shape.job,{wantSource:true,surfaceFlowTime:flow});
            asImage(shape,n.id+'e');
            r.shape.job.particleBounds=engines.get(shape.emitter.id)?.w?.__agScene.boundsRadius;
          }
          for(const k of ['pG3Yaw','pG3Tilt','pG3Zoom','pG3Focal','pG3Orbit','pG3OrbitSnd','pG3Dof','pG3Focus','_sceneYaw'])if(shape?.mods?.[k]!=null)r.shape.mods[k]=shape.mods[k];
          if(r.shape.mods.pG3Zoom==null)r.shape.mods.pG3Zoom=object?55:100;
          r.shape.job.emitSurface=shape?.gpuSurface;
          if(shape?.meshSurface)r.shape.job.emitObject={object:{mesh:shape.meshSurface}};
          else if(object&&shape?.surfaceMapper&&!shape.gpuSurface)r.shape.job.emitObject={object,mapper:shape.surfaceMapper};
          if(!r.shape.job.emitSurface&&!r.shape.job.emitObject)r.shape.mods._sim={...r.shape.mods._sim,pEmit:'image'};
        }else{
          const img=key&&asImage(src.out==='object'?outputs.get(src.from)?.shape:v,n.id+'e');
          const a=img&&emitterAsset(nstate(n.id+':emit',()=>({name:'Picture'})),img,time);
          if(key){r.shape.mods._sim={...r.shape.mods._sim,[key]:'image',emitColor:p.emitColors==='palette'?'palette':'source'};r.shape.job.emitAsset=a??null;}
        }
      }
      if(fluid3d){
        r.shape.job.audio.drive.fluid=driven?lvl:sig.bands[p.fluidBand];
        Object.assign(r.shape.job,{fluid:p,dt,time,frame:drawSeq,collisions,sharedScene:!!(sceneCamera||mesh||colliderIds.size)});
      }
      if(particles3d){r.shape.mods._sim={...r.shape.mods._sim,pSpace:'3d'};r.shape.job.particleDepth=p.particleDepth;r.shape.job.particleSpread=mesh?p.particleSpread:0;r.shape.job.particleTime=time;
        r.shape.job.particleFloorSize=p.particleFloor?p.particleFloorSize:0;
        if(state.layers.some(l=>l.visible&&l.nodes.some(n=>n.type==='waveform3d'||n.type==='cloner')))r.shape.job.sharedScene=true;
        r.shape.job.collisions=collisions;
        r.shape.job.particleResponse=mesh?p.particleResponse:'sound';r.shape.job.particleSurfaceFlow=!!mesh&&p.particleSurfaceFlow;}
      else if(n.type==='gpuParticles'&&p.mode==='simparticles')r.shape.mods._sim={...r.shape.mods._sim,pSpace:'2d'};
    }else switch(n.type){
      case 'image':case 'video':case 'camera':{
        const m=mediaOf(n),{canvas,ctx}=surface(n.id);
        if(drawMedia(m,ctx,WIDTH,HEIGHT,p,input(n,'audio'),time)){analyse(m,canvas,time);r.palette=m.palette;r.brightness=m.brightness;if(n.type!=='image')r.motion=m.motion;}
        else{r.brightness=0;r.motion=0;}
        r.image=canvas;break;}
      case 'plainText':r.image=plainText(n.id,p,input(n,'audio')??SILENT);break;
      case 'ocean':case 'iceField':case 'grassField':case 'mountains':{
        const {canvas,ctx}=surface(n.id),depth=surface(n.id+':depth'),st=nstate(n.id,()=>({})),kind=LANDSCAPES[n.type];
        advanceLandscape(st,p,input(n,'audio')??projectSignal(),paused?0:dt,time,kind);
        const distance=drawLandscape(ctx,WIDTH,HEIGHT,kind,p,st,sceneCamera,{depth:depth.ctx,
          environment:state.settings.environment,depthOfField:performanceSettings?.dof,motionBlur:performanceSettings?.motionBlur,shadows:state.settings.lighting.shadows});
        sharedViewLayers.add(g.id);
        const opacity=p.compOpacity/100;
        if(opacity<1){ctx.globalCompositeOperation='destination-in';ctx.fillStyle=`rgba(0,0,0,${opacity})`;ctx.fillRect(0,0,WIDTH,HEIGHT);ctx.globalCompositeOperation='source-over';}
        const camera=sceneSignature(sceneCamera),opaque=opacity===1?depth.canvas:null;
        if(opacity>0)setScene(canvas,{camera,distance,depth:depth.canvas,opaque,
          roots:[{id:n.id,camera,kind:'geometry',depth:depth.canvas,opaque}]});
        if(p.compBlend!=='source-over')blendOf.set(canvas,p.compBlend);
        r.image=canvas;break;}
      case 'attractor':{const c=strangeAttractor(n.id,p,input(n,'audio')??projectSignal(),dt),o=(p.compOpacity??100)/100;
        if(o<1){const x=c.getContext('2d');x.globalCompositeOperation='destination-in';x.fillStyle=`rgba(0,0,0,${o})`;x.fillRect(0,0,WIDTH,HEIGHT);x.globalCompositeOperation='source-over';}
        if(p.compBlend&&p.compBlend!=='source-over')blendOf.set(c,p.compBlend);r.image=c;break;}
      case 'epicycles':case 'polarPlot':case 'cellular':case 'oscilloscope':case 'radar':{const {canvas:c,ctx:x}=surface(n.id),o=(p.compOpacity??100)/100;
        MV[n.type](x,WIDTH,HEIGHT,nstate(n.id+':'+n.type,()=>({})),p,input(n,'audio')??projectSignal(),dt);
        if(o<1){x.globalCompositeOperation='destination-in';x.fillStyle=`rgba(0,0,0,${o})`;x.fillRect(0,0,WIDTH,HEIGHT);x.globalCompositeOperation='source-over';}
        if(p.compBlend&&p.compBlend!=='source-over')blendOf.set(c,p.compBlend);r.image=c;break;}
      case 'techLines':{const c=techLines(n.id,p,input(n,'audio')??projectSignal(),dt),o=(p.compOpacity??100)/100;
        if(o<1){const x=c.getContext('2d');x.globalCompositeOperation='destination-in';x.fillStyle=`rgba(0,0,0,${o})`;x.fillRect(0,0,WIDTH,HEIGHT);x.globalCompositeOperation='source-over';}
        if(p.compBlend&&p.compBlend!=='source-over')blendOf.set(c,p.compBlend);r.image=c;break;}
      case 'value':r.value=p.value;break;
      case 'oscillator':{const s=nstate(n.id,()=>({phase:0,v:0,next:0}));s.phase+=dt*p.rate;
        let w;if(p.wave==='random'){if(s.phase>=s.next){s.next=Math.floor(s.phase)+1;s.target=Math.random();}s.v+=((s.target??.5)-s.v)*Math.min(1,dt*8);w=s.v;}else w=waves[p.wave](s.phase);
        r.value=p.offset+p.depth*w;break;}
      case 'map':r.value=(input(n,'value')??0)*p.scale+p.offset;break;
      case 'smooth':{const s=nstate(n.id,()=>({v:0})),x=input(n,'value')??0,ms=x>s.v?p.attack:p.release;s.v+=(x-s.v)*(ms<=0?1:1-Math.exp(-dt*1000/ms));r.value=s.v;break;}
      case 'math':{const a=input(n,'a')??p.a,b=input(n,'b')??p.b;r.value={add:a+b,multiply:a*b,subtract:a-b,min:Math.min(a,b),max:Math.max(a,b)}[p.op];break;}
      case 'random':{const s=nstate(n.id,()=>({v:Math.random(),target:Math.random(),beat:A.beat,acc:0,gate:false})),trig=input(n,'trigger');s.acc+=dt;
        // A wired trigger replaces the beat/rate clock: a new value each time it rises above 0.5.
        const gate=trig!==undefined&&trig>.5,fire=trig!==undefined?gate&&!s.gate:p.trigger==='beat'?A.beat!==s.beat:s.acc>=1/p.rate;s.gate=gate;
        if(fire){s.beat=A.beat;s.acc=0;s.target=Math.random();}
        s.v+=(s.target-s.v)*(p.glide<=0?1:Math.min(1,dt*(1.2/p.glide)));r.value=s.v;break;}
      case 'audioIn':{const sig=projectSignal(),s=nstate(n.id,()=>({beat:A.beat,v:0}));
        if(sig.beat!==s.beat){s.beat=sig.beat;s.v=1;}else s.v*=Math.exp(-dt*1000/p.decay);
        r.audio=sig;r.level=sig.bands.full*p.gain;r.bass=sig.bands.bass*p.gain;r.mids=sig.bands.mids*p.gain;r.high=sig.bands.high*p.gain;r.beat=s.v*p.gain;break;}
      case 'computer':Object.assign(r,sensors.computer(p,dt));break;
      case 'clock':Object.assign(r,sensors.clock(p,nstate(n.id,()=>({})),dt));break;
      case 'pointer':Object.assign(r,sensors.pointer(p,dt));break;
      case 'liveData':Object.assign(r,liveData(p,nstate(n.id,()=>({})),dt));break;
      case 'midi':Object.assign(r,sensors.midiValues(p));break;
      case 'amplify':{const v=need(n,'in','something to amplify'),g2=p.gain;
        if(typeof v==='number')r.out=v*g2;
        else if(v instanceof HTMLCanvasElement){const {canvas,ctx}=surface(n.id);ctx.filter=`brightness(${g2})`;ctx.drawImage(v,0,0);ctx.filter='none';r.out=canvas;}
        else if(v.emitter){const a=v.job.audio,d=a.drive;
          const drive={bass:Math.min(1,d.bass*g2),beat:Math.min(1,d.beat*g2)};
          if(d.fluid!==undefined)drive.fluid=Math.min(1,d.fluid*g2);
          r.out={...v,amp:(v.amp??1)*g2,job:{...v.job,audio:{...a,...ampSignal({freq:a.freq,wave:a.wave},g2),drive}}};}
        else if(v.freq)r.out=ampSignal(v,g2);
        else r.out=v;
        break;}
      case 'audio':r.value=(input(n,'audio')??projectSignal()).bands[p.band]*p.gain;break;
      case 'beat':{const sig=input(n,'audio')??projectSignal(),s=nstate(n.id,()=>({beat:sig.beat,v:0}));if(sig.beat!==s.beat){s.beat=sig.beat;s.v=1;}else s.v*=Math.exp(-dt*1000/p.decay);r.value=s.v*p.gain;break;}
      case 'spectrum':{const sig=input(n,'audio')??projectSignal(),gains=eqGains(p),f=new Uint8Array(BINS);
        for(let i=0;i<BINS;i++)f[i]=Math.min(255,sig.freq[i]*gains[i]);
        // Beats stay with the source; levels follow the reshaped spectrum.
        r.audio={...sig,freq:f,bands:bandsOf(f)};break;}
      case 'background':{const {canvas,ctx}=surface(n.id);
        if(p.fill==='flat')ctx.fillStyle=p.c1;
        else{const gr=p.fill==='vertical'?ctx.createLinearGradient(0,0,0,HEIGHT):ctx.createRadialGradient(WIDTH/2,HEIGHT/2,0,WIDTH/2,HEIGHT/2,WIDTH*.6);gr.addColorStop(0,p.fill==='vertical'?p.c1:p.c2);gr.addColorStop(1,p.fill==='vertical'?p.c2:p.c1);ctx.fillStyle=gr;}
        ctx.fillRect(0,0,WIDTH,HEIGHT);r.image=canvas;break;}
      case 'effect':{const src=asImage(need(n,'image','an image'),n.id),{canvas,ctx}=surface(n.id);if(src){ctx.filter=filterFor(p.kind,p.amount);ctx.drawImage(src,0,0);ctx.filter='none';}r.image=canvas;break;}
      case 'aiModel':r.model={model:p.model,url:p.server};break;
      case 'aiPrompt':r.prompt={prompt:aiStyled(p.prompt,p.style),negative:p.negative,prompt2:aiStyled(p.prompt2,p.style),mix:p.mix};break;
      case 'aiPromptList':{
        // Steps through the lines on beats or seconds; while morphing it sends the old prompt with the new one as Morph.
        const list=String(p.prompts||'').split('\n').map(x=>x.trim()).filter(Boolean),k=list.length||1,s=nstate(n.id,()=>({i:0,prev:0,dir:1,beat:A.beat,at:time}));
        if(s.i>=k)s.i=s.prev=0;
        if(time<s.at)s.at=time;
        const due=p.advance==='seconds'?time-s.at>=p.every:A.beat-s.beat>=p.every;
        if(due&&k>1){s.prev=s.i;s.beat=A.beat;s.at=time;
          if(p.order==='random'){let j=Math.floor(Math.random()*(k-1));s.i=j>=s.i?j+1:j;}
          else if(p.order==='pingpong'){if(s.i+s.dir<0||s.i+s.dir>=k)s.dir*=-1;s.i+=s.dir;}
          else s.i=(s.i+1)%k;}
        const f=p.morph>0?Math.min(1,(time-s.at)/p.morph):1,e=f*f*(3-2*f),at=i=>aiStyled(list[i]||TYPES.aiPrompt.props.prompt.value,p.style);
        r.prompt=f<1&&s.prev!==s.i?{prompt:at(s.prev),prompt2:at(s.i),mix:e,negative:p.negative}:{prompt:at(s.i),prompt2:'',mix:0,negative:p.negative};
        r.index=s.i;break;}
      case 'aiControl':r.control={kind:p.kind,strength:p.strength,low:p.low,high:p.high};break;
      case 'aiRender':{
        let src=asImage(need(n,'image','a picture'),n.id+'i');const orig=src,m=input(n,'model')||{model:'sd-turbo',url:AI_DEFAULT_URL},
          pr=input(n,'prompt')||{prompt:TYPES.aiPrompt.props.prompt.value,negative:TYPES.aiPrompt.props.negative.value,prompt2:'',mix:0},
          st=nstate(n.id,()=>({}));
        // Dream: feed the last AI picture back in, slightly zoomed and turned, so it keeps evolving (Deforum-style).
        if(p.dream>0&&src&&st.acc){const d=surface(n.id+'d');d.ctx.drawImage(src,0,0);d.ctx.globalAlpha=p.dream;
          d.ctx.translate(WIDTH/2,HEIGHT/2);d.ctx.rotate(p.spin*Math.PI/180);d.ctx.scale(p.zoom,p.zoom);d.ctx.drawImage(st.acc,-WIDTH/2,-HEIGHT/2,WIDTH,HEIGHT);d.ctx.resetTransform();d.ctx.globalAlpha=1;src=d.canvas;}
        const seed=p.seed>=0&&p.reseed&&p.reseed!=='off'?p.seed+Math.floor(A.beat/(p.reseed==='bar'?4:1)):p.seed,
          img=aiRender(st,src,{url:m.url,model:m.model,...pr,strength:p.strength,steps:p.steps,seed,guidance:p.guidance,size:+p.size,control:input(n,'control')||{kind:'none',strength:0}}),{canvas,ctx}=surface(n.id);
        st.url=m.url;st.model=m.model;
        if(img){
          // Smooth: each frame eases the held picture towards the newest AI frame.
          if(!st.acc||st.acc.width!==WIDTH||st.acc.height!==HEIGHT){st.acc=document.createElement('canvas');st.acc.width=WIDTH;st.acc.height=HEIGHT;st.acc.getContext('2d').drawImage(img,0,0,WIDTH,HEIGHT);}
          const a=st.acc.getContext('2d');a.globalAlpha=Math.min(1,(1-p.smooth)*Math.min(4,dt*60));a.drawImage(img,0,0,WIDTH,HEIGHT);a.globalAlpha=1;ctx.drawImage(st.acc,0,0);
          if(orig&&p.mix>0){ctx.globalAlpha=p.mix;ctx.drawImage(orig,0,0);ctx.globalAlpha=1;}
        }else if(orig)ctx.drawImage(orig,0,0);
        r.image=canvas;break;}
      case 'cornerPin':{const src=asImage(need(n,'image','an image'),n.id),{canvas,ctx}=surface(n.id);
        const q=[[p.tlx,p.tly],[100+p.trx,p.try],[100+p.brx,100+p.bry],[p.blx,100+p.bly]].map(([x,y])=>[x*WIDTH/100,y*HEIGHT/100]);
        if(src)warpQuad(ctx,src,q);if(p.grid==='on')drawPinGrid(ctx,q);r.image=canvas;break;}
      case 'liquidGlass':{const src=asImage(need(n,'image','an image'),n.id),{canvas,ctx}=surface(n.id);
        // Raw bass and beat jump every frame and made the blobs flicker: ease them (quick swell, slow settle).
        const k='glass:'+n.id,sm=nodeState.get(k)||{bass:A.bands.bass,beat:0,t:time},dt=Math.min(.1,Math.max(0,time-sm.t)),ease=(v,to)=>v+(to-v)*(1-Math.exp(-dt*(to>v?6:4)));
        sm.bass=ease(sm.bass,A.bands.bass);sm.beat=ease(sm.beat,A.beatPulse);sm.t=time;nodeState.set(k,sm);
        if(src&&!glassInto(ctx,src,p,time,{bass:sm.bass,beat:sm.beat}))ctx.drawImage(src,0,0);r.image=canvas;break;}
      case 'blend':{const a=asImage(need(n,'a','image A'),n.id+'a'),b=asImage(need(n,'b','image B'),n.id+'b'),{canvas,ctx}=surface(n.id);
        compositeInputs(n.id,canvas,ctx,[{img:a,alpha:1},{img:b,alpha:p.mix}],p.mode);r.image=canvas;break;}
      case 'merge':{const {canvas,ctx}=surface(n.id),images=[];
        for(const k of ['a','b','c','d']){const v=input(n,k);if(v===undefined)continue;
          if(v?.job?.mode==='simparticles'&&v.mods?._sim?.pSpace==='3d')v.job.sharedScene=true;
          const img=asImage(v,n.id+k),source=g.nodes.find(m=>m.id===byInput.get(n.id+':'+k)?.from);
          if(img){frameImages.set(n.id+':'+k,{canvas:img,blend:blendOf.get(img)});images.push({img,alpha:p[k],background:source?.type==='background'});}}
        // A Merge with nothing arriving yet passes a transparent picture instead of failing the layer.
        compositeInputs(n.id,canvas,ctx,images,p.mode,blendOf);r.image=canvas;break;}
      case 'mask':{const src=asImage(need(n,'image','an image'),n.id+'i'),m=asImage(need(n,'mask','a mask image'),n.id+'m'),{canvas,ctx}=surface(n.id);
        if(src){ctx.drawImage(src,0,0);if(m){ctx.globalCompositeOperation=p.invert?'destination-out':'destination-in';if(p.feather)ctx.filter=`blur(${p.feather}px)`;ctx.drawImage(m,0,0);ctx.filter='none';ctx.globalCompositeOperation='source-over';}}
        r.image=canvas;break;}
      case 'feedback':{const src=asImage(need(n,'image','an image'),n.id),{canvas,ctx}=surface(n.id);
        const hist=nstate(n.id,()=>{const c=document.createElement('canvas');c.width=WIDTH;c.height=HEIGHT;return {c};}),hc=hist.c.getContext('2d');
        const look={zoom:p.zoom,rotate:p.rotate,alpha:p.decay,hue:p.hue,smooth:p.smooth??0};echo(ctx,hist.c,look);
        if(src)bridge(ctx,src,look);hc.clearRect(0,0,WIDTH,HEIGHT);hc.drawImage(canvas,0,0);r.image=canvas;break;}
      case 'imageTransform':{const src=asImage(need(n,'image','an image'),n.id),{canvas,ctx}=surface(n.id);
        if(src){ctx.globalAlpha=p.opacity;ctx.translate(WIDTH/2+p.x*WIDTH/200,HEIGHT/2+p.y*HEIGHT/200);ctx.rotate((p.rotate+p.spin*time)*Math.PI/180);ctx.scale(p.scale,p.scale);ctx.drawImage(src,-WIDTH/2,-HEIGHT/2);ctx.resetTransform();ctx.globalAlpha=1;}
        r.image=canvas;break;}
      case 'layerIn':{const target=state.layers[p.layer-1];if(!target){nodeErrors.add(n.id);throw Error(`${g.name}: there is no layer ${p.layer}`);}
        if(target.id===g.id){nodeErrors.add(n.id);throw Error(`${g.name}: a Layer node cannot show its own layer`);}
        const {canvas,ctx}=surface(n.id),source=layerImages.get(target.id);if(source)ctx.drawImage(source,0,0);
        r.image=canvas;break;}
      case 'cutter':{const src=asImage(need(n,'image','an image'),n.id),sig=input(n,'audio')??projectSignal(),st=nstate(n.id+':cut',cutter.createState),{canvas,ctx}=surface(n.id);
        lastValues.set(n.id,cutter.render(ctx,src,st,p,sig,time,dt,WIDTH,HEIGHT));r.image=canvas;break;}
      case 'glitch':case 'strobe':{const src=asImage(need(n,'image','an image'),n.id),sig=input(n,'audio')??projectSignal(),st=nstate(n.id+':hit',()=>({beat:sig.beat,v:0,seed:1,last:-1,count:0,flash:-9,armed:true,step:-1}));
        const b=sig.bands||{},level=p.react==='bass'?b.bass:p.react==='high'?Math.min(1,(b.high||0)*1.6):b.full,th=p.threshold/100,newBeat=sig.beat!==st.beat;st.beat=sig.beat;
        const {canvas,ctx}=surface(n.id);ctx.clearRect(0,0,WIDTH,HEIGHT);if(src)ctx.drawImage(src,0,0,WIDTH,HEIGHT);
        let k;
        if(n.type==='glitch'){
          if(newBeat&&p.react==='beat')st.v=1;
          const raw=p.react==='always'?1:p.react==='beat'?st.v:level;
          if(p.react==='beat')st.v*=Math.exp(-dt*1000/p.decay);
          k=p.amount/100*Math.max(0,((raw||0)-th)/(1-th));
          const step=Math.floor(time*p.speed);if(step!==st.last){st.last=step;st.seed=(st.seed*1103515245+12345+step)>>>0;}
          glitchInto(canvas,{id:n.id,k,seed:st.seed,slices:p.slices,rgb:p.rgb,blocks:p.blocks,stutter:p.stutter});
        }else{
          // Strobe: discrete flashes (beats counted by Every, a band crossing the threshold, or a steady rate) that fade over Decay.
          let hit=false;
          if(p.react==='beat'){if(newBeat&&++st.count%(+p.every||1)===0)hit=true;}
          else if(p.react==='tempo'){const step=Math.floor(time*p.rate);if(step!==st.step){st.step=step;hit=true;}}
          else{const on=(level||0)>th;if(on&&st.armed)hit=true;if(on)st.armed=false;else if((level||0)<th*.8)st.armed=true;}
          if(hit&&(!p.safe||time-st.flash>=1/3-1e-3)){st.v=1;st.flash=time;}
          k=p.amount/100*st.v;st.v*=Math.exp(-dt*1000/p.decay);if(st.v<.004)st.v=0;
          if(k>.003){ctx.save();ctx.globalAlpha=Math.min(1,k);
            if(p.style==='invert'){ctx.globalCompositeOperation='difference';ctx.fillStyle='#fff';}else ctx.fillStyle=p.style==='blackout'?'#000':p.color;
            ctx.fillRect(0,0,WIDTH,HEIGHT);ctx.restore();}
        }
        r.image=canvas;lastValues.set(n.id,k);break;}
      case 'motionBlur':{const src=asImage(need(n,'image','an image'),n.id),sig=input(n,'audio')??projectSignal(),b=sig.bands||{};
        const {canvas,ctx}=surface(n.id),st=nstate(n.id+':mb',()=>({ring:[],head:0,acc:null,amt:0}));
        const lvl=p.react==='always'?1:p.react==='beat'?sig.pulse||0:p.react==='bass'?b.bass||0:b.full||0,want=p.amount/100*(1-p.sound/100+p.sound/100*Math.min(1,lvl*1.6));
        st.amt+=(want-st.amt)*Math.min(1,dt*8);const amt=st.amt,S=Math.max(2,Math.round(p.samples)),fade=p.fade/100;
        const mk=()=>{const c=document.createElement('canvas');c.width=WIDTH;c.height=HEIGHT;return c;};
        // Weighted average by drawing oldest → newest, each with its weight over the running total (newest weight 1).
        const stack=(m,draw)=>{let tot=0;for(let i=m-1;i>=0;i--){const w=Math.pow(1-fade*.85,i);tot+=w;ctx.globalAlpha=w/tot;draw(i);}ctx.globalAlpha=1;};
        if(src){
          if(p.mode==='shutter'){const m=Math.max(1,1+Math.round((S-1)*amt));
            if(st.ring.length&&st.ring[0].width!==WIDTH){st.ring=[];st.n=0;}while(st.ring.length<S)st.ring.push(mk());
            st.head=(st.head+1)%S;const f=st.ring[st.head],g=f.getContext('2d');g.clearRect(0,0,WIDTH,HEIGHT);g.drawImage(src,0,0,WIDTH,HEIGHT);st.n=Math.min(S,(st.n||0)+1);
            stack(Math.min(m,st.n),i=>ctx.drawImage(st.ring[(st.head-i+S)%S],0,0));}
          else if(p.mode==='smear'){if(!st.acc||st.acc.width!==WIDTH)st.acc=mk();const g=st.acc.getContext('2d'),keep=Math.min(.97,amt*(.75+.22*(1-fade)));
            g.globalCompositeOperation='destination-out';g.fillStyle=`rgba(0,0,0,${1-keep})`;g.fillRect(0,0,WIDTH,HEIGHT);
            g.globalCompositeOperation='lighter';g.globalAlpha=1-keep;g.drawImage(src,0,0,WIDTH,HEIGHT);g.globalAlpha=1;g.globalCompositeOperation='source-over';
            ctx.drawImage(st.acc,0,0);ctx.drawImage(src,0,0,WIDTH,HEIGHT);}
          else{const a=p.angle*Math.PI/180,len=amt*HEIGHT*.12,cx=WIDTH/2,cy=HEIGHT/2;
            stack(S,i=>{const t=i/(S-1);ctx.save();
              if(p.mode==='directional')ctx.translate(-Math.cos(a)*len*t,-Math.sin(a)*len*t);
              else if(p.mode==='zoom'){const z=1+amt*.18*t;ctx.translate(cx,cy);ctx.scale(z,z);ctx.translate(-cx,-cy);}
              else{ctx.translate(cx,cy);ctx.rotate(-amt*.35*t);ctx.translate(-cx,-cy);}
              ctx.drawImage(src,0,0,WIDTH,HEIGHT);ctx.restore();});}
        }
        r.image=canvas;lastValues.set(n.id,amt);break;}
      case 'colorAdjust':case 'lut':{
        const src=asImage(need(n,'image','an image'),n.id),{canvas,ctx}=surface(n.id);
        // Colour-only: 3D depth from the input stays valid, so the result still joins the shared scene.
        colorScene(src,canvas,()=>{
          if(n.type==='lut'&&(!p.lutData||p.amount<=0)){ctx.clearRect(0,0,WIDTH,HEIGHT);ctx.drawImage(src,0,0,WIDTH,HEIGHT);return;}
          if(n.type==='lut')lutInto(ctx,src,p.lutData,p.amount/100);else colorAdjustInto(ctx,src,p);
        });
        r.image=canvas;break;}
      case 'melt':case 'tunnel':case 'warpTunnel':case 'shader':{
        const src=n.type==='shader'?asImage(input(n,'image'),n.id):asImage(need(n,'image','an image'),n.id),sig=input(n,'audio')??projectSignal(),b=sig.bands||{};
        const {canvas,ctx}=surface(n.id),st=nstate(n.id+':sh',()=>({phase:0,kick:0,beat:sig.beat,frame:0}));
        const newBeat=sig.beat!==st.beat;st.beat=sig.beat;st.frame++;
        let code,knobs,feedback=false,aux;
        if(n.type==='melt'){
          const lvl=p.react==='always'?1:p.react==='beat'?sig.pulse||0:p.react==='bass'?b.bass||0:b.full||0,k=1-p.sound/100+p.sound/100*Math.min(1,lvl*1.6);
          code=MELT;feedback=true;knobs=knobValues(MELT,{drip:p.amount/100*k,speed:p.speed/100*(.35+.65*k),threshold:p.threshold/100,hold:p.length/100});
          lastValues.set(n.id,k);
        }else if(n.type==='tunnel'){
          // Phase runs 0→1 per copy: steady speed, plus bass, plus a quick push on each beat.
          if(newBeat)st.kick+=p.kick/100*.6;const push=Math.min(st.kick,dt*4*Math.max(.25,st.kick));st.kick-=push;
          st.phase=(st.phase+dt*(p.speed/100*.6+(b.bass||0)*p.bass/100*1.2)+push)%1;
          code=TUNNEL;knobs=knobValues(TUNNEL,{shrink:p.scale/100,twist:(p.twist+(sig.pulse||0)*p.twistBeat)/180,phase:st.phase,key:p.key/100});
          lastValues.set(n.id,st.phase);
        }else if(n.type==='warpTunnel'){
          // Sound eases in fast and out slowly (no jumps); beats add a short push that fades.
          if(newBeat&&p.react==='beat')st.kick=1;st.kick=Math.max(0,st.kick-dt*2.2);
          const sm=x=>Math.max(0,Math.min(1,(x-.18)/.62)),lvl=p.react==='always'?0:p.react==='beat'?st.kick:sm(p.react==='bass'?b.bass||0:b.full||0)**1.4;
          st.boost??=0;st.boost+=(lvl*p.sound/100-st.boost)*Math.min(1,dt*(lvl*p.sound/100>st.boost?7:2.2));
          st.t=(st.t||0)+dt*(.25+p.speed/100*.9)*(1+st.boost);
          const dr=p.drift/100,cx=.5+p.x/100+dr*(.16*Math.sin(st.t*.21)+.06*Math.sin(st.t*.53+1.3)),cy=.5-p.y/100+dr*(.11*Math.sin(st.t*.17+2.1)+.05*Math.sin(st.t*.41));
          code=WARP_TUNNEL;feedback=p.trails>0;knobs=knobValues(WARP_TUNNEL,{len:p.amount/100,curve:p.curve/100*(1+.25*st.boost),swirl:p.swirl/100,trail:p.trails/100});
          aux=[cx,cy,(.004+p.speed/100*.03)*(1+2.2*st.boost)*Math.min(3,dt*60),st.boost];
          lastValues.set(n.id,st.boost);
        }else{
          code=p.code;feedback=/\biChannel2\b/.test(code);knobs=[p.k1,p.k2,p.k3,p.k4].map(v=>v/100);
        }
        const err=shaderInto(ctx,src||null,code,{id:n.id,time,dt,frame:st.frame,sig,knobs,feedback,aux});
        if(err){nodeErrors.add(n.id);shaderErrors.set(n.id,err.message);ctx.clearRect(0,0,WIDTH,HEIGHT);if(src)ctx.drawImage(src,0,0,WIDTH,HEIGHT);}else shaderErrors.delete(n.id);
        r.image=canvas;break;}
      case 'lights':{const src=asImage(need(n,'image','an image'),n.id),sig=input(n,'audio')??projectSignal(),st=nstate(n.id+':led',()=>({}));
        if(lights.connected()){const b=sig.bands||{},rgb=lights.shape(lights.sample(src,WIDTH,HEIGHT,p.count,p.layout),st,p,Math.min(1,(b.full||0)*1.4));lights.send(rgb);}break;}
      case 'output':image=asImage(need(n,'image','an image'),n.id);r.image=image;break;
      case 'trails':{let src=asImage(need(n,'image','an image'),n.id);const {canvas,ctx}=surface(n.id);
        // Smooth: stamp the new frame at in-between zoom steps so it bridges the gap to the previous (zoomed) echo.
        if(src&&p.smooth>0&&p.feedback>0){const b=surface(n.id+':b');bridge(b.ctx,src,{zoom:1+p.feedback/100*.06,alpha:p.trails/100*.97,smooth:p.smooth});src=b.canvas;}
        const e=fxEngine();if(!fxSlots.has(n.id))fxSlots.set(n.id,1000+fxSlots.size);
        if(src&&e){const out=e.fx(fxSlots.get(n.id),src,fxSettings(n.type,p),{bass:A.bands.bass,beat:A.beatPulse});if(out)ctx.drawImage(out,0,0,WIDTH,HEIGHT);}else if(src)ctx.drawImage(src,0,0);
        r.image=canvas;break;}
      default:
        if(t.fx){
          const src=asImage(need(n,'image','an image'),n.id),e=fxEngine(),{canvas,ctx}=surface(n.id);
          if(!fxSlots.has(n.id))fxSlots.set(n.id,1000+fxSlots.size);
          const paint=()=>{
            ctx.clearRect(0,0,WIDTH,HEIGHT);
            const out=src&&e?e.fx(fxSlots.get(n.id),src,fxSettings(n.type,p),{bass:A.bands.bass,beat:A.beatPulse}):src;
            if(out)ctx.drawImage(out,0,0,WIDTH,HEIGHT);
          };
          if(n.type==='grade')colorScene(src,canvas,paint);
          else paint();
          r.image=canvas;
        }else if(inputsOf(n.type).shape==='visual'&&(()=>{const v=need(n,'shape','a shape or an image');return v instanceof HTMLCanvasElement||(n.type==='palette'&&(p.blend!=='normal'||p.mix<1||p.opacity<1));})()){
          // Image (or a blended shape): recolor pixels and output an image.
          const src=asImage(need(n,'shape'),n.id);r.shape=n.type==='palette'?recolor(n.id,src,p):hueImage(n.id,src,p.hue+p.cycle*time);
        }else if(t.outputs.shape){
          const s=need(n,'shape','a shape');
          if(s===blank())r.shape=s;else if(s instanceof HTMLCanvasElement)throw Error(`${g.name}: ${t.label} needs a shape from an Emitter, not an image`);
          const mods=applyShapeNode(n.type,p,s.mods);let hue=s.hue;
          if(n.type==='attract'&&byInput.has(n.id+':target')){
            const wire=byInput.get(n.id+':target'),target=outputs.get(wire.from)?.shape;
            if(!target?.job||!(target.job.sceneObject||target.job.mode==='simcloner'))throw Error('Attract target needs a 3D Object or Cloner');
            asImage(target,n.id+':target');
            const bodies=rigidWorld.groups.get(target.emitter.id)?.bodies;
            const point=bodies?.length?[0,1,2].map(i=>bodies.reduce((sum,b)=>sum+b.position.toArray()[i],0)/bodies.length):
              engines.get(target.emitter.id)?.w?.__agScene.mapper()?.([0,0,0]);
            if(!point)throw Error('Attraction target is still loading');
            mods._attractPoint=point;
          }
          if(n.type==='hue')hue+=p.hue+p.cycle*time;
          r.shape={...s,mods,hue:((hue%360)+360)%360};
        }
    }
    if(n.type==='templateMorph'){r.image=asImage(r.shape,n.id);delete r.shape;}
    if(!n.bypass&&t.inputs?.mask&&byInput.has(n.id+':mask')){
      const img=asImage(input(n,'mask'),n.id+':mk');
      if(img){const m={img,by:p.maskBy,inv:!!p.maskInvert,f:p.maskFeather||0,key:n.id+(p.maskBy||'')+(p.maskInvert?'i':'')+(p.maskFeather||0)};
        if(r.image instanceof HTMLCanvasElement){
          const src=r.image,{canvas,ctx}=surface(n.id+':masked'),meta=sceneOf(src);
          ctx.drawImage(src,0,0,WIDTH,HEIGHT);maskInto(canvas,m);
          if(meta?.depth&&Object.hasOwn(LANDSCAPES,n.type)){
            const d=surface(n.id+':maskedDepth');d.ctx.drawImage(meta.depth,0,0);maskInto(d.canvas,m);
            setScene(canvas,{...meta,depth:d.canvas,opaque:null,roots:meta.roots.map(root=>({...root,depth:d.canvas,opaque:null}))});
          }
          r.image=canvas;
        }
        if(r.shape&&!(r.shape instanceof HTMLCanvasElement))r.shape={...r.shape,mask:m};}
    }
    // Pictures made from a blended source (Palette, Post FX…) keep its blend; a Merge has already used it.
    {const pic=r.image instanceof HTMLCanvasElement?r.image:r.shape instanceof HTMLCanvasElement?r.shape:null;
    if(pic&&!blendOf.has(pic)&&n.type!=='merge')for(const e of g.edges){if(e.to!==n.id)continue;const v=outputs.get(e.from)?.[e.out],b=v instanceof HTMLCanvasElement?blendOf.get(v):v?.comp?.b;if(b&&b!=='source-over'){blendOf.set(pic,b);break;}}}
    if(n.id===previewId){const v=r.image??r.shape;if(v)previewImg=asImage(v,n.id+':pv');}
    outputs.set(n.id,r);if(DATA_INPUTS.has(n.type))lastOuts.set(n.id,{...r});{const v=r.value??(typeof r.out==='number'?r.out:n.type==='audioIn'?r.level:undefined);if(v!==undefined)lastValues.set(n.id,v);}
    if(r.image&&thumbs.has(n.id)&&frame%4===0)drawThumb(n.id,r.image);
  }catch(error){if(!extra?.has(n.id))throw error;renderErrors.push(error.message);}}
  // Emitter thumbnails show the raw emitter render.
  for(const [key,canvas] of rendered){const id=key.split('|')[0];if(thumbs.has(id)&&frame%4===0)drawThumb(id,canvas);}
  if(!g.nodes.some(n=>n.type==='output'))throw Error(`${g.name}: add an Output node`);
  if(image&&blendOf.has(image))layerBlend.set(g.id,blendOf.get(image));else layerBlend.delete(g.id);
  return image;
}
// Perspective-ish warp of a full frame onto quad q (TL,TR,BR,BL) via bilinear mesh of affine triangles.
function quadPoint(q,u,v){const a=[q[0][0]+(q[1][0]-q[0][0])*u,q[0][1]+(q[1][1]-q[0][1])*u],b=[q[3][0]+(q[2][0]-q[3][0])*u,q[3][1]+(q[2][1]-q[3][1])*u];return [a[0]+(b[0]-a[0])*v,a[1]+(b[1]-a[1])*v];}
function warpTri(ctx,img,s0,s1,s2,d0,d1,d2){
  const cx=(d0[0]+d1[0]+d2[0])/3,cy=(d0[1]+d1[1]+d2[1])/3,grow=p=>{const dx=p[0]-cx,dy=p[1]-cy,l=Math.hypot(dx,dy)||1;return [p[0]+dx/l*.7,p[1]+dy/l*.7];};
  const [e0,e1,e2]=[grow(d0),grow(d1),grow(d2)];
  const den=(s1[0]-s0[0])*(s2[1]-s0[1])-(s2[0]-s0[0])*(s1[1]-s0[1]);if(!den)return;
  const a=((d1[0]-d0[0])*(s2[1]-s0[1])-(d2[0]-d0[0])*(s1[1]-s0[1]))/den,b=((d1[1]-d0[1])*(s2[1]-s0[1])-(d2[1]-d0[1])*(s1[1]-s0[1]))/den,
    c=((d2[0]-d0[0])*(s1[0]-s0[0])-(d1[0]-d0[0])*(s2[0]-s0[0]))/den,d=((d2[1]-d0[1])*(s1[0]-s0[0])-(d1[1]-d0[1])*(s2[0]-s0[0]))/den;
  ctx.save();ctx.beginPath();ctx.moveTo(...e0);ctx.lineTo(...e1);ctx.lineTo(...e2);ctx.closePath();ctx.clip();
  ctx.setTransform(a,b,c,d,d0[0]-a*s0[0]-c*s0[1],d0[1]-b*s0[0]-d*s0[1]);ctx.drawImage(img,0,0,WIDTH,HEIGHT);ctx.restore();
}
function warpQuad(ctx,img,q){
  if(q.every((p,i)=>p[0]===[0,WIDTH,WIDTH,0][i]&&p[1]===[0,0,HEIGHT,HEIGHT][i])){ctx.drawImage(img,0,0);return;}
  const N=12;for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const u0=i/N,u1=(i+1)/N,v0=j/N,v1=(j+1)/N,s=(u,v)=>[u*WIDTH,v*HEIGHT],d=(u,v)=>quadPoint(q,u,v);
    warpTri(ctx,img,s(u0,v0),s(u1,v0),s(u1,v1),d(u0,v0),d(u1,v0),d(u1,v1));warpTri(ctx,img,s(u0,v0),s(u1,v1),s(u0,v1),d(u0,v0),d(u1,v1),d(u0,v1));
  }
}
function drawPinGrid(ctx,q){ctx.save();ctx.strokeStyle='rgba(255,255,255,.75)';ctx.lineWidth=1.5;
  for(let k=0;k<=8;k++){const t=k/8;ctx.beginPath();ctx.moveTo(...quadPoint(q,t,0));ctx.lineTo(...quadPoint(q,t,1));ctx.moveTo(...quadPoint(q,0,t));ctx.lineTo(...quadPoint(q,1,t));ctx.stroke();}
  ctx.fillStyle='#e6e6ea';for(const p of q){ctx.beginPath();ctx.arc(p[0],p[1],7,0,7);ctx.fill();}ctx.restore();}
// Layer nodes read other layers' pictures: this frame's if already drawn, otherwise the previous frame's.
const layerImages=new Map(),mappingLayerImages=new Map();let layerReaders=new Set(),mapLayers=new Set();
// With projection mapping on, layers composite into the program picture, which is then warped onto the surfaces.
const program=document.createElement('canvas');program.width=WIDTH;program.height=HEIGHT;const programCtx=program.getContext('2d');
const mapActive=()=>!!state.mapping?.surfaces.length&&(state.mapping.on||state.mapping.test);
function keepLayer(id,image){if(!layerImages.has(id)){const c=document.createElement('canvas');c.width=WIDTH;c.height=HEIGHT;layerImages.set(id,c);}const c=layerImages.get(id),x=c.getContext('2d');x.clearRect(0,0,WIDTH,HEIGHT);x.drawImage(image,0,0);}
function lightLayer(id,image){
  const light=state.settings.lighting;
  if(!sceneOf(image)||!(light.ambientOcclusion&&light.aoStrength>0||light.depthHaze&&light.hazeStrength>0))return image;
  const target=surface('__stage:layerLighting:'+id);
  compositeInputs('__stage:layerLighting:'+id,target.canvas,target.ctx,[{img:image,alpha:1}],'source-over',undefined,false,true);
  return target.canvas;
}
function keepMappingLayer(id,image){
  if(!mappingLayerImages.has(id)){const c=document.createElement('canvas');c.width=WIDTH;c.height=HEIGHT;mappingLayerImages.set(id,c);}
  const c=mappingLayerImages.get(id),x=c.getContext('2d');
  x.clearRect(0,0,WIDTH,HEIGHT);x.drawImage(lightLayer(id,image),0,0);
}
function drawThumb(id,src){const cv=thumbs.get(id);if(!cv?.isConnected)return;const c=cv.getContext('2d');c.fillStyle='#000';c.fillRect(0,0,cv.width,cv.height);c.drawImage(src,0,0,cv.width,cv.height);}
// Auto knobs: a shared clock (scaled by the Auto speed) and the drifted values shown on the knobs.
let autoClock=0,knobAutoSpeed=1;const autoValues=new Map(),mapAutoValues=new Map();
const controlAutoValues=new Map();
let renderedProjectors=null;
ui.setKnobAutoProvider(opts=>{
  const property=opts.property,n=findNode(selected);
  if(n&&TYPES[n.type].props[property]?.kind==='number')return autoOpts(n,property,TYPES[n.type].props[property]);
  const target=controlTarget(property,property==='layerOpacity'?graph().id:mapSel||'');
  if(!target)throw Error('Missing Auto binding for knob: '+property);
  const id=target.id,key=controlId({property,id}),entry=()=>state.settings.knobAuto?.find(e=>controlId(e)===key);
  return {auto:!!entry(),controlAuto:key,onAuto:on=>edit(p=>{
    const entries=(p.settings.knobAuto||[]).filter(e=>controlId(e)!==key);
    if(on)entries.push({property,id,min:opts.min,max:opts.max,step:opts.step,home:opts.value});
    p.settings={...p.settings,knobAuto:entries};
  },`${opts.label}: auto ${on?'on':'off'}`),
  onInput:value=>{
    opts.onInput?.(value);
    const e=entry();if(e){e.home=value;if(paused)draw(elapsed,0);}
  }};
});
function showAutoKnobs(){
  for(const b of document.querySelectorAll('.knob.auto[data-control-auto]')){
    const value=controlAutoValues.get(b.dataset.controlAuto);if(value!==undefined)b.show?.(value);
  }
  if(!selected)return;
  for(const b of document.querySelectorAll('#properties .knob.auto')){const k=b.querySelector('.knob-auto')?.dataset.auto;const v=autoValues.get(selected+':'+k);if(v!==undefined)b.show?.(v);}
}
function showMapAutoKnobs(){
  if(!mapMode||!mapSel)return;
  for(const b of document.querySelectorAll('#mapPanel .knob.auto[data-map-auto]')){const k=b.dataset.mapAuto,v=mapAutoValues.get(mapSel+':'+k);if(v!==undefined)b.show?.(MAP_AUTO_PCT.test(k)?v*100:v);}
  // Animate Autopilot: which effects it is playing now.
  for(const e of document.querySelectorAll('#mapPanel .fx-auto-now')){const S=map3d.autoStatus(e.dataset.surf),SEC={intro:'Intro',build:'Build',drop:'Drop',break:'Break'},t=S?`${S.look} · ${SEC[S.section]} · bar ${S.bar}/${S.bars} · ${S.bpm} BPM${S.song&&songNow&&Number.isFinite(songNow.toDrop)?` · drop in ${Math.ceil(songNow.toDrop/4)} bars`:''} — ${map3d.autoPlaying(e.dataset.surf).map(k=>FX_NAMES[k]).join(' + ')}`:'Playing: …';if(e.textContent!==t)e.textContent=t;}
  for(const e of document.querySelectorAll('#mapPanel .rem-status')){const n=[...remote.links].filter(L=>L!==remote.local&&L.open).length,t=(n?`${n} phone${n>1?'s':''} connected`:remote.pending?'Waiting for the phone\'s code…':'No phone connected')+(remote.black?' · Blackout':remote.master<1?` · Master ${Math.round(remote.master*100)}%`:'');if(e.textContent!==t)e.textContent=t;}
  for(const e of document.querySelectorAll('#mapPanel .ai-tex-note')){const T=aiTex.get(e.dataset.surf),t=T?.note||'Waiting for the first frame…';if(e.textContent!==t)e.textContent=t;}
  for(const e of document.querySelectorAll('#mapPanel .fx-song')){const S=songNow&&clock.source==='song'?songNow.map:null,key=S?S.duration+':'+S.sections.length:'';
    if(e.dataset.key!==key){e.dataset.key=key;e.replaceChildren();if(S){for(const x of S.sections){const d=el('i','fx-song-'+x.kind);d.style.flexGrow=x.t1-x.t0;d.title=`${x.kind} ${x.t0.toFixed(0)}–${x.t1.toFixed(0)} s`;e.append(d);}
      for(const t of S.drops){const d=el('b','fx-song-drop');d.style.left=t/S.duration*100+'%';e.append(d);}e.append(el('u','fx-song-head'));}}
    const h=e.querySelector('.fx-song-head');if(h&&S)h.style.left=songNow.time/S.duration*100+'%';}
}
const FX_NAMES={disp:'Displace',edges:'Edges',build:'Build',explode:'Explode',flow:'Flow',scan:'Scan',shock:'Shockwave',flicker:'Flicker',snake:'Snake',outline:'Outline',curves:'Curves',light:'Light',morph:'Morph',echo:'Echo'};
// Dissolve: any change to what is drawn (nodes, wires, layers, a template, Autopilot) fades from the last frame
// instead of cutting. New engines start behind the held frame, then it fades out like the original's layout fade.
const fadeCv=document.createElement('canvas');fadeCv.width=WIDTH;fadeCv.height=HEIGHT;const fadeCtx=fadeCv.getContext('2d');
let fade=null,fadeSigState=null,fadeSig='',nextFade=0,dissolveOn=true;
const drawSig=st=>JSON.stringify(st.layers.map(g=>[g.id,g.visible,g.blend,g.nodes.map(n=>n.id+n.type+(n.props.mode??'')+(n.props.render??'')).sort(),g.edges.map(e=>e.from+e.out+e.to+e.input).sort()]));
function dissolveCheck(){
  if(state===fadeSigState)return;fadeSigState=state;const sig=drawSig(state);
  if(sig!==fadeSig&&fadeSig&&frame>0&&dissolveOn){fadeCtx.globalAlpha=1;fadeCtx.globalCompositeOperation='copy';fadeCtx.drawImage(preview,0,0,WIDTH,HEIGHT);fadeCtx.globalCompositeOperation='source-over';
    fade={t:0,hold:0,dur:nextFade||.7};}
  nextFade=0;fadeSig=sig;
}
function dissolveDraw(dt){
  if(!fade)return;
  // Only engines drawn in the last moment hold the fade; idle ones (an Object feeding a Cloner) never get ready.
  const now=performance.now(),waiting=apBusy()||[...engines.values()].some(e=>now-(e.drawnAt||0)<500&&(e.status==='starting'||(e.mode?.startsWith?.('sim')&&e.w?.agSim?.status?.()!=='ready')));
  if(waiting&&!fade.noHold&&(fade.hold+=dt)<10){}else fade.t=Math.min(1,fade.t+dt*(apTrans?.fast?4:1)/fade.dur);
  const a=1-fade.t*fade.t*(3-2*fade.t);
  if(a>0){previewCtx.globalAlpha=a;previewCtx.globalCompositeOperation='source-over';previewCtx.drawImage(fadeCv,0,0);previewCtx.globalAlpha=1;}
  if(fade.t>=1)fade=null;
}
// Layers the engine cannot frame itself (2D, and pan/zoom of classic 3D) are moved and scaled as a picture.
const layerView=new Map(),layerZoom=new Map(),layerBlend=new Map();
const sharedViewLayers=new Set(),sharedRenderers=new Set();
const frameProperties=new Map(),frameImages=new Map();
const hasSpatialView=g=>layerView.get(g.id)==='sim';
function drawLayer(out,g,image){
  const v=g.view,zm=v?v.zm/(layerZoom.get(g.id)||1):1;if(!v||sharedViewLayers.has(g.id)||hasSpatialView(g)||(zm===1&&!v.px&&!v.py)){out.drawImage(image,0,0);return;}
  out.setTransform(zm,0,0,zm,WIDTH/2*(1-zm)+v.px*WIDTH/2,HEIGHT/2*(1-zm)-v.py*HEIGHT/2);out.drawImage(image,0,0);out.setTransform(1,0,0,1,0,0);
}
// Blackout (a MIDI action): the whole output fades to black and back.
const blackout={on:false,level:0};
const sceneMotion={phase:0,motion:'static'};
const sceneSignature=camera=>JSON.stringify([camera.turn+(camera.yaw||0),camera.tilt,camera.zoom,camera.focal,camera.orbit,camera.orbitSound,
  {...VIEW0,px:camera.px||0,py:camera.py||0}]);
function drawSceneGround(camera,ground){
  const e=engineFor('__ground'),mods={...GRAY,...applyShapeNode('camera3d',camera,{}),_sceneYaw:camera.yaw??0,
    pG3Nx:1,pG3Ny:1,pG3Nz:1,pG3Size:60,pG3ScX:0,pG3ScY:0,pG3ScZ:0,pG3Ao:0,pG3Shadow:0},
    view={...VIEW0,px:camera.px||0,py:camera.py||0};
  const raw=e.draw({mode:'simcloner',label:'Scene ground',mods,view,ground,groundOnly:true,wantDepth:true,sharedCamera:true,renderOnly:paused,
    environment:state.settings?.environment??null,audio:{freq:A.freq,wave:A.wave,rate:A.rate,drive:{bass:0,beat:0}}},state.settings?.performance);
  if(!raw)return null;
  const {canvas,ctx}=surface('__ground:r');ctx.clearRect(0,0,WIDTH,HEIGHT);ctx.drawImage(raw,0,0,WIDTH,HEIGHT);
  const depth=surface('__ground:depth').canvas;depth.getContext('2d').drawImage(e.w.__agScene.depth,0,0,WIDTH,HEIGHT);
  const signature=sceneSignature(camera);
  setScene(canvas,{camera:signature,distance:e.w.__agScene.distance,depth,opaque:null,roots:[{id:'__ground',camera:signature,kind:'geometry',depth,opaque:null,occlusion:''}]});
  return canvas;
}
function draw(time,dt=1/30,sampleAudio=true){
  if(pageHidden&&!exporting)return;
  if(!paused)autoClock+=dt*knobAutoSpeed;
  if(sampleAudio)readAudio(time);
  if(!paused){
    const homes=[];
    try{
      for(const entry of state.settings.knobAuto||[]){
        const target=controlTarget(entry.property,entry.id);
        if(!['autopilot','morph'].includes(target.scope))continue;
        const home=target.scope==='autopilot'?ap[target.path]:target.path==='duration'?tm.duration:entry.home;
        const value=controlValue(entry,home,autoClock);controlAutoValues.set(controlId(entry),value);
        if(target.scope==='autopilot'){homes.push([ap,target.path,ap[target.path]]);ap[target.path]=value;}
        else if(target.path==='duration'){homes.push([tm,'duration',tm.duration]);tm.duration=value;}
        else{tm.playing=false;tm.scrub(value);attempt(tmSetPair);}
      }
      autopilotStep(dt);
    }finally{for(const [object,key,value] of homes)object[key]=value;}
  }
  const home=state;state=driftControls(home,autoClock,controlAutoValues,time);
  try{drawFrame(time,dt);}
  finally{state=home;}
}
function drawFrame(time,dt){
  beginSceneLighting();
  drawSeq++;
  dissolveCheck();
  renderErrors=[];const prevErrors=nodeErrors;nodeErrors=new Set();
  const mapped=mapActive(),out=mapped?programCtx:previewCtx;previewImg=null;
  renderedProjectors=state.mapping?.projectors??null;
  const previewLayer=previewId?state.layers.find(g=>g.nodes.some(n=>n.id===previewId)):null;if(previewId&&!previewLayer)setPreview(null);
  out.globalAlpha=1;out.filter='none';out.globalCompositeOperation='source-over';out.fillStyle=state.settings?.background??SCENE_DEFAULTS.background;out.fillRect(0,0,WIDTH,HEIGHT);
  const camera=state.settings.camera;
  if(sceneMotion.motion!==camera.motion){sceneMotion.phase=0;sceneMotion.motion=camera.motion;}
  if(!paused)sceneMotion.phase=advanceCamera(sceneMotion.phase,camera,dt,A.bands.bass);
  const rigidIds=new Set(state.layers.filter(g=>g.visible&&g.opacity>0).flatMap(g=>g.nodes.filter(n=>!n.bypass&&rigidProps(n)).map(n=>n.id)));
  const groundNow={...SCENE_GROUND,...state.settings?.ground};
  // Restart every N seconds of simulated time so bodies settle and fall again; 0 keeps them running.
  if(!paused&&groundNow.restart>0&&rigidWorld.world.time>=groundNow.restart)rigidWorld.reset();
  rigidWorld.begin(paused?0:dt,groundNow,rigidIds);
  const sceneCamera=cameraPose(camera,sceneMotion.phase);
  sharedViewLayers.clear();
  sharedRenderers.clear();
  frameProperties.clear();
  frameImages.clear();
  const pictures=[],nextColliders=new Map();
  const ground={...SCENE_GROUND,...state.settings?.ground};
  const collisionNeeded=state.layers.some(g=>(g.visible&&g.opacity>0||mapped&&mapLayers.has(g.id)||previewLayer===g)&&
    (plans.get(g.id)||[]).some(n=>{
      if(n.bypass||n.type!=='gpuParticles')return false;
      if(n.props.mode==='simfluid3d')return true;
      if(n.props.mode!=='simparticles')return false;
      if(n.props.space==='2d')return false;
      if(n.props.space==='3d')return true;
      const emit=g.edges.find(e=>e.to===n.id&&e.input==='emit');
      return emit?meshEmitter(g,emit):engines.get(n.id)?.w?.__agParticles3d!==null;
    }));
  const colliderIds=new Set(collisionNeeded?state.layers.filter(g=>g.visible&&g.opacity>0||mapped&&mapLayers.has(g.id)||previewLayer===g)
    .flatMap(g=>g.nodes.filter(n=>['waveform3d','cloner'].includes(n.type)&&!n.bypass&&(n.props.collide||rigidProps(n))).map(n=>n.id)):[]);
  let collisions;
  try{if(colliderIds.size||collisionCache.field?.end)collisions=collisionField([...colliderIds].map(id=>collisionMeshes.get(id)).filter(Boolean),collisionCache);}
  catch(error){renderErrors.push(error.message);}
  for(const g of state.layers){
    // A hidden layer still renders when a mapping surface shows it on its own.
    const shown=g.visible&&g.opacity>0,forMap=mapped&&mapLayers.has(g.id);if(!shown&&!forMap&&previewLayer!==g)continue;
    try{const image=execute(g,time,dt,collisions,colliderIds,nextColliders,sceneCamera);if(image){frameImages.set(g.id,{canvas:image});if(layerReaders.has(g.id))keepLayer(g.id,image);pictures.push({g,image,shown,forMap});}}
    catch(error){renderErrors.push(error.message);}
  }
  if(sceneCamera&&ground.enabled&&ground.visible&&sharedViewLayers.size){
    try{
      const image=drawSceneGround(sceneCamera,ground);
      if(image)pictures.unshift({g:{id:'__ground',opacity:1,blend:'source-over'},image,shown:true,forMap:false});
    }catch(error){renderErrors.push('Ground: '+error.message);}
  }else if(engines.has('__ground')){engines.get('__ground').dispose();engines.delete('__ground');}
  collisionMeshes=nextColliders;
  rigidWorld.end();
  renderErrors.push(...rigidWorld.errors.values());
  try{
    const shown=pictures.filter(p=>p.shown),excluded=new Set(shown.filter(({g})=>g.opacity<1).flatMap(({image})=>sceneOf(image)?.roots.filter(r=>r.kind==='geometry')||[]));
    occludeScene(shown.map(p=>p.image),excluded);
    for(const {g,image,forMap} of pictures){
      if(layerReaders.has(g.id))keepLayer(g.id,image);
      if(forMap)keepMappingLayer(g.id,image);
    }
    let inputs=[],index=0;
    const flush=()=>{
      if(!inputs.length)return;
      const id='__stage:scene'+index++,s=surface(id);
      compositeInputs(id,s.canvas,s.ctx,inputs,'source-over',undefined,false,true);
      out.globalAlpha=1;out.globalCompositeOperation='source-over';out.drawImage(s.canvas,0,0);inputs=[];
    };
    for(const {g,image} of shown){
      const blend=g.blend==='source-over'&&layerBlend.get(g.id)||g.blend,normal=g.opacity===1&&blend==='source-over';
      if(normal){
        let img=image;
        if(g.view&&!sharedViewLayers.has(g.id)){const s=surface('__stage:view:'+g.id);drawLayer(s.ctx,g,image);img=s.canvas;}
        inputs.push({img,alpha:1,background:plans.get(g.id)?.some(n=>n.type==='background')});continue;
      }
      flush();out.globalAlpha=g.opacity;out.globalCompositeOperation=blend;
      drawLayer(out,g,lightLayer(g.id,image));
    }
    flush();
  }catch(error){renderErrors.push(error.message);}
  endSceneLighting();out.globalAlpha=1;out.globalCompositeOperation='source-over';
  if(mapped)mapTime=time;
  if(previewImg){previewCtx.globalAlpha=1;previewCtx.globalCompositeOperation='source-over';previewCtx.fillStyle='#000';previewCtx.fillRect(0,0,WIDTH,HEIGHT);previewCtx.drawImage(shadeScene('__nodePreview',previewImg,state.settings.lighting,rigidChanged),0,0,WIDTH,HEIGHT);}
  else if(mapped)mapping.render(previewCtx,remoteDim(map3d.driftMapping(state.mapping,autoClock,mapAutoValues)),(src,sf)=>src==='ai'?aiTexOf(sf):src==='all'?program:mappingLayerImages.get(state.layers[src-1]?.id)||null,WIDTH,HEIGHT,time,{bands:A.bands,pulse:A.beatPulse,beat:clockBeat(time),bpm:clock.bpm,song:clock.source==='song'?songNow:null,cam:camMapFrame(),tagShow:tagMode?mapSel:null,res:exporting?1:mapLoad.res,
    depthRender:(ctx,s,img,w,h)=>depthFor(s.id).renderSurface(ctx,s,img,w,h,{offline:exporting,projectors:state.mapping?.projectors?.count??1})});
  dissolveDraw(paused?0:dt);
  for(const d of depthInputs.values()){if(!d.settings().enabled&&!d.calibrating)d.reason='';d.updatePreview();d.update();}
  depthSource.wantRgb=[...depthInputs.values()].some(d=>d.calibrating||!d.settings().enabled&&
    !['mesh','depth'].includes(localStorage.getItem('agpro.depth.previewMode'))&&
    (d.dialog?.open||d.preview?.isConnected&&d.preview.getClientRects().length>0));
  depthSource.wantDetail=[...depthInputs.values()].some(d=>
    d.settings().mapping==='mesh'&&(d.settings().enabled||d.calibrating)||
    d.previewMode()==='mesh'&&(d.dialog?.open||d.preview?.isConnected&&d.preview.getClientRects().length>0));
  depthCalibrating()?.output(previewCtx,WIDTH,HEIGHT,{offline:exporting,projectors:state.mapping?.projectors?.count??1});
  if(paused&&depthActive())blackout.level=blackout.on?1:0;
  else blackout.level+=((blackout.on?1:0)-blackout.level)*Math.min(1,dt*8);if(blackout.level<.002&&!blackout.on)blackout.level=0;
  if(blackout.level>0){previewCtx.globalAlpha=Math.min(1,blackout.level*1.02);previewCtx.globalCompositeOperation='source-over';previewCtx.fillStyle='#000';previewCtx.fillRect(0,0,WIDTH,HEIGHT);previewCtx.globalAlpha=1;}
  frame++;
  if(AUDITION)return;
  if(objectGizmo.tool&&!mapMode)renderOverlay();
  if(frame%2===0){drawSpectrum();showAutoKnobs();showMapAutoKnobs();if(remote.links.size&&performance.now()-remote.sent>1000)remoteSend();}
  if(frame%4===0)updatePalettePreview();
  const list=[...engines.values()],starting=list.some(e=>e.status==='starting');
  if(renderErrors.length&&!starting)message(renderErrors[0]+(renderErrors.length>1?` (+${renderErrors.length-1})`:''),true,'render');
  else if(statusSource==='render'&&!renderErrors.length)message('Rendering');
  if(prevErrors.size!==nodeErrors.size||[...nodeErrors].some(id=>!prevErrors.has(id)))document.querySelectorAll('.node').forEach(e=>e.classList.toggle('error',nodeErrors.has(e.dataset.id)));
}
function drawSpectrum(){
  const cv=$('spectrum'),c=cv.getContext('2d'),w=cv.width,h=cv.height,bars=32,step=w/bars,bw=step*.6;c.clearRect(0,0,w,h);
  for(let i=0;i<bars;i++){
    const a=Math.floor(Math.pow(BINS*.45,i/bars)),b=Math.max(a+1,Math.floor(Math.pow(BINS*.45,(i+1)/bars)));let m=0;for(let k=a;k<b;k++)m=Math.max(m,A.freq[k]);
    const v=m/255;c.fillStyle=`hsl(${160-v*140} 80% ${40+v*20}%)`;c.fillRect(Math.round(i*step+(step-bw)/2),h-v*h,Math.round(bw),v*h);
  }
}
// One shared camera stream for every engine (Webcam node, Video emitter camera source). Released when unused.
let camPromise=null,camStream=null;
const emitterCameras=new Map();
function camProvider(){
  if(!navigator.mediaDevices?.getUserMedia)return Promise.reject(Error('Camera requires HTTPS or localhost'));
  if(!camPromise)camPromise=navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:480}},audio:false})
    .then(s=>(camStream=s),e=>{camPromise=null;throw Error('Could not start camera: '+e.message);});
  return camPromise;
}
setCameraProvider(camProvider);
// AI textures: a surface whose source is 'ai' shows a picture the AI bridge paints from its prompt (seeded noise, full strength).
// Evolve repaints on every song section; while the bridge is offline a procedural stand-in coloured from the prompt is shown.
const aiTex=new Map();let aiTexGen=0,aiTexReq=0;
const hashStr=t=>{let h=2166136261;for(const c of t)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;};
const AI_HUES={fire:12,lava:8,red:0,gold:45,sun:40,wood:30,brick:14,sand:38,grass:110,forest:120,moss:95,green:120,ocean:200,water:195,ice:190,sky:205,blue:220,neon:290,purple:275,violet:270,pink:320,marble:0,chrome:210,night:235};
function aiStandIn(prompt,seed){const c=Object.assign(document.createElement('canvas'),{width:256,height:256}),x=c.getContext('2d'),h=hashStr(prompt+seed),w=prompt.toLowerCase().split(/\W+/),hs=w.map(k=>AI_HUES[k]).filter(v=>v!==undefined),base=hs.length?hs[0]:h%360,grey=/marble|chrome|stone|concrete/.test(prompt.toLowerCase());
  let r=h;const rnd=()=>((r=Math.imul(r^r>>>15,2246822507)^Math.imul(r^r>>>13,3266489909))>>>0)/4294967296;
  x.fillStyle=`hsl(${base},${grey?8:60}%,18%)`;x.fillRect(0,0,256,256);
  for(let i=0;i<70;i++){const g=x.createRadialGradient(0,0,0,0,0,1),hu=(hs[i%Math.max(1,hs.length)]??base)+(rnd()-.5)*40;g.addColorStop(0,`hsla(${hu},${grey?6:75}%,${45+rnd()*35}%,.55)`);g.addColorStop(1,`hsla(${hu},70%,40%,0)`);
    x.save();x.translate(rnd()*256,rnd()*256);x.rotate(rnd()*6.3);x.scale(20+rnd()*90,6+rnd()*40);x.fillStyle=g;x.beginPath();x.arc(0,0,1,0,6.3);x.fill();x.restore();}
  return c;}
function aiTexOf(s){const a=s.ai;if(!a)return null;let T=aiTex.get(s.id);if(!T){T={key:'',img:null,busy:false,sec:'',n:0,note:''};aiTex.set(s.id,T);}
  const sec=a.evolve&&songNow?songNow.section+':'+Math.floor((songNow.map.sections.findIndex(x=>x.t0<=songNow.time&&songNow.time<x.t1))):'';
  if(a.evolve&&sec&&sec!==T.sec){if(T.sec)T.n++;T.sec=sec;}
  const key=a.prompt+'|'+T.n+'|'+aiTexGen,c=aiClient(AI_DEFAULT_URL);c.use();if(T.offline&&c.state==='connected'){T.offline=false;T.key='';}
  // The bridge keeps only the newest frame per connection, so a texture request can be superseded by an AI Render node: retry.
  if(T.busy&&performance.now()-T.at>30000){T.busy=false;T.key='';}
  if(key!==T.key&&!T.busy){T.key=key;T.stand=aiStandIn(a.prompt,T.n);if(c.state==='connected'){T.busy=true;T.at=performance.now();T.note='Painting…';const n=Object.assign(document.createElement('canvas'),{width:512,height:512}),x=n.getContext('2d'),d=x.createImageData(512,512);let r=hashStr(key);for(let i=0;i<d.data.length;i+=4){r=Math.imul(r^r>>>15,2246822507)>>>0;d.data[i]=r&255;d.data[i+1]=r>>8&255;d.data[i+2]=r>>16&255;d.data[i+3]=255;}x.putImageData(d,0,0);x.globalAlpha=.5;x.drawImage(T.stand,0,0,512,512);
      const t0=performance.now();c.send({type:'frame',id:'tex'+(++aiTexReq),model:'sd-turbo',prompt:a.prompt+', seamless texture, highly detailed',negative:'text, watermark, blurry',strength:1,steps:2,seed:hashStr(key)%100000,guidance:0,size:512,image:n.toDataURL('image/jpeg',.85)})
        .then(m=>{const img=new Image();img.onload=()=>{T.img=img;T.busy=false;T.note=`Painted in ${((performance.now()-t0)/1000).toFixed(1)} s`;};img.onerror=()=>{T.busy=false;};img.src=m.image;},e=>{T.busy=false;T.note=e.message;});}
    else{T.img=null;T.offline=true;T.note='AI bridge offline — showing a stand-in. Start ai/start.command, then Repaint.';}}
  return T.img||T.stand;}
// Camera map: the webcam's movement as a soft greyscale mask (bright where something moved, fading over ~½ s), sampled over the output.
const camMap={video:null,cv:null,out:null,prev:null,acc:null,stamp:0,err:false,starting:false};
const camMapOn=()=>!!state.mapping?.on&&(state.mapping.surfaces||[]).some(s=>s.kind==='3d'&&map3d.FX_KEYS.some(k=>s.fx?.[k]?.on&&s.fx[k].map==='camera'));
function camMapFrame(){if(!camMapOn())return null;const C=camMap;
  if(!C.video){if(C.starting||C.err)return null;C.starting=true;camProvider().then(st=>{const v=document.createElement('video');v.muted=true;v.playsInline=true;v.srcObject=st;v.play().catch(()=>{});C.video=v;C.starting=false;},e=>{C.err=true;C.starting=false;message(e.message,true);});return null;}
  const v=C.video;if(!v.srcObject?.active){C.video=null;return null;}if(v.readyState<2)return null;
  const w=96,h=54;if(!C.cv){C.cv=Object.assign(document.createElement('canvas'),{width:w,height:h});C.out=Object.assign(document.createElement('canvas'),{width:w,height:h});C.prev=new Float32Array(w*h);C.acc=new Float32Array(w*h);}
  const x=C.cv.getContext('2d',{willReadFrequently:true});x.drawImage(v,0,0,w,h);const d=x.getImageData(0,0,w,h),p=d.data;
  for(let i=0;i<w*h;i++){const l=(p[i*4]*.3+p[i*4+1]*.59+p[i*4+2]*.11)/255,m=Math.min(1,Math.abs(l-C.prev[i])*6);C.prev[i]=l;C.acc[i]=Math.max(C.acc[i]*.86,m);const b=C.acc[i]*255;p[i*4]=p[i*4+1]=p[i*4+2]=b;p[i*4+3]=255;}
  C.out.getContext('2d').putImageData(d,0,0);C.stamp++;return {canvas:C.out,stamp:C.stamp};}
// Image / Video / Camera nodes: one picture source each.
const mediaEls=new Map();
function mediaOf(n){
  let m=mediaEls.get(n.id);
  if(!m){m=new Media(n.type);mediaEls.set(n.id,m);if(n.type==='camera')camProvider().then(st=>{if(mediaEls.get(n.id)===m)m.stream(st);}).catch(e=>message(e.message,true,'render'));}
  return m;
}
// Loaded files persist: each is kept in this browser's media store by content hash, and the node records {key,name} per slot.
// syncMedia (every frame) loads whatever the project asks for, so reloads, undo, opened scenes and bundles all bring files back.
const mediaMissing=new Map();
function mediaTargets(n){
  const out=[],e=isEngine(n.type)&&engines.get(n.id),kind=mediaKind(n);
  if(n.type==='image'||n.type==='video'){const m=mediaOf(n);out.push(['main',m,f=>m.load(f),()=>m.clear(),n.type]);}
  else if(e&&kind&&!e.disposed)out.push(['main',e,async f=>{await e.media(f,kind);},()=>e.clearMedia(),kind]);
  if(e&&!e.disposed&&n.props.mode&&SIM_SOURCE[n.props.mode]){
    const s=nstate(n.id+':emitImage',()=>({asset:null}));
    out.push(['emit',s,async f=>{await e.ready;const b=await createImageBitmap(f);try{s.asset=e.w.agEmitterImageAsset(b,b.width,b.height,f.name,false);}finally{b.close();}},()=>{s.asset=null;},'emit']);
  }
  return out;
}
function syncMedia(){
  for(const g of state.layers)for(const n of g.nodes){
    if(!n.media&&!mediaEls.has(n.id)&&!engines.has(n.id))continue;
    for(const [slot,t,load,clear,kind] of mediaTargets(n)){
      const want=n.media?.[slot]?.key||'',have=t.assetKey||'',tag=n.id+':'+slot;
      if(have===want||t.assetBusy)continue;
      if(!want){clear();t.assetKey='';mediaChanged(n);continue;}
      if(mediaMissing.get(tag)===want+kind)continue;
      t.assetBusy=true;
      getAsset(want).then(async f=>{
        if(!f){mediaMissing.set(tag,want+kind);mediaChanged(n);return;}
        await load(f);t.assetKey=want;mediaMissing.delete(tag);mediaChanged(n);
      }).catch(e=>{mediaMissing.set(tag,want+kind);message(`${n.media?.[slot]?.name||'Media'}: ${e.message}`,true);}).finally(()=>{t.assetBusy=false;});
    }
  }
}
const mapLoading=new Set();
function syncMapModels(){
  for(const t of state.mapping?.surfaces||[]){
    if(!t.asset||map3d.hasModel(t)||mapLoading.has(t.asset)||mediaMissing.get('map:'+t.asset))continue;
    mapLoading.add(t.asset);
    getAsset(t.asset).then(async f=>{if(!f){mediaMissing.set('map:'+t.asset,'1');return;}await map3d.loadModel(f);if(mapMode)renderMapPanel();})
      .catch(e=>{mediaMissing.set('map:'+t.asset,'1');message(`${t.model}: ${e.message}`,true);}).finally(()=>mapLoading.delete(t.asset));
  }
}
function mediaChanged(n){if(selected===n.id)renderProperties();updateSummaries();if(paused)draw(elapsed);}
const missingMedia=(n,slot)=>{const m=n.media?.[slot];return m&&mediaMissing.get(n.id+':'+slot)?.startsWith(m.key)?m.name:'';};
// After a file loads by hand: store it, remember it in the node (one undo step), and mark the target as already holding it.
async function keepMedia(n,slot,file,target,label){
  let key='';
  try{key=await putAsset(file);}catch(e){message(`Loaded ${file.name}, but this browser could not keep it: ${e.message}`,true);return;}
  if(target)target.assetKey=key;mediaMissing.delete(n.id+':'+slot);
  edit((p,g)=>{const x=p.layers.flatMap(l=>l.nodes).find(x=>x.id===n.id);if(x)x.media={...x.media,[slot]:{key,name:file.name.slice(0,255)}};},label||'Loaded '+file.name);
}
function forgetMedia(n,slot,target,label){
  if(target)target.assetKey='';
  edit((p,g)=>{const x=p.layers.flatMap(l=>l.nodes).find(x=>x.id===n.id);if(x?.media){const m={...x.media};delete m[slot];x.media=Object.keys(m).length?m:undefined;}},label);
}
function releaseCameraIfUnused(){
  for(const [id,c] of emitterCameras){
    const n=findNode(id);
    if(n?.type==='gpuParticles'&&!n.bypass){
      const job=jobOf(n);
      if(!job.wiredEmit&&engines.get(id)?.simSource(job,SIM_SOURCE[n.props.mode])==='camera')continue;
    }
    c.media.clear();emitterCameras.delete(id);
  }
  if(!camStream||emitterCameras.size||camMapOn()||state.layers.some(g=>g.nodes.some(n=>n.type==='camera'))||[...engines.values()].some(e=>e.usesCamera()))return;
  for(const [id,m] of mediaEls)if(m.kind==='camera'){m.clear();mediaEls.delete(id);}
  camStream.getTracks().forEach(t=>t.stop());camStream=null;camPromise=null;
}
// Mapping load: while frames arrive late (the GPU can't keep up with a heavy model at full size) the 3D mapping renders at
// 85 → 70 → 55 % resolution and is scaled up; it climbs back a step after 6 s on time. Exports always render full size.
// "Late" is measured against the display: the loop draws every second vsync on 60 Hz (33 ms), every 40 ms on 50 Hz.
const mapLoad={res:1,ema:1,t:0,tick:1/60,prev:0};
function mapTick(now){const d=(now-mapLoad.prev)/1000;mapLoad.prev=now;if(d>.003&&d<.1)mapLoad.tick=Math.min(mapLoad.tick*1.0001,d);}
function mapLoadStep(gap){
  if(!mapActive()){mapLoad.res=1;mapLoad.t=0;mapLoad.ema=1;return;}
  const want=Math.ceil(1/31/mapLoad.tick-.05)*mapLoad.tick;
  mapLoad.ema+=(Math.min(4,gap/want)-mapLoad.ema)*.08;mapLoad.t+=gap;if(mapLoad.t<2)return;
  if(mapLoad.ema>1.12&&mapLoad.res>.55){mapLoad.res=+(mapLoad.res-.15).toFixed(2);mapLoad.t=0;mapLoad.ema=1;}
  else if(mapLoad.ema<1.04&&mapLoad.res<1&&mapLoad.t>6){mapLoad.res=Math.min(1,+(mapLoad.res+.15).toFixed(2));mapLoad.t=0;}
}
let drawSeq=0,mainRaf=0;
let nextDrawAt=0,lastFrameCap;
function frameCap(){return state.settings?.performance?.fps??SCENE_PERFORMANCE.fps;}
function loop(now,fromOutput){
  if(!fromOutput)mainRaf=performance.now();
  mapTick(now);syncMedia();syncMapModels();
  if(frame%60===59)releaseCameraIfUnused();
  const fps=frameCap(),period=1000/fps;
  if(!lastTime||fps!==lastFrameCap){nextDrawAt=lastTime?Math.max(lastTime+period,now):now;lastFrameCap=fps;}
  if(!pageHidden&&(!paused||depthActive())&&!exporting&&!document.body.classList.contains('splash-on')&&now>=nextDrawAt-1){
    const dt=lastTime?Math.min(.1,(now-lastTime)/1000):1/fps;
    if(lastTime)mapLoadStep((now-lastTime)/1000);if(!paused)elapsed+=dt;lastTime=now;
    nextDrawAt=Math.max(nextDrawAt+period,now+period/2);
    const t0=performance.now();try{draw(elapsed,paused?0:dt);}catch(e){message(e.message,true,'render');}sensors.frameTiming(performance.now()-t0,dt);
  }
  if(!fromOutput)requestAnimationFrame(loop);
}

// ---------- library ----------
const SETUP_COLOR='#71f4a8';
function renderLibrary(){
  const root=$('library');root.replaceChildren();
  {const {root:pr,body}=ui.panel({id:'layers',title:'Layers',color:SETUP_COLOR,count:LAYER_SETUPS.length}),box=el('div','chips');
    for(const [name,description] of LAYER_SETUPS){
      const b=el('button','mbtn library-node library-setup',name);b.type='button';b.dataset.setup=name;b.style.setProperty('--cat',SETUP_COLOR);
      b.title=description+' Fills an empty layer, or adds a new one.';b.onclick=()=>attempt(()=>addSetup(name));box.append(b);
    }
    body.append(box);root.append(pr);}
  for(const cat of CATEGORIES){
    const types=Object.keys(TYPES).filter(t=>TYPES[t].category===cat.id&&!TYPES[t].retired);
    if(GROUPS[cat.id]){
      const items=groupedItems(cat.id),{root:pr,body}=ui.panel({id:cat.id,title:cat.label,color:cat.color,count:items.length});
      for(const group of GROUPS[cat.id]){
        const list=items.filter(it=>it.group===group);if(!list.length)continue;
        body.append(el('div','lib-sub',group));
        const box=el('div','chips');for(const it of list)box.append(libraryButton(it.type,it.label,it.description,it.props,cat.color));
        body.append(box);
      }
      root.append(pr);continue;
    }
    const {root:pr,body}=ui.panel({id:cat.id,title:cat.label,color:cat.color,count:types.length,open:!['controls','audio','composite'].includes(cat.id)});
    const box=el('div','chips');for(const t of types)box.append(libraryButton(t,TYPES[t].label,TYPES[t].description,{},cat.color));
    body.append(box);root.append(pr);
  }
  // Your saved node groups: click to add, × to forget.
  const custom=customNodes();if(!custom.length){ui.accordion(root);return;}
  const {root:pr,body}=ui.panel({id:'custom',title:'Custom',color:CUSTOM_COLOR,count:custom.length}),box=el('div','chips');
  for(const c of custom){
    const b=el('button','mbtn library-node custom-node');b.type='button';b.dataset.custom=c.name;b.title=`${c.nodes.length} nodes · click to add`;b.style.setProperty('--cat',CUSTOM_COLOR);b.append(document.createTextNode(c.name));
    const x=el('span','custom-x','×');x.title='Remove from Custom';x.setAttribute('role','button');x.setAttribute('aria-label','Remove '+c.name);x.onclick=e=>{e.stopPropagation();removeCustom(c.name);};
    b.append(x);b.onclick=()=>insertCustom(c);box.append(b);
  }
  body.append(box);root.append(pr);ui.accordion(root);
}
const CUSTOM_COLOR='#e5e7eb';
// Waveforms and Emitters are listed per mode: each waveform / simulation is its own library entry.
const GROUPS={inputs:['Media','Data'],waveforms:['Classic','Organic','Math','Tech','Media'],emitters:['Simple emitters','WebGPU emitters'],'3d':['Objects','Environments','Cloner','Effectors','Look'],deformers:['Bend','Symmetry','Noise']};
function groupedItems(cat){
  const items=[];
  for(const t of Object.keys(TYPES).filter(t=>TYPES[t].category===cat&&!TYPES[t].retired)){
    const T=TYPES[t],group=T.group||GROUPS[cat][0];
    if(MODES[t]){for(const [mode,label] of MODES[t])if(!HIDDEN_MODES.has(mode))items.push({type:t,props:{mode},label,group:MODE_GROUPS[t]?.[mode]||group,description:`${label} · ${T.label}. ${T.description}`});}
    else items.push({type:t,props:{},label:T.label,group,description:T.description});
  }
  return items;
}
function libraryButton(type,label,description,props,color){
  const b=el('button','mbtn library-node');b.type='button';b.draggable=true;b.dataset.type=type;if(props.mode)b.dataset.mode=props.mode;
  b.title=description+(isChain(type)?' · Click to insert after the selected node.':'');b.style.setProperty('--cat',color);
  b.append(document.createTextNode(label));
  b.addEventListener('dragstart',e=>{libDrag=type;e.dataTransfer.setData('application/audiograph-node',JSON.stringify({type,props}));});
  b.addEventListener('dragend',()=>{libDrag=null;dropMark(null);dropOnto(null);});
  b.onclick=()=>addNode(type,undefined,undefined,props);
  return b;
}
$('librarySearch').addEventListener('input',()=>{
  const q=$('librarySearch').value.trim().toLowerCase();
  document.querySelectorAll('#library .library-node').forEach(b=>b.classList.toggle('hidden',!!q&&!(b.textContent+' '+b.title).toLowerCase().includes(q)));
  document.querySelectorAll('#library .panel').forEach(p=>{const any=[...p.querySelectorAll('.library-node')].some(b=>!b.classList.contains('hidden'));p.classList.toggle('lib-empty',!any);if(q&&any)p.classList.remove('collapsed');});
  if(!q)ui.accordion($('library'));
  document.querySelectorAll('#library .lib-sub').forEach(s=>{const box=s.nextElementSibling;s.classList.toggle('hidden',![...box.children].some(b=>!b.classList.contains('hidden')));});
});

// ---------- graph editor ----------
function summary(n){
  const p=n.props,t=TYPES[n.type];
  if(n.type==='audioIn')return sourceName();
  if(n.type==='computer')return p.source==='helper'?`local helper :${p.port}`:'browser estimates';
  if(n.type==='clock')return `${p.bpm} BPM`;
  if(n.type==='midi')return `CC ${p.cc}${p.channel?' · ch '+p.channel:''}${p.note>=0?' · note '+p.note:''}`;
  if(n.type==='pointer')return 'mouse · keys';
  if(MODES[n.type])return t.label;
  if(n.type==='text')return p.text;
  if(['image','video'].includes(n.type))return mediaEls.get(n.id)?.name||'no file';
  if(n.type==='camera')return 'live';
  if(n.type==='templateMorph')return `${p.from} → ${p.to} · ${Math.round(p.mix)}%`;
  if(isEngine(n.type)){const m=engines.get(n.id)?.mediaName,r=t.props.render?.labels.find(l=>l[0]===p.render)?.[1];return [r,m||(mediaKind(n)?(mediaKind(n)==='object'?'built-in knot':n.type==='splat'?'demo cloud':'no file'):'')].filter(Boolean).join(' · ');}
  if(n.type==='value')return String(p.value);
  if(n.type==='oscillator')return `${p.wave} · ${p.rate} Hz`;
  if(n.type==='audio')return `${p.band} ×${p.gain}`;
  if(n.type==='palette')return p.mode==='solid'?'solid':paletteStops(p).simple.join(' ');
  for(const k of simKeys(graph(),n)){const s=t.props[k];if(s.kind==='select')return String(s.labels?.find(l=>l[0]===p[k])?.[1]??p[k]);if(s.kind==='number')return `${s.label} ${+p[k].toFixed(2)}`;}
  return t.description;
}
function updateSummaries(){updatePalettePreview();for(const box of document.querySelectorAll('#nodes .node')){const n=findNode(box.dataset.id);if(n){box.querySelector('.node-summary').textContent=summary(n);box.classList.toggle('needs-sound',n.type==='audioIn'&&needsSound());}}}
function visiblePorts(g,n){
  const t=TYPES[n.type],all=inputsOf(n.type),ins=[];
  for(const [k,type] of Object.entries(all))if(Object.hasOwn(t.inputs,k)||g.edges.some(e=>e.to===n.id&&e.input===k))ins.push([k,type]);
  if(isEngine(n.type))for(const e of g.edges)if(e.to===n.id&&OPT_PORT.test(e.input))ins.push([e.input,'number']);
  return {ins,outs:Object.entries(t.outputs)};
}
const jobOf=n=>({...engineSpec(n),chips:n.props.chips,look:n.props.look,wiredEmit:n.type==='gpuParticles'&&state.layers.some(g=>g.edges.some(e=>e.to===n.id&&e.input==='emit'))});
// Engine knob labels that don't fit under a knob.
const OPT_SHORT={'Pressure iterations':'Pressure','Emitter spin':'Spin','Temperature':'Temp.'};
function optLabel(n,key){const r=engines.get(n.id)?.optRange(jobOf(n),key.slice(4));return r?.label||key.slice(4);}
function portLabel(n,key){return TYPES[n.type].props[key]?.label||(OPT_PORT.test(key)?optLabel(n,key):key);}
function renderGraph(){
  const g=graph();$('nodes').replaceChildren();
  for(const old of thumbs.keys())thumbs.delete(old);
  for(const n of g.nodes){
    const t=TYPES[n.type],box=el('article','node'+(n.id===selected||multi.has(n.id)?' selected':'')+(nodeErrors.has(n.id)?' error':''));
    box.dataset.id=n.id;box.dataset.type=n.type;box.style.left=n.x+'px';box.style.top=n.y+'px';box.style.setProperty('--cat',catOf(n.type).color);
    if(n.bypass)box.classList.add('bypassed');if(n.type==='audioIn'&&needsSound())box.classList.add('needs-sound');if(n.id===previewId)box.classList.add('previewing');
    const head=el('div','node-head');head.append(el('div','node-title',nodeTitle(n)),el('div','node-summary',summary(n)));box.append(head);
    const acts=el('div','node-acts'),act=(cls,label,title,fn)=>{const b=el('button','node-act '+cls,label);b.type='button';b.title=title;b.setAttribute('aria-label',title);b.addEventListener('pointerdown',e=>e.stopPropagation());b.onclick=e=>{e.stopPropagation();fn();};acts.append(b);return b;};
    if(canPreview(n))act('act-preview','\u25C9',n.id===previewId?'Stop previewing (V)':'Preview this node in the viewport (V)',()=>setPreview(n.id)).classList.toggle('on',n.id===previewId);
    if(n.type!=='output')act('act-bypass','\u23FB',n.bypass?'Enable this node (B)':'Bypass this node — pass its input straight through (B)',()=>toggleBypass([n.id])).classList.toggle('on',!!n.bypass);
    head.append(acts);
    if(t.engine||t.fx||n.type==='output'){const c=el('canvas','node-thumb');c.width=160;c.height=90;box.append(c);thumbs.set(n.id,c);}
    const ports=el('div','ports'),{ins,outs}=visiblePorts(g,n);
    for(const [dir,list] of [['in',ins],['out',outs]])for(const [key,type] of list){
      const connected=g.edges.some(e=>dir==='in'?e.to===n.id&&e.input===key:e.from===n.id&&e.out===key);
      const label=dir==='in'?portLabel(n,key):key;
      const port=el('button',`port ${dir} ${type}${connected?' connected':''}`,label);
      port.type='button';port.dataset.node=n.id;port.dataset.port=key;port.dataset.direction=dir;port.dataset.ptype=type;port.title=`${dir==='in'?'Input':'Output'}: ${label} (${type})`;
      if(pending?.id===n.id&&pending.port===key&&dir==='out')port.classList.add('pending');
      if(dir==='out')port.addEventListener('pointerdown',e=>startWire(e,n,key,type));
      port.onclick=e=>{
        e.stopPropagation();
        if(dir==='out'){if(port._dragged){port._dragged=false;return;}pending={id:n.id,port:key,type};message(`Now click an input (or a node) to connect ${key}. Esc cancels.`);renderGraph();}
        else if(pending){const p=pending;pending=null;connection(p.id,p.port,n.id,key);}
        else if(connected)edit((p,g)=>{g.edges=g.edges.filter(e=>!(e.to===n.id&&e.input===key));},'Disconnected');
        else message('Drag from an output dot to this input.',true);
      };
      ports.append(port);
    }
    box.append(ports);
    box.addEventListener('pointerdown',e=>{
      if(e.target.closest('.port'))return;
      if(pending){e.stopPropagation();const p=pending;pending=null;portMenu(n,p,e.clientX,e.clientY);return;}
      if(e.shiftKey||e.metaKey||e.ctrlKey){const ids=new Set(selIds());ids.has(n.id)?ids.delete(n.id):ids.add(n.id);setSelection([...ids]);return;}
      if(multi.has(n.id))return;
      if(selected!==n.id||multi.size)setSelection([n.id]);
    });
    head.addEventListener('pointerdown',e=>{if(!pending)startMove(e,n,box);});
    $('nodes').append(box);
  }
  applyView();requestAnimationFrame(renderWires);
}
const portEl=(id,port,dir)=>$('nodes').querySelector(`.port[data-node="${id}"][data-port="${port}"][data-direction="${dir}"]`);
function portXY(p,dir){
  const r=p.getBoundingClientRect(),b=$('graphViewport').getBoundingClientRect();
  const z=uiZ();return [(((dir==='out'?r.right:r.left)-b.left)/z-view.x)/view.zoom,((r.top+r.height/2-b.top)/z-view.y)/view.zoom];
}
const curve=(x1,y1,x2,y2)=>{const bend=Math.max(40,Math.abs(x2-x1)*.45);return `M ${x1} ${y1} C ${x1+bend} ${y1},${x2-bend} ${y2},${x2} ${y2}`;};
function renderWires(){
  const svg=$('wires');[...svg.querySelectorAll('.wire')].forEach(w=>w.remove());const g=graph();
  for(const edge of g.edges){
    const a=portEl(edge.from,edge.out,'out'),b=portEl(edge.to,edge.input,'in');if(!a||!b)continue;
    const [x1,y1]=portXY(a,'out'),[x2,y2]=portXY(b,'in'),wire=document.createElementNS('http://www.w3.org/2000/svg','path');
    wire.setAttribute('d',curve(x1,y1,x2,y2));wire.setAttribute('class','wire '+(a.dataset.ptype==='any'?resolveOut(g,g.nodes.find(m=>m.id===edge.from),edge.out):a.dataset.ptype));Object.assign(wire.dataset,{from:edge.from,out:edge.out,to:edge.to,input:edge.input});
    wire.setAttribute('tabindex','0');wire.setAttribute('role','button');wire.setAttribute('aria-label',`Remove connection ${edge.out} → ${edge.input}`);
    const remove=()=>edit((p,g)=>{g.edges=g.edges.filter(e=>!(e.from===edge.from&&e.out===edge.out&&e.to===edge.to&&e.input===edge.input));},'Removed connection');
    wire.onclick=remove;wire.onkeydown=e=>{if(e.key==='Enter'||e.key==='Delete')remove();};svg.append(wire);
  }
}
function startWire(event,n,key,type){
  if(event.button!==0)return;event.preventDefault();event.stopPropagation();
  const src=event.currentTarget,svg=$('wires'),ghost=document.createElementNS('http://www.w3.org/2000/svg','path');ghost.setAttribute('class','wire-ghost');
  const [x1,y1]=portXY(src,'out'),start={x:event.clientX,y:event.clientY};let moved=false,target=null;
  const vb=()=>$('graphViewport').getBoundingClientRect();
  const move=e=>{
    if(!moved&&Math.hypot(e.clientX-start.x,e.clientY-start.y)<5)return;
    if(!moved){moved=true;svg.append(ghost);}
    const b=vb(),z=uiZ(),x2=((e.clientX-b.left)/z-view.x)/view.zoom,y2=((e.clientY-b.top)/z-view.y)/view.zoom;ghost.setAttribute('d',curve(x1,y1,x2,y2));
    const hit=document.elementFromPoint(e.clientX,e.clientY)?.closest('.port.in,.node');
    if(target!==hit){target?.classList.remove('drop-target');target=hit&&hit.classList.contains('port')&&compatible(type,hit.dataset.ptype)?hit:hit?.classList.contains('node')?hit:null;if(target?.classList.contains('port'))target.classList.add('drop-target');}
  };
  const end=e=>{
    window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',end);ghost.remove();target?.classList.remove('drop-target');
    if(!moved)return;src._dragged=true;setTimeout(()=>{src._dragged=false;},0);
    if(target?.classList.contains('port'))connection(n.id,key,target.dataset.node,target.dataset.port);
    else if(target?.classList.contains('node')&&target.dataset.id!==n.id)portMenu(findNode(target.dataset.id),{id:n.id,port:key,type},e.clientX,e.clientY);
  };
  window.addEventListener('pointermove',move);window.addEventListener('pointerup',end);
}
// ---------- node search ----------
const pointer={x:0,y:0,inGraph:false};
function searchItems(){
  const items=[];
  for(const cat of CATEGORIES){
    if(GROUPS[cat.id]){for(const it of groupedItems(cat.id))items.push({type:it.type,props:it.props,label:it.label,cat:`${cat.label} · ${it.group}`,color:cat.color,text:`${it.label} ${cat.label} ${it.group} ${it.description}`});continue;}
    for(const t of Object.keys(TYPES))if(TYPES[t].category===cat.id&&!TYPES[t].retired)items.push({type:t,props:{},label:TYPES[t].label,cat:cat.label,color:cat.color,text:`${TYPES[t].label} ${cat.label} ${TYPES[t].description}`});
  }
  for(const c of customNodes())items.push({type:'custom',custom:c,props:{},label:c.name,cat:'Custom',color:CUSTOM_COLOR,text:`${c.name} Custom`});
  return items;
}
function rankItems(items,q){
  q=q.trim().toLowerCase();if(!q)return items;
  const words=q.split(/\s+/);
  return items.map(it=>{const l=it.label.toLowerCase(),t=it.text.toLowerCase();if(!words.every(w=>t.includes(w)))return null;
    return [l===q?0:l.startsWith(q)?1:l.split(/\W+/).some(w=>w.startsWith(words[0]))?2:l.includes(q)?3:it.cat.toLowerCase().includes(q)?4:5,it];})
    .filter(Boolean).sort((a,b)=>a[0]-b[0]).map(x=>x[1]);
}
// Place a node at a graph point; dropped on a wire, a chain node is spliced into it.
// Splice node n into the wire (from→to): source → n → destination. Returns false when the ports don't fit.
function spliceInto(g,n,wire,dry=false){
  const e=g.edges.find(e=>e.from===wire.from&&e.out===wire.out&&e.to===wire.to&&e.input===wire.input);
  if(!e||e.from===n.id||e.to===n.id||!isChain(n.type))return false;
  const src=g.nodes.find(m=>m.id===e.from),dst=g.nodes.find(m=>m.id===e.to),srcType=TYPES[src.type].outputs[e.out];
  const inPort=Object.entries(inputsOf(n.type)).find(([,t])=>compatible(srcType,t))?.[0],outPort=Object.entries(TYPES[n.type].outputs).find(([,t])=>compatible(t,inputsOf(dst.type)[e.input]))?.[0];
  if(!inPort||!outPort)return false;if(dry)return true;
  g.edges=g.edges.filter(x=>x!==e);g.edges.push({from:e.from,out:e.out,to:n.id,input:inPort},{from:n.id,out:outPort,to:e.to,input:e.input});return true;
}
// Generous wire targeting: the wire passing closest to a graph-space rect (a dragged node's body) or point, within tol.
// Several wires under a node: the one nearest its centre wins. fits() skips wires whose ports would not take the node.
function wireNear(rect,tol,fits){
  let best=null,score=Infinity;const cx=rect.x+rect.w/2,cy=rect.y+rect.h/2;
  for(const w of $('wires').querySelectorAll('.wire')){
    if(!w.dataset.from||fits&&!fits(w.dataset))continue;
    const L=w.getTotalLength(),steps=Math.max(8,Math.ceil(L/10));
    for(let i=0;i<=steps;i++){const q=w.getPointAtLength(L*i/steps),d=Math.hypot(Math.max(rect.x-q.x,0,q.x-rect.x-rect.w),Math.max(rect.y-q.y,0,q.y-rect.y-rect.h));
      if(d>tol)continue;const sc=d*1e3+Math.hypot(q.x-cx,q.y-cy);if(sc<score){score=sc;best=w;}}
  }
  return best;
}
const toGraph=(x,y)=>{const r=$('graphViewport').getBoundingClientRect(),z=uiZ();return {x:((x-r.left)/z-view.x)/view.zoom,y:((y-r.top)/z-view.y)/view.zoom};};
// A wire near a screen point (drops, node search): ~22 screen px of slack.
const wireAt=(x,y,fits)=>{const p=toGraph(x,y),t=22/view.zoom;return wireNear({x:p.x,y:p.y,w:0,h:0},t,fits);};
// The library node being dragged (dragover cannot read its data) and the wire it would drop into.
let libDrag=null,dropWire=null;
const dropMark=w=>{if(dropWire===w)return;dropWire?.classList.remove('wedge');dropWire=w;w?.classList.add('wedge');};
const fitsType=type=>d=>{const g=graph();return spliceInto({...g,edges:g.edges},node(type,0,0,{}),d,true);};
// Replace: a node dropped onto a node (from the library, or dragged across the graph) takes its place and keeps its
// wires. Each wire goes to the port of the same name when it fits, else the first free port whose type fits; wires
// nothing fits are dropped. Returns how many wires were kept.
function rewireTo(g,oldId,n){
  const ins=inputsOf(n.type),outs=TYPES[n.type].outputs,used=new Set(),edges=[];let kept=0;
  for(const e of g.edges){
    if(e.to===oldId){if(e.from===n.id)continue;const src=g.nodes.find(m=>m.id===e.from),t=src&&(TYPES[src.type].outputs[e.out]??'any');
      const fit=k=>!used.has(k)&&compatible(t,ins[k]),port=fit(e.input)?e.input:Object.keys(ins).find(fit);
      if(port){used.add(port);edges.push({...e,to:n.id,input:port});kept++;}}
    else if(e.from===oldId){if(e.to===n.id)continue;const dst=g.nodes.find(m=>m.id===e.to),t=dst&&inputsOf(dst.type)[e.input];
      const fit=k=>compatible(outs[k],t),port=outs[e.out]&&fit(e.out)?e.out:Object.keys(outs).find(fit);
      if(port){edges.push({...e,from:n.id,out:port});kept++;}}
    else edges.push(e);
  }
  g.edges=edges;return kept;
}
// Where applicable: never the Output, and the newcomer must keep at least one of the old node's wires (or it had none).
function canReplace(type,oldId,movingId){
  const g=graph(),old=g.nodes.find(m=>m.id===oldId);if(!old||oldId===movingId||old.type==='output'||type==='output'||!Object.hasOwn(TYPES,type))return false;
  const wires=g.edges.filter(e=>(e.to===oldId&&e.from!==movingId)||(e.from===oldId&&e.to!==movingId));if(!wires.length)return true;
  const t={...g,nodes:[...g.nodes],edges:g.edges.filter(e=>e.from!==movingId&&e.to!==movingId)};return rewireTo(t,oldId,{id:'\u0000new',type})>0;
}
function replaceNode(type,props,oldId){
  let made=null;const label=TYPES[type].label;
  const ok=edit((p,g)=>{
    const old=g.nodes.find(m=>m.id===oldId);if(!old)return false;
    const n=node(type,old.x,old.y,clone(props||{}));made=n;g.nodes[g.nodes.indexOf(old)]=n;
    rewireTo(g,old.id,n);
  },`Replaced with ${label}`);
  if(ok!==false&&made){selected=made.id;renderUI();}
}
// A node already in the graph dropped onto another: it leaves its own wires, moves into the other's place and takes its wires.
function replaceWithExisting(g,mover,oldId){
  const old=g.nodes.find(m=>m.id===oldId);if(!old)return false;
  g.edges=g.edges.filter(e=>e.from!==mover.id&&e.to!==mover.id);rewireTo(g,oldId,mover);
  mover.x=old.x;mover.y=old.y;g.nodes.splice(g.nodes.indexOf(old),1);return true;
}
let dropNode=null;
const dropOnto=el=>{if(dropNode===el)return;dropNode?.classList.remove('replace-target');dropNode=el;el?.classList.add('replace-target');};
const nodeAt=(x,y,skip)=>{for(const e of document.elementsFromPoint(x,y)){const b=e.closest('#graphViewport .node[data-id]');if(b&&b!==skip)return b;}return null;};
function placeNode(it,gx,gy,wire){
  if(it.custom)return insertCustom(it.custom,gx-84,gy-20);
  if(!wire)return addNode(it.type,Math.round(gx-84),Math.round(gy-20),clone(it.props));
  let made=null;
  const ok=edit((p,g)=>{
    const n=node(it.type,Math.round(gx-84),Math.round(gy-20),clone(it.props));made=n;g.nodes.push(n);
    if(wire)spliceInto(g,n,wire);
    if(isGenerator(it.type))routeVisual(g,n,TYPES[it.type].outputs.shape?'shape':'image');
  },`Added ${it.label}`);
  if(ok&&made){selected=made.id;renderUI();}
}
function closeSearch(){document.querySelector('.node-search')?.remove();}
function openSearch(){
  closeSearch();closeMenu();
  const vp=$('graphViewport'),r=vp.getBoundingClientRect();
  const cx=pointer.inGraph?pointer.x:r.left+r.width/2,cy=pointer.inGraph?pointer.y:r.top+r.height/3;
  const z=uiZ(),gx=((cx-r.left)/z-view.x)/view.zoom,gy=((cy-r.top)/z-view.y)/view.zoom;
  const w=wireAt(cx,cy),wire=w?{...w.dataset}:null;
  const box=el('div','node-search'),input=el('input'),list=el('div','node-search-list'),items=searchItems();
  input.type='search';input.placeholder=wire?'Insert into wire…':'Search nodes…';input.setAttribute('aria-label','Search nodes');list.setAttribute('role','listbox');
  let shown=[],active=0;
  const pick=it=>{closeSearch();placeNode(it,gx,gy,wire);};
  const render=()=>{
    shown=rankItems(items,input.value).slice(0,40);active=Math.min(active,Math.max(0,shown.length-1));list.replaceChildren();
    if(!shown.length)list.append(el('div','node-search-empty','No match'));
    shown.forEach((it,i)=>{const b=el('button','node-search-item'+(i===active?' active':''));b.type='button';b.setAttribute('role','option');b.style.setProperty('--cat',it.color);
      b.append(el('span','ns-label',it.label),el('span','ns-cat',it.cat));
      b.onpointerdown=e=>e.preventDefault();b.onclick=()=>pick(it);list.append(b);});
    list.querySelector('.active')?.scrollIntoView({block:'nearest'});
  };
  input.oninput=()=>{active=0;render();};
  input.onkeydown=e=>{
    const up=box.style.flexDirection==='column-reverse',next=e.key==='Tab'?!e.shiftKey:e.key===(up?'ArrowUp':'ArrowDown'),prev=e.key==='Tab'?e.shiftKey:e.key===(up?'ArrowDown':'ArrowUp');
    if(next){e.preventDefault();active=(active+1)%Math.max(1,shown.length);render();}
    else if(prev){e.preventDefault();active=(active-1+shown.length)%Math.max(1,shown.length);render();}
    else if(e.key==='Enter'){e.preventDefault();if(shown[active])pick(shown[active]);}
    else if(e.key==='Escape'){e.preventDefault();closeSearch();}
  };
  input.onblur=()=>setTimeout(()=>{if(!box.contains(document.activeElement))closeSearch();},0);
  box.append(input,list);document.body.append(box);render();
  const b=box.getBoundingClientRect(),W=innerWidth/z,H=innerHeight/z,bw=b.width/z,bh=b.height/z,mx=cx/z,my=cy/z;box.style.left=Math.max(8,Math.min(mx,W-bw-8))+'px';
  // Near the bottom edge the box grows upward from the cursor, so filtering keeps it next to the cursor.
  if(my+bh+8>H&&my>H/2){box.style.bottom=Math.max(8,H-my)+'px';box.style.flexDirection=list.style.flexDirection='column-reverse';}else box.style.top=Math.max(8,my)+'px';
  input.focus();
}
function closeMenu(){document.querySelector('.port-menu')?.remove();}
function portMenu(target,from,x,y){
  closeMenu();renderGraph();
  const t=TYPES[target.type],keep=new Set(simKeys(graph(),target)),options=Object.entries(inputsOf(target.type)).filter(([k,type])=>compatible(from.type,type)&&(!t.props[k]||keep.has(k)));
  if(isEngine(target.type)&&from.type==='number'){
    const e=engines.get(target.id);let ctl=[];try{ctl=e?.status==='ready'?e.controls(jobOf(target))||[]:[];}catch{}
    for(const c of ctl)if(c.type==='range')options.push(['opt_'+c.id,'number']);
  }
  if(!options.length){message(`${t.label} has no ${from.type} input`,true);return;}
  if(options.length===1){connection(from.id,from.port,target.id,options[0][0]);return;}
  const menu=el('div','port-menu');menu.setAttribute('role','menu');
  menu.append(el('div','port-menu-title',`Connect to ${t.label}`));
  for(const [k] of options){const b=el('button','',portLabel(target,k));b.type='button';b.dataset.port=k;b.onclick=()=>{closeMenu();connection(from.id,from.port,target.id,k);};menu.append(b);}
  document.body.append(menu);
  const z=uiZ(),r=menu.getBoundingClientRect();menu.style.left=Math.min(x/z,(innerWidth-r.width)/z-8)+'px';menu.style.top=Math.min(y/z,(innerHeight-r.height)/z-8)+'px';
  menu.querySelector('button')?.focus();
}
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.port-menu'))closeMenu();},true);
function applyView(){$('graphWorld').style.transform=`translate(${view.x}px,${view.y}px) scale(${view.zoom})`;}
// Drag the header to move. Press and hold (or Alt-drag) to pull the node out of its chain; the chain heals.
const HOLD_MS=380;
function startMove(event,n,box){
  if(event.button!==0)return;event.preventDefault();const before=clone(state),start={x:event.clientX,y:event.clientY,nx:n.x,ny:n.y};box.setPointerCapture(event.pointerId);box.classList.add('dragging');
  const live=findNode(n.id);let moved=false,detached=false,target=null,over=null;
  // Dragging one of several selected nodes moves them all.
  const group=multi.has(n.id)?[...multi].filter(id=>id!==n.id).map(id=>{const m=findNode(id);return {m,x:m.x,y:m.y,box:$('nodes').querySelector(`.node[data-id="${id}"]`)};}):[];
  const loose=()=>{const g=state.layers.find(g=>g.id===active);return !g.edges.some(e=>e.from===n.id||e.to===n.id);};
  const mark=w=>{if(target===w)return;target?.classList.remove('wedge');target=w;w?.classList.add('wedge');};
  const detach=()=>{
    if(detached)return;detached=true;clearTimeout(hold);
    const g=state.layers.find(g=>g.id===active),had=g.edges.some(e=>e.from===n.id||e.to===n.id);
    if(!had){box.classList.remove('hold');return;}
    detachEdges(g,n.id);box.classList.remove('hold');box.classList.add('detached');renderWires();message('Detached · drop it anywhere');
  };
  const hold=group.length?0:setTimeout(()=>{if(!moved){box.classList.add('hold');detach();}},HOLD_MS);
  if(event.altKey&&!group.length)detach();
  const move=e=>{
    if(!moved&&Math.hypot(e.clientX-start.x,e.clientY-start.y)<4)return;moved=true;clearTimeout(hold);
    const z=uiZ()*view.zoom;live.x=Math.round(Math.max(-10000,Math.min(10000,start.nx+(e.clientX-start.x)/z)));live.y=Math.round(Math.max(-10000,Math.min(10000,start.ny+(e.clientY-start.y)/z)));box.style.left=live.x+'px';box.style.top=live.y+'px';for(const o of group){o.m.x=o.x+live.x-start.nx;o.m.y=o.y+live.y-start.ny;if(o.box){o.box.style.left=o.m.x+'px';o.box.style.top=o.m.y+'px';}}renderWires();
    // An unconnected node dropped on a wire wedges itself in between.
    // Dropped onto another node (where it fits): it replaces that node and takes over its wires.
    const on=group.length?null:nodeAt(e.clientX,e.clientY,box);over=on&&canReplace(n.type,on.dataset.id,n.id)?on:null;dropOnto(over);
    target=null;mark(!over&&!group.length&&loose()&&isChain(n.type)?wireNear({x:live.x,y:live.y,w:box.offsetWidth,h:box.offsetHeight},18,d=>d.from!==n.id&&d.to!==n.id&&spliceInto(graph(),live,d,true)):null);
  };
  const end=()=>{clearTimeout(hold);box.classList.remove('dragging','hold','detached');box.removeEventListener('pointermove',move);box.removeEventListener('pointerup',end);box.removeEventListener('pointercancel',end);
    const w=target&&{...target.dataset},rid=over?.dataset.id;mark(null);dropOnto(null);
    attempt(()=>{let label=detached?'Detached node':group.length?`Moved ${group.length+1} nodes`:'Moved node';
      if(rid){const g=state.layers.find(g=>g.id===active),old=g.nodes.find(m=>m.id===rid);if(old&&replaceWithExisting(g,live,rid)){label=`Replaced ${TYPES[old.type].label} with ${TYPES[n.type].label}`;if(selected===rid)selected=n.id;multi.delete(rid);}}
      else if(w){const g=state.layers.find(g=>g.id===active);if(spliceInto(g,live,w))label=`Wedged ${TYPES[n.type].label} into the wire`;}
      commit(clone(state),label,before);});};
  box.addEventListener('pointermove',move);box.addEventListener('pointerup',end);box.addEventListener('pointercancel',end);
}
let fitPending=false;
function fit(){
  const g=graph(),vp=$('graphViewport');
  if(!vp.clientWidth||!vp.clientHeight){fitPending=true;return;}
  fitPending=false;
  if(!g.nodes.length){view.x=20;view.y=20;view.zoom=.9;applyView();return;}
  const sizes=nodeSizes();
  const minX=Math.min(...g.nodes.map(n=>n.x)),minY=Math.min(...g.nodes.map(n=>n.y));
  const maxX=Math.max(...g.nodes.map(n=>n.x+(sizes.get(n.id)?.[0]??190))),maxY=Math.max(...g.nodes.map(n=>n.y+(sizes.get(n.id)?.[1]??230)));
  const w=maxX-minX,h=maxY-minY;
  view.zoom=Math.min(1,Math.max(1,vp.clientWidth-36)/w,Math.max(1,vp.clientHeight-36)/h);
  view.x=(vp.clientWidth-w*view.zoom)/2-minX*view.zoom;view.y=(vp.clientHeight-h*view.zoom)/2-minY*view.zoom;applyView();requestAnimationFrame(renderWires);
}

function nodeSizes(){return new Map([...$('nodes').querySelectorAll('.node')].map(b=>[b.dataset.id,[b.offsetWidth||190,b.offsetHeight||230]]));}
function arrangeGraph(g,sizes){
  const ids=g.nodes.map(n=>n.id),ins=new Map(ids.map(i=>[i,[]])),outs=new Map(ids.map(i=>[i,[]]));
  for(const e of g.edges)if(ins.has(e.to)&&outs.has(e.from)&&e.from!==e.to){ins.get(e.to).push(e.from);outs.get(e.from).push(e.to);}
  const depth=new Map(ids.map(i=>[i,0]));
  for(const {id} of order(g))for(const f of ins.get(id))depth.set(id,Math.max(depth.get(id),depth.get(f)+1));
  for(const i of ids)if(!ins.get(i).length&&outs.get(i).length)depth.set(i,Math.max(0,Math.min(...outs.get(i).map(o=>depth.get(o)))-1));
  const last=Math.max(0,...depth.values());for(const n of g.nodes)if(n.type==='output')depth.set(n.id,last);
  const cols=[],loose=[];
  for(const n of g.nodes){
    if(!ins.get(n.id).length&&!outs.get(n.id).length)loose.push(n);
    else (cols[depth.get(n.id)]||=[]).push(n);
  }
  const pos=new Map(),rank=new Map(ids.map((id,i)=>[id,i])),GAP_X=52,GAP_Y=24;let x=40;const heights=[];
  const size=n=>sizes.get(n.id)??[190,230];
  cols.forEach((col,d)=>{if(!col)return;
    const key=n=>{const p=ins.get(n.id).filter(f=>pos.has(f));return p.length?p.reduce((a,f)=>a+pos.get(f).cy,0)/p.length:Infinity;};
    col.sort((a,b)=>key(a)-key(b)||rank.get(a.id)-rank.get(b.id));
    let y=0,w=0;for(const n of col){const [nw,nh]=size(n);pos.set(n.id,{x,y,cy:y+nh/2});y+=nh+GAP_Y;w=Math.max(w,nw);}
    heights[d]=y-GAP_Y;x+=w+GAP_X;});
  const tall=Math.max(0,...heights.filter(h=>h!=null));
  cols.forEach((col,d)=>{if(col)for(const n of col){const p=pos.get(n.id);n.x=Math.round(p.x);n.y=Math.round(40+(tall-heights[d])/2+p.y);}});
  const limit=Math.max(x-GAP_X,40+Math.ceil(Math.sqrt(loose.length))*210);
  let left=40,top=40+tall+(tall?GAP_Y*2:0),row=0;
  for(const n of loose){
    const [w,h]=size(n);
    if(left>40&&left+w>limit){left=40;top+=row+GAP_Y;row=0;}
    n.x=left;n.y=top;left+=w+GAP_Y;row=Math.max(row,h);
  }
  const dx=Math.max(0,...g.nodes.map(n=>n.x-9950)),dy=Math.max(0,...g.nodes.map(n=>n.y-9950));
  if(dx||dy)for(const n of g.nodes){n.x-=dx;n.y-=dy;}
}
function fitButton(){
  if(graph().nodes.length>1){const sizes=nodeSizes();edit((p,g)=>arrangeGraph(g,sizes),'Arranged graph');}
  requestAnimationFrame(fit);
}

// ---------- inspector ----------
function section(root,label){const s=el('div','insp-section');if(label)s.append(el('div','insp-label',label));root.append(s);return s;}
// Inspector sections are an accordion: one open at a time, remembered per node type (the first one opens by default).
const foldKey=()=>'agpro.open.'+(findNode(selected)?.type||'layer');
function setFolds(open){
  for(const f of $('properties').querySelectorAll('.insp-fold')){const v=f.dataset.group===open;f.classList.toggle('closed',!v);f.firstChild.setAttribute('aria-expanded',v?'true':'false');}
}
// Help text (descriptions, notes, tips) sits behind a ? in each inspector header; the choice is remembered.
let tipsOn=localStorage.getItem('agpro.tips')==='1';
function tipify(root=$('properties')){
  root.querySelectorAll('.insp-desc,.insp-note:not(.live-value):not(.data-status):not(.lights-status):not(.audio-source):not(.insp-err):not(.ai-status)').forEach(t=>t.classList.add('tip'));
  root.classList.toggle('tips-on',tipsOn);
  const head=root.querySelector('.insp-head');if(!head||head.querySelector('.tips-btn')||!root.querySelector('.tip'))return;
  const b=el('button','tips-btn','?');b.type='button';b.title='Show tips';b.setAttribute('aria-label','Show tips');b.setAttribute('aria-pressed',String(tipsOn));b.dataset.property='tips';
  b.onclick=()=>{tipsOn=!tipsOn;try{localStorage.setItem('agpro.tips',tipsOn?'1':'0');}catch{}root.classList.toggle('tips-on',tipsOn);b.setAttribute('aria-pressed',String(tipsOn));};
  head.prepend(b);
}
function syncFolds(){
  const saved=localStorage.getItem(foldKey()),folds=[...$('properties').querySelectorAll('.insp-fold')];
  setFolds(saved!==null&&folds.some(f=>f.dataset.group===saved)||saved===''?saved:folds[0]?.dataset.group);
}
function fold(root,label){
  const s=el('div','insp-section insp-fold closed');
  const head=el('button','insp-label insp-fold-head',label);head.type='button';s.dataset.group=label;head.setAttribute('aria-expanded','false');
  const body=el('div','insp-fold-body');s.append(head,body);
  head.onclick=()=>{const v=s.classList.contains('closed')?label:'';setFolds(v);try{localStorage.setItem(foldKey(),v);}catch{}};
  root.append(s);return body;
}
// Renderer option knobs (read from the original's panels) are sorted into groups by their label.
// Nodes that run a WebGPU simulation with its own sound knobs.
const SIM_NODES=['gpuParticles','cloner','splat'];
const OPT_GROUPS=[['Setup',/preset|^emitter$|bound|source|model|^type|mode|shape|cloud|scene/i],['Sound',/sensitiv|attack|release|audio|sound|bass|energy|beat|spectrum|react|loud/i],
  ['Camera',/orbit|tilt|zoom|^rotate|walkthrough|camera/i],
  ['Emission',/amount|lifetime|life|size|launch|emit|jet|spawn|count|density|rate|particles|radius/i],['Forces',/drag|gravity|pull|swirl|spin|turbul|curl|flow|wind|speed|attract|viscos|vortic|force|cohes|align|separ|noise|friction|damp|pressure|diffus/i],
  ['Look',/trail|bloom|exposure|glow|colou?r|opacity|contrast|saturat|hue|fade|bright|light|shad|edge|thick|point/i],['Quality',/quality|precision|budget|simulation|time ?scale|step|resolution|iteration|detail/i]];
const optGroup=label=>(OPT_GROUPS.find(([,re])=>re.test(label||''))||['Form'])[0];
function setProp(n,key,value,label){return edit((p,g)=>{g.nodes.find(x=>x.id===n.id).props[key]=value;},`${TYPES[n.type].label}: ${label}`);}
const CAM_VIEW_KNOBS=new Set(['pObjPersp','pObjTilt','pObjRotate','pGsOrbit','pGsTilt','pGsZoom','pG3Yaw','pG3Tilt','pG3Zoom','pG3Focal','pG3Orbit','pG3OrbitSnd']);
function autoOpts(n,key,s){
  if(s&&s.kind!=='number')return {};
  return {auto:!!n.auto?.includes(key),onAuto:on=>edit((p,g)=>{const x=g.nodes.find(x=>x.id===n.id),a=new Set(x.auto||[]);on?a.add(key):a.delete(key);if(a.size)x.auto=[...a];else delete x.auto;},`${s?.label||'Knob'}: auto ${on?'on':'off'}`)};
}
function focalKnob(s,value,def,property,onInput,onChange){
  return ui.knob({label:s.label,min:0,max:s.choices.length-1,step:1,value:s.choices.indexOf(value),def:s.choices.indexOf(def),
    property,format:i=>`${s.choices[i]} mm`,onInput:i=>onInput(s.choices[i]),onChange});
}
function propControl(n,key,s,connected){
  const set=v=>setProp(n,key,v,s.label);
  if(s.kind==='number')return ui.knob({label:s.label,min:s.min,max:s.max,step:s.step,value:n.props[key],def:s.value,property:key,modulated:connected,...autoOpts(n,key,s),
    onInput:v=>live(st=>{const x=findNode(n.id);if(x)x.props[key]=v;}),onChange:()=>liveCommit(`${TYPES[n.type].label}: ${s.label}`)});
  if(s.kind==='select')return ui.chips({options:s.labels||s.choices.map(c=>[c,c]),value:n.props[key],property:key,onChange:set});
  if(s.kind==='bool')return ui.field(s.label,ui.toggle({value:n.props[key],property:key,onChange:set}));
  if(s.kind==='color')return ui.colorField({label:s.label,value:n.props[key],property:key,onChange:v=>live(()=>{findNode(n.id).props[key]=v;})});
  if(s.kind==='text'){const i=el(s.max>200?'textarea':'input');if(s.max>200)i.rows=3;else i.type='text';i.maxLength=s.max;i.value=n.props[key];i.dataset.property=key;i.onchange=()=>set(i.value);return ui.field(s.label,i);}
}
// Shader node: example picker, the code (⌘/Ctrl+Enter or Apply compiles it), its compile errors, and its @knob uniforms as knobs.
function applyShaderCode(id,code,label){
  edit((p,g)=>{const m=g.nodes.find(x=>x.id===id);if(!m)return;
    const old=parseKnobs(m.props.code).map(k=>k.name).join(),ks=parseKnobs(code);
    if(ks.map(k=>k.name).join()!==old)ks.forEach((k,i)=>m.props['k'+(i+1)]=knobDefault(k));
    m.props.code=code;m.props.example=Object.entries(SHADER_EXAMPLES).find(([,c])=>c===code)?.[0]||'Custom';},label);
}
function renderShaderEditor(root,n){
  const T=TYPES.shader,wired=k=>graph().edges.some(e=>e.to===n.id&&e.input===k);
  section(root,'Example').append(ui.chips({options:T.props.example.choices.map(c=>[c,c]),value:n.props.example,property:'example',
    onChange:v=>v==='Custom'?setProp(n,'example','Custom','Example'):applyShaderCode(n.id,SHADER_EXAMPLES[v],'Shader: '+v)}));
  const cs=section(root,'Code'),ta=el('textarea','shader-code');ta.rows=16;ta.spellcheck=false;ta.maxLength=T.props.code.max;ta.value=n.props.code;ta.dataset.property='code';
  const apply=()=>{if(ta.value!==n.props.code)applyShaderCode(n.id,ta.value,'Shader: code');};
  ta.onkeydown=e=>{
    if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){e.preventDefault();apply();}
    else if(e.key==='Tab'&&!e.metaKey&&!e.ctrlKey){e.preventDefault();ta.setRangeText('  ',ta.selectionStart,ta.selectionEnd,'end');}
  };
  const row=el('div','insp-actions'),btn=el('button','btn teal','Apply');btn.type='button';btn.id='shaderApply';btn.title='Compile and run the code (⌘/Ctrl+Enter)';btn.onclick=apply;row.append(btn);
  cs.append(ta,row);
  const err=checkShader(n.props.code);if(err){const e=el('p','insp-note insp-err shader-err',err.message);cs.append(e);}
  const ks=parseKnobs(n.props.code),ksec=section(root,'Knobs');
  if(ks.length){const grid=el('div','knob-grid');ks.forEach((k,i)=>{const key='k'+(i+1);grid.append(propControl(n,key,{...T.props[key],label:k.label,value:knobDefault(k)},wired(key)));});ksec.append(grid);}
  else ksec.append(el('p','insp-note','Add up to four lines like “uniform float warp; // @knob 0..2 =0.5” to get knobs (range and default are optional).'));
  section(root).append(el('p','insp-note','Shadertoy style: write mainImage(out vec4 fragColor, in vec2 fragCoord). iChannel0 is the picture, iChannel1 the sound (row 0.25: spectrum, row 0.75: waveform), iChannel2 this node\'s previous frame (feedback). Also iTime, iResolution, iFrame and uBass, uMids, uHigh, uLevel, uBeat (0–1).'));
}
function renderProps(root,n,keys,folded){
  const t=TYPES[n.type],g=graph(),wired=k=>g.edges.some(e=>e.to===n.id&&e.input===k);
  // Grouped props (spec.group) go into collapsible sections after the ungrouped ones.
  const groups=new Map();if(!folded)for(const k of keys){const gr=t.props[k]?.group;if(gr){if(!groups.has(gr))groups.set(gr,[]);groups.get(gr).push(k);}}
  if(groups.size){renderProps(root,n,keys.filter(k=>!t.props[k]?.group),true);for(const [gr,ks] of groups)renderProps(fold(root,gr),n,ks,true);return;}
  let grid=null,sec=section(root,null);
  for(const k of keys){
    const s=t.props[k],c=propControl(n,k,s,wired(k));if(!c)continue;
    if(s.kind==='number'){if(!grid){grid=el('div','knob-grid');sec.append(grid);}grid.append(c);continue;}
    grid=null;
    if(s.kind==='select'){const sub=section(root,s.label);sub.append(c);sec=section(root,null);}
    else sec.append(c);
  }
  // Color pickers commit on close, not on every input event.
  root.querySelectorAll('input[type=color]').forEach(i=>i.addEventListener('change',()=>liveCommit('Changed color')));
}
function renderSoundEffector(root,n){
  const distribution=fold(root,'Spectrum distribution');
  const choices=ui.chips({options:[['index','Order'],['distance','Distance'],['random','Random'],['x','X'],['y','Y'],['z','Z']],value:n.props.listen,property:'listen',
    onChange:v=>edit((p,g)=>{g.nodes.find(x=>x.id===n.id).props.listen=v;},'Spectrum distribution')});
  choices.style.setProperty('--option-columns',3);distribution.append(choices);
  renderProps(distribution,n,['spread','delay'],true);
  distribution.append(el('p','insp-note','Chooses which frequency band drives each clone: Order maps bass to the first clone and treble to the last; Distance maps outward from the centre; X, Y and Z map along an axis; Random assigns bands randomly. Spread blends that layout with random bands. Delay staggers the response along the array.'));
  renderProps(fold(root,'Response'),n,['intensity','smooth','attack','release','bass','burst','dynamics','spectrumTilt','soundForce'],true);
  const transforms=fold(root,'Transforms');
  for(const [title,keys] of [['Move',['moveX','moveY','moveZ']],['Rotate',['rotateX','rotateY','rotateZ']],['Scale',['scaleX','scaleY','scaleZ','uniformScale','grow']]])
    renderProps(section(transforms,title),n,keys,true);
  transforms.append(el('p','insp-note','Transform amounts are driven by sound, not static object transforms. Uniform scale grows all three axes together; Grow from base anchors that growth. Sound impulse lifts enabled rigid bodies; without a Sound Effector, 3D objects do not react to audio.'));
}
const objectGizmo={tool:null,drag:null},gizmoBounds=new WeakMap();
function renderObjectTransforms(root,n){
  const body=fold(root,'Transforms'),T=TYPES[n.type],particles=n.type==='gpuParticles',cloner=n.type==='cloner'||particles;
  body.classList.add('object-transforms');
  body.append(ui.field('Gizmo',ui.chips({options:[['off','Off'],['move','Move'],['rotate','Rotate'],['scale','Scale']],value:objectGizmo.tool||'off',property:'gizmo',
    onChange:v=>{objectGizmo.tool=v==='off'?null:v;renderProperties();renderOverlay();}})));
  for(const [title,keys] of [['Move',['moveX','moveY','moveZ']],['Rotate',cloner?['rotX','rotY','rotZ']:['tilt','turn','rotation']],['Scale',cloner?['scaleX','scaleY','scaleZ']:['stretchX','stretchY','stretchZ']]]){
    const part=section(body,title),grid=el('div','knob-grid');grid.style.gridTemplateColumns='repeat(3,minmax(0,1fr))';
    keys.forEach((k,i)=>grid.append(propControl(n,k,{...T.props[k],label:'XYZ'[i],unit:title==='Rotate'?'deg':title==='Scale'?'%':''},graph().edges.some(e=>e.to===n.id&&e.input===k))));
    part.append(grid);
    if(title==='Scale')renderProps(part,n,[...(!cloner?['size']:[]),particles?'uniformScale':'scale'],true);
  }
  const legacy=[...['x','y'],...(particles?['scale','tilt','turn','rotation','pulse']:[])].filter(k=>n.props[k]!==T.props[k].value||n.auto?.includes(k)||graph().edges.some(e=>e.to===n.id&&e.input===k));
  if(legacy.length)renderProps(section(body,'Legacy view controls'),n,legacy,true);
}
function renderProperties(){
  $('previewWrap').classList.toggle('pinning',!!pinNode());
  const root=$('properties'),focused=document.activeElement;
  const cameraKnob=sceneInspector&&root.contains(focused)&&focused.matches('.knob-input')?focused.dataset.property:null;
  root.replaceChildren();closeMenu();
  const g=graph(),n=g.nodes.find(n=>n.id===selected);
  if(sceneInspector&&(n||multi.size)){sceneInspector=false;updateHint();}
  $('sceneSettings').setAttribute('aria-pressed',String(sceneInspector));
  if(sceneInspector){
    renderSceneSettings(root);
    tipify();
    if(cameraKnob)root.querySelector(`[data-property="${CSS.escape(cameraKnob)}"]`)?.focus({preventScroll:true});
    return;
  }
  if(multi.size>1){renderMulti(root);tipify();return;}
  if(!n){renderLayerInspector(root,g);tipify();return;}
  const t=TYPES[n.type],cat=catOf(n.type),head=el('div','insp-head'),h=el('h3');
  h.style.color=cat.color;h.append(document.createTextNode(nodeTitle(n)));
  head.append(h,el('div','insp-desc',t.description));root.append(head);
  if(t.force)root.append(el('p','insp-note','Intensity: 0% bypasses this force, 100% keeps its normal strength, and 1000% multiplies its strength by ten. Noise scale and animation speed stay independent.'));
  if(n.type==='templateMorph'){
    for(const key of ['from','to']){const sel=el('select');sel.dataset.property=key;for(const name of TEMPLATE_NAMES)sel.append(new Option(name,name));sel.value=n.props[key];
      sel.onchange=()=>{tm.playing=false;edit((p,g)=>{g.nodes.find(m=>m.id===n.id).props[key]=sel.value;},'Morph template');};root.append(ui.field(TYPES[n.type].props[key].label,sel));}
    const knobs=el('div','knob-grid');knobs.append(ui.knob({label:'Morph',min:0,max:100,step:1,value:n.props.mix,def:0,unit:'%',property:'mix',
      onInput:v=>{tm.playing=false;live(()=>{findNode(n.id).props.mix=v;});},onChange:()=>liveCommit('Morph blend')}));root.append(knobs);
    renderProps(fold(root,'Compositing'),n,COMP_KEYS,true);
  }
  else if(t.engine)renderEmitter(root,n);
  else if(n.type==='soundEffector')renderSoundEffector(root,n);
  else{
    if(n.type==='audioIn')renderAudioSource(root);
    if(n.type==='palette')renderPalettePresets(root,n);
    if(DATA_INPUTS.has(n.type)||n.type==='lights')renderDataInput(root,n);
    if(n.type==='aiRender'||n.type==='aiModel')renderAiStatus(root,n);
    if(['image','video','camera'].includes(n.type))renderMediaPicker(root,n);
    if(n.type==='shader')renderShaderEditor(root,n);
    if(n.type==='lut')renderLutPicker(root,n);
    if(n.type==='cutter')section(root,'Preset').append(ui.chips({options:Object.keys(cutter.PRESETS).map(k=>[k,k]),value:'',property:'cutterPreset',
      onChange:v=>edit((P,g)=>{const m=g.nodes.find(x=>x.id===n.id);if(m)Object.assign(m.props,cutter.PRESETS[v]);},'Cutter: '+v)}));
    if(SIM_PROPS(n.type)&&t.category!=='3d')renderSimNote(root,g,n);
    const masked=g.edges.some(e=>e.to===n.id&&e.input==='mask');
    if(n.type!=='shader')renderProps(root,n,n.type==='palette'?paletteKeys(n.props):simKeys(g,n).filter(k=>masked||!MASK_KEYS.includes(k)));
    const wired=Object.keys(t.props).filter(k=>t.props[k].kind==='number'&&!t.props[k].noPort);
    if(wired.length&&t.category!=='controls'&&n.type!=='audioIn')section(root).append(el('p','insp-note','Any knob can be driven: drag a wire from a Control or Audio node onto this node and pick the knob. 0 keeps the knob value, 1 pushes it to the maximum.'));
    if(t.category==='controls'||t.category==='audio'&&n.type!=='spectrum'||n.type==='audioIn'||DATA_INPUTS.has(n.type)){const v=el('p','insp-note live-value');v.dataset.node=n.id;section(root).append(v);}
  }
  const actions=section(root).appendChild(el('div','insp-actions'));
  const dup=el('button','btn','Duplicate');dup.id='duplicateNode';dup.onclick=duplicateSelected;
  const rst=el('button','btn','Reset');rst.id='resetNode';
  rst.title='Return every setting of this node to its default (keeps its type, wires and loaded media)';
  rst.onclick=()=>resetNode(n.id);
  const del=el('button','btn danger','Delete');del.id='deleteNode';del.onclick=removeSelected;actions.append(dup,rst,del);
  updateHint();
  syncFolds();tipify();
}
// A node's settings back to defaults (Auto off too). Its kind (mode, 3D render, layer), wires and loaded media stay.
const RESET_KEEP=['mode','render','layer'];
function resetNode(id){
  edit((p,g)=>{const m=g.nodes.find(x=>x.id===id);if(!m)return;const keep=Object.fromEntries(RESET_KEEP.filter(k=>k in m.props).map(k=>[k,m.props[k]]));
    m.props={...defaults(m.type),...keep};delete m.auto;},`Reset ${nodeTitle(findNode(id))}`);
}
// True when node `to` sits downstream of `from` along shape wires.
function chainFrom(g,from,to){const seen=new Set();let cur=g.nodes.find(m=>m.id===to);while(cur&&!seen.has(cur.id)){if(cur.id===from)return true;seen.add(cur.id);const e=g.edges.find(e=>e.to===cur.id&&e.input==='shape');cur=e&&g.nodes.find(m=>m.id===e.from);}return false;}
function renderSimNote(root,g,n){
  const mode=upstreamSim(g,n),t=TYPES[n.type],sims=[...new Set(Object.values(t.props).flatMap(s=>s.sims||[]))];
  const names=sims.map(m=>emitterNames[m]).join(', ');
  const msg=!mode?`Wire this after a WebGPU simulation. Works on: ${names}.`:sims.includes(mode)?`Acting on ${emitterNames[mode]}. Also works on: ${sims.filter(m=>m!==mode).map(m=>emitterNames[m]).join(', ')||'—'}.`:`${emitterNames[mode]||'This renderer'} has no ${t.label.toLowerCase()} control. Works on: ${names}.`;
  section(root).append(el('p','insp-note',msg));
}
// Palette: an editable ramp (click to add a colour, click a stop to pick, drag it off to remove, dot = Auto hue drift) plus presets.
const gradientCss=stops=>stops.length>1?`linear-gradient(to right,${stops.join(',')})`:stops[0];
const livePalette=n=>paletteAuto(n.props,n.id,autoClock);
const CHECKER='repeating-conic-gradient(#3a3a42 0 25%,#1c1c22 0 50%) 0 0/10px 10px';
function paletteCss(p){return p.mode==='solid'?p.solid:gradientCss(p.mode==='simpleramp'?paletteStops(p).simple:paletteStops(p).tone)+','+CHECKER;}
function updatePalettePreview(){
  const pv=document.querySelector('.pal-preview');if(!pv)return;const n=findNode(pv.dataset.node);if(!n)return;const p=livePalette(n);pv.style.background=paletteCss(p);
  if(p.stops)pv.querySelectorAll('.pal-stop').forEach((m,i)=>{if(p.stops[i])m.style.background=p.stops[i].c;});
}
function paletteKeys(p){
  if(p.mode==='solid')return ['mode','solid','blend','mix','opacity'];
  return ['mode','blend','mix','opacity'];
}
const hexRgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)),rgbHex=c=>'#'+c.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
function paletteRamp(s,n){
  const pv=el('div','pal-preview pal-ramp');pv.dataset.node=n.id;pv.dataset.property='stops';pv.style.background=paletteCss(livePalette(n));s.append(pv);
  if(n.props.mode==='solid')return;
  const stops=n.props.stops,last=stops.length-1,at=i=>`${i/last*100}%`;
  const setStops=(fn,label)=>edit((p,g)=>{const x=g.nodes.find(x=>x.id===n.id).props;x.stops=fn(x.stops.map((st,i)=>({...st,a:stopAlpha(x,i,x.mode==='toneramp')})));},label);
  pv.title='Click to add a colour';
  pv.onclick=e=>{
    if(e.target!==pv||stops.length>=MAX_STOPS)return;const r=pv.getBoundingClientRect(),f=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),k=Math.min(last,Math.max(1,Math.ceil(f*last)));
    const t=f*last-(k-1),a=hexRgb(stops[k-1].c),b=hexRgb(stops[k].c);
    setStops(st=>{st.splice(k,0,{c:rgbHex(a.map((v,j)=>v+(b[j]-v)*Math.max(0,Math.min(1,t)))),auto:false});return st;},'Palette: add colour');
  };
  const autos=el('div','pal-autos'),ops=el('div','pal-ops'),tone=n.props.mode==='toneramp';
  stops.forEach((st,i)=>{
    const m=el('div','pal-stop');m.style.left=at(i);m.style.background=st.c;m.dataset.index=i;m.title='Click to pick · drag off to remove';
    const pick=el('input');pick.type='color';pick.value=st.c;pick.tabIndex=-1;pick.setAttribute('aria-label',`Colour ${i+1}`);m.append(pick);
    pick.oninput=()=>live(()=>{findNode(n.id).props.stops[i].c=pick.value;});
    pick.onchange=()=>{liveCommit('Palette: colour');renderProperties();};
    m.onpointerdown=e=>{
      if(e.button!==0)return;e.preventDefault();const y0=e.clientY,x0=e.clientX;let off=false,moved=false;m.setPointerCapture(e.pointerId);
      m.onpointermove=ev=>{moved||=Math.hypot(ev.clientX-x0,ev.clientY-y0)>4;off=stops.length>2&&Math.abs(ev.clientY-y0)>28;m.classList.toggle('removing',off);m.style.transform=moved?`translate(-50%,${(ev.clientY-y0)/uiZ()}px)`:'';};
      m.onpointerup=()=>{m.onpointermove=m.onpointerup=null;m.style.transform='';
        if(off)setStops(st=>{st.splice(i,1);return st;},'Palette: remove colour');else if(!moved)pick.click();};
    };
    m.oncontextmenu=e=>{e.preventDefault();if(stops.length>2)setStops(st=>{st.splice(i,1);return st;},'Palette: remove colour');};
    pv.append(m);
    const a=el('button','knob-auto pal-auto'+(st.auto?' on':''));a.type='button';a.style.left=at(i);a.dataset.index=i;a.title='Auto: slowly wander the hue';a.setAttribute('aria-pressed',String(!!st.auto));
    a.onclick=()=>setStops(x=>{x[i].auto=!x[i].auto;return x;},`Palette: auto colour ${i+1} ${st.auto?'off':'on'}`);autos.append(a);
    // Per-colour opacity, like the original's stops: type a % or drag up / down on it.
    const o=el('input','pal-op');o.type='number';o.min=0;o.max=100;o.step=5;o.style.left=at(i);o.dataset.index=i;o.title=`Opacity of colour ${i+1} · drag up/down or type`;
    o.setAttribute('aria-label',`Colour ${i+1} opacity`);o.value=Math.round(stopAlpha(n.props,i,tone)*100);
    const setA=v=>live(()=>{findNode(n.id).props.stops[i].a=Math.max(0,Math.min(100,Math.round(v)))/100;updatePalettePreview();});
    o.oninput=()=>{if(o.value!=='')setA(+o.value);};o.onchange=()=>{liveCommit('Palette: colour opacity');renderProperties();};
    o.onpointerdown=e=>{if(e.button!==0||document.activeElement===o)return;e.preventDefault();const y0=e.clientY,v0=+o.value;let moved=false;o.setPointerCapture(e.pointerId);
      o.onpointermove=ev=>{const d=(y0-ev.clientY)/uiZ();if(Math.abs(d)>2)moved=true;if(moved){o.value=Math.max(0,Math.min(100,Math.round(v0+d)));setA(+o.value);}};
      o.onpointerup=()=>{o.onpointermove=o.onpointerup=null;if(moved){liveCommit('Palette: colour opacity');renderProperties();}else{o.focus();o.select();}};};
    ops.append(o);
  });
  s.append(autos,ops);
}
function renderPalettePresets(root,n){
  const s=section(root,'Palette');paletteRamp(s,n);
  const box=el('div','pal-presets');box.dataset.property=n.props.mode==='solid'?'solidPreset':'palettePreset';
  if(n.props.mode==='solid')for(const c of SOLID_PRESETS){
    const b=el('button','pal-swatch solid');b.type='button';b.title=c;b.dataset.value=c;b.style.background=c;b.classList.toggle('on',n.props.solid.toLowerCase()===c);
    b.onclick=()=>edit((p,g)=>{g.nodes.find(x=>x.id===n.id).props.solid=c;},'Palette: '+c);box.append(b);
  }
  else for(const [name,st] of Object.entries(PALETTES)){
    const want=n.props.mode==='simpleramp'?st.slice(1):st,cur=n.props.stops.map(x=>x.c).join();
    const b=el('button','pal-swatch');b.type='button';b.title=name;b.dataset.value=name;b.setAttribute('aria-label','Palette '+name);
    b.style.background=gradientCss(n.props.mode==='simpleramp'?want:[st[0]+'00',...st.slice(1)]);b.classList.toggle('on',cur===want.join().toLowerCase());
    b.onclick=()=>edit((p,g)=>{const x=g.nodes.find(x=>x.id===n.id).props;x.stops=want.map((c,i)=>({c:c.toLowerCase(),a:x.stops[i]?.a??1,auto:!!x.stops[i]?.auto}));x.fade=0;},'Palette: '+name);
    box.append(b);
  }
  s.append(box);
}
// A new emitter type starts from its defaults; wires into the old type's option knobs are dropped.
function setMode(g,n,mode,key='mode'){if(n.props[key]===mode)return;n.props[key]=mode;if(n.type==='waveform2d'&&key==='mode'&&mode==='water'&&n.props.height===TYPES.waveform2d.props.height.value)n.props.height=WATER_HEIGHT;n.props.opts={};n.props.chips={};g.edges=g.edges.filter(e=>!(e.to===n.id&&OPT_PORT.test(e.input)));}
const AI_SETUP='mkdir -p ~/audiograph-ai && cd ~/audiograph-ai && for f in bridge.py requirements.txt start.command; do curl -fsSLO https://vladimirpetkovic.github.io/audiograph/ai/$f; done && chmod +x start.command && ./start.command';
// AI bridge connection: live status line plus how to start the bridge.
function aiTarget(n){
  if(n.type==='aiModel')return {url:n.props.server,model:n.props.model};
  const st=nodeState.get(n.id);return {url:st?.url||AI_DEFAULT_URL,model:st?.model||'sd-turbo'};
}
function renderAiStatus(root,n){
  const s=section(root,'AI bridge'),line=el('p','insp-note ai-status');line.dataset.node=n.id;s.append(line);
  const tick=()=>{if(!line.isConnected)return;const t=aiTarget(findNode(n.id)||n);aiClient(t.url).use();line.textContent=aiStatus(t.url,t.model);setTimeout(tick,500);};tick();
  s.append(el('p','insp-note','The AI runs on your computer, not in the browser. Paste this into Terminal once (the first run installs Python packages and downloads the model), then leave the window open. Next time just run ~/audiograph-ai/start.command. Chrome or Edge recommended.'));
  s.append(el('code','cmd',AI_SETUP));
  const a=el('a','btn','AI bridge guide');a.href='https://github.com/vladimirpetkovic/audiograph/tree/main/ai';a.target='_blank';a.rel='noopener';s.append(a);
}
// Data inputs: live meters (filled by the readout timer), plus source status and helper / MIDI actions.
function renderDataInput(root,n){
  const s=section(root,n.type==='lights'?'Connection':'Live');if(n.type!=='lights')s.append(el('p','insp-note data-status'));
  if(n.type==='computer'){
    s.append(el('p','insp-note','Browsers cannot see the real CPU or GPU use. For true values pick “Local helper” and run this once in Terminal (needs Node.js):'));
    const code=el('code','cmd',`node computer-feed.mjs ${n.props.port}`);s.append(code);
    const a=el('a','btn','Download computer-feed.mjs');a.href='tools/computer-feed.mjs';a.download='computer-feed.mjs';s.append(a);
    s.append(el('p','insp-note','It only listens on this computer (127.0.0.1) and reports numbers. Works in Chrome and Edge; Safari blocks local connections.'));
  }
  if(n.type==='midi'){
    const row=el('div','audio-src'),con=el('button','btn','Connect MIDI'),learn=el('button','btn','Learn CC');con.type=learn.type='button';
    con.onclick=()=>sensors.connectMidi().then(()=>message('MIDI connected')).catch(e=>message(e.message,true));
    learn.title='Move a knob or fader on your controller';
    learn.onclick=async()=>{try{await sensors.connectMidi();learn.textContent='Move a control…';const r=await sensors.midiLearn();edit((p,g)=>{const x=g.nodes.find(x=>x.id===n.id);x.props.cc=r.cc;x.props.channel=r.channel;},`MIDI: learned CC ${r.cc}`);}catch(e){message(e.message,true);}};
    row.append(con,learn);s.append(row);
  }
  if(n.type==='lights'){
    const row=el('div','audio-src'),con=el('button','btn','Connect lights'),off=el('button','btn','Disconnect');con.type=off.type='button';
    const st=el('p','insp-note lights-status',lights.info());
    con.onclick=()=>lights.connect(+n.props.baud).then(()=>{message('Lights connected');st.textContent=lights.info();}).catch(e=>{if(e.name!=='NotFoundError')message(e.message,true);st.textContent=lights.info();});
    off.onclick=()=>lights.disconnect().then(()=>{st.textContent=lights.info();});
    row.append(con,off);s.append(row,st);
    s.append(el('p','insp-note','Works with a WLED controller (its USB port speaks Adalight; match the baud rate in WLED’s Sync settings) or any ESP32/Arduino running the Audiograph sketch. Set LEDs to the length of your strip.'));
    const a=el('a','btn','Download Arduino sketch');a.href='tools/audiograph-lights.ino';a.download='audiograph-lights.ino';s.append(a);
  }
  if(n.type==='pointer')s.append(el('p','insp-note','Reads the mouse and keyboard anywhere in this window (key names are never recorded, only how often you type).'));
}
// The Audio node's inspector holds the project's sound source (shared by every Audio node).
function renderAudioSource(root){
  const s=section(root,'Source'),row=el('div','audio-src');
  const load=el('label','btn teal','Load file'),f=el('input');f.type='file';f.id='audioFile';f.accept='audio/*';f.hidden=true;load.title='Play an audio file';load.append(f);
  load.addEventListener('click',unlockAudio);f.onchange=()=>{const file=f.files[0];if(file)loadAudioFile(file);};
  const mic=el('button','btn','Mic');mic.id='mic';mic.type='button';mic.title='Use the microphone';mic.onclick=()=>toggleMic().catch(e=>audioError('Mic',e));
  const sys=el('button','btn','System');sys.id='system';sys.type='button';sys.title='React to whatever your computer plays (desktop Chrome / Edge: share the screen or a tab with audio)';sys.onclick=()=>toggleSystem().catch(e=>audioError('System audio',e));
  const dev=el('select','audio-device');dev.id='inputDevice';dev.title='Input for Mic, remembered. Pick a loopback device (BlackHole, Loopback, VB-Cable, Stereo Mix) and System uses it in one click, without the screen-share picker';
  dev.setAttribute('aria-label','Input device');
  dev.onchange=()=>{localStorage.setItem('ag.inputDevice',dev.value);const lv=audio.live;if(lv?.kind==='mic'||lv?.kind==='system'&&lv.label&&LOOPBACK.test(lv.label)){const k=lv.kind;stopLive();(k==='mic'?toggleMic():toggleSystem()).catch(e=>audioError('Input',e));}};
  row.append(load,mic,sys);s.append(row,dev,el('p','insp-note audio-source'),el('p','insp-note','One-click system audio: install a loopback device (BlackHole on Mac, VB-Cable on Windows) and System uses it without the share picker. Every Audio node hears this one source. Wire “audio” into visual inputs, waveforms, emitters or an Audio EQ; bass, mids, high, level and beat are numbers for any knob.'));
  updateAudioUI();listInputs();
}
// The tutorial's test track: a short looping song so the viewport moves while the sources are explained.
let testTrackBuf=null;
// Fetched and decoded before the tutorial starts (and while the welcome screen shows), so step 2 plays at once.
function prepareTestTrack(){
  testTrackBuf??=fetch('../audio/default-track.m4a').then(r=>{if(!r.ok)throw Error(r.status);return r.arrayBuffer();})
    .then(b=>audioContext().decodeAudioData(b)).catch(e=>{console.warn('Test track:',e);testTrackBuf=null;return null;});
  return testTrackBuf;
}
async function loadTestTrack(){
  if(audio.buffer||audio.live)return;
  unlockAudio();const buffer=await prepareTestTrack();if(!buffer||audio.buffer||audio.live)return;
  stopAudio();audio.buffer=buffer;audio.name=TEST_TRACK;audio.loop=true;audio.offset=0;updateAudioUI();setPaused(false);await play().catch(()=>{});
}
// After the tutorial: the test track stops, the starting scene returns (one Undo brings the tutorial scene back)
// and the Audio node is selected with Load file glowing, so the next thing is choosing a real source.
function endTutorial(){
  if(audio.name===TEST_TRACK&&!audio.live){stopAudio();audio.buffer=null;audio.name='';audio.loop=false;}
  importProject({format:'audiograph-pro',version:VERSION,layers:startScene()},'Tutorial finished');
  updateAudioUI();focusAudioNode();
}
async function loadAudioFile(file){
  try{
    if(file.size>200*1024*1024)throw Error('Audio limit is 200 MB');
    ownSound();stopAudio();stopLive();audio.buffer=await audioContext().decodeAudioData(await file.arrayBuffer());audio.name=file.name;
    updateAudioUI();setPaused(false);await play();
  }catch(error){message('Audio: '+error.message,true);}
}
// After a splat file loads, pick the "Loaded file" cloud and apply the parser's orientation hint.
function useSplatFile(n,e,res){
  const job=jobOf(n),cloud=(e.controls(job)||[]).find(c=>c.type==='chips'&&c.options.some(o=>o.label==='Loaded file'));
  edit((p,g)=>{const x=g.nodes.find(x=>x.id===n.id);if(cloud)x.props.chips={...x.props.chips,[cloud.key]:'Loaded file'};if(res?.flip)x.props.opts={...x.props.opts,pGsRX:180};},'Gaussian Splat: loaded file');
}
// LUT: choose a .cube file; it is parsed, stored in the node (so projects keep it) and shown by name with × to remove.
function renderLutPicker(root,n){
  const s=section(root),box=el('div','media-pick'),f=el('input');s.append(box);
  f.type='file';f.accept='.cube';f.hidden=true;f.setAttribute('aria-label','LUT file');
  f.onchange=async()=>{
    const file=f.files[0];if(!file)return;
    try{
      const lut=parseCube(await file.text()),name=(lut.title||file.name.replace(/\.cube$/i,'')).slice(0,255);
      edit((p,g)=>{const m=g.nodes.find(x=>x.id===n.id);if(m)Object.assign(m.props,{lutName:name,lutData:encodeLut(lut)});},'LUT: load '+name);
      message(`Loaded LUT ${name} (${lut.size}³)`);
    }catch(e){message(e.message,true);}
  };
  if(n.props.lutData){
    const item=el('div','media-item');item.title=n.props.lutName;item.append(el('span','media-name',n.props.lutName||'LUT'));
    const x=el('button','media-x','×');x.type='button';x.title='Remove LUT';x.setAttribute('aria-label','Remove LUT');x.dataset.property='lutRemove';
    x.onclick=()=>edit((p,g)=>{const m=g.nodes.find(y=>y.id===n.id);if(m)Object.assign(m.props,{lutName:'',lutData:''});},'LUT: remove');
    const b=el('button','mbtn','Replace');b.type='button';b.onclick=()=>f.click();
    item.append(x);box.append(item,b);
  }else{const b=el('button','mbtn media-choose','Choose .cube LUT');b.type='button';b.dataset.property='lutChoose';b.onclick=()=>f.click();box.append(b);
    s.append(el('p','insp-note','Without a LUT the picture passes through unchanged.'));}
  box.append(f);
}
// Image / Video: one Choose button, then a thumbnail with × to remove. Camera: its live preview.
function renderMediaPicker(root,n){
  const s=section(root),box=el('div','media-pick');s.append(box);
  if(n.type==='camera'){
    const item=el('div','media-item cam-thumb'),v=el('video');v.muted=true;v.playsInline=true;v.autoplay=true;v.dataset.property='cameraPreview';item.append(v);
    camProvider().then(st=>{if(item.isConnected){v.srcObject=st;v.play().catch(()=>{});}}).catch(()=>{item.replaceChildren(el('span','media-name','Camera blocked'));});
    box.append(item);return;
  }
  const m=mediaOf(n),f=el('input');f.type='file';f.id='emitterMedia';f.hidden=true;
  f.accept=n.type==='image'?'image/png,image/jpeg,image/webp,image/gif,image/avif':'video/*';
  f.onchange=async()=>{try{const file=f.files[0];if(!file)return;await m.load(file);message('Loaded '+m.name);renderProperties();updateSummaries();if(paused)draw(elapsed);await keepMedia(n,'main',file,m);}catch(e){message(e.message,true);}};
  const lost=missingMedia(n,'main');
  if(m.name){
    const item=el('div','media-item');item.title=m.name;
    if(m.thumb){const img=el('img');img.src=m.thumb;img.alt=m.name;item.append(img);}else item.append(el('span','media-name',m.name));
    const x=el('button','media-x','×');x.type='button';x.title='Remove';x.setAttribute('aria-label','Remove '+m.name);x.dataset.property='mediaRemove';
    x.onclick=()=>{const name=m.name;m.clear();forgetMedia(n,'main',m,'Removed '+name);if(paused)draw(elapsed);};
    item.append(x);box.append(item);
  }else{const b=el('button','mbtn media-choose',lost?`Relink ${lost}`:`Choose ${n.type}`);b.type='button';b.onclick=()=>f.click();box.append(b);}
  box.append(f);
}
function renderSimulationMedia(box,n,e,source){
  const row=el('div','media-pick'),refresh=()=>{if(selected===n.id)renderProperties();if(paused)draw(elapsed);};
  const button=label=>{const b=el('button','mbtn media-choose',label);b.type='button';row.append(b);return b;};
  box.append(row);
  if(source==='image'){
    const id=n.id+':emitImage',s=nstate(id,()=>({asset:null}));
    const f=el('input');f.type='file';f.accept='image/*';f.hidden=true;f.setAttribute('aria-label','Emitter image');row.append(f);
    button(s.asset?'Replace image':'Upload image').onclick=()=>f.click();
    f.onchange=async()=>{
      const file=f.files[0];f.value='';if(!file)return;
      const request=s.request={};
      try{
        if(file.size>10*1048576)throw Error('Image is over 10 MiB. Choose a smaller image.');
        const bitmap=await createImageBitmap(file);
        let asset;
        try{
          if(nodeState.get(id)!==s||s.request!==request||e.disposed)return;
          asset=e.w.agEmitterImageAsset(bitmap,bitmap.width,bitmap.height,file.name,false);
        }finally{bitmap.close();}
        s.asset=asset;message('Loaded '+asset.name);refresh();await keepMedia(n,'emit',file,s);
      }catch(error){if(nodeState.get(id)===s&&s.request===request)message('Could not load emitter image: '+error.message,true);}
    };
    box.append(el('p','insp-note',s.asset?s.asset.name:missingMedia(n,'emit')?`Relink ${missingMedia(n,'emit')}`:'Brighter pixels emit more. Black and transparent pixels emit nothing.'));
  }else{
    const cam=emitterCameras.get(n.id);
    const b=button(cam?.pending?'Starting camera…':cam?'Stop camera':'Start camera');
    b.disabled=!!cam?.pending;
    b.onclick=async()=>{
      if(cam){cam.media.clear();emitterCameras.delete(n.id);releaseCameraIfUnused();refresh();return;}
      const c={media:new Media('camera'),pending:true};emitterCameras.set(n.id,c);refresh();
      try{
        const stream=await camProvider();
        if(emitterCameras.get(n.id)===c)c.media.stream(stream);
        else releaseCameraIfUnused();
      }catch(error){
        if(emitterCameras.get(n.id)===c){emitterCameras.delete(n.id);message(error.message,true);}
      }finally{c.pending=false;refresh();}
    };
    box.append(el('p','insp-note','Brighter parts of the live camera feed emit more.'));
  }
}
function renderEmitter(root,n){
  const T=TYPES[n.type],s=section(root,n.type==='waveform3d'?null:MODES[n.type]?T.label:'Source');
  if(MODES[n.type]){
    const sel=el('select');sel.dataset.property='mode';sel.setAttribute('aria-label',T.props.mode.label);
    for(const [id,label] of MODES[n.type]){if(HIDDEN_MODES.has(id)&&id!==n.props.mode)continue;const o=el('option','',label);o.value=id;sel.append(o);}
    sel.value=n.props.mode;sel.onchange=()=>edit((p,g)=>{const x=g.nodes.find(x=>x.id===n.id);setMode(g,x,sel.value);},`${T.label}: ${emitterNames[sel.value]}`);
    s.append(ui.field(T.props.mode.label,sel));
  }
  const emissionWire=n.type==='gpuParticles'&&graph().edges.find(e=>e.to===n.id&&e.input==='emit');
  const particleMode=n.type==='gpuParticles'&&n.props.mode==='simparticles',mesh=emissionWire&&meshEmitter(graph(),emissionWire);
  const source=particleMode&&!emissionWire&&engines.get(n.id)?.simSource(jobOf(n),SIM_SOURCE.simparticles);
  const worldParticles=particleMode&&spatialParticles(n.props,mesh,emissionWire,source),hasFlow=worldParticles&&mesh&&n.props.particleSurfaceFlow;
  if(particleMode){
    const dimensions=ui.chips({options:[['2d','2D'],['3d','3D']],value:worldParticles?'3d':'2d',property:'space',
      onChange:v=>edit((p,g)=>{g.nodes.find(x=>x.id===n.id).props.space=v;},`Particles: ${v.toUpperCase()}`)});
    dimensions.setAttribute('role','group');dimensions.setAttribute('aria-label','Dimensions');
    s.append(ui.field('Dimensions',dimensions));
  }
  if(['waveform3d','cloner','splat'].includes(n.type)||Object.hasOwn(LANDSCAPES,n.type)||worldParticles||n.type==='gpuParticles'&&n.props.mode==='simfluid3d'){
    const camera=el('button','mbtn','Scene camera');camera.type='button';camera.dataset.property='sceneCameraOpen';
    camera.onclick=()=>{if(!sceneInspector)$('sceneSettings').click();};s.append(camera);
  }
  if(n.type==='gpuParticles'&&n.props.mode==='simfluid3d'){
    renderProps(fold(root,'Emission'),n,['fluidResolution','fluidDomain','fluidRate','fluidSpeed','fluidSwirl','fluidFade','fluidPressure'],true);
    const look=fold(root,'Look');
    renderProps(look,n,['fluidColor','fluidOpacity'],true);
    look.append(el('p','insp-note','Wire a Palette after 3D Fluid to color the flow by density.'));
    const sound=fold(root,'Sound'),driven=graph().edges.some(e=>e.to===n.id&&e.input==='drive');
    renderProps(sound,n,[...(driven?[]:['fluidBand']),'intensity','punch','fluidAttack','fluidRelease','fluidSoundSwirl','fluidSoundSpeed'],true);
    sound.append(el('p','insp-note',`${driven?'Drive replaces the audio signal. ':'Intensity follows the selected band; Bass punch adds beat accents. '}Attack and Release smooth the selected signal. Sound turbulence and Sound speed add movement without changing the Emission knobs.`));
    if(graph().edges.some(e=>e.to===n.id&&e.input==='mask'))renderProps(fold(root,'Mask'),n,MASK_KEYS,true);
    renderProps(fold(root,'Compositing'),n,COMP_KEYS,true);
    s.append(el('p','insp-note','Fluid spreads in all directions. Wire a Gravity node after it to pull it down, or a 3D object into Emit to release fluid from its surface.'));
    if(paused)Promise.all([engineFor(n.id).ready,prepareFluid3D()]).then(()=>{
      if(paused&&selected===n.id&&s.isConnected)draw(elapsed);
    }).catch(error=>message(error.message,true,'render'));
    return;
  }
  if(T.props.render)s.append(ui.field(T.props.render.label,ui.chips({options:T.props.render.labels.filter(l=>!(n.type==='waveform3d'&&l[0]==='points'&&n.props.mode!=='model')),value:n.props.render,property:'render',onChange:v=>edit((p,g)=>{setMode(g,g.nodes.find(x=>x.id===n.id),v,'render');},`${T.label}: ${v}`)})));
  if(n.type==='waveform3d'||n.type==='cloner')s.append(propControl(n,'collide',T.props.collide));
  if(n.type==='waveform3d'||n.type==='cloner'){
    const physics=fold(root,'Rigid body');
    renderProps(physics,n,simKeys(graph(),n).filter(k=>T.props[k].group==='Rigid body'&&!['collide','soundForce'].includes(k)),true);
    physics.append(el('p','insp-note','Collider body provides a passive surface for particles and fluid; it never makes objects or Cloner instances collide. Rigid body enables object/instance collisions, sound impulses and other connected Forces. Attach a Gravity node to fall toward the ground even with Rigid body off. No Gravity node means no gravity; zero stops acceleration but preserves existing motion. Attract can target a connected 3D Object or Cloner. Ground belongs to Scene settings.'));
  }
  if(n.type==='text')s.append(propControl(n,'text',T.props.text));
  // Objects come from wired 3D Object nodes; Variety only shows on projects that already changed or wired it.
  if(n.type==='cloner')renderProps(root,n,CLONER_KEYS.filter(k=>!['scale','scaleX','scaleY','scaleZ','rotX','rotY','rotZ'].includes(k)&&(k!=='variety'||n.props.variety!==TYPES.cloner.props.variety.value||graph().edges.some(e=>e.to===n.id&&e.input===k))));
  if(n.type==='waveform3d'||n.type==='cloner'||worldParticles)renderObjectTransforms(root,n);
  if(n.type==='cloner'||n.type==='waveform3d'&&n.props.render==='normal'){
    const mapping=fold(root,'Palette mapping');
    if(n.type==='cloner'){
      renderProps(mapping,n,['paletteBy'],true);
      mapping.append(el('p','insp-note','Spread the palette by clone, polygon, local height or sound. Follow Material preserves the downstream Material choice; an explicit choice here overrides it.'));
    }else if(n.props.mode==='model'&&n.props.modelMaterials!=='palette'){
      mapping.append(el('p','insp-note','Imported PBR uses the model’s own texture UVs. Choose Materials: Palette to map the connected palette instead.'));
    }else{
      renderProps(mapping,n,['paletteMap',...(n.props.paletteMap==='default'?[]:['paletteAxis','paletteTiling','paletteOffset','paletteRotation'])],true);
      mapping.append(el('p','insp-note','UV follows the model’s UV map (built-in primitives have procedural UVs). Front projects onto local XY; Box chooses the face-facing projection. Horizontal or Vertical chooses the gradient direction; Tiling, Offset and Rotation place it. Waveform and Polygons keep their sound-driven colours.'));
    }
  }
  if(n.type==='waveform3d'&&n.props.mode==='text3d')renderProps(root,n,['words','font3d','depth']);
  if(n.type==='waveform3d'&&objectOf(n.props).prim&&n.props.mode!=='knot')renderProps(root,n,['detail']);
  if(n.type==='waveform3d'&&(n.props.render==='normal'||graph().edges.some(e=>e.from===n.id&&e.out==='object'&&findNode(e.to)?.type==='cloner')))renderProps(root,n,['shading']);
  if(n.type==='waveform3d'&&n.props.mode==='model'&&n.props.render==='normal')renderProps(root,n,['modelMaterials']);
  const kind=mediaKind(n);
  if(kind){
    const f=el('input');f.type='file';f.id='emitterMedia';f.accept=kind==='image'?'image/png,image/jpeg,image/webp,image/gif,image/avif':kind==='video'?'video/*':kind==='splat'?'.ply,.splat':'.obj,.fbx,.usd,.usda,.usdc,.usdz,.glb,.gltf';
    f.onchange=async()=>{try{const file=f.files[0];if(!file)return;const e=engineFor(n.id),res=await e.media(file,kind);if(kind==='splat')useSplatFile(n,e,res);const nc=kind==='object'?e.anim?.clips?.length||0:-1;const note='Loaded '+e.mediaName+(res?.materialWarning?' · using Palette shading':nc>0?` · playing ${nc>1?nc+' animation clips (pick one with Clip)':'its animation'}`:nc===0?' · no animation in this file (export FBX or GLB with the animation included, e.g. Mixamo “With Skin”)':'');message(note);renderUI();if(paused)draw(elapsed);await keepMedia(n,'main',file,e,note);}catch(e){message(e.message,true);}};
    // One button; once loaded, a thumbnail (or the file name) with × to remove it.
    const eng=engines.get(n.id),name=eng?.mediaName,box=el('div','media-pick');f.hidden=true;
    if(name){
      const item=el('div','media-item');item.title=name;
      if(eng.mediaThumb){const img=el('img');img.src=eng.mediaThumb;img.alt=name;item.append(img);}else item.append(el('span','media-name',name));
      const x=el('button','media-x','×');x.type='button';x.title='Remove';x.setAttribute('aria-label','Remove '+name);x.dataset.property='mediaRemove';
      x.onclick=()=>{eng.clearMedia();forgetMedia(n,'main',eng,'Removed '+name);if(kind==='splat')edit((p,g)=>{const y=g.nodes.find(y=>y.id===n.id);for(const [k,v] of Object.entries(y.props.chips||{}))if(v==='Loaded file')delete y.props.chips[k];},'Gaussian Splat: removed file');message('Removed '+name);renderUI();if(paused)draw(elapsed);};
      item.append(x);box.append(item);
    }else{
      const lost=missingMedia(n,'main'),b=el('button','mbtn media-choose',lost?`Relink ${lost}`:`Choose ${kind==='object'?'model':kind==='splat'?'splat':kind}`);b.type='button';b.onclick=()=>f.click();box.append(b);
    }
    box.append(f);s.append(box);
    if(kind==='object'&&eng?.materialWarning)s.append(el('p','insp-note','Geometry loaded with Palette shading. Imported materials skipped: '+eng.materialWarning));
  }
  // Animated model: speed (wireable, so the sound can drive it) and, with several clips, which one plays.
  const clips=n.type==='waveform3d'&&n.props.mode==='model'&&engines.get(n.id)?.anim?.clips;
  if(clips?.length){renderProps(root,n,clips.length>1?['animSpeed','clip']:['animSpeed']);if(clips.length>1)section(root).append(el('p','insp-note','Clips: '+clips.map((c,i)=>`${i+1} ${c.name}`).join(' · ')));}
  const wiredOf=k=>graph().edges.some(e=>e.to===n.id&&e.input===k);
  const top=el('div','insp-options');s.append(top);
  // Line style comes first, right under the mode menu; on waveforms it also holds the Lines knobs.
  const styleWrap=el('div');root.append(styleWrap);
  const opts=el('div','insp-options');opts.dataset.emitterOptions='';root.append(opts);
  // One Sound section per node. Simulations hear through their own sound knobs, so the generic ones only show when already changed;
  // Waveforms expose both line Sensitivity and overall Intensity. Only classic 3D modes use tilt / rotate.
  const sim=SIM_NODES.includes(n.type)||n.type==='waveform3d'&&n.props.render==='normal',classic3d=n.type==='waveform3d'||n.type==='waveform2d'&&n.props.mode==='fractal';
  const used=k=>wiredOf(k)||n.auto?.includes(k)||n.props[k]!==undefined&&n.props[k]!==T.props[k].value;
  const geo={};let lineSens=false;const soundActor=n.type==='waveform3d'||n.type==='cloner';
  for(const k of [...Object.keys(GEO_PROPS),...Object.keys(STYLE_PROPS)])if(T.props[k]){
    const gr=T.props[k].group;if((soundActor||worldParticles)&&['Sound','Transform','Transforms'].includes(gr))continue;if(gr==='Lines'&&sim||n.type==='waveform3d'&&n.props.render!=='waveform'&&['Lines','Line style','Outline'].includes(gr))continue;
    if((k==='tilt'||k==='turn')&&!classic3d&&!used(k))continue;
    if(k==='sensitivity'){lineSens=true;continue;}
    if(k==='contrast'||k==='fade')continue;
    (geo[gr==='Lines'&&T.props.lineShape?'Line style':gr]||=[]).push(k);
  }
  // Style menu, then every knob in one grid (style marks, then line count / height / thickness), toggles last.
  const LS_RANK=k=>k==='lineShape'?0:T.props[k].kind==='bool'?3:k in STYLE_PROPS?1:2;
  if(geo['Line style'])geo['Line style'].sort((a,b)=>LS_RANK(a)-LS_RANK(b));
  const sndWrap=el('div');root.append(sndWrap);
  for(const [gr,ks] of Object.entries(geo))renderProps(fold(gr==='Line style'?styleWrap:root,gr),n,ks,true);
  if(wiredOf('mask'))renderProps(fold(root,'Mask'),n,MASK_KEYS,true);
  if(T.props.compBlend)renderProps(fold(root,'Compositing'),n,COMP_KEYS,true);
  const d=soundActor?null:fold(sndWrap,'Sound');
  const wiredDrive=graph().edges.some(e=>e.to===n.id&&e.input==='drive');
  const sndKeys=sim?['intensity','punch','release','dynamics'].filter(used):[...(lineSens?['sensitivity','contrast','fade']:[]),...(T.category==='waveforms'||!lineSens||used('intensity')?['intensity']:[]),'punch','release','dynamics'].filter(k=>T.props[k]);
  if(d&&sndKeys.length){const rg=el('div','knob-grid');for(const k of sndKeys)rg.append(propControl(n,k,T.props[k],wiredOf(k)));d.append(rg);}
  const wiredAudio=graph().edges.find(e=>e.to===n.id&&e.input==='audio'),from=wiredAudio&&findNode(wiredAudio.from);
  d?.append(el('p','insp-note',wiredDrive?'Driven by the connected number (it replaces the music).':from?`Hears ${TYPES[from.type].label} (${sourceName()}).`:T.category==='inputs'?'Still until you wire audio into it.':`Hears the project sound (${sourceName()}).`));
  const e=engineFor(n.id);
  const fill=()=>{
    if(selected!==n.id||!opts.isConnected)return;
    let controls;try{controls=e.controls(jobOf(n));}catch(err){opts.append(el('p','insp-note insp-err',err.message));return;}
    if(!controls)return;
    if(soundActor)controls=controls.filter(c=>c.type!=='range'||!SIM_SOUND.has(c.id)&&optGroup(c.label)!=='Sound');
    opts.replaceChildren();top.replaceChildren();
    const sourceKey=n.type==='gpuParticles'&&SIM_SOURCE[n.props.mode],sourceChip=c=>sourceKey&&c.type==='chips'&&c.onclick.startsWith(`setSimOpt('${sourceKey}'`);
    const source=!emissionWire&&sourceKey&&e.simSource(jobOf(n),sourceKey),flat=source==='image'||source==='camera';
    const spatial=particleMode&&spatialParticles(n.props,mesh,emissionWire,source),simControls=n.type==='gpuParticles';
    if(particleMode&&!!spatial!==!!worldParticles){renderUI();return;}
    const sourceColors=c=>c.type==='chips'&&c.onclick.startsWith("setSimOpt('emitColor'");
    if(emissionWire)controls=controls.filter(c=>!sourceChip(c)&&!sourceColors(c));
    // Choice chips (Type, Direction…) sit at the top; line-look chips join Look. Few knobs share one section named after the node.
    // A 3D Object drawn Normal runs on the cloner (a Cloner of one), so it gets the same lean inspector.
    const clonerLike=n.type==='cloner'||n.type==='waveform3d'&&n.props.render==='normal';
    const moved=n.type==='gpuParticles'&&FORCE_KNOBS[n.props.mode]||clonerLike&&FORCE_KNOBS.simcloner||{};
    controls=controls.filter(c=>c.type!=='range'||!moved[c.id]);
    if(flat||emissionWire&&!spatial)controls=controls.filter(c=>!['pSfJets','pSmJets'].includes(c.id));
    if(emissionWire&&!spatial&&n.props.emitColors==='source')controls=controls.filter(c=>!/setSimOpt\('pColor'/.test(c.onclick||''));
    if(spatial)controls=controls.filter(c=>c.type!=='chips'||!/setSimOpt\('pBounds'/.test(c.onclick));
    if(hasFlow)controls=controls.filter(c=>!['pSpSpeed','pEmitScale'].includes(c.id));
    if(n.type==='waveform3d'||n.type==='splat'||spatial)controls=controls.filter(c=>c.type!=='range'||!CAM_VIEW_KNOBS.has(c.id));
    if(n.type==='waveform3d')controls=controls.filter(c=>!['pGsRX','pGsRY','pGsRZ'].includes(c.id));
    // The cloner's shapes, layout, presets and every pG3 knob are Pro nodes and properties now.
    if(clonerLike)controls=controls.filter(c=>c.type==='range'?!c.id.startsWith('pG3')&&(optGroup(c.label)!=='Look'||n.props.opts?.[c.id]!==undefined&&n.props.opts[c.id]!==c.def):!/\('g3|simApplyPreset/.test(c.onclick));
    // Leftover knobs share one "Form" section; sound, look and quality always keep their own.
    const ranges=controls.filter(c=>c.type==='range'),few=ranges.length<=9,main='Form',KEEP=['Sound','Look','Quality'];
    const lineChip=c=>/line|stroke|style/i.test(c.label),first=controls.find(c=>c.type!=='range'&&!c.action&&!lineChip(c));
    const groupOf=c=>{
      if(simControls){
        if(c.type==='range')return SIM_LOOK.has(c.id)?'Look':SIM_SOUND.has(c.id)?'Sound':'Emission';
        return sourceColors(c)||/setSimOpt\('[a-zA-Z]+Color'/.test(c.onclick)?'Look':'Emission';
      }
      const g=optGroup(c.label);
      if(c.type!=='range')return c===first||g==='Setup'?null:lineChip(c)||/blend/i.test(c.label)?'Look':['Quality','Camera','Look'].includes(g)?g:main;
      return few?(KEEP.includes(g)?g:main):g;
    };
    const order=simControls?['Emission','Look','Sound']:[...new Set([main,...OPT_GROUPS.map(([g])=>g)])],bins=new Map(order.map(g=>[g,[]]));
    for(const c of controls){const gr=groupOf(c);if(gr)bins.get(gr).push(c);}
    if(!simControls)for(const [gr,list] of bins)if(gr!==main&&gr!=='Sound'&&list.length&&list.length<(KEEP.includes(gr)?2:3)){bins.get(main).push(...list);list.length=0;}
    const chip=c=>{
      const wrap=el('div','opt-chips');if(c.label)wrap.append(el('div','insp-sublabel',c.label));
      const current=c.options.find(o=>o.on)?.label;
      wrap.append(ui.chips({options:c.options.map(o=>[o.label,o.label]),value:c.action?null:current,property:'chip:'+c.key,onChange:label=>{
        attempt(()=>{
          const job=jobOf(n),res=e.click(job,c.key,label);
          if(c.action){message(label);if(Object.keys(res.ranges).length)edit((p,g)=>{const x=g.nodes.find(x=>x.id===n.id);x.props.opts={...x.props.opts,...res.ranges};},'Emitter: '+label);return;}
          edit((p,g)=>{const x=g.nodes.find(x=>x.id===n.id);x.props.chips={...x.props.chips,[c.key]:label};x.props.opts={...x.props.opts,...res.ranges};},'Emitter: '+label);
        });
      }}));
      return wrap;
    };
    for(const c of controls)if(!groupOf(c))top.append(chip(c));
    const boxes=new Map();
    for(const [gr,list] of bins){
      if(!list.length&&!(gr==='Emission'&&(particleMode||emissionWire)))continue;
      // The node's Sound section (with its note) moves into place and takes the simulation's sound knobs.
      const box=gr==='Sound'?(opts.append(d.parentElement),d):fold(opts,gr);boxes.set(gr,box);let grid=null;
      for(const c of [...list.filter(c=>c.type!=='range'),...list.filter(c=>c.type==='range')]){
        if(c.type!=='range'){box.append(chip(c));if(flat&&sourceChip(c))renderSimulationMedia(box,n,e,source);continue;}
        if(!grid){grid=el('div','knob-grid');box.append(grid);}
        const cur=n.props.opts[c.id]??c.value;
        grid.append(ui.knob({label:SIM_CTRL_LABELS[c.id]||OPT_SHORT[c.label]||c.label,min:c.min,max:c.max,step:c.step,value:cur,def:c.def,unit:['pEmitScale','pSpTrail'].includes(c.id)?'%':'',property:'opt:'+c.id,modulated:graph().edges.some(e=>e.to===n.id&&e.input==='opt_'+c.id),...autoOpts(n,'opt:'+c.id),
          onInput:v=>live(()=>{const x=findNode(n.id);if(x)x.props.opts={...x.props.opts,[c.id]:v};}),onChange:()=>liveCommit('Emitter: '+c.label)}));
      }
      if(gr==='Emission'){
        if(spatial)renderProps(box,n,['particleDepth',...(mesh?[...(!hasFlow?['particleSpread','particleResponse']:[]),'particleSurfaceFlow']:[])],true);
        if(spatial)box.append(el('p','insp-note','Ground is controlled in Scene settings, together with its height, size and visibility.'));
        if(particleMode&&!spatial)box.append(el('p','insp-note','2D uses the original flat particle simulation. Wired objects emit from their rendered silhouette; the scene camera, ground and 3D colliders do not affect the particles.'));
        if(emissionWire&&n.props.mode==='simfluid'&&meshEmitter(graph(),emissionWire))box.append(el('p','insp-note','Fluid emits from the object’s rendered silhouette in 2D. It does not collide with the mesh.'));
      }
      if(gr==='Look'&&emissionWire&&!(particleMode&&mesh))renderProps(box,n,['emitColors'],true);
    }
    if(!controls.length)opts.append(el('p','insp-note','This renderer has no extra options. Add Deformer or Color nodes after it.'));
    const forces=[...new Set(Object.values(moved).map(([t])=>t))];
    // Shortcuts to the Forces nodes that own a simulation's physics (the cloner's 3D nodes are already in its chain).
    if(forces.length&&!clonerLike){
      const fg='Forces',box=boxes.get(fg)||fold(opts,fg),chips=el('div','chips');chips.dataset.property='forces';
      for(const t of forces){
        const b=el('button','mbtn library-node',TYPES[t].label);b.type='button';b.dataset.type=t;b.title=TYPES[t].description;b.style.setProperty('--cat',catOf(t).color);
        b.onclick=()=>{const g=graph(),have=g.nodes.find(m=>m.type===t&&upstreamSim(g,m)&&chainFrom(g,n.id,m.id));if(have){selected=have.id;renderUI();}else addNode(t);};
        chips.append(b);
      }
      box.append(chips);
    }
    syncFolds();tipify();
  };
  if(e.status==='ready')fill();else{e.ready.then(()=>{if(opts.isConnected){opts.replaceChildren();fill();}});}
}
function renderLayerInspector(root,g){
  const head=el('div','insp-head'),h=el('h3');h.append(document.createTextNode(g.name));head.append(h,el('div','insp-desc','Layer settings. Select a node in the graph to edit it.'));root.append(head);
  const s=section(root,null),name=el('input');name.type='text';name.maxLength=80;name.value=g.name;name.dataset.property='layerName';
  name.onchange=()=>edit((p,l)=>{l.name=name.value.trim()||l.name;},'Renamed layer');s.append(ui.field('Name',name));
  s.append(ui.field('Visible',ui.toggle({value:g.visible,property:'layerVisible',onChange:v=>edit((p,l)=>{l.visible=v;},'Layer visibility')})));
  const grid=el('div','knob-grid');grid.append(ui.knob({label:'Opacity',min:0,max:100,step:1,value:Math.round(g.opacity*100),def:100,unit:'%',property:'layerOpacity',
    onInput:v=>live(()=>{graph().opacity=v/100;}),onChange:()=>liveCommit('Layer opacity')}));s.append(grid);
  const b=section(root,'Blend with layers below');b.append(ui.chips({options:LAYER_BLENDS.map(m=>[m,{'source-over':'Normal',screen:'Screen',lighter:'Add',multiply:'Multiply',difference:'Difference',overlay:'Overlay'}[m]]),value:g.blend,property:'layerBlend',onChange:v=>edit((p,l)=>{l.blend=v;},'Layer blend')}));
  section(root).append(el('p','insp-note','Tip: select a node, then click a Deformer, Color or Post FX node in the library to insert it right after.'));
  updateHint();
}
function updateHint(){const n=graph().nodes.find(n=>n.id===selected);$('selectionHint').textContent=sceneInspector?'Scene settings':n?`${TYPES[n.type].label} selected`:multi.size?`${multi.size} nodes selected`:`${graph().name}`;}
function renderLayers(){
  $('layers').replaceChildren();
  for(const g of state.layers){
    const tab=el('div','layer-tab'+(g.id===active?' active':''));tab.setAttribute('role','tab');tab.dataset.id=g.id;
    const vis=el('input','layer-vis');vis.type='checkbox';vis.checked=g.visible;vis.title='Show layer';vis.setAttribute('aria-label',`Show ${g.name}`);
    vis.onclick=e=>e.stopPropagation();vis.onchange=()=>edit(p=>{p.layers.find(l=>l.id===g.id).visible=vis.checked;},'Layer visibility');
    const name=el('span','layer-name',g.name),x=el('button','layer-x','×');x.type='button';x.title='Delete layer';x.hidden=state.layers.length===1;
    x.onclick=e=>{e.stopPropagation();edit(p=>{p.layers=p.layers.filter(l=>l.id!==g.id);},'Deleted layer');};
    tab.append(vis,name,x);tab.onclick=()=>{if(active!==g.id){active=g.id;sceneInspector=false;selected=null;multi.clear();pending=null;renderUI();fit();}};
    $('layers').append(tab);
  }
  $('addLayer').disabled=state.layers.length>=LIMITS.layers||state.layers.flatMap(g=>g.nodes).filter(n=>isEngine(n.type)).length>=LIMITS.emitters;
}
function renderUI(){renderGraph();renderProperties();renderLayers();if(mapMode)renderMapPanel();renderOverlay();decorateMidi();if(midiLearnOn)renderMidiPanel();$('undo').disabled=!history.length;$('redo').disabled=!future.length;}

// ---------- templates ----------
function chain(name,specs,extra){
  const g={id:crypto.randomUUID(),name,visible:true,opacity:1,blend:'screen',nodes:[],edges:[]};let prev=null,x=40;
  for(const [type,props] of specs){
    const n=node(type,x,80,props);g.nodes.push(n);x+=210;
    if(prev){const out=Object.keys(TYPES[prev.type].outputs)[0],inp=Object.keys(TYPES[type].inputs)[0];g.edges.push({from:prev.id,out,to:n.id,input:inp});}
    prev=n;
  }
  extra?.(g);return g;
}
// Renderers without a Palette node downstream draw in grayscale.
const GRAY={_colorMode:'toneramp',_toneStops:['#00000000','#555555','#aaaaaa','#ffffff'],_simpleStops:['#555555','#aaaaaa','#ffffff']};
// Image / Video EQ draw the picture itself, so their quiet lines stay visible (in silence too) instead of fading out.
const GRAY_MEDIA={...GRAY,_toneStops:['#6a6a6a','#9a9a9a','#cccccc','#ffffff']};
const TEMPLATES={};
for(const [name,layers] of SCENES)TEMPLATES[name]=()=>{
  const result=clone(layers);
  if(name==='Fractal')for(const g of result)for(const n of g.nodes)if(n.type==='gpuParticles')n.props.space='2d';
  return result;
};
for(const [name,url] of Object.entries(SCENE_FILES))TEMPLATES[name]=async()=>{
  const response=await fetch(url);
  if(!response.ok)throw Error(`Could not load ${name}: HTTP ${response.status}`);
  return response.json();
};
// The original Audiograph's built-in presets: one renderer per original layer (carrying that layer's look),
// stacked by Merge nodes over the preset background, then the preset's Post FX as a chain of FX nodes.
const SOLID_MODELS=['knot','cube','torus'];
const FX_NODES=[['trails',['pfxTrails','pfxFeedback']],['kaleido',['pfxKaleido','pfxReflect']],['blur',['pfxBlurX','pfxBlurY','pfxBlurRadial','pfxFocal']],
  ['bloom',['pfxBloom','pfxEdgeGlow']],['grade',['pfxBrightness','pfxContrast','pfxSaturation','pfxHue','pfxInvert']],['lens',['pfxChroma','pfxVignette','pfxSharpen','pfxGrain','pfxScanlines']]];
const clampProp=(type,key,v)=>{const s=TYPES[type].props[key];return Math.max(s.min,Math.min(s.max,v));};
function presetGraph(P){
  const g={id:crypto.randomUUID(),name:P.name,visible:true,opacity:1,blend:'source-over',nodes:[],edges:[]};
  const add=(type,x,y,props={})=>{const n=node(type,x,y,props);g.nodes.push(n);return n;},wire=(a,out,b,input)=>g.edges.push({from:a.id,out,to:b.id,input});
  const sound=add('audioIn',40,80);let src=sound,x=260;
  if(P.eq){const eq={};for(const k of EQ_KEYS)if(P.eq[k]!==undefined)eq[k]=clampProp('spectrum',k,P.eq[k]);src=add('spectrum',x,80,eq);wire(sound,'audio',src,'audio');x+=220;}
  const response={};if(P.bass){response.punch=clampProp('waveform2d','punch',P.bass.punch??60);response.release=clampProp('waveform2d','release',P.bass.release??220);}
  if(P.dynamics!=null)response.dynamics=clampProp('waveform2d','dynamics',P.dynamics);
  const renderers=P.layers.map((l,i)=>{
    const look={...l.look};let type,mode=l.layout;
    if(P.name==='Ink'&&mode==='simfluid')Object.assign(look,{pSimAttack:40,pSimRelease:350,pSimReact:30,pSimEnergy:100});
    if(mode==='object'){type='waveform3d';mode=SOLID_MODELS.includes(look._objModel)?look._objModel:'knot';}
    else type=Object.keys(MODES).find(t=>MODES[t].some(m=>m[0]===mode));
    if(!type)throw Error(`${P.name}: unsupported layout ${mode}`);
    const n=add(type,x,260+i*170,{mode,look,...(type==='gpuParticles'?{space:'2d'}:{}),...geoFromLook(look),...response});wire(src,'audio',n,'audio');
    // The look's spin and symmetry become Spin / Symmetry / Mirror nodes after the renderer.
    let last=n;motionFromLook(look).forEach(([t,props],k)=>{const m=add(t,x+220*(k+1),260+i*170,props);wire(last,'shape',m,'shape');last=m;});
    return {n:last,steps:(last===n?0:g.nodes.indexOf(last)-g.nodes.indexOf(n)),opacity:(l.opacity??100)/100};
  });
  x+=230+220*Math.max(0,...renderers.map(r=>r.steps));
  // Merge chains: A carries what is below, B–D take the next renderers.
  // No Background node: templates sit on plain black.
  let below=null,y=80;
  for(let i=0;i<renderers.length;i+=3){
    const m=add('merge',x,y,{mode:'source-over'});if(below)wire(below,'image',m,'a');
    renderers.slice(i,i+3).forEach((r,k)=>{const port='bcd'[k];m.props[port]=r.opacity;wire(r.n,'shape',m,port);});
    below=m;x+=220;y+=60;
  }
  const fx=P.postFx||{};
  for(const [type,keys] of FX_NODES){
    if(!keys.some(k=>fx[k]))continue;
    const props={};for(const [k,s] of Object.entries(TYPES[type].props))if(s.key)props[k]=clampProp(type,k,fx[s.key]??0);
    const f=add(type,x,80,props);wire(below,'image',f,'image');below=f;x+=220;
  }
  const out=add('output',x,80);wire(below,'image',out,'image');
  return [g];
}
// Saved scenes replace the converted preset of the same name; RETIRED presets stay loadable (old projects) but are not offered.
for(const P of ORIGINAL_PRESETS)if(!Object.hasOwn(TEMPLATES,P.name))TEMPLATES[P.name]=()=>presetGraph(P);
const ORIGINAL_NAMES=Object.keys(TEMPLATES).filter(n=>!RETIRED.has(n)).sort((a,b)=>a.localeCompare(b,undefined,{sensitivity:'base',numeric:true}));
let templateLoad=0;
function loadTemplate(name){
  if(!Object.hasOwn(TEMPLATES,name))throw Error('Unknown template '+name);
  const load=++templateLoad,previous=state;
  const apply=(layers,settings=SCENES.find(([title])=>title===name)?.[2],version=VERSION)=>{
    if(load!==templateLoad||state!==previous)return;
    importProject({format:'audiograph-pro',version,layers,...(settings?{settings}:{}),...(state.mapping?{mapping:state.mapping}:{})},`Template: ${name}`);
  };
  const template=TEMPLATES[name]();
  if(template instanceof Promise)return template.then(p=>apply(p.layers,p.settings,p.version));
  template.forEach((g,i)=>{if(i===0)g.blend='source-over';});
  return apply(template);
}

// ---------- MIDI learn & mappings ----------
// Learn mode (the MIDI button): click a knob, switch or choice in the inspector, or an action in the MIDI panel, then move
// a control on the controller. Knob mappings are saved with the project (on the node or layer); action mappings stay in
// this browser. Faders and knobs (CC) set a value across its range; pads (notes) set it by velocity, flip switches and step choices.
const MIDI_ACTIONS={
  play:['Play / pause',()=>$('play').click()],
  blackout:['Blackout',()=>{blackout.on=!blackout.on;message(blackout.on?'Blackout':'Blackout off');}],
  autopilot:['Autopilot on / off',()=>{if(ap.live)apStop();else apStart();if(workspace==='auto')renderAutoPanel();message(ap.live?'Autopilot is following the music':'Autopilot off');}],
  next:['Next variation',()=>{if(!ap.live)apStart();apChange(apKind(),pilot.section==='drop'?2.5:7,ap.changes,true);}],
  random:['Random graph',()=>randomGraph()],
  record:['Record',()=>$('record').click()],
};
const MIDI_ACT_KEY='agpro.midiActions';
let midiActions={};try{const m=JSON.parse(localStorage.getItem(MIDI_ACT_KEY)||'{}');for(const [k,v] of Object.entries(m||{}))if(MIDI_ACTIONS[k]&&typeof v==='string'&&/^(cc|note):\d+:\d+$/.test(v))midiActions[k]=v;}catch{}
const midiHeld=new Set();
const noteName=n=>['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'][n%12]+(Math.floor(n/12)-1);
const bindingOf=m=>(m.kind==='cc'?'cc':'note')+':'+m.ch+':'+m.num;
function bindingLabel(b){const [k,ch,n]=b.split(':');return (k==='cc'?'CC '+n:noteName(+n))+(ch!=='1'?' ch'+ch:'');}
function midiTargetLabel(t){
  if(t.action)return MIDI_ACTIONS[t.action]?.[0]||t.action;
  const g=state.layers.find(l=>l.id===t.layer);if(!g)return '?';
  if(!t.node)return g.name+' · '+(t.key==='opacity'?'Opacity':'Visible');
  const n=g.nodes.find(x=>x.id===t.node);if(!n)return '?';
  const s=TYPES[n.type].props[t.key],r=!s&&t.key.startsWith('opt:')&&engines.get(n.id)?.optRange(jobOf(n),t.key.slice(4));
  return nodeTitle(n)+' · '+(s?.label||(r?.label&&(OPT_SHORT[r.label]||r.label))||t.key.replace(/^opt:p?/,''));
}
function midiSpec(t){
  const g=state.layers.find(l=>l.id===t.layer);if(!g)return null;
  if(!t.node)return t.key==='opacity'?{kind:'number',min:0,max:1,step:.01}:{kind:'bool'};
  const n=g.nodes.find(x=>x.id===t.node);if(!n)return null;
  if(t.key.startsWith('opt:')){const r=engines.get(n.id)?.optRange(jobOf(n),t.key.slice(4));return r&&{kind:'number',min:r.min,max:r.max,step:r.step};}
  return TYPES[n.type].props[t.key]||null;
}
function midiCommit(){
  clearTimeout(midiTimer);if(!midiBefore)return;const before=midiBefore;midiBefore=null;
  try{commit(clone(state),'MIDI',before);}catch(error){state=before;reconcile();renderUI();message(error.message,true);}
}
// The inspector shows the moving value while a fader drives a knob of the selected node (or layer).
function showMidiValue(t,v){
  const shown=t.node?selected===t.node:!selected&&active===t.layer;if(!shown)return;
  const i=$('properties').querySelector(`[data-property="${CSS.escape(t.node?t.key:'layerOpacity')}"]`);i?.closest('.knob')?.show?.(t.node?v:v*100);
}
function midiApply(t,m){
  const s=midiSpec(t);if(!s)return;
  const g=state.layers.find(l=>l.id===t.layer),n=t.node?g.nodes.find(x=>x.id===t.node):null;
  if(s.kind==='number'){
    if(m.kind==='off')return;
    let v=s.min+m.val*(s.max-s.min);if(s.step)v=Math.round((v-s.min)/s.step)*s.step+s.min;v=+Math.min(s.max,Math.max(s.min,v)).toFixed(6);
    if(!midiBefore)midiBefore=clone(state);
    if(!n)g.opacity=v;else if(t.key.startsWith('opt:'))n.props.opts={...n.props.opts,[t.key.slice(4)]:v};else n.props[t.key]=v;
    showMidiValue(t,v);clearTimeout(midiTimer);midiTimer=setTimeout(midiCommit,400);if(paused)draw(elapsed);return;
  }
  if(m.kind==='off')return;
  const cur=n?n.props[t.key]:g.visible;let v;
  if(s.kind==='bool')v=m.kind==='cc'?m.val>=.5:!cur;
  else if(s.kind==='select'){const ch=s.choices;v=m.kind==='cc'?ch[Math.round(m.val*(ch.length-1))]:ch[(ch.indexOf(cur)+1)%ch.length];}
  else return;
  if(v===cur)return;
  midiCommit();
  edit(p=>{const l=p.layers.find(l=>l.id===t.layer),x=t.node&&l?.nodes.find(x=>x.id===t.node);if(x)x.props[t.key]=v;else if(l)l.visible=v;},'MIDI: '+midiTargetLabel(t));
}
function bindMidi(t,b){
  midiArmed=null;
  if(t.action){for(const k of Object.keys(midiActions))if(midiActions[k]===b)delete midiActions[k];midiActions[t.action]=b;saveMidiActions();message(`MIDI: ${bindingLabel(b)} → ${midiTargetLabel(t)}`);}
  else edit(p=>{const l=p.layers.find(l=>l.id===t.layer),o=t.node?l?.nodes.find(x=>x.id===t.node):l;if(o)o.midi={...o.midi,[t.key]:b};},`MIDI: ${bindingLabel(b)} → ${midiTargetLabel(t)}`);
  decorateMidi();renderMidiPanel();
}
function unbindMidi(t){
  if(t.action){delete midiActions[t.action];saveMidiActions();message('MIDI: removed '+midiTargetLabel(t));}
  else edit(p=>{const l=p.layers.find(l=>l.id===t.layer),o=t.node?l?.nodes.find(x=>x.id===t.node):l;if(o?.midi){delete o.midi[t.key];if(!Object.keys(o.midi).length)delete o.midi;}},'MIDI: removed '+midiTargetLabel(t));
  if(midiArmed&&JSON.stringify(midiArmed)===JSON.stringify(t))midiArmed=null;
  decorateMidi();renderMidiPanel();
}
function saveMidiActions(){try{localStorage.setItem(MIDI_ACT_KEY,JSON.stringify(midiActions));}catch{}}
function onMidi(m){
  if(exporting)return;
  if(midiLearnOn&&midiArmed){if(m.kind!=='off')bindMidi(midiArmed,bindingOf(m));return;}
  const b=bindingOf(m),rising=m.kind==='on'||m.kind==='cc'&&m.val>=.5&&!midiHeld.has(b);
  if(m.kind==='cc'){if(m.val>=.5)midiHeld.add(b);else midiHeld.delete(b);}
  if(rising)for(const [a,v] of Object.entries(midiActions))if(v===b)try{MIDI_ACTIONS[a][1]();}catch(error){message(error.message,true);}
  for(const g of state.layers){
    if(g.midi)for(const [k,v] of Object.entries(g.midi))if(v===b)midiApply({layer:g.id,node:null,key:k},m);
    for(const n of g.nodes)if(n.midi)for(const [k,v] of Object.entries(n.midi))if(v===b)midiApply({layer:g.id,node:n.id,key:k},m);
  }
}
sensors.onMidiMessage(onMidi);
// What a click in learn mode points at: an action button, or a knob / switch / choice of the selected node or layer.
function midiTargetOf(x){
  const act=x.closest?.('[data-midi-action]');if(act&&MIDI_ACTIONS[act.dataset.midiAction])return {action:act.dataset.midiAction};
  if(!x.closest?.('#properties'))return null;
  const c=x.closest('.knob,.chips[data-property]');if(!c)return null;
  const prop=c.classList.contains('knob')?c.querySelector('.knob-input')?.dataset.property:c.dataset.property;if(!prop)return null;
  if(!selected){const key={layerOpacity:'opacity',layerVisible:'visible'}[prop];return key?{layer:active,node:null,key}:null;}
  const g=state.layers.find(l=>l.nodes.some(n=>n.id===selected)),n=g?.nodes.find(x=>x.id===selected);
  return n&&midiKnob(n.type,prop)?{layer:g.id,node:n.id,key:prop}:null;
}
for(const type of ['pointerdown','click','contextmenu'])document.addEventListener(type,e=>{
  if(!midiLearnOn||e.target.closest?.('#midiPanel .midi-keep'))return;
  const t=midiTargetOf(e.target);if(!t)return;
  e.preventDefault();e.stopPropagation();
  if(type!=='pointerdown')return;
  if(e.altKey||e.button===2){unbindMidi(t);return;}
  midiArmed=t;decorateMidi();renderMidiPanel();message(`Move a control on your controller for ${midiTargetLabel(t)} (Esc cancels)`);
},true);
addEventListener('keydown',e=>{if(midiLearnOn&&e.key==='Escape'){e.stopPropagation();if(midiArmed){midiArmed=null;decorateMidi();renderMidiPanel();}else setMidiLearn(false);}},true);
function decorateMidi(){
  document.body.classList.toggle('midi-learn',midiLearnOn);$('midiButton')?.classList.toggle('on',midiLearnOn);
  for(const e of document.querySelectorAll('[data-midi]'))delete e.dataset.midi;
  for(const e of document.querySelectorAll('.midi-armed'))e.classList.remove('midi-armed');
  const root=$('properties'),find=prop=>{const i=root.querySelector(`[data-property="${CSS.escape(prop)}"]`);return i?.closest('.knob')||i;};
  const mark=(prop,b)=>{const c=find(prop);if(c)c.dataset.midi=bindingLabel(b);};
  if(selected){const n=findNode(selected);if(n?.midi)for(const [k,b] of Object.entries(n.midi))mark(k,b);}
  else{const g=graph();if(g.midi?.opacity)mark('layerOpacity',g.midi.opacity);if(g.midi?.visible)mark('layerVisible',g.midi.visible);}
  for(const e of document.querySelectorAll('[data-midi-action]')){const b=midiActions[e.dataset.midiAction];if(b)e.dataset.midi=bindingLabel(b);}
  const t=midiArmed;if(!t)return;
  const e=t.action?document.querySelector(`#midiPanel [data-midi-action="${t.action}"]`):(t.node?selected===t.node:!selected&&active===t.layer)?find(t.node?t.key:t.key==='opacity'?'layerOpacity':'layerVisible'):null;
  e?.classList.add('midi-armed');
}
function midiMappings(){
  const rows=[];
  for(const g of state.layers){
    if(g.midi)for(const [k,b] of Object.entries(g.midi))rows.push({t:{layer:g.id,node:null,key:k},b});
    for(const n of g.nodes)if(n.midi)for(const [k,b] of Object.entries(n.midi))rows.push({t:{layer:g.id,node:n.id,key:k},b});
  }
  for(const [a,b] of Object.entries(midiActions))rows.push({t:{action:a},b});
  return rows;
}
function renderMidiPanel(){
  const p=$('midiPanel');if(!p)return;p.hidden=!midiLearnOn;if(!midiLearnOn)return;p.replaceChildren();
  const info=sensors.midiInfo(),head=el('div','midi-head');head.append(el('span','ws-title','MIDI learn'));
  const done=el('button','mbtn midi-keep','Done');done.type='button';done.onclick=()=>setMidiLearn(false);head.append(done);p.append(head);
  p.append(el('p','insp-note',info.error||(info.devices.length?'Controller: '+info.devices.join(', '):'No controller found yet: plug one in.')));
  p.append(el('p','insp-note',midiArmed?`Now move a knob, fader or pad for ${midiTargetLabel(midiArmed)}…`:'Click a knob, switch or choice in the inspector (or an action below), then move a control. Alt-click a mapped one to unmap it.'));
  const acts=el('div','midi-acts');
  for(const [k,[label]] of Object.entries(MIDI_ACTIONS)){const b=el('button','mbtn',label);b.type='button';b.dataset.midiAction=k;acts.append(b);}
  p.append(acts);
  const rows=midiMappings();
  if(rows.length){
    const list=el('div','midi-list');
    for(const {t,b} of rows){const r=el('div','midi-row');const x=el('button','mbtn midi-keep','×');x.type='button';x.title='Remove this mapping';x.onclick=()=>unbindMidi(t);
      r.append(el('span','midi-name',midiTargetLabel(t)),el('span','midi-bind',bindingLabel(b)),x);list.append(r);}
    p.append(list);
  }
  decorateMidi();
}
async function setMidiLearn(on){
  if(on){try{await sensors.connectMidi();}catch(error){message(error.message,true);}}
  else midiCommit();
  midiLearnOn=on;midiArmed=null;renderMidiPanel();decorateMidi();
  if(on)message('MIDI learn: click a control, then move a knob, fader or pad');else message('MIDI learn off');
}
$('midiButton').onclick=()=>setMidiLearn(!midiLearnOn);

// ---------- share links ----------
// The whole project (layers, nodes, settings, mapping, MIDI) packed into the link: deflate + base64url after #scene=.
// Media (audio, images, video, 3D models) never travels; whoever opens it loads their own.
const b64url={enc:u8=>{let s='';for(let i=0;i<u8.length;i+=0x8000)s+=String.fromCharCode(...u8.subarray(i,i+0x8000));return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');},
  dec:t=>Uint8Array.from(atob(t.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))};
async function packScene(project){
  const stream=new Blob([JSON.stringify(project)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return b64url.enc(new Uint8Array(await new Response(stream).arrayBuffer()));
}
async function unpackScene(code){
  if(code.length>2e6)throw Error('That link is too long');
  const stream=new Blob([b64url.dec(code)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const text=await new Response(stream).text();if(text.length>4e6)throw Error('That scene is too large');
  return JSON.parse(text);
}
async function shareLink(){return location.origin+location.pathname+'#scene='+await packScene(validate(state));}
async function openShared(code){
  if(!code){const m=/^#scene=([A-Za-z0-9_-]+)$/.exec(location.hash);if(!m)return false;code=m[1];window.history.replaceState(null,'',location.pathname+location.search);}
  try{importProject(await unpackScene(code),'Opened a shared scene');message('Opened a shared scene · load your own sound and pictures. Undo (⌘Z) brings your scene back.');return true;}
  catch(error){message('Shared link: '+(error instanceof SyntaxError?'the link is damaged':error.message),true);return false;}
}
addEventListener('hashchange',()=>{openShared();});
$('shareButton').onclick=()=>openShare();
async function openShare(){
  const d=$('shareDialog'),body=$('shareBody');body.replaceChildren();d.showModal();
  let link;try{link=await shareLink();}catch(error){body.append(el('p','insp-note insp-err',error.message));return;}
  const media=state.layers.some(g=>g.nodes.some(n=>['image','video','imageEQ','videoEQ','camera'].includes(n.type)||n.type==='waveform3d'&&n.props.mode==='model'));
  const input=el('input','share-link');input.type='text';input.readOnly=true;input.value=link;input.onfocus=()=>input.select();
  const row=el('div','insp-actions'),copy=el('button','btn teal','Copy link');copy.type='button';copy.id='shareCopy';
  copy.onclick=async()=>{try{await navigator.clipboard.writeText(link);copy.textContent='Copied';message('Link copied');}catch{input.select();document.execCommand?.('copy');copy.textContent='Copied';}};
  row.append(copy);
  if(navigator.share){const sh=el('button','btn','Share…');sh.type='button';sh.onclick=()=>navigator.share({title:'Audiograph scene',url:link}).catch(()=>{});row.append(sh);}
  body.append(el('p','insp-note','Anyone with this link opens a copy of this scene in Audiograph Pro: every layer, node, setting, projection mapping and MIDI mapping. Nothing is uploaded; the scene lives in the link itself.'),
    input,row,el('p','insp-note',`${(link.length/1024).toFixed(1)} KB link.`+(media?' Your sound, pictures, videos and 3D models are not included: whoever opens it loads their own.':' Your sound is not included: whoever opens it plays their own.')));
  if(link.length>8000)body.append(el('p','insp-note','Long links can be cut off by some chat apps; Save scene… makes a file you can send instead.'));
  input.focus();
}
$('closeShare').onclick=()=>$('shareDialog').close();

// ---------- video export (offline) ----------
// Renders the chosen stretch of the song frame by frame on a virtual clock: every frame is drawn, however heavy the scene
// or high the resolution, and the sound analysis follows the song exactly. Live input (mic / system) can only be recorded.
const EXPORT_KEY='agpro.export',EXPORT_BPP={standard:.07,high:.12,max:.2};
let exportPrefs={height:1080,fps:60,quality:'high'};try{Object.assign(exportPrefs,JSON.parse(localStorage.getItem(EXPORT_KEY)||'{}'));}catch{}
let vclock=0;
const realNow=performance.now.bind(performance);
// Engines and FX read performance.now(); during an export it is the video's own clock.
function patchClock(on){
  for(const w of [window,...[...engines.values()].map(e=>e.w).filter(Boolean)]){try{if(on)w.performance.now=()=>vclock;else delete w.performance.now;}catch{}}
}
async function exportSound(){
  if(audio.live)throw Error('Export renders a sound file. Live input (mic / system audio) can only be recorded with ●');
  if(audio.buffer)return {buffer:audio.buffer,name:audio.name||'audiograph'};
  throw Error('Load an audio file first: export follows a song');
}
const playhead=()=>!audio.buffer?0:((audio.source?audio.offset+audio.context.currentTime-audio.startedAt:audio.offset)%audio.buffer.duration);
const fmtTime=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
// Video nodes step with the export instead of playing on their own.
async function seekVideos(t){
  const vids=[...mediaEls.values()].map(m=>m.kind==='video'&&m.el instanceof HTMLVideoElement&&m.el.duration>0?m.el:null).filter(Boolean);
  await Promise.all(vids.map(v=>new Promise(r=>{v.pause();const to=t%v.duration;if(Math.abs(v.currentTime-to)<.0005)return r();
    const done=()=>{clearTimeout(k);v.removeEventListener('seeked',done);r();},k=setTimeout(done,1500);v.addEventListener('seeked',done);v.currentTime=to;})));
}
async function exportVideo(cfg,{file=null,onProgress=()=>{}}={}){
  if(state.mapping?.surfaces.some(s=>s.kind==='depth'&&s.depth.enabled)||depthCalibrating())throw Error('Turn off live depth for offline export; use live recording to capture projection');
  if(!exportSupported())throw Error('Video export needs WebCodecs: use Chrome, Edge or Safari 17+');
  if(recorder)throw Error('Stop recording first');
  if(exporting)throw Error('An export is already running');
  const snd=cfg.sound||await exportSound(),dur=snd.buffer.duration,start=Math.max(0,Math.min(dur-.1,+cfg.start||0)),length=Math.max(.1,Math.min(dur-start,+cfg.length||dur-start));
  const prevH=HEIGHT,wasPaused=paused,wasPlaying=!!audio.source,vt0=elapsed,ac=new AbortController();
  if(wasPlaying)stopAudio(true);
  exporting={sound:null,song:null,trim:trimDb(snd.buffer),abort:()=>ac.abort()};$('resolution').disabled=true;
  let frames=0;
  try{
    if(cfg.height!==HEIGHT)changeResolution(cfg.height);
    paused=false;vclock=realNow();const c0=vclock;patchClock(true);
    // Let engines that resized (or are still starting) come up before frame 0.
    for(let i=0;i<120&&[...engines.values()].some(e=>e.status==='starting');i++)await new Promise(r=>setTimeout(r,250));
    if(state.layers.some(g=>g.visible&&g.nodes.some(n=>!n.bypass&&n.props.mode==='simfluid3d')))await prepareFluid3D();
    const bitrate=Math.round(WIDTH*HEIGHT*cfg.fps*(EXPORT_BPP[cfg.quality]||EXPORT_BPP.high));
    const blob=await renderVideo({buffer:snd.buffer,start,length,fps:cfg.fps,bitrate,canvas:preview,file,signal:ac.signal,
      analyser:{fftSize:BINS*2,smoothing:.5,minDb:-100+exporting.trim,maxDb:-30+exporting.trim},onProgress,
      drawFrame:async(i,t,dt,sound)=>{vclock=c0+t*1000;await seekVideos(t);exporting.sound=sound;exporting.song={buffer:snd.buffer,time:start+t};draw(vt0+t,dt);frames=i+1;}});
    return {blob,frames,width:WIDTH,height:HEIGHT,name:snd.name.replace(/\.[^.]+$/,'').replace(/[^\w -]+/g,'').trim()||'audiograph'};
  }finally{
    patchClock(false);exporting=null;elapsed=vt0+frames/cfg.fps;paused=wasPaused;lastTime=0;$('resolution').disabled=false;
    for(const m of mediaEls.values())if(m.kind==='video')m.el?.play?.().catch(()=>{});
    if(HEIGHT!==prevH)attempt(()=>changeResolution(prevH));
    syncSceneResolution();
    if(wasPlaying&&!audio.live)play().catch(()=>{});
  }
}
async function openExport(){
  const d=$('exportDialog'),body=$('exportBody');body.replaceChildren();d.showModal();
  if(!exportSupported()){body.append(el('p','insp-note insp-err','Video export needs WebCodecs: use Chrome, Edge or Safari 17+. Record (●) works everywhere.'));return;}
  let snd;try{snd=await exportSound();}catch(error){body.append(el('p','insp-note insp-err',error.message));return;}
  const dur=snd.buffer.duration,cfg={...exportPrefs,...state.settings?.video,start:0,length:dur};
  
  const range=section(body,'Range'),st=el('input'),ln=el('input');
  for(const [i,v] of [[st,0],[ln,dur]]){i.type='number';i.min=0;i.max=dur.toFixed(1);i.step=.1;i.value=v.toFixed(1);i.className='export-num';}
  st.id='exportStart';ln.id='exportLength';
  const sync=()=>{cfg.start=Math.max(0,Math.min(dur-.1,+st.value||0));cfg.length=Math.max(.1,Math.min(dur-cfg.start,+ln.value||0));est();};
  st.onchange=ln.onchange=sync;
  const whole=el('button','mbtn','Whole song');whole.type='button';whole.onclick=()=>{st.value='0.0';ln.value=dur.toFixed(1);sync();};
  const here=el('button','mbtn','From the playhead');here.type='button';here.onclick=()=>{const p=playhead();st.value=p.toFixed(1);ln.value=(dur-p).toFixed(1);sync();};
  range.append(ui.field('Start (s)',st),ui.field('Length (s)',ln));const rb=el('div','insp-actions');rb.append(whole,here);range.append(rb);
  const look=section(body,'Video');
  const pick=(label,key,options)=>look.append(ui.field(label,ui.chips({options,value:cfg[key],property:'export'+key,onChange:v=>{cfg[key]=v;est();}})));
  pick('Size','height',[[720,'720p'],[1080,'1080p'],[1440,'1440p'],[2160,'4K']]);
  pick('Frame rate','fps',[[30,'30'],[60,'60']]);
  pick('Quality','quality',[['standard','Standard'],['high','High'],['max','Max']]);
  const info=el('p','insp-note');look.append(info);
  function est(){const w=cfg.height*16/9,mb=w*cfg.height*cfg.fps*(EXPORT_BPP[cfg.quality]||.12)*cfg.length/8/1e6;info.textContent=`${w} × ${cfg.height}, ${cfg.fps} fps, ${fmtTime(cfg.length)} · about ${mb<1000?Math.max(1,Math.round(mb))+' MB':(mb/1000).toFixed(1)+' GB'} (MP4).`;}
  est();
  const prog=el('div','export-progress');prog.hidden=true;const bar=el('progress');bar.max=1;bar.value=0;const ptxt=el('p','insp-note');prog.append(bar,ptxt);body.append(prog);
  const row=el('div','insp-actions'),go=el('button','btn teal','Render video');go.type='button';go.id='exportGo';row.append(go);body.append(row);
  go.onclick=async()=>{
    if(exporting){exporting.abort();return;}
    exportPrefs={height:cfg.height,fps:cfg.fps,quality:cfg.quality};try{localStorage.setItem(EXPORT_KEY,JSON.stringify(exportPrefs));}catch{}
    let file=null;const base=snd.name.replace(/\.[^.]+$/,'').replace(/[^\w -]+/g,'').trim()||'audiograph';
    if(window.showSaveFilePicker&&!cfg.noPicker){try{file=await showSaveFilePicker({suggestedName:base+'.mp4',types:[{description:'MP4 video',accept:{'video/mp4':['.mp4']}}]});}catch(error){if(error.name==='AbortError')return;}}
    go.textContent='Cancel';prog.hidden=false;for(const x of [range,look])x.inert=true;$('closeExport').disabled=true;
    const t0=realNow();
    try{
      const r=await exportVideo({...cfg,sound:snd},{file,onProgress:(n,total,phase)=>{bar.value=n/total;const el2=(realNow()-t0)/1000,left=n?el2/n*(total-n):0;
        ptxt.textContent=n?`${phase}: frame ${n} / ${total} · ${(n/el2).toFixed(1)} fps · ${fmtTime(left)} left`:phase+'…';}});
      if(r.blob){const url=URL.createObjectURL(r.blob),a=el('a');a.href=url;a.download=base+'.mp4';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}
      ptxt.textContent=`Done: ${r.frames} frames at ${r.width} × ${r.height} in ${fmtTime((realNow()-t0)/1000)}.`;message('Exported '+base+'.mp4');
    }catch(error){ptxt.textContent=error.name==='AbortError'?'Cancelled.':'Export failed: '+error.message;message(error.name==='AbortError'?'Export cancelled':'Export: '+error.message,error.name!=='AbortError');}
    finally{go.textContent='Render video';for(const x of [range,look])x.inert=false;$('closeExport').disabled=false;}
  };
}
$('exportVideo').onclick=()=>openExport();
$('closeExport').onclick=()=>{if(!exporting)$('exportDialog').close();};
$('exportDialog').addEventListener('cancel',e=>{if(exporting)e.preventDefault();});

// ---------- record / fullscreen ----------
let recorder=null,chunks=[],recordStarting=false;
let preferredResolution=540;
function syncSceneResolution(){
  const height=(state.settings?.resolution??preferredResolution)*(AUDITION?.5:1);
  if(!recorder&&!recordStarting&&!exporting&&height!==HEIGHT)changeResolution(height);
}
function changeResolution(height){
  if(recorder)throw Error('Stop recording before changing resolution');
  setRenderResolution(height,{audition:AUDITION});
  const temp=document.createElement('canvas'),ctx=temp.getContext('2d');
  const canvases=new Set([preview,program,fadeCv,...surfaces.values(),...mapped.values(),...layerImages.values(),...mappingLayerImages.values()]);
  for(const s of nodeState.values())if(s.c instanceof HTMLCanvasElement)canvases.add(s.c);
  for(const c of canvases){
    temp.width=c.width;temp.height=c.height;ctx.drawImage(c,0,0);
    c.width=WIDTH;c.height=HEIGHT;c.getContext('2d').drawImage(temp,0,0,WIDTH,HEIGHT);
  }
  temp.width=temp.height=1;
  for(const e of engines.values())e.resize();
  $('engines').style.width=WIDTH+'px';$('engines').style.height=HEIGHT+'px';
  $('resolution').value=String(HEIGHT);overlayBox();renderOverlay();
}
function editScene(key,value,label){
  return edit(s=>{s.settings={...s.settings,[key]:value};},label);
}
async function pathTraceStill(){
  if(document.getElementById('pathTraceDialog'))return;
  if(recorder||recordStarting||exporting)throw Error('Stop recording or exporting before path tracing');
  if(!navigator.gpu)throw Error('Path tracing requires WebGPU in a supported browser');
  const wasPaused=paused,wasPlaying=!!audio.source;
  const stillAudio={...projectSignal(),freq:A.freq.slice(),wave:A.wave.slice(),bands:{...A.bands}};
  if(wasPlaying)stopAudio(true);
  setPaused(true);
  const dialog=el('dialog','ag-dialog pathtrace-dialog');dialog.id='pathTraceDialog';
  dialog.setAttribute('aria-labelledby','pathTraceTitle');
  const title=el('h2','','Render still (experimental)');title.id='pathTraceTitle';
  const image=el('div','pathtrace-image'),controls=el('div','pathtrace-controls'),status=el('p','data-status','Capturing meshes...');
  status.id='pathTraceStatus';status.setAttribute('role','status');
  const actions=el('div','insp-actions'),reset=el('button','btn','Reset view'),save=el('button','btn','Save PNG'),close=el('button','btn','Close');
  save.id='pathTraceSave';
  reset.type=save.type=close.type='button';reset.disabled=save.disabled=true;
  const controller=new AbortController();let session=null,post=null,syncLens=()=>{};
  const onStatus=(text,error=false)=>{
    if(controller.signal.aborted)return;
    status.textContent=text;status.classList.toggle('error',error);
    if(error){reset.disabled=save.disabled=true;controls.inert=true;}
  };
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  close.onclick=()=>dialog.close();
  dialog.onclose=()=>{
    controller.abort();session?.dispose();post?.dispose();dialog.remove();setPaused(wasPaused);
    if(wasPlaying)play().catch(error=>message('Audio: '+error.message,true));
  };
  save.onclick=async()=>{
    save.disabled=true;
    try{
      const blob=await session.save();if(controller.signal.aborted)return;
      const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=`audiograph-pathtrace-${Date.now()}.png`;a.click();
      setTimeout(()=>URL.revokeObjectURL(url),5000);
    }catch(error){onStatus(error.message,true);}
    finally{if(!controller.signal.aborted&&!status.classList.contains('error'))save.disabled=false;}
  };
  reset.onclick=()=>session.resetView();
  actions.append(reset,save,close);dialog.append(title,image,controls,status,actions);document.body.append(dialog);dialog.showModal();
  try{
    draw(elapsed,0,false);
    const candidates=new Set([...sharedRenderers].filter(id=>{
      const e=engines.get(id);return e?.mode==='simcloner'||e?.mode==='simparticles'&&e.w?.__agParticles3d;
    }));
    const {stillPostPlan,createStillPost}=await import('./still-post.js?v=trace-composite-v1');
    const plan=stillPostPlan(state.layers,candidates,frameProperties),traceRenderers=[...plan.sources];
    if(!traceRenderers.length)throw Error('Add a Normal 3D Object, a solid Cloner, or 3D particles before path tracing');
    const snapshots=await Promise.all(traceRenderers.map(id=>{
      const e=engines.get(id);return e.mode==='simparticles'?e.w.agSim.captureParticles():e.w.__agScene.captureNative();
    }));
    controller.signal.throwIfAborted();
    const histories=new Map(),liveFx=fxEngine()?.w;
    for(const step of plan.steps){
      const source=liveFx?._layerTrails?.[fxSlots.get(step.id)]?.cv;
      if(source){
        const history=el('canvas');history.width=source.width;history.height=source.height;
        history.getContext('2d').drawImage(source,0,0);histories.set(step.id,history);
      }
    }
    const settings=clone({...SCENE_DEFAULTS,...state.settings,ground:{...SCENE_GROUND,...state.settings.ground},
      lighting:{...SCENE_LIGHTING,...state.settings.lighting}});
    const images=new Map();
    for(const key of plan.images){
      const source=frameImages.get(key);if(!source)throw Error('A connected 2D element could not be captured');
      const canvas=el('canvas'),layer=state.layers.find(g=>g.id===key);canvas.width=WIDTH;canvas.height=HEIGHT;
      if(layer)drawLayer(canvas.getContext('2d'),layer,source.canvas);
      else canvas.getContext('2d').drawImage(source.canvas,0,0,WIDTH,HEIGHT);
      images.set(key,{...source,canvas,blend:layer?layerBlend.get(key):source.blend});
    }
    settings.traceTransparent=plan.flat;
    post=await createStillPost(plan.steps,{signal:controller.signal,time:elapsed,audio:stillAudio,histories,
      composition:plan.flat?plan.tree:null,images,background:settings.background});
    const camera=settings.camera,nextPhase=advanceCamera(sceneMotion.phase,camera,1/30,stillAudio.bands.bass);
    settings.tracePreviousCamera=cameraPose(camera,sceneMotion.phase-(nextPhase-sceneMotion.phase+Math.PI*2)%(Math.PI*2));
    settings.camera=cameraPose(camera,sceneMotion.phase);
    const {openPathTraceStill}=await import('./pathtrace.js?v=trace-materials-motion-v1');
    controller.signal.throwIfAborted();
    session=await openPathTraceStill({snapshots,settings,width:WIDTH,height:HEIGHT,signal:controller.signal,onStatus,postprocess:post.paint,
      onOptics:values=>syncLens(values),
      onInvalidate:()=>{if(!controller.signal.aborted){save.disabled=true;delete dialog.dataset.ready;}},
      onReady:()=>{if(!controller.signal.aborted){save.disabled=false;dialog.dataset.ready='true';}}});
    if(controller.signal.aborted){session.dispose();return;}
    reset.disabled=false;
    session.canvas.setAttribute('aria-label','Still preview: click an object to focus, drag to orbit, Shift-drag to pan, scroll to zoom, arrow keys to pan');image.append(session.canvas);
    controls.append(ui.field('Samples',ui.chips({options:[[16,'16'],[64,'64'],[256,'256']],value:64,onChange:v=>session.samples(+v)})));
    const lens=el('div'),lensInputs=new Map();
    for(const [key,label,min,max,step] of [['dof','Depth of field',0,1000,1],['focus','Focus distance',.001,10000,.001],['motionBlur','Motion blur',0,100,1]]){
      const row=el('div','pathtrace-lens-control'),range=el('input'),number=el('input');
      Object.assign(range,{type:'range',min,max,step});Object.assign(number,{type:'number',min,max,step,required:true});
      range.setAttribute('aria-label',label);number.setAttribute('aria-label',label+' value');
      lensInputs.set(key,{range,number});
      const update=input=>{
        if(!input.reportValidity()){syncLens(session.optics());return;}
        const values=session.optics();values[key]=+input.value;
        if(key==='motionBlur')attempt(()=>session.blur(values.motionBlur));
        else session.lens(values.dof,values.focus);
      };
      range.oninput=()=>update(range);number.onchange=()=>update(number);
      row.append(range,number);lens.append(ui.field(label,row));
    }
    syncLens=values=>{
      for(const [key,{range,number}] of lensInputs){
        if(key==='focus'){
          range.min=number.min=String(values.minFocus);range.max=number.max=String(values.maxFocus);
        }
        range.value=number.value=String(key==='focus'?Math.round(values[key]*1000)/1000:values[key]);
      }
    };
    syncLens(session.optics());
    controls.append(lens);
  }catch(error){post?.dispose();if(!controller.signal.aborted)onStatus(error.message,true);}
}
function renderSceneCamera(root){
  const camera=state.settings.camera;
  root.append(el('p','insp-note','One camera for 3D objects, cloners, 3D particles, fluids, and environments. Preview navigation moves this camera.'));
  const motion=section(root,'Movement');
  motion.append(ui.chips({options:CAMERA_MOTIONS,value:camera.motion,property:'sceneCamera:motion',
    onChange:v=>editScene('camera',{...state.settings.camera,motion:v},'Camera movement: '+v)}));
  const animation=camera.motion==='static'?[]:['speed',...(['pendulum','dolly','spiral'].includes(camera.motion)?['range']:[]),...(camera.motion==='spiral'?['height']:[]),'audio'];
  for(const [title,keys] of [['View',['turn','tilt','zoom','px','py']],['Lens',['focal','focus','dof','blur']],['Animation',animation]]){
    if(!keys.length)continue;
    const grid=el('div','knob-grid');
    for(const k of keys){
      const spec=SCENE_CAMERA_PROPS[k],property='sceneCamera:'+k,def=SCENE_CAMERA[k];
      const set=v=>live(st=>{st.settings.camera[k]=v;}),commit=()=>liveCommit(`3D camera: ${spec.label}`);
      grid.append(k==='focal'?focalKnob(spec,camera[k],def,property,set,commit):
        ui.knob({label:spec.label,min:spec.min,max:spec.max,step:spec.step,value:camera[k],def,property,
          unit:k==='turn'||k==='tilt'?'°':k==='px'||k==='py'?'':'%',onInput:set,onChange:commit}));
    }
    section(root,title).append(grid);
  }
  const actions=el('div','insp-actions');
  const frame=el('button','btn','Frame scene');frame.type='button';frame.title='Frame all scene objects (F)';frame.onclick=()=>frameScene();actions.append(frame);
  const reset=el('button','btn','Reset camera');reset.type='button';
  reset.onclick=()=>{sceneMotion.phase=0;editScene('camera',{...SCENE_CAMERA},'Reset scene camera');};
  actions.append(reset);
  if(camera.motion!=='static'){
    const restart=el('button','btn','Restart movement');restart.type='button';
    restart.onclick=()=>{sceneMotion.phase=0;draw(elapsed,0);message('Camera movement restarted');};
    actions.append(restart);
  }
  root.append(actions);
}
function setSceneResolution(height){
  if(recorder||recordStarting||exporting)throw Error('Stop recording or exporting before changing resolution');
  return editScene('resolution',height,`Output: ${height*16/9} × ${height}`);
}
$('resolution').onchange=()=>{
  const height=+$('resolution').value;
  if(!attempt(()=>setSceneResolution(height))){$('resolution').value=String(HEIGHT);return;}
  try{localStorage.setItem('agpro.resolution',String(height));}
  catch(error){message('Could not save the browser default resolution: '+error.message,true);}
};
function renderSceneSettings(root){
  const settings=state.settings??{},panel=el('div','scene-inspector');
  const head=el('div','insp-head'),title=el('h3','','Scene settings'),close=el('button','btn','Done');
  title.tabIndex=-1;close.type='button';close.onclick=closeSceneInspector;
  head.append(title,close);panel.append(head);root.append(panel);updateHint();
  const group=label=>{const f=el('fieldset');f.append(el('legend','',label));panel.append(f);return f;};
  const numbers={
    'Ground height':['ground','height',-100,100,.01,SCENE_GROUND.height],
    'Ground size':['ground','size',.2,200,.1,SCENE_GROUND.size],
    'Reflection (%)':['ground','reflection',0,100,1,SCENE_GROUND.reflection],
    'Metallic (%)':['ground','metallic',0,100,1,SCENE_GROUND.metallic],
    'Ground fade (%)':['ground','fade',0,100,1,SCENE_GROUND.fade],
    'Restart rigid bodies every (s)':['ground','restart',0,120,1,SCENE_GROUND.restart],
    'AO strength (%)':['lighting','aoStrength',0,100,1,SCENE_LIGHTING.aoStrength],
    'AO radius':['lighting','aoRadius',.05,10,.05,SCENE_LIGHTING.aoRadius],
    'Haze strength (%)':['lighting','hazeStrength',0,100,1,SCENE_LIGHTING.hazeStrength],
    'Haze start':['lighting','hazeStart',0,500,.1,SCENE_LIGHTING.hazeStart],
    'Haze end':['lighting','hazeEnd',.01,1000,.01,SCENE_LIGHTING.hazeEnd],
    'Environment intensity':['environment','intensity',0,20,.05,1],
    'Environment rotation':['environment','rotation',-180,180,1,0]
  };
  const field=(box,label,value,options,onChange)=>{
    if(options==='number'){
      const [section,key,min,max,step,def]=numbers[label];
      let grid=box.lastElementChild;
      if(!grid?.classList.contains('knob-grid')){grid=el('div','knob-grid');box.append(grid);}
      const control=ui.knob({label,min,max,step,def,value,property:'scene:'+section+':'+key,
        onInput:v=>live(st=>{st.settings[section]={...(section==='ground'?SCENE_GROUND:section==='lighting'?SCENE_LIGHTING:{}),...st.settings[section],[key]:v};}),onChange:()=>liveCommit(label)});
      grid.append(control);return control;
    }
    if(Array.isArray(options)&&options.length<=5){
      const toggle=options.length===2&&options[0][0]==='true'&&options[1][0]==='false',
        change=v=>attempt(()=>onChange(typeof value==='number'?+v:v)),
        control=toggle?ui.toggle({value:value==='true',labels:options.map(o=>o[1]),onChange:v=>change(String(v))}):
          ui.chips({options,value,onChange:change});
      control.setAttribute('role','group');control.setAttribute('aria-label',label);
      box.append(ui.field(label,control));return control;
    }
    const c=el(Array.isArray(options)?'select':'input');
    c.setAttribute('aria-label',label);
    if(Array.isArray(options)){
      for(const [id,text] of options){const o=el('option','',text);o.value=id;c.append(o);}
    }else{c.type=options==='number'?'number':'color';if(c.type==='number')c.step='any';}
    c.value=value;
    let current=value;
    c.onchange=()=>{
      const v=typeof value==='number'?+c.value:c.value;
      const focused=document.activeElement===c;
      if(!attempt(()=>onChange(v)))c.value=current;
      else{
        current=v;
        if(focused&&!c.isConnected)root.querySelector(`[aria-label="${CSS.escape(label)}"]`)?.focus({preventScroll:true});
      }
    };
    box.append(ui.field(label,c));
    return c;
  };
  renderSceneCamera(group('3D camera'));
  const ground=group('Ground'),groundSettings={...SCENE_GROUND,...settings.ground};
  const groundField=(label,key,value,options,parse=v=>v)=>field(ground,label,value,options,v=>
    editScene('ground',{...SCENE_GROUND,...state.settings?.ground,[key]:parse(v)},`Ground: ${label}`));
  groundField('Ground enabled','enabled',String(groundSettings.enabled),[['true','On'],['false','Off']],v=>v==='true');
  groundField('Show ground','visible',String(groundSettings.visible),[['true','Visible'],['false','Collision only']],v=>v==='true');
  groundField('Ground type','shape',groundSettings.shape,[['square','Square'],['circle','Circle']]);
  groundField('Ground colour','color',groundSettings.color,'color');
  groundField('Ground height','height',groundSettings.height,'number');
  groundField('Ground size','size',groundSettings.size,'number');
  groundField('Restart rigid bodies every (s)','restart',groundSettings.restart,'number');
  groundField('Reflection (%)','reflection',groundSettings.reflection,'number');
  groundField('Metallic (%)','metallic',groundSettings.metallic,'number');
  groundField('Ground fade (%)','fade',groundSettings.fade,'number');
  ground.append(el('p','insp-note','One shared ground for the scene. Rigid bodies collide with it when enabled, even when it is hidden. Rigid bodies start over after the restart time (0–120 seconds; 0 never restarts).'));
  const restart=el('button','btn','Restart rigid bodies');restart.type='button';
  restart.onclick=()=>{rigidWorld.reset();if(paused)draw(elapsed);message('Rigid bodies restarted');};
  ground.append(restart);
  const lighting=group('Global lighting'),environment=settings.environment,lightSettings={...SCENE_LIGHTING,...settings.lighting};
  const lightField=(label,key,options,parse=v=>v)=>field(lighting,label,
    typeof lightSettings[key]==='boolean'?String(lightSettings[key]):lightSettings[key],options,v=>
      editScene('lighting',{...SCENE_LIGHTING,...state.settings?.lighting,[key]:parse(v)},`Lighting: ${label}`));
  const toggle=[['true','On'],['false','Off']];
  lightField('Shadows','shadows',toggle,v=>v==='true');
  lightField('Ambient occlusion','ambientOcclusion',toggle,v=>v==='true');
  lightField('AO strength (%)','aoStrength','number');
  lightField('AO radius','aoRadius','number');
  lighting.append(el('p','insp-note','Shadows fall onto the shared Ground. Screen-space ambient occlusion darkens nearby creases and contacts across 3D objects. Strength is a percentage; Radius is in scene units. Both effects leave flat overlays unchanged.'));
  lighting.append(el('h4','','Depth haze'));
  lightField('Depth haze','depthHaze',toggle,v=>v==='true');
  lightField('Haze strength (%)','hazeStrength','number');
  lightField('Haze start','hazeStart','number');
  lightField('Haze end','hazeEnd','number');
  lightField('Haze colour','hazeColor','color');
  lighting.append(el('p','insp-note','Depth haze is Z-depth fog: each 3D pixel blends toward the haze colour by its distance from the shared camera. Start and End are scene distances (a typical scene spans about 2–15); End must exceed Start. Empty space counts as far away and takes full haze; flat text and overlays stay clear. AO and haze are off by default and use no extra GPU passes while disabled.'));
  lighting.append(el('h4','','Environment light'));
  lighting.append(el('p',environment?'insp-note data-status':'insp-note',environment?.name||'Import a Radiance HDR or OpenEXR panorama to illuminate and reflect in 3D surfaces.'));
  const hdr=el('input');hdr.type='file';hdr.accept='.hdr,.exr';hdr.hidden=true;hdr.setAttribute('aria-label','Import HDR or EXR environment');
  const upload=el('button','btn',environment?'Replace environment':'Import HDR / EXR');upload.type='button';upload.onclick=()=>hdr.click();
  hdr.onchange=async()=>{
    const file=hdr.files[0];if(!file)return;
    const before=state;hdr.disabled=upload.disabled=true;message('Loading environment lighting...');
    try{
      const next=await importEnvironment(file);
      if(state!==before)throw Error('The scene changed while loading. Import the environment again.');
      editScene('environment',next,'Imported environment: '+file.name);
    }catch(error){message('Environment lighting: '+error.message,true);}
    finally{hdr.disabled=upload.disabled=false;hdr.value='';}
  };
  lighting.append(upload,hdr);
  if(environment){
    for(const [label,key] of [['Environment intensity','intensity'],['Environment rotation','rotation']]){
      field(lighting,label,environment[key],'number',v=>
        editScene('environment',{...state.settings.environment,[key]:v},`Environment: ${label}`));
    }
    const remove=el('button','btn','Remove environment');remove.type='button';
    remove.onclick=()=>editScene('environment',null,'Removed environment');lighting.append(remove);
    lighting.append(el('p','insp-note','The HDR or EXR is embedded in saved scenes. Intensity controls light strength; rotation turns the panorama in degrees.'));
  }
  const output=group('Output'),sizes=OUTPUT_SIZES.map(h=>[h,h===2160?'4K':`${h}p`]),video={...exportPrefs,...settings.video};
  field(output,'Live resolution',settings.resolution??preferredResolution,sizes,setSceneResolution);
  output.append(el('p','insp-note','Sets the size of the preview, snapshots, recordings and detached output.'));
  const trace=el('button','btn scene-render-still','Render still');trace.type='button';
  trace.title='Path-traced Normal objects, solid Cloners and 3D particle heads, with connected scene post effects.';
  trace.onclick=()=>pathTraceStill().catch(error=>message(error.message,true));
  const videoField=(label,key,choices)=>field(output,label,video[key],choices,v=>{
    const next={...video,[key]:v};
    if(!editScene('video',next,'Updated video export defaults'))return false;
    Object.assign(video,next);return true;
  });
  videoField('Video export size','height',sizes.slice(1));
  videoField('Video frame rate','fps',[[30,'30 fps'],[60,'60 fps']]);
  videoField('Video quality','quality',VIDEO_QUALITIES.map(k=>[k,k[0].toUpperCase()+k.slice(1)]));
  output.append(trace);
  const perf=group('Performance'),performance={...SCENE_PERFORMANCE,...settings.performance};
  const tuning=(label,key,value,choices,parse=v=>v)=>field(perf,label,value,choices,v=>{
    const next={...state.settings?.performance,[key]:parse(v)};
    return editScene('performance',next,`Scene performance: ${label}`);
  });
  tuning('Live frame-rate cap','fps',performance.fps,LIVE_FRAME_RATES.map(fps=>[fps,`${fps} fps`]));
  tuning('WebGPU simulation quality','simulation',performance.simulation,SIM_QUALITIES);
  const lensToggles=el('div','chips');lensToggles.setAttribute('role','group');lensToggles.setAttribute('aria-label','3D lens effects');
  for(const [key,label] of [['dof','DoF'],['motionBlur','Motion blur']]){
    const button=el('button','mbtn',label),on=performance[key];button.type='button';
    button.dataset.property='scenePerformance:'+key;button.classList.toggle('on',on);button.setAttribute('aria-pressed',String(on));
    button.onclick=()=>editScene('performance',{...state.settings?.performance,[key]:!on},`Scene performance: ${label}`);
    lensToggles.append(button);
  }
  perf.append(ui.field('3D lens effects',lensToggles));
  perf.append(el('p','insp-note','Lower simulation quality to reduce GPU work across emitters. Quality and lens overrides also apply to video exports; the live frame-rate cap does not.'));
  const composition=group('2D composition');
  field(composition,'Canvas background',settings.background??SCENE_DEFAULTS.background,'color',v=>editScene('background',v,'Changed canvas background'));
  composition.append(el('p','insp-note','Behind every layer. Flat layers keep their blend modes and are not affected by the 3D lens.'));
}
function closeSceneInspector(){
  sceneInspector=false;renderProperties();$('sceneSettings').focus();
}
$('sceneSettings').onclick=()=>{
  if(sceneInspector){closeSceneInspector();return;}
  sceneInspector=true;selected=null;multi.clear();pending=null;
  if(layout.hidden.inspector)togglePane('inspector');
  renderUI();
  const title=$('properties').querySelector('.scene-inspector h3');
  title.scrollIntoView({block:'nearest'});title.focus({preventScroll:true});
};
async function toggleRecord(){
  if(recorder){recorder.stop();return;}
  if(recordStarting)return;
  recordStarting=true;
  try{if(audio.context?.state==='suspended')await audio.context.resume();}finally{recordStarting=false;}
  const stream=preview.captureStream(frameCap());
  // An idle audio destination produces no samples, which can stall Chromium's entire video encoder.
  if(audio.dest&&(audio.source||audio.live))for(const t of audio.dest.stream.getAudioTracks())stream.addTrack(t);
  const type=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm','video/mp4'].find(t=>MediaRecorder.isTypeSupported(t));
  recorder=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:12e6});chunks=[];
  recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
  recorder.onstop=()=>{const blob=new Blob(chunks,{type:recorder.mimeType}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=`audiograph-pro-${Date.now()}.${type.includes('mp4')?'mp4':'webm'}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);recorder=null;syncSceneResolution();$('resolution').disabled=false;clearInterval(recClock);$('record').classList.remove('on');$('record').setAttribute('aria-label','Record');message('Recording saved');};
  recorder.start(500);$('resolution').disabled=true;$('record').classList.add('on');$('record').setAttribute('aria-label','Stop recording');{const t0=performance.now(),tm=$('record').querySelector('.rec-time'),tick=()=>{const s=Math.floor((performance.now()-t0)/1000);tm.textContent=`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;};tick();clearInterval(recClock);recClock=setInterval(tick,500);}message('Recording… press Rec again to save');
}
function toggleFullscreen(){if(document.fullscreenElement)document.exitFullscreen();else $('previewWrap').requestFullscreen?.().catch(e=>message(e.message,true));}

// ---------- wiring ----------
// The source label opens the active layer's Audio node (adding one, wired to its emitters, if needed).
$('audioName').onclick=()=>{
  const a=graph().nodes.find(n=>n.type==='audioIn');if(a){selected=a.id;renderUI();return;}
  let id=null;edit((p,g)=>{const e=g.nodes.filter(n=>isEngine(n.type)),x=Math.min(...g.nodes.map(n=>n.x),40)-210,n=node('audioIn',x,e[0]?.y??70);g.nodes.push(n);id=n.id;
    for(const m of e)if(!g.edges.some(w=>w.to===m.id&&w.input==='audio'))g.edges.push({from:n.id,out:'audio',to:m.id,input:'audio'});},'Added Audio');
  if(id){selected=id;renderUI();}
};
$('play').onclick=()=>{
  // Live input (mic / system) stays connected until a file is loaded or the other input is chosen: Play / Pause only freezes the visuals.
  if(!audio.buffer||audio.live){setPaused(!paused);message(paused?'Paused':'Playing');return;}
  if(audio.source){stopAudio(true);setPaused(true);message('Paused');return;}
  setPaused(false);play().catch(e=>message(e.message,true));
};
syncPlay();
let recClock=0;
$('record').onclick=()=>toggleRecord().catch(e=>message('Recording: '+e.message,true));
// With a Corner pin selected, its corners can be dragged directly on the preview.
const PIN_KEYS=[['tlx','tly',0,0],['trx','try',100,0],['brx','bry',100,100],['blx','bly',0,100]];
function pinNode(){const n=graph().nodes.find(n=>n.id===selected);return n?.type==='cornerPin'?n:null;}
function previewPoint(ev){const r=preview.getBoundingClientRect();return [(ev.clientX-r.left)/r.width*100,(ev.clientY-r.top)/r.height*100];}
let pinDrag=null;
preview.addEventListener('pointerdown',ev=>{
  const n=pinNode();if(!n)return;const [x,y]=previewPoint(ev),r=preview.getBoundingClientRect();
  let best=-1,dist=Infinity;PIN_KEYS.forEach(([kx,ky,bx,by],i)=>{const d=Math.hypot((bx+n.props[kx]-x)*r.width/100,(by+n.props[ky]-y)*r.height/100);if(d<dist){dist=d;best=i;}});
  if(dist>40)return;pinDrag={id:n.id,i:best};preview.setPointerCapture(ev.pointerId);ev.preventDefault();
});
preview.addEventListener('pointermove',ev=>{
  const n=pinNode();preview.style.cursor=n?'crosshair':'';if(!pinDrag)return;
  const [x,y]=previewPoint(ev),[kx,ky,bx,by]=PIN_KEYS[pinDrag.i],c=v=>Math.round(Math.max(-50,Math.min(50,v))*2)/2;
  live(st=>{const m=st.layers.flatMap(g=>g.nodes).find(m=>m.id===pinDrag.id);if(m){m.props[kx]=c(x-bx);m.props[ky]=c(y-by);}});
});
const endPin=()=>{if(pinDrag){pinDrag=null;liveCommit('Moved corner');}};
preview.addEventListener('pointerup',endPin);preview.addEventListener('pointercancel',endPin);
// Viewport camera for the active layer. 3D: drag orbits, right / Shift-drag pans. 2D: drag pans. Wheel zooms, double-click resets.
const VIEW0={yaw:0,pit:0,px:0,py:0,zm:1};
const wrapAngle=degrees=>((degrees%360)+540)%360-180;
const viewOff=()=>!!pinNode()||!!pinDrag||mapActive();
let viewDrag=null,wheelTimer=0;
const viewLayer=()=>state.layers.find(g=>previewId&&g.nodes.some(n=>n.id===previewId))||graph();
function viewCam(g){
  const spatial=previewId?sharedViewLayers.has(g.id):sharedViewLayers.size>0;
  return spatial?{id:null,props:state.settings.camera}:null;
}
function setCam(id,fn){live(st=>{fn(st.settings.camera);});}
function setView(id,fn){live(st=>{const g=st.layers.find(l=>l.id===id);if(!g)return;const v={...VIEW0,...g.view};fn(v);const c=cleanView(v);if(c)g.view=c;else delete g.view;});}
let framing=false;
function rendererRadius(e){
  const api=e?.w?.__agScene;if(!api)return 0;
  let radius=api.boundsRadius||0;
  const origin=api.mapper()?.([0,0,0]);if(origin)radius+=Math.hypot(...origin);
  if(api.surfaceMesh)for(const point of api.surfaceMesh.verts)radius=Math.max(radius,Math.hypot(...point));
  if(e.fluid)radius=Math.max(radius,e.fluid.domain*Math.sqrt(3));
  return radius;
}
async function frameScene(){
  if(framing)return false;
  framing=true;
  try{
    for(const e of engines.values())if(e.w?.__agScene)e.w.__agScene.frameRequested=true;
    draw(elapsed);
    if(!sharedRenderers.size){
      if(sharedViewLayers.size)return editScene('camera',{...state.settings.camera,zoom:SCENE_CAMERA.zoom,px:0,py:0},'Framed scene');
      return edit(p=>{for(const g of p.layers)if(g.visible)delete g.view;},'Framed scene');
    }
    const snapshot=state;let radius=0;
    for(const id of sharedRenderers){
      const e=engines.get(id),api=e?.w?.__agScene;
      if(!api||e.status==='starting')throw Error('3D objects are still loading. Press F again when they appear.');
      let bound=rendererRadius(e);
      const surfaceFlow=state.layers.some(g=>g.nodes.some(n=>n.id===id&&n.props.particleSurfaceFlow));
      // Surface-following particles already share their emitter's bounds.
      if(e.w.__agParticles3d?.shared&&!surfaceFlow){
        const data=await e.w.agSim.particleState(true);
        if(data)for(let i=0;i<data.length;i+=16)if(data[i+8]>0)bound=Math.max(bound,Math.hypot(data[i],data[i+1],data[i+2])+.1);
      }
      if(!Number.isFinite(bound)||bound<=0)throw Error('Scene bounds are not ready. Press F again when the objects appear.');
      radius=Math.max(radius,bound);
    }
    if(state!==snapshot)throw Error('The scene changed while framing. Press F again.');
    const camera=frameCamera(state.settings.camera,radius,WIDTH/HEIGHT);
    return editScene('camera',camera,'Framed scene');
  }catch(error){message('Frame scene: '+error.message,true);return false;}
  finally{framing=false;for(const e of engines.values())if(e.w?.__agScene)e.w.__agScene.frameRequested=false;}
}
preview.addEventListener('pointerdown',ev=>{
  if(viewOff()||ev.defaultPrevented)return;
  const g=viewLayer(),cam=viewCam(g),three=!!cam||layerView.has(g.id);
  viewDrag={layer:g.id,x:ev.clientX,y:ev.clientY,v:{...VIEW0,...g.view},cam:cam&&{id:cam.id,turn:cam.props.turn??0,tilt:cam.props.tilt??18,px:cam.props.px||0,py:cam.props.py||0},pan:!three||ev.button!==0||ev.shiftKey,moved:false};
  preview.setPointerCapture(ev.pointerId);$('previewWrap').classList.add(viewDrag.pan?'view-pan':'view-orbit');ev.preventDefault();
});
preview.addEventListener('pointermove',ev=>{
  const d=viewDrag;if(!d)return;const r=preview.getBoundingClientRect(),dx=ev.clientX-d.x,dy=ev.clientY-d.y;
  if(!d.moved&&Math.hypot(dx,dy)<2)return;d.moved=true;
  if(d.cam&&!d.pan){setCam(d.cam.id,c=>{c.turn=Math.round(wrapAngle(d.cam.turn-dx*.4));c.tilt=Math.round(wrapAngle(d.cam.tilt+dy*.4));});return;}
  if(d.cam?.id===null){setCam(null,c=>{c.px=Math.max(-4,Math.min(4,d.cam.px+dx/r.width*2));c.py=Math.max(-4,Math.min(4,d.cam.py-dy/r.height*2));});return;}
  setView(d.layer,v=>{if(d.pan){v.px=d.v.px+dx/r.width*2;v.py=d.v.py-dy/r.height*2;}else{v.yaw=wrapAngle(d.v.yaw-dx*.4);v.pit=wrapAngle(d.v.pit+dy*.4);}});
});
const endView=()=>{const d=viewDrag;if(!d)return;viewDrag=null;$('previewWrap').classList.remove('view-pan','view-orbit');if(d.moved)liveCommit(d.pan?'Moved view':d.cam?'3D camera: rotate / tilt':'Orbited view');};
preview.addEventListener('pointerup',endView);preview.addEventListener('pointercancel',endView);
preview.addEventListener('contextmenu',ev=>{if(!viewOff())ev.preventDefault();});
// Zoom the active layer by k around a screen point: its 3D camera if it has one, else the viewport.
function zoomView(k,cx,cy,label='Zoomed view'){
  const g=viewLayer(),cam=viewCam(g);
  if(cam){setCam(cam.id,c=>{c.zoom=Math.max(CAMERA_ZOOM_MIN,Math.min(CAMERA_ZOOM_MAX,c.zoom*k));});clearTimeout(wheelTimer);wheelTimer=setTimeout(()=>liveCommit('3D camera: zoom'),350);return;}
  const r=preview.getBoundingClientRect(),u=(cx-r.left)/r.width*2-1,w=(cy-r.top)/r.height*2-1,flat=!hasSpatialView(g);
  setView(g.id,v=>{const z=Math.max(.2,Math.min(6,v.zm*k));
    // 2D zooms toward the pointer; 3D dollies the camera.
    if(flat){v.px=u-z*(u-v.px)/v.zm;v.py=z*(w+v.py)/v.zm-w;}v.zm=z;});
  clearTimeout(wheelTimer);wheelTimer=setTimeout(()=>liveCommit(label),350);
}
// Mouse wheel, and trackpad pinch (Chrome / Edge / Firefox send it as a wheel with Ctrl and small steps).
preview.addEventListener('wheel',ev=>{
  if(viewOff())return;ev.preventDefault();
  zoomView(Math.exp(-ev.deltaY*(ev.deltaMode?.05:ev.ctrlKey?.01:.0015)),ev.clientX,ev.clientY);
},{passive:false});
// Safari trackpad pinch.
let gestureScale=1;
preview.addEventListener('gesturestart',ev=>{if(viewOff())return;ev.preventDefault();gestureScale=1;});
preview.addEventListener('gesturechange',ev=>{if(viewOff())return;ev.preventDefault();const k=ev.scale/gestureScale;gestureScale=ev.scale;if(k>0&&isFinite(k))zoomView(k,ev.clientX,ev.clientY,'Pinch zoom');});
preview.addEventListener('gestureend',ev=>ev.preventDefault());
// Touch screens: two fingers pinch-zoom (one finger still orbits / pans).
const touches=new Map();let pinch=null;
preview.addEventListener('pointerdown',ev=>{if(ev.pointerType!=='touch')return;touches.set(ev.pointerId,[ev.clientX,ev.clientY]);
  if(touches.size===2){const [a,b]=[...touches.values()];pinch={d:Math.hypot(a[0]-b[0],a[1]-b[1])||1};endView();ev.stopImmediatePropagation();}},true);
preview.addEventListener('pointermove',ev=>{if(!touches.has(ev.pointerId))return;touches.set(ev.pointerId,[ev.clientX,ev.clientY]);
  if(pinch&&touches.size===2){const [a,b]=[...touches.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1])||1;zoomView(d/pinch.d,(a[0]+b[0])/2,(a[1]+b[1])/2,'Pinch zoom');pinch.d=d;ev.stopImmediatePropagation();}},true);
const dropTouch=ev=>{touches.delete(ev.pointerId);if(touches.size<2)pinch=null;};
preview.addEventListener('pointerup',dropTouch,true);preview.addEventListener('pointercancel',dropTouch,true);
preview.addEventListener('dblclick',()=>{if(viewOff())return;const g=viewLayer(),cam=viewCam(g);if(!cam&&!g.view)return;
  if(cam?.id===null){setCam(null,c=>{for(const k of ['turn','tilt','zoom'])c[k]=SCENE_CAMERA[k];c.px=c.py=0;});liveCommit('Reset scene view');return;}
  setView(g.id,v=>Object.assign(v,VIEW0));liveCommit('Reset view');});

// Output window for a projector / second display. Each window's canvas is painted straight from the preview (a GPU copy,
// no video stream in between, so no added lag or dropped frames). With Projectors set to 2–4 there is one window per
// projector, each showing its slice of the picture with soft edges across the overlaps (Mapping › Output › Projectors).
// The windows' own animation frames keep the show running when the studio window is covered or minimised.
let outWins=[];
function outputFrame(w,d,i){
  const c=d.createElement('canvas');c.style.cssText='width:100vw;height:100vh;display:block';d.body.append(c);const ctx=c.getContext('2d',{alpha:false});
  let seq=-1,size='';
  const tick=now=>{if(w.closed)return;w.requestAnimationFrame(tick);
    if(i===0&&performance.now()-mainRaf>120)loop(performance.now(),true);
    const dpr=w.devicePixelRatio||1,W=Math.round(w.innerWidth*dpr),H=Math.round(w.innerHeight*dpr),vw=preview.width,vh=preview.height,key=W+'x'+H+'x'+vw+'x'+vh;
    if(seq===drawSeq&&size===key)return;seq=drawSeq;size=key;c.dataset.src=vw+'x'+vh;
    if(c.width!==W||c.height!==H){c.width=W;c.height=H;}ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);
    const P=renderedProjectors||curMap().projectors,sl=mapping.projectorSlices(P)[i];if(!sl||!vw||!vh)return;
    const sw=sl.w*vw,k=Math.min(W/sw,H/vh),dw=sw*k,dh=vh*k,dx=(W-dw)/2,dy=(H-dh)/2;ctx.imageSmoothingQuality='high';ctx.drawImage(preview,sl.x*vw,0,sw,vh,dx,dy,dw,dh);
    for(const [o,side] of [[sl.left,0],[sl.right,1]]){if(!o)continue;const ow=o*dw,x0=side?dx+dw-ow:dx,g=ctx.createLinearGradient(side?dx+dw:dx,0,side?dx+dw-ow:dx+ow,0);
      for(let j=0;j<=16;j++)g.addColorStop(j/16,`rgba(0,0,0,${1-mapping.blendRamp(j/16,P.gamma)})`);ctx.fillStyle=g;ctx.fillRect(x0,dy,ow,dh);}};
  w.requestAnimationFrame(tick);}
function openOutput({focus=true}={}){
  const open=outWins.filter(w=>!w.closed);if(open.length){if(focus)open.forEach(w=>w.focus());return true;}
  const n=mapping.projectorSlices(curMap().projectors).length;outWins=[];
  for(let i=0;i<n;i++){
    const w=window.open('',n>1?`audiograph-pro-output-${i+1}`:'audiograph-pro-output',n>1?`popup,width=640,height=360,left=${40+i*660},top=60`:'popup,width=960,height=540');
    if(!w){message('Allow pop-ups to open the output window',true);break;}
    outWins.push(w);const d=w.document;d.title=n>1?`Audiograph Pro · Projector ${i+1}`:'Audiograph Pro · Output';
    d.body.style.cssText='margin:0;background:#000;overflow:hidden;cursor:none';d.body.replaceChildren();outputFrame(w,d,i);
    d.body.ondblclick=()=>d.fullscreenElement?d.exitFullscreen():d.documentElement.requestFullscreen().catch(()=>{});
    w.addEventListener('pagehide',()=>{if(outWins.every(x=>x===w||x.closed)){outWins=[];$('output').classList.remove('on');}});
  }
  if(!outWins.length)return false;
  $('output').classList.add('on');
  message(n>1?`${outWins.length} projector windows open · move each to its projector and double-click for fullscreen`:'Output window open · move it to the projector and double-click for fullscreen');
  return outWins.length===n;
}
$('output').onclick=()=>openOutput();
addEventListener('pagehide',()=>{for(const w of outWins)if(!w.closed)w.close();});
addEventListener('pagehide',()=>{resetDepthSession();depthSource.disconnect();});
$('snap').onclick=()=>preview.toBlob(blob=>{if(!blob)return message('Snapshot failed',true);const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=`audiograph-pro-${Date.now()}.png`;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);message('Snapshot saved');},'image/png');
$('fullscreen').onclick=toggleFullscreen;
$('undo').onclick=undo;$('redo').onclick=redo;$('addLayer').onclick=addLayer;
// User templates live in this browser; Save → Save as template adds one.
let storedTemplates=Object.create(null),templateStorageError=null;
let compositionRevision=0,compositionCache=null;
let apInspirationWorker=null,apInspirationTimer=null,apInspirationRequest=0;
let apInspiration={state:'idle',revision:-1,records:[],language:learnTemplates([]),errors:[]};
const compositionSources=new Map();
const userTemplates=()=>storedTemplates;
const templatesReady=loadUserTemplates().then(templates=>{storedTemplates=templates;fillTemplates();})
  .catch(error=>{templateStorageError=error;message('Templates: '+error.message,true);});
const ensureTemplates=async()=>{await templatesReady;if(templateStorageError)throw templateStorageError;};
function fillTemplates(){
  compositionRevision++;compositionCache=null;
  if(apInspirationWorker)apRefreshInspiration();
  const menu=$('templateMenu');menu.replaceChildren();
  for(const [label,names,pre] of [['User templates',Object.keys(userTemplates()),'user:'],['Audiograph presets',ORIGINAL_NAMES,'']]){
    if(!names.length)continue;
    const grp=el('div','tpl-group');grp.append(el('div','tpl-group-label',label));
    for(const name of [...names].sort((a,b)=>a.localeCompare(b,undefined,{sensitivity:'base',numeric:true}))){
      const row=el('div','tpl-row');row.dataset.value=pre+name;row.setAttribute('role','option');
      const pickBtn=el('button','tpl-name',name);pickBtn.type='button';pickBtn.onclick=()=>{closeTemplates();pickTemplate(pre+name);};row.append(pickBtn);
      if(pre){const x=el('button','tpl-x','×');x.type='button';x.title=x.ariaLabel=`Delete template ${name}`;x.onclick=e=>{e.stopPropagation();deleteTemplate(name);};row.append(x);}
      grp.append(row);}
    menu.append(grp);}
}
async function pickTemplate(v){
  if(v.startsWith('user:')){
    try{await ensureTemplates();const name=v.slice(5),p=userTemplates()[name];if(!p)throw Error('Template '+name+' is gone');importProject(clone(p),'Loaded '+name);}
    catch(error){message('Template: '+error.message,true);}
  }
  else try{await loadTemplate(v);}catch(error){message('Template: '+error.message,true);}
}
async function deleteTemplate(name){
  if(!confirm(`Delete the template “${name}”?`))return;
  try{await ensureTemplates();await deleteUserTemplate(name);delete storedTemplates[name];}
  catch(error){return message('Could not delete: '+error.message,true);}
  fillTemplates();message(`Deleted template ${name}`);
}
// The menu is fixed to the viewport and opens up or down, whichever has more room between the top bar and the footer, so it always fits.
const openTemplates=()=>{const m=$('templateMenu'),b=$('templates').getBoundingClientRect(),gap=6;
  const top=(document.querySelector('.topbar')?.getBoundingClientRect().bottom??0)+gap,bottom=(document.querySelector('footer')?.getBoundingClientRect().top??innerHeight)-gap;
  const below=bottom-b.bottom-gap,above=b.top-gap-top,down=below>=above||below>=320;m.hidden=false;
  // Rects are screen pixels; the body is zoomed (uiZ), so styles take them divided by the zoom.
  const z=uiZ(),px=v=>v/z+'px';
  Object.assign(m.style,{position:'fixed',right:px(Math.max(gap,innerWidth-b.right)),maxHeight:px(Math.max(80,down?below:above)),top:down?px(b.bottom+gap):'auto',bottom:down?'auto':px(innerHeight-b.top+gap)});$('templates').setAttribute('aria-expanded','true');};
function closeTemplates(){$('templateMenu').hidden=true;$('templates').setAttribute('aria-expanded','false');}
fillTemplates();
$('templates').onclick=()=>$('templateMenu').hidden?openTemplates():closeTemplates();
document.addEventListener('pointerdown',e=>{if(!$('templateMenu').hidden&&!e.target.closest('.tpl-dd'))closeTemplates();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('templateMenu').hidden)closeTemplates();});
addEventListener('resize',()=>{if(!$('templateMenu').hidden)closeTemplates();});
async function saveTemplate(){
  try{
    await ensureTemplates();
    const name=prompt('Template name',state.layers[0]?.name||'My template')?.trim();if(!name)return;
    if(storedTemplates[name]&&!confirm(`Replace the template “${name}”?`))return;
    const project=validate(clone(state));await putUserTemplate(name,project);storedTemplates[name]=project;
    fillTemplates();message(`Saved template ${name}`);
  }catch(error){message('Template: '+error.message,true);}
}
async function removeTemplate(){
  try{
    await ensureTemplates();
    const names=Object.keys(storedTemplates).sort((a,b)=>a.localeCompare(b));if(!names.length)return message('No user templates yet');
    const name=prompt('Remove which template?\n'+names.join('\n'),names[names.length-1])?.trim();if(!name)return;
    if(!storedTemplates[name])return message('No template called '+name,true);
    await deleteUserTemplate(name);delete storedTemplates[name];fillTemplates();message(`Removed template ${name}`);
  }catch(error){message('Could not remove template: '+error.message,true);}
}
$('reset').onclick=()=>attempt(()=>{
  // The sound stays: the playing file, mic or system audio is untouched, and the Audio nodes keep their settings.
  const audioProps=state.layers.flatMap(g=>g.nodes.filter(n=>n.type==='audioIn').map(n=>n.props)),layers=startScene();
  let i=0;for(const g of layers)for(const n of g.nodes)if(n.type==='audioIn'&&audioProps.length)n.props=clone(audioProps[Math.min(i++,audioProps.length-1)]);
  importProject({format:'audiograph-pro',version:VERSION,layers,settings:SCENE_DEFAULTS},'Reset to the starting scene');message('Reset to the starting scene. Undo (⌘Z) brings your scene back.');});
// Scenes save as .ag files: the project JSON, or (when it uses loaded files) a zip bundle of scene.ag plus media/<key>.
const projectAssets=p=>new Set([...p.layers.flatMap(g=>g.nodes.flatMap(n=>Object.values(n.media||{}).map(m=>m.key))),...(p.mapping?.surfaces||[]).map(t=>t.asset).filter(Boolean)]);
async function sceneBundle(text,keys){
  const enc=new TextEncoder(),entries=[{name:'scene.ag',data:enc.encode(text)}],index={};
  for(const key of keys){const f=await getAsset(key);if(!f)continue;index[key]={name:f.name,type:f.type};entries.push({name:'media/'+key,data:new Uint8Array(await f.arrayBuffer())});}
  entries.splice(1,0,{name:'media.json',data:enc.encode(JSON.stringify(index))});
  return {blob:zip(entries),count:Object.keys(index).length};
}
async function saveScene(){
  try{const clean=validate(state),text=JSON.stringify(clean,null,2),name=(state.layers[0]?.name||'scene').replace(/[^\w -]+/g,'').trim()||'scene';
    try{localStorage.setItem('audiograph-pro-v2',text);}catch{}message('Saved in this browser');
    const keys=projectAssets(clean),bundle=keys.size?await sceneBundle(text,keys):null,data=bundle?.count?bundle.blob:new Blob([text],{type:'application/json'});
    const done=file=>message(`Saved ${file}${bundle?.count?` with ${bundle.count} media file${bundle.count>1?'s':''}`:''}`);
    if(window.showSaveFilePicker){
      const h=await showSaveFilePicker({suggestedName:name+'.ag',startIn:'desktop',types:[{description:'Audiograph scene',accept:{[bundle?.count?'application/zip':'application/json']:['.ag']}}]});
      const w=await h.createWritable();await w.write(data);await w.close();done(h.name);return;}
    const url=URL.createObjectURL(data),a=el('a');a.href=url;a.download=name+'.ag';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);done(name+'.ag');
  }catch(error){if(error.name!=='AbortError')message('Save: '+error.message,true);}
}
async function openScene(file){
  try{if(!file)return;
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(!isZip(bytes)){importProject(JSON.parse(new TextDecoder().decode(bytes)),`Opened ${file.name}`);return;}
    const files=await unzip(bytes),scene=files.get('scene.ag');if(!scene)throw Error('not an Audiograph scene');
    const index=JSON.parse(new TextDecoder().decode(files.get('media.json')||new Uint8Array([123,125])));let n=0;
    for(const [path,data] of files)if(path.startsWith('media/')){const key=path.slice(6),info=index[key]||{};await putAsset(new File([data],info.name||key,{type:info.type||''}));n++;}
    mediaMissing.clear();
    importProject(JSON.parse(new TextDecoder().decode(scene)),`Opened ${file.name}${n?` with ${n} media file${n>1?'s':''}`:''}`);
  }catch(error){message('Open: '+(error instanceof SyntaxError?'not an Audiograph scene':error.message),true);}
}
// Stored files nothing has used for 30 days are dropped (the open scene and user templates keep theirs).
setTimeout(async()=>{await templatesReady;if(templateStorageError)return;try{const keep=projectAssets(state);for(const t of Object.values(userTemplates()))try{for(const k of projectAssets(validate(t)))keep.add(k);}catch{}pruneAssets(keep).catch(()=>{});}catch{}},15000);
$('save').onchange=()=>{const v=$('save').value;$('save').value='';({scene:saveScene,template:saveTemplate,remove:removeTemplate})[v]?.();};
$('import').onchange=async()=>{await openScene($('import').files[0]);$('import').value='';};
addEventListener('dragover',e=>{if([...e.dataTransfer.items].some(i=>i.kind==='file'))e.preventDefault();});
addEventListener('drop',e=>{const f=[...e.dataTransfer.files].find(f=>/\.(ag|json)$/i.test(f.name));if(f){e.preventDefault();openScene(f);}});
$('helpBody').innerHTML=`
<p class="help-credit">Made by Vladimir Petković<br><a href="https://www.vladimirpetkovic.com" target="_blank" rel="noopener">www.vladimirpetkovic.com</a></p>
<p>Audiograph Pro turns sound into moving images you build from nodes. Each node does one thing: bring something in, draw it, bend it, colour it, polish it. Wire them into a chain, end the chain in <b>Output</b>, and everything reacts to the music as it plays.</p>
<nav class="help-toc" aria-label="Guide contents"><a href="#h-start">Quick start</a><a href="#h-screen">The screen</a><a href="#h-graph">Nodes &amp; wires</a><a href="#h-library">The library</a><a href="#h-audio">Audio</a><a href="#h-drive">Driving knobs</a><a href="#h-layers">Layers</a><a href="#h-3d">3D &amp; models</a><a href="#h-sims">Simulations</a><a href="#h-fx">Post FX</a><a href="#h-ai">AI rendering</a><a href="#h-mapping">Mapping</a><a href="#h-auto">Autopilot</a><a href="#h-files">Saving &amp; output</a><a href="#h-keys">Keys</a><a href="#h-trouble">Troubleshooting</a></nav>
<h3 id="h-start">Quick start</h3>
<p>New here? Press <b>Tutorial</b> (top right): the First Mile builds a scene with you node by node; Mapping and Autopilot each have their own tutorial.</p>
<ol><li>Pick a look from <b>Templates</b> (top right): your own <b>User templates</b> or the <b>Audiograph presets</b>.</li>
<li>Click the source name in the transport bar (under the preview) to load a song, or use the Mic or System audio. Until then the visuals stay still and the Audio node asks you to select your audio source.</li>
<li>Click any node in the graph and turn its knobs in the inspector on the right.</li>
<li>Select a node, then click something in the library on the left: it is inserted right after the selection.</li>
<li>Press <b>V</b> on any node to see only its picture, <b>B</b> to switch it off for a moment, ⌘Z to undo anything.</li></ol>
<p>A good first scene: <b>Audio → Waveform (Circle) → Twist → Palette → Bloom → Output</b>. Then try swapping the Waveform for an Emitter or a 3D Object, and add <b>Liquid glass</b> or <b>Fracture</b> at the end.</p>
<h3 id="h-screen">The screen</h3>
<p><b>Studio</b>, <b>Mapping</b> and <b>Autopilot</b> are the tabs at the top left; each has its own settings below it. The <b>preview</b> sits in the middle with the transport bar under it: play / pause (Space; it pauses the visuals too), stop, record to video, snapshot, the audio source, the live spectrum, fullscreen (⌘F / Ctrl+F) and <b>Detach</b>. Press <b>F</b> to frame all scene objects; <b>Tab</b> opens node search. The <b>graph</b> is below the preview, the <b>inspector</b> on the right. Drag the gutters between panels to resize them; double-click a gutter to hide or show that panel.</p>
<p><b>Move the view</b> with the mouse over the preview; it moves the active layer. On a 3D layer (Cloner, 3D Object, splats) drag orbits the camera, right-drag or Shift-drag pans. On a 2D layer drag moves the picture. The wheel or a trackpad / touch pinch zooms (2D zooms toward the pointer), double-click resets. Every move is undoable and saved with the project.</p>
<p>The <b>inspector</b> shows the selected node's knobs, grouped into sections, with a short description of what the node does at the top. With nothing selected it shows the layer (opacity, blend mode, resolution).</p>
<h3 id="h-graph">Nodes &amp; wires</h3>
<p>Wires carry typed values, colour-coded on their ports: <span style="color:${PORT_COLORS.audio}">audio</span> (the sound), <span style="color:${PORT_COLORS.shape}">shape</span> (something that can still be bent and recoloured), <span style="color:${PORT_COLORS.image}">image</span> (finished pixels), <span style="color:${PORT_COLORS.number}">number</span> (a value that drives knobs), <span style="color:${PORT_COLORS.colors}">colors</span> (a palette) and <span style="color:${PORT_COLORS.object3d}">3D object</span>. A shape wired into an image input is rendered at that point; after that it is pixels. A typical chain is Audio → Waveform or Emitter → Deformers → Palette → Post FX → Output.</p>
<ul><li>Drag from an output port to an input port to connect. Click a wire to remove it. Ports only accept matching types.</li>
<li><b>Shift+A</b> over the graph searches every node and drops it at the cursor; over (or near) a wire it is inserted into the wire.</li>
<li>Drag an unconnected node so its body covers a wire and the wire lights up; let go to wedge it in. Library items work the same way.</li>
<li>Drop a library item onto a node, or drag a node onto another, to replace it: the node is outlined when it fits and the newcomer keeps its wires.</li>
<li>Drag empty space to pan or use the wheel to zoom. <b>Fit</b> arranges the graph left to right and frames every node.</li>
<li><b>Delete</b> removes the selected node and heals the chain. Press and hold a node's title (or Alt-drag) to pull it out of its chain.</li>
<li><b>Bypass</b> (⏻ on a node, or <b>B</b>) switches it off: its input passes straight through, so you can compare with and without. Bypassed nodes look dashed and dim.</li>
<li><b>Preview</b> (◉, or <b>V</b>) shows just that node's picture in the viewport, even on a hidden layer; the yellow badge, V, Esc or <b>Show output</b> returns to the full result.</li>
<li>Each node shows a live thumbnail of what it outputs. A red node has a problem: hover or select it to read why (usually a missing input). Changes always fade in and out, never cut.</li></ul>
<h3 id="h-library">The library</h3>
<ul><li><b>Layers</b>: ready-made layer setups (Spiral Waveform, Cloner, Particles).</li>
<li><b>Inputs</b>: Audio; media (Image, Video, Camera, Text, Gaussian Splat); data (Computer load, Clock, Mouse &amp; keys, Live data from the ISS, space weather, the ocean, weather, earthquakes or Wikipedia, MIDI). Live data also makes a palette: wire it into a Palette’s colors.</li>
<li><b>Waveforms</b>: audio-reactive 2D line patterns, grouped by type: <b>Classic</b> (Linear, Circle, Concentric, Spiral), <b>Organic</b> (Phyllotaxis, Growth, Water, Scatter), <b>Math</b> (Strange Attractor, Fourier Epicycles, Polar Plot, Cellular Automaton, Fractal, Sacred, Math), <b>Tech</b> (Tech Lines, Oscilloscope, Graph, Radar Sweep) and <b>Media</b> (Text EQ, Image EQ, Video EQ).
<ul><li><b>Tech Lines</b> draws straight 0° / 45° / 90° runs with pixel X / Y at every corner; each hit turns the line (Turn on, Turn chance, Hit sensitivity), loudness sets the speed. It never crosses itself, closes into a solid shape, starts the next one in empty space, and when the area is full they flash and start over.</li>
<li><b>Strange Attractor</b> flows thousands of glowing points through a chaotic system (Lorenz, Aizawa, Thomas, Halvorsen, Dadras, Rössler); a band morphs the equations, loudness speeds the flow and spin, beats kick the points out and <b>Vibrate</b> shakes them off their route. <b>Resolution</b> smooths the trails.</li>
<li><b>Fourier Epicycles</b> (spinning circles tracing a shape or the spectrum), <b>Polar Plot</b> (roses, superformula, butterfly…), <b>Cellular Automaton</b> (Life, Brian's Brain, HighLife, 1D rules), <b>Oscilloscope</b> (XY, Time, Lissajous) and <b>Radar Sweep</b> (spectrum returns and contacts) all react to the sound and print live numbers.</li>
<li>These draw in greys, so a <b>Palette</b> after them spreads its whole ramp. <b>Line style</b> makes their lines Solid, Dashed, Long dash, Dotted or Dash-dot; <b>Cell shape</b> draws cells as squares, dots, rings or crosses.</li></ul></li>
<li><b>Emitters</b>: Simple particles and WebGPU emitters (Particles, Fluid, Smoke).</li>
<li><b>Compositing</b>: the last section of every waveform and emitter sets its <b>Opacity</b> and <b>Blend</b> mode (Screen, Add, Multiply, Difference…) against the layers below, even through a Palette.</li>
<li><b>3D</b>: <b>3D Object</b> — every shape (Sphere, Cube, Cylinder… DNA, Terrain, and 3D model for your OBJ, FBX, USD, GLB or glTF), drawn <b>Normal</b> (solid), as a <b>Waveform</b> (lines) or as <b>Polygons</b> (filled faces that light up and move with the sound); any of them plugs into the <b>Cloner</b> (repeats up to three objects in a grid, ring, spiral…), Effectors (Sound, Field, Random, Links) and Look (Material, Light). Chain effectors and look nodes after the Cloner. All 3D shares the camera in <b>Scene settings</b>.</li>
<li><b>Forces</b> push WebGPU simulations and rigid 3D objects or Cloners: Spin, Gravity, Drag, Swirl, Attract, Wind, Vorticity. Each shows only the knobs that matter for the simulation before it. Cloners need <b>Rigid body</b> enabled to respond to Forces.</li>
<li><b>Deformers</b> bend shapes: Symmetry, Mirror, Twist, Bulge, Wave, Shear, Depth, Ripple, Water ripples (beats drop stones onto the shape), Webcam, plus Noise (Jitter, Disorder, Randomize, Turbulence, Flow field).</li>
<li><b>Color</b>: Palette (without one, shapes draw in grayscale; click its ramp to add a colour, click a stop to pick, drag it off to remove, the dot below turns on slow hue Auto; the box under each stop is that colour's opacity: type a % or drag it up/down; Opacity makes the whole result see-through), Hue shift, Color correct.</li>
<li><b>Post FX</b> work on images: Bloom, Blur, Motion blur, Lens, Kaleido, Trails, Fracture, Liquid glass, Glitch, Strobe, Melt, Tunnel, Shader, Corner pin, Color adjust and LUT (load a .cube file).</li>
<li><b>AI</b>: AI Model, Prompt, Prompt list, ControlNet and AI Render restyle any picture with a local diffusion model (see AI rendering).</li>
<li><b>Controls</b> make numbers: Value, LFO, Map range, Smooth, Math, Amplify, Random. <b>Audio analysis</b>: Audio band, Beat, Audio EQ.</li>
<li><b>Composite</b>: Background, Blend, Merge, Mask, Feedback, Image transform, Layer and <b>Output</b>.</li>
<li><b>Custom</b> (at the bottom): groups you saved with <b>Save as custom node</b>.</li></ul>
<h3 id="h-audio">Audio</h3>
<p>One sound source feeds the whole project: a file, the microphone or system audio (pick it in the Audio node or from the transport). Every Audio node hears it and gives an <span style="color:${PORT_COLORS.audio}">audio</span> wire plus numbers: level, bass, mids, high and beat. Put an <b>Audio EQ</b> in a wire to change what one emitter hears. Visual nodes have their own audio response (intensity, bass punch, release, dynamics); <b>Amplify</b> makes anything react harder. System audio needs Chrome: share a tab or screen and tick “Share audio”.</p>
<h3 id="h-drive">Driving knobs</h3>
<p>Drag a <span style="color:${PORT_COLORS.number}">number</span> output (bass, beat, an LFO, the clock, your mouse, MIDI, computer load…) onto a node and pick the knob it should move: 0 keeps the knob's setting, 1 pushes it to the maximum. Wiring a number into an emitter's <b>drive</b> replaces the music for that emitter. Put <b>Smooth</b> in between for softer motion, <b>Map range</b> to limit how far it goes.</p>
<p>Knobs: drag around the knob (Shift for fine), double-click to type a value. The small dot in the centre switches a knob to <b>Auto</b>: it drifts by itself around its value.</p>
<h3 id="h-layers">Layers</h3>
<p>Each graph is one layer. <b>+ Layer</b> adds an empty one: the first waveform, emitter or Cloner you add brings its own Audio and Output, already wired. The <b>Layers</b> section at the top of the library adds ready-made setups: <b>Spiral Waveform</b> (the starting graph), <b>Cloner</b> (cubes, Sound effector and a Palette coloured by the sound) and <b>Particles</b> (the Waterfall stream and its fluid layer). A setup fills the current layer when it is empty, otherwise it adds new layers. Layers stack in the preview using each layer's opacity and blend mode (select empty graph space to see the layer settings). Use the tabs above the graph to switch layers and the checkbox to show or hide one. A <b>Layer</b> node brings another layer into this graph, so one layer can be refracted, masked or blended by another.</p>
<h3 id="h-3d">3D &amp; models</h3>
<p><b>One scene, one camera.</b> Open <b>Scene settings</b> for the shared 3D camera and square or circular Ground with a colour picker. <b>Global lighting</b> groups Shadows, screen-space Ambient occlusion, Depth haze and HDR/EXR environment lighting. AO darkens creases and contacts; haze fades distant 3D surfaces toward its colour. Flat overlays stay unchanged. AO and haze are off by default, with no extra GPU passes. Depth of field defaults to <b>0</b>; gravity comes only from attached <b>Gravity</b> nodes. Camera movement includes Static, Orbit, Pendulum, Dolly and Spiral. Press <b>F</b> to frame all visible 3D content, <b>Tab</b> for node search and <b>⌘F / Ctrl+F</b> for fullscreen. New visual nodes connect to Merge automatically; manually edited routing stays yours. 3D objects share depth, while 2D visuals remain composited overlays. Scene settings has its own <b>?</b> for explanations.</p>
<ul><li><b>3D Object</b> picks a shape; <b>Render</b> chooses Normal (lit solid), Waveform (lines), Polygons (faces; Gap separates them, Edges outlines them) or Point cloud (3D model). All four use the same scale and world pose. <b>Transforms</b> on Objects and Cloners has separate Move, Rotate and Scale XYZ rows, Size and Uniform scale. Choose <b>Gizmo: Move / Rotate / Scale</b> to edit the object directly in the preview; each drag is one undo step. With the gizmo off, drag orbits the shared camera, right-drag pans, scroll zooms and double-click resets.</li>
<li><b>Sound effector</b> owns the sound controls. Standalone objects stay still unless one is connected; new Cloners include one automatically. A single <b>Response</b> section controls Intensity, Attack, Release, Bass reaction, Beat burst, Dynamics, Spectrum tilt and Sound impulse, without duplicate gain or bass knobs. Its <b>Transforms</b> section has Move XYZ, Rotate XYZ, Scale XYZ, Uniform scale and Grow from base. <b>Spectrum distribution</b> assigns frequency bands across clones by Order, Distance, X, Y, Z or Random; Spread and Delay vary how they respond.</li>
<li><b>Palette mapping</b>: the Cloner chooses how colours are distributed across its instances. Normal-rendered Objects offer <b>UV</b>, <b>Front</b> or <b>Box</b> projection, with axis, tiling, offset and rotation. Imported models must choose <b>Materials: Palette</b> to use it. Waveform and Polygon colours can react to sound through the connected Sound effector; Point clouds retain their Look colour options.</li>
<li><b>3D model</b> loads <b>OBJ, FBX, USD (.usda, .usdc, .usdz), GLB or glTF</b> (glTF must be a single file: export .glb or embed buffers; USD must be flattened, since referenced files are not loaded). Polygons of any size are triangulated. Still models keep up to 500,000 triangles in 3D Object (Normal and Point cloud render them on the GPU; Waveform and Polygons simplify to Max faces) and 1,000,000 in Mapping; animated models are thinned to 40,000 faces, since they are re-posed every frame. Animated models play automatically: skinned characters (e.g. Mixamo, downloaded as FBX “With Skin”), node and morph animation. <b>Animation speed</b> sets the tempo (0 freezes), <b>Clip</b> picks one of several takes. The status line after loading says whether the file contains animation.</li>
<li><b>Textured PBR models</b>: set <b>Render: Normal → Materials: Imported PBR</b> to keep GLB/glTF or USD base colour, metallic/roughness, normals, occlusion, emission and transparency. Materials and UVs follow animation and Cloners; Lights and Camera still work. Embed PNG/JPEG/WebP/AVIF textures in GLB/glTF; for USD, export <b>UsdPreviewSurface</b> materials with <b>primvars:st</b> and package images in <b>USDZ</b>. If imported materials are unreadable or unsupported (for example, specular/glossiness), the mesh still loads with <b>Palette</b> shading. Textures are mipmapped and capped at 4096 px. Waveform, Polygons and Point cloud keep their existing colours.</li>
<li><b>Cloner</b> repeats up to three wired objects; add <b>Effectors</b> (Sound, Field, Random, Links) and <b>Look</b> nodes (Material, Light) after it. <b>Collider body</b> provides a passive surface for particles and fluid only. It never causes object or instance collisions. <b>Rigid body</b> enables those collisions, sound impulses and other connected Forces. Attach a <b>Gravity</b> node to make Cloners or 3D Objects fall toward the ground, even with Rigid body off. Positive gravity pulls downward; negative values pull upward. There is no Scene gravity setting. <b>Attract → target</b> accepts a 3D Object or Cloner; the force pulls toward its world position, including moving rigid targets. An unwired Attract pulls toward the origin; negative strength repels.</li>
<li>WebGPU particles have a <b>Dimensions: 2D / 3D</b> control. <b>2D</b> uses the original flat simulation and view controls; wired objects emit from their rendered silhouette, and particles ignore the scene camera, ground and 3D colliders. <b>3D</b> uses the shared world. Wire a 3D Object or Cloner into <b>emit</b> to emit from its mesh, or use a flat source. <b>Transforms</b> provides Move, Rotate and Scale XYZ controls and an adaptive preview gizmo for the 3D cloud, including while paused. Under <b>Emission</b>, turn on <b>Surface flow</b> to move over the mesh without lifting off, or set <b>Launch speed</b> to 0 and choose what releases particles. <b>Scene settings → Ground</b> catches falling 3D particles, fluid and rigid bodies; choose Square or Circle, adjust its height and size or switch it off. New ground is black. Hidden ground still collides. Set <b>Look → Trails</b> to 0 to draw particles without trails. The shared Scene camera orbits the whole cloud.</li></ul>
<p>Open Tutorials for <b>3D Cloner &amp; rigid bodies</b>, including Scene settings and attached Gravity nodes, or <b>Particles: Waterfall</b>, which builds the saved Waterfall look from particles, colour and a fluid layer.</p>
<h3 id="h-sims">Simulations</h3>
<p>WebGPU emitters (Particles, Fluid, Smoke) run on the graphics card and need a WebGPU browser (current Chrome or Edge). Add <b>Forces</b> after them to shape the motion; each force shows only the knobs the simulation uses. Emit from a shape, image, video, text or 3D Object via the <b>emit</b> input. If the preview stays empty, check the node message: the browser may not offer WebGPU.</p>
<p>Every Force, including Spin and Turbulence, has <b>Intensity</b>: 0% bypasses it, 100% preserves its normal strength, and up to 1000% amplifies it. Strength ranges extend ten times further without changing saved defaults. Body drag remains a valid damping fraction even when amplified; Noise scale and animation Speed are independent of Intensity.</p>
<h3 id="h-fx">Post FX</h3>
<ul><li><b>Bloom</b> glow, <b>Blur</b> (directional, radial, focal), <b>Lens</b> (chromatic aberration, vignette, grain, scanlines), <b>Kaleido</b>, <b>Trails</b> (echoes with zoom feedback).</li>
<li><b>Motion blur</b> smears movement: <b>Shutter</b> averages the last frames, <b>Smear</b> leaves a fading tail behind a sharp picture, <b>Directional</b>, <b>Zoom</b> and <b>Spin</b> streak it. The sound can lengthen the blur.</li>
<li><b>Fracture</b> shatters the picture along cracks that burst open on bass and beats (Flow or Shatter).</li>
<li><b>Liquid glass</b> floats blobs of glass over the picture that merge like liquid. Each blob refracts and flips what is behind it, with rainbow fringes (<b>Chromatic</b>), a bright <b>Rim</b> and a <b>Highlight</b>. <b>Blobs</b>, <b>Size</b>, <b>Merge</b> and <b>Spread</b> shape the liquid; <b>Refraction</b> and <b>Edge bend</b> set how strongly it bends; <b>Frost</b> blurs inside; <b>Tint</b> colours the glass; <b>Dim outside</b> darkens everything that is not under glass. The <b>Sound</b> section sets how much bass swells the blobs and beats make them wobble; <b>Seed</b> picks another arrangement.</li>
<li><b>Corner pin</b> fits the picture to a wall (drag its corners on the preview).</li></ul>
<p>Any FX can feed any other. Wiring a node into a fresh FX whose output is not connected yet slots that FX in before the Output for you.</p>
<p><b>Melt</b> makes bright parts drip down like wax when the music hits, and heals when it calms. <b>Tunnel</b> zooms endlessly into copies of the picture, pushed by the bass and kicked by beats. <b>Shader</b> runs your own GLSL (Shadertoy-style <code>mainImage</code>): pick an example, edit the code and press ⌘/Ctrl+Enter; lines like <code>uniform float warp; // @knob 0..2 =0.5</code> become knobs.</p>
<p>Order matters: FX later in the chain work on everything before them, so put Liquid glass after Bloom to refract the glow, or before it to make the glass itself glow.</p>
<h3 id="h-ai">AI rendering</h3>
<p>The AI nodes restyle your visuals in real time with a diffusion model that runs on your own computer through a small bridge program (nothing is uploaded).</p>
<ol><li>Install and start the bridge once: the AI Render node's inspector shows the exact Terminal command to paste (it installs into <code>~/audiograph-ai</code> and listens on <code>ws://127.0.0.1:7861</code>).</li>
<li>Wire <b>AI Model</b> → AI Render's model, <b>Prompt</b> → its prompt, and your picture (e.g. after Palette or Bloom) → its image; AI Render → Output. Optional: <b>ControlNet</b> (Depth or Edges) keeps the composition.</li>
<li>Good settings: Steps 4 with Strength 0.5–0.7; SDXL-Turbo for detail; a fixed Seed plus <b>Smooth</b> for steady video; concrete prompts (“stained glass cathedral window, glowing, intricate”). Bright, solid input works better than thin lines.</li>
<li><b>Style</b> (on Prompt and Prompt list) adds a look to any prompt: Oil painting, Watercolour, Ink, Anime, Photo, Cyberpunk, Vaporwave, Stained glass, Psychedelic, Low poly, Pixel art, Charcoal, Claymation.</li>
<li><b>Prompt list</b> holds one prompt per line and moves to the next every few beats or seconds (Loop, Ping-pong or Random), morphing over <b>Morph</b> seconds, so a set tells a story. Its Index output can drive other knobs.</li>
<li>On AI Render, <b>New seed</b> (Every beat / Every 4 beats) re-rolls details in time with the music; <b>Dream</b> feeds the last AI picture back in, zoomed by <b>Dream zoom</b> and turned by <b>Dream spin</b>, for endless evolving “dream zoom” imagery.</li></ol>
<p>The first frame takes a while as the model loads; after that it streams a few frames a second on a modern GPU or Apple Silicon.</p>
<h3 id="h-mapping">Mapping</h3>
<p>Projection mapping onto walls and objects. Turn Mapping on, then use <b>+ Surface</b> to add a layout (single screen, cube, triptych, corridor, curved wall…) or <b>+ 3D object</b> to load a model or add a primitive (its <b>Animate</b> section ripples, outlines, builds or shatters the picture on the mesh with the music, without moving it off the object; each effect's <b>Map</b> picks where it shows: everywhere, by depth, by sound (bass low, highs high), in UV bands, on random parts of the model, random faces or drifting noise, with <b>Re-pick</b> locking new parts to every 1–8 beats; <b>Fade</b> eases it in and out and softens its changes; <b>Intensity</b> sets its strength; <b>Morph</b> warps the picture like liquid across the surface; <b>Echo</b> delays the picture across the object so changes roll over it; <b>Flow</b> moves, turns and scales the picture; <b>Element</b> breaks Explode, Build and Flicker into polygons, edges or vertices; <b>Autopilot</b> picks a new random mix every few beats; <b>Post FX</b> adds brightness, contrast, kaleidoscope, trails and feedback (in screen or surface space), all kept inside the mesh outline; the panel's <b>?</b> shows explanations), then drag their corners on the preview to fit what the projector hits. <b>Snap</b> makes dragged points stick to other surfaces' points. Each surface can show a crop of the picture or its own layer, with feathered edges. The test card helps line things up. <b>Detach</b> opens the mapped output in its own window for the projector; double-click it there for fullscreen. The mapping is saved with the project. Projection knobs (Crop, Tiling, Box fade, Box transform) have <b>Auto</b> too: click the dot in the middle and the knob drifts around its value.</p><p><b>+ 3D object</b> uses a Cube, Sphere, Cylinder or Two walls, or loads OBJ / FBX / USD (usda, usdc, usdz) / GLB / self-contained glTF at full detail (up to 1,000,000 triangles). Its settings are grouped: <b>Scene</b> (surfaces and layers), <b>Surface</b> (content: UV, Front projection or Box with fade, tiling and box transform; <b>Transform</b> moves, rotates and scales the object (Scale X / Y / Z or Uniform); a <b>Gizmo</b> (W move · E rotate · R scale · Q off) does the same, or moves, turns and stretches the projection box, by dragging coloured handles in the view; <b>Lattice</b> bends it to match the real object; <b>Shading</b> adds ambient occlusion (Strength, Radius) that darkens creases and corners; <b>Animation</b> plays an animated model), <b>Camera</b> and <b>Projection</b>. Orbit, Tilt, Distance, Roll, lens-shift Pan and full-frame Focal length align the virtual projector (36 mm sensor width). Drag to orbit, Shift/right-drag to pan; wheel changes focal length, Shift-wheel distance. Wireframe and test card help alignment. Models stay in memory: reload the named file after reopening; a cube is shown until then. Models use metres (FBX centimetres and USD stage units / up axis are converted; OBJ has no unit metadata); Object scale converts other units; Object up aligns native Z-up OBJ files.</p><p><b>Import camera…</b> accepts binary/ASCII FBX, text USDA and glTF/GLB perspective cameras, including parent transforms. Export binary USD as USDA. The first camera/clip is sampled at up to 30 fps (2000 samples maximum), saved with the project, and can Play/Hold, scrub, change Speed or sync to transport. FBX centimetres and USD stage units/up-axis convert to metres/Y-up; export model and camera in the same scene coordinates. Bake constraints, pivots and inverse USD operations before export.</p>
<h3 id="h-auto">Autopilot</h3>
<p>Turn Autopilot on and it follows the music like the original's Automation: at each section (breakdown, groove, build-up, drop), or every few seconds, it slowly crossfades to a new variation. <b>Changes</b>: Colours or Mood restyle your own layers; Everything runs its own stack of 1–3 layers that share a palette. Describing a look (“slow dreamy blue and gold spirals”, “liquid glass metaballs over neon”) is optional and steers it; <b>Prompt match</b> sets how closely. Empty, it is art-directed by <b>scenes</b> (Halo, Orbit, Mandala, Liquid, Helix lab, Prism…): a base and a lighter accent with matching post FX and a colour harmony, held through a section and varied gently, with smooth, capped motion. New looks fade in over the old ones one layer at a time, so the picture never freezes. Turn <b>Write</b> on and it writes its own descriptions. <b>Switch on</b>: Song (sections, or every few seconds), or Bass, Beat, Highs or Loudness, switching on each hit (a jump above the recent level; bigger <b>Level</b> = only bigger hits), at most once per <b>Gap</b> seconds. Next changes now; Hold keeps the current look. <b>Template Morph</b> blends smoothly between your templates instead.</p>
<h3 id="h-files">Saving &amp; output</h3>
<ul><li><b>Save → Save scene</b> (⌘S) writes an <b>.ag</b> file wherever you choose and keeps a copy in this browser. Loaded images, videos and models are kept too: in this browser automatically, and inside the .ag file so it opens complete anywhere. <b>Save as template</b> (⇧⌘S) adds the scene to <b>Templates → User templates</b> (kept in this browser). <b>Open</b> (⌘O) or drop an .ag file to load it. <b>Reset</b> starts over from the starting scene (Undo brings your scene back). Media files (songs, videos, models) are not stored: reload them in their nodes.</li>
<li>Record (●) captures the preview live with its audio; <b>Export</b> (↓) renders the song frame by frame to an MP4 at up to 4K / 60 fps, with no dropped frames. The camera button saves a PNG. The layer <b>Resolution</b> sets the render size.</li>
<li><b>MIDI</b>: click it, click a knob, switch or action, then move a control on your controller to map it. Alt-click unmaps; Esc leaves. <b>Share</b> copies a link that holds the whole scene.</li>
<li><b>Output</b> → second display: Detach opens the picture in its own window for a projector or screen.</li>
<li>Older projects open automatically and are updated to the current nodes.</li></ul>
<h3 id="h-keys">Keys</h3>
<ul><li><kbd>Space</kbd> pause visuals · <kbd>F</kbd> frame scene · <kbd>Tab</kbd> node search · <kbd>⌘F / Ctrl+F</kbd> fullscreen · <kbd>Shift+A</kbd> add node · <kbd>Delete</kbd> remove node</li>
<li><kbd>B</kbd> bypass selected · <kbd>V</kbd> preview selected · <kbd>Esc</kbd> leave preview or close dialogs</li>
<li><kbd>⌘Z</kbd> undo · <kbd>⇧⌘Z</kbd> redo · <kbd>⌘S</kbd> save · <kbd>⇧⌘S</kbd> save as template · <kbd>⌘O</kbd> open</li>
<li>Drag on empty graph space to select several nodes (<kbd>Shift</kbd> adds, <kbd>⌘A</kbd> selects all) · <kbd>⌘C</kbd> / <kbd>⌘X</kbd> / <kbd>⌘V</kbd> copy, cut, paste · Alt-drag, middle-drag or two fingers pan</li>
<li>Knobs: drag (<kbd>Shift</kbd> for fine), double-click to type.</li>
<li>With several nodes selected, <b>Save as custom node</b> keeps the group in the <b>Custom</b> library (at the bottom); click it to add the whole group again.</li></ul>
<h3 id="h-trouble">Troubleshooting</h3>
<ul><li><b>Nothing moves with the music</b>: check the source in the transport; browsers need one click on the page before they play sound.</li>
<li><b>A node is red</b>: it is missing an input; select it to read the message.</li>
<li><b>A model doesn't animate</b>: the file may hold only the mesh. Re-export with the animation (Mixamo: FBX, “With Skin”; Blender: GLB with Animation ticked). Check that Animation speed is not 0.</li>
<li><b>Simulations stay black</b>: WebGPU is not available in this browser; use a current Chrome or Edge.</li>
<li><b>AI says “Not running yet”</b>: start the bridge (command shown in the AI Render inspector) and keep its Terminal open.</li>
<li><b>It runs slowly</b>: lower the layer Resolution, use fewer clones or particles, or bypass heavy FX (B) to find the culprit.</li></ul>`;
$('helpButton').onclick=()=>$('help').showModal();
$('graphTips').onclick=()=>{const on=$('graphHint').classList.toggle('show');$('graphTips').setAttribute('aria-pressed',String(on));};$('closeHelp').onclick=()=>$('help').close();
const viewport=$('graphViewport');
viewport.ondragover=e=>{e.preventDefault();e.dataTransfer.dropEffect='copy';const n0=libDrag||e.dataTransfer.types.includes('application/audiograph-node')?nodeAt(e.clientX,e.clientY):null,on=n0&&(!libDrag||canReplace(libDrag,n0.dataset.id))?n0:null;dropOnto(on);dropMark(!on&&libDrag&&isChain(libDrag)?wireAt(e.clientX,e.clientY,fitsType(libDrag)):null);};
viewport.ondragleave=e=>{if(!viewport.contains(e.relatedTarget)){dropMark(null);dropOnto(null);}};
viewport.addEventListener('pointermove',e=>{pointer.x=e.clientX;pointer.y=e.clientY;pointer.inGraph=true;});
viewport.addEventListener('pointerleave',()=>{pointer.inGraph=false;});
viewport.ondrop=e=>{e.preventDefault();let d;try{d=JSON.parse(e.dataTransfer.getData('application/audiograph-node'));}catch{return;}if(!Object.hasOwn(TYPES,d?.type))return;const r=viewport.getBoundingClientRect(),z=uiZ(),gx=((e.clientX-r.left)/z-view.x)/view.zoom,gy=((e.clientY-r.top)/z-view.y)/view.zoom;
  dropMark(null);dropOnto(null);const on=nodeAt(e.clientX,e.clientY);if(on&&canReplace(d.type,on.dataset.id)){replaceNode(d.type,d.props,on.dataset.id);return;}
  const w=Object.hasOwn(TYPES,d.type)&&isChain(d.type)?wireAt(e.clientX,e.clientY,fitsType(d.type)):null;if(w){placeNode({type:d.type,label:TYPES[d.type].label,props:d.props||{}},gx,gy,{...w.dataset});return;}
  addNode(d.type,gx-84,gy-20,d.props||{});};
// Drag on empty graph space draws a selection box (Shift adds to the selection); middle-drag or Alt-drag pans.
viewport.onpointerdown=event=>{
  if(event.target.closest('.node')||event.target.closest('.wire')||event.button>1)return;
  viewport.focus();if(pending){pending=null;renderGraph();}
  if(event.button===0&&!event.altKey){event.preventDefault();window.getSelection()?.removeAllRanges();marquee(event);return;}
  event.preventDefault();
  const start={x:event.clientX,y:event.clientY,vx:view.x,vy:view.y};viewport.setPointerCapture(event.pointerId);viewport.classList.add('panning');
  const z=uiZ(),move=e=>{view.x=start.vx+(e.clientX-start.x)/z;view.y=start.vy+(e.clientY-start.y)/z;applyView();};
  const end=()=>{viewport.classList.remove('panning');viewport.removeEventListener('pointermove',move);viewport.removeEventListener('pointerup',end);viewport.removeEventListener('pointercancel',end);};
  viewport.addEventListener('pointermove',move);viewport.addEventListener('pointerup',end);viewport.addEventListener('pointercancel',end);
};
function marquee(event){
  const r=viewport.getBoundingClientRect(),z=uiZ(),loc=e=>[(e.clientX-r.left)/z,(e.clientY-r.top)/z],[x0,y0]=loc(event),keep=event.shiftKey?selIds():[];
  const box=el('div','marquee');viewport.append(box);viewport.setPointerCapture(event.pointerId);let moved=false;
  const hits=(x1,y1)=>{const a=(Math.min(x0,x1)-view.x)/view.zoom,b=(Math.min(y0,y1)-view.y)/view.zoom,c=(Math.max(x0,x1)-view.x)/view.zoom,d=(Math.max(y0,y1)-view.y)/view.zoom;
    return [...$('nodes').querySelectorAll('.node')].filter(nb=>{const x=nb.offsetLeft,y=nb.offsetTop;return x<c&&x+nb.offsetWidth>a&&y<d&&y+nb.offsetHeight>b;}).map(nb=>nb.dataset.id);};
  const move=e=>{const [x1,y1]=loc(e);if(!moved&&Math.hypot(x1-x0,y1-y0)<4)return;moved=true;
    Object.assign(box.style,{left:Math.min(x0,x1)+'px',top:Math.min(y0,y1)+'px',width:Math.abs(x1-x0)+'px',height:Math.abs(y1-y0)+'px'});
    const ids=new Set([...keep,...hits(x1,y1)]);document.querySelectorAll('#nodes .node').forEach(x=>x.classList.toggle('selected',ids.has(x.dataset.id)));};
  const end=e=>{box.remove();viewport.removeEventListener('pointermove',move);viewport.removeEventListener('pointerup',end);viewport.removeEventListener('pointercancel',end);
    const [x1,y1]=loc(e);setSelection(moved?[...keep,...hits(x1,y1)]:keep);};
  viewport.addEventListener('pointermove',move);viewport.addEventListener('pointerup',end);viewport.addEventListener('pointercancel',end);
}
function zoom(factor,cx=viewport.clientWidth/2,cy=viewport.clientHeight/2){const next=Math.max(Math.min(.08,view.zoom),Math.min(1.8,view.zoom*factor)),ratio=next/view.zoom;view.x=cx-(cx-view.x)*ratio;view.y=cy-(cy-view.y)*ratio;view.zoom=next;applyView();}
// Trackpads (pixel deltas, no 120-step notches) pan with two fingers in any direction; pinch or ⌘-scroll zooms.
// A notched mouse wheel zooms, Shift + wheel pans sideways.
const isTrackpad=e=>e.deltaMode===0&&(e.deltaX!==0||!(e.wheelDeltaY&&e.wheelDeltaY%120===0));
viewport.addEventListener('wheel',e=>{e.preventDefault();const r=viewport.getBoundingClientRect();if(e.ctrlKey||e.metaKey||!isTrackpad(e)&&!e.shiftKey)zoom(e.ctrlKey?Math.exp(-e.deltaY*.01):e.deltaY<0?1.08:1/1.08,(e.clientX-r.left)/uiZ(),(e.clientY-r.top)/uiZ());else{view.x-=e.deltaX/uiZ();view.y-=e.deltaY/uiZ();applyView();}},{passive:false});
$('zoomIn').onclick=()=>zoom(1.15);$('zoomOut').onclick=()=>zoom(1/1.15);$('fit').onclick=fitButton;
$('previewExit').onclick=()=>{if(previewId)setPreview(previewId);};
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&sceneInspector&&e.target.closest('#properties,#sceneSettings')&&!$('help').open){
    e.preventDefault();closeSceneInspector();return;
  }
  if((e.metaKey||e.ctrlKey)&&!e.altKey&&/^[so]$/i.test(e.key)){e.preventDefault();if(e.key.toLowerCase()==='s')(e.shiftKey?saveTemplate:saveScene)();else $('import').click();return;}
  if((e.metaKey||e.ctrlKey)&&!e.altKey&&e.key.toLowerCase()==='f'){e.preventDefault();if(!e.repeat)toggleFullscreen();return;}
  if(e.target.closest('input,textarea,select,[contenteditable]')||$('help').open)return;
  const k=e.key.toLowerCase();
  if(/^[1-9]$/.test(e.key)&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&state.mapping?.on&&launchCue(+e.key-1)){e.preventDefault();return;}
  if(mapKey(e))return;
  if(e.key==='Tab'&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!e.shiftKey){e.preventDefault();if(!e.repeat)openSearch();}
  else if(k==='a'&&e.shiftKey&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&(pointer.inGraph||e.target.closest?.('#graphViewport'))){e.preventDefault();openSearch();}
  else if((e.metaKey||e.ctrlKey)&&k==='z'){e.preventDefault();e.shiftKey?redo():undo();}
  else if((e.metaKey||e.ctrlKey)&&k==='y'){e.preventDefault();redo();}
  else if((e.metaKey||e.ctrlKey)&&k==='d'){e.preventDefault();duplicateSelected();}
  else if((e.metaKey||e.ctrlKey)&&(k==='c'||k==='x')&&!window.getSelection()?.toString()){if(copySel()){e.preventDefault();if(k==='x')removeSelected();}}
  else if((e.metaKey||e.ctrlKey)&&k==='v'&&clip){e.preventDefault();if(pointer.inGraph){const r=viewport.getBoundingClientRect(),z=uiZ();pasteNodes(clip,((pointer.x-r.left)/z-view.x)/view.zoom,((pointer.y-r.top)/z-view.y)/view.zoom);}else pasteNodes(clip);}
  else if((e.metaKey||e.ctrlKey)&&k==='a'&&(pointer.inGraph||e.target.closest?.('#graphViewport'))){e.preventDefault();setSelection(graph().nodes.map(n=>n.id));}
  else if(e.key==='Delete'||e.key==='Backspace'){if(selected||multi.size){e.preventDefault();removeSelected();}}
  else if(e.key==='Escape'){closeMenu();if(pending){pending=null;renderGraph();message('Connection cancelled');}else if(previewId)setPreview(previewId);}
  else if(k==='b'&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&selIds().length){e.preventDefault();toggleBypass(selIds());}
  else if(k==='v'&&!e.metaKey&&!e.ctrlKey&&!e.altKey){const n=graph().nodes.find(m=>m.id===selected);if(previewId&&(!n||n.id===previewId))setPreview(previewId);else if(canPreview(n))setPreview(n.id);}
  else if(e.key===' '&&!e.target.closest('button')){e.preventDefault();$('play').click();}
  else if(e.key==='Home'&&audio.buffer&&!audio.live){e.preventDefault();const on=!!audio.source;stopAudio();if(on)play().catch(()=>{});message('Back to the start');}
  else if(k==='f'&&!e.metaKey&&!e.ctrlKey&&!e.altKey){e.preventDefault();if(!e.repeat)frameScene();}
});
window.addEventListener('resize',()=>requestAnimationFrame(renderWires));
window.addEventListener('pagehide',event=>{
  apCancelSelection();
  pageHidden=true;for(const engine of engines.values())engine.dispose();engines.clear();stopAudio();stopLive();
  if(audio.context){const c=audio.context;if(event.persisted)c.suspend().catch(()=>{});else{audio.context=null;c.close().catch(()=>{});}}
});
window.addEventListener('pageshow',()=>{pageHidden=false;lastTime=0;renderUI();if(paused)draw(elapsed);});
setInterval(()=>{
  // Live readout for the selected control node.
  const ls=document.querySelector('#properties .lights-status');if(ls)ls.textContent=lights.info();
  const v=document.querySelector('.live-value');if(!v)return;const n=findNode(v.dataset.node);if(!n)return;
  if(DATA_INPUTS.has(n.type)){
    const o=lastOuts.get(n.id);v.replaceChildren();
    if(!o){v.textContent='Not running yet';return;}
    for(const k of Object.keys(TYPES[n.type].outputs)){
      if(Array.isArray(o[k])){const row=el('div','meter swatches');row.append(el('span','',k));for(const c of o[k]){const sw=el('i');sw.style.background=c;row.append(sw);}v.append(row);continue;}
      const row=el('div','meter'),bar=el('i');bar.style.width=(Math.max(0,Math.min(1,o[k]??0))*100).toFixed(1)+'%';row.append(el('span','',k),el('b'),el('em','',(o[k]??0).toFixed(2)));row.children[1].append(bar);v.append(row);}
    const st=document.querySelector('#properties .data-status');if(st&&n.type==='computer')st.textContent=sensors.computerStatus(n.props);
    if(st&&n.type==='liveData')st.textContent=liveStatus(n.props);
    if(st&&n.type==='midi'){const m=sensors.midiInfo();st.textContent=m.error||(m.connected?(m.devices.length?'Connected: '+m.devices.join(', '):'Connected, but no MIDI devices are plugged in.'):'Not connected.');}
    return;
  }
  const out=lastValues.get(n.id);v.textContent=out!==undefined?`Now: ${out.toFixed(3)}`:'Not connected to an Output yet';
},200);
// ---------- resizable panels ----------
// Drag a border to resize the library, properties or the preview / graph split; drag it nearly shut (or
// double-click it) to hide that panel, and double-click the slim bar to bring it back. Sizes persist.
const LAYOUT_KEY='agpro.layout',studio=document.querySelector('.studio'),stage=document.querySelector('.stage');
const PANES={library:{min:150,max:520,def:236},inspector:{min:220,max:640,def:300}};
let layout={library:236,inspector:300,preview:55,hidden:{}};
try{layout={...layout,...JSON.parse(localStorage.getItem(LAYOUT_KEY)||'{}')};layout.hidden={...(layout.hidden||{})};}catch{}
function applyLayout(save=true){
  for(const [k,c] of Object.entries(PANES)){layout[k]=Math.max(c.min,Math.min(c.max,+layout[k]||c.def));studio.style.setProperty(k==='library'?'--lib-w':'--insp-w',layout.hidden[k]?'0px':layout[k]+'px');studio.classList.toggle('no-'+k,!!layout.hidden[k]);}
  layout.preview=Math.max(12,Math.min(88,+layout.preview||55));stage.style.setProperty('--prev-flex',layout.preview);stage.classList.toggle('no-preview',!!layout.hidden.preview);
  if(save)try{localStorage.setItem(LAYOUT_KEY,JSON.stringify(layout));}catch{}
  requestAnimationFrame(renderWires);
}
function togglePane(k){layout.hidden[k]=!layout.hidden[k];applyLayout();}
for(const g of document.querySelectorAll('.gutter')){
  const k=g.dataset.resize;
  g.ondblclick=()=>togglePane(k);
  g.onpointerdown=e=>{
    if(e.button!==0)return;e.preventDefault();g.setPointerCapture(e.pointerId);g.classList.add('active');document.body.classList.add('resizing');
    const sr=studio.getBoundingClientRect(),st=stage.getBoundingClientRect();
    const move=ev=>{
      if(k==='preview'){
        const y=ev.clientY-st.top,pct=y/st.height*100;
        if(pct<8){layout.hidden.preview=true;}else{layout.hidden.preview=false;layout.preview=pct;}
      }else{
        const w=(k==='library'?ev.clientX-sr.left:sr.right-ev.clientX)/uiZ();
        if(w<PANES[k].min*.5)layout.hidden[k]=true;else{layout.hidden[k]=false;layout[k]=w;}
      }
      applyLayout(false);
    };
    const end=()=>{g.classList.remove('active');document.body.classList.remove('resizing');g.removeEventListener('pointermove',move);g.removeEventListener('pointerup',end);g.removeEventListener('pointercancel',end);applyLayout();};
    g.addEventListener('pointermove',move);g.addEventListener('pointerup',end);g.addEventListener('pointercancel',end);
  };
}
applyLayout(false);
new ResizeObserver(()=>{if(fitPending)fit();else renderWires();}).observe($('graphViewport'));
// ---------- projection mapping ----------
// Map mode swaps the library for the mapping panel and shows draggable surfaces over the preview. The handles are
// DOM (not drawn into the picture), so the Detach window only ever gets the clean mapped output.
// The 3D transform gizmo (view state, not saved): which transform it edits and which tool is active.
const mapGiz={target:'object',tool:null};
const gizOn=s=>s?.kind==='3d'&&mapGiz.tool&&(mapGiz.target!=='box'||s.projection==='box');
let mapTime=0,mapMode=false,mapSel=null,mapPt=-1,mapDrag=null,mapSnap=localStorage.getItem('agpro.mapSnap')!=='0',mapSnapAt=null;
// Snap: a dragged point (or a moved surface's nearest point) sticks to points of other surfaces and to the frame corners within 12 px. Hold Alt to drag freely.
const flatSurface=s=>s.kind!=='3d'&&s.kind!=='depth';
function snapTargets(m,skip){const t=[[0,0],[1,0],[1,1],[0,1]];for(const s of m.surfaces)if(flatSurface(s)&&s.id!==skip)t.push(...s.pts);return t;}
function snapPoint(p,targets,r){let best=12,hit=null;for(const q of targets){const d=Math.hypot((q[0]-p[0])*r.width,(q[1]-p[1])*r.height);if(d<best){best=d;hit=q;}}return hit;}
const overlay=$('mapOverlay'),SVGNS='http://www.w3.org/2000/svg';
const curMap=()=>state.mapping||{on:false,test:false,surfaces:[]};
const selSurface=()=>curMap().surfaces.find(s=>s.id===mapSel)||null;
function mapEdit(fn,label){return edit(p=>{p.mapping=p.mapping?clone(p.mapping):{on:true,test:false,surfaces:[]};fn(p.mapping);},label);}
// Workspaces: Studio (library, graph, properties), Mapping and Autopilot (their panel and the picture only).
let workspace='studio';
function setWorkspace(w){
  workspace=w;mapMode=w==='map';const auto=w==='auto';
  studio.classList.toggle('map-mode',mapMode);studio.classList.toggle('auto-mode',auto);$('mapPanel').hidden=!mapMode;$('autoPanel').hidden=!auto;overlay.toggleAttribute('hidden',!mapMode);
  for(const [id,on] of [['modeStudio',w==='studio'],['modeMap',mapMode],['modeAuto',auto]]){$(id).classList.toggle('on',on);$(id).setAttribute('aria-selected',String(on));}
  if((mapMode||auto)&&layout.hidden.library){layout.hidden.library=false;applyLayout();}
  if(mapMode){if(!mapSel)mapSel=curMap().surfaces[0]?.id||null;renderMapPanel();}
  if(auto)renderAutoPanel();
  for(const k of ['studio','map','auto'])document.body.classList.toggle('ws-'+k,w===k);
  if(w==='studio')applyLayout(false);
  renderOverlay();message(mapMode?'Mapping':auto?'Autopilot':'Studio');
}
document.body.classList.add('ws-studio');
function setMapMode(on){setWorkspace(on?'map':'studio');}
$('modeStudio').onclick=()=>setWorkspace('studio');$('modeMap').onclick=()=>setWorkspace('map');$('modeAuto').onclick=()=>setWorkspace('auto');
function newSurfaceId(m){let i=m.surfaces.length+1;while(m.surfaces.some(s=>s.id==='s'+i))i++;return 's'+i;}
// Mapping panel: collapsible categories like the Studio library — Scene, Surface, Projection, Camera.
const MAP_CATS={scene:['Scene','#c8c8cc'],surface:['Surface','#bcbcc0'],animate:['Animate','#b0b0b4'],post:['Post FX','#a6a6aa'],projection:['Projection','#9c9ca0'],camera:['Camera','#929296']};
function mapCat(root,id,title){const [label,color]=MAP_CATS[id],{root:pr,body}=ui.panel({id:'map.'+id,title:title||label,color});pr.dataset.mapCat=id;root.append(pr);return body;}
// Auto on a mapping knob: the dot in its centre makes it drift (keys from map3d.MAP_AUTO).
const MAP_AUTO_PCT=/^(crop\d|fade)$/;
const tagAuto=(k,key)=>{k.dataset.mapAuto=key;return k;};
function mapAutoOpts(s,key,upd){return {auto:!!s.auto?.includes(key),onAuto:on=>upd(t=>{const a=new Set(t.auto||[]);on?a.add(key):a.delete(key);if(a.size)t.auto=[...a];else delete t.auto;},`Auto ${on?'on':'off'}`)};}
function sub(body,label){const x=el('div','map-sub');if(label)x.append(el('div','insp-sublabel',label));body.append(x);return x;}
// + Surface / + 3D object open a short menu of layouts under the button.
function mapMenu(anchor,title,items){
  closeMenu();const menu=el('div','port-menu map-menu');menu.setAttribute('role','menu');menu.append(el('div','port-menu-title',title));
  for(const it of items){const b=el('button','',it.label);b.type='button';b.dataset.property=it.property;b.dataset.value=it.label;b.disabled=!!it.disabled;
    if(it.hint)b.append(el('span','map-menu-hint',it.hint));b.onclick=()=>{closeMenu();it.run();};menu.append(b);}
  document.body.append(menu);
  const z=uiZ(),a=anchor.getBoundingClientRect(),r=menu.getBoundingClientRect();
  menu.style.left=Math.max(8,Math.min(a.left,innerWidth-r.width-8))/z+'px';
  menu.style.top=(a.bottom+r.height+8<innerHeight?a.bottom+4:Math.max(8,a.top-r.height-4))/z+'px';
  menu.querySelector('button:not(:disabled)')?.focus();
}
// A layout adds its surfaces next to the ones already there.
function addMapLayout(k){
  mapEdit(x=>{const add=mapping.PRESETS[k]().slice(0,mapping.MAX_SURFACES-x.surfaces.length);
    for(const t of add){t.id=newSurfaceId(x);x.surfaces.push(t);}x.on=true;if(add.length)mapSel=add[0].id;mapPt=-1;},'Added layout: '+k);
}
function addMap3d(props){mapEdit(x=>{const id=newSurfaceId(x);x.surfaces.push(Object.assign(map3d.surface3d(id,props.name),props.primitive?{primitive:props.primitive}:{}));x.on=true;mapSel=id;mapPt=-1;},'Added 3D object: '+props.name);}
function focusDepthSurface(){localStorage.setItem('agpro.panel.map.scene','0');localStorage.setItem('agpro.panel.map.surface','1');}
function addMapDepth(){
  focusDepthSurface();
  mapEdit(x=>{if(x.surfaces.length>=mapping.MAX_SURFACES)throw Error('Surface limit reached');const id=newSurfaceId(x);x.surfaces.push(mapping.depthSurface(id));x.on=true;mapSel=id;mapPt=-1;},'Added live depth surface');
}
function loadMapModel(){
  const f=el('input');f.type='file';f.accept='.obj,.fbx,.usd,.usda,.usdc,.usdz,.glb,.gltf';
  f.onchange=async()=>{const file=f.files[0];if(!file)return;try{const md=await map3d.loadModel(file),asset=await putAsset(file).catch(()=>'');
    mapEdit(x=>{const id=newSurfaceId(x),t=map3d.surface3d(id,file.name.replace(/\.[^.]+$/,'').slice(0,40)||'Model');
      Object.assign(t,{model:md.model,modelKey:md.modelKey,asset,scale:1,upAxis:'Y'});t.camera.target=md.target;t.camera.distance=md.distance;x.surfaces.push(t);x.on=true;mapSel=id;mapPt=-1;},'Loaded mapping model');
  }catch(e){message(e.message,true);}};f.click();
}
// One Mapping section is open at a time.
function renderMapPanel(){const root=$('mapPanel');if(!root||!mapMode)return;renderMapSections(root);ui.accordion(root);mapTips(root);}
// Mapping help text stays hidden behind a ? (shared with the inspector's tips setting).
function mapTips(root){root.querySelectorAll('.insp-note').forEach(t=>t.classList.add('tip'));root.classList.toggle('tips-on',tipsOn);
  const row=el('div','map-tips-row'),b=el('button','tips-btn','?');b.type='button';b.title='Show tips';b.setAttribute('aria-label','Show tips');b.setAttribute('aria-pressed',String(tipsOn));b.dataset.property='mapTips';
  b.onclick=()=>{tipsOn=!tipsOn;try{localStorage.setItem('agpro.tips',tipsOn?'1':'0');}catch{}root.classList.toggle('tips-on',tipsOn);b.setAttribute('aria-pressed',String(tipsOn));};row.append(b);root.prepend(row);}
function renderMapSections(root){
  root.replaceChildren();
  const m=curMap(),s=selSurface();
  // Scene: mapping switches, the layers it draws from, and the surfaces.
  const scene=mapCat(root,'scene'),out=sub(scene,'Output');
  out.append(ui.field('Mapping',ui.toggle({value:m.on,labels:['On','Off'],property:'mapOn',onChange:v=>mapEdit(x=>{x.on=v;if(v&&!x.surfaces.length){x.surfaces=mapping.PRESETS['Single screen']();mapSel=x.surfaces[0].id;}},v?'Mapping on':'Mapping off')})));
  out.append(ui.field('Test card',ui.toggle({value:m.test,labels:['Show','Hide'],property:'mapTest',onChange:v=>mapEdit(x=>{x.test=v;if(v&&!x.surfaces.length){x.surfaces=mapping.PRESETS['Single screen']();mapSel=x.surfaces[0].id;}},v?'Test card on':'Test card off')})));
  {const P=m.projectors||{count:1,overlap:.15,gamma:2.2},setP=(k,v,label)=>mapEdit(x=>{x.projectors={...(x.projectors||{count:1,overlap:.15,gamma:2.2}),[k]:v};},label);
    out.append(ui.field('Projectors',ui.chips({options:[['1','1'],['2','2'],['3','3'],['4','4']],value:String(P.count),property:'mapProjectors',onChange:v=>setP('count',+v,`${v} projector${v>1?'s':''}`)})));
    if(P.count>1){const k=el('div','knob-grid');out.append(k);
      k.append(ui.knob({label:'Overlap',min:0,max:40,step:1,def:15,unit:'%',value:Math.round(P.overlap*100),property:'mapProjOverlap',onInput:v=>live(st=>{if(st.mapping?.projectors)st.mapping.projectors.overlap=v/100;}),onChange:()=>liveCommit('Projector overlap')}));
      k.append(ui.knob({label:'Blend',min:1,max:3,step:.1,def:2.2,unit:'γ',value:P.gamma,property:'mapProjGamma',onInput:v=>live(st=>{if(st.mapping?.projectors)st.mapping.projectors.gamma=v;}),onChange:()=>liveCommit('Projector blend')}));}
    out.append(el('p','insp-note tip','Projectors: with 2–4 side by side, Output opens one window per projector, each with its slice of the picture. Overlap is how much of each projector\'s width it shares with its neighbour; across it the two fade into each other so the seam disappears. Blend is the gamma of that fade: raise it if the overlap looks dark, lower it if it looks bright.'));}
  {const rm=sub(scene,'Remote'),st=el('div','fx-auto-now rem-status');rm.append(st);
    const row=el('div','map-actions'),mk=(label,prop,fn)=>{const b=el('button','mbtn',label);b.type='button';b.dataset.property=prop;b.onclick=fn;row.append(b);return b;};rm.append(row);
    const box=el('div','rem-pair');rm.append(box);
    const showPair=()=>{box.replaceChildren();const L=remote.pending;if(!L)return;const url=new URL('remote.html',location.href);url.hash='o='+L.offer;
      const q=qrcode(0,'L');q.addData(url.href);q.make();const n=q.getModuleCount(),k=4,c=Object.assign(document.createElement('canvas'),{width:n*k+16,height:n*k+16}),x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.fillStyle='#000';for(let r=0;r<n;r++)for(let j=0;j<n;j++)if(q.isDark(r,j))x.fillRect(8+j*k,8+r*k,k,k);c.className='rem-qr';box.append(c);
      const a=el('a','rem-link','Open the remote link');a.href=url.href;a.target='_blank';a.rel='noopener';box.append(a);
      const inp=el('input');inp.type='text';inp.placeholder='Paste the phone\'s code';inp.dataset.property='mapRemoteCode';
      const go=async v=>{try{await L.accept(v.trim());remoteAdd(L);remote.pending=null;box.replaceChildren();message('Phone paired');}catch(e){message('That code did not work: '+e.message,true);}};
      inp.onchange=()=>go(inp.value);box.append(ui.field('Phone\'s code',inp));
      if('BarcodeDetector' in window){const sc=el('button','mbtn','Scan with webcam');sc.type='button';sc.dataset.property='mapRemoteScan';sc.onclick=async()=>{let v;try{const stm=await camProvider();v=document.createElement('video');v.muted=true;v.playsInline=true;v.srcObject=stm;await v.play();}catch(e){message(e.message,true);return;}
        const d=new BarcodeDetector({formats:['qr_code']}),t0=performance.now();message('Hold the phone\'s code up to the webcam');
        const look=async()=>{if(remote.pending!==L)return;try{const r=await d.detect(v);const c=r.find(x=>x.rawValue.includes('~'));if(c){go(c.rawValue);releaseCameraIfUnused();return;}}catch{}if(performance.now()-t0<30000)setTimeout(look,250);else{message('No code seen',true);releaseCameraIfUnused();}};look();};const sa=el('div','map-actions');sa.append(sc);box.append(sa);}};
    mk('Connect phone','mapRemotePair',async()=>{message('Preparing a pairing code…');try{remote.pending?.close();remote.pending=await hostLink();const L=remote.pending;L.onstate=v=>{if(v==='open'){message('Phone connected');remoteSend();}else{remote.links.delete(L);message('Phone disconnected');}};showPair();}catch(e){message('Could not start pairing: '+e.message,true);}});
    mk('Open remote here','mapRemoteLocal',()=>window.open(new URL('remote.html',location.href).href,'audiograph-remote','width=420,height=760'));
    if(remote.pending)showPair();
    rm.append(el('p','insp-note tip','Remote: Connect phone shows a QR code. Scan it with the phone (same Wi-Fi) and it opens the remote, which shows a code: paste it here (Universal Clipboard works) or Scan with webcam. No server is involved; the phone talks to this browser directly. The remote has Master, Blackout, Autopilot, Next look, Tap tempo and the cues. Open remote here opens it in a window on this computer instead (for a tablet or second screen beside you).'));}
  out.append(ui.field('Snap',ui.toggle({value:mapSnap,labels:['On','Off'],property:'mapSnap',onChange:v=>{mapSnap=v;localStorage.setItem('agpro.mapSnap',v?'1':'0');message(v?'Snap on: points stick to other surfaces (hold Alt to drag freely)':'Snap off');}})));
  const lay=sub(scene,`Layers (${state.layers.filter(g=>g.visible).length}/${state.layers.length} on)`),ll=el('div','surf-list');lay.append(ll);
  state.layers.forEach((g,i)=>{
    const row=el('label','surf-row layer-row'+(g.visible?'':' off'));row.dataset.layer=g.id;
    const vis=el('input');vis.type='checkbox';vis.checked=g.visible;vis.dataset.property='mapLayerVisible';vis.setAttribute('aria-label',`Show ${g.name}`);
    vis.onchange=()=>edit(p=>{p.layers.find(l=>l.id===g.id).visible=vis.checked;},'Layer visibility');
    const used=m.surfaces.filter(x=>x.source==='all'||x.source===i+1).length;
    row.append(vis,el('span','n',`${i+1}. ${g.name}`),el('span','src',used?`${used} surface${used>1?'s':''}`:'unmapped'));ll.append(row);
  });
  const ls=sub(scene,`Surfaces (${m.surfaces.length}/${mapping.MAX_SURFACES})`),list=el('div','surf-list');
  m.surfaces.forEach((x,i)=>{
    const row=el('div','surf-row'+(x.id===mapSel?' sel':''));row.dataset.surface=x.id;
    const del=el('button','','×');del.type='button';del.title='Delete surface';del.onclick=e=>{e.stopPropagation();mapEdit(mm=>{mm.surfaces=mm.surfaces.filter(y=>y.id!==x.id);},'Deleted surface');};
    row.append(el('span','n',`${i+1}. ${x.name}`),el('span','src',(x.kind==='3d'?'3D · ':x.kind==='depth'?'Depth · ':'2D · ')+(x.source==='all'?'All':x.source==='ai'?'AI texture':'Layer '+x.source)),del);
    row.onclick=()=>{mapSel=x.id;mapPt=-1;if(x.kind==='depth')focusDepthSurface();renderMapPanel();renderOverlay();};list.append(row);
  });
  ls.append(list);
  const acts=el('div','map-actions');ls.append(acts);
  const btn=(label,title,fn,dis=false)=>{const b=el('button','mbtn',label);b.type='button';b.title=title;b.disabled=dis;b.onclick=fn;acts.append(b);return b;};
  const full=m.surfaces.length>=mapping.MAX_SURFACES;
  const add=btn('+ 2D Surface','Add flat surfaces from a layout',()=>mapMenu(add,'Add surfaces',Object.keys(mapping.PRESETS).map(k=>{const n=mapping.PRESETS[k]().length;
    return {label:k,hint:n>1?n+' surfaces':'',property:'mapLayout',disabled:m.surfaces.length+n>mapping.MAX_SURFACES,run:()=>addMapLayout(k)};})),full);add.dataset.property='mapAdd';
  const add3=btn('+ 3D Object','Add a 3D object to project onto',()=>mapMenu(add3,'Add a 3D object',[
    {label:'Load model…',hint:'OBJ · FBX · USD · glTF',property:'mapLoadModel',run:loadMapModel},
    ...map3d.PRIMITIVES.map(p=>({label:p,property:'mapPrimitive',run:()=>addMap3d({primitive:p,name:p})}))]),full);add3.dataset.property='mapAdd3d';
  const addDepth=btn('+ Live Depth','Add a live depth surface',addMapDepth,full);addDepth.dataset.property='mapAddDepth';
  if(s)btn('Duplicate','Copy the selected surface',()=>mapEdit(x=>{const id=newSurfaceId(x),c=clone(s);c.id=id;c.name=s.name+' copy';if(flatSurface(c))c.pts=c.pts.map(([a,b])=>[a+.03,b+.03]);x.surfaces.push(c);mapSel=id;},'Duplicated surface'),m.surfaces.length>=mapping.MAX_SURFACES);
  if(!s)return;
  // Surface: what the selected surface is and what it shows.
  const upd=(fn,label)=>mapEdit(x=>{const t=x.surfaces.find(y=>y.id===s.id);if(t)fn(t);},label);
  const liveSurf=fn=>{live(st=>{const t=st.mapping?.surfaces.find(y=>y.id===s.id);if(t)fn(t);});renderOverlay();};
  const ss=mapCat(root,'surface','Surface · '+s.name),info=sub(ss);
  const name=el('input');name.type='text';name.maxLength=40;name.value=s.name;name.dataset.property='surfName';name.onchange=()=>upd(t=>{t.name=name.value.trim()||t.name;},'Renamed surface');info.append(ui.field('Name',name));
  const src=el('select');src.dataset.property='surfSource';src.append(new Option('All layers','all'));state.layers.forEach((g,i)=>src.append(new Option(`Layer ${i+1} · ${g.name}`,String(i+1))));src.append(new Option('AI texture (prompt)','ai'));src.value=String(s.source);
  src.onchange=()=>upd(t=>{t.source=src.value==='all'?'all':src.value==='ai'?'ai':+src.value;if(t.source==='ai'&&!t.ai)t.ai={prompt:'glowing marble with gold veins',evolve:false};},'Surface source');info.append(ui.field('Shows',src));
  if(s.source==='ai'){const pr=el('input');pr.type='text';pr.maxLength=200;pr.value=s.ai?.prompt||'';pr.placeholder='Describe the texture';pr.dataset.property='surfAiPrompt';pr.onchange=()=>upd(t=>{t.ai={...t.ai,prompt:pr.value.trim()||'abstract light'};},'AI texture prompt');info.append(ui.field('Prompt',pr));
    info.append(ui.field('Evolve',ui.toggle({value:!!s.ai?.evolve,property:'surfAiEvolve',onChange:v=>upd(t=>{t.ai={...t.ai,evolve:v};},'AI texture evolve')})));
    const rp=el('button','mbtn','Repaint');rp.type='button';rp.dataset.property='surfAiRepaint';rp.onclick=()=>{aiTexGen++;message('Repainting the AI texture');};const ra=el('div','map-actions');ra.append(rp);info.append(ra);
    const nt=el('p','insp-note ai-tex-note','');nt.dataset.surf=s.id;info.append(nt);
    info.append(el('p','insp-note tip','The AI bridge (ai/start.command) paints this prompt as the surface\'s picture; every effect, mask and post FX still runs on top. Evolve paints a new variation on each section of the song. Without the bridge a stand-in coloured from the prompt is shown.'));}
  if(s.kind==='3d'){renderMap3d(root,ss,info,s,upd,liveSurf);return;}
  if(s.kind==='depth'){
    const k=el('div','knob-grid');k.append(ui.knob({label:'Opacity',min:0,max:100,step:1,value:Math.round(s.opacity*100),def:100,unit:'%',property:'surfOpacity',
      onInput:v=>liveSurf(t=>{t.opacity=v/100;}),onChange:()=>liveCommit('Surface opacity')}));info.append(k);
    depthFor(s.id).panel(ss,{width:WIDTH,height:HEIGHT,projectors:m.projectors?.count??1,embedded:true});return;
  }
  const grid=el('select');grid.dataset.property='surfGrid';for(const [c,r,l] of [[1,1,'Flat · 4 corners'],[2,1,'Bend sideways · 2×1'],[2,2,'Curved · 3×3 points'],[3,2,'Curved · 4×3 points'],[3,3,'Curved · 4×4 points'],[4,4,'Fine · 5×5 points']])grid.append(new Option(l,c+'x'+r));
  grid.append(new Option('Cube cap · wrap sides','cap'));
  grid.value=s.wrap==='cap'?'cap':s.cols+'x'+s.rows;if(!grid.value){grid.append(new Option(`${s.cols}×${s.rows}`,s.cols+'x'+s.rows));grid.value=s.cols+'x'+s.rows;}
  grid.onchange=()=>{const cap=grid.value==='cap',[c,r]=cap?[1,1]:grid.value.split('x').map(Number);mapPt=-1;upd(t=>{Object.assign(t,mapping.regrid(t,c,r));if(cap)t.wrap='cap';},'Surface grid');};
  const shape=sub(ss,'Shape');shape.append(ui.field('Warp',grid));
  shape.append(ui.field('Mask',ui.chips({options:[['rect','Rectangle'],['ellipse','Ellipse']],value:s.mask,property:'surfMask',onChange:v=>upd(t=>{t.mask=v;},'Surface mask')})));
  const kn=el('div','knob-grid');
  kn.append(ui.knob({label:'Opacity',min:0,max:100,step:1,value:Math.round(s.opacity*100),def:100,unit:'%',property:'surfOpacity',onInput:v=>liveSurf(t=>{t.opacity=v/100;}),onChange:()=>liveCommit('Surface opacity')}));
  kn.append(ui.knob({label:'Feather',min:0,max:50,step:1,value:Math.round(s.feather*100),def:0,unit:'%',property:'surfFeather',onInput:v=>liveSurf(t=>{t.feather=v/100;}),onChange:()=>liveCommit('Surface feather')}));
  shape.append(kn);
  const sa=el('div','map-actions');shape.append(sa);
  const sb=(label,title,fn,parent=sa)=>{const b=el('button','mbtn',label);b.type='button';b.title=title;b.onclick=fn;parent.append(b);};
  sb('Full frame','Stretch the surface over the whole output',()=>upd(t=>{t.wrap='flat';t.pts=mapping.gridPoints(t.cols,t.rows);},'Surface full frame'));
  sb('Flatten','Remove the curve, keep the four corners',()=>upd(t=>{t.pts=mapping.gridPoints(t.cols,t.rows,mapping.corners(t));},'Surface flattened'));
  sb('Flip ↔','Mirror the surface left to right',()=>upd(t=>{const w=t.cols+1;t.pts=t.pts.map((_,k)=>t.pts[Math.floor(k/w)*w+(t.cols-k%w)]);},'Surface flipped'));
  // Projection: which part of the picture lands on the quad.
  const pj=mapCat(root,'projection'),cs=sub(pj,'Crop'),ck=el('div','knob-grid');
  ['Left','Top','Right','Bottom'].forEach((l,i)=>ck.append(tagAuto(ui.knob({label:l,min:0,max:100,step:1,value:Math.round(s.crop[i]*100),def:i<2?0:100,unit:'%',property:'surfCrop'+l,...mapAutoOpts(s,'crop'+i,upd),
    onInput:v=>liveSurf(t=>{const c=[...t.crop];c[i]=v/100;if(i<2)c[i]=Math.min(c[i],c[i+2]-.02);else c[i]=Math.max(c[i],c[i-2]+.02);t.crop=c;}),onChange:()=>liveCommit('Surface crop')}),'crop'+i)));
  cs.append(ck);const ca=el('div','map-actions');cs.append(ca);
  sb('Match crop','Place the surface exactly where its crop sits in the picture (no warp)',()=>upd(t=>{const [l,tp,r,b]=t.crop;t.wrap='flat';t.pts=mapping.gridPoints(t.cols,t.rows,[[l,tp],[r,tp],[r,b],[l,b]]);},'Surface matches crop'),ca);
}
// Gizmo tool chips for one transform (Object or Box); picking a tool points the gizmo at that transform.
function gizmoChips(target,s){
  const on=gizOn(s)&&mapGiz.target===target?mapGiz.tool:'off',w=el('div');
  w.append(ui.field('Gizmo',ui.chips({options:[['off','Off'],['move','Move'],['rotate','Rotate'],['scale','Scale']],value:on,property:target==='box'?'surf3dBoxGizmo':'surf3dGizmo',
    onChange:v=>setGizmo(v==='off'?null:v,target)})),el('p','insp-note tip','Drag the handles in the view. Keys: W move · E rotate · R scale · Q off.'));
  return w;
}
function setGizmo(tool,target=mapGiz.target){mapGiz.tool=tool;mapGiz.target=target;renderMapPanel();renderOverlay();if(tool)message(`Gizmo: ${tool} ${target==='box'?'the projection box':'the object'}`);}
// Animate: mesh-aware motion that follows the music. Each effect has an On switch; its settings show when it is on.
function renderMapAnimate(root,s,upd,knob){
  const F=s.fx,an=mapCat(root,'animate'),set=(fx,k,v,label)=>upd(t=>{t.fx={...t.fx,[fx]:{...t.fx[fx],[k]:v}};},label);
  const chips=(parent,label,fx,k,options,prop)=>parent.append(ui.field(label,ui.chips({options,value:F[fx][k],property:prop,onChange:v=>set(fx,k,v,`${label}: ${v}`)})));
  // Each effect is a card: On/Off and tip in its header; when on, Element (for face effects), Map, its own settings, one knob row led by Intensity, then Fade.
  const cards=[],ELS=[['cells','Cells'],['tiles','Tiles'],['bands','Bands'],['organic','Organic']];
  const head=(fx,label,note,prop)=>{const c=el('div','fx-card'+(F[fx].on?' on':'')+(F.auto.on?' fx-dim':''));c.dataset.fx=fx;an.append(c);const h=ui.field(label,ui.toggle({value:F[fx].on,labels:['On','Off'],property:prop,onChange:v=>set(fx,'on',v,`${label} ${v?'on':'off'}`)}));h.classList.add('fx-card-head');c.append(h);if(note)c.append(el('p','insp-note tip',note));
    if(!F[fx].on)return null;const w=el('div','fx-card-body');c.append(w);if('el' in F[fx])chips(w,'Element',fx,'el',ELS,prop+'El');
    chips(w,'Map',fx,'map',[['all','All'],['depth','Depth'],['sound','Sound'],['uv','UV'],['parts','Parts'],['random','Random'],['noise','Noise'],['levels','Levels'],['facades','Facades'],['mirror','Mirror'],['camera','Camera'],['clouds','Clouds'],['veins','Veins'],['dissolve','Dissolve'],['rings','Rings'],...map3d.TAGS.map(t=>[t,t[0].toUpperCase()+t.slice(1)])],prop+'Map');cards.push([fx,label,prop,w]);return w;};
  // After each card's own settings: Intensity leads its knob row, Fade closes it.
  const finish=()=>{for(const [fx,label,prop,w] of cards){let k=w.querySelector('.knob-grid');if(!k){k=el('div','knob-grid');w.append(k);}const t=el('div');fk(t,'Intensity',prop.slice(6)+'Mix',fx,'mix',0,100,1,100,'%',100);k.prepend(...t.childNodes);
    w.append(ui.field('Fade',ui.toggle({value:F[fx].fade,labels:['On','Off'],property:prop+'Fade',onChange:v=>set(fx,'fade',v,`${label} fade ${v?'on':'off'}`)})));}};
  const fk=(parent,label,key,fx,k,min,max,step,def,unit,scale=1)=>knob(parent,label,key,min,max,step,def,unit,()=>F[fx][k]*scale,(t,v)=>{t.fx={...t.fx,[fx]:{...t.fx[fx],[k]:v/scale}};},label);
  // Effects stack; Combos switch on a ready-made mix to start from.
  const combos=[['neon','Neon',{edges:{on:true,mode:'trace',fill:.25},outline:{on:true}}],['scanner','Scanner',{scan:{on:true},edges:{on:true,mode:'pulse',fill:.6}}],['assemble','Assemble',{build:{on:true},edges:{on:true,mode:'pulse'}}],['shatter','Shatter',{explode:{on:true},flicker:{on:true}}],['living','Living',{disp:{on:true},light:{on:true},flow:{on:true}}],['impact','Impact',{shock:{on:true},curves:{on:true},light:{on:true,drive:'bass'}}],['crawl','Crawl',{snake:{on:true},edges:{on:true,mode:'pulse',fill:.4}}],['fluid','Fluid',{morph:{on:true,fade:true},light:{on:true}}],['reveal','Reveal',{reveal:{on:true},impact:{on:true,trigger:'bars'}}],['ripple','Ripple',{echo:{on:true},flow:{on:true}}],['off','All off',{}]];
  {const w=el('div','fx-card fx-mix on');an.append(w);w.append(el('div','fx-card-title','Mix'));w.append(ui.field('Combos',ui.chips({options:combos.map(c=>[c[0],c[1]]),value:'',property:'surf3dFxCombo',onChange:v=>{const c=combos.find(x=>x[0]===v);upd(t=>{t.fx=map3d.cleanFx({...c[2],repick:t.fx.repick});},`Animate: ${c[1]}`);}})));
    w.append(ui.field('Re-pick',ui.chips({options:[['auto','Auto'],['1','Beat'],['2','2 beats'],['4','4 beats'],['8','8 beats']],value:F.repick,property:'surf3dFxRepick',onChange:v=>upd(t=>{t.fx={...t.fx,repick:v};},`Re-pick: ${v==='auto'?'auto':v+' beats'}`)})));
    w.append(el('p','insp-note tip','Effects stack and never move the mesh, so the projection stays on the object. Map sets where each one shows: All, Depth (nearest the projector), Sound (bass at the bottom, highs at the top), UV (bands along the model\'s UV layout), Parts (random separate meshes and sharp-edged pieces), Random (random faces) or Noise (drifting blobs). Re-pick sets when Parts and Random choose new pieces: Auto (each beat and every 3 s) or locked to every 1, 2, 4 or 8 beats. Fade eases the effect in and out when switched, smooths its music response and crossfades Parts, Random and Flicker instead of cutting. Element sets what Explode, Build and Flicker break the picture into: each polygon, a diamond around each edge, or a star around each vertex. Autopilot plays looks phrase by phrase like a mapping show: soft two-bar crossfades when calm, builds that swell toward the drop, and flashes saved for drops and every 4 bars inside them.'));
    const A=F.auto,sa=(k,v,label)=>upd(t=>{t.fx={...t.fx,auto:{...t.fx.auto,[k]:v}};},label);
    w.append(ui.field('Autopilot',ui.toggle({value:A.on,labels:['On','Off'],property:'surf3dFxAuto',onChange:v=>sa('on',v,`Animate autopilot ${v?'on':'off'}`)})));
    if(A.on){w.append(ui.field('Phrase',ui.chips({options:[['4','4 bars'],['8','8 bars'],['16','16 bars']],value:A.every,property:'surf3dFxAutoEvery',onChange:v=>sa('every',v,`Autopilot changes look every ${v} bars`)})));
      const tb=el('div','fx-tempo');for(const [label,fn,prop] of [['Tap',clockTap,'surf3dFxTap'],['Resync',clockResync,'surf3dFxResync']]){const b=el('button','mbtn',label);b.type='button';b.dataset.property=prop;b.onclick=()=>{fn();message(label==='Tap'?`Tempo ${Math.round(clock.bpm)} BPM`:label==='Resync'?'Bar 1 is now':'Tempo follows the music');};tb.append(b);}w.append(ui.field('Tempo',tb));
      w.append(ui.field('Follow',ui.chips({options:[['song','Song map'],['beats','Beats'],['midi','MIDI clock']],value:clock.source,property:'surf3dFxTempoSource',onChange:v=>{clock.source=v;clock.manual=false;clock.taps=[];
        if(v==='midi')sensors.connectMidi().then(()=>message('Tempo follows the MIDI clock')).catch(e=>message(e.message));else message(v==='song'?'Tempo and sections follow the song map':'Tempo follows the beats');}})));
      const tl=el('div','fx-song');tl.dataset.surf=s.id;tl.title='Song map: intro, build, drop and break, with the drops marked';w.append(tl);
      w.append(ui.field('Use Maps',ui.toggle({value:A.maps,labels:['On','Off'],property:'surf3dFxAutoMaps',onChange:v=>sa('maps',v,`Autopilot maps ${v?'on':'off'}`)})));
      const k=el('div','knob-grid');w.append(k);knob(k,'Layers','FxAutoCount',1,4,1,2,'',()=>A.count,(t,v)=>{t.fx={...t.fx,auto:{...t.fx.auto,count:v}};},'Autopilot effects');
      const now=el('div','fx-auto-now');now.dataset.surf=s.id;w.append(now);}}
  {const w=el('div','fx-card fx-mix fx-cues on'),cues=s.cues||[];an.append(w);w.append(el('div','fx-card-title','Cues'));
    w.append(el('p','insp-note tip','A cue saves the Animate effects and Post FX playing now (with Autopilot on, its current look). Launch one by clicking it, with keys 1–9 or MIDI notes 36–44 (C1 up); it crossfades in. With Autopilot on, a cue holds for one phrase, then Autopilot carries on. Delete removes the cue launched last.'));
    const row=el('div','fx-tempo');cues.forEach((c,i)=>{const b=el('button','mbtn'+(cueLast===i?' on':''),`${i+1} · ${c.name}`);b.type='button';b.dataset.property='surf3dCue'+(i+1);b.onclick=()=>launchCue(i);row.append(b);});
    const sv=el('button','mbtn','Save cue');sv.type='button';sv.dataset.property='surf3dCueSave';sv.disabled=cues.length>=9;
    sv.onclick=()=>{const live=F.auto.on?map3d.autoNow(s.id):null;upd(t=>{const {auto,...fx}=clone(live?.fx||t.fx),n=(t.cues||[]).length+1;t.cues=[...(t.cues||[]),{name:live?.look||`Cue ${n}`,fx,post:clone(t.post)}].slice(0,9);},'Saved cue');};
    const dl=el('button','mbtn','Delete');dl.type='button';dl.dataset.property='surf3dCueDelete';dl.disabled=!cues.length;
    dl.onclick=()=>{const i=cueLast>=0&&cueLast<cues.length?cueLast:cues.length-1;cueLast=-1;upd(t=>{t.cues=(t.cues||[]).filter((_,j)=>j!==i);},'Deleted cue');};
    row.append(sv,dl);w.append(ui.field('Cues',row));}
  {const w=el('div','fx-card fx-mix fx-tags on'),T=s.tags||[];an.append(w);w.append(el('div','fx-card-title','Tag parts'));
    w.append(el('p','insp-note tip','Tag the parts of the building (or any model) by what they are: pick a tag, then click parts on the picture; Erase clears a part. Tagged parts are tinted while tagging. Every effect\'s Map then offers Windows, Columns, Roof and Accent, and Autopilot uses them: Facade looks play on the Windows, Mirror on the Accents and supporting edges trace the Columns. Camera (in Map) lights the object where the webcam sees movement.'));
    w.append(ui.field('Tag',ui.chips({options:[['off','Off'],...map3d.TAGS.map(t=>[t,t[0].toUpperCase()+t.slice(1)]),['erase','Erase']],value:tagMode||'off',property:'surf3dTagMode',onChange:v=>{tagMode=v==='off'?null:v;calibMode=false;renderOverlay();message(tagMode?tagMode==='erase'?'Click parts to remove their tag':`Click parts to tag them ${v}`:'Tagging off');}})));
    const n=k=>T.filter(t=>t[1]===k).length;w.append(el('div','fx-auto-now',T.length?map3d.TAGS.map((t,i)=>`${t[0].toUpperCase()+t.slice(1)} ${n(i+1)}`).join(' · '):'No parts tagged'));
    const cl=el('button','mbtn','Clear tags');cl.type='button';cl.dataset.property='surf3dTagClear';cl.disabled=!T.length;cl.onclick=()=>upd(t=>{delete t.tags;},'Cleared part tags');const ca=el('div','map-actions');ca.append(cl);w.append(ca);}
  let w=head('disp','Displace','Ripples the picture across the surface like relief, without moving the mesh.','surf3dFxDisp');
  if(w){chips(w,'Pattern','disp','pattern',[['ripple','Ripple'],['swell','Swell'],['noise','Noise']],'surf3dFxDispPattern');chips(w,'Follows','disp','drive',[['bass','Bass'],['full','Full'],['high','Highs']],'surf3dFxDispDrive');
    const k=el('div','knob-grid');w.append(k);fk(k,'Amount','FxDispAmount','disp','amount',0,100,1,30,'%',100);fk(k,'Speed','FxDispSpeed','disp','speed',0,4,.01,1,'×');}
  w=head('edges','Edges','Light runs along the creases of the mesh.','surf3dFxEdges');
  if(w){chips(w,'Motion','edges','mode',[['trace','Trace'],['pulse','Pulse'],['sweep','Sweep']],'surf3dFxEdgeMode');
    const k=el('div','knob-grid');w.append(k);fk(k,'Width','FxEdgeWidth','edges','width',1,16,.5,3,'px');fk(k,'Speed','FxEdgeSpeed','edges','speed',.05,4,.01,1,'×');fk(k,'Crease','FxEdgeAngle','edges','angle',1,90,1,10,'°');fk(k,'Fill','FxEdgeFill','edges','fill',0,100,1,35,'%',100);}
  w=head('build','Build','Faces light up one by one inside their outlines, then go dark again.','surf3dFxBuild');
  if(w){chips(w,'Order','build','order',[['up','Bottom up'],['out','Centre out'],['random','Random']],'surf3dFxBuildOrder');chips(w,'Driven by','build','drive',[['loop','Loop'],['level','Loudness']],'surf3dFxBuildDrive');
    if(F.build.drive==='loop'){const k=el('div','knob-grid');w.append(k);fk(k,'Speed','FxBuildSpeed','build','speed',.02,2,.01,.2,'×');}}
  w=head('explode','Explode','The picture breaks into the mesh faces on the beat: each face slides its picture, with dark seams between.','surf3dFxExplode');
  if(w){chips(w,'Driven by','explode','drive',[['beat','Beat'],['bass','Bass'],['hold','Hold']],'surf3dFxExplodeDrive');
    const k=el('div','knob-grid');w.append(k);fk(k,'Amount','FxExplodeAmount','explode','amount',0,200,1,50,'%',100);}
  w=head('flow','Flow','The picture moves (up, sideways or diagonally), turns and scales across the surface. Negative Move or Rotate runs the other way.','surf3dFxFlow');
  if(w){chips(w,'Direction','flow','dir',[['up','Up'],['side','Sideways'],['diag','Diagonal']],'surf3dFxFlowDir');if(F.flow.scale>0)chips(w,'Scale by','flow','drive',[['loop','Pulse'],['bass','Bass'],['beat','Beat'],['full','Full']],'surf3dFxFlowDrive');
    const k=el('div','knob-grid');w.append(k);fk(k,'Move','FxFlowMove','flow','move',-200,200,1,30,'%',100);fk(k,'Rotate','FxFlowRotate','flow','rotate',-200,200,1,0,'%',100);fk(k,'Scale','FxFlowScale','flow','scale',0,100,1,0,'%',100);if(F.flow.scale>0&&F.flow.drive==='loop')fk(k,'Pulse','FxFlowZspeed','flow','zspeed',.05,4,.01,.5,'×');}
  w=head('scan','Scan','A band of light moves through the object; the rest dims.','surf3dFxScan');
  if(w){chips(w,'Axis','scan','axis',[['up','Up'],['across','Across'],['depth','Depth']],'surf3dFxScanAxis');chips(w,'Brightness','scan','drive',[['full','Full'],['bass','Bass'],['high','Highs'],['beat','Beat']],'surf3dFxScanDrive');
    const k=el('div','knob-grid');w.append(k);fk(k,'Speed','FxScanSpeed','scan','speed',.05,4,.01,.5,'×');fk(k,'Width','FxScanWidth','scan','width',2,50,1,10,'%',100);}
  w=head('shock','Shockwave','A ring of light spreads over the surface from the bottom, top or side.','surf3dFxShock');
  if(w){chips(w,'From','shock','from',[['bottom','Bottom'],['top','Top'],['side','Side']],'surf3dFxShockFrom');chips(w,'Driven by','shock','drive',[['beat','Beat'],['bass','Bass'],['full','Full']],'surf3dFxShockDrive');
    const k=el('div','knob-grid');w.append(k);fk(k,'Width','FxShockWidth','shock','width',2,30,1,8,'%',100);}
  w=head('flicker','Flicker','Random faces flash while others go dark.','surf3dFxFlicker');
  if(w){chips(w,'Driven by','flicker','drive',[['beat','Beat'],['high','Highs'],['loop','Always']],'surf3dFxFlickerDrive');
    const k=el('div','knob-grid');w.append(k);fk(k,'Amount','FxFlickerAmount','flicker','amount',0,100,1,60,'%',100);fk(k,'Rate','FxFlickerSpeed','flicker','speed',.5,20,.1,4,'/s');}
  w=head('snake','Snake','Lit faces crawl across the mesh from face to neighbouring face.','surf3dFxSnake');
  if(w){const k=el('div','knob-grid');w.append(k);fk(k,'Speed','FxSnakeSpeed','snake','speed',.02,2,.01,.3,'×');fk(k,'Length','FxSnakeLength','snake','length',2,50,1,12,'%',100);fk(k,'Snakes','FxSnakeCount','snake','count',1,8,1,2,'');}
  w=head('reveal','Reveal','The object waits in the dark and each beat reveals different parts with a glowing front: Cells, Tiles, Bands or Organic regions, or noise (Clouds, Veins, Dissolve, Rings). Beat reveals new parts and lets them fade, Stack adds parts through the bar, Swap cuts.','surf3dFxReveal');
  if(w){chips(w,'Pattern','reveal','pattern',[['cells','Cells'],['tiles','Tiles'],['bands','Bands'],['organic','Organic'],['clouds','Clouds'],['veins','Veins'],['dissolve','Dissolve'],['rings','Rings']],'surf3dFxRevealPattern');
    chips(w,'Mode','reveal','mode',[['beat','Beat'],['stack','Stack'],['swap','Swap']],'surf3dFxRevealMode');chips(w,'Every','reveal','every',[['0.5','½ beat'],['1','Beat'],['2','2 beats']],'surf3dFxRevealEvery');chips(w,'Steps on','reveal','drive',[['beat','Beat clock'],['kick','Kicks']],'surf3dFxRevealDrive');
    const k=el('div','knob-grid');w.append(k);fk(k,'Amount','FxRevealAmount','reveal','amount',5,100,1,45,'%',100);fk(k,'Dark','FxRevealDark','reveal','dark',0,100,1,85,'%',100);}
  w=head('impact','Impact','A hit on drops, every bar or on strong kicks: Flash bursts white and breaks off cell by cell, Glitch tears and splits the picture, Slam blacks it out and snaps the cells back.','surf3dFxImpact');
  if(w){chips(w,'Style','impact','style',[['all','Flash + Glitch'],['flash','Flash'],['glitch','Glitch'],['slam','Slam']],'surf3dFxImpactStyle');chips(w,'Hits on','impact','trigger',[['drops','Drops'],['phrases','Every 4 bars'],['bars','Every bar'],['beats','Kicks']],'surf3dFxImpactTrigger');
    const k=el('div','knob-grid');w.append(k);fk(k,'Amount','FxImpactAmount','impact','amount',0,100,1,100,'%',100);fk(k,'Length','FxImpactLength','impact','length',.25,4,.05,1,' beats');}
  w=head('outline','Outline','The silhouette of the object, as the projector sees it, lights up.','surf3dFxOutline');
  if(w){chips(w,'Brightness','outline','drive',[['full','Full'],['bass','Bass'],['steady','Steady']],'surf3dFxOutlineDrive');const k=el('div','knob-grid');w.append(k);fk(k,'Width','FxOutlineWidth','outline','width',5,100,1,50,'%',100);}
  w=head('curves','Curves','Rounded and detailed parts of the mesh glow; flat parts dim.','surf3dFxCurves');
  if(w){chips(w,'Follows','curves','drive',[['bass','Bass'],['full','Full'],['steady','Steady']],'surf3dFxCurvesDrive');const k=el('div','knob-grid');w.append(k);fk(k,'Amount','FxCurvesAmount','curves','amount',0,200,1,80,'%',100);}
  w=head('morph','Morph','A flowing field morphs the picture across the surface: Liquid warps it, Swirl turns it in eddies, Melt drips it down.','surf3dFxMorph');
  if(w){chips(w,'Style','morph','style',[['liquid','Liquid'],['swirl','Swirl'],['melt','Melt']],'surf3dFxMorphStyle');chips(w,'Follows','morph','drive',[['full','Full'],['bass','Bass'],['high','Highs'],['steady','Steady']],'surf3dFxMorphDrive');
    const k=el('div','knob-grid');w.append(k);fk(k,'Amount','FxMorphAmount','morph','amount',0,200,1,60,'%',100);fk(k,'Scale','FxMorphScale','morph','scale',.2,8,.01,2,'×');fk(k,'Speed','FxMorphSpeed','morph','speed',0,4,.01,.5,'×');}
  w=head('echo','Echo','A time delay across the object: higher, nearer, outer or random parts show the picture from a moment ago, so changes roll over the surface.','surf3dFxEcho');
  if(w){chips(w,'Delay by','echo','style',[['up','Height'],['depth','Depth'],['out','Centre out'],['random','Faces']],'surf3dFxEchoStyle');chips(w,'Follows','echo','drive',[['steady','Steady'],['bass','Bass'],['full','Full']],'surf3dFxEchoDrive');
    const k=el('div','knob-grid');w.append(k);fk(k,'Delay','FxEchoLength','echo','length',5,100,1,60,'%',100);fk(k,'Amount','FxEchoAmount','echo','amount',0,100,1,100,'%',100);}
  w=head('light','Light','A moving light shades the object\'s real shape.','surf3dFxLight');
  if(w){chips(w,'Follows','light','drive',[['steady','Steady'],['bass','Bass'],['mids','Mids'],['full','Full']],'surf3dFxLightDrive');const k=el('div','knob-grid');w.append(k);fk(k,'Amount','FxLightAmount','light','amount',0,100,1,60,'%',100);fk(k,'Speed','FxLightSpeed','light','speed',0,2,.01,.3,'×');}
  finish();
}
function renderMap3d(root,ss,info,s,upd,liveSurf){
  const select=(parent,label,key,options)=>{const e=el('select');e.dataset.property='surf3d'+key;for(const [v,l] of options)e.append(new Option(l,v));e.value=s[key];e.onchange=()=>upd(t=>{if(key==='upAxis'&&t.upAxis!==e.value){const [x,y,z]=t.camera.target;t.camera.target=e.value==='Z'?[x,z,-y]:[x,-z,y];}t[key]=e.value;if(key==='primitive'){t.model='';t.modelKey='';t.camera.target=[0,0,0];t.camera.distance=6;t.scale=1;t.upAxis='Y';t.trackOn=false;}},label);parent.append(ui.field(label,e));};
  const file=(label,accept,property,load,parent)=>{const b=el('button','mbtn',label);b.dataset.property=property;b.onclick=()=>{const f=el('input');f.type='file';f.accept=accept;f.onchange=async()=>{if(!f.files[0])return;try{await load(f.files[0]);}catch(e){message(e.message,true);}};f.click();};parent.append(b);};
  const knob=(parent,label,key,min,max,step,def,unit,get,set,commit,auto)=>{const k=ui.knob({label,min,max,step,def,unit,value:get(),property:'surf3d'+key,...(auto?mapAutoOpts(s,auto,upd):{}),onInput:v=>liveSurf(t=>set(t,v)),onChange:()=>liveCommit(commit||label)});if(auto)tagAuto(k,auto);parent.append(k);};
  const obj=sub(ss,'Object');
  // The object is chosen with + 3D object; a loaded model keeps its up axis, and a model missing after reload can be relinked.
  if(s.model)select(obj,'Object up','upAxis',[['Y','Y-up'],['Z','Z-up (OBJ)']]);
  if(s.model&&!map3d.hasModel(s))file('Relink model · '+s.model,'.obj,.fbx,.usd,.usda,.usdc,.usdz,.glb,.gltf','mapRelinkModel',async f=>{const m=await map3d.loadModel(f),asset=await putAsset(f).catch(()=>'');upd(t=>{t.model=m.model;t.modelKey=m.modelKey;t.asset=asset;t.scale=1;t.upAxis='Y';t.camera.target=m.target;t.camera.distance=m.distance;},'Loaded mapping model');},obj);
  obj.append(ui.field('Wireframe',ui.toggle({value:s.wire,labels:['On','Off'],property:'surf3dWire',onChange:v=>upd(t=>{t.wire=v;},'Mapping wireframe')})));
  const ok=el('div','knob-grid');obj.append(ok);
  ok.append(ui.knob({label:'Opacity',min:0,max:100,step:1,def:100,value:s.opacity*100,unit:'%',property:'surfOpacity',onInput:v=>liveSurf(t=>{t.opacity=v/100;}),onChange:()=>liveCommit('Surface opacity')}));
  knob(ok,'Model units','scale',.001,Math.max(10,s.scale*2),.001,1,'',()=>s.scale,(t,v)=>{t.scale=v;},'Model units');
  // Animation: animated glTF characters play their clip, synced to the transport.
  const clips=map3d.modelClips(s);
  if(clips.length){const an=sub(ss,'Animation');
    an.append(ui.field('Playback',ui.toggle({value:s.anim.on,labels:['Play','Rest pose'],property:'surf3dAnim',onChange:v=>upd(t=>{t.anim.on=v;},v?'Animation on':'Rest pose')})));
    if(clips.length>1){const c=el('select');c.dataset.property='surf3dClip';clips.forEach((x,i)=>c.append(new Option(`${i+1}. ${x.name} · ${x.duration.toFixed(1)} s`,String(i))));c.value=String(Math.min(s.anim.clip,clips.length-1));c.onchange=()=>upd(t=>{t.anim.clip=+c.value;},'Animation clip');an.append(ui.field('Clip',c));}
    const ak=el('div','knob-grid');an.append(ak);knob(ak,'Speed','AnimSpeed',.05,4,.05,1,'×',()=>s.anim.speed,(t,v)=>{t.anim.speed=v;},'Animation speed');}
  // Transform: line the virtual object up with the real one.
  const tr=sub(ss,'Transform'),tm=el('div','knob-grid'),trk=el('div','knob-grid'),tsk=el('div','knob-grid');tr.append(el('div','insp-sublabel minor','Move'),tm,el('div','insp-sublabel minor','Rotate'),trk,tsk);
  for(const a of ['x','y','z'])knob(tm,a.toUpperCase(),'Move'+a.toUpperCase(),-2,2,.001,0,'',()=>s.xf[a],(t,v)=>{t.xf[a]=v;},'Object move');
  for(const a of ['x','y','z'])knob(trk,a.toUpperCase(),'Rot'+a.toUpperCase(),-180,180,.1,0,'°',()=>s.xf['r'+a],(t,v)=>{t.xf['r'+a]=v;},'Object rotate');
  tr.insertBefore(gizmoChips('object',s),tr.firstChild);tr.insertBefore(el('div','insp-sublabel minor','Scale'),tsk);
  for(const a of ['x','y','z'])knob(tsk,a.toUpperCase(),'Scale'+a.toUpperCase(),.01,10,.001,1,'×',()=>s.xf['s'+a],(t,v)=>{t.xf['s'+a]=v;},'Object scale '+a.toUpperCase());
  knob(tsk,'Uniform','Scale3',.01,10,.001,1,'×',()=>s.xf.scale,(t,v)=>{t.xf.scale=v;},'Object scale');
  const ta=el('div','map-actions');tr.append(ta);const tb=el('button','mbtn','Reset transform');tb.type='button';tb.dataset.property='surf3dXfReset';tb.onclick=()=>upd(t=>{t.xf={x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:1,sx:1,sy:1,sz:1};},'Reset object transform');ta.append(tb);
  // Lattice: bend the model to match the real object; drag its points in the view.
  const lt=sub(ss,'Lattice');
  lt.append(ui.field('Points',ui.chips({options:map3d.LATTICE_RES.map(n=>[String(n),n?`${n}³`:'Off']),value:String(s.lattice.res),property:'surf3dLattice',onChange:v=>upd(t=>{t.lattice=map3d.cleanLattice({res:+v});},+v?`Lattice ${v}×${v}×${v}`:'Lattice off')})));
  if(s.lattice.res){lt.append(el('p','insp-note tip','Drag the yellow points in the view. Drag empty space to orbit the projector as usual.'));const la=el('div','map-actions');lt.append(la);
    const lb=el('button','mbtn','Reset lattice');lb.type='button';lb.dataset.property='surf3dLatticeReset';lb.disabled=s.lattice.d.every(v=>!v);lb.onclick=()=>upd(t=>{t.lattice=map3d.cleanLattice({res:t.lattice.res});},'Reset lattice');la.append(lb);}
  // Shading: ambient occlusion darkens creases and corners where the object shades itself.
  const sh=sub(ss,'Shading');
  sh.append(ui.field('Ambient occlusion',ui.toggle({value:s.ao.on,labels:['On','Off'],property:'surf3dAO',onChange:v=>upd(t=>{t.ao={...t.ao,on:v};},v?'Ambient occlusion on':'Ambient occlusion off')})));
  if(s.ao.on){const ak=el('div','knob-grid');sh.append(ak);
    knob(ak,'Strength','AOStrength',0,100,1,60,'%',()=>s.ao.strength*100,(t,v)=>{t.ao={...t.ao,strength:v/100};},'Occlusion strength');
    knob(ak,'Radius','AORadius',1,100,1,10,'%',()=>s.ao.radius*100,(t,v)=>{t.ao={...t.ao,radius:v/100};},'Occlusion radius');}
  renderMapAnimate(root,s,upd,knob);
  // Post FX: the finished picture on the mesh; it stays inside the mesh outline.
  {const P=s.post,pf=mapCat(root,'post'),pk=(parent,label,key,min,max,step,def,unit,k,scale=1)=>knob(parent,label,key,min,max,step,def,unit,()=>P[k]*scale,(t,v)=>{t.post={...t.post,[k]:v/scale};},label);
   const tone=sub(pf,'Tone'),tk=el('div','knob-grid');tone.append(tk);pk(tk,'Brightness','PostBright',-100,100,1,0,'%','bright',100);pk(tk,'Contrast','PostContrast',-100,100,1,0,'%','contrast',100);
   const ka=sub(pf,'Kaleidoscope'),kk=el('div','knob-grid');ka.append(kk);pk(kk,'Segments','PostKaleido',0,12,1,0,'','kaleido');pk(kk,'Spin','PostKSpin',-2,2,.01,0,'×','kspin');
   ka.append(el('p','insp-note tip','Folds the picture on each surface into mirrored segments (0 or 1 is off).'));
   const tr=sub(pf,'Trails & feedback'),fk2=el('div','knob-grid');tr.append(fk2);pk(fk2,'Trails','PostTrails',0,98,1,0,'%','trails',100);pk(fk2,'Feedback','PostFeedback',0,98,1,0,'%','feedback',100);
   if(P.trails>0||P.feedback>0)tr.append(ui.field('Space',ui.chips({options:[['screen','Screen'],['surface','Surface']],value:P.space,property:'surf3dPostSpace',onChange:v=>upd(t=>{t.post={...t.post,space:v};},`Feedback space: ${v}`)})));
   if(P.feedback>0){pk(fk2,'Zoom','PostZoom',-10,10,.1,2,'%','zoom',100);pk(fk2,'Rotate','PostRotate',-5,5,.01,0,'°','rotate');}
   tr.append(el('p','insp-note tip','Trails leave fading copies of bright parts; Feedback zooms and turns the last frame around the object for tunnels and spirals. Both stay inside the mesh outline. Space: Screen works on the view; Surface runs on the picture before it wraps the mesh, so trails flow along the surface and around the object.'));}
  // Projection: how the picture wraps the object, and where the projection box sits.
  const pj=mapCat(root,'projection'),how=sub(pj);
  select(how,'Content','projection',[['uv','UV (fallback planar)'],['front','Front projection'],['box','Box']]);
  const hk=el('div','knob-grid');how.append(hk);
  knob(hk,'Tiling','Tile',.1,20,.01,1,'×',()=>s.tile,(t,v)=>{t.tile=v;},'Mapping tiling','tile');
  if(s.projection==='box'){
    knob(hk,'Box fade','Fade',0,100,1,100,'%',()=>s.fade*100,(t,v)=>{t.fade=v/100;},'Box projection fade','fade');
    const bx=sub(pj,'Box transform'),mk=el('div','knob-grid'),rk=el('div','knob-grid'),sk=el('div','knob-grid');bx.append(gizmoChips('box',s),el('div','insp-sublabel minor','Move'),mk,el('div','insp-sublabel minor','Rotate'),rk,el('div','insp-sublabel minor','Scale'),sk);
    for(const a of ['x','y','z'])knob(mk,a.toUpperCase(),'BoxMove'+a.toUpperCase(),-2,2,.001,0,'',()=>s.box[a],(t,v)=>{t.box[a]=v;},'Box move','box.'+a);
    for(const a of ['x','y','z'])knob(rk,a.toUpperCase(),'BoxRot'+a.toUpperCase(),-180,180,.1,0,'°',()=>s.box['r'+a],(t,v)=>{t.box['r'+a]=v;},'Box rotate','box.r'+a);
    for(const a of ['x','y','z'])knob(sk,a.toUpperCase(),'BoxScale'+a.toUpperCase(),.05,20,.01,1,'×',()=>s.box['s'+a],(t,v)=>{t.box['s'+a]=v;},'Box scale '+a.toUpperCase(),'box.s'+a);
    knob(sk,'Uniform','BoxScale',.05,20,.01,1,'×',()=>s.box.scale,(t,v)=>{t.box.scale=v;},'Box scale','box.scale');
    const ra=el('div','map-actions');bx.append(ra);const rb=el('button','mbtn','Reset box');rb.type='button';rb.dataset.property='surf3dBoxReset';rb.onclick=()=>upd(t=>{t.box={x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:1,sx:1,sy:1,sz:1};},'Reset box projection');ra.append(rb);
  }
  // Camera: the projector's viewpoint, manual or imported.
  const cam=mapCat(root,'camera'),pose=sub(cam),kn=el('div','knob-grid');pose.append(kn);
  for(const [key,label,min,max,step,def,unit] of [['yaw','Orbit',-180,180,.1,30,'°'],['pitch','Tilt',-89,89,.1,20,'°'],['distance','Distance',.01,Math.max(30,s.camera.distance*2),.01,6,''],['roll','Roll',-180,180,.1,0,'°'],['panX','Pan X',-2,2,.001,0,''],['panY','Pan Y',-2,2,.001,0,''],['focal','Focal length',10,200,.1,35,'mm']])
    knob(kn,label,key,min,max,step,def,unit,()=>s.camera[key],(t,v)=>{t.camera[key]=v;if(!['panX','panY'].includes(key))t.trackOn=false;},'Projector '+label);
  const ia=el('div','map-actions');pose.append(ia);
  file('Import camera…','.fbx,.usda,.usd,.usdc,.usdz,.glb,.gltf','mapImportCamera',async f=>{const track=await parseCamera(await f.arrayBuffer(),f.name);upd(t=>{t.track=track;t.trackOn=true;t.playing=true;t.hold=0;t.offset=0;},'Imported camera');},ia);
  if(s.track){const clip=sub(cam,s.track.name);clip.append(ui.field('Camera',ui.toggle({value:s.trackOn,labels:['Imported','Manual'],property:'mapTrackOn',onChange:v=>upd(t=>{t.trackOn=v;},'Camera mode')})),ui.field('Playback',ui.toggle({value:s.playing,labels:['Play','Hold'],property:'mapTrackPlay',onChange:v=>upd(t=>{const clock=s.sync?elapsed:performance.now()/1000;if(!v)t.hold=((clock*s.speed+s.offset)%(s.track.duration||1)+(s.track.duration||1))%(s.track.duration||1);else t.offset=t.hold-clock*s.speed;t.playing=v;},'Camera playback')})),ui.field('Sync transport',ui.toggle({value:s.sync,labels:['On','Off'],property:'mapTrackSync',onChange:v=>upd(t=>{const now=performance.now()/1000,oldClock=s.sync?elapsed:now,newClock=v?elapsed:now;t.offset+=(oldClock-newClock)*s.speed;t.sync=v;},'Camera clock')})));
    clip.append(ui.knob({label:'Speed',min:.05,max:4,step:.05,def:1,value:s.speed,property:'mapTrackSpeed',onInput:v=>liveSurf(t=>{const clock=t.sync?elapsed:performance.now()/1000;t.offset+=clock*(t.speed-v);t.speed=v;}),onChange:()=>liveCommit('Camera speed')}),ui.knob({label:'Time',min:0,max:Math.max(.01,s.track.duration),step:.01,def:0,value:s.hold,unit:'s',property:'mapTrackTime',onInput:v=>liveSurf(t=>{t.hold=v;t.playing=false;}),onChange:()=>liveCommit('Camera time')}));}
  // Calibrate: pairs of model points and where they really land, solved into the projector's exact camera (6+ pairs).
  {const cs=sub(cam,'Calibrate'),C=s.calib||{use:false,pts:[]},n=C.pts.length,err=map3d.calibError(s,WIDTH,HEIGHT);
    cs.append(ui.field('Pick points',ui.toggle({value:calibMode,labels:['On','Off'],property:'mapCalibPick',onChange:v=>{calibMode=v;renderOverlay();message(v?'Click a corner on the model, then drag its dot to where that corner really is on the object':'Calibration points hidden');}})));
    cs.append(ui.field('Camera',ui.toggle({value:C.use,labels:['Solved','Manual'],property:'mapCalibUse',onChange:v=>{if(v&&n<6){message('Calibration needs 6 or more points',true);renderMapPanel();return;}upd(t=>{t.calib={...t.calib,use:v};},v?'Calibrated camera on':'Manual camera');}})));
    cs.append(el('div','fx-auto-now',`${n} point${n===1?'':'s'}${n<6?` · ${6-n} more to solve`:err!=null?` · error ${err.toFixed(1)} px`:' · ready'}`));
    const ca=el('div','map-actions');cs.append(ca);const cl=el('button','mbtn','Clear points');cl.type='button';cl.dataset.property='mapCalibClear';cl.disabled=!n;cl.onclick=()=>upd(t=>{delete t.calib;},'Cleared calibration');ca.append(cl);
    cs.append(el('p','insp-note tip','Calibrate lines the projection up with the real object exactly. Turn on Pick points, click a sharp corner on the model, then drag its dot to where that corner really is on the object (watch the projector). Do this for 6 or more corners spread over the object, not all on one face, and set Camera to Solved: the projector\'s position, lens and lens shift are worked out from the pairs. Right-click a dot to remove it. Error is how far, on average, the points miss their dots.'));}
}
function overlayBox(){
  const r=preview.getBoundingClientRect(),w=$('previewWrap').getBoundingClientRect();
  const z=uiZ();overlay.style.left=(r.left-w.left)/z+'px';overlay.style.top=(r.top-w.top)/z+'px';overlay.style.width=r.width/z+'px';overlay.style.height=r.height/z+'px';
  overlay.setAttribute('viewBox',`0 0 ${WIDTH} ${HEIGHT}`);overlay.setAttribute('preserveAspectRatio','none');return r;
}
function svg(tag,attrs){const n=document.createElementNS(SVGNS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;}
const GIZ_COLORS=['#ff5d6c','#7be36f','#5aa2ff'];
function drawGizmo(s,k){
  if(!gizOn(s))return;const G=map3d.gizmo(s,mapGiz.target,WIDTH,HEIGHT,mapTime);if(!G.front)return;
  drawGizmoHandles(G,mapGiz.tool,k,mapDrag?.kind==='giz'?mapDrag.h.axis:-1,mapGiz.target==='box');
}
function drawGizmoHandles(G,tool,k,act=-1,box=false){
  const g=svg('g',{class:'gizmo','data-gizmo':tool}),P=p=>`${p[0].toFixed(1)},${p[1].toFixed(1)}`,line=(a,b,c,w=2.5)=>g.append(svg('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke:c,'stroke-width':w*k,'stroke-linecap':'round'}));
  if(box||tool==='scale')g.append(svg('path',{d:G.edges.map(([i,j])=>`M${P(G.corners[i])}L${P(G.corners[j])}`).join(''),fill:'none',stroke:'#ffe066','stroke-width':1.2*k,'stroke-dasharray':`${5*k} ${4*k}`,opacity:.85}));
  if(tool==='move')G.move.forEach((t,a)=>{const c=GIZ_COLORS[a],w=act===a?4:2.5;line(G.c,t,c,w);const dx=t[0]-G.c[0],dy=t[1]-G.c[1],l=Math.hypot(dx,dy)||1,ux=dx/l,uy=dy/l,h=11*k;
    g.append(svg('polygon',{points:[[t[0]+ux*h,t[1]+uy*h],[t[0]-uy*h*.45,t[1]+ux*h*.45],[t[0]+uy*h*.45,t[1]-ux*h*.45]].map(P).join(' '),fill:c}));});
  if(tool==='scale'){G.scale.forEach((t,a)=>{const c=GIZ_COLORS[a];line(G.c,t,c,act===a?4:2.5);g.append(svg('rect',{x:t[0]-5*k,y:t[1]-5*k,width:10*k,height:10*k,fill:c}));});
    g.append(svg('rect',{x:G.c[0]-7*k,y:G.c[1]-7*k,width:14*k,height:14*k,fill:act===3?'#fff':'none',stroke:'#fff','stroke-width':2*k}));}
  if(tool==='rotate')G.rings.forEach((r,a)=>g.append(svg('polyline',{points:r.pts.map(P).join(' '),fill:'none',stroke:GIZ_COLORS[a],'stroke-width':(act===a?4:2.2)*k,opacity:act<0||act===a?1:.35})));
  g.append(svg('circle',{cx:G.c[0],cy:G.c[1],r:3*k,fill:'#fff'}));overlay.append(g);
}
function objectGizmoFrame(){
  if(workspace!=='studio'||multi.size>1||!objectGizmo.tool)return null;
  const n=findNode(selected),e=n&&engines.get(n.id),c=e?.w?.__agScene.camera;
  const particles=n?.type==='gpuParticles'&&n.props.mode==='simparticles'&&!!e?.w?.__agParticles3d;
  if(!n||!['waveform3d','cloner'].includes(n.type)&&!particles||!c)return null;
  const p=n.props,cloner=n.type==='cloner'||particles,rotation=cloner?[p.rotX,p.rotY,p.rotZ]:[p.tilt,p.turn,-p.rotation],
    position=['X','Y','Z'].map(a=>p['move'+a]||0),axes=cloner?['scaleX','scaleY','scaleZ']:['stretchX','stretchY','stretchZ'],
    T={x:position[0],y:position[1],z:position[2],rx:rotation[0],ry:rotation[1],rz:rotation[2],sx:p[axes[0]]/100,sy:p[axes[1]]/100,sz:p[axes[2]]/100,scale:(particles?p.uniformScale:p.scale)/100};
  let S;
  if(cloner){const radius=e.w.__agScene.boundsRadius||1;S=[radius*2,radius*2,radius*2];}
  else{
    const object=objectOf(p,e.mediaKind==='object'&&e.w.objModelData),native=object.prim&&object.shape!=='knot',
      mesh=native?e.w.agSim.particleMesh(object.shape,object.detail):object.mesh==='knot'?(e.w._objDefault||=e.w._objDefaultModel()):object.mesh;
    if(!mesh?.verts?.length)return null;
    let bounds=gizmoBounds.get(mesh.verts);
    if(!bounds){const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(const v of mesh.verts)for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],v[i]);hi[i]=Math.max(hi[i],v[i]);}bounds=hi.map((v,i)=>v-lo[i]);gizmoBounds.set(mesh.verts,bounds);}
    S=bounds.map((v,i)=>Math.max(.05,v*p.size/100*(native?1:.7)*T.scale*p[axes[i]]/100));
  }
  const group=rigidWorld.groups.get(n.id);
  if(group?.bodies.length){for(let i=0;i<3;i++)position[i]=group.bodies.reduce((sum,b)=>sum+b.position['xyz'[i]],0)/group.bodies.length;[T.x,T.y,T.z]=position;}
  const F={R:rotationMatrix(rotation),S,c:position,ring:.62*Math.max(...S,.3),
    moveLimits:[36*WIDTH/(preview.getBoundingClientRect().width||WIDTH),Math.min(WIDTH,HEIGHT)*.3],
    rotationAxes:[rotatePoint([1,0,0],[0,0,rotation[2]]),rotatePoint([0,1,0],[rotation[0],0,rotation[2]]),[0,0,1]],
    toScreen:v=>projectPoint(v,c,WIDTH,HEIGHT)};
  return {n,T,G:map3d.gizmoFromFrame(F,T),axes};
}
function startObjectGizmo(ev){
  if(ev.button!==0||ev.defaultPrevented)return false;
  const f=objectGizmoFrame();if(!f||!f.G.front)return false;
  const r=preview.getBoundingClientRect(),P=[(ev.clientX-r.left)/r.width*WIDTH,(ev.clientY-r.top)/r.height*HEIGHT],
    h=map3d.gizmoHit(f.G,objectGizmo.tool,...P,12*WIDTH/r.width);
  if(!h)return false;
  objectGizmo.drag={...f,h,p0:P,target:ev.currentTarget,pointer:ev.pointerId};
  ev.currentTarget.setPointerCapture(ev.pointerId);ev.preventDefault();ev.stopImmediatePropagation();renderOverlay();return true;
}
preview.addEventListener('pointerdown',startObjectGizmo,true);
window.addEventListener('pointermove',ev=>{
  const d=objectGizmo.drag;if(!d)return;
  const r=preview.getBoundingClientRect(),P=[(ev.clientX-r.left)/r.width*WIDTH,(ev.clientY-r.top)/r.height*HEIGHT],
    t=map3d.dragGizmo(d.G,d.T,d.h,d.p0,P);
  live(()=>{
    const n=findNode(d.n.id);if(!n)return;const p=n.props;
    if(d.h.tool==='move')[p.moveX,p.moveY,p.moveZ]=[t.x,t.y,t.z];
    else if(d.h.tool==='rotate'){if(n.type==='cloner'||n.type==='gpuParticles')[p.rotX,p.rotY,p.rotZ]=[t.rx,t.ry,t.rz];else [p.tilt,p.turn,p.rotation]=[t.rx,t.ry,-t.rz];}
    else if(d.h.axis===3)p[d.n.type==='gpuParticles'?'uniformScale':'scale']=t.scale*100;
    else p[d.axes[d.h.axis]]=Math.max(TYPES[n.type].props[d.axes[d.h.axis]].min,Math.min(TYPES[n.type].props[d.axes[d.h.axis]].max,t['s'+'xyz'[d.h.axis]]*100));
  });
  ev.preventDefault();ev.stopImmediatePropagation();renderOverlay();
},true);
const endObjectGizmo=ev=>{
  const d=objectGizmo.drag;if(!d)return;
  objectGizmo.drag=null;if(d.target.hasPointerCapture(d.pointer))d.target.releasePointerCapture(d.pointer);
  if(liveBefore)liveCommit('Object '+d.h.tool);renderProperties();renderOverlay();ev.stopImmediatePropagation();
};
window.addEventListener('pointerup',endObjectGizmo,true);window.addEventListener('pointercancel',endObjectGizmo,true);
function renderOverlay(){
  if(!overlay)return;
  const object=!mapMode&&objectGizmoFrame();overlay.toggleAttribute('hidden',!mapMode&&!object);overlay.classList.toggle('object-overlay',!!object);
  if(overlay.hasAttribute('hidden'))return;overlay.replaceChildren();const r=overlayBox(),k=WIDTH/(r.width||WIDTH),m=curMap();
  if(object){if(object.G.front)drawGizmoHandles(object.G,objectGizmo.tool,k,objectGizmo.drag?.h.axis??-1);return;}
  const P=p=>`${(p[0]*WIDTH).toFixed(1)},${(p[1]*HEIGHT).toFixed(1)}`;
  for(const s of m.surfaces){
    if(!flatSurface(s))continue;
    const sel=s.id===mapSel,poly=svg('polygon',{class:'surf'+(sel?' sel':''),points:mapping.outline(s,s.cols*s.rows>1?16:1).map(P).join(' ')});poly.dataset.surface=s.id;overlay.append(poly);
    const c=mapping.pointAt(s,.5,.5),t=svg('text',{x:c[0]*WIDTH,y:c[1]*HEIGHT,'text-anchor':'middle','font-size':13*k});t.textContent=s.name;overlay.append(t);
  }
  const s=selSurface();if(!s)return;
  if(s.kind==='depth')return;
  if(s.kind==='3d'){const hit=svg('rect',{x:0,y:0,width:WIDTH,height:HEIGHT,fill:'transparent','pointer-events':'all'});overlay.append(hit);
    if(calibMode){let d='';const hs=map3d.calibHandles(s,WIDTH,HEIGHT,mapTime);for(const h of hs)if(h.front)d+=`M${h.x.toFixed(1)},${h.y.toFixed(1)}L${h.tx.toFixed(1)},${h.ty.toFixed(1)}`;overlay.append(svg('path',{class:'cal-line',d}));
      for(const h of hs){if(h.front)overlay.append(svg('circle',{class:'cal-model',cx:h.x,cy:h.y,r:3*k}));const c=svg('circle',{class:'cpt'+(mapDrag?.kind==='cal'&&mapDrag.i===h.i?' on':''),cx:h.tx,cy:h.ty,r:7*k});c.dataset.calib=h.i;overlay.append(c);
        const t=svg('text',{x:h.tx+9*k,y:h.ty-9*k,'font-size':12*k,class:'cal-num'});t.textContent=h.i+1;overlay.append(t);}
      return;}
    const hs=map3d.latticeHandles(s,WIDTH,HEIGHT,mapTime),n=s.lattice.res;if(!hs.length){drawGizmo(s,k);return;}let d='';
    for(const h of hs)for(let a=0;a<3;a++){if(h.ijk[a]+1>=n)continue;const ijk=[...h.ijk];ijk[a]++;const o=hs[(ijk[0]*n+ijk[1])*n+ijk[2]];if(h.front&&o.front)d+=`M${h.x.toFixed(1)},${h.y.toFixed(1)}L${o.x.toFixed(1)},${o.y.toFixed(1)}`;}
    overlay.append(svg('path',{class:'lat',d}));
    for(const h of hs)if(h.front){const c=svg('circle',{class:'lpt'+(mapDrag?.kind==='lat'&&mapDrag.h===h.id?' on':''),cx:h.x,cy:h.y,r:6*k});c.dataset.lattice=h.id;overlay.append(c);}
    drawGizmo(s,k);return;}
  if(s.cols>1||s.rows>1){let d='';for(let j=0;j<=s.rows;j++){d+='M';for(let i=0;i<=16;i++)d+=P(mapping.pointAt(s,i/16,j/s.rows))+' ';}for(let i=0;i<=s.cols;i++){d+='M';for(let j=0;j<=16;j++)d+=P(mapping.pointAt(s,i/s.cols,j/16))+' ';}overlay.append(svg('path',{class:'mesh',d}));}
  const w=s.cols+1,cornerIdx=new Set([0,s.cols,s.rows*w,s.rows*w+s.cols]);
  s.pts.forEach((p,i)=>{const c=svg('circle',{class:'pt'+(cornerIdx.has(i)?' corner':'')+(i===mapPt?' on':''),cx:p[0]*WIDTH,cy:p[1]*HEIGHT,r:(cornerIdx.has(i)?7:5.5)*k});c.dataset.point=i;overlay.append(c);});
  if(mapSnapAt)overlay.append(svg('circle',{class:'snap',cx:mapSnapAt[0]*WIDTH,cy:mapSnapAt[1]*HEIGHT,r:12*k}));
}
new ResizeObserver(()=>renderOverlay()).observe(preview);
const normPoint=ev=>{const r=preview.getBoundingClientRect();return [(ev.clientX-r.left)/r.width,(ev.clientY-r.top)/r.height];};
const round4=v=>Math.round(v*10000)/10000;
overlay.addEventListener('pointerdown',ev=>{
  if(!mapMode){startObjectGizmo(ev);return;}
  if(![0,2].includes(ev.button))return;ev.preventDefault();const [x,y]=normPoint(ev),r=preview.getBoundingClientRect(),m=curMap();
  const s=selSurface();if(s?.kind==='3d'){
    if(gizOn(s)){const px=[x*WIDTH,y*HEIGHT],G=map3d.gizmo(s,mapGiz.target,WIDTH,HEIGHT,mapTime),h=G.front&&map3d.gizmoHit(G,mapGiz.tool,px[0],px[1],12*WIDTH/r.width);
      if(h){mapDrag={kind:'giz',id:s.id,h,target:mapGiz.target,p0:px,s0:clone(s)};overlay.setPointerCapture(ev.pointerId);renderOverlay();return;}}
    if(tagMode&&ev.button===0){const k=map3d.pickPart(s,WIDTH,HEIGHT,x*WIDTH,y*HEIGHT,mapTime);if(k<0)return;const v=tagMode==='erase'?0:map3d.TAGS.indexOf(tagMode)+1;
      mapEdit(X=>{const t=X.surfaces.find(u=>u.id===s.id),rest=(t.tags||[]).filter(e=>e[0]!==k);t.tags=v?[...rest,[k,v]]:rest;if(!t.tags.length)delete t.tags;},v?`Tagged part ${tagMode}`:'Removed part tag');return;}
    if(calibMode){let ch=null,cb=14;for(const h of map3d.calibHandles(s,WIDTH,HEIGHT,mapTime)){const d=Math.hypot((h.tx/WIDTH-x)*r.width,(h.ty/HEIGHT-y)*r.height);if(d<cb){cb=d;ch=h;}}
      if(ch&&ev.button===2){mapEdit(X=>{const t=X.surfaces.find(v=>v.id===s.id);t.calib.pts.splice(ch.i,1);if(t.calib.pts.length<6)t.calib.use=false;},'Removed calibration point');return;}
      if(ch){mapDrag={kind:'cal',id:s.id,i:ch.i};overlay.setPointerCapture(ev.pointerId);renderOverlay();return;}
      const q=ev.button===0&&map3d.pickPoint(s,WIDTH,HEIGHT,x*WIDTH,y*HEIGHT,mapTime);
      if(q){const n=s.calib?.pts.length||0;if(n>=24){message('Calibration holds up to 24 points',true);return;}
        live(st=>{const t=st.mapping.surfaces.find(v=>v.id===s.id);t.calib={use:false,...t.calib,pts:[...(t.calib?.pts||[]),{q:q.map(v=>+v.toFixed(6)),t:[round4(x),round4(y)]}]};});
        mapDrag={kind:'cal',id:s.id,i:n};overlay.setPointerCapture(ev.pointerId);renderOverlay();return;}}
    let lh=null,best=14;for(const h of map3d.latticeHandles(s,WIDTH,HEIGHT,mapTime)){const d=Math.hypot((h.x/WIDTH-x)*r.width,(h.y/HEIGHT-y)*r.height);if(h.front&&d<best){best=d;lh=h;}}
    if(lh){mapDrag={kind:'lat',id:s.id,h:lh.id,depth:lh.depth,x,y,d0:[...s.lattice.d]};overlay.setPointerCapture(ev.pointerId);renderOverlay();return;}
    mapDrag={kind:'camera',id:s.id,x,y,camera:clone(s.camera),pan:ev.shiftKey||ev.button===2};overlay.setPointerCapture(ev.pointerId);return;}let hit=-1;
  if(s&&flatSurface(s)){let best=16;s.pts.forEach((p,i)=>{const d=Math.hypot((p[0]-x)*r.width,(p[1]-y)*r.height);if(d<best){best=d;hit=i;}});}
  if(hit>=0){mapPt=hit;mapDrag={kind:'pt',id:s.id,i:hit};}
  else{
    const under=[...m.surfaces].reverse().find(t=>flatSurface(t)&&mapping.inside(t,x,y));
    if(!under){mapSel=null;mapPt=-1;renderMapPanel();renderOverlay();return;}
    mapSel=under.id;mapPt=-1;mapDrag={kind:'move',id:under.id,x,y,pts:clone(under.pts)};renderMapPanel();
  }
  overlay.setPointerCapture(ev.pointerId);renderOverlay();
});
overlay.addEventListener('pointermove',ev=>{
  if(!mapDrag)return;const [x,y]=normPoint(ev);
  const snapOn=mapSnap&&!ev.altKey,box=preview.getBoundingClientRect();mapSnapAt=null;
  live(st=>{const t=st.mapping?.surfaces.find(s=>s.id===mapDrag.id);if(!t)return;
    if(mapDrag.kind==='giz'){t[mapDrag.target==='box'?'box':'xf']=map3d.gizmoDrag(mapDrag.s0,mapDrag.target,mapDrag.h,mapDrag.p0,[x*WIDTH,y*HEIGHT],WIDTH,HEIGHT,mapTime);return;}
    if(mapDrag.kind==='cal'){if(t.calib?.pts[mapDrag.i])t.calib.pts[mapDrag.i].t=[round4(Math.max(-1,Math.min(2,x))),round4(Math.max(-1,Math.min(2,y)))];return;}
    if(mapDrag.kind==='lat'){t.lattice.d=map3d.latticeDrag(t,mapDrag.d0,mapDrag.h,mapDrag.depth,(x-mapDrag.x)*WIDTH,(y-mapDrag.y)*HEIGHT,WIDTH,HEIGHT,mapTime);return;}
    if(mapDrag.kind==='camera'){const c=mapDrag.camera,dx=x-mapDrag.x,dy=y-mapDrag.y;t.trackOn=false;if(mapDrag.pan){t.camera.panX=Math.max(-2,Math.min(2,c.panX+dx));t.camera.panY=Math.max(-2,Math.min(2,c.panY-dy));}else{t.camera.yaw=c.yaw-dx*180;t.camera.pitch=Math.max(-89,Math.min(89,c.pitch+dy*180));}return;}
    const targets=snapOn?snapTargets(st.mapping,t.id):[];
    if(mapDrag.kind==='pt'){let p=[x,y];const q=snapOn&&snapPoint(p,targets,box);if(q){p=q;mapSnapAt=q;}t.pts[mapDrag.i]=[round4(Math.max(-1,Math.min(2,p[0]))),round4(Math.max(-1,Math.min(2,p[1])))];}
    else{let dx=x-mapDrag.x,dy=y-mapDrag.y;
      if(snapOn){let best=null;for(const [a,b] of mapDrag.pts){const p=[a+dx,b+dy],q=snapPoint(p,targets,box);if(q){const d=Math.hypot((q[0]-p[0])*box.width,(q[1]-p[1])*box.height);if(!best||d<best.d)best={d,q,ox:q[0]-p[0],oy:q[1]-p[1]};}}
        if(best){dx+=best.ox;dy+=best.oy;mapSnapAt=best.q;}}
      t.pts=mapDrag.pts.map(([a,b])=>[round4(a+dx),round4(b+dy)]);}});
  renderOverlay();
});
overlay.addEventListener('contextmenu',e=>e.preventDefault());
let mapWheel;overlay.addEventListener('wheel',e=>{const s=selSurface();if(s?.kind!=='3d')return;e.preventDefault();live(st=>{const t=st.mapping.surfaces.find(v=>v.id===s.id);t.trackOn=false;if(e.shiftKey)t.camera.distance=Math.max(.001,Math.min(100000,t.camera.distance*Math.exp(e.deltaY*.001)));else t.camera.focal=Math.max(10,Math.min(200,t.camera.focal*Math.exp(-e.deltaY*.001)));});clearTimeout(mapWheel);mapWheel=setTimeout(()=>liveCommit('Projector zoom'),200);},{passive:false});
const endMapDrag=()=>{if(mapDrag){const k=mapDrag.kind;mapDrag=null;mapSnapAt=null;renderOverlay();if(liveBefore)liveCommit(k==='pt'?'Moved mapping point':k==='lat'?'Moved lattice point':k==='giz'?'Gizmo transform':k==='cal'?'Moved calibration point':k==='camera'?'Moved projector':'Moved surface');}};
overlay.addEventListener('pointerup',endMapDrag);overlay.addEventListener('pointercancel',endMapDrag);
// Cues: saved Animate + Post FX looks on a 3D surface, launched by click, keys 1–9 or MIDI notes 36–44 (C1 up), crossfading.
// With Autopilot on, a cue holds for one phrase and the choreographer then carries on.
let cueLast=-1,calibMode=false,tagMode=null;
// Phone remote: Master/Blackout scale every surface; Autopilot, Next look, Tap and the cues act on the 3D surfaces.
// Without a mapped 3D surface Autopilot and Next look drive the studio's Autopilot; a description always creates a studio look.
const remote={links:new Set(),local:null,pending:null,master:1,black:false,sent:0};
function remoteState(){const ss=(state.mapping?.surfaces||[]).filter(s=>s.kind==='3d'),s=ss.find(x=>x.id===mapSel)||ss[0],S=s&&map3d.autoStatus(s.id),SEC={intro:'Intro',build:'Build',drop:'Drop',break:'Break'};
  return {t:'state',surfaces:ss.length,auto:!!s?.fx?.auto?.on,look:S?.look||(s?map3d.FX_KEYS.filter(k=>s.fx?.[k]?.on).join(' + ')||'No effect':''),section:S?SEC[S.section]||'':'',bpm:clock.bpm,cues:(s?.cues||[]).map(c=>c.name),cue:cueLast,master:remote.master,black:remote.black,
    studio:{live:ap.live,section:ap.live?AP_SECTION[pilot.section]||'':'',last:ap.last||'',prompt:ap.prompt||''},examples:autopilot.EXAMPLES.slice(0,6)};}
function remoteSend(){if(!remote.links.size)return;const m=remoteState();remote.sent=performance.now();for(const L of remote.links)L.send(m);}
function remoteDo(m){const ss=()=>(state.mapping?.surfaces||[]).filter(s=>s.kind==='3d');
  if(m.t==='state')return;
  if(m.t==='master')remote.master=Math.min(1,Math.max(0,+m.v||0));
  else if(m.t==='black'){remote.black=!!m.on;message(remote.black?'Blackout':'Blackout off');}
  else if(m.t==='tap')clockTap();
  else if(m.t==='next'){for(const s of ss())map3d.autoNext(s.id);if(!ss().length||ap.live){if(ap.live)apChange(apKind(),2,ap.changes,true);else apStart();}message('Next look');}
  else if(m.t==='prompt'||m.t==='surprise'){const t=m.t==='surprise'?autopilot.write({energy:35+Math.random()*50,seed:(Math.random()*1e9)|0,prev:ap.prompt}):String(m.text||'').replace(/\s+/g,' ').trim().slice(0,300);
    if(t){if(!ap.live){pilot.reset();ap.live=true;ap.hold=false;}apCreate(t);message(`Remote: “${t}”`);}}
  else if(m.t==='auto'&&!ss().length){if(m.on)apStart();else apStop();message(`Autopilot ${m.on?'on':'off'}`);}
  else if(m.t==='auto')mapEdit(x=>{for(const t of x.surfaces)if(t.kind==='3d')t.fx={...t.fx,auto:{...t.fx.auto,on:!!m.on}};},`Animate autopilot ${m.on?'on':'off'}`);
  else if(m.t==='cue'&&Number.isInteger(m.i))launchCue(m.i);
  remoteSend();}
function remoteAdd(L){L.onmessage=remoteDo;remote.links.add(L);}
if(!AUDITION)try{remote.local=localLink();remoteAdd(remote.local);}catch{}
// Every surface's opacity times the remote's Master (0 while Blacked out).
const remoteDim=m=>remote.black||remote.master<1?{...m,surfaces:m.surfaces.map(s=>({...s,opacity:s.opacity*(remote.black?0:remote.master)}))}:m;
function launchCue(i){const ss=(state.mapping?.surfaces||[]).filter(s=>s.kind==='3d'&&s.cues?.[i]);if(!ss.length)return false;cueLast=i;
  for(const s of ss)if(s.fx.auto?.on)map3d.autoCue(s.id,s.cues[i].fx,s.cues[i].name);
  mapEdit(x=>{for(const t of x.surfaces)if(t.kind==='3d'&&t.cues?.[i]){const c=t.cues[i];t.post=clone(c.post);
    if(!t.fx.auto?.on){const f={...clone(c.fx),auto:t.fx.auto,repick:t.fx.repick};for(const k of map3d.FX_KEYS)f[k]={...f[k],fade:true};t.fx=map3d.cleanFx(f);}}},`Cue ${i+1}: ${ss[0].cues[i].name}`);
  remoteSend?.();return true;}
sensors.onMidiMessage(m=>{if(m.kind==='on'&&m.num>=36&&m.num<=44&&state.mapping?.on)launchCue(m.num-36);});
function mapKey(e){
  if(!mapMode||!mapSel)return false;const s=selSurface();if(!s)return false;
  const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if(d&&flatSurface(s)){e.preventDefault();const st=(e.shiftKey?10:1);mapEdit(x=>{const t=x.surfaces.find(y=>y.id===s.id);const idx=mapPt>=0?[mapPt]:t.pts.map((_,i)=>i);for(const i of idx)t.pts[i]=[round4(t.pts[i][0]+d[0]*st/WIDTH),round4(t.pts[i][1]+d[1]*st/HEIGHT)];},'Nudged mapping');return true;}
  const gk={w:'move',e:'rotate',r:'scale',q:null}[e.key.toLowerCase()];
  if(s.kind==='3d'&&gk!==undefined&&!e.metaKey&&!e.ctrlKey&&!e.altKey){e.preventDefault();setGizmo(gk,mapGiz.target==='box'&&s.projection!=='box'?'object':mapGiz.target);return true;}
  if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();mapEdit(x=>{x.surfaces=x.surfaces.filter(y=>y.id!==s.id);},'Deleted surface');return true;}
  if(e.key==='Escape'){mapPt=-1;renderOverlay();return true;}
  return false;
}

// ---------- autopilot ----------
// Ported from the original Audiograph: it listens for the song's sections (breakdown, groove, build-up, drop) and at
// each one slowly crossfades to a fitting variation. Colours / Mood restyle your own layers. Everything runs its own
// stack of 1–3 layers in four fixed layers: a new look warms up out of sight and then fades in while the old one fades
// out, so a change never rebuilds the graph or starts new engines. Full rebuilds (drops) dissolve from the last frame.
const AP_KEY='agpro.autopilot';
const ap={prompt:'',changes:'everything',layers:'auto',every:24,match:85,trigger:'song',level:40,gap:4,live:false,hold:false,write:false,last:''};
const tm=new TemplateMorph();
try{tm.configure(JSON.parse(localStorage.getItem('agpro.templateMorph')||'{}'));}catch(error){message('Preset Morph settings: '+error.message,true);}
let tmNode=null,tmStatusT=0;
function tmSave(){try{localStorage.setItem('agpro.templateMorph',JSON.stringify(tm.settings()));}catch(error){message('Preset Morph settings: '+error.message,true);}}
function tmEnsure(){
  apStop();apTrans=null;apWant=null;apTweens.clear();clearTimeout(apTyping);
  let n=tmNode&&findNode(tmNode);if(n?.type==='templateMorph')return n;
  const pair=tm.pair(),g=chain('Template Morph',[['audioIn',{}],['templateMorph',{from:pair.from,to:pair.to,mix:pair.mix*100}],['output',{}]]);
  nextFade=2.5;
  importProject({...clone(state),layers:[g]},'Preset Morph (Undo restores your scene)');
  n=g.nodes.find(n=>n.type==='templateMorph');tmNode=n.id;return findNode(tmNode);
}
function tmSetPair(){
  const n=tmEnsure(),p=tm.pair();Object.assign(n.props,{from:p.from,to:p.to,mix:p.mix*100});
  if(paused)draw(elapsed);tmStatus();return p;
}
function tmStart(){tmEnsure();apStop();clearTimeout(apTyping);tm.start(A.beat);tmStatus();}
function tmApply(){
  const n=tmNode&&findNode(tmNode);if(!n)throw Error('Start or scrub Preset Morph first');
  const e=engines.get(n.id);if(!e||e.status!=='ready')throw Error('Wait for the template renderer to start');
  const blend=e.templateBlend(n.props.from,n.props.to,n.props.mix/100),kept=blend.layers.filter(l=>l.opacity>.01);
  tm.playing=false;
  if(kept.length>LIMITS.emitters){message('Applied as an editable Preset Morph node (this blend has more than 8 renderers)');tmStatus();return true;}
  const P={name:'Morphed templates',bg:'#000000',layers:kept.map(l=>({layout:l.layout,opacity:l.opacity,
    look:{...lookDiff(e.w,l.params),...(l.layout==='custom'?{customFnX:l.params.customFnX,customFnY:l.params.customFnY}:{})}})),postFx:blend.postFx};
  const next=validate({...clone(state),layers:presetGraph(P)});nextFade=1;importProject(next,'Applied Preset Morph to editable nodes');tmNode=null;tmStatus();
  return true;
}
function tmStatus(){
  const label=document.querySelector('[data-property=tmStatus]'),p=tm.pair();
  if(label)label.textContent=`${p.from} → ${p.to} · ${Math.round(p.mix*100)}%${tm.playing?' · playing':''}`;
  const knob=document.querySelector('[data-property=tmMix]');knob?.show?.(tm.progress());
  document.querySelector('[data-property=tmPlay]')?.setValue?.(tm.playing);
}
function tmStep(dt){
  if(!tm.playing)return;
  const n=tmNode&&findNode(tmNode);if(!n||n.type!=='templateMorph'){tm.playing=false;return;}
  const p=tm.step(dt,A.beat);Object.assign(n.props,{from:p.from,to:p.to,mix:p.mix*100});
  if((tmStatusT+=dt)>.15){tmStatusT=0;tmStatus();}
}
// Switch on: the song's sections (and Every), or hits in the bass, the beat, the highs or the loudness.
const AP_TRIGGERS=['song','bass','beat','high','full'];
try{const s=JSON.parse(localStorage.getItem(AP_KEY)||'{}');if(s.v!==2){delete s.changes;delete s.match;delete s.every;delete s.fade;}Object.assign(ap,s,{live:false,hold:false});}catch{}
if(!['colors','mood','everything'].includes(ap.changes))ap.changes='everything';
if(!['auto','1','2','3'].includes(String(ap.layers)))ap.layers='auto';
ap.every=Math.max(8,Math.min(60,+ap.every||24));
if(!AP_TRIGGERS.includes(ap.trigger))ap.trigger='song';ap.level=Math.max(0,Math.min(100,Number.isFinite(+ap.level)?+ap.level:40));ap.gap=Math.max(1,Math.min(30,+ap.gap||4));
const pilot=new Pilot(),gen=new Generator(),apTweens=new Map(),apSlots=[0,1,2,3].map(()=>({role:-1,layer:null,f0:0}));
let apTrans=null,apPending=null,apWant=null,apVibeFor=null,apTyping=0;
function apRefreshInspiration(){
  clearTimeout(apInspirationTimer);
  const id=++apInspirationRequest;
  apInspiration={...apInspiration,state:'loading'};
  apInspirationTimer=setTimeout(async()=>{
    try{
      await ensureTemplates();if(id!==apInspirationRequest)return;
      if(!apInspirationWorker){
        apInspirationWorker=new Worker(new URL('./inspiration-worker.js?v=native-v1',import.meta.url),{type:'module'});
        apInspirationWorker.onmessage=({data})=>{
          if(data.id!==apInspirationRequest||data.revision!==compositionRevision)return;
          apInspiration={...data,state:data.errors.length?'partial':'ready'};
          if(data.errors.length){console.error('Autopilot references',data.errors);message('Design references: '+data.errors[0],true);}
        };
        apInspirationWorker.onerror=event=>{
          const error=event.message||'Template analysis worker failed';
          apInspiration={...apInspiration,state:'error',errors:[error]};
          console.error('Autopilot references',error);message('Design references: '+error,true);
          apInspirationWorker.terminate();apInspirationWorker=null;
        };
      }
      apInspirationWorker.postMessage({id,revision:compositionRevision,names:ORIGINAL_NAMES});
    }catch(error){
      apInspiration={...apInspiration,state:'error',errors:[error.message]};
      console.error('Autopilot references',error);message('Design references: '+error.message,true);
    }
  },150);
}
function apSave(){try{localStorage.setItem(AP_KEY,JSON.stringify({v:2,prompt:ap.prompt,changes:ap.changes,layers:ap.layers,every:ap.every,match:ap.match,trigger:ap.trigger,level:ap.level,gap:ap.gap,write:ap.write}));}catch{}}
const AP_SECTION={waiting:'Waiting for music…',calm:'Breakdown',groove:'Groove',build:'Build-up',drop:'Drop',phrase:'New phrase'};
const AP_PARTS=['a','r','p','y','s','o'],apIds=k=>({g:'ap-L'+k,a:'ap-a'+k,r:'ap-r'+k,p:'ap-p'+k,y:'ap-y'+k,s:'ap-s'+k,o:'ap-o'+k});
const apLayer=k=>state.layers.find(g=>g.id==='ap-L'+k);
const apNode=(k,key)=>apLayer(k)?.nodes.find(n=>n.id===apIds(k)[key]);
const apIsSlots=()=>state.layers.length===4&&[0,1,2,3].every(k=>AP_PARTS.every(x=>apNode(k,x)));
const apBusy=()=>!!(apSelecting||apTrans?.warm.length||apWant&&!apTrans);
// The original's look generator runs inside any ready engine frame.
function apWin(){
  for(const e of engines.values())if(e.status==='ready'&&e.w?.agAI)return e.w;
  if(![...engines.values()].some(e=>e.status==='starting'))engineFor('__fx');
  return null;
}
function apSlotLayer(k){
  const id=apIds(k),y=60+k*30,mk=(type,nid,x,props)=>({...node(type,40+x,y,props),id:nid});
  return {id:id.g,name:'Autopilot '+(k+1),visible:true,opacity:0,blend:k?'screen':'source-over',
    nodes:[mk('audioIn',id.a,0,{}),mk('waveform2d',id.r,220,{mode:'circle'}),mk('palette',id.p,440,{}),mk('symmetry',id.y,660,{mode:'none'}),mk('spin',id.s,880,{spin:0}),mk('output',id.o,1100,{})],
    edges:[{from:id.a,out:'audio',to:id.r,input:'audio'},{from:id.r,out:'shape',to:id.p,input:'shape'},{from:id.p,out:'shape',to:id.y,input:'shape'},{from:id.y,out:'shape',to:id.s,input:'shape'},{from:id.s,out:'shape',to:id.o,input:'image'}]};
}
function apEmptyLayer(k){
  const g=apSlotLayer(k),r=g.nodes.find(n=>n.id===apIds(k).r);
  r.type='palette';r.props=defaults('palette');
  g.edges=g.edges.filter(e=>e.to!==r.id);
  return g;
}
// Everything needs its four layers: the first time they replace the project (one undo step).
function apEnsure(){
  if(apIsSlots()){
    // A saved Autopilot project: its visible layers become the stack again.
    if(!apSlots.some(s=>s.role>=0)){let role=0;for(let k=0;k<4;k++){const g=apLayer(k),r=apNode(k,'r'),s=apNode(k,'s');
      if(g.visible&&g.opacity>.01&&role<4)apSlots[k]={role:role++,layer:{layout:autopilot.isImageVisual(r.type)||r.type==='shader'?r.type:r.type==='cloner'?'simcloner':r.props.mode,
        params:{...r.props.look},opacity:g.opacity*100,spin:(s.props.spin||0)*(s.props.dir==='left'?-1:1),speed:s.props.speed||1,
        ...(r.type==='shader'||s.type==='map'?{synthesized:true}:{})},f0:0};}}
    return true;
  }
  apTrans=null;apTweens.clear();for(const s of apSlots)Object.assign(s,{role:-1,layer:null,f0:0});
  const outgoing=state.layers.filter(g=>g.visible&&g.opacity>.001),layers=[0,1,2,3].map(apEmptyLayer);
  for(const [k,g] of outgoing.entries()){
    const aliases=apEmptyLayer(k),copy=clone(g),output=copy.nodes.findLast(n=>n.type==='output');
    if(output){const old=output.id;output.id=apIds(k).o;for(const edge of copy.edges)if(edge.to===old)edge.to=output.id;}
    layers[k]={...copy,id:aliases.id,nodes:[...copy.nodes,...aliases.nodes.filter(n=>!output||n.type!=='output')]};
  }
  if(!attempt(()=>importProject({...clone(state),layers},'Autopilot: its own four layers')))return false;
  for(const [k,g] of outgoing.entries())apSlots[k]={role:k,layer:{layout:'existing',params:{},opacity:g.opacity*100,
    spin:0,speed:1,synthesized:true},f0:0};
  fade=null;nextFade=0;fadeSigState=state;fadeSig=drawSig(state);
  engineFor('__fx');
  return true;
}
// Original layer parameters → a look the project can store (only what differs from the defaults).
const LOOK_TOKEN=/^[A-Za-z0-9#_.-]{0,24}$/,LOOK_KEY=/^[a-zA-Z0-9_]{1,40}$/;
function lookValue(x,inner){
  if(typeof x==='number')return Number.isFinite(x)&&Math.abs(x)<=1e6;if(typeof x==='boolean')return true;if(typeof x==='string')return LOOK_TOKEN.test(x);
  if(Array.isArray(x))return !inner&&x.length<=16&&x.every(y=>(typeof y==='number'&&Number.isFinite(y))||(typeof y==='string'&&LOOK_TOKEN.test(y)));
  return false;
}
function lookDiff(w,p){
  const d=w.getDefaultLayerParams(),out={};
  for(const [k,v] of Object.entries(p)){
    if(Object.keys(out).length>=190)break;
    if(!LOOK_KEY.test(k)||k==='customFnX'||k==='customFnY'||JSON.stringify(v)===JSON.stringify(d[k]))continue;
    if((k==='_postFx'||k==='_sim')&&v&&typeof v==='object'&&!Array.isArray(v)){const o={};for(const [a,b] of Object.entries(v))if(LOOK_KEY.test(a)&&lookValue(b,true))o[a]=b;out[k]=o;}
    else if(lookValue(v))out[k]=v;
  }
  return out;
}
const apColorsOf=p=>(p._colorMode==='solid'?[p._solidColor]:p._toneStops||[]).filter(c=>/^#[0-9a-f]{6}/i.test(c||''));
// Palette props for a colour list (the original fades quiet tones through the first stop's alpha).
function apPalette(colors){
  const cs=colors.slice(0,MAX_STOPS),a=cs[0].length>7?parseInt(cs[0].slice(7,9),16)/255:1,hex=c=>c.slice(0,7).toLowerCase();
  return {mode:cs.length>1?'toneramp':'solid',stops:cs.map(c=>({c:hex(c),auto:false})),fade:Math.round(a*20)/20,solid:hex(cs[Math.min(2,cs.length-1)])};
}
const apSpin=v=>Math.max(-5,Math.min(5,Math.round((+v||0)*10)/10));
// A new look in slot k: the renderer switches mode in place (same engine); the layer stays invisible until it is warm.
let apEnergy=50,apSection='groove';
function apMakeGraph(w,k,l,role,seed){
  const g=apSlotLayer(k),ids=apIds(k),part=key=>g.nodes.find(n=>n.id===ids[key]),r=part('r'),cl=l.layout==='simcloner',image=autopilot.isImageVisual(l.layout);
  const type=cl?'cloner':image?l.layout:Object.keys(MODES).find(t=>MODES[t].some(m=>m[0]===l.layout))||'waveform2d';
  // A Cloner look is rigged like the Cloned template (objects, light, sound effector, material); apWire builds the rig.
  const rig=cl?clonerRig({energy:apEnergy,seed,preview:true}):null;
  r.type=type;r.props=cl?{...defaults('cloner'),...rig.props,opts:{...defaults('cloner').opts,...rig.props.opts}}:
    image?{...defaults(type),...autopilot.imageVisualProps(type,role===0?(l.recipe&&ap.write?'':ap.prompt):'')}:{...defaults(type),mode:l.layout,look:lookDiff(w,l.params),...geoFromLook(l.params)};
  if(type==='gpuParticles'&&l.layout==='simparticles')r.props.space=
    role===0&&l.recipe&&ap.write||autopilot.particleBrief(role===0?ap.prompt:'').mesh||/\b3d\b|three.dimensional|volumetric/i.test(ap.prompt)?'3d':'2d';
  const cs=apColorsOf(l.params);if(cs.length)Object.assign(part('p').props,apPalette(cs));
  const sym=l.params._symmetryMode;part('y').props.mode=['x','y','xy','r3','r4','r6','r8'].includes(sym)?sym:'none';
  Object.assign(part('s').props,{...spinProps(apSpin(l.spin)),speed:Math.max(.1,Math.min(5,+l.speed||1))});
  const cur=apDecorate(g,k,role,rig,seed,l.taste?.features,l.recipe);
  if(type==='gpuParticles'&&l.layout==='simparticles'&&role===0&&l.recipe&&ap.write)
    r.props.opts={...r.props.opts,pSpSpeed:0,pSpTrail:44,pSpAmount:80,pSpSize:7};
  canonicalGraph(g,ids.r);g.visible=true;g.opacity=l.opacity/100;g.blend=role?'screen':'source-over';
  return {graph:g,rig,curated:cur.picks||[]};
}
function apAssign(w,k,l,role,opacity=.001){
  const prepared=l.prepared||apMakeGraph(w,k,l,role,(Math.random()*1e9)|0),g=apLayer(k);
  Object.assign(g,slotGraph(prepared.graph,k));
  const r=apNode(k,'r');
  for(const key of apTweens.keys())if(key.startsWith(g.id+'|'))apTweens.delete(key);
  // The base look also gets what the description asks for (drivers, masks, post FX), rebuilt from the slot's own nodes each time so it never piles up.
  const wired=role===0?ap.prompt:null;
  g.visible=prepared.graph.visible;g.opacity=opacity;g.blend=prepared.graph.blend;
  apSlots[k]={role,layer:l,f0:engines.get(r.id)?.frames||0,born:frame,
    frames:Object.fromEntries(g.nodes.map(n=>[n.id,engines.get(n.id)?.frames||0])),
    wired,curated:prepared.curated,rig:prepared.rig};
  reconcile();
}
function apComposeNative(){
  if(apInspiration.state==='idle')apRefreshInspiration();
  const seed=crypto.getRandomValues(new Uint32Array(1))[0];
  const first=composeNative({seed,energy:apEnergy,language:apInspiration.language,history:gen.primaryHist,webgpu:!!navigator.gpu});
  const count=ap.layers==='auto'?(['architecture','ribbons','sculpture','surface'].includes(first.family)?2:1):+ap.layers;
  const roles=Array.from({length:count},(_,role)=>{
    const spec=role?composeNative({seed,energy:apEnergy,language:apInspiration.language,family:first.family,role}):first;
    if(role){spec.colors=first.colors;for(const n of spec.graph.nodes){
      if(n.type==='palette')n.props.stops=first.colors.map(c=>({c,auto:false}));
      if(n.type==='attractor')n.props.color=first.colors[2];
    }}
    const id=apIds(role),graph=spec.graph,names=new Map(graph.nodes.map((n,i)=>[n.id,id.r+'-n'+i]));
    for(const [key,value] of Object.entries(spec.ids))names.set(value,id[key]);
    for(const n of graph.nodes)n.id=names.get(n.id);
    for(const edge of graph.edges){edge.from=names.get(edge.from);edge.to=names.get(edge.to);}
    graph.id=id.g;
    const render=graph.nodes.find(n=>n.id===id.r);
    const layout=render.type==='cloner'?'simcloner':render.props.mode||render.type;
    return {fresh:true,layer:{layout,params:{_colorMode:'toneramp',_toneStops:spec.colors},opacity:graph.opacity*100,
      spin:0,speed:1,synthesized:true,prepared:{graph:validate({format:'audiograph-pro',version:VERSION,layers:[graph]}).layers[0],
        curated:graph.nodes.map(n=>n.type).filter(type=>Object.hasOwn(CURATOR_VOCAB,type))}}};
  });
  gen.scene=null;gen.primaryHist.push(first.family);if(gen.primaryHist.length>12)gen.primaryHist.shift();
  return {roles,stagger:roles.map(()=>0),spec:{colors:first.colors},scene:{label:first.name},
    native:{seed,family:first.family,frameScale:first.frameScale,spatial:first.spatial,camera:first.camera}};
}
function apDecorate(g,k,role,rig,seed,preferred=[],recipe=null){
  const base=apSlotLayer(k),keep=new Map(g.nodes.map(n=>[n.id,n]));g.nodes=base.nodes.map(n=>keep.get(n.id)||n);g.edges=base.edges;
  const rr=g.nodes.find(n=>n.id===apIds(k).r);
  const id=apIds(k),prompt=role===0?(recipe&&ap.write?'':ap.prompt):'',
    emission=prompt||(!role&&(gen.scene?.id==='surface'||recipe&&ap.write&&rr.props.mode==='simparticles')?'particles flow across the surface of a torus, no floor':'');
  if(autopilot.isImageVisual(rr.type))g.edges=[
    {from:id.a,out:'audio',to:id.r,input:'audio'},{from:id.r,out:'image',to:id.p,input:'shape'},{from:id.p,out:'shape',to:id.o,input:'image'}];
  if(rr.type==='gpuParticles'&&rr.props.mode==='simparticles'){
    const {mesh,flat,collide,props}=autopilot.particleBrief(emission),def=defaults('gpuParticles');
    for(const key of ['particleSurfaceFlow','particleResponse','particleFloor','particleFloorSize','opts'])rr.props[key]=props[key]??def[key];
    if(mesh||flat){
      rr.props.space=mesh?'3d':'2d';
      const source={...node(mesh?'waveform3d':'waveform2d',rr.x,rr.y+170,mesh?{mode:mesh,render:'waveform',collide}:{mode:'circle'}),id:id.r+'-emit'};
      g.nodes.push(source);g.edges.push({from:id.a,out:'audio',to:source.id,input:'audio'},{from:source.id,out:mesh?'object':'shape',to:id.r,input:'emit'});
    }
  }
  if(rig){const id=apIds(k),add=(type,props,x,y)=>{const n={...node(type,rr.x+x,rr.y+y,{...defaults(type),...props}),id:`${id.r}-${type}${g.nodes.length}`};g.nodes.push(n);return n;};
    rig.objects.forEach((m,i)=>{const o=add('waveform3d',{mode:m,render:'normal'},-10,170+i*120);g.edges.push({from:o.id,out:'object',to:rr.id,input:i?'object2':'object'});});
    const link=g.edges.find(e=>e.from===rr.id&&e.out==='shape');let prev=rr;
    rig.chain.forEach(([type,props],i)=>{const n=add(type,props,40+i*60,-150);g.edges.push({from:prev.id,out:'shape',to:n.id,input:'shape'});prev=n;});
    if(link)link.from=prev.id;}
  if(rr.type==='waveform3d'&&!/\b(wireframe|wire|lines|outline|points)\b/i.test(prompt)&&
    (recipe?.properties.render==='normal'||!recipe?.properties.render&&autopilot.rng(seed)()<.45)){
    rr.props.render='normal';let prev=rr;const link=g.edges.find(e=>e.from===rr.id&&e.out==='shape');
    for(const [type,props] of [['light',{key:125,ambient:100,shadow:30}],['material',{display:'solid',shading:'smooth',roughness:40,metallic:25,emission:0,surface:'palette',edges:'palette'}]]){
      const n={...node(type,rr.x+100,rr.y+180+g.nodes.length*8,props),id:`${id.r}-${type}${g.nodes.length}`};
      g.nodes.push(n);g.edges.push({from:prev.id,out:'shape',to:n.id,input:'shape'});prev=n;
    }
    if(link)link.from=prev.id;
  }
  // The Curator treats every layer of the stack: the base gets its motion, signature effect and finish, supports a quiet movement.
  const cur={section:apSection,role,preview:true,preferred,
    ...(recipe?{planned:recipePicks(recipe,{seed,energy:apEnergy,section:apSection})}:{})};
  autopilot.enhance(g,autopilot.parse(prompt),{seed,energy:apEnergy,match:ap.match,primary:role===0,curate:cur,typed:!ap.write});
  return cur;
}
function apWire(k,role){
  const g=apLayer(k),cur=apDecorate(g,k,role,apSlots[k].rig,(Math.random()*1e9)|0,[],apSlots[k].layer?.recipe);
  apSlots[k].curated=cur.picks||[];
  reconcile();return role===0?ap.prompt:null;
}
// A kept layer that changed role, or a new description, rewires in place.
function apRewire(){for(let k=0;k<4;k++){const sl=apSlots[k],want=sl.role===0?ap.prompt:null;if(apLayer(k)&&sl.role>=0&&!sl.layer?.composition&&!sl.layer?.synthesized&&(sl.wired??null)!==want)sl.wired=apWire(k,sl.role);}}
// Warm when its engine has drawn a few frames of the new look (simulations get a moment to fill the frame).
function apReady(k){
  const graph=apLayer(k),now=performance.now();
  if(!frameImages.has(graph.id))return false;
  const drawn=graph.nodes.map(n=>[n,engines.get(n.id)]).filter(([,e])=>e?.drawnAt&&now-e.drawnAt<500);
  if(!drawn.length)return frame-(apSlots[k].born||0)>=2&&
    (apNode(k,'r')?.type==='shader'||autopilot.isImageVisual(apNode(k,'r')?.type));
  return drawn.every(([n,e])=>{
    const sim=isSim(n.props.mode)&&n.type!=='cloner',gpu=sim||n.type==='cloner'||n.type==='waveform3d'&&n.props.render==='normal';
    return e.status==='ready'&&(!gpu||e.w?.agSim?.status?.()==='ready')&&
      e.frames-(apSlots[k].frames?.[n.id]||0)>=(sim?45:8);
  });
}
// Tween a property without touching the undo history (the change is the music's, not the user's).
function apTween(g,n,key,to,dur){
  const from=n.props[key];if(from===undefined||JSON.stringify(from)===JSON.stringify(to))return;
  apTweens.set(g.id+'|'+n.id+'|'+key,{n:n.id,key,from:clone(from),to,t:0,dur:Math.max(.05,dur),stops:Array.isArray(to),color:typeof to==='string'&&/^#[0-9a-f]{6}$/i.test(to)});
}
function apRecolor(g,colors,dur){
  if(!colors?.length)return;const to=apPalette(colors);
  for(const n of g.nodes)if(['attractor','polarPlot','cellular','epicycles','oscilloscope'].includes(n.type))
    apTween(g,n,'color',colors[Math.min(2,colors.length-1)].slice(0,7),dur);
  for(const n of g.nodes)if(n.type==='background'){apTween(g,n,'c1',colors[0].slice(0,7),dur);apTween(g,n,'c2',colors.at(-1).slice(0,7),dur);}
  for(const n of g.nodes)if(n.type==='palette'&&!g.edges.some(e=>e.to===n.id&&e.input!=='shape'&&e.input!=='image'&&e.input!=='visual')){
    if(n.props.mode==='solid')apTween(g,n,'solid',to.solid,dur);
    else{apTween(g,n,'stops',to.stops,dur);if(g.id.startsWith('ap-L'))apTween(g,n,'fade',to.fade,dur);}
  }
}
// Mood on your layers: shape knobs glide to the new look's values; spin keeps its direction unless the breakdown flips it.
const MOOD_GEO=new Set(['_amplify','_height','_twist','_wave','_bulge']);
function apMood(g,p,spinAmt,speed,dur,flip){
  const geo=geoFromLook(p);
  for(const n of g.nodes){
    const wired=k=>g.edges.some(e=>e.to===n.id&&e.input===k);
    if(TYPES[n.type].engine&&!isSim(n.props.mode)&&n.type!=='cloner')for(const [k,v] of Object.entries(geo)){const s=TYPES[n.type].props[k];if(s?.kind==='number'&&MOOD_GEO.has(s.key)&&!wired(k))apTween(g,n,k,v,dur);}
    if(n.type==='spin'&&!wired('spin')){const amt=apSpin(spinAmt*(flip||1));if(amt<0)n.props.dir=n.props.dir==='left'?'right':'left';apTween(g,n,'spin',Math.abs(amt),dur);if(!wired('speed'))apTween(g,n,'speed',speed,dur);}
  }
}
const apActive=()=>[0,1,2,3].filter(k=>apSlots[k].role>=0&&apLayer(k)).sort((a,b)=>apSlots[a].role-apSlots[b].role);
// Freeze the last frame on top; it fades out once the new looks are warm (see dissolveDraw).
function apSnapshot(dur,noHold=false,required=false){
  if((!dissolveOn&&!required)||!frame)return;
  fadeCtx.globalAlpha=1;fadeCtx.globalCompositeOperation='copy';fadeCtx.drawImage(preview,0,0,WIDTH,HEIGHT);fadeCtx.globalCompositeOperation='source-over';
  fade={t:0,hold:0,dur,noHold};
}
// New looks go into free layers and fade in over the old ones while those keep playing. With only one free layer
// (three new looks over a three-layer stack) they roll in one after another: the music never stops on a frozen frame.
function apSwap(w,roles,cur,free,dur){
  const fades=[],warm=[],later=[];
  for(const r of roles){
    const i=r.i,old=cur[i];
    if(r.fresh&&free.length){const k=free.shift();apAssign(w,k,r.layer,i);warm.push(k);fades.push({k,from:0,to:r.layer.opacity/100,st:r.st});
      if(old!==undefined){apSlots[old].role=-1;fades.push({k:old,from:apLayer(old).opacity,to:0,st:r.st,out:i});}}
    else if(r.fresh&&old===undefined)later.push(r);
    else{
      // Kept (or waiting for a free layer): the current look glides to the new colours in this role.
      if(r.fresh)later.push(r);
      const g=apLayer(old),l=apSlots[old].layer;l.params={...l.params,...recolorLook(l.params,r.colors)};l.opacity=r.layer.opacity;apSlots[old].role=i;
      if(!l.composition){apRecolor(g,r.colors,dur);g.blend=i?'screen':'source-over';}
      fades.push({k:old,from:g.opacity,to:l.opacity/100,st:0});
    }
  }
  return {fades,warm,later};
}
// Layers draw in role order (the base underneath, accents screened on top); an outgoing layer sits just above its
// replacement so the two crossfade. Only invisible or same-role layers change places, so nothing pops.
function apOrder(fades){
  const key=g=>{const k=+g.id.slice(4),r=apSlots[k]?.role,f=fades.find(f=>f.k===k&&f.out!==undefined);return r>=0?r*2:f?f.out*2+1:9;};
  if(!apIsSlots())return;
  const sorted=state.layers.slice().sort((a,b)=>key(a)-key(b));
  if(sorted.some((g,i)=>g!==state.layers[i])){state.layers.splice(0,state.layers.length,...sorted);renderLayers();}
}
// The next looks of a rolling change, once the previous fade has freed a layer.
function apRoll(T){
  const w=apWin();if(!w||!T.later?.length)return;
  const cur=[];for(let k=0;k<4;k++){const r=apSlots[k].role;if(r>=0)cur[r]=k;}
  const free=[0,1,2,3].filter(k=>apSlots[k].role<0&&apLayer(k)&&apLayer(k).opacity<=.001),dur=Math.max(2,Math.min(T.dur,5));
  const {fades,warm,later}=apSwap(w,T.later,cur,free,dur);apOrder(fades);
  apTrans={t:0,dur,fades,warm,wt:0,kind:T.kind,later};renderUI();
}
let apCount=0;
const apAuditioner=new Auditioner();
const apPlanner=new Planner({catalog:()=>featureCatalog(),onStatus:()=>queueMicrotask(apPlannerStatus)});
const apDesignKnowledge=new DesignKnowledge();
function apDesignCandidate(source,project){
  if(project.layers.length>LIMITS.layers)throw Error('Autopilot supports at most '+LIMITS.layers+' designed layers');
  if(ap.layers!=='auto'&&project.layers.filter(g=>g.visible&&g.opacity>0).length!==+ap.layers)
    throw Error('The design must preserve the explicitly selected layer count');
  const st={...source.st,roles:project.layers.map((graph,role)=>{
    const scaffold=apSlotLayer(role),ids=apIds(role),parts={};
    parts.r=graph.nodes.find(n=>(isEngine(n.type)||autopilot.isImageVisual(n.type))&&graph.edges.some(e=>e.from===n.id&&['shape','image'].includes(e.out)))||
      graph.nodes.find(n=>isEngine(n.type)||autopilot.isImageVisual(n.type));
    if(!parts.r)throw Error('Each Autopilot layer needs a visual renderer');
    for(const [key,type] of Object.entries({a:'audioIn',p:'palette',y:'symmetry',s:'spin',o:'output'})){
      parts[key]=graph.nodes.find(n=>n.type===type)||clone(scaffold.nodes.find(n=>n.id===ids[key]));
      if(!graph.nodes.includes(parts[key]))graph.nodes.push(parts[key]);
    }
    const names=new Map(graph.nodes.map((n,i)=>[n.id,ids.r+'-n'+i]));
    for(const [key,n] of Object.entries(parts))names.set(n.id,ids[key]);
    for(const n of graph.nodes)n.id=names.get(n.id);
    for(const e of graph.edges){e.from=names.get(e.from);e.to=names.get(e.to);}
    graph.id=ids.g;
    const original=source.st.roles[role]?.layer||source.st.roles[0].layer;
    const layout=parts.r.type==='cloner'?'simcloner':parts.r.props.mode||parts.r.type;
    return {fresh:true,layer:{...clone(original),layout,opacity:graph.opacity*100,
      ...(source.composition?{composition:clone(source.composition)}:{}),
      prepared:{graph:clone(graph),rig:null,curated:graph.nodes.map(n=>n.type).filter(type=>Object.hasOwn(CURATOR_VOCAB,type))}}};
  }),stagger:project.layers.map((_,i)=>i*.15)};
  return {...source,st,project:validate(project),fit3d:false};
}
let apSelecting=false,apSelectionSerial=0,apQuality=null,apPlanController=null;
async function apTemplates(){
  await ensureTemplates();
  if(compositionCache)return compositionCache;
  const revision=compositionRevision;
  const load=async(id,name,source,get)=>{
    try{
      const value=await get(),saved=SCENES.find(([title])=>title===name)?.[2];
      const project=validate(Array.isArray(value)?{format:'audiograph-pro',version:VERSION,layers:clone(value),settings:clone(saved||SCENE_DEFAULTS)}:clone(value));
      return indexTemplate({id,name,source,project});
    }catch(error){console.warn('Template could not be indexed',name,error);return {id,name,source,eligible:false,reason:error.message};}
  };
  const work=Promise.all([
    ...Object.keys(TEMPLATES).filter(name=>!RETIRED.has(name)).map(name=>{
      if(!compositionSources.has(name))compositionSources.set(name,load('builtin:'+name,name,'builtin',TEMPLATES[name]));
      return compositionSources.get(name);
    }),
    ...Object.entries(userTemplates()).map(([name,project])=>load('user:'+name,name,'user',()=>project))
  ]).then(entries=>{
    if(revision!==compositionRevision)return apTemplates();
    const failed=entries.filter(e=>!e.project);
    if(failed.length)message('Template library: '+failed.map(e=>e.name+': '+e.reason).join('; '),true);
    return entries;
  });
  compositionCache=work;
  try{return await work;}catch(error){if(compositionCache===work)compositionCache=null;throw error;}
}
const apFailedConcepts=[];
function apCancelSelection(){
  if(apSelecting)apQuality={...apQuality,status:'cancelled'};
  apPlanController?.abort();apPlanController=null;
  apPlanner.cancel();
  apSelectionSerial++;apSelecting=false;apAuditioner.dispose();
}
function apPlaySelection(w,best,context,kind,dur,{background=null}={}){
  if(best.design)apPlanner.remember(best,context);
  apSnapshot(dissolveOn?dur:.001,false,true);
  if(!apEnsure())throw Error('Could not prepare Autopilot playback');
  Object.assign(gen,best.g);
  if(best.recipe&&ap.write){ap.prompt=nameOf(best.st.roles[0].layer.layout)+', palette '+best.recipe.palette.join(' ');apVibeFor=null;apSave();apShowPrompt();}
  recordUsage(best.st.roles.filter(r=>r.fresh).flatMap(r=>r.layer.prepared.curated));
  if(best.design||best.composition||best.recipe&&best.fit3d)state.settings={...clone(best.project.settings),resolution:state.settings.resolution};
  else if(best.fit3d)state.settings.camera=clone(best.project.settings.camera);
  if(background)state.settings.background=background;
  apApplyStack(w,best.st,kind,dur);
}
async function apSelect(w,kind,dur,rebuild){
  let libraryRevision=null;
  const serial=++apSelectionSerial,home=state,prompt=ap.prompt,settings=JSON.stringify([ap.layers,ap.match,ap.changes,ap.hold,ap.write]);
  const valid=()=>serial===apSelectionSerial&&state===home&&ap.prompt===prompt&&
    (libraryRevision===null||libraryRevision===compositionRevision)&&
    JSON.stringify([ap.layers,ap.match,ap.changes,ap.hold,ap.write])===settings;
  apSelecting=true;apQuality={status:'auditioning'};apStatus(true);
  const controller=new AbortController();
  apPlanController=controller;
  const auditioner=apAuditioner;
  const failure=ap.write||!prompt.trim()?[]:null;
  const rejectedHeroes=apFailedConcepts.flat();let recipes=[];
  if(failure){apFailedConcepts.push(failure);if(apFailedConcepts.length>3)apFailedConcepts.shift();}
  try{
    const cur=apIsSlots()?apActive():[];let it=autopilot.parse(ap.write?'':prompt);
    const candidates=[],base=crypto.getRandomValues(new Uint32Array(1))[0];
    autopilot.assertGeneratable(it);
    const context={prompt:ap.write?'':prompt,energy:apEnergy,section:apSection,recent:gen.primaryHist.slice(),webgpu:!!navigator.gpu,
      rejectedHeroes:failure?rejectedHeroes:[],layers:ap.layers,maxLayers:LIMITS.layers,audio:{bands:{...A.bands},live:A.live}};
    let templates=[];
    if(apPlanner.enabled){
      templates=await apTemplates();if(!valid())return;
      libraryRevision=context.templateRevision=compositionRevision;
      context.templateLibrary=templates.map(({id,name,source,summary,eligible,reason})=>({id,name,source,summary,eligible,...(reason?{reason}:{})}));
    }
    recipes=await apPlanner.propose(context,controller.signal);
    if(!valid())return;
    if(recipes.length&&ap.write)it=autopilot.parse('');
    for(let i=0;i<3;i++){
      const recipe=recipes.length?recipes[i%recipes.length]:null;
      const seed=(base+i*2654435761)>>>0,g=gen.fork(seed);
      g.excludedLayouts=[...it.no].flatMap(word=>/particle|spark/.test(word)?['simparticles']:
        /fluid|liquid/.test(word)?['simfluid','simfluid3d']:/smoke|fog/.test(word)?['simsmoke']:
        /clon|cube|voxel/.test(word)?['simcloner','cube']:[word]);
      g.intentLayouts=(ap.write?it.visuals.slice(0,1):it.visuals).map(v=>v.mode);
      if(g.vb&&it.visuals.length){g.vb.layouts=g.intentLayouts.slice();g.vb.primary=g.intentLayouts[0];}
      if(it.layers||!ap.write&&it.visuals.length>1)g.layers=String(it.layers||it.visuals.length);
      if(recipe){
        if(!g.vb)g.setVibe(w,recipe.hero);g.match=100;g.intentLayouts=[recipe.hero,...(ap.write?[]:it.visuals.slice(1).map(v=>v.mode))];
        g.vb.layouts=g.intentLayouts.slice();g.vb.primary=recipe.hero;
        if(ap.layers==='auto'&&!it.layers&&(ap.write||it.visuals.length<=1))g.layers='1';
      }
      const st=g.stack(w,kind,rebuild||recipe?[]:cur.map(k=>clone(apSlots[k].layer)));
      for(const [role,r] of st.roles.entries()){
        const l=r.layer;
        if(r.fresh){
          if(recipe&&role===0){
            l.recipe=clone(recipe);l.params._postFx={enabled:false};
            if(!it.colors||ap.write)Object.assign(l.params,recolorLook(l.params,recipe.palette));
          }
          directLayer(l,{seed:seed+role,role,explicit:!!(it.lineShape||it.thick!==null||it.density!==null)});
          if(it.visuals[role]?.colors)Object.assign(l.params,recolorLook(l.params,it.visuals[role].colors));
          else if(it.colors)Object.assign(l.params,recolorLook(l.params,it.colors));
          if(it.lineShape)l.params._lineShape=it.lineShape;
          if(it.no.has('glow')||it.no.has('bloom')){if(l.params._postFx){l.params._postFx.pfxBloom=0;l.params._postFx.pfxEdgeGlow=0;}}
          if(it.no.has('trails')&&l.params._postFx)l.params._postFx.pfxTrails=0;
          if([...it.no].some(x=>/spin|spinning|motion|rotation/.test(x)))l.spin=0;
          l.prepared=apMakeGraph(w,role,l,role,(seed+role)>>>0);
          if(recipe&&role===0){
            applyRecipe(l.prepared.graph,recipe,ap.write?'':prompt);
            for(const f of recipe.features)if(!l.prepared.graph.nodes.some(n=>n.type===f.type))throw Error('The planned feature could not be wired within the scene budget: '+f.type);
          }
        }
      }
      const layers=st.roles.map((r,role)=>{
        const graph=r.fresh?r.layer.prepared.graph:slotGraph(apLayer(cur[role]),role),out=clone(graph);
        if(!r.fresh&&r.colors){const p=apPalette(r.colors);for(const n of out.nodes)if(n.type==='palette')Object.assign(n.props,p);}
        out.opacity=r.layer.opacity/100;return out;
      });
      const settings={...clone(home.settings),resolution:540,background:it.background||home.settings.background};
      if(autopilot.particleBrief(context.prompt).props.particleFloor===false||
        recipe&&ap.write&&layers.some(g=>g.nodes.some(n=>n.type==='cloner'||n.type==='gpuParticles'&&n.props.particleSurfaceFlow)))
        settings.ground={...settings.ground,enabled:false};
      const project=validate({...clone(home),mapping:undefined,layers,settings});
      st.roles.forEach((r,i)=>{if(r.fresh)r.layer.prepared.graph=clone(project.layers[i]);});
      const primary=project.layers[0].nodes.find(n=>n.id===apIds(0).r);
      const spatial=['waveform3d','cloner'].includes(primary?.type)||primary?.type==='gpuParticles'&&primary.props.space==='3d';
      const fit3d=st.roles[0].fresh&&spatial&&!/\b(tiny|small|distant|miniature)\b/i.test(prompt);
      const candidate={seed,g,st,project,fit3d,recipe};
      candidates.push(recipe&&!context.prompt.trim()?{...apDesignCandidate(candidate,project),fit3d}:candidate);
    }
    const auditionOptions={prompt:context.prompt,recent:gen.primaryHist,capturePreview:!!recipes.length,background:candidates[0].project.settings.background,audio:{
      freq:Array.from(A.freq),wave:Array.from(A.wave),bands:{...A.bands},live:A.live}};
    const audition=await auditioner.select(candidates,auditionOptions,valid);
    if(!valid())return;
    const ai=recipes.length>0;
    if(ai&&!apPlanner.connected){await apPlanner.connect({signal:controller.signal});if(!valid())return;}
    const best=ai?await designScene(apPlanner,audition,context,{knowledge:apDesignKnowledge,signal:controller.signal,valid,
      loadReference:async name=>{
        const template=templates.find(t=>t.name===name&&t.eligible);
        if(template)return clone(template.project);
        const preset=ORIGINAL_PRESETS.find(p=>p.name===name);
        if(!preset||preset.layers.some(l=>autopilot.BLOCKED_MODES.includes(l.layout)))return null;
        return validate({...clone(home),mapping:undefined,layers:presetGraph(preset)});
      },
      render:async(project,options)=>{
        const source=options.source||candidates[0];
        const candidate=options.reference?{...source,project,
          fit3d:!options.authored&&project.layers.some(g=>g.nodes.some(n=>['waveform3d','cloner'].includes(n.type)))}:apDesignCandidate(source,project);
        const result=await auditioner.select([candidate],{...auditionOptions,background:project.settings.background,capturePreview:true},valid);
        return result.rendered[0]||null;
      }}):audition.best;
    if(!valid())return;
    apQuality={status:best?'selected':'rejected',source:ai?'local-ai':recipes.length?'procedural':'rules',seed:best?.seed,score:best?.quality.score,receipts:audition.receipts,
      ...(ai?{adjustments:clone(apPlanner.adjustments),planRejections:apPlanner.rejections.slice()}:{}),
      ...(ai&&apPlanner.designReport?{design:clone(apPlanner.designReport)}:{}),
      ...(best?.recipe?{recipe:clone(best.recipe)}:{}),...(best?.composition?{composition:clone(best.composition)}:{}),...(best?.review?{review:best.review}:{})};
    if(!best){failure?.push(...recipes.map(r=>r.hero));ap.last='No candidate passed the visual checks; keeping the current scene';apStatus(true);return;}
    apSelecting=false;
    apPlaySelection(w,best,context,kind,dur,{background:it.background});
  }catch(error){
    if(error.name!=='AbortError'&&valid()){failure?.push(...recipes.map(r=>r.hero));auditioner.dispose();apQuality={status:'error',error:error.message};apPlanner.setStatus('error',error.message);message('Autopilot audition: '+error.message,true);console.error('Autopilot audition',error);}
  }finally{
    if(serial===apSelectionSerial){apSelecting=false;apPlanController=null;apPlanner.cancel();apStatus(true);}
  }
}
function apApplyStack(w,st,kind,dur){
  if(apTrans){apSnapshot(Math.max(.6,Math.min(dur,1.5)),false,true);for(const f of apTrans.fades){const g=apLayer(f.k);if(g)g.opacity=f.to>0?f.to:0;}apTrans=null;}
  const enginesIn=layers=>layers.reduce((sum,g)=>sum+g.nodes.filter(n=>isEngine(n.type)).length,0);
  if(st.native&&(st.roles.length===4||apActive().length===4||
    enginesIn(state.layers)+enginesIn(st.roles.map(r=>r.layer.prepared.graph))>LIMITS.emitters)){
    apNativeNext({pending:st.roles.map((r,i)=>({...r,i})).sort((a,b)=>(a.i===0)-(b.i===0)),
      count:st.roles.length,kind,dur});
    apCount++;ap.last=(AP_SECTION[kind]||kind)+' → '+st.scene.label;renderUI();apStatus(true);return;
  }
  let snapshot=!!fade&&!fade.noHold;
  if(st.roles.length===4||apActive().length===4||
    enginesIn(state.layers)+enginesIn(st.roles.filter(r=>r.fresh).map(r=>r.layer.prepared.graph))>LIMITS.emitters){
    const active=apActive();
    st={...st,roles:st.roles.map((r,i)=>{
      if(r.fresh)return r;
      const graph=slotGraph(apLayer(active[i]),i);
      if(r.colors)for(const n of graph.nodes){
        if(n.type==='palette')Object.assign(n.props,apPalette(r.colors));
        if(n.type==='background')Object.assign(n.props,{c1:r.colors[0].slice(0,7),c2:r.colors.at(-1).slice(0,7)});
      }
      return {...r,fresh:true,layer:{...clone(r.layer),prepared:{
        graph,rig:apSlots[active[i]].rig,curated:apSlots[active[i]].curated}}};
    })};
    apSnapshot(dissolveOn?dur:.001,false,true);
    snapshot=true;
    for(let k=0;k<4;k++){Object.assign(apLayer(k),apEmptyLayer(k));Object.assign(apSlots[k],{role:-1,layer:null,f0:0});}
  }
  for(let k=0;k<4;k++)if(apSlots[k].role<0&&apLayer(k))apLayer(k).opacity=0;
  const cur=apActive(),free=[0,1,2,3].filter(k=>!cur.includes(k)),{fades,warm,later}=apSwap(w,
    st.roles.map((r,i)=>({...r,i,colors:r.colors||gen.paletteFor(st.spec,i),st:st.stagger[i]||0})),cur,free,dur);
  for(const k of cur.slice(st.roles.length)){apSlots[k].role=-1;fades.push({k,from:apLayer(k).opacity,to:0,st:.15});}
  apOrder(fades);apTrans={t:0,dur:dissolveOn?Math.max(.3,dur):.001,fades,warm,wt:0,kind,later,snapshot};
  apCount++;ap.last=(AP_SECTION[kind]||kind)+' → '+(st.scene?st.scene.label+': ':'')+st.roles.map(r=>nameOf(r.layer.layout)).join(' + ');
  renderUI();apStatus(true);
}
function apNativeNext(queue){
  const cost=g=>g.nodes.filter(n=>isEngine(n.type)).length,active=apActive(),
    total=state.layers.reduce((n,g)=>n+cost(g),0),free=[0,1,2,3].filter(k=>apSlots[k].role<0),
    retiring=active.filter(k=>apSlots[k].role>=queue.count);
  const index=free.length?queue.pending.findIndex(r=>total+cost(r.layer.prepared.graph)<=LIMITS.emitters):-1;
  if(index>=0){
    const r=queue.pending.splice(index,1)[0],k=free[0],old=active.find(k=>apSlots[k].role===r.i);
    apAssign(apWin(),k,r.layer,r.i);
    const fades=[{k,from:.001,to:r.layer.opacity/100,st:0}];
    if(old!==undefined){apSlots[old].role=-1;fades.push({k:old,from:apLayer(old).opacity,to:0,st:0,out:r.i});}
    apTrans={t:0,dur:dissolveOn?Math.max(.3,queue.dur):.001,fades,warm:[k],wt:0,kind:queue.kind,nativeQueue:queue};
    if(!r.i&&queue.framing){Object.assign(apTrans,queue.framing);queue.framing=null;}
    apOrder(fades);return;
  }
  if(!queue.pending.length&&!retiring.length)return;
  const replacement=queue.pending.map(r=>({r,k:active.find(k=>apSlots[k].role===r.i)}))
    .find(({r,k})=>k!==undefined&&active.length>1&&total-cost(apLayer(k))+cost(r.layer.prepared.graph)<=LIMITS.emitters);
  const k=retiring.at(-1)??replacement?.k;
  if(k===undefined){
    if(active.length!==1||!queue.pending.length)throw Error('Native Autopilot cannot fit the next voice within its renderer budget');
    apSnapshot(dissolveOn?queue.dur:.001,false,true);
    Object.assign(apLayer(active[0]),apEmptyLayer(active[0]));apSlots[active[0]].role=-1;
    reconcile();apNativeNext(queue);return;
  }
  apSlots[k].role=-1;
  apTrans={t:0,dur:.2,fades:[{k,from:apLayer(k).opacity,to:0,st:0,out:queue.count}],
    warm:[],wt:0,kind:queue.kind,nativeQueue:queue};
}
function apChange(kind,dur=durFor(kind,ap.every),changes=ap.changes,force=false,rebuild=false,designNow=false){
  if(liveBefore)return;
  if(apSelecting&&!force)return;
  if(force&&apSelecting)apCancelSelection();
  const w=apWin();
  if(!w){apWant={kind,dur,changes,force,rebuild,designNow};return;}
  if(apTrans&&force&&!designNow){apWant={kind,dur,changes,force,rebuild,designNow};apTrans.fast=true;return;}
  // Mid-fade: a drop hurries the fade along and follows straight after; other changes wait their turn.
  if(apTrans&&!force&&!apWant){apPending=kind;if(kind==='drop'){apTrans.fast=true;apTrans.later=null;}return;}
  apWant=null;apPending=null;
  pilot.since=0;gen.section=pilot.section==='waiting'?'groove':pilot.section;gen.match=ap.match;gen.layers=String(ap.layers);apEnergy=gen.energy(kind);apSection=kind==='phrase'?gen.section:kind;if(!['calm','groove','build','drop'].includes(apSection))apSection='groove';
  if(ap.write&&(!ap.live||designNow||changes!=='everything')&&(!designNow||!apPlanner.enabled||changes!=='everything')){let t='';for(let i=0;i<6;i++){t=autopilot.write({energy:gen.energy(kind),seed:(Math.random()*1e9)|0,prev:ap.prompt,keep:kind==='phrase'?ap.match/300:0,recent:gen.primaryHist});if(t!==ap.prompt)break;}
    ap.prompt=t;apSave();apShowPrompt();}
  if(apVibeFor!==ap.prompt){gen.setVibe(w,ap.prompt);apVibeFor=ap.prompt;}
  let summary;
  if(changes==='everything'){
    if(ap.live&&!designNow||!ap.prompt.trim()||ap.write){
      try{
        const automatic=ap.write||!ap.prompt.trim(),synthesized=automatic&&!gen.force;
        if(automatic){gen.setVibe(w,'');apVibeFor=null;}
        const st=synthesized?apComposeNative():gen.stack(w,kind,rebuild||!apIsSlots()?[]:apActive().map(k=>apSlots[k].layer));
        let fit=false;
        if(!synthesized)for(const [role,r] of st.roles.entries())if(r.fresh){
          const seed=crypto.getRandomValues(new Uint32Array(1))[0];
          directLayer(r.layer,{seed,role,explicit:!automatic});
          r.layer.prepared=apMakeGraph(w,role,r.layer,role,seed);
          if(automatic&&role===0){
            if(r.layer.prepared.graph.nodes.some(n=>n.type==='waveform3d'||n.type==='gpuParticles'&&n.props.space==='3d'))fit=true;
          }
          r.layer.prepared.graph=validate({format:'audiograph-pro',version:VERSION,layers:[r.layer.prepared.graph]}).layers[0];
        }
        if(ap.write){
          ap.prompt=(synthesized?st.scene.label:st.roles.map(r=>nameOf(r.layer.layout)).join(' + '))+', palette '+st.spec.colors.map(c=>c.slice(0,7)).join(' ');
          apSave();apShowPrompt();
        }
        if(!apEnsure())return;
        apApplyStack(w,st,kind,dur);
        if(st.native?.spatial){
          const framing={fit:true,frameScale:st.native.frameScale,camera:{...SCENE_CAMERA,...st.native.camera},
            optical:st.native.family!=='constellation'};
          if(apTrans.nativeQueue&&!apTrans.warm.some(k=>apSlots[k].role===0))apTrans.nativeQueue.framing=framing;
          else Object.assign(apTrans,framing);
        }
        if(fit)apTrans.fit=true;
        if(automatic&&state.settings.ground?.enabled)apTrans.ground={...state.settings.ground,enabled:false};
        apQuality={status:'generated',source:synthesized?'procedural':'rules',receipts:[],
          ...(st.native?{native:{seed:st.native.seed,family:st.native.family}}:{})};
        apRewire();return;
      }catch(error){
        apQuality={status:'error',source:'rules',error:error.message};
        message('Autopilot generation: '+error.message,true);console.error('Autopilot generation',error);return;
      }
    }
    void apSelect(w,kind,dur,rebuild);return;
  }else{
    // Colours / Mood: your layers glide to the new palette (and, for Mood, to the new motion and shape).
    const st=gen.restyle(w,kind,state.layers.length),flip=kind==='calm'&&Math.random()<.3?-1:1;
    state.layers.forEach((g,i)=>{apRecolor(g,st.colors[i],dur);if(changes==='mood')apMood(g,st.params,st.spinAmt*(i?.7:1),st.speed,dur*1.2,flip);});
    for(const k of apActive()){const l=apSlots[k].layer;l.params={...l.params,...recolorLook(l.params,st.colors[state.layers.indexOf(apLayer(k))]||st.colors[0])};}
    summary=changes==='mood'?'colours + mood':'colours';
  }
  apRewire();
  apCount++;ap.last=(AP_SECTION[kind]||kind)+' → '+summary;apStatus(true);
}
function apTick(dt){
  const T=apTrans;if(!T)return;
  if(T.warm.length){
    T.wt+=dt;if(!T.warm.every(apReady)&&T.wt<(T.kind==='drop'?3:8))return;
    if(T.fit||T.camera||T.ground){
      const ids=new Set(T.warm.flatMap(k=>apLayer(k).nodes.map(n=>n.id)));
      const renderers=T.frameScale?[...engines.keys()]:[...sharedRenderers];
      const radius=T.fit?Math.max(0,...renderers.filter(id=>ids.has(id)).map(id=>rendererRadius(engines.get(id)))):0;
      const camera=radius>0&&Number.isFinite(radius)?frameCamera(T.camera||state.settings.camera,radius*(T.frameScale||1.15),WIDTH/HEIGHT):T.camera;
      if(camera||T.ground){
        apSnapshot(dissolveOn?T.dur:.001,false,true);
        state.settings={...state.settings,...(camera?{camera}:{}),...(T.ground?{ground:T.ground}:{})};
        for(const f of T.fades){const g=apLayer(f.k);if(g)g.opacity=f.to;f.from=f.to;}
        T.settle=2;
      }
      T.fit=false;T.camera=null;T.ground=null;
    }
    if(T.settle>0){T.settle--;return;}
    if(T.optical){
      T.optical=false;
      const source=frameImages.get(apLayer(T.warm[0]).id)?.canvas;
      if(source){
        const cv=Object.assign(document.createElement('canvas'),{width:96,height:54}),ctx=cv.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(source,0,0,96,54);
        const pixels=ctx.getImageData(0,0,96,54).data;let x0=96,y0=54,x1=0,y1=0;
        for(let y=0;y<54;y++)for(let x=0;x<96;x++){const i=(y*96+x)*4;
          if(pixels[i+3]>16&&Math.max(pixels[i],pixels[i+1],pixels[i+2])>40){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}}
        if(x1>x0&&y1>y0){
          const ratio=Math.max(.65,Math.min(3,96*.85/(x1-x0+1),54*.78/(y1-y0+1)));
          if(ratio>1.15||ratio<.85){state.settings.camera={...state.settings.camera,zoom:Math.min(CAMERA_ZOOM_MAX,state.settings.camera.zoom*ratio)};
            T.settle=2;return;}
        }
      }
    }
    if(T.snapshot)for(const f of T.fades){const g=apLayer(f.k);if(g)g.opacity=f.to;f.from=f.to;}
    T.warm=[];
  }
  T.t=Math.min(1,T.t+dt*(T.fast?4:1)/T.dur);const mo=Math.max(0,...T.fades.map(f=>f.st));
  for(const f of T.fades){const g=apLayer(f.k);if(!g)continue;const e=smoother(Math.max(0,Math.min(1,(T.t-f.st)/Math.max(.05,1-mo))));
    g.opacity=f.from+(f.to-f.from)*e;if(f.to>0)g.opacity=Math.max(g.opacity,.001);}
  if(T.t<1)return;
  for(const f of T.fades){const g=apLayer(f.k);if(g)g.opacity=Math.round(f.to*100)/100;}
  for(let k=0;k<4;k++)if(apSlots[k].role<0){Object.assign(apLayer(k),apEmptyLayer(k));apSlots[k].layer=null;}
  reconcile();
  apTrans=null;apOrder([]);renderLayers();
  if(T.nativeQueue)apNativeNext(T.nativeQueue);
  else if(T.later?.length&&ap.changes==='everything')apRoll(T);
}
// Exposure: a quiet passage on fine, faded looks can sit near black, so Autopilot gently opens its layers up
// (louder response, quiet tones shown) and eases a blinding stack back. New looks start from their own values.
// Taste: a frame that clips to white (lines piling up into a blown-out centre) or reads colourless (thin pale lines on black)
// gets the stack's palettes swapped for deeper gradients of the same hues, at most every 6 s.
let apExpT=0,apDim=0,apTasteT=0,apExpCv=null,apThin=0,apBoosts=0;
function apExposure(dt){
  if(apSelecting)return;
  if(!ap.live||ap.hold||ap.changes!=='everything'||!apIsSlots()){apExpT=0;apDim=0;return;}
  if((apExpT+=dt)<1)return;apExpT=0;apTasteT++;
  const ks=apActive();if(apTrans||apWant||!ks.length||!frame){apDim=0;apThin=0;if(apTrans)apBoosts=0;return;}
  if(ks.every(k=>apSlots[k].layer?.composition))return;
  // Meter a small copy (a full-size readback stalls the GPU).
  const mc=apExpCv||(apExpCv=Object.assign(document.createElement('canvas'),{width:160,height:90})),mcx=mc.getContext('2d',{willReadFrequently:true});
  mcx.clearRect(0,0,160,90);mcx.drawImage(preview,0,0,160,90);
  const d=mcx.getImageData(0,0,160,90).data;let s=0,clip=0,lit=0,ch=0;
  for(let i=0;i<d.length;i+=4){const r=d[i],g=d[i+1],b=d[i+2],mx=Math.max(r,g,b),mn=Math.min(r,g,b);s+=r+g+b;if(mn>230)clip++;if(mx>40){lit++;ch+=mx-mn;}}
  const n=d.length/4,lv=s/n/3,hot=clip/n>.05,pale=lit>n*.03&&ch/lit<30;
  if((hot||pale)&&apTasteT>=6){apTasteT=0;apEnrich(ks);}
  // Sparse: a few faint strokes on black. Thicken and fill the lines in; if it still reads empty, move on to a new look.
  const sparse=lit<n*.06&&lv<10&&pilot.section!=='waiting';apThin=sparse?apThin+1:0;
  if(apThin>=2){apThin=0;
    if(apBoosts<2){apBoosts++;for(const k of ks){const g=apLayer(k),r=apNode(k,'r'),pl=g?.nodes.find(n=>n.type==='palette');if(!g||!r||autopilot.isImageVisual(r.type)||isSim(r.props.mode)||r.type==='cloner')continue;
      if(typeof r.props.thick==='number')apTween(g,r,'thick',Math.min(4,Math.round(Math.max(r.props.thick*1.25,2)*4)/4),1.2);
      if(typeof r.props.density==='number')apTween(g,r,'density',Math.min(380,Math.round(r.props.density*1.15/10)*10),1.2);
      if(pl&&pl.props.fade<1)apTween(g,pl,'fade',1,1.2);
      if(typeof r.props.sensitivity==='number')apTween(g,r,'sensitivity',Math.min(110,r.props.sensitivity+10),1.2);}}
    else{apBoosts=0;apChange(apKind(),2,'everything',true,true);return;}}
  // Badly blown out (a white sim filling the frame): ease the layers back, 10% a second, never below 55%.
  if(lv>100||clip/n>.25)for(const k of ks){const g=apLayer(k);if(g&&g.opacity>.55)g.opacity=Math.max(.55,Math.round(g.opacity*90)/100);}
  apDim=lv<1.5?Math.max(0,apDim)+1:lv>45||hot?Math.min(0,apDim)-1:0;
  if(Math.abs(apDim)<2)return;const up=apDim>0;apDim=0;
  for(const k of ks){const g=apLayer(k),r=apNode(k,'r'),pl=g?.nodes.find(n=>n.type==='palette');if(!r||autopilot.isImageVisual(r.type)||isSim(r.props.mode)||r.type==='cloner')continue;
    if('sensitivity' in TYPES[r.type].props){const v=+r.props.sensitivity||100,to=Math.max(up?v:Math.min(v,80),Math.min(110,v+(up?10:-20)));if(to!==v)apTween(g,r,'sensitivity',to,1.5);}
    if(up&&pl&&pl.props.fade<1)apTween(g,pl,'fade',Math.min(1,Math.round((pl.props.fade+.25)*20)/20),1.5);}
}
function apEnrich(ks){
  ks.forEach((k,i)=>{const g=apLayer(k),pl=g?.nodes.find(n=>n.type==='palette');if(!g||!pl||pl.props.mode==='solid')return;
    const cur=(pl.props.stops||[]).map(x=>x.c),rr=richRamp(cur,gen.hue+i*30)||(gen.vb?.palette?null:richRamp([],gen.hue+i*30));if(!rr)return;
    const a=Math.round(Math.max(0,Math.min(1,+pl.props.fade||0))*255).toString(16).padStart(2,'0');rr[0]+=a;apRecolor(g,rr,2.5);});
}
// A written prompt types itself into the box.
function apShowPrompt(){const ta=document.querySelector('[data-property=apPrompt]');if(!ta||workspace!=='auto')return;const t=ap.prompt;let k=0;clearInterval(ta._type);
  ta._type=setInterval(()=>{k=Math.min(t.length,k+2);ta.value=t.slice(0,k);if(k>=t.length)clearInterval(ta._type);},18);}
const apKind=()=>({waiting:'groove',drop:'phrase'})[pilot.section]||pilot.section;
// Describe → a new Everything stack now (whether Autopilot runs or not).
function apCreate(prompt=ap.prompt){
  if(apSelecting)apCancelSelection();
  tm.playing=false;
  ap.prompt=String(prompt||'');apVibeFor=null;
  if(ap.changes!=='everything'&&!apIsSlots())ap.changes='everything';
  apSave();apChange(apKind(),3,'everything',true,true,true);
  if(workspace==='auto')renderAutoPanel();
  return true;
}
// A hit: the chosen band (or the beat) crosses Level from below, at most once per Gap; re-arms once it falls back.
// A hit is the band jumping above its own recent average (so steady, loud bass doesn't count); Level sets how big a jump.
let apArmed=true,apFast=0,apSlow=0;
function apHit(dt){let v,thr;if(ap.trigger==='beat'){v=A.beatPulse;thr=.8;}else{const b=+(A.bands?.[ap.trigger]||0);apFast+=(b-apFast)*Math.min(1,dt*20);apSlow+=(b-apSlow)*Math.min(1,dt*.6);v=apFast-apSlow;thr=.005+(ap.level/100)**2*.2;}
  if(v<thr*.4)apArmed=true;if(!apArmed||v<thr||pilot.since<ap.gap||apTrans)return;apArmed=false;apChange(apKind(),Math.max(.4,Math.min(2,ap.gap/2)),ap.changes);}
let apStatusT=0;
function autopilotStep(dt){
  if(liveBefore)return;
  tmStep(dt);
  if(apWant&&apWin())apChange(apWant.kind,apWant.dur,apWant.changes,apWant.force,apWant.rebuild,apWant.designNow);
  // A section change that arrived mid-fade follows once the fade is done and the minimum gap has passed.
  if(apPending&&!apTrans&&ap.live&&!ap.hold&&(pilot.since>=MIN_GAP||apPending==='drop')){const k=apPending;apPending=null;apChange(k,k==='calm'?9:k==='drop'?durFor('drop'):7);}
  const song=ap.trigger==='song',c=ap.live?pilot.step(dt,features(A.freq),ap.hold||!song?1e9:ap.every,!!apTrans||apSelecting||ap.hold):null;
  if(c&&!ap.hold&&song)apChange(c.kind,c.dur);
  if(ap.live&&!ap.hold&&!song)apHit(dt);
  apTick(dt);apExposure(dt);
  if(apTweens.size){
    const nodes=new Map();for(const g of state.layers)for(const n of g.nodes)nodes.set(n.id,n);let ended=false;
    for(const [key,tw] of apTweens){const n=nodes.get(tw.n);if(!n){apTweens.delete(key);continue;}
      tw.t=Math.min(1,tw.t+dt/tw.dur);const e=smoother(tw.t);
      n.props[tw.key]=tw.stops?tw.to.map((s,i)=>({...s,c:autopilot.mixHex((tw.from[Math.min(i,tw.from.length-1)]||s).c,s.c,e)})):tw.color?autopilot.mixHex(tw.from,tw.to,e):
        (()=>{const v=tw.from+(tw.to-tw.from)*e,st=TYPES[n.type].props[tw.key]?.step||.01;return Math.round(v/st)*st;})();
      if(tw.t>=1){n.props[tw.key]=tw.to;apTweens.delete(key);ended=true;}}
    if(frame%6===0||ended)updateSummaries();
    if(ended&&!apTweens.size&&selected&&!document.activeElement?.closest?.('#properties'))renderProperties();
  }
  if((apStatusT+=dt)>.25){apStatusT=0;apStatus();}
}
function apStatus(full=false){
  $('modeAuto').classList.toggle('live',ap.live);
  const box=$('apStatus');if(!box||workspace!=='auto')return;
  const on=ap.live&&pilot.section!=='waiting';
  box.querySelector('b').textContent=ap.live?(ap.hold?'Hold':AP_SECTION[pilot.section]):'Off';
  box.querySelector('.ap-bar i').style.width=(on?Math.round(pilot.level*100):0)+'%';
  box.querySelector('span').textContent=on&&!ap.hold?(ap.trigger==='song'?`next change ≤ ${Math.ceil(Math.max(0,ap.every-pilot.since))}s`:`switches on ${{bass:'bass hits',beat:'the beat',high:'highs',full:'loud hits'}[ap.trigger]}`):'';
  if(full){const l=$('apLast');if(l)l.textContent=ap.last?'Last change: '+ap.last:'';}
}
function apStart(){
  tm.playing=false;
  if(!ap.live)pilot.reset();ap.live=true;ap.hold=false;
  if(ap.changes==='everything'&&!apActive().length)apChange(apKind(),3,'everything',true);
}
function apStop(){apCancelSelection();apWant=null;ap.live=false;ap.hold=false;apPending=null;}
async function apConnectPlanner(model){
  apCancelSelection();
  const controller=new AbortController();apPlanController=controller;
  try{return await apPlanner.connect({model,signal:controller.signal});}
  finally{if(apPlanController===controller)apPlanController=null;}
}
function apPlannerStatus(){
  const button=document.querySelector('[data-property=apPlannerConnect]');
  const s=apPlanner.status();
  if(button){button.textContent=s.enabled?'Disconnect':'Connect';button.disabled=s.state==='connecting';}
  const label=document.querySelector('[data-property=apPlannerStatus]');
  if(label){label.textContent=s.error||({off:'Off',disconnected:'Reconnect on next scene',connecting:'Connecting…',ready:s.model,planning:'Planning…',reviewing:'Reviewing previews…',designing:'Designing scene…'}[s.state]||s.state);label.title=s.error||s.model;}
  for(const [key,rating] of [['apPlannerLike',1],['apPlannerDislike',-1]]){
    const b=document.querySelector(`[data-property=${key}]`);if(b){b.disabled=!s.last;b.classList.toggle('active',s.last?.rating===rating);}
  }
}
let randomBag=[],lastRecipe;
function randomGraph(){
  return attempt(()=>{
    if(!randomBag.length)randomBag=Object.keys(SCENE_RECIPES).filter(id=>navigator.gpu||!SCENE_RECIPES[id].webgpu);
    const choices=randomBag.length>1?randomBag.filter(id=>id!==lastRecipe):randomBag;
    const recipe=choices[Math.floor(Math.random()*choices.length)],seed=crypto.getRandomValues(new Uint32Array(1))[0];
    const next=directScene(state,{recipe,seed,energy:30+Math.floor(Math.random()*51)});
    apStop();apWant=null;apTrans=null;apTweens.clear();
    for(const s of apSlots)Object.assign(s,{role:-1,layer:null,f0:0});
    nextFade=2.5;importProject(next.project,'Random: '+next.name);apStatus(true);
    lastRecipe=recipe;randomBag=randomBag.filter(id=>id!==recipe);
    return true;
  });
}
$('randomGraph').onclick=randomGraph;
function renderAutoPanel(){
  const root=$('autoPanel');if(!root||workspace!=='auto')return;root.replaceChildren();
  // Two separate blocks: generative Autopilot, then Preset Morph.
  const apb=el('div','ws-block');root.append(apb);apb.append(el('div','ws-title','Autopilot'));
  const top=el('div','ws-top');apb.append(top);
  top.append(ui.field('On',ui.toggle({value:ap.live,labels:['On','Off'],property:'apLive',onChange:v=>{if(v)apStart();else apStop();message(v?'Autopilot is following the music':'Autopilot off');renderAutoPanel();}})));
  top.append(ui.field('Write',ui.toggle({value:ap.write,labels:['On','Off'],property:'apWrite',onChange:v=>{ap.write=v;apSave();if(v){if(!ap.live)apStart();apChange('phrase',4,ap.changes,true);}renderAutoPanel();}})));
  const d=section(apb,'Describe');
  const ta=el('textarea','ap-prompt');ta.dataset.property='apPrompt';ta.placeholder='Try “blue Lorenz attractor” or “gold particles flow across the surface of a torus”';ta.value=ap.prompt;ta.spellcheck=false;
  // Typing steers the next looks; after a pause (or Enter) the current look changes to match. Typing takes over from Write.
  const build=()=>{clearTimeout(apTyping);apTyping=0;apCreate(ta.value);};
  ta.oninput=()=>{ap.prompt=ta.value;apVibeFor=null;if(ap.write){ap.write=false;root.querySelector('[data-property=apWrite]')?.setValue(false);}
    apSave();clearTimeout(apTyping);apTyping=setTimeout(build,1200);};
  ta.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();build();}};
  d.append(ta);
  const mk=el('div','knob-grid');
  mk.append(ui.knob({label:'Prompt match',min:0,max:100,step:1,value:ap.match,def:85,unit:'%',property:'apMatch',onInput:v=>{ap.match=v;},onChange:v=>{ap.match=v;apSave();}}));
  d.append(mk);
  const ai=section(apb,'Local AI'),aiRow=el('div','map-actions');
  const connectAI=el('button','mbtn');connectAI.dataset.property='apPlannerConnect';
  connectAI.title='Plan and review previews with a local Ollama vision model';
  connectAI.onclick=async()=>{try{if(apPlanner.enabled){apCancelSelection();apPlanner.disable();}else await apConnectPlanner();}
    catch(error){if(error.name!=='AbortError')message(error.message,true);}};
  aiRow.append(connectAI);
  for(const [label,key,rating] of [['Like','apPlannerLike',1],['Avoid','apPlannerDislike',-1]]){
    const b=el('button','mbtn',label);b.dataset.property=key;b.onclick=async()=>{
      try{await apPlanner.feedback(rating);}catch(error){message(error.message,true);}
    };aiRow.append(b);
  }
  const aiStatus=el('div','ap-last');aiStatus.dataset.property='apPlannerStatus';ai.append(aiRow,aiStatus);apPlannerStatus();
  const live=section(apb,'Follow the music');
  const st=el('div','ap-status');st.id='apStatus';st.append(el('b'),Object.assign(el('div','ap-bar'),{innerHTML:'<i></i>'}),el('span'));live.append(st);
  live.append(ui.field('Changes',ui.chips({options:[['colors','Colours'],['mood','Mood'],['everything','Everything']],value:ap.changes,property:'apChanges',onChange:v=>{ap.changes=v;apSave();renderAutoPanel();}})));
  if(ap.changes==='everything')live.append(ui.field('Layers',ui.chips({options:[['auto','Auto'],['1','1'],['2','2'],['3','3']],value:String(ap.layers),property:'apLayers',onChange:v=>{ap.layers=v;apSave();}})));
  live.append(ui.field('Switch on',ui.chips({options:[['song','Song'],['bass','Bass'],['beat','Beat'],['high','Highs'],['full','Loudness']],value:ap.trigger,property:'apTrigger',onChange:v=>{ap.trigger=v;apArmed=false;apSave();renderAutoPanel();}})));
  const knobs=el('div','knob-grid');
  if(ap.trigger==='song')knobs.append(ui.knob({label:'Every',min:8,max:60,step:1,value:ap.every,def:24,unit:'s',property:'apEvery',onInput:v=>{ap.every=v;},onChange:v=>{ap.every=v;apSave();}}));
  else{if(ap.trigger!=='beat')knobs.append(ui.knob({label:'Level',min:0,max:100,step:1,value:ap.level,def:40,unit:'%',property:'apLevel',onInput:v=>{ap.level=v;},onChange:v=>{ap.level=v;apSave();}}));
    knobs.append(ui.knob({label:'Gap',min:1,max:30,step:.5,value:ap.gap,def:4,unit:'s',property:'apGap',onInput:v=>{ap.gap=v;},onChange:v=>{ap.gap=v;apSave();}}));}
  live.append(knobs);
  const r2=el('div','map-actions');
  const nb=el('button','mbtn','Next');nb.title='Change now';nb.dataset.property='apNext';nb.onclick=()=>apChange(apKind(),pilot.section==='drop'?2.5:7,ap.changes,true);
  const hb=el('button','mbtn',ap.hold?'Release':'Hold');hb.title='Keep the current look';hb.dataset.property='apHold';hb.disabled=!ap.live;hb.onclick=()=>{if(!ap.hold)apCancelSelection();ap.hold=!ap.hold;hb.textContent=ap.hold?'Release':'Hold';apStatus();};
  r2.append(nb,hb);live.append(r2);
  const last=el('div','ap-last');last.id='apLast';live.append(last);
  renderTemplateMorph(root);apStatus(true);
}
function renderTemplateMorph(root){
  const blk=el('div','ws-block');root.append(blk);blk.append(el('div','ws-title','Preset Morph'));
  const s=section(blk,''),row=el('div','map-actions'),add=el('select');add.dataset.property='tmAdd';
  add.append(new Option('+ Add preset…',''));for(const name of TEMPLATE_NAMES)add.append(new Option(name,name));
  add.onchange=()=>{if(add.value)attempt(()=>{tm.configure({list:[...tm.list,add.value]});tmSave();renderAutoPanel();});};s.append(ui.field('Playlist',add));
  const button=(label,key,fn)=>{const b=el('button','mbtn',label);b.dataset.property=key;b.onclick=()=>attempt(fn);row.append(b);};
  button('All','tmAll',()=>{tm.configure({list:TEMPLATE_NAMES});tmSave();renderAutoPanel();});
  button('Clear','tmClear',()=>{tm.playing=false;tm.configure({list:[]});tmSave();renderAutoPanel();});
  button('Apply','tmApply',tmApply);s.append(row);
  const list=el('div','chips tm-list');list.dataset.property='tmList';
  tm.list.forEach((name,i)=>{const b=el('button','mbtn',`${i+1}. ${name} ×`);b.title='Remove '+name;b.onclick=()=>attempt(()=>{tm.configure({list:tm.list.filter((_,k)=>k!==i)});tmSave();renderAutoPanel();});list.append(b);});s.append(list);
  const knobs=el('div','knob-grid');
  knobs.append(ui.knob({label:'Morph',min:0,max:100,step:1,value:tm.progress(),def:0,unit:'%',property:'tmMix',
    onInput:v=>{tm.playing=false;tm.scrub(v);attempt(tmSetPair);},onChange:()=>tmStatus()}));
  knobs.append(ui.knob({label:'Duration',min:10,max:60,step:1,value:tm.duration,def:20,unit:'s',property:'tmDuration',
    onInput:v=>{tm.duration=v;},onChange:tmSave}));s.append(knobs);
  s.append(ui.field('Playback',ui.toggle({value:tm.playing,labels:['Play','Pause'],property:'tmPlay',onChange:v=>{attempt(()=>{if(v)tmStart();else tm.playing=false;});tmStatus();}})));
  const options=el('div','chips');options.dataset.property='tmOptions';
  // Independent switches keep the original morph transport's combination of modes.
  for(const [key,label] of [['random','Random'],['beat','On Beat'],['ping','Ping-pong']]){
    const b=el('button','mbtn'+(tm[key]?' on':''),label);b.dataset.value=key;b.setAttribute('aria-pressed',String(tm[key]));
    b.onclick=()=>attempt(()=>{const was=tm.playing;tm.configure({[key]:!tm[key]});if(key==='random'){tm.position=0;tm.from=tm.to=null;}tmSave();if(was||tm[key]&&key==='random')tmStart();renderAutoPanel();});options.append(b);
  }
  s.append(options);
  const beat=el('select');beat.dataset.property='tmBeatMode';
  for(const [v,label] of [['glide4','Glide ¼ / beat'],['glide1','Glide 1 / beat'],['snap','Snap']])beat.append(new Option(label,v));
  beat.value=tm.beatMode;beat.onchange=()=>attempt(()=>{tm.configure({beatMode:beat.value});tmSave();});s.append(ui.field('Beat style',beat));
  const status=el('div','ap-read');status.dataset.property='tmStatus';s.append(status);tmStatus();
}
// First Mile tutorial: the first step is one undo step; later steps rebuild the same scene in place.
const tour=createTour({
  setScene:(layers,first)=>{const raw={format:'audiograph-pro',version:VERSION,layers,...(state.mapping?{mapping:state.mapping}:{})};
    if(first){importProject(raw,'Tutorial');return;}
    state=validate(raw);pending=null;reconcile();active=state.layers[0].id;renderUI();requestAnimationFrame(fit);if(paused)draw(elapsed);},
  select:id=>{selected=id;multi.clear();renderUI();},
  workspace:w=>{if(workspace!==w)setWorkspace(w);},
  play:()=>{if(paused)setPaused(false);},
  testTrack:loadTestTrack,prepare:prepareTestTrack,done:endTutorial,
  stopAutomation:()=>{apStop();tm.playing=false;if(workspace==='auto')renderAutoPanel();},
  zoom:uiZ
});
// Tutorial menu: the First Mile builds a scene, then every guide from the welcome screen (same order).
function openGuide(id){const i=SPLASH_ITEMS.findIndex(x=>x[0]===id),g=SPLASH_GUIDES[id];if(g.demo)loadTestTrack();tour.guide({id,color:splashColor(i),...g});}
const GUIDE_PROPS={project:'tourMapping',auto:'tourAutopilot'};
$('tourButton').onclick=()=>mapMenu($('tourButton'),'Tutorials',[
  {label:'First Mile',property:'tourFirst',run:()=>tour.start()},
  ...SPLASH_ITEMS.filter(([id])=>SPLASH_GUIDES[id]).map(([id])=>({label:SPLASH_GUIDES[id].title,property:GUIDE_PROPS[id]||'tour'+id[0].toUpperCase()+id.slice(1),run:()=>openGuide(id)}))]);
window.pro={
  depth:{connect:url=>{const d=selectedDepth(true);if(url)d.url=url;d.connect();},
    disconnect:()=>{resetDepthSession();depthSource.disconnect();},
    status:()=>({state:depthSource.state,note:depthSource.note,fresh:depthSource.fresh(),reason:selectedDepth()?.reason||'',source:depthSource.frame?.source,
      ageMs:Number.isFinite(depthSource.age())?Math.round(depthSource.age()):null,cameraPaused:depthSource.wantRgb===false,
      previewMode:selectedDepth()?.previewMode()||null,meshView:selectedDepth()?{...selectedDepth().meshView}:null,
      detailRequested:!!depthSource.wantDetail&&!depthSource.detailUnsupported,
      detailUnsupported:!!depthSource.detailUnsupported,
      camera:depthSource.cameraFrame?.rgb?{width:depthSource.cameraFrame.rgb.width,height:depthSource.cameraFrame.rgb.height}:null,
      calibrationPoint:selectedDepth()?.calibrating?selectedDepth().pointIndex()+1:null,sampledPoints:selectedDepth()?.calibrating?.points.length??0,
      sequence:depthSource.frame?.sequence,width:depthSource.frame?.width,height:depthSource.frame?.height,
      intrinsics:depthSource.frame?Object.fromEntries(['fx','fy','cx','cy'].map(k=>[k,depthSource.frame[k]])):null,
      key:depthSource.frame?depthKey(depthSource.frame):null}),
    settings:value=>{const d=selectedDepth(!!value);if(value)d.set(value,'Depth settings');return clone(d?.settings()||DEPTH_DEFAULTS);},
    calibrate:()=>selectedDepth(true).begin(WIDTH,HEIGHT,state.mapping?.projectors?.count??1),cancel:()=>{for(const d of depthInputs.values())d.cancel();},
    captureRoom:()=>{const d=selectedDepth(true);if(!d.client.fresh())throw Error('Depth stream stale');d.graphics().capture(d.client.frame);}},
  randomGraph,
  director:{recipes:()=>clone(SCENE_RECIPES),palettes:()=>[...SCENE_PALETTES],build:brief=>directScene(state,brief)},
  tour:{start:()=>tour.start(),guide:id=>openGuide(id),guides:()=>Object.fromEntries(Object.entries(SPLASH_GUIDES).map(([k,g])=>[k,g.steps.map(s=>s.t)])),stop:()=>tour.stop(),go:i=>tour.go(i),next:()=>tour.next(),invite:()=>tour.invite(),steps:tour.steps.map(s=>s.t),status:()=>({index:tour.index,live:tour.live,ids:tour.ids})},
  morph:{settings:o=>{if(o){tm.configure(o);tmSave();if(workspace==='auto')renderAutoPanel();}return tm.settings();},
    start:tmStart,stop:()=>{tm.playing=false;tmStatus();},scrub:v=>{tm.playing=false;tm.scrub(v);return tmSetPair();},apply:()=>attempt(tmApply),
    status:()=>({...tm.pair(),playing:tm.playing,position:tm.position,node:tmNode})},
  pause:v=>setPaused(v===undefined?!paused:!!v),
  pathTraceStill,
  getProject:()=>clone(state),layout:()=>({...layout,hidden:{...layout.hidden}}),validate,importProject,addNode,addLayer,addSetup,setups:()=>LAYER_SETUPS.map(s=>s[0]),connect:connection,undo,redo,loadTemplate,templates:Object.keys(TEMPLATES).filter(n=>!RETIRED.has(n)),
  select:id=>{selected=id;multi.clear();renderUI();},selectNodes:ids=>setSelection(ids),selection:()=>selIds(),copy:()=>copySel(),paste:(x,y)=>pasteNodes(clip,x,y),saveCustom:n=>saveCustom(n),customNodes:()=>customNodes(),removeCustom:n=>removeCustom(n),selectLayer:id=>{if(!state.layers.some(g=>g.id===id))throw Error('Missing layer');active=id;selected=null;renderUI();},
  setProperty:(id,key,value)=>edit((p,g)=>{const n=g.nodes.find(n=>n.id===id);if(!n)throw Error('Missing node');if(isEngine(n.type)&&(key==='mode'||key==='render'))setMode(g,n,value,key);else n.props[key]=value;},'Updated node property'),
  setSceneCamera:value=>editScene('camera',{...state.settings.camera,...value},'Updated scene camera'),
  stats:()=>({frame,paused,active,rigid:rigidWorld.stats(),blends:Object.fromEntries(state.layers.map(g=>[g.id,g.blend==="source-over"&&layerBlend.get(g.id)||g.blend])),mapRes:mapLoad.res,selected,errors:[...renderErrors],bands:{...A.bands},beat:A.beat,live:A.live,audio:{state:audio.context?.state||null,monitor:audio.monitor?.gain.value??null,input:audio.source?"file":audio.live?.kind||null},engines:Object.fromEntries([...engines].map(([id,e])=>[id,e.stats()]))}),
  mapMode:on=>{setMapMode(on);return mapMode;},workspace:w=>{if(w)setWorkspace(w);return workspace;},
  dissolve:on=>{dissolveOn=!!on;if(!on)fade=null;return dissolveOn;},autopilot:{catalog:type=>featureCatalog(type),
    inspiration:()=>clone(apInspiration),
    library:async()=> (await apTemplates()).map(({id,name,source,summary,eligible,reason})=>({id,name,source,summary,eligible,...(reason?{reason}:{})})),
    planner:{connect:model=>apConnectPlanner(model),disconnect:()=>{apCancelSelection();apPlanner.disable();return apPlanner.status();},
      status:()=>apPlanner.status(),feedback:rating=>apPlanner.feedback(rating)},examples:autopilot.EXAMPLES,write:o=>autopilot.write(o),parse:t=>autopilot.parse(t),read:t=>{const w=apWin();return w?vibeText(readVibe(w,t)):null;},create:t=>apCreate(t),
    change:(k,dur)=>apChange(k||'phrase',dur,ap.changes,true),scene:(id,k='groove')=>{gen.force=id;return apChange(k,1,'everything',true,true);},scenes:()=>AP_SCENES.map(x=>x.id),start:()=>apStart(),stop:()=>apStop(),
    settings:o=>{const {live,...rest}=o||{};if(Object.keys(rest).length)apCancelSelection();Object.assign(ap,rest);if(live===true&&!ap.live)apStart();else if(live===false)apStop();apSave();if(workspace==='auto')renderAutoPanel();return {prompt:ap.prompt,changes:ap.changes,layers:ap.layers,every:ap.every,match:ap.match,trigger:ap.trigger,level:ap.level,gap:ap.gap,live:ap.live,hold:ap.hold,write:ap.write};},
    status:()=>({section:pilot.section,level:pilot.level,since:pilot.since,changes:apCount,tweens:apTweens.size,last:ap.last,live:ap.live,prompt:ap.prompt,fading:!!(apTrans||apWant),warming:apBusy(),auditioning:apSelecting,designing:apSelecting&&apPlanner.status().state==='designing',readyDesign:false,quality:clone(apQuality),slots:apSlots.map((s,k)=>({role:s.role,layout:s.layer?.layout||null,opacity:apLayer(k)?.opacity??null}))})},cameraImport:parseCamera,mapping3d:map3d,mapping:()=>clone(curMap()),selectSurface:id=>{mapSel=id;mapPt=-1;renderMapPanel();renderOverlay();},
  exportVideo:async cfg=>{
    if(cfg.tone){const b=new AudioBuffer({length:Math.round(cfg.tone*48000),numberOfChannels:2,sampleRate:48000});for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<d.length;i++)d[i]=.5*Math.sin(i/48000*2*Math.PI*110)*(i%12000<3000?1:.2);}cfg={...cfg,sound:{buffer:b,name:'tone'}};}
    const r=await exportVideo({height:HEIGHT,fps:30,quality:'standard',...cfg});return {bytes:r.blob?.size||0,frames:r.frames,width:r.width,height:r.height,head:r.blob?[...new Uint8Array(await r.blob.slice(0,12).arrayBuffer())]:null};},
  midi:{inject:b=>sensors.injectMidi(b),learn:on=>setMidiLearn(on),actions:()=>({...midiActions}),blackout:()=>blackout.on},
  share:{link:()=>shareLink(),open:link=>openShared(new URL(link).hash.replace(/^#scene=/,''))},
  camera:()=>({phase:sceneMotion.phase,pose:cameraPose(state.settings.camera,sceneMotion.phase)}),
  draw:()=>draw(elapsed),frameScene,engine:id=>engines.get(id),value:id=>lastValues.get(id),outputs:id=>lastOuts.get(id),emitPoints:id=>nodeState.get(id+':emit')?.asset?.points,view:()=>({...view}),pixels:()=>{const d=previewCtx.getImageData(0,0,WIDTH,HEIGHT).data;let s=0;for(let i=0;i<d.length;i+=16)s+=d[i]+d[i+1]+d[i+2];return s/(d.length/16)/3;}
};
attempt(()=>{const h=+localStorage.getItem('agpro.resolution');if(OUTPUT_SIZES.includes(h))preferredResolution=h;});
if(!AUDITION)sensors.autoMidi();reconcile();renderLibrary();renderUI();if(!AUDITION)openShared();requestAnimationFrame(()=>{fit();if(graph().nodes[0]){selected=graph().nodes.find(n=>isEngine(n.type))?.id||null;renderUI();}});
if(!AUDITION)requestAnimationFrame(loop);
if(AUDITION){
  let disposed=false,stage='idle',sampleStep=0;
  const cv=document.createElement('canvas');cv.width=160;cv.height=90;const ctx=cv.getContext('2d',{willReadFrequently:true});
  const strip=document.createElement('canvas');strip.width=960;strip.height=180;const stripCtx=strip.getContext('2d');
  const release=()=>{for(const e of engines.values())e.dispose();engines.clear();nodeState.clear();fxSlots.clear();
    pruneScenes(new Set());pruneSceneLighting(new Set());dropShaderState(new Set());releaseShaders();};
  window.__agAudition={
    async render(project,input,valid,yieldFrame,fit3d=false,capturePreview=false){
      if(disposed)throw new DOMException('Audition renderer disposed','AbortError');
      stage='preparing';sampleStep=0;
      release();
      dissolveOn=false;fade=null;state=validate(project);history.length=future.length=0;
      collisionMeshes.clear();groundPlacements.clear();rigidWorld.reset();sceneMotion.phase=0;sceneMotion.motion=state.settings.camera.motion;
      active=state.layers[0].id;selected=null;reconcile();paused=false;ap.live=false;
      try{
      const hasSignal=input.freq.some(v=>v>0),samples=[],sim=project.layers.some(g=>g.nodes.some(n=>n.type==='gpuParticles'||n.type==='cloner'));
      const audioAt=(step,level,peak=false)=>{
        const pulse=.65+.35*Math.sin(step*.23);
        for(let i=0;i<A.freq.length;i++)A.freq[i]=hasSignal?Math.min(255,(input.freq[i]||0)*level):
          Math.round(90*level*pulse*Math.exp(-i/180)*(1+.35*Math.sin(i*.13)));
        for(let i=0;i<A.wave.length;i++)A.wave[i]=hasSignal?(input.wave[i]||0)*level:
          Math.sin(i*.055+step*.12)*.28*level+Math.sin(i*.13)*.08*level;
        A.bands=hasSignal?Object.fromEntries(Object.entries(input.bands).map(([k,v])=>[k,v*level])):
          {bass:.28*level*pulse,mids:.2*level,high:.13*level,full:.23*level};
        if(peak){
          for(let i=0;i<A.freq.length;i++)A.freq[i]=Math.max(A.freq[i],Math.round(235*Math.exp(-i/210)));
          for(const [k,v] of Object.entries({bass:.75,mids:.55,high:.35,full:.62}))A.bands[k]=Math.max(A.bands[k]||0,v);
        }
        A.live=hasSignal||input.live;A.beatPulse=step%15===0?1:0;A.avg=A.bands.full;A.beat=step%15===0?1:0;
      };
      audioAt(0,.8);drawFrame(0,1/30);
      stage='starting engines';
      await Promise.all([...engines.values()].map(e=>e.ready));
      if([...engines.values()].some(e=>e.status==='error'))throw Error('Candidate engine failed to start');
      if(fit3d)for(const e of engines.values())if(e.w?.__agScene)e.w.__agScene.frameRequested=true;
      const progressive=!sim&&project.layers.some(g=>g.nodes.some(n=>n.type==='techLines'||n.type==='epicycles')),frameDt=progressive?.1:1/30;
      let fitted=!fit3d,firstSample=progressive||sim?42:18;const sampleGap=progressive||sim?12:6;
      for(let step=1;samples.length<3&&step<=180;step++){
        stage='sampling';sampleStep=step;
        if(disposed||!valid())throw new DOMException('Audition cancelled','AbortError');
        const level=step<=firstSample?.7:step<=firstSample+sampleGap?.45:1.1;
        audioAt(step,level,step>firstSample+sampleGap);drawFrame(step*frameDt,frameDt);
        if(!fitted&&step>=6){
          const radius=Math.max(0,...[...sharedRenderers].map(id=>rendererRadius(engines.get(id))));
          if(Number.isFinite(radius)&&radius>0){
            state.settings.camera=frameCamera(state.settings.camera,radius*1.15,WIDTH/HEIGHT);
            fitted=true;firstSample=Math.max(firstSample,step+12);
          }
        }
        if(fitted&&step>=firstSample&&(step-firstSample)%sampleGap===0){
          if(renderErrors.length)throw Error('Candidate render: '+renderErrors.join(', '));
          ctx.drawImage(preview,0,0,160,90);
          if(capturePreview)stripCtx.drawImage(preview,samples.length*320,0,320,180);
          samples.push(measure(ctx.getImageData(0,0,160,90).data,160,90,project.settings.background));
        }
        // The visible controller schedules frames; browsers throttle timers in an offscreen iframe.
        await yieldFrame(sim?16:8);
      }
      if(samples.length!==3)throw Error('Generated 3D geometry did not become ready for framing');
      return {samples,camera:fit3d?clone(state.settings.camera):null,...(capturePreview?{preview:strip.toDataURL('image/jpeg',.8)}:{})};
      }finally{stage='idle';release();}
    },
    status:()=>({stage,step:sampleStep,engines:[...engines.values()].map(e=>({id:e.id,status:e.status}))}),
    dispose(){disposed=true;release();stopAudio();stopLive();cv.width=cv.height=strip.width=strip.height=1;}
  };
}
// ---------- splash ----------
const SPLASH_KEY='agpro.splash.hide';
const SPLASH_ICONS={
  waveform:'<path d="M2 13a2 2 0 0 0 2-2V7a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0V4a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0v-4a2 2 0 0 1 2-2"/>',
  cube:'<path d="m12 2 10 5.5v9L12 22 2 16.5v-9L12 2ZM2 7.5l10 5.5 10-5.5M12 13v9"/>',
  particles:'<g fill="#000" stroke="none"><circle cx="12" cy="12" r="2.5"/><circle cx="7" cy="3" r="1.3"/><circle cx="18" cy="5" r="2"/><circle cx="3" cy="9" r="1.7"/><circle cx="21" cy="12" r="1.3"/><circle cx="5" cy="17" r="2"/><circle cx="11" cy="21" r="1.3"/><circle cx="18" cy="19" r="1.7"/></g>',
  presets:'<rect width="18" height="7" x="3" y="3" rx="1"/><rect width="9" height="7" x="3" y="14" rx="1"/><rect width="5" height="7" x="16" y="14" rx="1"/>',
  auto:'<path d="m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72"/><path d="m14 7 3 3M5 6v4M19 14v4M10 2v2M7 8H3M21 16h-4M11 3H9"/>',
  project:'<path d="M5 7 3 5M9 6V3m4 4 2-2"/><circle cx="9" cy="13" r="3"/><path d="M11.83 12H20a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h2.17M16 16h2"/>',
  export:'<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18M3 7.5h4M3 12h18M3 16.5h4M17 3v18M17 7.5h4M17 16.5h4"/>',
  share:'<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98"/>'
};
// The Mapping tutorial needs a 3D surface to point at: it selects the first one, or adds a Cube (one Undo step).
function tourNeed3d(auto){
  const m=curMap();let t=m.surfaces.find(x=>x.id===mapSel&&x.kind==='3d')||m.surfaces.find(x=>x.kind==='3d');
  if(!t){if(m.surfaces.length>=mapping.MAX_SURFACES)return;addMap3d({primitive:'Cube',name:'Cube'});t=curMap().surfaces.find(x=>x.id===mapSel);}
  else if(mapSel!==t.id){mapSel=t.id;mapPt=-1;renderMapPanel();renderOverlay();}
  if(auto&&t&&!t.fx?.auto?.on)mapEdit(x=>{const y=x.surfaces.find(z=>z.id===t.id);y.fx={...y.fx,auto:{...y.fx.auto,on:true}};},'Animate autopilot on');
}
function tourInspect(type,property){
  sceneInspector=false;
  const n=graph().nodes.find(n=>n.type===type);selected=n?.id||null;multi.clear();renderUI();
  const item=document.querySelector(`#library .library-node[data-type="${type}"]`);
  item?.closest('.panel.collapsed')?.querySelector(':scope > .panel-head')?.click();
  const control=property&&$('properties').querySelector(`[data-property="${property}"]`);
  control?.closest('.insp-fold.closed')?.firstChild.click();
}
function tourSceneSettings(){
  if(!sceneInspector)$('sceneSettings').click();
}
function tourCloner(stage,type='cloner',property){
  const g={id:'tutorial-cloner',name:'Tidal marbles',visible:true,opacity:1,blend:'source-over',nodes:[],edges:[]};
  const add=(id,type,x,y,props={})=>{const n=node(type,x,y,props);n.id=id;g.nodes.push(n);return n;};
  const wire=(from,out,to,input)=>g.edges.push({from,out,to,input});
  add('tc-audio','audioIn',40,30);
  add('tc-object','waveform3d',40,230,{mode:'sphere',render:'normal',size:32,intensity:20});
  add('tc-cloner','cloner',280,230,{countX:5,countY:3,countZ:2,spacingX:170,spacingY:170,spacingZ:170,rigidBody:stage>=3,bounce:.8,friction:.25,damping:.1});
  add('tc-sound','soundEffector',520,30,{soundForce:stage>=6?2:0,scaleX:0,scaleY:0,scaleZ:0});
  const shift=stage>=5?440:0;
  if(stage>=5)add('tc-gravity','gravity',740,30,{rigid:9.81});
  add('tc-material','material',520+shift,230,{roughness:28,metallic:25,rim:35,colorBy:'clone'});
  add('tc-palette','palette',760+shift,230,{stops:['#080f16','#2a8c9b','#78c6df','#f1bd78','#e9f4f8'].map((c,i)=>({c,auto:false,a:i?1:0}))});
  add('tc-merge','merge',760+shift,450);add('tc-output','output',1000+shift,450);
  wire('tc-audio','audio','tc-cloner','audio');wire('tc-object','object','tc-cloner','object');
  wire('tc-cloner','shape','tc-sound','shape');
  if(stage>=5){wire('tc-sound','shape','tc-gravity','shape');wire('tc-gravity','shape','tc-material','shape');}
  else wire('tc-sound','shape','tc-material','shape');
  wire('tc-material','shape','tc-palette','shape');
  wire('tc-palette','shape','tc-merge','a');wire('tc-merge','image','tc-output','image');
  importProject({format:'audiograph-pro',version:VERSION,layers:[g],settings:{camera:{...SCENE_CAMERA,turn:-28,tilt:18,zoom:stage>=6?10:14,motion:stage>=7?'orbit':'static',speed:3},ground:{...SCENE_GROUND,shape:'circle',height:-3,size:14}}},'Tutorial: 3D Cloner');
  tourInspect(type,property);fit();
}
function tourWaterfall(stage,type='gpuParticles',property){
  const p=validate({format:'audiograph-pro',version:16,layers:TEMPLATES.Waterfall()});
  p.settings.ground={...SCENE_GROUND,visible:false};
  p.layers[1].visible=true;
  const g=p.layers[0],byType=type=>g.nodes.find(n=>n.type===type);
  const audio=byType('audioIn'),particles=byType('gpuParticles'),out=byType('output');
  const chain=[particles,...(stage>=1?[byType('palette')]:[])];
  const merge=node('merge',760,450);merge.id='tutorial-waterfall-merge';
  g.nodes=[audio,...chain,merge,out];g.edges=[];
  chain.forEach((n,i)=>{[n.x,n.y]=[280+240*i,230];if(i)g.edges.push({from:chain[i-1].id,out:'shape',to:n.id,input:'shape'});});
  audio.x=40;audio.y=30;out.x=1000;out.y=450;
  g.edges.push({from:audio.id,out:'audio',to:particles.id,input:'audio'},{from:chain.at(-1).id,out:'shape',to:merge.id,input:'a'},{from:merge.id,out:'image',to:out.id,input:'image'});
  if(stage<2)p.layers=[g];
  importProject(p,'Tutorial: Waterfall');tourInspect(type,property);fit();
}
const SPLASH_GUIDES={
  cloner:{title:'3D Cloner & rigid bodies',demo:true,steps:[
    {sel:'#previewWrap',ws:'studio',run:()=>tourCloner(0),t:'Tidal marbles',txt:'A cool glass-and-amber array on a circular stage. We will turn these clones into a shared physical scene. This tutorial replaces your scene; Undo brings it back.'},
    {sel:'.inspector',run:()=>tourCloner(1,'waveform3d'),t:'One object, many copies',txt:'A small Sphere is wired from its object output into the Cloner. Change the source shape and every copy changes with it.'},
    {sel:'.knob-grid:has([data-property=countX])',run:()=>tourCloner(2,'cloner','countX'),t:'Build the array',txt:'Count X, Y and Z make 30 instances. Spacing keeps their surfaces apart. The automatic Merge shows the result without extra preview wiring.'},
    {sel:'.prop-row:has([data-property=rigidBody])',run:()=>tourCloner(3,'cloner','rigidBody'),t:'Give each clone a body',txt:'Rigid body is now on. Every instance can collide with other clones and rigid objects across layers and receive connected Forces. Nothing falls yet: there is no Gravity node. Gravity also works with Rigid body off; the toggle enables sound impulses and other Forces.'},
    {sel:'.scene-inspector fieldset:has([aria-label="Ground type"])',run:()=>{tourCloner(4);tourSceneSettings();},t:'The ground belongs to the scene',txt:'Scene settings holds the shared Ground. We chose Circle and lowered it beneath the array. Square is also available; Collision only hides it without removing its physical surface.'},
    {sel:'.prop-row:has([data-property=rigid])',run:()=>tourCloner(5,'gravity','rigid'),t:'Attach Gravity',txt:'A Gravity node is connected after the Sound effector. Body gravity is 9.81, pulling the marbles down onto the stage; Bounce controls their rebound. Set Body gravity to 0 to stop acceleration, or use a negative value to pull upward. Gravity only affects the chain it is attached to.'},
    {sel:'.knob-grid:has([data-property=soundForce])',run:()=>tourCloner(6,'soundEffector','soundForce'),t:'Let the music lift them',txt:'Sound impulse is now 2, on the Sound Effector. Hits lift the bodies, and real collisions settle them back onto the circular stage. This node owns the audio response and sound-driven Transforms; a new Cloner comes with it automatically.'},
    {sel:'.scene-inspector fieldset:first-of-type',run:()=>{tourCloner(7);tourSceneSettings();},t:'One moving camera',txt:'Orbit moves around the whole scene, not individual nodes. F frames everything; Tab opens node search; Cmd+F or Ctrl+F toggles fullscreen. Use the Scene ? for camera, physics, ground and Global lighting help.'}],
    done:{label:'Keep exploring'}},
  waterfall:{title:'Particles: Waterfall',demo:true,steps:[
    {sel:'.inspector',ws:'studio',run:()=>tourWaterfall(0),t:'Start with particles',txt:'We are rebuilding the saved Waterfall scene, one part at a time. The audio source drives emission, while life, amount, size and trails shape the stream. This replaces your scene; Undo brings it back.'},
    {sel:'.inspector',run:()=>tourWaterfall(1,'palette'),t:'Colour the current',txt:'The original Rose ramp moves from transparent plum through rose and peach to green. Transparent quiet particles keep the bright stream crisp against black.'},
    {sel:'#layers',run:()=>tourWaterfall(2),t:'Add the fluid undertow',txt:'The original second layer is now restored: a blue, teal and gold fluid simulation with its own Palette and Bloom, composited in Screen mode. Together they recreate Waterfall.'},
    {sel:'.scene-inspector',run:()=>{tourWaterfall(2);tourSceneSettings();},t:'Frame the whole waterfall',txt:'Both layers share the Scene camera. Adjust its view here, press F to frame live particles, or choose Orbit for a moving view. Ground and HDR/EXR illumination are also scene-wide.'}],
    done:{label:'Keep exploring'}},
  visualize:{title:'Visualize',steps:[
    {sel:'#previewWrap',ws:'studio',t:'The preview',txt:'This is what your audience sees, live with the music. Drag to orbit 3D, right-drag to pan, scroll or pinch to zoom, double-click to reset the view.'},
    {sel:'#graphViewport',t:'Nodes and wires',txt:'Every look is a small graph: sound flows from Audio through nodes that draw, colour and distort it, into Output. Drag from an output to an input to connect; click a wire to remove it.'},
    {sel:'.library',t:'Add from the Library',txt:'Waveforms, particles, 3D, deformers, colour and Post FX. Click an item to insert it after the selected node, or drag it onto the graph. Shift+A searches.'},
    {sel:'.inspector',t:'Tune in the Inspector',txt:'Select a node to see its knobs. Drag to change, double-click to type. The small dot beside a knob makes it move on its own.'},
    {sel:['#audioName','#spectrum'],t:'Bring your sound',txt:'Click the source to load a song, or use the Mic or System audio. Everything reacts to it.'}]},
  presets:{title:'Presets',steps:[
    {sel:'#templates',ws:'studio',t:'Start from a template',txt:'Ready-made looks, including every original Audiograph preset. Loading one replaces the graph; Undo brings yours back.'},
    {sel:['#randomGraph','#reset'],t:'Random and Reset',txt:'Random builds a surprise graph. Reset returns to the simple starting scene.'},
    {sel:'#save',t:'Save your own',txt:'Save → Save as template adds your look to Templates → User templates, ready for next time.'}],
    done:{label:'Choose a template',run:()=>openTemplates()}},
  auto:{title:'Autopilot',demo:true,steps:[
    {sel:'#modeAuto',ws:'auto',t:'Autopilot',txt:'Autopilot is a hands-free VJ: it listens to the song (intro, build-ups, drops, breakdowns) and builds a new look for each moment, crossfading between them. The test track plays so you can follow along.'},
    {sel:'.prop-row:has([data-property=apLive])',t:'Turn it on',txt:'On starts following the music; Off keeps whatever is showing. Everything it does is undoable, so you can always return to your own scene.'},
    {sel:'.ap-prompt',t:'Describe the show',txt:'Type a vibe: mood, colours, shapes, motion (“slow dreamy blue and gold spirals”, “neon particles, fast”). Leave it empty and Autopilot roams freely. Single colours become rich gradients automatically.'},
    {sel:'[data-property=apRead]',t:'What it understood',txt:'This line shows how your words were read: colours, mood, emitters and any drivers or masks (“breathing slowly”, “glitchy highs”, “masked by text \"FLOW\"”).'},
    {sel:'#autoPanel .knob-grid:has([data-property=apMatch])',t:'Prompt match',txt:'How closely it sticks to your words. Lower values let it surprise you with bolder combinations.'},
    {sel:'.prop-row:has([data-property=apWrite])',t:'Let it write',txt:'Write makes Autopilot invent its own descriptions at each change, so the show keeps evolving. Typing in Describe takes over again.'},
    {sel:'#apStatus',t:'Follow the music',txt:'The bar shows the energy and the section it hears. Drops get bigger, brighter looks; breakdowns calm down. If a look comes out washed out, it recolours it.'},
    {sel:['.prop-row:has([data-property=apChanges])','.prop-row:has([data-property=apLayers])'],t:'How much changes',txt:'Colours only recolours your scene, Mood also moves its knobs, Everything builds whole new looks. Layers sets how many it stacks (Auto picks by energy).'},
    {sel:'.prop-row:has([data-property=apTrigger])',t:'When it changes',txt:'Song changes on sections of the song (Every sets the longest wait). Bass, Beat, Highs or Loudness change on hits above Level, at least Gap seconds apart.'},
    {sel:['[data-property=apNext]','[data-property=apHold]'],t:'Next and Hold',txt:'Next changes the look now. Hold keeps the current one until you release it: great for a moment you love.'},
    {sel:'#autoPanel .ws-block:last-child',t:'Preset Morph',txt:'Prefer the classic presets? Build a playlist here and press Play to glide between them over time or on the beat, in order or shuffled.'},
    {sel:'#modeMap',t:'On a projection',txt:'Projecting onto an object? Mapping has its own Autopilot (Animate) that reveals parts of the object with the beat and hits the drops. The Mapping tutorial shows it.'}],
    done:{label:'Start Autopilot',run:()=>{apStart();renderAutoPanel();message('Autopilot is following the music');}}},
  project:{title:'Mapping',demo:true,steps:[
    {sel:'#modeMap',ws:'map',t:'Projection mapping',txt:'Mapping fits your visuals onto real things: walls, screens, a building or a sculpture. It is saved with your scene and stays when you change looks.'},
    {sel:'[data-property=mapAdd]',t:'Flat surfaces',txt:'+ Surface adds flat layouts (a screen, a corridor, a triptych, a cube). Drag each corner on the preview onto what the projector hits; curved grids bend around columns.'},
    {sel:'[data-property=mapAdd3d]',run:()=>tourNeed3d(),t:'3D objects',txt:'+ 3D object loads a model of your object (OBJ, FBX, USD, glTF) or adds a primitive. We added a Cube so you can try everything; Undo removes it.'},
    {sel:'#previewWrap',t:'Line up the projector',txt:'Drag to orbit, right-drag to pan, scroll to zoom: match the view to where your projector stands. Handles only show here, never on the projector.'},
    {sel:'#mapPanel [data-map-cat=camera]',run:()=>tourNeed3d(),t:'Camera and calibration',txt:'The Camera section holds the projector’s exact position. Calibrate solves it for you: click 6 or more corners on the model and drag each dot to where it really lands.'},
    {sel:'#mapPanel [data-map-cat=projection]',run:()=>tourNeed3d(),t:'How the picture wraps',txt:'Box wraps the visuals around the object from all sides (the default), Front throws them from the projector, UV uses the model’s own layout.'},
    {sel:'#mapPanel [data-map-cat=animate]',run:()=>tourNeed3d(),t:'Animate the object',txt:'Effects play on the object without moving the mesh: reveals, edges, glitches, flashes, shock waves. Each card’s Map decides where it shows: noise, rings, dissolve, depth, parts…'},
    {sel:'#mapPanel .fx-mix:not(.fx-cues):not(.fx-tags)',run:()=>tourNeed3d(),t:'Combos and Re-pick',txt:'Combos switch on a ready-made mix to start from. Re-pick sets how often Parts and Random reveal new pieces, on the beat.'},
    {sel:'.prop-row:has([data-property=surf3dFxAuto])',run:()=>tourNeed3d(true),t:'Mapping Autopilot',txt:'Autopilot plays the object for you: it reads the song map (intro, build, drop, break), reveals parts with the beat and fires a flash or glitch on each drop. Phrase sets how often it moves on.'},
    {sel:'#mapPanel .fx-cues',run:()=>tourNeed3d(),t:'Cues',txt:'Save cue keeps the effects playing now. Launch cues with a click, keys 1–9 or MIDI pads; they crossfade in, then Autopilot carries on.'},
    {sel:'#mapPanel .fx-tags',run:()=>tourNeed3d(),t:'Tag the parts',txt:'Tell it what the parts are: pick Windows, Columns, Roof or Accent and click parts on the preview. Autopilot then plays facades on windows and traces columns.'},
    {sel:'#mapPanel [data-map-cat=post]',run:()=>tourNeed3d(),t:'Post FX on the object',txt:'Glow, trails, kaleidoscope and tone for this surface only, applied after the projection.'},
    {sel:'.prop-row:has([data-property=mapProjectors])',t:'More projectors',txt:'With 2–4 projectors side by side, Output opens one window each; Overlap and Blend fade the seams away.'},
    {sel:'#mapPanel .map-sub:has([data-property=mapRemotePair])',t:'Phone remote',txt:'Connect phone shows a QR code: scan it on the same Wi-Fi, then paste the code it shows back here. Your phone gets Master, Blackout, Autopilot, Next, cues and a box to describe the look.'},
    {sel:'#output',t:'Send it out',txt:'Detach opens a clean output window: drag it to the projector and double-click for fullscreen. If the computer struggles, mapping lowers its resolution for a moment and recovers.'}],
    done:{label:'Done'}},
  export:{title:'Export',steps:[
    {sel:'#exportVideo',ws:'studio',t:'Export a video',txt:'Renders a sound file offline, frame by frame, to MP4: up to 4K at 60 fps with no dropped frames, however heavy the scene.'},
    {sel:'#record',t:'Record live',txt:'REC captures exactly what you see and hear in real time, including mic or system audio and your knob and MIDI moves.'},
    {sel:['#snap','#resolution'],t:'Stills and resolution',txt:'The camera saves the current frame as a PNG. The resolution menu sets the size for preview, snapshots, recording and the detached output.'}],
    done:{label:'Export video',run:()=>openExport()}},
  share:{title:'Share',steps:[
    {sel:'#shareButton',ws:'studio',t:'Share a link',txt:'Share turns your whole scene into a link. Whoever opens it gets the same look, ready to play with their own music.'},
    {sel:['label:has(#import)','#save'],t:'Scene files',txt:'Save writes an .ag scene file (⌘S) and Open loads one back: handy for backups or sending the full project.'}],
    done:{label:'Create link',run:()=>openShare()}}
};
const SPLASH_ITEMS=[
  ['visualize','Visualize','waveform','Build visuals with nodes'],
  ['cloner','3D','cube','3D Cloner & rigid bodies, with Scene settings'],
  ['waterfall','Particles','particles','Build the Waterfall particle scene'],
  ['presets','Presets','presets','Start from a template'],
  ['auto','Auto-play','auto','Autopilot: describe a show and let it follow the music'],
  ['project','Project','project','Projection mapping onto walls, objects and screens'],
  ['export','Export','export','Render a video file'],
  ['share','Share','share','Share this scene as a link']
];
let splashAfter=null;
function splashColor(i){const c=CATEGORIES.map(c=>c.color);return c[Math.round((i+.5)*(c.length-1)/SPLASH_ITEMS.length)];}
function splashGradient(i){const c=CATEGORIES.map(c=>c.color),n=SPLASH_ITEMS.length,a=c[Math.round(i*(c.length-1)/n)],b=c[Math.round((i+1)*(c.length-1)/n)];return `linear-gradient(90deg,${a},${b})`;}
function buildSplash(){
  const menu=$('splashMenu');if(menu.childElementCount)return;
  SPLASH_ITEMS.forEach(([id,label,icon,hint],i)=>{
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${SPLASH_ICONS[icon]}</svg>`;
    const b=el('button','splash-item');b.type='button';b.dataset.splash=id;b.title=hint;
    b.style.setProperty('--g',splashGradient(i));b.style.setProperty('--icon',`url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
    b.append(el('span','splash-icon'),el('span','splash-label',label));
    b.onclick=()=>{splashAfter=null;closeSplash();openGuide(id);};menu.append(b);
  });
}
// Background clips, recorded from templates; shuffled each time so the welcome never looks the same twice.
const SPLASH_CLIPS=['doppler','cell','eternity','fractal','sacred-geometry','tree','ripples'];
const splashPlayer={order:[],at:0,front:0,fading:false};
function splashNextClip(){
  const P=splashPlayer;if(P.at>=P.order.length){const last=P.order.at(-1);P.order=[...SPLASH_CLIPS].sort(()=>Math.random()-.5);if(P.order[0]===last)P.order.push(P.order.shift());P.at=0;}
  return `./splash/${P.order[P.at++]}.mp4`;
}
function splashVids(){return [...document.querySelectorAll('#splash .splash-video')];}
function splashPlay(v){v.play?.().catch(()=>{});}
function splashSwap(){
  const P=splashPlayer,vs=splashVids();if(P.fading)return;P.fading=true;
  const cur=vs[P.front],nxt=vs[1-P.front];
  nxt.onplaying=()=>{nxt.onplaying=null;nxt.classList.add('ready');cur.classList.remove('ready');P.front=1-P.front;setTimeout(()=>{cur.pause();P.fading=false;},1000);};
  nxt.src=splashNextClip();splashPlay(nxt);
}
// The clips are centred on the logo's circle (48.7% across, 44.3% down splash-logo.png): the video box grows (still
// covering the card) so its middle sits at the circle's centre.
const LOGO_CIRCLE=[.487,.443];
function splashAlign(){
  const card=document.querySelector('#splash .splash-card'),logo=document.querySelector('#splash .splash-logo');if(!card||!logo||$('splash').hidden)return;
  const c=card.getBoundingClientRect(),l=logo.getBoundingClientRect();if(!c.height||!l.height)return;
  const fit=(v,size)=>{const f=Math.min(1,Math.max(0,v/size)),s=2*Math.max(f,1-f);return [(f-s/2)*100+'%',s*100+'%'];};
  const [vx,vw]=fit(l.left+l.width*LOGO_CIRCLE[0]-c.left,c.width),[vy,vh]=fit(l.top+l.height*LOGO_CIRCLE[1]-c.top,c.height);
  for(const [k,v] of [['--splash-vx',vx],['--splash-vw',vw],['--splash-vy',vy],['--splash-vh',vh]])card.style.setProperty(k,v);
}
addEventListener('resize',splashAlign);
function splashVideo(){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const P=splashPlayer,vs=splashVids();
  if(!P.order.length){
    for(const v of vs)v.addEventListener('timeupdate',()=>{if(v===vs[P.front]&&v.duration&&v.currentTime>v.duration-1.1)splashSwap();});
    const v=vs[0];v.onplaying=()=>{v.onplaying=null;v.classList.add('ready');};v.src=splashNextClip();
  }
  splashPlay(vs[P.front]);
}
function openSplash(){prepareTestTrack();buildSplash();splashVideo();const s=$('splash');s.hidden=false;document.body.classList.add('splash-on');splashAlign();$('splash').querySelector('.splash-logo')?.addEventListener('load',splashAlign,{once:true});try{$('splashHide').checked=!!localStorage.getItem(SPLASH_KEY);}catch{}}
function closeSplash(){const s=$('splash');if(s.hidden)return;s.hidden=true;document.body.classList.remove('splash-on');for(const v of splashVids())v.pause();splashPlayer.fading=false;const f=splashAfter;splashAfter=null;f?.();}
$('splashClose').onclick=closeSplash;
// Start opens the studio with the Audio node selected, so the first thing to do is choose a sound.
function focusAudioNode(){const n=graph().nodes.find(m=>m.type==='audioIn');if(!n)return;selected=n.id;multi.clear();renderUI();}
$('splashStart').onclick=()=>{splashAfter=null;closeSplash();focusAudioNode();};
$('splashTour').onclick=()=>{splashAfter=null;closeSplash();tour.start();};
$('splash').addEventListener('pointerdown',e=>{if(e.target.id==='splash')closeSplash();});
addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('splash').hidden){e.preventDefault();e.stopImmediatePropagation();closeSplash();}},true);
$('splashHide').onchange=e=>{try{e.target.checked?localStorage.setItem(SPLASH_KEY,'1'):localStorage.removeItem(SPLASH_KEY);}catch{}};
$('openSplash').onclick=()=>{$('help').close();openSplash();};
{const q=new URLSearchParams(location.search);let hide=false;try{hide=!!localStorage.getItem(SPLASH_KEY);}catch{}
  const show=q.has('splash')||(!hide&&!navigator.webdriver&&!q.has('demo')&&!q.has('notour')&&!SHARED_AT_LOAD);
  if(show){splashAfter=()=>tour.maybeInvite();openSplash();}else tour.maybeInvite();}
window.__agSplash={open:openSplash,close:closeSplash};

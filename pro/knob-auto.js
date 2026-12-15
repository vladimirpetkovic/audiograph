import {wander} from './wander.js';

const SURFACE={
  surfOpacity:['opacity',100],surfFeather:['feather',100],
  mapTrackSpeed:['speed',1],mapTrackTime:['hold',1],
  surf3dscale:['scale',1],surf3dAnimSpeed:['anim.speed',1],
  surf3dScale3:['xf.scale',1],surf3dAOStrength:['ao.strength',100],surf3dAORadius:['ao.radius',100]
};
for(const axis of ['X','Y','Z']){
  SURFACE['surf3dMove'+axis]=['xf.'+axis.toLowerCase(),1];
  SURFACE['surf3dRot'+axis]=['xf.r'+axis.toLowerCase(),1];
  SURFACE['surf3dScale'+axis]=['xf.s'+axis.toLowerCase(),1];
}
for(const key of ['yaw','pitch','distance','roll','panX','panY','focal'])SURFACE['surf3d'+key]=['camera.'+key,1];
for(const [label,key,scale] of [['Bright','bright',100],['Contrast','contrast',100],['Kaleido','kaleido',1],
  ['KSpin','kspin',1],['Trails','trails',100],['Feedback','feedback',100],['Zoom','zoom',100],['Rotate','rotate',1]])
  SURFACE['surf3dPost'+label]=['post.'+key,scale];

export function controlTarget(property,id=''){
  let match;
  if((match=/^sceneCamera:(\w+)$/.exec(property)))return {scope:'scene',path:'camera.'+match[1],id:''};
  if((match=/^scene:(ground|lighting|environment):(\w+)$/.exec(property)))return {scope:'scene',path:match[1]+'.'+match[2],id:''};
  if(property==='layerOpacity')return {scope:'layer',path:'opacity',scale:100,id};
  if(property==='mapProjOverlap'||property==='mapProjGamma')return {scope:'projectors',path:property==='mapProjOverlap'?'overlap':'gamma',scale:property==='mapProjOverlap'?100:1,id:''};
  if(/^ap(Match|Every|Level|Gap)$/.test(property))return {scope:'autopilot',path:property.slice(2).toLowerCase(),id:''};
  if(property==='tmDuration'||property==='tmMix')return {scope:'morph',path:property==='tmMix'?'mix':'duration',id:''};
  let target=Object.hasOwn(SURFACE,property)?SURFACE[property]:null;
  if((match=/^surf3dFx(Disp|Edge|Build|Explode|Flow|Scan|Shock|Flicker|Snake|Outline|Curves|Morph|Echo|Light|Auto|Reveal|Impact)(\w+)$/.exec(property))){
    const fx={Disp:'disp',Edge:'edges',Shock:'shock',Auto:'auto'}[match[1]]||match[1].toLowerCase();
    const key=match[2][0].toLowerCase()+match[2].slice(1);
    const percent=['amount','scale','fill','length','width','move','rotate','dark'].includes(key)&&
      !(fx==='morph'&&key==='scale')&&!(fx==='edges'&&key==='width')&&!(fx==='impact'&&key==='length');
    target=['fx.'+fx+'.'+key,percent?100:1];
  }
  return target?{scope:'surface',path:target[0],scale:target[1],id}:null;
}

export const controlId=entry=>entry.id+':'+entry.property;
export function cleanControlAuto(value){
  if(value===undefined)return [];
  if(!Array.isArray(value)||value.length>256)throw Error('Invalid automatic controls');
  const out=new Map();
  for(const entry of value){
    if(!entry||typeof entry.property!=='string'||typeof entry.id!=='string'||entry.id.length>80||
      !Number.isFinite(entry.min)||!Number.isFinite(entry.max)||entry.min>=entry.max||Math.abs(entry.min)>10000||Math.abs(entry.max)>10000||
      !Number.isFinite(entry.step)||entry.step<=0||!Number.isFinite(entry.home))throw Error('Invalid automatic control');
    const target=controlTarget(entry.property,entry.id);
    if(!target||!target.path.split('.').every(k=>/^[A-Za-z]\w*$/.test(k)&&!['constructor','prototype','__proto__'].includes(k)))
      throw Error('Unknown automatic control');
    out.set(controlId(entry),{property:entry.property,id:entry.id,min:entry.min,max:entry.max,step:entry.step,
      home:Math.max(entry.min,Math.min(entry.max,entry.home))});
  }
  return [...out.values()];
}

const read=(object,path)=>path.split('.').reduce((value,key)=>value?.[key],object);
const trackMotion=new Map();
function write(object,path,value){
  const keys=path.split('.'),key=keys.pop();
  let out={...object},at=out,source=object;
  for(const k of keys){source=source?.[k];at[k]={...source};at=at[k];}
  at[key]=value;
  return out;
}
export function controlValue(entry,home,clock){
  const range=entry.max-entry.min,angle=/turn|tilt|rotate|rot[XYZ]|yaw|pitch|roll/i.test(entry.property),
    amplitude=angle?Math.min(25,range*.35):range*.35;
  const value=Math.max(entry.min,Math.min(entry.max,home+wander(controlId(entry),clock)*amplitude));
  return /^(sceneCamera:focal|surf3dFx(Auto|Snake)Count|surf3dPostKaleido)$/.test(entry.property)?
    Math.max(entry.min,Math.min(entry.max,entry.min+Math.round((value-entry.min)/entry.step)*entry.step)):value;
}

// Render copies keep automation out of the saved home values and undo history.
export function driftControls(project,clock,shown,time=clock){
  const entries=project.settings?.knobAuto;
  if(!entries?.length)return project;
  let out={...project,settings:{...project.settings},layers:[...project.layers],mapping:project.mapping};
  for(const entry of entries){
    const target=controlTarget(entry.property,entry.id),{scope,path,scale=1}=target;
    let object,index;
    if(scope==='scene')object=out.settings;
    else if(scope==='layer'){index=out.layers.findIndex(g=>g.id===entry.id);object=out.layers[index];}
    else if(scope==='projectors')object=out.mapping?.projectors;
    else if(scope==='surface'){index=out.mapping?.surfaces.findIndex(s=>s.id===entry.id);object=out.mapping?.surfaces[index];}
    else continue;
    if(!object)continue;
    const stored=read(object,path);
    if(stored===undefined)continue;
    const focal=entry.property==='sceneCamera:focal';
    const home=focal?FOCAL_LENGTHS.indexOf(String(stored)):Number(stored)*scale;
    if(!Number.isFinite(home)||focal&&home<0)continue;
    const value=controlValue(entry,home,clock);
    shown?.set(controlId(entry),value);
    const changed=write(object,path,focal?FOCAL_LENGTHS[Math.round(value)]:value/scale);
    if(scope==='scene')out.settings=changed;
    else if(scope==='layer')out.layers[index]=changed;
    else if(scope==='projectors')out.mapping={...out.mapping,projectors:changed};
    else{
      const surfaces=[...out.mapping.surfaces];surfaces[index]=changed;
      if(path==='speed'&&object.track&&object.playing){
        const source=project.mapping.surfaces[index],now=source.sync?time:performance.now()/1000,key=controlId(entry);
        let motion=trackMotion.get(key);
        if(!motion||motion.track!==source.track||motion.base!==source.speed||motion.offset!==source.offset||now<motion.time||now-motion.time>1)
          motion={track:source.track,base:source.speed,offset:source.offset,time:now,speed:source.speed,phase:now*source.speed+source.offset};
        motion.phase+=(now-motion.time)*(motion.speed+value)/2;motion.time=now;motion.speed=value;
        changed.offset=motion.phase-now*value;
        if(trackMotion.size>256)trackMotion.clear();
        trackMotion.set(key,motion);
      }
      if(path.startsWith('camera.')&&!['camera.panX','camera.panY'].includes(path))changed.trackOn=false;
      if(path==='hold')changed.playing=false;
      out.mapping={...out.mapping,surfaces};
    }
  }
  if(out.settings.lighting?.hazeEnd<out.settings.lighting?.hazeStart)
    out.settings={...out.settings,lighting:{...out.settings.lighting,hazeEnd:out.settings.lighting.hazeStart+.01}};
  return out;
}

export const FOCAL_LENGTHS=['14','18','24','28','35','50','85','135','200'];

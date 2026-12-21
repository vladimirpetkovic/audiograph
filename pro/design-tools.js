// Local design tools operate on graph data only. Callers own preview, approval and persistence.
import {TYPES,SCENE_CAMERA_PROPS,LIMITS,LAYER_BLENDS,MAX_STOPS,inputsOf,resolveOut,compatible,portType,node,validate} from './graph.js';
import {parse,assertGeneratable,BLOCKED_MODES,FX_COST} from './autopilot.js';

const copy=value=>structuredClone(value);
const object=value=>value!==null&&typeof value==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(value));
const own=(value,key)=>Object.hasOwn(value,key);
const ID={type:'string',pattern:'^[a-zA-Z0-9_-]{1,80}$'};
const COLOR={type:'string',pattern:'^#[0-9a-fA-F]{6}$'};
const shape=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false});
const BLOCKED=new Set(['cellular','shader','templateMorph','lut','camera3d','computer','liveData','webcam','camera','lights']);
const MEDIA=new Set(['image','video','imageEQ','videoEQ','splat']);
const SAFE=Object.keys(TYPES).filter(type=>!BLOCKED.has(type)&&TYPES[type].category!=='ai');
const FX_BUDGET=6;
// G3CAP / G3NET in web/index.html. Reject instance trimming instead of designing a truncated array.
const CLONE_CAP={low:4000,med:10000,high:20000,ultra:40000},NETWORK_CAP=3000;
const CLONE_TRIANGLES={low:1200000,med:2500000,high:5000000,ultra:9000000};
const GPU_LINE_PROPS=new Set(['density','height','thick','contrast','sensitivity','fade','varyHeight','varyThick']);
// Numeric AG_SIM_UI controls in web/index.html, not an open-ended engine option bag.
const SIM_OPTIONS=Object.fromEntries(Object.entries({
  simparticles:[
    ['pSpAmount','Amount',10,200,100,5],['pSpLife','Lifetime',5,600,30,1],['pSpSize','Size',1,30,3,1],
    ['pSpSpeed','Launch speed',10,200,10,5],['pSpDrag','Drag',0,100,100,1],['pSpGravity','Gravity',-100,100,-3,1],
    ['pSpAttract','Centre pull',-100,100,0,1],['pSpSwirl','Swirl',-100,100,43,1],['pSpSpin','Emitter spin',-100,100,0,5],
    ['pSpTurb','Turbulence',0,100,46,1],['pSpTurbScale','Turbulence scale',10,100,66,1],['pSpTrail','Trails',0,10000,55,1]
  ],
  simfluid:[
    ['pSfJets','Jets',4,24,12,1],['pSfForce','Jet force',0,200,100,5],['pSfDye','Dye',0,200,100,5],
    ['pSfRadius','Splat size',2,30,8,1],['pSfSwirl','Swirl',-100,100,40,1],['pSfSpin','Emitter spin',-100,100,0,5],
    ['pSfVisc','Viscosity',0,100,15,1],['pSfFade','Dye fade',0,100,40,1],['pSfVort','Vorticity',0,100,45,1],
    ['pSfIter','Pressure iterations',8,48,24,2],['pSfShade','Shading',0,100,55,1]
  ],
  simsmoke:[
    ['pSmSpeed','Smoke speed',5,150,25,5],['pSmJets','Burners',3,24,10,1],['pSmEmit','Output',0,200,100,5],
    ['pSmHeat','Heat',0,200,100,5],['pSmBuoy','Buoyancy',0,200,100,5],['pSmCool','Cooling',0,100,35,1],
    ['pSmDiss','Dissipation',0,100,32,1],['pSmVort','Vorticity',0,100,55,1],['pSmTurb','Turbulence',0,100,30,1],
    ['pSmSpin','Emitter spin',-100,100,0,5],['pSmWind','Wind',-100,100,0,1],['pSmIter','Pressure iterations',8,48,24,2],
    ['pSmLight','Light angle',0,360,135,5],['pSmLightI','Light',0,200,100,5],['pSmOpac','Density',20,300,100,5],
    ['pSmShadow','Self-shadow',0,100,70,1],['pSmEmber','Glow',0,100,40,1]
  ],
  simsand:[
    ['pSaGrain','Grain size',1,6,2,1],['pSaAmount','Emission',0,200,85,5],['pSaRadius','Source width',1,15,3,1],
    ['pSaSpeed','Settling speed',10,300,120,5],['pSaGravity','Gravity',0,100,100,5],['pSaFriction','Friction',0,100,35,1],
    ['pSaWind','Wind',-100,100,0,5],['pSaKick','Beat scatter',0,200,100,5]
  ]
}).map(([mode,rows])=>[mode,Object.fromEntries(rows.map(([key,label,min,max,value,step])=>
  [key,{kind:'number',label,min,max,value,step}]))]));
const simModes=mode=>Array.isArray(mode)?mode:[mode??TYPES.gpuParticles.props.mode.value];
const simOptions=mode=>Object.assign({},...simModes(mode).map(m=>own(SIM_OPTIONS,m)?SIM_OPTIONS[m]:{}));
const activeSimModes=p=>[...new Set(p.layers.flatMap(layer=>layer.nodes.filter(n=>n.type==='gpuParticles').map(n=>n.props.mode)))];
const RULES=[
  'Edits are an atomic ordered array. IDs are project-wide; connections stay inside one layer.',
  'Disconnect an occupied input before connecting its replacement. Repeating the exact connection is a no-op. No cycles or implicit rewiring.',
  'Removing a node bridges exactly one incoming and one outgoing connection; disconnect branches explicitly first.',
  'addLayer creates an empty graph. Add an output and connect visual nodes to make it visible.',
  'Only active/requested types have detailed controls. Request types to discover more; omitted addNode props use engine defaults.',
  'GPU controls are simulation-specific. Use only listed opts keys; patches preserve siblings. Change mode, then inspect again for its controls.',
  'Imported media stays local and is read-only. No imports, code, shader, arbitrary options, Sine/Fractal/Cellular visuals.',
  'Use setCamera for the scene camera. The sine LFO and fixed Math arithmetic are controls, not custom code.',
  'Cloner counts multiply X*Y*Z (linear uses X). Mesh detail multiplies triangle cost; actual meshes can lower the runtime instance cap.',
  'Existing authored FX and clone overages may stay unchanged or decrease; increases and new layers/nodes use the normal budgets.',
  'GPU fluidResolution is volumetric: memory/work grows cubically. Prefer small clone arrays and low detail, then preview.',
  'Explicit prompt subjects, colors and exclusions are checked; unchanged existing palette state does not block unrelated edits.'
];

function safeType(type,create=false){
  if(typeof type!=='string'||!SAFE.includes(type)||create&&MEDIA.has(type))
    throw Error('Forbidden or unknown design feature: '+String(type));
  return TYPES[type];
}
function controlSchema(spec){
  if(spec.kind==='number')return {type:'number',minimum:spec.min,maximum:spec.max};
  if(spec.kind==='bool')return {type:'boolean'};
  if(spec.kind==='color')return {...COLOR};
  if(spec.kind==='select')return {type:'string',enum:spec.choices.slice()};
  if(spec.kind==='text')return {type:'string',maxLength:spec.max};
  if(spec.kind==='stops')return {type:'array',minItems:2,maxItems:MAX_STOPS,items:shape({
    c:{...COLOR},a:{type:'number',minimum:0,maximum:1},auto:{type:'boolean'}
  },['c'])};
  return null;
}
function controls(type,mode){
  safeType(type);
  return Object.fromEntries(Object.entries(TYPES[type].props).flatMap(([key,spec])=>{
    if(type==='gpuParticles'){
      if(GPU_LINE_PROPS.has(key)||spec.sims&&!simModes(mode).some(m=>spec.sims.includes(m)))return [];
      if(key==='opts'){
        const options=simOptions(mode);
        return Object.keys(options).length?[[key,shape(Object.fromEntries(Object.entries(options).map(([k,s])=>[k,controlSchema(s)])))]]:[];
      }
    }
    const schema=controlSchema(spec);if(!schema)return [];
    if(key==='mode'&&['waveform2d','waveform3d'].includes(type))
      schema.enum=schema.enum.filter(mode=>![...BLOCKED_MODES,'custom','model'].includes(mode));
    if(type==='cloner'&&['countX','countY','countZ'].includes(key))schema.type='integer';
    return [[key,schema]];
  }));
}
function safeNode(n){
  safeType(n.type);
  if(['waveform2d','waveform3d'].includes(n.type)&&[...BLOCKED_MODES,'custom'].includes(n.props.mode))
    throw Error('Forbidden visual: '+n.props.mode);
}
const CAMERA=Object.fromEntries(Object.entries(SCENE_CAMERA_PROPS).map(([key,spec])=>[key,controlSchema(spec)]));

function check(value,schema,path){
  if(schema.type==='object'){
    if(!object(value))throw Error(path+' must be an object');
    for(const key of schema.required||[])if(!own(value,key))throw Error(path+'.'+key+' is required');
    for(const [key,item] of Object.entries(value)){
      if(!own(schema.properties,key))throw Error('Unknown or forbidden property: '+path+'.'+key);
      check(item,schema.properties[key],path+'.'+key);
    }
  }else if(schema.type==='array'){
    if(!Array.isArray(value)||value.length<schema.minItems||value.length>schema.maxItems)throw Error('Invalid array: '+path);
    value.forEach((item,i)=>check(item,schema.items,`${path}[${i}]`));
  }else if(schema.type==='number'||schema.type==='integer'){
    if(typeof value!=='number'||!Number.isFinite(value)||value<schema.minimum||value>schema.maximum||
      schema.type==='integer'&&!Number.isInteger(value))
      throw Error(`${path} must be ${schema.type==='integer'?'an integer':'a finite number'} in ${schema.minimum}..${schema.maximum}`);
  }else if(schema.type==='boolean'){
    if(typeof value!=='boolean')throw Error(path+' must be boolean');
  }else if(schema.type==='string'){
    if(typeof value!=='string'||schema.pattern&&!new RegExp(schema.pattern).test(value)||
      schema.maxLength!==undefined&&value.length>schema.maxLength||schema.minLength!==undefined&&value.length<schema.minLength||
      schema.enum&&!schema.enum.includes(value))throw Error('Invalid or forbidden value: '+path);
  }
}
function selected(project,types){
  if(!Array.isArray(types))throw Error('Requested types must be an array');
  types.forEach(type=>safeType(type));
  return new Set([...project.layers.flatMap(layer=>layer.nodes.map(n=>n.type)).filter(type=>SAFE.includes(type)),...types]);
}
function safeProps(n){
  if(!SAFE.includes(n.type))return {};
  const keys=controls(n.type,n.props.mode),options=n.type==='gpuParticles'?simOptions(n.props.mode):{};
  return Object.fromEntries(Object.entries(n.props).filter(([key])=>own(keys,key)).map(([key,value])=>[key,
    key==='opts'?Object.fromEntries(Object.entries(value).filter(([k,v])=>own(options,k)&&v!==options[k].value)):copy(value)]));
}
function ports(type,mode){
  const props=controls(type,mode);
  return Object.fromEntries(Object.entries(inputsOf(type)).filter(([key])=>own(TYPES[type].inputs,key)||own(props,key)));
}

/**
 * JSON-safe graph evidence for a model, never a project serialization.
 * Media keys, paths, code and opaque legacy look/options are omitted; only active,
 * allowlisted simulation options with nondefault values are described.
 */
export function describeDesign(project){
  const p=validate(copy(project)),s=p.settings;
  return {settings:{background:s.background??'#000000',camera:copy(s.camera),
    ...(s.ground&&{ground:copy(s.ground)}),...(s.lighting&&{lighting:copy(s.lighting)}),
    ...(s.performance&&{performance:copy(s.performance)}),
    ...(s.environment&&{environment:{present:true,intensity:s.environment.intensity,rotation:s.environment.rotation}})},
  layers:p.layers.map(layer=>({id:layer.id,name:layer.name,visible:layer.visible,opacity:layer.opacity,blend:layer.blend,
    nodes:layer.nodes.map(n=>{
      const props=safeProps(n),spec=TYPES[n.type].props;
      return {id:n.id,type:n.type,...(!SAFE.includes(n.type)&&{readOnly:true}),...(n.media&&{importedMedia:true}),
        ...(n.bypass&&{bypass:true}),props:Object.fromEntries(Object.entries(props).filter(([key,value])=>
          !(n.type==='palette'&&(key==='stops'&&n.props.mode==='solid'||key==='solid'&&n.props.mode!=='solid'))&&
          !(key==='words'&&n.type==='waveform3d'&&n.props.mode!=='text3d')&&
          (['mode','render','layout','stops','solid','text','words'].includes(key)||JSON.stringify(value)!==JSON.stringify(spec[key].value))))};
    }),edges:layer.edges.map(({from,out,to,input})=>({from,out,to,input}))}))};
}

/** Discover all safe types, expanding typed parameters and ports only on demand. */
export function designCatalog(project,types=[]){
  const p=validate(copy(project)),detail=selected(p,types),active=activeSimModes(p),modes=active.length?active:simModes();
  return {rules:RULES.slice(),limits:{...LIMITS,fxCostPerLayer:FX_BUDGET,maxEdits:256,maxPaletteStops:MAX_STOPS,
    cloneInstances:copy(CLONE_CAP),cloneTriangles:copy(CLONE_TRIANGLES),networkInstances:NETWORK_CAP},
    camera:copy(CAMERA),layer:{opacity:{type:'number',minimum:0,maximum:1},visible:{type:'boolean'},blend:{type:'string',enum:LAYER_BLENDS.slice()}},
    features:SAFE.map(type=>{
      const t=TYPES[type];
      return {type,name:t.label,description:t.description.split(/(?<=\.)\s/)[0],category:t.category,
        ...(MEDIA.has(type)&&{existingOnly:true}),renderCost:FX_COST[type]||0,
        ...(detail.has(type)&&{...(type==='gpuParticles'&&{activeModes:modes.slice()}),inputs:ports(type,modes),outputs:copy(t.outputs),
          controls:Object.fromEntries(Object.entries(controls(type,modes)).map(([key,schema])=>[key,{...schema,
            ...(type==='gpuParticles'&&key==='opts'&&{properties:Object.fromEntries(Object.entries(schema.properties).map(([k,s])=>
              [k,{...s,title:simOptions(modes)[k].label,default:simOptions(modes)[k].value,sims:modes.filter(m=>own(simOptions(m),k))}]))}),
            ...(type==='gpuParticles'&&t.props[key].sims&&{sims:t.props[key].sims.slice()}),
            title:t.props[key].label,default:copy(t.props[key].value),...(t.props[key].step&&{step:t.props[key].step})}]))})};
    })};
}

/**
 * JSON Schema for an edit array. Concrete node types/ports and topology are checked at apply time.
 * When embedding, refRoot is this array schema's JSON Pointer from the document root,
 * e.g. '#/oneOf/1/properties/edits'. Keep its $defs alongside the array, not at the root.
 * sparse constrains model output to one property per setNode/setCamera, and zero or
 * one per addNode. maxItems is a per-response inference budget, not a project limit.
 * bindNodes binds existing edit targets to their layer/node IDs and actual control
 * types. Regenerate after each round to expose newly created nodes for modification.
 */
export function designEditSchema(project,types=[],{refRoot='#',maxItems=256,sparse=false,bindNodes=false}={}){
  if(typeof refRoot!=='string'||!/^#(?:\/(?:[^~/#]|~[01])*)*$/.test(refRoot))
    throw Error('Schema refRoot must be a document-local JSON Pointer');
  if(!Number.isInteger(maxItems)||maxItems<1||maxItems>256)throw Error('Schema maxItems must be an integer in 1..256');
  if(typeof sparse!=='boolean')throw Error('Schema sparse must be boolean');
  if(typeof bindNodes!=='boolean')throw Error('Schema bindNodes must be boolean');
  const p=validate(copy(project)),detail=selected(p,types),defs={},active=activeSimModes(p),modes=active.length?active:simModes();
  const single=properties=>({oneOf:Object.entries(properties).map(([key,schema])=>
    shape({[key]:key==='opts'?single(schema.properties):schema},[key]))});
  for(const type of detail){
    const props=controls(type,modes);
    defs[type]=sparse&&Object.keys(props).length?single(props):shape(props);
  }
  if(bindNodes&&detail.has('gpuParticles'))for(const mode of modes){
    const props=controls('gpuParticles',mode);
    defs['gpuParticles_'+mode]=modes.length===1?{$ref:refRoot+'/$defs/gpuParticles'}:sparse?single(props):shape(props);
  }
  const op=(name,properties,required=Object.keys(properties))=>shape({op:{const:name},...properties},['op',...required]);
  const endpoint={layer:ID,from:ID,out:ID,to:ID,input:ID};
  const create=SAFE.filter(type=>!MEDIA.has(type)),brief=create.filter(type=>!detail.has(type));
  const ref=type=>({$ref:refRoot+'/$defs/'+type});
  const add=type=>op('addNode',{layer:ID,id:ID,type:{const:type},
    props:sparse&&defs[type].oneOf?{anyOf:[shape({}),ref(type)]}:ref(type)},['layer','id','type']);
  const anyProps=[...detail].filter(type=>!sparse||defs[type].oneOf).map(ref);
  const targets=p.layers.flatMap(layer=>layer.nodes.map(node=>({layer:layer.id,node})));
  const setNodes=bindNodes?targets.filter(({node})=>detail.has(node.type)&&(!sparse||defs[node.type].oneOf))
    .map(({layer,node})=>op('setNode',{layer:{const:layer},node:{const:node.id},
      props:ref(node.type==='gpuParticles'?'gpuParticles_'+node.props.mode:node.type)})):
    !sparse||anyProps.length?[op('setNode',{layer:ID,node:ID,props:anyProps.length?{anyOf:anyProps}:shape({})})]:[];
  const removeNodes=bindNodes?targets.map(({layer,node})=>op('removeNode',{layer:{const:layer},node:{const:node.id}})):
    [op('removeNode',{layer:ID,node:ID})];
  const setLayers=(bindNodes?p.layers.map(layer=>({const:layer.id})):[ID]).map(layer=>
    op('setLayer',{layer,opacity:{type:'number',minimum:0,maximum:1},visible:{type:'boolean'},blend:{type:'string',enum:LAYER_BLENDS.slice()}},['layer']));
  return copy({type:'array',minItems:1,maxItems,$defs:defs,items:{oneOf:[
    ...setNodes,
    ...create.filter(type=>detail.has(type)).map(add),
    ...(brief.length?[op('addNode',{layer:ID,id:ID,type:{type:'string',enum:brief},props:shape({})},['layer','id','type'])]:[]),
    ...removeNodes,op('connect',endpoint),op('disconnect',endpoint),...setLayers,
    op('addLayer',{id:ID,name:{type:'string',minLength:1,maxLength:80}}),
    op('removeLayer',{layer:ID}),op('setCamera',{props:sparse?single(CAMERA):shape(CAMERA)}),op('setBackground',{color:COLOR})
  ]}});
}

const OPS={
  setNode:['layer','node','props'],addNode:['layer','id','type','props'],removeNode:['layer','node'],
  connect:['layer','from','out','to','input'],disconnect:['layer','from','out','to','input'],
  setLayer:['layer','opacity','visible','blend'],addLayer:['id','name'],removeLayer:['layer'],setCamera:['props'],setBackground:['color']
};
const REQUIRED={addNode:['layer','id','type'],setLayer:['layer']};
function operation(edit){
  if(!object(edit)||typeof edit.op!=='string'||!own(OPS,edit.op))throw Error('Unknown design operation');
  for(const key of Object.keys(edit))if(key!=='op'&&!OPS[edit.op].includes(key))throw Error('Unknown operation property: '+key);
  for(const key of REQUIRED[edit.op]||OPS[edit.op])if(!own(edit,key))throw Error(edit.op+'.'+key+' is required');
  for(const key of ['layer','node','id','from','out','to','input'])if(own(edit,key))check(edit[key],ID,edit.op+'.'+key);
}
function getNode(layer,id){
  const n=layer.nodes.find(n=>n.id===id);if(!n)throw Error('Missing node: '+id);return n;
}
function removeNode(layer,id){
  getNode(layer,id);
  const incoming=layer.edges.filter(e=>e.to===id),outgoing=layer.edges.filter(e=>e.from===id);
  if(incoming.length&&outgoing.length&&(incoming.length!==1||outgoing.length!==1))
    throw Error('Remove node requires explicit rewiring of branches: '+id);
  if(incoming.length&&outgoing.length&&!compatible(resolveOut(layer,getNode(layer,incoming[0].from),incoming[0].out),
    portType(getNode(layer,outgoing[0].to),outgoing[0].input)))
    throw Error('Remove node requires explicit rewiring of incompatible ports: '+id);
  layer.edges=layer.edges.filter(e=>e.from!==id&&e.to!==id);
  if(incoming.length&&outgoing.length)layer.edges.push({
    from:incoming[0].from,out:incoming[0].out,to:outgoing[0].to,input:outgoing[0].input
  });
  layer.nodes=layer.nodes.filter(n=>n.id!==id);
}
function rendered(layer){
  if(!layer.visible||layer.opacity===0)return [];
  const ids=new Set(layer.nodes.filter(n=>n.type==='output').map(n=>n.id));
  for(let size=-1;size!==ids.size;){
    size=ids.size;
    for(const e of layer.edges){
      const target=getNode(layer,e.to),source=getNode(layer,e.from);
      if(ids.has(e.to)&&!(target.type==='merge'&&target.props[e.input]===0)&&
        !(source.props.compOpacity===0||source.type==='imageTransform'&&source.props.opacity===0))ids.add(e.from);
    }
  }
  return layer.nodes.filter(n=>ids.has(n.id)&&!n.bypass);
}
const modeOf=n=>n.type==='cloner'?'simcloner':['waveform2d','waveform3d','gpuParticles'].includes(n.type)?n.props.mode:n.type;
function colorsOf(n){
  if(n.type==='palette')return n.props.mode==='solid'?[n.props.solid]:n.props.stops.map(s=>s.c);
  if(n.type==='material')return [...(n.props.surface==='custom'?[n.props.surfaceColor]:[]),...(n.props.edges==='custom'&&n.props.display!=='solid'?[n.props.edgeColor]:[])];
  if(['plainText','attractor','techLines','epicycles','polarPlot','radar','oscilloscope'].includes(n.type))return [n.props.color];
  return [];
}
function hue(hex){
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255),max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
  return {h:d?((max===r?(g-b)/d:max===g?(b-r)/d+2:(r-g)/d+4)*60+360)%360:0,s:d/(max||1),l:(max+min)/2};
}
function similarColor(a,b){
  const x=hue(a),y=hue(b);
  if(x.s<.18||y.s<.18)return x.s<.18&&y.s<.18&&Math.abs(x.l-y.l)<=.3;
  return Math.min(Math.abs(x.h-y.h),360-Math.abs(x.h-y.h))<=28;
}
function colorAnchors(text,expected){
  const anchors=[...new Set(text.toLowerCase().match(/#[0-9a-f]{6}\b|[a-z]+/g)||[])].flatMap(word=>{
    const single=parse(word);
    return single.colors&&!single.theme&&expected.includes(single.colors[2])?[single.colors[2]]:[];
  });
  return anchors.length?[...new Set(anchors)]:expected;
}
function colorProviders(nodes){
  const palettes=nodes.filter(n=>n.type==='palette'),picked=nodes.filter(n=>n.type==='material'&&n.props.surface==='custom');
  return [...palettes,...picked,...(!palettes.length&&!picked.length?nodes.filter(n=>colorsOf(n).length):[])];
}
function colorState(p,n){
  if(n.type!=='palette')return n.props;
  const {stops,solid,solidAuto,fade,...shared}=n.props;
  return {...shared,...(n.props.mode==='solid'?{solid,solidAuto}:{stops,fade,
    colors:p.layers.flatMap(layer=>layer.edges.filter(e=>e.to===n.id&&e.input==='colors').map(({from,out})=>({from,out})))})};
}
function downstream(layer,subject){
  const ids=new Set([subject.id]);
  for(let size=-1;size!==ids.size;){
    size=ids.size;
    for(const e of layer.edges)if(ids.has(e.from))ids.add(e.to);
  }
  return rendered(layer).filter(n=>ids.has(n.id));
}
function checkColors(p,nodes,expected,text,baseline,baselineNodes=[]){
  const providers=colorProviders(nodes),previous=colorProviders(baselineNodes),previousById=new Map(previous.map(n=>[n.id,n]));
  // Preserve existing palette behavior during unrelated edits, but validate any
  // changed active color controls or newly activated color provider.
  const unchanged=n=>{
    const before=previousById.get(n.id);
    return before?.type===n.type&&JSON.stringify(colorState(baseline,before))===JSON.stringify(colorState(p,n));
  };
  if(!providers.length){
    if(previous.length)throw Error('Design needs a palette or picked colors for the requested colors');
    return;
  }
  const actual=providers.flatMap(colorsOf);
  const previousColors=previous.flatMap(colorsOf),changed=providers.filter(n=>!unchanged(n)),anchors=colorAnchors(text,expected);
  if(changed.flatMap(colorsOf).some(c=>!expected.some(w=>similarColor(c,w)))||
    anchors.some(w=>!actual.some(c=>similarColor(c,w))&&(!previous.length||previousColors.some(c=>similarColor(c,w)))))
    throw Error('Design changed the requested colors');
  for(const n of changed.filter(n=>n.type==='palette')){
    const automatic=n.props.mode==='solid'?n.props.solidAuto===true:
      n.props.stops.some(s=>s.auto)||p.layers.some(l=>l.edges.some(e=>e.to===n.id&&e.input==='colors'));
    if(automatic)throw Error('Automatic palettes invalidate requested colors');
  }
  if(nodes.some(n=>n.type==='hue'&&(n.props.hue!==0||n.props.cycle!==0)||n.type==='feedback'&&n.props.hue!==0||
    n.type==='randomEffector'&&n.props.color!==0))
    throw Error('Color cycling invalidates requested colors');
}
// Autopilot parses 600 characters at a time. Overlap complete words and merge
// constraints so its internal window never becomes a limit on user descriptions.
function parseDesignPrompt(prompt){
  if(prompt.length<=600){
    const intent=parse(prompt);return {...intent,texts:[intent.text].filter(Boolean)};
  }
  const intent=parse(''),visuals=new Map(),colors=new Set(),texts=new Set();
  for(let start=0;start<prompt.length;){
    let end=Math.min(start+600,prompt.length);
    if(end<prompt.length){
      const boundary=prompt.slice(start,end).search(/\s+\S*$/);
      if(boundary>0)end=start+boundary;
    }
    const chunk=prompt.slice(start,end),part=parse(chunk);
    for(const visual of part.visuals){
      const prior=visuals.get(visual.mode);
      visuals.set(visual.mode,{...visual,colors:prior?.colors||visual.colors?
        [...new Set([...(prior?.colors||[]),...(visual.colors||[])])]:null});
    }
    for(const color of part.colors||[])colors.add(color);
    for(const word of part.no)intent.no.add(word);
    if(part.text)texts.add(part.text);
    if(part.spin===0)intent.spin=0;
    if(part.background)intent.background=part.background;
    if(end===prompt.length)break;
    const overlap=chunk.search(/(?:\S+\s+){0,5}\S+\s*$/);
    start=overlap>0?start+overlap:end;
  }
  return {...intent,visuals:[...visuals.values()],colors:colors.size?[...colors]:null,texts:[...texts]};
}
function checkIntent(p,prompt,baseline){
  const it=parseDesignPrompt(prompt);assertGeneratable(it);
  const nodes=p.layers.flatMap(rendered),modes=nodes.map(modeOf);
  for(const visual of it.visuals)if(!modes.includes(visual.mode))throw Error('Design changed or hid the requested subject: '+visual.mode);
  if(it.texts.some(text=>!nodes.some(n=>['plainText','text'].includes(n.type)&&n.props.text===text||n.type==='waveform3d'&&n.props.mode==='text3d'&&n.props.words===text)))
    throw Error('Design changed the requested text');
  for(const word of it.no){
    const excluded=parse(word),names=new Set([word,...excluded.visuals.map(v=>v.mode),...Object.keys(excluded.fx),
      ...excluded.deformers.map(f=>f.type),...excluded.forces.map(f=>f.type)]);
    if(word==='glow')names.add('bloom');
    if(word==='trails')names.add('feedback');
    if(nodes.some(n=>[n.type,modeOf(n),TYPES[n.type].label.toLowerCase()].some(name=>names.has(name))||
      word==='glow'&&n.type==='material'&&n.props.emission>0))
      throw Error('Design uses an excluded feature: '+word);
    if(excluded.colors&&nodes.flatMap(colorsOf).some(c=>colorAnchors(word,excluded.colors).some(e=>similarColor(c,e))))
      throw Error('Design uses an excluded color: '+word);
  }
  if(it.spin===0&&(nodes.some(n=>n.type==='spin'&&n.props.spin!==0||n.type==='imageTransform'&&n.props.spin!==0)||
    p.settings.camera.motion!=='static'&&(p.settings.camera.speed!==0||p.settings.camera.audio!==0)))
    throw Error('Design invalidates the requested stillness');
  if(it.background&&p.settings.background!==it.background)throw Error('Design changed the requested background');
  if(it.colors)checkColors(p,nodes,it.colors,prompt,baseline,baseline.layers.flatMap(rendered));
  for(const visual of it.visuals.filter(v=>v.colors)){
    const text=visual.colors.join(' and '),expected=parse(text).colors;
    for(const layer of p.layers){
      const active=rendered(layer);
      for(const subject of active.filter(n=>modeOf(n)===visual.mode)){
        const oldLayer=baseline.layers.find(l=>l.id===layer.id),oldSubject=oldLayer?.nodes.find(n=>n.id===subject.id&&modeOf(n)===visual.mode);
        checkColors(p,downstream(layer,subject),expected,text,baseline,oldSubject?downstream(oldLayer,oldSubject):[]);
      }
    }
  }
}
const layerFxCost=layer=>layer.nodes.filter(n=>!n.bypass).reduce((sum,n)=>sum+(FX_COST[n.type]||0),0);
const cloneCount=n=>n.props.layout==='linear'?n.props.countX:n.props.countX*n.props.countY*n.props.countZ;
function cloneLimit(p,n){
  const quality=p.settings.performance?.simulation,local=n.props.look?._sim?.q;
  const cap=CLONE_CAP[quality&&quality!=='node'?quality:local]||CLONE_CAP.med;
  return n.props.layout==='network'?Math.min(cap,NETWORK_CAP):cap;
}
function budgets(p,baseline,added){
  // A removed/recreated ID is a new object, not an inherited authored overage.
  const previousLayers=new Map(baseline.layers.map(layer=>[layer.id,layer]));
  for(const layer of p.layers){
    const previous=added.layers.has(layer.id)?null:previousLayers.get(layer.id);
    const cost=layerFxCost(layer),fxLimit=Math.max(FX_BUDGET,previous?layerFxCost(previous):0);
    if(cost>fxLimit)throw Error(`Rendering cost budget exceeded in ${layer.id}: ${cost} > ${fxLimit}`);
    for(const n of layer.nodes.filter(n=>n.type==='cloner')){
      const {countX,countY,countZ}=n.props;
      if(![countX,countY,countZ].every(Number.isInteger))throw Error('Cloner counts must be integers');
      const before=!added.nodes.has(n.id)&&previous?.nodes.find(old=>old.id===n.id&&old.type==='cloner');
      const inherited=before&&cloneCount(before)>cloneLimit(baseline,before)?cloneCount(before):0;
      const count=cloneCount(n),limit=inherited||cloneLimit(p,n);
      if(count>limit)throw Error(`Cloner instance budget exceeded: ${count} > ${limit}`);
    }
  }
}

/**
 * Apply a nonempty edit array to a clone, validate through graph.js, then return it.
 * Throws on any invalid edit; never repairs, clamps, drops or applies part of a batch.
 */
export function applyDesignEdits(project,edits,context={prompt:''}){
  if(!Array.isArray(edits)||!edits.length||edits.length>256)throw Error('Design edits must contain 1–256 operations');
  if(!object(context)||context.prompt!==undefined&&typeof context.prompt!=='string')
    throw Error('Design prompt must be a string');
  const baseline=validate(copy(project)),p=copy(baseline),added={layers:new Set(),nodes:new Set()};
  const unique=id=>{
    if(p.layers.some(l=>l.id===id||l.nodes.some(n=>n.id===id)))throw Error('Duplicate ID: '+id);
  };
  for(let i=0;i<edits.length;i++){
    const e=edits[i];
    try{
      operation(e);
      const layer=own(e,'layer')&&p.layers.find(l=>l.id===e.layer);
      if(own(e,'layer')&&!layer)throw Error('Missing layer: '+e.layer);
      if(e.op==='setNode'){
        const n=getNode(layer,e.node);check(e.props,shape(controls(n.type,e.props?.mode??n.props.mode)),'props');
        const props=copy(e.props);
        if(n.type==='gpuParticles'&&own(props,'opts'))props.opts={...n.props.opts,...props.opts};
        Object.assign(n.props,props);safeNode(n);
      }else if(e.op==='addNode'){
        safeType(e.type,true);unique(e.id);
        const props=own(e,'props')?e.props:{};
        check(props,shape(controls(e.type,props?.mode)),'props');
        layer.nodes.push({...node(e.type,40+layer.nodes.length*30,70,props),id:e.id});
        added.nodes.add(e.id);
      }else if(e.op==='removeNode')removeNode(layer,e.node);
      else if(e.op==='connect'||e.op==='disconnect'){
        const from=getNode(layer,e.from),to=getNode(layer,e.to);
        if(e.op==='connect'){
          safeNode(from);safeNode(to);
          if(!own(TYPES[from.type].outputs,e.out)||!own(ports(to.type,to.props.mode),e.input))throw Error('Unknown or forbidden port');
          if(!layer.edges.some(edge=>['from','out','to','input'].every(key=>edge[key]===e[key])))
            layer.edges.push({from:e.from,out:e.out,to:e.to,input:e.input});
        }else{
          const index=layer.edges.findIndex(edge=>['from','out','to','input'].every(key=>edge[key]===e[key]));
          if(index<0)throw Error('Missing connection');
          layer.edges.splice(index,1);
        }
      }else if(e.op==='setLayer'){
        const {op,layer:id,...props}=e;
        check(props,shape({opacity:{type:'number',minimum:0,maximum:1},visible:{type:'boolean'},blend:{type:'string',enum:LAYER_BLENDS}}),'layer');
        Object.assign(layer,props);
      }else if(e.op==='addLayer'){
        unique(e.id);check(e.name,{type:'string',minLength:1,maxLength:80},'name');
        if(!e.name.trim())throw Error('Layer name cannot be blank');
        p.layers.push({id:e.id,name:e.name,opacity:1,visible:true,blend:'source-over',nodes:[],edges:[]});
        added.layers.add(e.id);
      }else if(e.op==='removeLayer')p.layers=p.layers.filter(l=>l!==layer);
      else if(e.op==='setCamera'){
        check(e.props,shape(CAMERA),'camera');Object.assign(p.settings.camera,copy(e.props));
      }else if(e.op==='setBackground'){
        check(e.color,COLOR,'background');p.settings.background=e.color;
      }
    }catch(error){throw Error(`Edit ${i} (${e?.op||'unknown'}): ${error.message}`);}
  }
  const result=validate(p);
  budgets(result,baseline,added);checkIntent(result,context.prompt??'',baseline);
  return result;
}

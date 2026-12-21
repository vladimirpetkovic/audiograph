import assert from 'node:assert/strict';
import {describeDesign,designCatalog,designEditSchema,applyDesignEdits} from '../pro/design-tools.js';
import {project,node,validate,SCENE_CAMERA_PROPS,LIMITS,VERSION} from '../pro/graph.js';
import {parse} from '../pro/autopilot.js';
import {SCENES} from '../pro/scenes.js';

const clone=value=>structuredClone(value);
const named=(id,type,props={})=>({...node(type,0,0,props),id});
const wire=(from,out,to,input)=>({from,out,to,input});
const base=validate({...project(),layers:[{
  id:'scene',name:'Scene',visible:true,opacity:1,blend:'source-over',
  nodes:[named('sound','audioIn'),named('hero','waveform3d',{mode:'sphere',render:'normal'}),named('colors','palette'),named('out','output')],
  edges:[wire('sound','audio','hero','audio'),wire('hero','shape','colors','shape'),wire('colors','shape','out','image')]
}]});
const change=(node,props,layer='scene')=>({op:'setNode',layer,node,props});
const add=(id,type,props={},layer='scene')=>({op:'addNode',layer,id,type,props});
const connect=(from,out,to,input,layer='scene')=>({op:'connect',layer,from,out,to,input});
const disconnect=(from,out,to,input,layer='scene')=>({...connect(from,out,to,input,layer),op:'disconnect'});
const reject=(edits,pattern,source=base,context={})=>{
  const before=clone(source),beforeEdits=clone(edits);
  assert.throws(()=>applyDesignEdits(source,edits,context),pattern);
  assert.deepEqual(source,before,'Rejected transactions must not mutate the source');
  assert.deepEqual(edits,beforeEdits,'Rejected transactions must not mutate edits');
};

const snapshot=clone(base);
const edits=[
  change('hero',{mode:'torus',size:80,moveX:12,turn:25}),
  add('material','material',{surface:'custom',surfaceColor:'#c08040',metallic:90,roughness:15}),
  add('light','light',{key:150,angle:35,height:60}),
  add('response','soundEffector',{moveY:40,scaleY:80}),
  disconnect('hero','shape','colors','shape'),
  connect('hero','shape','response','shape'),
  connect('response','shape','material','shape'),
  connect('material','shape','light','shape'),
  connect('light','shape','colors','shape'),
  {op:'setCamera',props:{zoom:12.5,turn:-25,tilt:22,focal:'50',motion:'orbit',speed:12,audio:20,px:.2}},
  {op:'setLayer',layer:'scene',opacity:.8,blend:'screen',visible:true},
  {op:'setBackground',color:'#101820'}
];
const beforeEdits=clone(edits),designed=applyDesignEdits(base,edits);
assert.deepEqual(base,snapshot);
assert.deepEqual(edits,beforeEdits);
assert.equal(designed.layers[0].nodes.find(n=>n.id==='hero').props.mode,'torus');
assert.equal(designed.layers[0].nodes.find(n=>n.id==='material').props.metallic,90);
assert.equal(designed.layers[0].nodes.find(n=>n.id==='light').props.key,150);
assert.equal(designed.layers[0].nodes.find(n=>n.id==='response').props.moveY,40);
assert(designed.layers[0].edges.some(e=>e.from==='material'&&e.to==='light'));
assert.equal(designed.settings.camera.focal,'50');
assert.equal(designed.settings.camera.zoom,12.5);
assert.equal(designed.settings.background,'#101820');
assert.equal(designed.layers[0].opacity,.8);
assert.equal(designed.layers[0].blend,'screen');
designed.layers[0].nodes[0].props.gain=4;
assert.equal(base.layers[0].nodes[0].props.gain,1,'Returned projects share no nested data');

const bridged=applyDesignEdits(base,[{op:'removeNode',layer:'scene',node:'colors'}]);
assert(bridged.layers[0].edges.some(e=>e.from==='hero'&&e.to==='out'));
assert(!bridged.layers[0].nodes.some(n=>n.id==='colors'));
reject([{op:'removeNode',layer:'scene',node:'hero'}],/explicit rewiring/);
const fan=applyDesignEdits(base,[add('mirror','mirror'),connect('hero','shape','mirror','shape')]);
reject([{op:'removeNode',layer:'scene',node:'hero'}],/explicit rewiring of branches/,fan);
const branch=applyDesignEdits(base,[
  disconnect('sound','audio','hero','audio'),{op:'removeNode',layer:'scene',node:'hero'}
]);
assert(!branch.layers[0].nodes.some(n=>n.id==='hero'));
const second=applyDesignEdits(base,[
  {op:'addLayer',id:'overlay',name:'Overlay'},
  add('caption','plainText',{text:'AUDIO',color:'#ffffff'},'overlay'),
  add('overlay-out','output',{},'overlay'),connect('caption','image','overlay-out','image','overlay'),
  {op:'setLayer',layer:'overlay',opacity:.6,visible:false,blend:'lighter'}
]);
assert.equal(second.layers.length,2);
assert.equal(second.layers[1].nodes[0].props.text,'AUDIO');
assert.equal(second.layers[1].visible,false);
assert.equal(applyDesignEdits(second,[{op:'removeLayer',layer:'overlay'}]).layers.length,1);
reject([{op:'removeLayer',layer:'scene'}],/1–4/);
reject([{op:'removeLayer',layer:'absent'}],/Missing layer/);
reject([{op:'addLayer',id:'hero',name:'Collision'}],/Duplicate ID/);
reject([{op:'addLayer',id:'empty',name:'  '}],/blank/);
reject(Array.from({length:LIMITS.layers},(_,i)=>({op:'addLayer',id:'extra'+i,name:'Extra'})),/1–4/);

assert.deepEqual(applyDesignEdits(base,[connect('hero','shape','colors','shape')]),base,
  'Repeating an exact connection is an idempotent operation');
reject([connect('hero','shape','out','image')],/one connection/);
reject([connect('colors','shape','hero','mask')],/Cycle/);
reject([connect('hero','object','sound','gain')],/Type mismatch/);
reject([connect('sound','audio','hero','missing')],/port/);
reject([connect('sound','audio','hero','opt_arbitrary')],/port/);
reject([connect('missing','shape','out','image')],/Missing node/);
reject([disconnect('sound','bass','hero','audio')],/Missing connection/);
reject([add('hero','value')],/Duplicate ID/);
reject([add('out2','output')],/one Output/);
reject([add('../id','value')],/Invalid/);
reject([change('missing',{gain:2})],/Missing node/);
reject([{op:'setNode',layer:'missing',node:'hero',props:{}}],/Missing layer/);
reject([change('hero',{size:90}),change('hero',{size:9999})],/finite number/);
reject([change('hero',{look:{_zoom:200}})],/forbidden property/);
reject([change('hero',{opts:{pG3Nx:9999}})],/forbidden property/);
reject([change('hero',{chips:{mode:'Fractal'}})],/forbidden property/);
reject([change('hero',{arbitrary:{}})],/forbidden property/);
reject([change('hero',{size:'90'})],/finite number/);
reject([change('hero',{size:NaN})],/finite number/);
reject([change('hero',{size:Infinity})],/finite number/);
reject([change('hero',{render:'invented'})],/forbidden value/);
reject([change('hero',{outline:1})],/boolean/);
reject([add('unknown','not-a-type')],/unknown design feature/);
for(const type of ['shader','cellular','aiModel','aiPrompt','aiRender','liveData','computer','webcam','camera','lut','templateMorph','lights','camera3d','image','video','imageEQ','splat'])
  reject([add('forbidden',type)],/Forbidden/);
for(const mode of ['sine','fractal','cellular','custom'])
  reject([add('bad-visual','waveform2d',{mode})],/forbidden value/);
reject([change('hero',{mode:'model'})],/forbidden value/);
reject([add('code','waveform2d',{fnX:'alert(1)'})],/forbidden property/);
reject([add('null-props','value',null)],/must be an object/);
reject([change('hero',new Date())],/must be an object/);
reject([change('colors',{stops:[{c:'#ffffff',a:1.1},{c:'#000000'}]})],/finite number/);
reject([change('colors',{stops:[{c:'#ffffff',url:'https://remote.invalid'},{c:'#000000'}]})],/forbidden property/);
reject([change('colors',{stops:['#ffffff','#000000']})],/must be an object/);
reject([change('colors',{solid:'red'})],/forbidden value/);
reject([change('colors',{stops:[{c:'#ffffff'}]})],/Invalid array/);
reject([{op:'setCamera',props:{zoom:0}}],/finite number/);
reject([{op:'setCamera',props:{focal:50}}],/forbidden value/);
reject([{op:'setCamera',props:{code:'javascript'}}],/forbidden property/);
reject([{op:'setLayer',layer:'scene',opacity:2}],/finite number/);
reject([{op:'setLayer',layer:'scene',visible:'yes'}],/boolean/);
reject([{op:'setLayer',layer:'scene',blend:'invented'}],/forbidden value/);
reject([{op:'setLayer',layer:'scene',media:{}}],/operation property/);
reject([{op:'setBackground',color:'url(https://remote.invalid)'}],/forbidden value/);
reject([{op:'eval',code:'anything'}],/Unknown design operation/);
reject([{op:'addNode',layer:'scene',id:'new'}],/type is required/);
reject([],/1–256/);
reject(Array(257).fill({op:'setBackground',color:'#000000'}),/1–256/);
reject([change('hero',{})],/prompt/,base,{prompt:42});

// Use the engine's full camera ranges, not legacy camera-node zoom limits.
const close=applyDesignEdits(base,[{op:'setCamera',props:{zoom:SCENE_CAMERA_PROPS.zoom.min}}]);
assert.equal(close.settings.camera.zoom,.01);
const audio=applyDesignEdits(base,[
  add('lfo','oscillator',{wave:'sine',rate:.3}),add('mix','math',{op:'multiply',b:.5}),
  connect('sound','bass','mix','a'),connect('mix','value','hero','size'),
  add('eq','spectrum',{eq32:130,eq1k:80}),disconnect('sound','audio','hero','audio'),
  connect('sound','audio','eq','audio'),connect('eq','audio','hero','audio')
]);
assert(audio.layers[0].edges.some(e=>e.from==='mix'&&e.input==='size'));
assert.equal(audio.layers[0].nodes.find(n=>n.id==='eq').props.eq32,130);
const clones=applyDesignEdits(base,[
  add('clones','cloner',{countX:4,countY:3,countZ:2,layout:'grid'}),
  disconnect('hero','shape','colors','shape'),connect('hero','object','clones','object'),
  connect('clones','shape','colors','shape')
]);
assert.equal(clones.layers[0].nodes.find(n=>n.id==='clones').props.countX,4);
reject([add('b1','bloom'),add('b2','blur'),add('b3','lens'),add('b4','trails')],/Rendering cost budget/);
reject([add('too-many','cloner',{countX:60,countY:60,countZ:60})],/instance budget/);
reject([add('too-many','cloner',{layout:'network',countX:20,countY:20,countZ:10})],/instance budget/);
reject([add('fraction','cloner',{countX:4.5})],/integer/);
reject(Array.from({length:LIMITS.emitters},(_,i)=>add('renderer'+i,'waveform2d')),/renderer nodes per project/);
reject(Array.from({length:LIMITS.nodes},(_,i)=>add('number'+i,'value')),/nodes and/);

const media=clone(base);
const imported=named('imported','waveform3d',{mode:'model',render:'normal'});
imported.media={main:{key:'a'.repeat(32),name:'/private/original/model.glb'}};
imported.props.look={_zoom:120};imported.props.opts={pCustom:12};
media.layers[0].nodes.push(imported);
const retained=applyDesignEdits(media,[change('imported',{moveY:15})]);
assert.deepEqual(retained.layers[0].nodes.find(n=>n.id==='imported').media,imported.media);
assert.deepEqual(retained.layers[0].nodes.find(n=>n.id==='imported').props.look,imported.props.look);
assert.deepEqual(retained.layers[0].nodes.find(n=>n.id==='imported').props.opts,imported.props.opts);
reject([change('imported',{media:{main:{key:'b'.repeat(32)}}})],/forbidden property/,media);
reject([{...change('imported',{}),media:{}}],/operation property/,media);
const evidence=describeDesign(media),serialized=JSON.stringify(evidence);
assert(!serialized.includes('/private')&&!serialized.includes('model.glb')&&!serialized.includes('a'.repeat(32)));
assert(!serialized.includes('"look"')&&!serialized.includes('"opts"')&&!serialized.includes('"chips"'));
assert(evidence.layers[0].nodes.find(n=>n.id==='imported').importedMedia);
assert(evidence.layers[0].edges.some(e=>e.from==='hero'&&e.to==='colors'));
const compactHero=evidence.layers[0].nodes.find(n=>n.id==='hero').props;
assert(!Object.hasOwn(compactHero,'words')&&!Object.hasOwn(compactHero,'size')&&!Object.hasOwn(compactHero,'moveX'),
  'Descriptions omit inactive text and unchanged numeric controls');
assert(!Object.hasOwn(evidence.layers[0].nodes.find(n=>n.id==='colors').props,'solid'),
  'Ramp descriptions omit unused solid colors');
assert(!Object.hasOwn(describeDesign(applyDesignEdits(base,[change('colors',{mode:'solid'})])).layers[0].nodes.find(n=>n.id==='colors').props,'stops'),
  'Solid palette descriptions omit unused ramp arrays');
const observed=describeDesign(applyDesignEdits(base,edits));
assert.equal(observed.settings.camera.focal,'50');
assert.equal(observed.layers[0].nodes.find(n=>n.id==='material').props.metallic,90);

const cat=designCatalog(base,['material','light','soundEffector']),schema=designEditSchema(base,['material','light','soundEffector']);
for(const type of ['material','light','soundEffector','randomEffector','cloner','palette','spectrum','imageTransform','ocean','waveform3d','math'])
  assert(cat.features.some(f=>f.type===type),type+' must be discoverable');
for(const type of ['shader','cellular','aiModel','camera3d','lut','templateMorph'])
  assert(!cat.features.some(f=>f.type===type));
assert(cat.features.find(f=>f.type==='material').controls.metallic.maximum===100);
assert(!cat.features.find(f=>f.type==='cloner').controls,'Inactive types stay compact');
assert.deepEqual(cat.features.filter(f=>f.controls).map(f=>f.type).sort(),
  ['audioIn','waveform3d','palette','output','material','light','soundEffector'].sort(),
  'Only active or explicitly inspected types expose detailed controls');
assert(!cat.features.find(f=>f.type==='waveform3d').controls.mode.enum.includes('model'));
assert(!cat.features.find(f=>f.type==='waveform3d').controls.look);
assert.equal(cat.camera.zoom.minimum,SCENE_CAMERA_PROPS.zoom.min);
assert.equal(schema.type,'array');
assert.deepEqual(Object.keys(schema.$defs).sort(),['audioIn','waveform3d','palette','output','material','light','soundEffector'].sort());
assert(!schema.$defs.cloner);
assert.equal(schema.$defs.material.additionalProperties,false);
assert(!schema.$defs.waveform3d.properties.opts);
assert(!schema.$defs.waveform3d.properties.mode.enum.includes('fractal'));
assert(schema.items.oneOf.find(s=>s.properties.op.const==='addNode'&&s.properties.type.const==='material').properties.props.$ref.endsWith('/material'));
assert(JSON.stringify(designEditSchema(base)).length<16000,'Default schema should fit small-model context');
schema.items.oneOf.find(s=>s.properties.op.const==='setCamera').properties.props.properties.zoom.minimum=-1;
assert.equal(designEditSchema(base).items.oneOf.find(s=>s.properties.op.const==='setCamera').properties.props.properties.zoom.minimum,.01,
  'Callers cannot change validation by modifying a returned schema');
assert.throws(()=>designCatalog(base,['shader']),/Forbidden/);
assert.throws(()=>designEditSchema(base,['invented']),/unknown/);
assert.throws(()=>designCatalog(base,'light'),/array/);
const nestedSchema={oneOf:[{type:'object',properties:{action:{const:'inspect'}}},{
  type:'object',properties:{action:{const:'edit'},edits:designEditSchema(base,['material','light'],{
    refRoot:'#/oneOf/1/properties/edits'
  })}
}]};
function resolvedReferences(schema,root=schema){
  if(!schema||typeof schema!=='object')return 0;
  let count=0;
  if(schema.$ref){
    const target=schema.$ref.slice(2).split('/').reduce((value,key)=>value?.[key.replace(/~1/g,'/').replace(/~0/g,'~')],root);
    assert(target,'Every reference must resolve from the containing action schema document');
    count++;
  }
  for(const item of Object.values(schema))count+=resolvedReferences(item,root);
  return count;
}
assert(resolvedReferences(nestedSchema)>0);
assert(resolvedReferences(designEditSchema(base))>0);
assert.throws(()=>designEditSchema(base,[],{refRoot:'https://remote.invalid/schema'}),/JSON Pointer/);
assert.throws(()=>designEditSchema(base,[],{refRoot:'#/invalid~2pointer'}),/JSON Pointer/);
const sparseSchema=designEditSchema(base,['material','light'],{sparse:true,maxItems:12,refRoot:'#/properties/edits'});
assert.equal(sparseSchema.maxItems,12);
assert(resolvedReferences({type:'object',properties:{edits:sparseSchema}})>0);
for(const type of ['audioIn','waveform3d','palette','material','light']){
  const choices=sparseSchema.$defs[type].oneOf;
  assert(choices.length>0);
  for(const choice of choices){
    const keys=Object.keys(choice.properties);
    assert.equal(keys.length,1,'Sparse node property variants contain exactly one control');
    assert.deepEqual(choice.required,keys,'A sparse variant requires its one control');
    assert.equal(choice.additionalProperties,false);
  }
}
assert(sparseSchema.$defs.waveform3d.oneOf.some(choice=>choice.properties.size),'Sparse inspection keeps all supported controls addressable');
const sparseNode=sparseSchema.items.oneOf.find(s=>s.properties.op.const==='setNode');
assert(sparseNode.properties.props.anyOf.every(s=>s.$ref&&!s.$ref.endsWith('/output')));
const sparseCamera=sparseSchema.items.oneOf.find(s=>s.properties.op.const==='setCamera').properties.props;
assert.equal(sparseCamera.oneOf.length,Object.keys(SCENE_CAMERA_PROPS).length);
for(const choice of sparseCamera.oneOf){
  assert.equal(Object.keys(choice.properties).length,1);
  assert.deepEqual(choice.required,Object.keys(choice.properties));
  assert.equal(choice.additionalProperties,false);
}
const sparseAdd=sparseSchema.items.oneOf.find(s=>s.properties.op.const==='addNode'&&s.properties.type.const==='material');
assert.deepEqual(sparseAdd.properties.props.anyOf[0].properties,{});
assert.equal(sparseAdd.properties.props.anyOf[0].additionalProperties,false);
assert(sparseAdd.properties.props.anyOf[1].$ref.endsWith('/material'));
assert(!sparseAdd.required.includes('props'),'Adding with engine defaults remains concise');
assert.deepEqual(
  Object.keys(designCatalog(base,['material','light']).features.find(f=>f.type==='waveform3d').controls).sort(),
  sparseSchema.$defs.waveform3d.oneOf.map(choice=>Object.keys(choice.properties)[0]).sort(),
  'Sparse inference keeps every inspected renderer control available');
assert.equal(designEditSchema(base).maxItems,256,'Inference budgets do not change the default public schema');
assert.doesNotThrow(()=>applyDesignEdits(base,Array.from({length:13},()=>({op:'setCamera',props:{zoom:10,tilt:20}}))),
  'The runtime still accepts larger transactions and multiple properties per operation');
for(const maxItems of [0,257,1.5,'12'])assert.throws(()=>designEditSchema(base,[],{maxItems}),/maxItems/);
assert.throws(()=>designEditSchema(base,[],{sparse:'yes'}),/sparse/);
assert.throws(()=>designEditSchema(base,[],{bindNodes:'yes'}),/bindNodes/);
const bindingProject=applyDesignEdits(second,[add('glow','bloom',{},'overlay')]);
const boundSchema=designEditSchema(bindingProject,['material'],{
  bindNodes:true,sparse:true,maxItems:12,refRoot:'#/properties/edits'
});
assert(resolvedReferences({type:'object',properties:{edits:boundSchema}})>0);
const boundSets=boundSchema.items.oneOf.filter(s=>s.properties.op.const==='setNode');
for(const variant of boundSets){
  const layer=bindingProject.layers.find(l=>l.id===variant.properties.layer.const);
  assert(layer,'Bound layer IDs must be existing layer IDs, not renderer IDs');
  const target=layer.nodes.find(n=>n.id===variant.properties.node.const);
  assert(target,'A bound node must exist in its bound layer');
  assert.equal(variant.properties.props.$ref,'#/properties/edits/$defs/'+target.type,
    'Each node accepts only its own type controls');
}
assert(!boundSets.some(s=>s.properties.layer.const==='hero'||s.properties.node.const==='absent'));
const boundBloom=boundSets.find(s=>s.properties.node.const==='glow');
assert.equal(boundBloom.properties.layer.const,'overlay');
assert.equal(boundBloom.properties.props.$ref,'#/properties/edits/$defs/bloom');
assert(!boundSchema.$defs.bloom.oneOf.some(s=>Object.hasOwn(s.properties,'paletteMap')));
assert(boundSchema.$defs.waveform3d.oneOf.some(s=>Object.hasOwn(s.properties,'paletteMap')));
assert(!boundSets.some(s=>s.properties.node.const==='material'),'Inspecting a type does not invent an existing node');
const boundRemovals=boundSchema.items.oneOf.filter(s=>s.properties.op.const==='removeNode');
assert.equal(boundRemovals.length,bindingProject.layers.reduce((count,l)=>count+l.nodes.length,0));
for(const variant of boundRemovals)
  assert(bindingProject.layers.find(l=>l.id===variant.properties.layer.const)?.nodes.some(n=>n.id===variant.properties.node.const));
assert.deepEqual(boundSchema.items.oneOf.filter(s=>s.properties.op.const==='setLayer').map(s=>s.properties.layer.const).sort(),
  ['overlay','scene']);
assert(boundSchema.items.oneOf.find(s=>s.properties.op.const==='connect').properties.layer.pattern,
  'Construction connections still allow free IDs');
assert(boundSchema.items.oneOf.find(s=>s.properties.op.const==='addNode').properties.id.pattern);
assert(designEditSchema(bindingProject).items.oneOf.find(s=>s.properties.op.const==='setNode').properties.node.pattern,
  'Binding is opt-in and does not change the default public schema');
const nextRound=designEditSchema(applyDesignEdits(bindingProject,[add('new-material','material')]),[],{bindNodes:true,sparse:true});
assert(nextRound.items.oneOf.some(s=>s.properties.op.const==='setNode'&&s.properties.node.const==='new-material'&&
  s.properties.layer.const==='scene'&&s.properties.props.$ref==='#/$defs/material'),
  'Regenerating the schema exposes newly created node targets');
const surface=applyDesignEdits(base,[
  add('surface','gpuParticles',{mode:'simparticles',opts:{pSpAmount:100,pSpSize:12},particleSurfaceFlow:true}),
  connect('hero','object','surface','emit'),connect('sound','audio','surface','audio'),
  disconnect('hero','shape','colors','shape'),connect('surface','shape','colors','shape')
]);
const surfaceSnapshot=clone(surface),amountPatch=[change('surface',{opts:{pSpAmount:90}})],amountSnapshot=clone(amountPatch);
const adjustedSurface=applyDesignEdits(surface,amountPatch);
assert.deepEqual(adjustedSurface.layers[0].nodes.find(n=>n.id==='surface').props.opts,{pSpAmount:90,pSpSize:12},
  'Sparse simulation option patches preserve sibling options');
const redundantEmitter=applyDesignEdits(surface,[
  change('surface',{opts:{pSpAmount:90}}),connect('hero','object','surface','emit'),connect('hero','object','surface','emit')
]);
assert.deepEqual(redundantEmitter,adjustedSurface,
  'Repeated existing emitter connections preserve preceding real edits without duplicating edges');
reject([change('surface',{opts:{pSpAmount:90}}),connect('hero','shape','surface','emit')],/one connection/,surface);
reject([change('surface',{opts:{pSpAmount:90}}),add('other-source','waveform3d'),
  connect('other-source','object','surface','emit')],/one connection/,surface);
assert.deepEqual(surface,surfaceSnapshot);
assert.deepEqual(amountPatch,amountSnapshot);
const sequential=applyDesignEdits(surface,[change('surface',{opts:{pSpAmount:90}}),change('surface',{opts:{pSpLife:60}})]);
assert.deepEqual(sequential.layers[0].nodes.find(n=>n.id==='surface').props.opts,{pSpAmount:90,pSpSize:12,pSpLife:60});
for(const opts of [{invented:1},{pSfForce:90},{pSpAmount:'90'},{pSpAmount:Infinity},{pSpSize:31},{pSpSize:0},
  {pSpAmount:{code:'anything'}},JSON.parse('{"__proto__":123}'),{constructor:12}])
  reject([change('surface',{opts})],/forbidden property|finite number/,surface);
reject([change('surface',{opts:[]})],/must be an object/,surface);
for(const key of ['density','height','thick','fluidResolution'])
  reject([change('surface',{[key]:100})],/forbidden property/,surface);
const fluid=applyDesignEdits(surface,[change('surface',{mode:'simfluid'})]);
reject([change('surface',{fluidResolution:64})],/forbidden property/,fluid);
reject([change('surface',{particleSpread:25})],/forbidden property/,fluid);
reject([change('surface',{moveX:10})],/forbidden property/,fluid);
reject([change('surface',{opts:{pSpAmount:90}})],/forbidden property/,fluid);
const adjustedFluid=applyDesignEdits(fluid,[change('surface',{opts:{pSfForce:80,pSfIter:16}})]);
assert.equal(adjustedFluid.layers[0].nodes.find(n=>n.id==='surface').props.opts.pSfForce,80);
assert.equal(adjustedFluid.layers[0].nodes.find(n=>n.id==='surface').props.opts.pSpSize,12,
  'Inactive existing mode options remain preserved, but cannot be patched');
const volume=applyDesignEdits(surface,[change('surface',{mode:'simfluid3d',fluidResolution:64,fluidRate:200})]);
assert.equal(volume.layers[0].nodes.find(n=>n.id==='surface').props.fluidResolution,64);
reject([change('surface',{opts:{pSfForce:80}})],/forbidden property/,volume);
reject([add('wrong-default','gpuParticles',{opts:{pSpAmount:90}})],/forbidden property/);
reject([add('wrong-mode','gpuParticles',{mode:'simparticles',fluidResolution:64})],/forbidden property/);
const surfaceCatalog=designCatalog(surface).features.find(f=>f.type==='gpuParticles');
assert.deepEqual(surfaceCatalog.activeModes,['simparticles']);
assert.equal(surfaceCatalog.controls.opts.properties.pSpAmount.minimum,10);
assert.equal(surfaceCatalog.controls.opts.properties.pSpAmount.maximum,200);
assert.equal(surfaceCatalog.controls.opts.properties.pSpSize.maximum,30);
assert(!surfaceCatalog.controls.opts.properties.pSfForce);
assert(!surfaceCatalog.controls.fluidResolution&&!surfaceCatalog.controls.density&&!surfaceCatalog.controls.height&&!surfaceCatalog.controls.thick);
assert(!surfaceCatalog.inputs.fluidResolution&&!surfaceCatalog.inputs.density);
const fluidCatalog=designCatalog(fluid).features.find(f=>f.type==='gpuParticles');
assert(fluidCatalog.controls.opts.properties.pSfForce&&!fluidCatalog.controls.opts.properties.pSpAmount);
assert(!fluidCatalog.controls.fluidResolution&&!fluidCatalog.controls.particleSpread);
const volumeCatalog=designCatalog(volume).features.find(f=>f.type==='gpuParticles');
assert(volumeCatalog.controls.fluidResolution&&!volumeCatalog.controls.opts);
const surfaceSchema=designEditSchema(surface,[],{sparse:true,bindNodes:true,maxItems:12,refRoot:'#/properties/edits'});
assert(resolvedReferences({type:'object',properties:{edits:surfaceSchema}})>0);
const boundSurface=surfaceSchema.items.oneOf.find(s=>s.properties.op.const==='setNode'&&s.properties.node.const==='surface');
assert.equal(boundSurface.properties.props.$ref,'#/properties/edits/$defs/gpuParticles_simparticles');
const surfaceDefinition=surfaceSchema.$defs.gpuParticles_simparticles;
const surfaceChoices=(surfaceDefinition.$ref?surfaceSchema.$defs.gpuParticles:surfaceDefinition).oneOf;
const optionChoices=surfaceChoices.find(s=>s.properties.opts).properties.opts.oneOf;
assert(optionChoices.every(s=>Object.keys(s.properties).length===1&&s.required[0]===Object.keys(s.properties)[0]),
  'Sparse inference emits one allowlisted option inside one opts property');
assert(optionChoices.some(s=>s.properties.pSpAmount?.maximum===200));
assert(!surfaceChoices.some(s=>s.properties.fluidResolution||s.properties.density));
const mixed=applyDesignEdits(surface,[add('volume','gpuParticles',{mode:'simfluid3d'})]);
const mixedSchema=designEditSchema(mixed,[],{bindNodes:true});
assert(mixedSchema.$defs.gpuParticles_simparticles.properties.opts.properties.pSpAmount);
assert(!mixedSchema.$defs.gpuParticles_simparticles.properties.fluidResolution);
assert(mixedSchema.$defs.gpuParticles_simfluid3d.properties.fluidResolution);
assert(!mixedSchema.$defs.gpuParticles_simfluid3d.properties.opts);
const legacySurface=clone(adjustedSurface);
legacySurface.layers[0].nodes.find(n=>n.id==='surface').props.opts.unlistedLegacyKnob=1234;
const surfaceEvidence=describeDesign(legacySurface).layers[0].nodes.find(n=>n.id==='surface').props;
assert.deepEqual(surfaceEvidence.opts,{pSpAmount:90,pSpSize:12});
assert(!Object.hasOwn(surfaceEvidence,'fluidResolution')&&!Object.hasOwn(surfaceEvidence,'density'),
  'Descriptions expose only active typed options, not raw legacy bags or irrelevant waveform controls');

const colored=applyDesignEdits(base,[change('colors',{stops:parse('red and blue').colors.map(c=>({c,auto:false}))})]);
assert.doesNotThrow(()=>applyDesignEdits(colored,[{op:'setCamera',props:{zoom:10}}],{prompt:'red and blue sphere'}));
reject([change('hero',{mode:'torus'})],/requested subject/,colored,{prompt:'red and blue sphere'});
reject([{op:'setLayer',layer:'scene',visible:false}],/requested subject/,colored,{prompt:'sphere'});
reject([{op:'removeNode',layer:'scene',node:'colors'}],/palette or picked colors/,colored,{prompt:'red and blue sphere'});
reject([change('colors',{stops:[{c:'#00ff00'},{c:'#11ff11'}]})],/requested colors/,colored,{prompt:'red and blue sphere'});
reject([change('colors',{stops:[{c:'#ff0000'},{c:'#ff1111'}]})],/requested colors/,colored,{prompt:'red and blue sphere'});
reject([change('colors',{stops:parse('red and blue').colors.map(c=>({c,auto:true}))})],/Automatic palettes/,colored,{prompt:'red and blue sphere'});
reject([add('glow','bloom'),disconnect('colors','shape','out','image'),connect('colors','shape','glow','image'),connect('glow','image','out','image')],
  /excluded feature/,base,{prompt:'sphere without glow'});
reject([change('hero',{})],/excluded feature/,base,{prompt:'no sphere'});
reject([change('hero',{})],/excluded color/,colored,{prompt:'sphere without red'});
reject([change('hero',{})],/excluded from generation/,base,{prompt:'fractal'});
reject([{op:'setBackground',color:'#ff0000'}],/background/,base,{prompt:'sphere on black'});
reject([{op:'setCamera',props:{motion:'orbit'}}],/stillness/,base,{prompt:'still sphere'});
const caption=applyDesignEdits(second,[{op:'setLayer',layer:'overlay',visible:true}],{prompt:'sphere with "AUDIO"'});
assert.equal(caption.layers.length,2);
reject([change('caption',{text:'WRONG'},'overlay')],/requested text/,caption,{prompt:'sphere with "AUDIO"'});
const white=applyDesignEdits(base,[change('colors',{mode:'solid',solid:'#ffffff'})],{prompt:'white sphere'});
reject([change('colors',{solid:'#000000'})],/requested colors/,white,{prompt:'white sphere'});
const duo=applyDesignEdits(base,[
  change('colors',{mode:'solid',solid:'#ff0000'}),add('second-hero','waveform3d',{mode:'torus',render:'normal'}),
  add('second-colors','palette',{mode:'solid',solid:'#0000ff'}),add('merge','merge'),
  disconnect('colors','shape','out','image'),connect('colors','shape','merge','a'),
  connect('second-hero','shape','second-colors','shape'),connect('second-colors','shape','merge','b'),
  connect('merge','image','out','image')
],{prompt:'red sphere and blue torus'});
reject([change('second-colors',{solid:'#ff0000'})],/requested colors/,duo,{prompt:'red sphere and blue torus'});
const longDescription='detail '.repeat(500);
assert.doesNotThrow(()=>applyDesignEdits(base,[{op:'setCamera',props:{zoom:10}}],{prompt:longDescription}),
  'Valid descriptions are not rejected because of their length');
assert.doesNotThrow(()=>applyDesignEdits(colored,[{op:'setCamera',props:{zoom:10}}],{prompt:'sphere '+longDescription+'red and blue'}),
  'Subject and color constraints can be separated by a long description');
reject([change('hero',{mode:'torus'})],/requested subject/,base,{prompt:longDescription+'sphere'});
reject([change('colors',{stops:[{c:'#00ff00'},{c:'#11ff11'}]})],/requested colors/,colored,{prompt:longDescription+'red and blue sphere'});
reject([add('glow','bloom'),disconnect('colors','shape','out','image'),connect('colors','shape','glow','image'),connect('glow','image','out','image')],
  /excluded feature/,base,{prompt:longDescription+'sphere without glow'});
reject([change('hero',{})],/excluded from generation/,base,{prompt:longDescription+'fractal'});
reject([change('hero',{})],/excluded feature/,base,{prompt:' '.repeat(595)+'no sphere'});
const goldStops=['#240b00','#c26a00','#ffc83d','#fffd85'].map(c=>({c,auto:false}));
const gold=applyDesignEdits(base,[change('hero',{mode:'torus'}),change('colors',{mode:'toneramp',stops:goldStops,fade:1})],{prompt:'gold torus'});
assert.doesNotThrow(()=>applyDesignEdits(gold,[{op:'setLayer',layer:'scene',blend:'screen'},change('hero',{mode:'torus'})],{prompt:'gold torus'}),
  'The reported gold ramp is valid for unrelated layer edits and no-op subject edits');
const autoGold=applyDesignEdits(gold,[change('colors',{stops:goldStops.map(s=>({...s,auto:true}))})]);
assert.doesNotThrow(()=>applyDesignEdits(autoGold,[
  add('key-light','light',{key:150}),disconnect('hero','shape','colors','shape'),
  connect('hero','shape','key-light','shape'),connect('key-light','shape','colors','shape'),
  {op:'setCamera',props:{zoom:12}}, {op:'setLayer',layer:'scene',blend:'screen'}
],{prompt:'gold torus'}),'Existing automatic palette state does not invalidate unrelated lighting, camera or layer changes');
reject([change('colors',{fade:.5})],/Automatic palettes/,autoGold,{prompt:'gold torus'});
reject([change('colors',{stops:[{c:'#00ff00',auto:true},{c:'#11ff11',auto:true}]})],/requested colors/,autoGold,{prompt:'gold torus'});
assert.doesNotThrow(()=>applyDesignEdits(gold,[change('colors',{
  mode:'solid',solid:'#ffc83d',stops:goldStops.map(s=>({...s,auto:true}))
})],{prompt:'gold torus'}),'Solid mode ignores automatic flags on unused ramp stops');
const wrongBaseline=applyDesignEdits(gold,[change('colors',{stops:[{c:'#00ff00'},{c:'#11ff11'}]})]);
assert.doesNotThrow(()=>applyDesignEdits(wrongBaseline,[{op:'setCamera',props:{zoom:12}}],{prompt:'gold torus'}),
  'Unchanged pre-existing palette mismatches do not block unrelated edits');
const authored=name=>{
  const [,layers,settings]=SCENES.find(scene=>scene[0]===name);
  return validate({format:'audiograph-pro',version:VERSION,layers:clone(layers),...(settings&&{settings:clone(settings)})});
};
const globe=authored('Globe'),cloned=authored('Cloned');
for(const original of [globe,cloned]){
  const expected=clone(original),zoom=original.settings.camera.zoom>290?original.settings.camera.zoom-1:original.settings.camera.zoom+1;
  const transaction=[{op:'setCamera',props:{zoom}}];
  expected.settings.camera.zoom=zoom;
  const layer=original.layers.find(l=>l.nodes.some(n=>n.type==='material'));
  if(layer){
    const material=layer.nodes.find(n=>n.type==='material'),roughness=material.props.roughness===25?30:25;
    transaction.push(change(material.id,{roughness},layer.id));
    expected.layers.find(l=>l.id===layer.id).nodes.find(n=>n.id===material.id).props.roughness=roughness;
  }
  const before=clone(original),result=applyDesignEdits(original,transaction);
  assert.deepEqual(result,expected,'Authored camera/material edits preserve all tuned look, opts and graph state');
  assert.deepEqual(original,before,'Authored scenes remain unmodified');
}
const globeLayer=globe.layers[0],finish=globeLayer.nodes.find(n=>n.type==='trails');
const globeObject=globeLayer.nodes.find(n=>n.type==='waveform3d'),globeObjectEdge=globeLayer.edges.find(e=>e.from===globeObject.id&&e.out==='shape');
const materialGlobe=applyDesignEdits(globe,[
  add('globe-material','material',{metallic:60},globeLayer.id),
  disconnect(globeObjectEdge.from,globeObjectEdge.out,globeObjectEdge.to,globeObjectEdge.input,globeLayer.id),
  connect(globeObject.id,'shape','globe-material','shape',globeLayer.id),
  connect('globe-material','shape',globeObjectEdge.to,globeObjectEdge.input,globeLayer.id),
  change('globe-material',{roughness:25},globeLayer.id)
]);
assert.equal(materialGlobe.layers[0].nodes.find(n=>n.id==='globe-material').props.roughness,25);
for(const originalNode of globeLayer.nodes)
  assert.deepEqual(materialGlobe.layers[0].nodes.find(n=>n.id===originalNode.id).props,originalNode.props,
    'Wiring a new Globe material preserves all existing authored renderer and finish properties');
reject([add('extra-finish','bloom',{},globeLayer.id)],/Rendering cost budget/,globe);
const simplerGlobe=applyDesignEdits(globe,[{op:'removeNode',layer:globeLayer.id,node:finish.id}]);
assert(!simplerGlobe.layers[0].nodes.some(n=>n.id===finish.id),'An authored FX overage may decrease while remaining above the normal cap');
reject([add('restore-cost','bloom',{},globeLayer.id)],/Rendering cost budget/,simplerGlobe);
const newOverBudgetLayer=[
  {op:'addLayer',id:'expensive-layer',name:'Expensive'},
  ...Array.from({length:4},(_,i)=>add('expensive-fx-'+i,'bloom',{},'expensive-layer'))
];
reject(newOverBudgetLayer,/Rendering cost budget/,globe);
reject(Array.from({length:LIMITS.emitters},(_,i)=>add('extra-renderer-'+i,'waveform2d',{},globeLayer.id)),
  /renderer nodes per project/,globe);
reject([
  {op:'removeLayer',layer:globeLayer.id},{op:'addLayer',id:globeLayer.id,name:'Replacement'},
  ...Array.from({length:4},(_,i)=>add('replacement-fx-'+i,'bloom',{},globeLayer.id))
],/Rendering cost budget/,globe);
const cloneLayer=cloned.layers.find(l=>l.nodes.some(n=>n.type==='cloner')),cloneNode=cloneLayer.nodes.find(n=>n.type==='cloner');
reject([change(cloneNode.id,{countX:cloneNode.props.countX+1},cloneLayer.id)],/Cloner instance budget/,cloned);
const fewerClones=applyDesignEdits(cloned,[change(cloneNode.id,{countX:cloneNode.props.countX-1},cloneLayer.id)]);
assert.equal(fewerClones.layers.find(l=>l.id===cloneLayer.id).nodes.find(n=>n.id===cloneNode.id).props.countX,cloneNode.props.countX-1);
reject([change(cloneNode.id,{countX:cloneNode.props.countX},cloneLayer.id)],/Cloner instance budget/,fewerClones);
const cloneProps=Object.fromEntries(['layout','countX','countY','countZ'].map(key=>[key,cloneNode.props[key]]));
reject([add('new-expensive-cloner','cloner',cloneProps,cloneLayer.id)],/Cloner instance budget/,cloned);
const incident=cloneLayer.edges.filter(e=>e.from===cloneNode.id||e.to===cloneNode.id);
reject([
  ...incident.map(e=>disconnect(e.from,e.out,e.to,e.input,cloneLayer.id)),
  {op:'removeNode',layer:cloneLayer.id,node:cloneNode.id},
  add(cloneNode.id,'cloner',cloneProps,cloneLayer.id)
],/Cloner instance budget/,cloned);
assert.deepEqual(base,snapshot);
console.log('Design tools: structural graph edits, camera/layers, typed catalog/schema, constraints, budgets, media privacy and nonmutation passed');

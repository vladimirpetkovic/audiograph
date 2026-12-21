import assert from 'node:assert/strict';
import {designScene,designIssues,DesignKnowledge,featureExample} from '../pro/designer.js';
import {node,validate,SCENE_DEFAULTS} from '../pro/graph.js';

const make=(id,type,props={})=>({...node(type,0,0,props),id});
const scene=validate({format:'audiograph-pro',version:21,settings:structuredClone(SCENE_DEFAULTS),layers:[{
  id:'L',name:'Sculpture',visible:true,opacity:1,blend:'source-over',
  nodes:[make('hero','waveform3d',{mode:'sphere',render:'normal'}),make('light','light'),make('out','output')],
  edges:[{from:'hero',out:'shape',to:'light',input:'shape'},{from:'light',out:'shape',to:'out',input:'image'}]
}]});
const context={prompt:'sphere',energy:50,section:'groove'};
const original={seed:42,project:scene,recipe:{hero:'sphere'},preview:'data:image/jpeg;base64,YmVmb3Jl',
  quality:{accepted:true,score:80,reasons:[]}};
const audition={rendered:[original],accepted:[original]};
const calls=[],renders=[],responses=[];
const planner={setStatus:()=>{},experience:()=>[],avoids:()=>false,chat:async(messages)=>{
  calls.push(messages);return responses.shift();
}};
const render=async(project,options)=>{
  renders.push({project,options});
  return {...original,project,preview:'data:image/jpeg;base64,YWZ0ZXI='};
};
const options={render,valid:()=>true};
responses.push({action:'edit',candidate:0,reason:'Give the surface a stronger key light',
  edits:[{op:'setNode',layer:'L',node:'light',props:{key:150}}]},
{action:'accept',candidate:0,reason:'The new lighting defines the surface'});
const designed=await designScene(planner,audition,context,options);
assert.equal(designed.project.layers[0].nodes.find(n=>n.id==='light').props.key,150);
assert.notEqual(scene.layers[0].nodes.find(n=>n.id==='light').props.key,150,'Designing cannot mutate the playing scene');
assert.equal(renders.length,1);
assert.equal(calls[1][1].images[0],'YWZ0ZXI=','The final judgment receives the actual edited render');
assert.equal(designed.design.steps.length,2);
assert.equal(designed.design.receipts.length,1);
responses.push({action:'edit',candidate:0,reason:'Reduce the key light',
  edits:[{op:'setNode',layer:'L',node:'light',props:{key:80}}]},
{action:'reject',reason:'The composition is still too flat'});
assert.equal(await designScene(planner,audition,context,options),null,'An unsuccessful revision must not become the next scene');
responses.push({action:'edit',candidate:0,reason:'Use a different shader',
  edits:[{op:'setNode',layer:'L',node:'light',props:{code:'bad'}}]},
{action:'reject',reason:'Cannot achieve the intended design'});
assert.equal(await designScene(planner,audition,context,options),null);
assert(JSON.parse(calls.at(-1)[1].content).feedback.includes('not applied'));
assert.equal(renders.length,2,'Invalid edits never reach the renderer');
responses.push({action:'accept',candidate:0,reason:'Looks bright'});
await assert.rejects(designScene(planner,audition,context,options),/render an edited scene/);
const rejected={...original,quality:{accepted:false,score:10,reasons:['undersized']}};
responses.push({action:'edit',candidate:0,reason:'Try stronger lighting',
  edits:[{op:'setNode',layer:'L',node:'light',props:{key:130}}]},
  {action:'accept',candidate:0,reason:'Looks bright'},
  {action:'reject',reason:'The subject is too small'});
assert.equal(await designScene(planner,{rendered:[rejected],accepted:[]},context,
  {...options,render:async project=>({...rejected,project})}),null);
const controller=new AbortController();controller.abort();
await assert.rejects(designScene(planner,audition,context,{...options,signal:controller.signal}),{name:'AbortError'});
const knowledge=new DesignKnowledge();let examples=0;
const referenceRender=async project=>{examples++;return {...original,project};};
await knowledge.example('material',referenceRender,()=>true);
await knowledge.example('material',referenceRender,()=>true);
assert.equal(examples,1,'Visual tool examples are reused rather than rerendered on every request');
const failedExample=async project=>({...original,project,quality:{accepted:false,reasons:['blank']}});
assert.equal(await knowledge.example('waveform2d',failedExample,()=>true),null,'Blank examples cannot teach a misleading feature appearance');
assert(await knowledge.example('waveform2d',referenceRender,()=>true),'A failed example is not cached as successful');
responses.push({action:'inspect',types:['material'],reason:'Study the actual surface controls'},
  {action:'edit',candidate:0,reason:'Refine the key light',
    edits:[{op:'setNode',layer:'L',node:'light',props:{key:120}}]},
  {action:'accept',candidate:0,reason:'The refined surface is readable'});
await designScene(planner,audition,context,{...options,knowledge});
const inspected=JSON.parse(calls.at(-1)[1].content);
assert(inspected.tools.features.find(f=>f.type==='material').controls.roughness);
assert(inspected.tools.features.find(f=>f.type==='waveform3d').controls.render.includes('normal'));
assert.equal(calls.at(-1)[1].images.length,2,'Inspection includes the rendered feature example, not only its name');
assert(featureExample('bloom').layers[0].nodes.some(n=>n.type==='bloom'));
assert.equal(featureExample('shader'),null);
const layered=structuredClone(scene),base=layered.layers[0];
base.nodes.push(make('lens','lens'),make('grade','grade'));
base.edges=base.edges.filter(e=>e.to!=='out');
base.edges.push({from:'light',out:'shape',to:'lens',input:'image'},
  {from:'lens',out:'image',to:'grade',input:'image'},{from:'grade',out:'image',to:'out',input:'image'});
for(const id of ['B','C']){
  const layer=structuredClone(base);layer.id=id;
  for(const n of layer.nodes)n.id=id+'-'+n.id;
  for(const e of layer.edges){e.from=id+'-'+e.from;e.to=id+'-'+e.to;}
  layered.layers.push(layer);
}
const multi={...original,project:layered};
responses.push({action:'edit',candidate:0,reason:'Balance the key light across the stack',
  edits:[{op:'setNode',layer:'L',node:'light',props:{key:130}}]},
  {action:'accept',candidate:0,reason:'All three layers remain readable'});
assert(await designScene(planner,{rendered:[multi],accepted:[multi]},{...context,layers:'3'},options),
  'Three layers within their individual image-effect budgets must not be rejected by summing their effects');
const over=structuredClone(layered),heavy=over.layers[0];
heavy.nodes.push(make('bloom','bloom'));
heavy.edges.find(e=>e.to==='out').to='bloom';
heavy.edges.push({from:'bloom',out:'image',to:'out',input:'image'});
const expensive={...original,project:over},before=renders.length;
responses.push({action:'edit',candidate:0,reason:'Balance the key light',
  edits:[{op:'setNode',layer:'L',node:'light',props:{key:130}}]},
  {action:'reject',reason:'Reduce image effects before refining'});
assert.equal(await designScene(planner,{rendered:[expensive],accepted:[expensive]},context,options),null);
assert(JSON.parse(calls.at(-1)[1].content).feedback.includes('image-effect budget'));
assert.equal(renders.length,before,'An over-budget layer still cannot reach the renderer');
const foundation={name:'Authored composition',project:over};
const authored={...expensive,foundation,composition:{foundation:'user:Authored composition',operations:[]}};
responses.push({action:'select',candidate:1,reason:'Develop the richer authored scene'},
  {action:'inspect',types:['material'],reason:'Study its surface controls'},
  {action:'edit',candidate:0,reason:'Refine the key without stripping the authored finish',
    edits:[{op:'setNode',layer:'L',node:'light',props:{key:130}}]},
  {action:'accept',candidate:0,reason:'The full composition and finish are preserved'});
const authoredStart=calls.length;
const authoredResult=await designScene(planner,{rendered:[original,authored],accepted:[original,authored]},context,
  {...options,knowledge,benchmark:{name:'First reference',project:scene}});
assert(authoredResult,'Trusted authored complexity must survive focused refinement');
assert.equal(authoredResult.project.layers[0].nodes.length,over.layers[0].nodes.length);
const authoredCalls=calls.slice(authoredStart).map(messages=>JSON.parse(messages[1].content));
assert.equal(authoredCalls[0].references[0].name,'First reference');
assert(authoredCalls.slice(1).every(payload=>payload.references[0].name===foundation.name),
  'Selecting another foundation must update the fixed quality benchmark');
assert.equal(authoredCalls.at(-1).references.length,2,'Inspecting a feature must not replace the authored quality reference');
assert(renders.some(({options})=>options.authored),'Authored references preserve their saved camera rather than fitting a new view');
responses.push({action:'edit',candidate:0,reason:'Stack another full-screen effect',
  edits:[{op:'addNode',layer:'L',id:'extra-bloom',type:'bloom'}]},
  {action:'reject',reason:'The existing finish is already at its trusted budget'});
assert.equal(await designScene(planner,{rendered:[authored],accepted:[authored]},context,
  {...options,knowledge,benchmark:foundation}),null);
assert(JSON.parse(calls.at(-1)[1].content).feedback.includes('budget'),'Grandfathering must not permit increasing an authored overage');
assert(designIssues(scene,{prompt:''}).some(issue=>issue.includes('bare solid primitive')));
assert.deepEqual(designIssues(scene,{prompt:'a minimal solid sphere'}),[],'Explicitly requested minimal sculpture remains allowed');
const supported=structuredClone(scene);
supported.layers.push({id:'detail',name:'Detail',visible:true,opacity:.6,blend:'screen',
  nodes:[make('detail-voice','waveform2d'),make('detail-out','output')],
  edges:[{from:'detail-voice',out:'shape',to:'detail-out',input:'image'}]});
assert.deepEqual(designIssues(supported),[],'A solid backdrop must not invalidate a developed multi-voice composition');
const disconnected=structuredClone(scene);
disconnected.layers[0].nodes.push(make('unused','waveform2d'));
assert(designIssues(disconnected).some(issue=>issue.includes('bare solid primitive')),'An unconnected renderer cannot make a primitive developed');
responses.push({action:'edit',candidate:0,reason:'Add a material layer',
  edits:[{op:'addLayer',id:'material-layer',name:'Material'},
    {op:'addNode',layer:'material-layer',id:'material',type:'material',props:{display:'solid'}}]},
  {action:'edit',candidate:0,reason:'Refine the connected light instead',
    edits:[{op:'setNode',layer:'L',node:'light',props:{key:130}}]},
  {action:'accept',candidate:0,reason:'The connected scene is resolved'});
const repaired=await designScene(planner,audition,context,options);
assert(repaired,'An incomplete-layer proposal must receive repair feedback rather than abort the whole audition');
assert.equal(repaired.project.layers.length,1);
assert(JSON.parse(calls.at(-2)[1].content).feedback.includes('connected to an Output'));
responses.push({action:'edit',candidate:0,reason:'Try a different light',
  edits:[{op:'setNode',layer:'L',node:'light',props:{key:130}}]},
  {action:'edit',candidate:0,reason:'Repair the failing treatment',
    edits:[{op:'setNode',layer:'L',node:'light',props:{key:140}}]},
  {action:'accept',candidate:0,reason:'The revised treatment rendered'});
let attempts=0;
assert(await designScene(planner,audition,context,{...options,render:async project=>{
  if(!attempts++)throw Error('Controlled renderer failure');
  return render(project);
}}),'A failed rendered edit must allow a bounded repair without replacing the current scene');
responses.push({action:'edit',candidate:0,reason:'Increase the light',
  edits:[{op:'setNode',layer:'L',node:'light',props:{key:130}}]},
  {action:'accept',candidate:0,reason:'The sphere is bright'},
  {action:'reject',reason:'The bare primitive remains unfinished'});
assert.equal(await designScene(planner,audition,{...context,prompt:''},options),null,
  'Changing one light cannot qualify a bare automatic primitive as a finished composition');
console.log('Direct scene editing, rendered critique, rejection, cancellation and visual knowledge passed');

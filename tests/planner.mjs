import assert from 'node:assert/strict';
import {Planner,validateRecipe,compileRecipe,recipePicks,applyRecipe,planningCatalog,supportsFeature} from '../pro/planner.js';
import {featureCatalog} from '../pro/taste.js';
import {build,parse,enhance,FX_COST} from '../pro/autopilot.js';
import {project,validate,node,MODES} from '../pro/graph.js';
import {VOCAB} from '../pro/curator.js';

const context={prompt:'sphere',energy:50,section:'groove',webgpu:true,recent:[]};
const recipe={name:'Brushed orbit',hero:'sphere',palette:['#082038','#16a6b0','#ecc56d'],
  properties:{render:'normal',thick:1.5},features:[{type:'lens',props:{vignette:40}}]};
const clone=x=>structuredClone(x);
const bad=change=>assert.throws(()=>validateRecipe({...clone(recipe),...change},context));
bad({hero:'fractal'});bad({hero:'cellular'});bad({hero:'torus'});bad({properties:{thick:999}});
bad({properties:{look:{_postFx:{pfxBloom:999}}}});bad({properties:{lineShape:'invented'}});
bad({features:[{type:'shader',props:{code:'anything'}}]});
bad({features:[{type:'wind',props:{}}]});bad({features:[{type:'lens',props:{vignette:999}}]});
bad({features:[{type:'lens',props:{}},{type:'lens',props:{}}]});
bad({features:[{type:'tunnel',props:{}}]});
bad({features:[{type:'lens',props:{}},{type:'grade',props:{}},{type:'bloom',props:{}}]});
bad({palette:['javascript:bad','#ffffff']});
assert.throws(()=>validateRecipe(recipe,{...context,prompt:'sphere, no lens'}),/excluded effect/);
assert.throws(()=>validateRecipe({...recipe,hero:'simfluid',properties:{},features:[]},{...context,prompt:'fluid',webgpu:false}),/WebGPU/);
assert(!supportsFeature('wave','oscilloscope'));
assert(supportsFeature('fieldEffector','simcloner'));
const catalog=planningCatalog(featureCatalog());
assert(catalog.heroes.some(h=>h.id==='techLines')&&catalog.features.some(f=>f.type==='cutter'));
assert(!catalog.heroes.some(h=>['fractal','cellular','custom','model'].includes(h.id)));
assert.throws(()=>validateRecipe(recipe,{...context,prompt:'',recent:['sphere']}),/last three/);
assert.throws(()=>validateRecipe(recipe,{...context,prompt:'',rejectedHeroes:['sphere']}),/rejected concepts/);
assert.doesNotThrow(()=>validateRecipe(recipe,{...context,rejectedHeroes:['sphere']}),'A temporary automatic cooldown must not override an explicit subject');
assert.throws(()=>validateRecipe({...recipe,hero:'linear',properties:{},features:[]},{...context,prompt:''}),/spatial composition/);
assert.doesNotThrow(()=>validateRecipe({...recipe,hero:'linear',properties:{},features:[]},{...context,prompt:'linear waveform'}));
assert.throws(()=>validateRecipe({...recipe,hero:'simfluid',properties:{},features:[]},{...context,prompt:''}),/spatial composition/);
assert.doesNotThrow(()=>validateRecipe({...recipe,hero:'simfluid',properties:{},features:[]},{...context,prompt:'fluid'}));
assert.throws(()=>validateRecipe({...recipe,features:[{type:'wave',props:{}}]},{...context,prompt:''}),/Incompatible/);
for(const feature of catalog.features.filter(f=>supportsFeature(f.type,'sphere')&&!supportsFeature(f.type,'simcloner')))
  assert.throws(()=>validateRecipe({...recipe,features:[{type:feature.type,props:{}}]},{...context,prompt:''}),/Incompatible/,
    'Automatic object polish must remain compatible with its developed Cloner composition');
const modelSuggestions={...clone(recipe),properties:{outlineOpacity:100},
  features:[{type:'wave',props:{amount:25}},{type:'bulge',props:{amount:15}}]};
const compiled=compileRecipe(modelSuggestions,context);
assert.equal(compiled.recipe.features[0].props.amount,25,'Curated audio-drive ranges are valid model suggestions');
assert.equal(compiled.recipe.features[1].props.amount,15);
assert.equal(compiled.recipe.properties.outlineOpacity,75);
assert.deepEqual(compiled.adjustments,[{property:'properties.outlineOpacity',requested:100,applied:75}]);
assert.equal(modelSuggestions.properties.outlineOpacity,100,'Compilation does not mutate the model response');
assert.throws(()=>compileRecipe({...recipe,features:[{type:'wave',props:{amount:'25'}}]},context),/wave.props.amount/);
assert.throws(()=>compileRecipe({...recipe,features:[{type:'lens',props:{amount:25}}]},context),/Unknown recipe property: lens.props.amount/);
assert.throws(()=>compileRecipe({...recipe,features:[{type:'wave',props:{amount:Infinity}}]},context),/wave.props.amount/);
assert.throws(()=>compileRecipe({...recipe,properties:{customCode:'bad'}},context),/Unknown recipe property/);
const signatures=compileRecipe({...recipe,features:[{type:'trails',props:{}},{type:'fracture',props:{}}]},
  {...context,prompt:'sphere with fracture'});
assert.deepEqual(signatures.recipe.features.map(f=>f.type),['fracture'],'Requested effects get priority when compiling one signature');
assert.equal(signatures.adjustments[0].reason,'visual effect budget');
const renderBudget=compileRecipe({...recipe,features:[{type:'lens',props:{}},{type:'grade',props:{}},{type:'bloom',props:{}}]},context);
assert.deepEqual(renderBudget.recipe.features.map(f=>f.type),['lens','grade']);
assert.equal(renderBudget.adjustments[0].reason,'rendering cost budget');
const richContext={...context,prompt:'sphere with glow and film grain'};
const optional={...recipe,features:[{type:'grade',props:{}},{type:'wave',props:{amount:25}}]};
assert.throws(()=>validateRecipe(optional,richContext),/rendering cost budget/);
const trimmed=compileRecipe(optional,richContext);
assert.deepEqual(trimmed.recipe.features.map(f=>f.type),['wave'],'An individually unaffordable optional effect is trimmed instead of aborting compilation');
assert.equal(trimmed.adjustments[0].reason,'rendering cost budget');
const fullContext={...context,prompt:'sphere with glow, film grain and motion blur'};
const bounded=compileRecipe(optional,fullContext);
assert.deepEqual(bounded.recipe.features.map(f=>f.type),['wave'],'Requested effects consuming the entire budget leave room only for cost-free additions');
const boundedGraph=build(parse('sphere'),{seed:4,match:100})[0];
enhance(boundedGraph,parse(fullContext.prompt),{seed:123,energy:50,match:100,
  curate:{section:'groove',preview:true,planned:recipePicks(bounded.recipe,{seed:123,energy:50,section:'groove'})}});
assert(boundedGraph.nodes.reduce((sum,n)=>sum+(FX_COST[n.type]||0),0)<=5,
  'The graph builder still enforces the real rendering budget');
const duplicate=compileRecipe({...recipe,features:[{type:'lens',props:{vignette:40}},{type:'lens',props:{vignette:45}}]},context);
assert.equal(duplicate.recipe.features.length,1);
assert.equal(duplicate.adjustments[0].reason,'duplicate feature');
for(const feature of catalog.features){
  const hero=catalog.heroes.find(h=>h.features.includes(feature.type)).id,v=VOCAB[feature.type];
  const energy=Math.max(v.E[0],Math.min(v.E[1],50));
  const r=validateRecipe({...recipe,hero,properties:{},features:[{type:feature.type,props:{}}]},
    {prompt:'an explicit feature study',energy,section:'drop'});
  const type=hero==='simcloner'?'cloner':Object.entries(MODES).find(([,modes])=>modes.some(([mode])=>mode===hero))?.[0]||hero;
  const audio=node('audioIn'),visual=node(type,200,0,type==='cloner'?{}:{mode:hero}),output=node('output',600,0);
  const g={id:'feature-'+feature.type,name:feature.type,visible:true,opacity:1,blend:'source-over',nodes:[audio,visual,output],
    edges:[{from:audio.id,out:'audio',to:visual.id,input:'audio'},
      {from:visual.id,out:type===hero?'image':'shape',to:output.id,input:'image'}]};
  enhance(g,parse(''),{energy,seed:3,curate:{section:'drop',preview:true,planned:recipePicks(r,{seed:3,energy,section:'drop'})}});
  assert(g.nodes.some(n=>n.type===feature.type),feature.type+' should be wired');
  validate({...project(),layers:[g]});
}

const valid=validateRecipe(recipe,context);
const picks=recipePicks(valid,{seed:123,energy:50,section:'groove'});
assert.deepEqual(picks,recipePicks(valid,{seed:123,energy:50,section:'groove'}));
assert.equal(picks[0].props.vignette,40);
// Use a normal generated graph to verify planned features use the existing typed wiring path.
const wired=build(parse('sphere'),{seed:4,match:100})[0],curate={section:'groove',preview:true,planned:picks};
enhance(wired,parse('sphere'),{seed:123,energy:50,match:100,curate});
assert.equal(wired.nodes.find(n=>n.type==='lens').props.vignette,40);
validate({...project(),layers:[wired]});
const simple={nodes:[{id:'ap-r0',props:{thick:2}}]};
applyRecipe(simple,valid);assert.equal(simple.nodes[0].props.thick,1.5);
applyRecipe(simple,{...valid,properties:{thick:3}},'thin sphere');
assert.equal(simple.nodes[0].props.thick,1.5,'Model properties do not overwrite explicit line styling');

const store=new Map(),storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},requests=[],responses=[];
const request=async(url,options)=>{
  assert(url.startsWith('http://127.0.0.1:11434/'));
  assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
  const body=options.body?JSON.parse(options.body):null;requests.push({url,body,options});
  if(url.endsWith('/tags'))return Response.json({models:[{name:'cloud:cloud'},{name:'text:small'},{name:'vision:small'}]});
  if(url.endsWith('/show'))return Response.json({capabilities:body.model==='text:small'?['completion']:['completion','vision']});
  const value=responses.shift();
  if(value instanceof Error)throw value;
  return Response.json({message:{content:typeof value==='string'?value:JSON.stringify(value)}});
};
const planner=new Planner({catalog:()=>featureCatalog(),storage,fetch:request});
assert.deepEqual(await planner.propose(context),[]);assert.equal(requests.length,0,'Disabled planner makes no network requests');
await planner.connect();assert.equal(planner.status().model,'vision:small');
assert(!requests.some(r=>r.body?.model==='cloud:cloud'));
const modelStore=new Map([['agpro.planner.v1',JSON.stringify({version:1,enabled:true,model:'qwen2.5vl:3b',recipes:[]})]]);
const modelStorage={getItem:k=>modelStore.get(k),setItem:(k,v)=>modelStore.set(k,v)};
const localModels=async url=>Response.json(url.endsWith('/tags')?
  {models:[{name:'qwen2.5vl:3b'},{name:'qwen2.5vl:7b'},{name:'qwen3.5:35b'}]}:{capabilities:['completion','vision']});
const preferred=new Planner({catalog:()=>featureCatalog(),storage:modelStorage,fetch:localModels});
await preferred.connect();
assert.equal(preferred.model,'qwen3.5:35b','Upgrade the earlier default when the stronger local model is installed');
const lighter=new Planner({catalog:()=>featureCatalog(),storage:modelStorage,fetch:async url=>Response.json(url.endsWith('/tags')?
  {models:[{name:'qwen2.5vl:3b'},{name:'qwen2.5vl:7b'}]}:{capabilities:['completion','vision']})});
await lighter.connect();
assert.equal(lighter.model,'qwen2.5vl:7b','Use the lighter local vision model when the 35B model is unavailable');
await preferred.connect({model:'qwen2.5vl:3b'});
const pinned=new Planner({catalog:()=>featureCatalog(),storage:modelStorage,fetch:localModels});
await pinned.connect();
assert.equal(pinned.model,'qwen2.5vl:3b','An explicit model choice survives reconnecting and reloading');
responses.push({recipes:[{...recipe,hero:'fractal'}]},{recipes:[recipe]});
assert.deepEqual(await planner.propose(context),[valid],'A rejected model plan gets one explicit repair attempt');
assert(requests.at(-1).body.messages.at(-1).content.includes('Validation failed'));
const sent=JSON.parse(requests.at(-1).body.messages[1].content);
assert.deepEqual(sent.catalog.heroes.map(h=>h.id),['sphere'],'A typed subject does not send the whole hero catalog');
assert(sent.catalog.features.every(f=>!f.parameters),'Unrequested effects use tested defaults instead of a full numeric catalog');
assert.equal(requests.at(-1).body.format.properties.recipes.maxItems,1,'Planning asks for one concise recipe, not three verbose graphs');
assert(requests.at(-1).body.options.num_predict<=1536,'Planning has a bounded output budget');
responses.push({recipes:[{...recipe,features:[{type:'lens',props:{amount:25}}]},modelSuggestions]});
assert.deepEqual(await planner.propose(context),[compiled.recipe],'A malformed candidate does not discard its valid sibling');
assert(planner.status().rejections[0].includes('lens.props.amount'));
assert.deepEqual(planner.status().adjustments,[{candidate:1,property:'properties.outlineOpacity',requested:100,applied:75}]);
const preview='data:image/jpeg;base64,YWJj',candidate={recipe:valid,preview,quality:{accepted:true,score:80,samples:[]}};
responses.push({winner:0,reason:'Readable silhouette, restrained highlights'});
const winner=await planner.review([candidate],context);
assert.equal(requests.at(-1).body.messages[1].images[0],'YWJj');
assert(!JSON.stringify(requests.at(-1).body).includes('audioFile'));
planner.remember(winner,context);planner.feedback(-1);
const realStorage=planner.storage;
planner.storage={setItem:()=>{throw Error('Quota exceeded');}};
assert.throws(()=>planner.feedback(1),/Cannot save/);
assert.equal(planner.recipes[0].rating,-1,'Failed persistence must not change a saved preference');
planner.storage=realStorage;
const restored=new Planner({catalog:()=>featureCatalog(),storage,fetch:request});
assert.equal(restored.recipes[0].rating,-1);
assert(!store.values().next().value.includes(preview),'Preview images are never persisted');
responses.push({recipes:[{...recipe,name:'Renamed disliked recipe'}]},{recipes:[recipe]});
await assert.rejects(restored.propose(context),/marked Avoid/);
assert(JSON.parse(requests.at(-1).body.messages[1].content).experience.some(r=>r.rating===-1));
responses.push({winner:null,reason:'All candidates are cluttered'});
assert.equal(await planner.review([candidate],context),null);
responses.push({winner:99,reason:'wrong index'});
await assert.rejects(planner.review([candidate],context),/invalid candidate/);
responses.push('not JSON');
await assert.rejects(planner.propose(context),/invalid JSON/);
assert.equal(planner.status().state,'error');
const aborter=new AbortController();aborter.abort();
responses.push({recipes:[recipe]});
await assert.rejects(planner.propose(context,aborter.signal),{name:'AbortError'});
planner.disable();assert.equal(planner.status().enabled,false);
const many=Array.from({length:300},(_,i)=>({recipe:{...recipe,name:'Recipe '+i},rating:i%2?1:0,reason:'x'.repeat(100)}));
planner.recipes=many;
assert(planner.experience(context,{catalog:planningCatalog(featureCatalog())}).length<many.length);
assert.equal(planner.recipes.length,300,'Model context retrieval does not trim the stored recipe bank');
await planner.connect();
responses.push({recipes:[recipe]});
await planner.propose(context);
const ratedExperience=JSON.parse(requests.at(-1).body.messages[1].content).experience;
assert(ratedExperience.length&&ratedExperience.every(e=>e.rating===1),
  'Planning retains user-rated examples without reinforcing its own unrated output');
const designedStorage=new Map(),designedPlanner=new Planner({catalog:()=>featureCatalog(),
  storage:{getItem:k=>designedStorage.get(k),setItem:(k,v)=>designedStorage.set(k,v)},fetch:request});
const designedCandidate={...candidate,project:validate({...project(),layers:[wired]}),design:{steps:[{action:'edit',reason:'Define the surface'}]}};
designedPlanner.remember(designedCandidate,context);designedPlanner.feedback(-1);
assert(designedPlanner.recipes[0].scene.layers[0].nodes.some(n=>n.type==='lens'),'Memory retains the executable designed graph');
assert(designedPlanner.avoids(designedCandidate),'Avoid applies to the actual designed scene');
const changedScene=clone(designedCandidate);
changedScene.project.settings.camera.turn=30;
assert(!designedPlanner.avoids(changedScene),'Different designs are not vetoed solely because they began from the same recipe');
designedPlanner.remember(changedScene,context);designedPlanner.feedback(1);
assert.equal(designedPlanner.recipes[0].rating,-1);
assert.equal(designedPlanner.recipes[1].rating,1,'Feedback identifies the full scene, not just its seed recipe');
assert(designedPlanner.experience(context,{}, {ratedOnly:true,design:true,budget:16000}).some(e=>e.scene));
const authoredCandidate=clone(changedScene);
authoredCandidate.recipe={name:'Authored line composition',hero:'linear',palette:['#102030','#aabbcc'],properties:{},features:[]};
const authoredLayer=authoredCandidate.project.layers[0],authoredHero=authoredLayer.nodes.find(n=>n.type==='waveform3d');
authoredLayer.nodes[authoredLayer.nodes.indexOf(authoredHero)]={...node('waveform2d',0,0,{mode:'linear'}),id:authoredHero.id};
authoredCandidate.composition={foundation:'user:Authored lines',operations:[]};
designedPlanner.remember(authoredCandidate,{prompt:'',recent:['linear']});
const restoredAuthored=new Planner({catalog:()=>featureCatalog(),
  storage:{getItem:k=>designedStorage.get(k),setItem:(k,v)=>designedStorage.set(k,v)},fetch:request});
assert.equal(restoredAuthored.status().saved,3,'Complete authored 2D designs persist and reload without primitive-only planning restrictions');
assert.equal(restoredAuthored.recipes.at(-1).composition.foundation,'user:Authored lines');
const primitivePlan=clone(authoredCandidate);delete primitivePlan.composition;
assert.throws(()=>designedPlanner.remember(primitivePlan,{prompt:''}),/spatial composition/,
  'Ordinary blank-prompt plans must not bypass the developed-scene gate');
const cloud=new Planner({catalog:()=>featureCatalog(),storage:null,fetch:async(url)=>Response.json(url.endsWith('/tags')?
  {models:[{name:'disguised-local'}]}:{capabilities:['vision'],remote_host:'https://remote.invalid',remote_model:'cloud'})});
await assert.rejects(cloud.connect(),/Install a local vision model/);
assert.equal(cloud.status().enabled,false);
console.log('Local planner validation, typed wiring, review, persistence, feedback, cancellation and local-only checks passed');

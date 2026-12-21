import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {indexTemplate,composeTemplates} from '../pro/composition.js';
import {SCENES,SCENE_FILES} from '../pro/scenes.js';
import {TYPES,VERSION,SCENE_DEFAULTS,LIMITS,node,validate,isEngine} from '../pro/graph.js';
import {Planner,validateRecipe,planningCatalog} from '../pro/planner.js';

const copy=value=>structuredClone(value);
const make=(id,type,props={})=>({...node(type,20,30,props),id});
const edge=(from,to,out='shape',input='shape')=>({from,to,out,input});
const project=nodes=>validate({format:'audiograph-pro',version:VERSION,settings:copy(SCENE_DEFAULTS),
  layers:[{id:'L',name:'Authored',visible:true,opacity:.83,blend:'screen',nodes,edges:[]}]});
function authored(mode='sphere',feature='twist',layerCount=1){
  const p=project([
    make('audio','audioIn'),make('eq','spectrum'),
    make('hero','waveform3d',{mode,density:710,render:'waveform',opts:{pG3Spacing:77},look:{_lines:710}}),
    make('material','material',{roughness:15,metallic:85,emission:40}),
    make('motion',feature,{amount:37}),make('palette','palette',{mode:'toneramp',
      stops:[{c:'#102030',auto:false,a:.42},{c:'#abcdef',auto:true}]}),
    make('second','waveform2d',{mode:'growth',density:670}),
    make('merge','merge',{a:.78,b:.69}),make('fx','bloom',{bloom:73,edge:16}),make('out','output')
  ]);
  p.layers[0].edges=[edge('audio','eq','audio','audio'),edge('eq','hero','audio','audio'),
    edge('hero','material'),edge('material','motion'),edge('motion','palette'),
    edge('palette','merge','shape','a'),edge('eq','second','audio','audio'),
    edge('second','merge','shape','b'),edge('merge','fx','image','image'),edge('fx','out','image','image')];
  p.layers[0].nodes.find(n=>n.id==='hero').auto=['density','opt:pG3Spacing'];
  p.layers[0].nodes.find(n=>n.id==='material').midi={roughness:'cc:1:22'};
  p.settings.background='#182838';p.settings.camera.focal='50';p.settings.ground.reflection=41;
  for(let i=1;i<layerCount;i++){
    const g=copy(p.layers[0]);g.id='L'+i;g.name='Authored '+i;
    for(const n of g.nodes)n.id='l'+i+'-'+n.id;
    for(const e of g.edges){e.from='l'+i+'-'+e.from;e.to='l'+i+'-'+e.to;}
    p.layers.push(g);
  }
  return validate(p);
}
const index=(id,p,source='user')=>indexTemplate({id,name:id,source,project:p});
const builtin=SCENES.map(([name,layers,settings])=>index('builtin:'+name,
  {format:'audiograph-pro',version:VERSION,layers,settings},'builtin'));
for(const [name,url] of Object.entries(SCENE_FILES)){
  const p=JSON.parse(await readFile(new URL('../pro/'+url.split('?')[0],import.meta.url),'utf8'));
  builtin.push(index('file:'+name,p,'builtin'));
}
assert.equal(builtin.length,SCENES.length+Object.keys(SCENE_FILES).length);
assert(builtin.every(e=>e.eligible),builtin.filter(e=>!e.eligible).map(e=>e.name+': '+e.reason).join('\n'));
assert(builtin.find(e=>e.name==='builtin:Fractal').eligible,'Template names are not visual modes');
const recipeHeroes=new Set(planningCatalog({rules:[],references:[],recipes:[]}).heroes.map(h=>h.id));
for(const e of builtin)for(const c of composeTemplates([e],{count:1})){
  assert(recipeHeroes.has(c.recipe.hero),'Recipe heroes come from the existing planner catalog');
  assert(e.summary.modes.includes(c.recipe.hero),'Recipe metadata never substitutes a fictional hero');
  assert.doesNotThrow(()=>validateRecipe(c.recipe,{}, {authored:true}));
}
const propane=builtin.find(e=>e.name==='builtin:Propane'),fabric=builtin.find(e=>e.name==='file:Fabric');
const persisted=composeTemplates([propane,fabric],{seed:9,recent:[fabric.id]});
assert.equal(persisted.length,3);
assert.equal(persisted[0].recipe.hero,'simfluid','A fluid foundation keeps its actual hero despite primitive-only planning policy');
const memory=new Map(),storage={getItem:key=>memory.get(key),setItem:(key,value)=>memory.set(key,value)};
const planner=new Planner({storage});
const persistenceContext={prompt:'',energy:20,section:'calm',webgpu:true,recent:['simfluid','linear','concentric'],
  rejectedHeroes:['simfluid','linear']};
assert.throws(()=>validateRecipe(persisted[0].recipe,persistenceContext),/spatial composition/,
  'Ordinary automatic recipe plans still cannot bypass the spatial-hero policy');
for(const c of persisted){
  const before=copy(c.project);
  planner.remember({...c,design:{steps:[{action:'accept'}]},quality:{score:82},review:'Authored composition'},
    persistenceContext);
  assert.deepEqual(c.project,before,'Persistence compatibility does not change the full authored scene');
}
assert.equal(planner.status().saved,3,'Remembering real composed authored scenes updates the saved count');
const restored=new Planner({storage});
assert.equal(restored.status().saved,3,'Authored compositions survive actual Planner storage reload');
for(let i=0;i<persisted.length;i++){
  assert.deepEqual(restored.recipes[i].scene,persisted[i].project);
  assert.deepEqual(restored.recipes[i].recipe,persisted[i].recipe);
  assert.deepEqual(restored.recipes[i].composition,persisted[i].composition);
  assert(!Object.hasOwn(restored.recipes[i].recipe,'composition'));
}

const original=authored(),snapshot=copy(original),entry=index('foundation',original);
assert.deepEqual(entry.project,original);
assert.notEqual(entry.project,original);
assert.deepEqual(original,snapshot);
assert(entry.summary.features.includes('material'));
assert(entry.summary.modes.includes('sphere'));
assert.equal(entry.summary.voices,2);
assert.equal(entry.summary.merges,1);
original.settings.background='#ffffff';
assert.equal(entry.project.settings.background,'#182838');
const donor=index('donor',authored('knot','ripple'));
const entries=[entry,donor],before=copy(entries);
const results=composeTemplates(entries,{seed:39,count:3,recent:['donor']});
assert.equal(results.length,3);
assert.deepEqual(results[0].project,entry.project,'The quality floor is the entire authored foundation');
assert.equal(results[0].composition.operations.length,0);
assert.deepEqual(results[0].foundation,{name:entry.name,project:entry.project});
assert.deepEqual(composeTemplates(entries,{seed:39,count:3,recent:['donor']}),results);
assert.deepEqual(entries,before,'Composition never changes catalog entries');
assert.deepEqual(composeTemplates([...entries].reverse(),{seed:39,recent:['donor']}),results,
  'Catalog insertion order does not alter a seeded composition');
for(const c of results){
  assert.deepEqual(Object.keys(c.recipe).sort(),['features','hero','name','palette','properties']);
  assert.deepEqual(c.recipe.properties,{});
  assert.deepEqual(c.recipe.features,[]);
  assert.deepEqual(c.project.settings,entry.project.settings);
  assert.deepEqual(validate(c.project),c.project);
}
for(const c of results.slice(1)){
  const op=c.composition.operations[0],g=c.project.layers.find(g=>g.id===op.layer);
  const d=donor.project.layers.find(g=>g.id===op.donorLayer),added=new Set(Object.values(op.nodes));
  assert.equal(op.op,'replaceBranch');
  assert.equal(c.composition.donor,donor.id);
  assert.notDeepEqual(c.project,entry.project);
  assert(g.edges.some(e=>e.from===op.nodes[op.donorRoot.node]&&e.to===op.target.node&&e.input===op.target.input),
    'A donor root is connected into a retained authored branch, not merely added unused');
  assert(g.nodes.some(n=>n.id==='merge')&&g.nodes.some(n=>n.id==='fx'),'Foundation structure and post FX survive');
  assert(g.nodes.some(n=>n.id==='audio')&&g.nodes.some(n=>n.id==='eq'),'Shared foundation audio survives');
  for(const n of g.nodes.filter(n=>!added.has(n.id)))
    assert.deepEqual(n,entry.project.layers[0].nodes.find(old=>old.id===n.id),'Retained controls are not simplified');
  for(const [old,id] of Object.entries(op.nodes))
    assert.deepEqual(g.nodes.find(n=>n.id===id),{...d.nodes.find(n=>n.id===old),id},
      'Donor density, look, material, options, MIDI and auto settings are copied verbatim');
  for(const e of d.edges.filter(e=>op.nodes[e.from]&&op.nodes[e.to]))
    assert(g.edges.some(x=>x.from===op.nodes[e.from]&&x.to===op.nodes[e.to]&&x.input===e.input&&x.out===e.out),
      'All donor internal connections, including audio, are retained');
  const reaches=new Set(['out']);
  for(let i=0;i<g.nodes.length;i++)for(const e of g.edges)if(reaches.has(e.to))reaches.add(e.from);
  assert([...added].every(id=>reaches.has(id)),'Every imported dependency participates in the connected crossover');
}
results[0].foundation.project.settings.background='#ff0000';
results[0].project.settings.background='#00ff00';
assert.deepEqual(entries,before,'Returned projects and foundation references are detached');
assert.equal(results[1].foundation.project.settings.background,'#182838');

// The catalog is an input, not a closed list of built-in names or first-N templates.
const dynamic=[...builtin];
const users=Array.from({length:20},(_,i)=>index('user:'+i,authored(i%2?'torus':'dna',i%3?'wave':'bulge')));
dynamic.push(...users);
const reservationPool=users.slice(0,8),actualLast3=users.slice(0,3).map(e=>e.id);
const reservedIds=users.slice(3,6).map(e=>e.id),recentAndReserved=[...actualLast3,...reservedIds,...actualLast3];
const exclusionSnapshot=copy(recentAndReserved),freshIds=new Set(users.slice(6,8).map(e=>e.id));
for(let seed=1;seed<=20;seed++){
  const reserved=composeTemplates(reservationPool,{seed,recent:recentAndReserved,count:3});
  assert.equal(reserved.length,3);
  assert(reserved.every(c=>freshIds.has(c.composition.foundation)),
    'All recent and reserved IDs are excluded while alternatives exist, including IDs before the last three');
  assert.deepEqual(reserved,composeTemplates(reservationPool,{seed,recent:[...new Set(recentAndReserved)],count:3}),
    'Duplicate history/reservation IDs do not change seeded selection');
}
assert.deepEqual(recentAndReserved,exclusionSnapshot,'The caller-owned history/reservations array stays unchanged');
const seen=new Set(),recent=[];
for(let i=0;i<dynamic.length;i++){
  const c=composeTemplates(dynamic,{seed:904,recent,count:1})[0];
  seen.add(c.composition.foundation);recent.push(c.composition.foundation);
}
assert.equal(seen.size,dynamic.length,'Every dynamically added template can become a foundation');
assert(users.every(e=>seen.has(e.id)),'All twenty user templates enter the growing source pool');
const userOnly=composeTemplates(users,{seed:73});
assert.equal(userOnly.length,3);
assert(userOnly.slice(1).every(c=>c.composition.donor.startsWith('user:')));

for(const layers of ['1','2','3']){
  const layered=composeTemplates(dynamic,{seed:51,layers});
  assert(layered.length>0);
  assert(layered.every(c=>c.project.layers.length===+layers),'Explicit layer counts are never truncated or padded');
  assert.deepEqual(layered[0].project,dynamic.find(e=>e.id===layered[0].composition.foundation).project);
}
assert.throws(()=>composeTemplates([entry],{layers:'2'}),/No eligible complete foundation has 2 layers/);
assert.throws(()=>composeTemplates(entries,{layers:'5'}),/layers must/);
assert.throws(()=>composeTemplates(entries,{count:0}),/positive integer/);
const four=index('four-layer',authored('sphere','twist',4));
assert.equal(four.project.layers.length,4,'Four-layer templates remain indexed at full fidelity');
assert.equal(four.eligible,true);
assert.deepEqual(composeTemplates([four],{count:1})[0].project,four.project,
  'Automatic composition preserves a complete four-layer foundation');
assert.deepEqual(composeTemplates([four],{layers:'4',count:1})[0].project,four.project,
  'Explicit four-layer composition keeps all authored settings, voices and graph structure');
const explicitFour=composeTemplates([four,entry,donor],{layers:'4',seed:219,count:3});
assert.equal(explicitFour.length,3);
assert(explicitFour.every(c=>c.project.layers.length===4&&c.composition.foundation===four.id));
assert.deepEqual(explicitFour[0].project,four.project);
assert.deepEqual(composeTemplates([four,entry,donor],{layers:'4',seed:219,count:3}),explicitFour,
  'Explicit four-layer foundations and their crossovers are deterministic among differently layered templates');
const modelFirst=index('model-first',authored('model'));
assert(modelFirst.eligible);
const modelCandidate=composeTemplates([modelFirst],{count:1})[0];
assert.equal(modelCandidate.recipe.hero,'growth','Use an actual schema-supported voice instead of an unsupported leading Model hero');
assert.deepEqual(modelCandidate.project,modelFirst.project);
const textOnly=project([make('text','text'),make('out','output')]);
textOnly.layers[0].edges=[edge('text','out','shape','image')];
const unsupported=index('text-only',textOnly);
assert.equal(unsupported.eligible,false);
assert.match(unsupported.reason,/planner recipe schema/);
assert.deepEqual(unsupported.project,validate(textOnly),'Unrepresentable templates are retained, never silently dropped or mislabeled');

for(const mode of ['fractal','sine','cellular','lissajous','simsand']){
  const p=copy(entry.project);
  if(mode==='cellular')p.layers[0].nodes.push(make('blocked','cellular'));
  else{const n=p.layers[0].nodes.find(n=>n.id==='second');n.type=mode==='simsand'?'gpuParticles':'waveform2d';n.props.mode=mode;}
  const blocked=index(mode,p);
  assert.equal(blocked.eligible,false);
  assert(blocked.reason.includes(mode));
  assert.equal(composeTemplates([blocked]).length,0);
}
const disconnected=copy(entry.project);
disconnected.layers[0].edges=[];
assert.match(index('disconnected',disconnected).reason,/No connected visual/);
disconnected.layers[0].edges=[edge('audio','second','audio','audio'),
  edge('second','fx','shape','amount'),edge('fx','out','image','image')];
assert.equal(index('invalid-port',disconnected).eligible,false);
const invisible=copy(entry.project);invisible.layers[0].visible=false;
assert.match(index('invisible',invisible).reason,/No connected visual/);
const controls=project([make('lfo','oscillator'),make('fx','bloom'),make('out','output')]);
controls.layers[0].edges=[edge('lfo','fx','value','bloom'),edge('fx','out','image','image')];
assert.match(index('numbers-are-not-visuals',controls).reason,/No connected visual/);
const lfo=copy(entry.project);lfo.layers[0].nodes.push(make('lfo','oscillator',{wave:'sine'}));
assert(index('sine-control',lfo).eligible,'Sine controls are not the removed Sine visual');
for(const p of [null,{layers:{}},{format:'wrong'},{layers:[{nodes:[null]}]}]){
  const invalid=index('invalid',p);
  assert.equal(invalid.eligible,false);
  assert.match(invalid.reason,/Invalid project/);
  assert.equal(invalid.project,null);
}
const gpu=copy(entry.project),n=gpu.layers[0].nodes.find(n=>n.id==='second');
n.type='gpuParticles';n.props={mode:'simparticles'};
const gpuEntry=index('gpu',gpu);
assert(gpuEntry.eligible);
assert.equal(composeTemplates([gpuEntry],{webgpu:false}).length,0);
assert(composeTemplates([entry,gpuEntry],{webgpu:false}).every(c=>!c.composition.donor));

// Color churn alone cannot pretend to be a structural composition.
const recolored=copy(entry.project);
recolored.layers[0].nodes.find(n=>n.id==='palette').props.stops[0].c='#ff0000';
for(const c of composeTemplates([entry,index('recolor',recolored)],{recent:['recolor']}).slice(1)){
  assert(c.composition.operations.length>0);
  assert.notDeepEqual(c.project.layers[0].nodes.filter(n=>n.type!=='palette').map(n=>n.type).sort(),
    entry.project.layers[0].nodes.filter(n=>n.type!=='palette').map(n=>n.type).sort(),
    'Even color-related templates must form genuinely different feature combinations');
}

function simple(mode='sphere'){
  const p=project([make('audio','audioIn'),make('hero','waveform3d',{mode}),
    make('fx','bloom'),make('out','output')]);
  p.layers[0].edges=[edge('audio','hero','audio','audio'),edge('hero','fx','shape','image'),edge('fx','out','image','image')];
  return p;
}
const minimal=index('minimal',simple('cube'));
for(let seed=1;seed<=20;seed++){
  const rich=composeTemplates([minimal,entry],{seed});
  assert.equal(rich[0].composition.foundation,entry.id,'Rich authored scenes win over a simple primitive foundation');
  assert(rich.slice(1).some(c=>c.composition.donor===minimal.id),'Simple templates still donate connected motifs');
  const fresh=composeTemplates([minimal,entry],{seed,recent:[entry.id]});
  assert(fresh.every(c=>c.composition.foundation===minimal.id),'A recent rich foundation never displaces a fresh alternative');
}
const full=simple();
for(let i=full.layers[0].nodes.length;i<LIMITS.nodes;i++)full.layers[0].nodes.push(make('unused'+i,'value'));
const growing=project([make('audio','audioIn'),make('hero','waveform3d',{mode:'sphere'}),
  make('spin','spin'),make('out','output')]);
growing.layers[0].edges=[edge('audio','hero','audio','audio'),edge('hero','spin'),edge('spin','out','shape','image')];
const fullEntry=index('full',full),growEntry=index('grow',growing);
assert(fullEntry.eligible);
assert.equal(composeTemplates([fullEntry,growEntry],{recent:['grow']}).length,1,
  'An over-limit graft is rejected rather than trimming authored nodes');
const wide=authored('sphere','twist',3);
for(let i=0;i<32;i++)wide.layers[0].nodes.push(make('extra'+i,'value'));
const wideEntry=index('wide',wide),wideSnapshot=copy(wideEntry);
assert.equal(wideEntry.project.layers.length,3);
assert(wideEntry.summary.nodes>LIMITS.nodes);
assert.equal(wideEntry.eligible,true,'Valid authored baselines are not excluded by the stricter crossover budget');
const wideCandidates=composeTemplates([wideEntry],{count:3});
assert.equal(wideCandidates.length,1);
assert.deepEqual(wideCandidates[0].project,wideEntry.project,'An oversized authored baseline is preserved exactly, not trimmed');
const wideDonations=composeTemplates([minimal,wideEntry],{recent:[wideEntry.id],seed:15,count:3});
assert.equal(wideDonations.length,3);
assert(wideDonations.slice(1).every(c=>c.composition.donor===wideEntry.id),
  'A template exceeding 60 total nodes still supplies its authored upstream motifs');
for(const c of wideDonations.slice(1)){
  assert(c.project.layers.flatMap(g=>g.nodes).length<=LIMITS.nodes);
  assert(c.project.layers.reduce((n,g)=>n+g.edges.length,0)<=LIMITS.edges);
}
assert.deepEqual(wideEntry,wideSnapshot);
const dense=copy(simple()),denseLayer=dense.layers[0];
denseLayer.nodes.push(make('value','value'));
for(let i=denseLayer.nodes.length;i<LIMITS.nodes;i++){
  const id='math'+i;denseLayer.nodes.push(make(id,'math'));
  denseLayer.edges.push(edge('value',id,'value','a'),edge('value',id,'value','b'));
}
const denseSecond=copy(denseLayer);denseSecond.id='dense-second';
for(const n of denseSecond.nodes)n.id='d-'+n.id;
for(const e of denseSecond.edges){e.from='d-'+e.from;e.to='d-'+e.to;}
dense.layers.push(denseSecond);
const denseEntry=index('dense',dense);
assert(denseEntry.eligible);
assert(denseEntry.summary.edges>LIMITS.edges);
assert.deepEqual(composeTemplates([denseEntry],{count:1})[0].project,denseEntry.project,
  'The authored baseline also retains valid per-layer wiring above 160 project-wide edges');
assert.deepEqual(composeTemplates([denseEntry,minimal],{count:3})[0].project,denseEntry.project,
  'An oversized rich foundation is not displaced by a simpler scene merely to fill the crossover count');
const engines=simple();
for(let i=1;i<LIMITS.emitters;i++)engines.layers[0].nodes.push(make('extra'+i,'waveform3d',{mode:'sphere'}));
const double=project([make('audio','audioIn'),make('hero','waveform3d',{mode:'sphere'}),
  make('mask','waveform3d',{mode:'sphere'}),make('out','output')]);
double.layers[0].edges=[edge('audio','hero','audio','audio'),edge('audio','mask','audio','audio'),
  edge('mask','hero','shape','mask'),edge('hero','out','shape','image')];
assert.equal(composeTemplates([index('engines',engines),index('double',double)],{recent:['double']}).length,1,
  'A donor dependency cannot exceed the eight-engine project limit');
const shapeOnly=project([make('hero','waveform3d'),make('twist','twist'),make('out','output')]);
shapeOnly.layers[0].edges=[edge('hero','twist'),edge('twist','out','shape','image')];
const imageOnly=project([make('image','attractor'),make('out','output')]);
imageOnly.layers[0].edges=[edge('image','out','image','image')];
assert.equal(composeTemplates([index('shape',shapeOnly),index('image',imageOnly)],{recent:['image']}).length,1,
  'Image motifs cannot be grafted into a shape-only deformer');

for(let seed=1;seed<=30;seed++)for(const c of composeTemplates(dynamic,{seed})){
  assert.deepEqual(validate(c.project),c.project);
  const nodes=c.project.layers.flatMap(g=>g.nodes);
  assert(nodes.length<=LIMITS.nodes);
  assert(c.project.layers.reduce((n,g)=>n+g.edges.length,0)<=LIMITS.edges);
  assert(nodes.filter(n=>isEngine(n.type)).length<=LIMITS.emitters);
  assert(c.project.layers.length<=LIMITS.layers);
  assert(!nodes.some(n=>['fractal','cellular','sine','lissajous','simsand'].includes(n.props.mode)));
  assert(nodes.every(n=>TYPES[n.type]));
}
console.log('Template indexing, dynamic catalog, fidelity, typed crossover, determinism, exclusions and limits passed');

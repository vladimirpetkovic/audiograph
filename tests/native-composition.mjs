import assert from 'node:assert/strict';
import {composeNative,NATIVE_FAMILIES} from '../pro/native-composition.js';
import {describeTemplate,learnTemplates} from '../pro/inspiration.js';
import {validate} from '../pro/graph.js';

assert.deepEqual(composeNative({seed:42}),composeNative({seed:42}));
assert.throws(()=>composeNative({seed:NaN}),/integer seed/);
assert.throws(()=>composeNative({seed:1,family:'unknown'}),/Unknown/);
const history=[],families=new Set(),palettes=new Set(),topologies=new Set();
for(let seed=1;seed<=500;seed++){
  const spec=composeNative({seed,history});
  assert.ok(!history.slice(-2).includes(spec.family));
  history.push(spec.family);families.add(spec.family);palettes.add(spec.colors.join());
  const graph=validate({format:'audiograph-pro',version:1,layers:[spec.graph]}).layers[0];
  assert.ok(!graph.nodes.some(n=>n.type==='shader'||n.type==='templateMorph'));
  const live=new Set(),pending=[spec.ids.o];
  while(pending.length){
    const id=pending.pop();if(live.has(id))continue;live.add(id);
    pending.push(...graph.edges.filter(e=>e.to===id).map(e=>e.from));
  }
  assert.equal(live.size,graph.nodes.length,'Every generated component must contribute to the output');
  topologies.add(JSON.stringify(graph.edges.map(e=>[graph.nodes.find(n=>n.id===e.from).type,
    graph.nodes.find(n=>n.id===e.to).type,e.input])));
  assert.ok(spec.colors.every(c=>/^#[0-9a-f]{6}$/.test(c)));
  assert.ok(graph.nodes.length<=24);
  for(const n of graph.nodes)if(n.type==='cloner')assert.ok(n.props.countX*n.props.countY*n.props.countZ<=50000);
}
assert.equal(families.size,NATIVE_FAMILIES.length);
assert.ok(palettes.size>450);
assert.ok(topologies.size>=25,'Variation must change feature combinations, not just colors or source knobs');
for(const family of NATIVE_FAMILIES)for(let role=0;role<4;role++)
  validate({format:'audiograph-pro',version:1,layers:[composeNative({seed:51,family,role}).graph]});
for(const family of NATIVE_FAMILIES){
  const layers=Array.from({length:4},(_,role)=>{
    const graph=composeNative({seed:51,family,role}).graph;
    const prefix=role+'-';graph.id=prefix+graph.id;
    graph.nodes.forEach(n=>n.id=prefix+n.id);
    graph.edges.forEach(e=>{e.from=prefix+e.from;e.to=prefix+e.to;});
    return graph;
  });
  validate({format:'audiograph-pro',version:1,layers});
}
const cpuHistory=[];
for(let seed=1;seed<=20;seed++){
  const spec=composeNative({seed,webgpu:false,history:cpuHistory});
  assert.ok(['currents','interference'].includes(spec.family));cpuHistory.push(spec.family);
}
const sample=composeNative({seed:8,family:'constellation'});
const record=describeTemplate({id:'user:a',name:'A',source:'user',project:{layers:[sample.graph]}});
assert.ok(record.forms.length&&record.arrangements.includes('network')&&record.connections.includes('waveform3d>cloner'));
const language=learnTemplates(Array.from({length:20},(_,i)=>({...record,id:'user:'+i,forms:['frame'],arrangements:['helix']})));
let learned=0,untrained=0;
for(let seed=1;seed<=200;seed++){
  const trained=composeNative({seed,family:'ribbons',language}),plain=composeNative({seed,family:'ribbons'});
  if(trained.graph.nodes.some(n=>n.type==='waveform3d'&&n.props.mode==='frame'))learned++;
  if(plain.graph.nodes.some(n=>n.type==='waveform3d'&&n.props.mode==='frame'))untrained++;
}
assert.ok(learned>untrained*1.5,{learned,untrained});
console.log('Native composition: seeded originality, connected features, bounded costs, template vocabulary and CPU fallback passed');

import assert from 'node:assert/strict';
import {describeTemplate,learnTemplates} from '../pro/inspiration.js';
import {synthesis,SURFACE_SHADER} from '../pro/synthesis.js';

const project={settings:{environment:{data:'private embedded HDR'}},layers:[{
  nodes:[{id:'a',type:'audioIn'},{id:'r',type:'cloner',props:{countX:8,countY:6,countZ:2}},
    {id:'p',type:'palette',props:{solid:'#123456'}},{id:'o',type:'output'},{id:'unused',type:'shader'}],
  edges:[{from:'a',to:'r'},{from:'r',to:'p'},{from:'p',to:'o'}]}]};
const record=describeTemplate({id:'user:Study',name:'Study',source:'user',project});
assert.deepEqual(record.features,['audioIn','cloner','output','palette']);
assert.equal(record.voices,1);
assert.equal(record.density,Math.log2(97));
assert.ok(!JSON.stringify(record).includes('#123456'));
assert.ok(!JSON.stringify(record).includes('embedded HDR'));
assert.throws(()=>describeTemplate({project:{layers:[{}]}}),/Missing template graph/);
const language=learnTemplates([record]);
assert.equal(language.templates,1);
assert.equal(language.features.cloner,1);
assert.equal(language.density,record.density);
const legacy=describeTemplate({project:{postFx:{pfxBloom:50},layers:[{layout:'knot',look:{_postFx:{pfxTrails:25}}}]}});
assert.ok(legacy.features.includes('bloom')&&legacy.features.includes('trails'));

assert.deepEqual(synthesis(42,65,language),synthesis(42,65,language));
const names=new Set(),palettes=new Set(),recent=[];
let learnedFinishes=0,untrainedFinishes=0;
const references=learnTemplates(Array.from({length:20},(_,i)=>({...record,id:'user:'+i,features:['trails']})));
for(let seed=1;seed<=500;seed++){
  const spec=synthesis(seed,65,language,recent);
  assert.equal(spec.code,SURFACE_SHADER);
  assert.ok(spec.knobs.every(v=>Number.isFinite(v)&&v>=0&&v<=100));
  assert.ok(spec.colors.every(c=>/^#[0-9a-f]{6}$/i.test(c)));
  assert.ok(!recent.slice(-2).includes(spec.name));
  recent.push(spec.name);names.add(spec.name);palettes.add(spec.colors.join());
  if(synthesis(seed,65,references).finish==='trails')learnedFinishes++;
  if(synthesis(seed,65).finish==='trails')untrainedFinishes++;
}
assert.equal(names.size,6);
assert.ok(palettes.size>450);
assert.ok(learnedFinishes>untrainedFinishes*2,{learnedFinishes,untrainedFinishes});
console.log('Template language and original synthesis: passed');

import assert from 'node:assert/strict';
import {REFERENCES,directLayer,measure,assess,slotGraph} from '../pro/taste.js';
import {Generator} from '../pro/pilot.js';
import {plan,clonerRig,usage,resetUsage} from '../pro/curator.js';

assert(REFERENCES.some(r=>r.name==='Doppler'&&r.stroke.thick===7));
assert(!REFERENCES.some(r=>['Globe','HUD'].includes(r.name)));
const l={layout:'spiral',opacity:100,spin:1,params:{_thick:2,_lines:400}};
assert.deepEqual(directLayer(structuredClone(l),{seed:15}),directLayer(structuredClone(l),{seed:15}));
const accent=directLayer(structuredClone(l),{seed:15,role:1});
assert(accent.opacity<50&&accent.spin<l.spin);
resetUsage();
const options={seed:431,energy:72,mode:'spiral',preview:true,preferred:['tunnel']};
const a=plan(options);plan({...options,seed:99});assert.deepEqual(plan(options),a);
assert.deepEqual(usage(),{});
const rig=clonerRig({seed:22,preview:true});clonerRig({seed:5});assert.deepEqual(clonerRig({seed:22,preview:true}),rig);
const gen=new Generator(44),fake={_hslHex:()=> '#2266aa',agAI:{toLayer:s=>({layout:s.layout,params:{_toneStops:s.colors,_thick:2,_height:80,_lines:350,_sensitivity:100,_amplify:1,_speed:1,_postFx:{}},opacity:100})}};
assert.deepEqual(gen.fork(55).stack(fake,'groove',[]),gen.fork(55).stack(fake,'groove',[]));
const phrase=gen.fork(56);phrase.layers='2';
const first=phrase.stack(fake,'groove',[]),next=phrase.stack(fake,'phrase',first.roles.map(r=>r.layer));
assert.equal(next.roles.filter(r=>r.fresh).length,1,'A phrase evolves one role instead of rebuilding the composition');
assert.equal(next.roles[0].fresh,false);
const constrained=gen.fork(57);constrained.excludedLayouts=['spiral'];constrained.vb={primary:'spiral',layouts:['spiral'],shapes:[],kw:{},hit:{}};
assert.notEqual(constrained.spec(fake,'groove',false).layout,'spiral');
const pixels=new Uint8ClampedArray(160*90*4);
for(let i=3;i<pixels.length;i+=4)pixels[i]=255;
const empty=measure(pixels,160,90);assert.equal(assess([empty,empty,empty]).accepted,false);
pixels.fill(255);const white=measure(pixels,160,90);assert.equal(assess([white]).accepted,false);
for(let y=20;y<70;y++)for(let x=35;x<125;x++){const i=(y*160+x)*4;pixels[i]=30;pixels[i+1]=100;pixels[i+2]=180;}
const lit=measure(pixels,160,90,'#ffffff');assert(assess([lit],{background:'#ffffff'}).accepted,'Bright-background compositions remain valid');
pixels.fill(0);
for(let y=0;y<90;y++)for(let x=0;x<160;x++){
  const i=(y*160+x)*4,d=Math.hypot(x-80,y-45);
  if(d<7){pixels[i+1]=255;pixels[i+2]=255;}
  else if(d>21&&d<23)pixels[i+1]=12;
  pixels[i+3]=255;
}
const blob=measure(pixels,160,90),bad=assess([blob,blob,blob]);
assert(bad.reasons.includes('undersized')&&bad.reasons.includes('glowing-blob'),'A neon core and barely visible surrounding ring is not a composition');
assert(assess([blob],{prompt:'small bright orb'}).accepted,'Explicit miniature bright subjects remain possible');
assert(!plan({seed:22,energy:50,mode:'sphere',postFx:{pfxBloom:12},preview:true}).some(p=>p.type==='bloom'),'Existing glow never receives a second automatic bloom pass');
const graph={id:'ap-L0',nodes:[{id:'ap-r0'},{id:'ap-r0-n6'}],edges:[{from:'ap-r0',to:'ap-r0-n6'}]};
assert.equal(slotGraph(graph,3).edges[0].to,'ap-r3-n6');assert.equal(graph.id,'ap-L0');
console.log('Taste unit checks passed');

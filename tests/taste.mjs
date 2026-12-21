import assert from 'node:assert/strict';
import {REFERENCES,directLayer,measure,assess,slotGraph,featureCatalog} from '../pro/taste.js';
import {Generator} from '../pro/pilot.js';
import {plan,clonerRig,usage,resetUsage,recordUsage} from '../pro/curator.js';
import {parse,build,write,BLOCKED_MODES,visualFamily,imageVisualProps,IMAGE_VISUALS,enhance} from '../pro/autopilot.js';
import {node,validate,project,MODES} from '../pro/graph.js';
import {ORIGINAL_PRESETS} from '../pro/templates.js';
import {SCENES} from '../pro/pilot.js';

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
for(const primary of ['circle','concentric','spiral','phyllotaxis','sphere','linear']){
  const trio=gen.fork(57);trio.layers='3';trio.match=100;trio.intentLayouts=[primary];
  trio.vb={primary,layouts:[primary],shapes:[],kw:{},hit:{}};
  const roles=trio.stack(fake,'groove',[]).roles;
  assert.equal(roles.length,3);
  assert.equal(new Set(roles.map(r=>r.layer.layout)).size,3,'Supporting visuals cannot repeat the hero or one another');
  assert(roles.slice(1).every(r=>visualFamily(r.layer.layout)!==visualFamily(primary)&&visualFamily(r.layer.layout)!=='math'),
    'Supporting visuals use compatible different families instead of exhausting the three old fallback choices');
}
const excludedTrio=gen.fork(57);excludedTrio.layers='3';excludedTrio.match=100;excludedTrio.intentLayouts=['circle'];
excludedTrio.vb={primary:'circle',layouts:['circle'],shapes:[],kw:{},hit:{}};
excludedTrio.excludedLayouts=['scatter','phyllotaxis','sphere'];
assert(excludedTrio.stack(fake,'groove',[]).roles.every(r=>!excludedTrio.excludedLayouts.includes(r.layer.layout)),
  'The expanded fallback still honors explicitly excluded supporting visuals');
for(const text of ['fractal tree','cellular automaton','sine waves']){
  assert.throws(()=>build(parse(text)),/excluded from generation/);
}
assert(!MODES.waveform2d.some(([mode])=>mode==='sine'));
assert.throws(()=>node('waveform2d',0,0,{mode:'sine'}),/removed/);
assert(ORIGINAL_PRESETS.every(p=>p.layers.every(l=>l.layout!=='sine')));
assert(SCENES.every(s=>[...s.base,...(s.accent||[])].every(m=>m!=='sine')));
const legacy=project(),retired=legacy.layers[0].nodes.find(n=>n.type==='gpuParticles');
retired.type='waveform2d';retired.props={mode:'sine'};
assert.equal(validate(legacy).layers[0].nodes.find(n=>n.id===retired.id).props.mode,'linear');
assert.equal(retired.props.mode,'sine','Migration does not mutate saved projects');
assert.deepEqual(parse('ocean waves').visuals.map(v=>v.mode),['linear']);
assert.equal(parse('a gold torus with restrained glow').live,undefined,'Restrained must not accidentally activate rain/weather data');
const weather=build(parse('a gold torus driven by weather'),{seed:12,match:100})[0];
assert(weather.nodes.some(n=>n.type==='liveData'));
assert(!weather.edges.some(e=>e.input==='colors'),'Live data cannot replace an explicitly requested palette');
assert.deepEqual(parse('sphere, ocean palette').visuals.map(v=>v.mode),['sphere'],'Palette words do not invent competing visuals');
assert.deepEqual(parse('harmonograph').visuals.map(v=>v.mode),['lissajous'],'A harmonograph does not also request a graph');
for(const [,type] of IMAGE_VISUALS)validate({format:'audiograph-pro',version:21,layers:[{id:'test',name:'Test',visible:true,opacity:1,blend:'source-over',nodes:[node(type,0,0,imageVisualProps(type,''))],edges:[]}]});
validate({format:'audiograph-pro',version:21,layers:build(parse('Lorenz attractor revealed by the waveform'),{seed:4,match:100})});
const glowing=build(parse('sphere with glow'),{seed:3,match:100})[0],hero=glowing.nodes.find(n=>n.type==='waveform3d');
hero.props.look={_postFx:{enabled:true,pfxBloom:20,pfxEdgeGlow:5}};
enhance(glowing,parse('sphere with glow'),{seed:4,curate:{preview:true},typed:false});
assert.equal(hero.props.look._postFx.pfxBloom,0,'A requested bloom node replaces engine glow rather than stacking it');
const history=[],families=new Set();
for(let i=1;i<=60;i++){
  const text=write({seed:i*997,energy:50,recent:history}),mode=parse(text).visuals[0]?.mode;
  assert(mode&&!BLOCKED_MODES.includes(mode),text);
  assert(!history.slice(-3).includes(mode),'Automatic prompts rotate recent subjects');
  history.push(mode);families.add(visualFamily(mode));
}
assert(new Set(history).size>=12&&families.size>=5,'A set spans distinct renderers and visual families');
const solo=gen.fork(59);solo.vb={primary:'attractor',layouts:['attractor'],shapes:[],kw:{},hit:{}};
assert.equal(solo.stack(fake,'groove',[]).roles.length,1,'An automatic mathematical hero is not combined with another function');
const restrained=directLayer({layout:'circle',params:{_height:190,_amplify:1.6,_thick:8,_styleSize:180,_zoom:160},spin:0},{seed:2});
assert(restrained.params._height<=90&&restrained.params._amplify<=1.05&&restrained.params._zoom<=125);
const catalog=featureCatalog('polarPlot');
assert.equal(catalog.nodes[0].parameters.curve.choices[0],'rose');
assert(!catalog.references.some(r=>r.name==='Fractal'));
assert.throws(()=>featureCatalog('not-a-feature'),/Unknown/);
resetUsage();recordUsage(['lens','lens','grade']);
assert.deepEqual(usage(),{lens:2,grade:1});const beforeUsage=usage();
plan({seed:22,preview:true});assert.deepEqual(usage(),beforeUsage,'Auditions read committed feature history without modifying it');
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

// Autopilot: turns a plain-language description into a node graph, and keeps it moving with the music.
// parse(text) reads the description; build(intent,options) makes project layers; Director follows the song's sections.
import {TYPES,MODES,PALETTES,node,spinProps,isEngine} from './graph.js';
import {plan as curatePlan,VOCAB} from './curator.js';

// ---------- small helpers ----------
export function rng(seed=Date.now()){let s=(seed>>>0)||1;return ()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return ((s>>>0)%100000)/100000;};}
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export const BLOCKED_MODES=['fractal','cellular','sine'];
export function assertGeneratable(it){
  if(it.visuals.some(v=>BLOCKED_MODES.includes(v.mode)))throw Error('Fractal, Cellular Automaton and Sine are excluded from generation');
}
export const visualFamily=mode=>SIM_MODES.includes(mode)?'simulation':/^(sphere|tetrahedron|dna|knot|torus|cube|ico|pyramid|frame|cone|cylinder)$/.test(mode)?'solid':
  /^(attractor|epicycles|polarPlot|lissajous|harmonic|rose|spiro)$/.test(mode)?'math':
  /^(linear|oscilloscope|radar|techLines)$/.test(mode)?'signal':/^(graph|scatter|growth|terrain)$/.test(mode)?'field':'radial';
const pick=(r,a)=>a[Math.floor(r()*a.length)%a.length];
const typeOf=mode=>mode==='simcloner'?'cloner':isImageVisual(mode)?mode:Object.keys(MODES).find(t=>MODES[t].some(m=>m[0]===mode));
const label=mode=>{for(const t of Object.keys(MODES))for(const [m,l] of MODES[t])if(m===mode)return l;return isImageVisual(mode)?TYPES[mode].label:mode;};
function hex2hsl(h){const n=parseInt(h.slice(1,7),16),r=(n>>16&255)/255,g=(n>>8&255)/255,b=(n&255)/255,mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2;
  if(mx===mn)return [0,0,l*100];const d=mx-mn,s=l>.5?d/(2-mx-mn):d/(mx+mn);let hh=mx===r?(g-b)/d+(g<b?6:0):mx===g?(b-r)/d+2:(r-g)/d+4;return [hh*60,s*100,l*100];}
export function hsl2hex(h,s,l){h=((h%360)+360)%360;s=clamp(s,0,100)/100;l=clamp(l,0,100)/100;const k=n=>(n+h/30)%12,a=s*Math.min(l,1-l),f=n=>l-a*Math.max(-1,Math.min(k(n)-3,9-k(n),1));
  return '#'+[f(0),f(8),f(4)].map(x=>Math.round(x*255).toString(16).padStart(2,'0')).join('');}
const shade=(h,dl,ds=0)=>{const [H,S,L]=hex2hsl(h);return hsl2hex(H,S+ds,L+dl);};
export function mixHex(a,b,t){const p=x=>[1,3,5].map(i=>parseInt(x.slice(i,i+2),16)),A=p(a),B=p(b);return '#'+A.map((v,i)=>Math.round(v+(B[i]-v)*t).toString(16).padStart(2,'0')).join('');}

// ---------- vocabulary ----------
const COLORS={red:'#e5383b',crimson:'#c1121f',scarlet:'#ff2400',ruby:'#c0134f',orange:'#ff7b00',amber:'#ffb000',gold:'#ffc83d',golden:'#ffc83d',yellow:'#ffe600',
  lime:'#b6ff00',green:'#2ecc71',emerald:'#10b981',mint:'#7dffc4',olive:'#8a9a3b',teal:'#00a6a6',turquoise:'#30d5c8',cyan:'#00f0ff',aqua:'#33fff5',sky:'#7cc7ff',
  blue:'#2f6bff',azure:'#1e90ff',cobalt:'#0047ab',navy:'#0b1f5c',indigo:'#4b2bd1',violet:'#8f3cff',purple:'#9d4edd',magenta:'#ff00e5',fuchsia:'#ff2bd6',
  pink:'#ff5fa2','hot pink':'#ff1f8e',rose:'#ff4d6d',coral:'#ff6f59',peach:'#ffb38a',salmon:'#ff8c7a',lavender:'#b8a1ff',lilac:'#c8a2c8',maroon:'#6a040f',
  burgundy:'#800020',white:'#ffffff',silver:'#c9ced6',grey:'#8d99ae',gray:'#8d99ae',black:'#000000',brown:'#8b5a2b',copper:'#c8733a',bronze:'#cd7f32',
  ivory:'#fff8e7',cream:'#fff1c1',sand:'#e2c290',beige:'#e8d5b0',chartreuse:'#c6ff00',ice:'#d6f4ff',neon:'#39ff14'};
// Named looks: four stops, darkest first.
const THEMES=[
  [/sunset|dusk|golden hour/,'sunset',['#1a0b2e','#c2255c','#ff922b','#ffe066']],
  [/ocean|underwater|deep sea|\bsea\b|marine|aquatic|lagoon/,'ocean',['#001219','#005f73','#0a9396','#94d2bd']],
  [/forest|jungle|nature|woods|leaf|leaves|moss/,'forest',['#081c15','#1b4332','#52b788','#d8f3dc']],
  [/fire|flame|lava|inferno|volcan|magma|burning|blaze/,'fire',['#03071e','#9d0208','#e85d04','#ffba08']],
  [/\bice\b|icy|arctic|frozen|frost|winter|glacier|snow/,'ice',['#03045e','#0077b6','#48cae4','#bdeefa']],
  [/cyberpunk|neon city|blade runner/,'cyberpunk',['#0d0221','#ff00e5','#00f0ff','#f9f871']],
  [/vaporwave|synthwave|retrowave|outrun|\b80s\b|miami/,'synthwave',['#120458','#ff2bd6','#7a04eb','#00e5ff']],
  [/pastel|candy|soft colou?rs|cotton candy/,'pastel',['#2b2d42','#ffafcc','#bde0fe','#fdffb6']],
  [/monochrome|black and white|grayscale|greyscale|\bmono\b|noir/,'mono',['#000000','#444444','#aaaaaa','#ffffff']],
  [/luxury|royal|gold and black|elegant/,'luxury',['#0a0a0a','#3d2c00','#c9a227','#fff3b0']],
  [/space|cosmic|galax|nebula|universe|stars|astral/,'cosmic',['#03001c','#3c096c','#c77dff','#e0f4ff']],
  [/aurora|northern lights/,'aurora',['#020b1a','#0b6e4f','#21d19f','#c792ea']],
  [/desert|dune|sahara/,'desert',['#2b1a0e','#9c6644','#e6b17e','#fff1d6']],
  [/toxic|acid|radioactive|slime/,'toxic',['#0a0f00','#2b9348','#aacc00','#eeff41']],
  [/blood|horror|sinister|evil|demonic/,'blood',['#000000','#3d0000','#950101','#ff0000']],
  [/rainbow|prism|spectral|pride/,'rainbow',['#1a0033','#ff006e','#ffbe0b','#3a86ff']],
  [/matrix|hacker|terminal|code rain/,'matrix',['#000000','#003b00','#00ff41','#d1ffd6']],
  [/tropical|tropic|summer|beach|paradise/,'tropic',['#001b2e','#00b4d8','#ffd166','#ef476f']],
  [/autumn|fall leaves|harvest/,'autumn',['#1b0e04','#9a3412','#ea580c','#facc15']],
  [/spring|bloom(ing)? flowers|cherry blossom|sakura/,'spring',['#1f1d2b','#f9a8d4','#bbf7d0','#fef9c3']],
  [/electric|lightning|plasma/,'electric',['#00010d','#3a0ca3','#4cc9f0','#b8f2ff']],
  [/earth|earthy|natural tones|clay/,'earth',['#1c1917','#78350f','#a3a380','#f5f5dc']]
];
export const IMAGE_VISUALS=[
  [/\b(?:strange attractor|lorenz|aizawa|halvorsen|dadras|rössler|rossler attractor)\b/,'attractor'],
  [/\b(?:fourier(?: epicycles?)?|epicycles?)\b/,'epicycles'],
  [/\b(?:polar plot|polar rose|superformula|limaçon|limacon)\b/,'polarPlot'],
  [/\b(?:cellular automaton|cellular automata|game of life|conway|rule (?:30|90|110))\b/,'cellular'],
  [/\b(?:oscilloscope|phase scope)\b/,'oscilloscope'],
  [/\bradar(?: sweep)?\b/,'radar'],
  [/\btech lines\b/,'techLines']
];
export const isImageVisual=mode=>IMAGE_VISUALS.some(([,id])=>id===mode);
export function imageVisualProps(mode,text){
  const props={hud:/\b(hud|readouts|equations)\b/i.test(text)};
  if(mode==='polarPlot')Object.assign(props,{grid:/\bgrid\b/i.test(text),echoes:2,swell:25,morph:20,spin:4});
  if(mode==='oscilloscope')Object.assign(props,{grid:/\bgrid\b/i.test(text),mode:/\b(phase|xy)\b/i.test(text)?'xy':'yt',gain:3,size:85});
  if(mode==='techLines')Object.assign(props,{labels:0,grid:36,reach:65,turns:12,speed:45,boost:65,minRun:3,line:2.5,flash:0});
  if(mode==='epicycles')Object.assign(props,{size:90,speed:.45,boost:60,jolt:12,wobble:20,circles:24});
  if(mode==='attractor'){
    const system=text.toLowerCase().match(/\b(lorenz|aizawa|thomas|halvorsen|dadras|rössler|rossler)\b/)?.[1];
    Object.assign(props,{count:1200,res:1,trail:45,probes:0,morph:30,vibrate:0,kick:12,boost:45,spinBoost:20,...(system&&{system:system.replace('ö','o')})});
  }
  if(mode==='cellular'){const rule=text.match(/\brule (30|90|110)\b/i)?.[1];if(rule)Object.assign(props,{mode:'rule',rule:+rule});}
  return props;
}
const PARTICLE_MESH=/\b(?:particles?|sparks?|embers?)\b.{0,45}?\b(?:from|on|off|along|across|around)\s+(?:the surface of\s+)?(?:a |an |the )?(torus knot|knot|torus|cube|sphere|icosphere|ico|pyramid|cone|cylinder)\b/i;
export function particleBrief(text){
  const match=text.match(PARTICLE_MESH),mesh=match&&({'torus knot':'knot',icosphere:'ico'}[match[1].toLowerCase()]||match[1].toLowerCase());
  const flat=!mesh&&/\bparticles?\b.{0,45}?\b(?:from|along|off)\s+(?:a |an |the )?(?:2d |flat )?waveform\b/i.test(text);
  const flow=!!mesh&&/\b(?:surface flow|surface only|cling|stick|crawl|flow (?:on|along|across)|stay on)\b/i.test(text);
  const collide=!!mesh&&/\b(?:collid\w*|bounce (?:off|against) (?:the |a )?(?:object|mesh|knot|torus|cube|sphere|icosphere|pyramid|cone|cylinder))\b/i.test(text);
  const release=text.match(/\b(?:releas\w*|launch\w*)\s+(?:on|with|from)\s+([^,.;]+)/i)?.[1]??'';
  const movement=/\b(?:motion|movement)\b/i.test(release),sound=/\b(?:sound|audio|beat|beats|music)\b/i.test(release);
  const floor=/\b(?:no floor|without (?:a |the )?floor|floor off)\b/i.test(text)?false:
    /\b(?:bounce on (?:the |a )?floor|floor on|with (?:a |the )?floor)\b/i.test(text)?true:undefined;
  const floorSize=text.match(/\bfloor size\s+(\d{1,3})\s*%?/i)?.[1];
  const trails=text.match(/\b(?:particle )?trails?\s+(?:at |to )?(\d{1,3})\s*%?/i)?.[1];
  const noTrails=/\b(?:no|without|zero)\s+(?:particle )?trails\b/i.test(text);
  const launch=text.match(/\blaunch speed\s+(?:at |to )?(\d{1,3})\s*%?/i)?.[1];
  const bounce=/\bbounc\w* (?:off|on|against) (?:a |the )?floor\b/i.test(text)&&floor!==false;
  const opts={...(launch!==undefined||flow?{pSpSpeed:flow?0:clamp(+launch,0,400)}:{}),
    ...(trails!==undefined||noTrails?{pSpTrail:noTrails?0:clamp(+trails,0,100)}:{}),...(bounce&&{pSpGravity:35})};
  return {mesh,flat,collide,props:{
    ...(mesh&&{particleSurfaceFlow:flow,particleResponse:movement?(sound?'both':'motion'):'sound'}),
    ...(floor!==undefined||bounce?{particleFloor:bounce||floor}:{}),...(floorSize&&{particleFloorSize:clamp(+floorSize,10,800)}),
    ...(Object.keys(opts).length&&{opts})
  }};
}
const VISUALS=[
  ...IMAGE_VISUALS,
  [/\bfluid|liquid(?! metal)|\bink\b|paint|marbl|\bdye\b|water(?!fall)|watercolou?r|honey|syrup/,'simfluid'],
  [/\bsmoke simulation\b|\bvolumetric smoke\b/,'simsmoke'],
  [/smoke|smoky|\bfog|mist|steam|incense|vapou?r|haze|\bclouds?\b|plume|wisp/,'simfluid'],
  [/firework|embers?|sparks? fountain|stardust|confetti|fountain|particle (field|system|storm)|particles?\b(?! overlay)/,'simparticles'],
  [/flock|boids?|swarm|murmuration|\bbirds?\b|school of fish|\bfish\b|insects|fireflies/,'simparticles'],
  [/\bsand\b|granular|hourglass|\bdust\b|powder/,'simparticles'],
  [/ferro|liquid metal|mercury|magnetic (fluid|liquid)|chrome blob|oil slick|metallic blob/,'simfluid'],
  [/clon(e|er)|\bcubes\b|blocks|voxels?|array of|grid of (cubes|boxes|spheres)|instances/,'simcloner'],
  [/terrain|landscape|mountains?|hills|valley|\bfloor\b|\bground\b/,'terrain'],
  [/sphere|globe|planet|\borbs?\b|\bball\b/,'sphere'],
  [/tetrahedr|pyramid|crystal|prism shape/,'tetrahedron'],
  [/\bdna\b|helix|double helix|genetic/,'dna'],
  [/torus knot|\bknots?\b|tangle/,'knot'],
  [/\bcube\b|\bbox\b/,'cube'],
  [/torus|donut|doughnut/,'torus'],
  [/spiral|galaxy|whirl|vortex|hypnotic swirl/,'spiral'],
  [/phyllotaxis|sunflower|seeds?|flower|petals?|mandala|floral|dahlia|lotus/,'phyllotaxis'],
  [/concentric|ripples|rings|target|tunnel|portal|wormhole/,'concentric'],
  [/fractal|tree|branch(es|ing)?/,'fractal'],
  [/growth|vines?|coral|organic|roots?|tendrils?|mycel/,'growth'],
  [/sacred|metatron|flower of life|seed of life|geometry/,'sacred'],
  [/\bgraph\b|network|neural|synapse|connections|web\b|constellations?|nodes/,'graph'],
  [/lissajous|harmonograph|figure.?eight/,'lissajous'],
  [/loops?|orbits?|spirograph/,'spiral'],
  [/scatter|starfield|\bstars\b|\bdots\b|points|bokeh|snowflakes|\brain\b/,'scatter'],
  [/\bsine\b/,'sine'],
  [/waveforms?|\bwaves?\b|oscillat|\bsea\b|ocean|river|tides?/,'linear'],
  [/\bcircle|\bring\b|\bround\b|halo|circular|\bsun\b|eclipse/,'circle'],
  [/\bbars\b|equali[sz]er|spectrum|meters?|audio bars|linear|straight lines?|scan ?lines? of sound/,'linear']
];
// Prefer a simulation when one of these words describes the main visual.
const SIM_MODES=['simparticles','simfluid','simsmoke','simcloner'];
const MOOD=[
  [/calm|chill|ambient|gentle|soft|serene|peaceful|dreamy|meditat|lazy|relax|zen|floating|tranquil|quiet|lullaby|sleepy|smooth/,25,.6],
  [/groov|funky|bouncy|playful|happy|upbeat|dance/,60,1.05],
  [/intense|aggressive|energetic|\bhard\b|heavy bass|\brave\b|techno|frantic|wild|chaotic|explosive|hyper|crazy|insane|epic|massive|banger|drum ?(and|n|&) ?bass|dnb|dubstep|heavy metal|\bpunk|violent/,88,1.4]
];
const TEMPO=[[/\bslow(ly)?\b|languid|lazy|glacial/,.55],[/\bfast\b|quick|rapid|speedy|hectic|racing/,1.5]];
const DEFORM=[
  ['twist',/twist(ed|ing|y)?/,{amount:45}],['bulge',/bulg|inflat|swell|fisheye|bubbl/,{amount:45}],['wave',/wavy|wobbl|undulat|ripply|wiggl|\bsway/,{amount:40,speed:5}],
  ['shear',/shear|slant|skew|italic|lean/,{amount:30}],['depth',/\bdepth\b|deep 3d|extrud/,{amount:80}],['ripple',/rippl(e|ing)|shockwave/,{amount:40}],
  ['jitter',/jitter|shaky|shaking|nervous|vibrat|trembl|buzz/,{amount:35}],['disorder',/messy|disorder|scattered|broken up|fragmented|scrambl/,{amount:45}],
  ['turbulence',/turbulen|storm(y)?|tempest|rough/,{amount:55,scale:60,smoke:40}],['flowField',/flowing|\bflow\b|drift(ing)?|perlin|curl noise|meander/,{perlin:45,curl:25,scale:30,speed:20}]
];
const FORCES=[
  ['gravity',/falling|\brain(ing)?\b|dripping|drip|cascad|waterfall|heavy|sinking/,{gravity:45,sand:100,buoyancy:60}],
  ['gravity',/rising|floating up|ascend|buoyant|upward|lift(ing)? off|levitat/,{gravity:-30,sand:40,buoyancy:180}],
  ['swirl',/swirl|vortex|whirlpool|tornado|twister|cyclone|spinning|maelstrom/,{swirl:65,fluidSwirl:60,spin:40,fluidSpin:40,smokeSpin:40}],
  ['wind',/wind|breeze|blowing|gust|windy/,{smoke:55,sand:45}],
  ['attract',/attract|magnet|pulled in|black hole|implod|gravitational|converg/,{pull:65}],
  ['attract',/repel|explod|explosion|burst(ing)? out|push(ed)? away|diverg|supernova/,{pull:-65}],
  ['drag',/viscous|honey|syrup|thick liquid|slow motion|molasses|gooey/,{drag:100,viscosity:70,friction:60}],
  ['vorticity',/curly|curls|eddies|eddy|turbulent|chaotic swirl/,{fluid:85,smoke:85}],
];
const LINE_SHAPES=[[/dotted|dots? line|polka/,'dotted'],[/dashed|dashes/,'dashed'],[/\bpins?\b|needles?/,'pins'],[/tapered|brush|calligraph|ink stroke/,'tapered'],
  [/rounded|soft lines|pill/,'rounded'],[/\bcaps\b/,'caps'],[/cross(es)?\b|plus signs/,'cross'],[/numbers|digits|numeric/,'numbers'],[/symbols|glyphs|runes|ascii/,'symbols'],
  [/\bwords\b|letters|typograph|text art/,'words'],[/matrix rain|code rain|cascade|falling code/,'cascade']];
const SYM=[[/kaleido|mandala|six.?fold|hexagonal|snowflake/,'r6'],[/eight.?fold|octagon|8.?fold/,'r8'],[/four.?fold|4.?fold|quad|cross symmetry/,'r4'],
  [/three.?fold|triangular|trinity|3.?fold/,'r3'],[/mirror(ed)?|symmetr|reflected|rorschach|butterfly/,'x']];
const EXAMPLES=['slow dreamy blue and gold ink fluid with soft glow','intense red fluid, swirling, sparks on the beat, glitchy','cyberpunk neon spiral, kaleidoscope, thin lines, fast spin',
  'calm ocean waves with long trails and film grain','sunset sphere over a starfield, pulsing with the bass','pink particle swarm rising, dreamy blur, 90 bpm',
  'black and white sacred geometry, mirrored, high contrast','toxic green liquid metal pulled into a black hole',
  'blue Lorenz attractor with soft motion blur','gold particles flow across the surface of a torus','green oscilloscope with flowing fracture'];
export {EXAMPLES};

// ---------- prompt writer ----------
// Writes a new description in words parse() understands, matched to the energy of the music (0–100).
// `keep` (0–1) reuses the subject of the previous prompt so a song's looks feel related.
const W_MOOD=[['slow dreamy','calm','gentle floating','serene','soft ambient'],['groovy','playful','bouncy','upbeat','funky'],['intense','explosive','wild','energetic','chaotic']];
const W_SUBJECT=[['ink fluid','fireflies','liquid metal','sand','mandala','sacred geometry','waves','starfield','rings','sphere','dna helix','crystal','sand dunes','landscape','vines','Fourier epicycles','tech lines','cloner cubes','polar rose'],
  ['particles','fluid','spiral','rings','flower','neural network','terrain','knot','torus','birds','vines','circle','pyramid','icosphere','harmonograph','sand','cloner cubes','Lorenz attractor','Fourier epicycles','polar rose','oscilloscope','radar','tech lines'],
  ['particles','fluid','spiral','liquid metal','spectrum bars','tunnel','sphere','cube','knot','fireworks','swarm','sacred geometry','pyramid','portal frame','crystal','oscilloscope','tech lines','neural network','cloner cubes']];
// Every colour word resolves to a palette in both readers (this parser and the original's agAI), and none is colourless.
const W_COLOR=['sunset','ocean','aurora','cyberpunk','synthwave','vaporwave','ice','fire','lava','toxic','acid','cosmic','nebula','galaxy','luxury','pastel','candy','forest','desert','neon',
  'blue and gold','pink and teal','violet and lime','red and black','orange and cyan','magenta and ice','emerald and gold','purple and orange','crimson and gold','indigo and peach'];
const W_EXTRA=[['with soft glow','with long trails','drifting','rising','mirrored','slowly rotating','pulsing with the bass','with film grain','blur','breathing slowly','slowly shifting colours','inside a circle','masked by text "DREAM"','liquid glass','rippling','flowing','soft focus','curly eddies'],
  ['swirling','with trails','through a warp tunnel','pulsing with the bass','kaleidoscope','wavy','rotating','sparks on the beat','glow','wobbling','zooming on bass','revealed by the waveform','follows the clock','cut into a puzzle','rippling','flowing','liquid glass','twisted','mondrian cuts','rising'],
  ['swirling','glitchy','warp speed light streaks','sparks on the beat','kaleidoscope','shockwave','fast spin','pulsing with the bass','shattered','strong glow','turbulent','strobing on the beat','glitches on the drop','random jumps','tunnel on bass','masked by text "RAVE"','melting with the bass','cut up on the beat','fractured','mosaic','curly eddies','pulled into a black hole']];
export function write({energy=50,seed=Date.now(),prev='',keep=0,recent=[]}={}){
  const r=rng(seed),band=energy<40?0:energy<70?1:2;
  const old=W_SUBJECT.flat().find(w=>new RegExp('\\b'+w+'\\b').test(prev));
  const modeOf=word=>parse(word).visuals[0]?.mode,oldMode=old&&modeOf(old);
  const fresh=W_SUBJECT[band].filter(word=>!recent.slice(-8).includes(modeOf(word)));
  const families=recent.slice(-3).map(visualFamily),diverse=fresh.filter(word=>!families.includes(visualFamily(modeOf(word))));
  const subject=old&&!recent.slice(-3).includes(oldMode)&&r()<keep?old:pick(r,diverse.length?diverse:fresh.length?fresh:W_SUBJECT[band]);
  const mode=modeOf(subject),pool=W_EXTRA[band].filter(x=>!/strong glow|random jumps|strob|fast spin|shockwave|warp|kaleidoscope|melting|masked by text/.test(x)&&
    !(isImageVisual(mode)&&/masked|revealed|inside a circle|liquid glass|blur|soft focus/.test(x))&&
    !(visualFamily(mode)==='solid'&&/liquid glass|blur|soft focus|tunnel/.test(x)));
  const extras=[];while(extras.length<2&&pool.length){const i=Math.floor(r()*pool.length);extras.push(pool.splice(i,1)[0]);if(r()<.6)break;}
  return `${pick(r,W_MOOD[band])} ${subject}, ${pick(r,W_COLOR)} palette, ${extras.join(', ')}`;
}

// ---------- parse ----------
export function parse(text){
  const raw=String(text||'').slice(0,600);let t=' '+raw.toLowerCase().replace(/[“”]/g,'"')+' ';
  const read=[];const add=(kind,text)=>{if(!read.some(r=>r.kind===kind&&r.text===text))read.push({kind,text});};
  const it={raw,visuals:[],colors:null,theme:null,energy:null,tempo:1,bpm:0,dark:false,bright:false,symmetry:null,lineShape:null,spin:null,thick:null,density:null,scale:null,
    tilt:null,outline:false,deformers:[],forces:[],fx:{},react:[],intensity:null,text:null,sparkles:false,background:null,data:[],drivers:[],mask:null,no:new Set(),layers:null};
  // Quoted words become a Text input.
  const q=raw.match(/["“']([^"”']{1,60})["”']/);if(q){it.text=q[1];t=t.replace(q[0].toLowerCase().replace(/[“”]/g,'"'),' ');}
  // Negations: "no glow", "without trails", "not spinning".
  t=t.replace(/\b(no|without|not|zero|never|minus|less)\s+(?:any\s+|the\s+)?([a-z-]+)/g,(m,_n,w)=>{it.no.add(w);add('Off','no '+w);return ' ';});
  const has=re=>re.test(t),neg=re=>[...it.no].some(w=>re.test(' '+w+' '));
  const maskText=has(/mask(?:ed)? (?:by|with) (?:the )?(?:text|words|letters)|through (?:the )?(?:words|letters|text)/),maskCircle=has(/inside (?:a |the )?circle|through (?:a |the )?(?:circle|shape)|circular mask/),maskWave=has(/(?:masked|revealed) by (?:the |a )?waveform|waveform mask/);
  if(maskText||maskCircle||maskWave){it.mask={kind:maskText?'text':maskCircle?'circle':'waveform',text:q?.[1]||'SOUND'};if(maskText)it.text=null;add('Mask',maskText?`through “${it.mask.text}”`:maskCircle?'inside a circle':'revealed by the waveform');
    t=t.replace(/(?:mask(?:ed)? (?:by|with)|through) (?:the |a )?(?:text|words|letters|circle|shape)|inside (?:a |the )?circle|circular mask|(?:masked|revealed) by (?:the |a )?waveform|waveform mask/g,' ');}
  if(it.text)add('Visual',`Text “${it.text}”`);
  // Visuals in the order they are mentioned, per clause so colours can follow them.
  const clauses=t.split(/,|;|\band\b|\bwith\b|\bover\b|\bon top of\b|\bplus\b|\bbehind\b|\bunder\b|\binside\b|\baround\b/);
  const found=[];
  for(const c of clauses){
    if(/\bpalette\b/.test(c))continue;
    const hits=[];for(const [re,mode] of VISUALS){const m=c.match(re);if(m)hits.push([m.index,mode]);}
    hits.sort((a,b)=>a[0]-b[0]);
    // One visual per clause unless two are clearly named.
    let modes=[...new Set(hits.map(h=>h[1]))];
    if(modes.includes('concentric'))modes=modes.filter(m=>m!=='circle');
    const selected=modes.slice(0,2);
    const cols=colorWords(c);
    for(const mode of selected)if(!found.some(f=>f.mode===mode))found.push({mode,colors:selected.length===1&&cols.length?cols:null});
  }
  // A force word ("swirl", "vortex") is not a separate visual when a simulation is already named.
  let vis=found;if(vis.some(v=>SIM_MODES.includes(v.mode)))vis=vis.filter(v=>!(v.mode==='spiral'&&/swirl|vortex|whirl/.test(t)&&!/spiral|galaxy/.test(t)));
  if(vis.some(v=>v.mode==='scatter')&&vis.length>1&&/\bstars\b|starfield/.test(t))vis=[...vis.filter(v=>v.mode!=='scatter'),vis.find(v=>v.mode==='scatter')];
  const particles=particleBrief(raw),modern=vis.find(v=>isImageVisual(v.mode));
  if(particles.mesh||particles.flat){
    const emitter=vis.find(v=>v.mode==='simparticles')||{mode:'simparticles',colors:null};
    vis=[emitter,...vis.filter(v=>!['simparticles',particles.mesh,particles.flat?'linear':null].includes(v.mode))];
    add('Emission',particles.mesh?`${particles.mesh} surface`:'flat waveform');
  }else if(modern)vis=[modern,...vis.filter(v=>v!==modern)];
  if(vis.some(v=>v.mode==='simparticles')&&/\bfloor\b/.test(t)&&!/\b(?:terrain|landscape|mountains?|hills|valley|ground)\b/.test(t))
    vis=vis.filter(v=>v.mode!=='terrain');
  if(has(/\b(?:volumetric smoke|smoke simulation)\b/))vis=vis.filter(v=>v.mode!=='simfluid'||!vis.some(f=>f.mode==='simsmoke'));
  // Only one of each simulation; at most three visuals.
  // Colours named inside a clause belong to that visual only when there are several visuals.
  if(vis.length<2)vis=vis.map(v=>({...v,colors:null}));
  it.visuals=vis.slice(0,3).map(v=>({...v,type:typeOf(v.mode)})).filter(v=>v.type||BLOCKED_MODES.includes(v.mode));
  for(const v of it.visuals)add('Visual',label(v.mode)+(v.colors?` (${v.colors.join(' + ')})`:''));
  const n=t.match(/\b(one|two|three|1|2|3) layers?\b/);if(n)it.layers={one:1,two:2,three:3}[n[1]]||+n[1];
  // Colours: a theme, named colours, hex codes.
  for(const [re,name,stops] of THEMES)if(has(re)){it.theme=name;it.colors=stops.slice();add('Colour',name+' palette');break;}
  for(const name of Object.keys(PALETTES))if(new RegExp('\\b'+name.toLowerCase()+'\\b').test(t)&&!it.theme){it.theme=name;it.colors=PALETTES[name].slice(0,4);add('Colour',name+' palette');}
  const words=colorWords(t);
  if(words.length&&(!it.theme||words.length>1)&&!(it.visuals.length>1&&it.visuals.every(v=>v.colors))){it.colors=rampFrom(words.map(w=>COLORS[w]||w));add('Colour',words.join(' + '));}
  const bg=t.match(/\bon (?:a |an )?(black|white|dark|light|navy|deep blue|purple|red)\b(?: background)?/);if(bg){it.background={black:'#000000',white:'#f4f4f4',dark:'#06060a',light:'#e8e8ee',navy:'#0b1f5c','deep blue':'#03045e',purple:'#1a0033',red:'#3d0000'}[bg[1]];add('Colour','on '+bg[1]);}
  // Mood, energy and tempo.
  for(const [re,e,tempo] of MOOD)if(has(re)){it.energy=e;it.tempo=tempo;add('Mood',e<40?'calm':e>70?'intense':'groovy');break;}
  for(const [re,tm] of TEMPO)if(has(re)){it.tempo=tm;add('Motion',tm<1?'slow':'fast');break;}
  const bpm=t.match(/(\d{2,3})\s*bpm/);if(bpm){it.bpm=clamp(+bpm[1],40,220);it.tempo=clamp(it.bpm/120,.45,1.7);if(it.energy===null)it.energy=clamp(Math.round(it.bpm/1.6),20,95);add('Motion',it.bpm+' bpm');}
  if(has(/\bdark|moody|night|gloom|shadow|ominous|brooding|eerie/)){it.dark=true;add('Mood','dark');}
  if(has(/\bbright|vivid|vibrant|colou?rful|joyful|sunny|cheerful|saturated/)){it.bright=true;add('Mood','bright');}
  // Style.
  if(has(/\bthin|fine|delicate|hairline|wire(frame)?|subtle lines|skinny/)){it.thick=.6;add('Style','thin lines');}
  else if(has(/\bthick|bold|chunky|\bfat\b|heavy lines|wide lines/)){it.thick=6;add('Style','thick lines');}
  if(has(/\bsparse|minimal|minimalist|\bfew\b|simple|clean|empty/)){it.density=150;add('Style','sparse');}
  else if(has(/\bdense|busy|lots of|\bmany\b|packed|detailed|intricate|complex|crowded/)){it.density=650;add('Style','dense');}
  if(has(/\btiny|\bsmall|little|miniature/)){it.scale=70;add('Style','small');}
  else if(has(/\bhuge|giant|massive|enormous|fill(s|ing)? the screen|full ?screen|\bbig\b|large/)){it.scale=190;add('Style','big');}
  for(const [re,s] of LINE_SHAPES)if(has(re)&&!neg(re)){it.lineShape=s;add('Style',s+' lines');break;}
  if(has(/outlined?|neon tubes?|double lines?|echo(ed)? lines|contour/)&&!neg(/outline/)){it.outline=true;add('Style','outline');}
  for(const [re,s] of SYM)if(has(re)&&!neg(/symmetr|mirror|kaleido/)){it.symmetry=s;add('Style',s==='x'?'mirrored':s.slice(1)+'-fold symmetry');break;}
  if(has(/perspective|tilted|from above|isometric|bird'?s.?eye|3d view/)){it.tilt=25;add('Style','tilted');}
  // Motion.
  if(neg(/spin|rotat|turn|mov/)||has(/\bstill\b|static|frozen|motionless/)){it.spin=0;add('Motion','still');}
  else if(has(/spin|rotat|turning|revolv|orbiting|whirling|twirl/)){const r=has(/counter|anti.?clock|reverse|backwards/)?-1:1;it.spin=r*(has(/fast spin|spinning fast|rapid/)?2.6:has(/slow(ly)? spin|gentle spin|slowly rotat/)?.4:1.1);add('Motion',(r<0?'reverse ':'')+'spin');}
  if(has(/pulsing|pulses|\bpulse|throb|breath(ing|es)?|heartbeat|pumping/))it.react.push('pulse');
  // Shape deformers and simulation forces.
  for(const [type,re,props] of DEFORM)if(has(re)&&!neg(re)&&!it.deformers.some(d=>d.type===type)){it.deformers.push({type,props});add('Deform',TYPES[type].label);}
  for(const [type,re,props] of FORCES)if(has(re)&&!neg(re)&&!it.forces.some(f=>f.type===type)){it.forces.push({type,props});add('Force',TYPES[type].label+(type==='gravity'&&props.gravity<0?' (up)':type==='attract'&&props.pull<0?' (repel)':''));}
  // Post FX.
  const fx=(k,re,v,name)=>{if(has(re)&&!neg(re)){it.fx[k]=v;add('FX',name);}};
  fx('bloom',/glow|bloom|luminous|neon|radiant|shin(y|ing)|lumin|light ?show|gleam|halo light/,{bloom:60},'glow');
  if(!it.visuals.some(v=>v.mode==='simparticles'))
    fx('trails',/trails?\b|streak|long exposure|ghost(ing|ly)?|after.?image|persistence/,{trails:72},'trails');
  fx('motionBlur',/motion blur|frame shutter|smear/,{mode:has(/smear/)?'smear':'shutter',amount:24,samples:5,sound:35},'motion blur');
  fx('feedback',/infinite|feedback|droste|endless zoom|tunnel effect|hypnotic|recursive/,{decay:.88,zoom:1.04,rotate:1.5},'feedback tunnel');
  fx('blur',/soft focus|blurr?y|out of focus|hazy|defocus|dreamy blur/,{x:18,y:0},'soft blur');
  fx('kaleido',/kaleidoscop/,{kaleido:70},'kaleidoscope');
  fx('fracture',/shatter|fracture|broken glass|broken mirror|mosaic|shards/,{mode:has(/\bshatter/)?'shatter':'flow'},'fracture');
  fx('glitch',/glitch|digital breakup|datamosh/,{amount:38,react:'always'},'digital glitch');
  fx('strobe',/strob|flash(es|ing)?/,{amount:35,safe:true},'beat strobe (safe)');
  fx('melt',/melt|dripping wax/,{amount:35,speed:25,length:40},'melt');
  fx('warpTunnel',/warp (tunnel|speed|drive)|light ?speed|hyperspace|hyperdrive|wormhole|light streaks|star ?gate|tunnel blur/,{amount:55,curve:30,speed:30,trails:50,sound:55},'warp tunnel');
  if(!it.fx.warpTunnel)fx('tunnel',/\btunnel\b|zoom(ing)?/,{speed:18,bass:35,kick:20},'zoom tunnel');
  fx('shader',/\bshader\b/,{k1:18},'shader wobble');
  fx('blend',/double exposure|blend(?:ed|ing)? images|layered echoes/,{mix:.28},'blended echo');
  fx('merge',/merge(?:d)? images|stacked echoes/,{b:.3},'merged echo');
  fx('imageTransform',/pan(?:ning)? across|image transform/,{x:0},'image pan');
  {const m=t.match(/golden ratio|mondrian|triangles|\bgrid\b|columns|\brows\b/);fx('cutter',/cut (?:up|into)|puzzle|collage|mondrian|sliced|golden ratio cuts?/,{pattern:m?{'golden ratio':'golden',grid:'grid',columns:'columns',rows:'rows'}[m[0]]||m[0]:'golden',pieces:7,shuffle:35,scale:20,move:14},'cutter');}
  fx('liquidGlass',/liquid glass|glass blobs?|metaballs?|blobs? of glass|refract|water drops?|droplets?|lava lamp/,{},'liquid glass');
  const lens={};if(has(/chromatic|rgb split|aberration|prismatic|glitch/))lens.chroma=60;if(has(/vignette|cinematic|\bfilm\b|movie/))lens.vignette=65;
  if(has(/grain|grainy|\bfilm\b|analog|vintage|retro|vhs|lo.?fi|old tv/))lens.grain=55;if(has(/scanlines?|\bcrt\b|vhs|arcade|old tv|retro tv/))lens.scanlines=55;
  if(Object.keys(lens).length&&!neg(/lens|grain|film|vignette/)){it.fx.lens=lens;add('FX',Object.keys(lens).join(' + '));}
  const grade={};if(has(/desaturat|washed out|muted|faded|pale/))grade.saturation=-45;else if(it.bright)grade.saturation=60;
  if(has(/high contrast|harsh|stark|crisp|punchy/))grade.contrast=55;if(has(/inverted|negative|invert/))grade.invert=100;
  if(Object.keys(grade).length){it.fx.grade=grade;add('FX','colour grade');}
  if(has(/rainbow|shifting colou?rs|colou?r.?cycl|psychedel|trippy|iridescen|holograph|chameleon|lsd/)&&!neg(/colou?r/)){it.fx.hue={hue:0,cycle:35};add('Colour','colour cycle');}
  if(has(/sparks|sparkl|glitter|twinkl|confetti|fairy dust/)&&!it.visuals.some(v=>v.mode==='simparticles')){it.sparkles=true;add('Visual','sparkles');}
  // Sound reactions.
  if(has(/very reactive|super reactive|ultra reactive|really reactive|responsive|reacts? hard|punchy|hits hard|slam/)){it.intensity=170;add('Sound','very reactive');}
  else if(has(/subtle|barely|gentle reaction|light reaction|lightly/)){it.intensity=55;add('Sound','subtle');}
  if(has(/(on|with|to) the (beat|kick|drums?)|beat.?(driven|synced|reactive)|strob|flash(es|ing)?/))it.react.push('beat');
  if(has(/(on|with|to) the bass|bass.?(driven|heavy|reactive)|sub.?bass|low end|808/))it.react.push('bass');
  if(has(/hi.?hats?|treble|highs|cymbals|shimmer/))it.react.push('high');
  if(has(/mid.?range|\bmids\b/))it.react.push('mids');
  for(const r of new Set(it.react)){add('Sound',{pulse:'pulses',beat:'hits on the beat',bass:'follows the bass',high:'shimmers on highs',mids:'moves with the mids'}[r]);if(r!=='pulse'||!has(/breath|puls(?:ing|es?) slowly|slow(?:ly)? puls/))add('Driver',{pulse:'smoothed bass → size',beat:'beat → glow',bass:'smoothed bass → size',high:'highs → hue',mids:'mids → force speed'}[r]);}
  it.react=[...new Set(it.react)];
  const driver=(kind,re,name)=>{if(has(re)){it.drivers.push({kind});add('Driver',name);}};
  driver('breath',/breath(?:ing|es)?|puls(?:ing|es?) slowly|slow(?:ly)? puls(?:ing|es?)/,'slow sine → size');
  driver('wobble',/wobbl|sway(?:ing)?|undulat|wiggl/,'LFO → deformation');
  driver('strobe',/strob|flash(es|ing)?/,'beat → strobe + glow');
  driver('glitch',/glitch|digital breakup|datamosh/,has(/highs|treble|hi.?hats?/)?'highs → glitch':'beat → glitch');
  driver('zoom',/zoom|\btunnel\b/,has(/bass/)?'bass → tunnel speed':'smoothed bass → zoom');
  driver('colour',/shifting colou?rs|colou?r.?cycl|iridescen|chameleon/,'slow LFO → hue');
  driver('random',/random jumps?|chaotic|randomi[sz]ed motion/,'beat → random → motion');
  driver('clock',/follows? (?:the )?time|\bclock\b|time.?driven/,'clock → rotation');
  driver('melt',/melt(?:ing)? (?:with|on|to) (?:the )?bass/,'bass → melt');
  driver('force',/surging forces|pushing with (?:the )?sound|gusting/,'mids → force speed');
  driver('pan',/pan(?:ning)? across|image transform/,'slow LFO → image pan');
  // Other inputs.
  if(has(/\bcpu|computer load|my (computer|machine)|processor/)){it.data.push('computer');add('Input','computer activity');add('Driver','computer activity → deformation');}
  if(has(/mouse|cursor|pointer|follows? me/)){it.data.push('pointer');add('Input','mouse');add('Driver','pointer → rotation / position');}
  const LIVE=[['iss',/\biss\b|space station|\borbit\b/,'the ISS'],['space',/space weather|solar wind|\baurora\b|geomagnetic|sun ?storm/,'space weather'],['ocean',/\b(?:ocean|sea|swell|tide|surf)\b/,'the ocean'],
    ['weather',/\b(?:weather|wind|rain|storm|temperature)\b/,'the weather'],['quakes',/earthquake|\bquake\b|seismic|tectonic/,'earthquakes'],['wiki',/wikipedia|wiki edits|\bedits\b/,'Wikipedia edits']];
  for(const [src,re,label] of LIVE)if(has(re)&&!it.live){it.live=src;add('Input','live data: '+label);add('Driver',label+' → colour + motion');}
  if(has(/webcam|camera|my face|see me|mirror me/)&&!it.visuals.length){it.visuals.push({mode:'simparticles',type:'gpuParticles',camera:true,colors:null});add('Visual','Camera');}
  if(has(/\bcpu|computer load|processor/)&&has(/\bdata\b/)){/* already handled */}
  it.read=read;return it;
}
function colorWords(t){
  const out=[];const re=/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|hot pink|[a-z]+/g;let m;
  while((m=re.exec(t))){let w=m[0];if(w.startsWith('#')){if(w.length===4)w='#'+[...w.slice(1)].map(c=>c+c).join('');out.push(w);continue;}
    if(COLORS[w]&&!(w==='neon'&&/neon (\w+)/.test(t))&&!(w==='sand'&&/\bsand\b/.test(t)&&!/sand colou?r/.test(t))&&!(w==='ice'&&/\bice\b/.test(t))&&!(w==='gold'&&/gold and black/.test(t)&&false))out.push(w);}
  return [...new Set(out)].filter(w=>w!=='black'||out.length===1||/black (and|&)/.test(t)).slice(0,4);
}
// A tone ramp from named colours: darkest stop first.
export function rampFrom(cs){
  cs=cs.filter(Boolean);if(!cs.length)return null;
  const byL=[...cs].sort((a,b)=>hex2hsl(a)[2]-hex2hsl(b)[2]);
  // One colour: the hue travels a little along the ramp (deeper and cooler/warmer below, a coloured highlight above).
  if(cs.length===1){const [H,S,L]=hex2hsl(cs[0]);if(S<12)return ['#000000',shade(cs[0],-28),cs[0],shade(cs[0],25)];return [hsl2hex(H-24,Math.max(S,70),7),hsl2hex(H-10,Math.max(S,65),Math.max(18,L-24)),cs[0],hsl2hex(H+16,Math.max(S,70),Math.min(76,L+18))];}
  if(cs.length===2)return [shade(byL[0],-35),byL[0],byL[1],shade(byL[1],18)];
  if(cs.length===3)return [shade(byL[0],-38),...byL];
  return byL.slice(0,4);
}
function moodPalette(r,energy,dark){
  // No colours named: a harmonious ramp from a random hue (warmer and more saturated when intense).
  const h=r()*360,sat=energy>70?85:energy<35?55:70,spread=energy>70?120:60;
  return [hsl2hex(h-20,sat,dark?4:10),hsl2hex(h,sat,dark?30:42),hsl2hex(h+spread*.5,sat+5,dark?50:60),hsl2hex(h+spread,sat+10,dark?70:82)];
}
export function describe(it){return it.read;}
// A fresh palette for a live colour change. Named colours stay recognisable (small hue/brightness drift);
// otherwise a new mood ramp for the section's energy.
export function paletteFor(it,{seed=Date.now(),energy=50,index=0}={}){
  const r=rng(seed+index*7919);
  if(!it.colors)return moodPalette(r,energy,it.dark);
  const drift=(r()-.5)*(it.theme?80:30),lift=energy>70?12:energy<35?-12:0;
  let c=it.colors.map((h,k)=>{const [H,S,L]=hex2hsl(h);return hsl2hex(H+drift,S+(energy>70?10:energy<35?-10:0),L+(k?lift:0));});
  const t=c.slice(1),n=index+1+Math.floor(r()*2);for(let k=0;k<n;k++)t.push(t.shift());c=[c[0],...t];
  return c;
}

// ---------- build ----------
// Default looks per visual so every description starts from something that reads well.
const LOOK={
  circle:{height:110,thick:2},concentric:{thick:1.6,height:90},spiral:{thick:1.4},phyllotaxis:{thick:2.4,height:120},fractal:{thick:1.2},growth:{thick:1.4},
  sacred:{thick:1.2},graph:{thick:1},lissajous:{thick:1.6},scatter:{thick:2.5},linear:{thick:2,height:110},
  terrain:{tilt:28,thick:1},sphere:{thick:1.2},tetrahedron:{thick:1.4},dna:{thick:1.6},knot:{thick:1.4},cube:{thick:1.4},torus:{thick:1.2}
};
export function build(it,{seed=Date.now(),energy:forced=null,match=85}={}){
  assertGeneratable(it);
  const r=rng(seed),E=forced??it.energy??(40+r()*30),explore=1-match/100;
  let visuals=it.visuals.slice();
  if(!visuals.length&&!it.text){
    const calm=['phyllotaxis','spiral','sphere','growth','concentric','simfluid','sacred','terrain','attractor','polarPlot'],hot=['simparticles','circle','concentric','simfluid','spiral','dna','tetrahedron','scatter','sacred','oscilloscope','techLines','simcloner'];
    const m=pick(r,E>60?hot:calm);visuals=[{mode:m,type:typeOf(m),colors:null}];
    if(explore>.3&&r()<explore*.6){const m2=pick(r,E>60?hot:calm);if(m2!==m&&!(SIM_MODES.includes(m)&&SIM_MODES.includes(m2)))visuals.push({mode:m2,type:typeOf(m2),colors:null});}
  }
  if(it.text)visuals.unshift({mode:'text',type:'text',colors:null});
  // Like Ripples: a lone particle field gets a fine line accent to hold the shape.
  const particles=particleBrief(it.raw);
  if(!it.layers&&visuals.length===1&&visuals[0].mode==='simparticles'&&!visuals[0].camera&&!particles.mesh&&!particles.flat&&r()<.6){const m=pick(r,['phyllotaxis','circle']);visuals.push({mode:m,type:typeOf(m),colors:null});}
  const want=clamp(it.layers||visuals.length,1,3);visuals=visuals.slice(0,want);
  while(visuals.length<want){const m=pick(r,['phyllotaxis','concentric','spiral','circle']);if(!visuals.some(v=>v.mode===m))visuals.push({mode:m,type:typeOf(m),colors:null});}
  const base=it.colors||moodPalette(r,E,it.dark);
  const layers=visuals.map((v,i)=>layerFor(it,v,i,{r,E,base,explore,count:visuals.length}));
  return layers;
}
function layerFor(it,v,i,{r,E,base,explore,count}){
  const g={id:crypto.randomUUID(),name:v.type==='text'?'Text':label(v.mode),visible:true,opacity:i?.85:1,blend:i?'screen':'source-over',nodes:[],edges:[]};
  let x=40;const Y=80;
  const add=(type,props={},y=Y)=>{const n=node(type,x,y,props);g.nodes.push(n);if(y===Y)x+=215;return n;};
  const wire=(a,out,b,input)=>g.edges.push({from:a.id,out,to:b.id,input});
  const chainTo=(prev,n)=>{const out=Object.keys(TYPES[prev.type].outputs)[0],inp=Object.keys(TYPES[n.type].inputs)[0];wire(prev,out,n,inp);return n;};
  const sound=add('audioIn',{});
  const sim=SIM_MODES.includes(v.mode),image=isImageVisual(v.mode),props={};
  if(v.type==='text'){props.text=it.text;props.scale=it.scale??130;props.thick=it.thick??1.5;}
  else if(image)Object.assign(props,imageVisualProps(v.mode,it.raw));
  else if(!['gpuParticles','cloner'].includes(v.type)){props.mode=v.mode;Object.assign(props,LOOK[v.mode]||{});}
  if(v.type==='gpuParticles')props.mode=v.mode;
  // Particles start from the Ripples recipe: a wrapping ring, coloured by age, a little turbulence; forces named in the description add to it.
  if(v.mode==='simparticles'&&!v.camera)props.look={pSpTurb:Math.round(32+E*.2),pSpTurbScale:43,pSpTrail:55,pSimBloom:0,_sim:{pEmit:'ring',pBounds:'wrap',pColor:'age'}};
  const mo={},T=TYPES[v.type].props,set=(k,val)=>{if(T[k]&&val!=null){const s=T[k];props[k]=s.kind==='number'?clamp(val,s.min,s.max):val;}};
  if(!sim){
    set('thick',it.thick!=null?it.thick:(props.thick??1.5)*(E>70?1.4:E<35?.8:1));
    set('density',it.density??(v.mode==='scatter'||v.mode==='graph'?undefined:Math.round(260+E*2.4)));
    set('height',(props.height??80)*(E>70?1.25:E<35?.85:1));
    set('scale',it.scale??(i?110+r()*40:undefined));
    if(it.symmetry&&!['terrain','linear'].includes(v.mode))mo.symmetry=it.symmetry;
    else if(!i&&explore>.25&&E>75&&r()<.35&&!['terrain','linear'].includes(v.mode))mo.symmetry=pick(r,['r4','r6','xy']);
    if(it.lineShape&&T.lineShape)set('lineShape',it.lineShape);else if(i&&T.lineShape)set('lineShape',pick(r,['straight','rounded']));
    if(it.outline&&T.outline)set('outline',true);
    // 3D forms already have a camera tilt; only flat layouts lean back for a "perspective" look.
    if(it.tilt!=null&&!/^(sphere|tetrahedron|dna|knot|cube|torus|ico|pyramid|frame|cone|cylinder|terrain|model|text3d)$/.test(v.mode))set('tilt',Math.min(it.tilt,20));
    const spin=it.spin!=null?it.spin:(r()<.35?0:(E>60?.3+r()*.6:.1+r()*.35)*(r()<.5?-1:1))*it.tempo;mo.spin=clamp(+spin.toFixed(2),-5,5);
    mo.speed=clamp(it.tempo,.1,5);
    if(it.react.includes('pulse'))set('pulse',true);
  }else{
    set('scale',it.scale);
    // Copies of a field simulation (smoke, fluid, sand) add up to white; only point-like ones repeat.
    if(it.symmetry&&it.symmetry!=='x'&&['simparticles','simcloner'].includes(v.mode))mo.symmetry=it.symmetry;
    if(it.spin)mo.spin=clamp(it.spin*.5,-5,5);
  }
  if(v.mode==='simparticles')Object.assign(props,particleBrief(it.raw).props);
  const reactive=it.intensity??Math.round(70+E*.8);set('intensity',i?reactive*.8:reactive);
  if(T.punch)set('punch',Math.round(40+E*.6));if(T.release)set('release',Math.round(380-E*2.4));
  if(i&&!sim){set('thick',(props.thick||1.5)*.6);set('density',(props.density||350)*.6);}
  const vis=add(v.type,props);wire(sound,'audio',vis,'audio');
  // The camera picture is where the particles spawn.
  if(v.camera)wire(add('camera',{},Y+170),'image',vis,'emit');
  else if(v.mode==='simparticles'){
    const {mesh,flat,collide}=particleBrief(it.raw);
    if(mesh||flat){
      const source=add(mesh?'waveform3d':'waveform2d',mesh?{mode:mesh,render:'waveform',collide}:{mode:'circle'},Y+170);
      wire(sound,'audio',source,'audio');wire(source,mesh?'object':'shape',vis,'emit');
    }
  }
  let prev=vis;
  // The Cloner copies a primitive and a Sound effector makes the clones move.
  if(v.type==='cloner'){wire(add('waveform3d',{mode:pick(r,['cube','sphere','ico','torus','cylinder']),render:'normal'},Y+170),'object',vis,'object');prev=chainTo(prev,add('soundEffector',{}));}
  // Symmetry (deformer) and Spin (force) follow the visual as their own nodes.
  if(!image&&mo.symmetry)prev=chainTo(prev,add('symmetry',{mode:mo.symmetry,gap:0}));
  const spinN=!image&&mo.spin!=null&&(mo.spin||(mo.speed??1)!==1||it.data.includes('computer'))?add('spin',{...spinProps(mo.spin),speed:mo.speed??1}):null;if(spinN)prev=chainTo(prev,spinN);
  // Deformers bend the shape; forces push simulations.
  for(const d of it.deformers){if(image||sim&&!['turbulence','jitter','disorder','flowField'].includes(d.type))continue;prev=chainTo(prev,add(d.type,d.props));}
  if(sim)for(const f of it.forces){const keys=Object.keys(f.props).filter(k=>TYPES[f.type].props[k]?.sims?.includes(v.mode)||!TYPES[f.type].props[k]?.sims);if(!keys.some(k=>TYPES[f.type].props[k]?.sims?.includes(v.mode)))continue;prev=chainTo(prev,add(f.type,f.props));}
  if(it.sparkles&&!i&&!sim&&!image)prev=chainTo(prev,add('particles',{shape:pick(r,['spark','star','circle']),density:22,trail:15}));
  // Colours: this visual's own colours, else the shared palette (rotated for supporting layers).
  let stops=v.colors?rampFrom(v.colors.map(w=>COLORS[w]||w)):base.slice();
  if(i&&!v.colors&&stops.length>3){const c=stops.slice(1);for(let k=0;k<i;k++)c.push(c.shift());stops=[stops[0],...c];}
  if(it.dark)stops=stops.map((c,k)=>shade(c,k?-12:-6));
  prev=chainTo(prev,add('palette',{c1:stops[0],c2:stops[1],c3:stops[2],c4:stops[3]||stops[2]}));
  if(it.fx.hue)prev=chainTo(prev,add('hue',it.fx.hue));
  // Image effects (the main layer carries the heavy ones).
  const img=[];
  if(!i&&it.fx.kaleido)img.push(['kaleido',it.fx.kaleido]);
  if(!i&&it.fx.fracture)img.push(['fracture',it.fx.fracture]);
  if(!i&&it.fx.liquidGlass)img.push(['liquidGlass',it.fx.liquidGlass]);
  if(it.fx.feedback&&!i)img.push(['feedback',it.fx.feedback]);
  if(it.fx.trails)img.push(['trails',it.fx.trails]);
  if(it.fx.motionBlur&&!i)img.push(['motionBlur',it.fx.motionBlur]);
  if(it.fx.blur&&!i)img.push(['blur',it.fx.blur]);
  const glow=it.fx.bloom?it.fx.bloom.bloom:(it.no.has('glow')||it.no.has('bloom')?0:(sim?35:45)+E*.15);
  if(glow>0)img.push(['bloom',{bloom:Math.round(clamp(i?glow*.6:glow,0,100))}]);
  if(it.fx.grade&&!i)img.push(['grade',it.fx.grade]);
  if(it.fx.lens&&!i)img.push(['lens',it.fx.lens]);
  for(const [type,p] of img)prev=chainTo(prev,add(type,p));
  if(it.background&&!i){
    const bgN=add('background',{fill:'flat',c1:it.background,c2:it.background},Y+210),m=add('merge',{mode:'source-over'});
    wire(bgN,'image',m,'a');wire(prev,Object.keys(TYPES[prev.type].outputs)[0],m,'b');prev=m;
  }
  const out=add('output');chainTo(prev,out);
  enhance(g,it,{seed:Math.floor(r()*1e9),energy:E,match:(1-explore)*100,primary:!i});
  return g;
}

// Add the same editable graph vocabulary to a generated look or the live Director's reusable slots.
export const FX_COST={cutter:2,cornerPin:1,effect:1,bloom:2,trails:2,blur:2,motionBlur:2,kaleido:2,grade:2,lens:2,liquidGlass:3,glitch:1.5,tunnel:2,warpTunnel:2,melt:2,fracture:2,feedback:1,mask:1,plainText:1,shader:1.5,strobe:.5,hue:.5,imageTransform:.5};
// curate: {section, role} hands the look's treatment to the Curator (the live Autopilot): every node in rotation, within the section's budget.
export function enhance(g,it,{seed=1,energy=50,match=85,primary=true,curate=null,typed=false}={}){
  if(!primary&&!curate)return g;
  const r=rng(seed),E=clamp(energy,0,100),explore=1-clamp(match,0,100)/100,roam=!it.raw.trim(),find=t=>g.nodes.find(n=>n.type===t),vis=g.nodes.find(n=>isEngine(n.type)||isImageVisual(n.type)),sound=find('audioIn'),output=find('output');
  if(!vis||!sound||!output)return g;
  const vmode=vis.type==='cloner'?'simcloner':isImageVisual(vis.type)?vis.type:vis.props.mode,sim=SIM_MODES.includes(vmode),image=isImageVisual(vis.type),off=type=>
    curate&&['jitter','disorder','strobe','glitch'].includes(type)&&!it.fx[type]&&!it.deformers.some(d=>d.type===type)||
    curate&&vis.type==='waveform3d'&&['liquidGlass','tunnel','warpTunnel','kaleido','melt','blur','feedback'].includes(type)&&!it.fx[type]||
    curate&&typed&&it.colors&&type==='hue'&&!it.fx.hue||
    image&&VOCAB[type]&&!VOCAB[type].img&&type!=='hue'||[...it.no].some(w=>({bloom:/glow|bloom/,hue:/colou?r|hue/,imageTransform:/zoom|mov|motion/,strobe:/strob|flash/,glitch:/glitch/,mask:/mask/}[type]||new RegExp('^'+type+'$','i')).test(w));
  let dy=Math.max(360,...g.nodes.map(n=>n.y+160)),col=0;
  const wire=(a,out,b,input)=>g.edges.push({from:a.id,out,to:b.id,input}),out=n=>Object.keys(TYPES[n.type].outputs)[0],free=(n,k)=>n&&TYPES[n.type].inputs[k]&&!g.edges.some(e=>e.to===n.id&&e.input===k);
  const make=(type,props={},main=false)=>{const n=node(type,main?output.x:40+215*col++,main?output.y:dy,props);g.nodes.push(n);if(main)output.x+=215;return n;};
  const row=()=>{dy+=160;col=0;};
  const insert=(n,target=output,input='image')=>{const edge=g.edges.find(e=>e.to===target.id&&e.input===input);if(!edge)return n;g.edges=g.edges.filter(e=>e!==edge);g.edges.push({...edge,to:n.id,input:Object.keys(TYPES[n.type].inputs)[0]});wire(n,out(n),target,input);return n;};
  // Shape-stage nodes (Hue) go in the shape chain before Symmetry / Spin; image FX go before Output.
  // Frame budget: every image FX costs CPU/GPU time each frame (engine post FX are a full GPU round trip), so the look adds only what fits.
  let spent=g.nodes.reduce((a,n)=>a+(FX_COST[n.type]||0),0);const budget=E>70?6:5,afford=type=>{const c=FX_COST[type]??1;if(spent+c>budget)return false;spent+=c;return true;};
  const effect=(type,props={})=>{if(off(type))return null;const old=find(type);if(old)return old;if(!afford(type))return null;const at=TYPES[type].outputs.shape&&[find('symmetry'),find('spin')].find(t=>t&&g.edges.some(e=>e.to===t.id&&e.input==='shape'));const n=at?insert(make(type,props),at,'shape'):insert(make(type,props,true));if(TYPES[type].inputs.audio)wire(sound,'audio',n,'audio');return n;};
  // Map emits normalised knob modulation, not property units: 0 keeps the base, 1 reaches its maximum.
  const sources=new Map(),source=(kind)=>{
    if(sources.has(kind))return sources.get(kind);
    let n,key='value';
    if(kind==='beat'){n=make('beat',{decay:E<40?550:180});wire(sound,'audio',n,'audio');}
    else if(['bass','mids','high','level'].includes(kind)){
      let audio=sound;if(kind==='high'||kind==='bass'){audio=sources.get('eq')?.[0];if(!audio){audio=make('spectrum',{eq32:110,eq64:110,eq4k:120,eq8k:125});wire(sound,'audio',audio,'audio');sources.set('eq',[audio,'audio']);}}
      n=make('audio',{band:kind==='level'?'full':kind,gain:1.2});wire(audio,'audio',n,'audio');
    }else if(kind==='slow'||kind==='sway'||kind==='colour'){n=make('oscillator',{wave:'sine',rate:(kind==='colour'?.025:kind==='slow'?.08:.18)*clamp(it.tempo,.4,1.5),depth:1,offset:0});}
    else if(kind==='random'){const [b,k]=source('beat');n=make('random',{trigger:'beat',glide:E<40?.85:.22});wire(b,k,n,'trigger');}
    else if(kind==='clock'){n=make('clock',{bpm:it.bpm||120});key='minute';}
    else if(kind==='computer'){n=make('computer');key='activity';}
    else if(kind==='pointer'){n=make('pointer');key='x';}
    else if(kind==='live'){n=make('liveData',{source:it.live});key='level';}
    else{n=sound;key=kind;}
    const src=[n,key];sources.set(kind,src);return src;
  };
  const bind=(kind,target,key,low,high,smooth=0)=>{
    const spec=target&&TYPES[target.type].props[key];if(!spec||g.nodes.length>53)return false;
    low=clamp(low,spec.min,spec.max);high=clamp(high,low,spec.max);if(high<=low)return false;
    let [n,k]=Array.isArray(kind)?kind:source(kind);col=Math.max(col,1);
    if(smooth){const sm=make('smooth',{attack:Math.min(150,smooth/4),release:smooth});wire(n,k,sm,'value');n=sm;k='value';}
    const edge=g.edges.find(e=>e.to===target.id&&e.input===key),base=edge?target.props[key]:low,normal=v=>v>=base?(v-base)/(spec.max-base||1):(v-base)/(base-spec.min||1),a=normal(low),b=normal(high);
    const m=make('map',{scale:b-a,offset:a});wire(n,k,m,'value');
    if(edge){const mix=make('math',{op:'max'}),src=g.nodes.find(n=>n.id===edge.from);g.edges=g.edges.filter(e=>e!==edge);wire(src,edge.out,mix,'a');wire(m,'value',mix,'b');wire(mix,'value',target,key);}else{wire(m,'value',target,key);target.props[key]=low;}row();return true;
  };
  const shape=(type,props)=>{if(image)return null;const old=find(type);if(old)return old;
    const n=make(type,props);const edge=g.edges.find(e=>e.from===vis.id&&e.out==='shape'&&e.input!=='mask');
    if(edge){g.edges=g.edges.filter(e=>e!==edge);wire(vis,'shape',n,'shape');g.edges.push({...edge,from:n.id,out:'shape'});}row();return n;};
  const motion=()=>shape(sim?'turbulence':'wave',sim?{amount:20,scale:45}:{amount:12,speed:2});
  // The Curator's picks: shape stages (deformers, forces, sparkles) after the visual, colour after the palette, image effects before Output.
  const place=(type,props,drive=[])=>{const n=VOCAB[type]?.img||type==='hue'?effect(type,props):off(type)?null:shape(type,props);if(n)for(const [s,k,lo,hi,sm] of drive)bind(s,n,k,lo,hi,sm);return n;};
  const curated=()=>{
    const e=E/100,c={section:curate.section,mode:vmode},forceOK=f=>sim&&Object.keys(f.props).some(k=>TYPES[f.type].props[k]?.sims?.includes(vmode));
    if(primary){
      // What the description names comes first, at the Curator's tasteful strength.
      for(const d of it.deformers){if(sim&&!['turbulence','jitter','disorder','flowField'].includes(d.type))continue;const v=VOCAB[d.type];if(v)place(d.type,v.props(r,e,c),v.drive?v.drive(r,e,c):[]);else place(d.type,d.props);}
      for(const f of it.forces)if(forceOK(f)){const v=VOCAB[f.type];place(f.type,v?v.props(r,e,c):f.props,v?.drive?v.drive(r,e,c):[]);}
    }
    const picks=curate.planned||curatePlan({r,energy:E,section:curate.section,role:primary?0:(curate.role||1),mode:vmode,symmetry:find('symmetry')?.props.mode,postFx:vis.props.look?._postFx,have:g.nodes.map(n=>n.type),no:off,preview:curate.preview,preferred:curate.preferred});
    curate.picks=[];for(const p of picks)if(place(p.type,p.props,p.drive))curate.picks.push(p.type);
  };
  if(!primary){curated();return g;}
  const explicit=Object.entries(it.fx).filter(([type])=>!['blend','merge'].includes(type));
  // Live, named effects meet the Curator halfway: the words pick the effect and its style, the strength leans toward taste.
  const soften=(type,p)=>{const v=VOCAB[type];if(!curate||!v)return p;const t=v.props(r,E/100,{section:curate.section,mode:vmode}),o={...t};
    for(const [k,x] of Object.entries(p))o[k]=typeof x==='number'&&typeof t[k]==='number'?+(typed?(x+t[k])/2:t[k]).toFixed(3):x;return o;};
  for(const [type,p] of explicit){
    const n=effect(type,soften(type,p)),fx=vis.props.look?._postFx;
    if(n&&type==='bloom'&&fx){fx.pfxBloom=0;fx.pfxEdgeGlow=0;}
  }
  const kinds=(it.drivers||[]).map(d=>d.kind);
  if(!curate&&((roam&&r()<.72)||(!roam&&r()<explore*.5))){
    const pool=E<40?['breath','colour','wobble','clock']:E>70?['strobe','glitch','zoom','random','wobble','force']:['breath','colour','zoom','wobble','random','force'];
    const n=1+Math.floor(r()*(1+2*explore));for(let j=0;j<n;j++){const k=pick(r,pool.filter(k=>!kinds.includes(k)));if(k)kinds.push(k);}
  }
  // A mask the description asks for keeps its share of the budget; random extras only get what is left.
  const reserve=it.mask&&!off('mask')?FX_COST.mask+(it.mask.kind==='text'?FX_COST.plainText:FX_COST.shader):0;spent+=reserve;
  if(!curate&&(roam||r()<explore*.6)){const combos=E<40?[['trails',{trails:35}],['blur',{x:5}],['liquidGlass',{refraction:25,speed:14,bass:25,beat:10}],['feedback',{decay:.66,zoom:1.008,rotate:.2}]]:E>70?[['glitch',{amount:24,react:'always'}],['strobe',{amount:24,safe:true,every:'2'}],['tunnel',{speed:16,kick:22}],['fracture',{mode:'flow'}],['kaleido',{kaleido:3}]]:[['melt',{amount:26,speed:20}],['trails',{trails:45}],['lens',{chroma:18,vignette:25}],['feedback',{decay:.75,zoom:1.015,rotate:.4}],['shader',{k1:12}]];
    const pool=combos.slice(),n=1+Math.floor(r()*(1+2*explore));for(let j=0;j<n&&pool.length;j++){const [type,p]=pool.splice(Math.floor(r()*pool.length),1)[0];effect(type,p);if(type==='glitch'&&!kinds.includes('glitch'))kinds.push('glitch');if(type==='strobe'&&!kinds.includes('strobe'))kinds.push('strobe');if(type==='tunnel'&&!kinds.includes('zoom'))kinds.push('zoom');}}
  spent-=reserve;let mask=it.mask;
  // Letters cut away most of a thin, sparse picture and leave a near-black frame; a soft circle keeps it readable (typed words stay).
  if(curate&&!typed&&mask?.kind==='text'&&/^(fractal|growth|scatter|network|graph|linear|constellation|lissajous)$/.test(vis.props.mode))mask={...mask,kind:'circle'};
  if(!mask&&roam&&!curate&&r()<.12+explore*.24&&!off('mask'))mask={kind:pick(r,['circle','waveform','text']),text:pick(r,['SOUND','FLOW','NOW'])};
  if(mask&&!off('mask')&&!find('mask')&&spent+FX_COST.mask+(mask.kind==='text'?FX_COST.plainText:FX_COST.shader)<=budget){spent+=mask.kind==='text'?FX_COST.plainText:FX_COST.shader;
    // Alpha, not opaque black: Composite Mask uses destination-in, while emitters can also mask by luma.
    let m;if(mask.kind==='text')m=make('plainText',{text:mask.text,color:'#ffffff',bounce:12});
    else m=make('shader',{example:'Custom',code:mask.kind==='circle'?`void mainImage(out vec4 c,in vec2 f){vec2 p=(f-.5*iResolution.xy)/iResolution.y;float a=1.-smoothstep(.34,.36,length(p));c=vec4(vec3(1.),a);}`:`void mainImage(out vec4 c,in vec2 f){vec2 uv=f/iResolution.xy;float w=texture(iChannel1,vec2(uv.x,.75)).r-.5;float a=1.-smoothstep(.16,.19,abs(uv.y-.5-w*.45));c=vec4(vec3(1.),a);}`});
    wire(sound,'audio',m,'audio');row();
    if(mask.kind==='waveform'&&free(vis,'mask')){wire(m,'image',vis,'mask');vis.props.maskBy='alpha';}
    else{const n=effect('mask',{feather:E<40?5:1});if(n&&free(n,'mask'))wire(m,'image',n,'mask');}
  }
  if((it.fx.blend||it.fx.merge)&&afford('feedback')){const echo=make('feedback',{decay:.65,zoom:1.02,rotate:.6}),edge=g.edges.find(e=>e.to===output.id&&e.input==='image'),src=edge&&g.nodes.find(n=>n.id===edge.from);row();
    if(src){wire(src,edge.out,echo,'image');const type=it.fx.blend?'blend':'merge',n=make(type,it.fx[type],true);g.edges=g.edges.filter(e=>e!==edge);wire(src,edge.out,n,'a');wire(echo,'image',n,'b');wire(n,'image',output,'image');}}
  for(const kind of kinds){
    if(kind==='breath'&&!off('imageTransform')){const t=effect('imageTransform');bind('slow',t,'scale',.96,1.065);}
    if(kind==='wobble'){const t=motion();bind('sway',t,'amount',8,E<40?28:55);}
    if(kind==='strobe'){bind('beat',effect('strobe',{amount:0,safe:true}), 'amount',0,E>70?48:26);bind('beat',effect('bloom',{bloom:15}),'bloom',15,60,220);}
    if(kind==='glitch')bind(it.react.includes('high')?'high':'beat',effect('glitch',{amount:0,react:'always'}),'amount',0,E>70?58:32,110);
    if(kind==='zoom'){bind('bass',effect('tunnel',{speed:10,kick:18}),'speed',8,E>70?45:24,350);const f=find('feedback');if(f)bind('bass',f,'zoom',1.002,1.045,400);}
    if(kind==='colour'){const h=effect('hue',{hue:-22,cycle:0});if(h)h.props.cycle=0;bind('colour',h,'hue',-28,28);}
    if(kind==='random'){const t=motion(),[n,k]=source('random'),v=make('value',{value:E>70?.8:.45}),m=make('math',{op:'multiply'});wire(n,k,m,'a');wire(v,'value',m,'b');bind([m,'value'],t,'amount',4,E>70?70:40,160);}
    if(kind==='force')bind('mids',shape('spin',{spin:.2,speed:1}),'speed',.4,1.3,400);
    if(kind==='clock')bind('clock',effect('imageTransform'),'rotate',-12,12,300);
    if(kind==='melt')bind('bass',effect('melt',{amount:16}),'amount',12,50,400);
    if(kind==='pan')bind('slow',effect('imageTransform'),'x',-15,15);
  }
  if(it.react.includes('beat'))bind([sound,'beat'],effect('bloom',{bloom:15}),'bloom',15,65,180);
  if((it.react.includes('bass')||it.react.includes('pulse'))&&!kinds.includes('breath')){const t=find('bulge')||find('twist');if(t)bind([sound,'bass'],t,'amount',8,45,300);else bind([sound,'bass'],effect('imageTransform'),'scale',.98,1.09,300);}
  if(it.react.includes('high'))bind([sound,'high'],effect('hue',{hue:0,cycle:0}),'hue',-15,20,180);
  if(it.react.includes('mids'))bind([sound,'mids'],shape('spin',{spin:.2,speed:1}),'speed',.4,1.3,400);
  if(it.data.includes('computer'))bind('computer',motion(),'amount',5,42,450);
  if(it.data.includes('pointer')){const t=effect('imageTransform');bind('pointer',t,'rotate',-16,16,120);const p=sources.get('pointer');if(p)bind([p[0],'y'],t,'y',-12,12,120);}
  if(it.live){const [n]=source('live'),p=find('palette');if(!it.colors&&free(p,'colors'))wire(n,'palette',p,'colors');bind('live',motion(),'amount',8,38,800);}
  if(curate)curated();
  return g;
}

// ---------- live director ----------
// Follows the song: waiting → calm / groove / build / drop, and asks for a change when a section starts
// or when nothing has changed for a while. Between sections it paces itself like a curator: arcs of
// rest → build (1–3 steps, rising) → peak → rest, so changes breathe instead of cutting at random.
export class Director{
  constructor(){this.section='waiting';this.secT=0;this.since=0;this.level=0;this.hist=[];this.changes=0;this.arc='rest';this.arcStep=0;this.builds=2;}
  // How long the current arc stage holds, relative to “every”.
  pace(){return {rest:1.4,build:1,peak:.75}[this.arc];}
  // The next stage of the arc (sections of the song pull it along: a drop is a peak, a calm is a rest).
  advance(kind){
    if(kind==='drop')this.arc='peak';else if(kind==='calm')this.arc='rest';else if(kind==='build'){this.arc='build';this.arcStep=1;}
    else if(this.arc==='rest'){this.arc='build';this.arcStep=1;this.builds=1+Math.floor(Math.random()*3);}
    else if(this.arc==='build'){if(this.arcStep>=this.builds)this.arc='peak';else this.arcStep++;}
    else this.arc='rest';
    return this.arc;
  }
  step(full,dt,every){
    this.level+=(full-this.level)*Math.min(1,dt*2.5);this.hist.push(this.level);if(this.hist.length>90)this.hist.shift();
    this.secT+=dt;this.since+=dt;const L=this.level,rise=this.hist.length>=45?L-this.hist[this.hist.length-45]:0,s=this.section;let next=s;
    if(s==='waiting'){if(this.secT>1.5)next=L>.6?'drop':L<.3?'calm':'groove';}
    else if(L>.66&&s!=='drop'&&(s==='calm'||s==='build'||this.secT>3))next='drop';
    else if(L<.28&&s!=='calm'&&this.secT>2.5)next='calm';
    else if(s==='drop'&&L<.5&&this.secT>4)next='groove';
    else if(s==='calm'&&L>.4&&this.secT>3)next='groove';
    else if((s==='groove'||s==='calm')&&rise>.18&&L>.35&&L<.66&&this.secT>3)next='build';
    else if(s==='build'&&rise<.02&&this.secT>6)next='groove';
    if(next!==s){this.section=next;this.secT=0;if(s!=='waiting'&&(this.since>=4||next==='drop')){this.since=0;this.changes++;return next;}}
    if(this.since>=every*this.pace()){this.since=0;this.changes++;return 'phrase';}
    return null;
  }
  energy(kind){
    const arc={rest:25,build:Math.min(80,40+this.arcStep*14),peak:90}[this.arc],music={drop:85,calm:25,build:70}[this.section];
    return {calm:22,groove:52,build:72,drop:92,phrase:music!==undefined?Math.round((music+arc)/2):arc,waiting:45}[kind]??50;}
}

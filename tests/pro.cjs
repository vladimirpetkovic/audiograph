const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const gltfFile = require('./gltf-fixture.cjs');
const fbxFile = require('./fbx-fixture.cjs');
const usdFixture = require('./usd-fixture.cjs');
const cameraFixtures = require('./camera-fixture.cjs');
function audioFile(seconds=6) {
  const rate=8000,samples=rate*seconds,wav=Buffer.alloc(44+samples*2);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(samples*2,40);
  for(let i=0;i<samples;i++)wav.writeInt16LE(Math.round(Math.sin(i/rate*220*Math.PI*2)*22000),44+i*2);
  return {name:'gpu.wav',mimeType:'audio/wav',buffer:wav};
}

const root = path.resolve(__dirname, '..');
const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json', '.svg':'image/svg+xml', '.m4a':'audio/mp4', '.mp4':'video/mp4', '.webm':'video/webm', '.png':'image/png' };
const server = http.createServer((req,res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/audiograph(?=\/)/,'');
    let file = path.resolve(root,'.'+pathname);
    if(!file.startsWith(root+path.sep)&&file!==root){res.writeHead(403);res.end();return;}
    if(fs.existsSync(file)&&fs.statSync(file).isDirectory())file=path.join(file,'index.html');
    if(!fs.existsSync(file)){res.writeHead(404);res.end('Not found');return;}
    res.setHeader('Content-Type',(mime[path.extname(file)]||'application/octet-stream')+'; charset=utf-8');res.end(fs.readFileSync(file));
  } catch(error){res.writeHead(500);res.end(error.message);}
});
const difference=(a,b)=>a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/a.length;

async function checkPainting(page){
  const result=await page.evaluate(()=>{
    const wasPaused=pro.stats().paused;pro.pause(true);
    const results=[];
    for(const mode of ['arranged','nested','ribbons']){
      pro.importProject({format:'audiograph-pro',version:10,layers:[{id:'paint',name:'Paint',visible:true,opacity:1,blend:'source-over',
        nodes:[{id:'s',type:'shapePainting',x:0,y:0,props:{mode}},{id:'p',type:'palette',x:200,y:0,props:{mode:'solid',solid:'#ee5533'}},
          {id:'d',type:'twist',x:400,y:0,props:{amount:30}},{id:'o',type:'output',x:600,y:0,props:{}}],
        edges:[{from:'s',out:'shape',to:'p',input:'shape'},{from:'p',out:'shape',to:'d',input:'shape'},{from:'d',out:'shape',to:'o',input:'image'}]}]});
      pro.draw();
      const c=document.getElementById('preview'),data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let red=0;for(let i=0;i<data.length;i+=4)if(data[i]>180&&data[i+1]<120&&data[i+2]<100)red++;
      results.push({mode,red,errors:pro.stats().errors});
    }
    pro.select('s');
    const groups=[...document.querySelectorAll('#properties [data-group]')].map(e=>e.dataset.group);
    const project=pro.getProject();pro.setProperty('s','count',12);pro.undo();
    const restored=pro.getProject().layers[0].nodes.find(n=>n.id==='s').props.count===project.layers[0].nodes.find(n=>n.id==='s').props.count;
    const masked=pro.getProject(),g=masked.layers[0];
    g.nodes.push({id:'mask',type:'background',x:0,y:200,props:{fill:'flat',c1:'#000000'}});
    g.edges.push({from:'mask',out:'image',to:'s',input:'mask'});pro.importProject(masked);
    const hidden=pro.pixels();pro.setProperty('s','maskInvert',true);const visible=pro.pixels();
    pro.pause(wasPaused);return {results,groups,restored,hidden,visible};
  });
  assert.ok(result.results.every(r=>r.red>1000&&!r.errors.length),'Every painting composition renders the connected Palette through Twist: '+JSON.stringify(result.results));
  assert.ok(['Composition','Form','Repetition','Fill','Motion','Sound'].every(g=>result.groups.includes(g)),'Painting controls are grouped');
  assert.ok(result.restored,'Undo restores painting parameters');
  assert.ok(result.hidden<.01&&result.visible>1,'Painting masks and inverse masks preserve deferred shapes');
  const video=await page.evaluate(()=>pro.exportVideo({tone:.5,length:.5,fps:30}));
  assert.ok(video.bytes>1000&&video.frames===15,'Painting renders frame-stepped video with sound');
  assert.deepEqual(await page.evaluate(()=>pro.stats().errors),[]);
  console.log('Shape Painting Pro tests passed');
}

(async()=>{
  let browser;
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    browser=await chromium.launch({
      executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      headless:!process.env.AUDIOGRAPH_HEADED,args:['--ignore-gpu-blocklist','--enable-gpu-rasterization','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessRespectPreflightResults,BlockInsecurePrivateNetworkRequests']
    });
    const page=await browser.newPage({viewport:{width:1540,height:1020}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    // A mock AI bridge (routes must exist before the page loads).
    const red='data:image/svg+xml;base64,'+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#ff0000"/></svg>').toString('base64');
    const aiSeen=[];let inFlight=0,maxInFlight=0;
    await page.routeWebSocket(/:7861/,ws=>ws.onMessage(raw=>{const m=JSON.parse(raw);
      if(m.type==='hello')ws.send(JSON.stringify({type:'info',version:1,device:'mock-cpu',mock:true,models:[{id:'sd-turbo',label:'SD-Turbo',loaded:true},{id:'sdxl-turbo',label:'SDXL-Turbo',loaded:false}],controls:['none','canny','depth']}));
      if(m.type==='frame'){aiSeen.push(m);inFlight++;maxInFlight=Math.max(maxInFlight,inFlight);setTimeout(()=>{inFlight--;ws.send(JSON.stringify({type:'result',id:m.id,image:red,ms:42}));},60);}
    }));
    const proUrl=process.env.AUDIOGRAPH_PRO_URL||`http://127.0.0.1:${server.address().port}/audiograph/pro/`;
    await page.goto(proUrl+'?demo');
    // Library and Mapping sections fold like an accordion: open the section that holds a control before clicking it.
    const reveal=async loc=>{await loc.evaluate(b=>{const p=b.closest('.panel');if(p?.classList.contains('collapsed'))p.querySelector('.panel-head').click();});return loc;};
    await page.waitForFunction(()=>window.pro&&Object.values(pro.stats().engines).some(e=>e.status==='ready'),null,{timeout:30000});
    await page.evaluate(()=>pro.dissolve(false));
    if(process.env.AUDIOGRAPH_PAINTING_ONLY){await checkPainting(page);assert.deepEqual(errors,[]);return;}
    const project=()=>page.evaluate(()=>pro.getProject());
    const lit=(min=.5,timeout=20000)=>page.waitForFunction(min=>pro.pixels()>min&&!pro.stats().errors.length,min,{timeout});
    const L=(nodes,edges)=>({format:'audiograph-pro',version:10,layers:[{id:'L',name:'L',visible:true,opacity:1,blend:'source-over',nodes:[{id:'a',type:'audioIn',x:0,y:0,props:{}},...nodes,{id:'out',type:'output',x:900,y:0,props:{}}],edges}]});
    if(!process.env.AUDIOGRAPH_RESOLUTION_ONLY&&!process.env.AUDIOGRAPH_MORPH_ONLY&&!process.env.AUDIOGRAPH_TOUR_ONLY){
    // There is no default sound: until one is chosen the visuals are silent and the Audio node asks for a source.
    {const p2=await browser.newPage({viewport:{width:1200,height:800}});await p2.goto(proUrl);await p2.waitForFunction(()=>window.pro);
     await p2.keyboard.press('Shift');await p2.mouse.click(5,5);await p2.waitForTimeout(800);
     assert.equal(await p2.locator('#audioName').textContent(),'Select your audio source','No placeholder sound');
     assert.deepEqual(await p2.evaluate(()=>{const b=document.querySelector('.node[data-type=audioIn]');return [b.classList.contains('needs-sound'),b.querySelector('.node-summary').textContent];}),[true,'Select your audio source'],'The Audio node asks for a source');
     assert.deepEqual(await p2.evaluate(()=>pro.getProject().layers[0].nodes.find(n=>n.type==='palette').props.stops.map(s=>s.a)),[0,1,1,1],'The starting palette keeps only its dark stop transparent');
     assert.equal(await p2.evaluate(()=>pro.stats().audio.input),null,'No song starts by itself');
     await p2.evaluate(()=>pro.select(pro.getProject().layers[0].nodes.find(n=>n.type==='waveform2d').id));
     const styleFold=p2.locator('#properties .insp-fold[data-group="Line style"]');
     if(await styleFold.evaluate(f=>f.classList.contains('closed')))await styleFold.locator('.insp-fold-head').click();
     const styleChips=styleFold.locator('.chips[data-property=lineShape]');
     const styleRows=()=>styleChips.evaluate(g=>{
       const chips=[...g.querySelectorAll('button')],top=chips[0].offsetTop;
       return [chips.filter(b=>b.offsetTop===top).length,chips.every(b=>b.scrollWidth<=b.clientWidth),g.querySelectorAll('.chips-br').length];
     });
     assert.deepEqual(await styleRows(),[4,true,0],'Style fits four buttons in the default inspector width');
     await p2.locator('.studio').evaluate(s=>s.style.setProperty('--insp-w','220px'));
     assert.deepEqual(await styleRows(),[3,true,0],'Style reflows in a narrow inspector without clipping labels');
     await styleChips.getByRole('button',{name:'Ink in Water',exact:true}).click();
     assert.equal(await p2.evaluate(()=>pro.getProject().layers[0].nodes.find(n=>n.type==='waveform2d').props.lineShape),'inkwater');
     await p2.locator('.studio').evaluate(s=>s.style.removeProperty('--insp-w'));
     // A loaded song is drawn like the regular app: its engines run the original's file loop on the decoded song.
     await p2.evaluate(()=>pro.select(pro.getProject().layers[0].nodes.find(n=>n.type==='audioIn').id));await p2.waitForTimeout(300);
     await p2.setInputFiles('#audioFile',path.join(__dirname,'../audio/default-track.m4a'));
     await p2.waitForFunction(()=>Object.values(pro.stats().engines).some(e=>e.song),null,{timeout:15000});
     await p2.evaluate(()=>{const md=navigator.mediaDevices,fake=()=>{const c=new AudioContext(),o=c.createOscillator(),d=c.createMediaStreamDestination();o.connect(d);o.start();return d.stream;};
       md.enumerateDevices=async()=>[{kind:'audioinput',deviceId:'bh',label:'BlackHole 2ch'}];md.getUserMedia=async()=>fake();});
     await p2.evaluate(()=>pro.select(pro.getProject().layers[0].nodes.find(n=>n.type==='audioIn').id));await p2.click('#system');
     await p2.waitForFunction(()=>pro.stats().audio.input==='system');await p2.click('#play');await p2.keyboard.press('Space');await p2.keyboard.press('Home');await p2.waitForTimeout(300);
     assert.deepEqual(await p2.evaluate(()=>[pro.stats().audio.input,pro.stats().paused]),['system',false],'Shared system audio stays on through Play / Pause until a file or the mic replaces it');await p2.close();}
    // AI: Model + Prompt + ControlNet feed AI Render, which streams frames to the bridge (mocked here) one at a time.
    const aiLib=await page.evaluate(()=>[...document.querySelectorAll('#library .library-node')].filter(b=>['aiModel','aiPrompt','aiPromptList','aiControl','aiRender'].includes(b.dataset.type)).length);
    assert.equal(aiLib,5,'AI category lists Model, Prompt, Prompt list, ControlNet and AI Render');
    assert.ok(await page.evaluate(()=>!document.querySelector('#library .library-node[data-type="effect"]')),'Retired Quick filter is not in the Library');
    const aiGraph=(server)=>L([{id:'w',type:'waveform2d',x:200,y:0,props:{}},{id:'m',type:'aiModel',x:200,y:200,props:{model:'sdxl-turbo',server}},{id:'q',type:'aiPrompt',x:200,y:300,props:{prompt:'neon jellyfish',prompt2:'molten gold'}},
      {id:'c',type:'aiControl',x:200,y:400,props:{kind:'canny'}},{id:'r',type:'aiRender',x:500,y:0,props:{smooth:0,size:'384'}}],
      [{from:'a',out:'audio',to:'w',input:'audio'},{from:'w',out:'shape',to:'r',input:'image'},{from:'m',out:'model',to:'r',input:'model'},{from:'q',out:'prompt',to:'r',input:'prompt'},{from:'c',out:'control',to:'r',input:'control'},
       {from:'a',out:'level',to:'q',input:'mix'},{from:'r',out:'image',to:'out',input:'image'}]);
    const redness=()=>page.evaluate(()=>{const c=document.getElementById('preview'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let r=0,g=0;for(let i=0;i<d.length;i+=64){r+=d[i];g+=d[i+1];}return r/Math.max(1,g);});
    await page.evaluate(p=>pro.importProject(p),aiGraph('ws://127.0.0.1:7861'));
    await page.waitForFunction(()=>pro.stats().errors.length===0);
    await page.waitForFunction(()=>{const c=document.getElementById('preview'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let r=0,g=0;for(let i=0;i<d.length;i+=64){r+=d[i];g+=d[i+1];}return r>g*8&&r>1000;},null,{timeout:15000});
    await page.waitForTimeout(800);
    assert.ok(aiSeen.length>=3,'Frames keep streaming: '+aiSeen.length);assert.equal(maxInFlight,1,'Only one frame is in flight');
    const f=aiSeen.at(-1);
    assert.deepEqual([f.model,f.prompt,f.prompt2,f.control.kind,f.size],['sdxl-turbo','neon jellyfish','molten gold','canny',384],'Model, prompt and ControlNet reach the bridge');
    assert.ok(f.image.startsWith('data:image/jpeg')&&f.mix>=0&&f.mix<=1,'Frame is a JPEG with an audio-driven morph');
    await page.evaluate(()=>pro.select('r'));
    await page.waitForFunction(()=>/Connected · mock mode \(no model\) · SDXL-Turbo/.test(document.querySelector('#properties .ai-status')?.textContent||''),null,{timeout:5000});
    // Prompt list steps through its lines (with a Style suffix); New seed changes the seed on beats; Dream feeds the AI picture back in.
    {const n0=aiSeen.length;
     await page.evaluate(p=>pro.importProject(p),L([{id:'w',type:'waveform2d',x:200,y:0,props:{}},{id:'q',type:'aiPromptList',x:200,y:300,props:{prompts:'first scene\nsecond scene',style:'oil',advance:'seconds',every:1,morph:0}},
       {id:'r',type:'aiRender',x:500,y:0,props:{smooth:0,size:'256',reseed:'beat',seed:5,dream:1,zoom:1.05,spin:2}}],
       [{from:'a',out:'audio',to:'w',input:'audio'},{from:'w',out:'shape',to:'r',input:'image'},{from:'q',out:'prompt',to:'r',input:'prompt'},{from:'r',out:'image',to:'out',input:'image'}]));
     const b0=await page.evaluate(()=>pro.stats().beat);await page.waitForTimeout(2600);
     await page.waitForFunction(b0=>pro.stats().beat>=b0+3,b0,{timeout:20000});await page.waitForTimeout(700);
     const sent=aiSeen.slice(n0),prompts=[...new Set(sent.map(m=>m.prompt))];
     assert.ok(prompts.some(x=>x.startsWith('first scene, thick oil painting'))&&prompts.some(x=>x.startsWith('second scene, thick oil painting')),'Prompt list steps through styled prompts: '+prompts.join(' | '));
     assert.ok(new Set(sent.map(m=>m.seed)).size>1&&sent.every(m=>m.seed>=5),'New seed every beat: '+[...new Set(sent.map(m=>m.seed))]);
     const red=await page.evaluate(async url=>{const i=new Image();i.src=url;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);
       const d=x.getImageData(0,0,c.width,c.height).data;let r=0,g=0;for(let k=0;k<d.length;k+=4){r+=d[k];g+=d[k+1];}return r/Math.max(1,g);},sent.at(-1).image);
     assert.ok(red>4,'Dream feeds the (red) AI picture back into the next frame: '+red.toFixed(1));
     assert.deepEqual(await page.evaluate(()=>pro.stats().errors),[]);}
    // No bridge: the picture passes through and the inspector says how to start it.
    await page.evaluate(p=>pro.importProject(p),aiGraph('ws://127.0.0.1:7999'));
    await page.evaluate(()=>pro.select('r'));
    await page.waitForFunction(()=>/start the AI bridge/.test(document.querySelector('#properties .ai-status')?.textContent||''),null,{timeout:8000});
    await lit(.02);assert.ok(await redness()<3,'Without a bridge the picture passes through');
    assert.ok(await page.evaluate(()=>document.querySelector('#properties code.cmd')?.textContent.includes('start.command')),'Inspector shows the setup command');
    assert.deepEqual(errors,[],'No page errors in AI nodes');
    console.log('AI tests passed');
    if(process.env.AUDIOGRAPH_AI_ONLY)return;
    await page.evaluate(()=>localStorage.clear());await page.reload();
    await page.waitForFunction(()=>window.pro&&Object.values(pro.stats().engines).some(e=>e.status==='ready'),null,{timeout:30000});
    await page.evaluate(()=>pro.dissolve(false));
    }
    if(!process.env.AUDIOGRAPH_RESOLUTION_ONLY&&!process.env.AUDIOGRAPH_MORPH_ONLY&&!process.env.AUDIOGRAPH_TOUR_ONLY){
    {const d=await project(),w=d.layers[0].nodes.find(n=>n.type==='waveform2d');
      assert.deepEqual(d.layers.map(l=>l.nodes.map(n=>n.type)),[['audioIn','waveform2d','palette','output']],'The studio opens with Audio → Waveform → Palette → Output');
      const pal=d.layers[0].nodes.find(n=>n.type==='palette').props.stops;
      assert.ok(w.props.mode==='spiral'&&w.props.lineShape==='pins'&&w.props.density===350&&w.props.height===100&&w.props.thick===4&&w.props.outline===true&&pal[0].a===0&&pal.slice(1).every(s=>s.a===1)&&d.layers[0].edges.length===3,'Starting look: a Spiral waveform drawn as Pins, the Palette\'s dark stop at 0%, wired through');
      // The tests below start from the classic one-layer Fluid graph.
      await page.evaluate(async()=>{const g=await import('./graph.js');pro.importProject(g.project());});
      await page.waitForFunction(()=>Object.values(pro.stats().engines).some(e=>e.status==='ready'),null,{timeout:30000});}
    const layer0=async()=>(await project()).layers[0];
    const idOf=async type=>(await layer0()).nodes.find(n=>n.type===type)?.id;
    const ids={emitter:await idOf('gpuParticles'),audio:await idOf('audioIn'),bloom:await idOf('bloom'),output:await idOf('output')};
    {const g=await layer0(),pal=g.nodes.find(n=>n.type==='palette'),bl=g.nodes.find(n=>n.type==='bloom');
      assert.ok(pal&&g.edges.some(e=>e.from===ids.emitter&&e.to===pal.id)&&g.edges.some(e=>e.from===pal.id&&e.to===bl.id),'Default network: Fluid → Palette → Bloom');
      assert.equal(bl.props.bloom,20,'Default Bloom is 20');
      await page.locator(`.node[data-id="${bl.id}"] .node-head`).click();
      const off=await page.evaluate(()=>{const g=document.querySelector('.inspector .knob-grid'),a=g.getBoundingClientRect(),k=[...g.children].map(c=>c.getBoundingClientRect());return Math.abs(a.left+a.width/2-(k[0].left+k.at(-1).right)/2);});
      assert.ok(off<2,'One or two knobs are centred');
      // The editing tests below start from Fluid → Bloom.
      await page.evaluate(id=>{const p=pro.getProject(),l=p.layers[0],pal=l.nodes.find(n=>n.type==='palette');l.nodes=l.nodes.filter(n=>n!==pal);l.edges=l.edges.filter(e=>e.to!==pal.id&&e.from!==pal.id);
        l.edges.push({from:id,out:'shape',to:l.nodes.find(n=>n.type==='bloom').id,input:'image'});pro.importProject(p);},ids.emitter);}

    // 1. Default graph: the native WebGPU Fluid runs inside the real Audiograph engine and reaches the preview.
    const native=await page.evaluate(async id=>{const e=pro.engine(id);await e.ready;return {status:await e.w.agSim.ready(),stats:e.w.agSim.stats()};},ids.emitter);
    assert.equal(native.status,'ready',JSON.stringify(native.stats));
    assert.equal(await page.evaluate(id=>pro.engine(id).base.pSimEnergy,ids.emitter),50,'Fluid energy defaults to 50');
    assert.ok(native.stats.adapter&&!/swiftshader|software/i.test(native.stats.adapter),native.stats.adapter);
    await lit(1);
    const pixels=()=>page.evaluate(()=>Array.from(document.getElementById('preview').getContext('2d').getImageData(0,0,960,540).data).filter((_,i)=>i%4!==3));
    const a=await pixels();await page.waitForTimeout(400);assert.ok(difference(a,await pixels())>.05,'Preview animates');
    assert.equal(await page.locator('.library-node[data-mode]').count(),30,'Every current waveform, 3D Object shape and WebGPU simulation is in the library');
    assert.deepEqual(await page.locator('#library .panel-title').allTextContents().then(t=>t.map(x=>x.replace(/\d+$/,'').trim())),['Inputs','Waveforms','Emitters','3D','Forces','Deformers','Color','Post FX','Controls','Audio analysis','Composite','AI'],'Library categories, Inputs first');
    assert.deepEqual(await page.locator('#library .panel').first().locator('.library-node').allTextContents(),['Audio','Image','Video','Camera','Text','Gaussian Splat','Computer','Clock','Mouse & keys','Live data','MIDI'],'Inputs');
    assert.deepEqual(await page.locator('#library .lib-sub').allTextContents(),['Media','Data','Classic','Organic','Math','Tech','Media','Simple emitters','WebGPU emitters','Objects','Cloner','Effectors','Look','Bend','Symmetry','Noise'],'Input, Waveform, Emitter, 3D and Deformer groups');
    assert.equal(await page.locator('.library-node[data-type="particles"]').textContent(),'Simple particles');
    assert.ok((await layer0()).edges.some(e=>e.from===ids.audio&&e.out==='audio'&&e.to===ids.emitter&&e.input==='audio'),'Audio node feeds the emitter');

    // 2. Emitter inspector exposes the original's own options; a preset chip changes knobs and survives undo/redo.
    await page.locator(`.node[data-id="${ids.emitter}"] .node-head`).click();
    await page.waitForSelector('[data-emitter-options] .knob');
    assert.ok(await page.locator('[data-emitter-options] .knob').count()>8,'Fluid options rendered as knobs');
    const preset=page.locator('[data-emitter-options] [data-property^="chip:"] .mbtn',{hasText:'Lava lamp'});
    if(await preset.count()){await preset.first().click();const em=(await layer0()).nodes.find(n=>n.id===ids.emitter);assert.ok(Object.keys(em.props.opts).length>0,'Preset stored option values');}
    const knobInput=page.locator('[data-emitter-options] .knob-input').first(),optId=(await knobInput.getAttribute('data-property')).slice(4);
    await knobInput.evaluate(i=>{i.value=String(+i.min+(+i.max-+i.min)*.9);i.dispatchEvent(new Event('change'));});
    let em=(await layer0()).nodes.find(n=>n.id===ids.emitter);assert.ok(Number.isFinite(em.props.opts[optId]),'Knob change stored in opts');
    await page.evaluate(()=>pro.undo());em=(await layer0()).nodes.find(n=>n.id===ids.emitter);
    assert.notEqual(em.props.opts[optId],(await knobInput.evaluate(i=>+i.max))*.9,'Undo reverts the knob');
    await page.evaluate(()=>pro.redo());

    // 3. Mode change via the inspector; then the emitter becomes a Circle waveform (same id) and Twist / Palette splice in after it.
    await page.locator('select[data-property="mode"]').selectOption('simsmoke');
    assert.equal((await layer0()).nodes.find(n=>n.id===ids.emitter).props.mode,'simsmoke');
    assert.deepEqual(await page.locator('select[data-property="mode"] option').evaluateAll(o=>o.map(x=>x.value).filter(v=>/boids|ferro/.test(v))),[],'Boids / Ferrofluid retired');
    await page.evaluate(id=>{const p=pro.getProject(),n=p.layers[0].nodes.find(n=>n.id===id);n.type='waveform2d';n.props={mode:'circle'};pro.importProject(p);},ids.emitter);
    assert.equal(await page.locator(`.node[data-id="${ids.emitter}"] .node-title`).textContent(),'Circle');
    await page.locator(`.node[data-id="${ids.emitter}"] .node-head`).click();
    await (await reveal(page.locator('.library-node[data-type="twist"]'))).click();
    let g=await layer0();const twist=g.nodes.find(n=>n.type==='twist');
    assert.ok(g.edges.some(e=>e.from===ids.emitter&&e.to===twist.id),'Emitter → Twist');
    assert.ok(g.edges.some(e=>e.from===twist.id&&e.to===ids.bloom),'Twist → Bloom (spliced)');
    await (await reveal(page.locator('.library-node[data-type="palette"]'))).click();
    g=await layer0();const palette=g.nodes.find(n=>n.type==='palette');
    assert.ok(g.edges.some(e=>e.from===twist.id&&e.to===palette.id)&&g.edges.some(e=>e.from===palette.id&&e.to===ids.bloom),'Twist → Palette → Bloom');
    await page.locator('[data-property="palettePreset"] [data-value="Fire"]').click();
    assert.equal((await layer0()).nodes.find(n=>n.id===palette.id).props.stops[1].c,'#c92a2a');
    {const stopsOf=async()=>(await layer0()).nodes.find(n=>n.id===palette.id).props.stops,n0=(await stopsOf()).length,ramp=page.locator('.pal-ramp'),box=await ramp.boundingBox();
      await page.mouse.click(box.x+box.width*.37,box.y+box.height/2);assert.equal((await stopsOf()).length,n0+1,'Clicking the ramp adds a colour');
      const st=page.locator('.pal-stop').nth(1),sb=await st.boundingBox();await page.mouse.move(sb.x+sb.width/2,sb.y+sb.height/2);await page.mouse.down();await page.mouse.move(sb.x+sb.width/2,sb.y+80,{steps:5});await page.mouse.up();
      assert.equal((await stopsOf()).length,n0,'Dragging a stop off the ramp removes it');
      await page.locator('.pal-auto').first().click();assert.equal((await stopsOf())[0].auto,true,'Per-colour Auto toggles');
      const c0=await page.evaluate(()=>getComputedStyle(document.querySelectorAll('.pal-stop')[0]).backgroundColor);await page.waitForTimeout(2500);
      assert.notEqual(await page.evaluate(()=>getComputedStyle(document.querySelectorAll('.pal-stop')[0]).backgroundColor),c0,'An Auto colour drifts');
      await page.locator('.pal-auto').first().click();}
    await lit(.3);

    // 4. Deformers change the real render.
    await page.evaluate(()=>pro.pause(true));
    for(let i=0;i<3;i++)await page.evaluate(()=>pro.draw());
    const before=await pixels();
    await page.evaluate(id=>pro.setProperty(id,'amount',100),twist.id);for(let i=0;i<3;i++)await page.evaluate(()=>pro.draw());
    assert.ok(difference(before,await pixels())>.2,'Twist changes the rendered output');
    await page.evaluate(()=>pro.pause(false));

    // 5. Drag a wire from an LFO onto the Twist node body, pick the knob in the port menu.
    const lfo=await page.evaluate(()=>pro.addNode('oscillator',40,330));
    await page.evaluate(()=>{document.getElementById('fit').click();});await page.waitForTimeout(150);
    const out=page.locator(`.port.out[data-node="${lfo}"]`),target=page.locator(`.node[data-id="${twist.id}"] .node-head`);
    const ob=await out.boundingBox(),tb=await target.boundingBox();
    await page.mouse.move(ob.x+ob.width-3,ob.y+ob.height/2);await page.mouse.down();
    await page.mouse.move(tb.x+tb.width/2,tb.y+tb.height/2,{steps:8});await page.mouse.up();
    g=await layer0();assert.ok(g.edges.some(e=>e.from===lfo&&e.to===twist.id&&e.input==='amount'),'Single-knob node connects directly');
    // Multi-knob target: the port menu asks which knob.
    const bloomHead=await page.locator(`.node[data-id="${ids.bloom}"] .node-head`).boundingBox(),ob2=await out.boundingBox();
    await page.mouse.move(ob2.x+ob2.width-3,ob2.y+ob2.height/2);await page.mouse.down();
    await page.mouse.move(bloomHead.x+bloomHead.width/2,bloomHead.y+bloomHead.height/2,{steps:8});await page.mouse.up();
    await page.locator('.port-menu button[data-port="bloom"]').click();
    g=await layer0();assert.ok(g.edges.some(e=>e.from===lfo&&e.to===ids.bloom&&e.input==='bloom'),'Port menu connects LFO → Bloom amount');
    assert.ok(g.edges.some(e=>e.from===lfo&&e.to===twist.id),'An output can feed several inputs');
    assert.equal(await page.locator(`.port.in[data-node="${twist.id}"][data-port="amount"].connected`).count(),1,'Driven port appears on the card');

    // 5b. Numbers can also drive the emitter's own option knobs (input opt_<id>); the card labels the port.
    await page.evaluate(([l,e])=>pro.connect(l,'value',e,'opt_pCircleInner'),[lfo,ids.emitter]);
    assert.equal(await page.locator(`.port.in[data-node="${ids.emitter}"][data-port="opt_pCircleInner"]`).textContent(),'Inner R');

    // 6. Wire click removes it; deleting a chain node heals the chain.
    const nWires=(await layer0()).edges.length;
    const wp=await page.evaluate(()=>{const w=document.querySelector('.wire.number'),q=w.getPointAtLength(w.getTotalLength()*.12),m=w.getScreenCTM();return {x:q.x*m.a+m.e,y:q.y*m.d+m.f};});
    await page.mouse.click(wp.x,wp.y);
    assert.equal((await layer0()).edges.length,nWires-1,'Clicking a wire removes it');
    await page.evaluate(id=>pro.select(id),palette.id);await page.keyboard.press('Delete');
    g=await layer0();assert.ok(g.edges.some(e=>e.from===twist.id&&e.to===ids.bloom),'Deleting Palette reconnects Twist → Bloom');

    // 6a. Press-and-hold on a node title detaches it and heals the chain; Tab over a wire searches and splices a node in.
    const pal2=await page.evaluate(id=>{pro.select(id);return pro.addNode('palette');},twist.id);
    const ph=await page.locator(`.node[data-id="${pal2}"] .node-head`).boundingBox();
    await page.mouse.move(ph.x+20,ph.y+ph.height/2);await page.mouse.down();await page.waitForTimeout(500);
    await page.mouse.move(ph.x+20,ph.y+160,{steps:6});await page.mouse.up();
    g=await layer0();assert.ok(!g.edges.some(e=>e.from===pal2||e.to===pal2)&&g.edges.some(e=>e.from===twist.id&&e.to===ids.bloom),'Hold-drag detaches and heals');
    await page.evaluate(id=>pro.select(id),pal2);await page.keyboard.press('Delete');
    const mid=await page.evaluate(([a,b])=>{const w=document.querySelector(`.wire[data-from="${a}"][data-to="${b}"]`),q=w.getPointAtLength(w.getTotalLength()/2),m=w.getScreenCTM();return {x:q.x*m.a+m.e,y:q.y*m.d+m.f};},[twist.id,ids.bloom]);
    await page.mouse.move(mid.x,mid.y);await page.keyboard.press('Tab');await page.keyboard.type('jitter');await page.keyboard.press('Enter');
    g=await layer0();const jit=g.nodes.find(n=>n.type==='jitter');
    assert.ok(jit&&g.edges.some(e=>e.from===twist.id&&e.to===jit.id)&&g.edges.some(e=>e.from===jit.id&&e.to===ids.bloom),'Tab search splices into the wire');
    await page.evaluate(id=>pro.select(id),jit.id);await page.keyboard.press('Delete');

    // 6b. Dragging a loose node onto a wire wedges it in; a Palette takes an image (Bloom output) and blends over it.
    const pal3=await page.evaluate(id=>{pro.select(null);const b=pro.getProject().layers[0].nodes.find(n=>n.id===id);return pro.addNode('palette',b.x+40,b.y+200);},ids.bloom);
    const bo=await page.evaluate(([a,b])=>{const w=document.querySelector(`.wire[data-from="${a}"][data-to="${b}"]`),q=w.getPointAtLength(w.getTotalLength()/2),m=w.getScreenCTM();return {x:q.x*m.a+m.e,y:q.y*m.d+m.f};},[ids.bloom,ids.output]);
    const p3=await page.locator(`.node[data-id="${pal3}"] .node-head`).boundingBox();
    await page.mouse.move(p3.x+20,p3.y+p3.height/2);await page.mouse.down();await page.mouse.move(p3.x+30,p3.y+p3.height/2,{steps:2});
    await page.mouse.move(bo.x+25,bo.y-40,{steps:8});assert.ok(await page.locator('.wire.wedge').count(),'Target wire highlights while the node body (not the cursor) is over it');await page.mouse.up();
    g=await layer0();assert.ok(g.edges.some(e=>e.from===ids.bloom&&e.to===pal3)&&g.edges.some(e=>e.from===pal3&&e.to===ids.output),'Dropping a node on a wire wedges it in');
    for(const blend of ['normal','multiply','screen','hue']){await page.evaluate(([id,b])=>{pro.setProperty(id,'blend',b);pro.draw();},[pal3,blend]);
      assert.deepEqual(await page.evaluate(()=>pro.stats().errors),[],`Palette (${blend}) recolors an image`);}
    assert.ok(await page.evaluate(()=>pro.pixels())>0,'Blended palette image is visible');
    // Opacity makes the recolored result see-through (alpha scales, colors stay).
    {const sum=o=>page.evaluate(async([id,o])=>{pro.setProperty(id,'blend','normal');pro.setProperty(id,'opacity',o);await new Promise(r=>setTimeout(r,600));pro.draw();return pro.pixels();},[pal3,o]);
     await page.evaluate(()=>pro.pause(true));const full=await sum(1),faint=await sum(.25);
     assert.ok(faint<full*.6,'Palette Opacity fades the result: '+full.toFixed(2)+' → '+faint.toFixed(2));await sum(1);await page.evaluate(()=>pro.pause(false));}
    // Each colour has its own opacity (the boxes under the stops); the legacy Low opacity knob is gone.
    {await page.evaluate(id=>pro.select(id),pal3);assert.equal(await page.locator('[data-property=fade]').count(),0,'No legacy Low opacity knob');
     const lum=()=>page.evaluate(async()=>{let s=0;for(let i=0;i<4;i++){pro.draw();s+=pro.pixels();await new Promise(r=>setTimeout(r,60));}return s/4;});
     const before=await lum(),n=await page.locator('.pal-op').count();assert.ok(n>=2,'Every stop has an opacity box');
     for(let i=1;i<n;i++){const o=page.locator(`.pal-op[data-index="${i}"]`);await o.click();await o.fill('10');await o.press('Enter');}
     const st=await page.evaluate(id=>pro.getProject().layers[0].nodes.find(n=>n.id===id).props.stops,pal3);
     assert.ok(st.slice(1).every(x=>x.a===.1),'Stop opacity is stored: '+JSON.stringify(st));
     assert.ok(await lum()<before*.7,'Lower stop opacity fades the colours');
     }
    await page.evaluate(id=>pro.select(id),pal3);await page.keyboard.press('Delete');

    // 6c. Audio: a file plays through the speakers; mic input is analysed but muted; a file afterwards is audible again.
    await page.locator('#audioName').click();assert.equal(await page.evaluate(()=>pro.stats().selected),ids.audio,'Source label opens the Audio node');
    await page.locator('#mic').click();await page.waitForFunction(()=>pro.stats().audio.input==='mic');
    assert.equal((await page.evaluate(()=>pro.stats().audio)).monitor,0,'Mic is not sent to the speakers');
    await page.locator('#mic').click();await page.waitForFunction(()=>!pro.stats().audio.input);

    // 6d. Audio EQ in the audio wire reshapes what follows it: a silenced EQ gives an Audio band of 0, the raw Audio node does not.
    const [eq,band]=await page.evaluate(([a,e,b])=>{const eq=pro.addNode('spectrum',40,500),band=pro.addNode('audio',250,500);pro.setProperty(eq,'gain',0);
      pro.connect(a,'audio',eq,'audio');pro.connect(eq,'audio',e,'audio');pro.connect(eq,'audio',band,'audio');pro.connect(band,'value',b,'bloom');pro.connect(a,'bass',b,'edge');return [eq,band];},[ids.audio,ids.emitter,ids.bloom]);
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(id=>pro.value(id),band),0,'EQ output is silent');
    assert.ok(await page.evaluate(id=>pro.value(id),ids.audio)>0,'Audio node level is live');
    await page.evaluate(([eq,band])=>{for(const id of [band,eq]){pro.select(id);document.getElementById('deleteNode').click();}},[eq,band]);
    assert.ok((await layer0()).edges.some(e=>e.from===ids.audio&&e.to===ids.emitter&&e.input==='audio'),'Deleting the EQ heals the audio wire');

    // 6b. Webcam deformer runs the original camera feature on one shared stream; removing it stops the camera.
    const cam=await page.evaluate(id=>{pro.select(id);return pro.addNode('webcam');},twist.id);
    await page.waitForFunction(id=>pro.engine(id).w.camActive&&pro.engine(id).w.camColors,ids.emitter,{timeout:15000});
    await page.evaluate(id=>pro.select(id),cam);await page.keyboard.press('Delete');
    await page.waitForFunction(id=>!pro.engine(id).w.camActive,ids.emitter,{timeout:5000});

    // 6e. Camera input gives the live picture (no renderer of its own); its brightness number drives knobs.
    await page.evaluate(()=>pro.importProject({format:'audiograph-pro',version:3,layers:[{id:'L1',name:'Cam',visible:true,opacity:1,blend:'source-over',
      nodes:[{id:'a',type:'audioIn',x:0,y:0,props:{}},{id:'c',type:'camera',x:200,y:0,props:{}},{id:'m',type:'map',x:200,y:200,props:{}},{id:'b',type:'bloom',x:400,y:0,props:{}},{id:'out',type:'output',x:600,y:0,props:{}}],
      edges:[{from:'a',out:'audio',to:'c',input:'audio'},{from:'c',out:'shape',to:'b',input:'image'},{from:'c',out:'brightness',to:'m',input:'value'},{from:'m',out:'value',to:'b',input:'bloom'},{from:'b',out:'image',to:'out',input:'image'}]}]}));
    await lit(.05,25000);await page.waitForFunction(()=>pro.value('m')>0,null,{timeout:10000});
    assert.ok(!(await page.evaluate(()=>Object.keys(pro.stats().engines))).includes('c'),'Camera is an input, not an engine');
    // 6f. Camera image → WebGPU particles emit: the sim spawns from the picture.
    await page.evaluate(()=>pro.importProject({format:'audiograph-pro',version:11,layers:[{id:'L1',name:'Emit',visible:true,opacity:1,blend:'source-over',
      nodes:[{id:'a',type:'audioIn',x:0,y:0,props:{}},{id:'c',type:'camera',x:200,y:0,props:{}},{id:'g',type:'gpuParticles',x:400,y:0,props:{}},{id:'out',type:'output',x:600,y:0,props:{}}],
      edges:[{from:'a',out:'audio',to:'g',input:'audio'},{from:'c',out:'image',to:'g',input:'emit'},{from:'g',out:'shape',to:'out',input:'image'}]}]}));
    await page.waitForFunction(()=>pro.engine('g')?.w?.simEmitterData?.kind==='image',null,{timeout:20000});
    // 6g. A v10 camera that fed a deformer keeps the layer alive through a particle emitter.
    const v10=await page.evaluate(()=>pro.validate({format:'audiograph-pro',version:10,layers:[{id:'L',name:'L',visible:true,opacity:1,blend:'source-over',nodes:[{id:'a',type:'audioIn',x:0,y:0,props:{}},{id:'c',type:'camera',x:0,y:0,props:{render:'lines'}},{id:'d',type:'twist',x:0,y:0,props:{}},{id:'out',type:'output',x:0,y:0,props:{}}],
      edges:[{from:'a',out:'audio',to:'c',input:'audio'},{from:'c',out:'shape',to:'d',input:'shape'},{from:'d',out:'shape',to:'out',input:'image'}]}]}));
    assert.deepEqual(v10.layers[0].edges.filter(e=>e.to==='c_particles'||e.from==='c_particles').map(e=>e.from+'.'+e.out+'>'+e.to+'.'+e.input).sort(),['a.audio>c_particles.audio','c.image>c_particles.emit','c_particles.shape>d.shape']);
    // 6h. Swapping the 3D object under a Cloner keeps drawing (idle helper engines no longer hold the fade), and Ripple bends the clones.
    await page.evaluate(()=>pro.importProject({format:'audiograph-pro',version:11,layers:[{id:'L1',name:'Cl',visible:true,opacity:1,blend:'source-over',
      nodes:[{id:'a',type:'audioIn',x:0,y:0,props:{}},{id:'o',type:'waveform3d',x:200,y:0,props:{}},{id:'cl',type:'cloner',x:400,y:0,props:{}},{id:'out',type:'output',x:600,y:0,props:{}}],
      edges:[{from:'a',out:'audio',to:'cl',input:'audio'},{from:'o',out:'object',to:'cl',input:'object'},{from:'cl',out:'shape',to:'out',input:'image'}]}]}));
    await lit(.05,25000);
    await page.evaluate(()=>pro.setProperty('o','mode','knot'));await page.waitForTimeout(600);
    const drawn=await page.evaluate(async()=>{const before=pro.pixels();let changed=0;for(let i=0;i<8;i++){await new Promise(r=>setTimeout(r,150));if(Math.abs(pro.pixels()-before)>.001)changed++;}return changed;});
    assert.ok(drawn>2,'Preview keeps drawing after swapping the Cloner object: '+drawn);
    // 6i. Light: cast shadows and a shadow-catching floor render without WebGPU errors; the floor adds lit pixels.
    {const lightScene=props=>page.evaluate(props=>pro.importProject({format:'audiograph-pro',version:11,layers:[{id:'L1',name:'Lit',visible:true,opacity:1,blend:'source-over',
        nodes:[{id:'a',type:'audioIn',x:0,y:0,props:{}},{id:'o',type:'waveform3d',x:200,y:0,props:{mode:'cube'}},{id:'cl',type:'cloner',x:400,y:0,props:{countX:4,countY:1,countZ:4}},{id:'li',type:'light',x:600,y:0,props},{id:'out',type:'output',x:800,y:0,props:{}}],
        edges:[{from:'a',out:'audio',to:'cl',input:'audio'},{from:'o',out:'object',to:'cl',input:'object'},{from:'cl',out:'shape',to:'li',input:'shape'},{from:'li',out:'shape',to:'out',input:'image'}]}]}),props);
      await lightScene({shadow:80,floor:0});await lit(.05,25000);await page.waitForTimeout(1500);const bare=await page.evaluate(()=>pro.pixels());
      await page.evaluate(()=>pro.setProperty('li','floor',90));await page.waitForTimeout(1500);
      const floored=await page.evaluate(()=>({px:pro.pixels(),errors:pro.stats().errors}));
      assert.deepEqual(floored.errors,[],'Shadows and floor render without errors');
      assert.ok(floored.px>bare*1.2,'The floor catches light: '+bare+' → '+floored.px);
      // Nothing rotates by default: auto orbit, orbit with sound and clone spin start at 0.
      const turn=await page.evaluate(()=>{const d=pro.engine('cl').w.document;return ['pG3Orbit','pG3OrbitSnd','pG3Spin'].map(id=>d.getElementById(id)?.value);});
      assert.deepEqual(turn,['0','0','0'],'Cloner does not turn on its own');
      // Viewport camera: dragging the preview orbits the 3D camera natively, double-click resets, undo restores.
      const box=await page.locator('#preview').boundingBox(),cx=box.x+box.width/2,cy=box.y+box.height/2;
      await page.mouse.move(cx,cy);await page.mouse.down();await page.mouse.move(cx+100,cy+40,{steps:5});await page.mouse.up();
      const orb=await page.evaluate(()=>({view:pro.getProject().layers[0].view,so:(({vYaw,vPit})=>({vYaw,vPit}))(pro.engine('cl').w.simOpt)}));
      assert.ok(orb.view&&orb.view.yaw<-20&&orb.view.pit>5&&!orb.view.px,'Drag orbits a 3D layer: '+JSON.stringify(orb.view));
      await page.waitForTimeout(200);
      const so=await page.evaluate(()=>{const s=pro.engine('cl').w.simOpt;return [s.vYaw,s.vPit];});
      assert.deepEqual(so,[orb.view.yaw,orb.view.pit],'The Cloner camera follows the view');
      await page.mouse.dblclick(cx,cy);assert.equal((await project()).layers[0].view,undefined,'Double-click resets the view');
      await page.evaluate(()=>pro.undo());assert.ok((await project()).layers[0].view?.yaw<-20,'Undo restores the view');}
    // 6j. 2D layers: drag pans the picture, the wheel zooms toward the pointer, and the view is saved with the project.
    {await page.evaluate(()=>pro.importProject({format:'audiograph-pro',version:2,layers:[{id:'L1',name:'Flat',visible:true,opacity:1,blend:'source-over',
        nodes:[{id:'bg',type:'background',x:0,y:0,props:{fill:'flat',c1:'#ff00aa',c2:'#000000'}},{id:'out',type:'output',x:400,y:0,props:{}}],
        edges:[{from:'bg',out:'image',to:'out',input:'image'}]}]}));
      await page.waitForTimeout(400);
      const box=await page.locator('#preview').boundingBox(),cx=box.x+box.width/2,cy=box.y+box.height/2;
      await page.mouse.move(cx,cy);await page.mouse.down();await page.mouse.move(cx+box.width/4,cy,{steps:4});await page.mouse.up();
      const v=(await project()).layers[0].view;assert.ok(Math.abs(v.px-.5)<.05&&!v.yaw,'Drag pans a 2D layer: '+JSON.stringify(v));
      await page.waitForTimeout(300);
      const left=await page.evaluate(()=>Array.from(document.getElementById('preview').getContext('2d').getImageData(20,270,1,1).data));
      assert.ok(left[0]<20,'The panned picture uncovers the left edge: '+left);
      await page.mouse.move(cx,cy);await page.mouse.wheel(0,-300);await page.waitForTimeout(500);
      const z=(await project()).layers[0].view;assert.ok(z.zm>1.3,'Wheel zooms: '+JSON.stringify(z));
      const saved=await page.evaluate(()=>pro.validate(pro.getProject()).layers[0].view);assert.deepEqual(saved,z,'The view is saved with the project');}

    // 7. Post FX run on images without any emitter (background → kaleido → output) via a helper engine.
    await page.evaluate(()=>pro.importProject({format:'audiograph-pro',version:2,layers:[{id:'L1',name:'Bg',visible:true,opacity:1,blend:'source-over',
      nodes:[{id:'bg',type:'background',x:0,y:0,props:{fill:'radial',c1:'#000000',c2:'#ff00aa'}},{id:'gr',type:'grade',x:200,y:0,props:{hue:120,saturation:100}},{id:'out',type:'output',x:400,y:0,props:{}}],
      edges:[{from:'bg',out:'image',to:'gr',input:'image'},{from:'gr',out:'image',to:'out',input:'image'}]}]}));
    await page.waitForFunction(()=>Object.keys(pro.stats().engines).includes('__fx')&&pro.stats().engines.__fx.status==='ready',null,{timeout:30000});
    await page.waitForTimeout(300);
    const rgb=await page.evaluate(()=>Array.from(document.getElementById('preview').getContext('2d').getImageData(480,270,1,1).data));
    assert.ok(rgb[1]>rgb[0],'Color correct hue-shifted magenta toward green: '+rgb);

    // 7b. Corner pin warps the frame: pulling the top-left corner in leaves that corner empty.
    await page.evaluate(()=>pro.importProject({format:'audiograph-pro',version:2,layers:[{id:'L1',name:'Pin',visible:true,opacity:1,blend:'source-over',
      nodes:[{id:'bg',type:'background',x:0,y:0,props:{fill:'flat',c1:'#ff00aa',c2:'#000000'}},{id:'pin',type:'cornerPin',x:200,y:0,props:{tlx:40,tly:40}},{id:'out',type:'output',x:400,y:0,props:{}}],
      edges:[{from:'bg',out:'image',to:'pin',input:'image'},{from:'pin',out:'image',to:'out',input:'image'}]}]}));
    await page.evaluate(()=>pro.draw());
    const at=(x,y)=>page.evaluate(([x,y])=>Array.from(document.getElementById('preview').getContext('2d').getImageData(x,y,1,1).data),[x,y]);
    assert.ok((await at(20,20))[0]<20&&(await at(900,500))[0]>200,'Corner pin moves the top-left corner');

    // 8. Stage-1 (version 1) projects still import; unsafe or invalid data is rejected.
    const v1={format:'audiograph-pro',version:1,layers:[{id:'a',name:'Old',visible:true,opacity:1,nodes:[
      {id:'e',type:'emitter',x:0,y:0,props:{mode:'circle',drive:.5,energy:1,size:1,hue:0}},{id:'o',type:'output',x:200,y:0,props:{}}],edges:[{from:'e',out:'image',to:'o',input:'image'}]}]};
    const migrated=await page.evaluate(p=>pro.importProject(p),v1);
    assert.equal(migrated.version,14);assert.equal(migrated.layers[0].edges[0].out,'shape');assert.equal(migrated.layers[0].nodes[0].type,'waveform2d');
    // Version 2 emitters become Input / Emitter nodes; a camera-sourced Video becomes a Camera node, EQ wires become audio wires.
    const v2=await page.evaluate(()=>pro.validate({format:'audiograph-pro',version:2,layers:[{id:'a',name:'x',visible:true,opacity:1,blend:'screen',nodes:[{id:'e',type:'emitter',x:0,y:0,props:{mode:'video',chips:{'0':'Camera'}}},{id:'f',type:'emitter',x:0,y:0,props:{mode:'pixelwarp'}},{id:'q',type:'spectrum',x:0,y:0,props:{}},{id:'o',type:'output',x:0,y:0,props:{}}],edges:[{from:'q',out:'spectrum',to:'e',input:'spectrum'},{from:'e',out:'shape',to:'o',input:'image'}]}]}));
    assert.deepEqual(v2.layers[0].nodes.slice(0,2).map(n=>[n.type,n.props.warp]),[['camera','wave'],['image','wave']]);
    assert.equal(v2.layers[0].edges[0].input,'audio');
    // Version 3 Geometry nodes fold into the renderer they follow.
    const v3=await page.evaluate(()=>pro.validate({format:'audiograph-pro',version:3,layers:[{id:'a',name:'x',visible:true,opacity:1,blend:'screen',nodes:[
      {id:'w',type:'waveform2d',x:0,y:0,props:{mode:'circle'}},{id:'l',type:'lines',x:0,y:0,props:{thick:4}},{id:'s',type:'symmetry',x:0,y:0,props:{mode:'r6',gap:10}},{id:'o',type:'oscillator',x:0,y:0,props:{}},{id:'out',type:'output',x:0,y:0,props:{}}],
      edges:[{from:'w',out:'shape',to:'l',input:'shape'},{from:'l',out:'shape',to:'s',input:'shape'},{from:'o',out:'value',to:'l',input:'thick'},{from:'s',out:'shape',to:'out',input:'image'}]}]}));
    const w3=v3.layers[0].nodes.find(n=>n.id==='w');
    const s3=v3.layers[0].nodes.find(n=>n.type==='symmetry');
    assert.deepEqual([v3.layers[0].nodes.length,w3.props.thick,w3.props.symmetry,s3?.props],[4,4,undefined,{mode:'r6',gap:10}],'Geometry folded, symmetry kept as a Symmetry node');
    assert.deepEqual(v3.layers[0].edges.map(e=>[e.from,e.to,e.input]).sort(),[['o','w','thick'],['w',s3.id,'shape'],[s3.id,'out','image']].sort(),'Edges retargeted');
    // Version 6: spin / symmetry / mirror on a renderer become Spin, Symmetry and Mirror nodes after it; wires and autos follow.
    const v6=await page.evaluate(()=>pro.validate({format:'audiograph-pro',version:6,layers:[{id:'a',name:'x',visible:true,opacity:1,blend:'screen',nodes:[
      {id:'w',type:'waveform2d',x:0,y:0,props:{mode:'circle',spin:-2,speed:1.5,symmetry:'r4',flipH:true},auto:['symGap']},{id:'o',type:'oscillator',x:0,y:0,props:{}},{id:'out',type:'output',x:0,y:0,props:{}}],
      edges:[{from:'o',out:'value',to:'w',input:'spin'},{from:'w',out:'shape',to:'out',input:'image'}]}]}));
    const n6=t=>v6.layers[0].nodes.find(n=>n.type===t),e6=v6.layers[0].edges;
    assert.deepEqual([n6('symmetry')?.props,n6('mirror')?.props,n6('spin')?.props,n6('symmetry')?.auto,n6('waveform2d').props.spin],
      [{mode:'r4',gap:0},{flipH:true,flipV:false,reflect:false},{spin:2,dir:'left',speed:1.5},['gap'],undefined],'Motion props moved into nodes');
    assert.ok(e6.some(e=>e.from==='o'&&e.to===n6('spin').id&&e.input==='spin')&&e6.some(e=>e.from===n6('spin').id&&e.to==='out'),'Motion wires follow');
    const sd=await page.evaluate(async()=>{const {applyShapeNode}=await import('./graph.js');const d=p=>applyShapeNode('spin',{speed:1,...p},{})._spinDir;return [d({spin:2,dir:'right'}),d({spin:2,dir:'left'})];});
    assert.deepEqual(sd,[1,-1],'Spin right / Spin left turn opposite ways');
    const r6=await page.evaluate(async p=>{pro.importProject(p);for(let i=0;i<6;i++){pro.draw();await new Promise(r=>requestAnimationFrame(r));}return pro.stats().errors;},v6);
    assert.deepEqual(r6,[],'Spin / Symmetry / Mirror nodes render');
    // Version 8: Boids / Ferrofluid become Particles / Fluid; Flocking nodes are removed and the chain heals.
    const v7=await page.evaluate(()=>pro.validate({format:'audiograph-pro',version:7,layers:[{id:'a',name:'x',visible:true,opacity:1,blend:'screen',nodes:[
      {id:'b',type:'gpuParticles',x:0,y:0,props:{mode:'simboids'}},{id:'f',type:'flocking',x:0,y:0,props:{cohesion:100}},{id:'r',type:'gpuParticles',x:0,y:0,props:{mode:'simferro'}},{id:'out',type:'output',x:0,y:0,props:{}}],
      edges:[{from:'b',out:'shape',to:'f',input:'shape'},{from:'f',out:'shape',to:'out',input:'image'}]}]}));
    assert.deepEqual([v7.layers[0].nodes.map(n=>n.props.mode||n.type),v7.layers[0].edges.map(e=>[e.from,e.to])],[['simparticles','simfluid','output'],[['b','out']]],'v8 retires Boids / Ferrofluid / Flocking');
    // Templates and Autopilot build the nodes too.
    const tm=await page.evaluate(()=>{pro.loadTemplate('Glass');const a=pro.getProject().layers[0].nodes.map(n=>n.type);pro.autopilot.create('kaleidoscope spiral, fast spin');const b=pro.getProject().layers.flatMap(g=>g.nodes.map(n=>n.type));return [a.includes('symmetry'),b.includes('symmetry'),b.includes('spin')];});
    assert.deepEqual(tm,[true,true,true],'Templates and Autopilot add Symmetry / Spin nodes');
    // Auto knobs: only number knobs (and renderer options), saved with the node.
    const auto=await page.evaluate(()=>{const g={format:'audiograph-pro',version:4,layers:[{id:'a',name:'x',visible:true,opacity:1,blend:'screen',nodes:[{id:'w',type:'waveform2d',x:0,y:0,props:{mode:'circle'},auto:['thick','opt:pSimDrag','mode','nope']}],edges:[]}]};return pro.validate(g).layers[0].nodes[0].auto;});
    assert.deepEqual(auto,['thick','opt:pSimDrag'],'Auto knob list sanitised');
    for(const bad of [{opts:{customFnX:'alert(1)'}},{mode:'nope'},{opts:{['a'.repeat(50)]:1}}]){
      const r=await page.evaluate(([v1,bad])=>{try{pro.validate({...v1,layers:[{...v1.layers[0],nodes:[{...v1.layers[0].nodes[0],props:{mode:'circle',...bad}},v1.layers[0].nodes[1]]}]});return 'accepted';}catch(e){return e.message;}},[v1,bad]);
      assert.notEqual(r,'accepted',JSON.stringify(bad));
    }

    // 8b. Data inputs give live 0–1 numbers; the Computer node reads the local helper when it runs.
    const feed=require('child_process').spawn(process.execPath,[path.join(root,'pro','tools','computer-feed.mjs'),'7798'],{stdio:'ignore'});
    try{
      await page.waitForTimeout(1500);
      const data=await page.evaluate(async()=>{const ids={};for(const t of ['computer','clock','pointer'])ids[t]=pro.addNode(t,40,40);
        pro.setProperty(ids.computer,'source','helper');pro.setProperty(ids.computer,'port',7798);pro.setProperty(ids.computer,'smooth',0);pro.setProperty(ids.computer,'range','absolute');
        for(let i=0;i<30;i++){pro.draw();await new Promise(r=>setTimeout(r,100));}
        return {ids,cpu:pro.outputs?.(ids.computer),clock:pro.outputs?.(ids.clock),ptr:pro.outputs?.(ids.pointer)};});
      for(const [k,o] of Object.entries({cpu:data.cpu,clock:data.clock,ptr:data.ptr})){assert.ok(o&&Object.values(o).every(v=>v>=0&&v<=1),k+' outputs are 0–1: '+JSON.stringify(o));}
      assert.ok(data.cpu.cpu>0&&data.cpu.core>=data.cpu.cpu-.05&&data.cpu.memory>0&&'activity' in data.cpu,'Helper CPU, busiest core, memory and activity read: '+JSON.stringify(data.cpu));
      // Auto range stretches each reading to its recent low–high; outputs stay 0–1.
      const auto=await page.evaluate(async id=>{pro.setProperty(id,'range','auto');const seen=[];for(let i=0;i<15;i++){pro.draw();seen.push(pro.outputs(id));await new Promise(r=>setTimeout(r,100));}return seen;},data.ids.computer);
      assert.ok(auto.every(o=>Object.values(o).every(v=>v>=0&&v<=1)),'Auto-ranged outputs are 0–1');
      await page.evaluate(id=>pro.select(id),data.ids.computer);await page.waitForTimeout(500);
      assert.match(await page.locator('#properties .data-status').textContent(),/helper connected/i);
      assert.equal(await page.locator('#properties .live-value .meter').count(),8,'Eight Computer meters');
      for(const id of Object.values(data.ids))await page.evaluate(id=>{pro.select(id);},id),await page.locator('#deleteNode').click();
    }finally{feed.kill();}
    // Panels resize by dragging their borders and hide on double-click; transport uses icons; Detach sits in the middle.
    {const lib0=(await page.locator('.library').boundingBox()).width,g=await page.locator('.gutter[data-resize=library]').boundingBox();
      await page.mouse.move(g.x+3,g.y+200);await page.mouse.down();await page.mouse.move(g.x+83,g.y+200,{steps:5});await page.mouse.up();
      assert.ok(Math.abs((await page.locator('.library').boundingBox()).width-(lib0+80))<4,'Dragging the library border widens it');
      const pv0=(await page.locator('#previewWrap').boundingBox()).height,r=await page.locator('.gutter-row').boundingBox();
      await page.mouse.move(r.x+300,r.y+2);await page.mouse.down();await page.mouse.move(r.x+300,r.y-60,{steps:5});await page.mouse.up();
      assert.ok((await page.locator('#previewWrap').boundingBox()).height<pv0-40,'Dragging the preview border shrinks the preview');
      await page.locator('.gutter[data-resize=inspector]').dblclick();
      assert.ok(await page.evaluate(()=>pro.layout().hidden.inspector)&&(await page.locator('.inspector').boundingBox()).width<2,'Double-click hides properties');
      await page.locator('.gutter[data-resize=inspector]').dblclick();assert.ok((await page.locator('.inspector').boundingBox()).width>200,'Double-click brings properties back');
      assert.equal(await page.locator('#stop').count(),0,'No Stop button: Play/Pause is enough');for(const id of ['play','record','exportVideo','snap'])assert.equal(await page.locator(`#${id} svg`).count(),1,id+' has an icon');
      assert.match(await page.locator('#output').textContent(),/Detach/);
      const t=await page.locator('.transport').boundingBox(),d=await page.locator('#output').boundingBox(),sp=await page.locator('#spectrum').boundingBox();
      assert.ok(Math.abs(sp.x+sp.width/2-(t.x+t.width/2))<t.width*.05&&d.x+d.width>t.x+t.width*.85,'Spectrum centred, Detach on the right');assert.equal(await page.locator('#audioMeter').count(),0,'No level bar');
      await page.evaluate(()=>{localStorage.removeItem('agpro.layout');});}
    // Two-finger trackpad scroll pans the graph vertically (pixel deltas), pinch zooms.
    {const vp=await page.locator('#graphViewport').boundingBox(),before=await page.evaluate(()=>pro.view());
      await page.evaluate(([x,y])=>document.getElementById('graphViewport').dispatchEvent(new WheelEvent('wheel',{deltaY:37.5,deltaMode:0,clientX:x,clientY:y,bubbles:true,cancelable:true})),[vp.x+50,vp.y+50]);
      const after=await page.evaluate(()=>pro.view());assert.ok(after.y<before.y&&after.zoom===before.zoom,'Trackpad pans vertically '+JSON.stringify([before,after]));
      await page.evaluate(([x,y])=>document.getElementById('graphViewport').dispatchEvent(new WheelEvent('wheel',{deltaY:-10,ctrlKey:true,deltaMode:0,clientX:x,clientY:y,bubbles:true,cancelable:true})),[vp.x+50,vp.y+50]);
      assert.ok((await page.evaluate(()=>pro.view())).zoom>after.zoom,'Pinch zooms');}

    // 9. Templates and layers: every template renders without errors; layers add, blend and delete.
    const pickTpl=async v=>{await page.locator('#templates').click();await page.locator(`#templateMenu .tpl-row[data-value="${v}"] .tpl-name`).click();};
    for(const t of await page.evaluate(()=>pro.templates)){
      await pickTpl(t);await lit(.05,25000).catch(async()=>assert.fail(`${t}: ${JSON.stringify(await page.evaluate(()=>pro.stats().errors))}`));
    }
    {const t=await page.evaluate(()=>[pro.templates.includes('Cloned'),[...document.querySelectorAll('#templateMenu .tpl-group-label')].map(g=>g.textContent)]);
     assert.ok(t[0],'The Cloned scene is a template');assert.deepEqual(t[1],['Audiograph presets'],'Only Audiograph presets until a user template is saved');}
    await pickTpl('Cloned');await lit(.05,25000);assert.ok((await layer0()).nodes.some(n=>n.type==='cloner'&&n.props.layout==='network'),'Cloned scene loads');
    {const r=await page.evaluate(async()=>{const L=pro.getProject().layers[0],lk=L.nodes.find(n=>n.type==='links'),cl=L.nodes.find(n=>n.type==='cloner');
       pro.select(lk.id);const knobs=[...document.querySelectorAll('#properties [data-property]')].map(k=>k.dataset.property);
       const P=pro.getProject();P.layers[0].nodes.find(n=>n.id===lk.id).props.width=4.5;pro.importProject(P,'links');await new Promise(r=>setTimeout(r,1200));
       return {knobs,w:+pro.engine(cl.id).w.document.getElementById('pG3LinkW')?.value};});
     assert.ok(['width','glow','pulse'].every(k=>r.knobs.includes(k)),'Links has width, glow and sound pulse: '+r.knobs);assert.equal(r.w,4.5,'Link width reaches the cloner');}
    // Random effector: scale, rotation and position on each axis; an old single Tilt turns every axis.
    {const r=await page.evaluate(async()=>{
      const P=pro.validate({format:'audiograph-pro',version:11,layers:[{id:'R',name:'R',visible:true,opacity:1,blend:'source-over',nodes:[
        {id:'a',type:'audioIn',x:0,y:0,props:{}},{id:'o',type:'waveform3d',x:0,y:200,props:{mode:'cube',render:'normal'}},{id:'c',type:'cloner',x:200,y:0,props:{}},
        {id:'r',type:'randomEffector',x:400,y:0,props:{tilt:90,scaleX:0}},{id:'v',type:'value',x:400,y:200,props:{}},{id:'out',type:'output',x:600,y:0,props:{}}],
        edges:[{from:'a',out:'audio',to:'c',input:'audio'},{from:'o',out:'object',to:'c',input:'object'},{from:'c',out:'shape',to:'r',input:'shape'},{from:'r',out:'shape',to:'out',input:'image'},{from:'v',out:'value',to:'r',input:'tilt'}]}]});
      const rn=P.layers[0].nodes.find(n=>n.id==='r');pro.importProject(P,'random');pro.select('r');
      const groups=[...document.querySelectorAll('#properties [data-group]')].map(g=>g.dataset.group);
      const Q=pro.getProject();Object.assign(Q.layers[0].nodes.find(n=>n.id==='r').props,{scaleX:60,scaleZ:30});pro.importProject(Q,'random2');await new Promise(r=>setTimeout(r,1500));
      const d=pro.engine('c').w.document;
      return {rot:[rn.props.rotX,rn.props.rotY,rn.props.rotZ,'tilt' in rn.props],wire:P.layers[0].edges.find(e=>e.from==='v').input,groups,sx:+d.getElementById('pG3RndSX')?.value,sz:+d.getElementById('pG3RndSZ')?.value,ry:+d.getElementById('pG3RndRY')?.value,err:pro.stats().errors};});
    assert.deepEqual(r.rot,[90,90,90,false],'Old Tilt becomes rotation on every axis');assert.equal(r.wire,'rotY','Wired tilt follows to Y');
    assert.ok(['Scale','Rotation','Position'].every(g=>r.groups.includes(g)),'Scale / Rotation / Position groups: '+r.groups);
    assert.deepEqual([r.sx,r.sz],[60,30],'Per-axis scale reaches the cloner');assert.ok(r.ry>0&&!r.err.length,'Rotation Y is driven: '+JSON.stringify(r));}
    await page.evaluate(()=>pro.loadTemplate('Glass'));await lit(.05,25000);
    // Knobs turn like the original: dragging clockwise around the centre raises the value; the centre dot toggles Auto.
    await page.evaluate(()=>{const l=pro.getProject().layers.find(l=>l.nodes.some(n=>n.type==='waveform2d'));pro.selectLayer(l.id);const id=pro.addNode('waveform2d',undefined,undefined,{mode:'growth'});pro.select(id);});
    await page.waitForFunction(()=>[...document.querySelectorAll('#properties [data-property^="chip:"] .on')].some(b=>b.textContent==='Coral'),null,{timeout:8000});
    await page.evaluate(()=>{const l=pro.getProject().layers.find(l=>l.nodes.some(n=>n.type==='waveform2d'));pro.select(l.nodes.find(n=>n.type==='waveform2d').id);});
    // Inspector sections are an accordion: opening one closes the others.
    await page.locator('#properties .insp-fold[data-group="Outline"] > .insp-fold-head').click();await page.locator('#properties .insp-fold[data-group="Line style"] > .insp-fold-head').click();
    assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('#properties .insp-fold:not(.closed)')].map(f=>f.dataset.group)),['Line style'],'One inspector section open at a time');
    const dial=page.locator('#properties .knob').filter({has:page.locator('[data-property="thick"]')}).first();
    if(await dial.count()){
      const before=await dial.evaluate(k=>k.getValue());const b=await dial.locator('.knob-dial').boundingBox(),cx=b.x+b.width/2,cy=b.y+b.height/2;
      await page.mouse.move(cx-15,cy+15);await page.mouse.down();for(const a of [135,180,225,270,315])await page.mouse.move(cx+20*Math.cos(a*Math.PI/180),cy+20*Math.sin(a*Math.PI/180));await page.mouse.up();
      assert.ok(await dial.evaluate(k=>k.getValue())>before,'Rotary drag raises the knob');
      await dial.locator('.knob-auto').click();
      assert.ok((await project()).layers.some(l=>l.nodes.some(n=>n.auto?.includes('thick'))),'Auto dot switches the knob to Auto');
    }else assert.fail('No Thickness knob in the inspector');
    await page.locator('#addLayer').click();await page.locator('#addLayer').click();assert.equal((await project()).layers.length,3,'One template layer + two more');
    await page.locator('[data-property="layerBlend"] [data-value="difference"]').click().catch(()=>{});
    await page.locator('.layer-tab.active .layer-x').click();assert.equal((await project()).layers.length,2);

    // Amplify passes any wire through: numbers are multiplied, images brightened; its output takes the input's type.
    {const r=await page.evaluate(async()=>{
      const P={format:'audiograph-pro',version:5,layers:[{id:'amp',name:'Amp',visible:true,opacity:1,blend:'source-over',nodes:[
        {id:'v',type:'value',x:0,y:0,props:{value:.3}},{id:'a1',type:'amplify',x:200,y:0,props:{gain:3}},{id:'w',type:'waveform2d',x:0,y:200,props:{mode:'circle'}},
        {id:'a2',type:'amplify',x:200,y:200,props:{gain:2}},{id:'b',type:'bloom',x:400,y:200,props:{}},{id:'a3',type:'amplify',x:600,y:200,props:{gain:1.5}},{id:'o',type:'output',x:800,y:200,props:{}}],
        edges:[{from:'v',out:'value',to:'a1',input:'in'},{from:'a1',out:'out',to:'w',input:'thick'},{from:'w',out:'shape',to:'a2',input:'in'},{from:'a2',out:'out',to:'b',input:'image'},
          {from:'b',out:'image',to:'a3',input:'in'},{from:'a3',out:'out',to:'o',input:'image'}]}]};
      pro.importProject(P,'amp');await new Promise(r=>setTimeout(r,2500));
      const mismatch=(()=>{try{pro.validate({...P,layers:[{...P.layers[0],edges:[...P.layers[0].edges,{from:'a3',out:'out',to:'a1',input:'gain'}]}]});return 'accepted';}catch(e){return e.message;}})();
      const wires=[...document.querySelectorAll('.wire')].map(w=>w.getAttribute('class'));
      return {value:pro.value('a1'),errors:pro.stats().errors,mismatch,wires,lit:pro.pixels()};});
    assert.ok(Math.abs(r.value-.9)<1e-6,'Amplify multiplies a number: '+r.value);
    assert.deepEqual(r.errors,[],'Amplify chain renders');assert.ok(r.lit>1,'Amplified shape draws');
    assert.match(r.mismatch,/Type mismatch|Cycle/,'An amplified image cannot drive a number knob');
    assert.ok(r.wires.some(c=>c==='wire number')&&r.wires.some(c=>c==='wire image'),'Amplify wires take the color of what flows through');}
    // Line style and Outline are waveform knob groups; old standalone nodes fold into the waveform.
    {const r=await page.evaluate(()=>{
      const P=pro.validate({format:'audiograph-pro',version:4,layers:[{id:'old',name:'Old',visible:true,opacity:1,blend:'source-over',nodes:[
        {id:'w',type:'waveform2d',x:0,y:0,props:{mode:'circle'}},{id:'ls',type:'lineStyle',x:200,y:0,props:{shape:'dashed',size:150}},{id:'ol',type:'outline',x:400,y:0,props:{style:'fill',weight:4}},{id:'o',type:'output',x:600,y:0,props:{}}],
        edges:[{from:'w',out:'shape',to:'ls',input:'shape'},{from:'ls',out:'shape',to:'ol',input:'shape'},{from:'ol',out:'shape',to:'o',input:'image'}]}]});
      const w=P.layers[0].nodes.find(n=>n.id==='w');pro.importProject(P,'old');pro.select('w');
      return {types:P.layers[0].nodes.map(n=>n.type),props:[w.props.lineShape,w.props.styleSize,w.props.outline,w.props.outlineStyle,w.props.outlineWeight],edge:P.layers[0].edges.map(e=>e.from+'>'+e.to),
        groups:[...document.querySelectorAll('#properties [data-group]')].map(g=>g.dataset.group),cats:[...document.querySelectorAll('#library [data-category], #library .panel')].map(p=>p.textContent).join('|')};});
    assert.deepEqual(r.types,['waveform2d','output'],'Style nodes fold away');
    assert.deepEqual(r.props,['dashed',150,true,'fill',4],'Their settings move onto the waveform');
    assert.deepEqual(r.edge,['w>o'],'Wires heal');
    assert.ok(r.groups.includes('Line style')&&r.groups.includes('Outline'),'Waveform inspector has Line style and Outline groups');
    assert.ok(!/\bStyle\b/.test(r.cats.replace(/Line style/g,'')),'No Style category');}
    // Simulation physics knobs live in Forces nodes; old projects move them out of the simulation.
    {const r=await page.evaluate(async()=>{
      const P=pro.validate({format:'audiograph-pro',version:5,layers:[{id:'f',name:'F',visible:true,opacity:1,blend:'source-over',nodes:[
        {id:'lfo',type:'value',x:0,y:200,props:{}},{id:'s',type:'gpuParticles',x:0,y:0,props:{mode:'simparticles',opts:{pSpGravity:60,pSpSwirl:-20,pSpAmount:150}},auto:['opt:pSpTurb']},{id:'o',type:'output',x:400,y:0,props:{}}],
        edges:[{from:'s',out:'shape',to:'o',input:'image'},{from:'lfo',out:'value',to:'s',input:'opt_pSpDrag'}]}]});
      const L=P.layers[0],get=t=>L.nodes.find(n=>n.type===t);
      pro.importProject(P,'forces');pro.select('s');
      await new Promise(r=>{const t=setInterval(()=>{if(document.querySelector('[data-property="forces"]')){clearInterval(t);r();}},100);setTimeout(r,8000);});
      const simKnobs=[...document.querySelectorAll('#properties [data-property^="opt:"]')].map(k=>k.dataset.property);
      const chips=[...document.querySelectorAll('[data-property="forces"] button')].map(b=>b.textContent);
      pro.select(get('gravity').id);
      const gravKnobs=[...document.querySelectorAll('#properties [data-property]')].map(k=>k.dataset.property).filter(k=>['gravity','sand','buoyancy'].includes(k));
      await new Promise(r=>setTimeout(r,1500));const e=pro.engine('s'),slider=e.w.document.getElementById('pSpGravity');
      return {types:L.nodes.map(n=>n.type).sort(),opts:get('gpuParticles').props.opts,grav:get('gravity').props.gravity,swirl:get('swirl').props.swirl,
        dragWire:L.edges.some(e=>e.from==='lfo'&&e.to===get('drag').id&&e.input==='drag'),turbAuto:get('turbulence').auto,
        toOutput:L.edges.find(e=>e.to==='o').from,simKnobs,chips,gravKnobs,slider:slider&&+slider.value};});
    assert.deepEqual(r.types,['drag','gpuParticles','gravity','output','swirl','turbulence','value'],'Physics knobs move to Forces / Noise nodes');
    assert.deepEqual(r.opts,{pSpAmount:150},'Only emission knobs stay on the simulation');
    assert.equal(r.grav,60);assert.equal(r.swirl,-20);assert.ok(r.dragWire,'Wired knobs follow');assert.deepEqual(r.turbAuto,['amount'],'Auto knobs follow');
    assert.notEqual(r.toOutput,'s','The forces sit between the simulation and the output');
    assert.ok(!r.simKnobs.includes('opt:pSpGravity')&&r.simKnobs.includes('opt:pSpAmount'),'The simulation inspector hides physics knobs');
    assert.ok(r.chips.includes('Gravity')&&r.chips.includes('Swirl')&&!r.chips.includes('Flocking'),'Force shortcuts match the simulation');
    assert.deepEqual(r.gravKnobs,['gravity'],'Gravity shows only the Particles knob');
    assert.equal(r.slider,60,'The Gravity node drives the simulation');}
    // Lean inspector: one Sound section, no section named after the node, sim nodes skip the generic sound knobs and 3D tilt.
    {const r=await page.evaluate(async()=>{
      const groups=async(type,props)=>{pro.dissolve(false);pro.importProject({format:'audiograph-pro',version:11,layers:[{id:'L',name:'L',visible:true,opacity:1,blend:'source-over',
        nodes:[{id:'o',type:'waveform3d',x:0,y:200,props:{}},{id:'n',type,x:200,y:0,props},{id:'out',type:'output',x:600,y:0,props:{}}],
        edges:[...(type==='cloner'?[{from:'o',out:'object',to:'n',input:'object'}]:[]),{from:'n',out:'shape',to:'out',input:'image'}]}]},'lean');pro.select('n');
        await new Promise(r=>{const t=setInterval(()=>{if(document.querySelector('#properties [data-property^="opt:"]')){clearInterval(t);r();}},100);setTimeout(r,8000);});
        const keys=[...document.querySelectorAll('#properties [data-property]')].map(k=>k.dataset.property);
        return {groups:[...document.querySelectorAll('#properties [data-group]')].map(g=>g.dataset.group),props:keys,sound:[...document.querySelectorAll('#properties [data-group="Sound"] [data-property]')].map(k=>k.dataset.property)};};
      return {cl:await groups('cloner',{}),old:await groups('cloner',{intensity:150}),wf:await groups('waveform2d',{}),w3n:await groups('waveform3d',{render:'normal'}),w3:await groups('waveform3d',{tilt:30}),rot:await new Promise(r=>setTimeout(()=>r(pro.engine('n').applied?._dragRotX),800))};});
    assert.equal(r.cl.groups.filter(g=>g==='Sound').length,1,'Cloner has one Sound section');
    assert.ok(r.w3n.props.length<40&&!r.w3n.props.some(k=>/^opt:pG3/.test(k))&&!r.w3n.props.includes('intensity'),'A Normal 3D Object is not a full Cloner inspector: '+r.w3n.props.length);
    assert.ok(!r.cl.groups.some(g=>['Sound response','Cloner','3D nodes','Look','Objects'].includes(g)),'No duplicate or node-named sections: '+r.cl.groups);
    assert.ok(r.cl.props.includes('opt:pSimSens')&&!r.cl.props.includes('intensity')&&!r.cl.props.includes('tilt'),'Sim sound knobs only; no dead 3D tilt');
    assert.ok(r.old.props.includes('intensity'),'A changed generic sound knob stays visible');
    assert.ok(['sensitivity','contrast','fade','intensity'].every(k=>r.wf.sound.includes(k)),'Waveform Sound exposes line shaping and overall Intensity: '+r.wf.sound);
    assert.ok(!r.wf.props.includes('tilt'),'No 3D tilt on a 2D waveform');
    assert.ok(r.w3.props.includes('tilt'),'Classic 3D keeps 3D tilt');
    assert.ok(Math.abs(r.rot-Math.PI/6)<1e-6,'3D tilt still reaches the engine with the viewport orbit: '+r.rot);}
    // The old Amplify deformer becomes the pass-through Amplify node.
    {const r=await page.evaluate(()=>{
      const P=pro.validate({format:'audiograph-pro',version:4,layers:[{id:'a',name:'A',visible:true,opacity:1,blend:'source-over',nodes:[
        {id:'w',type:'waveform2d',x:0,y:0,props:{mode:'circle'}},{id:'m',type:'amplify',x:200,y:0,props:{amount:3}},{id:'o',type:'output',x:400,y:0,props:{}}],
        edges:[{from:'w',out:'shape',to:'m',input:'shape'},{from:'m',out:'shape',to:'o',input:'image'}]}]});
      const m=P.layers[0].nodes.find(n=>n.id==='m');return {gain:m.props.gain,edges:P.layers[0].edges.map(e=>`${e.from}.${e.out}>${e.to}.${e.input}`)};});
    assert.equal(r.gain,3,'Amount becomes gain');
    assert.deepEqual(r.edges,['w.shape>m.in','m.out>o.image'],'Amplify ports are renamed');}

    // Deleting a node dissolves instead of cutting to black.
    {await page.evaluate(()=>{pro.dissolve(true);pro.loadTemplate('Glass');});await page.waitForTimeout(1500);
     const lit0=await page.evaluate(()=>pro.pixels());
     const after=await page.evaluate(async()=>{const p=pro.getProject(),g=p.layers[0],w=g.nodes.find(n=>n.type==='waveform2d');g.nodes=g.nodes.filter(n=>n!==w);g.edges=g.edges.filter(e=>e.from!==w.id&&e.to!==w.id);pro.importProject(p);
       await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const a=pro.pixels();await new Promise(r=>setTimeout(r,1500));return [a,pro.pixels()];});
     assert.ok(after[0]>lit0*.4&&after[1]<after[0]*.5,`A deleted visual fades out (${lit0.toFixed(2)} → ${after.map(v=>v.toFixed(2))})`);await page.evaluate(()=>{pro.undo();pro.dissolve(false);});}

    // Projection mapping: layouts, warped output, point drag + undo, validation, saved with the project.
    {await page.locator('#modeMap').click();assert.ok(await page.locator('#mapPanel').isVisible(),'Map mode shows the mapping panel');assert.ok(!(await page.locator('#autoPanel').isVisible()),'Only one workspace panel');
      for(const sel of ['.graph-region','.inspector','#templates','#library'])assert.ok(!(await page.locator(sel).isVisible()),sel+' is Studio only');
    assert.equal(await page.locator('#mapPanel [data-property=mapPreset]').count(),0,'No Layout dropdown: layouts live under + Surface');
    const n0=(await page.evaluate(()=>pro.mapping())).surfaces.length;
    await (await reveal(page.locator('[data-property=mapAdd]'))).click();assert.ok(await page.locator('.map-menu [data-property=mapLayout][data-value="Corridor (L · C · R)"]').isVisible(),'+ Surface lists surface layouts');
    await page.locator('.map-menu [data-property=mapLayout][data-value="Cube (3 faces)"]').click();await page.waitForTimeout(300);
    let m=await page.evaluate(()=>pro.mapping());assert.deepEqual(m.surfaces.slice(n0).map(s=>s.name),['Top','Left','Right'],'A layout adds its surfaces');assert.ok(m.on);
    assert.equal(new Set(m.surfaces.map(s=>s.id)).size,m.surfaces.length,'Added layout surfaces get unique ids');
    if(n0){await page.evaluate(()=>{const p=pro.getProject();p.mapping.surfaces=p.mapping.surfaces.slice(-3);pro.importProject(p);});m=await page.evaluate(()=>pro.mapping());}
    assert.equal(await page.locator('#mapPanel > .panel:not(.collapsed)').count(),1,'One Mapping section is open at a time');
    await page.locator('#mapPanel [data-map-cat=projection] .panel-head').click();
    assert.deepEqual(await page.locator('#mapPanel > .panel:not(.collapsed)').evaluateAll(p=>p.map(x=>x.dataset.mapCat)),['projection'],'Opening a section folds the others');
    await (await reveal(page.locator('[data-property=mapAdd3d]'))).click();
    assert.deepEqual(await page.locator('.map-menu button').allTextContents().then(t=>t.map(x=>x.replace(/OBJ.*/,'').trim())),['Load model…','Cube','Sphere','Cylinder','Two walls'],'+ 3D object lists Load model first, then primitives');
    await page.keyboard.press('Escape');await page.mouse.click(5,5);
    assert.equal(await page.locator('[data-property=surfGrid]').inputValue(),'cap','Cube preset selects folded cap mapping');
    await (await reveal(page.locator('[data-property=mapTest] [data-value=true]'))).click();await page.evaluate(()=>pro.draw());
    const corner=await page.evaluate(()=>{const d=document.getElementById('preview').getContext('2d').getImageData(0,0,40,40).data;let s=0;for(let i=0;i<d.length;i+=4)s+=d[i]+d[i+1]+d[i+2];return s;});
    assert.equal(corner,0,'Outside the surfaces the mapped output is black');assert.ok(await page.evaluate(()=>pro.pixels())>3,'The test card is drawn on the surfaces');
    const pt=await page.locator('#mapOverlay circle').first().boundingBox();
    await page.mouse.move(pt.x+pt.width/2,pt.y+pt.height/2);await page.mouse.down();await page.mouse.move(pt.x+60,pt.y+30,{steps:4});await page.mouse.up();
    const moved=(await page.evaluate(()=>pro.mapping())).surfaces[0].pts[0];assert.ok(moved[0]>m.surfaces[0].pts[0][0],'Dragging a handle moves the point');
    await page.evaluate(()=>pro.undo());assert.deepEqual((await page.evaluate(()=>pro.mapping())).surfaces[0].pts[0],m.surfaces[0].pts[0],'Point moves undo');
    // Snap: a point dropped near another surface's point lands exactly on it; Alt drags freely; the toggle turns it off.
    {const box=await page.locator('#preview').boundingBox(),M=await page.evaluate(()=>pro.mapping()),tgt=M.surfaces[1].pts.find(q=>M.surfaces[0].pts.every(p=>Math.hypot(p[0]-q[0],p[1]-q[1])>.05)),src=M.surfaces[0].pts[0];
      const drag=async(alt)=>{await page.mouse.move(box.x+src[0]*box.width,box.y+src[1]*box.height);await page.mouse.down();if(alt)await page.keyboard.down('Alt');
        await page.mouse.move(box.x+tgt[0]*box.width+6,box.y+tgt[1]*box.height-5,{steps:6});await page.mouse.up();if(alt)await page.keyboard.up('Alt');return (await page.evaluate(()=>pro.mapping())).surfaces[0].pts[0];};
      assert.ok(await page.locator('[data-property=mapSnap] [data-value=true]').evaluate(b=>b.classList.contains('on')||b.getAttribute('aria-pressed')==='true'),'Snap is on by default');
      assert.deepEqual(await drag(false),tgt,'A dragged point snaps onto a nearby point of another surface');await page.evaluate(()=>pro.undo());
      assert.notDeepEqual(await drag(true),tgt,'Alt drags freely');await page.evaluate(()=>pro.undo());
      await (await reveal(page.locator('[data-property=mapSnap] [data-value=false]'))).click();assert.notDeepEqual(await drag(false),tgt,'Snap off drags freely');await page.evaluate(()=>pro.undo());
      await (await reveal(page.locator('[data-property=mapSnap] [data-value=true]'))).click();}
    await (await reveal(page.locator('[data-property=surfGrid]'))).selectOption('2x2');assert.equal((await page.evaluate(()=>pro.mapping())).surfaces[0].pts.length,9,'Curved warp adds points');
    await (await reveal(page.locator('[data-property=mapTest] [data-value=false]'))).click();
    const kept=await page.evaluate(()=>{pro.loadTemplate('Ink');return pro.getProject().mapping.surfaces.length;});assert.equal(kept,3,'Templates keep the venue mapping');
    for(const bad of [{on:true,surfaces:[{id:'a',cols:2,rows:1,pts:[[0,0]]}]},{on:true,surfaces:Array.from({length:9},(_,i)=>({id:'s'+i,cols:1,rows:1,pts:[[0,0],[1,0],[0,1],[1,1]]}))}])
      assert.ok(await page.evaluate(b=>{try{const P=pro.getProject();P.mapping=b;pro.validate(P);return false;}catch{return true;}},bad),'Invalid mapping is rejected');
    await (await reveal(page.locator('[data-property=mapOn] [data-value=false]'))).click();
    await page.locator('#modeStudio').click();assert.ok(!(await page.locator('#mapOverlay').isVisible()),'Studio mode hides the handles');}

    // Autopilot (the original's): it reads the prompt, runs its own four layers and crossfades looks at the music's sections.
    {await page.locator('#modeAuto').click();assert.ok(await page.locator('#autoPanel').isVisible(),'Autopilot workspace shows its panel');
    await page.evaluate(()=>pro.autopilot.settings({changes:'everything',layers:'auto',match:85,every:24,write:false}));
    await page.fill('[data-property=apPrompt]','blue fluid with gold spirals');
    assert.match(await page.locator('[data-property=apRead]').textContent(),/fluid/,'The panel shows what it understood');
    await page.press('[data-property=apPrompt]','Enter');await lit(.5,25000);
    // The four renderers start in their own frames; wait until the base look is up.
    await page.waitForFunction(()=>pro.autopilot.status().slots.some(s=>s.role===0&&s.opacity>.9),null,{timeout:40000});
    const apIds=()=>page.evaluate(()=>({layers:pro.getProject().layers.map(g=>g.id),engines:Object.keys(pro.stats().engines)}));
    assert.deepEqual((await apIds()).layers,['ap-L0','ap-L1','ap-L2','ap-L3'],'Everything runs in four Autopilot layers');
    const settle=()=>page.waitForFunction(()=>!pro.autopilot.status().fading,null,{timeout:20000});
    await settle();
    // Sections change the look: no new engines, never a blank frame.
    for(const k of ['phrase','drop','calm','build','phrase']){
      await page.evaluate(k=>pro.autopilot.change(k,1),k);let min=1e9;
      for(let t=0;t<12;t++){min=Math.min(min,await page.evaluate(()=>pro.pixels()));if(!(await page.evaluate(()=>pro.autopilot.status().fading)))break;await page.waitForTimeout(250);}
      await settle();const st=await page.evaluate(()=>pro.autopilot.status());
      assert.ok(st.slots.some(s=>s.role===0&&s.opacity>.9),`${k}: a lit base layer ${JSON.stringify(st.slots)} ${JSON.stringify(await page.evaluate(()=>pro.stats().engines))}`);assert.ok(min>.3,`${k}: no blank frame (${min})`);
      assert.ok((await apIds()).engines.every(id=>/^ap-r[0-3]$/.test(id)),`${k}: changes reuse the four engines`);
      assert.deepEqual(await page.evaluate(()=>pro.stats().errors),[],`${k}: renders without errors`);
    }
    // Descriptions are drivers: the base look wires oscillators, masks and post FX from the words (still the four engines).
    {assert.ok(await page.evaluate(()=>pro.autopilot.parse('breathing slowly').read.some(x=>x.kind==='Driver')),'Descriptions name their drivers');
     assert.equal(await page.evaluate(()=>pro.autopilot.parse('masked by text "FLOW"').mask.text),'FLOW','Descriptions name their masks');
     await page.evaluate(()=>{pro.autopilot.settings({prompt:'breathing slowly, glitchy highs, masked by text "FLOW"'});pro.autopilot.change('drop',1);});await settle();
     const g=await page.evaluate(()=>{const k=pro.autopilot.status().slots.findIndex(s=>s.role===0);return pro.getProject().layers.find(x=>x.id==='ap-L'+k).nodes.map(n=>n.type);});
     assert.ok(g.includes('oscillator')&&g.includes('glitch')&&g.includes('plainText'),'The base look wires the description: '+g);
     assert.ok((await apIds()).engines.every(id=>/^ap-r[0-3]$/.test(id)),'Wired descriptions keep the four engines');assert.deepEqual(await page.evaluate(()=>pro.stats().errors),[],'Wired descriptions render without errors');
     await page.evaluate(()=>{pro.autopilot.settings({prompt:'blue fluid with gold spirals'});pro.autopilot.change('phrase',1);});await settle();
     const g2=await page.evaluate(()=>{const k=pro.autopilot.status().slots.findIndex(s=>s.role===0);return pro.getProject().layers.find(x=>x.id==='ap-L'+k).nodes.map(n=>n.type);});assert.ok(!g2.includes('plainText'),'A new description rebuilds the wiring instead of piling it up');}
    // Scenes: each art-directed scene builds cleanly and its base carries the scene's post FX. A full change keeps the
    // old base on screen while the new looks fade in (no frozen frame), rolling in one layer at a time.
    {const ids=await page.evaluate(()=>pro.autopilot.scenes());assert.ok(ids.length>=10&&ids.includes('orbit')&&ids.includes('mandala'),'Autopilot has art-directed scenes');
     for(const id of ['orbit','mandala','prism']){
       const lit=()=>page.evaluate(()=>pro.autopilot.status().slots.map((x,k)=>x.opacity>.3?k+':'+x.layout:'').filter(Boolean));
       const before=await lit();await page.evaluate(id=>pro.autopilot.scene(id,'drop'),id);const mid=await lit();
       assert.ok(before.some(x=>mid.includes(x)),`${id}: the old look stays on screen while the new one fades in (${before} → ${mid})`);
       await settle();const st=await page.evaluate(()=>pro.autopilot.status());
       assert.match(st.last,new RegExp('^Drop → '+{orbit:'Orbit',mandala:'Mandala',prism:'Prism'}[id]+': '),'Status names the scene');
       const base=await page.evaluate(()=>{const P=pro.getProject(),k=pro.autopilot.status().slots.findIndex(s=>s.role===0);return P.layers.find(g=>g.id==='ap-L'+k).nodes.find(n=>n.id==='ap-r'+k).props.look._postFx||{};});
       const want={orbit:'pfxVignette',mandala:'pfxKaleido',prism:'pfxChroma'}[id];
       assert.ok(base.enabled&&base[want]>0,`${id}: base layer carries ${want} ${JSON.stringify(base)}`);
       assert.ok(await page.evaluate(()=>{const L=pro.getProject().layers,k=pro.autopilot.status().slots.findIndex(s=>s.role===0);return L.findIndex(g=>g.id==='ap-L'+k)===L.findIndex(g=>g.opacity>0);}),'The base draws beneath its accents');
       assert.deepEqual(await page.evaluate(()=>pro.stats().errors),[],`${id}: renders without errors`);}
     // Particles follow the Ripples recipe: a wrapping ring coloured by age through a clear first stop, little bloom, calm turbulence.
     await page.evaluate(()=>pro.autopilot.scene('embers','drop'));await settle();
     const sp=await page.evaluate(()=>pro.getProject().layers.flatMap(g=>g.nodes.filter(n=>n.type==='gpuParticles'&&n.props.mode==='simparticles').map(n=>n.props.look)));
     const gpu=await page.evaluate(()=>pro.autopilot.status().slots.some(x=>x.layout==='simparticles'));
     assert.equal(!!sp.length,gpu,'Embers particle layers are WebGPU particle nodes');
     const built=await page.evaluate(async()=>{const a=await import('/pro/autopilot.js');return a.build(a.parse('glowing particles'),{seed:7}).flatMap(g=>g.nodes).find(n=>n.type==='gpuParticles').props.look;});
     sp.push({...built,_toneStops:['#00000000']});
     for(const l of sp){assert.equal(l._sim.pColor,'age','Particles colour by age');assert.equal(l._sim.pBounds,'wrap','Particles wrap');
       assert.ok(l.pSimBloom<=6&&l.pSpTurb<=60,'Particles stay calm: '+JSON.stringify([l.pSimBloom,l.pSpTurb]));assert.match(l._toneStops[0],/00$/,'The first tone stop is clear');}}
    // Colours and Mood restyle your own project in place.
    await page.evaluate(()=>{pro.loadTemplate('Cloned');pro.autopilot.settings({changes:'colors'});});await lit(.02,25000);
    const pal=()=>page.evaluate(()=>pro.getProject().layers.flatMap(g=>g.nodes.filter(n=>n.type==='palette').map(n=>n.props.stops.map(s=>s.c).join())).join());
    const p0=await pal(),ids0=JSON.stringify(await apIds());await page.evaluate(()=>pro.autopilot.change('phrase',.3));await page.waitForTimeout(1000);
    assert.notEqual(await pal(),p0,'Colours glide to a new palette');assert.equal((await page.evaluate(()=>pro.autopilot.status())).tweens,0,'Tweens finish');
    assert.equal(JSON.stringify(await apIds()),ids0,'Colours keep your graph');
    await page.evaluate(()=>{pro.autopilot.settings({changes:'mood'});pro.autopilot.change('drop',.3);});await page.waitForTimeout(1000);
    assert.equal(JSON.stringify(await apIds()),ids0,'Mood keeps your graph');
    // Write: Autopilot writes its own description; typing takes over.
    await page.evaluate(()=>pro.autopilot.settings({changes:'everything'}));
    await page.locator('[data-property=apWrite] [data-value=true]').click();await page.waitForTimeout(600);
    const wr=await page.evaluate(()=>pro.autopilot.settings());assert.ok(wr.write&&wr.live&&wr.prompt.length>8,'Write turns Autopilot on and writes a prompt');
    assert.match(await page.evaluate(()=>pro.autopilot.read(pro.autopilot.settings().prompt)),/·/,'Written prompts are understood');
    await page.locator('[data-property=apPrompt]').pressSequentially('x');assert.equal((await page.evaluate(()=>pro.autopilot.settings())).write,false,'Typing turns Write off');
    await page.locator('#modeMap').click();await page.locator('#modeAuto').click();assert.ok(!(await page.locator('#mapPanel').isVisible()),'Mapping panel hides in Autopilot');
    for(const sel of ['.graph-region','.inspector'])assert.ok(!(await page.locator(sel).isVisible()),sel+' hides in Autopilot');
    await page.evaluate(()=>pro.autopilot.settings({match:100}));
    await page.fill('[data-property=apPrompt]','');await page.locator('[data-property=apPrompt]').pressSequentially('pink spiral');
    await page.waitForFunction(()=>pro.autopilot.status().slots.some(s=>s.role===0&&s.layout==='spiral'),null,{timeout:15000});
    assert.ok((await page.evaluate(()=>pro.autopilot.status())).slots.some(s=>s.role===0&&s.layout==='spiral'),'Typing builds after a pause');
    for(const layout of ['concentric','spiral']){
      await page.evaluate(layout=>pro.autopilot.create('pink '+layout),layout);
      assert.ok((await page.evaluate(()=>pro.autopilot.status())).slots.some(s=>s.role===0&&s.layout===layout),'A new description replaces the base with '+layout);
    }
    await page.locator('[data-property=apLive] [data-value=false]').click();
    await page.evaluate(()=>pro.autopilot.settings({match:85}));
    // Switch on bass: the look changes on a bass hit, then waits for the gap.
    {await page.locator('[data-property=apTrigger] [data-value=bass]').click();assert.ok(await page.locator('[data-property=apLevel]').count()&&await page.locator('[data-property=apGap]').count(),'Bass switching shows Level and Gap');
     assert.equal((await page.evaluate(()=>pro.autopilot.settings())).trigger,'bass','Switch on is saved');await settle();
     const n0=await page.evaluate(()=>{pro.autopilot.settings({level:20,gap:1,hold:false,live:true});return pro.autopilot.status().changes;});
     await page.waitForFunction(n=>pro.autopilot.status().changes>n,n0,{timeout:20000}).catch(async e=>{console.log(JSON.stringify(await page.evaluate(()=>({st:pro.autopilot.status(),se:pro.autopilot.settings(),b:pro.stats().bands,ws:document.body.className}))));throw e;});assert.ok(true,'A bass hit switches the look');
     await page.evaluate(()=>pro.autopilot.settings({trigger:'song',level:40,gap:4}));assert.equal(await page.locator('[data-property=apLevel]').count(),0,'Song switching hides Level');await settle();}
    await page.locator('#modeStudio').click();}

    // Off and Hold must not brighten a deliberately dark Autopilot scene.
    await page.waitForFunction(()=>!pro.autopilot.status().fading&&pro.autopilot.status().tweens===0,null,{timeout:20000});
    await page.evaluate(async()=>{
      const G=await import(new URL('graph.js',location.href).href),P=pro.getProject();pro.autopilot.stop();
      for(const g of P.layers)for(const n of g.nodes){
        if(/^ap-r/.test(n.id)){n.type='waveform2d';n.props={...G.defaults(n.type),mode:'circle',sensitivity:5};}
        if(n.type==='palette'){n.props.stops=n.props.stops.map(s=>({...s,c:'#000000'}));n.props.fade=0;}
      }
      pro.importProject(P);
    });
    const dark=await project();
    await page.waitForTimeout(3500);
    assert.deepEqual(await project(),dark,'Off preserves the dark scene');
    await page.evaluate(()=>{pro.autopilot.start();pro.autopilot.settings({hold:true});});
    await page.waitForTimeout(3500);
    assert.deepEqual(await project(),dark,'Hold preserves the dark scene');
    await page.evaluate(()=>pro.autopilot.stop());
    // A steady quiet opening is not a drop, however the detector's history starts.
    const opening=await page.evaluate(async()=>{const {Pilot}=await import(new URL('pilot.js',location.href).href),pl=new Pilot(),seen=new Set();
      for(let i=0;i<1800;i++){pl.step(1/60,{energy:.12+.015*Math.sin(i/40)+.005*Math.cos(i/7),treble:.05},24,false);seen.add(pl.section);}return [...seen];});
    assert.ok(!opening.includes('drop'),'Calm opening read as '+opening.join(','));
    // Random creates a wired, editable scene, stops Autopilot and remains one undo step.
    for(let i=0;i<3;i++){
      await page.evaluate(()=>pro.pause(true));
      const before=await project();
      await page.locator('#randomGraph').click();
      const random=await project();
      assert.notDeepEqual(random.layers.map(g=>g.id),before.layers.map(g=>g.id),'Random replaces the graph');
      assert.ok(random.layers.every(g=>g.nodes.some(n=>n.type==='output')&&g.edges.length>=3),'Random builds wired nodes');
      assert.equal(await page.evaluate(()=>pro.autopilot.status().live),false,'Random stops Autopilot');
      await page.evaluate(()=>pro.pause(false));
      await page.waitForTimeout(4000);
      await lit(.02,25000);
      await page.evaluate(()=>{pro.pause(true);pro.undo();});
      assert.deepEqual(await project(),before,'Undo restores the scene before Random');
      await page.evaluate(()=>pro.pause(false));
    }
    // 10. Save / restore round trip.
    // Exercise the download/browser-storage path without a native Save dialog stealing keyboard focus.
    await page.evaluate(()=>{window.showSaveFilePicker=undefined;});
    const [sceneDownload]=await Promise.all([page.waitForEvent('download'),page.locator('#save').selectOption('scene')]);
    // Save as template: it appears under User templates and loads back.
    {page.once('dialog',d=>d.accept('My look'));await page.locator('#save').selectOption('template');
     assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('#templateMenu .tpl-group-label')].map(g=>g.textContent)),['User templates','Audiograph presets'],'User templates group appears');
     const mine=await project();await page.evaluate(()=>pro.loadTemplate('Ink'));await page.locator('#templates').click();await page.locator('#templateMenu .tpl-row[data-value="user:My look"] .tpl-name').click();
     assert.deepEqual((await project()).layers.map(l=>l.nodes.length),mine.layers.map(l=>l.nodes.length),'A user template loads back');
     page.once('dialog',d=>d.accept('My look'));await page.locator('#save').selectOption('remove');
     assert.ok(!(await page.evaluate(()=>!!document.querySelector('#templateMenu [data-value="user:My look"]'))),'A user template can be removed');
     page.once('dialog',d=>d.accept('Gone soon'));await page.locator('#save').selectOption('template');
     await page.locator('#templates').click();page.once('dialog',d=>d.accept());await page.locator('#templateMenu .tpl-row[data-value="user:Gone soon"] .tpl-x').click();
     assert.ok(!(await page.evaluate(()=>!!document.querySelector('#templateMenu [data-value="user:Gone soon"]')||'Gone soon' in JSON.parse(localStorage.getItem('audiograph-pro-user-templates')||'{}'))),'The × deletes a user template');
     await page.keyboard.press('Escape');}
    await sceneDownload.path();const saved=await project();
    await page.evaluate(()=>pro.loadTemplate('Ink'));const ink=(await project()).layers.map(l=>l.name);await page.locator('#reset').click();
    assert.notDeepEqual((await project()).layers.map(l=>l.name),ink,'Reset loads the starting scene');
    await page.evaluate(()=>pro.undo());assert.deepEqual((await project()).layers.map(l=>l.name),ink,'Undo brings the scene back after Reset');
    // .ag scenes: ⌘O opens one (also by dropping it), the file holds the project.
    await page.evaluate(()=>pro.loadTemplate('Ink'));
    await page.locator('#graphViewport').focus();
    // Headless Chrome sometimes drops a picker under load: press again before giving up.
    let chooser;for(let i=0;i<3&&!chooser;i++)[chooser]=await Promise.all([page.waitForEvent('filechooser',{timeout:8000}).catch(()=>null),page.keyboard.press('Meta+o')]);
    assert.ok(chooser,'⌘O opens the file picker');
    await chooser.setFiles({name:'scene.ag',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(saved))});await page.waitForTimeout(300);
    assert.deepEqual((await project()).layers.map(l=>l.name),saved.layers.map(l=>l.name),'Opens an .ag scene');
    assert.ok(await page.evaluate(()=>getComputedStyle(document.body).zoom)==='1.2'||(await page.viewportSize()).width<1440,'UI is 20% bigger on wide screens');

    assert.deepEqual(errors,[],'No page errors');
    await page.screenshot({path:path.join(root,'..','pro-prototype.png')});

    // 11. Narrow screens: no horizontal overflow.
    await page.setViewportSize({width:390,height:844});await page.waitForTimeout(200);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No horizontal overflow at 390px');
    console.log('Audiograph Pro tests passed');
    // 3D category: a Cloner clones several primitives and renders; v8 cloner projects split into nodes.
    await page.evaluate(p=>pro.importProject(p),L([{id:'s',type:'waveform3d',x:0,y:300,props:{mode:'sphere',render:'normal'}},{id:'k',type:'waveform3d',x:0,y:420,props:{mode:'cube',render:'normal'}},
      {id:'c',type:'cloner',x:200,y:0,props:{layout:'scatter'}},{id:'p',type:'palette',x:400,y:0,props:{}}],
      [{from:'a',out:'audio',to:'c',input:'audio'},{from:'s',out:'object',to:'c',input:'object'},{from:'k',out:'object',to:'c',input:'object2'},{from:'c',out:'shape',to:'p',input:'shape'},{from:'p',out:'shape',to:'out',input:'image'}]));
    await page.waitForTimeout(4000);
    const litCount=()=>page.evaluate(()=>{const c=document.getElementById('preview'),x=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<x.length;i+=16)if(x[i]+x[i+1]+x[i+2]>60)n++;return n;});
    assert.ok(await litCount()>500,'Cloner renders');
    const v8=await page.evaluate(()=>pro.validate({format:'audiograph-pro',version:8,layers:[{id:'L',name:'L',visible:true,opacity:1,blend:'source-over',nodes:[{id:'a',type:'audioIn',x:0,y:0,props:{}},{id:'c',type:'gpuParticles',x:200,y:0,props:{mode:'simcloner',opts:{pG3Nx:9,pG3Links:4,pG3Size:30},chips:{'1':'Cube','2':'Spiral'}}},{id:'o',type:'output',x:400,y:0,props:{}}],edges:[{from:'a',out:'audio',to:'c',input:'audio'},{from:'c',out:'shape',to:'o',input:'image'}]}]}));
    const vn=v8.layers[0].nodes,by=t=>vn.find(n=>n.type===t);
    assert.deepEqual([by('cloner')?.props.layout,by('cloner')?.props.countX,by('waveform3d')?.props.mode,by('waveform3d')?.props.size,by('links')?.props.links],['spiral',9,'cube',30,4],'v8 Cloner migrates to 3D nodes');
    assert.ok(v8.layers[0].edges.some(e=>e.from===by('waveform3d').id&&e.to===by('cloner').id&&e.input==='object'),'Primitive feeds the Cloner');
    // 3D Object: one node for every shape (and your OBJ as Model), drawn Normal or as a Waveform; any of them feeds a Cloner.
    const objItems=await page.evaluate(()=>[...document.querySelectorAll('#library .library-node[data-type="waveform3d"]')].map(b=>b.textContent.trim()));
    for(const s of ['Sphere','Cylinder','Frame','DNA','Terrain','3D model'])assert.ok(objItems.some(t=>t.startsWith(s)),`3D Objects lists ${s}`);
    for(const [mode,render] of [['cylinder','normal'],['frame','waveform'],['dna','normal'],['cone','waveform']]){
      await page.evaluate(p=>pro.importProject(p),L([{id:'o',type:'waveform3d',x:200,y:0,props:{mode,render}},{id:'p',type:'palette',x:400,y:0,props:{}}],[{from:'a',out:'audio',to:'o',input:'audio'},{from:'o',out:'shape',to:'p',input:'shape'},{from:'p',out:'shape',to:'out',input:'image'}]));
      await page.waitForTimeout(2500);assert.ok(await litCount()>300,`3D Object ${mode} renders ${render}`);
    }
    await page.evaluate(p=>pro.importProject(p),L([{id:'o',type:'waveform3d',x:0,y:200,props:{mode:'terrain',render:'waveform'}},{id:'m',type:'waveform3d',x:0,y:300,props:{mode:'model',render:'waveform'}},{id:'c',type:'cloner',x:200,y:0,props:{}}],
      [{from:'a',out:'audio',to:'c',input:'audio'},{from:'o',out:'object',to:'c',input:'object'},{from:'m',out:'object',to:'c',input:'object2'},{from:'c',out:'shape',to:'out',input:'image'}]));
    await page.waitForTimeout(3000);assert.ok(await litCount()>500,'A Cloner clones a Terrain form and a Model');
    // Wiring an FX into a fresh FX that goes nowhere splices it before the Output; any FX pair chains.
    {await page.evaluate(p=>pro.importProject(p),L([{id:'w',type:'waveform2d',x:0,y:200,props:{mode:'circle'}},{id:'g',type:'liquidGlass',x:200,y:0,props:{}},{id:'b',type:'blur',x:400,y:200,props:{x:100}},{id:'m',type:'merge',x:400,y:400,props:{}}],
       [{from:'a',out:'audio',to:'w',input:'audio'},{from:'w',out:'shape',to:'g',input:'image'},{from:'g',out:'image',to:'out',input:'image'}]));
     const ed=()=>page.evaluate(()=>pro.getProject().layers[0].edges.filter(e=>e.from!=='a').map(e=>e.from+'>'+e.to).sort().join(' '));
     await page.evaluate(()=>pro.connect('g','image','b','image'));assert.equal(await ed(),'b>out g>b w>g','Glass → Blur splices Blur before the Output');
     await page.waitForTimeout(800);assert.deepEqual(await page.evaluate(()=>pro.stats().errors),[],'Glass → Blur renders');
     await page.evaluate(()=>pro.undo());assert.equal(await ed(),'g>out w>g','Undo restores the old wiring');
     await page.evaluate(()=>pro.connect('g','image','m','a'));assert.equal(await ed(),'g>m m>out w>g','A fresh Merge is spliced in too');}
    // Liquid glass eases bass and beats, so the blobs swell smoothly instead of flickering frame to frame.
    {await page.evaluate(p=>pro.importProject(p),L([{id:'bg',type:'background',x:0,y:200,props:{}},{id:'g',type:'liquidGlass',x:200,y:0,props:{}}],[{from:'bg',out:'image',to:'g',input:'image'},{from:'g',out:'image',to:'out',input:'image'}]));
     await page.waitForTimeout(800);
     const jerk=await page.evaluate(async()=>{const c=document.getElementById('preview'),x=c.getContext('2d');let prev=null,d=[];
       for(let i=0;i<120;i++){await new Promise(r=>requestAnimationFrame(r));const a=x.getImageData(0,0,c.width,c.height).data;let s=0;
         if(prev){for(let j=0;j<a.length;j+=16)s+=Math.abs(a[j]-prev[j]);if(s)d.push(s);}prev=a.slice();}
       const m=d.reduce((a,b)=>a+b,0)/d.length;let j=0;for(let i=1;i<d.length;i++)j+=Math.abs(d[i]-d[i-1]);return j/(d.length-1)/m;});
     assert.ok(jerk<.3,'Liquid glass blobs move smoothly with the music (jerk '+jerk.toFixed(2)+')');}
    // Polygons: any 3D Object shape drawn as filled faces that light up and move with the sound; Waveform afterwards is lines again.
    {const poly=async(mode,render)=>{await page.evaluate(p=>pro.importProject(p),L([{id:'o',type:'waveform3d',x:0,y:200,props:{mode,render}}],[{from:'a',out:'audio',to:'o',input:'audio'},{from:'o',out:'shape',to:'out',input:'image'}]));
       await page.waitForTimeout(1200);return page.evaluate(()=>{const w=pro.engine('o').w;return {sig:w.objSignal,layout:w.layoutMode,builtin:w.objBuiltin,polys:w._objPolyCache?.polys.length||0,quads:w._objPolyCache?.polys.filter(f=>f.length===4).length||0};});};
     for(const mode of ['sphere','cube','terrain','model']){const r=await poly(mode,'polygons');assert.equal(r.sig,'poly',mode+' draws Polygons');assert.equal(r.layout,'object');assert.ok(r.polys>20,mode+' has faces: '+r.polys);
       assert.ok(await litCount()>500,mode+' Polygons are visible');if(mode==='cube'||mode==='sphere')assert.ok(r.quads>r.polys*.5,mode+' keeps quads: '+r.quads+'/'+r.polys);}
     const back=await poly('model','waveform');assert.equal(back.sig,'shape','Waveform after Polygons is the Shape signal again');}
    const v9=await page.evaluate(()=>pro.validate({format:'audiograph-pro',version:9,layers:[{id:'L',name:'L',visible:true,opacity:1,blend:'source-over',nodes:[{id:'p',type:'primitive',x:0,y:0,props:{shape:'cone',size:40}},{id:'o',type:'object',x:0,y:0,props:{render:'cloud'}},{id:'w',type:'waveform3d',x:0,y:0,props:{mode:'dna'}},{id:'q',type:'palette',x:0,y:0,props:{c1:'#000000',c2:'#ff0000',c3:'#00ff00',c4:'#0000ff',colors:'3'}}],edges:[]}]}));
    assert.deepEqual(v9.layers[0].nodes.map(n=>[n.type,n.props.mode,n.props.render]),[['waveform3d','cone','normal'],['waveform3d','model','points'],['waveform3d','dna','waveform'],['palette','toneramp',undefined]],'v9 objects become 3D Objects');
    assert.deepEqual(v9.layers[0].nodes[3].props.stops.map(s=>s.c),['#000000','#ff0000','#00ff00','#0000ff'],'Old palette colours become ramp stops');
    // Any visual feeds WebGPU particles' emit; a 3D Object emits from its live pose.
    const emitFrom=async tilt=>{await page.evaluate(p=>pro.importProject(p),L([{id:'o',type:'waveform3d',x:0,y:200,props:{mode:'cone',render:'normal',tilt,stretchY:250}},{id:'e',type:'gpuParticles',x:200,y:0,props:{mode:'simparticles',particleResponse:'motion',opts:{pSpSpeed:0}}}],
      [{from:'a',out:'audio',to:'e',input:'audio'},{from:'o',out:'object',to:'e',input:'emit'},{from:'e',out:'shape',to:'out',input:'image'}]));
      await page.waitForFunction(tilt=>pro.engine('o')?.w?.simOpt.vPit===tilt&&pro.engine('e')?.w?.__agParticles3d?.gpuSource,tilt,{timeout:15000});
      await page.evaluate(()=>pro.engine('e').w.agSim.reset());
      await page.waitForFunction(()=>Object.values(pro.engine('e').w.agSim.stats().layers).some(l=>l.emitted>200));
      return page.evaluate(async()=>{const pts=await pro.engine('e').w.agSim.particleState();let lo=Infinity,hi=-Infinity;
        for(let i=0;i<pts.length;i+=16)if(pts[i+8]>0){lo=Math.min(lo,pts[i+1]);hi=Math.max(hi,pts[i+1]);}return hi-lo;});};
    const up=await emitFrom(0),side=await emitFrom(90);
    assert.ok(up>side*1.4,`A 3D Object wired into emit spawns from its current pose (${up.toFixed(3)} vs ${side.toFixed(3)})`);
    // A Palette after particles emitted from a waveform recolours them (the waveform's own colours no longer win).
    {await page.evaluate(p=>pro.importProject(p),L([{id:'w',type:'waveform2d',x:0,y:200,props:{mode:'circle'}},{id:'e',type:'gpuParticles',x:200,y:0,props:{mode:'simparticles'}},{id:'q',type:'palette',x:400,y:0,props:{mode:'solid',solid:'#ff0000'}}],
      [{from:'a',out:'audio',to:'w',input:'audio'},{from:'a',out:'audio',to:'e',input:'audio'},{from:'w',out:'shape',to:'e',input:'emit'},{from:'e',out:'shape',to:'q',input:'shape'},{from:'q',out:'shape',to:'out',input:'image'}]));
     await page.waitForFunction(()=>pro.emitPoints('e')?.length>1000,null,{timeout:15000});await page.waitForTimeout(2500);
     const [r,g,b,n]=await page.evaluate(()=>{const c=document.getElementById('preview'),x=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let r=0,g=0,b=0,n=0;for(let i=0;i<x.length;i+=16)if(x[i]+x[i+1]+x[i+2]>60){r+=x[i];g+=x[i+1];b+=x[i+2];n++;}return [r,g,b,n];});
     assert.ok(n>100&&r>2*(g+b)/2,`Palette colours emitted particles (rgb ${r},${g},${b} over ${n})`);}
    // Emitted particles spawn where the driver is drawn: a big ring keeps its hole (they used to start from a small ring whatever the scale).
    {await page.evaluate(p=>pro.importProject(p),L([{id:'w',type:'waveform2d',x:0,y:200,props:{mode:'circle',scale:150}},{id:'e',type:'gpuParticles',x:200,y:0,props:{mode:'simparticles'}}],
      [{from:'a',out:'audio',to:'w',input:'audio'},{from:'a',out:'audio',to:'e',input:'audio'},{from:'w',out:'shape',to:'e',input:'emit'},{from:'e',out:'shape',to:'out',input:'image'}]));
     await page.waitForFunction(()=>pro.emitPoints('e')?.length>1000,null,{timeout:15000});await page.waitForTimeout(3000);
     const hole=await page.evaluate(()=>{const c=document.getElementById('preview'),x=c.getContext('2d').getImageData(c.width/2-45,c.height/2-45,90,90).data;let n=0;for(let i=0;i<x.length;i+=4)if(x[i]+x[i+1]+x[i+2]>60)n++;return n;});
     assert.ok(hole<300,'Particles spawn at the waveform\'s drawn size: '+hole+' lit pixels inside a scale-150 ring');}
    // A 3D camera's depth of field also reaches the Waveform render of a 3D Object (classic Canvas 2D line drawers).
    // Text reads SOUND by default, and Weight thins or thickens it even in a single-weight font (Impact).
    {await page.evaluate(p=>pro.importProject(p),L([{id:'t',type:'text',x:200,y:0,props:{}}],[{from:'a',out:'audio',to:'t',input:'audio'},{from:'t',out:'shape',to:'out',input:'image'}]));
     assert.equal((await project()).layers[0].nodes.find(n=>n.id==='t').props.text,'SOUND');await page.waitForFunction(()=>pro.engine('t')?.status==='ready',null,{timeout:30000});await page.waitForTimeout(500);
     const lit={};for(const wt of ['Regular','Black']){await page.evaluate(wt=>{const k=pro.engine('t').controls({mode:'text'}).find(c=>c.type==='chips'&&c.options.some(o=>o.label==='Bold')).key;pro.setProperty('t','chips',{[k]:wt});},wt);await page.waitForTimeout(400);
       lit[wt]=await page.evaluate(()=>pro.engine('t').w.textLayoutData.grid.flat(3).filter(v=>v>0).length);}
     assert.ok(lit.Regular<lit.Black*.8,'Text weight changes the letters: '+JSON.stringify(lit));}
    // Text: plain letters in Inputs, Text / Image / Video EQ in Waveforms, 3D text in 3D; any generator masks any other.
    {const lib=await page.evaluate(()=>[...document.querySelectorAll('#library .panel')].map(p=>[...p.querySelectorAll('.library-node')].map(b=>b.textContent)));
     assert.ok(lib[0].includes('Text')&&!lib[0].includes('Text EQ')&&['Text EQ','Image EQ','Video EQ'].every(x=>lib[1].includes(x))&&lib[3].includes('3D text'),'Text in Inputs; EQ versions in Waveforms; 3D text in 3D');
     const run=async(nodes,edges)=>{await page.evaluate(p=>pro.importProject(p),L(nodes,edges));for(let i=0;i<60;i++){await page.waitForTimeout(150);const s=await page.evaluate(()=>{pro.draw();return Object.values(pro.stats().engines).every(e=>e.status==='ready');});if(s&&i>12)break;}
       return page.evaluate(()=>({px:pro.pixels(),err:pro.stats().errors}));};
     const T={id:'t',type:'plainText',x:300,y:520,props:{}},W={id:'w',type:'waveform2d',x:300,y:0,props:{mode:'linear'}},A=id=>({from:'a',out:'audio',to:id,input:'audio'});
     const text=await run([T],[{from:'t',out:'image',to:'out',input:'image'}]);assert.ok(text.px>20&&!text.err.length,'Plain text draws letters');
     const cut=await run([T,W],[A('w'),{from:'t',out:'image',to:'out',input:'image'},{from:'w',out:'shape',to:'t',input:'mask'}]);assert.ok(cut.px<text.px*.3&&!cut.err.length,'A waveform masks the text: '+cut.px);
     await page.locator('.node[data-id="t"] .node-head').click();assert.ok(await page.locator('.insp-fold[data-group="Mask"], #inspector [data-property="maskInvert"]').count()>0,'Mask settings show once a mask is wired');
     const inv=await run([{...T,props:{maskInvert:true}},W],[A('w'),{from:'t',out:'image',to:'out',input:'image'},{from:'w',out:'shape',to:'t',input:'mask'}]);assert.ok(inv.px>text.px*.6,'Invert keeps the rest');
     const wm=await run([T,W,{id:'d',type:'water',x:600,y:0,props:{}}],[A('w'),{from:'w',out:'shape',to:'d',input:'shape'},{from:'d',out:'shape',to:'out',input:'image'},{from:'t',out:'image',to:'w',input:'mask'}]);assert.ok(!wm.err.length,'A masked waveform still runs through deformers');
     const t3=await run([{id:'o',type:'waveform3d',x:300,y:0,props:{mode:'text3d',render:'polygons',words:'HI'}}],[A('o'),{from:'o',out:'shape',to:'out',input:'image'}]);assert.ok(t3.px>.3&&!t3.err.length,'3D text renders: '+t3.px);
     const ie=await run([{id:'i',type:'imageEQ',x:300,y:0,props:{}}],[A('i'),{from:'i',out:'shape',to:'out',input:'image'}]);assert.match(ie.err.join(),/load an image/,'Image EQ asks for its picture');
     // Tech Lines: thin lines while drawing, then the closed shape fills solid (and a Palette colours it).
     await run([{id:'k',type:'techLines',x:300,y:0,props:{speed:120,turns:8,hold:2,flash:0,hud:false,gallery:false,labels:0}},{id:'pl',type:'palette',x:600,y:0,props:{}}],[A('k'),{from:'k',out:'image',to:'pl',input:'shape'},{from:'pl',out:'shape',to:'out',input:'image'}]);
     const tlx=[];for(let i=0;i<40;i++){await page.waitForTimeout(200);tlx.push(await page.evaluate(()=>{pro.draw();return pro.pixels();}));}
     const lo=Math.min(...tlx.filter(x=>x>0)),hi=Math.max(...tlx);assert.ok(hi>lo*4&&hi>3&&!(await page.evaluate(()=>pro.stats().errors)).length,'Tech Lines draws lines, then fills the closed shape: '+lo+' → '+hi);}
     // Compositing (bottom of every emitter): Opacity fades its picture; Blend sets how it sits over a Merge's earlier inputs.
     {const c=await page.evaluate(async()=>{const L=(nodes,edges)=>({format:'audiograph-pro',version:10,layers:[{id:'L',name:'L',visible:true,opacity:1,blend:'source-over',nodes:[{id:'a',type:'audioIn',x:0,y:0,props:{}},...nodes,{id:'out',type:'output',x:900,y:0,props:{}}],edges}]}),bg={id:'bg',type:'background',x:0,y:0,props:{fill:'flat',c1:'#ffffff'}},A={from:'a',out:'audio',to:'w',input:'audio'};
       const lum=async(props,merge)=>{const w={id:'w',type:'waveform2d',x:300,y:0,props:{mode:'circle',lineWidth:12,...props}};
         pro.importProject(merge?L([bg,w,{id:'m',type:'merge',x:500,y:0,props:{}}],[A,{from:'bg',out:'image',to:'m',input:'a'},{from:'w',out:'shape',to:'m',input:'b'},{from:'m',out:'image',to:'out',input:'image'}])
           :L([w],[A,{from:'w',out:'shape',to:'out',input:'image'}]));await new Promise(r=>setTimeout(r,1200));let s=0;for(let i=0;i<3;i++){pro.draw();s+=pro.pixels();}return s/3;};
       return [await lum({}),await lum({compOpacity:10}),await lum({},true),await lum({compBlend:'screen'},true),pro.stats().errors.length];});
      assert.ok(c[1]<c[0]*.5&&c[3]>254&&c[3]>c[2]+1&&!c[4],'Emitter Compositing: opacity and blend apply: '+c.map(x=>x.toFixed?.(2)??x));}
     await checkPainting(page);
     // Strange Attractor: every system lights up, keeps moving and stays finite (morph, kick and spin on).
     {const r=await page.evaluate(async()=>{const out=[];for(const system of ['lorenz','aizawa','thomas','halvorsen','dadras','rossler']){
       pro.importProject({format:'audiograph-pro',version:10,layers:[{id:'L',name:'L',visible:true,opacity:1,blend:'source-over',nodes:[{id:'a',type:'audioIn',x:0,y:0,props:{}},{id:'t',type:'attractor',x:300,y:0,props:{system,count:800,kick:100,morph:100}},{id:'out',type:'output',x:900,y:0,props:{}}],edges:[{from:'a',out:'audio',to:'t',input:'audio'},{from:'t',out:'image',to:'out',input:'image'}]}]});
       await new Promise(r=>setTimeout(r,900));pro.draw();const a=pro.pixels();for(let i=0;i<20;i++)pro.draw();out.push([system,a,pro.pixels(),pro.stats().errors.length]);}return out;});
      assert.ok(r.every(([,a,b,e])=>a>.3&&b>.3&&Number.isFinite(b)&&!e),'Strange Attractor draws every system: '+JSON.stringify(r));}
     // Shade by Speed spreads the picture over many grey levels (so a Palette uses its whole ramp); Glow piles up at the top.
     {const g=await page.evaluate(async()=>{const levels=async shade=>{
       pro.importProject({format:'audiograph-pro',version:10,layers:[{id:'L',name:'L',visible:true,opacity:1,blend:'source-over',nodes:[{id:'a',type:'audioIn',x:0,y:0,props:{}},{id:'t',type:'attractor',x:300,y:0,props:{shade,hud:false,probes:0}},{id:'out',type:'output',x:900,y:0,props:{}}],edges:[{from:'a',out:'audio',to:'t',input:'audio'},{from:'t',out:'image',to:'out',input:'image'}]}]});
       await new Promise(r=>setTimeout(r,1500));pro.draw();const c=document.getElementById('preview'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,h=new Array(8).fill(0);let n=0;
       for(let i=0;i<d.length;i+=16){const l=(d[i]+d[i+1]+d[i+2])/3;if(l<12)continue;h[Math.min(7,l/32|0)]++;n++;}return [h.filter(x=>x>n*.04).length,h[7]/n];};
       return [await levels('speed'),await levels('glow')];});
      assert.ok(g[0][0]>=3&&g[0][1]<g[1][1]*.7,'Strange Attractor shades by speed across the ramp, without clipping to white: '+JSON.stringify(g));}
     // An emitter's Compositing blend reaches the layer stack through a Palette (canvas sources too) and clears when set back to Normal.
     {const r=await page.evaluate(async()=>{const out=[];for(const [t,o] of [['techLines','image'],['attractor','image'],['waveform2d','shape']])for(const cb of ['difference','source-over']){
       pro.importProject({format:'audiograph-pro',version:10,layers:[{id:'L',name:'L',visible:true,opacity:1,blend:'source-over',nodes:[{id:'a',type:'audioIn',x:0,y:0,props:{}},{id:'s',type:t,x:0,y:0,props:{compBlend:cb}},{id:'p',type:'palette',x:0,y:0,props:{}},{id:'o',type:'output',x:0,y:0,props:{}}],
         edges:[{from:'a',out:'audio',to:'s',input:'audio'},{from:'s',out:o,to:'p',input:'shape'},{from:'p',out:'shape',to:'o',input:'image'}]}]});
       await new Promise(r=>setTimeout(r,500));pro.draw();out.push(pro.stats().blends.L);}return out.join(' ');});
      assert.equal(r,'difference source-over difference source-over difference source-over','Compositing blend reaches the layer through a Palette and resets');}
     // Math / Tech waveforms: every mode draws through a Palette without errors.
     {const r=await page.evaluate(async()=>{const out=[];for(const [t,k,ms] of [['epicycles','shape',['star','heart','infinity','square','trefoil','spectrum','wave']],['polarPlot','curve',['rose','super','butterfly','cardioid','spectrum']],['cellular','mode',['life','brain','rule','highlife']],['oscilloscope','mode',['xy','yt','lissajous']],['radar','mode',['']]])for(const m of ms){
       pro.importProject({format:'audiograph-pro',version:10,layers:[{id:'L',name:'L',visible:true,opacity:1,blend:'source-over',nodes:[{id:'a',type:'audioIn',x:0,y:0,props:{}},{id:'s',type:t,x:0,y:0,props:{[k]:m}},{id:'p',type:'palette',x:0,y:0,props:{}},{id:'o',type:'output',x:0,y:0,props:{}}],
         edges:[{from:'a',out:'audio',to:'s',input:'audio'},{from:'s',out:'image',to:'p',input:'shape'},{from:'p',out:'shape',to:'o',input:'image'}]}]});
       for(let i=0;i<6;i++){await new Promise(r=>setTimeout(r,120));pro.draw();}const px=pro.pixels(),err=pro.stats().errors;if(!(px>.3)||err.length)out.push(t+':'+m+' '+px+' '+err.join());}return out.join(' | ');});
      assert.equal(r,'','Epicycles, Polar Plot, Cellular Automaton, Oscilloscope and Radar draw in every mode');}
     // Line styles draw on every new waveform; Motion blur draws in every mode.
     {const r=await page.evaluate(async()=>{const out=[],run=async(nodes,edges,tag)=>{pro.importProject({format:'audiograph-pro',version:10,layers:[{id:'L',name:'L',visible:true,opacity:1,blend:'source-over',nodes,edges}]});
       for(let i=0;i<8;i++){await new Promise(r=>setTimeout(r,100));pro.draw();}const px=pro.pixels(),err=pro.stats().errors;if(!(px>.3)||err.length)out.push(tag+' '+px+' '+err.join());};
       for(const t of ['attractor','techLines','epicycles','polarPlot','oscilloscope','radar'])for(const lineStyle of ['dashed','dotted','dashdot'])
         await run([{id:'a',type:'audioIn',x:0,y:0,props:{}},{id:'s',type:t,x:0,y:0,props:{lineStyle}},{id:'o',type:'output',x:0,y:0,props:{}}],[{from:'a',out:'audio',to:'s',input:'audio'},{from:'s',out:'image',to:'o',input:'image'}],t+':'+lineStyle);
       for(const mode of ['shutter','smear','directional','zoom','spin'])
         await run([{id:'a',type:'audioIn',x:0,y:0,props:{}},{id:'s',type:'radar',x:0,y:0,props:{}},{id:'m',type:'motionBlur',x:0,y:0,props:{mode,amount:80}},{id:'o',type:'output',x:0,y:0,props:{}}],
           [{from:'a',out:'audio',to:'s',input:'audio'},{from:'s',out:'image',to:'m',input:'image'},{from:'a',out:'audio',to:'m',input:'audio'},{from:'m',out:'image',to:'o',input:'image'}],'motionBlur:'+mode);
       return out.join(' | ');});
      assert.equal(r,'','Line styles and Motion blur modes draw');}
     // Replace: a library node dropped onto a node takes its place and keeps its wires.
     {const r=await page.evaluate(async()=>{
       pro.importProject({format:'audiograph-pro',version:10,layers:[{id:'L',name:'L',visible:true,opacity:1,blend:'source-over',nodes:[{id:'a',type:'audioIn',x:0,y:0,props:{}},{id:'w',type:'waveform2d',x:220,y:0,props:{mode:'spiral'}},{id:'p',type:'palette',x:440,y:0,props:{}},{id:'out',type:'output',x:660,y:0,props:{}}],edges:[{from:'a',out:'audio',to:'w',input:'audio'},{from:'w',out:'shape',to:'p',input:'shape'},{from:'p',out:'shape',to:'out',input:'image'}]}]});
       await new Promise(r=>setTimeout(r,400));const box=document.querySelector('#nodes .node[data-id=w]');box.scrollIntoView({block:'center',inline:'center'});const b=box.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2,vp=document.getElementById('graphViewport');
       const dt=new DataTransfer();dt.setData('application/audiograph-node',JSON.stringify({type:'attractor',props:{system:'aizawa'}}));
       vp.dispatchEvent(new DragEvent('dragover',{clientX:x,clientY:y,dataTransfer:dt,bubbles:true,cancelable:true}));const marked=box.classList.contains('replace-target');
       vp.dispatchEvent(new DragEvent('drop',{clientX:x,clientY:y,dataTransfer:dt,bubbles:true,cancelable:true}));
       const L=pro.getProject().layers[0],t=id=>L.nodes.find(n=>n.id===id)?.type,n=L.nodes.find(n=>n.type==='attractor');
       return [marked,L.nodes.length,!!t('w'),n?.props.system,n?.x,L.edges.map(e=>t(e.from)+'.'+e.out+'>'+t(e.to)+'.'+e.input).sort().join(' ')];});
      assert.deepEqual(r,[true,4,false,'aizawa',220,'attractor.image>palette.shape audioIn.audio>attractor.audio palette.shape>output.image'],'Dropping a node onto a node replaces it and keeps the wires');}
     // A node dragged across the graph onto another replaces it (where it fits); onto one it can't take over, it just moves.
     {const proj={format:'audiograph-pro',version:10,layers:[{id:'L',name:'L',visible:true,opacity:1,blend:'source-over',nodes:[{id:'a',type:'audioIn',x:0,y:0,props:{}},{id:'w',type:'waveform2d',x:220,y:0,props:{mode:'spiral'}},{id:'p',type:'palette',x:440,y:0,props:{}},{id:'out',type:'output',x:660,y:0,props:{}},{id:'t',type:'radar',x:220,y:320,props:{}}],edges:[{from:'a',out:'audio',to:'w',input:'audio'},{from:'w',out:'shape',to:'p',input:'shape'},{from:'p',out:'shape',to:'out',input:'image'}]}]};
      const drag=async(from,onto)=>{await page.evaluate(p=>{pro.importProject(p);},proj);await page.waitForTimeout(400);await page.evaluate(()=>pro.fit?.());
        const h=await page.locator(`#nodes .node[data-id=${from}] .node-head`).boundingBox(),b=await page.locator(`#nodes .node[data-id=${onto}]`).boundingBox();
        await page.mouse.move(h.x+20,h.y+h.height/2);await page.mouse.down();await page.mouse.move(h.x+40,h.y+h.height/2,{steps:3});await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:8});
        const marked=await page.locator(`#nodes .node[data-id=${onto}]`).evaluate(e=>e.classList.contains('replace-target'));await page.mouse.up();await page.waitForTimeout(200);
        return [marked,...await page.evaluate(()=>{const L=pro.getProject().layers[0],t=id=>L.nodes.find(n=>n.id===id)?.type;return [L.nodes.map(n=>n.id).sort().join(),L.edges.map(e=>t(e.from)+'.'+e.out+'>'+t(e.to)+'.'+e.input).sort().join(' ')];})];};
      assert.deepEqual(await drag('t','w'),[true,'a,out,p,t','audioIn.audio>radar.audio palette.shape>output.image radar.image>palette.shape'],'Dragging a node onto a node replaces it and keeps its wires');
      assert.deepEqual(await drag('p','a'),[false,'a,out,p,t,w','audioIn.audio>waveform2d.audio palette.shape>output.image waveform2d.shape>palette.shape'],'A node that cannot take over the wires does not replace');
      assert.deepEqual((await drag('t','out')).slice(0,2),[false,'a,out,p,t,w'],'The Output is never replaced');}
    // Cloner Scale: uniform and per axis, on top of the object's own size and stretch.
    {const lit=()=>page.evaluate(()=>{const c=document.getElementById('preview'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=16)if(d[i]+d[i+1]+d[i+2]>30)n++;return n;});
     const run=async props=>{await page.evaluate(p=>pro.importProject(p),L([{id:'o',type:'waveform3d',x:0,y:200,props:{mode:'cube',render:'normal'}},{id:'c',type:'cloner',x:300,y:0,props:{countX:3,countY:3,countZ:1,...props}}],[{from:'a',out:'audio',to:'c',input:'audio'},{from:'o',out:'object',to:'c',input:'object'},{from:'c',out:'shape',to:'out',input:'image'}]));
       await page.waitForFunction(()=>Object.values(pro.stats().engines).every(e=>e.status==='ready'),null,{timeout:30000});for(let i=0;i<12;i++){await page.waitForTimeout(150);await page.evaluate(()=>pro.draw());}return lit();};
     const base=await run({}),half=await run({scale:50}),thin=await run({scaleX:30,scaleZ:30});
     assert.ok(half<base*.5&&thin<base*.5,'Cloner Scale shrinks the clones, uniformly and per axis: '+[base,half,thin]);
     await page.evaluate(p=>pro.importProject(p),L([],[]));await (await reveal(page.locator('.library-node[data-type="cloner"]'))).click();
     const g=(await project()).layers[0],cl=g.nodes.find(n=>n.type==='cloner'),o=g.nodes.find(n=>n.type==='waveform3d'),fx=g.nodes.find(n=>n.type==='soundEffector');
     assert.ok(o?.props.mode==='cube'&&g.edges.some(e=>e.from===o.id&&e.to===cl.id&&e.input==='object')&&fx&&g.edges.some(e=>e.from===cl.id&&e.to===fx.id),'A new Cloner comes with a Cube and a Sound effector');}
    // Melt drips text downward (and heals at 0); Tunnel adds copies; Shader compiles its examples, runs as a generator and survives bad code.
    {const below=()=>page.evaluate(()=>{pro.draw();const c=document.getElementById('preview'),x=c.getContext('2d'),y0=Math.round(c.height*.78),d=x.getImageData(0,y0,c.width,c.height-y0).data;let n=0;for(let i=0;i<d.length;i+=16)if(d[i]>40)n++;return n;});
     const run=async(fx,props)=>{await page.evaluate(p=>pro.importProject(p),L([{id:'t',type:'plainText',x:200,y:0,props:{}},{id:'f',type:fx,x:420,y:0,props}],[{from:'t',out:'image',to:'f',input:'image'},{from:'f',out:'image',to:'out',input:'image'}]));await page.waitForTimeout(2500);return below();};
     const m=await run('melt',{react:'always'}),m0=await run('melt',{amount:0});assert.ok(m>m0+200,'Melt drips below the text: '+[m,m0]);
     const tn=await page.evaluate(async p=>{pro.importProject(p);await new Promise(r=>setTimeout(r,1500));pro.draw();return pro.stats().errors;},L([{id:'t',type:'plainText',x:200,y:0,props:{}},{id:'f',type:'tunnel',x:420,y:0,props:{}}],[{from:'t',out:'image',to:'f',input:'image'},{from:'f',out:'image',to:'out',input:'image'}]));assert.deepEqual(tn,[],'Tunnel runs');
     const wt=await page.evaluate(async p=>{pro.importProject(p);await new Promise(r=>setTimeout(r,1500));pro.draw();return [pro.stats().errors,pro.value('f')];},L([{id:'t',type:'plainText',x:200,y:0,props:{}},{id:'f',type:'warpTunnel',x:420,y:0,props:{react:'always',amount:90,curve:60}}],[{from:'t',out:'image',to:'f',input:'image'},{from:'f',out:'image',to:'out',input:'image'}]));assert.deepEqual(wt[0],[],'Warp tunnel runs');
     assert.deepEqual(await page.evaluate(async p=>{pro.importProject(p);await new Promise(r=>setTimeout(r,800));pro.draw();return pro.stats().errors;},L([{id:'t',type:'plainText',x:200,y:0,props:{}},{id:'f',type:'lights',x:420,y:200,props:{}}],[{from:'t',out:'image',to:'f',input:'image'},{from:'t',out:'image',to:'out',input:'image'}])),[],'Lights sits beside Output without a controller');
     assert.deepEqual(await page.evaluate(async()=>Array.from((await import('./lights.js')).adalight(new Uint8Array([1,2,3,4,5,6])))),[65,100,97,0,1,0x54,1,2,3,4,5,6],'Lights speaks Adalight');
     assert.ok(await page.evaluate(()=>!!pro.autopilot.parse('flying through hyperspace').fx.warpTunnel),'Hyperspace asks for the warp tunnel');
     await page.evaluate(p=>pro.importProject(p),L([{id:'f',type:'shader',x:420,y:0,props:{}}],[{from:'f',out:'image',to:'out',input:'image'}]));await page.evaluate(()=>pro.select('f'));
     for(const ex of ['Sound rings','Kaleidoscope','Plasma']){await page.locator(`#properties [data-property="example"] button:text-is("${ex}")`).click();await page.waitForTimeout(500);assert.equal(await page.locator('.shader-err').count(),0,ex+' compiles');}
     await lit(.2);// Plasma generates a picture with no input
     await page.fill('#properties textarea.shader-code','void mainImage(out vec4 o,in vec2 f){ o=vec4(1) }');await page.click('#shaderApply');await page.waitForTimeout(500);
     assert.match(await page.locator('.shader-err').textContent(),/line 1/,'A broken shader shows its error line');assert.equal((await project()).layers[0].nodes.find(n=>n.id==='f').props.example,'Custom');
     await page.fill('#properties textarea.shader-code','uniform float red; // @knob 0..1 =1\nvoid mainImage(out vec4 o,in vec2 f){ o=vec4(red,0,0,1); }');await page.keyboard.press('Control+Enter');await page.waitForTimeout(500);
     assert.equal(await page.locator('.shader-err').count(),0,'Fixed code compiles');assert.ok(await page.locator('#properties [data-property="k1"]').count(),'@knob lines become knobs');}
    // MIDI learn: click a knob, move a controller knob; a pad toggles Blackout; mappings live in the scene. Share links round-trip. Export renders an MP4.
    {await page.evaluate(p=>pro.importProject(p),L([{id:'w',type:'waveform2d',x:420,y:0,props:{}}],[{from:'a',out:'audio',to:'w',input:'audio'},{from:'w',out:'shape',to:'out',input:'image'}]));
     await page.evaluate(()=>pro.select('w'));await page.click('#midiButton');await page.waitForSelector('#midiPanel:not([hidden])');
     const knob=page.locator('#properties .knob').first(),key=await knob.locator('.knob-input').getAttribute('data-property');await knob.click();
     await page.evaluate(()=>pro.midi.inject([0xB0,21,0]));await page.waitForTimeout(100);
     let w=(await project()).layers[0].nodes.find(n=>n.id==='w');assert.equal(w.midi?.[key],'cc:1:21','Learn binds the moved controller');const lo=w.props[key];
     await page.evaluate(()=>pro.midi.inject([0xB0,21,127]));await page.waitForTimeout(600);
     assert.ok((await project()).layers[0].nodes.find(n=>n.id==='w').props[key]>lo,'The mapped CC drives the knob');
     await page.click('#midiPanel [data-midi-action="blackout"]');await page.evaluate(()=>pro.midi.inject([0x90,36,100]));
     assert.equal((await page.evaluate(()=>pro.midi.actions())).blackout,'note:1:36','A pad maps to Blackout');
     await page.keyboard.press('Escape');await page.keyboard.press('Escape');assert.ok(await page.locator('#midiPanel').isHidden(),'Esc leaves MIDI learn');
     await page.evaluate(()=>pro.midi.inject([0x90,36,100]));assert.equal(await page.evaluate(()=>pro.midi.blackout()),true,'The pad blacks out the output');
     await page.evaluate(()=>pro.midi.inject([0x90,36,100]));assert.equal(await page.evaluate(()=>pro.midi.blackout()),false);
     const link=await page.evaluate(()=>pro.share.link());assert.match(link,/#scene=[\w-]+$/);
     await page.evaluate(p=>pro.importProject(p),L([],[]));
     assert.equal(await page.evaluate(l=>pro.share.open(l),link),true);const back=(await project()).layers[0].nodes.find(n=>n.id==='w');
     assert.equal(back?.midi?.[key],'cc:1:21','A shared link brings the scene back, MIDI mapping included');
     await page.evaluate(()=>pro.midi.inject([0x90,36,100]));await page.evaluate(()=>pro.midi.inject([0x90,36,100]));// leave blackout off
     const r=await page.evaluate(()=>pro.exportVideo({tone:1,height:720,fps:30}));
     assert.equal(r.frames,30,'Export renders every frame');assert.ok(r.bytes>10000&&String.fromCharCode(...r.head.slice(4,8))==='ftyp','Export makes an MP4: '+JSON.stringify(r));
     await lit(.2);}
    // 3D text is extruded from the letters' outlines (not voxels); wheel zoom on classic 3D renders natively; pinch; Fit tidies; loopback input.
    {const vs=page.viewportSize();await page.setViewportSize({width:1540,height:1020});
      await page.evaluate(p=>pro.importProject(p),L([{id:'t',type:'waveform3d',x:200,y:0,props:{mode:'text3d',render:'waveform',words:'O'}}],[{from:'a',out:'audio',to:'t',input:'audio'},{from:'t',out:'shape',to:'out',input:'image'}]));
      await page.waitForFunction(()=>pro.engine('t')?.w?._objBuiltinCache?.text3d,null,{timeout:25000});
      const m=await page.evaluate(()=>{const c=pro.engine('t').w._objBuiltinCache.text3d;return {edges:c?.edges?.length||0,faces:c?.faces.length||0,offGrid:c?c.verts.filter(v=>Math.abs(v[0]*1e3%1)>.01).length/c.verts.length:0};});
      assert.ok(m.edges>20&&m.faces>40&&m.faces<6000&&m.offGrid>.3,'3D text is a smooth outline mesh with its own wireframe: '+JSON.stringify(m));
      const b=await page.locator('#preview').boundingBox();await page.mouse.move(b.x+b.width/2,b.y+b.height/2);
      for(let i=0;i<4;i++)await page.mouse.wheel(0,-120);await page.waitForTimeout(500);
      const z=await page.evaluate(()=>[pro.getProject().layers[0].view?.zm,pro.engine('t').w.__agVZ]);
      assert.ok(z[0]>1.5&&Math.abs(z[1]-z[0])<.01,'The wheel zooms the 3D text natively (sharp): '+z);
      await page.keyboard.down('Control');await page.mouse.wheel(0,40);await page.keyboard.up('Control');await page.waitForTimeout(200);
      assert.ok((await page.evaluate(()=>pro.getProject().layers[0].view.zm))<z[0]/1.3,'Trackpad pinch (Ctrl + wheel) zooms out at pinch speed');
      await page.evaluate(()=>{const c=document.getElementById('preview'),r=c.getBoundingClientRect();for(const s of [1,2]){const e=new Event(s===1?'gesturestart':'gesturechange',{cancelable:true});e.scale=s;e.clientX=r.x+r.width/2;e.clientY=r.y+r.height/2;c.dispatchEvent(e);}});
      await page.waitForTimeout(200);assert.ok(await page.evaluate(()=>pro.getProject().layers[0].view.zm>1),'Safari pinch zooms');
      // Fit: scrambled nodes get arranged into overlap-free columns in one undo step; a tidy graph is only framed.
      await page.evaluate(()=>{pro.loadTemplate('Glass');const p=pro.getProject();let s=7;const r=()=>(s=(s*9301+49297)%233280)/233280;for(const n of p.layers[0].nodes){n.x=Math.round(r()*500);n.y=Math.round(r()*400);}pro.importProject(p);});
      await page.waitForTimeout(500);const pos=()=>page.evaluate(()=>JSON.stringify(pro.getProject().layers[0].nodes.map(n=>[n.x,n.y])));const messy=await pos();
      await page.click('#fit');await page.waitForTimeout(500);
      const t=await page.evaluate(()=>{const g=pro.getProject().layers[0],box=new Map([...document.querySelectorAll('#nodes .node')].map(b=>[b.dataset.id,{x:b.offsetLeft,y:b.offsetTop,w:b.offsetWidth,h:b.offsetHeight}])),bs=[...box.values()];let ov=0;
        for(let i=0;i<bs.length;i++)for(let j=i+1;j<bs.length;j++){const a=bs[i],b=bs[j];if(a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h)ov++;}
        return [ov,g.edges.filter(e=>box.get(e.from).x+box.get(e.from).w>box.get(e.to).x).length];});
      assert.deepEqual(t,[0,0],'Fit arranges a messy graph: no overlaps, wires run left to right');
      const tidy=await pos();await page.click('#fit');await page.waitForTimeout(300);assert.equal(await pos(),tidy,'Fit leaves a tidy graph alone');
      await page.click('#undo');await page.waitForTimeout(300);assert.equal(await pos(),messy,'One undo restores the old layout');
      // Input menu: a loopback device makes System one click (no screen-share picker); the choice is remembered.
      await page.evaluate(()=>{window.__calls=[];const md=navigator.mediaDevices,fake=()=>{const c=new AudioContext(),o=c.createOscillator(),d=c.createMediaStreamDestination();o.connect(d);o.start();return d.stream;};
        md.enumerateDevices=async()=>[{kind:'audioinput',deviceId:'mic1',label:'Built-in Microphone'},{kind:'audioinput',deviceId:'bh',label:'BlackHole 2ch'}];
        md.getUserMedia=async c=>{__calls.push('gum:'+(c.audio.deviceId?.exact||''));return fake();};md.getDisplayMedia=async()=>{__calls.push('gdm');return fake();};});
      const aid=await page.evaluate(()=>pro.getProject().layers[0].nodes.find(n=>n.type==='audioIn').id);await page.evaluate(id=>pro.select(id),aid);await page.waitForTimeout(400);
      await page.click('#system');await page.waitForTimeout(400);
      assert.deepEqual(await page.evaluate(()=>[__calls,document.getElementById('system').classList.contains('on')]),[['gum:bh'],true],'System uses the loopback device directly');
      await page.click('#system');await page.selectOption('#inputDevice','mic1');await page.click('#mic');await page.waitForTimeout(300);
      assert.deepEqual(await page.evaluate(()=>[__calls.at(-1),localStorage.getItem('ag.inputDevice')]),['gum:mic1','mic1'],'Mic uses the chosen input and remembers it');
      await page.click('#mic');await page.evaluate(()=>localStorage.removeItem('ag.inputDevice'));await page.setViewportSize(vs);
    }
    {const sp=await browser.newPage({viewport:{width:1200,height:800}});
      await sp.goto(new URL('?splash',proUrl).href);await sp.waitForSelector('.splash-item');
      assert.deepEqual(await sp.$$eval('.splash-item',b=>b.map(x=>x.textContent)),['Visualize','3D','Particles','Presets','Auto-play','Project','Export','Share'],'Splash shows eight sections');
      assert.equal(await sp.$$eval('.splash-item',b=>new Set(b.map(x=>Math.round(x.getBoundingClientRect().top))).size),1,'Desktop splash shortcuts stay on one row');
      await sp.waitForSelector('.splash-video.ready',{timeout:15000});
      assert.equal(await sp.evaluate(()=>getComputedStyle(document.getElementById('preview')).visibility),'hidden','The studio preview is hidden behind the splash');
      await sp.click('[data-splash=project]');
      assert.equal(await sp.evaluate(()=>getComputedStyle(document.getElementById('preview')).visibility),'visible','The preview returns after the splash');
      assert.ok(await sp.evaluate(()=>[...document.querySelectorAll('.splash-video')].every(v=>v.paused)),'Closing the splash pauses its video');
      assert.deepEqual(await sp.evaluate(()=>[document.getElementById('splash').hidden,document.body.classList.contains('ws-map')]),[true,true],'Splash Project opens Mapping');
      assert.equal(await sp.evaluate(()=>document.getElementById('tourStep').textContent),'Mapping · 1 of 15','A splash section opens its guide');
      await sp.evaluate(()=>document.querySelector('#mapPanel [data-map-cat=scene]').classList.add('collapsed'));await sp.click('#tourNext');
      assert.ok(await sp.locator('[data-property=mapAdd]').isVisible(),'A guide opens the folded section that holds its target');
      await sp.click('#tourSkip');
      await sp.evaluate(()=>__agSplash.open());await sp.click('[data-splash=export]');for(let k=0;k<2;k++)await sp.click('#tourNext');
      assert.equal(await sp.locator('#tourNext').textContent(),'Export video');await sp.click('#tourNext');
      assert.equal(await sp.evaluate(()=>document.getElementById('exportDialog').open),true,'The Export guide ends by opening Export');await sp.keyboard.press('Escape');
      await sp.evaluate(()=>__agSplash.open());await sp.click('#splashTour');
      assert.equal(await sp.evaluate(()=>document.getElementById('tourStep').textContent),'Step 1 of '+(await sp.evaluate(()=>pro.tour.steps.length)),'Splash starts the First Mile');await sp.click('#tourSkip');
      assert.deepEqual(await sp.$$eval('.splash-actions button',b=>b.map(x=>x.textContent)),['Start','Tutorial'],'Splash has Start and Tutorial side by side');
      await sp.evaluate(()=>__agSplash.open());await sp.click('#splashStart');assert.equal(await sp.evaluate(()=>document.getElementById('splash').hidden),true,'Start closes the splash');
      assert.equal(await sp.evaluate(()=>document.querySelector('.node.selected')?.dataset.type),'audioIn','Start selects the Audio node');
      assert.deepEqual(await sp.evaluate(()=>[...document.querySelectorAll('label:has(#audioFile),#mic,#system')].map(b=>b.classList.contains('needs-sound'))),[true,true,true],'Load file, Mic and System glow until a source is chosen');
      await sp.evaluate(()=>__agSplash.open());await sp.keyboard.press('Escape');
      assert.equal(await sp.evaluate(()=>document.getElementById('splash').hidden),true,'Esc closes the splash');
      await sp.evaluate(()=>pro.loadTemplate('Doppler'));assert.equal(await sp.evaluate(()=>pro.getProject().layers.length),2,'Doppler preset loads its two layers');
      await sp.close();}
    // Waveform inspector: Line style (with the Lines knobs) is first under the mode menu; per-node Reset; project Reset keeps the Audio settings.
    {
      await page.evaluate(p=>pro.importProject(p),L([{id:'w',type:'waveform2d',x:200,y:0,props:{mode:'circle',thick:5,lineShape:'dotted'}}],[{from:'a',out:'audio',to:'w',input:'audio'},{from:'w',out:'shape',to:'out',input:'image'}]));
      await page.evaluate(()=>pro.select('w'));await page.waitForTimeout(600);
      const folds=await page.evaluate(()=>[...document.querySelectorAll('#properties .insp-fold')].map(f=>f.dataset.group));
      if(folds[0]!=='Line style'||folds.includes('Lines'))throw new Error('Line style should be the first fold and hold the Lines knobs: '+folds);
      await page.click('#resetNode');await page.waitForTimeout(300);
      const w=(await project()).layers[0].nodes.find(n=>n.id==='w').props;
      if(w.mode!=='circle'||w.thick!==1||w.lineShape!=='straight')throw new Error('Node Reset: '+JSON.stringify(w));
      await page.evaluate(()=>{const p=pro.getProject();p.layers[0].nodes.find(n=>n.type==='audioIn').props.gain=3.5;pro.importProject(p);});
      await page.click('#reset');await page.waitForTimeout(500);
      if(!(await project()).layers.flatMap(l=>l.nodes).filter(n=>n.type==='audioIn').every(n=>n.props.gain===3.5))throw new Error('Reset should keep the Audio node settings');
    }
    // Glitch (Post FX): slices / RGB split / blocks on a picture, quiet at amount 0.
    {
      const gsig=()=>page.evaluate(()=>{pro.draw();const c=document.getElementById('preview'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,o=[];for(let i=0;i<d.length;i+=388)o.push(d[i]+d[i+1]+d[i+2]);return o;});
      const shot=async amount=>{
        await page.evaluate(p=>pro.importProject(p),L([{id:'t',type:'plainText',x:200,y:0,props:{}},{id:'g',type:'glitch',x:420,y:0,props:{amount,react:'always',threshold:0}}],
          [{from:'t',out:'image',to:'g',input:'image'},{from:'g',out:'image',to:'out',input:'image'}]));
        await page.waitForTimeout(500);await page.evaluate(()=>pro.pause(true));await page.waitForTimeout(300);const s=await gsig();await page.evaluate(()=>pro.pause(false));return s;};
      const a0=await shot(0),a1=await shot(100);
      const d=a0.reduce((s,v,i)=>s+Math.abs(v-a1[i]),0)/a0.length;
      if(!(d>10))throw new Error('Glitch at full amount should visibly break up the picture (diff '+d.toFixed(1)+')');
      if((await page.evaluate(()=>pro.stats().errors)).length)throw new Error('Glitch raised errors');
      // Strobe at a steady 10 / s: Safe holds it to 3 flashes a second; off, it flashes every frame step.
      const flashes=async safe=>{await page.evaluate(p=>pro.importProject(p),L([{id:'t',type:'plainText',x:200,y:0,props:{}},{id:'s',type:'strobe',x:420,y:0,props:{react:'tempo',rate:10,safe}}],
          [{from:'t',out:'image',to:'s',input:'image'},{from:'s',out:'image',to:'out',input:'image'}]));await page.waitForTimeout(500);
        const v=[];const t0=Date.now();while(Date.now()-t0<2000){const s=await gsig();v.push(s.reduce((a,b)=>a+b,0)/s.length);await page.waitForTimeout(16);}
        return v.filter((x,i)=>i&&x>v[i-1]+40).length;};
      const safeN=await flashes(true),fastN=await flashes(false);
      if(!(safeN>=3&&safeN<=7&&fastN>safeN*1.8))throw new Error(`Strobe flashes: safe ${safeN}, unsafe ${fastN}`);
    }
    // Water: a 2D waveform (Rings / Field / Surface) and a Water ripples deformer, both fed by beat-dropped ripples.
    {const sig=()=>page.evaluate(()=>{const c=document.getElementById('preview'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,o=[];for(let i=0;i<d.length;i+=388)o.push(d[i]+d[i+1]+d[i+2]);return o;});
     const dif=(a,b)=>a.reduce((s,v,i)=>s+Math.abs(v-b[i]),0)/a.length;
     await page.evaluate(p=>pro.importProject(p),L([{id:'w',type:'waveform2d',x:200,y:0,props:{mode:'water'}}],[{from:'a',out:'audio',to:'w',input:'audio'},{from:'w',out:'shape',to:'out',input:'image'}]));await page.waitForFunction(()=>pro.engine('w')?.status==='ready',null,{timeout:30000});await lit();
     for(const view of ['rings','field','surface']){await page.evaluate(async v=>{const e=pro.engine('w');await e.ready;e.w.setWaterView(v);},view);await page.waitForTimeout(1200);
       const a=await sig();await page.waitForTimeout(600);const b=await sig(),st=await page.evaluate(()=>{const w=pro.engine('w').w;return{view:w.waterView,drops:w.agPond.S.wave.drops.length,lines:w.lastFrameLines.lines.length};});
       assert.ok(st.view===view&&st.drops>0&&st.lines>50&&await page.evaluate(()=>pro.pixels())>.3,'Water '+view+' draws ripples: '+JSON.stringify(st));
       assert.ok(dif(a,b)>1,'Water '+view+' ripples move');}
     // Outline draws in every view; Angle turns plain ticks; a waveform switched to Water starts with short ticks.
     for(const view of ['rings','field','surface']){const px=await page.evaluate(view=>{const w=pro.engine('w').w,c=w.document.createElement('canvas');c.width=c.height=400;const x=c.getContext('2d'),vals=Array.from({length:150},(_,i)=>.5+.4*Math.sin(i)),out=[];
       w.waterView=view;for(const [o,a] of [[false,0],[true,0],[false,60]]){w.showOutline=o;w.outlineStyle='solid';w.styleAngle=a*Math.PI/180;x.clearRect(0,0,400,400);w.agWater.draw(x,400,400,vals,{height:.5,thick:2},false);out.push(c.toDataURL());}
       w.showOutline=false;w.styleAngle=0;return out;},view);
       assert.ok(px[1]!==px[0],'Water '+view+' draws an outline');if(view==='rings')assert.ok(px[2]!==px[0],'Line style Angle turns Water ticks');}
     {const g=(await project()).layers[0];await page.evaluate(()=>{pro.addNode('waveform2d',300,300);});const nw=(await project()).layers[0].nodes.at(-1);
      await page.evaluate(id=>pro.setProperty(id,'mode','water'),nw.id);assert.equal((await project()).layers[0].nodes.find(n=>n.id===nw.id).props.height,10,'Water defaults to line height 10');}
     assert.deepEqual(await page.evaluate(()=>pro.stats().errors),[]);
     for(const mode of ['circle','growth']){
       await page.evaluate(p=>pro.importProject(p),L([{id:'w',type:'waveform2d',x:200,y:0,props:{mode}},{id:'d',type:'water',x:400,y:0,props:{amount:100}}],[{from:'a',out:'audio',to:'w',input:'audio'},{from:'w',out:'shape',to:'d',input:'shape'},{from:'d',out:'shape',to:'out',input:'image'}]));
       await lit();await page.waitForTimeout(2000);await page.evaluate(()=>pro.pause(true));await page.evaluate(()=>pro.draw());await page.waitForTimeout(150);
       const on=await sig(),drops=await page.evaluate(()=>pro.engine('w').w.agPond.S.def.drops.length);
       await page.evaluate(()=>{pro.setProperty('d','amount',0);pro.draw();});await page.waitForTimeout(150);const off=await sig();
       await page.evaluate(()=>{pro.setProperty('d','amount',0);pro.draw();});await page.waitForTimeout(150);const off2=await sig();
       assert.ok(drops>0&&dif(on,off)>2*dif(off,off2)+.3,'Water ripples deform '+mode+(mode==='growth'?' (GPU warp)':'')+': '+dif(on,off).toFixed(2)+' vs '+dif(off,off2).toFixed(2));
       await page.evaluate(()=>pro.pause(false));}}
    // 3D camera focal length: the Cloner's lens (28 mm = the original view) and the classic 3D modes' perspective.
    {await page.evaluate(()=>pro.importProject({format:'audiograph-pro',version:10,layers:[{id:'F',name:'F',visible:true,opacity:1,blend:'source-over',
       nodes:[{id:'a',type:'audioIn',x:0,y:0,props:{}},{id:'o',type:'waveform3d',x:200,y:0,props:{mode:'cube'}},{id:'cl',type:'cloner',x:400,y:0,props:{countX:4,countY:1,countZ:4}},{id:'c',type:'camera3d',x:600,y:0,props:{dof:0}},{id:'out',type:'output',x:800,y:0,props:{}}],
       edges:[{from:'a',out:'audio',to:'cl',input:'audio'},{from:'o',out:'object',to:'cl',input:'object'},{from:'cl',out:'shape',to:'c',input:'shape'},{from:'c',out:'shape',to:'out',input:'image'}]}]}));
     await page.waitForFunction(()=>pro.engine('cl')?.status==='ready',null,{timeout:30000});await page.waitForTimeout(1200);await page.evaluate(()=>pro.pause(true));
     const shot=async f=>{await page.evaluate(f=>pro.setProperty('c','focal',f),f);await page.waitForTimeout(600);await page.evaluate(()=>pro.draw());await page.waitForTimeout(300);
       return page.evaluate(()=>{const c=document.getElementById('preview');return Array.from(c.getContext('2d').getImageData(0,0,c.width,c.height).data.filter((_,i)=>i%64===0));});};
     const dif=(a,b)=>a.reduce((s,v,i)=>s+Math.abs(v-b[i]),0)/a.length,f28=await shot('28'),f14=await shot('14'),f200=await shot('200'),f28b=await shot('28');
     assert.equal(await page.evaluate(()=>pro.engine('cl').w.document.getElementById('pG3Focal').value),'28','Focal length reaches the Cloner');
     assert.ok(dif(f28,f14)>4*dif(f28,f28b)+1&&dif(f28,f200)>4*dif(f28,f28b)+1,'Wide and long lenses change the Cloner view');
     await page.evaluate(()=>pro.pause(false));
     await page.evaluate(p=>pro.importProject(p),L([{id:'o',type:'waveform3d',x:0,y:200,props:{mode:'sphere',render:'waveform'}},{id:'c',type:'camera3d',x:200,y:0,props:{focal:'200'}}],[{from:'a',out:'audio',to:'o',input:'audio'},{from:'o',out:'shape',to:'c',input:'shape'},{from:'c',out:'shape',to:'out',input:'image'}]));
     await page.waitForFunction(()=>pro.engine('o')?.status==='ready',null,{timeout:30000});await page.waitForTimeout(500);
     assert.ok(Math.abs(await page.evaluate(()=>pro.engine('o').w.__agFocal)-200/28)<1e-6,'Classic 3D modes take the focal length as perspective');}
    {const sharp=async dof=>{await page.evaluate(p=>pro.importProject(p),L([{id:'o',type:'waveform3d',x:0,y:200,props:{mode:'sphere',render:'waveform'}},{id:'c',type:'camera3d',x:200,y:0,props:{dof,focus:100}}],[{from:'a',out:'audio',to:'o',input:'audio'},{from:'o',out:'shape',to:'c',input:'shape'},{from:'c',out:'shape',to:'out',input:'image'}]));
       await page.waitForTimeout(900);return page.evaluate(()=>{pro.draw();const c=document.getElementById('preview'),x=c.getContext('2d').getImageData(0,0,c.width,c.height).data,W=c.width;let g=0,n=0;for(let y=0;y<c.height;y+=2)for(let X=1;X<W;X+=2){const i=(y*W+X)*4;g+=Math.abs(x[i]+x[i+1]+x[i+2]-x[i-4]-x[i-3]-x[i-2]);n++;}return g/n;});};
     const s0=await sharp(0),s1=await sharp(100);
     assert.ok(s1<s0*.5,'Depth of field blurs a Waveform-render sphere: sharpness '+s0.toFixed(2)+' → '+s1.toFixed(2));}
    // A 3D Model comes wired into a 3D camera that holds the view; the point cloud is framed like the other renders.
    {await page.evaluate(p=>pro.importProject(p),L([],[]));
     await (await reveal(page.locator('.library-node[data-type="waveform3d"][data-mode="model"]').first())).click();
     const g=(await project()).layers[0],m=g.nodes.find(n=>n.type==='waveform3d'),c=g.nodes.find(n=>n.type==='camera3d');
     assert.ok(m&&c&&g.edges.some(e=>e.from===m.id&&e.out==='shape'&&e.to===c.id),'A new 3D Model comes wired into a 3D camera');
     await page.waitForTimeout(1200);
     const knobs=await page.evaluate(()=>[...document.querySelectorAll('#properties [class*=label]')].map(l=>l.textContent));
     assert.ok(knobs.includes('Max Faces')&&!['Perspective','Tilt','Rotate','3D tilt','3D rotate'].some(k=>knobs.includes(k)),'The camera owns the view: '+knobs.join('|'));
     const tall=async r=>{await page.evaluate(p=>pro.importProject(p),L([{id:'m',type:'waveform3d',x:300,y:0,props:{mode:'model',render:r}},{id:'c',type:'camera3d',x:500,y:0,props:{tilt:0}}],
         [{from:'a',out:'audio',to:'m',input:'audio'},{from:'m',out:'shape',to:'c',input:'shape'},{from:'c',out:'shape',to:'out',input:'image'}]));
       await lit();await page.waitForTimeout(1500);
       return page.evaluate(()=>{pro.draw();const cv=document.getElementById('preview'),W=cv.width,H=cv.height,d=cv.getContext('2d').getImageData(0,0,W,H).data;let y0=H,y1=0;
         for(let y=0;y<H;y+=2)for(let x=0;x<W;x+=2){const i=(y*W+x)*4;if(d[i]+d[i+1]+d[i+2]>120){y0=Math.min(y0,y);y1=Math.max(y1,y);}}return (y1-y0)/H;});};
     const hp=await tall('polygons'),hc=await tall('points');
     assert.ok(hc>hp*.7&&hc<hp*1.4,'A point cloud is framed like the polygons: '+hp.toFixed(2)+' vs '+hc.toFixed(2));
     await page.evaluate(()=>pro.select('m'));
     const box=await page.locator('#preview').boundingBox(),cx=box.x+box.width/2,cy=box.y+box.height/2;
     await page.mouse.move(cx,cy);await page.mouse.down();await page.mouse.move(cx+100,cy+40,{steps:5});await page.mouse.up();
     await page.mouse.wheel(0,-300);await page.waitForTimeout(600);
     const cam=(await project()).layers[0].nodes.find(n=>n.id==='c').props;
     assert.ok(cam.turn<-20&&cam.tilt>5&&cam.zoom>110&&!(await project()).layers[0].view,'The viewport drives the 3D camera: '+JSON.stringify(cam));
     await page.mouse.dblclick(cx,cy);const r0=(await project()).layers[0].nodes.find(n=>n.id==='c').props;
     assert.ok(r0.turn===0&&r0.tilt===18&&r0.zoom===100,'Double-click resets the camera');
     assert.deepEqual(await page.evaluate(()=>pro.stats().errors),[],'Camera-framed model renders without errors');}
    // Animated GLB / glTF models play in the 3D Object (and so in Cloners and emit); skinned rigs follow their joints.
    {await page.evaluate(p=>pro.importProject(p),L([{id:'o',type:'waveform3d',x:0,y:200,props:{mode:'model',render:'normal'}}],[{from:'a',out:'audio',to:'o',input:'audio'},{from:'o',out:'shape',to:'out',input:'image'}]));
     await page.evaluate(()=>pro.select('o'));await page.waitForTimeout(1200);await page.setInputFiles('#emitterMedia',gltfFile());await page.waitForTimeout(800);
     const cx=()=>page.evaluate(()=>{const m=pro.engine('o').w.objModelData;return m.verts.slice(0,8).reduce((s,v)=>s+v[0],0)/8;});
     const xs=[];for(let i=0;i<4;i++){xs.push(await cx());await page.waitForTimeout(260);}
     assert.ok(Math.max(...xs)-Math.min(...xs)>.3,'An animated glTF moves: '+xs.map(x=>x.toFixed(2)));
     assert.ok(await page.locator('#properties [data-property=animSpeed]').count(),'Animated models get an Animation speed knob');
     const q=await project();q.layers[0].nodes.find(n=>n.id==='o').props.animSpeed=0;await page.evaluate(p=>pro.importProject(p,'still'),q);await page.waitForTimeout(400);
     const s0=await cx();await page.waitForTimeout(500);assert.equal(await cx(),s0,'Speed 0 holds the pose');
     assert.ok(await litCount()>200,'The animated model renders');
     const sk=await page.evaluate(async t=>{const {parseGLTF,pose}=await import('./gltf.js');const m=parseGLTF(new TextEncoder().encode(t).buffer);
       const at=s=>pose(m,0,s).verts.slice(0,8).reduce((a,v)=>a+v[0],0)/8;return [m.skins.length,at(0),at(.5),at(.99)];},gltfFile.skinned().buffer.toString());
     assert.ok(sk[0]===1&&sk[1]<sk[2]&&sk[2]<sk[3],'A skinned mesh follows its animated joint: '+sk);}
    // A still model denser than the animated budget keeps every face for the GPU renders (no holes in Normal / Point cloud).
    {const N=150,pts=[],idx=[];for(let y=0;y<=N;y++)for(let x=0;x<=N;x++)pts.push(`(${x},${y},0)`);
     for(let y=0;y<N;y++)for(let x=0;x<N;x++){const a=y*(N+1)+x;idx.push(a,a+1,a+N+2,a+N+1);}
     const usda=`#usda 1.0\ndef Mesh "Grid"\n{\n    int[] faceVertexCounts = [${idx.map(()=>4).slice(0,N*N)}]\n    int[] faceVertexIndices = [${idx}]\n    point3f[] points = [${pts}]\n}\n`;
     await page.evaluate(p=>pro.importProject(p),L([{id:'o',type:'waveform3d',x:0,y:200,props:{mode:'model',render:'normal'}}],[{from:'a',out:'audio',to:'o',input:'audio'},{from:'o',out:'shape',to:'out',input:'image'}]));
     await page.evaluate(()=>pro.select('o'));await page.waitForTimeout(1200);await page.setInputFiles('#emitterMedia',{name:'grid.usda',mimeType:'text/plain',buffer:Buffer.from(usda)});await page.waitForTimeout(800);
     assert.equal(await page.evaluate(()=>pro.engine('o').w.objModelData.faces.length),45000,'A dense still model keeps all its faces in 3D Object');}
    // Animated FBX (e.g. Mixamo) plays like a GLB: the skinned quad slides with its bone; the empty one-frame take is skipped.
    {await page.evaluate(p=>pro.importProject(p),L([{id:'o',type:'waveform3d',x:0,y:200,props:{mode:'model',render:'normal'}}],[{from:'a',out:'audio',to:'o',input:'audio'},{from:'o',out:'shape',to:'out',input:'image'}]));
     await page.evaluate(()=>pro.select('o'));await page.waitForTimeout(1200);await page.setInputFiles('#emitterMedia',fbxFile());await page.waitForTimeout(800);
     const st=await page.evaluate(()=>({clips:pro.engine('o').anim?.clips.map(c=>c.name),msg:document.body.innerText.includes('playing its animation')}));
     assert.deepEqual(st.clips,['Slide'],'FBX takes become clips (empty take skipped)');assert.ok(st.msg,'Loading says the FBX animation plays');
     const cx=()=>page.evaluate(()=>{const m=pro.engine('o').w.objModelData;return m.verts.reduce((s,v)=>s+v[0],0)/m.verts.length;});
     const xs=[];for(let i=0;i<4;i++){xs.push(await cx());await page.waitForTimeout(230);}
     assert.ok(Math.max(...xs)-Math.min(...xs)>.3,'An animated FBX moves: '+xs.map(x=>x.toFixed(2)));}
    // Liquid glass refracts the picture inside drifting blobs and leaves the rest untouched.
    {await page.evaluate(p=>pro.importProject(p),L([{id:'w',type:'waveform2d',x:200,y:0,props:{}},{id:'g',type:'liquidGlass',x:400,y:0,props:{blobs:5,size:90}}],
       [{from:'a',out:'audio',to:'w',input:'audio'},{from:'w',out:'shape',to:'g',input:'image'},{from:'g',out:'image',to:'out',input:'image'}]));
     await page.waitForTimeout(1500);
     const grab=()=>page.evaluate(()=>{pro.draw();const c=document.getElementById('preview'),x=c.getContext('2d').getImageData(0,0,c.width,c.height).data,o=[];for(let i=0;i<x.length;i+=4*97)o.push(x[i],x[i+1],x[i+2]);return o;});
     const on=await grab();
     const q=await project();q.layers[0].nodes.find(n=>n.id==='g').bypass=true;await page.evaluate(p=>pro.importProject(p,'off'),q);await page.waitForTimeout(400);
     const off=await grab();
     assert.ok(difference(on,off)>2,'Liquid glass changes the picture: '+difference(on,off).toFixed(2));
     assert.deepEqual(errors,[],'No page errors with Liquid glass');}
    assert.deepEqual(errors,[],'No page errors in 3D');
    // Live data: every source gives the same normalized numbers and a palette that can drive a Palette's colors.
    await page.evaluate(p=>pro.importProject(p),L([{id:'d',type:'liveData',x:0,y:200,props:{source:'quakes'}},{id:'o',type:'waveform3d',x:200,y:0,props:{mode:'sphere',render:'waveform'}},{id:'p',type:'palette',x:400,y:0,props:{}}],
      [{from:'a',out:'audio',to:'o',input:'audio'},{from:'o',out:'shape',to:'p',input:'shape'},{from:'p',out:'shape',to:'out',input:'image'},{from:'d',out:'palette',to:'p',input:'colors'},{from:'d',out:'level',to:'p',input:'mix'}]));
    await page.waitForTimeout(3000);
    const ld=await page.evaluate(()=>pro.outputs('d'));
    assert.ok(['level','change','pulse','phase'].every(k=>ld[k]>=0&&ld[k]<=1)&&ld.palette.length===4,'Live data gives normalized numbers and a palette');
    await page.evaluate(()=>pro.select('d'));await page.waitForTimeout(1200);
    assert.ok(await page.locator('#properties .data-status').textContent()>'' && await page.locator('.live-value .meter.swatches i').count()===4,'Live data shows status and palette');
    assert.ok(!(await page.locator('#properties').textContent()).includes('Place'),'Place only for local sources');
    await page.evaluate(()=>pro.setProperty('d','source','ocean'));await page.waitForTimeout(300);
    assert.ok((await page.locator('#properties').textContent()).includes('Place'),'Ocean asks for a place');
    assert.ok(await litCount()>300,'Live data palette renders');
    // Help text sits behind the ? in the inspector header.
    await page.evaluate(()=>{const id=pro.addNode('camera');pro.select(id);});
    const desc=page.locator('#properties .insp-desc');assert.ok(!(await desc.isVisible()),'Tips hidden by default');
    await page.click('#properties .tips-btn');assert.ok(await desc.isVisible(),'? shows tips');await page.click('#properties .tips-btn');
    // Multi-select: a box on empty graph space selects nodes; copy/paste, delete and Save as custom node work on the group.
    await page.setViewportSize({width:1540,height:1020});await page.evaluate(()=>{pro.loadTemplate('Ink');});await page.click('#fit');await page.waitForTimeout(400);
    const vpb=await page.locator('#graphViewport').boundingBox(),last=await page.locator('#nodes .node').nth(2).boundingBox(),count=async()=>page.evaluate(()=>pro.getProject().layers[0].nodes.length),c0=await count();
    void last;await page.mouse.move(vpb.x+vpb.width-30,vpb.y+vpb.height-12);await page.mouse.down();await page.mouse.move(vpb.x+12,vpb.y+40,{steps:8});await page.mouse.up();
    assert.equal((await page.evaluate(()=>pro.selection())).length,c0,'Selection box picks nodes');
    await page.keyboard.press('Meta+c');await page.keyboard.press('Meta+v');await page.waitForTimeout(200);
    assert.equal(await count(),c0*2-1,'Paste adds the copied nodes (one Output per layer)');
    await page.fill('[data-property=customName]','Test group');await page.click('[data-property=customSave]');
    await page.keyboard.press('Delete');await page.waitForTimeout(200);assert.equal(await count(),c0,'Delete removes the selection');
    await (await reveal(page.locator('#library .custom-node[data-custom="Test group"]'))).click();await page.waitForTimeout(200);assert.equal(await count(),c0*2-1,'Custom node adds its group');
    await page.evaluate(()=>pro.removeCustom('Test group'));
    // Media inputs: one Choose button; a loaded picture shows as a thumbnail with × to remove it.
    const img=await page.evaluate(()=>{const id=pro.addNode('image');pro.select(id);return id;});
    const png=Buffer.from((await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');g.fillStyle='#f00';g.fillRect(0,0,64,64);return c.toDataURL('image/png');})).split(',')[1],'base64');
    await page.locator('#properties .media-choose').waitFor({timeout:15000});
    await page.locator('#emitterMedia').setInputFiles({name:'red.png',mimeType:'image/png',buffer:png});
    await page.locator('#properties .media-item img').waitFor({timeout:8000});
    await page.click('[data-property=mediaRemove]');await page.locator('#properties .media-choose').waitFor({timeout:8000});
    assert.equal(await page.locator('#properties .media-item').count(),0,'Removing the picture brings back Choose');
    void img;
    // Video EQ: the panel thumbnail is a real frame (not black) and the node shows the file name once loaded.
    {const clip=(process.env.TMPDIR||'/tmp')+'/ag-pro-eq.webm';require('node:child_process').execFileSync('ffmpeg',['-loglevel','error','-y','-f','lavfi','-i','testsrc=size=320x180:rate=30:duration=2','-c:v','libvpx','-b:v','400k',clip]);
     const veq=await page.evaluate(()=>{const id=pro.addNode('videoEQ');pro.select(id);return id;});
     await page.locator('#emitterMedia').waitFor({state:'attached',timeout:15000});await page.locator('#emitterMedia').setInputFiles(clip);
     await page.locator('#properties .media-item img').waitFor({timeout:15000});
     const thumbLit=await page.evaluate(async()=>{const i=document.querySelector('#properties .media-item img');await i.decode();const c=document.createElement('canvas');c.width=i.naturalWidth;c.height=i.naturalHeight;const g=c.getContext('2d');g.drawImage(i,0,0);const d=g.getImageData(0,0,c.width,c.height).data;let n=0;for(let k=0;k<d.length;k+=4)if(d[k]+d[k+1]+d[k+2]>90)n++;return n/(d.length/4);});
     assert.ok(thumbLit>.3,'Video EQ thumbnail shows a frame, not black');
     assert.match(await page.locator(`#nodes .node[data-id="${veq}"]`).textContent(),/ag-pro-eq\.webm/,'Video EQ node shows the loaded file');
     await page.evaluate(id=>pro.select(id),veq);await page.keyboard.press('Delete');}
    }
    if(!process.env.AUDIOGRAPH_RESOLUTION_ONLY&&!process.env.AUDIOGRAPH_TOUR_ONLY){
    // Template Morph reuses the original interpolation and keeps a stable renderer while blending.
    await page.evaluate(()=>{pro.autopilot.stop();pro.loadTemplate('Glass');pro.pause(true);pro.morph.settings({list:['Firepit','Glass'],duration:10,random:false,beat:false,ping:false});pro.workspace('auto');});
    const beforeMorph=await project();
    await page.evaluate(()=>pro.morph.scrub(0));
    const morphID=await page.evaluate(()=>pro.morph.status().node);
    await page.waitForFunction(id=>pro.engine(id)?.status==='ready',morphID,{timeout:30000});
    await page.evaluate(()=>{pro.draw();pro.pause(false);});
    await lit(.02,25000);
    assert.ok(await page.evaluate(id=>pro.engine(id).w.pmActive,morphID),'Preview uses the original morph render loop');
    const morphGeneration=await page.evaluate(id=>pro.engine(id).generation,morphID);
    const blends=await page.evaluate(id=>{
      const e=pro.engine(id),a=e.templateBlend('Glass','Sacred circle',0),b=e.templateBlend('Glass','Sacred circle',1),m=e.templateBlend('Glass','Sacred circle',.5);
      const same=a.layers[0].layout===b.layers[0].layout;
      const numeric=Object.keys(a.layers[0].params).find(k=>typeof a.layers[0].params[k]==='number'&&typeof b.layers[0].params[k]==='number'&&a.layers[0].params[k]!==b.layers[0].params[k]);
      return {same,numeric,mid:m.layers[0].params[numeric],expected:(a.layers[0].params[numeric]+b.layers[0].params[numeric])/2,
        different:e.templateBlend('Echo','Firepit',.5).layers.map(l=>({layout:l.layout,opacity:l.opacity}))};
    },morphID);
    // Morphing a WebGPU-sim template keeps one simulation alive instead of starting a new one every frame.
    assert.ok(await page.evaluate(id=>{const e=pro.engine(id),s=v=>e.templateBlend('Ripples','Cell',v).layers.find(l=>l.layout==='simparticles').params._simId;return s(.2)&&s(.2)===s(.6);},morphID),'Morphed simulations keep a stable id');
    assert.ok(blends.numeric,'Templates have a varying numeric parameter');
    assert.ok(blends.same,'The interpolation test uses matching layouts');
    assert.equal(blends.mid,blends.expected,'Matching layouts interpolate numeric parameters');
    assert.ok(blends.different.length>1&&blends.different.some(l=>l.opacity>0&&l.opacity<100),'Different layouts crossfade');
    for(const v of [10,25,40]){
      await page.evaluate(v=>pro.morph.scrub(v),v);await page.waitForTimeout(400);
      assert.equal(await page.evaluate(()=>pro.morph.status().node),morphID,'Scrub keeps one renderer');
      assert.equal(await page.evaluate(id=>pro.engine(id).generation,morphID),morphGeneration,'Scrub does not reinitialize the renderer');
      assert.deepEqual(await page.evaluate(()=>pro.stats().errors),[],'Morph renders without errors');
      const renderedBlend=await page.evaluate(id=>pro.engine(id).w.stackLayouts.map(l=>({layout:l.layout,opacity:l.opacity})),morphID);
      assert.ok(renderedBlend.some(l=>l.layout==='phyllotaxis')&&renderedBlend.some(l=>l.layout==='spiral'),'Both template layouts are actually rendered');
      assert.ok(renderedBlend.every(l=>l.opacity>0&&l.opacity<100),'Rendered layer opacity follows the scrub position');
    }
    await page.evaluate(()=>pro.morph.start());
    const pos=await page.evaluate(()=>pro.morph.status().position);
    await page.waitForFunction(p=>pro.morph.status().position>p+.1,pos,{timeout:10000});
    assert.equal(await page.evaluate(()=>pro.autopilot.status().live),false,'Template Morph excludes generative Autopilot');
    await page.evaluate(()=>{pro.morph.stop();pro.pause(true);});
    const held=await project();await page.waitForTimeout(700);assert.deepEqual(await project(),held,'Pause freezes the morph');
    await page.evaluate(()=>pro.morph.scrub(25));
    assert.equal(await page.evaluate(()=>pro.morph.apply()),true,'Apply produces editable nodes');
    assert.ok((await project()).layers[0].nodes.some(n=>n.type==='output'),'Applied blend is wired');
    assert.ok(!(await project()).layers[0].nodes.some(n=>n.type==='templateMorph'),'Small blends expand into renderer nodes');
    await page.evaluate(()=>{pro.undo();pro.undo();});
    assert.deepEqual(await project(),beforeMorph,'Undo restores the pre-morph graph');
    await page.evaluate(()=>{pro.morph.settings({list:['Cell','Zodiac']});pro.morph.scrub(25);});
    const denseID=await page.evaluate(()=>pro.morph.status().node);
    await page.waitForFunction(id=>pro.engine(id)?.status==='ready',denseID,{timeout:30000});
    await page.evaluate(()=>pro.draw());
    assert.equal(await page.evaluate(()=>pro.morph.apply()),true,'Dense blends remain an exact editable stack');
    const dense=await project();assert.ok(dense.layers[0].nodes.some(n=>n.type==='templateMorph'),'Dense blend keeps a Template Morph node');
    await page.evaluate(()=>pro.validate(pro.getProject()));
    await page.evaluate(()=>pro.pause(false));
    await page.waitForFunction(id=>pro.engine(id)?.frames>8,denseID,{timeout:30000});
    await lit(.02,25000);
    await page.evaluate(id=>pro.select(id),denseID);
    assert.equal(await page.locator('#properties [data-property=from]').count(),1,'Applied stack has an editable source template');
    assert.equal(await page.locator('#properties [data-property=to]').count(),1,'Applied stack has an editable target template');
    await page.evaluate(()=>pro.autopilot.start());
    assert.equal(await page.evaluate(()=>pro.morph.status().playing),false,'Starting generative Autopilot stops morph transport');
    await page.evaluate(()=>pro.autopilot.stop());
    await page.evaluate(()=>{pro.morph.settings({list:['Waves','Glass'],random:false});pro.morph.scrub(0);});
    const customID=await page.evaluate(()=>pro.morph.status().node);
    await page.waitForFunction(id=>pro.engine(id)?.status==='ready',customID,{timeout:30000});
    await page.evaluate(()=>pro.draw());
    const customFn=await page.evaluate(id=>pro.engine(id).templateBlend('Waves','Glass',0).layers[0].params.customFnX,customID);
    assert.equal(await page.evaluate(()=>pro.morph.apply()),true,'Custom template can be baked');
    assert.ok((await project()).layers[0].nodes.some(n=>n.props.mode==='custom'&&n.props.look.customFnX===customFn),'Apply preserves the shipped math expression');
    const timing=await page.evaluate(async()=>{
      const {TemplateMorph}=await import(new URL('morph.js',location.href).href),p=new TemplateMorph();
      p.configure({list:['Firepit','Glass'],duration:10});p.start(0);for(let i=0;i<101;i++)p.step(.1,0);
      const next=p.pair();p.configure({beat:true,beatMode:'glide4'});p.position=0;p.start(0);p.step(.01,1);for(let i=0;i<150;i++)p.step(.01,1);
      const beat=p.position;p.configure({random:true,beat:false,ping:false});p.position=.999;p.start(1);const old=p.pair().to;p.step(.1,1);
      const random=p.pair();p.configure({random:false,ping:true});p.position=1.999;p.direction=1;p.start(1);p.step(.1,1);const reversed=p.direction;
      p.configure({beat:true,beatMode:'snap',ping:false});p.position=0;p.start(0);for(let i=0;i<46;i++)p.step(.01,1);
      const snap=p.position;p.configure({list:['Echo','Echo'],random:true});const duplicate=p.pair();
      let invalid=false;try{p.scrub(NaN);}catch{invalid=true;}
      return {next,beat,random,old,reversed,snap,duplicate,invalid};
    });
    assert.equal(timing.next.from,'Glass','Sequential playback advances to the next template');
    assert.ok(Math.abs(timing.beat-.25)<.002,'Beat glide advances a quarter template then settles');
    assert.equal(timing.random.from,timing.old,'Random continues from its prior target');
    assert.notEqual(timing.random.from,timing.random.to,'Random does not repeat a template');
    assert.equal(timing.reversed,-1,'Ping-pong reverses at the playlist end');
    assert.equal(timing.snap,1,'Snap completes one transition over 0.45 seconds');
    assert.notEqual(timing.duplicate.from,timing.duplicate.to,'Random handles a playlist containing only repeated copies');
    assert.ok(timing.invalid,'Invalid scrub position is rejected');
    await page.evaluate(()=>pro.morph.settings({list:['Echo','Glass'],duration:30,beatMode:'glide1'}));
    await page.reload();await page.waitForFunction(()=>window.pro);
    assert.deepEqual(await page.evaluate(()=>pro.morph.settings().list),['Echo','Glass'],'Playlist is remembered');
    assert.equal(await page.evaluate(()=>pro.morph.status().playing),false,'Reload does not start morph playback');
    assert.deepEqual(errors,[],'No page errors during template morph');
    console.log('Template Morph tests passed');
    }
    if(!process.env.AUDIOGRAPH_MORPH_ONLY&&!process.env.AUDIOGRAPH_TOUR_ONLY){
    // A cube cap shares the same source pixels with both front faces, not a separately rotated rectangle.
    const capCheck=await page.evaluate(async()=>{
      const M=await import(new URL('mapping.js',location.href).href),W=960,H=540,src=document.createElement('canvas');src.width=W;src.height=H;
      const x=src.getContext('2d'),im=x.createImageData(W,H);
      for(let j=0;j<H;j++)for(let i=0;i<W;i++){const k=(j*W+i)*4;im.data[k]=Math.round(i/W*180);im.data[k+1]=Math.round(j/H*180);im.data[k+3]=255;}x.putImageData(im,0,0);
      const ss=M.PRESETS['Cube (3 faces)'](),draw=s=>{const c=document.createElement('canvas');c.width=W;c.height=H;M.render(c.getContext('2d'),{test:false,surfaces:[s]},()=>src,W,H);return c.getContext('2d');};
      const top=draw(ss[0]),flat=draw({...ss[0],wrap:'flat'}),back=M.corners(ss[0])[1];let max=0,oldMax=0;
      for(const face of ss.slice(1)){const side=draw(face);
        for(const u of [.13,.27,.43,.57,.73,.87]){
          const edge=M.pointAt(face,u,0),above=edge.map((v,i)=>v+(back[i]-v)*.02),below=M.pointAt(face,u,.01);
          const sample=(ctx,[px,py])=>[...ctx.getImageData(Math.round(px*W),Math.round(py*H),1,1).data].slice(0,2),a=sample(top,above),b=sample(side,below),c=sample(flat,above);
          max=Math.max(max,...a.map((v,i)=>Math.abs(v-b[i])));oldMax=Math.max(oldMax,...c.map((v,i)=>Math.abs(v-b[i])));
        }
      }
      const legacy=structuredClone(ss);delete legacy[0].wrap;
      const explicit=structuredClone(ss);explicit[0].wrap='flat';
      return {max,oldMax,migrated:M.cleanMapping({on:true,surfaces:legacy}).surfaces[0].wrap,explicit:M.cleanMapping({on:true,surfaces:explicit}).surfaces[0].wrap,
        curved:M.regrid(ss[0],2,2).wrap,cap:M.cleanMapping({on:true,surfaces:ss}).surfaces[0].wrap};
    });
    assert.ok(capCheck.max<=5,'Cube cap joins both sides: max colour gap '+capCheck.max);
    assert.ok(capCheck.oldMax>30,'The regression detects the old rectangular cap');
    assert.equal(capCheck.migrated,'cap','Old cube presets gain the corrected cap');
    assert.equal(capCheck.explicit,'flat','An explicitly flat cap remains flat');
    assert.equal(capCheck.curved,'flat','Changing to a curved grid leaves cap mapping');
    assert.equal(capCheck.cap,'cap','Cap mode survives project validation');
    const boxMix=await page.evaluate(async()=>{
      const M=await import('./mapping.js'),D=pro.mapping3d,W=320,H=200,src=document.createElement('canvas'),out=document.createElement('canvas');src.width=out.width=W;src.height=out.height=H;const x=src.getContext('2d');for(let i=0;i<8;i++){x.fillStyle=i%2?'#ff3060':'#30c0ff';x.fillRect(i*W/8,0,W/8,H);}
      const ctx=out.getContext('2d'),s={...D.surface3d('b'),primitive:'Sphere',projection:'box'};const draw=c=>{M.render(ctx,{on:true,surfaces:[{...s,...c}]},()=>src,W,H);const d=ctx.getImageData(0,0,W,H).data;let h=0,jump=0;for(let y=0;y<H;y++)for(let X=1;X<W;X++){const i=(y*W+X)*4;h=(h+d[i]*(i%97+1)+d[i+2])%1e9;if(d[i+3]&&d[i-1])jump+=Math.abs(d[i]-d[i-4])>90?1:0;}return {h,jump};};
      return {hard:draw({fade:0}),soft:draw({fade:1}),tiled:draw({fade:.5,tile:3}),base:draw({fade:.5}),turned:draw({fade:.5,box:{...s.box,ry:45}}),moved:draw({fade:.5,box:{...s.box,x:.3,scale:.5}}),xf:draw({fade:.5,xf:{...s.xf,x:.3,rz:30,scale:.6}}),stretch:draw({fade:.5,box:{...s.box,sx:2.5}}),xfStretch:draw({fade:.5,xf:{...s.xf,sy:1.6}}),lat:draw({fade:.5,lattice:{res:2,d:Array.from({length:24},(_,i)=>i===22?.5:0)}}),badLat:M.cleanMapping({surfaces:[{...s,lattice:{res:5,d:[1]}}]}).surfaces[0].lattice,def:M.cleanMapping({surfaces:[{...s,projection:undefined,fade:undefined}]}).surfaces[0],wild:M.cleanMapping({surfaces:[{...s,box:{rx:900,scale:-1}}]}).surfaces[0].box};
    });
    assert.equal(boxMix.def.fade,1,'Box fade defaults to 100%');assert.equal(boxMix.def.projection,'box','New objects default to Box content');assert.equal(boxMix.def.tile,1,'Tiling defaults to 1x');
    assert.notEqual(boxMix.hard.h,boxMix.soft.h,'Box fade blends the projections');assert.notEqual(boxMix.soft.h,boxMix.tiled.h,'Tiling changes the mapped picture');
    assert.deepEqual(boxMix.def.box,{x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:1,sx:1,sy:1,sz:1},'Box transform defaults to identity');assert.notEqual(boxMix.base.h,boxMix.stretch.h,'Box scale X stretches the projection');assert.notEqual(boxMix.base.h,boxMix.xfStretch.h,'Object scale Y stretches the model');assert.equal(boxMix.wild.rx,180);assert.equal(boxMix.wild.scale,.05,'Box transform is clamped');
    assert.notEqual(boxMix.base.h,boxMix.xf.h,'Object move/rotate/scale moves the model');assert.notEqual(boxMix.base.h,boxMix.lat.h,'Moving a lattice point bends the model');
    assert.deepEqual(boxMix.badLat,{res:0,d:[]},'Invalid lattices are dropped');assert.deepEqual(boxMix.def.lattice,{res:0,d:[]});
    assert.notEqual(boxMix.base.h,boxMix.turned.h,'Rotating the box turns the projection');assert.notEqual(boxMix.base.h,boxMix.moved.h,'Moving and scaling the box shifts the projection');
    assert.ok(boxMix.tiled.jump>boxMix.soft.jump,'Tiling repeats the stripes: '+boxMix.tiled.jump+' vs '+boxMix.soft.jump);
    const three=await page.evaluate(async fixtures=>{
      const M=await import('./mapping.js'),C=await import('./camera-import.js'),D=pro.mapping3d,W=480,H=270,src=document.createElement('canvas'),out=document.createElement('canvas');src.width=out.width=W;src.height=out.height=H;const x=src.getContext('2d');x.fillStyle='#ffae55';x.fillRect(0,0,W,H);const s=D.surface3d('cube'),ctx=out.getContext('2d');
      const draw=(change={},test=false)=>{const a={...s,...change,camera:{...s.camera,...change.camera}};M.render(ctx,{on:true,test,surfaces:[a]},()=>src,W,H);const d=ctx.getImageData(0,0,W,H).data;let lit=0,hash=0;for(let i=0;i<d.length;i+=4){if(d[i]+d[i+1]+d[i+2]>15)lit++;hash=(hash+d[i]*(i%103+1)+d[i+1])%1e9;}return {lit,hash};};
      const base=draw(),orbit=draw({camera:{yaw:65,pitch:35}}),zoom=draw({camera:{focal:55}}),card=draw({wire:true},true),P=pro.getProject();P.mapping={on:true,surfaces:[s]};const saved=pro.validate(JSON.parse(JSON.stringify(P))).mapping.surfaces[0],old=M.cleanMapping({on:true,surfaces:M.PRESETS['Single screen']()});
      const tracks={};for(const [kind,bytes] of Object.entries(fixtures)){const track=await C.parseCamera(new Uint8Array(bytes).buffer,'camera.'+(kind==='binary'?'fbx':kind));tracks[kind]={...C.sampleTrack(track,.5),duration:track.duration,count:track.samples.length};if(kind==='usda'){P.mapping.surfaces[0].track=track;pro.validate(P);}}
      const matrixUSD=`#usda 1.0
(metersPerUnit = 1)
def Camera "Camera" {
 matrix4d xformOp:transform.timeSamples = {
  0: ((1,0,0,0),(0,1,0,0),(0,0,1,0),(0,0,5,1)),
  24: ((1,0,0,0),(0,1,0,0),(0,0,1,0),(2,0,5,1)),
 }
 uniform token[] xformOpOrder = ["xformOp:transform"]
 float focalLength = 35
 float horizontalAperture.timeSamples = {0: 36, 24: 72}
}`;
      const longTrack=await C.parseCamera(new TextEncoder().encode(new TextDecoder().decode(new Uint8Array(fixtures.usda)).replaceAll('24:', '2400:')).buffer,'long.usda');
      const matrixTrack=await C.parseCamera(new TextEncoder().encode(matrixUSD).buffer,'matrix.usda'),matrixPose=C.sampleTrack(matrixTrack,.5),obj=await D.loadModel(new File(['v 10 20 0\nv 12 20 0\nv 12 22 0\nv 10 22 0\nf -4 -3 -2 -1 # quad\n'],'stage.obj'));
      const imported=D.surface3d('imported');Object.assign(imported,obj);imported.camera={...imported.camera,target:obj.target,distance:obj.distance};M.render(ctx,{on:true,test:false,surfaces:[imported]},()=>src,W,H);const modelLit=[...ctx.getImageData(0,0,W,H).data].filter((v,i)=>i%4!==3&&v>0).length,missing=D.hasModel({...imported,modelKey:'missing'}),validTrack=M.cleanMapping({surfaces:[{...s,track:matrixTrack}]}).surfaces[0].track;
      M.render(ctx,{on:true,test:true,surfaces:[{...imported,modelKey:'missing'}]},()=>src,W,H);const placeholderLit=[...ctx.getImageData(0,0,W,H).data].filter((v,i)=>i%4!==3&&v>0).length;
      const held={...s,track:matrixTrack,trackOn:true,playing:false,hold:.5},holdA=D.cameraPose(held,0),holdB=D.cameraPose(held,100),loop=C.sampleTrack(matrixTrack,1.5);
      let binaryUSD='';try{await C.parseCamera(new TextEncoder().encode('PXR-USDC').buffer,'scene.usdc');}catch(e){binaryUSD=e.message;}
      P.mapping.test=true;P.mapping.surfaces[0].trackOn=false;pro.importProject(P);pro.selectSurface('cube');pro.draw(0);return {base,orbit,zoom,card,saved,old:old.surfaces[0].pts.length,tracks,binaryUSD,matrixPose,modelLit,placeholderLit,missing,longCount:longTrack.samples.length,trackSamples:validTrack.samples.length,holdA,holdB,loop,preview:pro.pixels()};
    },cameraFixtures());
    assert.ok(three.base.lit>1000,'3D cube renders textured pixels');assert.notEqual(three.base.hash,three.orbit.hash,'Projector orbit changes output');assert.ok(three.zoom.lit>three.base.lit*1.5,'Focal length zooms the model');assert.notEqual(three.card.hash,three.base.hash,'Test card and wireframe render on the mesh');assert.equal(three.saved.kind,'3d');assert.equal(three.saved.camera.focal,35);assert.equal(three.old,4,'Legacy 2D surfaces still load');assert.ok(three.preview>0,'3D mapping reaches program preview');
    for(const kind of ['fbx','binary','usda','gltf']){const c=three.tracks[kind];assert.equal(c.duration,1);assert.equal(c.count,31);assert.ok(Math.abs(c.matrix[12]-1)<.00001,kind+' sampled translation');assert.ok(Math.abs(c.focal-(kind==='gltf'?35:52.5))<.0001,kind+' sampled focal length');}
    assert.ok(Math.abs(three.tracks.fbx.matrix[14]-5)<.0001,'FBX centimetres convert to metres');assert.ok(Math.abs(three.tracks.usda.matrix[13]-7)<.0001,'USD parent and Z-up convert together');assert.ok(Math.abs(three.tracks.gltf.matrix[13]-2)<.0001,'glTF parent transform is preserved');assert.ok(Math.abs(three.tracks.gltf.matrix[0]-Math.SQRT1_2)<.0001,'glTF rotation interpolates');assert.ok(Math.abs(three.tracks.fbx.matrix[0]-Math.SQRT1_2)<.0001,'FBX rotation and camera axis convert');assert.match(three.binaryUSD,/export as \.usda/);assert.equal(three.matrixPose.matrix[12],1,'USD matrix timeSamples preserve translation');assert.ok(Math.abs(three.matrixPose.focal-35*2/3)<.00001,'Animated USD aperture changes equivalent focal');assert.ok(three.modelLit>100,'Imported OBJ renders without UVs');assert.equal(three.missing,false,'Missing model can request reload');assert.ok(three.placeholderLit>100,'Missing model placeholder remains in the saved camera frame');assert.equal(three.trackSamples,31,'Camera track survives validation');assert.equal(three.longCount,2000,'Long imported clips cap saved samples');assert.deepEqual(three.holdA,three.holdB,'Hold freezes the camera');assert.deepEqual(three.loop,three.matrixPose,'Imported tracks loop');
    await page.locator('#modeMap').click();
    await page.locator('[data-property=surf3dfocal]').evaluate(e=>{e.value='55';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));});assert.equal((await page.evaluate(()=>pro.mapping())).surfaces[0].camera.focal,55,'Projector knob updates the surface');await page.evaluate(()=>pro.undo());assert.equal((await page.evaluate(()=>pro.mapping())).surfaces[0].camera.focal,35,'Projector knob is undoable');
    const projectorRect=await page.locator('#preview').boundingBox(),projectorYaw=(await page.evaluate(()=>pro.mapping())).surfaces[0].camera.yaw;
    await page.mouse.move(projectorRect.x+projectorRect.width*.5,projectorRect.y+projectorRect.height*.5);await page.mouse.down();await page.mouse.move(projectorRect.x+projectorRect.width*.6,projectorRect.y+projectorRect.height*.55,{steps:3});await page.mouse.up();assert.notEqual((await page.evaluate(()=>pro.mapping())).surfaces[0].camera.yaw,projectorYaw,'Preview drag orbits the projector');await page.evaluate(()=>pro.undo());assert.equal((await page.evaluate(()=>pro.mapping())).surfaces[0].camera.yaw,projectorYaw,'Projector drag is undoable');
    // Lattice: pick 3³, drag a point in the view, undo.
    await (await reveal(page.locator('[data-property=surf3dLattice] button',{hasText:'3³'}))).click();assert.equal(await page.locator('.map-overlay .lpt').count(),27,'A 3³ lattice shows 27 points');
    {const b=await page.locator('.map-overlay .lpt[data-lattice="16"]').boundingBox();await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.mouse.move(b.x+b.width/2,b.y-60,{steps:3});await page.mouse.up();}
    {const m=(await page.evaluate(()=>pro.mapping())).surfaces[0];assert.ok(m.lattice.d.slice(48,51).some(v=>Math.abs(v)>.01)&&m.lattice.d.filter(v=>v).length<=3,'Dragging a lattice point moves only that point');assert.equal(m.camera.yaw,projectorYaw,'A lattice drag does not orbit');}
    await page.evaluate(()=>pro.undo());assert.ok((await page.evaluate(()=>pro.mapping())).surfaces[0].lattice.d.every(v=>!v),'Lattice drag is undoable');
    // Transform gizmo: Move / Rotate / Scale handles in the view edit the Object or the projection Box, one axis at a time.
    {const giz=t=>page.evaluate(t=>{const D=pro.mapping3d,s=pro.mapping().surfaces[0],c=document.getElementById('preview'),r=c.getBoundingClientRect(),G=D.gizmo(s,t,c.width,c.height,0),f=p=>[r.left+p[0]/c.width*r.width,r.top+p[1]/c.height*r.height];
        return {c:f(G.c),move:G.move.map(f),scale:G.scale.map(f),rings:G.rings.map(q=>q.pts.map(f))};},t);
      const drag=async(a,b)=>{await page.mouse.move(a[0],a[1]);await page.mouse.down();await page.mouse.move(b[0],b[1],{steps:4});await page.mouse.up();};
      const out=(G,tip,px=40)=>{const dx=tip[0]-G.c[0],dy=tip[1]-G.c[1],l=Math.hypot(dx,dy);return [tip[0]+dx/l*px,tip[1]+dy/l*px];},m3=async()=>(await page.evaluate(()=>pro.mapping())).surfaces[0];
      await (await reveal(page.locator('[data-property=surf3dGizmo] button',{hasText:'Move'}))).click();assert.equal(await page.locator('.map-overlay .gizmo[data-gizmo=move]').count(),1,'Move gizmo shows in the view');
      let G=await giz('object');const yaw0=(await m3()).camera.yaw;await drag(G.move[0],out(G,G.move[0]));
      let m=await m3();assert.ok(m.xf.x>.05&&!m.xf.y&&!m.xf.z,'Dragging the X arrow moves the object along X only: '+JSON.stringify(m.xf));assert.equal(m.camera.yaw,yaw0,'A gizmo drag does not orbit');
      await page.evaluate(()=>pro.undo());assert.equal((await m3()).xf.x,0,'Gizmo drag is undoable');
      await page.keyboard.press('r');assert.equal(await page.locator('.map-overlay .gizmo[data-gizmo=scale]').count(),1,'R switches to Scale');
      G=await giz('object');await drag(G.scale[2],out(G,G.scale[2],30));m=await m3();assert.ok(m.xf.sz>1.05&&m.xf.sx===1&&m.xf.sy===1,'Scale Z handle stretches only Z: '+JSON.stringify(m.xf));
      await page.evaluate(()=>pro.undo());
      await (await reveal(page.locator('[data-property=surf3dprojection]'))).selectOption('box');
      await (await reveal(page.locator('[data-property=surf3dBoxGizmo] button',{hasText:'Scale'}))).click();assert.equal(await page.locator('[data-property=surf3dGizmo] .mbtn.on').textContent(),'Off','The gizmo edits one transform at a time');
      G=await giz('box');await drag(G.scale[1],out(G,G.scale[1],30));m=await m3();assert.ok(m.box.sy>1.05&&m.box.sx===1&&m.box.sz===1&&m.xf.sy===1,'Box Scale Y handle stretches the projection box: '+JSON.stringify(m.box));
      assert.ok(Math.abs(await page.locator('[data-property=surf3dBoxScaleY]').evaluate(e=>+e.value)-m.box.sy)<.01,'Box Scale Y knob follows the gizmo');
      await page.keyboard.press('e');G=await giz('box');const ring=G.rings[2],a=ring[6],b=ring[14];await drag(a,b);m=await m3();
      assert.ok(Math.abs(m.box.rz)>5&&!m.box.rx&&!m.box.ry,'Dragging the Z ring turns the box about Z only: '+JSON.stringify(m.box));
      await page.keyboard.press('q');assert.equal(await page.locator('.map-overlay .gizmo').count(),0,'Q hides the gizmo');
      await (await reveal(page.locator('[data-property=surf3dBoxReset]'))).click();m=await m3();assert.deepEqual(m.box,{x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:1,sx:1,sy:1,sz:1},'Reset box clears per-axis scale');
      await (await reveal(page.locator('[data-property=surf3dprojection]'))).selectOption('uv');}
    // Projection knobs have Auto: the knob drifts on screen while the saved value stays; undo turns it off.
    {await (await reveal(page.locator('.knob[data-map-auto=tile] .knob-auto'))).click();const m=(await page.evaluate(()=>pro.mapping())).surfaces[0];assert.deepEqual(m.auto,['tile'],'Tiling Auto is saved on the surface');
      const shown=async()=>page.locator('.knob[data-map-auto=tile] .knob-value').textContent(),a=await shown();await page.waitForTimeout(1500);const b=await shown();
      assert.notEqual(a,b,'Auto Tiling drifts');assert.equal((await page.evaluate(()=>pro.mapping())).surfaces[0].tile,1,'Auto drift does not change the saved value');
      await page.evaluate(()=>pro.undo());assert.equal((await page.evaluate(()=>pro.mapping())).surfaces[0].auto,undefined,'Auto is undoable');}
    // Auto box scale is locked uniform: the axes keep their proportions while the size drifts.
    {const r=await page.evaluate(async()=>{const M=await import('./map3d.js'),s={id:'u',auto:['box.sx','box.sy','box.sz'],box:{x:0,y:0,z:0,rx:0,ry:0,rz:0,sx:1,sy:2,sz:.5,scale:1}};const out=[];for(let c=0;c<40;c+=1.3){const b=M.driftMapping({surfaces:[s]},c).surfaces[0].box;out.push([b.sx,b.sy/b.sx,b.sz/b.sx]);}return out;});
      assert.ok(r.every(([,y,z])=>Math.abs(y-2)<1e-9&&Math.abs(z-.5)<1e-9),'Auto box scale never skews');assert.ok(Math.max(...r.map(v=>v[0]))-Math.min(...r.map(v=>v[0]))>.2,'Auto box scale still drifts');}
    // Ambient occlusion: the Shading toggle darkens the corner where the two walls meet.
    {await (await reveal(page.locator('[data-property=surf3dAO] button',{hasText:'On'}))).click();assert.equal(await page.locator('[data-property=surf3dAOStrength]').count(),1,'AO shows its Strength knob');
      const d=await page.evaluate(()=>{const M=pro.mapping3d,s0=pro.mapping().surfaces[0],W=640,H=360,img=document.createElement('canvas');img.width=W;img.height=H;const x=img.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,W,H);
        const sum=on=>{const c=document.createElement('canvas');c.width=W;c.height=H;const cx=c.getContext('2d');M.render3d(cx,{...s0,model:'',primitive:'Two walls',wire:false,opacity:1,scale:1,projection:'uv',trackOn:false,lattice:{res:0,d:[]},xf:{x:0,y:0,z:0,rx:0,ry:0,rz:0,scale:1,sx:1,sy:1,sz:1},camera:{yaw:210,pitch:20,distance:6,roll:0,panX:0,panY:0,focal:35,target:[0,0,0]},ao:{on,strength:1,radius:.3}},img,W,H,0,false);const p=cx.getImageData(0,0,W,H).data;let a=0;for(let i=0;i<p.length;i+=4)a+=p[i];return a;};
        return [sum(false),sum(true)];});
      assert.ok(d[1]<d[0]*.99,'Ambient occlusion darkens the inside corner: '+d);
      await page.evaluate(()=>pro.undo());}
    // Animate: mesh-aware effects follow the music but never move the mesh off the object; the panel saves them on the surface.
    {const r=await page.evaluate(()=>{const M=pro.mapping3d,W=480,H=270,img=document.createElement('canvas');img.width=W;img.height=H;const x=img.getContext('2d');const gr=x.createLinearGradient(0,0,W,H);gr.addColorStop(0,'#102080');gr.addColorStop(1,'#60a0ff');x.fillStyle=gr;x.fillRect(0,0,W,H);
        const base={...M.surface3d('fx'),primitive:'Cube',projection:'uv'},go=(fx,t=0,sig=null)=>{const c=document.createElement('canvas');c.width=W;c.height=H;const cx=c.getContext('2d');M.render3d(cx,{...base,fx:M.cleanFx(fx)},img,W,H,t,false,sig);const d=cx.getImageData(0,0,W,H).data;let lit=0,white=0,cov=0,h=0;for(let i=0;i<d.length;i+=4){if(d[i+3]>10)cov++;if(d[i+2]>40)lit++;if(d[i]>200&&d[i+1]>200)white++;h=(h*31+d[i+2])|0;}return {lit,white,cov,h};};
        return {off:go({}),edges:go({edges:{on:true,mode:'pulse',fill:0}},0,{bands:{full:1},pulse:0}),build:go({build:{on:true}},.25),exp0:go({explode:{on:true}},0,{bands:{},pulse:0}),exp1:go({explode:{on:true}},0,{bands:{},pulse:1}),d0:go({disp:{on:true,pattern:'swell'}},.4,{bands:{bass:0}}),d1:go({disp:{on:true,pattern:'swell'}},.4,{bands:{bass:1}}),
          flags:[...M.facetData(base,0)].filter((_,i)=>i%19===7),
          maps:Object.fromEntries(['all','depth','sound','uv','parts','random','noise'].map(m=>[m,go({scan:{on:true,map:m}},1.3,{bands:{bass:1,mids:0,high:0,full:.5},pulse:0})])),
          more:Object.fromEntries(['flow','scan','shock','flicker','snake','outline','curves','light','morph','echo'].map(k=>[k,go({[k]:{on:true,...(k==='flow'?{dir:'side'}:{})}},1.3,{bands:{bass:.8,full:.8,high:.8},pulse:.7})]))};});
      for(const k of ['edges','build','exp1','d1'])assert.ok(r[k].cov<=r.off.cov,k+' stays on the mesh outline');assert.equal(r.edges.white+r.build.white,0,'Edges and Build use the picture colour, not white');
      assert.ok(r.edges.lit>500&&r.edges.lit<r.off.lit*.5,'Edges draw lines on the creases');assert.deepEqual([...new Set(r.flags)].sort(),[3,5],'A cube shows its outer edges, not the triangle diagonals');
      assert.ok(r.build.lit<r.off.lit*.6,'Build starts with only some faces');assert.equal(r.exp0.h,r.off.h,'Explode rests between beats');assert.ok(r.exp1.lit<r.off.lit,'A beat breaks the picture into faces');
      assert.notEqual(r.d1.h,r.d0.h,'Displace follows the bass');
      assert.equal(new Set(Object.values(r.maps).map(v=>v.h)).size,7,'Each Map mode puts the effect on different parts');for(const [k,v] of Object.entries(r.maps))assert.ok(v.cov<=r.off.cov&&v.white===0,'Map '+k+' stays on the mesh');
      // Intensity scales an effect down to nothing; Post FX change the picture but stay inside the mesh outline, even Feedback over many frames.
      {const p=await page.evaluate(()=>{const M=pro.mapping3d,W=240,H=160,img=document.createElement('canvas');img.width=W;img.height=H;const x=img.getContext('2d');for(let i=0;i<8;i++){x.fillStyle=`hsl(${i*45},90%,55%)`;x.fillRect(i*W/8,0,W/8,H);}
        const go=(id,o,frames=1)=>{const c=document.createElement('canvas');c.width=W;c.height=H;const cx=c.getContext('2d'),s={...M.surface3d(id),primitive:'Cube',projection:'uv',fx:M.cleanFx(o.fx||{}),post:M.cleanPost(o.post||{})};for(let f=0;f<frames;f++){cx.clearRect(0,0,W,H);M.render3d(cx,s,img,W,H,1+f/60,false,{bands:{full:.8},pulse:0});}const d=cx.getImageData(0,0,W,H).data;let h=0,cov=0;const a=[];for(let i=0;i<d.length;i+=4){h=(h*31+d[i]+d[i+2])|0;if(d[i+3]>10)cov++;a.push(d[i+3]>10?1:0);}return {h,cov,a};};
        const off=go('po',{}),out=v=>v.a.reduce((n,on,i)=>n+(on&&!off.a[i]?1:0),0),r={};
        for(const [k,o,f] of [['zero',{fx:{morph:{on:true,mix:0}}}],['morph',{fx:{morph:{on:true}}}],['bright',{post:{bright:.3}}],['contrast',{post:{contrast:.6}}],['kaleido',{post:{kaleido:6}}],['feedback',{post:{feedback:.9,zoom:.08,rotate:3},fx:{morph:{on:true,drive:'steady',speed:4}}},30],['trails',{post:{trails:.9},fx:{morph:{on:true,drive:'steady',speed:4}}},30]]){const v=go('p'+k,o,f);r[k]={same:v.h===off.h,out:out(v)};}return r;});
       assert.ok(p.zero.same,'Intensity 0 turns an effect off');for(const [k,v] of Object.entries(p)){if(k!=='zero')assert.ok(!v.same,k+' changes the picture');assert.equal(v.out,0,k+' stays inside the mesh outline');}}
      // Echo delays the picture across the object; Re-pick locks Parts/Random changes to every N beats; Feedback can run in surface space.
      {const q=await page.evaluate(()=>{const M=pro.mapping3d,W=240,H=160,img=document.createElement('canvas');img.width=W;img.height=H;const x=img.getContext('2d'),paint=f=>{for(let i=0;i<8;i++){x.fillStyle=`hsl(${i*45+f*25},90%,55%)`;x.fillRect(i*W/8,0,W/8,H);}};
        const run=(id,o,frames,anim=true,sig=()=>({bands:{full:.8},pulse:0}),grab,still)=>{const c=document.createElement('canvas');c.width=W;c.height=H;const cx=c.getContext('2d'),s={...M.surface3d(id),primitive:'Cube',projection:'uv',fx:M.cleanFx(o.fx||{}),post:M.cleanPost(o.post||{})},shots=[];
          for(let f=0;f<frames;f++){paint(anim?f:0);cx.clearRect(0,0,W,H);M.render3d(cx,s,img,W,H,still?1:1+f/30,false,sig(f));if(grab?.(f))shots.push(cx.getImageData(0,0,W,H).data.reduce((h,v)=>(h*31+v)|0,0));}const d=cx.getImageData(0,0,W,H).data;return {d,shots};};
        const off=run('eo',{},20),diff=(a,b)=>{let n=0;for(let i=0;i<a.length;i++)n+=Math.abs(a[i]-b[i]);return n/a.length;},out=v=>{let n=0;for(let i=3;i<v.length;i+=4)if(v[i]>10&&off.d[i]<=10)n++;return n;};
        const echo=run('ee',{fx:{echo:{on:true,style:'up'}}},20),still=run('es',{fx:{echo:{on:true}}},20,false),stillOff=run('eso',{},20,false);
        const beats=rp=>new Set(run('rp'+rp,{fx:{scan:{on:true,map:'random'},repick:rp}},16,false,f=>({bands:{full:.6},pulse:f%2?1:0}),f=>f%2===1,true).shots).size;
        const sf=run('sf',{post:{feedback:.9,zoom:.08,rotate:3,space:'surface'}},30),sc=run('sc',{post:{feedback:.9,zoom:.08,rotate:3}},30);
        return {echoDiff:diff(echo.d,off.d),echoOut:out(echo.d),stillDiff:diff(still.d,stillOff.d),auto:beats('auto'),four:beats('4'),sfDiff:diff(sf.d,sc.d),sfOff:diff(sf.d,off.d),sfOut:out(sf.d)};});
       assert.ok(q.echoDiff>2,'Echo shows the earlier picture on part of the object: '+q.echoDiff);assert.equal(q.echoOut,0,'Echo stays inside the mesh outline');
       assert.ok(q.stillDiff<1,'Echo of a still picture matches the picture (history is the right way up): '+q.stillDiff);
       assert.ok(q.auto>=6&&q.four<=3,`Re-pick every 4 beats changes less often than Auto: ${q.auto} vs ${q.four}`);
       assert.ok(q.sfDiff>2&&q.sfOff>2,'Surface feedback differs from screen feedback and from no feedback');assert.equal(q.sfOut,0,'Surface feedback stays inside the mesh outline');}
      // Element: Explode / Build / Flicker break the picture into object-space opacity maps (no mesh triangles), all on the mesh.
      // Flow moves, turns and scales the picture; Animate Autopilot picks new mixes on the beat.
      {const e=await page.evaluate(()=>{const M=pro.mapping3d,W=240,H=160,img=document.createElement('canvas');img.width=W;img.height=H;const x=img.getContext('2d');for(let i=0;i<8;i++)for(let j=0;j<6;j++){x.fillStyle=`hsl(${i*45+j*20},80%,50%)`;x.fillRect(i*W/8,j*H/6,W/8,H/6);}
        const go=(fx,t=1.3,id='el')=>{const c=document.createElement('canvas');c.width=W;c.height=H;const cx=c.getContext('2d');M.render3d(cx,{...M.surface3d(id),primitive:'Cube',projection:'uv',fx:M.cleanFx(fx)},img,W,H,t,false,{bands:{full:.8,bass:.8},pulse:0});const d=cx.getImageData(0,0,W,H).data;let h=0,cov=0,white=0;for(let i=0;i<d.length;i+=4){h=(h*31+d[i]+d[i+2])|0;if(d[i+3]>10)cov++;if(d[i]>235&&d[i+1]>235&&d[i+2]>235)white++;}return {h,cov,white};};
        const off=go({}),r={off};for(const el of M.FX_ELEMENTS){r['x'+el]=go({explode:{on:true,el,drive:'hold',amount:1}});r['b'+el]=go({build:{on:true,el,speed:.15}},2.3);r['f'+el]=go({flicker:{on:true,el,drive:'loop'}});}
        for(const p of M.REVEAL_PATTERNS)r['r'+p]=go({reveal:{on:true,pattern:p}},1.1,'rv'+p);
        for(const map of ['levels','facades','mirror','clouds','veins','dissolve','rings'])r['m'+map]=go({flicker:{on:true,drive:'loop',amount:1,map}},1.3,'mp'+map);
        for(const [k,f] of [['rot',{move:0,rotate:1}],['scale',{move:0,scale:.8}],['diag',{dir:'diag'}],['up',{dir:'up'}]])r[k]=go({flow:{on:true,...f}},1.3,'fl'+k);
        const legacy=M.cleanFx({flow:{on:true,dir:'spin',speed:.7}}).flow;
        const A=M.cleanFx({auto:{on:true,every:'4',count:3}}),R={},sx={id:'au',fx:A},on=f=>M.FX_KEYS.filter(k=>f[k].on).join(),sg=(beat,full=.1)=>({beat,bpm:120,bands:{full},pulse:0}),look=()=>R.autos.get('au').rc[0];
        // 120 BPM: a beat every ½ s, a 4-bar phrase is 16 beats (8 s).
        const a0=M.autoFx(R,sx,0,sg(0)),l0=look(),a1=M.autoFx(R,sx,1,sg(2)),a2=M.autoFx(R,sx,7.5,sg(15)),l2=look(),a3=M.autoFx(R,sx,8.1,sg(16.2)),l3=look(),looks=new Set([l0]);
        for(let t=8.2;t<200;t+=.25){const b=t*2;M.autoFx(R,sx,t,sg(b,.1+.85*Math.max(0,Math.sin(t/23))));looks.add(look());}
        // A drop: quiet for a while, then loud. One bar of Impact, then a drop look.
        const Rd={},sd={id:'dr',fx:A};let hit=-1,after='',hitOn='',afterImpact=false;for(let t=0;t<30;t+=1/30){const loud=t>20,f=M.autoFx(Rd,sd,t,sg(t*2,loud?.95:.15)),st=Rd.autos.get('dr');if(st.rc[0]==='hit'&&hit<0){hit=t;hitOn=on(f)+(f.kick!==undefined?',kick':'');}if(hit>=0&&t>hit+2.2&&!after){after=st.rc[0]+':'+st.sec;afterImpact=f.impact.on;}}
        // Impact: a hit flashes (white), glitches or slams the object, then decays back to the plain picture.
        const hitAt=(style,dt,id)=>{const c=document.createElement('canvas');c.width=W;c.height=H;const cx=c.getContext('2d'),s={...M.surface3d(id),primitive:'Cube',projection:'uv',fx:M.cleanFx({impact:{on:true,style}})},sig={bands:{full:.3,bass:.3},pulse:0,beat:2,bpm:120};M.render3d(cx,s,img,W,H,1,false,sig);s.fx.kick=1;M.render3d(cx,s,img,W,H,1.001,false,sig);cx.clearRect(0,0,W,H);M.render3d(cx,s,img,W,H,1.001+dt,false,sig);const d=cx.getImageData(0,0,W,H).data;let h=0,white=0,lum=0;for(let i=0;i<d.length;i+=4){h=(h*31+d[i]+d[i+2])|0;lum+=d[i]+d[i+1]+d[i+2];if(d[i]>235&&d[i+1]>235&&d[i+2]>235)white++;}return {h,white,lum};};
        const plain=(()=>{const c=document.createElement('canvas');c.width=W;c.height=H;const cx=c.getContext('2d');M.render3d(cx,{...M.surface3d('ip'),primitive:'Cube',projection:'uv',fx:M.cleanFx({})},img,W,H,1.05,false,{bands:{full:.3},pulse:0,beat:2,bpm:120});let l=0;for(const v of cx.getImageData(0,0,W,H).data)l+=v;return l;})();
        const imp={flash:hitAt('flash',.05,'i1'),glitch:hitAt('glitch',.05,'i2'),slam:hitAt('slam',.05,'i3'),late:hitAt('flash',6,'i4'),plain};
        const mixes=M.FX_KEYS.filter(k=>a0[k].on).map(k=>a0[k].mix).sort();
        return {r,els:M.FX_ELEMENTS,old:['poly','edge','vert'].map(el=>M.cleanFx({explode:{el}}).explode.el),legacy:[legacy.dir,legacy.move,legacy.rotate],hitOn,afterImpact,imp,count:on(a0).split(',').length,same:a0===a1,held:on(a0)===on(a2)&&l0===l2,changed:l3!==l0,looks:looks.size,mixes,fd:a0.fd,hit,after,fadeOut:M.FX_KEYS.filter(k=>a2[k].on&&!a3[k].on).every(k=>a3[k].fade),
          flowFade:(()=>{const c=document.createElement('canvas');c.width=W;c.height=H;const cx=c.getContext('2d');let prev=null,mx=0;for(let f=0;f<75;f++){const t=300+f/30;M.render3d(cx,{...M.surface3d('ff'),primitive:'Cube',projection:'uv',fx:M.cleanFx({flow:{on:t<301,fade:true,move:.4,rotate:.3}})},img,W,H,t,false,{bands:{},pulse:0});const d=cx.getImageData(0,0,W,H).data;if(prev){let s=0;for(let i=0;i<d.length;i+=4)s+=Math.abs(d[i]-prev[i]);mx=Math.max(mx,s/(W*H));}prev=d.slice();}return mx;})()};});
       for(const [k,v] of Object.entries(e.r)){assert.ok(v.cov<=e.r.off.cov,k+' stays on the mesh outline');assert.equal(v.white,0,k+' adds no white');if(k!=='off')assert.notEqual(v.h,e.r.off.h,k+' changes the picture');}
       assert.deepEqual(e.els,['cells','tiles','bands','organic'],'Elements are opacity maps');assert.deepEqual(e.old,['cells','tiles','organic'],'Old Polygon / Edge / Vertex looks load as Cells / Tiles / Organic');
       for(const g of ['x','b','f'])assert.equal(new Set(e.els.map(el=>e.r[g+el].h)).size,4,g+': each opacity map breaks the picture differently');
       assert.equal(new Set(Object.keys(e.r).filter(k=>/^r/.test(k)&&k!=='rot').map(k=>e.r[k].h)).size,8,'Reveal: eight patterns reveal different parts');
       assert.ok(new Set(['clouds','veins','dissolve','rings'].map(m=>e.r['m'+m].h)).size===4,'Noise maps (Clouds, Veins, Dissolve, Rings) shape an effect differently');
       const I=e.imp;assert.ok(I.flash.lum>I.late.lum*1.3,'Impact Flash bursts bright: '+I.flash.lum/I.late.lum);assert.ok(I.slam.lum<I.late.lum*.8,'Impact Slam blacks the object out');
       assert.ok(new Set([I.flash.h,I.glitch.h,I.slam.h,I.late.h]).size===4&&I.late.white===0,'Flash, Glitch and Slam differ and the hit decays');
       assert.ok(/impact/.test(e.hitOn)&&/reveal/.test(e.hitOn)&&/kick/.test(e.hitOn),'A drop hit fires Impact with a Reveal: '+e.hitOn);assert.ok(e.afterImpact,'Drop looks keep an Impact for the phrase hits');
       assert.equal(new Set(['rot','scale','diag','up'].map(k=>e.r[k].h)).size,4,'Flow moves, turns and scales');assert.deepEqual(e.legacy,['up',0,.7],'Old Flow Spin becomes Rotate');
       assert.ok(e.flowFade<4,'Flow fades out smoothly late in a set (no racing): '+e.flowFade);
       assert.ok(e.count>=2&&e.count<=3&&e.same&&e.held&&e.changed&&e.looks>=8&&e.fadeOut,'Animate Autopilot holds a look for a whole phrase and changes on the phrase: '+JSON.stringify({...e,r:0}));
       assert.ok(e.mixes.at(-1)>.7&&e.mixes.slice(0,-1).every(m=>m<e.mixes.at(-1)/2),'A look is one hero effect with quieter supports: '+e.mixes);assert.ok(Math.abs(e.fd-4)<.01,'Calm looks crossfade over two bars: '+e.fd);
       assert.ok(e.hit>20&&e.hit<23&&/:drop$/.test(e.after)&&!e.after.startsWith('hit'),'A drop fires one bar of Impact, then a drop look: '+e.hit+' '+e.after);}
      // Fade: the effect eases in over time, crossfades Flicker and eases out when switched off.
      {const f=await page.evaluate(()=>{const M=pro.mapping3d,W=240,H=160,img=document.createElement('canvas');img.width=W;img.height=H;const x=img.getContext('2d');x.fillStyle='#3060ff';x.fillRect(0,0,W,H);
        const go=(id,fx,t)=>{const c=document.createElement('canvas');c.width=W;c.height=H;M.render3d(c.getContext('2d'),{...M.surface3d(id),primitive:'Sphere',projection:'uv',fx:M.cleanFx(fx)},img,W,H,t,false,{bands:{},pulse:0});const D=c.getContext('2d').getImageData(0,0,W,H).data;let b=0;for(let i=0;i<D.length;i+=4)b+=D[i+2];return b;},F=(on,fade)=>({flicker:{on,fade,amount:1,drive:'loop',speed:4}});
        const off=go('fa',{},0),hard=(go('fb',{},0),go('fb',F(true,false),.11)),ramp=[.11,.31,.51,.71,1.01].map(t=>go('fa',F(true,true),t)),soft=[1.3,1.35,1.4,1.45].map(t=>go('fa',F(true,true),t)),steps=[1.3,1.35,1.4,1.45].map(t=>go('fc',F(true,false),t)),out=[1.6,2.6].map(t=>go('fa',F(false,true),t));return {off,hard,ramp,soft,steps,out};});
       assert.ok(f.ramp[0]<f.off&&f.ramp[0]>f.hard&&f.ramp.every((v,i)=>!i||v<=f.ramp[i-1])&&Math.abs(f.ramp[4]-f.hard)<f.off*.02,'Fade eases an effect in');
       assert.ok(new Set(f.soft).size>new Set(f.steps).size,'Fade crossfades Flicker');assert.ok(f.out[0]>f.ramp[4]&&f.out[1]===f.off,'Fade eases an effect out');}
      for(const [k,v] of Object.entries(r.more)){assert.ok(v.cov<=r.off.cov,k+' stays on the mesh outline');if(k!=='echo')assert.notEqual(v.h,r.off.h,k+' changes the picture');assert.equal(v.white,0,k+' keeps the picture colours');}
      await (await reveal(page.locator('[data-property=surf3dFxEdges] [data-value=true]'))).click();assert.equal((await page.evaluate(()=>pro.mapping())).surfaces[0].fx.edges.on,true,'Edges switch is saved on the surface');
      assert.equal(await page.locator('[data-property=surf3dFxEdgeMode]').count(),1,'Edges show their settings when on');
      await page.locator('[data-property=surf3dFxEdgesMap] [data-value=parts]').click();assert.equal((await page.evaluate(()=>pro.mapping())).surfaces[0].fx.edges.map,'parts','Map mode is saved on the effect');await page.evaluate(()=>pro.undo());
      await page.locator('[data-property=surf3dFxEdgesFade] [data-value=true]').click();assert.equal(await page.locator('[data-property=surf3dFxEdgesMix]').count(),1,'Each effect has an Intensity knob');assert.equal(await page.locator('[data-property=surf3dFxEdgesMap] [data-value=noise]').count(),1,'Map has Noise');assert.equal(await page.locator('[data-property=surf3dFxRepick]').count(),1,'Animate has Re-pick');assert.equal(await page.locator('[data-property=surf3dFxEcho]').count(),1,'Animate has Echo');
      assert.equal(await page.locator('.fx-card[data-fx=edges] [data-property=surf3dFxEdgesMap]').count(),1,'Each effect\'s settings sit in its own card');
      // Chip rows that don't fit split evenly, longest rows first (7 → 4+3 or 3+2+2, never 6+1).
      {await page.waitForTimeout(200);const rows=await page.evaluate(()=>[...document.querySelectorAll('#mapPanel .chips')].filter(c=>c.offsetParent).map(c=>{const t=[...c.querySelectorAll(':scope>.mbtn')].map(b=>b.offsetTop),n=[];let last=null;for(const y of t){if(y!==last)n.push(0);n[n.length-1]++;last=y;}return n;}).filter(n=>n.length>1));
       assert.ok(rows.every(n=>n.every((v,i)=>!i||v<=n[i-1])&&Math.max(...n)-Math.min(...n)<=1),'Chip rows are balanced: '+JSON.stringify(rows));}
      await page.locator('[data-property=surf3dFxAuto] [data-value=true]').click();assert.equal(await page.locator('[data-property=surf3dFxAutoEvery]').count(),1,'Animate Autopilot shows Phrase');for(const k of ['Tap','Resync'])assert.equal(await page.locator(`[data-property=surf3dFx${k}]`).count(),1,'Animate Autopilot has '+k);assert.equal((await page.evaluate(()=>pro.mapping())).surfaces[0].fx.auto.on,true,'Animate Autopilot is saved');await page.evaluate(()=>pro.undo());
      await (await reveal(page.locator('[data-property=surf3dFxExplode] [data-value=true]'))).click();await page.locator('[data-property=surf3dFxExplodeEl] [data-value=organic]').click();assert.equal((await page.evaluate(()=>pro.mapping())).surfaces[0].fx.explode.el,'organic','Element is saved on the effect');
      await (await reveal(page.locator('[data-property=surf3dFxFlow] [data-value=true]'))).click();for(const k of ['Move','Rotate','Scale'])assert.equal(await page.locator(`[data-property=surf3dFxFlow${k}]`).count(),1,'Flow has '+k);await page.evaluate(()=>{pro.undo();pro.undo();pro.undo();});assert.equal(await page.locator('[data-map-cat=post] [data-property=surf3dPostKaleido]').count(),1,'Mapping has a Post FX group');assert.equal((await page.evaluate(()=>pro.mapping())).surfaces[0].fx.edges.fade,true,'Fade is saved on the effect');await page.evaluate(()=>pro.undo());
      const notes=()=>page.evaluate(()=>[...document.querySelectorAll('#mapPanel .insp-note')].filter(e=>e.offsetParent).length);assert.equal(await notes(),0,'Mapping explanations hide behind ?');await page.locator('[data-property=mapTips]').click();assert.ok(await notes()>0,'? shows the explanations');await page.locator('[data-property=mapTips]').click();
      await page.locator('[data-property=surf3dFxEdgeMode] [data-value=sweep]').click();assert.equal((await page.evaluate(()=>pro.mapping())).surfaces[0].fx.edges.mode,'sweep');
      await page.evaluate(()=>{pro.undo();pro.undo();});assert.equal((await page.evaluate(()=>pro.mapping())).surfaces[0].fx.edges.on,false,'Animate changes undo');
      await (await reveal(page.locator('[data-property=surf3dFxCombo] [data-value=living]'))).click();{const f=(await page.evaluate(()=>pro.mapping())).surfaces[0].fx;assert.deepEqual([f.disp.on,f.light.on,f.flow.on,f.edges.on],[true,true,true,false],'A combo switches on its mix of effects');}
      await (await reveal(page.locator('[data-property=surf3dFxCombo] [data-value=off]'))).click();assert.ok(!Object.values((await page.evaluate(()=>pro.mapping())).surfaces[0].fx).some(e=>e.on),'All off clears the effects');}
    // Animated glTF on a mapping surface: Play shows its clip over time, Rest pose holds the bind pose.
    {await page.evaluate(()=>{const p=pro.getProject();p.mapping.surfaces=[];pro.importProject(p);});await (await reveal(page.locator('[data-property=mapAdd3d]'))).click();
    const [fc]=await Promise.all([page.waitForEvent('filechooser'),page.locator('.map-menu [data-property=mapLoadModel]').click()]);await fc.setFiles(gltfFile());
    await page.waitForSelector('[data-property=surf3dAnim]',{state:'attached'});
    const an=await page.evaluate(()=>{const M=pro.mapping3d,s=pro.mapping().surfaces[0],sum=g=>{let a=0;for(let i=0;i<g.data.length;i+=8)a+=g.data[i];return a;};
      return {clips:M.modelClips(s).map(c=>c.name),anim:s.anim,a:sum(M.meshOf(s,0)),b:sum(M.meshOf(s,.5)),rest:sum(M.meshOf({...s,anim:{...s.anim,on:false}},.5))};});
    assert.deepEqual(an.clips,['Slide'],'Mapping lists the model clips');assert.equal(an.anim.on,true,'Animated models play by default');
    assert.notEqual(an.a,an.b,'An animated model moves over time on the mapping surface');assert.notEqual(an.b,an.rest,'Rest pose holds the bind pose');
    await (await reveal(page.locator('[data-property=surf3dAnim] .mbtn',{hasText:'Rest pose'}))).click();assert.equal((await page.evaluate(()=>pro.mapping())).surfaces[0].anim.on,false,'Rest pose toggle stops the animation');}
    // Show tools: song map, cues, projector blend, calibration, part tags, camera map, AI texture source and the phone remote.
    {const q=await page.evaluate(async()=>{const S=await import('./song.js'),MP=await import('./mapping.js'),M=pro.mapping3d,sr=22050,b=new AudioBuffer({length:sr*60,numberOfChannels:1,sampleRate:sr}),d=b.getChannelData(0);
        for(let i=0;i<d.length;i++){const t=i/sr,ph=(t*128/60)%1,l=t>30&&t<50?1:t>20?.5:.25;d[i]=l*(Math.sin(2*Math.PI*60*t)*Math.exp(-ph*8)+.1*Math.sin(2*Math.PI*440*t));}
        const song=S.analyse(b),dt=song.drops[0],at={...S.at(song,dt+1,dt+.9),drop:S.at(song,dt+.1,dt-.5).drop};
        const sl=MP.projectorSlices({count:2,overlap:.2}),seam=[0,.25,.5,.75,1].map(t=>MP.blendRamp(t,1)+MP.blendRamp(1-t,1));
        const W=200,H=140,img=document.createElement('canvas');img.width=W;img.height=H;const x=img.getContext('2d');x.fillStyle='#f80';x.fillRect(0,0,W,H);const base={...M.surface3d('st'),primitive:'Cube',projection:'uv'};
        const sum=(o,sig={},id)=>{const c=document.createElement('canvas');c.width=W;c.height=H;const cx=c.getContext('2d');M.render3d(cx,{...base,id,...o},img,W,H,1.3,false,{bands:{full:.8},pulse:0,...sig});const d=cx.getImageData(0,0,W,H).data;let r=0,bl=0;for(let i=0;i<d.length;i+=4){r+=d[i];bl+=d[i+2];}return {r,bl};};
        const keys=[...new Set([[60,50],[100,70],[140,60],[100,30]].map(([a,c])=>M.pickPart(base,W,H,a,c,1.3)).filter(k=>k>=0))],fl=map=>M.cleanFx({flicker:{on:true,drive:'loop',amount:1,map}});
        const tg={none:sum({fx:fl('windows')},{},'t1').r,win:sum({tags:keys.map(k=>[k,1]),fx:fl('windows')},{},'t2').r,wrong:sum({tags:keys.map(k=>[k,2]),fx:fl('windows')},{},'t3').r,all:sum({fx:fl('all')},{},'t4').r,tint:sum({tags:keys.map(k=>[k,1])},{tagShow:'t5'},'t5').bl};
        const cam=v=>{const c=document.createElement('canvas');c.width=8;c.height=8;const k=c.getContext('2d');k.fillStyle=v;k.fillRect(0,0,8,8);return {canvas:c,stamp:v};};
        const cm={dark:sum({fx:fl('camera')},{cam:cam('#000')},'c1').r,lit:sum({fx:fl('camera')},{cam:cam('#fff')},'c2').r};
        const Q=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[0,1,1]],h=M.calibHandles(M.clean3d({...base,calib:{use:false,pts:Q.map(q=>({q,t:[.5,.5]}))}}),1280,720);
        const cal=M.clean3d({...base,calib:{use:true,pts:Q.map((q,i)=>({q,t:[h[i].x/1280,h[i].y/720]}))}}),moved=M.clean3d({...base,calib:{use:true,pts:Q.map((q,i)=>({q,t:[h[i].x/1280+.05,h[i].y/720]}))}}),hm=M.calibHandles(moved,1280,720);
        const kept=M.clean3d({...base,source:'ai',ai:{prompt:'  neon moss ',evolve:1},tags:[[5,2],[7,9]],cues:Array.from({length:12},(_,i)=>({name:'C'+i,fx:M.cleanFx({scan:{on:true}}),post:base.post}))});
        const R={},A=M.cleanFx({auto:{on:true,every:'4'}}),sx={id:'sg',fx:A},sm=(beat,section,drop=false)=>({beat,bpm:120,bands:{full:.5},pulse:0,song:{section,drop,toDrop:9,beat,bpm:120}});
        M.autoFx(R,sx,0,sm(0,'intro'));const l0=R.autos.get('sg').rc[0];M.autoFx(R,sx,2,sm(4,'build'));const sec1=R.autos.get('sg').sec;M.autoFx(R,sx,3,sm(6,'build',true));const hit=R.autos.get('sg').rc[0];
        const Rc={},sc={id:'cu',fx:A};M.autoFx(Rc,sc,0,sm(0,'intro'));M.autoCue('cu',M.cleanFx({scan:{on:true}}),'Mine');const Rs=Rc;
        return {bpm:song.bpm,drops:song.drops,secs:song.sections.map(x=>x.kind),at,sl,seam,tg,cm,calErr:M.calibError(cal,1280,720),shift:hm[0].x-h[0].x,kept:{src:kept.source,ai:kept.ai,tags:kept.tags,cues:kept.cues.length},l0,sec1,hit};});
      assert.ok(Math.abs(q.bpm-128)<.6,'The song map finds the tempo: '+q.bpm);assert.ok(q.drops.some(t=>Math.abs(t-30)<1.5),'The song map finds the drop: '+q.drops);assert.ok(q.secs.includes('drop')&&q.secs.includes('build'),'The song map labels builds and drops: '+q.secs);
      assert.equal(q.at.section,'drop','At 31 s the song is in its drop');assert.equal(q.at.drop,true,'Crossing the drop is reported once');
      assert.equal(q.sl.length,2,'Two projectors, two slices');assert.ok(Math.abs(q.sl[1].x+q.sl[1].w-1)<1e-9&&q.sl[0].x===0,'The slices cover the whole picture');assert.ok(q.seam.every(v=>Math.abs(v-1)<1e-9),'Across the overlap the two ramps add up to full light: '+q.seam);
      assert.ok(q.tg.win<q.tg.none*.8&&Math.abs(q.tg.wrong-q.tg.none)<q.tg.none*.01,`Map Windows plays only on parts tagged Windows: ${JSON.stringify(q.tg)}`);assert.ok(q.tg.tint>0,'Tagging tints the tagged parts');
      assert.ok(q.cm.lit<q.cm.dark*.9,`Map Camera follows the webcam's movement: ${JSON.stringify(q.cm)}`);
      assert.ok(q.calErr<.01,'Calibration from exact points solves the camera: '+q.calErr);assert.ok(q.shift>50,'Moving the calibration targets moves the solved camera: '+q.shift);
      assert.deepEqual(q.kept,{src:'ai',ai:{prompt:'neon moss',evolve:true},tags:[[5,2]],cues:9},'AI texture, tags (1–4) and up to 9 cues are kept');
      assert.equal(q.sec1,'build','With a song map the Autopilot starts a new look when the section changes');assert.equal(q.hit,'hit','The song map\'s drop lands Impact on the beat');}
    {await page.evaluate(()=>{const M=pro.mapping3d,P=pro.getProject(),s={...M.surface3d('rm'),primitive:'Cube',cues:[{name:'Scan',fx:M.cleanFx({scan:{on:true}}),post:M.surface3d('x').post}]};P.mapping={...P.mapping,on:true,surfaces:[s]};pro.importProject(P);pro.mapMode(true);});
      const [r]=await Promise.all([page.waitForEvent('popup'),page.evaluate(()=>{window.open(new URL('remote.html',location.href).href,'_blank','width=390,height=800');})]);await r.waitForSelector('#deck:not(.hide)',{timeout:5000});
      assert.equal(await r.locator('#cues button').first().textContent(),'1 · Scan','The remote lists the cues');
      await r.locator('#cues button').first().click();await page.waitForFunction(()=>pro.mapping().surfaces[0].fx.scan.on);
      await r.click('#black');await page.waitForTimeout(400);assert.equal(await page.evaluate(()=>pro.pixels()),0,'Blackout from the remote darkens the output');await r.click('#black');
      await r.click('#auto');await page.waitForFunction(()=>pro.mapping().surfaces[0].fx.auto.on);
      // Describe the look: the studio's Autopilot creates it and keeps playing; example chips arrive from the studio.
      assert.ok(await r.locator('#examples button').count()>2,'The remote offers example descriptions');
      await r.fill('#prompt','slow dreamy teal smoke with soft glow');await r.click('#create');
      await page.waitForFunction(()=>pro.autopilot.status().prompt==='slow dreamy teal smoke with soft glow',null,{timeout:8000}).catch(()=>{});
      const rp=await page.evaluate(()=>pro.autopilot.status());
      assert.ok(rp.live&&rp.prompt==='slow dreamy teal smoke with soft glow','A description from the remote starts the studio Autopilot with it: '+rp.prompt);
      await page.evaluate(()=>pro.autopilot.settings({live:false}));await r.close();
      const w=await page.evaluate(async()=>{const L=await import('./remote-link.js'),h=await L.hostLink(),j=await L.joinLink(h.offer);await h.accept(j.answer);const got=new Promise(ok=>{j.onmessage=ok;setTimeout(()=>ok(null),8000);});
        await new Promise(ok=>{const t=setInterval(()=>{if(h.open){clearInterval(t);ok();}},50);setTimeout(ok,8000);});h.send({t:'state',look:'x'});const m=await got;h.close();j.close();return {m,len:h.offer.length};});
      assert.equal(w.m?.look,'x','The phone link pairs with short codes and carries messages');assert.ok(w.len<400,'Pairing codes stay short: '+w.len);
      const plus=await page.evaluate(async()=>{const L=await import('./remote-link.js'),sdp='a=ice-ufrag:a+b/\r\na=ice-pwd:p+q/r+s/t+u/v+w/x+yz\r\na=fingerprint:sha-256 AB:CD\r\na=candidate:1 1 udp 1 192.168.1.2 5000 typ host\r\n',code=L.packSdp(sdp),viaUrl=new URLSearchParams('o='+code).get('o'),out=L.unpackSdp(viaUrl,'offer').sdp,old=L.unpackSdp(code.replace(/-/g,' '),'offer').sdp;return {code,out,old};});
      assert.ok(!/[+/]/.test(plus.code.split('~').slice(0,2).join('')),'Remote codes are URL safe');assert.ok(plus.out.includes('a=ice-ufrag:a+b/')&&plus.out.includes('a=ice-pwd:p+q/r+s/t+u/v+w/x+yz'),'ICE credentials with + and / survive the QR link');assert.ok(plus.old.includes('a=ice-ufrag:a+b'),'Links where + became a space still pair');}
    // Autopilot taste: palette words become 5-stop gradients with hue travel and no white; angles stay near eye level;
    // Auto drift sways a 3D tilt by at most 25°; the mapping renders smaller when asked (adaptive resolution).
    {const r=await page.evaluate(async()=>{const P=await import('./pilot.js'),A=await import('./autopilot.js'),G=await import('./graph.js'),M=await import('./map3d.js');
      const hsl=c=>{const [x,y,z]=[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255),mx=Math.max(x,y,z),mn=Math.min(x,y,z),d=mx-mn;return [d?(mx===x?((y-z)/d+6)%6:mx===y?(z-x)/d+2:(x-y)/d+4)*60:0,(mx+mn)/2,d];};
      const mint=P.richRamp(['#2b8a6e','#7dffc7','#ffffff']),hs=mint.map(hsl),spread=Math.max(...hs.map(h=>h[0]))-Math.min(...hs.map(h=>h[0]));
      const words=[...new Set(Array.from({length:60},(_,i)=>A.write({energy:i%3*40,seed:i+1})))],tame=P.tameAngles({pSphereTilt:80,pDnaTilt:-70,pTerrainCam:75,_dragRotX:1.3,_dragRotY:-1.1});
      const tilt=G.TYPES.camera3d.props.tilt,drift=Math.max(...[1,2,3,4,5,6].flatMap(k=>Array.from({length:400},(_,i)=>Math.abs(G.autoDrift(tilt,0,'n'+k+'tilt',i*.7)))));
      const path=k=>Array.from({length:40},(_,i)=>G.autoDrift(G.TYPES.camera3d.props.tilt,0,k,i*.5).toFixed(3)).join();
      const rnd=path('aK')!==path('bK')&&path('aK')!==path('aK');
      const box={...M.surface3d('r'),primitive:'Cube'},img=Object.assign(document.createElement('canvas'),{width:64,height:36});img.getContext('2d').fillStyle='#f80';img.getContext('2d').fillRect(0,0,64,36);
      const out=Object.assign(document.createElement('canvas'),{width:640,height:360}),x=out.getContext('2d'),lit=()=>{const d=x.getImageData(0,0,640,360).data;let n=0;for(let i=3;i<d.length;i+=4)n+=d[i]>0;return n;};
      M.render3d(x,box,img,640,360,1,false,{bands:{full:.5},beat:1});const full=lit();x.clearRect(0,0,640,360);M.render3d(x,box,img,640,360,1,false,{bands:{full:.5},beat:1,res:.55});const half=lit();
      return {n:mint.length,dark:hs[0][1],top:hs[4][1],topC:hs[4][2],spread,grey:P.richRamp(['#ffffff','#9a9a9a','#3a3a3a']),bland:words.filter(w=>/monochrome|white and silver|electric|tropical/.test(w)),tame,drift,rnd,full,half,tilted:A.parse('a tilted sphere').tilt};});
      assert.ok(r.rnd,'Auto knobs wander randomly, each on its own path and fresh each time');
      assert.ok(r.n===5&&r.dark<.12&&r.top<.8&&r.topC>.3&&r.spread>=30,'A colour-plus-white palette becomes a deep-to-coloured gradient: '+JSON.stringify(r));
      assert.equal(r.grey,null,'A deliberately colourless palette stays grey');assert.deepEqual(r.bland,[],'Written prompts use only colourful palette words');
      assert.deepEqual(r.tame,{pSphereTilt:25,pDnaTilt:-25,pTerrainCam:38,_dragRotX:.35,_dragRotY:-.5},'Autopilot layers keep 3D angles near eye level');
      assert.ok(r.drift<=25.01&&r.drift>15,'Auto drift sways a 3D tilt by at most 25°: '+r.drift);assert.ok(r.tilted<=25,'"Tilted" leans 25° at most');
      assert.ok(r.full>1000&&Math.abs(r.half/r.full-1)<.08,'A lower mapping resolution still fills the same area: '+r.full+' / '+r.half);
      const st=await page.evaluate(()=>pro.stats().mapRes);assert.equal(st,1,'Mapping renders at full resolution while frames are on time');}
    // Curator: across many plans every node in the vocabulary gets used, a look never exceeds its section's budget, flashes and glitches
    // only punctuate builds and drops, supporting layers stay light, cuts draw no outlines and nothing shears; live, every layer is curated.
    {const r=await page.evaluate(async()=>{const C=await import('./curator.js');C.resetUsage();const B={calm:2.2,groove:3,build:3.4,drop:4.2},secs=Object.keys(B),bad=[];let punctCalm=0,support=0,lines=0;
      const modes=['circle','spiral','knot','simparticles','simsmoke','simfluid','sphere','simcloner'];
      for(let i=0;i<1200;i++){const section=secs[i%4],mode=modes[i%modes.length],role=i%5===4?1:0,ps=C.plan({seed:i+1,section,energy:{calm:20,groove:50,build:72,drop:90}[section],mode,role}),w=ps.reduce((a,p)=>a+C.VOCAB[p.type].w,0);
        if(w>B[section]*(role?.35:1)+.06)bad.push(section+':'+w.toFixed(2));if(/calm|groove/.test(section)&&ps.some(p=>p.role==='punct'))punctCalm++;if(role&&ps.length>2)support++;
        for(const p of ps)if(p.type==='cutter'&&p.props.lines>0)lines++;}
      const used=C.usage();return {missing:Object.keys(C.VOCAB).filter(t=>!used[t]),bad:bad.slice(0,3),punctCalm,support,lines,shear:'shear' in C.VOCAB};});
      assert.deepEqual(r.missing,[],'The Autopilot curator uses every node it knows');assert.deepEqual(r.bad,[],'A curated look stays within its section budget');
      assert.equal(r.punctCalm,0,'Flashes and glitches only punctuate builds and drops');assert.equal(r.support,0,'Supporting layers get one light touch at most');
      assert.equal(r.lines,0,'Autopilot cuts leave gaps, not outlines');assert.ok(!r.shear,'The curator never shears the picture');
      let live;for(let k=0;k<3&&!/ · /.test(live?.last||'');k++){await page.evaluate(()=>{pro.autopilot.settings({changes:'everything',layers:'auto',write:true});pro.autopilot.change('drop',1);});await page.waitForTimeout(3500);
        live=await page.evaluate(()=>({last:pro.autopilot.status().last,types:pro.getProject().layers.filter(g=>g.id.startsWith('ap-L')).flatMap(g=>g.nodes.map(n=>n.type)),errors:pro.stats().errors}));}
      await page.evaluate(()=>pro.autopilot.settings({live:false,write:false}));
      assert.ok(/ · /.test(live.last),'The Autopilot status names what the curator added: '+live.last);assert.ok(live.types.length>12,'Live Autopilot layers carry curated nodes');assert.deepEqual(live.errors,[],'Curated looks render without errors');}
    // Autopilot's Array scene builds a full cloner rig (objects, light, sound effector, material) and gives it only cloner effectors and picture FX.
    {const c=await page.evaluate(async()=>{const C=await import('./curator.js'),rigs=[...Array(12)].map((_,i)=>C.clonerRig({seed:i+1,energy:60}));
      const plans=[...Array(60)].map((_,i)=>C.plan({seed:i+1,section:'drop',energy:85,mode:'simcloner',role:0})).flat().map(p=>p.type);
      return {layouts:[...new Set(rigs.map(g=>g.props.layout))].length,chain:rigs.every(g=>['light','soundEffector','material'].every(t=>g.chain.some(c=>c[0]===t))&&g.objects.length>0),
        geo:plans.filter(t=>C.VOCAB[t].cl!=='only'&&!C.VOCAB[t].img),eff:plans.some(t=>C.VOCAB[t].cl==='only')};});
      assert.ok(c.layouts>=5,'Cloner rigs vary their layout: '+c.layouts);assert.ok(c.chain,'Every cloner rig wires objects, light, a sound effector and a material');
      assert.deepEqual(c.geo,[],'A cloner never gets 2D deformers');assert.ok(c.eff,'A cloner gets cloner effectors');
      if(await page.evaluate(()=>!!navigator.gpu)){await page.evaluate(()=>{pro.autopilot.settings({changes:'everything',layers:'auto',write:false,prompt:'',live:true});pro.autopilot.scene('array','groove');});
        await page.waitForFunction(()=>pro.getProject().layers.some(g=>g.id.startsWith('ap-L')&&g.nodes.some(n=>n.type==='cloner'))&&!pro.autopilot.status().fading,null,{timeout:12000}).catch(()=>{});await page.waitForTimeout(1500);
        const a=await page.evaluate(()=>({types:pro.getProject().layers.filter(g=>g.id.startsWith('ap-L')).flatMap(g=>g.nodes.map(n=>n.type)),errors:pro.stats().errors}));
        await page.evaluate(()=>pro.autopilot.settings({live:false}));
        for(const t of ['cloner','waveform3d','light','soundEffector','material'])assert.ok(a.types.includes(t),'The Array scene wires a '+t+': '+a.types);assert.deepEqual(a.errors,[],'The Array scene renders without errors');}}
    // Mapping Autopilot pacing: crossfades are long when calm and short on drops, builds swell across the phrase (Floor by floor
    // rises with it), calm sections follow the sound softly, flashes inside a drop look land once per 4-bar phrase, variations every few bars.
    {const r=await page.evaluate(async()=>{const M=await import('./map3d.js'),A=M.cleanFx({auto:{on:true,every:'4'}}),sm=(beat,section,drop=false)=>({beat,bpm:120,bands:{full:.5,bass:.6},pulse:0,song:{section,drop,toDrop:9,beat,bpm:120}});
      const run=(id,sec,beats,from=0)=>{const R={},s={id,fx:A},out=[];for(let b=from;b<from+beats;b+=.25){const f=M.autoFx(R,s,b/2,sm(b,sec));const st=R.autos.get(id),h=M.FX_KEYS.find(k=>f[k].on&&f[k].mix>=.5)||M.FX_KEYS.find(k=>f[k].on);
        out.push({b,fd:f.fd,ease:f.ease,mix:h?f[h].mix:0,prog:f.build.prog,look:st.rc[0],imp:f.impact.on?f.impact.trigger:'',key:JSON.stringify(M.FX_KEYS.filter(k=>f[k].on).map(k=>[k,f[k].pattern,f[k].mode,f[k].from,f[k].axis,f[k].el]))});}return out;};
      const intro=run('pi','intro',16),build=run('pb','build',64),drop=run('pd','drop',64),brk=run('pk','break',16);
      const ph=build.filter(x=>x.b<64),early=ph.filter(x=>x.b>2&&x.b<6),late=ph.filter(x=>x.b>56);
      const changes=d=>{let n=0;for(let i=1;i<d.length;i++)if(d[i].look===d[i-1].look&&d[i].key!==d[i-1].key)n++;return n;};
      return {fd:[intro[4].fd,build[4].fd,drop[4].fd,brk[4].fd],ease:[intro[4].ease,build[4].ease,drop[4].ease],swell:[early.at(-1).mix,late.at(-1).mix],
        prog:[early[0].prog,late.at(-1).prog,drop[4].prog],imp:[...new Set(drop.map(x=>x.imp).filter(Boolean))],dropVary:changes(drop),buildVary:changes(build)};});
      assert.ok(r.fd[0]>r.fd[1]&&r.fd[1]>r.fd[2]&&r.fd[3]===r.fd[0],'Calm crossfades are longest, drops shortest: '+r.fd);
      assert.ok(r.ease[0]<r.ease[1]&&r.ease[1]<r.ease[2],'Calm sections follow the sound more softly: '+r.ease);
      assert.ok(r.swell[1]>r.swell[0]*1.4,'A build swells across its phrase: '+r.swell);assert.ok(r.prog[0]<.15&&r.prog[1]>.85&&r.prog[2]===undefined,'Floor by floor rises with the build phrase: '+r.prog);
      assert.ok(r.imp.length&&r.imp.every(t=>t!=='beats'),'Drop looks never flash on every kick: '+r.imp);
      assert.ok(r.dropVary<=8&&r.buildVary<=4,'Looks vary every few bars, not every bar: '+r.dropVary+' / '+r.buildVary);}
    // Cutter: every cut pattern tiles the frame; beats shuffle and recolour the pieces; Noir turns them grey; presets apply.
    {const r=await page.evaluate(async()=>{const C=await import('./cutter.js'),G=await import('./graph.js');
      const area=q=>{let a=0;for(let i=0;i<q.length;i++){const [x1,y1]=q[i],[x2,y2]=q[(i+1)%q.length];a+=x1*y2-x2*y1;}return Math.abs(a)/2;};
      const cover=C.PATTERNS.map(([k])=>[k,Math.round(C.layout(k,9,3,960,540).reduce((s,c)=>s+area(c.pts),0))]);
      const src=Object.assign(document.createElement('canvas'),{width:320,height:180}),sx=src.getContext('2d'),g=sx.createLinearGradient(0,0,320,0);g.addColorStop(0,'#f30');g.addColorStop(1,'#03f');sx.fillStyle=g;sx.fillRect(0,0,320,180);
      const out=Object.assign(document.createElement('canvas'),{width:320,height:180}),x=out.getContext('2d'),snap=()=>x.getImageData(0,0,320,180).data;
      const run=(props,beats)=>{const p={...Object.fromEntries(Object.entries(G.TYPES.cutter.props).map(([k,v])=>[k,v.value])),...props},st=C.createState();let hits=0;
        for(let i=0;i<beats*6;i++){x.clearRect(0,0,320,180);hits+=C.render(x,src,st,p,{bands:{bass:.8,high:.5,full:.6},beat:Math.floor(i/6)},i/30,1/30,320,180)||0;}return hits;};
      run({},1);const a=snap().slice();const hits=run({},6);const b=snap();let diff=0;for(let i=0;i<a.length;i+=4)diff+=Math.abs(a[i]-b[i])>20;
      run({...C.PRESETS.Noir,recolor:100,recolorOn:'all'},4);const d=snap();let col=0;for(let i=0;i<d.length;i+=4)col=Math.max(col,Math.abs(d[i]-d[i+2]));
      return {cover,hits,diff,col,presets:Object.keys(C.PRESETS)};});
      for(const [k,a] of r.cover)assert.ok(Math.abs(a-518400)<600,'The '+k+' cut tiles the whole frame: '+a);
      assert.ok(r.hits>=4&&r.diff>2000,'Beats shuffle the Cutter pieces: '+r.hits+' hits, '+r.diff+' px');assert.ok(r.col<30,'Noir turns the pieces grey: '+r.col);
      assert.ok(r.presets.length>=7,'Cutter has cut presets');
      await page.evaluate(()=>{const P=pro.getProject();const L=P.layers[0];L.nodes.push({id:'cutT',type:'cutter',x:0,y:0,props:{}});pro.importProject(P);pro.select('cutT');});await page.waitForTimeout(300);
      await page.evaluate(()=>document.querySelector('[data-property=cutterPreset] button[data-value=Glitch]').click());await page.waitForTimeout(200);
      const pr=await page.evaluate(()=>{const n=pro.getProject().layers[0].nodes.find(n=>n.id==='cutT');return n&&[n.props.pattern,n.props.colors];});
      assert.deepEqual(pr,['rows','chroma'],'The Glitch preset chip sets the cut and colour effect');
      await page.evaluate(()=>{const P=pro.getProject();P.layers[0].nodes=P.layers[0].nodes.filter(n=>n.id!=='cutT');pro.importProject(P);});}
    // USD models: a binary crate matches pxr's transforms; a dense USDA grid reaches Mapping without thinning.
    {const r=await page.evaluate(async fx=>{const {parseUSDModel}=await import('./usd-model.js'),M=await import('./map3d.js');
      const m=await parseUSDModel(Uint8Array.from(atob(fx.usdc),c=>c.charCodeAt(0)).buffer,'fx.usdc'),pr=m.meshes.map(x=>x.prims[0]);
      const err=Math.max(...pr.map((p,k)=>Math.hypot(...fx.expected[k].map((v,j)=>p.pos[j]-v))));
      const N=150,pts=[],cnt=[],idx=[];for(let y=0;y<=N;y++)for(let x=0;x<=N;x++)pts.push(`(${x},${y},0)`);
      for(let y=0;y<N;y++)for(let x=0;x<N;x++){const a=y*(N+1)+x;cnt.push(4);idx.push(a,a+1,a+N+2,a+N+1);}
      const usda=`#usda 1.0\n(\n    upAxis = "Z"\n)\ndef Xform "G"\n{\n    def Mesh "Grid"\n    {\n        int[] faceVertexCounts = [${cnt}]\n        int[] faceVertexIndices = [${idx}]\n        point3f[] points = [${pts}]\n    }\n}\n`;
      const g=await M.loadModel(new File([usda],'grid.usda'));
      return {tris:pr.map(p=>p.idx.length/3),err,uv:!!pr[0].uv,dense:M.meshOf({model:g.model,modelKey:g.modelKey},0).data.length/24};},usdFixture);
    assert.deepEqual(r.tris,usdFixture.tris,'USD n-gons triangulate, hole faces and invisible meshes are skipped');
    assert.ok(r.err<1e-4,'USD xform stacks match pxr ('+r.err+')');assert.ok(r.uv,'USD UV primvars load');
    assert.equal(r.dense,45000,'Mapping keeps every triangle of a dense model');}
    await page.evaluate(()=>{const p=pro.getProject();p.mapping={on:false,surfaces:[]};pro.importProject(p);});await page.locator('#modeStudio').click();
    // Bypass passes a node's input straight through; Preview shows one node's picture in the viewport.
    {await page.evaluate(()=>{pro.dissolve(false);pro.importProject({format:'audiograph-pro',version:10,layers:[{id:'BP',name:'BP',visible:true,opacity:1,blend:'source-over',nodes:[{id:'a',type:'audioIn',x:0,y:0,props:{}},{id:'w',type:'waveform2d',x:200,y:0,props:{mode:'circle'}},{id:'b',type:'bloom',x:420,y:0,props:{}},{id:'o',type:'oscillator',x:420,y:220,props:{}},{id:'out',type:'output',x:640,y:0,props:{},bypass:true}],edges:[{from:'a',out:'audio',to:'w',input:'audio'},{from:'w',out:'shape',to:'b',input:'image'},{from:'b',out:'image',to:'out',input:'image'}]}]});});
    await page.waitForFunction(()=>pro.engine('w')?.status==='ready',null,{timeout:30000});await page.waitForTimeout(500);
    const lit=async()=>{let s=0;for(let i=0;i<4;i++)s+=await page.evaluate(()=>{pro.draw();return pro.pixels();});return s/4;},errs=()=>page.evaluate(()=>pro.stats().errors),bp=id=>page.evaluate(id=>pro.getProject().layers[0].nodes.find(n=>n.id===id).bypass,id);
    assert.equal(await bp('out'),undefined,'Output cannot be bypassed');assert.equal(await page.locator('.node[data-id="out"] .act-bypass').count(),0);assert.equal(await page.locator('.node[data-id="o"] .act-preview').count(),0,'Number nodes have no preview');
    await page.evaluate(()=>pro.pause(true));
    const bloomOn=await lit();await page.locator('.node[data-id="b"] .node-head').hover();await page.locator('.node[data-id="b"] .act-bypass').click();
    assert.equal(await bp('b'),true,'Bypass is stored on the node');assert.ok(await page.locator('.node[data-id="b"].bypassed').count(),'Bypassed node is dimmed');
    const bloomOff=await lit();assert.deepEqual(await errs(),[]);assert.ok(bloomOff>0.3&&bloomOff<bloomOn*.9,'Bypassed Bloom passes the plain emitter through: '+bloomOff+' vs '+bloomOn);
    await page.evaluate(()=>pro.pause(false));
    await page.locator('.node[data-id="w"] .node-head').click();await page.keyboard.press('b');assert.equal(await bp('w'),true,'B bypasses the selection');
    assert.equal(await lit(),0,'A bypassed emitter draws nothing');assert.deepEqual(await errs(),[],'Bypassing never breaks the chain');
    await page.evaluate(()=>pro.undo());assert.equal(await bp('w'),undefined,'Bypass is undoable');
    await page.keyboard.press('v');await page.waitForTimeout(200);assert.ok(await page.locator('#previewBadge').isVisible(),'V previews the selected node');assert.match(await page.locator('#previewBadge').textContent(),/Circle/);
    await page.evaluate(()=>{const p=pro.getProject();p.layers[0].visible=false;pro.importProject(p);});assert.ok(await lit()>0.3,'Preview shows the node even in a hidden layer');
    await page.keyboard.press('Escape');assert.ok(await page.locator('#previewBadge').isHidden(),'Esc leaves preview');assert.equal(await lit(),0,'Back to the (hidden) composition');}
    // Preview also works on nodes that don't feed the Output, and their errors never break the composition.
    {await page.evaluate(()=>pro.importProject({format:'audiograph-pro',version:10,layers:[{id:'PV',name:'PV',visible:true,opacity:1,blend:'source-over',nodes:[{id:'a',type:'audioIn',x:0,y:0,props:{}},
       {id:'w',type:'waveform2d',x:200,y:0,props:{mode:'linear'}},{id:'c',type:'waveform2d',x:200,y:200,props:{mode:'circle'}},{id:'f',type:'blur',x:400,y:200,props:{}},{id:'m',type:'merge',x:400,y:400,props:{}},{id:'out',type:'output',x:600,y:0,props:{}}],
       edges:[{from:'a',out:'audio',to:'w',input:'audio'},{from:'w',out:'shape',to:'out',input:'image'},{from:'a',out:'audio',to:'c',input:'audio'},{from:'c',out:'shape',to:'f',input:'image'}]}]}));
     await page.waitForFunction(()=>pro.engine('w')?.status==='ready',null,{timeout:30000});await page.waitForTimeout(500);await page.evaluate(()=>pro.pause(true));
     const sig=()=>page.evaluate(()=>{pro.draw();const c=document.getElementById('preview'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,o=[];for(let i=0;i<d.length;i+=388)o.push(d[i]+d[i+1]+d[i+2]);return o;}),
       // Share of light in the outer fifths: the linear waveform spans the frame, the circle stays central (bar heights keep easing while paused).
       edge=()=>page.evaluate(()=>{pro.draw();const c=document.getElementById('preview'),W=c.width,H=c.height,d=c.getContext('2d').getImageData(0,0,W,H).data;let all=0,out=0;for(let y=0;y<H;y+=2)for(let x=0;x<W;x+=2){const i=(y*W+x)*4,v=d[i]+d[i+1]+d[i+2];all+=v;if(x<W*.2||x>W*.8)out+=v;}return all?out/all:0;}),
       dif=(a,b)=>a.reduce((s,v,i)=>s+Math.abs(v-b[i]),0)/a.length,pv=async id=>{await page.locator(`.node[data-id="${id}"] .node-head`).click();await page.keyboard.press('v');
       for(let i=0;i<60&&await page.evaluate(()=>{pro.draw();return Object.values(pro.stats().engines).some(e=>e.status!=='ready');});i++)await page.waitForTimeout(250);await page.waitForTimeout(150);return sig();};
     // Paused redraws still ease toward the frozen sound; let them settle first.
     let out=await sig();for(let i=0,b;i<80;i++){b=await sig();if(dif(out,b)<.05){out=b;break;}out=b;}
     const outE=await edge(),c=await pv('c'),cE=await edge(),f=await pv('f');
     assert.ok(dif(out,c)>1,'Previewing an unconnected emitter shows it, not the output');assert.ok(dif(c,f)>.2,'Previewing an unconnected effect shows its result');
     await pv('m');assert.ok((await page.evaluate(()=>pro.stats().errors)).some(e=>/Merge/.test(e)),'An unconnected previewed node reports what it needs');
     await page.keyboard.press('Escape');{assert.ok(await page.locator('#previewBadge').isHidden(),'Esc leaves node preview');const back=await edge();assert.ok(outE>.2&&cE<.05&&back>.2,'Esc returns to the output: '+[outE,cE,back].map(v=>v.toFixed(3)));}await page.evaluate(()=>pro.pause(false));}
    // Resolution changes the render itself, not just CSS, without replacing the graph or its engines.
    await page.evaluate(()=>pro.loadTemplate('Ink'));
    const fluidID=await page.evaluate(()=>pro.getProject().layers[0].nodes.find(n=>n.type==='gpuParticles').id);
    await page.waitForFunction(id=>pro.engine(id)?.w?.agSim.stats().live>0,fluidID,{timeout:30000});
    const simCreated=await page.evaluate(id=>pro.engine(id).w.agSim.stats().created,fluidID);
    for(const height of [720,1080,540]){
      await page.selectOption('#resolution',String(height));
      await page.waitForFunction(({id,h})=>Object.values(pro.engine(id).w.agSim.stats().layers).some(s=>s.out[0]===h*16/9&&s.out[1]===h),{id:fluidID,h:height},{timeout:30000});
      assert.equal(await page.evaluate(id=>pro.engine(id).w.agSim.stats().created,fluidID),simCreated,'Resizing preserves the running simulation');
    }
    await page.evaluate(p=>pro.importProject(p),L([{id:'r',type:'waveform2d',x:200,y:0,props:{mode:'circle'}},{id:'p',type:'palette',x:400,y:0,props:{}}],
      [{from:'a',out:'audio',to:'r',input:'audio'},{from:'r',out:'shape',to:'p',input:'shape'},{from:'p',out:'shape',to:'out',input:'image'}]));
    await page.waitForFunction(()=>pro.engine('r')?.status==='ready'&&pro.engine('r').frames>8,null,{timeout:30000});
    await lit(.02,25000);
    const resolutionProject=await project(),generation=await page.evaluate(()=>pro.engine('r').generation);
    for(const height of [720,1080,1440,2160,540]){
      await page.selectOption('#resolution',String(height));
      await page.waitForFunction(h=>{const c=document.querySelector('#preview'),e=pro.engine('r');return c.width===h*16/9&&c.height===h&&e.canvas.width===c.width&&e.w.frameCv.width===c.width&&e.w.frameCv.height===h;},height);
      await lit(.02,25000);
      const {settings,...graph}=await project();
      assert.deepEqual(graph,resolutionProject,'Resolution preserves the graph');
      assert.equal(settings.resolution,height,'Resolution is saved with the scene');
      assert.equal(await page.evaluate(()=>pro.engine('r').generation),generation,'Resolution reuses the engine');
    }
    await page.evaluate(()=>pro.pause(true));await page.selectOption('#resolution','720');
    assert.equal(await page.evaluate(()=>pro.stats().paused),true,'Resolution preserves pause');
    assert.ok(await page.evaluate(()=>pro.pixels())>.02,'A paused frame survives resizing');
    const [snapshot]=await Promise.all([page.waitForEvent('download'),page.click('#snap')]);
    const snapshotData=fs.readFileSync(await snapshot.path());
    assert.deepEqual([snapshotData.readUInt32BE(16),snapshotData.readUInt32BE(20)],[1280,720],'PNG has selected resolution');
    await page.evaluate(()=>pro.pause(false));
    const [detached]=await Promise.all([page.waitForEvent('popup'),page.click('#output')]);
    await detached.waitForFunction(()=>document.querySelector('canvas')?.dataset.src==='1280x720');
    await page.selectOption('#resolution','1080');
    await detached.waitForFunction(()=>document.querySelector('canvas').dataset.src==='1920x1080');
    // The output window is painted straight from the preview (no video stream): it shows the picture and keeps up.
    {const seen=await detached.evaluate(async()=>{const c=document.querySelector('canvas'),x=c.getContext('2d'),lum=()=>{const d=x.getImageData(0,0,c.width,c.height).data;let s=0;for(let i=0;i<d.length;i+=64)s+=d[i]+d[i+1]+d[i+2];return s;};
       const a=lum();await new Promise(r=>setTimeout(r,600));return [a,lum(),!!document.querySelector('video')];});
     assert.ok(seen[0]>0&&seen[1]>0&&seen[0]!==seen[1]&&!seen[2],'Detached output shows the live picture without a video stream: '+seen);}
    await detached.close();
    await page.click('#audioName');await page.click('#mic');
    await page.waitForFunction(()=>pro.stats().audio.input==='mic');
    await page.click('#mic');await page.waitForFunction(()=>!pro.stats().audio.input);
    await page.click('#record');await page.waitForFunction(()=>document.querySelector('#resolution').disabled);
    assert.ok(await page.locator('#resolution').isDisabled(),'Resolution locks while recording');
    const recordingFrame=await page.evaluate(()=>pro.stats().frame);
    await page.waitForFunction(f=>pro.stats().frame>f+20,recordingFrame,{timeout:15000});
    await page.waitForTimeout(1000);
    const [recording]=await Promise.all([page.waitForEvent('download'),page.click('#record')]);
    assert.ok(fs.statSync(await recording.path()).size>0,'Recording is saved');
    const videoSize=await page.evaluate(async b64=>{
      const v=document.createElement('video'),url=URL.createObjectURL(new Blob([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],{type:'video/webm'}));
      try{await new Promise((resolve,reject)=>{v.onloadedmetadata=resolve;v.onerror=()=>reject(Error('Recorded video could not be read'));v.src=url;});return [v.videoWidth,v.videoHeight];}
      finally{v.removeAttribute('src');v.load();URL.revokeObjectURL(url);}
    },fs.readFileSync(await recording.path()).toString('base64'));
    assert.deepEqual(videoSize,[1920,1080],'Recorded video has selected resolution');
    assert.ok(await page.locator('#resolution').isEnabled(),'Resolution unlocks after recording');
    await page.reload();
    await page.waitForFunction(()=>window.pro&&document.querySelector('#preview').width===1920&&Object.values(pro.stats().engines).some(e=>e.status==='ready'),null,{timeout:30000});
    assert.equal(await page.locator('#resolution').inputValue(),'1080','Resolution survives reload');
    await page.selectOption('#resolution','540');
    for(const width of [1540,1100,700,390]){
      await page.setViewportSize({width,height:900});
      const fits=await page.evaluate(()=>{
        const r=document.querySelector('#resolution').getBoundingClientRect(),s=document.querySelector('#spectrum').getBoundingClientRect(),t=document.querySelector('.transport').getBoundingClientRect();
        return r.left>=t.left&&r.right<=t.right&&!(r.left<s.right&&r.right>s.left&&r.top<s.bottom&&r.bottom>s.top);
      });
      assert.ok(fits,'Resolution fits without overlapping the spectrum at '+width+'px');
    }
    assert.deepEqual(errors,[],'No page errors during resolution changes');
    console.log('Resolution tests passed');
    }
    {
    // First Mile: builds one real scene step by step, keeps its renderer, highlights each target, and is one undo step.
    await page.evaluate(()=>{pro.autopilot.stop();pro.morph.stop();pro.workspace('studio');pro.loadTemplate('Firepit');pro.pause(false);});
    const beforeTour=JSON.stringify(await page.evaluate(()=>pro.getProject()));
    const titles=await page.evaluate(()=>pro.tour.steps);
    assert.ok(titles.length>=12,'Tutorial has its steps');
    await page.click('#tourButton');
    assert.deepEqual(await page.$$eval('.map-menu button',b=>b.map(x=>x.dataset.property)),['tourFirst','tourVisualize','tourPresets','tourAutopilot','tourMapping','tourExport','tourShare'],'Tutorial offers the First Mile and every welcome-screen guide');
    assert.equal(await page.$$eval('.map-menu .map-menu-hint',h=>h.length),0,'Tutorial items have no descriptions');
    await page.click('[data-property=tourFirst]');
    await page.locator('#tourCard.show').waitFor({timeout:5000});
    const ids=await page.evaluate(()=>pro.tour.status().ids);
    await page.waitForFunction(id=>pro.engine(id)?.status==='ready',ids.W,{timeout:30000});
    await page.evaluate(id=>{pro.engine(id).__tourMark=1;},ids.W);
    assert.deepEqual(await page.evaluate(id=>{const p=pro.getProject().layers[0].nodes.find(n=>n.id===id).props;return [p.mode,p.lineShape];},ids.W),['linear','straight'],'Step 1 shows a straight linear waveform');
    const ringFits=()=>page.evaluate(()=>{const r=document.querySelector('#tourRing');if(!r.classList.contains('show'))return null;const a=r.getBoundingClientRect();
      const t=document.querySelector('#audioName').getBoundingClientRect();return {a:[a.left,a.top,a.right,a.bottom],t:[t.left,t.top,t.right,t.bottom]};});
    await page.waitForTimeout(500);
    const fit0=await ringFits();assert.ok(fit0,'Ring shows on step 1');
    assert.ok(fit0.a[0]<=fit0.t[0]+1&&fit0.a[1]<=fit0.t[1]+1&&fit0.a[3]>=fit0.t[3]-1,'Ring surrounds the audio source at UI zoom: '+JSON.stringify(fit0));
    for(let i=0;i<titles.length;i++){
      assert.equal(await page.textContent('#tourTitle'),titles[i],'Step title '+i);
      assert.equal(await page.textContent('#tourStep'),`Step ${i+1} of ${titles.length}`);
      await page.waitForTimeout(450);
      assert.ok(await page.evaluate(()=>document.querySelector('#tourRing').classList.contains('show')),'Step highlights its target: '+titles[i]);
      const card=await page.evaluate(()=>{const c=document.querySelector('#tourCard').getBoundingClientRect(),r=document.querySelector('#tourRing').getBoundingClientRect();
        return {inside:c.left>=0&&c.top>=0&&c.right<=innerWidth&&c.bottom<=innerHeight,overlap:Math.max(0,Math.min(c.right,r.right)-Math.max(c.left,r.left))*Math.max(0,Math.min(c.bottom,r.bottom)-Math.max(c.top,r.top))/(c.width*c.height)};});
      assert.ok(card.inside,'Card on screen at step '+i);
      // The card never covers what it explains (polled: the card glides while a step's layout settles).
      await page.waitForFunction(()=>{const c=document.querySelector('#tourCard').getBoundingClientRect(),r=document.querySelector('#tourRing').getBoundingClientRect();
        return Math.min(c.right,r.right)<=Math.max(c.left,r.left)||Math.min(c.bottom,r.bottom)<=Math.max(c.top,r.top);},null,{timeout:3000}).catch(()=>assert.fail('Card covers the highlight at '+titles[i]+': '+card.overlap));
      if(titles[i]==='Load a file')await page.waitForFunction(()=>document.querySelector('#audioName').textContent!=='Select your audio source',null,{timeout:8000}).catch(()=>assert.fail('Tutorial plays a test track when no source is chosen'));
      if(titles[i]==='Load a file')assert.ok(await page.evaluate(()=>Object.values(pro.stats().engines).every(e=>!e.song)),'The test track drives the visuals from its live spectrum, like the original default track');
      const src={'Load a file':'#audioFile','Microphone':'#mic','System audio':'#system'}[titles[i]];
      if(src)await page.waitForFunction(([q,id])=>{const t=document.querySelector(q),h=t.closest('label')||t,a=h.getBoundingClientRect(),r=document.querySelector('#tourRing').getBoundingClientRect();
        return a.width>0&&a.left>=r.left-1&&a.right<=r.right+1&&a.top>=r.top-1&&a.bottom<=r.bottom+1;},[src,ids.A],{timeout:3000}).catch(async()=>assert.fail('Audio source step rings '+src+' '+JSON.stringify(await page.evaluate(q=>{const f=e=>{if(!e)return null;const r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom].map(Math.round)};const t=document.querySelector(q);return {t:f(t),h:f(t?.closest('label')),ring:f(document.querySelector('#tourRing')),sel:f(document.querySelector('label:has(#audioFile)')),insp:document.querySelector('.inspector')?.textContent.slice(0,60)};},src))));
      if(titles[i]==='Tune it in the Inspector')assert.deepEqual(await page.evaluate(id=>pro.getProject().layers[0].nodes.find(n=>n.id===id).props,ids.W).then(p=>[p.mode,p.lineShape,p.density,p.height,p.thick,p.varyHeight,p.varyThick]),['spiral','pins',350,100,4,true,false]);
      if(titles[i]==='Let something drive a knob')assert.ok(await page.evaluate(i=>pro.getProject().layers[0].edges.some(e=>e.from===i.L&&e.to===i.T&&e.input==='amount'),ids),'LFO drives Twist');
      if(titles[i]==='Stack Layers')assert.equal(await page.evaluate(()=>pro.getProject().layers.length),2,'Tutorial adds a layer');
      {const want={'Choose your Colors':'palette','Add Particles':'particles','Finish with Post FX':'bloom','Add from the Library':'twist'}[titles[i]];
       if(want)assert.ok(await page.evaluate(t=>!!document.querySelector(`#library > .panel:not(.collapsed) .library-node[data-type="${t}"]`),want),'Library opens the section of the node added at '+titles[i]);}
      if(i===2)await page.screenshot({path:process.env.AUDIOGRAPH_TOUR_SHOT||'/tmp/ag-tour.png'});
      if(i===titles.length-1)assert.equal(await page.evaluate(id=>pro.engine(id).__tourMark,ids.W),1,'Tutorial steps reuse the same renderer');
      await page.click('#tourNext');
    }
    await page.waitForFunction(()=>!document.querySelector('#tourCard').classList.contains('show'));
    // Finishing returns to the starting scene with the Audio node selected; the test track never outlives the tutorial.
    assert.deepEqual(await page.evaluate(()=>pro.getProject().layers.map(g=>g.nodes.map(n=>n.type))),[['audioIn','waveform2d','palette','output']],'Finishing resets to the starting scene');
    assert.equal(await page.evaluate(()=>document.querySelector('.node.selected')?.dataset.type),'audioIn','Finishing selects the Audio node');
    assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('label:has(#audioFile),#mic,#system')].map(b=>b.classList.contains('needs-sound'))),await page.textContent('#audioName').then(t=>Array(3).fill(t==='Select your audio source')),'All three sources glow after the tutorial when no source is chosen');
    assert.notEqual(await page.textContent('#audioName'),'Test track (tutorial)','The test track stops when the tutorial ends');
    await page.evaluate(()=>pro.undo());
    const tourScene=await page.evaluate(()=>pro.getProject());
    assert.deepEqual(tourScene.layers[0].nodes.map(n=>n.type),['audioIn','waveform2d','particles','twist','palette','bloom','trails','output','oscillator'],'Finished tutorial scene stays');
    {const by=t=>tourScene.layers[0].nodes.find(n=>n.type===t).props;
     assert.deepEqual([by('bloom').bloom,by('trails').trails,by('trails').feedback,by('trails').smooth,by('waveform2d').lineShape,by('waveform2d').thick,by('waveform2d').outline],[10,70,30,100,'pins',4,true],'Tutorial look: bloom, trails, pins, outline');
     assert.deepEqual(tourScene.layers[1].nodes.map(n=>n.type+(n.props.mode?':'+n.props.mode:'')),['audioIn','gpuParticles:simfluid','palette:toneramp','output'],'Second tutorial layer is Fluid');
     await page.screenshot({path:'/tmp/ag-tour-end.png'});}
    assert.equal(await page.evaluate(()=>localStorage.getItem('agpro.tourSeen')),'1','Tutorial is remembered');
    await lit(.02,25000);
    await page.evaluate(()=>pro.undo());
    assert.equal(JSON.stringify(await page.evaluate(()=>pro.getProject())),beforeTour,'Undo past the finish restores the scene before the tutorial');
    await page.evaluate(()=>pro.tour.start());await page.locator('#tourCard.show').waitFor();
    await page.keyboard.press('ArrowRight');assert.equal(await page.textContent('#tourTitle'),titles[1],'Arrow keys step');
    await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#tourCard').classList.contains('show'));
    await page.evaluate(()=>pro.tour.invite());await page.locator('#tourCard.show').waitFor();
    assert.equal(await page.textContent('#tourTitle'),'New to Audiograph Pro?');
    await page.click('#tourSkip');await page.waitForFunction(()=>!document.querySelector('#tourCard').classList.contains('show'));
    assert.deepEqual(errors,[],'No page errors during the tutorial');
    console.log('First Mile tests passed');
    }
  }finally{await browser?.close();server.close();}
})().catch(error=>{console.error(error);process.exit(1);});

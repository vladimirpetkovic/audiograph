const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),fixture=require('./pbr-fixture.cjs');
const root=path.resolve(__dirname,'..'),types={'.js':'text/javascript','.html':'text/html','.css':'text/css'};
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost'),file=path.resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404).end();return;}
  res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));
});
const scene={format:'audiograph-pro',version:10,settings:{camera:{turn:20,tilt:12,zoom:70},ground:{enabled:true,visible:true,color:'#707070',height:-.5,size:8}},layers:[
  {id:'L',name:'Mesh',visible:true,opacity:1,blend:'source-over',nodes:[
    {id:'mesh',type:'waveform3d',x:0,y:0,props:{mode:'cube',render:'normal'}},
    {id:'out',type:'output',x:300,y:0,props:{}}],edges:[{from:'mesh',out:'shape',to:'out',input:'image'}]}
]};
(async()=>{
  let browser;await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      args:['--ignore-gpu-blocklist','--enable-gpu-rasterization']});
    const page=await browser.newPage({viewport:{width:1400,height:950}}),errors=[],requests=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(r.url()));
    page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,1200));});
    await page.goto(`http://127.0.0.1:${server.address().port}/pro/?demo`);
    await page.waitForFunction(()=>window.pro);await page.evaluate(p=>{pro.dissolve(false);pro.importProject(p);},scene);
    await page.waitForFunction(()=>pro.engine('mesh')?.w?.agSim.status()==='ready',null,{timeout:45000});
    await page.waitForTimeout(500);await page.evaluate(()=>pro.pause(true));
    assert.ok(!requests.some(url=>url.includes('/vendor/pathtracer.js')),'Normal rendering does not load the path tracer');
    const requestStart=requests.length;
    const before=await page.evaluate(()=>pro.getProject());
    await page.getByRole('button',{name:'Scene settings',exact:true}).click();
    await page.getByRole('button',{name:'Render still',exact:true}).click();
    const dialog=page.locator('#pathTraceDialog'),status=page.locator('#pathTraceStatus');
    const ready=async()=>{
      await page.waitForFunction(()=>{
        const d=document.getElementById('pathTraceDialog'),s=document.getElementById('pathTraceStatus');
        return d?.dataset.ready==='true'&&!document.getElementById('pathTraceSave').disabled||s?.classList.contains('error');
      },null,{timeout:120000});
      assert.equal(await status.getAttribute('class'),'data-status',await status.textContent());
      await page.getByRole('button',{name:'Save PNG',exact:true}).waitFor({state:'visible'});
      assert.equal(await page.getByRole('button',{name:'Save PNG',exact:true}).isEnabled(),true);
    };
    await ready();
    await dialog.locator('button[data-value="16"]').click();
    const settled=()=>page.waitForFunction(()=>document.getElementById('pathTraceStatus')?.textContent.startsWith('16 / 16'),null,{timeout:120000});
    await settled();
    const brightness=await page.evaluate(()=>{
      const source=document.querySelector('#pathTraceDialog canvas'),c=document.createElement('canvas');
      c.width=source.width;c.height=source.height;c.getContext('2d').drawImage(source,0,0);
      const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let sum=0,bright=0;
      for(let i=0;i<pixels.length;i+=4){sum+=pixels[i]+pixels[i+1]+pixels[i+2];if(Math.max(pixels[i],pixels[i+1],pixels[i+2])>30)bright++;}
      return {mean:sum/(c.width*c.height*3),bright};
    });
    console.log('Traced pixel receipt',brightness);
    assert.ok(brightness.mean>3&&brightness.bright>1000,'Traced geometry and ground are visible, not an empty PNG');
    if(process.env.AUDIOGRAPH_TRACE_SCREENSHOT)await dialog.screenshot({path:process.env.AUDIOGRAPH_TRACE_SCREENSHOT.replace('.png','-sharp.png')});
    const png=async()=>{
      const download=page.waitForEvent('download');await page.getByRole('button',{name:'Save PNG',exact:true}).click();
      const file=await download;return fs.readFileSync(await file.path());
    };
    const edgeEnergy=()=>page.evaluate(()=>{
      const c=document.querySelector('#pathTraceDialog canvas'),data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let sum=0;
      for(let y=1;y<c.height;y++)for(let x=0;x<c.width;x++){
        const i=(y*c.width+x)*4,j=i-c.width*4;
        const delta=(data[i]+data[i+1]+data[i+2]-data[j]-data[j+1]-data[j+2])/3;
        if(Math.abs(delta)>50)sum+=delta*delta;
      }
      return sum;
    });
    const sharpEdge=await edgeEnergy(),first=await png();
    assert.deepEqual([...first.subarray(0,8)],[137,80,78,71,13,10,26,10]);assert.ok(first.length>10000);
    assert.equal(first.readUInt32BE(16),960);assert.equal(first.readUInt32BE(20),540);
    const canvas=dialog.locator('canvas'),thumb=()=>canvas.evaluate(source=>{
      const c=document.createElement('canvas');c.width=160;c.height=90;
      const ctx=c.getContext('2d');ctx.drawImage(source,0,0,c.width,c.height);
      return [...ctx.getImageData(0,0,c.width,c.height).data];
    }),difference=(a,b)=>a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/a.length;
    const originalView=await thumb(),box=await canvas.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+90,y+45,{steps:5});await page.mouse.up();
    await settled();const orbited=await thumb();
    assert.ok(difference(originalView,orbited)>3,'Dragging orbits the traced camera and restarts a completed render');
    await page.keyboard.down('Shift');await page.mouse.move(x,y);await page.mouse.down();
    await page.mouse.move(x+75,y+30,{steps:5});await page.mouse.up();await page.keyboard.up('Shift');
    await settled();const panned=await thumb();
    assert.ok(difference(orbited,panned)>3,'Shift-drag pans the traced camera');
    const invalidated=await canvas.evaluate(c=>{
      c.dispatchEvent(new WheelEvent('wheel',{deltaY:-400,bubbles:true,cancelable:true}));
      return {disabled:document.getElementById('pathTraceSave').disabled,ready:document.getElementById('pathTraceDialog').dataset.ready,
        status:document.getElementById('pathTraceStatus').textContent};
    });
    assert.equal(invalidated.disabled,true);assert.equal(invalidated.ready,undefined);assert.equal(invalidated.status,'Rendering...');
    await ready();await settled();
    assert.ok(difference(panned,await thumb())>3,'Scrolling zooms the traced camera');
    await dialog.getByRole('button',{name:'Reset view',exact:true}).click();await settled();
    assert.ok(difference(originalView,await thumb())<2,'Reset view restores the original camera framing');
    await dialog.getByLabel('Depth of field',{exact:true}).evaluate(el=>{
      el.value=100;el.dispatchEvent(new Event('input',{bubbles:true}));
    });
    await dialog.getByLabel('Focus',{exact:true}).evaluate(el=>{
      el.value=20;el.dispatchEvent(new Event('input',{bubbles:true}));
    });
    await ready();await settled();const blurred=await png();assert.ok(!first.equals(blurred),'Lens controls reset and change the traced image');
    assert.ok(await edgeEnergy()<sharpEdge*.8,'At equal samples, lens defocus softens silhouette edges rather than only changing noise');
    if(process.env.AUDIOGRAPH_TRACE_SCREENSHOT)await dialog.screenshot({path:process.env.AUDIOGRAPH_TRACE_SCREENSHOT});
    assert.deepEqual(await page.evaluate(()=>pro.getProject()),before,'Preview lens edits do not change the saved scene');
    await dialog.getByRole('button',{name:'Close',exact:true}).click();
    assert.equal(await page.evaluate(()=>pro.stats().paused),true,'Closing preserves prior paused state');
    await page.evaluate(()=>{pro.setProperty('mesh','mode','model');pro.select('mesh');});
    await page.locator('#emitterMedia').setInputFiles(fixture.glb({singleSided:true}));
    await page.waitForFunction(()=>pro.engine('mesh')?.mediaName==='textured.glb',null,{timeout:20000});
    await page.waitForTimeout(500);
    await page.evaluate(()=>pro.pathTraceStill());await ready();
    const colored=await page.evaluate(()=>{
      const c=document.querySelector('#pathTraceDialog canvas'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let red=0,green=0,blue=0;
      for(let i=0;i<d.length;i+=4){const [r,g,b]=d.subarray(i,i+3);if(r>g*1.3&&r>b*1.3&&r>30)red++;if(g>r*1.3&&g>b*1.3&&g>30)green++;if(b>r*1.3&&b>g*1.3&&b>30)blue++;}
      return {red,green,blue};
    });
    console.log('Traced PBR receipt',colored);
    assert.ok(colored.red>100&&colored.green>100&&colored.blue>100,'Imported texture colors and material groups survive the bridge');
    if(process.env.AUDIOGRAPH_TRACE_SCREENSHOT)await dialog.screenshot({path:process.env.AUDIOGRAPH_TRACE_SCREENSHOT.replace('.png','-pbr.png')});
    assert.ok((await png()).length>10000,'Imported textured materials can be path traced');
    await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
    await page.evaluate(()=>pro.setProperty('mesh','render','waveform'));
    await page.evaluate(()=>pro.pathTraceStill());
    await page.waitForFunction(()=>document.getElementById('pathTraceStatus')?.classList.contains('error'));
    assert.match(await status.textContent(),/Normal rendering|solid Cloner/);
    assert.equal(await dialog.getByRole('button',{name:'Save PNG',exact:true}).isEnabled(),false,'Unsupported scenes cannot export a fake success');
    await dialog.getByRole('button',{name:'Close',exact:true}).click();
    await page.evaluate(()=>pro.setProperty('mesh','render','normal'));
    await page.evaluate(()=>{pro.pathTraceStill();document.getElementById('pathTraceDialog').close();});
    await page.waitForTimeout(1000);
    assert.equal(await dialog.count(),0,'Cancelling during setup releases the dialog');
    await page.evaluate(()=>pro.pause(false));await page.waitForTimeout(250);
    await page.evaluate(()=>pro.pathTraceStill());await ready();
    await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
    assert.equal(await page.evaluate(()=>pro.stats().paused),false,'Closing restores running playback');
    const multiple=structuredClone(scene);delete multiple.settings.ground;
    multiple.settings.background='#18202a';
    const exr=require('./exr-fixture.cjs')();
    multiple.settings.environment={name:'test.exr',data:'data:application/octet-stream;base64,'+exr.toString('base64'),intensity:1,rotation:40};
    multiple.layers[0].nodes[0].props.moveX=-.6;
    const second=structuredClone(multiple.layers[0]);second.id='L2';second.nodes[0].id='mesh2';second.nodes[0].props={mode:'sphere',render:'normal',moveX:.6,stretchY:150};
    second.nodes[1].id='out2';second.edges=[{from:'mesh2',out:'shape',to:'out2',input:'image'}];multiple.layers.push(second);
    await page.evaluate(p=>{pro.pause(true);pro.importProject(p);},multiple);
    await page.waitForFunction(()=>['mesh','mesh2'].every(id=>pro.engine(id)?.w?.agSim.status()==='ready'),null,{timeout:45000});
    await page.evaluate(()=>pro.draw());
    await page.evaluate(()=>pro.pathTraceStill());await ready();
    assert.ok((await png()).length>10000,'Multiple transformed meshes, default ground, and EXR lighting render together');
    await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
    const vivid=structuredClone(scene);vivid.settings.ground.enabled=false;
    vivid.layers[0].nodes.push(
      {id:'material',type:'material',x:200,y:0,props:{emission:100,roughness:80,metallic:0}},
      {id:'palette',type:'palette',x:400,y:0,props:{mode:'toneramp',stops:[{c:'#1046b5'},{c:'#1084b5'}]}},
      {id:'light',type:'light',x:600,y:0,props:{key:0,ambient:0}});
    vivid.layers[0].edges=[{from:'mesh',out:'shape',to:'material',input:'shape'},
      {from:'material',out:'shape',to:'palette',input:'shape'},{from:'palette',out:'shape',to:'light',input:'shape'},
      {from:'light',out:'shape',to:'out',input:'image'}];
    await page.evaluate(p=>{pro.pause(true);pro.importProject(p);pro.draw();},vivid);
    await page.waitForFunction(()=>pro.engine('mesh')?.w?.agSim.status()==='ready',null,{timeout:45000});
    const lighting=await page.evaluate(async()=>{
      pro.draw();const {u}=await pro.engine('mesh').w.__agScene.captureNative();return {emission:u[51],key:u[23],ambient:u[204]};
    });
    assert.ok(lighting.emission>1&&lighting.key===0&&lighting.ambient===0,'Regression scene is visible only through self-illumination');
    await page.evaluate(()=>pro.pathTraceStill());await ready();
    await dialog.locator('button[data-value="16"]').click();await settled();
    const glow=await page.locator('#pathTraceDialog canvas').evaluate(c=>{
      const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data,sum=[0,0,0];let n=0;
      for(let i=0;i<pixels.length;i+=4)if(pixels[i+2]>40){n++;for(let j=0;j<3;j++)sum[j]+=pixels[i+j];}
      return {mean:sum.map(v=>v/Math.max(1,n)),n};
    });
    console.log('Emissive palette receipt',glow);
    assert.ok(glow.n>1000&&glow.mean[2]>150&&glow.mean[0]<glow.mean[2]*.55,'Self-illumination must retain both emission brightness and palette colour');
    if(process.env.AUDIOGRAPH_TRACE_SCREENSHOT)await dialog.screenshot({path:process.env.AUDIOGRAPH_TRACE_SCREENSHOT.replace('.png','-emission.png')});
    await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
    assert.deepEqual(await page.evaluate(()=>pro.stats().errors),[]);assert.deepEqual(errors,[]);
    const external=requests.slice(requestStart).filter(url=>!url.startsWith(`http://127.0.0.1:${server.address().port}/`)&&!url.startsWith('blob:')&&!url.startsWith('data:'));
    assert.deepEqual(external,[],'Tracing makes no external network requests');
    console.log('PASS: offline path tracing, palette emission, orbit/pan/zoom/reset, real PNG, optical DoF, imported PBR, cancellation, raster restoration');
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});

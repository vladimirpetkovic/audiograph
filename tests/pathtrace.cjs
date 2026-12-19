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
    const page=await browser.newPage({viewport:{width:1400,height:950}}),errors=[],requests=[],consoleErrors=[];
    await page.addInitScript(()=>{
      window.traceDevices=[];
      const requestDevice=GPUAdapter.prototype.requestDevice;
      GPUAdapter.prototype.requestDevice=async function(descriptor){
        const device=await requestDevice.call(this,descriptor);
        window.traceDevices.push({device,required:descriptor?.requiredLimits??{},
          supported:{maxBufferSize:this.limits.maxBufferSize,maxStorageBufferBindingSize:this.limits.maxStorageBufferBindingSize}});
        return device;
      };
    });
    page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(r.url()));
    page.on('console',m=>{if(m.type()==='error'){consoleErrors.push(m.text());console.error(m.text().slice(0,1200));}});
    const pageUrl=process.env.AUDIOGRAPH_TRACE_URL||`http://127.0.0.1:${server.address().port}/pro/?demo`;
    await page.goto(pageUrl);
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
    const buffers=await page.evaluate(async()=>{
      const {device,required,supported}=window.traceDevices.at(-1),size=Math.min(427844736,supported.maxBufferSize);
      device.pushErrorScope('validation');
      const buffer=device.createBuffer({size,usage:GPUBufferUsage.STORAGE});
      const error=await device.popErrorScope();buffer.destroy();
      return {required,supported,size,error:error?.message??null};
    });
    assert.deepEqual(buffers.required,buffers.supported,'Tracing requests the buffer limits reported by the adapter, not WebGPU defaults');
    assert.equal(buffers.error,null,'The reported scene buffer size is accepted by the actual path-tracing device');
    console.log('Path-tracing buffer receipt',buffers);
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
    const pngCorner=bytes=>page.evaluate(async base64=>{
      const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],{type:'image/png'})),
        c=document.createElement('canvas');c.width=bitmap.width;c.height=bitmap.height;
      const ctx=c.getContext('2d');ctx.drawImage(bitmap,0,0);bitmap.close();return [...ctx.getImageData(0,0,1,1).data];
    },bytes.toString('base64'));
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
    const focusRange=await dialog.getByLabel('Focus distance',{exact:true}).evaluate(el=>({min:+el.min,max:+el.max,value:+el.value}));
    assert.ok(focusRange.min>.5&&focusRange.max<6,'Focus range follows active objects, not the large ground plane');
    assert.equal(+await dialog.getByLabel('Focus distance value',{exact:true}).getAttribute('max'),focusRange.max);
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+90,y+45,{steps:5});
    await page.waitForFunction(()=>document.getElementById('pathTraceStatus')?.textContent==='Camera preview');
    assert.ok(difference(originalView,await thumb())>3,'The camera updates visually while dragging without tracing');
    assert.equal(await dialog.getByRole('button',{name:'Save PNG',exact:true}).isEnabled(),false,'Fast previews cannot be saved as traced stills');
    await page.waitForTimeout(300);
    assert.equal(await status.textContent(),'Camera preview','Tracing stays paused while the pointer is held');
    await page.mouse.up();
    await settled();const orbited=await thumb();
    assert.ok(difference(originalView,orbited)>3,'Dragging orbits the traced camera and restarts a completed render');
    await page.keyboard.down('Shift');await page.mouse.move(x,y);await page.mouse.down();
    await page.mouse.move(x+75,y+30,{steps:5});await page.mouse.up();await page.keyboard.up('Shift');
    await settled();const panned=await thumb();
    assert.ok(difference(orbited,panned)>3,'Shift-drag pans the traced camera');
    const pannedMax=+await dialog.getByLabel('Focus distance',{exact:true}).getAttribute('max');
    const invalidated=await canvas.evaluate(c=>{
      c.dispatchEvent(new WheelEvent('wheel',{deltaY:-400,bubbles:true,cancelable:true}));
      return {disabled:document.getElementById('pathTraceSave').disabled,ready:document.getElementById('pathTraceDialog').dataset.ready,
        status:document.getElementById('pathTraceStatus').textContent};
    });
    assert.equal(invalidated.disabled,true);assert.equal(invalidated.ready,undefined);assert.equal(invalidated.status,'Moving camera...');
    await ready();await settled();
    assert.ok(difference(panned,await thumb())>3,'Scrolling zooms the traced camera');
    assert.ok(+await dialog.getByLabel('Focus distance',{exact:true}).getAttribute('max')<pannedMax,
      'Zooming updates the object-relative focus range');
    await canvas.focus();await page.keyboard.down('ArrowRight');
    await page.waitForFunction(()=>document.getElementById('pathTraceStatus')?.textContent==='Camera preview');
    await page.waitForTimeout(120);assert.equal(await status.textContent(),'Camera preview','Held arrow keys use real-time camera preview');
    await page.keyboard.up('ArrowRight');await ready();await settled();
    await dialog.getByRole('button',{name:'Reset view',exact:true}).click();await settled();
    assert.ok(difference(originalView,await thumb())<2,'Reset view restores the original camera framing');
    assert.ok(Math.abs(+await dialog.getByLabel('Focus distance value',{exact:true}).inputValue()-focusRange.value)<.002,
      'Orbit and pan drags do not accidentally pick a focus surface');
    await dialog.getByLabel('Depth of field',{exact:true}).evaluate(el=>{
      el.value=100;el.dispatchEvent(new Event('input',{bubbles:true}));
    });
    await dialog.getByLabel('Focus distance',{exact:true}).evaluate(el=>{
      el.value=20;el.dispatchEvent(new Event('input',{bubbles:true}));
    });
    await ready();await settled();const blurred=await png();assert.ok(!first.equals(blurred),'Lens controls reset and change the traced image');
    assert.ok(await edgeEnergy()<sharpEdge*.8,'At equal samples, lens defocus softens silhouette edges rather than only changing noise');
    assert.equal(await dialog.getByLabel('Depth of field',{exact:true}).getAttribute('max'),'1000');
    const mildView=await thumb();
    await dialog.getByLabel('Depth of field',{exact:true}).fill('600');
    await ready();await settled();
    assert.ok(difference(mildView,await thumb())>3,'Expanded aperture changes the optical render beyond the old maximum');
    await canvas.click({position:{x:box.width/2,y:box.height/2}});
    await ready();await settled();
    const picked=+await dialog.getByLabel('Focus distance value',{exact:true}).inputValue();
    assert.ok(picked>.05&&picked<5,'Picking the visible mesh sets its actual camera-space focus distance');
    assert.ok(picked>=focusRange.min&&picked<=focusRange.max,'Direct click-to-focus stays within the object depth range');
    await canvas.click({position:{x:5,y:5}});await ready();await settled();
    assert.equal(+await dialog.getByLabel('Focus distance value',{exact:true}).inputValue(),picked,'Clicking empty space does not change focus');
    assert.ok(!(await png()).equals(blurred),'Picking focus changes the optical render');
    if(process.env.AUDIOGRAPH_TRACE_SCREENSHOT)await dialog.screenshot({path:process.env.AUDIOGRAPH_TRACE_SCREENSHOT});
    assert.deepEqual(await page.evaluate(()=>pro.getProject()),before,'Preview lens edits do not change the saved scene');
    await dialog.getByRole('button',{name:'Close',exact:true}).click();
    assert.equal(await page.evaluate(()=>pro.stats().paused),true,'Closing preserves prior paused state');
    const graded=structuredClone(scene);
    graded.layers[0].nodes.push({id:'grade',type:'grade',x:200,y:0,props:{invert:100,brightness:0,contrast:0,saturation:0}});
    graded.layers[0].edges=[{from:'mesh',out:'shape',to:'grade',input:'image'},{from:'grade',out:'image',to:'out',input:'image'}];
    await page.evaluate(p=>pro.importProject(p),graded);
    await page.evaluate(()=>pro.pathTraceStill());await ready();
    await dialog.locator('button[data-value="16"]').click();await settled();
    const corner=await dialog.locator('canvas').evaluate(c=>[...c.getContext('2d').getImageData(0,0,1,1).data]);
    assert.ok(corner.slice(0,3).every(v=>v>245),'Connected grade affects the traced image, including its background');
    const gradedPng=await png();
    const savedCorner=await pngCorner(gradedPng);
    assert.deepEqual(savedCorner,corner,'PNG export includes the same connected post effect');
    await dialog.getByRole('button',{name:'Close',exact:true}).click();
    const postPlans=await page.evaluate(async p=>{
      const {stillPostPlan}=await import('./still-post.js?v=trace-composite-v1');
      const plan=s=>stillPostPlan(pro.validate(s).layers,new Set(['mesh','mesh2']));
      const connected=plan(p).steps.length;
      p.layers[0].nodes.find(n=>n.id==='grade').bypass=true;const bypassed=plan(p).steps.length;
      p.layers[0].nodes.find(n=>n.id==='grade').bypass=false;
      p.layers[0].edges=[{from:'mesh',out:'shape',to:'out',input:'image'}];const disconnected=plan(p).steps.length;
      const graph=p.layers[0];
      graph.nodes.push({id:'mesh2',type:'waveform3d',x:0,y:200,props:{mode:'cube',render:'normal'}},
        {id:'merge',type:'merge',x:200,y:200,props:{}});
      graph.edges=[{from:'mesh',out:'shape',to:'merge',input:'a'},{from:'mesh2',out:'shape',to:'merge',input:'b'},
        {from:'merge',out:'image',to:'grade',input:'image'},{from:'grade',out:'image',to:'out',input:'image'}];
      const merged=plan(p);
      graph.edges=[{from:'mesh',out:'shape',to:'grade',input:'image'},{from:'grade',out:'image',to:'merge',input:'a'},
        {from:'mesh2',out:'shape',to:'merge',input:'b'},{from:'merge',out:'image',to:'out',input:'image'}];
      let branchError;try{plan(p);}catch(error){branchError=error.message;}
      return {connected,bypassed,disconnected,mergedSources:merged.sources.size,mergedSteps:merged.steps.length,branchError};
    },graded);
    const {branchError,...plans}=postPlans;
    assert.deepEqual(plans,
      {connected:1,bypassed:0,disconnected:0,mergedSources:2,mergedSteps:1},
      'Only connected effects after the complete scene merge are included');
    assert.match(branchError,/after merging the 3D scene/,'Branch-only effects report their unsupported scope');
    const hybrid=structuredClone(graded),hybridGraph=hybrid.layers[0];
    hybrid.settings.ground.enabled=false;
    hybridGraph.nodes.push({id:'flatBackground',type:'background',x:0,y:200,props:{fill:'flat',c1:'#102030'}},
      {id:'flatMarker',type:'background',x:0,y:400,props:{fill:'flat',c1:'#ff0000'}},
      {id:'placeMarker',type:'imageTransform',x:150,y:400,props:{scale:.2,x:-65,y:-65}},
      {id:'hybridMerge',type:'merge',x:200,y:0,props:{}});
    hybridGraph.edges=[{from:'flatBackground',out:'image',to:'hybridMerge',input:'d'},
      {from:'mesh',out:'shape',to:'hybridMerge',input:'b'},
      {from:'flatMarker',out:'image',to:'placeMarker',input:'image'},
      {from:'placeMarker',out:'image',to:'hybridMerge',input:'c'},
      {from:'hybridMerge',out:'image',to:'grade',input:'image'},{from:'grade',out:'image',to:'out',input:'image'}];
    hybrid.layers.push({id:'flatLayer',name:'Flat overlay',visible:true,opacity:.5,blend:'multiply',nodes:[
      {id:'layerMarker',type:'background',x:0,y:0,props:{fill:'flat',c1:'#00ff00'}},
      {id:'placeLayerMarker',type:'imageTransform',x:150,y:0,props:{scale:.2,x:65,y:65}},
      {id:'flatOut',type:'output',x:400,y:0,props:{}}],edges:[
        {from:'layerMarker',out:'image',to:'placeLayerMarker',input:'image'},
        {from:'placeLayerMarker',out:'image',to:'flatOut',input:'image'}]});
    await page.evaluate(p=>pro.importProject(p),hybrid);
    await page.evaluate(()=>pro.pathTraceStill());await ready();
    const flatPixels=()=>page.evaluate(()=>{
      const c=document.querySelector('#pathTraceDialog canvas'),x=c.getContext('2d');
      return [[1,1],[120,80],[800,450]].map(([a,b])=>[...x.getImageData(a,b,1,1).data].slice(0,3));
    });
    const checkFlat=async()=>{
      const actual=await flatPixels(),expected=[[239,223,207],[0,255,255],[120,223,104]];
      actual.forEach((color,i)=>color.forEach((value,k)=>assert.ok(Math.abs(value-expected[i][k])<=2,
        `2D background, branch FX and layer blend survive tracing: ${JSON.stringify(actual)}`)));
    };
    await checkFlat();
    const hybridBox=await dialog.locator('canvas').boundingBox(),hx=hybridBox.x+hybridBox.width/2,hy=hybridBox.y+hybridBox.height/2;
    await page.mouse.move(hx,hy);await page.mouse.down();await page.mouse.move(hx+50,hy+20,{steps:5});
    await page.waitForFunction(()=>document.getElementById('pathTraceStatus')?.textContent==='Camera preview');
    await checkFlat();await page.mouse.up();await ready();await checkFlat();
    const hybridPng=await png();
    assert.deepEqual((await pngCorner(hybridPng)).slice(0,3),(await flatPixels())[0],'The hybrid composition is included in PNG output');
    await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
    const frozenHistory=await page.evaluate(async()=>{
      const {createStillPost}=await import('./still-post.js?v=trace-composite-v1'),controller=new AbortController(),
        history=document.createElement('canvas'),canvas=document.createElement('canvas');
      history.width=canvas.width=32;history.height=canvas.height=32;
      history.getContext('2d').fillStyle='#f00';history.getContext('2d').fillRect(0,0,32,32);
      const post=await createStillPost([{id:'trail',type:'trails',props:{trails:90,feedback:0,smooth:0}}],
        {signal:controller.signal,time:0,audio:{},histories:new Map([['trail',history]])});
      try{
        const values=[];
        for(let i=0;i<12;i++){
          const ctx=canvas.getContext('2d');ctx.fillStyle='#000';ctx.fillRect(0,0,32,32);
          post.paint(canvas);values.push([...ctx.getImageData(0,0,1,1).data]);
        }
        return values;
      }finally{controller.abort();}
    });
    assert.ok(frozenHistory[0][0]>100,'Connected trails retain the frozen live effect history');
    for(const value of frozenHistory.slice(1))
      assert.deepEqual(frozenHistory[0],value,'Progressive samples do not repeatedly accumulate or age post-effect history');
    const trailed=structuredClone(scene);trailed.settings.ground.enabled=false;
    trailed.layers[0].nodes.push(
      {id:'cameraTrails',type:'trails',x:200,y:0,props:{trails:90,feedback:0,smooth:0}},
      {id:'cameraGrade',type:'grade',x:400,y:0,props:{invert:100}});
    trailed.layers[0].edges=[{from:'mesh',out:'shape',to:'cameraTrails',input:'image'},
      {from:'cameraTrails',out:'image',to:'cameraGrade',input:'image'},
      {from:'cameraGrade',out:'image',to:'out',input:'image'}];
    await page.evaluate(p=>{
      pro.importProject(p);pro.draw();
      const histories=Object.values(pro.engine('mesh').w._layerTrails);
      if(!histories.length)throw Error('Trail regression requires live history');
      for(const {cv,ctx} of histories){ctx.fillStyle='#ff0000';ctx.fillRect(0,0,cv.width,cv.height);}
    },trailed);
    await page.evaluate(()=>pro.pathTraceStill());await ready();
    await dialog.locator('button[data-value="16"]').click();await settled();
    const trailCorner=()=>canvas.evaluate(c=>[...c.getContext('2d').getImageData(0,0,1,1).data].slice(0,3));
    const originalTrail=await trailCorner();
    assert.ok(originalTrail[0]<50&&originalTrail[1]>200&&originalTrail[2]>200,
      'Original camera retains captured trails and applies the connected grade after them');
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+90,y+45,{steps:5});
    await page.waitForFunction(()=>document.getElementById('pathTraceStatus')?.textContent==='Camera preview');
    assert.ok((await trailCorner()).every(v=>v>245),
      'Moving camera drops the old screen-space trails while keeping connected grading in the real-time preview');
    await page.mouse.up();await ready();await settled();
    assert.ok((await trailCorner()).every(v=>v>245),'New camera render does not resurrect frozen trails');
    await dialog.getByRole('button',{name:'Reset view',exact:true}).click();await ready();await settled();
    assert.deepEqual(await trailCorner(),originalTrail,'Returning to the original camera restores its matching history');
    await dialog.getByLabel('Depth of field',{exact:true}).fill('100');await ready();await settled();
    assert.ok((await trailCorner()).every(v=>v>245),'Changing lens optics does not overlay old sharp trail history');
    await dialog.getByLabel('Depth of field',{exact:true}).fill('0');await ready();await settled();
    assert.deepEqual(await trailCorner(),originalTrail,'Restoring the original optics recovers matching history');
    await canvas.click({position:{x:box.width/2,y:box.height/2}});await ready();await settled();
    assert.ok((await trailCorner()).every(v=>v>245),'Click-to-focus also invalidates history captured at a different focus distance');
    assert.deepEqual((await pngCorner(await png())).slice(0,3),await trailCorner(),
      'Saved PNG includes current post effects without old-view trails');
    await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
    await page.evaluate(p=>pro.importProject(p),scene);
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
    const beforeCloner=await page.evaluate(async()=>{
      const m=await pro.engine('mesh').w.__agScene.captureNative();
      window.cloneMaterialFixture=m;
      const p=pro.getProject(),g=p.layers[0],source=g.nodes.find(n=>n.id==='mesh');
      source.props.rotation=90;source.props.stretchX=150;
      g.nodes.push({id:'clone',type:'cloner',x:200,y:0,props:{countX:1,countY:1,countZ:1}});
      g.edges=[{from:'mesh',out:'object',to:'clone',input:'object'},{from:'clone',out:'shape',to:'out',input:'image'}];
      const original=pro.getProject();pro.importProject(p);return original;
    });
    await page.waitForFunction(()=>pro.engine('clone')?.w?.__agScene.boundsRadius>0,null,{timeout:45000});
    const cloneMaterials=await page.evaluate(async()=>{
      const base=window.cloneMaterialFixture,m=await pro.engine('clone').w.__agScene.captureNative();
      let error=0;
      for(let i=0;i<m.arr.length;i+=16){
        error=Math.max(error,Math.abs(m.arr[i]-base.arr[i+1]),Math.abs(m.arr[i+1]+base.arr[i]*1.5),Math.abs(m.arr[i+2]-base.arr[i+2]));
      }
      return {error,sameUV:m.uv.length===base.uv.length&&m.uv.every((v,i)=>v===base.uv[i]),
        sameMaterials:m.groups.length===base.groups.length&&m.groups.every((g,i)=>g.material===base.groups[i].material)};
    });
    assert.ok(cloneMaterials.error<1e-5&&cloneMaterials.sameUV&&cloneMaterials.sameMaterials,'Cloned imported meshes keep source transforms, UVs and authored materials');
    await page.evaluate(()=>pro.pathTraceStill());await ready();
    assert.ok((await png()).length>10000,'A transformed PBR Cloner renders and exports through the same geometry bridge');
    await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
    await page.evaluate(()=>{
      const p=pro.getProject(),g=p.layers[0];p.settings.ground.enabled=false;
      Object.assign(g.nodes.find(n=>n.id==='mesh').props,{mode:'cube',rotation:0,stretchX:100,size:10});
      Object.assign(g.nodes.find(n=>n.id==='clone').props,{countX:2,spacingX:600});
      g.nodes.push({id:'links',type:'links',x:300,y:0,props:{links:1,distance:400,width:8,glow:200,pulse:0}},
        {id:'material',type:'material',x:400,y:0,props:{surface:'custom',surfaceColor:'#000000',edges:'custom',edgeColor:'#00ff00'}});
      g.edges=[{from:'mesh',out:'object',to:'clone',input:'object'},{from:'clone',out:'shape',to:'links',input:'shape'},
        {from:'links',out:'shape',to:'material',input:'shape'},{from:'material',out:'shape',to:'out',input:'image'}];
      pro.importProject(p);
    });
    await page.waitForFunction(()=>pro.engine('clone')?.w?.__agScene.boundsRadius>0,null,{timeout:45000});
    const linkGeometry=await page.evaluate(async()=>{
      const snapshot=await pro.engine('clone').w.__agScene.captureNative(),
        {createTraceScene}=await import('./pathtrace.js?v=trace-links-v1'),
        model=await createTraceScene([snapshot],pro.getProject().settings,960,540);
      try{return {links:model.links,edges:snapshot.links?.length,triangles:model.triangles};}finally{model.dispose();}
    });
    assert.equal(linkGeometry.links,1,'Reciprocal GPU links become one world-space emissive tube, not a frozen overlay');
    assert.equal(linkGeometry.edges,8,'Both GPU neighbour records are captured');
    await page.evaluate(()=>pro.select('links'));
    await page.locator('#properties [data-property="style"]').first().waitFor({state:'attached'});
    const nativeLinks=()=>page.evaluate(()=>{
      const c=pro.engine('clone').canvas,d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let n=0;for(let i=0;i<d.length;i+=4)if(d[i+1]>80&&d[i+1]>d[i]*1.03&&d[i+1]>d[i+2]*1.1)n++;return n;
    }),solidLinks=await nativeLinks();
    assert.ok(solidLinks>50);
    for(const [style,code] of [['dashed',1],['dotted',2],['dashdot',3],['long',4]]){
      await page.evaluate(style=>{pro.setProperty('links','style',style);pro.draw();},style);
      const styled=await page.evaluate(async()=>{
        const snapshot=await pro.engine('clone').w.__agScene.captureNative(),
          {createTraceScene}=await import('./pathtrace.js?v=trace-links-v1'),
          model=await createTraceScene([snapshot],pro.getProject().settings,960,540);
        try{return {style:snapshot.u[1263],links:model.links,triangles:model.triangles};}finally{model.dispose();}
      });
      assert.equal(styled.style,code);assert.equal(styled.links,1);
      assert.ok(styled.triangles>linkGeometry.triangles,`${style} creates actual 3D dashes or dots`);
      const count=await nativeLinks();
      assert.ok(count>0&&count<solidLinks*.95,`${style} has visible gaps in the native viewport (${count}/${solidLinks})`);
    }
    await page.evaluate(()=>{pro.setProperty('links','style','dotted');pro.draw();});
    await page.evaluate(()=>pro.pathTraceStill());await ready();
    const greenLinks=()=>page.evaluate(()=>{
      const c=document.querySelector('#pathTraceDialog canvas'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      let green=0;for(let i=0;i<d.length;i+=4)if(d[i+1]>80&&d[i+1]>d[i]*1.03&&d[i+1]>d[i+2]*1.1)green++;return green;
    });
    assert.ok(await greenLinks()>50,'Links appear in the initial traced image without captured Trails');
    const linkBox=await dialog.locator('canvas').boundingBox(),lx=linkBox.x+linkBox.width/2,ly=linkBox.y+linkBox.height/2;
    await page.mouse.move(lx,ly);await page.mouse.down();await page.mouse.move(lx+80,ly+35,{steps:5});
    await page.waitForFunction(()=>document.getElementById('pathTraceStatus')?.textContent==='Camera preview');
    const previewLinks=await greenLinks();
    if(process.env.AUDIOGRAPH_TRACE_SCREENSHOT)await dialog.screenshot({path:process.env.AUDIOGRAPH_TRACE_SCREENSHOT.replace('.png','-links-preview.png')});
    assert.ok(previewLinks>50,`Links stay visible while the camera moves (${previewLinks} green pixels)`);
    await page.mouse.up();await ready();
    assert.ok(await greenLinks()>50,'Links survive the retrace after camera release');
    assert.ok((await png()).length>2000,'Moved-camera links are included in PNG output');
    await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
    await page.evaluate(p=>pro.importProject(p),beforeCloner);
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
    const cloud={format:'audiograph-pro',version:10,settings:{camera:{turn:20,tilt:12,zoom:70},ground:{enabled:false}},layers:[
      {id:'P',name:'Particle still',visible:true,opacity:1,blend:'source-over',nodes:[
        {id:'source',type:'waveform3d',x:0,y:0,props:{mode:'cube',render:'normal'}},
        {id:'drive',type:'value',x:0,y:200,props:{value:1}},
        {id:'particles',type:'gpuParticles',x:200,y:0,props:{mode:'simparticles',space:'3d',sim:{q:'low'},opts:{pSpAmount:10,pSpSize:20,pSpSpeed:0,pSpTurb:0,pSpTrail:0}}},
        {id:'particlePalette',type:'palette',x:300,y:0,props:{mode:'toneramp',stops:[{c:'#1046b5'},{c:'#1084b5'}]}},
        {id:'bloom',type:'bloom',x:400,y:0,props:{bloom:60}},
        {id:'outP',type:'output',x:600,y:0,props:{}}],edges:[
          {from:'source',out:'object',to:'particles',input:'emit'},{from:'drive',out:'value',to:'particles',input:'drive'},
          {from:'particles',out:'shape',to:'particlePalette',input:'shape'},
          {from:'particlePalette',out:'shape',to:'bloom',input:'image'},{from:'bloom',out:'image',to:'outP',input:'image'}]}]};
    await page.evaluate(p=>{pro.importProject(p);pro.pause(false);},cloud);
    await page.waitForFunction(()=>Object.values(pro.engine('particles')?.w?.agSim.stats().layers||{}).some(s=>s.emitted>500),null,{timeout:45000});
    await page.waitForTimeout(500);
    await page.evaluate(()=>pro.pause(true));
    const particleState=()=>page.evaluate(async()=>{
      const p=await pro.engine('particles').w.agSim.captureParticles();
      return {count:p.radii.length,positions:[...p.positions.slice(0,30)]};
    });
    const frozenParticles=await particleState(),particleProject=await page.evaluate(()=>pro.getProject());
    await page.evaluate(()=>pro.pathTraceStill());await ready();
    await dialog.locator('button[data-value="16"]').click();await settled();
    assert.match(await status.textContent(),new RegExp(`\\| ${(frozenParticles.count*8).toLocaleString()} triangles \\| ${frozenParticles.count.toLocaleString()} particles$`),
      'Every live particle head is traced once; the hidden emitter mesh is not rendered');
    const cloudPixels=await canvas.evaluate(c=>{
      const p=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let bright=0,blue=0;
      for(let i=0;i<p.length;i+=4){
        if(Math.max(p[i],p[i+1],p[i+2])>30)bright++;
        if(p[i+2]>p[i]*1.3&&p[i+2]>40)blue++;
      }
      return {bright,blue};
    });
    console.log('Traced particle receipt',{count:frozenParticles.count,...cloudPixels});
    if(process.env.AUDIOGRAPH_TRACE_SCREENSHOT)await dialog.screenshot({path:process.env.AUDIOGRAPH_TRACE_SCREENSHOT.replace('.png','-particles.png')});
    assert.ok(cloudPixels.bright>500&&cloudPixels.blue>500,'3D particle geometry preserves its palette and connected bloom');
    assert.ok((await png()).length>10000,'Particle stills export as PNG');
    await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
    assert.deepEqual(await particleState(),frozenParticles,'Rendering does not advance or rewrite the particle simulation');
    assert.deepEqual(await page.evaluate(()=>pro.getProject()),particleProject,'Particle rendering leaves the saved project unchanged');
    const trailCloud=structuredClone(cloud);
    Object.assign(trailCloud.layers[0].nodes.find(n=>n.id==='particles').props.opts,{pSpAmount:2,pSpSpeed:100,pSpTrail:200,pSpSize:10});
    await page.evaluate(p=>{pro.importProject(p);pro.pause(false);},trailCloud);
    await page.waitForFunction(()=>Object.values(pro.engine('particles')?.w?.agSim.stats().layers||{}).some(s=>s.emitted>150),null,{timeout:45000});
    await page.waitForTimeout(750);await page.evaluate(()=>pro.pause(true));
    const trailState=()=>page.evaluate(async()=>{
      const p=await pro.engine('particles').w.agSim.captureParticles();
      return {heads:p.radii.length,trails:p.trails.length/10,positions:[...p.positions.slice(0,30)],tail:[...p.trails.slice(0,20)],
        moving:p.velocities.some(v=>Math.abs(v)>.01),valid:p.trails.every(Number.isFinite)};
    });
    const frozenTrails=await trailState(),trailProject=await page.evaluate(()=>pro.getProject());
    assert.ok(frozenTrails.trails>100&&frozenTrails.moving&&frozenTrails.valid,'Native history exports non-degenerate finite 3D trails and actual particle velocity');
    await page.evaluate(()=>pro.pathTraceStill());await ready();await dialog.locator('button[data-value="16"]').click();await settled();
    assert.match(await status.textContent(),new RegExp(`\\| ${(frozenTrails.heads*8+frozenTrails.trails*24).toLocaleString()} triangles`),
      'Every live trail segment contributes actual traceable geometry');
    assert.match(await status.textContent(),new RegExp(`\\| ${frozenTrails.trails.toLocaleString()} trail segments$`));
    const trailView=await thumb();
    await dialog.getByLabel('Motion blur',{exact:true}).evaluate(el=>{el.value=100;el.dispatchEvent(new Event('input',{bubbles:true}));});
    assert.equal(await dialog.getByLabel('Motion blur value',{exact:true}).inputValue(),'100');
    assert.ok(difference(trailView,await thumb())>.05,'The slider visibly blurs actual moving particles before connected bloom');
    assert.ok((await png()).length>10000,'Blurred particle trails save as PNG');
    await dialog.getByLabel('Motion blur value',{exact:true}).fill('0');await dialog.getByLabel('Motion blur value',{exact:true}).press('Tab');
    assert.ok(difference(trailView,await thumb())<.05,'Zero motion blur restores the exact sharp trace without resampling');
    await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
    assert.deepEqual(await trailState(),frozenTrails,'Trail export and motion blur never advance the live simulation');
    assert.deepEqual(await page.evaluate(()=>pro.getProject()),trailProject,'Still-only blur does not edit the project');
    console.log('Traced trail receipt',{heads:frozenTrails.heads,trails:frozenTrails.trails});
    const spinning=structuredClone(scene);
    spinning.settings.ground.enabled=false;
    spinning.layers[0].nodes[0]={id:'mesh',type:'cloner',x:0,y:0,props:{countX:3,countY:1,countZ:1,cloneSpin:100}};
    spinning.layers[0].nodes.push({id:'motionLinks',type:'links',x:150,y:0,props:{links:2,distance:400,width:4}});
    spinning.layers[0].edges=[{from:'mesh',out:'shape',to:'motionLinks',input:'shape'},{from:'motionLinks',out:'shape',to:'out',input:'image'}];
    await page.evaluate(p=>{pro.importProject(p);pro.pause(false);},spinning);
    await page.waitForFunction(()=>pro.engine('mesh')?.w?.__agScene.valid,null,{timeout:45000});
    await page.waitForTimeout(600);await page.evaluate(()=>pro.pause(true));
    const objectMotion=()=>page.evaluate(async()=>{
      const {createTraceScene}=await import('./pathtrace.js?v=trace-materials-motion-v1'),
        snapshot=await pro.engine('mesh').w.__agScene.captureNative(),
        model=await createTraceScene([snapshot],pro.getProject().settings,128,72);
      try{
        let delta=0;
        for(const [mesh,points] of model.motionMeshes){
          const previous=points(),p=mesh.geometry.getAttribute('position'),m=mesh.matrixWorld.elements;
          for(let i=0;i<p.count;i++)for(let k=0;k<3;k++){
            const world=m[k]*p.getX(i)+m[4+k]*p.getY(i)+m[8+k]*p.getZ(i)+m[12+k];
            delta=Math.max(delta,Math.abs(world-previous[i*3+k]));
          }
        }
        return {delta,links:model.links,motionTargets:model.motionMeshes.size,objects:model.objects,
          previous:[...snapshot.previous.instances.slice(0,12)],duration:snapshot.motionDuration};
      }finally{model.dispose();}
    });
    const movingObject=await objectMotion();
    assert.ok(movingObject.delta>.001,'Native instance rotation exports nonzero world-space motion, not only particle movement');
    assert.ok(movingObject.links>0&&movingObject.motionTargets>movingObject.objects,'Connected 3D links are included in motion reconstruction');
    await page.waitForTimeout(500);
    assert.deepEqual(await objectMotion(),movingObject,'Repeated paused renders retain the last real motion instead of overwriting it with zero velocity');
    const opticalReceipts=await page.evaluate(async()=>{
      const {openPathTraceStill}=await import('./pathtrace.js?v=trace-materials-motion-v1'),
        base=structuredClone(pro.getProject().settings);
      base.camera={...base.camera,turn:0,tilt:20,zoom:100,dof:0};base.background='#000000';base.environment=null;
      const difference=(a,b)=>a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/a.length;
      const render=async(settings,velocities,check,snapshot)=>{
        const controller=new AbortController();let session,resolve,reject;
        const complete=new Promise((a,b)=>{resolve=a;reject=b;});
        try{
          session=await openPathTraceStill({snapshots:[snapshot??{kind:'particles',positions:new Float32Array(settings.tracePreviousCamera?[.5,.1,.4]:[0,0,0]),
            radii:new Float32Array([.12]),colors:new Float32Array([5,.1,.1]),velocities}],settings,width:128,height:72,
            signal:controller.signal,onReady:()=>{},onStatus:(text,error)=>{if(error)reject(Error(text));else if(text.startsWith('16 / 16'))resolve();}});
          session.samples(16);await complete;
          const pixels=()=>[...session.canvas.getContext('2d').getImageData(0,0,128,72).data],original=pixels();
          return await check(session,pixels,original);
        }finally{controller.abort();await session?.dispose();}
      },ground={...base.ground,enabled:true,visible:true,height:-.25,size:3,color:'#909090',reflection:0,metallic:0,fade:0},
        receipt={};
      const sample=ground=>render({...base,ground},undefined,async(s,p,o)=>o),
        matte=await sample(ground);
      receipt.reflection=difference(matte,await sample({...ground,reflection:100}));
      receipt.metallic=difference(matte,await sample({...ground,metallic:100}));
      receipt.squareFade=difference(matte,await sample({...ground,fade:100}));
      const circle=await sample({...ground,shape:'circle'});
      receipt.circleFade=difference(circle,await sample({...ground,shape:'circle',fade:100}));
      for(const [name,settings,velocity] of [
        ['moving',{...base,ground:{...ground,enabled:false}},new Float32Array([8,0,0])],
        ['stationary',{...base,ground:{...ground,enabled:false}},new Float32Array(3)],
        ['camera',{...base,ground:{...ground,enabled:false},tracePreviousCamera:{...base.camera,turn:-30}},new Float32Array(3)],
        ['transparent',{...base,ground:{...ground,enabled:false},traceTransparent:true},new Float32Array([8,0,0])]
      ])receipt[name]=await render(settings,velocity,async(session,pixels,original)=>{
        session.blur(100);const blurred=pixels(),delta=difference(original,blurred),blob=await session.save(),
          bitmap=await createImageBitmap(blob),canvas=document.createElement('canvas');canvas.width=128;canvas.height=72;
        canvas.getContext('2d').drawImage(bitmap,0,0);bitmap.close();
        const pngDelta=difference(blurred,[...canvas.getContext('2d').getImageData(0,0,128,72).data]);
        session.blur(0);return {delta,pngDelta,restored:difference(original,pixels())};
      });
      const y=Math.sin(base.camera.tilt*Math.PI/180)*.3,z=Math.cos(base.camera.tilt*Math.PI/180)*.3;
      receipt.trailOnly=await render({...base,ground:{...ground,enabled:false}},undefined,async(session,pixels,original)=>{
        let blue=0;for(let i=0;i<original.length;i+=4)if(original[i+2]>40&&original[i+2]>original[i]*1.5)blue++;
        return blue;
      },{kind:'particles',positions:new Float32Array(0),radii:new Float32Array(0),colors:new Float32Array(0),
        trails:new Float32Array([0,-y,-z,0,y,z,.08,0,.5,5])});
      return receipt;
    });
    console.log('Ground and motion pixel receipts',opticalReceipts);
    for(const key of ['reflection','metallic','squareFade','circleFade'])assert.ok(opticalReceipts[key]>1,`${key} changes actual traced pixels`);
    assert.ok(opticalReceipts.moving.delta>.2&&opticalReceipts.camera.delta>.2,'Motion follows captured particle and camera movement');
    assert.ok(opticalReceipts.stationary.delta<.05,'Stationary geometry stays sharp instead of receiving an arbitrary directional blur');
    assert.ok(opticalReceipts.trailOnly>20,'Trail geometry renders actual coloured pixels even without a particle head, viewed along its axis');
    assert.ok(opticalReceipts.transparent.delta>.2,'Motion blur also preserves transparent traced compositions');
    for(const key of ['moving','stationary','camera','transparent']){
      assert.ok(opticalReceipts[key].pngDelta<=(key==='transparent'?1/255:0),
        'PNG pixels match the blurred preview, allowing transparent-canvas round-trip rounding');
      assert.equal(opticalReceipts[key].restored,0,'Zero blur recovers the original trace exactly');
    }
    const largeScene=await page.evaluate(async()=>{
      const {openPathTraceStill}=await import('./pathtrace.js?v=trace-history-v1'),count=62501,
        positions=new Float32Array(count*3),radii=new Float32Array(count).fill(.006),colors=new Float32Array(count*3).fill(1);
      for(let i=0;i<count;i++){
        positions[i*3]=(i%40-19.5)*.03;
        positions[i*3+1]=(Math.floor(i/40)%40-19.5)*.03;
        positions[i*3+2]=(Math.floor(i/1600)-19.5)*.03;
      }
      const settings=pro.getProject().settings,controller=new AbortController();settings.camera.dof=0;settings.background='#000000';
      let session,status;
      let onReady,onError;
      const ready=new Promise((resolve,reject)=>{onReady=resolve;onError=reject;});
      try{
        session=await openPathTraceStill({snapshots:[{kind:'particles',positions,radii,colors}],settings,width:64,height:64,
          signal:controller.signal,onReady,onStatus:(message,error)=>{status=message;if(error)onError(Error(message));}});
        await ready;
        const pixels=session.canvas.getContext('2d').getImageData(0,0,64,64).data;
        let bright=0;for(let i=0;i<pixels.length;i+=4)if(Math.max(pixels[i],pixels[i+1],pixels[i+2])>30)bright++;
        return {status,bright,pngBytes:(await session.save()).size};
      }finally{controller.abort();await session?.dispose();}
    });
    assert.match(largeScene.status,/\| 500,008 triangles \| 62,501 particles$/,'Scenes above the former triangle cap produce traced samples');
    assert.ok(largeScene.pngBytes>100,'Scenes above the former cap export an actual PNG');
    assert.ok(largeScene.bright>10,'The large traced scene contains visible particle geometry');
    console.log('Large-scene receipt',largeScene);
    assert.deepEqual(await page.evaluate(()=>pro.stats().errors),[]);assert.deepEqual(errors,[]);
    assert.deepEqual(consoleErrors,[],'Both traced and real-time renderers compile without console errors');
    const external=requests.slice(requestStart).filter(url=>!url.startsWith(new URL(pageUrl).origin+'/')&&!url.startsWith('blob:')&&!url.startsWith('data:'));
    assert.deepEqual(external,[],'Tracing makes no external network requests');
    console.log('PASS: camera-aware post history in preview, trace and PNG, reset and optics, direct focus, real-time camera, particles, DoF, PBR, cancellation, playback');
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright');
const gltfFile=require('./gltf-fixture.cjs');
const root=path.resolve(__dirname,'..');
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost'),file=path.resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
  if(!file.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}
  if(!fs.existsSync(file)){res.writeHead(404);res.end();return;}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'application/octet-stream');
  res.end(fs.readFileSync(file));
});
// Legacy particle checks isolate their own colliders from the shared Scene ground; the floor checks below enable it explicitly.
const scene=(space='auto',shape='sphere')=>({format:'audiograph-pro',version:10,settings:{ground:{enabled:false,visible:false,height:-1.2,size:20}},layers:[{id:'L',name:'3D particles',visible:true,opacity:1,blend:'source-over',
  nodes:[{id:'o',type:'waveform3d',x:0,y:180,props:{mode:shape,render:'normal',stretchZ:180}},
    {id:'d',type:'value',x:0,y:0,props:{value:1}},
    {id:'w',type:'waveform2d',x:0,y:360,props:{mode:'linear'}},
    {id:'e',type:'gpuParticles',x:220,y:0,props:{mode:'simparticles',space,particleDepth:4}},
    {id:'c',type:'camera3d',x:440,y:0,props:{orbit:0,tilt:0,dof:0}},
    {id:'out',type:'output',x:660,y:0,props:{}}],
  edges:[{from:'d',out:'value',to:'e',input:'drive'},{from:'o',out:'object',to:'e',input:'emit'},
    {from:'e',out:'shape',to:'c',input:'shape'},{from:'c',out:'shape',to:'out',input:'image'}]}]});
(async()=>{
  let browser;
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      args:['--ignore-gpu-blocklist','--enable-gpu-rasterization']});
    const page=await browser.newPage({viewport:{width:1400,height:900}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto((process.env.AUDIOGRAPH_PRO_URL||`http://127.0.0.1:${server.address().port}/pro/`)+'?demo');
    await page.waitForFunction(()=>window.pro);
    await page.evaluate(()=>pro.dissolve(false));
    const load=async p=>{
      await page.evaluate(p=>pro.importProject(p),p);
      try{await page.waitForFunction(()=>Object.values(pro.engine('e')?.w?.agSim.stats().layers||{}).some(s=>s.emitted>100),null,{timeout:45000});}
      catch(error){console.error(await page.evaluate(()=>pro.stats()));throw error;}
      await page.waitForTimeout(400);
      const stats=await page.evaluate(()=>pro.stats());
      assert.deepEqual(stats.errors,[],JSON.stringify(stats));
      assert.deepEqual(await page.evaluate(()=>pro.engine('e').w.agSim.stats().errors),[]);
    };
    const state=()=>page.evaluate(()=>pro.engine('e').w.agSim.particleState());
    const active=data=>Array.from({length:data.length/16},(_,i)=>data.slice(i*16,i*16+16)).filter(p=>p[8]>0);
    const inspectorScene=scene('3d');inspectorScene.layers[0].nodes.find(n=>n.id==='e').props.mode='simfluid';
    await page.evaluate(p=>{pro.importProject(p);pro.select('e');},inspectorScene);
    const inspector=page.locator('#properties');
    await inspector.getByRole('combobox',{name:'Simulation'}).selectOption('simparticles');
    const emission=inspector.locator('[data-group="Emission"]'),look=inspector.locator('[data-group="Look"]');
    for(const key of ['opt:pSpSpeed','opt:pEmitScale','particleDepth','particleSpread','particleResponse','particleSurfaceFlow'])await emission.locator(`[data-property="${key}"]`).first().waitFor({state:'attached'});
    assert.equal(await emission.locator('input[data-property="opt:pEmitScale"]').inputValue(),'100','Wired emitter size defaults to a source match');
    await look.locator('[data-property="opt:pSpTrail"]').first().waitFor({state:'attached'});
    assert.equal(await page.evaluate(()=>pro.engine('e').w.document.getElementById('pSpTrail').max),'10000');
    assert.equal(await page.evaluate(()=>pro.engine('e').w.document.getElementById('pSpLife').max),'600');
    await emission.getByRole('button',{name:'Ultra',exact:true,includeHidden:true}).waitFor({state:'attached'});
    const floorSection=inspector.locator('[data-group="Floor"]');
    assert.equal(await floorSection.count(),0,'The floor is a Scene setting, not a per-emitter control');
    assert.equal(await inspector.locator('[data-property="particleFloor"],[data-property="particleFloorSize"]').count(),0);
    assert.equal(await inspector.locator('[data-group="Quality"]').count(),0,'Quality is part of Look');
    assert.equal(await inspector.locator('[data-property="particleInitialSpeed"],[data-property="particleTrails"]').count(),0);
    const dimensions=inspector.getByRole('group',{name:'Dimensions'});
    assert.equal(await dimensions.locator('button').count(),2,'Particles offer an explicit 2D/3D choice');
    const waitDimension=dimension=>page.waitForFunction(d=>Object.values(pro.engine('e')?.w?.agSim.stats().layers||{}).some(s=>s.dimensions===d&&s.emitted>100),dimension,{timeout:30000});
    await dimensions.getByRole('button',{name:'2D',exact:true}).click();
    await waitDimension(2);
    await page.evaluate(()=>pro.setProperty('e','opts',{pSpTrail:10000,pSpLife:600}));
    await page.waitForFunction(()=>pro.engine('e').w.getLayoutParams().pSpTrail===10000&&pro.engine('e').w.getLayoutParams().pSpLife===600);
    await page.waitForFunction(()=>pro.pixels()>.001,null,{timeout:30000});
    assert.equal(await inspector.locator('[data-property="moveX"],[data-property="uniformScale"],[data-property="sceneCameraOpen"]').count(),0,'2D exposes the original view controls, not world transforms');
    assert.equal(await inspector.locator('[data-group="Sound"]').count(),1,'Sound remains in the particle inspector');
    assert.equal(await page.evaluate(()=>pro.engine('e').w.__agParticles3d),null,'2D does not flatten the 3D backend');
    assert.equal((await state()).length%12,0,'2D keeps the original 48-byte particle layout');
    assert.match(await page.evaluate(async()=>{
      try{await pro.engine('e').w.agSim.captureParticles();return '';}catch(error){return error.message;}
    }),/available.*3D particle simulation/,'Snapshots reject flat simulations clearly');
    const flatSaved=await page.evaluate(()=>pro.getProject());
    assert.equal(flatSaved.layers[0].nodes.find(n=>n.id==='e').props.space,'2d');
    assert.equal(flatSaved.layers[0].nodes.find(n=>n.id==='e').props.opts.pSpTrail,10000);
    assert.equal(flatSaved.layers[0].nodes.find(n=>n.id==='e').props.opts.pSpLife,600);
    await dimensions.getByRole('button',{name:'3D',exact:true}).click();
    await waitDimension(3);
    await page.evaluate(()=>pro.undo());
    await waitDimension(2);
    await page.evaluate(()=>pro.redo());
    await waitDimension(3);
    await page.evaluate(p=>pro.importProject(p),flatSaved);
    await waitDimension(2);
    await page.evaluate(()=>pro.setProperty('e','space','3d'));
    await waitDimension(3);
    assert.equal(await inspector.getByText('Aurora ribbons',{exact:true}).count(),0);
    assert.equal(await inspector.getByRole('combobox',{name:'Simulation'}).locator('option[value="simsand"]').count(),0);
    const legacy=scene('3d');Object.assign(legacy.layers[0].nodes.find(n=>n.id==='e').props,{particleInitialSpeed:50,particleTrails:false,opts:{pSpSpeed:70,pSpTrail:60}});
    assert.deepEqual(await page.evaluate(p=>pro.validate(p).layers[0].nodes.find(n=>n.id==='e').props.opts,legacy),{pSpSpeed:35,pSpTrail:0});
    legacy.layers[0].nodes.find(n=>n.id==='e').props.opts.pEmitScale=65;
    assert.equal(await page.evaluate(p=>pro.validate(p).layers[0].nodes.find(n=>n.id==='e').props.opts.pEmitScale,legacy),100);
    const volumeScene=scene();volumeScene.layers[0].edges.splice(1,1);
    await load(volumeScene);
    assert.ok(active(await state()).some(p=>Math.abs(p[2])>.1),'Unwired procedural emitters spawn in 3D');
    const posedSource=scene();
    Object.assign(posedSource.layers[0].nodes.find(n=>n.id==='e').props,{moveX:5,rotZ:90,scaleX:150,particleSurfaceFlow:true});
    await page.evaluate(()=>pro.engine('e').w.agSim.reset());
    await load(posedSource);
    assert.ok(active(await state()).every(p=>p[0]>3&&p[0]<7),'Transformed births and surface attachments stay at the moved emitter while simulation runs');
    const gravityScene=scene();
    gravityScene.settings.gravity=1.6;
    gravityScene.layers[0].edges=gravityScene.layers[0].edges.filter(e=>e.input!=='emit');
    Object.assign(gravityScene.layers[0].nodes.find(n=>n.id==='e').props,{
      opts:{pSpSpeed:0,pSpTurb:0,pSpSwirl:0,pSpDrag:0,pSpGravity:0,pSimSens:100,pSimReact:0}
    });
    await page.evaluate(()=>pro.engine('e').w.agSim.reset());
    await load(gravityScene);
    assert.ok(active(await state()).every(p=>Math.abs(p[5])<.0001),'Legacy Scene gravity does not affect particles without a Gravity node');
    gravityScene.layers[0].nodes.push({id:'gravityForce',type:'gravity',x:330,y:0,props:{gravity:100}});
    gravityScene.layers[0].edges.find(e=>e.from==='e'&&e.to==='c').from='gravityForce';
    gravityScene.layers[0].edges.push({from:'e',out:'shape',to:'gravityForce',input:'shape'});
    await page.evaluate(()=>pro.engine('e').w.agSim.reset());
    await load(gravityScene);
    assert.ok(active(await state()).some(p=>p[5]<-.05),'A connected Gravity node pulls particles downward');
    gravityScene.layers[0].nodes.find(n=>n.id==='gravityForce').props.gravity=-100;
    await page.evaluate(()=>pro.engine('e').w.agSim.reset());
    await load(gravityScene);
    assert.ok(active(await state()).some(p=>p[5]>.05),'Negative node Gravity pulls particles upward');
    await load(scene());
    let parts=active(await state());
    assert.ok(parts.length>100,'Live 3D particles');
    assert.ok(parts.every(p=>p.every(Number.isFinite)),'Finite positions and velocities');
    assert.ok(Math.max(...parts.map(p=>p[2]))-Math.min(...parts.map(p=>p[2]))>.5,'Mesh emission spans real Z');
    assert.ok(parts.some(p=>Math.abs(p[6])>.001),'Particles have Z velocity');
    assert.equal(await page.evaluate(()=>Object.values(pro.engine('e').w.agSim.stats().layers)[0].dimensions),3);
    assert.equal(await page.evaluate(()=>Object.values(pro.engine('e').w.agSim.stats().layers)[0].sourcePoints),2048);
    assert.ok(await page.evaluate(()=>pro.pixels())>.02,'3D particles are rendered');
    const setTrails=value=>page.evaluate(v=>pro.setProperty('e','opts',{pSpTrail:v}),value);
    const trailSegments=count=>page.waitForFunction(n=>Object.values(pro.engine('e')?.w?.agSim.stats().layers||{})
      .some(s=>s.dimensions===3&&s.trailSegments===n),count);
    await setTrails(100);await trailSegments(4);
    await setTrails(1000);await trailSegments(8);
    await page.evaluate(()=>pro.setProperty('e','opts',{pSpTrail:10000,pSpLife:600}));
    await trailSegments(8);
    await page.waitForFunction(()=>pro.engine('e').w.getLayoutParams().pSpTrail===10000&&pro.engine('e').w.getLayoutParams().pSpLife===600);
    assert.ok(active(await state()).some(p=>p[8]>8),'Expanded lifetime reaches live GPU births rather than the old eight-second limit');
    assert.ok(await page.evaluate(()=>pro.pixels())>.02,'Maximum trails render in 3D');
    await setTrails(0);await trailSegments(0);
    if(process.env.AUDIOGRAPH_PARTICLES3D_SCREENSHOT)await page.locator('#preview').screenshot({path:process.env.AUDIOGRAPH_PARTICLES3D_SCREENSHOT});
    assert.equal(await page.evaluate(()=>pro.getProject().layers[0].nodes.some(n=>n.type==='camera3d')),false,'Legacy camera nodes migrate into the scene camera');
    await page.evaluate(()=>pro.select(null));
    await page.getByRole('button',{name:'Scene settings'}).click();
    await inspector.locator('[data-property="sceneCamera:turn"]').first().waitFor({state:'attached'});
    const sceneSettings=async()=>{
      if(!await inspector.locator('.scene-inspector').count())await page.getByRole('button',{name:'Scene settings'}).click();
      await inspector.locator('.scene-inspector').waitFor();
    };
    // A camera move changes projection, not the simulation positions.
    await page.evaluate(()=>{pro.pause(true);pro.engine('e').w.agSim.expMode(true);});
    await page.waitForTimeout(100);
    await page.evaluate(()=>{
      const w=pro.engine('e').w,bind=w.__agP3.bind;
      w.__agP3.bind=function(dev,P,st,compute){
        const group=bind.call(this,dev,P,st,compute);
        window.particleCaptureFixture={dev,P,st,bind};w.__agP3.bind=bind;return group;
      };
      pro.setSceneCamera({turn:1});
    });
    await page.waitForFunction(()=>window.particleCaptureFixture);
    const snapshotChecks=await page.evaluate(async()=>{
      const {dev,P,st,bind}=window.particleCaptureFixture,w=pro.engine('e').w,api=w.agSim,
        savedUniforms=st.U.slice(),backup=dev.createBuffer({size:st.pbuf.size,usage:w.GPUBufferUsage.COPY_DST|w.GPUBufferUsage.COPY_SRC}),
        copy=(a,b)=>{const enc=dev.createCommandEncoder();enc.copyBufferToBuffer(a,0,b,0,a.size);dev.queue.submit([enc.finish()]);};
      copy(st.pbuf,backup);
      const uniform=savedUniforms.slice(),set=(key,value)=>uniform[64+w.AG_SIM_UF.indexOf(key)]=value,
        data=new Float32Array(st.pbuf.size/4),stride=st.pbuf.size/st.pn/4,n=5001;
      if(st.pn<n+3)throw Error('Snapshot fixture requires more than 5004 particle slots');
      Object.entries({x1:0,x2:0,x3:1,x4:1,asp:1,oh:1000,psize:4,pglow:3,bass:.5,bpun:.6,response:.7,colorBy:0,emitColor:1}).forEach(([k,v])=>set(k,v));
      for(let i=0;i<n;i++){
        const o=i*stride;
        data.set([i*.0001,.02,.1,0,.4,0,0,0,i===0?.97:i===1?.25:.75,1,.5,i===1?.75:.25,2,.5,.25,i===0?1:0],o);
      }
      data.set([0,0,6,0,0,0,0,0,.75,1,.5,.5],n*stride); // Behind the camera.
      data.set([0,0,0,0,0,0,0,0,1,1,.5,.5],(n+1)*stride); // Zero birth fade.
      data.set([0,0,0,0,0,0,0,0,0,1,.5,.5],(n+2)*stride); // Dead.
      const palette=new Uint8Array(1024);
      for(let i=0;i<256;i++)palette.set([i,255-i,64,255],i*4);
      const controls=new Float32Array(40);controls.set([5,1000,0,1/60],4);
      const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);},
        close=(a,b,tolerance=.00002)=>Math.abs(a-b)<tolerance;
      let successDestroyed=0,failureDestroyed=0;
      const create=dev.createBuffer;
      try{
        const extra=st.extra3;let unavailable=false;
        try{
          st.extra3=null;
          try{await api.captureParticles();}catch(error){unavailable=/available.*3D particle simulation/.test(error.message);}
        }finally{st.extra3=extra;}
        dev.queue.writeBuffer(st.pbuf,0,data);dev.queue.writeBuffer(st.ub,0,uniform);
        dev.queue.writeBuffer(st.extra3.buffer,0,controls);
        dev.queue.writeTexture({texture:st.rampTex},palette,{bytesPerRow:1024},[256,1]);
        const original=await api.particleState(true);
        dev.createBuffer=function(desc){
          const b=create.call(this,desc),destroy=b.destroy;
          b.destroy=function(){successDestroyed++;return destroy.call(this);};return b;
        };
        const pending=api.captureParticles();
        dev.createBuffer=create;
        // Writes after capture submission cannot alter the frozen result.
        dev.queue.writeBuffer(st.pbuf,0,new Float32Array(data.length));
        const captured=await pending;
        const frozen=captured.positions[0]===data[0]&&captured.radii.length===n;
        const empty=await api.captureParticles();
        dev.queue.writeBuffer(st.pbuf,0,data);
        const captures=[captured];
        set('emitColor',0);
        for(const colorBy of [0,1,2]){
          set('colorBy',colorBy);dev.queue.writeBuffer(st.ub,0,uniform);
          captures.push(await api.captureParticles());
        }
        const expected=(i,colorBy,source)=>{
          const o=i*stride,age=1-data[o+8],fade=smooth(0,.06,age)*(1-smooth(.55,1,age)),z=5-data[o+2],
            radius=Math.max(.2,4*(.55+.65*fade)*(.7+.6*data[o+10])*5/z)*2*z/(1000/Math.tan(.4)),
            t=colorBy===1?age:colorBy===2?.4*.45:data[o+11],sample=Math.max(0,Math.min(255,t*256-.5)),
            rgb=source?[2,.5,.25]:[sample/255,1-sample/255,64/255],
            gain=3*fade*(.45+.55*.4)*(1+.9*.5*.6*.7);
          return {radius,color:rgb.map(c=>c*gain)};
        };
        const appearance=captures.every((s,k)=>[0,1,n-1].every(i=>{
          const e=expected(i,k===0?0:k-1,k===0&&i===0);
          // Filtered unorm palette samples may use reduced interpolation precision.
          return close(s.radii[i],e.radius)&&e.color.every((c,j)=>close(s.colors[i*3+j],c,.0003));
        }));
        const positions=captured.positions.every((v,i)=>v===data[Math.floor(i/3)*stride+i%3]);
        const unchanged=JSON.stringify(await api.particleState(true))===JSON.stringify(original);
        controls[5]=0;dev.queue.writeBuffer(st.extra3.buffer,0,controls);
        const sharp=await api.captureParticles();
        const noDof=sharp.radii.every((v,i)=>v===captures[3].radii[i])&&sharp.colors.every((v,i)=>v===captures[3].colors[i]);
        dev.createBuffer=function(desc){
          const b=create.call(this,desc),destroy=b.destroy;
          b.destroy=function(){failureDestroyed++;return destroy.call(this);};
          if(desc.usage&w.GPUBufferUsage.MAP_READ)b.mapAsync=async()=>{throw Error('Injected readback failure');};
          return b;
        };
        let failed=false;
        try{await api.captureParticles();}catch(error){failed=error.message==='Injected readback failure';}
        dev.createBuffer=create;
        const recovered=await api.captureParticles();
        const typed=captured.positions instanceof w.Float32Array&&captured.radii instanceof w.Float32Array&&captured.colors instanceof w.Float32Array;
        captured.positions[0]=99;
        return {kind:captured.kind,count:captured.radii.length,typed,positions,appearance,unchanged,frozen,noDof,
          unavailable,empty:empty.positions.length===0&&empty.radii.length===0&&empty.colors.length===0,
          independent:recovered.positions[0]===data[0],successDestroyed,failureDestroyed,failed};
      }finally{
        dev.createBuffer=create;copy(backup,st.pbuf);backup.destroy();dev.queue.writeBuffer(st.ub,0,savedUniforms);
        bind.call(w.__agP3,dev,P,st,false);st.ramp='';delete window.particleCaptureFixture;
      }
    });
    assert.deepEqual(snapshotChecks,{kind:'particles',count:5001,typed:true,positions:true,appearance:true,unchanged:true,
      frozen:true,noDof:true,unavailable:true,empty:true,independent:true,successDestroyed:2,failureDestroyed:2,failed:true},
    'Frozen heads match GPU positions, uncapped lifetimes, HDR palette/source colours, brightness and sharp world radii; both readback paths clean up');
    await page.evaluate(()=>pro.setSceneCamera({turn:0}));
    const before=await state();
    const pixels=()=>page.evaluate(()=>{const c=pro.engine('e').canvas,x=c.getContext('2d').getImageData(0,0,c.width,c.height).data;return Array.from(x);});
    const image1=await pixels();
    await page.evaluate(()=>pro.setSceneCamera({turn:75}));
    await page.waitForTimeout(300);
    const image2=await pixels(),after=await state();
    assert.ok(after.every((v,i)=>v===before[i]),'Orbit does not move or flatten particles');
    assert.ok(image1.some((v,i)=>v!==image2[i]),'3D camera changes projection: '+JSON.stringify(await page.evaluate(()=>{const e=pro.engine('e');return {cfg:{...e.w.__agParticles3d,source:undefined},stats:e.w.agSim.stats(),pixels:pro.pixels()};})));
    await page.evaluate(()=>pro.setSceneCamera({tilt:78}));
    await page.locator('#preview').scrollIntoViewIfNeeded();
    const preview=await page.locator('#preview').boundingBox();
    assert.ok(preview,'The preview is visible and can be dragged');
    const x=preview.x+preview.width/2,y=preview.y+preview.height*.25;
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x,y+105,{steps:4});
    await page.mouse.up();
    await page.waitForTimeout(150);
    const pitch=await page.evaluate(()=>pro.getProject().settings.camera.tilt);
    assert.equal(pitch,120,'Camera pitch can orbit over the pole');
    assert.ok((await pixels()).some((v,i)=>v!==image2[i]),'The camera projects the cloud from the other side of the pole');
    assert.deepEqual(await state(),before,'Orbiting over the pole preserves the world-space state');
    await page.evaluate(()=>{pro.select('e');pro.setSceneCamera({turn:25,tilt:18,zoom:55});});
    const transforms=inspector.locator('[data-group="Transforms"]');
    if(await transforms.evaluate(e=>e.classList.contains('closed')))await transforms.locator('.insp-fold-head').click();
    for(const row of [['moveX','moveY','moveZ'],['rotX','rotY','rotZ'],['scaleX','scaleY','scaleZ']]){
      const ys=await Promise.all(row.map(key=>transforms.locator(`input[data-property="${key}"]`).evaluate(e=>e.getBoundingClientRect().y)));
      assert.ok(Math.max(...ys)-Math.min(...ys)<1,'Particle XYZ transforms share aligned rows');
    }
    await transforms.locator('[data-property="gizmo"]').getByRole('button',{name:'Move',exact:true}).click();
    assert.equal(await page.locator('#mapOverlay [data-gizmo="move"]').count(),1,'3D particles expose the same interactive gizmo');
    const dragCamera=await page.evaluate(()=>pro.getProject().settings.camera);
    const moveGesture=await page.evaluate(()=>{
      const r=document.querySelector('#preview').getBoundingClientRect(),l=document.querySelector('#mapOverlay .gizmo line'),
        c=[+l.getAttribute('x1'),+l.getAttribute('y1')],p=[+l.getAttribute('x2'),+l.getAttribute('y2')],
        d=p.map((v,i)=>v-c[i]),length=Math.hypot(...d),screen=p=>[r.x+p[0]/960*r.width,r.y+p[1]/540*r.height];
      return [screen(p),screen(p.map((v,i)=>v+d[i]/length*35))];
    });
    await page.mouse.move(...moveGesture[0]);await page.mouse.down();await page.mouse.move(...moveGesture[1],{steps:5});await page.mouse.up();
    assert.notEqual(await page.evaluate(()=>pro.getProject().layers[0].nodes.find(n=>n.id==='e').props.moveX),0,'Dragging the particle gizmo moves the system');
    assert.deepEqual(await page.evaluate(()=>pro.getProject().settings.camera),dragCamera,'Particle gizmo gestures do not orbit the camera');
    await page.evaluate(()=>pro.undo());
    await transforms.locator('[data-property="gizmo"]').getByRole('button',{name:'Scale',exact:true}).click();
    const scaleCentre=await page.evaluate(()=>{
      const r=document.querySelector('#preview').getBoundingClientRect(),c=document.querySelector('#mapOverlay .gizmo circle');
      return [r.x+(+c.getAttribute('cx'))/960*r.width,r.y+(+c.getAttribute('cy'))/540*r.height];
    });
    await page.mouse.move(...scaleCentre);await page.mouse.down();await page.mouse.move(scaleCentre[0]+30,scaleCentre[1]-15,{steps:5});await page.mouse.up();
    const gizmoScaled=await page.evaluate(()=>pro.getProject().layers[0].nodes.find(n=>n.id==='e').props);
    assert.notEqual(gizmoScaled.uniformScale,100,'The central particle scale handle changes uniform world scale');
    assert.equal(gizmoScaled.scale,100,'The particle gizmo leaves legacy view zoom untouched');
    await page.evaluate(()=>pro.undo());
    const originalPose=await state();
    await page.evaluate(()=>pro.setProperty('e','moveX',2));
    const movedPose=await state();
    for(let i=0;i<originalPose.length;i+=16)if(originalPose[i+8]>0){
      assert.ok(Math.abs(movedPose[i]-originalPose[i]-2)<.00001,'Move updates live world-space particles while paused');
      assert.equal(movedPose[i+8],originalPose[i+8],'Moving particles does not advance their lifetimes');
    }
    await page.evaluate(()=>pro.setProperty('e','rotZ',90));
    const rotatedPose=await state();
    for(let i=0;i<originalPose.length;i+=16)if(originalPose[i+8]>0){
      assert.ok(Math.abs(rotatedPose[i]-(2-originalPose[i+1]))<.00002);
      assert.ok(Math.abs(rotatedPose[i+1]-originalPose[i])<.00002,'Rotation transforms positions about the particle-system pivot');
      assert.ok(Math.abs(rotatedPose[i+4]+originalPose[i+5])<.00002,'Rotation transforms particle velocities');
    }
    await page.evaluate(()=>pro.setProperty('e','scaleX',150));
    const scaledPose=await state();
    for(let i=0;i<originalPose.length;i+=16)if(originalPose[i+8]>0)
      assert.ok(Math.abs(scaledPose[i+1]-originalPose[i]*1.5)<.00003,'XYZ scale stretches the local particle-system axes');
    await page.evaluate(()=>pro.setProperty('e','uniformScale',150));
    const uniformPose=await state();
    for(let i=0;i<originalPose.length;i+=16)if(originalPose[i+8]>0)
      assert.ok(Math.abs(uniformPose[i+1]-originalPose[i]*2.25)<.00005,'Uniform scale composes with XYZ scale without changing legacy view zoom');
    await page.evaluate(()=>{pro.undo();pro.undo();pro.undo();pro.undo();});
    const restoredPose=await state();
    assert.ok(restoredPose.every((v,i)=>Math.abs(v-originalPose[i])<.00003),'Undo restores the cloud without resetting its simulation');
    await page.evaluate(()=>{pro.engine('e').w.agSim.expMode(false);pro.pause(false);});
    // Live rewiring to a flat waveform and back rebuilds the correct buffer stride.
    assert.ok(await page.evaluate(()=>pro.connect('w','shape','e','emit')));
    await page.waitForFunction(()=>Object.values(pro.engine('e').w.agSim.stats().layers).some(s=>s.dimensions===2&&s.emitted>100),null,{timeout:20000});
    await page.waitForFunction(()=>pro.emitPoints('e')?.length>0,null,{timeout:15000});
    assert.ok(await page.evaluate(()=>pro.emitPoints('e')?.length>0),'2D samples the rendered waveform');
    await page.evaluate(()=>pro.setProperty('e','space','3d'));
    await waitDimension(3);
    assert.ok(await page.evaluate(()=>pro.emitPoints('e')?.length>0),'Explicit 3D also samples flat sources');
    assert.deepEqual(await page.evaluate(()=>pro.engine('e').w.agSim.stats().errors),[]);
    await page.evaluate(()=>pro.setProperty('e','space','auto'));
    await waitDimension(2);
    await setTrails(1000);
    await page.waitForFunction(()=>pro.engine('e').w.getLayoutParams().pSpTrail===1000&&pro.pixels()>.02);
    await setTrails(55);
    await page.evaluate(()=>pro.select('e'));
    assert.equal(await floorSection.count(),0,'Flat emitters do not show a 3D floor');
    assert.ok(await page.evaluate(()=>pro.connect('o','object','e','emit')));
    await page.waitForFunction(()=>Object.values(pro.engine('e').w.agSim.stats().layers).some(s=>s.dimensions===3&&s.emitted>100),null,{timeout:20000});
    assert.ok(active(await state()).some(p=>Math.abs(p[2])>.1),'Switching back restores Z');
    for(const shape of ['cube','torus','cone','model']){
      await load(scene('3d',shape));
      assert.ok(active(await state()).some(p=>Math.abs(p[2])>.05),shape+' emits from its mesh');
    }
    const placement=scene('3d','cube');
    const model=placement.layers[0].nodes.find(n=>n.id==='o'),emitter=placement.layers[0].nodes.find(n=>n.id==='e');
    Object.assign(model.props,{size:72,stretchY:65,stretchZ:145,x:14,y:-8,turn:28,tilt:12,rotation:17});
    emitter.props.opts={pSpSpeed:0,pSpTrail:0};
    placement.layers[0].nodes.find(n=>n.id==='d').props.value=0;
    placement.layers[0].view={yaw:12,pit:9,px:.08,py:.04,zm:1.15};
    placement.layers[0].edges.splice(2,2,{from:'e',out:'shape',to:'out',input:'image'});
    placement.layers[0].edges.push({from:'d',out:'value',to:'o',input:'drive'});
    const normalized=await page.evaluate(p=>pro.validate(p),placement);
    normalized.settings.camera.zoom=55;
    normalized.layers[0].nodes.find(n=>n.id==='e').props.opts.pEmitScale=100;
    await page.evaluate(p=>{pro.importProject(p);pro.select('o');},normalized);
    const modelMenu=inspector.getByRole('combobox',{name:'3D Object'});
    assert.equal(await modelMenu.locator('..').locator('.prop-label').textContent(),'3D Object');
    assert.equal(await inspector.locator('[data-property="render"]').first().locator('..').locator('.prop-label').textContent(),'Rendering');
    await page.evaluate(()=>pro.select(null));
    const footprint=(id,depth=false)=>page.evaluate(([id,depth])=>{
      const e=pro.engine(id),c=depth?e.w.__agScene.depth:e.canvas,d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
      const box=[c.width,c.height,0,0];
      for(let i=0;i<d.length;i+=4)if(d[i+3]>15&&(depth||d[i]+d[i+1]+d[i+2]>36)){
        const x=i/4%c.width,y=Math.floor(i/4/c.width);
        box[0]=Math.min(box[0],x);box[1]=Math.min(box[1],y);box[2]=Math.max(box[2],x);box[3]=Math.max(box[3],y);
      }
      return box;
    },[id,depth]);
    const projectedSurface=()=>page.evaluate(()=>{
      const a=pro.engine('o').w.__agScene,c=a.camera,cy=Math.cos(c.yaw),sy=Math.sin(c.yaw),ct=Math.cos(c.tilt),st=Math.sin(c.tilt),f=c.f/Math.tan(.4);
      const {width,height}=a.placement(),box=[width,height,0,0];
      for(const [x,y,z] of a.surfaceMesh.verts){
        const qx=x*cy-z*sy,qz=x*sy+z*cy,d=c.distance-y*st-qz*ct;
        const u=(1+c.panX+qx*f/(c.aspect*d))*width/2,v=(1-c.panY-(y*ct-qz*st)*f/d)*height/2;
        box[0]=Math.min(box[0],u);box[1]=Math.min(box[1],v);box[2]=Math.max(box[2],u);box[3]=Math.max(box[3],v);
      }
      return box.map(Math.round);
    });
    let solid;
    for(const mode of ['normal','waveform','polygons']){
      await page.evaluate(mode=>{
        pro.setProperty('o','render',mode);
        pro.setProperty('o','opts',{pObjNoise:0,pObjGap:0,pObjElev:0});
        pro.engine('e')?.w?.agSim.reset();
      },mode);
      await page.waitForFunction(async mode=>{
        const o=pro.engine('o'),e=pro.engine('e'),cfg=e?.w?.__agParticles3d;
        if(!o?.frames||!(mode==='normal'?o.mode==='simcloner'&&cfg?.gpuSource:cfg?.source&&o.mode==='object'&&(o.w.objSignal==='poly')===(mode==='polygons')))return false;
        const data=await e.w.agSim.particleState();
        return (data?.filter((v,i)=>i%16===7&&v>0).length||0)>700;
      },mode,{timeout:20000});
      await page.waitForFunction(()=>{
        const c=pro.engine('o').canvas;
        return c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>15);
      });
      await page.waitForTimeout(450);
      const modelBox=mode==='waveform'?await projectedSurface():await footprint('o',true),particleBox=await footprint('e',true);
      assert.ok(modelBox[2]-modelBox[0]>100,`${mode}: visible model ${modelBox}`);
      if(mode==='waveform'){
        const lines=await footprint('o');
        assert.ok(lines[2]-lines[0]>100&&lines[0]>=modelBox[0]-3&&lines[1]>=modelBox[1]-3&&lines[2]<=modelBox[2]+3&&lines[3]<=modelBox[3]+3,
          `The drawn lines ${lines} stay on projected geometry ${modelBox}`);
      }
      if(!solid)solid=modelBox;
      assert.ok(modelBox.every((v,i)=>Math.abs(v-solid[i])<14),`${mode}: model footprint ${modelBox} matches ${solid}`);
      assert.ok(particleBox.every((v,i)=>Math.abs(v-modelBox[i])<22),`${mode}: emitted particles ${particleBox} match ${modelBox}`);
    }
    await load(scene('3d','model'));
    // An animated model supplies the current posed mesh rather than a screenshot.
    await page.evaluate(()=>pro.select('o'));
    await page.locator('#emitterMedia').setInputFiles(gltfFile());
    await page.waitForFunction(()=>pro.engine('o')?.anim,null,{timeout:20000});
    await page.waitForTimeout(200);
    const mesh1=await page.evaluate(()=>{const c=pro.engine('e').w.__agParticles3d.gpuSource.image;return Array.from(c.getContext('2d').getImageData(0,0,c.width,c.height).data);});
    await page.waitForTimeout(500);
    const mesh2=await page.evaluate(()=>{const c=pro.engine('e').w.__agParticles3d.gpuSource.image;return Array.from(c.getContext('2d').getImageData(0,0,c.width,c.height).data);});
    assert.ok(mesh1.some((v,i)=>v!==mesh2[i]),'Animated source surface updates');
    await page.evaluate(()=>{
      pro.select(null);
      pro.setProperty('o','animSpeed',0);
      pro.setProperty('o','render','points');
      pro.setProperty('o','x',12);
      pro.setSceneCamera({tilt:18,zoom:55});
      pro.setProperty('e','opts',{pSpSpeed:0,pSpTrail:0});
      pro.setProperty('d','value',0);
      pro.engine('e').w.agSim.reset();
    });
    await page.waitForFunction(async()=>{
      const o=pro.engine('o'),w=pro.engine('e')?.w;
      if(o?.mode!=='simsplat'||!o.w.__agScene.matrix||!w?.__agParticles3d?.source)return false;
      return (await w.agSim.particleState())?.filter((v,i)=>i%16===7&&v>0).length>700;
    },null,{timeout:20000});
    await page.waitForTimeout(450);
    const cloudBox=await footprint('o'),cloudParticles=await footprint('e');
    assert.ok(cloudBox[2]-cloudBox[0]>50&&cloudParticles.every((v,i)=>Math.abs(v-cloudBox[i])<26),
      `Imported Point cloud ${cloudBox} emits from its visible surface ${cloudParticles}`);
    const clones=scene(),layer=clones.layers[0];
    layer.nodes.push({id:'clones',type:'cloner',x:220,y:180,props:{countX:2,countY:2,countZ:2}});
    layer.edges[1]={from:'clones',out:'shape',to:'e',input:'emit'};
    layer.edges.push({from:'o',out:'object',to:'clones',input:'object'});
    await load(clones);
    assert.ok(active(await state()).some(p=>Math.abs(p[2])>.1),'Cloner surfaces emit in 3D');
    const collisionScene=scene(),arena=collisionScene.layers[0];
    collisionScene.settings.camera={zoom:55};
    arena.nodes=arena.nodes.filter(n=>['d','e','out'].includes(n.id));
    const floor=(id,x,render)=>({id,type:'waveform3d',x:0,y:200,props:{mode:'cube',render,collide:true,size:120,stretchX:45,stretchY:10,x,y:14,opts:{pObjGap:0}}});
    arena.nodes.push(floor('left',-9,'normal'),floor('right',9,'polygons'),
      {id:'floorMix',type:'merge',x:350,y:200,props:{}},{id:'mix',type:'merge',x:540,y:200,props:{}});
    const emitterProps=arena.nodes.find(n=>n.id==='e').props;
    emitterProps.look={_sim:{pEmit:'ring'}};
    emitterProps.opts={pSpSpeed:0,pSpGravity:100,pSpTurb:0,pSpSwirl:0,pSpDrag:0,pSpTrail:0,pSimBass:0,pSimSwirlSnd:0,pSpLife:60};
    arena.edges=[arena.edges[0],{from:'left',out:'shape',to:'floorMix',input:'a'},{from:'right',out:'shape',to:'floorMix',input:'b'},
      {from:'floorMix',out:'image',to:'mix',input:'a'},{from:'e',out:'shape',to:'mix',input:'b'},{from:'mix',out:'image',to:'out',input:'image'}];
    await load(collisionScene);
    const collisionStats=()=>page.evaluate(async()=>{
      const parts=await pro.engine('e').w.agSim.particleState(),stats={left:0,right:0,down:0};
      for(let i=0;i<(parts?.length||0);i+=16)if(parts[i+8]>0){
        if(parts[i+5]>.07){if(parts[i]<-.1)stats.left++;if(parts[i]>.1)stats.right++;}
        if(parts[i+5]<-.15)stats.down++;
      }
      return stats;
    });
    const waitStats=async ok=>{
      for(let i=0;i<30;i++){const s=await collisionStats();if(ok(s))return s;await page.waitForTimeout(100);}
      return collisionStats();
    };
    const both=await waitStats(s=>s.left>10&&s.right>10&&s.down>10);
    assert.ok(both.left>10&&both.right>10&&both.down>10,`Gravity pulls down and both meshes bounce particles up: ${JSON.stringify(both)}`);
    await page.evaluate(()=>{pro.select('right');});
    await inspector.locator('[data-property="collide"]').getByRole('button',{name:'Off',exact:true}).click();
    await page.evaluate(()=>pro.engine('e').w.agSim.reset());
    const one=await waitStats(s=>s.left>10&&s.right===0);
    assert.ok(one.left>10&&one.right===0,`Turning off one collider leaves the other active: ${JSON.stringify(one)}`);
    const floorScene=structuredClone(collisionScene),floorLayer=floorScene.layers[0];
    floorLayer.nodes=floorLayer.nodes.filter(n=>['d','e','out'].includes(n.id));
    floorLayer.edges=[floorLayer.edges[0],{from:'e',out:'shape',to:'out',input:'image'}];
    const floorProps=floorLayer.nodes.find(n=>n.id==='e').props;
    Object.assign(floorProps,{particleDepth:4,look:{_sim:{pEmit:'fountain'}}});
    floorScene.settings.ground={enabled:true,visible:false,height:-1,size:1.6};
    await load(floorScene);
    const floorStats=()=>page.evaluate(async()=>{
      const pts=await pro.engine('e').w.agSim.particleState(),s={bounce:0,below:0,insideBelow:0,outsideBounce:0,nearX:0,nearZ:0};
      for(let i=0;i<(pts?.length||0);i+=16)if(pts[i+8]>0){
        const x=Math.abs(pts[i]),z=Math.abs(pts[i+2]),r=Math.max(x,z),inside=r<.79;
        if(pts[i+1]<-1.05){s.below++;if(inside)s.insideBelow++;}
        if(pts[i+5]>.08){s.bounce++;if(r>.81)s.outsideBounce++;if(x>.6)s.nearX++;if(z>.6)s.nearZ++;}
      }
      return s;
    });
    const waitFloor=async ok=>{
      for(let i=0;i<30;i++){const s=await floorStats();if(ok(s))return s;await page.waitForTimeout(100);}
      return floorStats();
    };
    const small=await waitFloor(s=>s.nearX>5&&s.nearZ>5&&s.below>100);
    assert.ok(small.nearX>5&&small.nearZ>5&&small.below>100&&small.insideBelow===0&&small.outsideBounce===0,
      `The finite floor catches particles equally along X and Z: ${JSON.stringify(small)}`);
    await page.evaluate(()=>pro.select(null));
    await sceneSettings();
    await inspector.getByLabel('Ground size',{exact:true}).fill('4');
    await inspector.getByLabel('Ground size',{exact:true}).dispatchEvent('change');
    assert.equal(await page.evaluate(()=>pro.getProject().settings.ground.size),4);
    await page.evaluate(()=>pro.engine('e').w.agSim.reset());
    const large=await waitFloor(s=>s.outsideBounce>100);
    assert.ok(large.outsideBounce>100,'Increasing Floor Size catches particles beyond the previous edges');
    await sceneSettings();
    await inspector.getByLabel('Ground height',{exact:true}).fill('-0.6');
    await inspector.getByLabel('Ground height',{exact:true}).dispatchEvent('change');
    await page.waitForFunction(()=>pro.engine('e').w.__agParticles3d?.floorHeight===-0.6);
    await page.evaluate(()=>pro.engine('e').w.agSim.reset());
    const raised=await (async()=>{
      const sample=()=>page.evaluate(async()=>{
        const pts=await pro.engine('e').w.agSim.particleState(),s={bounce:0,below:0};
        for(let i=0;i<(pts?.length||0);i+=16)if(pts[i+8]>0){if(pts[i+1]<-.68)s.below++;if(pts[i+5]>.08)s.bounce++;}
        return s;
      });
      for(let i=0;i<30;i++){const s=await sample();if(s.bounce>100)return s;await page.waitForTimeout(100);}
      return sample();
    })();
    assert.ok(raised.bounce>100&&raised.below<raised.bounce*.05,'Ground height moves the particle floor: '+JSON.stringify(raised));
    await sceneSettings();
    await inspector.getByLabel('Ground enabled',{exact:true}).getByRole('button',{name:'Off',exact:true}).click();
    assert.equal(await page.evaluate(()=>pro.getProject().settings.ground.enabled),false);
    await page.evaluate(()=>pro.engine('e').w.agSim.reset());
    const off=await waitFloor(s=>s.insideBelow>100);
    assert.ok(off.insideBelow>100&&off.bounce===0,'Disabling Floor lets particles fall straight through');
    assert.deepEqual(await page.evaluate(()=>pro.engine('e').w.agSim.stats().errors),[]);
    await page.evaluate(()=>pro.loadTemplate('Ink'));
    await page.waitForFunction(()=>pro.getProject().layers[0].nodes.filter(n=>['gpuParticles','waveform2d'].includes(n.type)).every(n=>pro.engine(n.id)?.frames>3));
    const ink=await page.evaluate(()=>{
      const nodes=pro.getProject().layers[0].nodes,fluid=nodes.find(n=>n.type==='gpuParticles'),e=pro.engine(fluid.id);
      const params=e.w.stackLayouts[0].params,original=e.w.builtinPresets.Ink.stackLayouts[0].params;
      return {modes:nodes.filter(n=>['gpuParticles','waveform2d'].includes(n.type)).map(n=>n.props.mode),space:fluid.props.space,
        fields:Object.values(e.w.agSim.stats().layers).map(s=>s.dimensions),
        current:Object.fromEntries(Object.keys(original).filter(k=>/^p(Sf|Sim)/.test(k)).map(k=>[k,params[k]])),
        original:Object.fromEntries(Object.entries(original).filter(([k])=>/^p(Sf|Sim)/.test(k)))};
    });
    assert.deepEqual(ink.modes,['simfluid','phyllotaxis','circle'],'Ink restores the original flat fluid and two waveform layers');
    assert.equal(ink.space,'2d');
    assert.ok(ink.fields.every(d=>d===2));
    assert.deepEqual(ink.current,ink.original,'Ink keeps the original dye, curl, exposure and sound timing, without newer fluid tuning');
    const savedImage=scene('auto');
    savedImage.layers[0].nodes=savedImage.layers[0].nodes.filter(n=>['d','e','out'].includes(n.id));
    const imageNode=savedImage.layers[0].nodes.find(n=>n.id==='e');
    imageNode.id='imageProbe';imageNode.props.look={_sim:{pEmit:'image'}};
    savedImage.layers[0].edges=[{from:'d',out:'value',to:'imageProbe',input:'drive'},{from:'imageProbe',out:'shape',to:'out',input:'image'}];
    await page.evaluate(p=>{pro.importProject(p);pro.select('imageProbe');},savedImage);
    await page.waitForFunction(()=>pro.engine('imageProbe')?.status==='ready');
    await inspector.getByRole('group',{name:'Dimensions'}).getByRole('button',{name:'2D',exact:true}).waitFor({state:'attached'});
    assert.equal(await inspector.getByRole('button',{name:'2D',exact:true}).getAttribute('aria-pressed'),'true','An asynchronously loaded legacy image source resolves to 2D in the inspector');
    assert.equal(await inspector.locator('[data-property="sceneCameraOpen"],[data-property="moveX"]').count(),0);
    assert.deepEqual(await page.evaluate(()=>pro.stats().errors),[]);
    assert.deepEqual(errors,[]);
    console.log('3D particle acceptance passed');
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});

const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css'};
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost'),file=path.resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404).end();return;}
  res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));
});
const n=(id,type,props)=>({id,type,props,x:0,y:0});
const edge=(from,out,to,input)=>({from,out,to,input});
const layer=(id,nodes,edges)=>({id,name:id,visible:true,opacity:1,blend:'source-over',nodes:[...nodes,n(id+'Out','output',{})],edges});
const scene={format:'audiograph-pro',version:10,settings:{ground:{enabled:false}},layers:[
  layer('Mesh',[n('mesh','waveform3d',{mode:'cube',render:'waveform'}),n('camera','camera3d',{turn:35,tilt:40,dof:45})],[
    edge('mesh','shape','camera','shape'),edge('camera','shape','MeshOut','image')]),
  layer('Particles',[n('particles','gpuParticles',{mode:'simparticles',sim:{q:'high'}})],[
    edge('particles','shape','ParticlesOut','image')]),
  layer('Flat',[n('flat','waveform2d',{mode:'circle'})],[edge('flat','shape','FlatOut','image')]),
  layer('OtherMesh',[n('other','waveform3d',{mode:'cube',render:'normal'})],[edge('other','shape','OtherMeshOut','image')])
]};
(async()=>{
  let browser;await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',args:['--ignore-gpu-blocklist']});
    const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[],sceneRequests=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(/\/scenes\/[^/]+\.ag(?:\?|$)/.test(r.url()))sceneRequests.push(r.url());});
    await page.goto((process.env.AUDIOGRAPH_PRO_URL||`http://127.0.0.1:${server.address().port}/pro/`)+'?demo');
    await page.waitForFunction(()=>window.pro);
    assert.equal((await page.evaluate(()=>pro.getProject())).settings.camera.motion,'static','New scenes always have one scene camera');
    assert.equal((await page.evaluate(()=>pro.getProject())).settings.camera.dof,0,'New scenes have depth of field disabled');
    assert.equal((await page.evaluate(()=>pro.getProject())).settings.ground.color,'#000000','New ground defaults to black');
    const savedGround={...scene,settings:{ground:{color:'#b98152'}}};
    assert.equal((await page.evaluate(p=>pro.validate(p),savedGround)).settings.ground.color,'#b98152','Saved ground colours are preserved');
    assert.deepEqual(await page.evaluate(()=>{const g=pro.getProject().settings.ground;return [g.reflection,g.metallic,g.fade];}),[0,0,70],
      'Legacy scenes keep matte non-metallic ground and the existing edge fade');
    for(const [key,value] of [['reflection',101],['metallic',-1],['fade',Infinity]]){
      assert.match(await page.evaluate(({scene,key,value})=>{
        scene.settings.ground[key]=value;
        try{pro.validate(scene);return 'accepted';}catch(error){return error.message;}
      },{scene,key,value}),/Ground (reflection|metallic|fade)/,'Invalid material values cannot enter a saved scene');
    }
    assert.equal((await page.evaluate(()=>pro.getProject())).settings.gravity,undefined,'Scene settings have no global gravity');
    for(const enabled of [false,true]){
      const legacy=await page.evaluate(({scene,enabled})=>{
        scene.settings.performance={fps:30,simulation:'node',lensEffects:enabled};
        return pro.validate(scene).settings.performance;
      },{scene,enabled});
      assert.deepEqual(legacy,{fps:30,simulation:'node',dof:enabled,motionBlur:enabled},'Legacy combined lens preferences migrate without changing either effect');
    }
    const independent=await page.evaluate(scene=>{
      scene.settings.performance={lensEffects:false,dof:true,motionBlur:false};
      return pro.validate(scene).settings.performance;
    },scene);
    assert.deepEqual(independent,{fps:30,simulation:'node',dof:true,motionBlur:false},'Independent flags override the legacy combined preference');
    await page.evaluate(scene=>{pro.dissolve(false);pro.importProject(scene);},scene);
    await page.waitForFunction(()=>['particles','other'].every(id=>pro.engine(id)?.w?.agSim.stats().live>0));
    await page.evaluate(()=>pro.pause(true));
    const project=()=>page.evaluate(()=>pro.getProject()),panel=page.locator('#properties .scene-inspector');
    const field=label=>panel.getByLabel(label,{exact:true}),gear=page.getByRole('button',{name:'Scene settings'});
    const choose=async(label,value)=>{
      const control=field(label);
      if(await control.getAttribute('role')==='group')await control.locator(`button[data-value="${value}"]`).click();
      else await control.selectOption(value);
    };
    assert.ok(await gear.evaluate(el=>el.previousElementSibling.id==='reset'));
    assert.equal(await page.evaluate(()=>pro.engine('mesh').w.__agDofCfg.amt),45);
    const flat=()=>page.evaluate(()=>{
      const {w}=pro.engine('flat');return [w.__agFocal,w.__agDofCfg,w.stackLayouts[0].params._dragRotX,w.stackLayouts[0].params._dragRotY];
    });
    const flatBefore=await flat();
    const gutter=page.locator('.gutter[data-resize=inspector]');
    await gutter.dblclick();
    await gear.focus();await page.keyboard.press('Enter');
    assert.equal(await gear.getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('dialog[open]').count(),0,'Scene settings never opens a dialog');
    assert.equal(await panel.getByRole('heading',{name:'Scene settings'}).evaluate(el=>document.activeElement===el),true);
    assert.deepEqual(await panel.locator('legend').allTextContents(),['3D camera','Ground','Global lighting','Output','Performance','2D composition']);
    assert.equal(await field('Scene gravity').count(),0,'Gravity belongs only to attached nodes');
    assert.equal(await page.evaluate(()=>{const p=pro.getProject();p.settings.gravity=9.81;return pro.validate(p).settings.gravity;}),undefined,'Legacy Scene gravity cannot reappear after loading');
    assert.equal(await field('Camera mode').count(),0,'There is no per-node camera mode');
    const knob=(k,mode='sceneCamera')=>page.locator(`#properties input[data-property="${mode}:${k}"]`);
    const setKnob=(k,value,commit,mode)=>knob(k,mode).evaluate((el,{value,commit})=>{
      el.value=value;el.dispatchEvent(new Event(commit?'change':'input',{bubbles:true}));
    },{value,commit});
    for(const [key,value] of [['reflection',75],['metallic',80],['fade',25]]){
      await setKnob(key,value,false,'scene:ground');await setKnob(key,value,true,'scene:ground');
    }
    const materialGround=(await project()).settings.ground;
    assert.deepEqual([materialGround.reflection,materialGround.metallic,materialGround.fade],[75,80,25]);
    assert.deepEqual((await page.evaluate(p=>pro.validate(JSON.parse(JSON.stringify(p))),await project())).settings.ground,materialGround,
      'Ground materials and fade survive scene serialization');
    await page.evaluate(()=>pro.undo());assert.equal((await project()).settings.ground.fade,70);
    await page.evaluate(()=>pro.redo());assert.equal((await project()).settings.ground.fade,25);
    assert.equal(await knob('dof').inputValue(),'45');
    await setKnob('dof',60,false);
    assert.equal(await page.evaluate(()=>pro.engine('mesh').w.__agDofCfg.amt),60,'The gear exposes live universal camera controls');
    await setKnob('dof',60,true);
    assert.equal((await project()).settings.camera.dof,60);
    await page.evaluate(()=>pro.undo());
    assert.equal(await knob('dof').inputValue(),'45');
    assert.equal(await knob('turn').inputValue(),'35');
    assert.equal(await knob('dof').inputValue(),'45');
    await setKnob('dof',75,false);
    assert.equal(await page.evaluate(()=>pro.engine('mesh').w.__agDofCfg.amt),75,'Depth of field updates before the knob is released');
    await setKnob('dof',75,true);
    await page.evaluate(()=>pro.undo());
    assert.equal((await project()).settings.camera.dof,45);
    await setKnob('turn',80,false);await setKnob('turn',80,true);
    assert.equal((await project()).settings.camera.turn,80);
    assert.equal((await project()).layers.flatMap(g=>g.nodes).filter(n=>n.type==='camera3d').length,0,'Legacy camera nodes migrate into Scene settings');
    assert.deepEqual(await flat(),flatBefore,'Shared camera does not move or blur the flat renderer');
    assert.equal(await page.evaluate(()=>pro.engine('particles').w.__agParticles3d.yaw),80*Math.PI/180);
    assert.deepEqual(...await page.evaluate(()=>['mesh','other'].map(id=>pro.engine(id).w.__agScene.camera)));
    await page.evaluate(()=>pro.select('mesh'));
    assert.equal(await panel.isVisible(),false,'Selecting a node returns to the node inspector');
    assert.equal(await gear.getAttribute('aria-pressed'),'false');
    assert.equal(await knob('turn').count(),0,'Object inspectors do not expose a private camera');
    await gear.click();
    assert.equal(await knob('turn').inputValue(),'80');
    await choose('Live resolution','720');
    assert.equal(await page.locator('#resolution').inputValue(),'720');
    assert.equal(await page.locator('#preview').evaluate(el=>el.height),720);
    await field('Canvas background').fill('#102030');
    await choose('Video quality','max');
    const tiers=()=>page.evaluate(()=>['particles','other'].map(id=>{
      const e=pro.engine(id),s=e.w.agSim.stats();
      return {applied:e.applied?._sim.q,active:s.layers[s.simUid]?.q,live:Object.values(s.layers).map(l=>l.q)};
    }));
    const baseline=await tiers();
    const lensButton=name=>field('3D lens effects').getByRole('button',{name,exact:true});
    await lensButton('Motion blur').click();
    assert.equal((await project()).settings.performance.dof,true,'Disabling motion blur leaves DoF enabled');
    assert.equal(await page.evaluate(()=>pro.engine('mesh').w.__agDofCfg.amt),45,'Disabling motion blur preserves the native DoF pass');
    await lensButton('Motion blur').click();
    await choose('Live frame-rate cap','15');
    await choose('WebGPU simulation quality','low');
    await lensButton('DoF').click();
    assert.equal((await project()).settings.performance.motionBlur,true,'Disabling DoF leaves motion blur enabled');
    assert.equal(await lensButton('DoF').getAttribute('aria-pressed'),'false');
    assert.equal(await lensButton('Motion blur').getAttribute('aria-pressed'),'true');
    await lensButton('Motion blur').click();
    const tuned=await project();
    assert.deepEqual(tuned.settings.performance,{fps:15,simulation:'low',dof:false,motionBlur:false});
    assert.equal(tuned.settings.background,'#102030');
    assert.equal(tuned.settings.video.quality,'max');
    const reduced=await tiers();
    assert.ok(reduced.every(s=>s.applied==='low'&&s.active==='low'),JSON.stringify(reduced));
    assert.equal(await page.evaluate(()=>pro.engine('mesh').w.__agDofCfg),null);
    await lensButton('Motion blur').focus();
    await page.keyboard.press('Escape');assert.equal(await panel.isVisible(),false);
    assert.equal(await gear.evaluate(el=>document.activeElement===el),true);
    const preview=await page.locator('#preview').boundingBox();
    const x=preview.x+preview.width/2,y=preview.y+preview.height/2;
    await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+40,y+25);await page.mouse.up();
    assert.equal((await project()).settings.camera.turn,64,'Preview orbit edits the shared camera');
    await page.evaluate(()=>pro.undo());
    await page.evaluate(()=>{pro.undo();pro.undo();pro.undo();});
    assert.deepEqual((await tiers()).map(s=>s.active),baseline.map(s=>s.active));
    assert.equal(await page.evaluate(()=>pro.engine('mesh').w.__agDofCfg.amt),45);
    await page.evaluate(p=>pro.importProject(JSON.parse(JSON.stringify(p))),tuned);
    assert.deepEqual((await project()).settings,tuned.settings);
    await gear.click();
    await field('Haze strength (%)').fill('75');
    assert.equal((await project()).settings.lighting.hazeStrength,75,'Scene knobs update live without rebuilding the inspector');
    await field('Haze strength (%)').dispatchEvent('change');
    await page.evaluate(()=>pro.undo());
    assert.equal((await project()).settings.lighting.hazeStrength,tuned.settings.lighting.hazeStrength);
    await field('Haze end').fill('1');await field('Haze end').dispatchEvent('change');
    assert.equal((await project()).settings.lighting.hazeEnd,tuned.settings.lighting.hazeEnd,'Invalid haze ranges restore the last valid setting');
    assert.equal(await field('Haze end').inputValue(),String(tuned.settings.lighting.hazeEnd));
    const balancedRows=async()=>{
      for(const label of ['Live resolution','WebGPU simulation quality']){
        const rows=await field(label).locator('button').evaluateAll(buttons=>{
          const rows={};for(const button of buttons){const top=Math.round(button.getBoundingClientRect().top);rows[top]=(rows[top]||0)+1;}
          return Object.values(rows);
        });
        assert.deepEqual(rows,[3,2],`${label} uses balanced rows without an orphaned choice`);
      }
    };
    await balancedRows();
    const renderSpacing=await panel.getByRole('button',{name:'Render still',exact:true}).evaluate(button=>
      button.getBoundingClientRect().top-button.previousElementSibling.getBoundingClientRect().bottom);
    assert.ok(renderSpacing>=14,'Render still has clear separation from video settings');
    await lensButton('Motion blur').scrollIntoViewIfNeeded();
    await page.screenshot({path:'/tmp/audiograph-scene-controls-desktop.png',fullPage:true});
    await page.setViewportSize({width:390,height:740});
    const box=await panel.boundingBox();
    assert.ok(box.x>=0&&box.x+box.width<=390);
    assert.equal(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth),true,'Mobile inspector has no horizontal overflow');
    await balancedRows();
    await lensButton('Motion blur').scrollIntoViewIfNeeded();
    await page.screenshot({path:'/tmp/audiograph-scene-controls-mobile.png',fullPage:true});
    await panel.getByRole('button',{name:'Done'}).click();
    const conflict=structuredClone(scene),other=conflict.layers[3];
    other.nodes.push(n('camera2','camera3d',{dof:20}));
    other.edges=[edge('other','shape','camera2','shape'),edge('camera2','shape','OtherMeshOut','image')];
    await page.evaluate(p=>pro.importProject(p),conflict);
    assert.match(await page.locator('#status').textContent(),/Conflicting legacy cameras/,'Conflicting cameras are reported during import');
    await gear.click();
    assert.equal(await knob('dof').inputValue(),'45','The connected primary camera is preserved');
    assert.equal(await field('Wired camera').count(),0);
    assert.equal(await field('Copy wired camera').count(),0);
    await page.evaluate(p=>{const l=p.layers[2];l.visible=false;p.layers=[l];pro.importProject(p);pro.pause(false);},tuned);
    const frames=await page.evaluate(async()=>{
      const count=pro.stats().frame;await new Promise(r=>setTimeout(r,1200));return pro.stats().frame-count;
    });
    assert.ok(frames>=12&&frames<=21,`Expected about 18 live frames at 15 fps; got ${frames}`);
    assert.deepEqual(await page.locator('#preview').evaluate(c=>[...c.getContext('2d').getImageData(0,0,1,1).data]),[16,32,48,255]);
    const dragPreview=async()=>{
      const box=await page.locator('#preview').boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
      await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+40,y+25);await page.mouse.up();
    };
    await page.setViewportSize({width:1440,height:900});
    await page.evaluate(scene=>{
      scene.layers=[scene.layers[0]];
      const g=scene.layers[0];
      g.nodes.unshift({id:'unused',type:'camera3d',x:50,y:150,props:{turn:12}});
      g.nodes.push({id:'boost',type:'amplify',x:300,y:50,props:{gain:1}});
      g.edges.find(e=>e.to==='MeshOut').from='boost';
      g.edges.find(e=>e.to==='MeshOut').out='out';
      g.edges.push({from:'camera',out:'shape',to:'boost',input:'in'});
      pro.importProject(scene);
    },scene);
    await page.waitForFunction(()=>pro.engine('mesh')?.w?.__agScene.camera);
    await page.evaluate(()=>pro.pause(true));
    await dragPreview();
    const angle=async()=> (await project()).settings.camera.turn;
    assert.equal(await angle(),19,'Dragging rotates the universal camera chosen from the connected legacy camera');
    await page.evaluate(()=>pro.undo());
    await page.evaluate(()=>{pro.select('mesh');pro.draw();});
    await page.keyboard.press('v');
    await page.evaluate(()=>pro.draw());
    const thumb=()=>page.locator('#preview').evaluate(src=>{
      const c=document.createElement('canvas');c.width=320;c.height=180;
      const ctx=c.getContext('2d');ctx.drawImage(src,0,0,c.width,c.height);
      return [...ctx.getImageData(0,0,c.width,c.height).data];
    });
    const beforeOrbit=await thumb();
    await dragPreview();
    assert.equal(await angle(),19,'Solo 3D previews use the same universal camera');
    assert.equal((await project()).layers[0].view,undefined,'3D preview does not create a private layer camera');
    const orbitDifference=(await thumb()).filter((v,i)=>Math.abs(v-beforeOrbit[i])>12).length;
    assert.ok(orbitDifference>100,`The solo object visibly rotates (${orbitDifference} changed channels)`);
    await page.keyboard.press('Escape');
    const bypass=structuredClone(scene);bypass.layers=[bypass.layers[0]];bypass.layers[0].nodes.find(n=>n.id==='camera').bypass=true;
    await page.evaluate(p=>pro.importProject(p),bypass);
    await dragPreview();
    assert.equal(await angle(),-16,'Bypassed legacy cameras do not override the universal default');
    assert.equal((await project()).layers[0].view,undefined);
    const retired=['Zodiac','Cell','Cloned','Glass','HUD','Globe','Spiral'];
    assert.deepEqual(await page.evaluate(names=>names.filter(name=>pro.templates.includes(name)),retired),[],
      'Retired built-in and saved scenes are absent from template choices');
    for(const name of retired)
      assert.equal(await page.locator('#templateMenu .tpl-row').filter({has:page.getByRole('button',{name,exact:true,includeHidden:true})}).count(),0);
    const morphNames=await page.evaluate(async()=>{
      const {TEMPLATE_NAMES}=await import('./morph.js?v=template-pruning-v1');return TEMPLATE_NAMES;
    });
    assert.ok(retired.every(name=>!morphNames.includes(name)),'Retired templates are not offered for morphing');
    const legacyMorph={format:'audiograph-pro',version:10,layers:[
      layer('Legacy',[n('oldMorph','templateMorph',{from:'Cell',to:'Zodiac',mix:50})],[edge('oldMorph','image','LegacyOut','image')])
    ]};
    assert.deepEqual(await page.evaluate(p=>{
      const {from,to}=pro.validate(p).layers[0].nodes.find(n=>n.id==='oldMorph').props;return [from,to];
    },legacyMorph),['Cell','Zodiac'],'Saved morphs using retired presets remain valid');
    for(const name of ['Glass','HUD','Globe']){
      await page.evaluate(name=>pro.loadTemplate(name),name);
      assert.ok((await project()).layers.some(g=>g.nodes.length>0),`${name} remains loadable for legacy references`);
    }
    await page.evaluate(()=>pro.loadTemplate('Doppler'));
    const dopplerParticles=await page.evaluate(()=>pro.getProject().layers.flatMap(g=>g.nodes).filter(n=>n.type==='gpuParticles'));
    assert.ok(dopplerParticles.length>0&&dopplerParticles.every(n=>n.props.space==='2d'),'Doppler loads with 2D particles');
    await page.waitForFunction(()=>pro.getProject().layers.flatMap(g=>g.nodes).filter(n=>n.type==='gpuParticles')
      .every(n=>pro.engine(n.id)?.w?.agSim.status()==='ready'));
    assert.ok(await page.evaluate(()=>pro.getProject().layers.flatMap(g=>g.nodes).filter(n=>n.type==='gpuParticles')
      .every(n=>!pro.engine(n.id).w.__agParticles3d)),'Doppler uses the flat particle backend');
    await page.evaluate(()=>pro.loadTemplate('Fractal'));
    const fractalParticles=await page.evaluate(()=>pro.getProject().layers.flatMap(g=>g.nodes).filter(n=>n.type==='gpuParticles'));
    assert.ok(fractalParticles.length>0&&fractalParticles.every(n=>n.props.space==='2d'),'Fractal loads with 2D particles');
    await page.waitForFunction(()=>pro.getProject().layers.flatMap(g=>g.nodes).filter(n=>n.type==='gpuParticles')
      .every(n=>pro.engine(n.id)?.w?.agSim.status()==='ready'));
    assert.ok(await page.evaluate(()=>pro.getProject().layers.flatMap(g=>g.nodes).filter(n=>n.type==='gpuParticles')
      .every(n=>!pro.engine(n.id).w.__agParticles3d)),'Fractal uses the flat particle backend');
    await page.evaluate(()=>pro.loadTemplate('Eternity'));
    const eternity=await project(),eternityNodes=eternity.layers.flatMap(g=>g.nodes);
    assert.equal(eternityNodes.filter(n=>n.type==='gpuParticles').length,2,'Updated Eternity includes both particle branches');
    assert.ok(eternityNodes.some(n=>n.type==='trails')&&eternityNodes.some(n=>n.type==='merge'),
      'Updated Eternity includes the supplied trails and merged composition');
    assert.equal(eternity.settings.camera.zoom,8,'Eternity restores its saved camera settings');
    assert.equal(eternity.settings.lighting.ambientOcclusion,false,'Eternity restores its saved lighting settings');
    assert.deepEqual(sceneRequests,[],'Additional saved scenes and embedded HDRs are not downloaded at startup');
    await page.evaluate(()=>pro.loadTemplate('Spiral'));
    assert.ok((await project()).layers.some(g=>g.nodes.length>0),'Spiral remains loadable for legacy references');
    const addedScenes=[['Aurora','aurora'],['Cubism','cubism'],['Nova','nova'],
      ['Glitch Ripples','glitch-ripples'],['Magnet','magnet'],
      ['Fabric','fabric'],['Spine','spine'],['Web','web']];
    for(const [name,file] of addedScenes){
      assert.ok(await page.evaluate(name=>pro.templates.includes(name),name),`${name} is offered as a built-in template`);
      assert.equal(await page.locator('#templateMenu').getByRole('button',{name,exact:true,includeHidden:true}).count(),1,
        `${name} appears once in the template menu`);
      const source=JSON.parse(fs.readFileSync(path.join(root,'pro/scenes',file+'.ag'),'utf8'));
      const loaded=await page.evaluate(async({name,source})=>{
        const expected=pro.validate(source);
        await pro.loadTemplate(name);
        const actual=pro.getProject();
        const normalize=layers=>{
          const ids=new Map(layers.flatMap(g=>g.nodes).map((n,i)=>[n.id,'node'+i]));
          return JSON.stringify(layers,(_,v)=>typeof v==='string'?(ids.get(v)??v):v);
        };
        return {layers:normalize(actual.layers)===normalize(expected.layers),
          settings:JSON.stringify(actual.settings)===JSON.stringify(expected.settings)};
      },{name,source});
      assert.deepEqual(loaded,{layers:true,settings:true},`${name} loads the full scene, saved settings and required legacy migrations`);
    }
    const echoSource=JSON.parse(fs.readFileSync(path.join(root,'pro/scenes/echo.ag'),'utf8'));
    assert.equal(await page.locator('#templateMenu').getByRole('button',{name:'Echo',exact:true,includeHidden:true}).count(),1);
    const echo=await page.evaluate(async source=>{
      const expected=pro.validate(source);await pro.loadTemplate('Echo');const actual=pro.getProject();
      return {layers:JSON.stringify(actual.layers)===JSON.stringify(expected.layers),
        settings:JSON.stringify(actual.settings)===JSON.stringify(expected.settings),resolution:actual.settings.resolution};
    },echoSource);
    assert.deepEqual(echo,{layers:true,settings:true,resolution:1440},'Echo replaces the old preset with the complete supplied scene');
    await page.evaluate(()=>pro.loadTemplate('Web'));
    await page.route('**/scenes/aurora.ag*',route=>route.fulfill({status:503,body:'Unavailable'}));
    await page.locator('#templates').click();
    await page.locator('#templateMenu').getByRole('button',{name:'Aurora',exact:true}).click();
    await page.waitForFunction(()=>document.getElementById('status').textContent==='Template: Could not load Aurora: HTTP 503');
    assert.equal((await project()).layers[0].name,'2D','Failed scene downloads leave the current project intact');
    await page.unroute('**/scenes/aurora.ag*');
    let releaseTemplate;
    const heldTemplate=new Promise(resolve=>{releaseTemplate=resolve;});
    await page.route('**/scenes/aurora.ag*',async route=>{await heldTemplate;await route.continue();});
    const delayedRequest=page.waitForRequest('**/scenes/aurora.ag*');
    await page.evaluate(()=>{window.delayedTemplate=pro.loadTemplate('Aurora');});
    await delayedRequest;
    await page.evaluate(()=>pro.loadTemplate('Eternity'));
    releaseTemplate();await page.evaluate(()=>window.delayedTemplate);
    assert.equal((await project()).settings.camera.zoom,8,'A delayed template does not overwrite a newer selection');
    await page.unroute('**/scenes/aurora.ag*');
    const savedTemplate={format:'audiograph-pro',version:10,layers:[
      layer('Fit',[{...n('near','value',{value:1}),x:40,y:40},{...n('far','background',{fill:'flat',c1:'#000000'}),x:8500,y:7500}],
        [edge('far','image','FitOut','image')])
    ]};
    await page.evaluate(p=>{pro.importProject(p);window.prompt=()=> 'Fit regression';},savedTemplate);
    await page.locator('#save').selectOption('template');
    const nodesFit=()=>page.waitForFunction(()=>{
      const viewport=document.getElementById('graphViewport').getBoundingClientRect(),nodes=[...document.querySelectorAll('#nodes .node')];
      return viewport.width>0&&viewport.height>0&&nodes.length>0&&nodes.every(node=>{
        const box=node.getBoundingClientRect();
        return box.left>=viewport.left+1&&box.right<=viewport.right-1&&box.top>=viewport.top+1&&box.bottom<=viewport.bottom-1;
      });
    });
    await page.locator('#modeAuto').click();
    await page.evaluate(()=>pro.loadTemplate(pro.templates[0]));
    await page.locator('#modeStudio').click();
    await nodesFit();
    await page.locator('#graphViewport').evaluate(viewport=>viewport.dispatchEvent(new WheelEvent('wheel',
      {deltaX:10000,deltaY:10000,bubbles:true,cancelable:true})));
    await page.locator('#templates').click();
    await page.locator('#templateMenu').getByRole('button',{name:'Fit regression',exact:true}).click();
    await nodesFit();
    assert.equal((await project()).layers[0].nodes.find(n=>n.id==='far').x,8500,'Fitting saved templates preserves their node layout');
    assert.deepEqual(await page.evaluate(()=>pro.stats().errors),[]);
    assert.deepEqual(errors,[]);
    console.log('ok - Universal scene camera, legacy migration, preview navigation, performance, undo, persistence, mobile, and automatic template fitting');
  }finally{await browser?.close();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

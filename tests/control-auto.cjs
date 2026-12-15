const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),types={'.js':'text/javascript','.html':'text/html','.css':'text/css'};
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost'),file=path.resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
  res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));
});
const scene={format:'audiograph-pro',version:21,settings:{ground:{enabled:false}},layers:[
  {id:'L',name:'Test',visible:true,opacity:1,blend:'source-over',nodes:[
    {id:'ocean',type:'ocean',props:{},x:0,y:0},{id:'out',type:'output',props:{},x:300,y:0}],
  edges:[{from:'ocean',out:'image',to:'out',input:'image'}]}
]};
(async()=>{
  let browser;await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  try{
    browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',args:['--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>localStorage.setItem('agpro.splash.hide','1'));
    await page.goto(process.env.AUDIOGRAPH_PRO_URL||`http://127.0.0.1:${server.address().port}/pro/`);
    await page.waitForFunction(()=>window.pro);
    await page.evaluate(p=>{pro.pause(true);pro.dissolve(false);pro.importProject(p);pro.select('ocean');},scene);
    const census=async()=>assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.knob')].filter(k=>!k.querySelector('.knob-auto')).map(k=>k.input?.dataset.property)),[]);
    await census();
    await page.getByRole('button',{name:'Auto Seed',exact:true,includeHidden:true}).evaluate(el=>el.click());
    assert.deepEqual(await page.evaluate(()=>pro.getProject().layers[0].nodes[0].auto),['seed']);
    assert.deepEqual(await page.evaluate(()=>pro.validate(pro.getProject()).layers[0].nodes[0].auto),['seed']);
    await page.evaluate(()=>pro.undo());
    await page.getByRole('button',{name:'Scene settings',exact:true}).click();
    await census();
    await page.getByRole('button',{name:'Auto Rotate',exact:true}).click();
    await page.getByRole('button',{name:'Auto Focal length',exact:true}).click();
    const saved=await page.evaluate(()=>pro.getProject());
    assert.equal(saved.settings.knobAuto.length,2);
    assert.deepEqual(await page.evaluate(()=>pro.validate(pro.getProject()).settings.knobAuto),saved.settings.knobAuto);
    const runtime=await page.evaluate(async()=>{
      const entries=JSON.parse(document.querySelector('script[type=importmap]').textContent).imports;
      const {driftControls}=await import(new URL(entries['./knob-auto.js']||'./knob-auto.js',location.href));
      const p=pro.getProject(),shown=new Map(),a=driftControls(p,0,shown),b=driftControls(p,8,shown);
      return {home:p.settings.camera,first:a.settings.camera,last:b.settings.camera,shown:[...shown]};
    });
    assert.equal(runtime.home.turn,saved.settings.camera.turn);
    assert.notEqual(runtime.first.turn,runtime.last.turn);
    assert.ok(['14','18','24','28','35','50','85','135','200'].includes(runtime.last.focal));
    assert.equal(runtime.shown.length,2);
    await page.evaluate(()=>{pro.draw();pro.draw();});
    assert.deepEqual(await page.evaluate(()=>pro.getProject()),saved,'Rendering Auto never changes saved home values');
    await page.evaluate(()=>pro.pause(false));
    await page.waitForFunction(turn=>{
      const knob=document.querySelector('[data-property="sceneCamera:turn"]').closest('.knob');
      return parseFloat(knob.querySelector('.knob-value').textContent)!==turn;
    },saved.settings.camera.turn);
    await page.evaluate(()=>pro.pause(true));
    assert.deepEqual(await page.evaluate(()=>pro.getProject()),saved,'Playing Auto never changes saved home values');
    const paused=await page.locator('[data-property="sceneCamera:turn"]').evaluate(el=>el.closest('.knob').querySelector('.knob-value').textContent);
    await page.waitForTimeout(200);await page.evaluate(()=>{pro.draw();pro.draw();});
    assert.equal(await page.locator('[data-property="sceneCamera:turn"]').evaluate(el=>el.closest('.knob').querySelector('.knob-value').textContent),paused,'Pause freezes Auto');
    const clip=await page.evaluate(()=>pro.exportVideo({tone:.3,length:.2,height:540,fps:30}));
    assert.ok(clip.bytes>1000&&clip.frames===6,'Scene Auto also runs during offline export');
    assert.deepEqual(await page.evaluate(()=>pro.getProject()),saved,'Export leaves Auto home values unchanged');
    const invalid=structuredClone(saved);invalid.settings.knobAuto[0].property='sceneCamera:constructor';
    assert.ok(await page.evaluate(p=>{try{pro.validate(p);return false;}catch{return true;}},invalid),'Malformed Auto bindings cannot modify object prototypes');
    const shared=await page.evaluate(()=>pro.share.link());
    const sharePage=await browser.newPage();await sharePage.goto(shared);
    await sharePage.waitForFunction(()=>window.pro?.getProject().settings.knobAuto?.length===2);
    assert.deepEqual(await sharePage.evaluate(()=>pro.getProject().settings.knobAuto),saved.settings.knobAuto);
    await sharePage.close();
    await page.getByRole('button',{name:'Auto Rotate',exact:true}).click();
    await page.evaluate(()=>pro.undo());
    assert.equal(await page.getByRole('button',{name:'Auto Rotate',exact:true}).getAttribute('aria-pressed'),'true');
    await page.getByRole('button',{name:'Done',exact:true}).click();
    await page.evaluate(()=>pro.select(null));await census();
    await page.getByRole('button',{name:'Auto Opacity',exact:true}).click();
    assert.ok(await page.evaluate(()=>pro.getProject().settings.knobAuto.some(e=>e.property==='layerOpacity'&&e.id==='L')));
    await page.evaluate(()=>pro.workspace('auto'));await census();
    for(const trigger of ['bass','beat','high','full','song']){
      await page.evaluate(trigger=>pro.autopilot.settings({trigger}),trigger);await census();
    }
    await page.getByRole('button',{name:'Auto Duration',exact:true}).click();
    assert.ok(await page.evaluate(()=>pro.validate(pro.getProject()).settings.knobAuto.some(e=>e.property==='tmDuration')));
    await page.evaluate(()=>{pro.workspace('map');const p=pro.getProject(),s=pro.mapping3d.surface3d('mesh');
      for(const value of Object.values(s.fx))if(value&&typeof value==='object'&&Object.hasOwn(value,'on'))value.on=true;
      s.ao.on=true;s.post.feedback=.3;s.post.trails=.3;s.projection='box';
      p.mapping={...p.mapping,on:true,projectors:{count:2,overlap:.15,gamma:2.2},surfaces:[s]};pro.importProject(p);pro.selectSurface('mesh');
    });
    await census();
    await page.getByRole('button',{name:'Auto Orbit',exact:true,includeHidden:true}).evaluate(el=>el.click());
    await page.getByRole('button',{name:'Auto Brightness',exact:true,includeHidden:true}).evaluate(el=>el.click());
    assert.ok(await page.evaluate(()=>pro.validate(pro.getProject()).settings.knobAuto.some(e=>e.property==='surf3dyaw'&&e.id==='mesh')));
    const mapping=await page.evaluate(async()=>{
      const {driftControls}=await import('./knob-auto.js'),home=pro.getProject(),runtime=driftControls(home,8);
      return {home:home.mapping.surfaces[0],runtime:runtime.mapping.surfaces[0]};
    });
    assert.notEqual(mapping.home.camera.yaw,mapping.runtime.camera.yaw);
    assert.notEqual(mapping.home.post.bright,mapping.runtime.post.bright);
    assert.ok(Math.abs(mapping.runtime.post.bright)<=1,'Percentage knobs drift in their stored units');
    await page.evaluate(async()=>{
      const {surface}=await import('./mapping.js'),p=pro.getProject();
      p.mapping.surfaces=[surface('plane','Plane',[[0,0],[1,0],[1,1],[0,1]])];
      pro.importProject(p);pro.selectSurface('plane');
    });await census();
    await page.getByRole('button',{name:'Auto Feather',exact:true,includeHidden:true}).evaluate(el=>el.click());
    assert.ok(await page.evaluate(()=>pro.validate(pro.getProject()).settings.knobAuto.some(e=>e.property==='surfFeather'&&e.id==='plane')));
    const track=await page.evaluate(async()=>{
      const {driftControls}=await import('./knob-auto.js'),p=pro.getProject(),s=p.mapping.surfaces[0];
      Object.assign(s,{track:{},speed:1,offset:0,sync:true,playing:true});
      p.settings.knobAuto=[{property:'mapTrackSpeed',id:s.id,min:.05,max:4,step:.05,home:1}];
      const a=driftControls(p,0,null,120).mapping.surfaces[0],b=driftControls(p,.02,null,120.02).mapping.surfaces[0];
      return {first:120*a.speed+a.offset,last:120.02*b.speed+b.offset};
    });
    assert.ok(track.last>track.first&&track.last-track.first<.1,'Automatic imported-camera speed preserves time continuity');
    assert.deepEqual(errors,[]);
    assert.deepEqual(await page.evaluate(()=>pro.stats().errors),[]);
    console.log('ok - Auto on scene, focal length, seeds, layers, and workspace knobs; home values, undo, and sharing');
  }finally{await browser?.close();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

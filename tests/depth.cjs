const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),{WebSocketServer}=require('ws');
const root=path.resolve(__dirname,'..'),types={'.js':'text/javascript','.html':'text/html','.css':'text/css'};
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost'),file=path.resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
  res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));
});
const fixture={mode:'live',sequence:0,shift:0,distance:1,focus:false,lens:1},width=64,height=48,fx=48,fy=48,cx=32,cy=24;
const matrix=[fx/width,0,cx/width,0,0,fy/height,cy/height,0,0,0,1,0];
function packet(){
  const hasMask=fixture.mode==='person',sequence=++fixture.sequence,focus=fixture.lens*(fixture.focus?1+(sequence%2)*.005:1),
    head={version:1,source:'fixture',width,height,fx:fx*focus,fy:fy*focus,cx,cy,sequence,ageMs:fixture.mode==='stale'?900:0,mask:hasMask};
  let json=JSON.stringify(head);json+=' '.repeat((4-Buffer.byteLength(json)%4)%4);
  const n=width*height,buffer=Buffer.alloc(4+Buffer.byteLength(json)+n*(hasMask?5:4));buffer.writeUInt32LE(Buffer.byteLength(json),0);buffer.write(json,4);
  const offset=4+Buffer.byteLength(json);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const person=((x-32-fixture.shift)/14)**2+((y-26)/17)**2<1;
    buffer.writeFloatLE(fixture.mode==='invalid'||fixture.mode==='hole'&&Math.abs(x-32)<3&&Math.abs(y-24)<3?0:
      fixture.mode==='calibration'?fixture.distance:fixture.mode==='empty'?4:person?2:4,offset+(y*width+x)*4);
    if(hasMask)buffer[offset+n*4+y*width+x]=person?255:0;
  }
  return buffer;
}
const sockets=new WebSocketServer({server,path:'/depth'});
sockets.on('connection',ws=>ws.on('message',()=>{
  if(fixture.mode==='stopped')return;
  setTimeout(()=>{if(ws.readyState===1)ws.send(fixture.mode==='malformed'?Buffer.alloc(8):packet());},25);
}));
const scene={format:'audiograph-pro',version:21,settings:{background:'#40b070',ground:{enabled:false}},layers:[
  {id:'L',name:'Test',visible:true,opacity:1,blend:'source-over',nodes:[{id:'out',type:'output',props:{},x:0,y:0}],edges:[]}]};
async function pixels(page,coordinates){
  return page.evaluate(coordinates=>{
    pro.draw();const c=document.querySelector('#preview'),x=c.getContext('2d');
    return coordinates.map(([u,v])=>[...x.getImageData(Math.floor(u*c.width),Math.floor(v*c.height),1,1).data]);
  },coordinates);
}
(async()=>{
  let browser;await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  try{
    browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      args:['--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.context().grantPermissions(['local-network-access']);
    await page.addInitScript(()=>localStorage.setItem('agpro.splash.hide','1'));
    await page.goto(process.env.AUDIOGRAPH_PRO_URL||`http://127.0.0.1:${server.address().port}/pro/`);
    await page.waitForFunction(()=>window.pro);
    await page.evaluate(p=>{pro.pause(true);pro.dissolve(false);pro.importProject(p);pro.workspace('map');},scene);
    assert.deepEqual((await pixels(page,[[.5,.5]]))[0],[64,176,112,255],'Without depth, normal output is unchanged');
    const math=await page.evaluate(async({matrix,packet})=>{
      const {calibrateDepth,projectDepth,decodeDepth,cleanDepth,depthKey,depthMatches,cameraPointNear}=await import('./depth.js');
      const pairs=[];
      for(const z of [1,2,3])for(const x of [-.35,.35])for(const y of [-.25,.25]){
        const p=[x*z,y*z,z];pairs.push([...p,...projectDepth(matrix,p)]);
      }
      const result=calibrateDepth(pairs),p=[.24,-.18,1.7],projected=projectDepth(result.matrix,p),expected=projectDepth(matrix,p);
      let planar=false,invalidSettings=false,invalidPacket=false;
      try{calibrateDepth(pairs.slice(0,4).concat(pairs.slice(0,4)));}catch{planar=true;}
      try{cleanDepth({near:5,far:2});}catch{invalidSettings=true;}
      try{decodeDepth(new ArrayBuffer(8));}catch{invalidPacket=true;}
      const f=decodeDepth(Uint8Array.from(packet).buffer);
      const key=depthKey(f),autofocus=depthMatches({...f,fx:f.fx*1.005,fy:f.fy*1.005},key),
        changedLens=depthMatches({...f,fx:f.fx*1.3},key),changedSize=depthMatches({...f,width:f.width+1},key);
      f.depth[26*f.width+32]=0;const nearby=cameraPointNear(f,32,26);
      return {rms:result.rms,projected,expected,planar,invalidSettings,invalidPacket,n:f.depth.length,depth:f.depth[25*f.width+32],pairs,autofocus,changedLens,changedSize,nearby};
    },{matrix,packet:[...packet()]});
    assert.ok(math.rms<1e-8);math.projected.forEach((v,i)=>assert.ok(Math.abs(v-math.expected[i])<1e-8));
    assert.ok(math.planar&&math.invalidSettings&&math.invalidPacket);assert.equal(math.n,width*height);assert.equal(math.depth,2);
    assert.ok(math.autofocus&&!math.changedLens&&!math.changedSize&&math.nearby);
    console.log('PASS: binary protocol, normalized 3D calibration, planar rejection, settings validation');
    await page.evaluate(url=>pro.depth.connect(url),`ws://127.0.0.1:${server.address().port}/depth`);
    await page.waitForFunction(()=>pro.depth.status().fresh);
    await page.evaluate(({matrix,points})=>{
      pro.depth.settings({near:.4,far:3,inset:1,calibration:{key:pro.depth.status().key,aspect:16/9,matrix,rms:0,points},enabled:true});
    },{matrix,points:math.pairs});
    fixture.focus=true;
    for(let i=0;i<8;i++){
      await page.waitForTimeout(35);
      assert.deepEqual((await pixels(page,[[.5,.5]]))[0],[64,176,112,255],'Autofocus must not blank calibrated projection');
      assert.equal(await page.evaluate(()=>pro.depth.status().reason),'');
    }
    let p=await pixels(page,[[.5,.5],[.05,.05],[.9,.9]]);
    assert.deepEqual(p[0],[64,176,112,255]);assert.deepEqual(p[1],[0,0,0,255]);assert.deepEqual(p[2],[0,0,0,255]);
    assert.equal(await page.evaluate(()=>pro.depth.status().reason),'');
    fixture.mode='hole';await page.waitForTimeout(120);
    p=await pixels(page,[[.5,.5],[.6,.5]]);assert.deepEqual(p[0],[0,0,0,255]);assert.deepEqual(p[1],[64,176,112,255]);
    fixture.mode='live';await page.waitForTimeout(120);
    assert.match(await page.evaluate(async()=>{
      try{await pro.exportVideo({tone:.2,length:.1,height:540,fps:30});return '';}catch(error){return error.message;}
    }),/live recording/,'Offline export must surface live-depth incompatibility');
    const single=await page.evaluate(()=>pro.getProject());
    await page.evaluate(()=>{
      const p=pro.getProject();p.mapping={...p.mapping,surfaces:[],projectors:{count:2,overlap:.15,gamma:2.2}};pro.importProject(p);
    });
    assert.deepEqual((await pixels(page,[[.5,.5]]))[0],[0,0,0,255]);
    assert.match(await page.evaluate(()=>pro.depth.status().reason),/one projector/);
    single.mapping={...single.mapping,surfaces:single.mapping?.surfaces||[],projectors:{count:1,overlap:.15,gamma:2.2}};
    await page.evaluate(p=>pro.importProject(p),single);
    console.log('PASS: GPU depth reprojection preserves imagery inside the person and blanks background');
    const old=await page.evaluate(()=>pro.depth.status().sequence);fixture.shift=12;
    await page.waitForFunction(sequence=>pro.depth.status().sequence>sequence+2,old);
    p=await pixels(page,[[.3,.5],[.75,.5]]);
    assert.deepEqual(p[0],[0,0,0,255]);assert.deepEqual(p[1],[64,176,112,255],'Live depth follows motion while imagery is paused');
    fixture.shift=0;
    await page.evaluate(()=>pro.depth.settings({isolation:'person'}));
    assert.deepEqual((await pixels(page,[[.5,.5]]))[0],[0,0,0,255],'Missing semantic mask must fail closed');
    assert.match(await page.evaluate(()=>pro.depth.status().reason),/no person mask/);
    fixture.mode='person';await page.waitForFunction(()=>pro.depth.status().fresh&&pro.depth.status().reason==='');
    assert.deepEqual((await pixels(page,[[.5,.5]]))[0],[64,176,112,255]);
    fixture.mode='empty';await page.evaluate(()=>pro.depth.settings({isolation:'range',enabled:false}));
    await page.waitForTimeout(120);await page.evaluate(()=>pro.depth.captureRoom());
    fixture.mode='live';await page.waitForTimeout(120);
    await page.evaluate(()=>pro.depth.settings({isolation:'background',enabled:true,far:5}));
    p=await pixels(page,[[.5,.5],[.05,.05]]);
    assert.deepEqual(p[0],[64,176,112,255]);assert.deepEqual(p[1],[0,0,0,255]);
    for(let i=0;i<6;i++){
      await page.waitForTimeout(35);
      assert.deepEqual((await pixels(page,[[.5,.5]]))[0],[64,176,112,255],'Autofocus must not invalidate captured-room depth');
    }
    fixture.lens=1.3;await page.waitForTimeout(120);
    assert.deepEqual((await pixels(page,[[.5,.5]]))[0],[0,0,0,255]);
    assert.match(await page.evaluate(()=>pro.depth.status().reason),/recalibrate/);
    fixture.lens=1;await page.waitForTimeout(120);
    console.log('PASS: live movement while paused, explicit missing-mask failure, empty-room subtraction');
    const saved=await page.evaluate(()=>pro.getProject());
    assert.deepEqual(await page.evaluate(()=>pro.validate(pro.getProject()).settings.depth),saved.settings.depth);
    await page.evaluate(()=>{pro.depth.settings({near:.6});pro.undo();});
    assert.equal(await page.evaluate(()=>pro.depth.settings().near),saved.settings.depth.near);
    const shared=await page.evaluate(()=>pro.share.link()),other=await browser.newPage();
    await other.context().grantPermissions(['local-network-access']);
    await other.addInitScript(()=>localStorage.setItem('agpro.splash.hide','1'));await other.goto(shared);
    await other.waitForFunction(()=>window.pro?.getProject().settings.depth);
    assert.deepEqual(await other.evaluate(()=>pro.getProject().settings.depth),saved.settings.depth);
    assert.equal(await other.evaluate(()=>pro.depth.status().state),'offline','Shared scenes never auto-connect hardware');
    assert.deepEqual((await pixels(other,[[.5,.5]]))[0],[0,0,0,255]);await other.close();
    const popup=page.waitForEvent('popup');await page.click('#output');const output=await popup;
    await output.waitForSelector('canvas');await page.waitForTimeout(150);
    assert.ok(await output.locator('canvas').evaluate(c=>c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[1]>50));
    fixture.mode='stopped';await page.waitForTimeout(650);
    assert.deepEqual((await pixels(page,[[.5,.5]]))[0],[0,0,0,255]);
    await page.waitForTimeout(150);
    assert.equal(await output.locator('canvas').evaluate(c=>c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[1]),0);
    fixture.mode='live';await page.waitForFunction(()=>pro.depth.status().fresh);
    fixture.mode='stale';await page.waitForTimeout(120);
    assert.deepEqual((await pixels(page,[[.5,.5]]))[0],[0,0,0,255],'Already-old frames cannot refresh projection');
    fixture.mode='live';await page.waitForFunction(()=>pro.depth.status().fresh);
    await page.evaluate(()=>pro.depth.settings({isolation:'range'}));
    await page.evaluate(()=>pro.depth.calibrate());
    assert.ok((await pixels(page,[[.2,.2]]))[0][1]>200,'Calibration targets reach projector output');
    await page.evaluate(()=>pro.depth.cancel());
    await page.evaluate(()=>pro.depth.disconnect());await page.waitForTimeout(60);
    assert.deepEqual((await pixels(page,[[.5,.5]]))[0],[0,0,0,255]);
    console.log('PASS: save/share/undo, explicit connection, detached projector, stale frames and calibration targets');
    await page.evaluate(()=>pro.depth.settings({enabled:false}));
    await page.locator('[data-panel="map.depth"] .panel-head').evaluate(el=>el.click());
    assert.ok(await page.locator('[data-property="depthConnect"]').isVisible());
    await page.locator('[data-property="depthnear"]').fill('8');await page.locator('[data-property="depthnear"]').dispatchEvent('change');
    assert.equal(await page.evaluate(()=>pro.depth.settings().near),.4);
    assert.match(await page.locator('#status').textContent(),/far must exceed near/);
    fixture.mode='invalid';
    await page.evaluate(url=>pro.depth.connect(url),`ws://127.0.0.1:${server.address().port}/depth`);
    await page.waitForFunction(()=>pro.depth.status().fresh);await page.evaluate(()=>pro.depth.calibrate());
    const statusChanges=await page.evaluate(async()=>{
      const e=document.querySelector('[data-depth-panel] [role="status"]'),texts=[];
      const observer=new MutationObserver(()=>texts.push(e.textContent));observer.observe(e,{childList:true,subtree:true,characterData:true});
      await new Promise(ok=>setTimeout(ok,650));observer.disconnect();texts.push(e.textContent);return texts;
    });
    assert.ok(statusChanges.every(text=>text.startsWith('Point 1/9')),'Remote/animation status updates must never overwrite depth calibration');
    assert.ok((await pixels(page,[[.2,.2]]))[0][1]>200,'Autofocus must not hide the calibration target');
    await page.waitForTimeout(170);
    await page.locator('[aria-label="Live depth view"]').click();
    assert.match(await page.locator('[data-depth-panel] [role="status"]').textContent(),/No depth near click/);
    fixture.mode='calibration';
    const targets=[[.2,.2],[.5,.8],[.8,.2],[.2,.8],[.5,.2],[.8,.8],[.2,.5],[.8,.5],[.5,.5]];
    for(let i=0;i<targets.length;i++){
      fixture.distance=1+i%3;await page.waitForTimeout(170);
      const rect=await page.locator('[aria-label="Live depth view"]').boundingBox(),[u,v]=targets[i];
      await page.mouse.click(rect.x+(Math.round(u*width)+.5)/width*rect.width,rect.y+(Math.round(v*height)+.5)/height*rect.height);
    }
    assert.equal(await page.evaluate(()=>pro.depth.settings().calibration.points.length),9);
    assert.ok(await page.evaluate(()=>pro.depth.settings().calibration.rms<.015));
    assert.equal(await page.evaluate(()=>pro.depth.settings().enabled),false,'Calibration never automatically arms projection');
    console.log('PASS: full nine-point calibration with autofocus, inline click errors and stable projector targets');
    fixture.mode='live';
    if(process.env.AUDIOGRAPH_DEPTH_URL){
      await page.evaluate(url=>pro.depth.connect(url),process.env.AUDIOGRAPH_DEPTH_URL);
      await page.waitForFunction(()=>pro.depth.status().fresh&&pro.depth.status().source==='synthetic');
      await page.evaluate(async()=>{
        const f=pro.depth.status(),{fx,fy,cx,cy}=f.intrinsics,{projectDepth}=await import('./depth.js');
        const matrix=[fx/f.width,0,cx/f.width,0,0,fy/f.height,cy/f.height,0,0,0,1,0],points=[];
        for(const z of [1,2,3])for(const x of [-.25,.25])for(const y of [-.2,.2]){const p=[x*z,y*z,z];points.push([...p,...projectDepth(matrix,p)]);}
        pro.depth.settings({near:.4,far:2.8,isolation:'range',enabled:true,calibration:{key:f.key,aspect:16/9,matrix,rms:0,points}});
      });
      await page.waitForTimeout(200);
      const energy=await page.evaluate(()=>{
        pro.draw();const c=document.querySelector('#preview'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
        let lit=0;for(let i=0;i<d.length;i+=4)if(d[i+1]>20)lit++;return lit/(c.width*c.height);
      });
      assert.ok(energy>.01&&energy<.8,`Actual Python bridge mask must be visible and bounded: ${energy}`);
      await page.evaluate(()=>pro.depth.disconnect());
      console.log('PASS: actual Python synthetic bridge → browser depth input → GPU masked output');
    }
    assert.deepEqual(errors,[]);
    await output.close();
    console.log('PASS: compact depth controls, surfaced invalid input, no browser errors');
  }finally{await browser?.close();for(const ws of sockets.clients)ws.terminate();sockets.close();await new Promise(ok=>server.close(ok));}
})().catch(e=>{console.error(e);process.exitCode=1;});

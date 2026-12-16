const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),{WebSocketServer}=require('ws');
const root=path.resolve(__dirname,'..'),types={'.js':'text/javascript','.html':'text/html','.css':'text/css'};
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost'),file=path.resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
  res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));
});
const fixture={mode:'live',sequence:0,shift:0,distance:1,focus:false,lens:1,connections:0,requests:[]},width=64,height=48,fx=48,fy=48,cx=32,cy=24;
const matrix=[fx/width,0,cx/width,0,0,fy/height,cy/height,0,0,0,1,0];
function packet(camera=true,detail=false){
  const scale=fixture.native?(detail?10:5):1,width=64*scale,height=48*scale,fx=48*scale,fy=48*scale,cx=32*scale,cy=24*scale;
  const hasMask=fixture.mode==='person',sequence=++fixture.sequence,focus=fixture.lens*(fixture.focus?1+(sequence%2)*.005:1),
    head={version:1,source:'fixture',width,height,fx:fx*focus,fy:fy*focus,cx,cy,sequence,ageMs:fixture.mode==='stale'?900:0,mask:hasMask,
      ...(camera?{rgb:{width:128,height:96}}:{})};
  let json=JSON.stringify(head);json+=' '.repeat((4-Buffer.byteLength(json)%4)%4);
  const n=width*height,buffer=Buffer.alloc(4+Buffer.byteLength(json)+n*(hasMask?5:4)+(camera?128*96*3:0));buffer.writeUInt32LE(Buffer.byteLength(json),0);buffer.write(json,4);
  const offset=4+Buffer.byteLength(json);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const person=((x/scale-32-fixture.shift)/14)**2+((y/scale-26)/17)**2<1;
    buffer.writeFloatLE(fixture.mode==='invalid'||fixture.mode==='hole'&&Math.abs(x/scale-32)<3&&Math.abs(y/scale-24)<3?0:
      fixture.mode==='calibration'?fixture.distance:fixture.mode==='empty'?4:person?2:4,offset+(y*width+x)*4);
    if(hasMask)buffer[offset+n*4+y*width+x]=person?255:0;
  }
  if(camera){
    const start=offset+n*(hasMask?5:4);
    for(let y=0;y<96;y++)for(let x=0;x<128;x++){const i=start+(y*128+x)*3;buffer[i]=x*2;buffer[i+1]=y*2;buffer[i+2]=80;}
  }
  return buffer;
}
const sockets=new WebSocketServer({server,path:'/depth'});
sockets.on('connection',ws=>{fixture.connections++;ws.on('message',message=>{
  if(fixture.mode==='stopped')return;
  const request=JSON.parse(message),camera=request.rgb===true;
  if(fixture.rejectDetail&&request.detail){ws.close(1008,'Expected next request');return;}
  fixture.requests.push({camera,detail:request.detail===true,time:Date.now()});
  setTimeout(()=>{if(ws.readyState===1)ws.send(fixture.mode==='malformed'?Buffer.alloc(8):packet(camera,request.detail===true));},25);
});});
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
    await page.addInitScript(()=>{
      localStorage.setItem('agpro.splash.hide','1');
      localStorage.setItem('agpro.midiActions',JSON.stringify({blackout:'note:1:42'}));
    });
    await page.goto(process.env.AUDIOGRAPH_PRO_URL||`http://127.0.0.1:${server.address().port}/pro/`);
    await page.waitForFunction(()=>window.pro);
    await page.evaluate(p=>{pro.pause(true);pro.dissolve(false);pro.importProject(p);pro.workspace('map');},scene);
    assert.deepEqual((await pixels(page,[[.5,.5]]))[0],[64,176,112,255],'Without depth, normal output is unchanged');
    await page.locator('[data-property="mapAddDepth"]').click();
    const surfaceId=await page.evaluate(()=>pro.getProject().mapping.surfaces[0].id);
    assert.equal(await page.locator('[data-map-cat="scene"] [data-depth-panel]').count(),0,'Depth controls are no longer global Output controls');
    assert.ok(await page.locator('[data-map-cat="surface"] [data-property="depthConnect"]').isVisible());
    if(process.env.AUDIOGRAPH_DEPTH_SHOT)await page.screenshot({path:process.env.AUDIOGRAPH_DEPTH_SHOT});
    assert.equal(await page.locator('[data-property="surfGrid"]').count(),0,'A depth surface has no flat warp controls');
    await page.locator('[data-property="surfSource"]').selectOption('1');
    assert.equal(await page.evaluate(()=>pro.getProject().mapping.surfaces[0].source),1);
    await page.locator('[data-property="surfSource"]').selectOption('all');
    await page.locator('[data-property="surfName"]').fill('Performer');
    await page.locator('[data-property="surfName"]').dispatchEvent('change');
    await page.locator('[data-panel="map.scene"] .panel-head').click();
    await page.getByRole('button',{name:'Duplicate',exact:true}).click();
    await page.evaluate(()=>pro.depth.settings({near:.8}));
    const copy=await page.evaluate(()=>pro.getProject().mapping.surfaces[1]);
    assert.equal(copy.kind,'depth');assert.equal(copy.name,'Performer copy');
    assert.equal(await page.evaluate(()=>pro.getProject().mapping.surfaces[0].depth.near),.4,'Duplicated depth settings are independent');
    await page.locator(`[data-map-cat="scene"] [data-surface="${copy.id}"] button`).click();
    await page.evaluate(id=>{pro.selectSurface(id);document.activeElement.blur();},surfaceId);
    await page.keyboard.press('ArrowRight');
    await page.locator('#mapOverlay').click({position:{x:20,y:20}});
    await page.evaluate(id=>pro.selectSurface(id),surfaceId);
    assert.equal(await page.evaluate(()=>pro.getProject().mapping.surfaces.length),1);
    console.log('PASS: add/select/rename/duplicate/delete depth surfaces, compact Surface controls and safe mapping interactions');
    const math=await page.evaluate(async({matrix,packet,legacyPacket})=>{
      const {calibrateDepth,projectDepth,decodeDepth,cleanDepth,depthKey,depthMatches,cameraPointNear}=await import('./depth.js');
      const pairs=[];
      for(const z of [1,2,3])for(const x of [-.35,.35])for(const y of [-.25,.25]){
        const p=[x*z,y*z,z];pairs.push([...p,...projectDepth(matrix,p)]);
      }
      const result=calibrateDepth(pairs),p=[.24,-.18,1.7],projected=projectDepth(result.matrix,p),expected=projectDepth(matrix,p);
      let planar=false,invalidSettings=false,invalidPacket=false;
      const invalidSoftness=[-1,9,NaN,Infinity,'2'].every(softness=>{try{cleanDepth({softness});return false;}catch{return true;}});
      try{calibrateDepth(pairs.slice(0,4).concat(pairs.slice(0,4)));}catch{planar=true;}
      try{cleanDepth({near:5,far:2});}catch{invalidSettings=true;}
      try{decodeDepth(new ArrayBuffer(8));}catch{invalidPacket=true;}
      const f=decodeDepth(Uint8Array.from(packet).buffer);
      const legacy=decodeDepth(Uint8Array.from(legacyPacket).buffer);
      const key=depthKey(f),autofocus=depthMatches({...f,fx:f.fx*1.005,fy:f.fy*1.005},key),
        changedLens=depthMatches({...f,fx:f.fx*1.3},key),changedSize=depthMatches({...f,width:f.width+1},key);
      const scaledSize=depthMatches({...f,width:f.width*2,height:f.height*2,fx:f.fx*2,fy:f.fy*2,cx:f.cx*2,cy:f.cy*2},key);
      const nativeHeader={version:1,source:'native',width:640,height:480,fx:500,fy:500,cx:320,cy:240,sequence:1,ageMs:0,mask:false};
      let json=JSON.stringify(nativeHeader);json+=' '.repeat((4-new TextEncoder().encode(json).length%4)%4);
      const header=new TextEncoder().encode(json),buffer=new ArrayBuffer(4+header.length+640*480*4);
      new DataView(buffer).setUint32(0,header.length,true);new Uint8Array(buffer,4,header.length).set(header);
      new Float32Array(buffer,4+header.length).fill(2);
      const nativeSize=decodeDepth(buffer).depth.length;
      f.depth[26*f.width+32]=0;const nearby=cameraPointNear(f,32,26);
      return {rms:result.rms,projected,expected,planar,invalidSettings,invalidSoftness,invalidPacket,n:f.depth.length,depth:f.depth[25*f.width+32],pairs,autofocus,changedLens,changedSize,scaledSize,nativeSize,nearby,
        meshDefault:cleanDepth().mapping,legacyMapping:cleanDepth({enabled:false}).mapping,
        rgb:[f.rgb.width,f.rgb.height,f.rgb.data.length],legacyRgb:legacy.rgb};
    },{matrix,packet:[...packet()],legacyPacket:[...packet(false)]});
    assert.ok(math.rms<1e-8);math.projected.forEach((v,i)=>assert.ok(Math.abs(v-math.expected[i])<1e-8));
    assert.ok(math.planar&&math.invalidSettings&&math.invalidSoftness&&math.invalidPacket);assert.equal(math.n,width*height);assert.equal(math.depth,2);
    assert.ok(math.autofocus&&!math.changedLens&&!math.changedSize&&math.nearby);
    assert.ok(math.scaledSize);assert.equal(math.nativeSize,640*480);
    assert.equal(math.meshDefault,'mesh');assert.equal(math.legacyMapping,'mask');
    assert.deepEqual(math.rgb,[128,96,128*96*3]);assert.equal(math.legacyRgb,null);
    console.log('PASS: binary protocol, normalized 3D calibration, planar rejection, settings validation');
    const geometry=await page.evaluate(async()=>{
      const {DepthRenderer,cleanDepth}=await import('./depth.js'),renderer=new DepthRenderer(),width=32,height=24;
      const f={source:'mesh-fixture',width,height,fx:32,fy:24,cx:16,cy:12,depth:new Float32Array(width*height).fill(2),mask:null,sequence:1};
      const image=document.createElement('canvas');image.width=128;image.height=96;const source=image.getContext('2d');
      source.fillStyle='#f00';source.fillRect(0,0,64,96);source.fillStyle='#00f';source.fillRect(64,0,64,96);
      const canvas=document.createElement('canvas');canvas.width=128;canvas.height=96;const x=canvas.getContext('2d');
      const s=cleanDepth();s.near=.1;s.far=3;s.inset=0;s.calibration={matrix:[1,0,.5,.5,0,1,.5,0,0,0,1,0]};
      const draw=(method,patch={},frame=f)=>{
        x.clearRect(0,0,128,96);x.drawImage(image,0,0);
        renderer[method](x,frame,{...s,...patch},128,96,{transparent:true});
        return [.1,.35,.6,.9].map(u=>[...x.getImageData(Math.floor(u*128),48,1,1).data]);
      };
      const mesh=draw('applyMesh'),mask=draw('apply'),offset=draw('applyMesh',{textureX:.2}),scale=draw('applyMesh',{textureScale:.5});
      const copy=document.createElement('canvas');copy.width=360;copy.height=270;const g=copy.getContext('2d');
      const inspect=pose=>{
        g.clearRect(0,0,360,270);g.drawImage(renderer.drawMeshPreview(f,s,{width:360,height:270,texture:image,...pose}),0,0);
        return [...g.getImageData(0,0,360,270).data].filter((_,i)=>i%16===0).reduce((v,c,i)=>v+c*(i%97+1),0);
      };
      const front=inspect({yaw:0,pitch:0}),orbit=inspect({yaw:40,pitch:20});
      source.fillStyle='#0f0';source.fillRect(0,0,128,96);const updated=draw('applyMesh');
      source.fillStyle='#f00';source.fillRect(0,0,64,96);source.fillStyle='#00f';source.fillRect(64,0,64,96);
      const overlap={...f,sequence:2,depth:Float32Array.from(f.depth,(_,i)=>i%width<width/2?1:2)};
      const opaqueNear=draw('applyMesh',{},overlap);
      source.clearRect(0,0,64,96);const transparentNear=draw('applyMesh',{},overlap);
      source.fillStyle='#f00';source.fillRect(0,0,64,96);const outsideNear=draw('applyMesh',{textureX:.5},overlap);
      const reverse={...f,sequence:3,depth:Float32Array.from(f.depth,(_,i)=>i%width<width/2?2:1)};
      const calibration={matrix:[1,0,.5,-.5,0,1,.5,0,0,0,1,0]};
      const reverseNear=draw('applyMesh',{calibration},reverse);
      source.clearRect(64,0,64,96);const reverseTransparent=draw('applyMesh',{calibration},reverse);
      source.clearRect(0,0,128,96);source.fillStyle='#0f0';source.fillRect(40,30,1,20);
      const signature=()=>{const pixels=x.getImageData(0,0,128,96).data;let count=0,sum=0;for(let i=3;i<pixels.length;i+=4){if(pixels[i])count++;sum+=pixels[i]*(i%97+1);}return [count,sum];};
      draw('applyMesh',{inset:0});const stroke=signature();draw('applyMesh',{inset:1});const insetStroke=signature();
      const native={...f,width:640,height:480,fx:640,fy:480,cx:320,cy:240,sequence:4,depth:new Float32Array(640*480).fill(2)};
      source.fillRect(0,0,128,96);const nativeMesh=draw('applyMesh',{},native);
      renderer.dispose();return {mesh,mask,offset,scale,front,orbit,updated,opaqueNear,transparentNear,outsideNear,reverseNear,reverseTransparent,stroke,insetStroke,nativeMesh};
    });
    assert.deepEqual(geometry.mesh[2],[255,0,0,255],'Mesh textures must warp from camera geometry into the shifted projector');
    assert.deepEqual(geometry.mask[2],[0,0,255,255],'Mask mode keeps flat projector-space imagery');
    assert.deepEqual(geometry.mesh[3],[0,0,255,255]);assert.deepEqual(geometry.offset[3],[255,0,0,255]);
    assert.equal(geometry.scale[1][3],0,'Texture placement outside UV bounds stays transparent');
    assert.equal(geometry.mesh[0][3],0);assert.ok(geometry.front>0&&geometry.orbit>0&&geometry.front!==geometry.orbit);
    assert.deepEqual(geometry.updated[2],[0,255,0,255],'Live visuals update even between depth frames');
    assert.deepEqual(geometry.opaqueNear[3],[255,0,0,255]);assert.deepEqual(geometry.reverseNear[0],[0,0,255,255]);
    assert.equal(geometry.transparentNear[3][3],0);assert.equal(geometry.outsideNear[3][3],0);assert.equal(geometry.reverseTransparent[0][3],0);
    assert.ok(geometry.stroke[0]>0);assert.deepEqual(geometry.insetStroke,geometry.stroke,'Geometry inset must not erase thin artwork');
    assert.deepEqual(geometry.nativeMesh[2],[0,255,0,255],'Native-resolution geometry must project correctly');
    console.log('PASS: real mesh texture reprojection, placement, transparent bounds and independent 3D orbit');
    const cached=await page.evaluate(async()=>{
      const {DepthRenderer,cleanDepth}=await import('./depth.js'),r=new DepthRenderer(),f={
        source:'cached-native',width:640,height:480,fx:640,fy:480,cx:320,cy:240,sequence:1,mask:null,
        depth:new Float32Array(640*480).fill(2)};
      const c=document.createElement('canvas');c.width=128;c.height=96;const x=c.getContext('2d');
      const s={...cleanDepth(),near:.1,far:3,inset:1,calibration:{matrix:[1,0,.5,0,0,1,.5,0,0,0,1,0]}};
      let uploads=0,draws=0,nearReads=0;Object.defineProperty(s,'near',{get:()=>{nearReads++;return .1;}});
      const tex=r.gl.texImage2D.bind(r.gl),draw=r.gl.drawArrays.bind(r.gl);
      r.gl.texImage2D=(...args)=>{if(args[2]===r.gl.R32F)uploads++;return tex(...args);};
      r.gl.drawArrays=(...args)=>{draws++;return draw(...args);};
      const paint=color=>{x.clearRect(0,0,128,96);x.fillStyle=color;x.fillRect(0,0,128,96);r.applyMesh(x,f,s,128,96,{transparent:true});
        return [...x.getImageData(64,48,1,1).data];};
      paint('#f00');const first={uploads,draws};nearReads=0;
      const green=paint('#0f0'),repeat={uploads,draws,nearReads};
      r.drawMeshPreview(f,s,{texture:c});const restored=paint('#0f0'),afterPreview={uploads,draws};
      const bounds=JSON.stringify(r.previewBounds);
      r.drawMeshPreview({...f,sequence:2,depth:new Float32Array(f.depth.length).fill(2.01)},s);
      const noisyBounds=JSON.stringify(r.previewBounds);
      const partial={...f,sequence:3,depth:Float32Array.from(f.depth,(v,i)=>i%f.width<f.width/2?v:0)};
      r.drawMeshPreview(partial,s);const partialBounds=JSON.stringify(r.previewBounds);
      r.drawMeshPreview({...f,sequence:4,depth:new Float32Array(f.depth.length)},s);
      const emptyBounds=JSON.stringify(r.previewBounds);
      r.resetPreviewView();r.drawMeshPreview(partial,s);const resetBounds=JSON.stringify(r.previewBounds);
      r.drawMeshPreview({...f,sequence:5,depth:new Float32Array(f.depth.length).fill(2.8)},s);
      const expanded=r.previewBounds.radius>JSON.parse(resetBounds).radius;
      const clipped=(()=>{x.fillRect(0,0,128,96);r.applyMesh(x,f,{...s,near:2.5},128,96,{transparent:true});
        return x.getImageData(64,48,1,1).data[3];})();
      const coarse={...f,width:320,height:240,fx:320,fy:240,cx:160,cy:120,depth:new Float32Array(320*240).fill(3)};
      r.capture(coarse);const backgroundSettings={...s,isolation:'background'};
      const up=r.validity(f,backgroundSettings).every(v=>v===255);
      r.capture({...f,depth:new Float32Array(f.depth.length).fill(3)});
      const down=r.validity({...coarse,depth:new Float32Array(coarse.depth.length).fill(2)},backgroundSettings).every(v=>v===255);
      r.capture(f);const recapture=r.validity(f,backgroundSettings).every(v=>v===0);
      const unmatched=r.backgroundFor({...f,source:'other-camera'})===null;
      r.capture({...f,depth:new Float32Array(f.depth.length).fill(3)});
      const beforeClear=r.validity(f,backgroundSettings).every(v=>v===255);
      r.clearBackground();const cleared=beforeClear&&r.validity(f,backgroundSettings).every(v=>v===0);
      r.dispose();return {first,repeat,green,restored,afterPreview,clipped,up,down,recapture,cleared,unmatched,
        bounds,noisyBounds,partialBounds,emptyBounds,resetBounds,expanded};
    });
    assert.deepEqual(cached.first,{uploads:1,draws:2});
    assert.equal(cached.repeat.uploads,1);assert.equal(cached.repeat.draws,3);assert.ok(cached.repeat.nearReads<20,'Unchanged validity must not rescan pixels');
    assert.deepEqual(cached.green,[0,255,0,255]);assert.deepEqual(cached.restored,cached.green);
    assert.equal(cached.afterPreview.uploads,3,'Projection restores native textures after reduced-detail inspection');
    assert.equal(cached.afterPreview.draws,5,'Inspection and artwork changes must not rerender the cached inset mask');
    assert.equal(cached.clipped,0);assert.ok(cached.up&&cached.down&&cached.recapture&&cached.cleared&&cached.unmatched);
    assert.equal(cached.noisyBounds,cached.bounds);assert.equal(cached.partialBounds,cached.bounds);
    assert.equal(cached.emptyBounds,cached.bounds);assert.notEqual(cached.resetBounds,cached.bounds);assert.ok(cached.expanded);
    console.log('PASS: cached geometry and inset masks, live artwork, preview restoration and resolution-independent backgrounds');
    console.log('PASS: stable 3D inspection through depth noise and missing samples, explicit reframe and room expansion');
    const feather=await page.evaluate(async()=>{
      const {DepthRenderer,cleanDepth}=await import('./depth.js'),r=new DepthRenderer(),f={
        source:'hole-edges',width:32,height:24,fx:32,fy:24,cx:16,cy:12,sequence:1,mask:null,
        depth:Float32Array.from({length:32*24},(_,i)=>i%32>=14&&i%32<=17&&Math.floor(i/32)>=10&&Math.floor(i/32)<=13?0:2)};
      const c=document.createElement('canvas');c.width=128;c.height=96;const x=c.getContext('2d');
      const s={...cleanDepth(),near:.1,far:3,inset:0,calibration:{matrix:[1,0,.5,0,0,1,.5,0,0,0,1,0]}};
      let blurs=0;const b=r.blurredMask.getContext('2d'),draw=b.drawImage.bind(b);
      b.drawImage=(...args)=>{blurs++;return draw(...args);};
      const paint=(method,softness,frame=f,{inset=0,width=128,height=96}={})=>{
        if(c.width!==width||c.height!==height){c.width=width;c.height=height;}
        x.clearRect(0,0,width,height);x.fillStyle='#40b070';x.fillRect(0,0,width,height);
        r[method](x,frame,{...s,softness,inset},width,height,{transparent:true});return x.getImageData(0,0,width,height).data;};
      const results=[];
      for(const method of ['apply','applyMesh']){
        const hard=paint(method,0),soft=paint(method,2);let partial=0,leak=0,colorBlur=0;
        for(let i=0;i<hard.length;i+=4){
          if(hard[i+3]===0&&soft[i+3]!==0)leak++;
          if(hard[i+3]===255&&soft[i+3]>0&&soft[i+3]<255)partial++;
          if(soft[i+3]===255&&(soft[i]!==64||soft[i+1]!==176||soft[i+2]!==112))colorBlur++;
        }
        const center=(48*128+64)*4+3,inside=(20*128+20)*4;
        const before=blurs,again=paint(method,2),cached=blurs===before,same=soft.every((v,i)=>v===again[i]);
        const stronger=paint(method,4),changedSoftness=soft.some((v,i)=>v!==stronger[i]);
        paint(method,2,f,{inset:1});paint(method,2,f,{width:256,height:192});
        const changed={...f,sequence:2,depth:Float32Array.from(f.depth,(_,i)=>i%32>=3&&i%32<=6&&Math.floor(i/32)>=3&&Math.floor(i/32)<=6?0:2)};
        const moved=paint(method,2,changed),restored=paint(method,0);
        results.push({partial,leak,colorBlur,same,cached,changedSoftness,invalidations:blurs-before,holeAlpha:soft[center],inside:[...soft.slice(inside,inside+4)],
          oldHoleAlpha:moved[center],newHoleAlpha:moved[(18*128+18)*4+3],restored:hard.every((v,i)=>v===restored[i])});
      }
      r.dispose();return results;
    });
    for(const result of feather){
      assert.ok(result.partial>0,'Softness must fade valid edges');assert.equal(result.leak,0,'Softness must not illuminate unknown geometry');
      assert.equal(result.colorBlur,0);assert.equal(result.holeAlpha,0);assert.deepEqual(result.inside,[64,176,112,255]);
      assert.equal(result.oldHoleAlpha,255);assert.equal(result.newHoleAlpha,0);
      assert.ok(result.same&&result.cached&&result.changedSoftness&&result.restored);assert.equal(result.invalidations,4);
    }
    console.log('PASS: soft hole transitions in Mesh and Mask, no gap filling or artwork blur, cached masks and moving geometry');
    const bridgeURL=`ws://127.0.0.1:${server.address().port}/depth`;
    fixture.rejectDetail=true;
    await page.locator('[data-panel="map.surface"] .panel-head').evaluate(el=>{if(el.getAttribute('aria-expanded')!=='true')el.click();});
    await page.evaluate(url=>{localStorage.setItem('agpro.depth.previewMode','mesh');pro.depth.connect(url);},bridgeURL);
    await page.waitForFunction(()=>pro.depth.status().fresh&&pro.depth.status().detailUnsupported);
    assert.match(await page.locator('[data-depth-panel] .depth-status').textContent(),/update USB bridge for full detail/);
    fixture.rejectDetail=false;
    await page.evaluate(url=>{localStorage.removeItem('agpro.depth.previewMode');pro.depth.connect(url);},bridgeURL);
    await page.waitForFunction(()=>pro.depth.status().fresh);
    await page.evaluate(({matrix,points})=>{
      pro.depth.settings({near:.4,far:3,inset:1,calibration:{key:pro.depth.status().key,aspect:16/9,matrix,rms:0,points},enabled:true});
    },{matrix,points:math.pairs});
    fixture.mode='stale';await page.waitForFunction(()=>pro.depth.status().state==='connected'&&!pro.depth.status().fresh);
    const waitingPopup=page.waitForEvent('popup');
    await page.locator('[data-property="depthCalibrate"]').click();
    const waitingOutput=await waitingPopup;
    assert.equal(await page.evaluate(()=>pro.depth.status().calibrationPoint),1,'A connected stream can open calibration while waiting for a current frame');
    assert.match(await page.locator('[data-depth-panel] [role="status"]').textContent(),/Waiting for a newer depth frame/);
    assert.ok((await pixels(page,[[.2,.2]]))[0][0]<200,'Delayed frames must not light calibration targets');
    await page.locator('[aria-label="Calibration camera view"]').click();
    assert.equal(await page.evaluate(()=>pro.depth.status().sampledPoints),0,'Delayed frames must not become calibration samples');
    fixture.mode='live';
    await page.waitForFunction(()=>pro.depth.status().fresh&&!/Waiting/.test(document.querySelector('.depth-dialog [role="status"]').textContent));
    assert.equal(await page.evaluate(()=>pro.depth.status().sampledPoints),0,'Recovered frames clear the warning without accepting a sample');
    assert.ok((await pixels(page,[[.2,.2]]))[0][0]>200,'Targets resume once current frames arrive');
    await page.evaluate(()=>pro.depth.cancel());await waitingOutput.close();
    console.log('PASS: connected calibration waits through delayed frames, rejects stale samples and clears recovered warnings');
    await page.evaluate(()=>pro.midi.inject([0x90,42,100]));await page.locator('[data-property="depthCalibrate"]').click();
    assert.equal(await page.evaluate(()=>pro.depth.status().calibrationPoint),null);
    assert.equal(await page.evaluate(()=>pro.midi.blackout()),true,'Calibration must never override Blackout');
    assert.match(await page.locator('[data-depth-panel] [role="status"]').textContent(),/Blackout off/);
    await page.evaluate(()=>pro.midi.inject([0x90,42,100]));
    await page.evaluate(()=>{window.depthTestOpen=window.open;window.open=()=>null;});
    await page.locator('[data-property="depthCalibrate"]').click();
    assert.equal(await page.evaluate(()=>pro.depth.status().calibrationPoint),null,'Blocked projector popups must not start calibration');
    assert.match(await page.locator('[data-depth-panel] [role="status"]').textContent(),/Allow pop-ups/);
    await page.evaluate(()=>{window.open=window.depthTestOpen;delete window.depthTestOpen;});
    const calibrationPopup=page.waitForEvent('popup');await page.locator('[data-property="depthCalibrate"]').click();
    const calibrationOutput=await calibrationPopup;await calibrationOutput.waitForSelector('canvas');
    const projectedTarget=(w,u,v)=>w.waitForFunction(({u,v})=>{
      const c=document.querySelector('canvas');if(!c?.dataset.src)return false;
      const [sw,sh]=c.dataset.src.split('x').map(Number),k=Math.min(c.width/sw,c.height/sh);
      const x=(c.width-sw*k)/2+u*sw*k,y=(c.height-sh*k)/2+v*sh*k;
      return c.getContext('2d').getImageData(Math.floor(x),Math.floor(y),1,1).data[0]>200;
    },{u,v});
    await projectedTarget(calibrationOutput,.2,.2);
    await page.waitForFunction(()=>document.querySelector('[aria-label="Calibration camera view"]')?.dataset.view==='camera');
    assert.equal(await page.locator('[aria-label="Calibration camera view"]').evaluate(c=>c.getContext('2d').getImageData(0,0,1,1).data[2]),80,
      'Camera view must remain real sensor imagery, not a fake target overlay');
    await page.evaluate(()=>pro.midi.inject([0x90,42,100]));
    await page.waitForFunction(()=>pro.depth.status().reason.includes('Blackout is on'));
    await page.locator('[aria-label="Calibration camera view"]').click();
    assert.equal(await page.evaluate(()=>pro.depth.status().sampledPoints),0,'Blackout must pause calibration sampling');
    await page.evaluate(()=>pro.midi.inject([0x90,42,100]));
    await page.locator('[data-property="depthShowOutput"]').click();await projectedTarget(calibrationOutput,.2,.2);
    await calibrationOutput.close();await page.waitForFunction(()=>pro.depth.status().reason.includes('Open projector output'));
    await page.locator('[aria-label="Calibration camera view"]').click();
    assert.equal(await page.evaluate(()=>pro.depth.status().sampledPoints),0,'No calibration samples without projected output');
    const reopenPopup=page.waitForEvent('popup');await page.locator('[data-property="depthShowOutput"]').click();
    const reopenedOutput=await reopenPopup;await projectedTarget(reopenedOutput,.2,.2);
    await page.locator('[aria-label="Calibration camera view"]').click();
    assert.equal(await page.evaluate(()=>pro.depth.status().sampledPoints),1);
    await projectedTarget(reopenedOutput,.5,.8);
    await page.evaluate(()=>pro.depth.cancel());await reopenedOutput.close();
    console.log('PASS: calibration opens projector output, draws successive crosses and pauses when output closes');
    fixture.focus=true;
    for(let i=0;i<8;i++){
      await page.waitForTimeout(35);
      assert.deepEqual((await pixels(page,[[.5,.5]]))[0],[64,176,112,255],'Autofocus must not blank calibrated projection');
      assert.equal(await page.evaluate(()=>pro.depth.status().reason),'');
    }
    assert.ok(await page.evaluate(()=>pro.depth.status().cameraPaused),'Projection uses the lightweight depth-only stream');
    assert.ok(fixture.requests.slice(-4).every(r=>!r.camera),'Projection must not keep requesting camera imagery');
    let p=await pixels(page,[[.5,.5],[.05,.05],[.9,.9]]);
    assert.deepEqual(p[0],[64,176,112,255]);assert.deepEqual(p[1],[0,0,0,255]);assert.deepEqual(p[2],[0,0,0,255]);
    assert.equal(await page.evaluate(()=>pro.depth.status().reason),'');
    await page.locator('[data-panel="map.surface"] .panel-head').evaluate(el=>{if(el.getAttribute('aria-expanded')!=='true')el.click();});
    const previousPreviewMode=await page.evaluate(()=>localStorage.getItem('agpro.depth.previewMode'));
    await page.locator('[data-map-cat="surface"] [data-property="depthView"] [data-value="mesh"]').click();
    await page.waitForFunction(()=>document.querySelector('[aria-label="Live depth view"]')?.dataset.view==='mesh');
    assert.ok(await page.evaluate(()=>pro.depth.status().detailRequested));
    assert.ok(fixture.requests.slice(-4).every(r=>r.detail&&!r.camera),'Live mesh projection requests native depth, not RGB');
    const meshCalibration=await page.evaluate(()=>pro.depth.settings().calibration);
    const meshPreview=page.locator('[aria-label="Live depth view"]'),box=await meshPreview.boundingBox();
    await page.mouse.move(box.x+box.width*.5,box.y+box.height*.5);await page.mouse.down();
    await page.mouse.move(box.x+box.width*.7,box.y+box.height*.6,{steps:5});await page.mouse.up();
    assert.ok((await page.evaluate(()=>pro.depth.status().meshView)).yaw>15);
    assert.deepEqual(await page.evaluate(()=>pro.depth.settings().calibration),meshCalibration,'Orbiting inspection must not change projector alignment');
    await page.locator('[data-property="depthtextureX"]').fill('.1');
    await page.locator('[data-property="depthtextureX"]').dispatchEvent('change');
    assert.equal(await page.evaluate(()=>pro.depth.settings().textureX),.1);
    await page.evaluate(()=>pro.undo());assert.equal(await page.evaluate(()=>pro.depth.settings().textureX),0);
    await page.evaluate(()=>pro.redo());assert.equal(await page.evaluate(()=>pro.depth.settings().textureX),.1);
    await page.evaluate(()=>pro.depth.settings({textureX:0}));
    await page.locator('[data-property="depthsoftness"]').fill('4');await page.locator('[data-property="depthsoftness"]').dispatchEvent('change');
    assert.equal(await page.evaluate(()=>pro.depth.settings().softness),4);
    await page.evaluate(()=>pro.undo());assert.equal(await page.evaluate(()=>pro.depth.settings().softness),2);
    await page.evaluate(()=>pro.redo());assert.equal(await page.evaluate(()=>pro.depth.settings().softness),4);
    await page.evaluate(()=>pro.depth.settings({softness:2}));
    await page.locator('[data-property="depthMeshReset"]').click();
    assert.deepEqual(await page.evaluate(()=>pro.depth.status().meshView),{yaw:15,pitch:-10,distance:1});
    await page.locator('[data-map-cat="surface"] [data-property="depthView"] [data-value="depth"]').click();
    await page.evaluate(mode=>{if(mode===null)localStorage.removeItem('agpro.depth.previewMode');else localStorage.setItem('agpro.depth.previewMode',mode);},previousPreviewMode);
    console.log('PASS: compact live 3D mesh inspection, native detail requests and unchanged physical calibration');
    fixture.mode='hole';await page.waitForTimeout(120);
    p=await pixels(page,[[.5,.5],[.6,.5]]);assert.deepEqual(p[0],[0,0,0,255]);assert.deepEqual(p[1],[64,176,112,255]);
    fixture.mode='live';await page.waitForTimeout(120);
    assert.match(await page.evaluate(async()=>{
      try{await pro.exportVideo({tone:.2,length:.1,height:540,fps:30});return '';}catch(error){return error.message;}
    }),/live recording/,'Offline export must surface live-depth incompatibility');
    const single=await page.evaluate(()=>pro.getProject());
    await page.evaluate(()=>{
      const p=pro.getProject();p.mapping={...p.mapping,projectors:{count:2,overlap:.15,gamma:2.2}};pro.importProject(p);
    });
    assert.deepEqual((await pixels(page,[[.5,.5]]))[0],[0,0,0,255]);
    assert.match(await page.evaluate(()=>pro.depth.status().reason),/one projector/);
    single.mapping={...single.mapping,surfaces:single.mapping?.surfaces||[],projectors:{count:1,overlap:.15,gamma:2.2}};
    await page.evaluate(p=>pro.importProject(p),single);
    console.log('PASS: GPU depth reprojection preserves imagery inside the person and blanks background');
    await page.evaluate(async()=>{
      const {surface}=await import('./mapping.js'),p=pro.getProject(),cube=pro.mapping3d.surface3d('neighbor3d','3D neighbor');
      cube.trackOn=false;
      p.mapping.surfaces.unshift(surface('neighbor2d','2D neighbor',[[0,0],[.2,0],[.2,.2],[0,.2]]),cube);
      p.mapping.surfaces.find(s=>s.kind==='depth').depth.enabled=false;pro.importProject(p);
    });
    const neighbors=await pixels(page,[[.08,.08],[.5,.5],[.9,.9]]);
    assert.ok(neighbors[0][1]>100&&neighbors[1][1]>0,'Both 2D and 3D neighbors render without depth');
    await page.evaluate(()=>pro.depth.settings({enabled:true}));
    assert.deepEqual((await pixels(page,[[.08,.08]]))[0],neighbors[0],'Depth never clips another surface outside its mask');
    await page.evaluate(()=>{
      const p=pro.getProject();p.mapping.surfaces.find(s=>s.kind==='depth').opacity=0;pro.importProject(p);
    });
    assert.deepEqual(await pixels(page,[[.08,.08],[.5,.5],[.9,.9]]),neighbors,'Depth opacity applies only to its own surface');
    await page.evaluate(()=>{
      const p=pro.getProject();p.mapping.surfaces.find(s=>s.kind==='depth').opacity=.5;pro.importProject(p);
    });
    assert.ok((await pixels(page,[[.5,.5]]))[0][1]>neighbors[1][1],'Depth composites the selected imagery with per-surface opacity');
    fixture.mode='stopped';await page.waitForTimeout(650);
    assert.deepEqual(await pixels(page,[[.08,.08],[.5,.5],[.9,.9]]),neighbors,'Stale depth blanks only its surface, preserving 2D and 3D neighbors');
    fixture.mode='live';await page.waitForFunction(()=>pro.depth.status().fresh);
    await page.evaluate(p=>pro.importProject(p),single);
    console.log('PASS: mixed 2D/3D/depth compositing, per-surface opacity and isolated stale blanking');
    const connections=fixture.connections;
    await page.locator('[data-panel="map.scene"] .panel-head').evaluate(el=>{if(el.getAttribute('aria-expanded')!=='true')el.click();});
    await page.getByRole('button',{name:'Duplicate',exact:true}).click();
    await page.evaluate(()=>{
      const p=pro.getProject(),d=p.mapping.surfaces[1];d.opacity=0;d.depth.near=.6;pro.importProject(p);
      pro.selectSurface(p.mapping.surfaces[0].id);
    });
    assert.deepEqual((await pixels(page,[[.5,.5]]))[0],[64,176,112,255]);
    assert.ok(await page.evaluate(()=>pro.depth.status().fresh));
    assert.equal(fixture.connections,connections,'Multiple depth surfaces and selection changes reuse one live camera connection');
    await page.evaluate(p=>pro.importProject(p),single);
    const old=await page.evaluate(()=>pro.depth.status().sequence);fixture.shift=12;
    await page.waitForFunction(sequence=>pro.depth.status().sequence>sequence+2,old);
    p=await pixels(page,[[.3,.5],[.75,.5]]);
    assert.deepEqual(p[0],[0,0,0,255]);assert.deepEqual(p[1],[64,176,112,255],'Live depth follows motion while imagery is paused');
    await page.locator('[data-panel="map.surface"] .panel-head').evaluate(el=>{if(el.getAttribute('aria-expanded')!=='true')el.click();});
    await page.waitForTimeout(170);
    const previewPixels=()=>page.locator('[aria-label="Live depth view"]').evaluate(c=>{
      const x=c.getContext('2d'),u=Math.floor(c.width/4),y=Math.floor(c.height/2);return [u,c.width-1-u].map(px=>[...x.getImageData(px,y,1,1).data]);
    });
    const viewBefore=await previewPixels(),projectBefore=await page.evaluate(()=>pro.getProject());
    assert.notDeepEqual(viewBefore[0],viewBefore[1],'The fixture must distinguish left and right');
    await page.locator('[data-property="depthFlipView"]').click();
    assert.deepEqual(await previewPixels(),[viewBefore[1],viewBefore[0]],'Flip view reverses the actual LiDAR preview');
    assert.deepEqual(await pixels(page,[[.3,.5],[.75,.5]]),p,'Preview flipping never flips projector output');
    assert.deepEqual(await page.evaluate(()=>pro.getProject()),projectBefore,'Flipping preserves existing calibration and depth settings');
    await page.evaluate(()=>pro.selectSurface(pro.mapping().surfaces[0].id));
    assert.equal(await page.locator('[data-property="depthFlipView"]').getAttribute('aria-pressed'),'true','The view preference survives panel rebuilds');
    console.log('PASS: mirrored LiDAR preview with unchanged projector output and calibration');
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
    const savedDepth=saved.mapping.surfaces.find(s=>s.kind==='depth').depth;
    assert.equal(saved.settings.depth,undefined,'Live depth belongs to a surface, not global output settings');
    assert.deepEqual(await page.evaluate(()=>pro.validate(pro.getProject()).mapping.surfaces.find(s=>s.kind==='depth').depth),savedDepth);
    const migrated=await page.evaluate(()=>{
      const p=pro.getProject(),depth=p.mapping.surfaces.find(s=>s.kind==='depth').depth;
      p.mapping.surfaces=p.mapping.surfaces.filter(s=>s.kind!=='depth');p.settings.depth=depth;
      return pro.validate(p);
    });
    assert.equal(migrated.settings.depth,undefined);
    assert.deepEqual(migrated.mapping.surfaces.find(s=>s.kind==='depth').depth,savedDepth,'Legacy projects retain depth settings and calibration as a surface');
    await page.evaluate(()=>{pro.depth.settings({near:.6});pro.undo();});
    assert.equal(await page.evaluate(()=>pro.depth.settings().near),savedDepth.near);
    const shared=await page.evaluate(()=>pro.share.link()),other=await browser.newPage();
    await other.context().grantPermissions(['local-network-access']);
    await other.addInitScript(()=>localStorage.setItem('agpro.splash.hide','1'));await other.goto(shared);
    await other.waitForFunction(()=>window.pro?.getProject().mapping?.surfaces.some(s=>s.kind==='depth'));
    assert.deepEqual(await other.evaluate(()=>pro.getProject().mapping.surfaces.find(s=>s.kind==='depth').depth),savedDepth);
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
    assert.match(await page.evaluate(()=>pro.depth.status().reason),/phone depth is stale/);
    fixture.mode='live';await page.waitForFunction(()=>pro.depth.status().fresh);
    await page.evaluate(()=>pro.depth.settings({isolation:'range'}));
    await page.evaluate(()=>pro.depth.calibrate());
    assert.ok((await pixels(page,[[.2,.2]]))[0][1]>200,'Calibration targets reach projector output');
    await page.evaluate(()=>pro.depth.cancel());
    await page.evaluate(()=>pro.depth.disconnect());await page.waitForTimeout(60);
    assert.deepEqual((await pixels(page,[[.5,.5]]))[0],[0,0,0,255]);
    assert.match(await page.evaluate(()=>pro.depth.status().reason),/disconnected; click Connect/);
    console.log('PASS: save/share/undo, explicit connection, detached projector, stale frames and calibration targets');
    await page.evaluate(()=>pro.depth.settings({enabled:false}));
    await page.locator('[data-panel="map.surface"] .panel-head').evaluate(el=>{if(el.getAttribute('aria-expanded')!=='true')el.click();});
    assert.ok(await page.locator('[data-property="depthConnect"]').isVisible());
    await page.locator('[data-property="depthnear"]').fill('8');await page.locator('[data-property="depthnear"]').dispatchEvent('change');
    assert.equal(await page.evaluate(()=>pro.depth.settings().near),.4);
    assert.match(await page.locator('#status').textContent(),/far must exceed near/);
    fixture.mode='invalid';
    await page.evaluate(url=>pro.depth.connect(url),`ws://127.0.0.1:${server.address().port}/depth`);
    await page.waitForFunction(()=>pro.depth.status().fresh);await page.evaluate(()=>pro.depth.calibrate());
    const requestStart=fixture.requests.length;
    const statusChanges=await page.evaluate(async()=>{
      const e=document.querySelector('[data-depth-panel] [role="status"]'),texts=[];
      const observer=new MutationObserver(()=>texts.push(e.textContent));observer.observe(e,{childList:true,subtree:true,characterData:true});
      await new Promise(ok=>setTimeout(ok,650));observer.disconnect();texts.push(e.textContent);return texts;
    });
    assert.ok(statusChanges.every(text=>text.startsWith('Point 1/9')),'Remote/animation status updates must never overwrite depth calibration');
    const requests=fixture.requests.slice(requestStart),cameraRequests=requests.filter(r=>r.camera);
    assert.ok(cameraRequests.length>0&&cameraRequests.length<=8&&requests.length>cameraRequests.length,'Calibration caps camera frames while depth updates continue');
    assert.ok((await pixels(page,[[.2,.2]]))[0][1]>200,'Autofocus must not hide the calibration target');
    await page.waitForTimeout(170);
    await page.locator('[aria-label="Calibration camera view"]').click();
    assert.match(await page.locator('[data-depth-panel] [role="status"]').textContent(),/No depth near click/);
    fixture.mode='calibration';
    const targets=[[.2,.2],[.5,.8],[.8,.2],[.2,.8],[.5,.2],[.8,.8],[.2,.5],[.8,.5],[.5,.5]];
    for(let i=0;i<targets.length;i++){
      fixture.distance=1+i%3;await page.waitForTimeout(170);
      if(i===4)await page.locator('.depth-dialog [data-property="depthFlipView"]').click();
      const rect=await page.locator('[aria-label="Calibration camera view"]').boundingBox(),[u,v]=targets[i];
      const px=(Math.round(u*width)+.5)/width;
      await page.mouse.click(rect.x+(i<4?1-px:px)*rect.width,rect.y+(Math.round(v*height)+.5)/height*rect.height);
    }
    assert.equal(await page.evaluate(()=>pro.depth.settings().calibration.points.length),9);
    assert.ok(await page.evaluate(()=>pro.depth.settings().calibration.rms<.015));
    assert.ok(await page.evaluate(()=>pro.depth.settings().calibration.points[0][0]<0),'A right-side mirrored click samples the original left-side camera point');
    assert.equal(await page.evaluate(()=>pro.depth.settings().enabled),false,'Calibration never automatically arms projection');
    console.log('PASS: full nine-point calibration across preview flips, autofocus and inline click errors');
    const goodCalibration=await page.evaluate(()=>pro.depth.settings().calibration);
    await page.evaluate(()=>pro.depth.calibrate());
    await page.waitForFunction(()=>{const c=document.querySelector('[aria-label="Calibration camera view"]');return c?.width===128&&c.height===96;});
    assert.deepEqual(await page.locator('[aria-label="Calibration camera view"]').evaluate(c=>[c.width,c.height]),[128,96],'Calibration opens a normal RGB camera view');
    const largeRect=await page.locator('[aria-label="Calibration camera view"]').boundingBox();
    assert.ok(largeRect.width>500,'The calibration view enlarges low-resolution camera images');
    if(process.env.AUDIOGRAPH_CALIBRATION_SHOT)await page.screenshot({path:process.env.AUDIOGRAPH_CALIBRATION_SHOT});
    await page.locator('.depth-dialog [data-property="depthView"] [data-value="depth"]').click();
    assert.deepEqual(await page.locator('[aria-label="Calibration camera view"]').evaluate(c=>[c.width,c.height]),[64,48]);
    await page.locator('.depth-dialog [data-property="depthView"] [data-value="camera"]').click();
    const clickTarget=async(i,wrong=false)=>{
      fixture.distance=1+i%3;await page.waitForTimeout(170);
      const rect=await page.locator('[aria-label="Calibration camera view"]').boundingBox(),[u,v]=targets[i],
        px=(Math.round((wrong?u-.15:u)*width)+.5)/width,py=(Math.round(v*height)+.5)/height;
      await page.mouse.click(rect.x+px*rect.width,rect.y+py*rect.height);
    };
    await clickTarget(0);
    await page.locator('[data-property="depthBack"]').click();
    assert.equal(await page.evaluate(()=>pro.depth.status().sampledPoints),0,'Back removes an accidental point without restarting the camera');
    for(let i=0;i<targets.length;i++)await clickTarget(i,i===2);
    assert.equal(await page.evaluate(()=>pro.depth.status().sampledPoints),9,'Bad calibration preserves all point pairs for correction');
    assert.match(await page.locator('.depth-dialog [role="status"]').textContent(),/error too high/);
    assert.deepEqual(await page.evaluate(()=>pro.depth.settings().calibration),goodCalibration,'A failed calibration does not overwrite the last good calibration');
    await page.locator('.depth-dialog [data-depth-point="3"]').click();
    assert.equal(await page.evaluate(()=>pro.depth.status().calibrationPoint),3);
    await clickTarget(2);
    assert.equal(await page.locator('.depth-dialog').count(),0,'Correcting one bad pair completes calibration without repeating the other eight');
    assert.ok(await page.evaluate(()=>pro.depth.settings().calibration.rms<.015));
    await page.locator('[data-property="depthEnlarge"]').click();
    assert.equal(await page.evaluate(()=>pro.depth.status().calibrationPoint),null,'Enlarging the preview does not start calibration');
    await page.locator('.depth-dialog').getByRole('button',{name:'Close',exact:true}).click();
    await page.evaluate(()=>pro.depth.calibrate());await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(()=>pro.depth.status().calibrationPoint),null,'Escape exits calibration cleanly');
    console.log('PASS: enlarged RGB view, camera/depth switching, Back, individual-point recovery and clean cancellation');
    fixture.native=true;fixture.focus=false;fixture.mode='empty';
    await page.evaluate(({matrix,points,url})=>{
      localStorage.setItem('agpro.depth.previewMode','depth');
      pro.depth.settings({mapping:'mesh',enabled:false,isolation:'background',near:.4,far:5,inset:1,
        calibration:{key:pro.depth.status().key,aspect:16/9,matrix,rms:0,points}});
      pro.depth.connect(url);
    },{matrix,points:math.pairs,url:bridgeURL});
    await page.waitForFunction(()=>pro.depth.status().fresh&&pro.depth.status().width===320);
    await page.evaluate(()=>pro.depth.captureRoom());
    fixture.mode='live';await page.waitForTimeout(150);await page.evaluate(()=>pro.depth.settings({enabled:true}));
    await page.waitForFunction(()=>pro.depth.status().fresh&&pro.depth.status().width===640&&pro.depth.status().reason==='');
    assert.deepEqual((await pixels(page,[[.5,.5]]))[0],[64,176,112,255],'Capturing before native mesh projection must not blank output');
    await page.locator('[data-panel="map.surface"] .panel-head').evaluate(el=>{if(el.getAttribute('aria-expanded')!=='true')el.click();});
    await page.locator('[data-map-cat="surface"] [data-property="depthView"] [data-value="mesh"]').click();
    await page.evaluate(()=>pro.depth.settings({mapping:'mask'}));fixture.mode='empty';await page.waitForTimeout(150);
    await page.evaluate(()=>pro.depth.captureRoom());fixture.mode='live';await page.waitForTimeout(150);
    assert.deepEqual((await pixels(page,[[.5,.5]]))[0],[64,176,112,255]);
    await page.locator('[data-map-cat="surface"] [data-property="depthView"] [data-value="depth"]').click();
    await page.waitForFunction(()=>pro.depth.status().fresh&&pro.depth.status().width===320&&pro.depth.status().reason==='');
    assert.deepEqual((await pixels(page,[[.5,.5]]))[0],[64,176,112,255],'Changing inspection detail must not invalidate Mask projection');
    await page.evaluate(()=>pro.depth.disconnect());fixture.native=false;
    console.log('PASS: capture-before-projection and Mesh/Depth inspection changes preserve native/legacy background isolation');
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
    await page.evaluate(p=>{p.mapping={on:false,test:false,surfaces:[]};pro.importProject(p);pro.workspace('map');},scene);
    await page.locator('[data-panel="map.scene"] .panel-head').evaluate(el=>{if(el.getAttribute('aria-expanded')!=='true')el.click();});
    await page.locator('[data-property="mapAdd"]').click();
    await page.locator('.map-menu [data-property="mapLayout"][data-value="Cube (3 faces)"]').click();
    const flatBefore=await page.evaluate(()=>pro.mapping());
    assert.equal(flatBefore.surfaces.length,3);
    const point=await page.locator('#mapOverlay circle').first().boundingBox();
    await page.mouse.move(point.x+point.width/2,point.y+point.height/2);await page.mouse.down();
    await page.mouse.move(point.x+50,point.y+30,{steps:4});await page.mouse.up();
    assert.notDeepEqual(await page.evaluate(()=>pro.mapping().surfaces[0].pts),flatBefore.surfaces[0].pts);
    await page.evaluate(()=>pro.undo());
    assert.deepEqual(await page.evaluate(()=>pro.mapping().surfaces[0].pts),flatBefore.surfaces[0].pts,'Flat surface editing and undo are preserved');
    await page.locator('[data-panel="map.scene"] .panel-head').evaluate(el=>{if(el.getAttribute('aria-expanded')!=='true')el.click();});
    await page.locator('[data-property="mapAdd3d"]').click();
    await page.locator('.map-menu [data-property="mapPrimitive"][data-value="Cube"]').click();
    assert.equal(await page.evaluate(()=>pro.mapping().surfaces.at(-1).kind),'3d','The 3D object menu still creates normal 3D surfaces');
    console.log('PASS: existing 2D layout/point editing/undo and 3D surface creation');
    assert.deepEqual(errors,[]);
    await output.close();
    console.log('PASS: compact depth controls, surfaced invalid input, no browser errors');
  }finally{await browser?.close();for(const ws of sockets.clients)ws.terminate();sockets.close();await new Promise(ok=>server.close(ok));}
})().catch(e=>{console.error(e);process.exitCode=1;});

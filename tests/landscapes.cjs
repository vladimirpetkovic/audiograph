const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const types={'.js':'text/javascript','.html':'text/html','.css':'text/css'};
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost'),file=path.resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
  res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));
});
const worlds=['ocean','iceField','grassField','mountains'];

(async()=>{
  let browser;
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  try{
    browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',args:['--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
    const context=await browser.newContext({viewport:{width:1440,height:900}}),page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await context.addInitScript(()=>localStorage.setItem('agpro.splash.hide','1'));
    await context.route('https://fonts.googleapis.com/**',route=>route.abort());
    await page.goto(process.env.AUDIOGRAPH_PRO_URL||`http://127.0.0.1:${server.address().port}/pro/`);
    await page.waitForFunction(()=>window.pro);
    assert.deepEqual(await page.locator('#library .lib-sub').filter({hasText:/^Environments$/}).evaluate(el=>[...el.nextElementSibling.children].map(b=>b.dataset.type)),worlds);
    await page.evaluate(()=>pro.pause(true));

    for(const type of worlds){
      await page.evaluate(()=>pro.importProject({format:'audiograph-pro',version:21,layers:[{id:'L',name:'Test',visible:true,opacity:1,blend:'source-over',nodes:[],edges:[]}]}));
      await page.locator(`#library button[data-type="${type}"]`).evaluate(el=>el.click());
      const wiring=await page.evaluate(type=>{
        const g=pro.getProject().layers[0],n=g.nodes.find(n=>n.type===type);
        return {audio:g.edges.some(e=>e.to===n.id&&e.input==='audio'),output:g.edges.some(e=>e.from===n.id&&e.out==='image')};
      },type);
      assert.deepEqual(wiring,{audio:true,output:true});
      const result=await page.evaluate(async type=>{
        const entries=JSON.parse(document.querySelector('script[type=importmap]').textContent).imports;
        const load=key=>import(new URL(entries[key],location.href).href);
        const {TYPES}=await load('./graph.js'),{advanceLandscape,drawLandscape,LANDSCAPES}=await load('./landscapes.js');
        const p=Object.fromEntries(Object.entries(TYPES[type].props).map(([k,v])=>[k,v.value]));
        const c=document.createElement('canvas'),w=c.width=640,h=c.height=360,ctx=c.getContext('2d',{willReadFrequently:true});
        const silent={bands:{bass:0,mids:0,high:0},pulse:0},
          force={bands:{...silent.bands},pulse:type==='iceField'?1:0};
        force.bands[({ocean:'bass',iceField:'bass',grassField:'mids',mountains:'bass'})[type]]=1;
        const kind=LANDSCAPES[type];
        const render=(st,view,props=p)=>{drawLandscape(ctx,w,h,kind,props,st,view);return ctx.getImageData(0,0,w,h).data;};
        const motion={},still={};
        for(let i=0;i<45;i++){advanceLandscape(motion,p,force,1/60,i/60,kind);advanceLandscape(still,p,silent,1/60,i/60,kind);}
        const a=render(still),shot=c.toDataURL('image/png'),b=render(motion),loudShot=c.toDataURL('image/png'),
          turned=render(still,{yaw:31,pit:5,zm:1.3}),muted=render(motion,null,{...p,response:0});
        const difference=(x,y,top=0,bottom=h)=>{
          let total=0;for(let i=top*w*4;i<bottom*w*4;i+=4)for(let j=0;j<3;j++)total+=Math.abs(x[i+j]-y[i+j]);
          return total/(w*(bottom-top)*3);
        };
        const saved=JSON.stringify(motion);
        advanceLandscape(motion,p,silent,0,motion.time,kind);
        const paused=JSON.stringify(motion)===saved;
        const sky=(w*14+Math.floor(w/2))*4;
        let ice;
        if(type==='iceField'){
          let clear=0,pale=0,total=0;
          for(let i=w*210*4;i<a.length;i+=4){
            const [r,g,b]=[a[i],a[i+1],a[i+2]];
            if(r<50&&g<85&&b>g+5)clear++;
            if(r>100&&b>g&&g>r+9)pale++;
            total++;
          }
          ice={clear:clear/total,pale:pale/total};
        }
        let kick;
        {
          const settled={},struck={},bass={bands:{bass:.44,mids:.48,high:.35},beat:0};
          const wave=new Float32Array(2048).map((_,i)=>.56*Math.sin(i*.11));
          const sample=type==='ocean'?208:187;
          for(let i=0;i<495;i++){
            advanceLandscape(settled,p,bass,1/60,i/60,kind);
            // Grass must catch a transient in the waveform even when the band averages and beat counter stay put.
            const hit=type==='grassField'?(i>=180&&i<186?{...bass,wave}:bass)
              :i>=180?{...bass,beat:1,pulse:i===180?1:0}:bass;
            advanceLandscape(struck,p,hit,1/60,i/60,kind);
            if(i===sample){
              const base=render(settled),hit=render(struck),tiles=[];
              for(let y=150;y<350;y+=40)for(let x=0;x<w;x+=80){
                let diff=0;
                for(let row=y;row<y+40;row++)for(let col=x;col<x+80;col++){
                  const j=(row*w+col)*4;
                  for(let k=0;k<3;k++)diff+=Math.abs(base[j+k]-hit[j+k]);
                }
                tiles.push(diff/(80*40*3));
              }
              kick={strength:difference(base,hit),calmTiles:tiles.filter(v=>v<1).length,activeTiles:tiles.filter(v=>v>12).length};
            }
          }
          kick.after=difference(render(settled),render(struck));
        }
        return {sound:difference(a,b),skyStable:a.slice(sky-24,sky+24).every((v,i)=>v===b[sky-24+i]),view:difference(a,turned),muted:difference(a,muted),paused,kick,ice,shot,loudShot};
      },type);
      const {shot,loudShot,...metrics}=result;
      if(process.env.AUDIOGRAPH_LANDSCAPE_SHOTS){
        for(const [suffix,image] of [['',shot],['-loud',loudShot]])fs.writeFileSync(path.join(process.env.AUDIOGRAPH_LANDSCAPE_SHOTS,`${type}${suffix}.png`),Buffer.from(image.split(',')[1],'base64'));
      }
      console.log(type,metrics);
      assert(result.sound>.15,`${type}: the environment must change with sound`);
      assert(result.skyStable,`${type}: sound must not pulse the sky`);
      assert(result.view>2&&result.muted===0&&result.paused,`${type}: view, mute or pause failed`);
      assert(result.kick.strength>2&&result.kick.activeTiles>=2,`${type}: a hit must be visible over steady music`);
      assert(result.kick.after<.2,`${type}: the hit should decay`);
      if(type==='iceField')assert(result.ice.clear>.70&&result.ice.pale>.006&&result.ice.pale<.15,'foreground should read as dark clear ice with sparse pale detail');
      if(type==='ocean'){
        assert(result.kick.calmTiles>=4,'a kick must leave calmer regions in the ocean');
        const clip=await page.evaluate(()=>pro.exportVideo({tone:.3,length:.2,height:540,fps:30}));
        assert(clip.bytes>1000&&clip.frames===6,'offline export must encode the audio-reactive ocean');
      }
      assert.deepEqual(await page.evaluate(()=>{pro.draw();return pro.stats().errors;}),[]);
    }

    const canvas=page.locator('#preview'),box=await canvas.boundingBox();
    await page.mouse.move(box.x+box.width*.5,box.y+box.height*.5);
    await page.mouse.down();await page.mouse.move(box.x+box.width*.5+45,box.y+box.height*.5+15,{steps:4});await page.mouse.up();
    const view=await page.evaluate(()=>pro.getProject().layers[0].view);
    assert(view&&view.yaw!==0&&view.pit!==0,'drag should change the landscape view');
    const link=await page.evaluate(()=>pro.share.link());
    const shared=await context.newPage();shared.on('pageerror',e=>errors.push(e.message));
    await shared.goto(link);
    await shared.waitForFunction(()=>window.pro?.getProject().layers[0].nodes.some(n=>n.type==='mountains'));
    assert.deepEqual(await shared.evaluate(()=>pro.getProject().layers[0].view),view);
    const clip=await page.evaluate(()=>pro.exportVideo({tone:.3,length:.2,height:540,fps:30}));
    assert(clip.bytes>1000&&clip.frames===6&&clip.height===540,'offline export must encode all landscape frames');
    assert.deepEqual(await page.evaluate(()=>pro.stats().errors),[]);
    assert.deepEqual(errors,[]);
    console.log('Landscapes: library, graph, audio, camera, share, and export passed');
  }finally{await browser?.close();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

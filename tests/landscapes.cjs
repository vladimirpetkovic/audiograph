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
    await page.evaluate(()=>{pro.pause(true);pro.dissolve(false);});

    for(const type of worlds){
      await page.evaluate(()=>pro.importProject({format:'audiograph-pro',version:21,settings:{ground:{enabled:false}},layers:[{id:'L',name:'Test',visible:true,opacity:1,blend:'source-over',nodes:[],edges:[]}]}));
      await page.locator(`#library button[data-type="${type}"]`).evaluate(el=>el.click());
      const wiring=await page.evaluate(type=>{
        const g=pro.getProject().layers[0],n=g.nodes.find(n=>n.type===type);
        return {audio:g.edges.some(e=>e.to===n.id&&e.input==='audio'),output:g.edges.some(e=>e.from===n.id&&e.out==='image')};
      },type);
      assert.deepEqual(wiring,{audio:true,output:true});
      const result=await page.evaluate(async type=>{
        const entries=JSON.parse(document.querySelector('script[type=importmap]').textContent).imports;
        const load=key=>import(new URL(entries[key],location.href).href);
        const {TYPES,SCENE_CAMERA}=await load('./graph.js'),{advanceLandscape,drawLandscape,LANDSCAPES}=await load('./landscapes.js');
        const {cameraPose}=await load('./camera.js');
        const camera=cameraPose(SCENE_CAMERA),depth=document.createElement('canvas'),depthCtx=depth.getContext('2d',{willReadFrequently:true});
        const p=Object.fromEntries(Object.entries(TYPES[type].props).map(([k,v])=>[k,v.value]));
        const c=document.createElement('canvas'),w=c.width=640,h=c.height=360,ctx=c.getContext('2d',{willReadFrequently:true});
        const silent={bands:{bass:0,mids:0,high:0},pulse:0},
          force={bands:{...silent.bands},pulse:type==='iceField'?1:0};
        force.bands[({ocean:'bass',iceField:'bass',grassField:'mids',mountains:'bass'})[type]]=1;
        const kind=LANDSCAPES[type];
        depth.width=w;depth.height=h;
        const render=(st,view,props=p,options)=>{drawLandscape(ctx,w,h,kind,props,st,{...camera,...view},options);return ctx.getImageData(0,0,w,h).data;};
        const motion={},still={};
        for(let i=0;i<45;i++){advanceLandscape(motion,p,force,1/60,i/60,kind);advanceLandscape(still,p,silent,1/60,i/60,kind);}
        const a=render(still),shot=c.toDataURL('image/png'),b=render(motion),loudShot=c.toDataURL('image/png'),
          turned=render(still,cameraPose({...camera,motion:'orbit',tilt:23,zoom:10},.5)),muted=render(motion,null,{...p,response:0});
        const difference=(x,y,top=0,bottom=h)=>{
          let total=0;for(let i=top*w*4;i<bottom*w*4;i+=4)for(let j=0;j<3;j++)total+=Math.abs(x[i+j]-y[i+j]);
          return total/(w*(bottom-top)*3);
        };
        const saved=JSON.stringify(motion);
        advanceLandscape(motion,p,silent,0,motion.time,kind);
        const paused=JSON.stringify(motion)===saved;
        const sky=(w*14+Math.floor(w/2))*4;
        const focused=render(still,{dof:95,focus:50},p,{depth:depthCtx}),nearFocus=render(still,{dof:95,focus:0}),
          disabled=render(still,{dof:95,focus:0},p,{depthOfField:false});
        const d=depthCtx.getImageData(0,0,w,h).data,decode=i=>(d[i]*65536+d[i+1]*256+d[i+2])*512/16777215-256;
        const orbit=cameraPose({...camera,motion:'orbit'},.17);
        render(still,camera);
        const smeared=render(still,{...orbit,blur:100}),sharpOrbit=render(still,orbit),
          disabledBlur=render(still,{...orbit,blur:100},p,{motionBlur:false});
        if(difference(disabledBlur,sharpOrbit)!==0)throw Error('Disabling environment motion blur must preserve the sharp camera');
        render(still,camera);
        const blurWithoutDof=render(still,{...orbit,blur:100},p,{depthOfField:false});
        if(difference(blurWithoutDof,smeared)!==0)throw Error('Disabling environment DoF must not disable motion blur');
        const dofWithoutBlur=render(still,{dof:95,focus:50,blur:100},p,{motionBlur:false,depth:depthCtx});
        if(difference(dofWithoutBlur,focused)!==0)throw Error('Disabling environment motion blur must not disable DoF');
        const lens={dof:difference(a,focused),focus:difference(focused,nearFocus),disabled:difference(a,disabled),
          blur:difference(smeared,sharpOrbit),surface:decode((w*(h-12)+Math.floor(w/2))*4),sky:decode(sky)};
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
        const baseline={},attack={},freq=new Uint8Array(64).fill(90),accent=freq.map((v,i)=>i%4===2?v+65:i%4===0?v-65:v);
        for(let i=0;i<130;i++){
          const steady={bands:{bass:.44,mids:.48,high:.35},freq,beat:0};
          advanceLandscape(baseline,p,steady,1/60,i/60,kind);
          advanceLandscape(attack,p,i>=120?{...steady,freq:accent}:steady,1/60,i/60,kind);
        }
        const flux=difference(render(baseline),render(attack));
        return {sound:difference(a,b),skyStable:a.slice(sky-24,sky+24).every((v,i)=>v===b[sky-24+i]),view:difference(a,turned),muted:difference(a,muted),paused,kick,flux,ice,lens,shot,loudShot};
      },type);
      const {shot,loudShot,...metrics}=result;
      if(process.env.AUDIOGRAPH_LANDSCAPE_SHOTS){
        for(const [suffix,image] of [['',shot],['-loud',loudShot]])fs.writeFileSync(path.join(process.env.AUDIOGRAPH_LANDSCAPE_SHOTS,`${type}${suffix}.png`),Buffer.from(image.split(',')[1],'base64'));
      }
      console.log(type,metrics);
      assert(result.sound>.15,`${type}: the environment must change with sound`);
      assert(result.skyStable,`${type}: sound must not pulse the sky`);
      assert(result.view>2&&result.muted===0&&result.paused,`${type}: view, mute or pause failed`);
      assert(result.lens.dof>.15&&result.lens.focus>.03&&result.lens.disabled===0,`${type}: scene aperture, focus or lens bypass failed`);
      assert(result.lens.blur>.15,`${type}: motion blur must use shared camera movement`);
      assert(result.lens.surface<100&&result.lens.sky>250,`${type}: depth should distinguish terrain from sky`);
      assert(result.kick.strength>2&&result.kick.activeTiles>=2,`${type}: a hit must be visible over steady music`);
      assert(result.kick.after<.2,`${type}: the hit should decay`);
      assert(result.flux>1,`${type}: a spectral attack should be visible within 150 ms without a change in band averages`);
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
    const view=await page.evaluate(()=>pro.getProject().settings.camera);
    assert(view.turn!==0&&view.tilt!==18,'drag should move the shared scene camera');
    const original=await page.evaluate(()=>pro.getProject());
    const makeScene=await page.evaluate(async()=>{
      const p=pro.getProject(),[g]=p.layers;
      const entries=JSON.parse(document.querySelector('script[type=importmap]').textContent).imports;
      const {SCENE_CAMERA}=await import(new URL(entries['./graph.js'],location.href));
      p.settings.camera={...SCENE_CAMERA};
      p.settings.ground={...p.settings.ground,enabled:true,visible:true,height:-1.2,color:'#dc355a'};
      p.settings.lighting={...p.settings.lighting,depthHaze:true,hazeStart:1,hazeEnd:28,hazeStrength:85,hazeColor:'#b17e63'};
      g.nodes=g.nodes.map(n=>n.type==='mountains'?{...n,type:'ocean',props:{}}:n);
      return p;
    });
    const noHaze={...makeScene,settings:{...makeScene.settings,lighting:{...makeScene.settings.lighting,depthHaze:false}}};
    await page.evaluate(p=>{pro.importProject(p);pro.draw();},noHaze);
    await page.waitForFunction(()=>{
      pro.draw();
      return pro.engine('__ground')?.w?.__agScene?.valid&&!pro.stats().errors.length;
    });
    const clear=await page.evaluate(()=>{pro.draw();return pro.pixels();});
    await page.evaluate(p=>{pro.importProject(p);pro.draw();},makeScene);
    await page.waitForFunction(clear=>{pro.draw();return Math.abs(pro.pixels()-clear)>2&&!pro.stats().errors.length;},clear);
    const mixed=await page.evaluate(p=>{
      const [ocean]=p.layers;
      const object={...ocean,id:'objects',nodes:ocean.nodes.map(n=>n.type==='ocean'?{...n,id:'solid',type:'waveform3d',props:{mode:'cube',render:'normal'}}:{...n,id:'solid-'+n.id}),
        edges:ocean.edges.map(e=>({...e,id:'solid-'+e.id,from:nodeId(e.from),to:nodeId(e.to),out:nodeId(e.from)==='solid'?'shape':e.out}))};
      function nodeId(id){return ocean.nodes.find(n=>n.id===id)?.type==='ocean'?'solid':'solid-'+id;}
      return {...p,layers:[object,ocean],settings:{...p.settings,ground:{enabled:false}}};
    },noHaze);
    const center=()=>{
      const c=document.querySelector('#preview');
      return [...c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data];
    };
    await page.evaluate(p=>{pro.importProject(p);pro.draw();},mixed);
    await page.waitForFunction(()=>pro.engine('solid')?.w?.__agScene?.valid&&!pro.stats().errors.length);
    const front=await page.evaluate(center);
    await page.evaluate(p=>{pro.importProject(p);pro.draw();},{...mixed,layers:[...mixed.layers].reverse()});
    await page.waitForFunction(()=>pro.engine('solid')?.w?.__agScene?.valid&&!pro.stats().errors.length);
    assert.deepEqual(await page.evaluate(center),front,'opaque geometry must have the same depth order regardless of layer order');
    await page.evaluate(p=>{pro.importProject(p);pro.draw();},{...mixed,layers:mixed.layers.slice(1)});
    assert.notDeepEqual(await page.evaluate(center),front,'a foreground object must render through the ocean sky');
    const bytes=Buffer.concat([Buffer.from('#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 1 +X 4\n'),Buffer.from([0,175,10,129,0,175,10,129,200,0,20,129,200,0,20,129])]);
    const hdr={name:'Test HDR',data:`data:application/octet-stream;base64,${bytes.toString('base64')}`,intensity:1,rotation:0};
    const hdrScenes=[hdr,{...hdr,rotation:180}].map(environment=>({...noHaze,settings:{...noHaze.settings,ground:{enabled:false},
      camera:{...noHaze.settings.camera,turn:90},environment}}));
    const colors=await page.evaluate(scenes=>scenes.map(p=>{
      pro.importProject(p);pro.draw();
      return [...document.querySelector('#preview').getContext('2d').getImageData(10,10,1,1).data];
    }),hdrScenes);
    assert(Math.abs(colors[0][0]-colors[1][0])+Math.abs(colors[0][1]-colors[1][1])>30,`HDR rotation should affect the landscape sky: ${JSON.stringify(colors)}`);
    await page.evaluate(p=>{pro.importProject(p);pro.draw();},original);
    const link=await page.evaluate(()=>pro.share.link());
    const shared=await context.newPage();shared.on('pageerror',e=>errors.push(e.message));
    await shared.goto(link);
    await shared.waitForFunction(()=>window.pro?.getProject().layers[0].nodes.some(n=>n.type==='mountains'));
    assert.deepEqual(await shared.evaluate(()=>pro.getProject().settings.camera),view);
    const clip=await page.evaluate(()=>pro.exportVideo({tone:.3,length:.2,height:540,fps:30}));
    assert(clip.bytes>1000&&clip.frames===6&&clip.height===540,'offline export must encode all landscape frames');
    if(process.env.AUDIOGRAPH_LANDSCAPE_TRACK&&!process.env.AUDIOGRAPH_PRO_URL){
      const track=process.env.AUDIOGRAPH_LANDSCAPE_TRACK;
      await page.evaluate(()=>pro.select(pro.getProject().layers[0].nodes.find(n=>n.type==='audioIn').id));
      await page.locator('#audioFile').setInputFiles(track);
      await page.waitForFunction(()=>pro.stats().audio.input==='file');
      for(const type of worlds){
        const music=await page.evaluate(async({p,type})=>{
          p.layers[0].nodes=p.layers[0].nodes.map(n=>n.type==='mountains'?{...n,type,props:{}}:n);
          pro.importProject(p);pro.draw();
          return pro.exportVideo({start:12,length:1,height:540,fps:30});
        },{p:original,type});
        assert(music.bytes>1000&&music.frames===30,`${type}: the loaded track must export with the shared camera`);
      }
    }
    assert.deepEqual(await page.evaluate(()=>pro.stats().errors),[]);
    assert.deepEqual(errors,[]);
    console.log('Landscapes: library, graph, audio, camera, share, and export passed');
  }finally{await browser?.close();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

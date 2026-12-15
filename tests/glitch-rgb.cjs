const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),types={'.js':'text/javascript','.html':'text/html','.css':'text/css'};
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost'),file=path.resolve(root,'.'+url.pathname+(url.pathname.endsWith('/')?'index.html':''));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
  res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(file));
});
(async()=>{
  let browser;await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  try{
    browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',args:['--ignore-gpu-blocklist']});
    const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>localStorage.setItem('agpro.splash.hide','1'));
    await page.goto(process.env.AUDIOGRAPH_PRO_URL||`http://127.0.0.1:${server.address().port}/pro/`);
    await page.waitForFunction(()=>window.pro);
    const metrics=await page.evaluate(async()=>{
      const {shaderInto,RGB_SPLIT}=await import('./shaderfx.js');
      const src=document.createElement('canvas'),out=document.createElement('canvas');
      src.width=out.width=960;src.height=out.height=540;
      const s=src.getContext('2d'),ctx=out.getContext('2d',{willReadFrequently:true});
      s.fillStyle='#808080';s.fillRect(0,0,960,540);
      s.fillStyle='#fff';s.fillRect(300,100,200,340);
      const original=s.getImageData(0,0,960,540).data;
      const render=amount=>{
        const error=shaderInto(ctx,src,RGB_SPLIT,{id:'rgb',knobs:[amount/100]});if(error)throw error;
        const data=ctx.getImageData(0,0,960,540).data,totals=[0,0,0];
        let difference=0;
        for(let i=0;i<data.length;i+=4)for(let c=0;c<3;c++){totals[c]+=data[i+c];difference+=Math.abs(data[i+c]-original[i+c]);}
        return {difference,totals,center:[...ctx.getImageData(400,270,1,1).data]};
      };
      const levels=[0,1,2,3,50,100].map(render);
      s.clearRect(0,0,960,540);s.fillRect(300,100,200,340);
      shaderInto(ctx,src,RGB_SPLIT,{id:'alpha',knobs:[1]});
      return {levels,clear:[...ctx.getImageData(100,270,1,1).data],fringe:[...ctx.getImageData(285,270,1,1).data]};
    });
    assert.equal(metrics.levels[0].difference,0,'Zero is an exact pass-through');
    for(const [i,amount] of [1,2,3,50,100].entries()){
      const {difference,totals,center}=metrics.levels[i+1];
      assert.ok(difference>0,`RGB ${amount} separates the channels`);
      assert.ok(difference>metrics.levels[i].difference,`RGB ${amount} increases smoothly`);
      assert.ok(Math.max(...totals)-Math.min(...totals)<2000,`RGB ${amount} preserves channel energy, not a red wash`);
      assert.deepEqual(center,[255,255,255,255],`RGB ${amount} preserves white interiors`);
    }
    assert.equal(metrics.clear[3],0,'Transparent background stays transparent');
    assert.ok(metrics.fringe[0]>150&&metrics.fringe[1]===0&&metrics.fringe[2]===0&&metrics.fringe[3]>0,'Shifted red fringe survives transparency');
    const scene={format:'audiograph-pro',version:21,settings:{ground:{enabled:false}},layers:[{id:'L',name:'RGB',visible:true,opacity:1,blend:'source-over',nodes:[
      {id:'text',type:'plainText',props:{},x:0,y:0},{id:'glitch',type:'glitch',props:{react:'always',amount:100,slices:0,blocks:0,stutter:0,rgb:0},x:300,y:0},
      {id:'out',type:'output',props:{},x:600,y:0}],edges:[{from:'text',out:'image',to:'glitch',input:'image'},{from:'glitch',out:'image',to:'out',input:'image'}]}]};
    await page.evaluate(p=>{pro.pause(true);pro.dissolve(false);pro.importProject(p);},scene);
    const samples=await page.evaluate(()=>{
      return [0,1,2,3,50].map(rgb=>{
        pro.setProperty('glitch','rgb',rgb);pro.draw();
        const canvas=document.querySelector('#preview');
        const data=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data,totals=[0,0,0];
        let hash=0;
        for(let i=0;i<data.length;i+=4)for(let c=0;c<3;c++){totals[c]+=data[i+c];hash=(hash*31+data[i+c])>>>0;}
        return {totals,hash};
      });
    });
    assert.notEqual(samples[1].hash,samples[0].hash,'The Glitch node applies RGB 1');
    for(const {totals} of samples)assert.ok(Math.max(...totals)-Math.min(...totals)<Math.max(...totals)*.01,
      `The actual Glitch node preserves all three channels within alpha quantization: ${JSON.stringify(samples)}`);
    assert.deepEqual(await page.evaluate(()=>pro.stats().errors),[]);
    assert.deepEqual(errors,[]);
    console.log('ok - RGB split at 0, 1, 2, 3, 50, 100; balanced channels and alpha; actual Glitch node');
  }finally{await browser?.close();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');

const props={mode:'arranged',count:7,size:90,spacing:90,overlap:40,variation:40,seed:12,
  curvature:55,softness:80,rounding:25,complexity:4,elongation:140,smoothness:85,
  repetition:1,repeatScale:78,repeatRotate:0,fill:'linear',gradientAngle:45,gradientSpread:65,
  speed:.35,morph:55,drift:30,rotation:25,rotate:0,sound:85,growth:55,smooth:65};
const signal=v=>({bands:{bass:v,mids:v*.7,high:v*.3,full:v},beat:0,pulse:0});
function recorder(){
  const calls=[],ctx={};
  for(const name of ['save','restore','translate','rotate','scale','beginPath','moveTo','lineTo','bezierCurveTo','closePath','fill'])
    ctx[name]=(...args)=>{assert.ok(args.every(Number.isFinite),name+' has finite coordinates');calls.push([name,...args]);};
  for(const name of ['createLinearGradient','createRadialGradient'])
    ctx[name]=(...args)=>{assert.ok(args.every(Number.isFinite));calls.push([name,...args]);return {
      addColorStop:(u,c)=>{assert.ok(u>=0&&u<=1);calls.push(['stop',u,c]);}
    };};
  Object.defineProperty(ctx,'fillStyle',{set:v=>calls.push(['color',typeof v==='string'?v:'gradient'])});
  return {ctx,calls};
}
(async()=>{
  const {createPainting,advancePainting,renderPainting}=await import(pathToFileURL(path.resolve(__dirname,'../pro/shape-painting.js')));
  const draw=(p,s=createPainting(),mods={})=>{
    const r=recorder();renderPainting(r.ctx,960,540,s,p,mods);return r.calls;
  };
  const render=draw(props);
  assert.deepEqual(render,draw(props),'same seed and state reproduce exactly');
  assert.notDeepEqual(render,draw({...props,seed:13}),'seed changes composition');
  for(const mode of ['arranged','nested','ribbons']){
    for(const extreme of [
      {count:1,softness:0,rounding:0,smoothness:0,fill:'solid',gradientSpread:0},
      {count:48,repetition:8,size:150,elongation:400,complexity:12,repeatScale:25,fill:'radial'}]){
      const commands=draw({...props,mode,...extreme});
      assert.equal(commands.filter(c=>c[0]==='fill').length,extreme.count*(extreme.repetition||1));
    }
  }
  const moving=createPainting();for(let i=0;i<90;i++)advancePainting(moving,props,signal(.9),1/60);
  assert.notDeepEqual(draw(props,moving),render,'sound and time change silhouettes');
  const zero={...props,sound:0,speed:0},silent=createPainting(),loud=createPainting();
  for(let i=0;i<60;i++){advancePainting(silent,zero,signal(0),1/60);advancePainting(loud,zero,signal(1),1/60);}
  assert.deepEqual(draw(zero,silent),draw(zero,loud),'zero response and speed hold the composition');
  const frozen=JSON.stringify(moving);advancePainting(moving,props,signal(0),0);
  assert.equal(JSON.stringify(moving),frozen,'paused updates do not advance motion or smoothing');
  const jitter=p=>{
    const s=createPainting();let total=0,prev=0;
    for(let i=0;i<120;i++){advancePainting(s,p,signal(i%2),1/60);total+=Math.abs(s.bands[0]-prev);prev=s.bands[0];}
    return total;
  };
  assert.ok(jitter(props)<jitter({...props,smooth:0})*.1,'smoothing reduces alternating audio jitter');
  const p={...props,morph:0,drift:0,rotation:0,sound:0},a=createPainting(),b=createPainting();b.phase=10;
  for(const mode of ['arranged','nested','ribbons'])assert.deepEqual(draw({...p,mode},a),draw({...p,mode},b),'zero motion amounts freeze '+mode);
  const solid=draw({...props,fill:'solid'},{...createPainting()},{_colorMode:'solid',_solidColor:'#f12233'});
  assert.ok(solid.filter(c=>c[0]==='color').every(c=>c[1]==='rgba(241,34,51,1)'),'solid Palette fills every shape');
  const alpha=draw({...props,fill:'solid'},{...createPainting()},{_toneStops:['#ff000000','#ff000000']});
  assert.ok(alpha.filter(c=>c[0]==='color').every(c=>c[1]==='rgba(255,0,0,0)'),'Palette alpha survives');
  console.log('Shape Painting renderer tests passed');
})().catch(error=>{console.error(error);process.exitCode=1;});

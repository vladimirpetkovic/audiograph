// Persistent silhouettes share a compositional field; sound bends it without reseeding it.
const TAU=Math.PI*2,clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t;
const hash=(seed,i,k=0)=>{
  let v=(seed^Math.imul(i+1,374761393)^Math.imul(k+1,668265263))>>>0;
  v=Math.imul(v^(v>>>13),1274126177);return ((v^(v>>>16))>>>0)/4294967296;
};
export function createPainting(){
  return {phase:0,time:0,bands:[0,0,0,0],follow:[0,0,0,0],beat:0,drops:[]};
}
export function advancePainting(s,p,sig,dt){
  const h=clamp(dt,0,.1),b=sig.bands||{},raw=[b.bass||0,b.mids||0,b.high||0,b.full||0],
    tau=(p.smooth/100)**2*.8,a=tau>0?1-Math.exp(-h/(tau*.5)):1;
  if(h===0)return;
  for(let i=0;i<4;i++){
    const v=clamp(raw[i]);
    s.follow[i]+=a*(v-s.follow[i]);s.bands[i]+=a*(s.follow[i]-s.bands[i]);
  }
  s.phase+=h*p.speed;s.time+=h;
  for(const d of s.drops)d.age+=h;
  s.drops=s.drops.filter(d=>d.age<4);
  if(sig.beat!==s.beat){
    s.beat=sig.beat;
    if(sig.beat>0)s.drops.unshift({x:(hash(p.seed,sig.beat,7)-.5)*1.3,y:(hash(p.seed,sig.beat,8)-.5)*1.3,age:0,gain:.5+clamp(sig.pulse||0)*.5});
  }
  s.drops.length=Math.min(s.drops.length,20);
}
export function paintingPond(s,p,mods,w,h,time){
  const rain=mods._waterRain||0,step=rain>0?Math.floor(time*(.2+rain/30)):-1,
    recent=rain>0?Array.from({length:5},(_,i)=>{
      const age=(time-(step-i)/(.2+rain/30));
      return {x:(hash(p.seed,step-i,9)-.5)*1.5,y:(hash(p.seed,step-i,10)-.5)*1.5,age,gain:.35};
    }).filter(d=>d.age>=0&&d.age<4):[],
    drops=mods._waterSrc==='centre'?[{x:0,y:0,age:time%2,gain:.7}]:[...s.drops,...recent];
  return {ax:w/Math.min(w,h),ay:h/Math.min(w,h),o:{len:(mods._waterLen??40)/100,speed:(mods._waterSpeed??60)/100,life:2,rings:3},
    list:drops.slice(0,28).flatMap(d=>[d.x,d.y,d.age,d.gain])};
}
function palette(mods){
  const stops=mods._colorMode==='solid'?[mods._solidColor||'#ffffff']:
    mods._colorMode==='simpleramp'?mods._simpleStops:mods._toneStops;
  return (stops?.length?stops:['#32343a','#9297a2','#f3f2ed']).map(c=>{
    if(!/^#[\da-f]{6}([\da-f]{2})?$/i.test(c))throw Error('Shape Painting: invalid palette color');
    return [parseInt(c.slice(1,3),16),parseInt(c.slice(3,5),16),parseInt(c.slice(5,7),16),c.length===9?parseInt(c.slice(7,9),16)/255:1];
  });
}
function sample(stops,t){
  const u=clamp(t)*(stops.length-1),i=Math.floor(u),a=stops[i],b=stops[Math.min(i+1,stops.length-1)],f=u-i;
  return `rgba(${Math.round(mix(a[0],b[0],f))},${Math.round(mix(a[1],b[1],f))},${Math.round(mix(a[2],b[2],f))},${mix(a[3],b[3],f)})`;
}
function fill(ctx,stops,p,u,r){
  if(p.fill==='solid'||stops.length===1)return sample(stops,u);
  const angle=p.gradientAngle*Math.PI/180,span=p.gradientSpread/100,
    lo=u*(1-span),hi=lo+span,d=r*Math.max(.05,span),
    grad=p.fill==='radial'?ctx.createRadialGradient(-Math.cos(angle)*r*.3,-Math.sin(angle)*r*.3,0,0,0,r*1.7):
      ctx.createLinearGradient(-Math.cos(angle)*d,-Math.sin(angle)*d,Math.cos(angle)*d,Math.sin(angle)*d);
  for(let i=0;i<=16;i++)grad.addColorStop(i/16,sample(stops,mix(lo,hi,i/16)));
  return grad;
}
function path(ctx,pts,smooth){
  ctx.beginPath();ctx.moveTo(...pts[0]);
  for(let i=0;i<pts.length;i++){
    const a=pts[(i+pts.length-1)%pts.length],b=pts[i],c=pts[(i+1)%pts.length],d=pts[(i+2)%pts.length];
    if(smooth<=0)ctx.lineTo(...c);
    else ctx.bezierCurveTo(b[0]+(c[0]-a[0])*smooth/6,b[1]+(c[1]-a[1])*smooth/6,
      c[0]-(d[0]-b[0])*smooth/6,c[1]-(d[1]-b[1])*smooth/6,...c);
  }
  ctx.closePath();
}
function contour(p,s,i,r,amp){
  const seed=p.seed,t=s.phase*p.morph/100,soft=p.softness/100,curve=p.curvature/100,
    sides=Math.round(p.complexity),phase=hash(seed,i,0)*TAU,
    stretch=p.elongation/100*(1+(hash(seed,i,5)-.5)*p.variation/100*.8),
    audio=s.bands.map(v=>clamp(v*amp)*p.sound/100),morph=p.morph/100,
    bend=curve*(.3+morph*(.12+audio[1]*.22)),pts=[],
    samples=sides*2*Math.ceil(mix(12,96,p.smoothness/100)/(sides*2));
  for(let k=0;k<samples;k++){
    const a=k/samples*TAU,segment=TAU/sides,local=((a+segment/2)%segment)-segment/2,
      polygon=Math.cos(Math.PI/sides)/Math.cos(local),
      round=mix(polygon,1,p.rounding/100),
      field=1+bend*Math.cos(2*a+phase+t*.45)+bend*.5*Math.sin(3*a-phase*.7-t*.32)+
        audio[2]*morph*.045*Math.sin(sides*a+t*.35),
      radius=r*mix(round,field,soft);
    pts.push([Math.cos(a)*radius*Math.sqrt(stretch),Math.sin(a)*radius/Math.sqrt(stretch)]);
  }
  return pts;
}
function ribbon(p,s,i,w,h,r,amp){
  const t=s.phase*p.morph/100,curve=p.curvature/100,m=p.morph/100,sound=p.sound/100,
    bend=curve*(.35+.25*m*Math.sin(t*.32)+clamp(s.bands[1]*amp)*sound*m*.4),
    phase=hash(p.seed,i,1)*.45,centres=[],top=[],bottom=[],N=48,
    soft=1-(1-p.softness/100)*(1-p.rounding/100),segments=Math.round(p.complexity),
    y=u=>Math.sin(u*Math.PI*1.5+t*.15+phase)*h*bend*.35+
      Math.sin(u*Math.PI*3-t*.2)*h*curve*.035*m;
  for(let k=0;k<=N;k++){
    const u=k/N,a=Math.floor(u*segments)/segments,b=Math.min(1,a+1/segments),
      straight=mix(y(a),y(b),(u-a)*segments);
    centres.push([(u-.5)*w*.8,mix(straight,y(u),soft)]);
  }
  const normals=[];
  for(let k=0;k<=N;k++){
    const a=centres[Math.max(0,k-1)],b=centres[Math.min(N,k+1)],d=Math.hypot(b[0]-a[0],b[1]-a[1]),
      n=[-(b[1]-a[1])/d,(b[0]-a[0])/d],width=r*(.78+.22*Math.sin(k/N*Math.PI+t*.2));
    normals.push({n,width});top.push([centres[k][0]+n[0]*width,centres[k][1]+n[1]*width]);
    bottom.push([centres[k][0]-n[0]*width,centres[k][1]-n[1]*width]);
  }
  const cap=(k,end)=>{
    const {n,width}=normals[k],a=Math.atan2(n[1],n[0]),c=centres[k];
    return Array.from({length:8},(_,j)=>{const angle=a+(end?-1:1)*(j+1)/9*Math.PI;
      return [c[0]+Math.cos(angle)*width,c[1]+Math.sin(angle)*width];});
  };
  const stretch=Math.sqrt(p.elongation/100);
  return [...top,...cap(N,true),...bottom.reverse(),...cap(0,false).reverse()].map(([x,y])=>[x*stretch,y/stretch]);
}
function composition(ctx,w,h,s,p,mods,amp){
  const count=Math.round(p.count),reps=Math.round(p.repetition),stops=palette(mods),
    extent=Math.min(w,h)*p.size/100,t=s.phase,variation=p.variation/100,drift=p.drift/100,
    audio=s.bands.map(v=>clamp(v*amp)*p.sound/100),grow=1+audio[0]*p.growth/100*.55,
    cols=Math.ceil(Math.sqrt(count*w/h)),rows=Math.ceil(count/cols),
    spacing=p.spacing/100,overlap=p.overlap/100,progress=p.repeatScale/100,
    rotate=p.rotate*Math.PI/180+Math.sin(t*.18)*p.rotation/100*.35;
  ctx.translate(w/2+(mods._offX||0)*w/200,h/2+(mods._offY||0)*h/200);
  ctx.rotate(rotate+((mods._rotation||0)+(mods._spin||0)*(mods._spinDir??1)*(mods._speed??1)*s.time*30)*Math.PI/180);
  const zoom=(mods._zoom??100)/100;
  ctx.scale(zoom*(mods._flipH?-1:1),zoom*(mods._flipV?-1:1));
  const item=(i,j,x,y,r,u,isRibbon=false)=>{
    const identity=p.mode==='nested'?j:i,phase=hash(p.seed,identity,2)*TAU,
      scale=1+(hash(p.seed,identity,3)-.5)*variation*1.1,
      motion=t*.3+phase*.2,
      dx=extent*drift*.07*(Math.sin(motion)+audio[1]*.5*Math.cos(motion*.7)),
      dy=extent*drift*.07*Math.cos(motion*.83),
      angle=(hash(p.seed,identity,4)-.5)*variation*.45+j*p.repeatRotate*Math.PI/180;
    ctx.save();ctx.translate(x+dx,y+dy);ctx.rotate(angle);r*=scale*grow;
    const pts=isRibbon?ribbon(p,s,identity,extent,extent,r,amp):contour(p,s,identity,r,amp);
    path(ctx,pts,p.smoothness/100);ctx.fillStyle=fill(ctx,stops,p,u,r);ctx.fill();ctx.restore();
  };
  if(p.mode==='nested'){
    const rc=Math.ceil(Math.sqrt(reps)),rr=Math.ceil(reps/rc),cell=extent/Math.max(rc,rr);
    for(let j=0;j<reps;j++)for(let i=0;i<count;i++){
      const u=count===1?.5:i/(count-1),r=cell*.42*(1-u*.82),
        x=((j%rc)-(rc-1)/2)*cell*spacing,y=(Math.floor(j/rc)-(rr-1)/2)*cell*spacing;
      item(i,j,x+u*cell*overlap*.12,y-u*cell*overlap*.08,r*Math.pow(progress,j),u);
    }
  }else if(p.mode==='ribbons'){
    const radius=extent/(count+1)*(.3+overlap*.65);
    for(let j=0;j<reps;j++)for(let i=0;i<count;i++){
      const u=count===1?.5:i/(count-1);
      ctx.save();ctx.scale(Math.pow(progress,j),Math.pow(progress,j));
      item(i,j,0,(u-.5)*extent*.75*spacing,radius,u,true);ctx.restore();
    }
  }else{
    const aspect=w/h,cell=Math.min(extent*Math.sqrt(aspect)/cols,extent/Math.sqrt(aspect)/rows),
      radius=cell*(.38+overlap*.32);
    for(let i=0;i<count;i++){
      const u=count===1?.5:i/(count-1),row=Math.floor(i/cols),inRow=Math.min(cols,count-row*cols),
        x=(i%cols-(inRow-1)/2)*cell*spacing+(hash(p.seed,i,6)-.5)*cell*variation*.25,
        y=(row-(rows-1)/2)*cell*spacing+(hash(p.seed,i,7)-.5)*cell*variation*.25;
      for(let j=0;j<reps;j++)item(i,j,x+j*cell*overlap*.08,y-j*cell*overlap*.06,radius*Math.pow(progress,j),clamp(u+j*.13));
    }
  }
}
export function renderPainting(ctx,w,h,s,p,mods={},amp=1){
  ctx.save();
  try{
    const mode=mods._symmetryMode||'none',copies=/^r[3468]$/.test(mode)?+mode.slice(1):1,
      draw=()=>composition(ctx,w,h,s,p,mods,amp);
    for(let i=0;i<copies;i++){
      ctx.save();ctx.translate(w/2,h/2);ctx.rotate(i*TAU/copies);ctx.translate(-w/2,-h/2);draw();ctx.restore();
    }
    if(['x','y','xy'].includes(mode)||mods._mirrorOn){
      const flips=mode==='xy'?[[true,false],[false,true],[true,true]]:mode==='y'?[[false,true]]:[[true,false]];
      for(const [x,y] of flips){ctx.save();ctx.translate(x?w:0,y?h:0);ctx.scale(x?-1:1,y?-1:1);draw();ctx.restore();}
    }
  }finally{ctx.restore();}
}

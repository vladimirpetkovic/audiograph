const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const RAD=Math.PI/180;
export const LANDSCAPES={ocean:0,iceField:1,grassField:2,mountains:3};
const SWELL_COUNT=4,SWELL_LIFE=2.6;

export function advanceLandscape(state,p,signal,dt,time,kind){
  const b=signal.bands,values=[b.bass,b.mids,b.high,signal.pulse||0];
  const ocean=kind===LANDSCAPES.ocean;
  if(!state.audio||time<state.time){
    state.audio=[0,0,0,0];state.phase=0;delete state.ocean;
  }
  if(ocean)state.ocean??={floor:0,count:0,beat:signal.beat,hit:-Infinity,sets:[]};
  state.time=time;
  if(dt>0){
    const tau=.045+(p.smooth/100)**2*.75;
    values.forEach((value,i)=>{
      const x=state.audio[i],rate=value>x?1:.48;
      state.audio[i]+=(clamp(value,0,1)-x)*(1-Math.exp(-dt*rate/tau));
    });
    state.phase+=dt*p.speed/100;
    if(ocean){
      const o=state.ocean,bass=clamp(b.bass,0,1),rise=bass-o.floor;
      const beat=signal.beat!==o.beat&&values[3]>.2&&bass>.08;
      const onset=rise>Math.max(.075,o.floor*.20)&&bass>.13;
      o.beat=signal.beat;
      o.floor+=rise*(1-Math.exp(-dt/(rise>0?.23:.56)));
      o.sets=o.sets.filter(set=>state.phase-set.start<SWELL_LIFE);
      if(p.speed>0&&time-o.hit>.36&&(beat||onset)){
        const i=o.count++,lane=((p.seed*.137+i*.618034)%1-.5)*32;
        o.hit=time;
        o.sets.push({start:state.phase,x:lane,strength:.68+.85*bass+.62*clamp(rise*3,0,1),angle:lane*.019});
        if(o.sets.length>SWELL_COUNT)o.sets.shift();
      }
    }
  }
  return state;
}

const COMMON=`
precision highp float;
precision highp int;
uniform int uKind;
uniform vec4 uSound;
uniform vec4 uSwell[${SWELL_COUNT}]; // age, lane, amplitude, angle
uniform vec4 uWeather; // haze, clouds, motion, seed
uniform float uTime;
uniform vec3 uEye,uRight,uUp,uForward,uSun;
uniform vec2 uLens;

vec2 hash2(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)+fract(uWeather.w*.017)*.89);
  q+=dot(q,q.yzx+33.33);
  return fract((q.xx+q.yz)*q.zy);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash2(i).x,hash2(i+vec2(1,0)).x,f.x),
    mix(hash2(i+vec2(0,1)).x,hash2(i+vec2(1)).x,f.x),f.y);
}
float fbm(vec2 p){
  mat2 turn=mat2(.8,.6,-.6,.8);
  float a=.54,v=0.;
  for(int i=0;i<4;i++){v+=a*noise(p);p=turn*p*2.04+12.7;a*=.48;}
  return v;
}
vec3 swell(vec2 p,vec2 k,float phase,float height){
  float a=dot(p,k)-phase,s=cos(a);
  return height*vec3(s+.19*cos(2.*a),-k*(sin(a)+.38*sin(2.*a)));
}
vec3 ocean(vec2 p){
  float t=uTime,seed=fract(uWeather.w*.017)*6.28;
  float band=dot(p,vec2(.111,-.049))+t*.23+seed;
  float lens=.5+.5*cos(band);
  float group=.23+.77*lens*lens;
  vec3 wave=swell(p,vec2(.094,.31),t*2.6+seed,.34)
    +swell(p,vec2(-.176,.199),t*1.45,.25)
    +swell(p,vec2(.26,.48),t*3.35,.097+.08*uSound.y);
  vec3 deep=swell(p,vec2(.059,.238),t*2.02+seed,.43+2.2*pow(uSound.x,1.22));
  wave+=vec3(group*deep.x,group*deep.yz-.77*lens*sin(band)*vec2(.111,-.049)*deep.x);
  // Wake packets travel through the swell and die out without changing the base water level.
  for(int i=0;i<${SWELL_COUNT};i++){
    vec4 s=uSwell[i];
    if(s.z<=0.)continue;
    vec2 across=vec2(cos(s.w),-sin(s.w)),along=across.yx*vec2(-1.,1.);
    vec2 d=p-vec2(s.y,-26.),local=vec2(dot(d,across),dot(d,along)-s.x*12.);
    vec2 q=local*vec2(.072,.111);
    float fade=smoothstep(0.,.14,s.x)*(1.-smoothstep(1.05,${SWELL_LIFE},s.x));
    float gain=exp(-dot(q,q))*fade*s.z;
    vec3 crest=swell(vec2(local.x,local.y-.014*local.x*local.x),vec2(0.,.43),0.,1.);
    vec2 alongSlope=along-.028*local.x*across;
    wave+=gain*vec3(crest.x,crest.z*alongSlope-2.*crest.x*(q.x*.072*across+q.y*.111*along));
  }
  return uWeather.z*wave;
}
float meadow(vec2 p){
  return 1.65*sin(p.x*.056+p.y*.017)*cos(p.y*.053)
    +1.15*sin(p.x*.025-p.y*.068)+3.3*(noise(p*.027)-.5);
}
float mountain(vec2 p){
  float d=length(p),mass=smoothstep(16.,105.,d);
  float t=uTime*.13,shift=uWeather.z*(.25+uSound.x*.85);
  vec2 q=p+shift*vec2(4.*sin(t+p.y*.012),3.2*cos(t*.8+p.x*.018));
  vec2 ridgeQ=vec2(q.x*.017+q.y*.009,q.y*.020-q.x*.004);
  float ridge=1.-abs(2.*noise(ridgeQ+vec2(5.,2.))-1.);
  float strata=fbm(q*.037+10.);
  return 1.55*meadow(p)+mass*((5.+43.*pow(ridge,3.4))*smoothstep(.18,.66,noise(q*.009+4.))
    +16.*pow(strata,1.7))*(1.+shift*.21*sin(p.x*.018-p.y*.015+t));
}
float terrain(vec2 p){
  if(uKind==1)return .15*sin(p.y*.23+p.x*.14)+.36*(noise(p*.079)-.5);
  if(uKind==2)return meadow(p);
  return mountain(p);
}
vec4 project(vec3 p){
  vec3 d=p-uEye;
  float z=dot(d,uForward);
  return vec4(dot(d,uRight)/uLens.x,dot(d,uUp)/uLens.y,z*1.00036-.30,z);
}
vec3 skyBase(vec3 dir){
  float y=max(0.,dir.y),warm=1.-smoothstep(.025,.58,uSun.y);
  vec3 rim=mix(vec3(.66,.79,.84),vec3(.94,.68,.44),warm*.82);
  if(uKind==1)rim=mix(rim,vec3(.67,.77,.87),.45);
  vec3 zen=mix(vec3(.13,.36,.62),vec3(.17,.25,.43),warm*.8);
  float light=max(0.,dot(dir,uSun));
  return mix(rim,zen,1.-exp(-y*2.8))+vec3(.32,.185,.081)*pow(light,12.)*(.32+.68*warm);
}
vec3 sky(vec3 dir){
  float light=max(0.,dot(dir,uSun));
  vec3 c=skyBase(dir);
  vec2 q=dir.xz/(max(dir.y,0.)+.18)*1.48+vec2(uTime*.022,-uTime*.008);
  float cloud=smoothstep(.61-uWeather.y*.29,.77-uWeather.y*.25,fbm(q));
  cloud*=smoothstep(.025,.2,dir.y)*smoothstep(0.,.18,uWeather.y);
  c=mix(c,mix(vec3(.49,.57,.67),vec3(.99,.87,.71),.32+.68*pow(light,4.)),cloud*.86);
  return c+vec3(1.,.79,.50)*(smoothstep(.99945,.99973,light)*1.1+.11*pow(light,80.));
}
vec3 aerial(vec3 c,vec3 d,float kind){
  vec3 dir=normalize(d);
  float density=(.0014+uWeather.x*.013)*kind;
  return mix(c,skyBase(dir),1.-exp(-length(d)*density));
}
`;
const SKY_V=`#version 300 es
out vec2 vPos;
void main(){
  vPos=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;
  gl_Position=vec4(vPos,0,1);
}`;
const SKY_F=`#version 300 es
${COMMON}
in vec2 vPos;out vec4 outColor;
void main(){
  vec3 dir=normalize(uForward+vPos.x*uLens.x*uRight+vPos.y*uLens.y*uUp);
  outColor=vec4(sky(dir),1.);
}`;
const LAND_V=`#version 300 es
${COMMON}
layout(location=0)in vec2 aPosition;
out vec3 vWorld;
out vec2 vSlope;
void main(){
  vec3 water=uKind==0?ocean(aPosition):vec3(terrain(aPosition),0.,0.);
  vWorld=vec3(aPosition.x,water.x,aPosition.y);
  vSlope=water.yz;
  if(uKind==3){
    float stepSize=max(1.1,length(aPosition)*.038);
    vSlope=(vec2(mountain(aPosition+vec2(stepSize,0)),mountain(aPosition+vec2(0,stepSize)))-vWorld.y)/stepSize;
  }
  gl_Position=project(vWorld);
}`;
const LAND_F=`#version 300 es
${COMMON}
in vec3 vWorld;in vec2 vSlope;out vec4 outColor;

vec2 iceCracks(vec2 p){
  vec2 base=floor(p),f=fract(p),near=vec2(0),site=vec2(0);
  float best=9.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 cell=vec2(x,y),d=cell+.15+.7*hash2(base+cell)-f;
    float l=dot(d,d);if(l<best){best=l;near=d;site=cell;}
  }
  float edge=9.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
    vec2 offset=vec2(x,y);if(x==0&&y==0)continue;
    vec2 cell=site+offset,d=cell+.15+.7*hash2(base+cell)-f;
    edge=min(edge,dot(.5*(near+d),normalize(d-near)));
  }
  return vec2(edge,hash2(base+site).x);
}
void main(){
  vec2 p=vWorld.xz;
  vec3 delta=vWorld-uEye,V=normalize(-delta),N=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
  if(N.y<0.)N=-N;
  if(uKind==3)N=normalize(mix(N,normalize(vec3(-vSlope.x,1.,-vSlope.y)),.76));
  float d=length(delta),diff=max(0.,dot(N,uSun)),detail=1.-smoothstep(70.,210.,d);
  vec3 c;
  if(uKind==0){
    float q=noise(p*.22+uTime*.11);
    float a=dot(p,vec2(2.41,1.19))-uTime*2.2+q*4.,b=dot(p,vec2(-1.1,3.1))+uTime*1.95-q*3.;
    vec2 ripple=(vec2(2.41,1.19)*cos(a)+vec2(-1.1,3.1)*cos(b))*.020*detail*(.8+uSound.y*.7);
    vec2 slope=mix(vSlope,-N.xz/max(.1,N.y),smoothstep(65.,170.,d))+ripple;
    N=normalize(vec3(-slope.x,1.,-slope.y));
    float f=.045+.90*pow(1.-max(dot(N,V),0.),3.8),glint=max(0.,dot(reflect(-uSun,N),V));
    vec3 refl=reflect(-V,N);refl.y=abs(refl.y);
    vec3 sea=mix(vec3(.025,.14,.19),vec3(.084,.38,.42),clamp(vWorld.y*.34+.44,0.,1.));
    c=mix(sea,sky(refl)*vec3(.91,.96,1.),f);
    c+=vec3(1.,.77,.47)*(.16*pow(glint,18.)+.68*pow(glint,150.));
    float crest=vWorld.y,fleck=noise(p*.94+vec2(0.,uTime*.21));
    float foam=smoothstep(.85,1.48,crest+(uSound.z*.32)+fleck*.32)*smoothstep(.30,.65,fleck);
    c=mix(c,vec3(.76,.91,.90),foam*detail*.83);
  }else if(uKind==1){
    float grain=fbm(p*.22),vein=fbm(p*.071+12.);
    vec2 crack=iceCracks(p*.125+vec2(grain,vein)*.46);
    float surge=.5+.5*cos(length(p-vec2(4.,-24.))*.31-uTime*2.2);
    float stress=clamp((uSound.w*.85+uSound.x*.55)*uWeather.z,0.,1.);
    float open=smoothstep(.18,.72,surge*.48+stress*.63-.12*crack.y);
    float width=.009+.052*stress*open,aa=min(.018,fwidth(crack.x));
    float visibility=1.-smoothstep(48.,155.,d);
    float split=(1.-smoothstep(width,width+.009+aa,crack.x))*visibility;
    float lip=(1.-smoothstep(width+.014,width+.053+aa,crack.x))*visibility;
    vec3 slate=mix(vec3(.10,.32,.44),vec3(.52,.77,.84),smoothstep(.19,.7,grain+crack.y*.16));
    slate=mix(slate,vec3(.85,.91,.92),smoothstep(.45,.77,vein)*.93);
    c=slate*(.81+.26*diff)+skyBase(reflect(-V,N))*.19;
    c=mix(c,vec3(.76,.90,.95),lip*.81);
    c=mix(c,mix(vec3(.12,.30,.39),vec3(.015,.071,.117),stress*open),split*.96);
  }else if(uKind==2){
    float valley=fbm(p*.068),grain=noise(p*.82);
    c=mix(vec3(.101,.164,.060),vec3(.42,.49,.18),clamp(valley*.96+grain*.23,0.,1.));
    float sweep=sin(dot(p,vec2(.26,.14))-uTime*2.3);
    c*=.55+.45*diff+.13*sweep*uWeather.z*(.42+uSound.y);
  }else{
    float rock=fbm(p*.38),band=sin(vWorld.y*2.6+p.x*.17+noise(p*.13)*5.)*.5+.5;
    vec3 stone=mix(vec3(.21,.23,.28),vec3(.49,.40,.34),rock*.72+band*.24);
    float grass=smoothstep(.67,.96,N.y)*(1.-smoothstep(3.,16.,vWorld.y));
    stone=mix(stone,mix(vec3(.19,.235,.155),vec3(.36,.37,.23),rock),grass);
    float snow=smoothstep(24.,33.,vWorld.y+rock*6.+N.y*4.)*smoothstep(.32,.74,N.y);
    stone=mix(stone,vec3(.82,.87,.89),snow);
    c=stone*(vec3(.58,.65,.78)+diff*vec3(.58,.48,.35));
  }
  outColor=vec4(aerial(c,delta,uKind==3?.53:1.),1.);
}`;
const GRASS_V=`#version 300 es
${COMMON}
out vec3 vWorld;
out vec3 vColor;
void main(){
  int i=gl_InstanceID,k=gl_VertexID;
  vec2 cell=vec2(i%192,i/192)-95.5,r=hash2(cell);
  vec2 p=(cell+(r-.5)*.98)*.51;
  float cluster=noise(p*.13);
  float h=(.29+r.y*.61)*(.75+cluster*.7);
  float u=k>=4?1.:k>=2?.52:0.,side=k==4?0.:k%2==0?-1.:1.;
  float wind=dot(p,vec2(.20,.16))-uTime*2.45;
  float gust=(.50+.35*sin(wind)+.15*sin(wind*.52+1.3))*uWeather.z*(.57+uSound.y*.94+uSound.x*.34);
  float angle=r.x*6.283185;
  vec2 across=vec2(cos(angle),sin(angle)),bend=vec2(.78,.47)*(gust*h*.95)+across*(r.y-.5)*h*.4;
  vec2 pos=p+across*(side*(1.-u)*(.045+.034*r.y))+bend*u*u;
  vWorld=vec3(pos.x,meadow(p)-.045+h*u*(1.-min(.3,gust*.13)*u),pos.y);
  vec3 root=vec3(.15,.20,.046),tip=mix(vec3(.36,.50,.108),vec3(.75,.67,.24),r.x*cluster);
  vColor=mix(root,tip,u)*(.73+.36*max(0.,dot(vec3(across.x,.25,across.y),uSun)));
  gl_Position=project(vWorld);
}`;
const GRASS_F=`#version 300 es
${COMMON}
in vec3 vWorld;in vec3 vColor;out vec4 outColor;
void main(){outColor=vec4(aerial(vColor,vWorld-uEye,1.),1.);}`;

function program(gl,vertex,fragment){
  function compile(type,source){
    const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){
      const error=gl.getShaderInfoLog(shader);gl.deleteShader(shader);throw Error(error);
    }
    return shader;
  }
  const p=gl.createProgram(),vs=compile(gl.VERTEX_SHADER,vertex),fs=compile(gl.FRAGMENT_SHADER,fragment);
  gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);gl.deleteShader(vs);gl.deleteShader(fs);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
  const names=['Kind','Time','Sound','Weather','Eye','Right','Up','Forward','Sun','Lens'];
  return {p,swell:gl.getUniformLocation(p,'uSwell[0]'),u:Object.fromEntries(names.map(k=>[k,gl.getUniformLocation(p,'u'+k)]))};
}

function mesh(gl,mountainMesh=false){
  const axis=[];
  for(let i=-112;i<=112;i++){
    const j=Math.abs(i);
    const distance=mountainMesh
      ?j<=92?j*1.55:142.6+10*(Math.exp((j-92)*.205)-1)
      :j<=64?j*.56:35.84+2.2*(Math.exp((j-64)*.128)-1);
    axis.push(Math.sign(i)*distance);
  }
  const coords=[],indices=[],n=axis.length;
  for(const z of axis)for(const x of axis)coords.push(x,z);
  for(let y=0;y<n-1;y++)for(let x=0;x<n-1;x++){
    const a=y*n+x,b=a+1,c=a+n,d=c+1;
    if((x+y)%2)indices.push(a,c,b,b,c,d);else indices.push(a,c,d,a,d,b);
  }
  const vao=gl.createVertexArray();gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(coords),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
  gl.bindVertexArray(null);return {vao,count:indices.length};
}

let renderer;
function createRenderer(){
  const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl2',{alpha:false,antialias:true});
  if(!gl)throw Error('Environments need WebGL2');
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();});
  canvas.addEventListener('webglcontextrestored',()=>{if(renderer?.gl===gl)renderer=null;});
  try{
    return {gl,canvas,sky:program(gl,SKY_V,SKY_F),land:program(gl,LAND_V,LAND_F),grass:program(gl,GRASS_V,GRASS_F),mesh:mesh(gl),mountainMesh:mesh(gl,true)};
  }catch(error){throw Error('Environment renderer: '+error.message);}
}
export function drawLandscape(ctx,w,h,kind,p,state,view){
  const {gl,canvas,sky,land,grass,mesh,mountainMesh}=renderer??=createRenderer();
  if(gl.isContextLost())throw Error('Environment graphics context lost');
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  gl.viewport(0,0,w,h);gl.clear(gl.DEPTH_BUFFER_BIT);
  const yaw=(p.heading+(view?.yaw||0))*RAD,tilt=clamp(p.pitch-(view?.pit||0),-65,45)*RAD,
    right=[Math.cos(yaw),0,Math.sin(yaw)],
    up=[-Math.sin(yaw)*Math.sin(tilt),Math.cos(tilt),Math.cos(yaw)*Math.sin(tilt)],
    forward=[Math.sin(yaw)*Math.cos(tilt),Math.sin(tilt),-Math.cos(yaw)*Math.cos(tilt)],
    sunAz=p.sunHeading*RAD,sunEl=p.sunHeight*RAD,
    sun=[Math.sin(sunAz)*Math.cos(sunEl),Math.sin(sunEl),-Math.cos(sunAz)*Math.cos(sunEl)],
    eye=[(view?.px||0)*7,p.height+(view?.py||0)*1.4,kind===3?14:9],
    lens=Math.tan(p.fov*.5*RAD)/(view?.zm||1),
    sound=state.audio.map(v=>v*p.response/100);
  eye[1]=Math.max(1.4,eye[1]);
  const use=({p:shader,u})=>{
    gl.useProgram(shader);
    gl.uniform1i(u.Kind,kind);gl.uniform1f(u.Time,state.phase);gl.uniform4fv(u.Sound,sound);
    gl.uniform4f(u.Weather,p.haze/100,p.clouds/100,p.motion/100,p.seed);
    gl.uniform3fv(u.Eye,eye);gl.uniform3fv(u.Right,right);gl.uniform3fv(u.Up,up);
    gl.uniform3fv(u.Forward,forward);gl.uniform3fv(u.Sun,sun);gl.uniform2f(u.Lens,lens*w/h,lens);
  };
  gl.disable(gl.DEPTH_TEST);use(sky);gl.drawArrays(gl.TRIANGLES,0,3);
  const grid=kind===3?mountainMesh:mesh;
  gl.enable(gl.DEPTH_TEST);use(land);gl.bindVertexArray(grid.vao);
  if(kind===LANDSCAPES.ocean){
    const sets=new Float32Array(SWELL_COUNT*4);
    state.ocean?.sets.forEach(({start,x,strength,angle},i)=>sets.set([state.phase-start,x,strength*p.response/100,angle],i*4));
    gl.uniform4fv(land.swell,sets);
  }
  gl.drawElements(gl.TRIANGLES,grid.count,gl.UNSIGNED_SHORT,0);
  gl.bindVertexArray(null);
  if(kind===2){use(grass);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,5,192*192);}
  ctx.drawImage(canvas,0,0,w,h);
}

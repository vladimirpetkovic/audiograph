import {sceneProjection} from './camera.js';
import {environmentPixels} from './environment.js';

const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const RAD=Math.PI/180;
export const LANDSCAPES={ocean:0,iceField:1,grassField:2,mountains:3};
const SWELL_COUNT=4,SWELL_LIFE=2.6;
const TRANSIENT_WEIGHTS=[.61,.30,.09],GRASS_GRID=208;

export function advanceLandscape(state,p,signal,dt,time,kind){
  const b=signal.bands,values=[b.bass,b.mids,b.high,signal.pulse||0];
  const ocean=kind===LANDSCAPES.ocean;
  if(!state.audio||time<state.time){
    state.audio=[0,0,0,0];state.phase=0;delete state.ocean;delete state.previousFrame;delete state.previousRenderTime;
    state.drive={fast:[0,0,0],floor:[0,0,0],beat:signal.beat,hit:-Infinity,pulse:0,lane:0,count:0,fluxFloor:0};
  }
  if(ocean)state.ocean??={sets:[]};
  state.time=time;
  if(dt>0){
    const tau=.028+(p.smooth/100)**2*.23,drive=state.drive;
    let rise=0;
    values.forEach((value,i)=>{
      const x=state.audio[i],rate=value>x?1:.48;
      state.audio[i]+=(clamp(value,0,1)-x)*(1-Math.exp(-dt*rate/tau));
      if(i===3)return;
      drive.fast[i]+=(value-drive.fast[i])*(1-Math.exp(-dt/.032));
      drive.floor[i]+=(drive.fast[i]-drive.floor[i])*(1-Math.exp(-dt/.34));
      rise+=Math.max(0,drive.fast[i]-drive.floor[i])*TRANSIENT_WEIGHTS[i];
    });
    let energy=0;
    if(signal.wave?.length){
      for(let i=0;i<signal.wave.length;i+=8)energy+=signal.wave[i]**2;
      energy=Math.sqrt(energy/Math.ceil(signal.wave.length/8));
      const fast=drive.rms??0,slow=drive.rmsFloor??0;
      drive.rms=fast+(energy-fast)*(1-Math.exp(-dt/.037));
      drive.rmsFloor=slow+(drive.rms-slow)*(1-Math.exp(-dt/.43));
      rise=Math.max(rise,Math.max(0,drive.rms-drive.rmsFloor)*.95);
    }
    let flux=0;
    if(signal.freq?.length>48){
      const bins=drive.bins??=new Float32Array(24);
      for(let i=0;i<bins.length;i++){
        const level=signal.freq[2+i*2]/255;
        if(drive.spectrumReady)flux+=Math.max(0,level-bins[i]);
        bins[i]=level;
      }
      drive.spectrumReady=true;
      flux/=bins.length;
    }
    const fluxHit=flux>Math.max(.017,drive.fluxFloor*2.7);
    drive.fluxFloor+=(flux-drive.fluxFloor)*(1-Math.exp(-dt/.71));
    const beat=signal.beat!==drive.beat&&values[3]>.2&&Math.max(b.bass,b.mids)>.055;
    drive.beat=signal.beat;
    const cooldown=kind===LANDSCAPES.mountains?.38:ocean?.30:.23;
    const onset=!drive.above&&rise>.046;
    drive.above=rise>(drive.above?.025:.046);
    const hit=time-drive.hit>cooldown&&(beat||onset||fluxHit);
    if(hit){
      drive.hit=time;
      drive.lane=((p.seed*.137+drive.count++*.618034)%1-.5)*32;
      drive.pulse=clamp(.67+rise*2.5+energy*.75+flux*2.,.67,1.25);
    }
    drive.pulse*=Math.exp(-dt/(kind===LANDSCAPES.mountains?.69:.34));
    state.phase+=dt*p.speed/100;
    if(ocean){
      const o=state.ocean;
      o.sets=o.sets.filter(set=>state.phase-set.start<SWELL_LIFE);
      if(p.speed>0&&hit){
        const x=drive.lane;
        o.sets.push({start:state.phase,x,strength:.82+.85*b.bass+.85*drive.pulse,angle:x*.019});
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
uniform vec3 uImpact; // strength, seconds since hit, world-space lane
uniform vec4 uSwell[${SWELL_COUNT}]; // age, lane, amplitude, angle
uniform vec4 uWeather; // haze, clouds, motion, seed
uniform float uTime;
uniform vec3 uEye,uRight,uUp,uForward,uSun;
uniform vec2 uLens;
uniform vec2 uScale; // authored terrain units to scene units, shared camera distance
uniform sampler2D uHDR;
uniform vec2 uEnvironment;
uniform bool uShadows;

vec3 envLight(vec3 dir,float lod){
  float cs=cos(uEnvironment.y),sn=sin(uEnvironment.y);
  vec3 r=normalize(vec3(cs*dir.x+sn*dir.z,dir.y,-sn*dir.x+cs*dir.z));
  vec2 uv=vec2(atan(r.z,r.x)/6.283185+.5,acos(clamp(r.y,-1.,1.))/3.141593);
  return vec3(1.)-exp(-textureLod(uHDR,uv,lod).rgb*uEnvironment.x);
}
vec4 sceneDepth(float z){
  uint v=uint(round(clamp(z/512.+.5,0.,.99999994)*16777215.));
  return vec4(vec3(float((v>>16u)&255u),float((v>>8u)&255u),float(v&255u))/255.,1.);
}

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
  // Fade the short displacements before the outer grid can no longer resolve them.
  float radius=max(abs(p.x),abs(p.y)),chop=1.-smoothstep(84.,235.,radius);
  float swellDetail=1.-smoothstep(158.,410.,radius);
  vec3 wave=swell(p,vec2(.094,.31),t*2.6+seed,.34)
    +swell(p,vec2(-.176,.199),t*1.45,.25)
    +swell(p,vec2(.26,.48),t*3.35,.097+.08*uSound.y);
  vec3 deep=swell(p,vec2(.059,.238),t*2.02+seed,.43+2.2*pow(uSound.x,1.22));
  wave=chop*wave+swellDetail*vec3(group*deep.x,group*deep.yz-.77*lens*sin(band)*vec2(.111,-.049)*deep.x);
  // Wake packets travel through the swell and die out without changing the base water level.
  for(int i=0;i<${SWELL_COUNT};i++){
    vec4 s=uSwell[i];
    if(s.z<=0.)continue;
    vec2 across=vec2(cos(s.w),-sin(s.w)),along=across.yx*vec2(-1.,1.);
    vec2 d=p-vec2(s.y,-26.),local=vec2(dot(d,across),dot(d,along)-s.x*12.);
    vec2 q=local*vec2(.072,.111);
    float fade=smoothstep(-.025,.10,s.x)*(1.-smoothstep(1.05,${SWELL_LIFE},s.x));
    float gain=exp(-dot(q,q))*fade*s.z;
    vec3 crest=swell(vec2(local.x,local.y-.014*local.x*local.x),vec2(0.,.43),0.,1.);
    vec2 alongSlope=along-.028*local.x*across;
    wave+=gain*vec3(crest.x,crest.z*alongSlope-2.*crest.x*(q.x*.072*across+q.y*.111*along));
  }
  return uWeather.z*wave;
}
float meadow(vec2 p){
  return 1.55*sin(p.x*.056+p.y*.017)*cos(p.y*.053)
    +1.1*sin(p.x*.025-p.y*.068)+3.3*(noise(p*.027)-.5)+.34*noise(p*.15);
}
float grassWind(vec2 p){
  float travelling=dot(p,vec2(.29,.21))-uTime*2.1;
  float front=p.y+.32*p.x+18.-uImpact.y*25.+uImpact.z*.45;
  float gust=exp(-abs(front)*.15);
  return uWeather.z*(.13+.20*sin(travelling)+uSound.y*(.33+.39*sin(travelling*.47))
    +uImpact.x*(.66+2.7*gust));
}
const float MOUNTAIN_RELIEF=.74;
float mountain(vec2 p){
  float d=length(p),mass=smoothstep(14.,101.,d);
  float t=uTime*.13;
  float front=d-32.-uImpact.y*48.;
  float uplift=uWeather.z*(uSound.x*.16+uImpact.x*exp(-abs(front)*.020)*sin(d*.046-p.x*.019-uImpact.y*2.3));
  vec2 q=p+vec2(8.*uplift,2.1*sin(t+p.x*.012));
  q+=vec2(noise(q*.017),noise(q*.017+34.))*11.;
  vec2 ridgeQ=vec2(q.x*.017+q.y*.009,q.y*.020-q.x*.004);
  float r=2.*noise(ridgeQ+vec2(5.,2.))-1.;
  float ridge=1.04-sqrt(r*r+.0016);
  float strata=fbm(q*.067+10.);
  return MOUNTAIN_RELIEF*(1.32*meadow(p)+mass*((4.+58.*pow(ridge,3.7))*smoothstep(.19,.62,noise(q*.009+4.))
    +19.*pow(strata,1.26))*(1.+uplift*.47));
}
float terrain(vec2 p){
  if(uKind==1){
    float ring=length(p-vec2(uImpact.z,-13.))-uImpact.y*38.;
    return .028*sin(p.y*.23+p.x*.14)+.12*(noise(p*.079)-.5)
      +uImpact.x*uWeather.z*.16*exp(-abs(ring)*.094)*sin(ring*.28);
  }
  if(uKind==2)return meadow(p);
  return mountain(p);
}
vec4 project(vec3 p){
  vec3 d=p-uEye;
  float z=dot(d,uForward);
  return vec4(dot(d,uRight)/uLens.x,dot(d,uUp)/uLens.y,z*.999997-.018/uScale.x,z);
}
vec3 skyBase(vec3 dir){
  float y=max(0.,dir.y),warm=1.-smoothstep(.025,.58,uSun.y);
  vec3 rim=mix(vec3(.66,.79,.84),vec3(.94,.68,.44),warm*.82);
  if(uKind==1)rim=mix(rim,vec3(.70,.79,.87),.88);
  vec3 zen=mix(vec3(.13,.36,.62),vec3(.17,.25,.43),warm*.8);
  float light=max(0.,dot(dir,uSun));
  return mix(rim,zen,1.-exp(-y*2.8))+vec3(.32,.185,.081)*pow(light,12.)*(.32+.68*warm);
}
vec3 sky(vec3 dir){
  float light=max(0.,dot(dir,uSun));
  vec3 c=skyBase(dir);
  vec2 q=dir.xz/(max(dir.y,0.)+.16)*1.45+vec2(uTime*.022,-uTime*.008);
  float cover=.65-uWeather.y*.35,field=fbm(q+vec2(fbm(q*.81),fbm(q*.74+17.))*.64);
  float cloud=smoothstep(cover,cover+.16,field);
  float veil=smoothstep(.51,.68,fbm(q*vec2(1.13,3.2)+9.));
  float thickness=smoothstep(cover,cover+.25,field+.08*noise(q*7.));
  float lit=clamp(.38+.54*pow(light,5.)+.77*(field-fbm(q+uSun.xz*.27)),0.,1.);
  vec3 vapor=mix(vec3(.40,.48,.60),vec3(.98,.90,.77),lit);
  vapor+=vec3(.20,.16,.12)*pow(light,12.)*(1.-thickness);
  cloud*=smoothstep(.008,.17,dir.y)*smoothstep(0.,.18,uWeather.y);
  c=mix(c,vec3(.76,.78,.81),veil*uWeather.y*smoothstep(.03,.27,dir.y)*.27);
  c=mix(c,vapor,cloud*.93);
  return c+vec3(1.,.82,.58)*(smoothstep(.99963,.99984,light)*(1.-cloud)*1.18+.09*pow(light,80.));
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
in vec2 vPos;layout(location=0)out vec4 outColor;layout(location=1)out vec4 outDepth;
void main(){
  vec3 dir=normalize(uForward+vPos.x*uLens.x*uRight+vPos.y*uLens.y*uUp);
  outColor=vec4(uEnvironment.x>0.?mix(sky(dir),envLight(dir,0.),.82):sky(dir),1.);
  outDepth=sceneDepth(255.);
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
in vec3 vWorld;in vec2 vSlope;layout(location=0)out vec4 outColor;layout(location=1)out vec4 outDepth;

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
vec2 rippleSlope(vec2 k,float phase,float amplitude){
  float resolved=1.-smoothstep(.38,2.15,fwidth(phase));
  return k*(cos(phase)*amplitude*resolved);
}
void main(){
  vec2 p=vWorld.xz;
  vec3 delta=vWorld-uEye,V=normalize(-delta),N=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
  if(N.y<0.)N=-N;
  if(uKind==3)N=normalize(mix(N,normalize(vec3(-vSlope.x,1.,-vSlope.y)),.76));
  float d=length(delta),diff=max(0.,dot(N,uSun)),detail=1.-smoothstep(70.,210.,d);
  vec3 c;
  if(uKind==0){
    float t=uTime,q=noise(p*.26+t*.12),r=noise(p*.41+vec2(5.7,-t*.13));
    vec2 k=vec2(1.43,1.97),l=vec2(-1.93,1.54),m=vec2(2.78,.82),s=vec2(.52,4.12);
    vec2 ripple=rippleSlope(k,dot(p,k)-t*2.35+q*4.4,.013)
      +rippleSlope(l,dot(p,l)-t*1.91+r*4.6,.010)
      +rippleSlope(m,dot(p,m)-t*2.71+(q-r)*3.9,.008)
      +rippleSlope(s,dot(p,s)-t*3.08+r*4.3,.004);
    // Shade from the smooth wave gradient, not the normal of the rasterized triangle.
    vec2 slope=vSlope+ripple*detail*(.68+uSound.y*.48)*uWeather.z;
    N=normalize(vec3(-slope.x,1.,-slope.y));
    float f=.045+.90*pow(1.-max(dot(N,V),0.),3.8),glint=max(0.,dot(reflect(-uSun,N),V));
    vec3 refl=reflect(-V,N);refl.y=abs(refl.y);
    vec3 sea=mix(vec3(.015,.075,.115),vec3(.075,.38,.387),clamp(vWorld.y*.26+.38,0.,1.));
    sea+=vec3(.025,.125,.105)*smoothstep(.7,2.8,vWorld.y)*pow(max(0.,dot(-V,uSun)),2.);
    vec3 reflection=skyBase(refl);
    vec2 reflectionUV=refl.xz/(refl.y+.16)*1.45+vec2(uTime*.022,-uTime*.008);
    float reflectedCloud=smoothstep(.65-uWeather.y*.35,.83-uWeather.y*.35,fbm(reflectionUV))*uWeather.y;
    c=mix(sea,mix(reflection,vec3(.63,.69,.72),reflectedCloud)*vec3(.88,.97,1.),f);
    c+=vec3(1.,.77,.47)*(.18*pow(glint,21.)+.48*pow(glint,94.));
    float crest=vWorld.y,foamPatch=noise(p*.31+vec2(0.,uTime*.24));
    float foam=smoothstep(.93,1.68,crest+(uSound.z*.24)+foamPatch*.48)*smoothstep(.20,.70,foamPatch);
    if(foam*detail>.012){
      vec2 flow=p+vec2(noise(p*.97),noise(p*1.13+4.))*.73;
      float lace=fbm(flow*vec2(2.7,4.4)+vec2(uTime*.19,-uTime*.46));
      float flecks=noise(flow*vec2(5.9,10.3));
      float froth=smoothstep(.33,.65,lace*.78+flecks*.22);
      c=mix(c,mix(vec3(.46,.69,.69),vec3(.90,.95,.92),froth),foam*detail*(.46+.43*froth));
    }
  }else if(uKind==1){
    float grain=fbm(p*.28),vein=fbm(p*.072+12.);
    vec2 warp=vec2(grain,fbm(p*.22+9.));
    vec2 surfaceUV=vec2(p.x+.26*p.y,p.y-.12*p.x)*.074+(warp-.5)*.27;
    vec2 crack=iceCracks(surfaceUV);
    // Offset the buried layers along the view ray, so they don't read as lines painted on top.
    vec2 parallax=V.xz/(max(0.,V.y)+.46);
    vec2 buried=iceCracks(surfaceUV-parallax*.046);
    vec2 slivers=iceCracks((p-parallax*.85)*.26+(warp-.5)*.71);
    float ring=length(p-vec2(uImpact.z,-13.))-uImpact.y*38.;
    float stress=clamp(uWeather.z*(uSound.x*.04+uImpact.x*(.44+1.07*exp(-abs(ring)*.092))),0.,1.);
    float weakness=smoothstep(.13,.67,grain*.66+crack.y*.58);
    float spread=stress*(.55+.45*weakness);
    float pixel=length(fwidth(p)),visibility=(1.-smoothstep(49.,158.,d))*(1.-smoothstep(.43,2.,pixel));
    float aa=clamp(fwidth(crack.x),.0018,.031);
    float rimWidth=.004+.063*spread;
    float fracture=(1.-smoothstep(rimWidth,rimWidth+aa,crack.x))*visibility;
    float cloud=(1.-smoothstep(.004,.104+.055*spread,buried.x))*visibility;
    float hair=(1.-smoothstep(.002,.011+min(.017,fwidth(slivers.x)),slivers.x))*smoothstep(.28,.69,slivers.y)*visibility;
    float mottles=fbm(p*.19+parallax*.12);
    c=mix(vec3(.010,.029,.046),vec3(.039,.131,.208),smoothstep(.16,.79,vein*.71+mottles*.37));
    vec3 reflected=reflect(-V,N);reflected.y=abs(reflected.y);
    float grazing=pow(1.-max(dot(N,V),0.),4.);
    float skyBreak=fbm(reflected.xz/(reflected.y+.22)*1.9+11.);
    c=mix(c,skyBase(reflected)*mix(.25,.53,skyBreak),.033+.61*grazing);
    c=mix(c,vec3(.35,.56,.69),hair*(.17+.16*spread));
    c=mix(c,vec3(.26,.51,.67),cloud*(.29+.42*spread)*(.49+.51*grain));
    c=mix(c,mix(vec3(.52,.71,.80),vec3(.88,.95,1.),spread),fracture*(.48+.50*spread));
    float open=(1.-smoothstep(rimWidth*.49,rimWidth*.49+aa,crack.x))*visibility;
    c=mix(c,vec3(.018,.067,.113),open*smoothstep(.09,.49,spread)*.92);
    vec2 drift=vec2(p.x*.44+p.y*.19,p.y*.086-p.x*.037);
    float snow=fbm(drift+warp*.35)*.73+fbm(p*.93)*.27;
    float powder=smoothstep(.616,.683,snow+.039*smoothstep(45.,145.,d));
    float grainSnow=mix(.82,noise(p*4.4),1.-smoothstep(.10,.45,pixel));
    c=mix(c,mix(vec3(.49,.62,.72),vec3(.90,.95,.98),grainSnow),powder*.94);
  }else if(uKind==2){
    float valley=fbm(p*.052),grain=fbm(p*vec2(.66,2.4));
    c=mix(vec3(.066,.133,.038),vec3(.33,.43,.15),clamp(valley*.74+grain*.53,0.,1.));
    c*=.57+.42*diff+.14*grassWind(p);
  }else{
    float elevation=vWorld.y/MOUNTAIN_RELIEF;
    float rock=fbm(p*.29),striation=fbm(vec2(p.x*.21+p.y*.073,elevation*.9+p.x*.089));
    float ridge=fbm(vec2(p.x*.54+p.y*.19,p.y*.20));
    float nearDetail=1.-smoothstep(92.,245.,d);
    float grain=noise(p*1.52)*nearDetail;
    vec3 stone=mix(vec3(.115,.135,.172),vec3(.58,.47,.37),smoothstep(.23,.82,rock*.52+striation*.43+grain*.15));
    float turf=smoothstep(.59,.94,N.y)*(1.-smoothstep(3.,16.,elevation+ridge*5.));
    stone=mix(stone,mix(vec3(.107,.151,.105),vec3(.34,.36,.195),rock*.63+ridge*.24),turf);
    float snow=smoothstep(24.,36.,elevation+rock*11.+N.y*6.)*smoothstep(.35,.78,N.y+ridge*.28);
    stone=mix(stone,mix(vec3(.56,.65,.73),vec3(.90,.93,.94),striation),snow);
    vec3 n=normalize(N+vec3((striation-.5)*.17,0.,(ridge-.5)*.24)*nearDetail);
    float shade=max(0.,dot(n,uSun)),cavity=mix(.73,1.15,smoothstep(.2,.68,ridge));
    if(uShadows&&shade>0.){
      vec2 ray=normalize(uSun.xz);
      float slope=uSun.y/length(uSun.xz),shadeRay=1.;
      for(int i=0;i<3;i++){
        float stepSize=4.*pow(2.45,float(i));
        float block=mountain(p+ray*stepSize)-vWorld.y-stepSize*slope;
        shadeRay=min(shadeRay,1.-smoothstep(1.1,5.,block));
      }
      shade*=.26+.74*shadeRay;
    }
    c=stone*cavity*(vec3(.48,.57,.72)+shade*vec3(.67,.55,.41));
  }
  if(uEnvironment.x>0.){
    vec3 diffuse=envLight(N,5.);
    vec3 reflected=envLight(reflect(-V,N),uKind<2?1.8:4.);
    c=c*(.69+diffuse*.72)+reflected*(uKind<2?.20:.043);
  }
  outColor=vec4(aerial(c,delta,uKind==3?.53:1.),1.);
  outDepth=sceneDepth(dot(delta,uForward)*uScale.x-uScale.y);
}`;
const GRASS_V=`#version 300 es
${COMMON}
uniform int uCover;
out vec3 vWorld;
out vec3 vColor;
void main(){
  int i=gl_InstanceID,k=gl_VertexID;
  bool near=uCover==0;
  vec2 cell=vec2(i%${GRASS_GRID},i/${GRASS_GRID})-${(GRASS_GRID-1)/2},r=hash2(cell+float(uCover)*103.);
  vec2 p=(cell+(r-.5)*1.66)*(near?.192:.49);
  if(!near&&max(abs(p.x),abs(p.y))<18.8){gl_Position=vec4(2.,2.,2.,1.);return;}
  float cluster=noise(p*.24),wet=noise(p*.071+8.2);
  vec2 variety=hash2(cell+53.);
  bool stalk=variety.x<.076+cluster*.048;
  float h=(.14+.91*pow(r.y,2.3))*(.53+cluster*1.06)*(stalk?1.85:1.);
  float u=k==6?1.:k>=4?.78:k>=2?.36:0.,side=k==6?0.:k%2==0?-1.:1.;
  float gust=grassWind(p),angle=r.x*6.283185;
  vec2 across=vec2(cos(angle),sin(angle)),wind=normalize(vec2(.92,.40));
  vec2 lean=vec2(-across.y,across.x)*(.12+variety.y*.59);
  float flex=stalk?.61:1.;
  vec2 bend=(gust*wind*flex+lean)*h;
  float blade=(.010+.062*pow(variety.y,1.55))*(near?1.:1.31);
  float width=stalk?(u>=.78?(.018+.027*r.y):.010):(1.-u)*blade;
  vec2 pos=p+across*(side*width)+bend*u*u;
  float droop=min(.57,abs(gust)*.20+variety.y*.10)*flex;
  vWorld=vec3(pos.x,meadow(p)-.048+h*u*(1.-droop*u*u),pos.y);
  vec3 root=mix(vec3(.072,.112,.028),vec3(.126,.186,.039),wet),
    tip=mix(vec3(.27,.43,.105),vec3(.59,.60,.23),cluster*.72+variety.y*.25);
  if(stalk&&u>=.78)tip=mix(vec3(.52,.40,.17),vec3(.81,.73,.39),r.y);
  float glow=max(0.,dot(vec3(across.x,.35,across.y),uSun));
  float highlight=glow*.23+smoothstep(0.,1.3,gust)*u*.26;
  vColor=mix(root,tip,u*.85+.15)*(.79+.18*r.y+highlight);
  gl_Position=project(vWorld);
}`;
const GRASS_F=`#version 300 es
${COMMON}
in vec3 vWorld;in vec3 vColor;layout(location=0)out vec4 outColor;layout(location=1)out vec4 outDepth;
void main(){
  vec3 delta=vWorld-uEye;
  vec3 color=uEnvironment.x>0.?vColor*(.69+envLight(vec3(0,1,0),5.)*.72):vColor;
  outColor=vec4(aerial(color,delta,1.),1.);
  outDepth=sceneDepth(dot(delta,uForward)*uScale.x-uScale.y);
}`;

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
  const names=['Kind','Time','Sound','Impact','Weather','Eye','Right','Up','Forward','Sun','Lens','Cover','Scale','HDR','Environment','Shadows',
    'Color','Depth','Optics','PreviousEye','PreviousRight','PreviousUp','PreviousForward','PreviousLens','Delta'];
  return {p,swell:gl.getUniformLocation(p,'uSwell[0]'),u:Object.fromEntries(names.map(k=>[k,gl.getUniformLocation(p,'u'+k)]))};
}
const LENS_F=`#version 300 es
${COMMON}
in vec2 vPos;out vec4 outColor;
uniform sampler2D uColor,uDepth;
uniform vec3 uOptics,uPreviousEye,uPreviousRight,uPreviousUp,uPreviousForward;
uniform vec2 uPreviousLens;
uniform float uDelta;
float depthAt(vec2 at){
  return dot(round(texture(uDepth,at).rgb*255.),vec3(65536.,256.,1.))*(512./16777215.)-256.;
}
void main(){
  vec2 uv=vPos*.5+.5;
  if(uOptics.x<0.){outColor=texture(uDepth,uv);return;}
  vec3 color=texture(uColor,uv).rgb;
  float z=depthAt(uv)+uScale.y;
  if(uOptics.z>0.){
    vec3 pos=uEye+z*(uForward+vPos.x*uLens.x*uRight+vPos.y*uLens.y*uUp);
    vec3 d=pos-uPreviousEye;
    float before=dot(d,uPreviousForward);
    if(before>.01){
      vec2 old=vec2(dot(d,uPreviousRight),dot(d,uPreviousUp))/uPreviousLens/before*.5+.5;
      vec2 velocity=(old-uv)*uOptics.z;
      if(z-uScale.y<254.&&uDelta>0.){
        float lift=uKind==0?.24*cos(pos.z*.65-uTime*2.):uKind==2?.13*sin(pos.x*.7-uTime*2.):uImpact.x*.075;
        velocity.y+=lift*uDelta*uOptics.z/max(1.,z);
      }
      velocity=clamp(velocity,vec2(-.065),vec2(.065));
      for(int i=1;i<=5;i++)color+=texture(uColor,uv+velocity*float(i)*.2).rgb;
      color/=6.;
    }
  }
  if(uOptics.x>0.){
    float radius=min(uOptics.x*1.5,uOptics.x*abs(z-uOptics.y)/max(.01,z));
    vec2 pixel=1./vec2(textureSize(uColor,0));
    vec3 sum=color;float weight=1.;
    for(int i=0;i<16;i++){
      float j=float(i),angle=j*2.399963;
      vec2 point=uv+vec2(cos(angle),sin(angle))*sqrt((j+.5)/16.)*radius*pixel;
      float sampleZ=depthAt(point)+uScale.y;
      float use=1.-smoothstep(.3,2.1,max(0.,z-sampleZ));
      sum+=texture(uColor,point).rgb*use;weight+=use;
    }
    color=sum/weight;
  }
  outColor=vec4(color,1.);
}`;

function targets(gl,w,h,old){
  if(old){gl.deleteFramebuffer(old.fbo);gl.deleteRenderbuffer(old.z);gl.deleteTexture(old.color);gl.deleteTexture(old.depth);}
  const fbo=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);
  const texture=(attachment,filter)=>{
    const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,w,h);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,attachment,gl.TEXTURE_2D,t,0);return t;
  };
  const color=texture(gl.COLOR_ATTACHMENT0,gl.LINEAR),depth=texture(gl.COLOR_ATTACHMENT1,gl.NEAREST);
  const z=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,z);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,w,h);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,z);
  gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.COLOR_ATTACHMENT1]);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Could not allocate landscape depth');
  return {w,h,fbo,color,depth,z};
}

function bindEnvironment(r,environment){
  const {gl,hdrMipmaps}=r;
  gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,r.hdr);
  if(r.hdrData===environment?.data)return;
  const image=environment?.data?environmentPixels(environment.data):{width:1,height:1,pixels:new Uint16Array(4)};
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,image.width,image.height,0,gl.RGBA,gl.HALF_FLOAT,image.pixels);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,hdrMipmaps?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  if(hdrMipmaps)gl.generateMipmap(gl.TEXTURE_2D);
  r.hdrData=environment?.data;
}

function mesh(gl,kind){
  const axis=[];
  const ocean=kind===LANDSCAPES.ocean,half=ocean?160:112;
  for(let i=-half;i<=half;i++){
    const j=Math.abs(i);
    const distance=ocean
      ?j<=100?j*.40:40+.49*(Math.exp((j-100)*.12)-1)
      :kind===LANDSCAPES.mountains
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
  const IndexArray=ocean?Uint32Array:Uint16Array;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new IndexArray(indices),gl.STATIC_DRAW);
  gl.bindVertexArray(null);return {vao,count:indices.length,type:ocean?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT};
}

let renderer;
function createRenderer(){
  const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl2',{alpha:false,antialias:false});
  if(!gl)throw Error('Environments need WebGL2');
  gl.disable(gl.DITHER);
  const hdrMipmaps=!!(gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float'));
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();});
  canvas.addEventListener('webglcontextrestored',()=>{if(renderer?.gl===gl)renderer=null;});
  try{
    return {gl,canvas,sky:program(gl,SKY_V,SKY_F),land:program(gl,LAND_V,LAND_F),grass:program(gl,GRASS_V,GRASS_F),lensFx:program(gl,SKY_V,LENS_F),
      hdr:gl.createTexture(),hdrData:null,hdrMipmaps,mesh:mesh(gl),mountainMesh:mesh(gl,LANDSCAPES.mountains),oceanMesh:null};
  }catch(error){throw Error('Environment renderer: '+error.message);}
}
// Units and offsets map the authored terrain into the common scene coordinate system.
const WORLD_LAYOUT=[[.37,0,-50],[.37,0,-50],[1.22,1.7,-6],[.43,16,-38]];
export function drawLandscape(ctx,w,h,kind,p,state,camera,{depth,environment,depthOfField=true,motionBlur=true,shadows=true}={}){
  const r=renderer??=createRenderer(),{gl,canvas,sky,land,grass,lensFx}=r;
  if(gl.isContextLost())throw Error('Environment graphics context lost');
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  const frame=sceneProjection(camera,w/h),{right,up,forward,lens,distance}=frame;
  const [scale,offsetY,offsetZ]=WORLD_LAYOUT[kind],eye=[frame.eye[0]/scale,(frame.eye[1]+offsetY)/scale,frame.eye[2]/scale+offsetZ];
  const sunAz=p.sunHeading*RAD,sunEl=p.sunHeight*RAD,
    sun=[Math.sin(sunAz)*Math.cos(sunEl),Math.sin(sunEl),-Math.cos(sunAz)*Math.cos(sunEl)],
    sound=state.audio.map(v=>v*p.response/100),dof=depthOfField?camera.dof:0,blur=motionBlur?camera.blur:0;
  const offscreen=!!depth||dof>0||blur>0;
  if(offscreen){
    if(r.targets?.w!==w||r.targets?.h!==h)r.targets=targets(gl,w,h,r.targets);
    gl.bindFramebuffer(gl.FRAMEBUFFER,r.targets.fbo);
  }else gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  bindEnvironment(r,environment);
  gl.viewport(0,0,w,h);gl.clear(gl.DEPTH_BUFFER_BIT);
  const use=({p:shader,u})=>{
    gl.useProgram(shader);
    gl.uniform1i(u.Kind,kind);gl.uniform1f(u.Time,state.phase);gl.uniform4fv(u.Sound,sound);
    gl.uniform3f(u.Impact,(state.drive?.pulse||0)*p.response/100,Math.min(8,state.time-(state.drive?.hit??-Infinity)),state.drive?.lane||0);
    gl.uniform4f(u.Weather,p.haze/100,p.clouds/100,p.motion/100,p.seed);
    gl.uniform3fv(u.Eye,eye);gl.uniform3fv(u.Right,right);gl.uniform3fv(u.Up,up);
    gl.uniform3fv(u.Forward,forward);gl.uniform3fv(u.Sun,sun);gl.uniform2fv(u.Lens,lens);
    gl.uniform2f(u.Scale,scale,distance);gl.uniform1i(u.HDR,2);gl.uniform2f(u.Environment,environment?.intensity||0,(environment?.rotation||0)*RAD);
    gl.uniform1i(u.Shadows,+shadows);
  };
  gl.disable(gl.DEPTH_TEST);use(sky);gl.drawArrays(gl.TRIANGLES,0,3);
  const grid=kind===LANDSCAPES.ocean?(renderer.oceanMesh??=mesh(gl,kind))
    :kind===LANDSCAPES.mountains?renderer.mountainMesh:renderer.mesh;
  gl.enable(gl.DEPTH_TEST);use(land);gl.bindVertexArray(grid.vao);
  if(kind===LANDSCAPES.ocean){
    const sets=new Float32Array(SWELL_COUNT*4);
    state.ocean?.sets.forEach(({start,x,strength,angle},i)=>sets.set([state.phase-start,x,strength*p.response/100,angle],i*4));
    gl.uniform4fv(land.swell,sets);
  }
  gl.drawElements(gl.TRIANGLES,grid.count,grid.type,0);
  gl.bindVertexArray(null);
  if(kind===LANDSCAPES.grassField){
    use(grass);
    for(let cover=0;cover<2;cover++){
      gl.uniform1i(grass.u.Cover,cover);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,7,GRASS_GRID**2);
    }
  }
  if(offscreen){
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.disable(gl.DEPTH_TEST);use(lensFx);
    const u=lensFx.u,old=state.previousFrame||frame;
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,r.targets.color);gl.uniform1i(u.Color,0);
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,r.targets.depth);gl.uniform1i(u.Depth,1);
    // The lens uses the same camera-relative focus plane and aperture scale as the shared 3D renderer.
    gl.uniform3f(u.Optics,dof/100*h*.05,Math.max(.02,distance+(camera.focus-50)/25),blur/100);
    gl.uniform3fv(u.Eye,frame.eye);
    gl.uniform3fv(u.PreviousEye,old.eye);gl.uniform3fv(u.PreviousRight,old.right);gl.uniform3fv(u.PreviousUp,old.up);
    gl.uniform3fv(u.PreviousForward,old.forward);gl.uniform2fv(u.PreviousLens,old.lens);
    gl.uniform1f(u.Delta,clamp(state.time-(state.previousRenderTime??state.time),0,.1));
    gl.drawArrays(gl.TRIANGLES,0,3);ctx.drawImage(canvas,0,0,w,h);
    if(depth){
      gl.uniform3f(u.Optics,-1,0,0);gl.drawArrays(gl.TRIANGLES,0,3);
      depth.drawImage(canvas,0,0,w,h);
    }
  }else ctx.drawImage(canvas,0,0,w,h);
  state.previousFrame=frame;state.previousRenderTime=state.time;
  return distance;
}

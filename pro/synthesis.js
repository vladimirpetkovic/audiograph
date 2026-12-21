import {rng,hsl2hex} from './autopilot.js';

export const SURFACE_SHADER=`uniform float seed; // @knob 0..65535 =12345
uniform float structure; // @knob 0..1 =0.5
uniform float motion; // @knob 0..1 =0.35
uniform float finish; // @knob 0..1 =0.6
float phase,frequency;
int family;
mat2 yaw,roll;
mat2 rotation(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float boxDistance(vec3 p,vec3 b){
  vec3 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.);
}
float field(vec3 p){
  p.xz=yaw*p.xz;p.xy=roll*p.xy;
  float boundary=boxDistance(p,vec3(1.22,1.02,.86))-.08;
  if(mod(floor(seed/8.),3.)<1.)boundary=length(p)-1.32;
  else if(mod(floor(seed/8.),3.)<2.)boundary=length(vec2(length(p.xz)-.88,p.y))-.43;
  vec3 q=p;
  q.xz=rotation(.32*p.y+sin(phase)*.1)*q.xz;
  if(family==0){
    q*=frequency;
    float weave=dot(sin(q),cos(q.zxy));
    return max(boundary,(abs(weave)-(.26+.15*structure))/(frequency*2.6))*.8;
  }
  if(family==1){
    q.y+=.16*sin(q.x*3.+phase)+.12*sin(q.z*3.-phase*.7);
    float a=abs(length(vec2(length(q.xz)-.79,q.y))-.23)-.055;
    float b=abs(length(vec2(length(q.xy)-.76,q.z))-.25)-.05;
    float c=abs(length(vec2(length(q.yz)-.72,q.x))-.27)-.05;
    float bands=(abs(sin((q.x+q.y+q.z)*frequency*1.6))-.68)/frequency;
    return max(min(a,min(b,c)),bands)*.65;
  }
  if(family==2){
    float sheets=sin(q.z*frequency+sin(q.x*2.7+phase)*1.5+cos(q.y*2.6-phase*.6)*1.4);
    return max(boundary,(abs(sheets)-(.12+.1*structure))/frequency)*.58;
  }
  q.x+=.22*sin(q.y*2.+phase);q.z+=.17*cos(q.x*2.5-phase*.7);
  if(family==3){
    float spacing=2.2+structure*2.1;
    vec3 cell=mod(q*spacing+.5,1.)-.5;
    float a=length(cell.xy)-.075;
    float b=length(cell.yz)-.075;
    float c=length(cell.zx)-.075;
    return max(boundary,min(a,min(b,c))/spacing)*.65;
  }
  if(family==4){
    float radius=length(q),angle=atan(q.z,q.x);
    float petals=5.+mod(floor(seed/16.),5.);
    float shell=abs(radius-(1.03+.16*sin(angle*petals+q.y*4.+phase)))-.035;
    float openings=abs(sin(q.y*5.+sin(angle*petals)*.8))-.35;
    return max(shell,-openings/8.)*.5;
  }
  q.yz=rotation(.8)*q.yz;
  float angle=atan(q.z,q.x),radial=length(q.xz)-.95;
  float winding=3.+mod(floor(seed/32.),4.);
  float result=2.;
  for(int strand=0;strand<5;strand++){
    float a=angle*winding+float(strand)*1.256637+phase*.2;
    result=min(result,length(vec2(radial,q.y)-.23*vec2(cos(a),sin(a)))-.055);
  }
  return result*.65;
}
vec3 normalAt(vec3 p){
  vec2 e=vec2(.0015,-.0015);
  return normalize(e.xyy*field(p+e.xyy)+e.yyx*field(p+e.yyx)+
    e.yxy*field(p+e.yxy)+e.xxx*field(p+e.xxx));
}
void mainImage(out vec4 outColor,in vec2 pixel){
  phase=iTime*(.055+.065*motion)+seed*.017;
  family=int(mod(floor(seed+.5),6.));
  frequency=4.2+structure*2.8+.18*uBass;
  yaw=rotation(phase*.38+seed*.013);
  roll=rotation(.16*sin(phase*.4)+.18);
  vec2 uv=(pixel-.5*iResolution.xy)/iResolution.y;
  vec3 origin=vec3(.12,.18,family==1||family==5?5.1:6.7),forward=normalize(-origin);
  vec3 right=normalize(cross(forward,vec3(0,1,0))),up=cross(right,forward);
  vec3 ray=normalize(uv.x*right+uv.y*up+1.65*forward);
  float b=dot(origin,ray),h=b*b-dot(origin,origin)+4.1;
  if(h<0.){outColor=vec4(0);return;}
  float distance=max(0.,-b-sqrt(h)),end=-b+sqrt(h),hit=0.;
  for(int step=0;step<88;step++){
    float d=field(origin+ray*distance);
    if(d<.0015){hit=1.;break;}
    distance+=max(.001,d*.9);
    if(distance>end)break;
  }
  if(hit<.5){outColor=vec4(0);return;}
  vec3 p=origin+ray*distance,n=normalAt(p),view=-ray;
  vec3 key=normalize(vec3(-.6,.9,1.1)),rim=normalize(vec3(.8,.3,-.6));
  float diffuse=max(0.,dot(n,key)),back=max(0.,dot(n,rim));
  float ao=clamp(1.-(max(0.,.07-field(p+n*.07))*4.+
    max(0.,.19-field(p+n*.19))*1.6),.2,1.);
  float tone=clamp(.5+.32*sin(p.y*1.7+p.x*.8+seed)+.12*n.x,.05,.95);
  vec3 albedo=pow(texture(iChannel0,vec2(.5,tone)).rgb,vec3(2.2));
  vec3 reflection=reflect(ray,n);
  float studio=pow(max(0.,dot(reflection,key)),18.)+
    .55*pow(max(0.,dot(reflection,rim)),9.);
  float specular=pow(max(0.,dot(n,normalize(key+view))),mix(35.,110.,finish));
  float fresnel=pow(1.-max(0.,dot(n,view)),3.);
  vec3 color=albedo*(.2+.95*diffuse+.2*back)*ao+
    mix(albedo,vec3(.9),.3)*studio*(.2+.4*finish)+
    vec3(specular*.2+fresnel*.04);
  color=1.-exp(-color*1.2);
  color=pow(max(color,0.),vec3(.4545));
  outColor=vec4(color,1.);
}`;

export function synthesis(seed,energy=50,language={templates:0,features:{},density:0},recent=[]){
  const random=rng(seed),hue=random()*360,form=Math.floor(random()*10922)*6;
  const names=['Porous alloy','Interlocked ribbons','Folded laminae','Woven architecture','Petalled shells','Orbital braids'];
  const f=language.features,n=Math.max(1,language.templates);
  const weights=[1+(f.gpuParticles||0)/n,1+(f.waveform3d||0)/n,
    1+((f.flowField||0)+(f.liquidGlass||0))/n,1+(f.cloner||0)/n*2,
    1+(f.material||0)/n,1+(f.symmetry||0)/n];
  for(let i=0;i<weights.length;i++)if(recent.slice(-2).includes(names[i]))weights[i]=0;
  let choice=random()*weights.reduce((a,b)=>a+b,0),family=0;
  while(family<5&&(choice-=weights[family])>0)family++;
  const encoded=form+family;
  const treatments=['lens','bloom','cutter','feedback','trails'];
  const ranked=treatments.map(type=>({type,rank:(1+(f[type]||0))*random()})).sort((a,b)=>b.rank-a.rank);
  const separation=[30,85,155][Math.floor(random()*3)];
  return {name:names[family],code:SURFACE_SHADER,finish:ranked[0].type,
    knobs:[encoded/65535*100,30+random()*35+Math.min(15,language.density),20+energy*.25,40+random()*35],
    colors:[hsl2hex(hue,70+random()*25,18+random()*12),hsl2hex(hue+separation,75+random()*20,50+random()*12)]};
}

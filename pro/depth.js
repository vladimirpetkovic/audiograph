// Provider-neutral depth frames. Camera coordinates: metres, X right, Y down, Z forward.
export const DEPTH_URL='ws://127.0.0.1:7862/depth';
export const DEPTH_DEFAULTS={enabled:false,near:.4,far:4,edge:.12,inset:1,softness:2,isolation:'range',difference:.12,
  mapping:'mesh',textureScale:1,textureX:0,textureY:0,textureRotation:0,calibration:null};
const number=(v,min,max,label)=>{if(!Number.isFinite(v)||v<min||v>max)throw Error('Invalid depth '+label);return v;};
export function cleanDepth(value){
  if(value===undefined)return {...DEPTH_DEFAULTS};
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid depth settings');
  const s={...DEPTH_DEFAULTS,...value};
  const mapping=value.mapping===undefined?'mask':s.mapping;
  if(typeof s.enabled!=='boolean'||!['range','background','person'].includes(s.isolation)||!['mesh','mask'].includes(mapping))throw Error('Invalid depth controls');
  const out={enabled:s.enabled,near:number(s.near,.1,20,'near'),far:number(s.far,.11,30,'far'),
    edge:number(s.edge,.01,1,'edge'),inset:number(s.inset,0,5,'inset'),softness:number(s.softness,0,8,'edge softness'),
    isolation:s.isolation,difference:number(s.difference,.02,1,'difference'),mapping,
    textureScale:number(s.textureScale,.05,8,'texture scale'),textureX:number(s.textureX,-2,2,'texture X'),
    textureY:number(s.textureY,-2,2,'texture Y'),textureRotation:number(s.textureRotation,-180,180,'texture rotation'),calibration:null};
  if(out.near>=out.far)throw Error('Depth far must exceed near');
  if(s.calibration!==null){
    const c=s.calibration;
    if(!c||typeof c.key!=='string'||c.key.length>250||!Array.isArray(c.matrix)||c.matrix.length!==12||
      !Array.isArray(c.points)||c.points.length<6||c.points.length>32)throw Error('Invalid depth calibration');
    out.calibration={key:c.key,aspect:number(c.aspect,.2,5,'aspect'),rms:number(c.rms,0,.015,'calibration error'),
      matrix:c.matrix.map(v=>number(v,-1e6,1e6,'matrix')),points:c.points.map(p=>{
        if(!Array.isArray(p)||p.length!==5)throw Error('Invalid calibration point');
        return p.map((v,i)=>number(v,i===2?.1:i>2?0:-50,i>2?1:50,'point'));
      })};
    if(Math.hypot(...out.calibration.matrix.slice(8))<1e-8)throw Error('Invalid depth projection');
  }
  return out;
}
export function decodeDepth(buffer){
  if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<8)throw Error('Invalid depth packet');
  const size=new DataView(buffer).getUint32(0,true);
  if(!size||size>16384||size%4||size+4>buffer.byteLength)throw Error('Invalid depth header');
  const h=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(buffer,4,size)));
  if(h.version!==1||typeof h.source!=='string'||!h.source.length||h.source.length>80||
    !Number.isInteger(h.width)||!Number.isInteger(h.height)||h.width<2||h.height<2||
    h.width>1024||h.height>1024||h.width*h.height>1048576||typeof h.mask!=='boolean'||
    !Number.isSafeInteger(h.sequence)||h.sequence<0)throw Error('Unsupported depth frame');
  for(const k of ['fx','fy'])number(h[k],.01,100000,k);
  number(h.cx,-h.width,h.width*2,'cx');number(h.cy,-h.height,h.height*2,'cy');
  number(h.ageMs,0,60000,'frame age');
  const n=h.width*h.height,offset=4+size;
  let colorSize=0;
  if(h.rgb!==undefined){
    if(!h.rgb||!Number.isInteger(h.rgb.width)||!Number.isInteger(h.rgb.height)||
      h.rgb.width<2||h.rgb.height<2||h.rgb.width>960||h.rgb.height>960)throw Error('Invalid camera frame');
    colorSize=h.rgb.width*h.rgb.height*3;
  }
  if(buffer.byteLength!==offset+n*(h.mask?5:4)+colorSize)throw Error('Depth frame length mismatch');
  const depth=new Float32Array(n),view=new DataView(buffer,offset,n*4);
  for(let i=0;i<n;i++){const d=view.getFloat32(i*4,true);depth[i]=Number.isFinite(d)&&d>0&&d<=50?d:0;}
  const mask=h.mask?new Uint8Array(buffer,offset+n*4,n):null;
  const rgb=colorSize?{...h.rgb,data:new Uint8Array(buffer,offset+n*(h.mask?5:4),colorSize)}:null;
  return {...h,depth,mask,rgb};
}
export const depthKey=f=>[f.source,f.width,f.height,...['fx','fy','cx','cy'].map(k=>f[k].toFixed(3))].join(':');
export function depthMatches(f,key){
  const fields=String(key).split(':'),values=fields.splice(-6).map(Number);
  if(fields.join(':')!==f.source||values.length!==6||values.some(v=>!Number.isFinite(v))||values[0]<2||values[1]<2)return false;
  const scale=f.width/values[0];
  if(Math.abs(scale-f.height/values[1])>1e-6)return false;
  // ARKit intrinsics breathe with autofocus. Unproject using each frame's own intrinsics.
  return ['fx','fy'].every((k,i)=>Math.abs(f[k]-values[i+2]*scale)<=values[i+2]*scale*.02)&&
    Math.abs(f.cx-values[4]*scale)<=Math.max(2,f.width*.01)&&Math.abs(f.cy-values[5]*scale)<=Math.max(2,f.height*.01);
}
export function cameraPoint(f,x,y){
  const d=f.depth[y*f.width+x];
  return d>0?[(x-f.cx)*d/f.fx,(y-f.cy)*d/f.fy,d]:null;
}
export function cameraPointNear(f,x,y){
  const candidates=[];
  for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
    const u=x+dx,v=y+dy;
    if(u<0||v<0||u>=f.width||v>=f.height)continue;
    const point=cameraPoint(f,u,v);if(point)candidates.push({point,distance:dx*dx+dy*dy});
  }
  candidates.sort((a,b)=>a.distance-b.distance);
  return candidates[0]?.point||null;
}
export function projectDepth(matrix,p){
  const v=[...p,1],dot=r=>v.reduce((sum,x,i)=>sum+x*matrix[r*4+i],0),w=dot(2);
  if(w<=1e-8)return null;
  return [dot(0)/w,dot(1)/w];
}

// Normalized DLT with a symmetric Jacobi eigensolver; planar samples cannot calibrate moving depth.
function eigenSymmetric(input,n){
  const a=input.map(r=>r.slice()),v=Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>+(i===j)));
  for(let iteration=0;iteration<100*n*n;iteration++){
    let p=0,q=1,max=0;
    for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(Math.abs(a[i][j])>max){max=Math.abs(a[i][j]);p=i;q=j;}
    if(max<1e-11)break;
    const phi=.5*Math.atan2(2*a[p][q],a[q][q]-a[p][p]),c=Math.cos(phi),s=Math.sin(phi);
    const pp=a[p][p],qq=a[q][q],pq=a[p][q];
    for(let k=0;k<n;k++)if(k!==p&&k!==q){
      const kp=a[k][p],kq=a[k][q];a[k][p]=a[p][k]=c*kp-s*kq;a[k][q]=a[q][k]=s*kp+c*kq;
    }
    a[p][p]=c*c*pp-2*s*c*pq+s*s*qq;a[q][q]=s*s*pp+2*s*c*pq+c*c*qq;a[p][q]=a[q][p]=0;
    for(let k=0;k<n;k++){const kp=v[k][p],kq=v[k][q];v[k][p]=c*kp-s*kq;v[k][q]=s*kp+c*kq;}
  }
  return Array.from({length:n},(_,i)=>({value:a[i][i],vector:v.map(r=>r[i])})).sort((a,b)=>a.value-b.value);
}
export function calibrateDepth(points){
  if(!Array.isArray(points)||points.length<6||points.length>32||
    points.some(p=>!Array.isArray(p)||p.length!==5||p.some(v=>!Number.isFinite(v))||p[2]<=0||p.slice(3).some(v=>v<0||v>1)))
    throw Error('Calibration needs at least six valid point pairs');
  const mean=Array.from({length:5},(_,i)=>points.reduce((s,p)=>s+p[i],0)/points.length);
  const scale=dimension=>{
    const start=dimension===3?0:3,rms=Math.sqrt(points.reduce((s,p)=>s+p.slice(start,start+dimension).reduce((t,v,i)=>t+(v-mean[start+i])**2,0),0)/points.length);
    if(rms<1e-6)throw Error('Calibration points need more spread');
    return Math.sqrt(dimension)/rms;
  };
  const a=scale(3),b=scale(2),normal=Array.from({length:12},()=>Array(12).fill(0));
  for(const p of points){
    const X=[...p.slice(0,3).map((x,i)=>(x-mean[i])*a),1],u=(p[3]-mean[3])*b,w=(p[4]-mean[4])*b;
    for(const row of [[...X,0,0,0,0,...X.map(x=>-u*x)],[0,0,0,0,...X,...X.map(x=>-w*x)]])
      for(let i=0;i<12;i++)for(let j=0;j<12;j++)normal[i][j]+=row[i]*row[j];
  }
  const eig=eigenSymmetric(normal,12);
  if(eig[1].value<1e-7||eig[1].value/Math.max(eig[11].value,1e-9)<1e-7)
    throw Error('Calibration is ambiguous; sample points at different depths');
  const P=eig[0].vector,T=[a,0,0,-a*mean[0],0,a,0,-a*mean[1],0,0,a,-a*mean[2],0,0,0,1];
  const Q=Array(12).fill(0);
  for(let r=0;r<3;r++)for(let c=0;c<4;c++)for(let k=0;k<4;k++)Q[r*4+c]+=P[r*4+k]*T[k*4+c];
  const M=Q.map((v,i)=>i<8?v/b+mean[i<4?3:4]*Q[8+i%4]:v);
  const sign=points.reduce((sum,p)=>sum+M[8]*p[0]+M[9]*p[1]+M[10]*p[2]+M[11],0)<0?-1:1;
  const norm=Math.hypot(...M.slice(8)),matrix=M.map(x=>x*sign/norm);
  let error=0,worst=-1,pointIndex=0;
  for(const [i,p] of points.entries()){
    const uv=projectDepth(matrix,p.slice(0,3));if(!uv)throw Error('Calibration projects behind the projector');
    const distance=(uv[0]-p[3])**2+(uv[1]-p[4])**2;error+=distance;
    if(distance>worst){worst=distance;pointIndex=i;}
  }
  const rms=Math.sqrt(error/points.length);
  if(rms>.015)throw Object.assign(Error(`Calibration error too high (${(rms*100).toFixed(1)}%); redo point ${pointIndex+1}`),{pointIndex,rms});
  return {matrix,rms};
}

export class DepthClient{
  constructor(onChange=()=>{}){this.onChange=onChange;this.state='offline';this.note='Disconnected';this.frame=null;this.cameraFrame=null;this.nextRgbAt=0;this.ws=null;this.retry=null;this.timer=null;this.poll=null;this.running=false;this.sequence=-1;}
  connect(url=DEPTH_URL){
    const u=new URL(url);
    if(u.protocol!=='ws:'||!['localhost','127.0.0.1','[::1]'].includes(u.hostname)||u.username||u.password||u.search||u.hash||u.pathname!=='/depth')
      throw Error('Use a local ws://127.0.0.1:port/depth bridge');
    this.disconnect();this.detailUnsupported=false;this.url=u.href;this.running=true;this.open();
  }
  open(){
    if(!this.running)return;
    this.state='connecting';this.note='Connecting';this.onChange();
    const ws=this.ws=new WebSocket(this.url);ws.binaryType='arraybuffer';this.sequence=-1;this.nextRgbAt=0;
    ws.onopen=()=>{if(this.ws!==ws)return;this.state='connected';this.note='Waiting for depth';this.request();this.onChange();};
    ws.onmessage=e=>{
      if(this.ws!==ws)return;
      clearTimeout(this.timer);
      try{
        if(typeof e.data==='string'){
          const m=JSON.parse(e.data);
          if(m.type!=='status'||typeof m.message!=='string')throw Error('Invalid bridge status');
          this.note=m.message.slice(0,250);this.frame=null;this.cameraFrame=null;
          this.poll=setTimeout(()=>this.request(),150);
        }else{
          const f=decodeDepth(e.data);
          if(f.sequence<=this.sequence)throw Error('Out-of-order depth frame');
          this.sequence=f.sequence;f.receivedAt=performance.now();
          // Request round-trip is a conservative transport bound, not sensor-to-projector latency.
          f.ageBound=f.ageMs+Math.max(0,f.receivedAt-this.requestedAt);
          this.frame=f;if(f.rgb)this.cameraFrame=f;
          this.note=f.source==='synthetic'?'Synthetic depth':'Live depth';this.request();
        }
        this.onChange();
      }catch(error){this.note=error.message;this.frame=null;this.cameraFrame=null;ws.close(1002,'Invalid depth protocol');this.onChange();}
    };
    ws.onerror=()=>{if(this.ws===ws){this.note='Depth bridge unavailable';this.onChange();}};
    ws.onclose=e=>{
      if(this.ws!==ws)return;
      if(e.reason==='Expected next request'&&this.wantDetail&&!this.detailUnsupported){
        this.detailUnsupported=true;this.note='Update the USB bridge for full mesh detail';
      }else if(e.reason)this.note=e.reason==='Expected next request'?'Restart the USB bridge for camera preview':e.reason.slice(0,250);
      this.ws=null;this.frame=null;this.cameraFrame=null;this.state='offline';clearTimeout(this.timer);clearTimeout(this.poll);this.onChange();
      if(this.running)this.retry=setTimeout(()=>this.open(),2000);
    };
  }
  request(){
    if(this.ws?.readyState!==WebSocket.OPEN)return;
    this.requestedAt=performance.now();
    const rgb=this.wantRgb!==false&&this.requestedAt>=this.nextRgbAt;
    if(rgb)this.nextRgbAt=this.requestedAt+100;
    if(this.wantRgb===false)this.cameraFrame=null;
    this.ws.send(JSON.stringify({type:'next',rgb,...(this.wantDetail&&!this.detailUnsupported?{detail:true}:{})}));
    this.timer=setTimeout(()=>{this.note='Depth bridge timed out';this.frame=null;this.cameraFrame=null;this.ws?.close();this.onChange();},1800);
  }
  age(now=performance.now()){return this.frame?now-this.frame.receivedAt+this.frame.ageBound:Infinity;}
  fresh(now=performance.now()){return !!this.frame&&this.state==='connected'&&this.age(now)<500;}
  disconnect(){
    this.running=false;clearTimeout(this.retry);clearTimeout(this.timer);clearTimeout(this.poll);
    const ws=this.ws;this.ws=null;ws?.close();this.frame=null;this.cameraFrame=null;this.state='offline';this.note='Disconnected';this.onChange();
  }
}

const VERTEX=`#version 300 es
precision highp float;
precision highp int;
uniform sampler2D depthTex;
uniform sampler2D validTex;
uniform ivec2 size,fullSize;
uniform int mode,stepSize;
uniform vec4 intrinsics;
uniform vec4 row0,row1,row2;
uniform float nearZ,farZ,edge;
uniform vec3 center;
uniform vec2 orbit,viewScale;
uniform float viewDepth;
flat out float accepted;
out vec2 uv;
out vec3 viewPoint;
ivec2 corner(int id){return id==0?ivec2(0,0):id==1?ivec2(1,0):id==2?ivec2(0,1):ivec2(1,1);}
vec4 pointAt(ivec2 p,float d){
  vec2 pixel=vec2(p*stepSize);
  return vec4((pixel-intrinsics.zw)*d/intrinsics.xy,d,1.);
}
vec3 rotateView(vec3 p){
  float cy=cos(orbit.x),sy=sin(orbit.x),cx=cos(orbit.y),sx=sin(orbit.y);
  vec3 q=vec3(cy*p.x+sy*p.z,p.y,-sy*p.x+cy*p.z);
  return vec3(q.x,cx*q.y-sx*q.z,sx*q.y+cx*q.z);
}
void main(){
  int cell=gl_VertexID/6,vertex=gl_VertexID%6;
  ivec2 base=ivec2(cell%(size.x-1),cell/(size.x-1));
  int a=vertex<3?0:2,b=1,c=vertex<3?2:3;
  ivec2 p0=base+corner(a),p1=base+corner(b),p2=base+corner(c);
  float d0=texelFetch(depthTex,p0,0).r,d1=texelFetch(depthTex,p1,0).r,d2=texelFetch(depthTex,p2,0).r;
  float lo=min(d0,min(d1,d2)),hi=max(d0,max(d1,d2));
  float v=min(texelFetch(validTex,p0,0).r,min(texelFetch(validTex,p1,0).r,texelFetch(validTex,p2,0).r));
  accepted=float(lo>=nearZ&&hi<=farZ&&hi-lo<=edge&&v>.5);
  vec4 q0=pointAt(p0,d0),q1=pointAt(p1,d1),q2=pointAt(p2,d2);
  if(mode!=2&&min(dot(row2,q0),min(dot(row2,q1),dot(row2,q2)))<=.000001)accepted=0.;
  ivec2 pixel=vertex%3==0?p0:vertex%3==1?p1:p2;
  vec4 point=vertex%3==0?q0:vertex%3==1?q1:q2;
  uv=(vec2(pixel*stepSize)+vec2(.5))/vec2(fullSize);
  viewPoint=rotateView(point.xyz-center);
  if(mode==2){
    gl_Position=vec4(viewPoint.x*viewScale.x,-viewPoint.y*viewScale.y,viewPoint.z*viewDepth,1.);
    return;
  }
  float w=dot(row2,point);
  if(w<=.000001){accepted=0.;gl_Position=vec4(2.,2.,0.,1.);}
  else gl_Position=vec4(2.*dot(row0,point)-w,w-2.*dot(row1,point),0.,w);
}`;
const FRAGMENT=`#version 300 es
precision highp float;
precision highp int;
flat in float accepted;
in vec2 uv;
in vec3 viewPoint;
uniform sampler2D imageTex;
uniform int mode,hasImage;
uniform vec4 textureTransform;
out vec4 color;
void main(){
  if(accepted<.5)discard;
  gl_FragDepth=gl_FragCoord.z;
  if(mode==0){color=vec4(1.);return;}
  vec2 p=uv-vec2(.5)-textureTransform.yz;
  float c=cos(textureTransform.w),s=sin(textureTransform.w);
  p=mat2(c,-s,s,c)*p/textureTransform.x+vec2(.5);
  bool outside=any(lessThan(p,vec2(0.)))||any(greaterThan(p,vec2(1.)));
  // Transparent artwork still belongs to an opaque physical surface and must write depth.
  vec4 texel=hasImage==0?vec4(.55,.72,.84,1.):outside?vec4(0.):texture(imageTex,p);
  if(mode==2){
    vec3 n=normalize(cross(dFdx(viewPoint),dFdy(viewPoint)));
    float light=.3+.7*abs(dot(n,normalize(vec3(.35,-.5,-1.))));
    texel.rgb*=light;
  }else{
    float w=1./gl_FragCoord.w;
    gl_FragDepth=w/(1.+w);
  }
  color=texel;
}`;
export class DepthRenderer{
  constructor(){
    this.canvas=document.createElement('canvas');const gl=this.gl=this.canvas.getContext('webgl2',{alpha:true,antialias:false,preserveDrawingBuffer:true});
    if(!gl)throw Error('Live depth projection requires WebGL2');
    const shader=(type,code)=>{
      const s=gl.createShader(type);gl.shaderSource(s,code);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const error=gl.getShaderInfoLog(s);gl.deleteShader(s);throw Error(error);}
      return s;
    };
    const vs=shader(gl.VERTEX_SHADER,VERTEX),fs=shader(gl.FRAGMENT_SHADER,FRAGMENT),p=this.program=gl.createProgram();
    gl.attachShader(p,vs);gl.attachShader(p,fs);gl.linkProgram(p);gl.deleteShader(vs);gl.deleteShader(fs);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    this.uniforms=Object.fromEntries(['depthTex','validTex','imageTex','size','fullSize','mode','stepSize','intrinsics','row0','row1','row2','nearZ','farZ','edge','center','orbit','viewScale','viewDepth','hasImage','textureTransform'].map(k=>[k,gl.getUniformLocation(p,k)]));
    this.textures=[gl.createTexture(),gl.createTexture(),gl.createTexture()];this.key='';this.background=null;this.backgroundRevision=0;
    this.valid=null;this.raw=null;this.preview=document.createElement('canvas');
    this.mask=document.createElement('canvas');this.projectedMask=document.createElement('canvas');
    this.blurredMask=document.createElement('canvas');this.softMask=document.createElement('canvas');
    this.image=document.createElement('canvas');this.meshPreview=document.createElement('canvas');
    this.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();this.lost=true;});
  }
  capture(f){
    this.background={key:depthKey(f),width:f.width,height:f.height,fx:f.fx,fy:f.fy,cx:f.cx,cy:f.cy,depth:f.depth.slice()};
    this.backgroundRevision++;this.key='';
  }
  clearBackground(){this.background=null;this.backgroundRevision++;this.key='';this.resetPreviewView();}
  resetPreviewView(){this.previewBounds=null;}
  backgroundFor(f){
    const bg=this.background;if(!bg||!depthMatches(f,bg.key))return null;
    if(bg.width===f.width&&bg.height===f.height)return bg.depth;
    const key=depthKey(f);if(bg.resampledKey===key)return bg.resampled;
    const depth=new Float32Array(f.depth.length);
    // Sample the captured camera rays, not normalized pixels, across detail levels.
    for(let y=0;y<f.height;y++)for(let x=0;x<f.width;x++){
      const u=(x-f.cx)*bg.fx/f.fx+bg.cx,v=(y-f.cy)*bg.fy/f.fy+bg.cy;
      if(u>=-.5&&v>=-.5&&u<=bg.width-.5&&v<=bg.height-.5)
        depth[y*f.width+x]=bg.depth[Math.min(bg.height-1,Math.max(0,Math.round(v)))*bg.width+
          Math.min(bg.width-1,Math.max(0,Math.round(u)))];
    }
    bg.resampledKey=key;bg.resampled=depth;return depth;
  }
  validity(f,s){
    const key=[depthKey(f),f.sequence,s.near,s.far,s.isolation,s.difference,this.backgroundRevision].join('|');
    if(this.validFrame===f&&this.validKey===key)return this.valid;
    const n=f.depth.length;if(this.valid?.length!==n)this.valid=new Uint8Array(n);
    const bg=s.isolation==='background'?this.backgroundFor(f):null;
    for(let i=0;i<n;i++){
      const d=f.depth[i];let ok=d>=s.near&&d<=s.far;
      if(s.isolation==='person')ok=ok&&!!f.mask&&f.mask[i]>127;
      if(s.isolation==='background')ok=ok&&!!bg&&bg[i]>0&&bg[i]-d>=s.difference;
      this.valid[i]=ok?255:0;
    }
    this.validFrame=f;this.validKey=key;return this.valid;
  }
  drawPreview(f,s,{camera=false}={}){
    const w=camera?f.rgb.width:f.width,h=camera?f.rgb.height:f.height;
    const c=this.preview;if(c.width!==w||c.height!==h){c.width=w;c.height=h;}
    const ctx=c.getContext('2d'),pixels=ctx.createImageData(w,h);
    if(camera){
      for(let i=0,j=0;i<f.rgb.data.length;i+=3,j+=4){pixels.data[j]=f.rgb.data[i];pixels.data[j+1]=f.rgb.data[i+1];pixels.data[j+2]=f.rgb.data[i+2];pixels.data[j+3]=255;}
      ctx.putImageData(pixels,0,0);return c;
    }
    const valid=this.validity(f,s);
    for(let i=0;i<valid.length;i++){
      const t=Math.max(0,Math.min(1,(f.depth[i]-s.near)/(s.far-s.near))),v=f.depth[i]>0?Math.round(220*(1-t)+25):0;
      pixels.data.set(valid[i]?[v,Math.round(v*.9),Math.round(70+v*.6),255]:[v/5,v/5,v/5,255],i*4);
    }
    ctx.putImageData(pixels,0,0);return c;
  }
  render(f,s,width,height,{mode=0,texture=null,geometry=null,view=null}={}){
    const gl=this.gl,u=this.uniforms;
    if(this.lost||gl.isContextLost())throw Error('Depth graphics context lost; reload to restore');
    const key=mode===0?[depthKey(f),f.sequence,width,height,s.near,s.far,s.edge,s.isolation,s.difference,
      this.backgroundRevision,JSON.stringify(s.calibration.matrix)].join('|'):'';
    if(key&&key===this.key&&this.maskFrame===f)return this.projectedMask;
    if(this.canvas.width!==width||this.canvas.height!==height){this.canvas.width=width;this.canvas.height=height;}
    gl.viewport(0,0,width,height);gl.disable(gl.DITHER);gl.disable(gl.BLEND);
    if(mode===0)gl.disable(gl.DEPTH_TEST);else{gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LESS);gl.depthMask(true);}
    gl.clearColor(0,0,0,0);gl.clearDepth(1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(this.program);
    const valid=geometry?geometry.valid:this.validity(f,s);
    const gw=geometry?geometry.width:f.width,gh=geometry?geometry.height:f.height;
    const depth=geometry?geometry.depth:f.depth;
    const inputKey=geometry||this.validKey,uploaded=this.uploaded;
    const upload=!uploaded||uploaded.depth!==depth||uploaded.valid!==valid||uploaded.key!==inputKey||uploaded.width!==gw||uploaded.height!==gh;
    for(let i=0;i<2;i++){
      gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,this.textures[i]);
      if(upload){
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
        gl.texImage2D(gl.TEXTURE_2D,0,i?gl.R8:gl.R32F,gw,gh,0,gl.RED,i?gl.UNSIGNED_BYTE:gl.FLOAT,i?valid:depth);
      }
    }
    if(upload)this.uploaded={depth,valid,key:inputKey,width:gw,height:gh};
    if(texture){
      gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,this.textures[2]);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,texture);
    }
    gl.uniform1i(u.depthTex,0);gl.uniform1i(u.validTex,1);gl.uniform1i(u.imageTex,2);
    gl.uniform1i(u.mode,mode);gl.uniform1i(u.hasImage,texture?1:0);
    gl.uniform2i(u.size,gw,gh);gl.uniform2i(u.fullSize,f.width,f.height);gl.uniform1i(u.stepSize,geometry?geometry.step:1);
    gl.uniform4f(u.intrinsics,f.fx,f.fy,f.cx,f.cy);
    if(mode!==2)for(let i=0;i<3;i++)gl.uniform4fv(u['row'+i],s.calibration.matrix.slice(i*4,i*4+4));
    gl.uniform1f(u.nearZ,s.near);gl.uniform1f(u.farZ,s.far);gl.uniform1f(u.edge,s.edge);
    const scale=Number.isFinite(s.textureScale)&&s.textureScale>0?s.textureScale:1;
    gl.uniform4f(u.textureTransform,scale,Number.isFinite(s.textureX)?s.textureX:0,Number.isFinite(s.textureY)?s.textureY:0,
      (Number.isFinite(s.textureRotation)?s.textureRotation:0)*Math.PI/180);
    if(view){
      gl.uniform3fv(u.center,view.center);gl.uniform2f(u.orbit,view.yaw*Math.PI/180,view.pitch*Math.PI/180);
      gl.uniform2f(u.viewScale,view.scaleX,view.scaleY);gl.uniform1f(u.viewDepth,view.depth);
    }
    gl.drawArrays(gl.TRIANGLES,0,(gw-1)*(gh-1)*6);
    if(gl.getError()!==gl.NO_ERROR)throw Error('Depth projection GPU error');
    if(mode===0){
      const c=this.projectedMask;if(c.width!==width||c.height!==height){c.width=width;c.height=height;}
      const x=c.getContext('2d');x.globalCompositeOperation='copy';x.drawImage(this.canvas,0,0);x.globalCompositeOperation='source-over';
      this.key=key;this.maskFrame=f;return c;
    }
    return this.canvas;
  }
  apply(ctx,f,s,width,height,{transparent=false}={}){
    const source=this.projectionMask(f,s,width,height);
    const c=this.image;if(c.width!==width||c.height!==height){c.width=width;c.height=height;}
    const x=c.getContext('2d');x.globalCompositeOperation='copy';x.drawImage(ctx.canvas,0,0);
    x.globalCompositeOperation='destination-in';x.drawImage(source,0,0);x.globalCompositeOperation='source-over';
    this.composite(ctx,c,width,height,transparent);
  }
  projectionMask(f,s,width,height){
    let source=this.render(f,s,width,height);
    const softness=number(s.softness??0,0,8,'edge softness'),key=[this.key,s.inset,softness].join('|');
    if(softness&&this.softKey===key&&this.softFrame===f)return this.softMask;
    source=this.insetMask(source,s.inset,width,height);
    if(!softness)return source;
    const blur=this.blurredMask,c=this.softMask;
    for(const canvas of [blur,c])if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
    const b=blur.getContext('2d');
    if(!('filter' in b))throw Error('Depth softness requires canvas filters; set Softness to 0');
    b.globalCompositeOperation='copy';b.filter=`blur(${softness}px)`;b.drawImage(source,0,0);b.filter='none';b.globalCompositeOperation='source-over';
    const x=c.getContext('2d');x.globalCompositeOperation='copy';x.drawImage(source,0,0);
    // Fade inward only: never spread projected light into missing geometry or blur artwork.
    x.globalCompositeOperation='destination-in';
    for(let i=0;i<3;i++)x.drawImage(blur,0,0);
    x.globalCompositeOperation='source-over';this.softKey=key;this.softFrame=f;return c;
  }
  insetMask(source,inset,width,height){
    const r=Math.max(0,Math.round(inset)||0);
    if(r){
      const c=this.mask;if(c.width!==width||c.height!==height){c.width=width;c.height=height;}
      const x=c.getContext('2d');x.clearRect(0,0,width,height);x.globalCompositeOperation='source-over';x.drawImage(source,0,0);
      x.globalCompositeOperation='destination-in';
      for(const [dx,dy] of [[r,0],[-r,0],[0,r],[0,-r]]){
        x.drawImage(source,dx,dy);
        if(dx>0)x.clearRect(0,0,dx,height);
        if(dx<0)x.clearRect(width+dx,0,-dx,height);
        if(dy>0)x.clearRect(0,0,width,dy);
        if(dy<0)x.clearRect(0,height+dy,width,-dy);
      }
      x.globalCompositeOperation='source-over';source=c;
    }
    return source;
  }
  composite(ctx,c,width,height,transparent){
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
    if(transparent)ctx.clearRect(0,0,width,height);
    else{ctx.fillStyle='#000';ctx.fillRect(0,0,width,height);}
    ctx.drawImage(c,0,0);
  }
  applyMesh(ctx,f,s,width,height,{transparent=false}={}){
    const source=this.render(f,s,width,height,{mode:1,texture:ctx.canvas});
    const c=this.image;if(c.width!==width||c.height!==height){c.width=width;c.height=height;}
    const x=c.getContext('2d');x.globalCompositeOperation='copy';x.drawImage(source,0,0);x.globalCompositeOperation='source-over';
    if(Math.round(s.inset)||s.softness>0){
      const mask=this.projectionMask(f,s,width,height);
      x.globalCompositeOperation='destination-in';x.drawImage(mask,0,0);x.globalCompositeOperation='source-over';
    }
    this.composite(ctx,c,width,height,transparent);
  }
  // Pool small blocks conservatively: holes and discontinuities must not become preview surfaces.
  previewGeometry(f,s){
    const step=Math.max(1,Math.min(Math.ceil(Math.max(f.width,f.height)/160),f.width-1,f.height-1));
    const width=Math.ceil(f.width/step),height=Math.ceil(f.height/step),n=width*height;
    const depth=new Float32Array(n),valid=new Uint8Array(n),input=this.validity(f,s);
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      let lo=Infinity,hi=-Infinity,ok=true;
      for(let py=y*step;py<Math.min((y+1)*step,f.height);py++)
        for(let px=x*step;px<Math.min((x+1)*step,f.width);px++){
          const i=py*f.width+px,d=f.depth[i];
          if(!input[i])ok=false;
          else{lo=Math.min(lo,d);hi=Math.max(hi,d);}
        }
      const i=y*width+x,d=f.depth[y*step*f.width+x*step];depth[i]=d;
      if(!ok||hi-lo>s.edge)continue;
      valid[i]=255;
      const p=[(x*step-f.cx)*d/f.fx,(y*step-f.cy)*d/f.fy,d];
      for(let k=0;k<3;k++){min[k]=Math.min(min[k],p[k]);max[k]=Math.max(max[k],p[k]);}
    }
    const center=min[0]===Infinity?[0,0,(s.near+s.far)/2]:min.map((v,i)=>(v+max[i])/2);
    const radius=min[0]===Infinity?1:Math.max(.01,Math.hypot(...min.map((v,i)=>(max[i]-v)/2)));
    return {width,height,step,depth,valid,center,radius,min,max,hasGeometry:min[0]!==Infinity};
  }
  drawMeshPreview(f,s,{width=360,height=270,yaw=15,pitch=-10,distance=1,texture=null}={}){
    width=Math.max(1,Math.round(width));height=Math.max(1,Math.round(height));
    const geometry=this.previewGeometry(f,s),aspect=width/height;
    const key=[s.near,s.far,s.isolation,s.difference,s.isolation==='background'?this.backgroundRevision:0].join('|');
    if(geometry.hasGeometry&&(!this.previewBounds||this.previewBounds.key!==key||!depthMatches(f,this.previewBounds.cameraKey)))
      this.previewBounds={key,cameraKey:depthKey(f),center:geometry.center,radius:geometry.radius};
    else if(geometry.hasGeometry){
      const extent=Math.hypot(...geometry.min.map((v,i)=>Math.max(Math.abs(v-this.previewBounds.center[i]),
        Math.abs(geometry.max[i]-this.previewBounds.center[i]))));
      if(extent>this.previewBounds.radius/.9)this.previewBounds.radius=extent;
    }
    const bounds=this.previewBounds||geometry;
    const zoom=Number.isFinite(distance)&&distance>0?distance:1;
    const half=bounds.radius*zoom/.9,view={center:bounds.center,yaw:Number.isFinite(yaw)?yaw:15,
      pitch:Number.isFinite(pitch)?pitch:-10,scaleX:1/(half*Math.max(1,aspect)),
      scaleY:1/(half*Math.max(1,1/aspect)),depth:1/(bounds.radius*2)};
    const source=this.render(f,s,width,height,{mode:2,texture,geometry,view});
    const c=this.meshPreview;if(c.width!==width||c.height!==height){c.width=width;c.height=height;}
    const x=c.getContext('2d');x.globalCompositeOperation='copy';x.drawImage(source,0,0);x.globalCompositeOperation='source-over';
    return c;
  }
  dispose(){for(const texture of this.textures)this.gl.deleteTexture(texture);this.gl.deleteProgram(this.program);this.gl.getExtension('WEBGL_lose_context')?.loseContext();}
}

// Isolated Audiograph engines. Each Emitter owns one same-origin iframe running the real app; Pro drives
// the app's own live render loop (liveAnimLoop) one frame at a time with a synthetic analyser, so every
// original feature that lives in the composite (symmetry, flip, mirror, spin, particles, per-layer Post FX)
// renders exactly as in Audiograph.
import {TEMPLATE_BY_NAME} from './morph.js';
import {parseGLTF,pose} from './gltf.js';
import {parseFBXModel} from './fbx-model.js';
import {parseUSDModel} from './usd-model.js';
import {firstFrame} from './media.js';
import {Fluid3D} from './fluid3d.js';
import {patchParticles3d,surfaceSource,SCENE_DISTANCE,installParticleControls} from './particles3d.js';
import {patchPbr,installPbr} from './pbr.js';
import {patchEnvironment,installEnvironment} from './environment.js';
import {decodeMaterials,releaseMaterials} from './model-materials.js';
import {patchScene,installScene,flowPhase} from './scene3d.js';
import {patchPalette,installPalette} from './palette-map.js';
import {soundTransform,rotationMatrix,rotatePoint} from './object-transform.js';
import {TYPES} from './graph.js';
// The 3D lighting after the WebGPU Cornell box sample (soft cast shadows, light size, bounce light, floor), smooth
// cube normals and the link width / glow / pulse knobs are built into the classic engine; Pro keeps only its own defaults.
function patch3dLighting(patch){
  // Nothing turns on its own by default: auto orbit, orbit with sound and clone spin start at 0 (presets set their own).
  patch("['pG3Spin','Spin',-100,100,15,","['pG3Spin','Spin',-100,100,0,");patch("st.g3spin+=h*K('pG3Spin',15)","st.g3spin+=h*K('pG3Spin',0)");
  patch("['pG3Orbit','Auto orbit',-100,100,12,","['pG3OrbitSnd','Orbit with sound',0,100,0,5,'%','The camera turns with the music.'],['pG3Orbit','Auto orbit',-100,100,0,");
  patch("K('pG3Orbit',12)","K('pG3Orbit',0)");patch("K('pG3OrbitSnd',50)","K('pG3OrbitSnd',0)");
  patch("['Camera',['pG3Orbit','pG3Tilt','pG3Zoom']]","['Camera',['pG3Orbit','pG3OrbitSnd','pG3Tilt','pG3Zoom','pG3Focal']]");
  // Focal length (full-frame mm; 28 mm = the original 0.8 rad view). The distance follows so the array stays framed:
  // short lenses exaggerate depth, long ones flatten it. Classic 3D modes scale their Perspective by the same ratio.
  patch("['pG3Zoom','Zoom',30,300,100,5,'%','100% frames the whole array.'],","['pG3Zoom','Zoom',30,300,100,5,'%','100% frames the whole array.'],['pG3Focal','Focal length',10,200,28,1,'mm','Lens: short is wide with strong perspective, long is telephoto and flat. The array stays framed.'],");
  patch("['pG3Tilt','Camera tilt',-80,80,", "['pG3Tilt','Camera tilt',-180,180,");
  patch("var ow=st.ow,oh=st.oh,asp=ow/oh,fovY=0.8,","var ow=st.ow,oh=st.oh,asp=ow/oh,fovY=2*Math.atan(Math.tan(0.4)*28/Math.max(8,K('pG3Focal',28))),");
  for(const id of ['pTerrainPersp','pSpherePersp','pObjPersp','pDnaPersp'])patch(`var persp=+document.getElementById('${id}').value||`,`var persp=(window.__agFocal||1)*(+document.getElementById('${id}').value)||(window.__agFocal||1)*`);
  patch("var persp=+document.getElementById(prefix+'Persp').value||","var persp=(window.__agFocal||1)*(+document.getElementById(prefix+'Persp').value)||(window.__agFocal||1)*");
  patch("persp=g('pTerrainPersp',200),","persp=g('pTerrainPersp',200)*(window.__agFocal||1),");
  // A 3D camera wired after a 3D Model frames it like a lens: the camera's Rotate / Orbit / Tilt / Zoom / Focal length replace the
  // object's own Perspective, Tilt and Rotate, and the model keeps the same size at any resolution and in every render.
  patch("var rotAngle=_objSpinRot*_rotMul+dragRotY;","var rotAngle=window.__agCam?dragRotY-window.__agCam.yaw:_objSpinRot*_rotMul+dragRotY;if(window.__agCam){var _k=window.__agCam,_P=0.5*H*_k.f/Math.tan(0.4);persp=_P;baseR=_P*_k.scale;maxBump=baseR*0.15*elevScale*p.height;tiltRad=-_k.tilt-2*dragRotX;}else if(window.__agVZ){persp*=window.__agVZ;baseR*=window.__agVZ;maxBump*=window.__agVZ;}");
  const objProjection="var d=tz+persp+baseR;if(d<persp*.55)d=persp*.55;\n    var sx=centerX+rx*persp/d;\n    var sy=centerY+ty*persp/d;\n    if(_d3any)";
  patch(objProjection,objProjection.replace("var d=tz+persp+baseR;if(d<persp*.55)d=persp*.55;",
    "var d=window.__agCam?Math.max(persp*.02,window.__agCam.distance*persp-tz):Math.max(persp*.55,tz+persp+baseR);"));
  patch("var d=tz+o.persp+o.baseR;if(d<o.persp*.55)d=o.persp*.55;","var d=window.__agCam?window.__agCam.distance*o.persp-tz:tz+o.persp+o.baseR;if(d<o.persp*.02)d=o.persp*.02;");
  patch("    projected[vi]={sx:sx,sy:sy,h:Math.max(0,h/Math.max(1,maxBump))", "    if(window.__agCam){sx+=window.__agCam.panX*W*.5*window.__agCam.distance*persp/d;sy-=window.__agCam.panY*H*.5*window.__agCam.distance*persp/d;}\n    projected[vi]={sx:sx,sy:sy,h:Math.max(0,h/Math.max(1,maxBump))");
  patch("var sx=o.cx+rx*o.persp/d,sy=o.cy+ty*o.persp/d;","var sx=o.cx+rx*o.persp/d,sy=o.cy+ty*o.persp/d;if(window.__agCam){sx+=window.__agCam.panX*W*.5*window.__agCam.distance*o.persp/d;sy-=window.__agCam.panY*H*.5*window.__agCam.distance*o.persp/d;}");
  patch("var c=cam(v),d=Math.max(10,c[2]+o.persp+dOff),sx=o.cx+c[0]*o.persp/d,sy=o.cy+c[1]*o.persp/d;", "var c=cam(v),k=window.__agCam,d=Math.max(o.persp*.02,k?k.distance*o.persp-c[2]:c[2]+o.persp+dOff),sx=o.cx+c[0]*o.persp/d,sy=o.cy+c[1]*o.persp/d;if(k){sx+=k.panX*W*.5*k.distance*o.persp/d;sy-=k.panY*H*.5*k.distance*o.persp/d;}");
  patch("faces.sort(function(x,y){return y.depth-x.depth});","faces.sort(function(x,y){return window.__agCam?x.depth-y.depth:y.depth-x.depth});");
  patch("var dist=bnd/Math.sin(half)/Math.max(0.3,K('pG3Zoom',100)/100)*0.92/(simOpt.vZm||1);","var dist=window.__agSceneCam?window.__agSceneCam.distance/(simOpt.vZm||1):bnd/Math.sin(half)/Math.max(0.3,K('pG3Zoom',100)/100)*0.92/(simOpt.vZm||1);");
  patch("yaw=st.g3yaw+(simOpt.vYaw||0)*dg,","yaw=(window.__agSceneCam?0:st.g3yaw)+(simOpt.vYaw||0)*dg,");
  patch("yaw=st.spyaw+(simOpt.vYaw||0)*dg,","yaw=(window.__agSceneCam?0:st.spyaw)+(simOpt.vYaw||0)*dg,");
  patch("Math.max(-1.5,Math.min(1.5,K('pG3Tilt',18)*dg+(simOpt.vPit||0)*dg))","(K('pG3Tilt',18)+(simOpt.vPit||0))*dg");
  patch("Math.max(-1.5,Math.min(1.5,K('pGsTilt',12)*dg+(simOpt.vPit||0)*dg))","(window.__agSceneCam?.tilt??K('pGsTilt',12)*dg)+(simOpt.vPit||0)*dg");
  patch("xA=nrm3([zA[2],0,-zA[0]])","xA=[Math.cos(yaw),0,-Math.sin(yaw)]");
  patch("var xA=nrm([zA[2],0,-zA[0]])","var xA=walk?nrm([zA[2],0,-zA[0]]):[Math.cos(yaw),0,-Math.sin(yaw)]");
  patch("view[12]+=(simOpt.vPx||0)*dist*Math.tan(fovY/2)*asp;",
    "window.__agScene.objectView(view,typeof gX==='number'?[gX/dg,gY/dg,gZ/dg]:null);view[12]+=(simOpt.vPx||0)*dist*Math.tan(fovY/2)*asp;");
  patch("var near=Math.max(0.02,dist-bnd*1.6),far=dist+bnd*2.5,fl=",
    "var extent=Math.max(bnd+window.__agScene.objectOffset(),window.__agScene.groundExtent());var near=Math.max(0.02,dist-extent*1.6),far=dist+extent*2.5,fl=");
  patch("dist+(K('pG3Focus',50)-50)/50*bnd","dist+(K('pG3Focus',50)-50)/50*(window.__agSceneCam?2:bnd)");
  patch("var p=sample(r(),r(),r()).pos,o=i*8,x=p[0],y=-p[1],z=p[2];","var p=sample(r(),r(),r()).pos,o=i*8,_s=window.__agSceneCam?.scale||1,_a=window.__agSceneCam?.stretch||[1,1,1],x=p[0]*_s*_a[0],y=-p[1]*_s*_a[1],z=p[2]*_s*_a[2];");
  // Point clouds take the same lens; a model turned into points is framed like the model drawn as lines or polygons.
  patch("asp=st.ow/st.oh,fovY=0.8,half=","asp=st.ow/st.oh,fovY=2*Math.atan(Math.tan(0.4)/(window.__agFov||1)),half=");
  patch("var bnd=1.6,dist=bnd/Math.sin(half)/Math.max(0.3,K('pGsZoom'","var bnd=window.__agSplBnd||1.6,dist=bnd/Math.sin(half)/Math.max(0.3,K('pGsZoom'");
  patch("var bnd=window.__agSplBnd||1.6,dist=bnd/Math.sin(half)/Math.max(0.3,K('pGsZoom',100)/100)*0.92/(simOpt.vZm||1),","var bnd=window.__agSplBnd||1.6,dist=window.__agSceneCam?window.__agSceneCam.distance/(simOpt.vZm||1):bnd/Math.sin(half)/Math.max(0.3,K('pGsZoom',100)/100)*0.92/(simOpt.vZm||1),");
  patch("var near=Math.max(0.02,dist-bnd*1.6),far=dist+bnd*2.5,fl=1/Math.tan(fovY/2),pr=new Float32Array(16);",
    "window.__agScene.objectView(view,null);var extent=bnd*Math.max(1,(window.__agSceneCam?.scale||1)*Math.max(...(window.__agSceneCam?.stretch||[1])))*Math.max(1,...(window.__agObjectSound?.scale||[1]))+window.__agScene.objectOffset();var near=Math.max(0.02,dist-extent*1.6),far=dist+extent*2.5,fl=1/Math.tan(fovY/2),pr=new Float32Array(16);");
  patch("U.set(g3Mul(pr,view),0);\n    var set=", "U.set(g3Mul(pr,view),0);\n    window.__agScene.boundsRadius=bnd*Math.max(1,window.__agSceneCam?.scale||1,...(window.__agSceneCam?.stretch||[1]));window.__agScene.projectedMesh(U,dist);\n    var set=");
  patch('set(48,m00,m01,m02,0);set(52,m10,m11,m12,0);',
    "set(48,m00,m01,m02,window.__agSplDof||0);set(52,m10,m11,m12,dist+(K('pG3Focus',50)-50)/50*2);");
  patch("set(60,14/Math.max(0.3,spd),spd,K('pGsSzSnd',60)/100,0);",
    "set(60,14/Math.max(0.3,spd),spd,K('pGsSzSnd',60)/100,window.__agSceneCam?window.__agSceneCam.scale*0.3:1);");
  patch('var clip=u.vp*vec4f(p+off,1.0);','var clip=u.vp*vec4f(p+off*u.e.w,1.0);');
  patch('let nd=cr*max(vec2f(rad*u.pf.x,rad*u.pf.y)/w,u.pf.zw);',
    'let sharp=max(vec2f(rad*u.pf.x,rad*u.pf.y)/w,u.pf.zw);let blur=u.m0.w*0.1*abs(w-u.m1.w)/w;let b=vec2f(blur/u.a.x,blur);let spread=sqrt(sharp*sharp+b*b);let nd=cr*spread;al*=sharp.y*sharp.y/(spread.y*spread.y);');
  // Random effector on each axis: rotation X / Y / Z and scale X / Z next to the original's Y stretch.
  patch("['pG3RndRot','Random tilt',0,180,0,5,'deg','Random orientation of each clone.'],",
    "['pG3RndRX','Random rotate X',0,180,0,5,'deg','Random turn of each clone around X.'],['pG3RndRY','Random rotate Y',0,180,0,5,'deg','Random turn of each clone around Y.'],"+
    "['pG3RndRZ','Random rotate Z',0,180,0,5,'deg','Random turn of each clone around Z.'],"+
    "['pG3RndSX','Random scale X',0,100,0,5,'%','Random stretch of each clone along X.'],['pG3RndSZ','Random scale Z',0,100,0,5,'%','Random stretch of each clone along Z.'],");
  patch("'pG3RndCol','pG3RndRot','pG3RndPosX'","'pG3RndCol','pG3RndRX','pG3RndRY','pG3RndRZ','pG3RndSX','pG3RndSZ','pG3RndPosX'");
  patch("'g3-r-b':['pG3RndCol','pG3RndRot']","'g3-r-b':['pG3RndCol','pG3RndRX','pG3RndRY','pG3RndRZ','pG3RndSX','pG3RndSZ']");
  patch("var rr=K('pG3RndRot',0)*dg;set(76,rr,rr,rr,","set(1260,K('pG3RndSX',0)/100,0,K('pG3RndSZ',0)/100,{solid:0,dashed:1,dotted:2,dashdot:3,long:4}[simOpt.g3LinkStyle]||0);set(76,K('pG3RndRX',0)*dg,K('pG3RndRY',0)*dg,K('pG3RndRZ',0)*dg,");
  patch("S.y=S.y*exp(c.lt.x*1.6*(2.0*hr(ii,60u)-1.0));return S;}","S=S*exp(1.6*vec3f(c.rs3.x*(2.0*hr(ii,61u)-1.0),c.lt.x*(2.0*hr(ii,60u)-1.0),c.rs3.z*(2.0*hr(ii,62u)-1.0)));return S;}");
  patch("rad*(Math.exp(1.6*rndH)-1)*0.8","rad*(Math.exp(1.6*Math.max(rndH,K('pG3RndSX',0)/100,K('pG3RndSZ',0)/100))-1)*0.8");
}
const VIEW3D=['terrain','sphere','tetrahedron','dna','object','fractal'];
// Depth of field for the classic 3D drawers (Canvas 2D lines have no depth buffer): the drawer renders offscreen while its
// projected vertices fill a coarse nearest-depth grid; the frame is then rebuilt from four blur levels, each masked to
// the grid cells whose distance from the focus plane calls for it. Focus 0 is the near side of the object, 100 the far side.
const DOF_DRAWERS=['drawTerrain','drawSphere','drawPolyhedron','drawDNA','drawObjModel'];
function installDof(w){
  const d=w.document,cv=()=>{const c=d.createElement('canvas');return [c,c.getContext('2d')];};
  const [off,octx]=cv(),[lay,lctx]=cv(),[acc,actx]=cv(),[mask,mctx]=cv();
  const GW=64;let gh=36,grid=new Float32Array(GW*gh),zmin=0,zmax=0,sw=1,sh=1,depthFactor=1;
  const record=(i,j,z)=>{z*=depthFactor;if(i<0||j<0||i>=GW||j>=gh||!Number.isFinite(z))return;const k=j*GW+i;if(z<grid[k])grid[k]=z;if(z<zmin)zmin=z;if(z>zmax)zmax=z;};
  const point=(x,y)=>{const m=octx.getTransform();return [(m.a*x+m.c*y+m.e)*sw,(m.b*x+m.d*y+m.f)*sh];};
  const dz=(x,y,z)=>{const p=point(x,y);record(Math.floor(p[0]),Math.floor(p[1]),z);};
  const polygon=(pts,zs,ds)=>{
    const xy=zs.map((_,i)=>point(pts[i*2],pts[i*2+1]));
    for(let k=1;k<xy.length-1;k++){
      const ids=[0,k,k+1],[a,b,c]=ids.map(i=>xy[i]),den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);
      if(Math.abs(den)<1e-8)continue;
      const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),x1=Math.min(GW-1,Math.ceil(Math.max(a[0],b[0],c[0]))),
        y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),y1=Math.min(gh-1,Math.ceil(Math.max(a[1],b[1],c[1])));
      for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
        const x=i+.5,y=j+.5,u=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(y-c[1]))/den,v=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(y-c[1]))/den,q=1-u-v;
        if(Math.min(u,v,q)<-1e-5)continue;
        const wts=[u/ds[ids[0]],v/ds[ids[1]],q/ds[ids[2]]],sum=wts[0]+wts[1]+wts[2];
        record(i,j,(wts[0]*zs[ids[0]]+wts[1]*zs[ids[1]]+wts[2]*zs[ids[2]])/sum);
      }
    }
  };
  for(const name of DOF_DRAWERS){
    const orig=w[name];if(typeof orig!=='function')continue;
    w[name]=function(ctx,W,H,values,p,forExport,...rest){
      const cfg=w.__agDofCfg;
      if(!cfg||!ctx?.canvas)return orig.call(this,ctx,W,H,values,p,forExport,...rest);
      const cw=ctx.canvas.width,ch=ctx.canvas.height;
      for(const c of [off,lay,acc])if(c.width!==cw||c.height!==ch){c.width=cw;c.height=ch;}
      gh=Math.max(4,Math.round(GW*H/W));if(grid.length!==GW*gh)grid=new Float32Array(GW*gh);
      grid.fill(Infinity);zmin=Infinity;zmax=-Infinity;sw=GW/cw;sh=gh/ch;
      depthFactor=cfg.world&&w.__agCam?-1/(.5*Math.min(W,H)*w.__agCam.f/Math.tan(.4)):1;
      octx.setTransform(1,0,0,1,0,0);octx.clearRect(0,0,cw,ch);octx.setTransform(ctx.getTransform());
      for(const k of ['globalCompositeOperation','strokeStyle','fillStyle','lineWidth','lineCap','lineJoin','font','textAlign','textBaseline'])octx[k]=ctx[k];
      octx.globalAlpha=1;
      w.__agDz=dz;w.__agDpoly=polygon;let out;
      try{out=orig.call(this,octx,W,H,values,p,forExport,...rest);}finally{w.__agDz=null;w.__agDpoly=null;}
      composite(ctx,cw,ch,cfg);
      return out;
    };
  }
  function composite(ctx,cw,ch,cfg){
    const n=GW*gh,span=zmax-zmin;
    // Fill empty cells (between vertices) from their nearest neighbours.
    for(let pass=0;pass<8;pass++){let open=0;const g=grid.slice();
      for(let j=0;j<gh;j++)for(let i=0;i<GW;i++){const k=j*GW+i;if(g[k]!==Infinity)continue;let m=Infinity;
        if(i>0)m=Math.min(m,g[k-1]);if(i<GW-1)m=Math.min(m,g[k+1]);if(j>0)m=Math.min(m,g[k-GW]);if(j<gh-1)m=Math.min(m,g[k+GW]);
        if(m===Infinity)open++;else grid[k]=m;}
      if(!open)break;}
    const f=(cfg.focus??50)/100,R=Math.min(cw,ch)*(cfg.world?.05:.028)*Math.min(1,cfg.amt/100),lv=[0,R/3,R*2/3,R],wts=new Float32Array(n*4);
    for(let k=0;k<n;k++){const z=grid[k],t=z===Infinity||!(span>1e-6)?f:(z-zmin)/span,
      distance=cfg.world?(z===Infinity?0:Math.abs(z-(f-.5)*4)/Math.max(.1,w.__agCam.distance+z)):Math.abs(t-f)*2,
      r=Math.min(1,distance)*3,a=Math.min(2,Math.floor(r)),fr=Math.min(1,r-a);wts[k*4+a]=1-fr;wts[k*4+a+1]=fr;}
    if(mask.width!==GW||mask.height!==gh){mask.width=GW;mask.height=gh;}
    actx.setTransform(1,0,0,1,0,0);actx.globalCompositeOperation='source-over';actx.clearRect(0,0,cw,ch);actx.globalCompositeOperation='lighter';
    const img=mctx.createImageData(GW,gh);
    for(let L=0;L<4;L++){let any=false;
      for(let k=0;k<n;k++){const v=wts[k*4+L];img.data[k*4+3]=Math.round(v*255);if(v>0)any=true;}
      if(!any)continue;
      mctx.putImageData(img,0,0);
      lctx.setTransform(1,0,0,1,0,0);lctx.globalCompositeOperation='source-over';lctx.clearRect(0,0,cw,ch);
      lctx.filter=lv[L]>.3?`blur(${lv[L].toFixed(1)}px)`:'none';lctx.drawImage(off,0,0);lctx.filter='none';
      lctx.globalCompositeOperation='destination-in';lctx.imageSmoothingEnabled=true;lctx.drawImage(mask,0,0,cw,ch);
      actx.drawImage(lay,0,0);}
    ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.filter='none';ctx.drawImage(acc,0,0);ctx.restore();
  }
}
let sourcePromise;
async function engineSource() {
  if(!sourcePromise)sourcePromise=fetch(new URL('../index.html?v=particle-ranges-v1',location.href)).then(async r=>{
    if(!r.ok)throw Error(`Cannot load Audiograph engine: HTTP ${r.status}`);
    let html=await r.text();
    if(!html.includes('function getDefaultLayerParams'))throw Error('The parent page is not an Audiograph engine');
    // Load the trusted local app, not any project-provided source. Keep fonts and media offline.
    html=html.replace(/@import\s+url\((['"]?)[^'")]*\1\)\s*;?/g,'');
    // Cloner: shapes "mesh0".."mesh2" are the 3D objects wired into the Cloner node (an OBJ or the knot).
    const patch=(from,to)=>{if(!html.includes(from))throw Error('Audiograph engine patch target missing: '+from.slice(0,100));html=html.replace(from,to);};
    patch("['pSpSpeed','Launch speed',10,200,10,5,", "['pSpSpeed','Launch speed',0,400,10,1,");
    patch("(+document.getElementById('pObjNoise').value||50)/100","+document.getElementById('pObjNoise').value/100");
    patch("(+document.getElementById('pObjElev').value||60)/100","+document.getElementById('pObjElev').value/100");
    patch("if(shape==='sphere'){","if(/^mesh\\d$/.test(shape)){var om=(window.__agG3Meshes||[])[+shape[4]];if(om&&om.verts){var ov=om.verts,on=om.normals;for(var fi=0;fi<om.faces.length&&fi<500000;fi++){pbrMaterial=om.materials&&om.materials[om.faceMaterials&&om.faceMaterials[fi]];poly(om.faces[fi].map(function(ix){var authored=pbrMaterial&&om.pbrNormals,q=authored?authored[ix]:on[ix],sg=pbrMaterial&&!authored?-1:1,uv=om.uvs,uv1=om.uvs1,vc=om.vertexColors;return V([ov[ix][0]*.7,-ov[ix][1]*.7,ov[ix][2]*.7],q&&[q[0]*sg,-q[1]*sg,q[2]*sg],[uv&&Number.isFinite(uv[ix*2])?uv[ix*2]:0,uv&&Number.isFinite(uv[ix*2+1])?uv[ix*2+1]:0,uv1&&Number.isFinite(uv1[ix*2])?uv1[ix*2]:0,uv1&&Number.isFinite(uv1[ix*2+1])?uv1[ix*2+1]:0],vc&&[vc[ix*4],vc[ix*4+1],vc[ix*4+2],vc[ix*4+3]])}))}}}else if(shape==='sphere'){");
    // Animated models: a new pose keeps the faces, so the wireframe edges are reused and only the positions change.
    patch("var c=_objWireCache;if(c&&c.model===model&&c.maxFaces===maxFaces)return c.wire;","var c=_objWireCache;if(c&&c.model===model&&c.maxFaces===maxFaces)return c.wire;if(c&&c.model.faces===model.faces&&c.maxFaces===maxFaces&&model.faces.length<=maxFaces){c.model=model;c.wire={verts:model.verts,normals:model.normals,edges:c.wire.edges};return c.wire;}");
    // Meshes with their own wireframe (3D text outlines) draw those edges instead of every triangle.
    patch("var V=model.verts,Nm=model.normals,F=model.faces;","var V=model.verts,Nm=model.normals,F=model.faces;if(model.edges){_objWireCache={model:model,maxFaces:maxFaces,wire:{verts:V,normals:Nm,edges:model.edges}};return _objWireCache.wire;}");
    patch("function g3MeshMix(list,D){","function g3MeshMix(list,D){if(G.g3mv!==window.__agG3MeshVer){G.g3mv=window.__agG3MeshVer;for(var _k in G.g3m)if(_k.indexOf('mesh')>=0||_k.indexOf('source')>=0){try{G.g3m[_k].buf.destroy()}catch(e){}delete G.g3m[_k]}}");
    patch("return {pos:p,normal:n.map(function(x){return x/len})};","return {pos:p,normal:n.map(function(x){return x/len}),triangle:lo,weights:[w,u,v]};");
    // Cloner spacing: Y and Z reach as far as X.
    patch("['pG3SpY','Spacing Y',0,600,","['pG3SpY','Spacing Y',0,1000,");patch("['pG3SpZ','Spacing Z',0,600,","['pG3SpZ','Spacing Z',0,1000,");
    patch("return AG_G3_SHAPES.some(function(q){return q[0]===x})","return /^source\\d$/.test(x)?!!(window.__agCloneSources||[])[+x[6]]:/^mesh\\d$/.test(x)?!!(window.__agG3Meshes||[])[+x[4]]:AG_G3_SHAPES.some(function(q){return q[0]===x})");
    // WebGPU particles: each particle is drawn as a streak from where it was last frame (motion blur), so fast
    // particles leave continuous trails instead of rings of separate dots.
    patch("struct VO{@builtin(position) pos:vec4f,@location(0) uv:vec2f,@location(1) col:vec3f};","struct VO{@builtin(position) pos:vec4f,@location(0) uv:vec2f,@location(1) col:vec3f,@location(2) seg:f32};");
    patch("var o:VO;o.uv=vec2f(0.0);o.col=vec3f(0.0);o.pos=vec4f(2.0,2.0,0.0,1.0);","var o:VO;o.uv=vec2f(0.0);o.col=vec3f(0.0);o.seg=0.0;o.pos=vec4f(2.0,2.0,0.0,1.0);");
    patch("let cl=vec2f(p.pos.x/u.asp,-p.pos.y)+corner*szp*2.0/vec2f(u.ow,u.oh);",
      "var cl=vec2f(p.pos.x/u.asp,-p.pos.y)+corner*szp*2.0/vec2f(u.ow,u.oh);var uvv=cr;var dim=1.0;"+
      "if(u.x12<0.0){let dpx=vec2f(p.vel.x/u.asp,-p.vel.y)*u.dt*(-0.5*u.x12)*vec2f(u.ow,u.oh);let dl=length(dpx);let L=min(dl,szp*280.0);"+
      "if(L>szp*0.3){let dir=dpx/max(dl,1e-5);let nrm=vec2f(-dir.y,dir.x);let sg=L/szp;let along=mix(-sg-1.0,1.0,(cr.x+1.0)*0.5);"+
      "cl=vec2f(p.pos.x/u.asp,-p.pos.y)+(dir*along+nrm*cr.y)*szp*2.0/vec2f(u.ow,u.oh);uvv=vec2f(along,cr.y);o.seg=sg;dim=1.0/(1.0+0.12*sg);}}");
    patch("o.pos=vec4f(cl,0.0,1.0);o.uv=cr;o.col=c*u.pglow","o.pos=vec4f(cl,0.0,1.0);o.uv=uvv;o.col=dim*c*u.pglow");
    patch("@fragment fn pFS(i:VO)->@location(0) vec4f{let d=dot(i.uv,i.uv);","@fragment fn pFS(i:VO)->@location(0) vec4f{let qx=i.uv.x-clamp(i.uv.x,-i.seg,0.0);let d=qx*qx+i.uv.y*i.uv.y;");
    patch("var o=baseUniforms(st,k,st.lastDt||1/60);setU(st,o);upload(st);","var o=baseUniforms(st,k,(st.lastDt||1/60)*(kd==='particles'?(st.subs||1):1));setU(st,o);upload(st);");
    // A selected output resolution controls render targets; simulation grid/particle quality stays independent.
    patch("var tr=st.tr,sc=Math.min(1,tr.o/Math.max(W,H));","var tr=st.tr,sc=window.__agProOutputResolution?1:Math.min(1,tr.o/Math.max(W,H));");
    patch3dLighting(patch);
    patchParticles3d(patch);
    patchPbr(patch);
    patchPalette(patch);
    patch("['pG3EfRot','Rotate',-360,360,0,5,'deg','Loud clones tumble by up to this angle.'],",
      "['pG3EfRot','Rotate',-360,360,0,5,'deg','Loud clones tumble by up to this angle.'],['pG3EfRX','Rotate X',-360,360,0,5,'deg','Sound rotation X.'],['pG3EfRY','Rotate Y',-360,360,0,5,'deg','Sound rotation Y.'],['pG3EfRZ','Rotate Z',-360,360,0,5,'deg','Sound rotation Z.'],['pG3EfScale','Uniform scale',-100,800,0,5,'%','Uniform sound scale.'],");
    patch("var efr=K('pG3EfRot',0)*dg*enr;set(36,efr*0.5,efr,0,st.g3spin);",
      "set(36,K('pG3EfRX',0)*dg*enr,K('pG3EfRY',0)*dg*enr,K('pG3EfRZ',0)*dg*enr,st.g3spin);");
    patch("set(32,mv[0],mv[1],mv[2],0);","set(32,mv[0],mv[1],mv[2],K('pG3EfScale',0)/100*enr);");
    patchScene(patch);
    patch("G.status='ready';G.msg='';refreshUI();", "G.status='ready';G.msg='';refreshUI();window.__agScene?.onReady?.();");
    patchEnvironment(patch);
    patch("fn anch(p:vec3f,S:vec3f)->vec3f{let a=c.sx.w*0.7;return vec3f(p.x*S.x,(p.y+a)*S.y-a,p.z*S.z);}",
      "fn anch(p:vec3f,S:vec3f,sc:f32)->vec3f{let a=c.sx.w*0.7;return vec3f(p.x*S.x,(p.y+a)*S.y-a/max(0.02,sc),p.z*S.z);}");
    patch("anch(vin.pos,S)","anch(vin.pos,S,I.rot.w)");
    patch("anch(vin.pos,cloneS(I,ii))","anch(vin.pos,cloneS(I,ii),I.rot.w)");
    patch("anch(vin.pos,cloneS(J,ii))","anch(vin.pos,cloneS(J,ii),J.rot.w)");
    patch("var _model=_objActiveModel();","window.__agScene.beforePaint(ctx,W,H);var _model=window.__agScene.stretchModel(_objActiveModel());");
    patch("var dz=sv[2]*baseR+sn[2]*h;","var dz=sv[2]*baseR+sn[2]*h;if(window.__agObjectSound){var q=window.__agScene.soundPoint(dx,dy,dz,persp);dx=q[0];dy=q[1];dz=q[2];}");
    patch("var nnx=sn[0]*cosR+sn[2]*sinR;","if(window.__agObjectSound)sn=window.__agScene.soundNormal(sn);var nnx=sn[0]*cosR+sn[2]*sinR;");
    patch("var rx=x*cosR+z*sinR,rz=-x*sinR+z*cosR,ty=y*cosT-rz*sinT,tz=y*sinT+rz*cosT;",
      "if(window.__agObjectSound){var q=window.__agScene.soundPoint(x,y,z,o.persp);x=q[0];y=q[1];z=q[2];}var rx=x*cosR+z*sinR,rz=-x*sinR+z*cosR,ty=y*cosT-rz*sinT,tz=y*sinT+rz*cosT;");
    patch("var dx=v[0]*R0,dy=v[1]*R0,dz=v[2]*R0,rx=dx*cosR+dz*sinR,rz=-dx*sinR+dz*cosR;",
      "var dx=v[0]*R0,dy=v[1]*R0,dz=v[2]*R0;if(window.__agObjectSound){var q=window.__agScene.soundPoint(dx,dy,dz,o.persp);dx=q[0];dy=q[1];dz=q[2];}var rx=dx*cosR+dz*sinR,rz=-dx*sinR+dz*cosR;");
    patch("var edges=_wire.edges.slice();","window.__agScene.classicSurface(ctx,projected,_model,_wire,persp);var edges=_wire.edges.slice();");
    patch("return db-da;","return window.__agCam?da-db:db-da;");
    patch("if(pa.nz>0.1&&pb.nz>0.1)","if(window.__agCam?(pa.nz<-.1&&pb.nz<-.1):(pa.nz>.1&&pb.nz>.1))");
    patch("if(!pt||pt.nz>0.1)continue;","if(!pt||(window.__agCam?pt.nz<-.1:pt.nz>.1))continue;");
    patch("var PV=V.map(proj);","var PV=V.map(proj);if(o.model)window.__agScene.classicSurface(ctx,PV,o.model,wire,o.persp);");
    patch("d3:_d3any?_d3:null,time:time});\n  if(objSignal==='poly')","d3:_d3any?_d3:null,time:time,model:_model});\n  if(objSignal==='poly')");
    // Depth of field for the classic 3D line drawers: every projected vertex reports its screen position and depth.
    const DZ='window.__agDz&&window.__agDz';
    patch("rowPts.push({sx:sx,sy:sy,h:hVal/Math.max(1,maxH)});",DZ+"(sx,sy,d);rowPts.push({sx:sx,sy:sy,h:hVal/Math.max(1,maxH)});");
    patch("rowPts.push({sx:sx,sy:sy,h:grid[la][lo]/Math.max(1,maxBump),vis:visible,depth:rz,",DZ+"(sx,sy,rz);rowPts.push({sx:sx,sy:sy,h:grid[la][lo]/Math.max(1,maxBump),vis:visible,depth:rz,");
    patch("projected.push({sx:sx,sy:sy,h:pt.h,nz:tnz,depth:tz,",DZ+"(sx,sy,tz);projected.push({sx:sx,sy:sy,h:pt.h,nz:tnz,depth:tz,");
    patch("projected[vi]={sx:sx,sy:sy,h:Math.max(0,h/Math.max(1,maxBump)),nz:tnz,depth:tz,",DZ+"(sx,sy,tz);projected[vi]={sx:sx,sy:sy,h:Math.max(0,h/Math.max(1,maxBump)),nz:tnz,depth:tz,");
    patch("var pts=[],depth=0,ok=true;","var pts=[],zs=[],ds=[],depth=0,ok=true;");
    patch("pts.push(sx,sy);depth+=tz}","pts.push(sx,sy);zs.push(tz);ds.push(d);"+DZ+"(sx,sy,tz);depth+=tz}");
    patch("if(!ok)continue;\n    var rnx=","if(!ok)continue;window.__agDpoly&&window.__agDpoly(pts,zs,ds);window.__agScene.polygon(ctx,pts,zs,ds,o.persp);\n    var rnx=");
    patch("var rnx=nx*cosR+nz*sinR,","if(window.__agObjectSound){var q=window.__agScene.soundNormal([nx,ny,nz]);nx=q[0];ny=q[1];nz=q[2];}var rnx=nx*cosR+nz*sinR,");
    patch("strand1.push({sx:sx1,sy:sy1,z:rz1,",DZ+"(sx1,sy1,rz1);"+DZ+"(sx2,sy2,rz2);strand1.push({sx:sx1,sy:sy1,z:rz1,");
    patch("if(o.d3){var q=distortLinear(sx,sy,W,H,o.d3);sx=q.x;sy=q.y}return[sx,sy,c[2]]}","if(o.d3){var q=distortLinear(sx,sy,W,H,o.d3);sx=q.x;sy=q.y}"+DZ+"(sx,sy,c[2]);return[sx,sy,c[2]]}");
    // Wired emit assets are whole frames; 100% maps a source pixel back to its frame position.
    patch("o.emitScale=K('pEmitScale',65)/100;","o.emitScale=K('pEmitScale',65)/100*(asset&&asset.frame?(st.asp||1):1);");
    const base=new URL('../',location.href).href;
    const policy="default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self' data: blob:; img-src 'self' data: blob:; media-src 'self' data: blob:";
    // Smoke takes its palette: the original keeps a quarter of a fixed grey in its albedo, which turns coloured smoke grey.
    patch("let albedo=mix(vec3f(0.78,0.8,0.84),tint,select(u.tintMix,1.0,sourceColor));","let albedo=mix(vec3f(0.78,0.8,0.84),tint,select(max(u.tintMix,0.95),1.0,sourceColor));");
    return html.replace('<head>',`<head><base href="${base}"><meta http-equiv="Content-Security-Policy" content="${policy}">`);
  });
  return sourcePromise;
}
export let WIDTH=960,HEIGHT=540;
export const BINS=2048;
export function setRenderResolution(height,{audition=false}={}){
  if(![540,720,1080,1440,2160].includes(height)&&!(audition&&height===270))throw Error('Unsupported output resolution');
  HEIGHT=height;WIDTH=height*16/9;
}
// A small preview of a loaded picture or video frame for the inspector.
function thumb(src,w,h){try{const k=Math.min(1,160/Math.max(w,h,1)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));c.getContext('2d').drawImage(src,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.8);}catch{return '';}}
// Still models draw every triangle on the GPU (Normal, Point cloud) up to STATIC_TRIS; animated ones keep gltf.js's lighter budget, since they are re-posed every frame.
const STATIC_TRIS=500000;
function staticDetail(m){let n=0;for(const me of m.meshes)for(const p of me.prims)n+=p.idx.length/3;m.faceStep=Math.max(1,Math.ceil(n/STATIC_TRIS));m.faces=null;}
const SOLIDS=['knot','cube','torus','cylinder','cone','ico','pyramid','frame','text3d'];
// The page owns the one camera stream; engines receive clones, so the frames never ask for permission themselves.
let cameraProvider=null;
export function setCameraProvider(fn){cameraProvider=fn;}
const OPT_ID=/^[a-zA-Z][a-zA-Z0-9_]{0,40}$/;
// Chips Pro expresses as node types instead (media source, built-in model, OBJ → point cloud).
const HIDDEN=/setVidSource|setPixelWarpSource|objToPointCloud|setObjModel|setObjLayout/;
const strCache=new WeakMap();
const str=o=>{if(!o||typeof o!=='object')return JSON.stringify(o??{});let v=strCache.get(o);if(v===undefined){v=JSON.stringify(o);strCache.set(o,v);}return v;};
const jobKey=job=>[job.mode,job.source||'',job.mesh?'mesh':'',job.poly?'poly':'',job.classicObject?'object':'',job.wiredEmit?'wired':'',job.objectKey||'',job.sceneObject?.detail??'',str(job.chips||{}),job.look&&Object.keys(job.look).length?str(job.look):''].join('|')
// Same parameters as last frame? (objects compare by content; they are small)
// The original's underscore keys that only move one slider (setLayoutParams does nothing else with them).
const QUICK={_contrast:'pContrast',_sensitivity:'pSensitivity',_height:'pHeight',_thick:'pThick',_zoom:'pZoom',_offX:'pOffX',_offY:'pOffY',_rotation:'pRotation',
  _speed:'pSpeed',_amplify:'pAmplify',_twist:'pTwist',_bulge:'pBulge',_wave:'pWave',_waveFreq:'pWaveFreq',_depth:'pDepth',_ripple:'pRipple'};
function quickSet(d,a,b){
  if(!b)return null;const out=[];
  for(const k in b)if(!(k in a))return null;
  for(const k in a){const x=a[k],y=b[k];if(x===y)continue;if(x&&y&&typeof x==='object'&&typeof y==='object'&&str(x)===str(y))continue;
    if(typeof x!=='number'||typeof y!=='number')return null;
    const id=k[0]==='_'?QUICK[k]:k==='pTextSlant'?null:k,e=id&&d.getElementById(id);if(!e||e.type==='file')return null;out.push([e,x]);}
  return out;
}
function sameParams(a,b){
  if(!a||!b)return false;
  for(const k in a){const x=a[k],y=b[k];if(x===y)continue;if(x&&y&&typeof x==='object'&&typeof y==='object'&&str(x)===str(y))continue;return false;}
  for(const k in b)if(!(k in a))return false;
  return true;
}

function lowpass(src,dst,rate,hz){
  const w=2*Math.PI*hz/rate,al=Math.sin(w)/(2*Math.SQRT1_2),c=Math.cos(w),a0=1+al,b0=(1-c)/2/a0,b1=(1-c)/a0,b2=b0,a1=-2*c/a0,a2=(1-al)/a0;
  const n=Math.min(src.length,dst.length);
  for(let pass=0;pass<2;pass++){let x1=0,x2=0,y1=0,y2=0;const from=pass?dst:src;
    for(let i=0;i<n;i++){const x=from[i],y=b0*x+b1*x1+b2*x2-a1*y1-a2*y2;x2=x1;x1=x;y2=y1;y1=y;dst[i]=y;}}
  for(let i=n;i<dst.length;i++)dst[i]=0;
}
// A fake AnalyserNode living in the engine realm. Pro writes freq/wave each frame.
function fakeAnalyser(audio) {
  const dummy=()=>({type:'',frequency:{value:0},Q:{value:0},gain:{value:0},connect(){},disconnect(){}});
  // The original detects bass hits on the sound low-passed at 140 Hz (two 12 dB biquads); do the same here.
  const bass={fftSize:2048,frequencyBinCount:1024,getFloatTimeDomainData(buf){lowpass(audio.wave,buf,context.sampleRate,140);},getByteFrequencyData(buf){buf.fill(0);},connect(){},disconnect(){}};
  const context={sampleRate:48000,createBiquadFilter:dummy,createGain:dummy,createAnalyser:()=>bass,destination:{}};
  return {fftSize:BINS*2,frequencyBinCount:BINS,smoothingTimeConstant:.75,minDecibels:-100,maxDecibels:-30,context,
    getByteFrequencyData(buf){buf.set(audio.freq.subarray(0,buf.length));},
    getFloatFrequencyData(buf){for(let i=0;i<buf.length;i++)buf[i]=-100+audio.freq[i]/255*70;},
    getByteTimeDomainData(buf){for(let i=0;i<buf.length;i++)buf[i]=128+audio.wave[i%audio.wave.length]*127;},
    getFloatTimeDomainData(buf){for(let i=0;i<buf.length;i++)buf[i]=audio.wave[i%audio.wave.length];},
    connect(){},disconnect(){}};
}

// Keep onset bursts at full strength, but back off the continuous bass-driven forces.
const PUNCH={pSimSens:60,pSimReact:55,pSimBurst:100,pSimBass:130,pSimAttack:15,pSimRelease:150};
export const SIM_TUNE={simparticles:{pSimAttack:25,pSimRelease:230},
  simfluid:{...PUNCH,pSimEnergy:50},simsand:PUNCH,
  simsmoke:{pSimSens:60,pSimReact:40,pSimBurst:100,pSimBass:115,pSimAttack:25,pSimRelease:220}};
export class EmitterEngine {
  constructor(id,onError,onReady) {
    this.id=id;this.onError=onError;this.onReady=onReady;this.status='starting';this.disposed=false;this.mode='';this.mediaName='';this.mediaKind='';this.generation=0;
    this.baseKey='';this.base=null;this.lastText=null;this.frames=0;
    this.audio={freq:new Uint8Array(BINS),wave:new Float32Array(2048)};
    this.canvas=document.createElement('canvas');this.canvas.width=WIDTH;this.canvas.height=HEIGHT;this.ctx=this.canvas.getContext('2d');
    this.ready=this.init().catch(error=>{if(!this.disposed){this.status='error';this.error=error.message;this.onError(error.message);}return false;});
  }
  async init() {
    const html=await engineSource();if(this.disposed)return false;
    const iframe=document.createElement('iframe');this.iframe=iframe;
    iframe.title='Isolated Audiograph Emitter engine';
    iframe.setAttribute('allow','camera \'none\'; microphone \'none\'; display-capture \'none\'');
    const loaded=new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('Audiograph engine did not start within 20 seconds')),20000);
      iframe.onload=()=>{clearTimeout(timeout);resolve();};iframe.onerror=()=>{clearTimeout(timeout);reject(Error('Audiograph engine frame failed to load'));};
      this.cancelLoad=()=>{clearTimeout(timeout);resolve();};
    });
    iframe.srcdoc=html;document.getElementById('engines').append(iframe);await loaded;
    if(this.disposed)return false;
    const w=iframe.contentWindow;
    if(typeof w.getDefaultLayerParams!=='function'||!w.agSim||!w.agDrawDensity||typeof w.liveAnimLoop!=='function')throw Error('Renderer API unavailable in the parent app');
    this.w=w;
    installPbr(w);
    installEnvironment(w);
    w.addEventListener('error',event=>this.fail(`Emitter engine: ${event.message}`));
    w.alert=message=>{message=String(message);if(/camera/i.test(message)){this.camError=message;this.onError(message);}else this.fail(message);};
    if(w.navigator.mediaDevices)w.navigator.mediaDevices.getUserMedia=async c=>{
      if(!c?.video||c.audio||!cameraProvider)throw Error('Only the shared camera is available to Pro engines');
      return (await cameraProvider()).clone();
    };
    if(w.rafId)w.cancelVisualFrame(w.rafId);
    w.requestVisualFrame=()=>0;w.cancelVisualFrame=()=>{};
    w.audioBuffer=null;w.playing=false;w.particlesOn=false;w.agSim.noPrewarm=true;w.dprCap=1;w.canvasBg='rgba(0,0,0,0)';
    this.resize();
    w.analyser=fakeAnalyser(this.audio);w.liveMode=true;w.livePaused=false;
    try{w.localStorage.removeItem('audiograph_bass');}catch{}
    // The app's stacked render loop reads the panel back (getLayoutParams) and re-applies it (setLayoutParams) twice per
    // frame. During a Pro frame the parameters are already applied, so those round trips return / skip the frame's object.
    const realSet=w.setLayoutParams,realGet=w.getLayoutParams;this.realSet=realSet;
    w.setLayoutParams=q=>{if(this.frameP&&q===this.frameP)return;this.applied=null;realSet(q);};
    w.getLayoutParams=()=>this.frameP||realGet();
    // These hidden sliders are backend parameters; their HTML steps must not snap Pro's world transforms.
    for(const id of ['pG3Size','pG3ObjX','pG3ObjY','pG3ObjZ','pG3GrX','pG3GrY','pG3GrZ','pG3EfRX','pG3EfRY','pG3EfRZ','pG3EfScale','pG3Tilt','pG3Focal']){
      const input=w.document.getElementById(id);if(!input)continue;input.step='any';
      if(['pG3Size','pG3ObjX','pG3ObjY','pG3ObjZ'].includes(id)){input.min='0.000001';input.max='1000000';}
    }
    w.document.getElementById('pHeight').max=TYPES.waveform3d.props.height.max;
    this.defaults=w.getDefaultLayerParams();
    for(const T of Object.values(TYPES))if(T.force)for(const s of Object.values(T.props)){
      const input=s.key&&w.document.getElementById(s.key);if(!input||s.kind!=='number')continue;
      const gain=s.key==='pSpTurbScale'?1:10;
      input.min=Math.min(+input.min,s.min*gain);input.max=Math.max(+input.max,s.max*gain);input.step='any';
    }
    for(const id of ['pSpin','pSpeed']){
      const input=w.document.getElementById(id);input.max=id==='pSpin'?500:50;input.step='any';
    }
    // Simulations keep the original's sound reaction (audio contrast, swirl by sound, exposure) and quality.
    Object.assign(this.defaults,{_particlesOn:false,_simId:1});
    this.defaults._sim={...w.AG_SIM_DEF_OPT};
    w.stackMode=true;w.activeLayerIdx=0;w.stackLayouts=[{layout:'linear',opacity:100,params:this.defaults}];
    installDof(w);
    installScene(w);w.__agScene.onReady=this.onReady;installPalette(w);
    installParticleControls(w);
    this.status='ready';this.onReady?.();return true;
  }
  fail(message) {if(this.disposed)return;this.status='error';this.error=message;this.onError(message);}
  resize(){
    this.canvas.width=WIDTH;this.canvas.height=HEIGHT;
    if(this.iframe){this.iframe.style.width=WIDTH+'px';this.iframe.style.height=HEIGHT+'px';}
    if(this.w){this.w.__agProOutputResolution=HEIGHT>540;const fc=this.w.frameCv;fc.style.cssText=`position:fixed;left:0;top:0;width:${WIDTH}px;height:${HEIGHT}px;display:block`;this.w.sizeCanvas(fc);}
  }
  container(mode=this.mode){return this.w?.document.getElementById('layoutOpts_'+mode);}
  // Switch the trusted app to a layout, replay chip choices, snapshot the resulting parameters.
  prepare(job) {
    const w=this.w,solid=job.classicObject||SOLIDS.includes(job.mode),mode=solid?'object':job.mode;
    const key=jobKey(job);
    if(key===this.baseKey)return mode;
    this.applied=null;
    if(mode!==this.mode){
      if(this.video){if(mode==='video')this.video.play().catch(error=>this.fail('Video playback: '+error.message));else this.video.pause();}
      w.agSim.reset();this.mode=mode;this.generation++;this.lastText=null;
      if(mode.startsWith('sim')&&!w._agIsSim(mode))throw Error(`${job.mode} is not available in this Audiograph build`);
    }
    const size=w.document.getElementById('pEmitScale'),look=this.withLook(job.look);
    size.max=job.wiredEmit?250:150;
    const params=job.wiredEmit?{...look,pEmitScale:job.look?.pEmitScale??100}:look;
    w.stackLayouts[0].layout=mode;w.layoutMode=mode;w.setLayoutParams(params);
    // Shapes the original has no built-in model for arrive as a mesh from the 3D Object node.
    const obj=job.sceneObject;
    if(job.classicObject&&job.mode!=='model'&&job.mode!=='knot'){
      const native=obj.prim?w.agSim.particleMesh(obj.shape,obj.detail??4):null;
      if(native)w._objBuiltinCache[job.mode]={verts:native.verts.map(v=>[v[0],-v[1],v[2]]),normals:native.normals.map(v=>[v[0],-v[1],v[2]]),faces:native.polygons,isNative:true,isDefault:true};
      else w._objBuiltinCache[job.mode]=obj.mesh==='knot'?(w._objDefault||=w._objDefaultModel()):{...obj.mesh,isDefault:true};
    }
    if(mode==='object'){w.objBuiltin=solid&&job.mode!=='model'?job.mode:'file';}
    try{if(mode==='object')w.setObjLayout(w.objBuiltin,null);else w.setLayout(mode,null);}catch(e){console.warn(e);}
    if(job.source){const b=[...(this.container()?.querySelectorAll('.mode-btns button')||[])].find(b=>(b.getAttribute('onclick')||'').includes(job.source));if(b&&!b.classList.contains('on'))try{b.click();}catch(e){console.warn(e);}}
    if(job.mesh){w.simOpt.spSrc='mesh';w.simOpt.spMesh=this.mediaKind==='object'?'obj':'knot';try{w.syncSimUI();}catch{}w.agSim.reset();}
    else if(job.splat&&w.simOpt.spSrc==='mesh'){w.simOpt.spSrc='galaxy';try{w.syncSimUI();}catch{}}
    const groups=this.chipGroups();
    // Growth starts as Coral unless the look or a chip picks the type.
    if(mode==='growth'&&!job.look?._growType){const b=groups.flatMap(g=>g.buttons).find(b=>/setGrowType\('coral'/.test(b.getAttribute('onclick')||''));
      if(b&&!b.classList.contains('on')&&!Object.values(job.chips||{}).includes('Vine'))try{b.click();}catch(e){console.warn(e);}}
    for(const [k,label] of Object.entries(job.chips||{})){
      const g=groups[k];if(!g)continue;
      const b=g.buttons.find(b=>b.textContent.trim()===label);
      if(b&&!b.classList.contains('on'))try{b.click();}catch(e){console.warn(e);}
    }
    // Polygons: the 3D Object's faces drawn filled (after the chips, so a remembered Signal chip can't override it).
    if(mode==='object'){w.objSignal=job.poly?'poly':w.objSignal==='poly'?'shape':w.objSignal;try{w.syncObjSignalUI();}catch(e){console.warn(e);}}
    this.base={...params,...w.getLayoutParams()};
    if(job.sceneObject){
      if(mode==='object'&&job.opts?.pObjGap==null&&job.look?.pObjGap==null)this.base.pObjGap=0;
      if(mode==='simcloner'&&job.opts?.pSimBloom==null&&job.look?.pSimBloom==null)this.base.pSimBloom=0;
    }
    if(mode==='simparticles')this.base.pSpGravity=0;
    this.baseKey=key;return mode;
  }
  // Template looks: original layer parameters on top of the engine defaults (simulations never auto-switch).
  withLook(look) {
    const tune=SIM_TUNE[this.mode];
    if(!look||!Object.keys(look).length)return tune?{...this.defaults,...tune}:this.defaults;
    const p={...this.defaults,...tune,...look};
    if(look._sim)p._sim={...this.defaults._sim,...look._sim,auto:'off'};
    if(look._postFx)p._postFx=this.w.pfxNorm(look._postFx);
    return p;
  }
  chipGroups() {
    const box=this.container();if(!box)return [];
    return [...box.querySelectorAll('.mode-btns')].map(g=>({el:g,buttons:[...g.querySelectorAll('button')]}));
  }
  // Introspect the original panel for the current layout: knobs, chips, text fields.
  controls(job,includeLegacy=false) {
    if(this.status!=='ready')return null;
    this.prepare(job);
    const box=this.container();if(!box)return [];
    const shown=e=>{for(let x=e;x&&x!==box;x=x.parentElement){if(x.style.display==='none'||x.hidden||x.classList.contains('ag-na'))return false;}return true;};
    const label=e=>{const row=e.closest('.prow,.sim-row,.ag-row')||e.parentElement;const l=row?.querySelector('.prow-label,.sublabel,label,span');return (l&&!l.contains(e)?l.textContent:'').trim().replace(/\s+/g,' ').slice(0,40);};
    const out=[],groups=this.chipGroups(),simSource=!!this.w._simEmitterKey(this.mode);
    for(const e of box.querySelectorAll('input[type=range],.mode-btns')){
      const wiredSource=job.wiredEmit&&(e.id==='pEmitScale'||e.id==='pEmitPoints'&&this.mode!=='simparticles');
      if(!shown(e)&&!wiredSource)continue;
      if(simSource&&!includeLegacy&&(e.id==='pEmitRZ'||e.id==='pSmSpeed'))continue;
      if(e.classList.contains('mode-btns')){
        const hide=job.mesh?/setSimOpt\('sp(Src|Mesh)'/:job.splat?/setSimOpt\('(spSrc','mesh|spMesh)'/:null;
        const idx=groups.findIndex(g=>g.el===e),buttons=groups[idx].buttons.filter(b=>{const on=b.getAttribute('onclick')||'';return b.style.display!=='none'&&!/getElementById\([^)]*\)\.click\(\)/.test(on)&&!HIDDEN.test(on)&&!hide?.test(on)&&
          !((this.mode==='simparticles'||this.mode==='simfluid')&&/simApplyPreset/.test(on))&&
          !(simSource&&/simResetSettings/.test(on));});
        if(!buttons.length)continue;
        const action=buttons.every(b=>/simRestart|simReset|simReinit|Preset|Shuffle|objToPointCloud|click\(\)/i.test(b.getAttribute('onclick')||''));
        out.push({type:'chips',key:String(idx),label:label(e),action,onclick:buttons[0].getAttribute('onclick')||'',options:buttons.map(b=>({label:b.textContent.trim(),on:b.classList.contains('on')}))});
      }else if(OPT_ID.test(e.id))out.push({type:'range',id:e.id,label:label(e)||e.id,min:+e.min,max:+e.max,step:+e.step||1,value:+(e.id==='pEmitScale'&&job.wiredEmit?this.base.pEmitScale:e.value),def:job.wiredEmit&&e.id==='pEmitScale'?100:+(SIM_TUNE[this.mode]?.[e.id]??this.defaults[e.id]??e.defaultValue)});
    }
    return out;
  }
  simSource(job,key) {
    if(this.status!=='ready')return;
    this.prepare(job);
    return this.base._sim?.[key];
  }
  // Range of one emitter option knob (for driven option ports), cached per layout + chip state.
  optRange(job,id) {
    if(this.status!=='ready')return null;
    const key=jobKey(job);
    if(this.rangeKey!==key){this.ranges=new Map((this.controls(job,true)||[]).filter(c=>c.type==='range').map(c=>[c.id,c]));this.rangeKey=key;}
    return this.ranges.get(id)||null;
  }
  // Perform a chip click (presets / restart / choice) and report the resulting range values.
  click(job,key,label) {
    this.prepare(job);
    const g=this.chipGroups()[key];if(!g)throw Error('That option is no longer available');
    const b=g.buttons.find(b=>b.textContent.trim()===label);if(!b)throw Error('Unknown option '+label);
    b.click();this.applied=null;this.base=this.w.getLayoutParams();
    const ranges={};
    for(const e of this.container().querySelectorAll('input[type=range]'))if(OPT_ID.test(e.id)&&+e.value!==(job.wiredEmit&&e.id==='pEmitScale'?100:+(SIM_TUNE[this.mode]?.[e.id]??this.defaults[e.id]??e.defaultValue)))ranges[e.id]=+e.value;
    return {ranges,on:b.classList.contains('on')};
  }
  // Render one frame of the emitter with parameter overrides. Returns the engine canvas.
  draw(job, performanceSettings) {
    if(this.status==='error')throw Error(this.error);
    this.drawnAt=performance.now();
    if(this.status!=='ready')return null;
    this.w.__agEnvironment.set(job.environment);
    if(job.templateMorph)return this.drawTemplateMorph(job,performanceSettings);
    if(job.mode==='simfluid3d')return this.drawFluid(job,performanceSettings);
    if(this.fluid){this.fluid.dispose();this.fluid=null;}
    const w=this.w,mode=this.prepare(job);
    const soundActor=!!job.sceneObject||mode==='simcloner',soundOn=!!job.mods?._soundEffector;
    if(soundActor&&!soundOn){
      const freq=this.silentFreq?.length===job.audio?.freq?.length?this.silentFreq:(this.silentFreq=new Uint8Array(job.audio?.freq?.length||BINS));
      const wave=this.silentWave?.length===job.audio?.wave?.length?this.silentWave:(this.silentWave=new Uint8Array(job.audio?.wave?.length||BINS).fill(128));
      job={...job,audio:{...job.audio,freq,wave,song:null,drive:{bass:0,beat:0}},response:{...job.response,intensity:0}};
    }else if(soundActor){
      job={...job,response:{intensity:job.mods._soundIntensity??100,punch:job.mods._soundPunch??60,release:job.mods._soundRelease??220,dynamics:job.mods._soundDynamics??50}};
    }
    if(performanceSettings?.dof===false||performanceSettings?.motionBlur===false)job={...job,mods:{...job.mods,
      ...(performanceSettings.dof===false?{pG3Dof:0}:{}),...(performanceSettings.motionBlur===false?{pG3Mb:0}:{})}};
    w.__agObjectComposite=!!job.sceneObject;
    w.__agScene.start(!!job.wantDepth,!!job.wantSource,job.surfaceFlowTime==null?null:flowPhase(job.surfaceFlowTime),!!job.wantCollision,!!job.wantBounds);
    w.__agScene.rigidConfig=job.rigid||null;
    w.__agScene.groundConfig=job.ground||null;w.__agScene.groundOnly=!!job.groundOnly;
    w.__agScene.onGeometry=job.onGeometry||null;
    const root=job.objectTransform,rotation=rotationMatrix(root?.rotation||[0,0,0]),
      origin=rotatePoint(root?.position||[0,0,0],root?.rotation||[0,0,0],true);
    w.__agScene.groundMatrix=new Float32Array([rotation[0],rotation[1],rotation[2],0,rotation[3],rotation[4],rotation[5],0,rotation[6],rotation[7],rotation[8],0,-origin[0],-origin[1],-origin[2],1]);
    if(job.need&&this.mediaKind!==job.need)throw Error(`${job.label||job.mode}: load ${job.need==='image'?'an image':'a video'} in its properties`);
    const p={...this.base};
    for(const [k,v] of Object.entries(job.opts||{}))if(OPT_ID.test(k))p[k]=v;
    const cam=job.mods?._cam;
    Object.assign(p,job.mods||{});delete p._cam;
    if(job.ground?.shadows===false)p.pG3Shadow=0;
    if(soundActor&&soundOn&&mode==='object')p._sensitivity=p.pSimSens??100;
    if(soundActor&&!soundOn)Object.assign(p,{pSimSens:0,pSimBass:0,pSimBurst:0,pG3ScX:0,pG3ScY:0,pG3ScZ:0,pG3EfX:0,pG3EfY:0,pG3EfZ:0,pG3EfRX:0,pG3EfRY:0,pG3EfRZ:0,pG3EfScale:0});
    if(soundActor&&!soundOn&&mode!=='simcloner'){
      const stops=p._toneStops||p._simpleStops||['#aaaaaa'];
      p._colorMode='solid';p._solidColor=stops[Math.floor(stops.length/2)];
    }
    if(job.mods?._sim)p._sim={...this.base._sim,...job.mods._sim};
    w.__agPaletteSettings=job.paletteMapping||null;
    // Faceted on a 3D Object wins over a downstream Material left on Smooth.
    if(job.faceted)p._sim={...p._sim,g3Shade:'flat'};
    if(job.paletteBy&&job.paletteBy!=='inherit')p._sim={...p._sim,g3CBy:job.paletteBy};
    if(job.paletteMapping&&job.paletteMapping.mode!=='default')p._sim={...p._sim,g3CBy:'mapped'};
    if(mode.startsWith('sim')&&performanceSettings?.simulation&&performanceSettings.simulation!=='node'){
      p._sim={...p._sim,q:performanceSettings.simulation};
    }
    if(job.emitAsset!==undefined)p._simEmitter=job.emitAsset;
    if(job.meshes&&!(this.meshes&&this.meshes.length===job.meshes.length&&this.meshes.every((m,i)=>m===job.meshes[i]))){
      this.meshes=job.meshes;
      w.__agG3Meshes=job.meshes.map(m=>m==='knot'?(w._objDefault||(w._objDefault=w._objDefaultModel())):m);
      w.__agPbr.retain(w.__agG3Meshes);
      w.__agG3MeshVer=(w.__agG3MeshVer||0)+1;
    }
    const cloneSources=JSON.stringify(job.cloneSources||null);
    if(this.cloneSources!==cloneSources){
      this.cloneSources=cloneSources;w.__agCloneSources=job.cloneSources||null;
      w.__agG3MeshVer=(w.__agG3MeshVer||0)+1;
    }
    w.__agObjectTransform=job.objectTransform||null;
    this.camera(cam);
    // The 3D camera node's lens (Depth of field, Focus) reaches the classic 3D line drawers too.
    w.__agFocal=VIEW3D.includes(mode)&&job.mods?.pG3Focal>0?job.mods.pG3Focal/28:1;
    w.__agDofCfg=VIEW3D.includes(mode)&&mode!=='fractal'&&job.mods?.pG3Dof>0?{amt:job.mods.pG3Dof,focus:job.mods.pG3Focus??50,world:mode==='object'&&!!job.sceneObject}:null;
    // Viewport camera: the 3D cloner and splats orbit, pan and zoom natively; classic 3D modes take the orbit.
    const v=job.view||{},dg=Math.PI/180;
    const particles3d=mode==='simparticles'&&p._sim?.pSpace==='3d';
    const classicModel=mode==='object'&&job.sceneObject;
    this.viewMode=mode==='simcloner'||mode==='simsplat'||particles3d||classicModel?'sim':VIEW3D.includes(mode)?'classic':null;
    // Classic 3D renders the viewport zoom itself (sharp lines, up to 3x); the studio scales only what is left as a picture.
    // 3D Object scales its own projection (any zoom, no cost); the other classic 3D layouts render a larger frame (up to 3x).
    if(classicModel||this.viewMode==='classic'){p._dragRotX=(p._dragRotX||0)+(v.pit||0)*dg;p._dragRotY=(p._dragRotY||0)-(v.yaw||0)*dg;}
    const vz=this.viewMode==='classic'&&v.zm&&v.zm!==1?v.zm:1;
    w.__agVZ=mode==='object'&&vz!==1?vz:0;
    this.viewZoom=w.__agVZ||(vz>1?Math.min(vz,3):1);
    if(!w.__agVZ&&this.viewZoom>1)p._zoom=(p._zoom||100)*this.viewZoom;
    if(job.mods?._postFx)p._postFx=w.pfxNorm({...job.mods._postFx,enabled:true});
    w.stackLayouts[0].params=p;w.stackLayouts[0].layout=mode;w.layoutMode=mode;w.activeLayerIdx=0;
    // 3D camera after a model / primitive drawn as lines, polygons or a point cloud (the cloner reads its own camera knobs).
    const cm=job.mods||{},camOn=cm.pG3Zoom!=null&&(mode==='object'||mode==='simsplat'||particles3d||mode==='simcloner'),now=this.drawnAt;
    if(camOn){const dt=Math.min(.1,Math.max(0,(now-(this.camAt||now))/1000)),f=job.audio?.freq,lv=f&&f.length?f.slice(0,64).reduce((a,b)=>a+b,0)/64/255:0;
      this.camYaw=((this.camYaw||0)+dt*((cm.pG3Orbit||0)/100*69+(cm.pG3OrbitSnd||0)/100*lv*90))%360;}
    this.camAt=now;
    const camYaw=(cm.pG3Yaw||0)+(cm._sceneYaw??(camOn?this.camYaw:0)),sceneZoom=cm.pG3Zoom??(job.sceneObject?55:100);
    const sceneCam={f:(+cm.pG3Focal||28)/28,zoom:sceneZoom/100,tilt:(cm.pG3Tilt??18)*dg,yaw:camYaw*dg,
      distance:SCENE_DISTANCE*((+cm.pG3Focal||28)/28)/Math.max(.0001,sceneZoom/100),
      scale:(job.sceneObject?.size??60)/100*(job.sceneObject?.prim&&job.sceneObject.shape!=='knot'?1:.7),
      stretch:['stretchX','stretchY','stretchZ'].map(k=>(job.sceneObject?.[k]??100)/100),panX:v.px||0,panY:v.py||0};
    if(mode==='simsplat'&&job.sceneObject){
      const key=[sceneCam.scale,...sceneCam.stretch].join(',');
      if(this.pointScale!==key){this.pointScale=key;w.AG_SPLAT.meshVer=(w.AG_SPLAT.meshVer||0)+1;}
    }
    w.__agSceneCam=job.sceneObject||mode==='simcloner'&&cm._sceneYaw!=null||job.sharedCamera&&mode==='simsplat'?sceneCam:null;
    w.__agObjectSound=null;
    if(job.sceneObject&&soundOn&&mode!=='simcloner'&&!job.rigid&&job.objectTransform){
      const f=job.audio.freq,count=Math.min(64,f.length),raw=count?f.slice(0,count).reduce((a,b)=>a+b,0)/count/255:0,
        dt=job.renderOnly?0:Math.min(.1,Math.max(0,(this.drawnAt-(this.soundAt??this.drawnAt))/1000)),
        ms=raw>(this.soundLevel||0)?(cm.pSimAttack??30):(cm.pSimRelease??150),alpha=ms>0?1-Math.exp(-dt*1000/ms):1;
      this.soundLevel=(this.soundLevel??raw)+(raw-(this.soundLevel??raw))*alpha;
      const level=this.soundLevel*(cm.pSimSens??100)/100*(cm.pSimEnergy??100)/100*(cm._soundIntensity??100)/100;
      w.__agObjectSound=soundTransform(job.objectTransform,cm,(job.sceneObject.size??60)/100,level);
    }else this.soundLevel=0;
    this.soundAt=this.drawnAt;
    w.__agCam=job.sceneObject&&mode==='object'?{...sceneCam,distance:sceneCam.distance/(v.zm||1)}:null;
    w.__agScene.camera={distance:sceneCam.distance/(v.zm||1),f:sceneCam.f,tilt:sceneCam.tilt+(v.pit||0)*dg,yaw:sceneCam.yaw+(v.yaw||0)*dg,panX:v.px||0,panY:v.py||0,aspect:WIDTH/HEIGHT};
    w.__agFov=camOn&&mode==='simsplat'?(+cm.pG3Focal||28)/28:1;
    w.__agSplDof=mode==='simsplat'&&(job.sceneObject||job.sharedCamera)?(cm.pG3Dof||0)/100:0;
    w.__agSplBnd=job.mesh?3.3:null;
    if(mode==='simsplat'&&(camOn||job.sceneObject)){p.pGsTilt=cm.pG3Tilt??18;p.pGsZoom=sceneZoom;p.pGsOrbit=0;p.pG3Focus=cm.pG3Focus??50;}
    // Driven knobs change every frame; when only plain sliders moved, set just those (the full apply rewrites the whole panel).
    if(!sameParams(p,this.applied)){const q=!mode.startsWith('sim')&&quickSet(w.document,p,this.applied);if(q)for(const [e,v] of q)e.value=v;else this.realSet(p);this.applied=p;}
    // A node's own 3D tilt / rotate turn the sim camera (3D Object drawn Normal, Cloner, splats) on top of the viewport orbit.
    if(this.viewMode==='sim'){const so=w.simOpt;so.vYaw=(v.yaw||0)-(p._dragRotY||0)/dg+(cm.pG3Zoom!=null?camYaw:0);so.vPit=(v.pit||0)+(p._dragRotX||0)/dg;so.vPx=v.px||0;so.vPy=v.py||0;so.vZm=v.zm||1;}
    if(particles3d){
      const src=job.emitObject,cache=this.surfaceCache||={};
      w.__agParticles3d={
        source:!job.emitSurface&&src?surfaceSource(w,src.object,cache,{time:job.particleTime||0,flow:job.particleSurfaceFlow,mapper:src.mapper,turn:(src.turn||0)*dg,tilt:-(src.tilt||0)*dg}):null,
        gpuSource:job.emitSurface,
        surfaceFlow:!!job.particleSurfaceFlow&&!!(src||job.emitSurface),
        sourceAngle:0,sourceTilt:0,
        yaw:((v.yaw||0)-(p._dragRotY||0)/dg+camYaw)*dg,
        tilt:((v.pit||0)+(p._dragRotX||0)/dg+(cm.pG3Tilt??18))*dg,
        zoom:(v.zm||1)*(cm.pG3Zoom??(src||job.sharedScene?55:100))/100,focal:(+cm.pG3Focal||28)/28,
        panX:v.px||0,panY:v.py||0,depth:job.particleDepth??2,spread:(job.particleSpread??15)/100,floorHalf:job.ground?(job.ground.enabled?job.ground.size/2:0):(job.particleFloorSize??0)/50,floorHeight:job.ground?.height??-1,
        shared:!!src||!!job.emitSurface||!!job.sharedScene||job.sharedCamera,response:job.particleResponse||'sound',
        pose:job.particlePose,sizeScale:job.particlePose?Math.cbrt(job.particlePose.scale.reduce((a,b)=>a*b,1)):1,
        floorCircle:job.ground?.shape==='circle',
        attract:[...(cm._attractPoint||[0,0,0]),(cm.pSpAttract||0)/100],
        dof:cm.pG3Dof||0,focus:cm.pG3Focus??50,occluders:job.occluders||[],collisions:job.collisions
      };
      let radius=Math.max(.5,job.particleBounds||0,(job.particleDepth??2)/2);
      if(!job.particleBounds&&w.__agParticles3d.source){
        const data=w.__agParticles3d.source;
        if(this.particleBoundSource!==data){
          this.particleBoundSource=data;this.particleBound=radius;
          for(let i=0;i<data.length;i+=12)this.particleBound=Math.max(this.particleBound,Math.hypot(data[i],data[i+1],data[i+2]));
        }
        radius=this.particleBound;
      }
      w.__agScene.boundsRadius=radius*Math.max(...(job.particlePose?.scale||[1,1,1]));
    }else w.__agParticles3d=null;
    if(mode==='object')w.objBuiltin=job.classicObject&&job.mode!=='model'?job.mode:'file';
    if(mode==='text'&&this.lastText!==job.text){w.document.getElementById('textLayoutInput').value=job.text||' ';w.generateTextLayout();this.lastText=job.text;}
    if(mode==='video'||(mode==='pixelwarp'&&(this.mediaKind==='video'||w.vidCamStream)))w.sampleVideoFrame?.();
    const r=job.response;
    if(r){const d=w.document,set=(id,v)=>{const e=d.getElementById(id);if(e&&+e.value!==v)e.value=v;};set('pIntensity',r.intensity);set('pBassPunch',r.punch);set('pBassRelease',r.release);set('pDynamics',r.dynamics);}
    this.audio.freq.set(job.audio.freq);this.audio.wave.set(job.audio.wave);
    w.analyser.context.sampleRate=job.audio.rate||48000;
    w.__agFractureDrive=job.audio.drive;
    const fc=w.frameCv,fctx=w.frameCtx;fctx.setTransform(1,0,0,1,0,0);fctx.clearRect(0,0,fc.width,fc.height);
    const exporting=w.agSim.exporting;this.frameP=p;if(job.renderOnly)w.agSim.expMode(true);
    try{this.runLoop(job.audio.song);}finally{this.frameP=null;if(job.renderOnly)w.agSim.expMode(exporting);}this.frames++;
    w.__agScene.flushPolygons();
    const ctx=this.ctx;ctx.resetTransform();ctx.globalCompositeOperation='source-over';ctx.clearRect(0,0,WIDTH,HEIGHT);
    ctx.filter=job.hue?`hue-rotate(${job.hue}deg)`:'none';
    const pf=w.document.getElementById('postFxCv');
    const sim=mode.startsWith('sim')?w.agSim.stats():null;
    // While the GPU starts the original paints a notice; Pro shows nothing until the simulation is ready.
    if(!sim||sim.status==='ready')ctx.drawImage(pf&&pf.style.display!=='none'&&w.postFxEnabled?pf:fc,0,0,WIDTH,HEIGHT);
    ctx.filter='none';
    if(sim){
      if(!['ready','idle','init'].includes(sim.status))throw Error(`Native WebGPU: ${sim.msg||sim.status}`);
      this.backend='Native WebGPU';
    }else this.backend=w.agGpu.status().t;
    return this.canvas;
  }
  drawFluid(job,performanceSettings){
    const cm=job.mods,view=job.view||{},dg=Math.PI/180,f=(cm.pG3Focal||28)/28;
    const zoom=(view.zm||1)*(cm.pG3Zoom??(job.sharedScene?55:100))/100;
    const camera={yaw:((cm.pG3Yaw||0)+(cm._sceneYaw||0)+(view.yaw||0)-(cm._dragRotY||0)/dg)*dg,
      tilt:((cm.pG3Tilt??18)+(view.pit||0)+(cm._dragRotX||0)/dg)*dg,
      f,distance:SCENE_DISTANCE*f/Math.max(.0001,zoom),panX:view.px||0,panY:view.py||0};
    if(this.mode!=='simfluid3d'){this.w.agSim.reset();this.mode=job.mode;this.baseKey='';this.generation++;}
    this.viewMode='sim';this.viewZoom=1;
    const volume=this.fluid||=new Fluid3D(),p=job.fluid,src=job.emitObject;
    const source=src&&surfaceSource(this.w,src.object,this.surfaceCache||={},{mapper:src.mapper,time:job.time});
    const palette=cm._colorMode==='solid'?[cm._solidColor]:
      cm._colorMode==='simpleramp'?cm._simpleStops:cm._toneStops;
    const selected=performanceSettings?.simulation;
    const out=volume.draw({camera,width:WIDTH,height:HEIGHT,quality:selected&&selected!=='node'?selected:'med',
      dt:job.dt,time:job.time,frame:job.frame,level:job.audio.drive.fluid,beat:job.audio.drive.beat*p.punch/100,
      props:p,palette,gravity:cm._fluidGravity??0,attract:[...(cm._attractPoint||[0,0,0]),cm._fluidAttract||0],source,flat:job.flatFluid,collisions:job.collisions,ground:job.ground,
      occluders:job.occluders,renderOnly:job.renderOnly,paused:job.paused});
    if(out){
      this.ctx.resetTransform();this.ctx.clearRect(0,0,WIDTH,HEIGHT);
      this.ctx.filter=job.hue?`hue-rotate(${job.hue}deg)`:'none';this.ctx.drawImage(out,0,0,WIDTH,HEIGHT);this.ctx.filter='none';
      this.frames++;this.backend='Volumetric WebGPU';return this.canvas;
    }
    return null;
  }
  templateBlend(from,to,mix){
    const w=this.w;
    if(!w)throw Error('Template renderer is not ready');
    const normalize=name=>{
      if(!this.templateCache)this.templateCache=new Map();
      if(!this.templateCache.has(name)){
        const p=TEMPLATE_BY_NAME.get(name);if(!p)throw Error('Unknown morph template');
        this.templateCache.set(name,{layers:p.layers.map(l=>({layout:l.layout,opacity:l.opacity??100,params:{...w.getDefaultLayerParams(),...l.look}})),postFx:p.postFx||{}});
      }
      return this.templateCache.get(name);
    };
    const A=normalize(from),B=normalize(to),fx={enabled:true};
    for(const k of new Set([...Object.keys(A.postFx),...Object.keys(B.postFx)]))fx[k]=(A.postFx[k]||0)*(1-mix)+(B.postFx[k]||0)*mix;
    // Each simulation keeps one id across frames (and across pairs), so it keeps running instead of restarting every frame.
    const layers=w.pmBlendNorm(A,B,mix),seen={};this.simIds||=new Map();
    for(const l of layers)if(w._agIsSim(l.layout)){const k=l.layout+':'+(seen[l.layout]=(seen[l.layout]||0)+1);if(!this.simIds.has(k))this.simIds.set(k,w.simNewId());l.params._simId=this.simIds.get(k);}
    return {layers,postFx:fx};
  }
  // A loaded song is drawn by the original's file loop (animLoop): each line is a slice of the whole song,
  // scaled by the current loudness, exactly like the regular app. Mic, system audio and silence use its live loop.
  runLoop(song){
    const w=this.w;
    if(!song?.buffer){w.audioBuffer=null;w.playing=false;w.liveMode=true;w.liveAnimLoop();return;}
    if(w.audioBuffer!==song.buffer){w.audioBuffer=song.buffer;w.cropStart=0;w.cropEnd=song.buffer.duration;w.selStart=w.selEnd=null;}
    const a=this.songClock||={currentTime:0,duration:0,paused:false,pause(){},play(){return Promise.resolve();}};
    a.duration=song.buffer.duration;a.currentTime=Math.min(song.time,Math.max(0,a.duration-.001));
    w.audio=a;w.playing=true;w.liveMode=false;
    try{w.animLoop();}finally{w.playing=false;w.liveMode=true;}
  }
  drawTemplateMorph(job,performanceSettings){
    const w=this.w,{from,to,mix}=job.templateMorph,blend=this.templateBlend(from,to,mix/100);
    for(const l of blend.layers){
      if(w._agIsSim(l.layout)&&performanceSettings?.simulation&&performanceSettings.simulation!=='node'){
        l.params._sim={...l.params._sim,q:performanceSettings.simulation};
      }
      if(performanceSettings?.dof===false)l.params.pG3Dof=0;
      if(performanceSettings?.motionBlur===false)l.params.pG3Mb=0;
    }
    this.mode='templateMorph';w.pmActive=true;w.pmSpinLive=true;w.stackMode=true;
    w.stackLayouts=blend.layers;w.activeLayerIdx=0;w.layoutMode=blend.layers[0].layout;w.canvasBg='#000000';
    w.compFx=w.pfxNorm(blend.postFx);w.postFxEnabled=true;
    if(!w.postFxGl)w.initPostFx();
    const pf=w.document.getElementById('postFxCv');pf.style.display='block';
    this.audio.freq.set(job.audio.freq);this.audio.wave.set(job.audio.wave);w.analyser.context.sampleRate=job.audio.rate||48000;
    this.realSet(blend.layers[0].params);
    this.runLoop(job.audio.song);this.frames++;
    this.ctx.resetTransform();this.ctx.globalCompositeOperation='copy';this.ctx.drawImage(pf,0,0,WIDTH,HEIGHT);this.ctx.globalCompositeOperation='source-over';
    const sim=w.agSim.stats();if(sim.errors?.length)throw Error('Template WebGPU: '+sim.errors[0]);
    this.backend='Original template morph';return this.canvas;
  }
  // Webcam node: start/stop the app's own camera colour and displacement feature and set its controls.
  camera(cam) {
    const w=this.w,d=w.document;
    if(!cam){this.camError='';if(w.camActive||w.camStarting)w.stopCam();return;}
    if(!w.camActive&&!w.camStarting&&!this.camError)w.toggleCam();
    d.getElementById('camDisplace').value=cam.displace;d.getElementById('camSmooth').value=cam.smooth;
    w.camDispDir=cam.dir;w.camUseColors=!!(cam.colors&&w.camActive);
    if(w.camActive)w.sampleCamLoop();
  }
  usesCamera(){return !!(this.w&&(this.w.camActive||this.w.camStarting||this.w.vidCamStream));}
  // Run the original per-layer Post FX shader on any canvas. `slot` keeps trail history per node.
  fx(slot,src,settings,drive) {
    if(this.status!=='ready')return null;
    const w=this.w;w.__agFractureDrive=drive;
    const out=w.applyLayerFx(slot,src,w.pfxNorm({...settings,enabled:true}));
    return out;
  }
  async media(file,kind) {
    if(file.size>80*1024*1024)throw Error('Media limit is 80 MB per file');
    await this.ready;if(!this.w||this.disposed)throw Error('Emitter engine is not ready');
    const w=this.w,request=kind==='object'?(this.modelRequest=(this.modelRequest||0)+1):null;
    let materialWarning='';
    if(kind!=='object'){this.mediaKind='';this.mediaName='';this.mediaThumb='';}this.baseKey='';this.applied=null;
    if(kind==='image') {
      if(!['image/png','image/jpeg','image/webp','image/gif','image/avif'].includes(file.type))throw Error('Use a raster PNG, JPEG, WebP, GIF or AVIF image');
      const bitmap=await createImageBitmap(file);
      if(bitmap.width*bitmap.height>16000000){bitmap.close();throw Error('Image limit is 16 megapixels');}
      const cv=w.document.createElement('canvas');cv.width=bitmap.width;cv.height=bitmap.height;cv.getContext('2d').drawImage(bitmap,0,0);bitmap.close();
      cv.complete=true;// Pixel warp only samples images that report complete.
      this.mediaThumb=thumb(cv,cv.width,cv.height);
      w.imgLayoutImg=cv;w.imgSource='raster';w.sampleLayoutImage();
      if(w.agPixelWarp?.setImage)try{w.agPixelWarp.setImage(cv);}catch(e){console.warn(e);}
    }else if(kind==='video') {
      if(!file.type.startsWith('video/'))throw Error('Choose a video file');
      const url=URL.createObjectURL(file),video=w.document.createElement('video');
      try{
        video.muted=true;video.loop=true;video.playsInline=true;video.src=url;
        await new Promise((resolve,reject)=>{
          const timeout=setTimeout(()=>reject(Error('Video did not decode within 20 seconds')),20000);
          video.onloadeddata=()=>{clearTimeout(timeout);resolve();};
          video.onerror=()=>{clearTimeout(timeout);reject(Error('This video format could not be decoded: '+(video.error?.message||'media error')));};
        });
        await video.play();await firstFrame(video);
      }catch(error){URL.revokeObjectURL(url);throw error;}
      if(this.video){this.video.pause();this.video.removeAttribute('src');}
      if(this.videoURL)URL.revokeObjectURL(this.videoURL);
      this.videoURL=url;this.video=video;w.vidEl=video;w.sampleVideoFrame();this.mediaThumb=thumb(video,video.videoWidth,video.videoHeight);
    }else if(kind==='splat') {
      if(!/\.(ply|splat)$/i.test(file.name))throw Error('Choose a .ply or .splat file');
      const r=w.agSplatParse(await file.arrayBuffer(),file.name);
      Object.assign(w.AG_SPLAT,{file:r.data,n:r.n,name:file.name,err:''});w.AG_SPLAT.ver++;
      this.mediaKind=kind;this.mediaName=file.name;return {flip:!!r.flip};
    }else{
      const lower=file.name.toLowerCase();
      if(/\.(glb|gltf|fbx|usd|usda|usdc|usdz)$/.test(lower)){
        // glTF / GLB / FBX / USD: kept as a rig so animated models can be posed every frame (animate()).
        const buf=await file.arrayBuffer(),parse=readMaterials=>/\.usd[acz]?$/.test(lower)?parseUSDModel(buf,file.name,readMaterials):parseGLTF(buf,file.name,false,readMaterials,readMaterials);
        let m;
        if(lower.endsWith('.fbx'))m=await parseFBXModel(buf,file.name);
        else{
          try{m=await parse(true);}
          catch(error){
            // A valid geometry-only parse is required before treating the failure as material-specific.
            m=await parse(false);materialWarning=error.message;
          }
        }
        if(!materialWarning){
          try{await decodeMaterials(m);}
          catch(error){materialWarning=error.message;m.materials=[];}
        }
        if(!m.clips.length)staticDetail(m);
        if(this.disposed||request!==this.modelRequest){releaseMaterials(m);throw Error('Model load was cancelled');}
        const mesh=pose(m,m.clips.length?0:-1,0);
        releaseMaterials(this.anim);this.anim=m;this.animT=null;w.objModelData=mesh;
      }else if(lower.endsWith('.obj')){const mesh=w.agParseObj(await file.text());if(this.disposed||request!==this.modelRequest)throw Error('Model load was cancelled');releaseMaterials(this.anim);this.anim=null;w.objModelData=mesh;}
      else throw Error('Choose an OBJ, FBX, USD, GLB or glTF model');
      w.objBuiltin='file';w.AG_SPLAT.meshVer=(w.AG_SPLAT.meshVer||0)+1;
    }
    this.mediaKind=kind;this.mediaName=file.name;this.materialWarning=materialWarning;
    return {materialWarning};
  }
  // Animated model: pose the clip at time t (seconds × speed), at most ~30 times a second. The posed mesh is a new object,
  // so Cloners and point clouds see it change; returns true when the pose moved.
  animate(t,speed=1,clip=0) {
    const m=this.anim,w=this.w;if(!m||!w||!m.clips.length)return false;
    const c=Math.max(0,Math.min(m.clips.length-1,Math.round(clip))),tt=t*speed;
    if(this.animT!==null&&this.animClip===c&&Math.abs(tt-this.animT)<1/30)return false;
    this.animT=tt;this.animClip=c;w.objModelData=pose(m,c,tt);w.AG_SPLAT.meshVer=(w.AG_SPLAT.meshVer||0)+1;return true;
  }
  // Forget the loaded file: the node falls back to its empty state (built-in model, demo cloud, no picture).
  clearMedia() {
    this.modelRequest=(this.modelRequest||0)+1;
    const w=this.w;if(!w)return;
    if(this.mediaKind==='image'){w.imgLayoutImg=null;try{w.agPixelWarp?.setImage?.(null);}catch{}}
    if(this.mediaKind==='video'&&this.video){this.video.pause();this.video.removeAttribute('src');if(this.videoURL)URL.revokeObjectURL(this.videoURL);this.video=null;this.videoURL='';w.vidEl=null;}
    if(this.mediaKind==='object'){releaseMaterials(this.anim);this.anim=null;w.objModelData=null;w.objBuiltin='knot';w.AG_SPLAT.meshVer=(w.AG_SPLAT.meshVer||0)+1;}
    if(this.mediaKind==='splat'){Object.assign(w.AG_SPLAT,{file:null,n:0,name:''});w.AG_SPLAT.ver++;}
    this.mediaKind='';this.mediaName='';this.mediaThumb='';this.materialWarning='';this.baseKey='';this.applied=null;
  }
  stats() {return this.w?{status:this.status,mode:this.mode,generation:this.generation,frames:this.frames,song:!!this.w.audioBuffer,sim:this.w.agSim.stats(),volume:this.fluid?.stats(),renderer:this.w.agGpu.stats()}: {status:this.status};}
  dispose() {
    this.disposed=true;this.cancelLoad?.();
    this.fluid?.dispose();
    releaseMaterials(this.anim);this.w?.__agPbr.destroy();this.w?.__agEnvironment.destroy();this.w?.__agScene.destroy();
    if(this.video){this.video.pause();this.video.removeAttribute('src');}
    if(this.videoURL)URL.revokeObjectURL(this.videoURL);
    if(this.w){try{this.w.stopCam?.();this.w.stopWebcamFeed?.();}catch{}try{this.w.agSim.reset();if(this.w.agSim.status()==='ready')this.w.agSim.loseDevice();}catch{}}
    this.iframe?.remove();this.w=null;this.canvas.width=this.canvas.height=1;
  }
}

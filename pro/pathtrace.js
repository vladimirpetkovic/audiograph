import {instanceMapper} from './rigid.js';
import {sceneProjection} from './camera.js';
import {environmentPixels} from './environment.js';
import {createTraceMotion} from './trace-motion.js';

let library;
const load=()=>library??=import('./vendor/pathtracer.js?v=trace-materials-v1');
const clamp=v=>Math.max(0,Math.min(1,v));

export async function createTraceScene(snapshots,settings,width,height){
  const T=await load(),scene=new T.Scene(),resources=new Set();
  const own=r=>(resources.add(r),r);
  const dispose=()=>{for(const r of resources)r.dispose();resources.clear();};
  let triangles=0,objects=0,particles=0,links=0,trails=0,particleUnit,dotUnit;
  const subjects=[],motionMeshes=new Map();
  try{
    scene.background=settings.traceTransparent?null:new T.Color(settings.background);
    for(const snapshot of snapshots){
      if(snapshot.kind==='particles'){
        const {positions,radii,colors,velocities}=snapshot,count=radii.length,trailCount=(snapshot.trails?.length??0)/10;
        if(!count&&!trailCount)continue;
        triangles+=count*8+trailCount*24;
        particleUnit??=own(new T.OctahedronGeometry(1,0));
        const source=particleUnit.getAttribute('position'),normal=particleUnit.getAttribute('normal'),
          vertexCount=source.count*count+trailCount*72,pos=new Float32Array(vertexCount*3),norm=new Float32Array(vertexCount*3),rgb=new Float32Array(vertexCount*3);
        for(let i=0;i<count;i++)for(let j=0;j<source.count;j++)for(let k=0;k<3;k++){
          const index=(i*source.count+j)*3+k;
          pos[index]=positions[i*3+k]+source.array[j*3+k]*radii[i];
          norm[index]=normal.array[j*3+k];rgb[index]=colors[i*3+k];
        }
        let offset=source.count*count*3;
        for(let i=0;i<trailCount;i++){
          const o=i*10,data=snapshot.trails,a=Array.from(data.subarray(o,o+3)),b=Array.from(data.subarray(o+3,o+6)),
            delta=b.map((v,k)=>v-a[k]),length=Math.hypot(...delta),axis=delta.map(v=>v/length),
            seed=Math.abs(axis[1])<.9?[axis[2],0,-axis[0]]:[0,-axis[2],axis[1]],
            size=Math.hypot(...seed),right=seed.map(v=>v/size),
            up=[axis[1]*right[2]-axis[2]*right[1],axis[2]*right[0]-axis[0]*right[2],axis[0]*right[1]-axis[1]*right[0]],
            vertex=(point,angle,normal=null,radius=data[o+6])=>{
              for(let k=0;k<3;k++){
                const n=right[k]*Math.cos(angle)+up[k]*Math.sin(angle);
                pos[offset]=point[k]+n*radius;norm[offset]=normal?normal[k]:n;rgb[offset]=data[o+7+k];offset++;
              }
            };
          for(let side=0;side<6;side++){
            const x=side*Math.PI/3,y=(side+1)*Math.PI/3,back=axis.map(v=>-v);
            vertex(a,x);vertex(a,y);vertex(b,x);vertex(a,y);vertex(b,y);vertex(b,x);
            vertex(a,0,back,0);vertex(a,y,back);vertex(a,x,back);
            vertex(b,0,axis,0);vertex(b,x,axis);vertex(b,y,axis);
          }
        }
        const geometry=own(new T.BufferGeometry());
        for(const [name,array] of [['position',pos],['normal',norm],['color',rgb]])geometry.setAttribute(name,new T.BufferAttribute(array,3));
        const material=own(new T.MeshPhysicalNodeMaterial({color:0x000000,roughness:1,specularIntensity:0}));
        material.emissiveNode=T.attribute('color','vec3');
        const mesh=new T.Mesh(geometry,material);mesh.visibleToShadowRays=settings.lighting.shadows;
        if(velocities){
          motionMeshes.set(mesh,()=>{
            const previous=pos.slice();
            for(let i=0;i<count;i++)for(let j=0;j<source.count;j++)for(let k=0;k<3;k++)previous[(i*source.count+j)*3+k]-=velocities[i*3+k]/30;
            return previous;
          });
        }
        scene.add(mesh);subjects.push(mesh);objects+=count+trailCount;particles+=count;trails+=trailCount;continue;
      }
      const {arr,uv,groups,instances,u,map,palette}=snapshot,cache=new Map(),materials=new Map();
      const material=source=>{
        if(materials.has(source))return materials.get(source);
        const Material=!source&&u[51]>0?T.MeshPhysicalNodeMaterial:T.MeshPhysicalMaterial;
        const m=own(new Material({
          color:source?new T.Color(...source.base.slice(0,3)):new T.Color(1,1,1),
          roughness:source?source.roughness:Math.max(.05,u[48]),metalness:source?source.metallic:u[49],
          opacity:u[50]*(source&&source.alphaMode!=='OPAQUE'?source.base[3]:1),
          side:source&&!source.doubleSided?T.FrontSide:T.DoubleSide,vertexColors:true
        }));
        m.transparent=m.opacity<1||source?.alphaMode==='BLEND';
        m.alphaTest=source?.alphaMode==='MASK'?source.alphaCutoff:0;
        if(source){
          m.emissive=new T.Color(...source.emissive);m.emissiveIntensity=source.emissiveStrength;
          for(const [index,name] of [[0,'map'],[1,'roughnessMap'],[2,'metalnessMap'],[3,'normalMap'],[5,'emissiveMap'],[6,'alphaMap']]){
            const map=source.maps[index];if(!map)continue;
            if(map.wrapS===0||map.wrapT===0)throw Error('Path-trace preview does not support USD black-border texture wrapping');
            const image=map.image.bitmap;if(!image?.width)throw Error('Model texture is no longer available; reload the model');
            const canvas=document.createElement('canvas'),ratio=Math.min(1,4096/Math.max(image.width,image.height));
            canvas.width=Math.max(1,Math.round(image.width*ratio));canvas.height=Math.max(1,Math.round(image.height*ratio));
            const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0,canvas.width,canvas.height);
            const pixels=ctx.getImageData(0,0,canvas.width,canvas.height),data=pixels.data;
            for(let i=0;i<data.length;i+=4){
              const rgba=Array.from(data.subarray(i,i+4),(v,j)=>v/255*map.sampleScale[j]+map.sampleBias[j]);
              if([1,2,6].includes(index))rgba[0]=rgba[1]=rgba[2]=rgba[map.channel];
              if(index===3){
                if(source.normalSigned)for(let j=0;j<3;j++)rgba[j]=rgba[j]*.5+.5;
                if(source.normalY===-1)rgba[1]=1-rgba[1];
              }
              if(index===0&&(map.ignoreAlpha||source.alphaMode==='OPAQUE'))rgba[3]=1;
              for(let j=0;j<4;j++)data[i+j]=Math.round(clamp(rgba[j])*255);
            }
            ctx.putImageData(pixels,0,0);
            const texture=own(new T.Texture(canvas));texture.flipY=false;texture.channel=map.texCoord;
            texture.colorSpace=map.srgb?T.SRGBColorSpace:T.LinearSRGBColorSpace;
            const wrap=v=>v===33071?T.ClampToEdgeWrapping:v===33648?T.MirroredRepeatWrapping:T.RepeatWrapping;
            texture.wrapS=wrap(map.wrapS);texture.wrapT=wrap(map.wrapT);
            texture.magFilter=map.magFilter===9728?T.NearestFilter:T.LinearFilter;
            const [sx,sy]=map.scale,[x,y]=map.offset,c=Math.cos(map.rotation),s=Math.sin(map.rotation);
            texture.matrixAutoUpdate=false;texture.matrix.set(c*sx,-s*sy,x,s*sx,c*sy,y,0,0,1);
            texture.needsUpdate=true;m[name]=texture;
          }
          m.normalScale.setScalar(source.normalScale);
        }else if(u[51]>0)m.emissiveNode=T.attribute('color','vec4').rgb.mul(u[51]);
        materials.set(source,m);return m;
      };
      const sourceGroups=new Map();
      for(let o=0;o<arr.length;o+=48){
        const id=Math.floor(arr[o+15]+.001);
        if(!sourceGroups.has(id))sourceGroups.set(id,[]);
        sourceGroups.get(id).push(o);
      }
      for(let i=0;i<instances.length/12;i++){
        const id=Math.round(instances[i*12+9]),faces=sourceGroups.get(id);
        if(!faces?.length)throw Error('Path-trace mesh instance is missing its source geometry');
        triangles+=faces.length;
        const colorKey=u[54]===0?instances[i*12+10]:u[54]===3?instances[i*12+3]:0,key=id+':'+colorKey;
        let part=cache.get(key);
        if(!part){
          const positions=[],normals=[],uv0=[],uv1=[],colors=[],list=[],geometry=own(new T.BufferGeometry());
          let previous=null,groupIndex=0;
          for(const o of faces){
            while(groupIndex+1<groups.length&&groups[groupIndex+1].start<=o/16)groupIndex++;
            const source=groups[groupIndex]?.material??null;
            if(!previous||previous.source!==source){
              previous={source,start:positions.length/3,count:0,material:material(source)};
              list.push(previous);
            }
            previous.count+=3;
            for(let j=0;j<3;j++){
              const k=o+j*16,v=k/2,n=source||u[55]>.5?9:6;
              positions.push(arr[k],arr[k+1],arr[k+2]);normals.push(arr[k+n],arr[k+n+1],arr[k+n+2]);
              uv0.push(uv?.[v]??0,uv?.[v+1]??0);uv1.push(uv?.[v+2]??0,uv?.[v+3]??0);
              let color;
              if(source)color=new T.Color(uv?.[v+4]??1,uv?.[v+5]??1,uv?.[v+6]??1);
              else if(u[63]>.5)color=new T.Color(...u.slice(60,63)).convertSRGBToLinear();
              else{
                if(!palette)throw Error('The object palette is not ready; render the scene before path tracing');
                const fract=v=>v-Math.floor(v),t=clamp(u[54]<.5?instances[i*12+10]:u[54]<1.5?
                  fract(fract(arr[k+15])*7*.6180339+instances[i*12+9]*.31):u[54]<2.5?.5+.5*arr[k+1]:
                  u[54]<3.5?clamp(instances[i*12+3])*1.2+.1:fract(arr[k+15])/.998),
                  index=Math.round(t*255)*4;
                color=new T.Color(palette[index]/255,palette[index+1]/255,palette[index+2]/255).convertSRGBToLinear();
              }
              colors.push(color.r,color.g,color.b,source&&source.alphaMode!=='OPAQUE'?(uv?.[v+7]??1):1);
            }
          }
          for(const [name,data,size] of [['position',positions,3],['normal',normals,3],['uv',uv0,2],['uv1',uv1,2],['color',colors,4]])
            geometry.setAttribute(name,new T.BufferAttribute(new Float32Array(data),size));
          list.forEach((g,index)=>geometry.addGroup(g.start,g.count,index));
          part={geometry,materials:list.map(g=>g.material)};cache.set(key,part);
        }
        const point=instanceMapper(instances,i,u,map),origin=point(0,0,0),axes=[[1,0,0],[0,1,0],[0,0,1]].map(v=>point(...v).map((x,j)=>x-origin[j]));
        const mesh=new T.Mesh(part.geometry,part.materials);
        mesh.matrixAutoUpdate=false;mesh.matrix.set(
          axes[0][0],axes[1][0],axes[2][0],origin[0],
          axes[0][1],axes[1][1],axes[2][1],origin[1],
          axes[0][2],axes[1][2],axes[2][2],origin[2],0,0,0,1);
        if(snapshot.previous){
          motionMeshes.set(mesh,()=>{
            const previous=instanceMapper(snapshot.previous.instances,i,snapshot.previous.u,snapshot.previous.map),
              attribute=part.geometry.getAttribute('position'),points=new Float32Array(attribute.count*3),
              scale=(1/30)/snapshot.motionDuration;
            for(let j=0;j<attribute.count;j++){
              const p=[attribute.getX(j),attribute.getY(j),attribute.getZ(j)],offset=faces[Math.floor(j/3)]+j%3*16,
                old=snapshot.previous.arr?Array.from(snapshot.previous.arr.subarray(offset,offset+3)):p,
                a=point(...p),b=previous(...old);
              for(let k=0;k<3;k++)points[j*3+k]=a[k]+(b[k]-a[k])*scale;
            }
            return points;
          });
        }
        mesh.visibleToShadowRays=settings.lighting.shadows;scene.add(mesh);subjects.push(mesh);objects++;
      }
      if(snapshot.links&&u[191]>0){
        const positions=[],normals=[],colors=[],linkMotion=[],seen=new Set(),sides=6,
          edgeColor=new T.Color(...u.slice(64,67)).convertSRGBToLinear(),
          endpointColor=id=>{
            if(!palette&&u[67]<1)throw Error('The link palette is not ready; render the scene before path tracing');
            const index=Math.round(clamp(instances[id*12+10])*255)*4;
            return (palette?new T.Color(palette[index]/255,palette[index+1]/255,palette[index+2]/255).convertSRGBToLinear():edgeColor.clone()).lerp(edgeColor,u[67]);
          },
          vertex=(p,n,c)=>{positions.push(p.x,p.y,p.z);normals.push(n.x,n.y,n.z);colors.push(c.r,c.g,c.b);};
        for(let i=0;i<snapshot.links.length;i+=4){
          const a=Math.min(snapshot.links[i],snapshot.links[i+1]),b=Math.max(snapshot.links[i],snapshot.links[i+1]),
            weight=snapshot.links[i+2],key=a+':'+b;
          if(weight<.002||seen.has(key))continue;
          if(a>=instances.length/12||b>=instances.length/12)throw Error('A captured Cloner link has a missing endpoint');
          seen.add(key);
          // Links join instance centres, not source-object pivots or sound-growth anchors.
          const pa=Array.from(instances.subarray(a*12,a*12+3)),pb=Array.from(instances.subarray(b*12,b*12+3)),
            A=new T.Vector3(...map(pa)),B=new T.Vector3(...map(pb)),axis=B.clone().sub(A);
          if(axis.lengthSq()<1e-12)continue;
          const length=axis.length();axis.normalize();
          const x=axis.clone().cross(new T.Vector3(Math.abs(axis.y)>.9?1:0,Math.abs(axis.y)>.9?0:1,0)).normalize(),
            y=axis.clone().cross(x),mid=pa.map((v,k)=>(v+pb[k])/2),
            depth=Math.abs(u[3]*mid[0]+u[7]*mid[1]+u[11]*mid[2]+u[15]),
            scale=new T.Vector3(...map([mid[0]+1,mid[1],mid[2]])).distanceTo(new T.Vector3(...map(mid))),
            radius=u[190]*depth/Math.hypot(u[1],u[5],u[9])*scale,
            pulse=1-u[1257]+u[1257]*(.55+.9*Math.max(0,Math.min(1.4,(instances[a*12+3]+instances[b*12+3])*.5))),
            brightness=weight*u[191]*pulse*2,ca=endpointColor(a).multiplyScalar(brightness),cb=endpointColor(b).multiplyScalar(brightness);
          if(!(radius>0))continue;
          const firstVertex=positions.length;
          const tube=(from,to)=>{
            const P=A.clone().addScaledVector(axis,from),Q=A.clone().addScaledVector(axis,to),
              pc=ca.clone().lerp(cb,from/length),qc=ca.clone().lerp(cb,to/length),back=axis.clone().negate();
            for(let side=0;side<sides;side++){
              const normal=t=>x.clone().multiplyScalar(Math.cos(t)).addScaledVector(y,Math.sin(t)),
                n0=normal(side/sides*Math.PI*2),n1=normal((side+1)/sides*Math.PI*2),
                a0=P.clone().addScaledVector(n0,radius),a1=P.clone().addScaledVector(n1,radius),
                b0=Q.clone().addScaledVector(n0,radius),b1=Q.clone().addScaledVector(n1,radius);
              vertex(a0,n0,pc);vertex(a1,n1,pc);vertex(b0,n0,qc);
              vertex(a1,n1,pc);vertex(b1,n1,qc);vertex(b0,n0,qc);
              vertex(P,back,pc);vertex(a1,back,pc);vertex(a0,back,pc);
              vertex(Q,axis,qc);vertex(b0,axis,qc);vertex(b1,axis,qc);
            }
          },dot=distance=>{
            dotUnit??=own(new T.OctahedronGeometry(1,1));
            const position=dotUnit.getAttribute('position'),normal=dotUnit.getAttribute('normal'),
              center=A.clone().addScaledVector(axis,distance),color=ca.clone().lerp(cb,distance/length);
            for(let v=0;v<position.count;v++)vertex(
              new T.Vector3().fromBufferAttribute(position,v).multiplyScalar(Math.min(radius,length/2)).add(center),
              new T.Vector3().fromBufferAttribute(normal,v),color);
          },style=Math.round(u[1263]);
          if(!style)tube(0,length);
          else{
            const period=(style===1?10:style===2?5:16)*radius;
            for(let start=0;start<length;start+=period){
              if(style!==2)tube(start,Math.min(length,start+(style===4?12:6)*radius));
              const center=start+(style===2?1:11)*radius;
              if((style===2||style===3)&&center-radius<length)dot(Math.min(center,length));
            }
          }
          if(snapshot.previous){
            const old=snapshot.previous,previousA=old.map(Array.from(old.instances.subarray(a*12,a*12+3))),
              previousB=old.map(Array.from(old.instances.subarray(b*12,b*12+3)));
            linkMotion.push({start:firstVertex,end:positions.length,origin:A.toArray(),axis:axis.toArray(),length,
              a:previousA.map((v,k)=>v-A.getComponent(k)),b:previousB.map((v,k)=>v-B.getComponent(k))});
          }
          links++;
        }
        if(positions.length){
          const geometry=own(new T.BufferGeometry());
          for(const [name,data] of [['position',positions],['normal',normals],['color',colors]])
            geometry.setAttribute(name,new T.BufferAttribute(new Float32Array(data),3));
          const material=own(new T.MeshPhysicalNodeMaterial({color:0x000000,roughness:1,specularIntensity:0,side:T.DoubleSide}));
          material.emissiveNode=T.attribute('color','vec3');
          const mesh=new T.Mesh(geometry,material);mesh.visibleToShadowRays=settings.lighting.shadows;
          if(linkMotion.length)motionMeshes.set(mesh,()=>{
            const previous=new Float32Array(positions),scale=(1/30)/snapshot.motionDuration;
            for(const segment of linkMotion)for(let i=segment.start;i<segment.end;i+=3){
              const t=clamp(segment.axis.reduce((sum,v,k)=>sum+(positions[i+k]-segment.origin[k])*v,0)/segment.length);
              for(let k=0;k<3;k++)previous[i+k]+=(segment.a[k]*(1-t)+segment.b[k]*t)*scale;
            }
            return previous;
          });
          scene.add(mesh);subjects.push(mesh);triangles+=positions.length/9;
        }
      }
    }
    if(!objects)throw Error('No live 3D geometry to trace; use Normal objects, solid Cloners, or let 3D particles emit first');
    const ground=settings.ground;
    if(ground.enabled&&ground.visible){
      const geometry=own(ground.shape==='circle'?new T.CircleGeometry(ground.size/2,96):new T.PlaneGeometry(ground.size,ground.size));
      const reflection=(ground.reflection??0)/100,fade=(ground.fade??70)/100,
        m=own(new T.MeshPhysicalNodeMaterial({color:new T.Color(ground.color),roughness:Math.max(.02,.65*(1-reflection)),
          metalness:(ground.metallic??0)/100,clearcoat:reflection,clearcoatRoughness:.02,side:T.DoubleSide}));
      if(fade>0){
        const p=T.uv().mul(2).sub(1),r=ground.shape==='circle'?p.length():p.x.abs().max(p.y.abs());
        m.opacityNode=T.smoothstep(Math.min(.99999,1-fade),1,r).oneMinus();m.transparent=true;
      }
      const floor=new T.Mesh(geometry,m);floor.rotation.x=-Math.PI/2;floor.position.y=ground.height;
      floor.visibleToShadowRays=settings.lighting.shadows;scene.add(floor);
    }
    const first=snapshots.find(s=>s.kind!=='particles'),u=first?.u;
    if(settings.environment){
      const {width:w,height:h,pixels}=environmentPixels(settings.environment.data);
      const flipped=new Uint16Array(pixels.length);
      for(let y=0;y<h;y++)flipped.set(pixels.subarray(y*w*4,(y+1)*w*4),(h-1-y)*w*4);
      scene.environment=own(new T.DataTexture(flipped,w,h,T.RGBAFormat,T.HalfFloatType));
      scene.environmentIntensity=settings.environment.intensity;
      // Audiograph rotates sampling rays; Three.js rotates the panorama instead.
      scene.environmentRotation.y=-settings.environment.rotation*Math.PI/180;
    }else{
      const data=new Float32Array(16*8*4);
      for(let y=0;y<8;y++)for(let x=0;x<16;x++){
        const amount=Math.max(.02,u?.[204]??.35)*(.25+.75*y/7),o=(y*16+x)*4;
        data.set([amount*.85,amount*.9,amount,1],o);
      }
      scene.environment=own(new T.DataTexture(data,16,8,T.RGBAFormat,T.FloatType));
    }
    scene.environment.mapping=T.EquirectangularReflectionMapping;scene.environment.needsUpdate=true;
    const origin=first?.map([0,0,0]),direction=first?first.map(Array.from(u.slice(20,23))).map((v,j)=>v-origin[j]):[-.5,.7,1],
      size=Math.max(.05,(u?.[1253]??.25)*4);
    const light=new T.RectAreaLight(0xffffff,Math.max(0,u?.[23]??1)*8,size,size);
    light.position.fromArray(direction).normalize().multiplyScalar(5);light.lookAt(0,0,0);light.visibleToCameraRays=false;scene.add(light);
    const camera=new T.PhysicalCamera(),pose=sceneProjection(settings.camera,width/height);
    camera.aspect=width/height;camera.fov=2*Math.atan(pose.lens[1])*180/Math.PI;
    camera.near=.001;camera.far=10000;
    camera.matrixAutoUpdate=false;
    camera.matrix.set(
      pose.right[0],pose.up[0],-pose.forward[0],pose.eye[0],
      pose.right[1],pose.up[1],-pose.forward[1],pose.eye[1],
      pose.right[2],pose.up[2],-pose.forward[2],pose.eye[2],0,0,0,1);
    camera.matrix.decompose(camera.position,camera.quaternion,camera.scale);camera.matrixAutoUpdate=true;
    camera.up.set(0,pose.up[1]<0?-1:1,0);
    camera.updateMatrixWorld(true);camera.updateProjectionMatrix();scene.updateMatrixWorld(true);
    const setLens=(dof,focus)=>{
      camera.focusDistance=Math.max(.001,focus);
      // Match the existing 0..100 artistic aperture range in scene units, with a pinhole at zero.
      camera.bokehSize=dof*2;
    };
    setLens(settings.performance?.dof===false?0:settings.camera.dof,pose.distance+(settings.camera.focus-50)/25);
    const target=pose.eye.map((v,j)=>v+pose.forward[j]*pose.distance);
    const boxes=subjects.map(mesh=>new T.Box3().setFromObject(mesh));
    const focusRange=()=>{
      const forward=camera.getWorldDirection(new T.Vector3()),offset=-camera.position.dot(forward);
      let near=Infinity,far=-Infinity;
      for(const box of boxes){
        let a=offset,b=offset;
        for(const axis of ['x','y','z']){
          a+=forward[axis]*(forward[axis]>=0?box.min[axis]:box.max[axis]);
          b+=forward[axis]*(forward[axis]>=0?box.max[axis]:box.min[axis]);
        }
        near=Math.min(near,a);far=Math.max(far,b);
      }
      const padding=Math.max(.01,(far-near)*.03);
      return {minFocus:Math.max(.001,Math.floor((near-padding)*1000)/1000),
        maxFocus:Math.max(.002,Math.ceil((far+padding)*1000)/1000)};
    };
    let cameraMotion;
    if(settings.tracePreviousCamera){
      const previous=sceneProjection(settings.tracePreviousCamera,width/height),matrix=new T.Vector3();
      const eye=new T.Vector3(...previous.eye),up=new T.Vector3(...previous.up),old=camera.clone();
      old.position.copy(eye);old.up.copy(up);old.lookAt(matrix.copy(eye).add(new T.Vector3(...previous.forward)));
      old.fov=2*Math.atan(previous.lens[1])*180/Math.PI;old.updateProjectionMatrix();old.updateMatrixWorld(true);
      cameraMotion=camera.matrixWorld.clone().invert().multiply(old.matrixWorld);
    }
    return {scene,camera,cameraMotion,motionMeshes,target,subjects,focusRange,objects,particles,links,trails,triangles,dispose,setLens};
  }catch(error){dispose();throw error;}
}

export async function openPathTraceStill({snapshots,settings,width,height,signal,onStatus,onReady,onInvalidate,onOptics,postprocess}){
  if(!navigator.gpu)throw Error('Path tracing requires WebGPU in a supported browser');
  const T=await load();
  signal.throwIfAborted();
  const adapter=await navigator.gpu.requestAdapter({featureLevel:'compatibility'});
  signal.throwIfAborted();
  if(!adapter)throw Error('Path tracing could not find a WebGPU adapter');
  const requiredLimits={maxBufferSize:adapter.limits.maxBufferSize,
    maxStorageBufferBindingSize:adapter.limits.maxStorageBufferBindingSize};
  const canvas=document.createElement('canvas'),gpuCanvas=document.createElement('canvas'),
    renderer=new T.WebGPURenderer({canvas:gpuCanvas,alpha:!!settings.traceTransparent,antialias:false,requiredLimits});
  canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d');
  let tracer,model,controls,raf=0,closed=false,ready=false,reading=false,lastRead=0,revision=0,initializing=true,rendererDisposed=false,
    dof=settings.performance?.dof===false?0:settings.camera.dof,focus=0,focusPoint=null,disposing=null,
    interacting=false,dirty=false,fast=null,fastQueued=false,wheelMoving=false,wheelTimer=0,click=null,motion=null,motionBlur=0;
  const pointers=new Set(),keys=new Set();
  const dispose=()=>{
    closed=true;cancelAnimationFrame(raf);
    clearTimeout(wheelTimer);
    if(initializing)return;
    if(disposing)return disposing;
    controls?.dispose();controls=null;
    const finish=()=>{
      motion?.dispose();motion=null;tracer?.dispose();tracer=null;model?.dispose();model=null;
      if(renderer.hasInitialized()&&!rendererDisposed){renderer.dispose();rendererDisposed=true;}
    };
    // Join in-flight GPU readbacks before destroying their buffers.
    disposing=Promise.resolve(fast).then(()=>tracer?.getSampleCountsAsync()).then(finish,error=>{onStatus('Path tracing cleanup: '+error.message,true);finish();});
    return disposing;
  };
  signal.addEventListener('abort',dispose,{once:true});
  try{
    await renderer.init();signal.throwIfAborted();
    if(!renderer.backend.isWebGPUBackend)throw Error('Path tracing requires WebGPU; WebGL fallback is not supported');
    renderer.setPixelRatio(1);renderer.setSize(width,height,false);renderer.toneMapping=T.ACESFilmicToneMapping;
    const device=renderer.backend.device;
    const fail=error=>{if(closed)return;onStatus('Path tracing: '+error.message,true);dispose();};
    device.addEventListener('uncapturederror',event=>{event.preventDefault();fail(Error(event.error.message));});
    device.lost.then(info=>{if(!closed)fail(Error('GPU device lost: '+info.message));});
    onStatus('Building scene...');
    model=await createTraceScene(snapshots,settings,width,height);signal.throwIfAborted();
    const clampFocus=value=>{
      const {minFocus,maxFocus}=model.focusRange();return Math.max(minFocus,Math.min(maxFocus,value));
    };
    focus=clampFocus(model.camera.focusDistance);model.setLens(dof,focus);
    focusPoint=model.camera.getWorldDirection(new T.Vector3()).multiplyScalar(focus).add(model.camera.position);
    canvas.tabIndex=0;
    canvas.addEventListener('pointerdown',()=>canvas.focus({preventScroll:true}));
    controls=new T.OrbitControls(model.camera,canvas);controls.target.fromArray(model.target);
    controls.minDistance=.01;controls.maxDistance=10000;controls.update();controls.saveState();controls.listenToKeyEvents(canvas);
    tracer=new T.WebGPUPathTracer(renderer);tracer.maxBounces=6;tracer.maxSamples=64;tracer.dynamicLowRes=false;
    tracer.frameBudget=131072;tracer.adaptiveFrameBudget=false;tracer.renderDelay=0;tracer.fadeDuration=0;tracer.minSamples=0;
    tracer.addEventListener('progress',e=>{if(!closed&&!interacting&&e.stage!=='rendering')onStatus(e.stage==='compiling'?'Compiling shaders...':'Building scene...');});
    await tracer.setScene(model.scene,model.camera);signal.throwIfAborted();initializing=false;
    const viewState=()=>[...model.camera.matrixWorld.elements,...model.camera.projectionMatrix.elements,
      model.camera.focusDistance,model.camera.bokehSize],capturedView=viewState();
    const present=()=>{
      ctx.clearRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(gpuCanvas,0,0);
      if(motionBlur>0){
        motion??=createTraceMotion(model,width,height);
        motion.paint(canvas,motionBlur/100);
      }
      if(postprocess)postprocess(canvas,{historyValid:viewState().every((value,i)=>Math.abs(value-capturedView[i])<1e-8)});
    };
    const tick=()=>{
      raf=0;
      if(closed||interacting)return;
      try{
        tracer.renderSample();
        if(!tracer.compiling){
          present();
        }
        if(!tracer.compiling&&!reading&&performance.now()-lastRead>500){
          reading=true;lastRead=performance.now();const generation=revision;
          tracer.getSampleCountsAsync().then(counts=>{
            if(closed||interacting||generation!==revision)return;
            if(counts.min>=1&&!ready){ready=true;onReady();}
            onStatus(`${Math.floor(counts.avg)} / ${tracer.maxSamples} samples | ${model.triangles.toLocaleString()} triangles${model.particles?` | ${model.particles.toLocaleString()} particles`:''}${model.trails?` | ${model.trails.toLocaleString()} trail segments`:''}`);
            if(counts.finished>=1){cancelAnimationFrame(raf);raf=0;}
          }).catch(fail).finally(()=>{reading=false;});
        }
      }catch(error){fail(error);return;}
      raf=requestAnimationFrame(tick);
    };
    const resume=()=>{lastRead=0;if(!raf)raf=requestAnimationFrame(tick);};
    const optics=()=>({dof,focus,motionBlur,...model.focusRange()});
    const markDirty=()=>{
      if(closed)return;
      model.camera.updateMatrixWorld(true);
      if(focusPoint)focus=focusPoint.clone().sub(model.camera.position).dot(model.camera.getWorldDirection(new T.Vector3()));
      focus=clampFocus(focus);
      revision++;ready=false;model.setLens(dof,focus);
      onInvalidate?.();onOptics?.(optics());dirty=true;
    };
    const restart=()=>{
      const generation=revision,changed=dirty;dirty=false;
      const run=()=>{
        if(closed||interacting||generation!==revision)return;
        if(changed)tracer.updateCamera();
        onStatus('Rendering...');resume();
      };
      if(fast)fast.then(run);else run();
    };
    const preview=()=>{
      fastQueued=true;if(fast||closed)return;
      fast=(async()=>{
        if(!T.RectAreaLightTexturesLib.LTC_FLOAT_1)T.RectAreaLightNode.setLTC(T.RectAreaLightTexturesLib.init());
        while(!closed&&interacting&&fastQueued){
          fastQueued=false;
          await renderer.renderAsync(model.scene,model.camera);
          if(closed)return;
          present();
          onStatus('Camera preview');
        }
      })().catch(fail).finally(()=>{fast=null;});
    };
    const begin=()=>{if(closed)return;interacting=true;cancelAnimationFrame(raf);raf=0;};
    const end=()=>{if(!interacting||wheelMoving||keys.size||pointers.size)return;interacting=false;restart();};
    const invalidate=()=>{markDirty();if(interacting){onStatus('Moving camera...');preview();}else restart();};
    const raycaster=new T.Raycaster();
    canvas.addEventListener('pointerdown',event=>{
      click=!pointers.size&&event.button===0&&!event.shiftKey&&!event.altKey&&!event.ctrlKey&&!event.metaKey?
        {id:event.pointerId,x:event.clientX,y:event.clientY}:null;
      pointers.add(event.pointerId);
    },true);
    canvas.addEventListener('pointermove',event=>{
      if(click&&click.id===event.pointerId&&Math.hypot(event.clientX-click.x,event.clientY-click.y)>4)click=null;
    },true);
    const release=event=>{
      if(click&&click.id===event.pointerId&&pointers.size===1&&event.type==='pointerup'&&!closed&&
        Math.hypot(event.clientX-click.x,event.clientY-click.y)<=4){
        const box=canvas.getBoundingClientRect();
        raycaster.setFromCamera(new T.Vector2((event.clientX-box.left)/box.width*2-1,1-(event.clientY-box.top)/box.height*2),model.camera);
        const hit=raycaster.intersectObjects(model.subjects,true)[0];
        if(hit){focusPoint=hit.point;markDirty();}
      }
      click=null;pointers.delete(event.pointerId);if(!pointers.size)end();
    };
    canvas.addEventListener('pointerup',release);
    canvas.addEventListener('pointercancel',release);
    canvas.addEventListener('wheel',()=>{
      wheelMoving=true;clearTimeout(wheelTimer);
      wheelTimer=setTimeout(()=>{wheelMoving=false;end();},120);
    },{capture:true,passive:true});
    canvas.addEventListener('keydown',event=>{if(event.key.startsWith('Arrow')){keys.add(event.key);begin();}},true);
    canvas.addEventListener('keyup',event=>{keys.delete(event.key);end();});
    canvas.addEventListener('blur',()=>{keys.clear();pointers.clear();click=null;end();});
    controls.addEventListener('start',begin);
    controls.addEventListener('end',end);
    controls.addEventListener('change',invalidate);
    raf=requestAnimationFrame(tick);
    return {canvas,dispose,
      optics,
      lens:(aperture,plane)=>{dof=aperture;if(plane!==focus){focus=plane;focusPoint=null;}invalidate();},
      blur:value=>{try{motionBlur=value;onOptics?.(optics());present();}catch(error){fail(error);}},
      resetView:()=>controls.reset(),
      samples:value=>{revision++;tracer.maxSamples=value;resume();},
      save:()=>new Promise((resolve,reject)=>{
        if(!ready||closed){reject(Error('Wait for a traced sample before saving'));return;}
        try{canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Could not encode the path-traced PNG')),'image/png');}
        catch(error){reject(error);}
      })};
  }catch(error){
    initializing=false;
    dispose();
    throw error;
  }
}

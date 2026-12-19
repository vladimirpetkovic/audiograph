const VERTEX=`#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 previous;
uniform mat4 world,viewProjection,previousProjection;
out vec4 currentClip,previousClip;
void main(){
  currentClip=viewProjection*world*vec4(position,1.0);
  previousClip=previousProjection*vec4(previous,1.0);
  gl_Position=currentClip;
}`;
const VELOCITY=`#version 300 es
precision highp float;
in vec4 currentClip,previousClip;
out vec4 color;
void main(){
  vec2 velocity=vec2(0.0);
  if(currentClip.w>0.0&&previousClip.w>0.0)
    velocity=(currentClip.xy/currentClip.w-previousClip.xy/previousClip.w)*0.5;
  color=vec4(velocity,currentClip.w,1.0);
}`;
const SCREEN=`#version 300 es
precision highp float;
out vec2 uv;
void main(){
  vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  uv=p;gl_Position=vec4(p*2.0-1.0,0.0,1.0);
}`;
const BLUR=`#version 300 es
precision highp float;
uniform sampler2D beauty,motion;
uniform vec2 pixel;
uniform float amount;
in vec2 uv;
out vec4 color;
void main(){
  vec4 center=texture(motion,uv),best=center;
  for(int i=0;i<8;i++){
    float angle=float(i)*0.7853981634;
    vec4 candidate=texture(motion,uv+vec2(cos(angle),sin(angle))*pixel*12.0);
    if((center.a<0.5||candidate.z<=center.z+0.001)&&dot(candidate.xy,candidate.xy)>dot(best.xy,best.xy))
      best=candidate;
  }
  vec2 velocity=best.xy*amount;
  if(dot(velocity,velocity)<0.000000000001){color=texture(beauty,uv);return;}
  vec4 sum=vec4(0.0);
  for(int i=0;i<16;i++){
    float t=(float(i)+0.5)/16.0-0.5;
    sum+=texture(beauty,clamp(uv+velocity*t,vec2(0.0),vec2(1.0)));
  }
  color=sum/16.0;
}`;

// Velocity reconstruction is separate from the beauty pass, so sampling and optics
// remain path traced, while blur can update immediately without rebuilding a BVH.
export function createTraceMotion(model,width,height){
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,preserveDrawingBuffer:true,antialias:false});
  if(!gl)throw Error('Still motion blur requires WebGL 2');
  const resources=[],own=(value,release)=>(resources.push(()=>release.call(gl,value)),value);
  const dispose=()=>{for(const release of resources.reverse())release();resources.length=0;gl.getExtension('WEBGL_lose_context')?.loseContext();};
  try{
    if(!gl.getExtension('EXT_color_buffer_float'))throw Error('Still motion blur requires floating-point render targets');
    const program=(vertex,fragment)=>{
      const p=own(gl.createProgram(),gl.deleteProgram);
      for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
        const shader=own(gl.createShader(type),gl.deleteShader);gl.shaderSource(shader,source);gl.compileShader(shader);
        if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error('Still motion blur shader: '+gl.getShaderInfoLog(shader));
        gl.attachShader(p,shader);
      }
      gl.linkProgram(p);
      if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error('Still motion blur program: '+gl.getProgramInfoLog(p));
      return p;
    },velocity=program(VERTEX,VELOCITY),blur=program(SCREEN,BLUR),
      uniform=(p,name)=>gl.getUniformLocation(p,name),
      texture=(format,type,filter)=>{
        const t=own(gl.createTexture(),gl.deleteTexture);gl.bindTexture(gl.TEXTURE_2D,t);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);
        for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D,0,format,width,height,0,gl.RGBA,type,null);return t;
      },motion=texture(gl.RGBA16F,gl.HALF_FLOAT,gl.NEAREST),beauty=texture(gl.RGBA8,gl.UNSIGNED_BYTE,gl.LINEAR),
      framebuffer=own(gl.createFramebuffer(),gl.deleteFramebuffer),depth=own(gl.createRenderbuffer(),gl.deleteRenderbuffer);
    gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,motion,0);
    gl.bindRenderbuffer(gl.RENDERBUFFER,depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,width,height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Still motion blur framebuffer is unavailable');
    const meshes=[];
    model.scene.traverse(mesh=>{
      if(!mesh.isMesh)return;
      const geometry=mesh.geometry,position=geometry.getAttribute('position'),matrix=mesh.matrixWorld.elements,
        previous=model.motionMeshes.get(mesh)?.()??new Float32Array(position.count*3),
        vao=own(gl.createVertexArray(),gl.deleteVertexArray);
      if(!model.motionMeshes.has(mesh))for(let i=0;i<position.count;i++){
        const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
        for(let k=0;k<3;k++)previous[i*3+k]=matrix[k]*x+matrix[4+k]*y+matrix[8+k]*z+matrix[12+k];
      }
      gl.bindVertexArray(vao);
      for(const [index,data] of [[0,position.array],[1,previous]]){
        const buffer=own(gl.createBuffer(),gl.deleteBuffer);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
        gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);gl.enableVertexAttribArray(index);gl.vertexAttribPointer(index,3,gl.FLOAT,false,0,0);
      }
      if(geometry.index){
        const buffer=own(gl.createBuffer(),gl.deleteBuffer);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,buffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,geometry.index.array,gl.STATIC_DRAW);
      }
      meshes.push({vao,matrix,count:geometry.index?.count??position.count,
        type:geometry.index?(geometry.index.array instanceof Uint32Array?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT):null});
    });
    const vp=model.camera.projectionMatrix.clone(),previousVP=vp.clone(),previousWorld=vp.clone(),
      worldUniform=uniform(velocity,'world'),viewUniform=uniform(velocity,'viewProjection'),previousUniform=uniform(velocity,'previousProjection');
    gl.useProgram(blur);gl.uniform1i(uniform(blur,'beauty'),0);gl.uniform1i(uniform(blur,'motion'),1);
    gl.uniform2f(uniform(blur,'pixel'),1/width,1/height);
    const amountUniform=uniform(blur,'amount');let view='';
    return {dispose,paint:(image,amount)=>{
      if(gl.isContextLost())throw Error('Still motion blur GPU context was lost');
      const camera=model.camera,key=camera.matrixWorld.elements.join(',')+camera.projectionMatrix.elements.join(',');
      gl.viewport(0,0,width,height);
      if(key!==view){
        vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
        previousWorld.copy(camera.matrixWorld);
        if(model.cameraMotion)previousWorld.multiply(model.cameraMotion);
        previousVP.multiplyMatrices(camera.projectionMatrix,previousWorld.invert());
        gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);gl.enable(gl.DEPTH_TEST);
        gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(velocity);
        gl.uniformMatrix4fv(viewUniform,false,vp.elements);gl.uniformMatrix4fv(previousUniform,false,previousVP.elements);
        for(const mesh of meshes){
          gl.bindVertexArray(mesh.vao);gl.uniformMatrix4fv(worldUniform,false,mesh.matrix);
          if(mesh.type)gl.drawElements(gl.TRIANGLES,mesh.count,mesh.type,0);else gl.drawArrays(gl.TRIANGLES,0,mesh.count);
        }
        view=key;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.disable(gl.DEPTH_TEST);gl.bindVertexArray(null);gl.useProgram(blur);
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,beauty);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
      gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,motion);gl.uniform1f(amountUniform,amount);gl.drawArrays(gl.TRIANGLES,0,3);
      const error=gl.getError();if(error!==gl.NO_ERROR)throw Error('Still motion blur GPU error: '+error);
      const ctx=image.getContext('2d');ctx.clearRect(0,0,width,height);ctx.drawImage(canvas,0,0);
    }};
  }catch(error){dispose();throw error;}
}

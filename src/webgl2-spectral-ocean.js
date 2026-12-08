import * as THREE from 'three';
import { createJonswapSpectrum, computeSpectralSpatialFields } from './spectral-ocean.js';

const TAU = Math.PI * 2;
const VERTEX_SHADER = [
'void main(){gl_Position=vec4(position,1.0);}'
].join('\n');

const FFT_FRAGMENT_SHADER = [
'precision highp float;',
'precision highp int;',
'uniform sampler2D uInput;',
'uniform int uN;',
'uniform int uAxis;',
'uniform int uStage;',
'uniform int uMode;',
'uniform int uInverse;',

'int reverseBits(int value,int bits){int x=value;int result=0;for(int i=0;i<bits;i++){result=(result<<1)|(x&1);x>>=1;}return result;}',
'vec2 cmul(vec2 a,vec2 b){return vec2(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x);}',
'void main(){',
' ivec2 pixel=ivec2(gl_FragCoord.xy);',
' if(uMode==0){',
'  int bits=int(log2(float(uN)));int coord=uAxis==0?pixel.x:pixel.y;int reversed=reverseBits(coord,bits);',
'  ivec2 source=uAxis==0?ivec2(reversed,pixel.y):ivec2(pixel.x,reversed);gl_FragColor=texelFetch(uInput,source,0);return;',
' }',
' if(uMode==1){',
'  int coord=uAxis==0?pixel.x:pixel.y;int span=1<<(uStage+1);int halfSpan=span>>1;int within=coord%span;int j=within%halfSpan;',
'  int group=coord/span;int first=group*span+j;int second=first+halfSpan;',
'  ivec2 c0=uAxis==0?ivec2(first,pixel.y):ivec2(pixel.x,first);',
'  ivec2 c1=uAxis==0?ivec2(second,pixel.y):ivec2(pixel.x,second);',
'  vec4 a=texelFetch(uInput,c0,0);vec4 b=texelFetch(uInput,c1,0);',
'  float signValue=uInverse==1?1.0:-1.0;float angle=signValue*6.283185307179586*float(j)/float(span);vec2 w=vec2(cos(angle),sin(angle));',
'  vec2 p0=cmul(w,b.xy);vec2 p1=cmul(w,b.zw);',
'  if(within>=halfSpan){p0=-p0;p1=-p1;}',
'  gl_FragColor=vec4(a.xy+p0,a.zw+p1);return;',
' }',
' vec4 source=texelFetch(uInput,pixel,0);float scale=uInverse==1?1.0/float(uN*uN):1.0;gl_FragColor=source*scale;',
'}'
].join('\n');

const EVOLVE_FRAGMENT_SHADER = [
'precision highp float;',
'precision highp int;',
'uniform sampler2D uH0;',
'uniform int uN;',
'uniform float uLength;',
'uniform float uTime;',
'uniform float uGravity;',
'uniform float uChoppiness;',
'uniform int uMode;',

'void main(){',
' ivec2 p=ivec2(gl_FragCoord.xy);int x=p.x;int y=p.y;',
' float ix=x<=uN/2?float(x):float(x-uN);float iy=y<=uN/2?float(y):float(y-uN);',
' float dk=6.283185307179586/uLength;float kx=ix*dk;float ky=iy*dk;float k=length(vec2(kx,ky));',
' if(k<0.0000001){gl_FragColor=vec4(0.0);return;}',
' ivec2 mirror=ivec2((uN-x)%uN,(uN-y)%uN);',
' vec2 h=texelFetch(uH0,p,0).xy;vec2 hm=texelFetch(uH0,mirror,0).xy;hm.y=-hm.y;',
' float phase=sqrt(uGravity*k)*uTime;vec2 forward=vec2(cos(phase),sin(phase));vec2 backward=vec2(cos(phase),-sin(phase));',
' vec2 H=vec2(h.x*forward.x-h.y*forward.y,h.x*forward.y+h.y*forward.x)+vec2(hm.x*backward.x-hm.y*backward.y,hm.x*backward.y+hm.y*backward.x);',
' vec2 minusI=vec2(H.y,-H.x);float dispKx=x==uN/2?0.0:kx;float dispKy=y==uN/2?0.0:ky;',
' vec2 Dx=minusI*(-dispKx/k*uChoppiness);vec2 Dz=minusI*(-dispKy/k*uChoppiness);',
' if(uMode==0){gl_FragColor=vec4(H,Dx);}else{gl_FragColor=vec4(Dz,0.0,0.0);}',
'}'
].join('\n');

function isValidGrid(n) {
  return Number.isInteger(n) && n >= 8 && n <= 512 && (n & (n - 1)) === 0;
}
function makeTarget(n) {
  const target = new THREE.WebGLRenderTarget(n,n,{
    format:THREE.RGBAFormat,type:THREE.FloatType,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,
    depthBuffer:false,stencilBuffer:false,generateMipmaps:false,
  });
  target.texture.internalFormat='RGBA32F';
  target.texture.generateMipmaps=false;
  target.texture.colorSpace=THREE.NoColorSpace;
  return target;
}
function createH0Texture(n, options) {
  const h0Data=createJonswapSpectrum(n,options),rgba=new Float32Array(n*n*4);
  for(let i=0;i<n*n;i++){rgba[i*4]=h0Data[i*2];rgba[i*4+1]=h0Data[i*2+1];}
  const texture=new THREE.DataTexture(rgba,n,n,THREE.RGBAFormat,THREE.FloatType);
  texture.internalFormat='RGBA32F';texture.magFilter=THREE.NearestFilter;texture.minFilter=THREE.NearestFilter;
  texture.wrapS=THREE.ClampToEdgeWrapping;texture.wrapT=THREE.ClampToEdgeWrapping;
  texture.generateMipmaps=false;texture.flipY=false;texture.unpackAlignment=1;texture.colorSpace=THREE.NoColorSpace;texture.needsUpdate=true;
  return {texture,h0Data};
}
function makeFullscreen(renderer, fragmentShader, uniforms) {
  const material=new THREE.ShaderMaterial({
    glslVersion:THREE.GLSL3,vertexShader:VERTEX_SHADER,fragmentShader,uniforms,
    depthTest:false,depthWrite:false,blending:THREE.NoBlending,toneMapped:false,
  });
  const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const geometry=new THREE.PlaneGeometry(2,2);const mesh=new THREE.Mesh(geometry,material);mesh.frustumCulled=false;scene.add(mesh);
  return {scene,camera,material,geometry,mesh};
}
function renderToTarget(renderer,pass,target) {
  const previous=renderer.getRenderTarget(),autoClear=renderer.autoClear;
  renderer.autoClear=true;renderer.setRenderTarget(target);renderer.render(pass.scene,pass.camera);
  renderer.setRenderTarget(previous);renderer.autoClear=autoClear;
}

/** WebGL2 packed-complex radix-2 IFFT: RG and BA carry two independent complex fields. */
export function createWebGL2PackedFFT(renderer,n) {
  if(!renderer?.capabilities?.isWebGL2)throw new Error('WebGL2 renderer required');
  if(!isValidGrid(n))throw new RangeError('WebGL2 FFT grid must be a power of two from 8 to 512');
  if(!renderer.extensions.has('EXT_color_buffer_float'))throw new Error('EXT_color_buffer_float is required for RGBA32F render targets');
  const ping=makeTarget(n),pong=makeTarget(n);
  const pass=makeFullscreen(renderer,FFT_FRAGMENT_SHADER,{
    uInput:{value:null},uN:{value:n},uAxis:{value:0},uStage:{value:0},uMode:{value:0},uInverse:{value:1},
  });
  let disposed=false;
  function draw(input,target,mode,axis,stage,inverse){
    pass.material.uniforms.uInput.value=input;
    pass.material.uniforms.uMode.value=mode;
    pass.material.uniforms.uAxis.value=axis;
    pass.material.uniforms.uStage.value=stage;
    pass.material.uniforms.uInverse.value=inverse?1:0;
    renderToTarget(renderer,pass,target);
  }
  function transform(inputTexture,outputTarget,{inverse=true}={}) {
    if(disposed)throw new Error('WebGL2 FFT is disposed');
    if(!inputTexture||!outputTarget||inputTexture===outputTarget.texture)throw new TypeError('FFT input and output must be distinct textures');
    let current=ping,other=pong;
    draw(inputTexture,current,0,0,0,inverse);
    for(let stage=0;stage<Math.log2(n);stage++){draw(current.texture,other,1,0,stage,inverse);[current,other]=[other,current];}
    draw(current.texture,other,0,1,0,inverse);[current,other]=[other,current];
    for(let stage=0;stage<Math.log2(n);stage++){draw(current.texture,other,1,1,stage,inverse);[current,other]=[other,current];}
    draw(current.texture,outputTarget,2,0,0,inverse);
    return outputTarget;
  }
  return {
    size:n,transform,
    diagnostics(){return {size:n,passesPerTransform:2*Math.log2(n)+3,packedComplexFields:2,backend:'WebGL2 RGBA32F radix-2 DIT ping-pong'};},
    dispose(){if(disposed)return;disposed=true;ping.dispose();pong.dispose();pass.material.dispose();pass.geometry.dispose();},
  };
}

/** Sample the real channel of a periodic interleaved-complex height/displacement field. */
export function samplePeriodicSpectralField(field,n,x,z,length) {
  if(!(field instanceof Float32Array)||field.length!==n*n*2)throw new TypeError('periodic field must contain N*N complex values');
  if(![x,z,length].every(Number.isFinite)||length<=0)throw new RangeError('invalid periodic sample coordinates');
  const wrap=v=>((v%1)+1)%1,fx=wrap(x/length)*n,fy=wrap(z/length)*n;
  const x0=Math.floor(fx)%n,y0=Math.floor(fy)%n,x1=(x0+1)%n,y1=(y0+1)%n,tx=fx-Math.floor(fx),ty=fy-Math.floor(fy);
  const at=(ix,iy)=>field[(iy*n+ix)*2];
  const a=at(x0,y0)*(1-tx)+at(x1,y0)*tx,b=at(x0,y1)*(1-tx)+at(x1,y1)*tx;
  return a*(1-ty)+b*ty;
}

/**
 * WebGL2 JONSWAP ocean. Two frequency passes pack height+Dx and Dz; two packed
 * inverse FFTs leave three GPU textures ready for an existing ShaderMaterial.
 * Readback is opt-in for CPU boat-sampling QA, not required for rendering.
 */

function makeFullscreenMRT(renderer, fragmentShader, uniforms) {
  const material=new THREE.ShaderMaterial({
    glslVersion:'300 es',
    vertexShader:'void main(){gl_Position=vec4(position,1.0);}',
    fragmentShader,uniforms,depthTest:false,depthWrite:false,blending:0,toneMapped:false,
  });
  const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const geometry=new THREE.PlaneGeometry(2,2);const mesh=new THREE.Mesh(geometry,material);mesh.frustumCulled=false;scene.add(mesh);
  return {scene,camera,material,geometry,mesh};
}

function makeMrtTarget(n) {
  const target=new THREE.WebGLRenderTarget(n,n,{
    count:2,format:THREE.RGBAFormat,type:THREE.FloatType,
    minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,
    depthBuffer:false,stencilBuffer:false,generateMipmaps:false,
  });
  for(const texture of target.textures){
    texture.internalFormat='RGBA32F';texture.wrapS=THREE.RepeatWrapping;texture.wrapT=THREE.RepeatWrapping;
    texture.generateMipmaps=false;texture.colorSpace=THREE.NoColorSpace;
  }
  return target;
}

const FFT_MRT_FRAGMENT_SHADER = [
'precision highp float;',
'precision highp int;',
'uniform sampler2D uInput0;',
'uniform sampler2D uInput1;',
'uniform int uN;',
'uniform int uAxis;',
'uniform int uStage;',
'uniform int uMode;',
'layout(location=0) out vec4 out0;',
'layout(location=1) out vec4 out1;',
'int reverseBits(int value,int bits){int x=value;int result=0;for(int i=0;i<bits;i++){result=(result<<1)|(x&1);x>>=1;}return result;}',
'vec2 cmul(vec2 a,vec2 b){return vec2(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x);}',
'void main(){',
' ivec2 pixel=ivec2(gl_FragCoord.xy);',
' if(uMode==0){',
'  int bits=int(log2(float(uN)));int coord=uAxis==0?pixel.x:pixel.y;int reversed=reverseBits(coord,bits);',
'  ivec2 source=uAxis==0?ivec2(reversed,pixel.y):ivec2(pixel.x,reversed);',
'  out0=texelFetch(uInput0,source,0);out1=texelFetch(uInput1,source,0);return;',
' }',
' if(uMode==1){',
'  int coord=uAxis==0?pixel.x:pixel.y;int span=1<<(uStage+1);int halfSpan=span>>1;int within=coord%span;int j=within%halfSpan;',
'  int group=coord/span;int first=group*span+j;int second=first+halfSpan;',
'  ivec2 c0=uAxis==0?ivec2(first,pixel.y):ivec2(pixel.x,first);',
'  ivec2 c1=uAxis==0?ivec2(second,pixel.y):ivec2(pixel.x,second);',
'  vec4 a0=texelFetch(uInput0,c0,0);vec4 b0=texelFetch(uInput0,c1,0);',
'  vec4 a1=texelFetch(uInput1,c0,0);vec4 b1=texelFetch(uInput1,c1,0);',
'  float angle=6.283185307179586*float(j)/float(span);vec2 w=vec2(cos(angle),sin(angle));',
'  vec2 p00=cmul(w,b0.xy);vec2 p01=cmul(w,b0.zw);',
'  vec2 p10=cmul(w,b1.xy);vec2 p11=cmul(w,b1.zw);',
'  if(within>=halfSpan){p00=-p00;p01=-p01;p10=-p10;p11=-p11;}',
'  out0=vec4(a0.xy+p00,a0.zw+p01);out1=vec4(a1.xy+p10,a1.zw+p11);return;',
' }',
' float scale=1.0/float(uN*uN);',
' out0=texelFetch(uInput0,pixel,0)*scale;out1=texelFetch(uInput1,pixel,0)*scale;',
'}'
].join('\n');

const EVOLVE_MRT_FRAGMENT_SHADER = [
'precision highp float;',
'precision highp int;',
'uniform sampler2D uH0;',
'uniform int uN;',
'uniform float uLength;',
'uniform float uTime;',
'uniform float uGravity;',
'uniform float uChoppiness;',
'layout(location=0) out vec4 outHX;',
'layout(location=1) out vec4 outZ;',
'void main(){',
' ivec2 p=ivec2(gl_FragCoord.xy);int x=p.x;int y=p.y;',
' float ix=x<=uN/2?float(x):float(x-uN);float iy=y<=uN/2?float(y):float(y-uN);',
' float dk=6.283185307179586/uLength;float kx=ix*dk;float ky=iy*dk;float k=length(vec2(kx,ky));',
' if(k<0.0000001){outHX=vec4(0.0);outZ=vec4(0.0);return;}',
' ivec2 mirror=ivec2((uN-x)%uN,(uN-y)%uN);',
' vec2 h=texelFetch(uH0,p,0).xy;vec2 hm=texelFetch(uH0,mirror,0).xy;hm.y=-hm.y;',
' float phase=sqrt(uGravity*k)*uTime;vec2 forward=vec2(cos(phase),sin(phase));vec2 backward=vec2(cos(phase),-sin(phase));',
' vec2 H=vec2(h.x*forward.x-h.y*forward.y,h.x*forward.y+h.y*forward.x)+vec2(hm.x*backward.x-hm.y*backward.y,hm.x*backward.y+hm.y*backward.x);',
' vec2 minusI=vec2(H.y,-H.x);float dispKx=x==uN/2?0.0:kx;float dispKy=y==uN/2?0.0:ky;',
' vec2 Dx=minusI*(-dispKx/k*uChoppiness);vec2 Dz=minusI*(-dispKy/k*uChoppiness);',
' outHX=vec4(H,Dx);outZ=vec4(Dz,0.0,0.0);',
'}'
].join('\n');

const PATCH_MRT_FRAGMENT_SHADER = [
'precision highp float;',
'uniform sampler2D uSource0;',
'uniform sampler2D uSource1;',
'uniform vec2 uCenterUV;',
'uniform float uPatchFraction;',
'layout(location=0) out vec4 out0;',
'layout(location=1) out vec4 out1;',
'void main(){',
' vec2 local=(gl_FragCoord.xy/64.0-vec2(0.5))*uPatchFraction;',
' vec2 uv=fract(uCenterUV+local);',
' out0=texture(uSource0,uv);out1=texture(uSource1,uv);',
'}'
].join('\n');

function downsampleSpectrum(source,sourceSize,targetSize){
  if(!Number.isInteger(targetSize)||targetSize<8||targetSize>sourceSize||(targetSize&(targetSize-1))!==0)throw new RangeError('CPU spectral grid must be a power of two no larger than the GPU grid');
  const out=new Float32Array(targetSize*targetSize*2),scale=(targetSize/sourceSize)**2;
  for(let y=0;y<targetSize;y++){
    const ky=y<=targetSize/2?y:y-targetSize,sy=ky>=0?ky:sourceSize+ky;
    for(let x=0;x<targetSize;x++){
      const kx=x<=targetSize/2?x:x-targetSize,sx=kx>=0?kx:sourceSize+kx;
      const src=(sy*sourceSize+sx)*2,dst=(y*targetSize+x)*2;
      out[dst]=source[src]*scale;out[dst+1]=source[src+1]*scale;
    }
  }
  return out;
}

function sampleLocalSpectralField(field,size,x,z,meta){
  if(x<meta.originX||x>meta.originX+meta.patchSize||z<meta.originZ||z>meta.originZ+meta.patchSize)return null;
  const fx=Math.max(0,Math.min(size-1,(x-meta.originX)/meta.patchSize*size-.5));
  const fz=Math.max(0,Math.min(size-1,(z-meta.originZ)/meta.patchSize*size-.5));
  const x0=Math.floor(fx),z0=Math.floor(fz),x1=Math.min(x0+1,size-1),z1=Math.min(z0+1,size-1);
  const tx=fx-x0,tz=fz-z0;
  const i00=(z0*size+x0)*2,i10=(z0*size+x1)*2,i01=(z1*size+x0)*2,i11=(z1*size+x1)*2;
  const a=field[i00]*(1-tx)+field[i10]*tx,b=field[i01]*(1-tx)+field[i11]*tx;
  return a*(1-tz)+b*tz;
}

/** JONSWAP spectral ocean: two packed complex fields transformed together through WebGL2 MRT. */
export function createWebGL2SpectralOcean(renderer,n=128,options={}) {
  if(!renderer?.capabilities?.isWebGL2)throw new Error('WebGL2 renderer required');
  if(!renderer.extensions.has('EXT_color_buffer_float'))throw new Error('EXT_color_buffer_float is required');
  if(!renderer.extensions.has('EXT_draw_buffers_indexed') && renderer.capabilities.maxTextures < 2)throw new Error('WebGL2 MRT is unavailable');
  if(!isValidGrid(n))throw new RangeError('WebGL2 spectral grid must be a power of two from 8 to 512');
  const o={length:256,windSpeed:10,windDirection:[1,0],fetch:50000,gamma:3.3,alpha:.0081,gravity:9.81,directionalSpread:8,amplitude:1,choppiness:.85,seed:0x4f434541,...options};
  const {texture:h0,h0Data}=createH0Texture(n,o);
  const frequency=makeMrtTarget(n),spatial=makeMrtTarget(n),ping=makeMrtTarget(n),pong=makeMrtTarget(n);
  const patchSize=64,patchTarget=makeMrtTarget(patchSize);
  const linearFiltering=renderer.extensions.has('OES_texture_float_linear');
  if(linearFiltering)for(const texture of spatial.textures){
    texture.minFilter=THREE.LinearFilter;texture.magFilter=THREE.LinearFilter;texture.needsUpdate=true;
  }
  const evolve=makeFullscreenMRT(renderer,EVOLVE_MRT_FRAGMENT_SHADER,{
    uH0:{value:h0},uN:{value:n},uLength:{value:o.length},uTime:{value:0},uGravity:{value:o.gravity},uChoppiness:{value:o.choppiness},
  });
  const fft=makeFullscreenMRT(renderer,FFT_MRT_FRAGMENT_SHADER,{
    uInput0:{value:null},uInput1:{value:null},uN:{value:n},uAxis:{value:0},uStage:{value:0},uMode:{value:0},
  });
  const patchPass=makeFullscreenMRT(renderer,PATCH_MRT_FRAGMENT_SHADER,{
    uSource0:{value:spatial.textures[0]},uSource1:{value:spatial.textures[1]},
    uCenterUV:{value:new THREE.Vector2()},uPatchFraction:{value:128/o.length},
  });
  let disposed=false,updates=0,lastTime=null,cpuFields=null,cpuPatchMeta=null;
  function draw(input,target,mode,axis,stage){
    const uniforms=fft.material.uniforms;
    uniforms.uInput0.value=input.textures[0];uniforms.uInput1.value=input.textures[1];
    uniforms.uMode.value=mode;uniforms.uAxis.value=axis;uniforms.uStage.value=stage;
    renderToTarget(renderer,fft,target);
  }
  function transform(input,output){
    let current=ping,other=pong;
    draw(input,current,0,0,0);
    for(let stage=0;stage<Math.log2(n);stage++){draw(current,other,1,0,stage);[current,other]=[other,current];}
    draw(current,other,0,1,0);[current,other]=[other,current];
    for(let stage=0;stage<Math.log2(n);stage++){draw(current,other,1,1,stage);[current,other]=[other,current];}
    draw(current,output,2,0,0);
  }
  function decodeReadback(hx,z,gridSize=n){
    const height=new Float32Array(gridSize*gridSize*2),displacementX=new Float32Array(gridSize*gridSize*2),displacementZ=new Float32Array(gridSize*gridSize*2);
    for(let i=0;i<gridSize*gridSize;i++){
      height[i*2]=hx[i*4];height[i*2+1]=hx[i*4+1];
      displacementX[i*2]=hx[i*4+2];displacementX[i*2+1]=hx[i*4+3];
      displacementZ[i*2]=z[i*4];displacementZ[i*2+1]=z[i*4+1];
    }
    cpuFields={height,displacementX,displacementZ};return cpuFields;
  }
  function readback(){
    if(disposed)throw new Error('WebGL2 spectral ocean is disposed');
    const hx=new Float32Array(n*n*4),z=new Float32Array(n*n*4);
    renderer.readRenderTargetPixels(spatial,0,0,n,n,hx,0,0);
    renderer.readRenderTargetPixels(spatial,0,0,n,n,z,0,1);
    cpuPatchMeta=null;
    return decodeReadback(hx,z);
  }
  async function readbackAsync(){
    if(disposed)throw new Error('WebGL2 spectral ocean is disposed');
    if(typeof renderer.readRenderTargetPixelsAsync!=='function')throw new Error('Asynchronous WebGL2 readback is unavailable');
    const hx=new Float32Array(n*n*4),z=new Float32Array(n*n*4);
    await Promise.all([
      renderer.readRenderTargetPixelsAsync(spatial,0,0,n,n,hx,undefined,0),
      renderer.readRenderTargetPixelsAsync(spatial,0,0,n,n,z,undefined,1),
    ]);
    cpuPatchMeta=null;
    return decodeReadback(hx,z);
  }
  async function readbackPatchAsync(centerX,centerZ,worldPatchSize=128){
    if(disposed)throw new Error('WebGL2 spectral ocean is disposed');
    if(![centerX,centerZ,worldPatchSize].every(Number.isFinite)||worldPatchSize<=0||worldPatchSize>o.length)throw new RangeError('invalid local spectral readback patch');
    const wrap=value=>((value%1)+1)%1;
    const uniforms=patchPass.material.uniforms;
    uniforms.uSource0.value=spatial.textures[0];uniforms.uSource1.value=spatial.textures[1];
    uniforms.uCenterUV.value.set(wrap(centerX/o.length),wrap(centerZ/o.length));
    uniforms.uPatchFraction.value=worldPatchSize/o.length;
    renderToTarget(renderer,patchPass,patchTarget);
    const hx=new Float32Array(patchSize*patchSize*4),z=new Float32Array(patchSize*patchSize*4);
    await Promise.all([
      renderer.readRenderTargetPixelsAsync(patchTarget,0,0,patchSize,patchSize,hx,undefined,0),
      renderer.readRenderTargetPixelsAsync(patchTarget,0,0,patchSize,patchSize,z,undefined,1),
    ]);
    const fields=decodeReadback(hx,z,patchSize);
    cpuPatchMeta={originX:centerX-worldPatchSize/2,originZ:centerZ-worldPatchSize/2,patchSize:worldPatchSize};
    return {...fields,size:patchSize,length:worldPatchSize,originX:cpuPatchMeta.originX,originZ:cpuPatchMeta.originZ,local:true};
  }
  function setWind(windSpeed,windDirection,choppiness=o.choppiness){
    if(disposed)throw new Error('WebGL2 spectral ocean is disposed');
    const nextDirection=[windDirection[0],windDirection[1]],length=Math.hypot(...nextDirection);
    if(!Number.isFinite(windSpeed)||windSpeed<=0||!Number.isFinite(length)||length<1e-8||!Number.isFinite(choppiness)||choppiness<0)throw new RangeError('invalid spectral wind settings');
    nextDirection[0]/=length;nextDirection[1]/=length;
    const spectrum=createJonswapSpectrum(n,{...o,windSpeed,windDirection:nextDirection,choppiness});
    const rgba=h0.image.data;
    for(let i=0;i<n*n;i++){
      h0Data[i*2]=spectrum[i*2];h0Data[i*2+1]=spectrum[i*2+1];
      rgba[i*4]=spectrum[i*2];rgba[i*4+1]=spectrum[i*2+1];
    }
    h0.needsUpdate=true;o.windSpeed=windSpeed;o.windDirection=nextDirection;o.choppiness=choppiness;
    evolve.material.uniforms.uChoppiness.value=choppiness;cpuFields=null;cpuPatchMeta=null;
  }
  return {
    size:n,length:o.length,linearFiltering,
    heightTexture:spatial.textures[0],displacementXTexture:spatial.textures[0],displacementZTexture:spatial.textures[1],
    update(time){
      if(disposed)throw new Error('WebGL2 spectral ocean is disposed');
      if(!Number.isFinite(time))throw new RangeError('simulation time must be finite');
      evolve.material.uniforms.uTime.value=time;renderToTarget(renderer,evolve,frequency);transform(frequency,spatial);
      lastTime=time;updates++;return {time,updates};
    },
    setWind,readback,readbackAsync,readbackPatchAsync,
    reference(time){return computeSpectralSpatialFields(h0Data,n,time,o);},
    cpuReferenceSpectrum(targetSize=64){return {size:targetSize,h0:downsampleSpectrum(h0Data,n,targetSize),options:{...o,windDirection:[...o.windDirection]}};},
    sample(x,z){
      if(!cpuFields)throw new Error('Call readbackAsync() or readbackPatchAsync() before CPU sampling');
      if(cpuPatchMeta){
        const height=sampleLocalSpectralField(cpuFields.height,patchSize,x,z,cpuPatchMeta);
        const displacementX=sampleLocalSpectralField(cpuFields.displacementX,patchSize,x,z,cpuPatchMeta);
        const displacementZ=sampleLocalSpectralField(cpuFields.displacementZ,patchSize,x,z,cpuPatchMeta);
        if(height===null||displacementX===null||displacementZ===null)throw new RangeError('sample lies outside the local spectral patch');
        return {height,displacementX,displacementZ};
      }
      return {height:samplePeriodicSpectralField(cpuFields.height,n,x,z,o.length),displacementX:samplePeriodicSpectralField(cpuFields.displacementX,n,x,z,o.length),displacementZ:samplePeriodicSpectralField(cpuFields.displacementZ,n,x,z,o.length)};
    },
    diagnostics(){
      const passesPerTransform=2*Math.log2(n)+3;
      return {size:n,length:o.length,windSpeed:o.windSpeed,updates,lastTime,gpuTextures:true,linearFiltering,
        packedFields:['height(RG)','displacementX(BA)','displacementZ(RG)'],
        drawCallsPerUpdate:1+passesPerTransform,
        fft:{size:n,passesPerTransform,packedComplexFields:2,backend:'WebGL2 RGBA32F MRT radix-2 DIT ping-pong'},
        cpuSamplingBridge:'CPU worker low-pass FFT (64²) for game physics; GPU readback retained for QA'};
    },
    dispose(){
      if(disposed)return;disposed=true;h0.dispose();frequency.dispose();spatial.dispose();ping.dispose();pong.dispose();
      evolve.material.dispose();evolve.geometry.dispose();fft.material.dispose();fft.geometry.dispose();
      patchTarget.dispose();patchPass.material.dispose();patchPass.geometry.dispose();cpuFields=null;cpuPatchMeta=null;
    },
  };
}

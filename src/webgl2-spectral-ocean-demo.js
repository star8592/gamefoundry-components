import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createWebGL2SpectralOcean, samplePeriodicSpectralField } from './webgl2-spectral-ocean.js';
import { computeSpectralHeightField } from './spectral-ocean.js';

const canvas=document.getElementById('ocean'),status=document.getElementById('status'),metrics=document.getElementById('metrics');
const gridSelect=document.getElementById('grid'),windInput=document.getElementById('wind'),windValue=document.getElementById('windValue');
const qa={ready:false,frames:0,errors:[]};window.__webgl2SpectralQA=qa;
let renderer,scene,camera,controls,sim,mesh,material,geometry,grid=256,paused=false,disposed=false,lastUpdate=0,updating=false;
const vertexShader=[
'uniform sampler2D uHeightX;',
'uniform sampler2D uHeightZ;',
'uniform float uLength;',
'uniform float uHeightScale;',
'uniform float uCell;',
'out vec3 vNormal;',
'out vec3 vWorld;',
'float heightAt(vec2 uv){return texture(uHeightX,fract(uv)).r*uHeightScale;}',
'void main(){',
' vec2 suv=fract(position.xz/uLength);',
' float h=heightAt(suv);',
' float dx=texture(uHeightX,suv).b*uHeightScale;',
' float dz=texture(uHeightZ,suv).r*uHeightScale;',
' float hl=heightAt(suv-vec2(uCell,0.0));float hr=heightAt(suv+vec2(uCell,0.0));',
' float hd=heightAt(suv-vec2(0.0,uCell));float hu=heightAt(suv+vec2(0.0,uCell));',
' vec3 p=position;p.x+=dx;p.y+=h;p.z+=dz;',
' vNormal=normalize(vec3(hl-hr,2.0*uLength*uCell,hd-hu));vWorld=p;',
' gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);',
'}'
].join('\n');
const fragmentShader=[
'precision highp float;',
'in vec3 vNormal;',
'in vec3 vWorld;',
'out vec4 outColor;',
'void main(){',
' vec3 n=normalize(vNormal);vec3 light=normalize(vec3(-.4,.86,.32));vec3 view=normalize(vec3(.0,.62,.78));',
' float diffuse=max(dot(n,light),0.0);float fresnel=pow(1.0-max(dot(n,view),0.0),5.0);',
' float crest=smoothstep(.35,1.3,vWorld.y);',
' vec3 deep=vec3(.006,.055,.10);vec3 mid=vec3(.018,.24,.34);vec3 bright=vec3(.18,.48,.54);',
' vec3 col=mix(deep,mid,.32+diffuse*.48+fresnel*.35);col=mix(col,bright,crest*.48);',
' col=mix(col,vec3(.76,.89,.88),smoothstep(1.1,1.8,vWorld.y)*.22);',
' outColor=vec4(col,1.0);',
'}'
].join('\n');
function makeMaterial(spectral,n){
 return new THREE.ShaderMaterial({glslVersion:THREE.GLSL3,vertexShader,fragmentShader,uniforms:{
  uHeightX:{value:spectral.heightTexture},uHeightZ:{value:spectral.displacementZTexture},uLength:{value:spectral.length},
  uHeightScale:{value:1},uCell:{value:1/n},
 },side:THREE.DoubleSide});
}
function rebuildGeometry(n){
 const next=new THREE.PlaneGeometry(256,256,n,n);next.rotateX(-Math.PI/2);
 mesh.geometry.dispose();mesh.geometry=next;geometry=next;grid=n;material.uniforms.uCell.value=1/n;
}
async function rebuild(){
 if(!renderer)return;const n=Number(gridSelect.value),wind=Number(windInput.value);
 status.textContent='Building '+n+'² WebGL2 spectral fields…';qa.ready=false;paused=true;
 sim?.dispose();sim=createWebGL2SpectralOcean(renderer,n,{length:256,windSpeed:wind,windDirection:[1,.12],fetch:50000,choppiness:.85,seed:0x20261209});
 if(n!==grid)rebuildGeometry(n);
 material.uniforms.uHeightX.value=sim.heightTexture;material.uniforms.uHeightZ.value=sim.displacementZTexture;
 await sim.update(0);const readbackStart=performance.now(),fields=await sim.readbackAsync(),readbackMs=performance.now()-readbackStart,reference=sim.reference(0);let max=0,rms=0,imag=0,referenceError=0;
 for(let i=0;i<fields.height.length;i+=2){const h=fields.height[i];max=Math.max(max,Math.abs(h));rms+=h*h;imag=Math.max(imag,Math.abs(fields.height[i+1]),Math.abs(fields.displacementX[i+1]),Math.abs(fields.displacementZ[i+1]));referenceError=Math.max(referenceError,Math.abs(fields.height[i]-reference.height[i]),Math.abs(fields.height[i+1]-reference.height[i+1]),Math.abs(fields.displacementX[i]-reference.displacementX[i]),Math.abs(fields.displacementX[i+1]-reference.displacementX[i+1]),Math.abs(fields.displacementZ[i]-reference.displacementZ[i]),Math.abs(fields.displacementZ[i+1]-reference.displacementZ[i+1]));}
 rms=Math.sqrt(rms/(n*n));const diag=sim.diagnostics();
 const sample=sim.sample(0,0),wrappedSample=sim.sample(256,0),sampleBridgeError=Math.abs(sample.height-wrappedSample.height);
 Object.assign(qa,{ready:true,grid:n,diagnostics:diag,field:{heightMax:max,heightRms:rms,heightImaginaryMax:imag,referenceMaxAbsError:referenceError,readbackMs,sampleBridgeError},extensions:{webgl2:renderer.capabilities.isWebGL2,floatColor:renderer.extensions.has('EXT_color_buffer_float')}});
 status.textContent='WebGL2 · RGBA32F · '+n+'² · ready';metrics.textContent='JONSWAP '+n+'²\nwind '+wind+' m/s\nheight RMS '+rms.toFixed(3)+' m\nheight max '+max.toFixed(3)+' m\npasses/update '+diag.drawCallsPerUpdate+'\nimaginary residue '+imag.toExponential(2);
 paused=false;render();
}
function resize(){const w=window.innerWidth,h=window.innerHeight;renderer.setPixelRatio(Math.min(1.5,window.devicePixelRatio||1));renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
function render(){if(!renderer||disposed)return;renderer.render(scene,camera);qa.frames++;qa.render={calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};}
async function frame(now){
 if(disposed)return;
 if(sim&&!paused&&!updating&&now-lastUpdate>70){updating=true;lastUpdate=now;try{await sim.update(now*.001);material.uniforms.uHeightX.value=sim.heightTexture;material.uniforms.uHeightZ.value=sim.displacementZTexture;}catch(e){qa.errors.push(String(e));status.textContent=String(e);}finally{updating=false;}}
 render();requestAnimationFrame(frame);
}
async function start(){
 try{
 renderer=new THREE.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance'});
 if(!renderer.capabilities.isWebGL2)throw new Error('WebGL2 is required');
 if(!renderer.extensions.has('EXT_color_buffer_float'))throw new Error('EXT_color_buffer_float unavailable');
 renderer.setClearColor(0x061b2b,1);renderer.outputColorSpace=THREE.SRGBColorSpace;
 scene=new THREE.Scene();scene.background=new THREE.Color(0x061b2b);
 camera=new THREE.PerspectiveCamera(46,1,.1,1600);camera.position.set(0,72,90);camera.lookAt(0,0,0);
 controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.target.set(0,0,0);
 geometry=new THREE.PlaneGeometry(256,256,grid,grid);geometry.rotateX(-Math.PI/2);
 material=new THREE.ShaderMaterial({glslVersion:THREE.GLSL3,vertexShader,fragmentShader,uniforms:{uHeightX:{value:null},uHeightZ:{value:null},uLength:{value:256},uHeightScale:{value:1},uCell:{value:1/grid}},side:THREE.DoubleSide});
 mesh=new THREE.Mesh(geometry,material);scene.add(mesh);resize();window.addEventListener('resize',resize);
 await rebuild();qa.ready=true;requestAnimationFrame(frame);
 window.__pauseWebGL2Spectral=()=>{paused=true;};
 window.__runWebGL2Benchmarks=async()=>{
  paused=true;const out=[];
  for(const n of [128,256,512]){
   const s=createWebGL2SpectralOcean(renderer,n,{length:256,windSpeed:Number(windInput.value),windDirection:[1,.12],fetch:50000,choppiness:.85,seed:0x20261209});
   const t0=performance.now();s.update(1.25);renderer.getContext().finish();const updateMs=performance.now()-t0,readbackStart=performance.now();
   const f=await s.readbackAsync(),readbackMs=performance.now()-readbackStart;let rms=0,imag=0;for(let i=0;i<f.height.length;i+=2){rms+=f.height[i]*f.height[i];imag=Math.max(imag,Math.abs(f.height[i+1]));}
   const sample=s.sample(0,0),wrapped=s.sample(256,0),heightRms=Math.sqrt(rms/(n*n));
   const cpuRef=s.cpuReferenceSpectrum(64),cpuStart=performance.now(),cpuFields=computeSpectralHeightField(cpuRef.h0,cpuRef.size,1.25,cpuRef.options),cpuReferenceMs=performance.now()-cpuStart;
   const cpuRef32=s.cpuReferenceSpectrum(32),cpuStart32=performance.now(),cpuFields32=computeSpectralHeightField(cpuRef32.h0,cpuRef32.size,1.25,cpuRef32.options),cpuReference32Ms=performance.now()-cpuStart32;
   let lowpassSquaredError=0,lowpassMaxError=0,lowpassSquaredError32=0,lowpassMaxError32=0,lowpassSamples=0;
   for(let gy=0;gy<16;gy++)for(let gx=0;gx<16;gx++){
    const x=(gx+.5)/16*256,z=(gy+.5)/16*256;
    const gpuHeight=samplePeriodicSpectralField(f.height,n,x,z,256);
    const error=Math.abs(gpuHeight-samplePeriodicSpectralField(cpuFields,64,x,z,256));
    const error32=Math.abs(gpuHeight-samplePeriodicSpectralField(cpuFields32,32,x,z,256));
    lowpassSquaredError+=error*error;lowpassMaxError=Math.max(lowpassMaxError,error);
    lowpassSquaredError32+=error32*error32;lowpassMaxError32=Math.max(lowpassMaxError32,error32);lowpassSamples++;
   }
   const lowpassRmsError=Math.sqrt(lowpassSquaredError/lowpassSamples),lowpass32RmsError=Math.sqrt(lowpassSquaredError32/lowpassSamples);
   const patchStartedAt=performance.now(),patch=await s.readbackPatchAsync(12,-5,128),patchReadbackMs=performance.now()-patchStartedAt;
   const patchSample=s.sample(12,-5);
   out.push({size:n,threeFieldUpdateMs:updateMs,readbackMs,heightRms,heightImaginaryMax:imag,sampleBridgeError:Math.abs(sample.height-wrapped.height),patchReadbackMs,patchGrid:patch.size,cpuReferenceMs,lowpassRmsError,lowpassMaxError,cpuReference32Ms,lowpass32RmsError,lowpassMaxError32,patchSampleHeight:patchSample.height,patchSampleFinite:Number.isFinite(patchSample.height),diagnostics:s.diagnostics()});
   s.setWind(14,[.25,.97],.95);s.update(2.5);const changed=await s.readbackAsync(),changedReference=s.reference(2.5);let changedRms=0,referenceError=0;
   for(let i=0;i<changed.height.length;i+=2){changedRms+=changed.height[i]*changed.height[i];referenceError=Math.max(referenceError,Math.abs(changed.height[i]-changedReference.height[i]),Math.abs(changed.displacementX[i]-changedReference.displacementX[i]),Math.abs(changed.displacementZ[i]-changedReference.displacementZ[i]));}
   out[out.length-1].windRebuildRms=Math.sqrt(changedRms/(n*n));out[out.length-1].windRebuildChanged=Math.abs(out[out.length-1].windRebuildRms-heightRms)>1e-4;out[out.length-1].windReferenceError=referenceError;s.dispose();
  }
  qa.spectralBenchmarks=out;return out;
 };
 }catch(e){qa.ready=true;qa.errors.push(String(e));status.textContent=String(e);metrics.textContent=JSON.stringify(qa,null,2);}
}
windInput.addEventListener('input',()=>{windValue.textContent=windInput.value+' m/s';});
document.getElementById('rebuild').addEventListener('click',()=>rebuild().catch(e=>qa.errors.push(String(e))));
gridSelect.addEventListener('change',()=>rebuild().catch(e=>qa.errors.push(String(e))));
window.addEventListener('beforeunload',()=>{disposed=true;sim?.dispose();geometry?.dispose();material?.dispose();controls?.dispose();renderer?.dispose();});
start();

import * as THREE from 'three';
import { createWebGPUSpectralOcean } from './spectral-ocean.js';

const canvas=document.getElementById('ocean'),status=document.getElementById('status'),metrics=document.getElementById('metrics');
const gridSelect=document.getElementById('grid'),windInput=document.getElementById('wind'),chopInput=document.getElementById('chop');
const windValue=document.getElementById('windValue');
const qa={ready:false,frames:0,errors:[]};window.__spectralOceanQA=qa;
let device,context,format,depthTexture,depthView,pipeline,bindGroup,indexBuffer,uniformBuffer,ocean,grid=256,lastUpdate=0,updating=false,paused=false,disposed=false;
const camera=new THREE.PerspectiveCamera(46,1,.1,1800);camera.position.set(0,75,92);camera.lookAt(0,0,0);
const viewProjection=new THREE.Matrix4();
// Three.js uses OpenGL NDC depth [-1,1]; WebGPU clips depth to [0,1].
const clipSpaceFix=new THREE.Matrix4().set(1,0,0,0,0,1,0,0,0,0,.5,.5,0,0,0,1);
const renderWGSL = [
'struct RenderParams { viewProjection:mat4x4<f32>, n:u32, length:f32, heightScale:f32, pad:u32, };',
'@group(0) @binding(0) var<storage,read> heightField:array<vec2<f32>>;',
'@group(0) @binding(1) var<uniform> p:RenderParams;',
'struct VertexOut { @builtin(position) position:vec4<f32>, @location(0) normal:vec3<f32>, @location(1) world:vec3<f32>, };',
'fn sampleHeight(x:u32,y:u32)->f32 {let ix=x%p.n;let iy=y%p.n;return heightField[iy*p.n+ix].x*p.heightScale;}',
'@vertex fn vs(@builtin(vertex_index) vertexIndex:u32)->VertexOut{',
' let side=p.n+1u;let x=vertexIndex%side;let y=vertexIndex/side;',
' let dx=p.length/f32(p.n);let h=sampleHeight(x,y);',
' let hl=sampleHeight((x+p.n-1u)%p.n,y);let hr=sampleHeight((x+1u)%p.n,y);',
' let hd=sampleHeight(x,(y+p.n-1u)%p.n);let hu=sampleHeight(x,(y+1u)%p.n);',
' let normal=normalize(vec3<f32>(hl-hr,2.0*dx,hd-hu));',
' let world=vec3<f32>((f32(x)/f32(p.n)-.5)*p.length,h,(f32(y)/f32(p.n)-.5)*p.length);',
' var out:VertexOut;out.position=p.viewProjection*vec4<f32>(world,1.0);out.normal=normal;out.world=world;return out;',
'}',
'@fragment fn fs(in:VertexOut)->@location(0) vec4<f32>{',
' let n=normalize(in.normal);let light=normalize(vec3<f32>(-.38,.86,.34));let view=normalize(vec3<f32>(0.0,.62,.78));',
' let diffuse=max(dot(n,light),0.0);let fresnel=pow(1.0-max(dot(n,view),0.0),5.0);',
' let crest=smoothstep(.25,1.0,in.world.y);',
' let deep=vec3<f32>(.008,.075,.13);let mid=vec3<f32>(.018,.25,.34);let bright=vec3<f32>(.20,.52,.57);',
' var color=mix(deep,mid,.32+diffuse*.48+fresnel*.32);color=mix(color,bright,crest*.55);',
' let foam=smoothstep(.95,1.55,in.world.y)*.22;color=mix(color,vec3<f32>(.72,.88,.88),foam);',
' return vec4<f32>(color,1.0);',
'}'
].join('\n');
function makeIndices(n){const out=new Uint32Array(n*n*6);let p=0;for(let y=0;y<n;y++)for(let x=0;x<n;x++){const a=y*(n+1)+x,b=a+1,c=a+n+1,d=c+1;out[p++]=a;out[p++]=c;out[p++]=b;out[p++]=b;out[p++]=c;out[p++]=d;}return out;}
function updateUniforms(heightScale=1){
 camera.aspect=canvas.width/Math.max(1,canvas.height);camera.updateProjectionMatrix();camera.updateMatrixWorld();viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).premultiply(clipSpaceFix);
 const data=new ArrayBuffer(80);new Float32Array(data,0,16).set(viewProjection.elements);const u32=new Uint32Array(data),f32=new Float32Array(data);u32[16]=grid;f32[17]=256;f32[18]=heightScale;device.queue.writeBuffer(uniformBuffer,0,data);
}
function resize(){
 const dpr=Math.min(1.5,window.devicePixelRatio||1),w=Math.max(1,Math.floor(canvas.clientWidth*dpr)),h=Math.max(1,Math.floor(canvas.clientHeight*dpr));
 if(canvas.width===w&&canvas.height===h&&depthTexture)return;
 canvas.width=w;canvas.height=h;context.configure({device,format,alphaMode:'opaque'});
 depthTexture?.destroy();depthTexture=device.createTexture({size:[w,h],format:'depth24plus',usage:GPUTextureUsage.RENDER_ATTACHMENT});depthView=depthTexture.createView();if(uniformBuffer)updateUniforms();
}
function render(){
 if(disposed||!pipeline||!ocean)return;
 resize();
 const encoder=device.createCommandEncoder({label:'GFC spectral ocean render'}),view=context.getCurrentTexture().createView();
 const pass=encoder.beginRenderPass({colorAttachments:[{view,clearValue:{r:.008,g:.045,b:.075,a:1},loadOp:'clear',storeOp:'store'}],depthStencilAttachment:{view:depthView,depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'}});
 pass.setPipeline(pipeline);pass.setBindGroup(0,bindGroup);pass.setIndexBuffer(indexBuffer,'uint32');pass.drawIndexed(grid*grid*6);pass.end();device.queue.submit([encoder.finish()]);qa.frames++;qa.render={indexCount:grid*grid*6,canvas:[canvas.width,canvas.height],clipSpace:'WebGPU 0..1'};
}
async function rebuild(){
 if(!device)return;
 const n=Number(gridSelect.value),wind=Number(windInput.value),chop=Number(chopInput.value);
 status.textContent='Building '+n+'² JONSWAP spectrum…';qa.ready=false;
 ocean?.dispose();ocean=null;grid=n;
 const newOcean=await createWebGPUSpectralOcean(device,n,{length:256,windSpeed:wind,choppiness:chop,windDirection:[1,.12],fetch:50000,seed:0x20261209});
 const oldIndex=indexBuffer,indices=makeIndices(n);
 indexBuffer=device.createBuffer({size:indices.byteLength,usage:GPUBufferUsage.INDEX|GPUBufferUsage.COPY_DST});device.queue.writeBuffer(indexBuffer,0,indices);oldIndex?.destroy();
 const module=device.createShaderModule({code:renderWGSL,label:'GFC spectral ocean renderer'});
 pipeline=await device.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'vs'},fragment:{module,entryPoint:'fs',targets:[{format}]},primitive:{topology:'triangle-list',cullMode:'none'},depthStencil:{format:'depth24plus',depthWriteEnabled:true,depthCompare:'less'}});
 uniformBuffer??=device.createBuffer({size:80,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
 bindGroup=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:newOcean.heightBuffer}},{binding:1,resource:{buffer:uniformBuffer}}]});
 ocean=newOcean;await ocean.update(0);updateUniforms();
 const fields=await ocean.readback();let max=0,rms=0,imag=0;
 for(let i=0;i<fields.height.length;i+=2){const h=fields.height[i];max=Math.max(max,Math.abs(h));rms+=h*h;imag=Math.max(imag,Math.abs(fields.height[i+1]));}
 rms=Math.sqrt(rms/(n*n));
 const diag=ocean.diagnostics();
 Object.assign(qa,{ready:true,grid:n,diagnostics:diag,field:{heightMax:max,heightRms:rms,heightImaginaryMax:imag}});
 status.textContent=qa.adapter.vendor+' '+qa.adapter.architecture+' · '+n+'² GPU-resident fields · ready';
 metrics.textContent='JONSWAP '+n+'²\nwind '+wind+' m/s · choppiness '+chop.toFixed(2)+'\nheight RMS '+rms.toFixed(3)+' m\nheight max '+max.toFixed(3)+' m\nimaginary residue '+imag.toExponential(2);
 render();
}
async function frame(now){
 if(disposed)return;
 if(ocean&&!updating&&now-lastUpdate>45){updating=true;lastUpdate=now;try{await ocean.update(now*.001);updateUniforms();}catch(e){qa.errors.push(String(e));status.textContent=String(e);}finally{updating=false;}}
 if(!paused)render();requestAnimationFrame(frame);
}
async function start(){
 try{
 if(!navigator.gpu)throw new Error('WebGPU unavailable in this browser');
 const adapter=await navigator.gpu.requestAdapter({powerPreference:'high-performance'});if(!adapter)throw new Error('No hardware WebGPU adapter');
 const info=adapter.info;qa.adapter={vendor:info.vendor,architecture:info.architecture,device:info.device,description:info.description};
 if(!qa.adapter.vendor.toLowerCase().includes('nvidia'))throw new Error('Refusing non-NVIDIA software adapter: '+JSON.stringify(qa.adapter));
 device=await adapter.requestDevice();context=canvas.getContext('webgpu');if(!context)throw new Error('Canvas WebGPU context unavailable');format=navigator.gpu.getPreferredCanvasFormat();resize();
 window.__pauseSpectralAnimation=()=>{paused=true;};
 window.__runSpectralBenchmarks=async()=>{
  paused=true;const results=[];
  for(const n of [128,256,512,1024]){
   const createStart=performance.now();
   const sim=await createWebGPUSpectralOcean(device,n,{length:256,windSpeed:Number(windInput.value),choppiness:Number(chopInput.value),windDirection:[1,.12],fetch:50000,seed:0x20261209});
   const createMs=performance.now()-createStart,t0=performance.now();await sim.update(1.25);const updateMs=performance.now()-t0;
   const fields=await sim.readback();let max=0,rms=0,imag=0;
   for(let i=0;i<fields.height.length;i+=2){const h=fields.height[i];max=Math.max(max,Math.abs(h));rms+=h*h;imag=Math.max(imag,Math.abs(fields.height[i+1]));}
   rms=Math.sqrt(rms/(n*n));
   results.push({size:n,createMs,threeFieldUpdateMs:updateMs,heightRms:rms,heightMax:max,heightImaginaryMax:imag,diagnostics:sim.diagnostics()});
   sim.dispose();
  }
  qa.spectralBenchmarks=results;return results;
 };
 await rebuild();qa.ready=true;requestAnimationFrame(frame);
 }catch(e){qa.ready=true;qa.errors.push(String(e));status.textContent=String(e);metrics.textContent=JSON.stringify(qa,null,2);}
}
windInput.addEventListener('input',()=>{windValue.textContent=windInput.value+' m/s';});
document.getElementById('restart').addEventListener('click',()=>rebuild().catch(e=>qa.errors.push(String(e))));
gridSelect.addEventListener('change',()=>rebuild().catch(e=>qa.errors.push(String(e))));
window.addEventListener('resize',resize);
window.addEventListener('beforeunload',()=>{disposed=true;ocean?.dispose();depthTexture?.destroy();indexBuffer?.destroy();uniformBuffer?.destroy();device?.destroy();});
start();

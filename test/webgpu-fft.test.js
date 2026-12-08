import test from 'node:test';
import assert from 'node:assert/strict';
import { fft2DReference, WEBGPU_FFT_WGSL, createWebGPUFFT } from '../src/webgpu-fft.js';

test('2D forward FFT maps an origin impulse to a constant spectrum',()=>{
  const n=16,input=new Float32Array(n*n*2);input[0]=1;
  const out=fft2DReference(input,n);
  for(let i=0;i<n*n;i++){assert.ok(Math.abs(out[i*2]-1)<1e-5);assert.ok(Math.abs(out[i*2+1])<1e-5);}
});

test('2D inverse FFT round-trips deterministic complex input',()=>{
  const n=16,input=new Float32Array(n*n*2);
  for(let i=0;i<n*n;i++){input[i*2]=Math.sin(i*.31);input[i*2+1]=Math.cos(i*.17)*.3;}
  const spectrum=fft2DReference(input,n);
  const restored=fft2DReference(spectrum,n,{inverse:true});
  let max=0;for(let i=0;i<input.length;i++)max=Math.max(max,Math.abs(input[i]-restored[i]));
  assert.ok(max<1e-5);
});

test('2D transform places a plane wave at the expected frequency bins',()=>{
  const n=16,k=3,input=new Float32Array(n*n*2);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)input[(y*n+x)*2]=Math.cos(2*Math.PI*k*x/n);
  const out=fft2DReference(input,n);
  const peakA=Math.hypot(out[(k)*2],out[(k)*2+1]);
  const peakB=Math.hypot(out[(n-k)*2],out[(n-k)*2+1]);
  assert.ok(Math.abs(peakA-n*n/2)<1e-3);
  assert.ok(Math.abs(peakB-n*n/2)<1e-3);
});

test('FFT WGSL exposes bit reversal, butterfly and normalized inverse paths',()=>{
  assert.match(WEBGPU_FFT_WGSL,/reverseBits/);
  assert.match(WEBGPU_FFT_WGSL,/p.mode==1u/);
  assert.match(WEBGPU_FFT_WGSL,/1.0\/f32\(total\)/);
});

test('invalid grid sizes, buffers and devices are rejected',async()=>{
  assert.throws(()=>fft2DReference(new Float32Array(10),4));
  assert.throws(()=>fft2DReference(new Float32Array(10),8));
  await assert.rejects(createWebGPUFFT(null,16));
});

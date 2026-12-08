import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createJonswapSpectrum, jonswapFrequencyDensity, evolveJonswapSpectrum,
  computeSpectralSpatialFields, computeSpectralHeightField, WEBGPU_SPECTRAL_EVOLUTION_WGSL,
} from '../src/spectral-ocean.js';

test('JONSWAP frequency density is finite, positive and peaks near peak frequency',()=>{
  const options={windSpeed:10,fetch:50000};
  const peak=22*Math.cbrt(9.81**2/(options.windSpeed*options.fetch));
  const atPeak=jonswapFrequencyDensity(peak,options);
  assert.ok(atPeak>0&&Number.isFinite(atPeak));
  assert.ok(atPeak>jonswapFrequencyDensity(peak*.45,options));
  assert.ok(atPeak>jonswapFrequencyDensity(peak*2,options));
  assert.equal(jonswapFrequencyDensity(0,options),0);
});
test('H0 spectrum is deterministic, finite and non-zero',()=>{
  const a=createJonswapSpectrum(64,{seed:1234}),b=createJonswapSpectrum(64,{seed:1234});
  assert.deepEqual(a,b);assert.ok(a.some(v=>v!==0));assert.ok(a.every(Number.isFinite));
});
test('wind direction rotates the directional spectrum',()=>{
  const east=createJonswapSpectrum(64,{seed:77,windDirection:[1,0]});
  const north=createJonswapSpectrum(64,{seed:77,windDirection:[0,1]});
  assert.notDeepEqual(east,north);
});
test('evolved spectrum is Hermitian and changes with time',()=>{
  const n=32,h0=createJonswapSpectrum(n,{seed:99});
  const a=evolveJonswapSpectrum(h0,n,0),b=evolveJonswapSpectrum(h0,n,2.5);
  assert.notDeepEqual(a.height,b.height);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=(y*n+x)*2,j=(((n-y)%n)*n+(n-x)%n)*2;
    assert.ok(Math.abs(a.height[i]-a.height[j])<2e-5);
    assert.ok(Math.abs(a.height[i+1]+a.height[j+1])<2e-5);
  }
});
test('inverse FFT produces real, finite height and displacement fields',()=>{
  const n=32,f=computeSpectralSpatialFields(createJonswapSpectrum(n,{seed:321}),n,4);
  for(const field of [f.height,f.displacementX,f.displacementZ]){
    assert.ok(field.every(Number.isFinite));let imag=0,real=0;
    for(let i=0;i<field.length;i+=2){real=Math.max(real,Math.abs(field[i]));imag=Math.max(imag,Math.abs(field[i+1]));}
    assert.ok(imag<1e-5);assert.ok(real>1e-6);
  }
});
test('height-only CPU IFFT exactly matches the full spatial height field',()=>{
  const n=64,h0=createJonswapSpectrum(n,{seed:20261209,windSpeed:10,windDirection:[1,.12]});
  const full=computeSpectralSpatialFields(h0,n,3.75,{length:256,windSpeed:10,windDirection:[1,.12]});
  const heightOnly=computeSpectralHeightField(h0,n,3.75,{length:256,windSpeed:10,windDirection:[1,.12]});
  assert.equal(heightOnly.length,full.height.length);
  let maxError=0;
  for(let i=0;i<heightOnly.length;i++)maxError=Math.max(maxError,Math.abs(heightOnly[i]-full.height[i]));
  assert.ok(maxError<1e-6,'height-only IFFT must match the full height field');
});
test('spectrum and evolution reject invalid inputs',()=>{
  assert.throws(()=>createJonswapSpectrum(12));
  assert.throws(()=>createJonswapSpectrum(16,{windSpeed:0}));
  assert.throws(()=>createJonswapSpectrum(16,{windDirection:[0,0]}));
  assert.throws(()=>evolveJonswapSpectrum(new Float32Array(10),8,0));
  assert.throws(()=>evolveJonswapSpectrum(createJonswapSpectrum(8),8,NaN));
});
test('WGSL computes height and horizontal displacement fields',()=>{
  assert.match(WEBGPU_SPECTRAL_EVOLUTION_WGSL,/heightFreq/);
  assert.match(WEBGPU_SPECTRAL_EVOLUTION_WGSL,/displacementXFreq/);
  assert.match(WEBGPU_SPECTRAL_EVOLUTION_WGSL,/displacementZFreq/);
  assert.match(WEBGPU_SPECTRAL_EVOLUTION_WGSL,/sqrt\(p.gravity\*k\)/);
});

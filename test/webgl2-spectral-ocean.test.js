import test from 'node:test';
import assert from 'node:assert/strict';
import { samplePeriodicSpectralField } from '../src/webgl2-spectral-ocean.js';

test('periodic spectral sampler interpolates and wraps both axes',()=>{
  const n=4,data=new Float32Array(n*n*2);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)data[(y*n+x)*2]=x+10*y;
  assert.equal(samplePeriodicSpectralField(data,n,0,0,4),0);
  assert.equal(samplePeriodicSpectralField(data,n,4,0,4),0);
  assert.equal(samplePeriodicSpectralField(data,n,0,4,4),0);
  assert.equal(samplePeriodicSpectralField(data,n,1,1,4),11);
  assert.equal(samplePeriodicSpectralField(data,n,3.5,3.5,4),16.5);
});

test('periodic spectral sampler rejects invalid arrays and coordinates',()=>{
  assert.throws(()=>samplePeriodicSpectralField(new Float32Array(4),4,0,0,1));
  assert.throws(()=>samplePeriodicSpectralField(new Float32Array(32),4,0,0,0));
  assert.throws(()=>samplePeriodicSpectralField(new Float32Array(32),4,NaN,0,1));
});

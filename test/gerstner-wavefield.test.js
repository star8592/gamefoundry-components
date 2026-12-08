import test from 'node:test';import assert from 'node:assert/strict';
import {createGerstnerWaveField,GERSTNER_VERTEX_CHUNK} from '../src/gerstner-wavefield.js';
test('seeded spectral wave field is deterministic and matches significant height energy',()=>{
 const a=createGerstnerWaveField({seed:77,waveCount:20,significantWaveHeight:2.1});
 const b=createGerstnerWaveField({seed:77,waveCount:20,significantWaveHeight:2.1});
 assert.deepEqual(a.waves(),b.waves());
 assert.ok(Math.abs(a.diagnostics().estimatedHs-2.1)<1e-10);
 assert.equal(a.uniforms.uWaveA.value.length,24);
 assert.match(a.shaderChunk,/gfcSampleWaves/);
});
test('CPU sample returns normalized upward analytic normal and resets reusable targets',()=>{
 const f=createGerstnerWaveField({seed:7,waveCount:12});
 const target={displacementX:900,displacementZ:-900};
 const a=f.sample(12,-8,2,target),first=[a.height,a.displacementX,a.displacementZ,a.normalX,a.normalY,a.normalZ,a.jacobian];
 const b=f.sample(12,-8,2,target),second=[b.height,b.displacementX,b.displacementZ,b.normalX,b.normalY,b.normalZ,b.jacobian];
 assert.deepEqual(second,first);
 assert.ok(b.normalY>0);
 assert.ok(Math.abs(Math.hypot(b.normalX,b.normalY,b.normalZ)-1)<1e-6);
 assert.ok(Number.isFinite(b.breaking));
});
test('sea-state changes keep CPU and GPU wave arrays synchronized',()=>{
 const f=createGerstnerWaveField({seed:11});
 const before=f.sample(0,0,0).height;
 f.setSeaState({significantWaveHeight:2.5,windDirection:{x:0,z:1},choppiness:.9});
 const after=f.sample(0,0,0).height;
 assert.notEqual(before,after);
 assert.ok(Math.abs(f.diagnostics().estimatedHs-2.5)<1e-10);
 assert.ok(Math.abs(f.diagnostics().windDirection.x)<1e-10);
 assert.ok(Math.abs(f.diagnostics().windDirection.z-1)<1e-10);
 assert.equal(f.uniforms.uWaveA.value[0].x,f.waves()[0].dirX);
});
test('invalid spectra are rejected',()=>{
 assert.throws(()=>createGerstnerWaveField({waveCount:25}));
 assert.throws(()=>createGerstnerWaveField({windDirection:{x:0,z:0}}));
 assert.throws(()=>createGerstnerWaveField({significantWaveHeight:0}));
});

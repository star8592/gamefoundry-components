import test from 'node:test';import assert from 'node:assert/strict';
import {components,findComponents,validateSelection} from '../src/registry.js';
test('component IDs are unique',()=>assert.equal(new Set(components.map(x=>x.id)).size,components.length));
test('backend and capability filtering',()=>{assert.equal(findComponents('terrain',{backend:'webgl2'}).length,2);assert.equal(findComponents('water',{backend:'webgpu'}).length,0)});
test('variants can be independently composed',()=>assert.deepEqual(validateSelection({terrain:'off',water:'volumetric',clouds:'legacy',sky:'sunset',seed:42}),{terrain:'off',water:'volumetric',clouds:'legacy',sky:'sunset',seed:42}));
test('unsupported variants are not silently accepted',()=>{assert.throws(()=>validateSelection({water:'fft'}));assert.throws(()=>validateSelection({seed:-1}))});

test('low-level water dynamics modules are discoverable without becoming environment presets',()=>{assert.deepEqual(findComponents('water-field').map(c=>c.id),['water.gerstner-spectrum','water.world-wake-field','water.shore-breaker']);assert.deepEqual(findComponents('boat-physics').map(c=>c.id),['physics.hydrostatic-buoyancy-rig']);assert.deepEqual(findComponents('underwater').map(c=>c.id),['water.underwater-optics']);assert.deepEqual(findComponents('water-fft').map(c=>c.id),['water.fft-radix2-webgpu']);assert.deepEqual(findComponents('spectral-ocean').map(c=>c.id),['water.spectral-jonswap-webgpu']);assert.equal(validateSelection({water:'volumetric'}).water,'volumetric')});

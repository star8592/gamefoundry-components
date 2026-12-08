import test from 'node:test';
import assert from 'node:assert/strict';
import {
  solveShoreWaveNumber, shoreGroupVelocity, evaluateShoreBreaker,
  SHORE_BREAKER_GLSL, createShoreBreakerUniforms,
} from '../src/shore-breaker.js';

test('dispersion solver converges to deep-water and shallow-water limits',()=>{
  const T=7,omega=2*Math.PI/T,kDeep=solveShoreWaveNumber(T,1000);
  assert.ok(Math.abs(kDeep-omega*omega/9.81)<1e-8);
  const kShallow=solveShoreWaveNumber(T,0.35);
  assert.ok(Math.abs(kShallow*Math.sqrt(9.81*0.35)-omega)<0.12);
  assert.ok(shoreGroupVelocity(T,1000,kDeep)>shoreGroupVelocity(T,0.35,kShallow));
});

test('shoaling raises wave height toward the coast and activates shallow-water breaking',()=>{
  const offshore=evaluateShoreBreaker({depth:30,deepWaterHeight:1.2,period:7,shoreDistance:35,time:2});
  const near=evaluateShoreBreaker({depth:0.8,deepWaterHeight:1.2,period:7,shoreDistance:3,time:2});
  assert.ok(near.shoalingCoefficient>offshore.shoalingCoefficient);
  assert.ok(near.breaking>0.9);
  assert.ok(near.foam>0);
  assert.ok(near.localWaveHeight<=0.78*0.8+1e-9);
});

test('deep water has no shoreline foam and swash responds to wave phase',()=>{
  const a=evaluateShoreBreaker({depth:40,deepWaterHeight:0.7,period:6,shoreDistance:40,time:0});
  const b=evaluateShoreBreaker({depth:40,deepWaterHeight:0.7,period:6,shoreDistance:40,time:1.5});
  assert.equal(a.foam,0);
  assert.notEqual(a.swash,b.swash);
});

test('runup increases with wave energy and beach slope',()=>{
  const mild=evaluateShoreBreaker({depth:1,deepWaterHeight:0.8,period:6,beachSlope:0.03});
  const energetic=evaluateShoreBreaker({depth:1,deepWaterHeight:1.8,period:8,beachSlope:0.12});
  assert.ok(energetic.runup>mild.runup);
  assert.ok(energetic.surfZoneWidth>mild.surfZoneWidth);
});

test('GLSL contract and uniform factory are available to host renderers',()=>{
  assert.match(SHORE_BREAKER_GLSL,/gfcEvaluateShoreBreaker/);
  const u=createShoreBreakerUniforms({deepWaterHeight:2,period:8,beachSlope:.1});
  assert.equal(u.uGfcDeepWaveHeight.value,2);
  assert.equal(u.uGfcWavePeriod.value,8);
  assert.throws(()=>createShoreBreakerUniforms({period:0}));
});

test('invalid depth and dispersion inputs are rejected',()=>{
  assert.throws(()=>solveShoreWaveNumber(0,2));
  assert.throws(()=>evaluateShoreBreaker({depth:0}));
  assert.throws(()=>evaluateShoreBreaker({depth:2,period:-1}));
});

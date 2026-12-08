import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UNDERWATER_PRESETS,
  evaluateUnderwaterAttenuation,
  evaluateUnderwaterMix,
  evaluateUnderwaterCaustic,
  UNDERWATER_GLSL,
  createUnderwaterUniforms,
} from '../src/underwater-optics.js';

test('Beer-Lambert transmittance decays monotonically and red is absorbed faster',()=>{
  const near=evaluateUnderwaterAttenuation({distance:2});
  const far=evaluateUnderwaterAttenuation({distance:20});
  assert.ok(far.transmittance.every((v,i)=>v<near.transmittance[i]));
  assert.ok(far.transmittance[0]<far.transmittance[1]);
  assert.ok(far.transmittance[1]<far.transmittance[2]);
});

test('single-scatter colour converges toward the water medium with distance',()=>{
  const a=evaluateUnderwaterAttenuation({radiance:[1,.8,.6],distance:1});
  const b=evaluateUnderwaterAttenuation({radiance:[1,.8,.6],distance:100});
  const da=a.color.reduce((s,v,i)=>s+Math.abs(v-UNDERWATER_PRESETS.clear.scattering[i]),0);
  const db=b.color.reduce((s,v,i)=>s+Math.abs(v-UNDERWATER_PRESETS.clear.scattering[i]),0);
  assert.ok(db<da);
});

test('camera crossing blends smoothly from above water to submerged',()=>{
  assert.equal(evaluateUnderwaterMix(2,0),0);
  assert.equal(evaluateUnderwaterMix(-2,0),1);
  assert.ok(evaluateUnderwaterMix(0,0)>0.45&&evaluateUnderwaterMix(0,0)<0.55);
});

test('caustic reference is deterministic, bounded and animated',()=>{
  const a=evaluateUnderwaterCaustic(3,7,1.2),b=evaluateUnderwaterCaustic(3,7,1.2),c=evaluateUnderwaterCaustic(3,7,2.4);
  assert.equal(a,b);
  assert.ok(a>=0&&a<=1&&c>=0&&c<=1);
  assert.notEqual(a,c);
});

test('GLSL functions and quality presets are exported',()=>{
  assert.match(UNDERWATER_GLSL,/gfcApplyUnderwater/);
  assert.match(UNDERWATER_GLSL,/gfcUnderwaterCaustic/);
  const u=createUnderwaterUniforms({preset:'clear'});
  assert.equal(u.uGfcWaterAbsorption.value.x,UNDERWATER_PRESETS.clear.absorption[0]);
  assert.throws(()=>createUnderwaterUniforms({preset:'unknown'}));
});

test('invalid distance, RGB and transition inputs are rejected',()=>{
  assert.throws(()=>evaluateUnderwaterAttenuation({distance:-1}));
  assert.throws(()=>evaluateUnderwaterAttenuation({absorption:[1,2]}));
  assert.throws(()=>evaluateUnderwaterMix(0,0,0));
  assert.throws(()=>evaluateUnderwaterCaustic(0,0,0,-1));
});

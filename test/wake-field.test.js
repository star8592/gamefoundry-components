import test from 'node:test';
import assert from 'node:assert/strict';
import {KELVIN_HALF_ANGLE,evaluateWakeKernel,snapFieldOrigin,wakeWorldToUv} from '../src/wake-field.js';
const boat={x:0,z:0,heading:0,trailLength:100,beam:4};
test('Kelvin-inspired wake opens behind the boat at the deep-water half-angle',()=>{
 const aft=30,side=Math.tan(KELVIN_HALF_ANGLE)*aft;
 const a=evaluateWakeKernel(-aft,side,boat),b=evaluateWakeKernel(-aft,-side,boat),center=evaluateWakeKernel(-aft,0,boat),between=evaluateWakeKernel(-aft,side*.5,boat),near=evaluateWakeKernel(-2,0,boat),ahead=evaluateWakeKernel(aft,side,boat);
 assert.ok(a.arms>.7&&b.arms>.7);assert.ok(a.foamArms>0&&a.foamArms<a.arms);assert.ok(center.center>.7);assert.ok(center.arms<.01&&between.arms<.1);assert.equal(near.foamArms,0);assert.equal(ahead.envelope,0);
 assert.ok(Math.abs(side/aft-Math.tan(Math.asin(1/3)))<1e-12);
});
test('wake history origin snaps to texel grid without accumulating drift',()=>{
 assert.deepEqual(snapFieldOrigin(1.01,-2.02,.5),{x:1,z:-2});
 assert.deepEqual(snapFieldOrigin(1.24,-2.24,.5),{x:1,z:-2});
});
test('world-space coordinates map to stable UV and field center',()=>{
 assert.deepEqual(wakeWorldToUv(10,-20,10,-20,200),{x:.5,y:.5});
 assert.deepEqual(wakeWorldToUv(110,80,10,-20,200),{x:1,y:1});
});

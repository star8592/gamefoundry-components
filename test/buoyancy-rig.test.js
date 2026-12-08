import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuoyancyRig, createHullProbeLayout } from '../src/buoyancy-rig.js';

const flat = () => 0;

test('symmetric probe layout covers both sides and distributes exact waterplane area', () => {
  const probes = createHullProbeLayout({ length: 14, beam: 5, stations: 4, waterplaneArea: 32, keelY: -0.4 });
  assert.equal(probes.length, 8);
  assert.ok(probes.some(p => p.x < 0) && probes.some(p => p.x > 0));
  assert.ok(Math.abs(probes.reduce((s,p)=>s+p.area,0)-32)<1e-10);
});

test('balanced hull is hydrostatically stable on flat water', () => {
  const rig = createBuoyancyRig();
  for (let i=0;i<600;i++) rig.step({dt:1/60,time:i/60,sampleWave:flat});
  assert.ok(Math.abs(rig.state.heave)<1e-6);
  assert.ok(Math.abs(rig.state.pitch)<1e-6);
  assert.ok(Math.abs(rig.state.roll)<1e-6);
  assert.ok(Math.abs(rig.state.buoyancyForce-rig.state.weightForce)<1e-4);
  assert.equal(rig.state.sampleCount,8);
});

test('added cargo increases draft and an off-centre load creates a restoring moment', () => {
  const rig = createBuoyancyRig();
  rig.setLoad(1800,{x:1.1,y:0,z:-0.8});
  for(let i=0;i<900;i++)rig.step({dt:1/60,time:i/60,sampleWave:flat});
  assert.ok(rig.state.heave < -0.015);
  assert.ok(Math.abs(rig.state.roll)>0.002 || Math.abs(rig.state.pitch)>0.002);
  assert.equal(rig.diagnostics().totalMassKg,11300);
});

test('asymmetric wave heights excite roll and pitch independently', () => {
  const rig = createBuoyancyRig();
  const crossWave=(x,z)=>({height:x>0?0.8:-0.2});
  for(let i=0;i<90;i++)rig.step({dt:1/60,time:i/60,sampleWave:crossWave});
  assert.ok(Math.abs(rig.state.roll)>0.01);
  rig.reset();
  const longWave=(x,z)=>({height:z>0?0.8:-0.2});
  for(let i=0;i<90;i++)rig.step({dt:1/60,time:i/60,sampleWave:longWave});
  assert.ok(Math.abs(rig.state.pitch)>0.01);
});

test('large frame steps are bounded and reusable state is returned', () => {
  const rig=createBuoyancyRig();
  const result=rig.step({dt:2,time:2,sampleWave:flat});
  assert.equal(result,rig.state);
  assert.ok(Number.isFinite(result.heave));
  assert.equal(result.sampleCount,8);
});

test('invalid probes, loads and wave samples are rejected', () => {
  assert.throws(()=>createHullProbeLayout({stations:1}));
  assert.throws(()=>createBuoyancyRig({massKg:0}));
  const rig=createBuoyancyRig();
  assert.throws(()=>rig.setLoad(-1));
  assert.throws(()=>rig.step({sampleWave:()=>NaN}));
  rig.dispose();
  assert.throws(()=>rig.step({sampleWave:flat}));
});

test('yaw rotation preserves local pitch and roll torque axes',()=>{
  const rig=createBuoyancyRig();
  const beamSea=(x,z)=>({height:z<0?0.75:-0.2});
  for(let i=0;i<90;i++)rig.step({dt:1/60,time:i/60,yaw:Math.PI/2,sampleWave:beamSea});
  assert.ok(Math.abs(rig.state.roll)>0.01);
  assert.ok(Math.abs(rig.state.roll)>Math.abs(rig.state.pitch)*1.2);
  rig.reset();
  rig.setLoad(600,{x:1.0,y:0,z:0});
  for(let i=0;i<300;i++)rig.step({dt:1/60,time:i/60,yaw:Math.PI/2,sampleWave:flat});
  assert.ok(Math.abs(rig.state.roll)>Math.abs(rig.state.pitch)*1.2);
});

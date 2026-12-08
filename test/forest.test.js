import test from 'node:test';
import assert from 'node:assert/strict';
import {createForest} from '../src/forest.js';
test('forest shares meshes and assigns each tree exactly one LOD',()=>{
 const f=createForest({placements:Array.from({length:100},(_,i)=>({x:i*2,z:0,height:10})),seeds:[1,2]});
 f.update({x:0,y:0,z:0});
 const a=f.diagnostics();assert.equal(a.counts.reduce((x,y)=>x+y),100);assert.ok(a.batches<=12);
 assert.equal(f.object.children.length,12);
 f.update({x:1000,y:0,z:0});assert.deepEqual(f.diagnostics().counts,[0,0,100]);assert.equal(f.diagnostics().batches,4);
 f.dispose();f.dispose();
});

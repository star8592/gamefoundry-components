import test from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry} from 'three';
import {createPainterly} from '../src/painterly.js';
test('painterly mesh owns cloned geometry and disposes once',()=>{
 const g=new BoxGeometry(),p=createPainterly({size:64,seed:7});
 const m=p.mesh(g,{brushwork:true});
 assert.notEqual(m.geometry,g);
 assert.ok(p.diagnostics().strokes>0);
 assert.equal(p.diagnostics().meshes,1);
 p.setStyle('impasto');p.setStyle('soft');
 assert.throws(()=>p.setStyle('invalid'));
 let disposed=0;m.geometry.addEventListener('dispose',()=>disposed++);
 p.dispose();p.dispose();assert.equal(disposed,1);g.dispose();
});
test('invalid painterly configuration is rejected',()=>assert.throws(()=>createPainterly({size:0})));

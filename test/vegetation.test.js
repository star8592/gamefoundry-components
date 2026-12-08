import test from 'node:test';
import assert from 'node:assert/strict';
import {createProceduralTree} from '../src/vegetation.js';
test('seeded oak geometry with progressively cheaper LODs',()=>{
 const a=createProceduralTree(),b=createProceduralTree();
 assert.deepEqual(a.triangles,b.triangles);
 assert.ok(a.triangles[0]>a.triangles[1]&&a.triangles[1]>a.triangles[2]&&a.triangles[2]>0);
 console.log('Oak LOD triangles:',a.triangles);
 a.dispose();a.dispose();b.dispose();
});
test('bad distances and unsupported species fail explicitly',()=>{
 assert.throws(()=>createProceduralTree({distances:[0,90,35]}));
 assert.throws(()=>createProceduralTree({preset:'unknown'}));
});
test('tree has requested world-space height',async()=>{
 const {Box3,Vector3}=await import('three');
 const t=createProceduralTree({height:12});
 const b=new Box3().setFromObject(t.object);
 assert.ok(Math.abs(b.getSize(new Vector3()).y-12)<0.001);
 assert.ok(Math.abs(b.min.y)<0.001);
 t.dispose();
});

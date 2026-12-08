import test from 'node:test';import assert from 'node:assert/strict';import {Texture} from 'three';
import {viewIndex,createImpostorForest} from '../src/forest-impostor.js';
test('eight directions wrap and resolve consistently',()=>{assert.equal(viewIndex(0),0);assert.equal(viewIndex(-Math.PI/2),6);assert.equal(viewIndex(2*Math.PI),0)});
test('1000 trees are assigned exactly one billboard each',()=>{const textures=Array.from({length:8},()=>new Texture());const f=createImpostorForest({atlas:{textures,span:1.1,centerY:.5},placements:Array.from({length:1000},(_,i)=>({x:i%50,z:Math.floor(i/50)}))});f.update({x:25,z:100});assert.equal(f.diagnostics().triangles,2000);assert.ok(f.diagnostics().drawCalls<=8);f.dispose();f.dispose();textures.forEach(t=>t.dispose())});

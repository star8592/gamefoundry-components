import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createProceduralTree,loadOakTextures} from './vegetation.js';
const renderer=new THREE.WebGLRenderer({canvas:document.querySelector('canvas'),antialias:true});
renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(1);
const scene=new THREE.Scene();scene.background=new THREE.Color('#aecada');scene.fog=new THREE.Fog('#aecada',80,200);
const camera=new THREE.PerspectiveCamera(48,innerWidth/innerHeight,.1,300);camera.position.set(18,8,20);
const orbit=new OrbitControls(camera,renderer.domElement);orbit.target.set(0,5,0);orbit.update();
scene.add(new THREE.HemisphereLight(0xe4f1ff,0x635638,1.3));
const light=new THREE.DirectionalLight(0xffe8c5,2.1);light.position.set(-20,30,12);scene.add(light);
const ground=new THREE.Mesh(new THREE.PlaneGeometry(250,250),new THREE.MeshStandardMaterial({color:0x536b37,roughness:1}));ground.rotation.x=-Math.PI/2;scene.add(ground);
const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
const textures=await loadOakTextures(),trees=[];
for(let i=0;i<13;i++){const t=createProceduralTree({seed:42+i,...textures,height:10+(i%4),distances:[0,28,65]});t.object.position.set(i===0?0:Math.cos(i*2.4)*(12+i*2),t.object.position.y,i===0?0:Math.sin(i*2.4)*(12+i*2));scene.add(t.object);trees.push(t);}
const stats={ready:true,gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown',lod:trees[0].triangles,frames:0};window.__vegetationQA=stats;
document.querySelector('#near').onclick=()=>{camera.position.set(18,8,20);orbit.update()};
document.querySelector('#far').onclick=()=>{camera.position.set(65,18,65);orbit.update()};
renderer.setAnimationLoop(t=>{trees.forEach(o=>o.update(t/1000));renderer.render(scene,camera);stats.frames++;stats.calls=renderer.info.render.calls;stats.triangles=renderer.info.render.triangles;document.querySelector('#info').textContent='13 trees · '+stats.triangles+' triangles · '+stats.calls+' calls';});
addEventListener('pagehide',()=>{renderer.setAnimationLoop(null);trees.forEach(t=>t.dispose());textures.dispose();ground.geometry.dispose();ground.material.dispose();orbit.dispose();renderer.dispose()},{once:true});

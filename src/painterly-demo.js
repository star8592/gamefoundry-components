import * as T from 'three';
import {createPainterly} from './painterly.js';
const r=new T.WebGLRenderer({canvas:document.querySelector('canvas'),antialias:true});r.setSize(innerWidth,innerHeight);r.setPixelRatio(1);r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.1;
const scene=new T.Scene();scene.background=new T.Color('#a5c7d9');scene.fog=new T.Fog('#a5c7d9',35,90);
const camera=new T.PerspectiveCamera(46,innerWidth/innerHeight,.1,150);camera.position.set(14,8,20);camera.lookAt(0,1.4,0);
scene.add(new T.HemisphereLight(0xe4f0ff,0x8f7450,1.6));const sun=new T.DirectionalLight(0xffe7c0,3);sun.position.set(-8,12,6);scene.add(sun);
const paint=createPainterly({size:256});paint.resize(innerWidth,innerHeight);paint.setLightDirection(sun.position);
const add=(g,c,x,y,z,scale=[1,1,1],brushwork=true)=>{const m=paint.mesh(g,{color:c,brushwork});g.dispose();m.position.set(x,y,z);m.scale.set(...scale);scene.add(m);return m;};
add(new T.BoxGeometry(42,.3,30),0x9caa63,0,-.2,0,[1,1,1],false);
add(new T.BoxGeometry(4,3,3),0xf0d4a4,0,1.5,0);const roof=add(new T.ConeGeometry(3.15,1.4,4),0xb75337,0,3.6,0);roof.rotation.y=Math.PI/4;
add(new T.BoxGeometry(.65,1.45,.05),0x584234,.5,.73,1.53,[1,1,1],false);
for(const x of [-5,5,7,-8]){add(new T.CylinderGeometry(.11,.2,3,8),0x795637,x,1.5,-2);add(new T.IcosahedronGeometry(1.4,2),0x487c51,x,3,-2,[.72,1.6,.72]);}
for(let i=0;i<6;i++)add(new T.IcosahedronGeometry(2,1),0x8fa17d,(i-3)*6,0,-13,[1.7,1.7,1.5],false);
paint.setBrushwork(true);
for(const name of ['impasto','gouache','soft'])document.getElementById(name).onclick=()=>paint.setStyle(name);
window.__paintQA={frames:0,...paint.diagnostics()};r.setAnimationLoop(()=>{r.render(scene,camera);Object.assign(window.__paintQA,{frames:window.__paintQA.frames+1,calls:r.info.render.calls,triangles:r.info.render.triangles});document.getElementById('info').textContent=window.__paintQA.strokes+' strokes · '+r.info.render.calls+' calls'});
addEventListener('pagehide',()=>{r.setAnimationLoop(null);paint.dispose();r.dispose()},{once:true});

import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createEnvironment} from './index.js';
const $=id=>document.getElementById(id);
const renderer=new THREE.WebGLRenderer({canvas:document.querySelector('canvas'),antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
const scene=new THREE.Scene();scene.background=new THREE.Color(0x8bb5cb);
const camera=new THREE.PerspectiveCamera(52,1,1,60000);camera.position.set(690,410,860);
const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,125,0);controls.update();
function resize(){renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()}
resize();addEventListener('resize',resize);
let env,busy=false,last=performance.now(),n=0,elapsed=0;
const gl=renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
window.__gfc={ready:false,gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown'};
async function apply(){
 if(busy)return;busy=true;$('apply').disabled=true;$('status').textContent='Preparing selected components…';window.__gfc.ready=false;delete window.__gfc.error;delete window.__gfc.errorDiagnostics;delete window.__gfc.fps;n=elapsed=0;
 const options=Object.fromEntries(['terrain','water','clouds','sky','seed'].map(k=>[k,k==='seed'?Number($(k).value):$(k).value]));
 try{env?.dispose();env=null;env=await createEnvironment({renderer,scene,camera,options});window.__gfc.ready=true;window.__gfc.spec=env.spec;$('status').textContent='Ready · '+[env.spec.terrain,env.spec.water,env.spec.clouds,env.spec.sky].join(' / ')}
 catch(e){console.error(e);$('status').textContent=e.message;window.__gfc.error=String(e);window.__gfc.errorDiagnostics=e.diagnostics||null;console.error(JSON.stringify(e.diagnostics||{}))}
 finally{busy=false;$('apply').disabled=false}
}
$('apply').onclick=apply;
renderer.setAnimationLoop(now=>{const dt=Math.max(0,(now-last)/1000);last=now;if(env&&!busy){controls.update();env.update(dt);env.render();n++;elapsed+=dt;if(elapsed>1){window.__gfc.fps=n/elapsed;$('fps').textContent=window.__gfc.fps.toFixed(1)+' FPS';window.__gfc.diagnostics=env.diagnostics();n=elapsed=0}}});
addEventListener('pagehide',()=>{renderer.setAnimationLoop(null);env?.dispose();controls.dispose();renderer.dispose()},{once:true});
apply();

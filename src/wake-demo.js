import * as THREE from 'three';
import {Sky} from 'three/addons/objects/Sky.js';
import {createWorldWakeField} from './wake-field.js';
import {createGerstnerWaveField} from './gerstner-wavefield.js';

const canvas=document.querySelector('canvas');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.35));renderer.setSize(innerWidth,innerHeight);
renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
const scene=new THREE.Scene();scene.fog=new THREE.Fog(0x9bc6d4,180,390);
const camera=new THREE.PerspectiveCamera(48,innerWidth/innerHeight,.1,900);camera.position.set(0,58,105);camera.lookAt(0,0,0);
const sky=new Sky();sky.scale.setScalar(450);scene.add(sky);
const su=sky.material.uniforms;su.turbidity.value=7;su.rayleigh.value=2.3;su.mieCoefficient.value=.005;su.mieDirectionalG.value=.82;
const sun=new THREE.Vector3().setFromSphericalCoords(1,THREE.MathUtils.degToRad(76),THREE.MathUtils.degToRad(210));su.sunPosition.value.copy(sun);
scene.add(new THREE.HemisphereLight(0xcdeeff,0x5a6657,1.55));
const sunLight=new THREE.DirectionalLight(0xffe2b8,2.6);sunLight.position.copy(sun).multiplyScalar(160);scene.add(sunLight);

const waveField=createGerstnerWaveField({seed:91827,waveCount:20,significantWaveHeight:1.25,baseWavelength:118,windDirection:{x:.8,z:.6},choppiness:.78});
const wakeField=createWorldWakeField(renderer,{size:384,worldSize:240,foamLifetime:1.7,wakeLifetime:6.5,wetLifetime:12,heightLifetime:1.4,heightRange:.5});
window.__wakeInspect=(points=[])=>wakeField.inspect(points);
const shoreResolution=256,shoreData=new Uint8Array(shoreResolution*shoreResolution*4);
for(let j=0;j<shoreResolution;j++)for(let i=0;i<shoreResolution;i++){
 const x=(i/(shoreResolution-1)-.5)*240,z=(j/(shoreResolution-1)-.5)*240,r=Math.hypot(x,z);
 const a=Math.atan2(z,x),variation=.62+.2*Math.sin(a*7.0)+.12*Math.sin(a*13.0+1.1)+.06*Math.sin(a*23.0),shore=Math.exp(-.5*((r-20.6)/1.6)**2)*Math.max(.12,variation),k=(j*shoreResolution+i)*4,v=Math.round(shore*255);
 shoreData[k]=v;shoreData[k+1]=0;shoreData[k+2]=0;shoreData[k+3]=255;
}
const shoreTexture=new THREE.DataTexture(shoreData,shoreResolution,shoreResolution,THREE.RGBAFormat,THREE.UnsignedByteType);
shoreTexture.colorSpace=THREE.NoColorSpace;shoreTexture.minFilter=shoreTexture.magFilter=THREE.LinearFilter;shoreTexture.needsUpdate=true;
wakeField.setShoreMask(shoreTexture,{x:0,z:0,size:240,strength:.78,foamRate:.9});

const waterUniforms={
 ...waveField.uniforms,
 uWake:{value:wakeField.texture},uWakeOrigin:{value:new THREE.Vector2()},uWakeSize:{value:240},uWakeHeightScale:{value:.62},
 uSunDirection:{value:sun.clone().normalize()},uSkyColor:{value:new THREE.Color(0x8fc6dc)},uFogColor:{value:new THREE.Color(0x9bc6d4)},uFogNear:{value:180},uFogFar:{value:350},uDebug:{value:0},
};
const waterVertex=/* glsl */`
${waveField.shaderChunk}
uniform sampler2D uWake;uniform vec2 uWakeOrigin;uniform float uWakeSize;uniform float uWakeHeightScale;
varying vec3 vWorldPos;varying vec3 vNormal;varying float vBreaking;
void main(){
 GfcWaveSample w=gfcSampleWaves(position.xz);
 vec3 displaced=position+w.displacement;
 vec4 world=modelMatrix*vec4(displaced,1.0);
 vec2 wakeUv=(world.xz-uWakeOrigin)/uWakeSize+0.5;
 if(all(greaterThanEqual(wakeUv,vec2(0.0)))&&all(lessThanEqual(wakeUv,vec2(1.0))))displaced.y+=(texture2D(uWake,wakeUv).g*2.0-1.0)*0.5*uWakeHeightScale;
 world=modelMatrix*vec4(displaced,1.0);
 vWorldPos=world.xyz;vNormal=normalize(cross(w.tangentZ,w.tangentX));vBreaking=w.breaking;
 gl_Position=projectionMatrix*viewMatrix*world;
}`;
const waterFragment=/* glsl */`
precision highp float;
uniform sampler2D uWake;uniform vec2 uWakeOrigin;uniform float uWakeSize;
uniform vec3 uSunDirection;uniform vec3 uSkyColor;uniform vec3 uFogColor;uniform float uFogNear;uniform float uFogFar;uniform float uTime;uniform float uDebug;
varying vec3 vWorldPos;varying vec3 vNormal;varying float vBreaking;
float hash(vec2 p){p=fract(p*vec2(127.1,311.7));p+=dot(p,p+34.5);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.0),f.x),f.y);}
void main(){
 vec3 N=normalize(vNormal);vec3 V=normalize(cameraPosition-vWorldPos);vec3 L=normalize(uSunDirection);
 float fres=pow(1.0-max(dot(N,V),0.0),5.0);
 vec2 uv=(vWorldPos.xz-uWakeOrigin)/uWakeSize+0.5;
 vec4 field=vec4(0.0,0.5,0.0,0.0);
 if(all(greaterThanEqual(uv,vec2(0.0)))&&all(lessThanEqual(uv,vec2(1.0))))field=texture2D(uWake,uv);
 float detail=noise(vWorldPos.xz*.19+vec2(uTime*.025,-uTime*.018));
 float crest=smoothstep(.08,.72,vBreaking)*.12;
 float wet=field.a;
 float wakeHeight=(field.g*2.0-1.0)*.5;
 float wakeCrest=smoothstep(.035,.14,abs(wakeHeight))*.12;
 float foamNoise=mix(.68,1.22,noise(vWorldPos.xz*.42+uTime*.05));
 float foam=clamp((field.r*1.55+field.b*.55+crest+wakeCrest)*foamNoise,0.0,1.0);
 if(uDebug>0.5){gl_FragColor=vec4(field.r,field.b,field.a,1.0);return;}
 vec3 deep=vec3(.008,.105,.16),shallow=vec3(.025,.39,.43);
 vec3 base=mix(deep,shallow,clamp(.25+detail*.25+wakeHeight*.13,0.0,1.0));
 vec3 reflection=mix(uSkyColor,vec3(.43,.68,.76),.24+fres*.42);
 float spec=pow(max(dot(reflect(-L,N),V),0.0),mix(110.0,36.0,foam))*(.7+detail*.5);
 vec3 color=mix(base,reflection,.18+fres*.62);
 color+=vec3(1.0,.91,.76)*spec*1.35;
 color=mix(color,vec3(.88,.96,.96),smoothstep(.07,.34,foam));
 color*=1.0-wet*.12;
 float fog=smoothstep(uFogNear,uFogFar,length(cameraPosition-vWorldPos));color=mix(color,uFogColor,fog);
 gl_FragColor=vec4(color,1.0);
}`;
const waterMat=new THREE.ShaderMaterial({uniforms:waterUniforms,vertexShader:waterVertex,fragmentShader:waterFragment,side:THREE.DoubleSide});
const waterGeo=new THREE.PlaneGeometry(500,500,280,280);waterGeo.rotateX(-Math.PI/2);
const water=new THREE.Mesh(waterGeo,waterMat);water.frustumCulled=false;scene.add(water);

// Island with a shallow sand skirt and a weathered central rock.
const sand=new THREE.Mesh(new THREE.CylinderGeometry(19.5,21,1.4,96),new THREE.MeshStandardMaterial({color:0xc4b18a,roughness:1}));
sand.position.y=-.25;scene.add(sand);
const rock=new THREE.Mesh(new THREE.ConeGeometry(12.2,15,9,5),new THREE.MeshStandardMaterial({color:0x746d5a,roughness:.96,flatShading:true}));
rock.position.y=7;rock.rotation.y=.18;scene.add(rock);
const ledge=new THREE.Mesh(new THREE.DodecahedronGeometry(8.8,1),new THREE.MeshStandardMaterial({color:0x817b66,roughness:1,flatShading:true}));
ledge.position.set(3,3.2,-2);ledge.scale.set(1.25,.75,.9);scene.add(ledge);
for(let i=0;i<5;i++){
 const x=Math.cos(i*1.25)*9,z=Math.sin(i*1.25)*8;
 const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.16,.25,3.2,7),new THREE.MeshStandardMaterial({color:0x71543a}));
 trunk.position.set(x,2.0,z);scene.add(trunk);
 const crown=new THREE.Mesh(new THREE.IcosahedronGeometry(1.6,1),new THREE.MeshStandardMaterial({color:i%2?0x436f4a:0x557c4d,roughness:1}));
 crown.position.set(x,3.9,z);crown.scale.set(.8,1.35,.8);scene.add(crown);
}

// A small working fishing vessel. Bow points along local +X.
const boat=new THREE.Group();
const hullShape=new THREE.Shape();hullShape.moveTo(-3.2,-1.15);hullShape.lineTo(2.2,-1.15);hullShape.quadraticCurveTo(3.6,0,2.2,1.15);hullShape.lineTo(-3.0,1.15);hullShape.lineTo(-3.55,0);hullShape.closePath();
const hullGeo=new THREE.ExtrudeGeometry(hullShape,{depth:.78,bevelEnabled:true,bevelSegments:3,steps:1,bevelSize:.12,bevelThickness:.12});
hullGeo.rotateX(-Math.PI/2);
const hull=new THREE.Mesh(hullGeo,new THREE.MeshStandardMaterial({color:0x9b5638,roughness:.58,metalness:.04}));hull.position.y=.45;boat.add(hull);
const deck=new THREE.Mesh(new THREE.BoxGeometry(4.2,.16,1.7),new THREE.MeshStandardMaterial({color:0xc5a77c,roughness:.85}));deck.position.set(-.25,1.17,0);boat.add(deck);
const cabin=new THREE.Mesh(new THREE.BoxGeometry(1.6,1.25,1.35),new THREE.MeshStandardMaterial({color:0xe1d6bc,roughness:.8}));cabin.position.set(-1.0,1.85,0);boat.add(cabin);
const roof=new THREE.Mesh(new THREE.BoxGeometry(1.9,.16,1.6),new THREE.MeshStandardMaterial({color:0x354b4a,roughness:.8}));roof.position.set(-1.0,2.55,0);boat.add(roof);
const mast=new THREE.Mesh(new THREE.CylinderGeometry(.045,.065,3.1,8),new THREE.MeshStandardMaterial({color:0x6d5238}));mast.position.set(1.35,2.7,0);boat.add(mast);
scene.add(boat);

const buoy=new THREE.Mesh(new THREE.CylinderGeometry(.32,.48,1.8,12),new THREE.MeshStandardMaterial({color:0xe8a348,roughness:.6}));buoy.position.set(-50,.9,28);scene.add(buoy);
const buoyTop=new THREE.Mesh(new THREE.SphereGeometry(.34,12,8),new THREE.MeshStandardMaterial({color:0xf4e7c6}));buoyTop.position.set(-50,1.9,28);scene.add(buoyTop);

const states={
 calm:{significantWaveHeight:.48,choppiness:.45,windDirection:{x:.92,z:.38},windSpeed:3.2},
 coastal:{significantWaveHeight:1.25,choppiness:.78,windDirection:{x:.8,z:.6},windSpeed:8.5},
 storm:{significantWaveHeight:2.8,choppiness:1.05,windDirection:{x:.55,z:.84},windSpeed:16},
};
let currentState='coastal',wakeEnabled=true,last=0,frames=0,frameIntervals=[],fieldCenter={x:0,z:0};
window.__wakeSetCenter=(x,z)=>{if(!Number.isFinite(x)||!Number.isFinite(z))throw new RangeError('Invalid center');fieldCenter={x,z};};
const sample={};
const stats={frames:0,errors:0};
window.__wakeBoat={x:0,z:0,heading:0,speed:0};
window.__wakeQA={ready:false,frames:0};
document.querySelectorAll('[data-state]').forEach(button=>button.addEventListener('click',()=>{
 currentState=button.dataset.state;waveField.setSeaState(states[currentState]);document.querySelectorAll('[data-state]').forEach(b=>b.classList.toggle('active',b===button));
}));
document.getElementById('toggle').addEventListener('click',e=>{wakeEnabled=!wakeEnabled;e.currentTarget.textContent=wakeEnabled?'Hide wake':'Show wake';});
let debugField=false;document.getElementById('debug').addEventListener('click',e=>{debugField=!debugField;waterUniforms.uDebug.value=debugField?1:0;e.currentTarget.textContent=debugField?'Show water':'Field view';});

let previousFrame=performance.now(),time=0;
renderer.setAnimationLoop(()=>{
 const now=performance.now(),dt=Math.min((now-previousFrame)/1000,.05);previousFrame=now;time+=dt;
 const x=-58+time*7,z=50+2*Math.sin(time*.07),vx=7,vz=.14*Math.cos(time*.07),speed=Math.hypot(vx,vz),heading=Math.atan2(vz,vx);
 waveField.setTime(time);const waterSample=waveField.sample(x,z,time,sample);
 boat.position.set(x,waterSample.height+.55,z);boat.rotation.y=-heading;Object.assign(window.__wakeBoat,{x,z,heading,speed});
 boat.rotation.x=Math.atan2(-waterSample.normalZ,Math.max(.1,waterSample.normalY))*.45;
 boat.rotation.z=Math.atan2(waterSample.normalX,Math.max(.1,waterSample.normalY))*.45;
 wakeField.update({dt,time,center:fieldCenter,windDir:states[currentState].windDirection,windSpeed:states[currentState].windSpeed,enabled:wakeEnabled,emitters:[{x,z,heading,speed,trailLength:82,beam:3.0,intensity:.92,height:.14}]});
 const fieldOrigin=wakeField.center;waterUniforms.uWake.value=wakeField.texture;waterUniforms.uWakeOrigin.value.set(fieldOrigin.x,fieldOrigin.y);
 const w=states[currentState];waterUniforms.uTime.value=time;
 renderer.render(scene,camera);
 frames++;if(last){frameIntervals.push((performance.now()-last));if(frameIntervals.length>180)frameIntervals.shift()}last=performance.now();
 const sorted=[...frameIntervals].sort((a,b)=>a-b),p95=sorted.length?sorted[Math.floor((sorted.length-1)*.95)]:0;
 const f=wakeField.diagnostics();Object.assign(window.__wakeQA,{ready:true,frames:frames,state:currentState,gpu:renderer.getContext().getParameter(renderer.getContext().getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL??0x1f01),wake:f,triangles:renderer.info.render.triangles,calls:renderer.info.render.calls,frameP95:+p95.toFixed(2),wave:waveField.diagnostics()});
 document.getElementById('stats').textContent=`GPU: ${window.__wakeQA.gpu}\n${f.resolution}² field · ${f.emitters} emitter · ${f.drawCallsPerUpdate} update draw\n${window.__wakeQA.triangles.toLocaleString()} triangles · ${window.__wakeQA.calls} calls\nFrame interval p95: ${p95.toFixed(1)} ms · ${currentState}`;
});
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)},{passive:true});
addEventListener('pagehide',()=>{renderer.setAnimationLoop(null);wakeField.dispose();waveField.dispose();waterGeo.dispose();waterMat.dispose();hullGeo.dispose();shoreTexture.dispose();renderer.dispose()},{once:true});

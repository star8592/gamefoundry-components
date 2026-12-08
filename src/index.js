import * as THREE from 'three';
import {Sky} from 'three/addons/objects/Sky.js';
import {createTerrain} from 'procedural-terrains';
import {createInfiniteTerrain} from 'procedural-terrains/infinite';
import {createWater} from 'procedural-terrains/water';
import {createClouds} from 'procedural-terrains/clouds';
import {TerrainRenderPipeline} from 'procedural-terrains/render';
import {validateSelection} from './registry.js';
export {components,findComponents,validateSelection} from './registry.js';
export function createSky({scene,variant='clear'}){
 const p={clear:[2,2.2,.005,45],haze:[9,1.6,.012,28],sunset:[5,2.5,.007,7]}[variant];
 if(!p)throw new RangeError('Unknown sky');
 const sky=new Sky();sky.scale.setScalar(50000);const u=sky.material.uniforms;
 u.turbidity.value=p[0];u.rayleigh.value=p[1];u.mieCoefficient.value=p[2];
 u.sunPosition.value.setFromSphericalCoords(1,THREE.MathUtils.degToRad(90-p[3]),THREE.MathUtils.degToRad(128));
 scene.add(sky);return {object:sky,dispose(){sky.removeFromParent();sky.geometry.dispose();sky.material.dispose()}};
}
export async function createEnvironment({renderer,scene,camera,options={},terrainConfiguration={}}){
 const spec=validateSelection(options);let terrain,water,clouds,sky,pipeline,disposed=false;const standalone=[];
 function dispose(){if(disposed)return;disposed=true;pipeline?.dispose();for(const e of standalone.reverse())e.dispose();terrain?.dispose();sky?.dispose()}
 try{
  if(spec.sky!=='off')sky=createSky({scene,variant:spec.sky});
  if(spec.terrain!=='off'){
   const config={layout:{chunkCount:8,chunkSize:128},source:{kind:'noise',seed:spec.seed,octaves:7},heightScale:460,seaLevel:110,...terrainConfiguration};
   if(spec.terrain==='infinite')config.layout={chunkSize:128,viewRadius:5,cacheResolution:128,...terrainConfiguration.layout};
   terrain=await (spec.terrain==='infinite'?createInfiniteTerrain:createTerrain)({renderer,configuration:config});scene.add(terrain.object);
  }
  const host=terrain?{terrain}:{renderer,world:{mode:'finite',size:12000,heightScale:1000,seaLevel:110,sunAzimuth:128,sunElevation:46}};
  if(spec.water!=='off'){water=await createWater({...host,mode:spec.water,parameters:{waterHideAtZero:false,waterLegacyOnLowFps:false,waterAutoDowngradeInfinite:false}});if(!terrain){scene.add(water.object);standalone.push(water)}}
  if(spec.clouds!=='off'){clouds=await createClouds({...host,mode:spec.clouds,parameters:{cloudAltitude:650,cloudThickness:330,cloudCoverage:.58,cloudNoiseSeed:spec.seed},quality:{cloudRealisticSteps:24,cloudRenderScale:.5}});if(!terrain){scene.add(clouds.object);standalone.push(clouds)}}
  if(water||clouds)pipeline=new TerrainRenderPipeline({renderer,terrains:terrain?[terrain]:[],effects:standalone});
  if(terrain)await terrain.prepare(camera);else for(const e of standalone)await e.prepare(camera);
  return {spec,terrain,water,clouds,sky,update(dt){if(disposed)return;const step=Math.max(0,Math.min(.1,dt));terrain?.update(step,{camera});for(const e of standalone)e.update(step,{camera})},render(){if(disposed)return;if(pipeline)pipeline.render(scene,camera);else renderer.render(scene,camera)},diagnostics(){return {spec,terrain:terrain?.getDiagnostics(),water:water?.getDiagnostics(),clouds:clouds?.getDiagnostics()}},dispose};
 }catch(e){dispose();throw e}
}

export {createWorldWakeField,KELVIN_HALF_ANGLE,evaluateWakeKernel,snapFieldOrigin,wakeWorldToUv} from './wake-field.js';
export {createGerstnerWaveField,GERSTNER_VERTEX_CHUNK} from './gerstner-wavefield.js';
export {createBuoyancyRig,createHullProbeLayout} from './buoyancy-rig.js';
export {solveShoreWaveNumber,shoreGroupVelocity,evaluateShoreBreaker,createShoreBreakerUniforms,SHORE_BREAKER_GLSL} from './shore-breaker.js';
export {UNDERWATER_PRESETS,evaluateUnderwaterAttenuation,evaluateUnderwaterMix,evaluateUnderwaterCaustic,UNDERWATER_GLSL,createUnderwaterUniforms} from './underwater-optics.js';
export {fft2DReference,WEBGPU_FFT_WGSL,createWebGPUFFT} from './webgpu-fft.js';
export {jonswapFrequencyDensity,createJonswapSpectrum,evolveJonswapSpectrum,evolveJonswapHeightSpectrum,computeSpectralSpatialFields,computeSpectralHeightField,WEBGPU_SPECTRAL_EVOLUTION_WGSL,createWebGPUSpectralOcean} from './spectral-ocean.js';
export {createWebGL2PackedFFT,createWebGL2SpectralOcean,samplePeriodicSpectralField} from './webgl2-spectral-ocean.js';

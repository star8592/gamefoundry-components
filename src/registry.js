export const components=Object.freeze([
 {id:'terrain.finite',capability:'terrain',entry:'procedural-terrains',variants:['finite']},
 {id:'terrain.infinite',capability:'terrain',entry:'procedural-terrains/infinite',variants:['infinite']},
 {id:'water.optics',capability:'water',entry:'procedural-terrains/water',variants:['legacy','realistic','volumetric','cinematic','stylized']},
 {id:'clouds.volume',capability:'clouds',entry:'procedural-terrains/clouds',variants:['legacy','realistic']},
 {id:'sky.scattering',capability:'sky',entry:'three/addons/objects/Sky.js',variants:['clear','haze','sunset']},
 {id:'water.gerstner-spectrum',capability:'water-field',entry:'./gerstner-wavefield',variants:['calm','coastal','storm'],backend:'webgl2',implementation:'gamefoundry-components',source:'https://github.com/reed-soul/SeedOcean; https://github.com/skywalkerqqq/water-three-js'},
 {id:'water.world-wake-field',capability:'water-field',entry:'./wake-field',variants:['kelvin-wake','shoreline-foam','splash'],backend:'webgl2',implementation:'gamefoundry-components',source:'https://github.com/skywalkerqqq/water-three-js; https://github.com/2600th/web-ocean-3d; https://github.com/reed-soul/SeedOcean'},
 {id:'physics.hydrostatic-buoyancy-rig',capability:'boat-physics',entry:'./buoyancy-rig',variants:['skiff','trawler','longliner','catamaran'],backend:'cpu',implementation:'gamefoundry-components',source:'https://github.com/reed-soul/SeedOcean'},
 {id:'water.shore-breaker',capability:'water-field',entry:'./shore-breaker',variants:['shoaling','breaker','swash','runup'],backend:'webgl2',implementation:'gamefoundry-components',source:'https://github.com/2600th/web-ocean-3d; https://github.com/reed-soul/SeedOcean'},
 {id:'water.underwater-optics',capability:'underwater',entry:'./underwater-optics',variants:['beer-lambert','single-scatter','caustics','surface-transition'],backend:'webgl2',implementation:'gamefoundry-components',source:'https://github.com/2600th/web-ocean-3d; https://github.com/reed-soul/SeedOcean'},
 {id:'water.fft-radix2-webgpu',capability:'water-fft',entry:'./webgpu-fft',variants:['2d-forward','2d-inverse','radix2-ping-pong'],backend:'webgpu',implementation:'gamefoundry-components',source:'https://github.com/reed-soul/SeedOcean'},
 {id:'water.spectral-jonswap-webgpu',capability:'spectral-ocean',entry:'./spectral-ocean',variants:['jonswap','time-evolution','height','horizontal-displacement','gpu-resident'],backend:'webgpu',implementation:'gamefoundry-components',source:'https://github.com/reed-soul/SeedOcean'},
 {id:'water.spectral-jonswap-webgl2',capability:'spectral-ocean-webgl2',entry:'./webgl2-spectral-ocean',variants:['jonswap','texture-fft','height','horizontal-displacement','cpu-sampling-bridge'],backend:'webgl2',implementation:'gamefoundry-components',source:'https://github.com/reed-soul/SeedOcean'}
].map(c=>Object.freeze({...c,backend:c.backend??'webgl2',implementation:c.implementation??(c.capability==='sky'?'three@0.185.1':'procedural-terrains@2.1.0'),source:c.source??(c.capability==='sky'?'https://github.com/mrdoob/three.js':'https://github.com/ZyFou/ProceduralTerrains'),variants:Object.freeze(c.variants)})));
export function findComponents(capability,{backend}={}){return components.filter(c=>c.capability===capability&&(!backend||c.backend===backend))}
export function validateSelection(options={}){
 const spec={terrain:'finite',water:'volumetric',clouds:'legacy',sky:'clear',seed:1337,...options};
 for(const k of ['terrain','water','clouds','sky'])if(spec[k]!=='off'&&!findComponents(k).some(c=>c.variants.includes(spec[k])))throw new RangeError('Unknown '+k+' variant: '+spec[k]);
 if(!Number.isSafeInteger(spec.seed)||spec.seed<0||spec.seed>0xffffffff)throw new RangeError('Seed must be uint32');
 return Object.freeze(spec)
}

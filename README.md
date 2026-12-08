# GameFoundry Components (GFC)

A public, MIT-licensed integration layer for composable browser game technology. The goal is not another graphics engine: discover strong upstream implementations, decompose them into capabilities, expose portable interfaces, and verify them in real scenes before promoting them.

[中文说明](docs/README.zh-CN.md)

## Run the environment laboratory

```sh
npm ci
npm test
npm run dev
```

Choose finite/infinite terrain or no terrain, five water modes, two cloud implementations, three sky presets, and a seed. Mix them inside one shared renderer, scene and camera. The UI loads actual Procedural Terrains 2.1.0 and Three.js 0.185.1, not newly invented substitutes.

```js
import { createEnvironment, findComponents } from './src/index.js';
const available = findComponents('water', { backend: 'webgl2' });
const env = await createEnvironment({
  renderer, scene, camera,
  options: { terrain: 'finite', water: 'volumetric', clouds: 'legacy', sky: 'clear', seed: 1337 }
});
function frame(dt) { env.update(dt); env.render(); }
// When removing the environment:
env.dispose();
```

The host owns its renderer, scene, camera and loop. A component's runtime/backend must be compatible with the host. The initial implementation uses WebGL2 because the upstream terrain package requires it; it does not claim WebGPU parity. Water/clouds can run without a generated terrain. The library exports component metadata, a sky factory, and an environment composition function. This is an early release, not a universal scene engine.

## First integration evidence

![Combined terrain, optical water, cloud layer and sky on RTX 5070 Ti](evidence/composition.jpg)

Five browser configurations loaded on RTX 5070 Ti / ANGLE Vulkan / 960×720, with approximately 60 FPS sampled. See [actual screenshots and JSON](evidence/). The initial cinematic-water plus realistic-cloud configuration failed shader linking; the default uses the tested volumetric-water plus legacy-cloud combination. The finite terrain has visible edges and is a component laboratory, not production landscape art. Not all listed variants are visually verified.

## Continuous discovery

`npm run intake` uses the public GitHub API to enumerate pinned upstream revisions, classify actual source files by capability and extract candidate export/import signatures. Set GITHUB_TOKEN for sufficient rate limits. The daily GitHub Actions scan publishes an intake artifact; it does NOT execute arbitrary discovered repositories or auto-merge untested code. The candidate list is not quality approval.

Promote components by actual visual comparisons, independent loading, composition, rendering/performance and resource lifecycle tests. Preserve original notices for direct reuse; where direct reuse is unavailable, study public methods and implement independently. Do not publish private projects, credentials, confidential information, or copied restricted assets. Maintain separate source and test evidence per variant.

## Upstream credits

- [Procedural Terrains](https://github.com/ZyFou/ProceduralTerrains), MIT, version 2.1.0.
- [Three.js](https://github.com/mrdoob/three.js), MIT, version 0.185.1.
- Other intake sources are candidates, not bundled code.

MIT for GFC's original code; dependencies retain their own notices.

## Low-level ocean modules

The package also exports independent WebGL2 building blocks:

- gamefoundry-components/gerstner-wavefield: seeded 4–24 component Gerstner spectrum, shared CPU sampling and GLSL chunk for consistent boat buoyancy and visible waves.
- gamefoundry-components/wake-field: world-anchored ping-pong wake/foam/shore wetness texture, with a signed elevation channel for actual water-surface displacement.

These are low-level modules and are not silently substituted into createEnvironment. They remain adapted, not production-integrated. The combined lab scene has rendered without browser errors on RTX 5070 Ti and GTX 1650 4GB. See docs/RESEARCH-20261208-OCEAN.md.

- gamefoundry-components/buoyancy-rig: renderer-independent multi-point hydrostatic buoyancy with cargo mass/moments and heave/pitch/roll.
- gamefoundry-components/shore-breaker: finite-depth dispersion, shoaling, depth-limited breaking, Stockdon-style runup and a GLSL shoreline fragment chunk.

See docs/RESEARCH-20261208-BUOYANCY-SURF.md; both adapters remain unintegrated until GPU and gameplay validation.

- gamefoundry-components/underwater-optics: RGB Beer-Lambert attenuation, single-scatter approximation, animated world-space caustics and a smooth surface-crossing mix. This is a low-cost shader building block, not a complete volumetric underwater postprocess.

- gamefoundry-components/webgpu-fft: renderer-independent 2D radix-2 DIT complex FFT compute kernel for WebGPU. It passed real NVIDIA Turing WebGPU compute on GTX 1650 at 128²–1024² with a maximum inverse round-trip error of 1.79e-6. It is not yet a full spectral-ocean backend; keep Gerstner as the WebGL2 fallback.

- gamefoundry-components/spectral-ocean: directional JONSWAP H0 spectrum, deep-water time evolution, horizontal displacement and three GPU-resident inverse FFT fields. WebGPU spectral lab plus a Three.js-compatible WebGL2 MRT adapter; gameplay CPU sampling uses a 64² worker height-only low-pass IFFT; visual grid scales between 128² low-tier and 256² high-tier.

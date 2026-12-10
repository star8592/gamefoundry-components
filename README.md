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

## Planar reflection candidate

Use `createPlanarReflection({scene,width:8,height:8,resolution:512})`; rotate the returned object as needed and call dispose when removing it. See [live lab](reflector.html) and [evidence card](intake/parts/reflection.planar.json). WebGL2 only; human review pending.

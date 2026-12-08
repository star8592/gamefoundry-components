# Underwater optics research and adapter · 2026-12-08

## Pinned source study

- 2600th/web-ocean-3d at 9a165f2f980700b00ad2863accb033c28c398ed4, MIT: src/underwater/UnderwaterPass.ts and src/underwater/Caustics.ts. The full pass combines per-channel Beer-Lambert transmittance, depth-dependent in-scatter, submerged surface lighting, caustics, half-resolution volumetric shafts and depth-aware compositing. Its caustics field is periodic, world-space and depth-faded.
- reed-soul/SeedOcean at 115e0ba0d79c46fcb1a0fe27df2046651aa2c103, MIT: src/core/underwater-post.js and src/core/caustics.js. Its lower-cost WebGPU post pass adds depth tint, Snell-window colour and volumetric god-ray contribution; caustics are shared between the seafloor and submerged objects.

No upstream source or textures were copied. The GFC implementation is an independent, lower-cost WebGL2 shader chunk.

## GFC adapter

src/underwater-optics.js provides:

- Per-channel Beer-Lambert transmittance, with red absorbed faster than green and blue.
- A single-scatter approximation that converges toward the medium colour with distance.
- A deterministic, animated world-space caustic web.
- A smooth camera/surface transition function.
- Clear, coastal and turbid presets plus GLSL uniforms/chunk.

The combined lab applies the optics to the underwater-facing water-surface shader and enables a bounded suspended-particle field. It is not the full postprocess described by Web Ocean 3D: it does not yet attenuate every scene material, ray-march volumetric shafts, compute true Snell refraction, or generate shadow-aware caustics. The host renderer must apply the same attenuation to submerged terrain, fish and boat materials before claiming a complete underwater view.

## Runtime evidence and limits

The shader compiled and ran on RTX 5070 Ti and GTX 1650 4GB in the combined WebGL2 lab; the underwater toggle, scattering, caustic path and bounded particle field were exercised on both GPUs with zero browser errors. Unit tests cover RGB attenuation, single-scatter convergence, camera transition, caustic determinism and bounds. The module remains adapted, not integrated or readyToUse. Tidebound has no audited full-scene underwater postprocess path yet; see TIDEBOUND-ADOPTION-MAP.md.

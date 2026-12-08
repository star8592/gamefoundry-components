# Tidebound adoption map · R64 audit

This is an integration plan, not a code-change authorization for the Tidebound game branch. The GFC adapters remain isolated until a dedicated feature branch passes gameplay and GPU acceptance.

## Existing systems observed in R64

| Tidebound file | Existing responsibility | GFC relationship |
|---|---|---|
| src/game/ocean/useOceanHeight.ts | CPU Gerstner height/displacement/normal sampling; typed-array parameter cache; storm wind mixing | The existing sampler is authoritative for the current Tidebound water. Do not silently swap to GFC waves: first prove CPU/GPU phase, horizontal displacement and wind parity. |
| src/game/boat/Boat.tsx | Five-point centre/front/back/left/right wave-height sampling; derives pitch and roll directly from surface slope | Candidate for a feature-flagged 8-probe hydrostatic rig. Preserve current control yaw, collision, sinking, upgrade and boatState ownership. |
| src/game/boat/BoatWake.tsx | Fixed particle pool; near-boat bow/side/wake spray and foam | Keep for close-range spray and fast transient details. GFC world-space wake is a separate persistent surface-history layer, not a replacement for the particle pool. |
| src/game/landscape/shoreContour.ts | Derives the shoreline from the same landHeightWithin terrain oracle used by land geometry/collision; emits shoreDistance | Best place to add a validated bathymetry/depth attribute or depth texture. Do not treat shoreDistance as water depth. |
| src/game/landscape/LandmassShoreSurf.tsx | Existing shoreline mesh strip; shares the main ocean Gerstner uniforms; animated foam and shallow tint | Candidate consumer for the shore-breaker GLSL chunk after a real depth field is supplied. Retain the contour mesh and terrain-derived boundary. |
| src/game/ocean/RippleSim.tsx | Localized impact/ripple response | Keep for short-lived local impacts; persistent boat wake and shoreline surf have different temporal/spatial scales. |

### Underwater path

R64 currently has no audited full-scene underwater postprocess. The new optics chunk can be shared by the water, terrain, fish and boat material paths, but applying it only to the water surface is not sufficient. A future implementation needs a camera/submersion state, scene-colour/depth inputs, per-material attenuation or a depth-aware postprocess, and a separate shadow-aware caustics/shaft budget. Do not enable an underwater mode until the whole scene crosses the surface without an obvious colour discontinuity.

## Safe integration sequence

1. Add a disabled-by-default feature flag and a deterministic replay fixture. Keep the existing five-point sampler as the rollback path.
2. Adapt the current Tidebound sampler to the rig callback without allocating arrays per probe. Verify the rig's height source matches the rendered material at the same world coordinates and storm wind state.
3. Feed authoritative cargo mass and load position only after tracing the game's existing cargo/hold state. Do not invent a second source of truth.
4. Compare heave, pitch and roll against the five-point baseline on calm, coastal and storm seeds. Verify the hull does not oscillate, clip terrain, or break collision/sinking transitions.
5. Extend the terrain-derived shoreline data with actual water depth using the same sea-level datum. Test depth continuity at coves, cliffs, beaches, piers and rocks before enabling the breaker shader.
6. Blend shore breaker foam into LandmassShoreSurf's existing contour mesh. Keep the existing foam shader available as rollback.
7. Add persistent wake texture only after the boat's world transform, wake origin, field scroll and renderer lifecycle are verified. Retain the current particle pool for near-field detail.
8. Profile at RTX 5070 Ti and GTX 1650. On GTX 1650 start with 256² wake history and a lower update cadence/quality tier; do not assume the 384² high-end preset is suitable.

## Acceptance gates

- Same sea state, wind mix and world coordinates produce visually aligned CPU boat samples and GPU surface.
- Cargo mass measurably changes mean draft without causing unstable roll/pitch.
- Shore foam follows actual bathymetry and contour geometry; no circular/radial fake island masks.
- No additional full-screen pass beyond the explicitly budgeted wake update; shore breaker stays inside the existing surf material.
- No new unbounded allocations in per-frame boat sampling.
- R64 gameplay regression suite passes, including boat control, collisions, sinking, cargo/hold, weather and shoreline transitions.
- Feature flag can be disabled in one action and restores the prior R64 path.

## Current status

GFC commit b5dc465 contains the independent modules and an RTX 5070 Ti lab scene. No Tidebound production files were modified. The independent lab has passed on both RTX 5070 Ti and GTX 1650 4GB. The 2D radix-2 WebGPU FFT kernel also passed real GTX 1650 Turing compute at 128²–1024²; it is not yet a spectral ocean. Actual Tidebound gameplay integration remains pending. The cards remain adapted, not integrated or readyToUse.

### High-end FFT backend

The existing Gerstner sampler remains the WebGL2 baseline. A future FFT ocean must be capability-gated on a real hardware WebGPU adapter, with no SwiftShader accepted as GPU validation. Keep the 2D FFT kernel renderer-independent; add the spectral evolution and GPU-resident height/displacement textures as separate layers. Do not read back the FFT field to CPU per frame. If WebGPU is unavailable, fall back to the existing Gerstner path without changing boat physics or gameplay state.

### JONSWAP spectral ocean

The independent lab now adds a directional JONSWAP spectrum, time-evolved H(k,t), horizontal displacement spectra and three GPU-resident inverse FFT outputs. A WebGPU vertex shader consumes the height buffer directly. This is a validated high-end research path only; Tidebound's current Three.js WebGL2 renderer cannot bind WebGPU storage buffers. The next compatibility task is a WebGL2 texture-backed FFT path and a shared CPU sampling bridge. Keep Gerstner as the production baseline until all vessel, coast, fauna and low-tier regression gates pass.


The WebGL2 spectral adapter now uses MRT to halve the ocean FFT draw count. Tidebound's CPU followers consume a 64² low-pass FFT snapshot generated in a Web Worker from the same directional JONSWAP H0 coefficients; no GPU readback is performed in the gameplay loop. This keeps the visual field at 256² while limiting CPU sampling to the dominant boat-scale waves. The measured low-pass error and worker cost are recorded in the spectral-ocean research note; keep the worker resolution and update cadence as explicit performance controls.


The Tidebound integration now uses a height-only CPU IFFT in the worker, avoiding two unnecessary displacement transforms for buoyancy sampling. GPU visual resolution is adaptive: 128² on the GTX 1650 low-tier profile and 256² on RTX 5070 Ti. Both share the same directional H0 spectrum and 64² low-pass physics snapshot; the GPU visual path remains fully resident.

# Buoyancy and coastal surf adapters · 2026-12-08

## Pinned source study

Reviewed at immutable revisions and MIT licenses:

- reed-soul/SeedOcean 115e0ba0d79c46fcb1a0fe27df2046651aa2c103: src/core/buoyancy-body.js and src/core/fallback/gerstner-ocean.js. Its buoyancy body uses a spring-damper target height and five wave samples; its WebGL2 Gerstner fallback samples the same analytic spectrum without GPU readback.
- 2600th/web-ocean-3d 9a165f2f980700b00ad2863accb033c28c398ed4: src/ocean/Surf.ts, src/scene/Seafloor.ts and src/physics/Wake.ts. The wake implementation describes depth-contour-driven surf and finite-depth wave breaking; its renderer uses WebGPU TSL.

No upstream source or assets were copied. The two GFC modules are independent implementations informed by public physical models and architectural ideas.

## Multi-point hydrostatic rig

src/buoyancy-rig.js is deliberately more physical than a spring-following float helper:

- 4–32 hull probes, default 8 points over four longitudinal stations and port/starboard.
- Per-probe hydrostatic force rho * g * area * immersion, with bounded submergence.
- Semi-implicit integration of heave, pitch and roll with damping; torque is resolved in hull-local axes so changing world yaw cannot swap pitch and roll.
- Cargo changes total mass and inertia; off-centre cargo adds its own moment.
- CPU-only and renderer-agnostic. Host propulsion, yaw, horizontal collision, hull mesh and gameplay remain authoritative.
- sampleWave(x,z,time,target) accepts the same height source used by the rendered ocean; the wave module's reusable sample target avoids per-probe object allocation.

This is a low-cost 3-DOF hydrostatic model, not a full 6-DOF rigid-body solver. It does not model horizontal drag, slamming pressure, propeller thrust, flooding compartments or hull structural deformation. An overloaded/saturated state is reported to the host.

## Bathymetry-driven breaker and swash

src/shore-breaker.js implements:

- Linear dispersion omega^2 = g k tanh(k h) using Newton iterations on CPU.
- Exact finite-depth group velocity and energy-flux shoaling coefficient.
- A configurable depth-limited breaker ratio (default 0.78).
- A Stockdon-style 2% runup estimate.
- Time- and alongshore-dependent swash, surf-zone width and foam envelope.
- A GLSL fragment chunk for use by an existing water/shore material.

The GPU chunk uses a shallow-water group-velocity approximation to avoid a per-fragment dispersion solve. CPU and GPU paths therefore share the same qualitative model but are not claimed bit-identical. A host still needs to supply a bathymetry/depth field and world-space shoreline distance. This module does not invent a circular coastline or replace terrain-derived shoreline geometry.

## Tests and evidence boundary

Unit tests cover probe layout, flat-water equilibrium, load-induced draft and moment, independent roll/pitch response, bounded frame steps, wave dispersion limits, shoaling, breaker onset, runup and GLSL exports.

## Cross-GPU browser validation

The combined lab scene was compiled and rendered on both NVIDIA devices using Chrome/ANGLE Vulkan at 1280×720:

| Device | Wake field | Triangles | Render calls | Wake update draws | Frame interval P95 | Browser errors |
|---|---:|---:|---:|---:|---:|---:|
| RTX 5070 Ti | 384² | 158,506 | 22 | 1 | 16.9 ms | 0 |
| GTX 1650 4GB | 384² | 158,506 | 22 | 1 | 17.5 ms | 0 |

The GTX 1650 run also exercised calm/coastal/storm presets, field-origin scrolling, wake disable, GLSL program compilation and the 1.8-tonne cargo toggle. In the sampled state, total mass changed from 3,200 kg to 5,000 kg. Mean draft changed from 0.253 m to 0.421 m on GTX 1650 and from 0.253 m to 0.419 m on RTX 5070 Ti. Both runs recorded zero angle-safety clamp events after correcting torque resolution to hull-local axes and using 120Hz internal substeps. These are headless lab frame-interval measurements, not a native Tidebound FPS guarantee or isolated GPU timing. They do not cover mobile, thermal soak, long-session memory pressure or actual game integration.

The Z890 full suite passes 35/35 tests; the XPS sparse targeted suite passes 19/19 tests. npm audit on the XPS install reported zero vulnerabilities.

The adapters remain adapted, not integrated or readyToUse, until the actual Tidebound gameplay path and terrain-derived bathymetry pass regression and visual acceptance. See TIDEBOUND-ADOPTION-MAP.md for the audited insertion points and rollback sequence.

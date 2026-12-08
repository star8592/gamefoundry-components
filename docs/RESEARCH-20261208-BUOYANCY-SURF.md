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
- Semi-implicit integration of heave, pitch and roll with damping.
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

These are mathematical/unit-test results only. The adapters remain adapted, not integrated or readyToUse, until a rendered scene and a real Tidebound gameplay path pass browser tests on both RTX 5070 Ti and GTX 1650.

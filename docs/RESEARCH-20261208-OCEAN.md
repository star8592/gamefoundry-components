# Ocean rendering research and absorption · 2026-12-08

## Pinned upstreams reviewed

All three repositories were cloned and inspected at fixed revisions. Their LICENSE files identify MIT.

| Project | Revision | Source areas reviewed | Useful principle |
|---|---|---|---|
| reed-soul/SeedOcean | 115e0ba0d79c46fcb1a0fe27df2046651aa2c103 | fallback Gerstner spectrum, FFT, wake field, buoyancy body | WebGPU FFT with WebGL2 fallback; shared wave sampling; multi-probe spring-damper buoyancy |
| skywalkerqqq/water-three-js | 7d74d52e3b1923d2c3af4bb2d06f888a8ae2ccbf | Ocean.js, FoamField.js, FloatingBodies.js | 40-wave spectrum; camera-following ping-pong foam/wetness; semi-Lagrangian world-space advection |
| 2600th/web-ocean-3d | 9a165f2f980700b00ad2863accb033c28c398ed4 | physics/Wake.ts, ocean sampler and buoyancy | world-anchored wake history; separate sea/hull foam; Kelvin-inspired wake arms; elevation blended instead of summed |

This branch does not vendor upstream ocean source files. The two adapters below are independently written from the public mathematical/architectural ideas. The upstream projects remain research references, not dependencies.

## Adapter A: deterministic Gerstner wave spectrum

**src/gerstner-wavefield.js**

- Seeded, directional spectrum with 4–24 harmonics and deep-water dispersion omega = sqrt(g k).
- Significant wave height normalized from summed spectral energy.
- CPU sampling returns vertical and horizontal displacement, analytic normal, Jacobian and a breaking indicator.
- GERSTNER_VERTEX_CHUNK exposes the same wave arrays and phase calculation to the GPU. This is intended to keep hull buoyancy and visible surface motion in agreement.
- setSeaState() changes significant height, wind direction and choppiness without rebuilding the host mesh.

It is an analytic Gerstner spectrum, not an FFT solver. It is suitable as a portable WebGL2 baseline and does not claim equivalence to a full directional FFT ocean.

## Adapter B: world-space wake and shoreline field

**src/wake-field.js**

A 384×384 RGBA8 ping-pong texture covers 240 m (0.625 m/texel). One fullscreen GPU pass per update handles history scroll, advection, decay and stamps. Channels:

- R: short-lived Kelvin-arm / splash / sea foam.
- G: signed wake elevation encoded around 0.5; the water vertex shader samples it to deform the surface.
- B: longer-lived turbulent hull foam.
- A: shoreline wetness.

The field centre snaps to texel boundaries. Previous history is reprojected by the world-origin delta, so the wake stays in world coordinates when the field follows the camera. Kelvin half-angle is asin(1/3), approximately 19.47 degrees. Diverging-arm foam is limited near the hull to avoid filling the entire interior of the wake wedge; the longer-lived central turbulent band is stored separately.

API sketch:

    const waves = createGerstnerWaveField({ waveCount: 20, significantWaveHeight: 1.2 });
    const wake = createWorldWakeField(renderer, { size: 384, worldSize: 240 });
    const sample = waves.sample(boat.position.x, boat.position.z, time, reusableTarget);

    wake.update({
      dt, time, center: camera.position,
      emitters: [{ x, z, heading, speed, trailLength: 82, beam: 3 }],
      windDir, windSpeed
    });
    waterMaterial.uniforms.uWake.value = wake.texture; // ping-pong target changes each update

The host owns the renderer, camera, water material, shore mask and update loop. dispose() releases both targets and internal resources; caller-provided shore textures remain caller-owned.

## Actual runtime evidence

Z890 RTX 5070 Ti, Chrome headless, ANGLE Vulkan, 1280×720:

- 20 Gerstner waves; Hs presets 0.48 / 1.25 / 2.8 m.
- 384² wake history; one emitter; 0.625 m/texel.
- 158,506 scene triangles; 22 render calls; one wake-field update draw.
- Browser frame-interval p95 about 16.8–17.0 ms. This is frame cadence, not isolated GPU execution time.
- Browser errors: 0.
- Scroll test moved the field centre to snapped (5.0, -2.5) m and returned to (0,0).
- Field readback confirmed non-zero arm foam and central hull foam.
- Calm/coastal/storm and wake disable paths were exercised.

Evidence: evidence/wake-field/. These are independent lab scenes, not Tidebound gameplay footage. No mobile, thermal-soak, memory-pressure, long-session or Tidebound integration result is claimed. Both cards remain adapted, not integrated or readyToUse.

## Cross-GPU check

The combined ocean-dynamics lab (Gerstner waves + persistent wake + hydrostatic boat + shore breaker) also ran on the XPS NVIDIA GTX 1650 4GB using Chrome/ANGLE Vulkan. At 1280×720 the browser reported 158,506 triangles, 22 render calls, one wake update draw, and a 17.0 ms frame-interval P95 with zero browser errors. This is a headless lab measurement, not a native-game FPS claim. Full per-device results are in evidence/ocean-dynamics/report.json and evidence/ocean-dynamics/gtx1650-report.json.

## Next high-value modules

1. Multi-point buoyancy and angular spring-damper, driven by the exact wave sampler.
2. Bathymetry-driven surf/breaker and dynamic shoreline run-up.
3. Ship hull pressure / Kelvin wake parameterization with speed and depth sensitivity.
4. FFT/WebGPU high-end ocean backend, with the Gerstner WebGL2 baseline retained.
5. Reflection/refraction quality tiers and underwater transition, profiled separately.

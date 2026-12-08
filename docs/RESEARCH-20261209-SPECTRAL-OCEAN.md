# JONSWAP spectral ocean · 2026-12-09

## Scope

Build a real GPU-evolved directional wind sea above the existing validated radix-2 FFT kernel. Keep this experiment separate from Tidebound until the WebGL2 integration path and CPU boat-sampling contract are proven.

## Physical model

- Deep-water JONSWAP frequency spectrum: peak frequency from wind speed and fetch; sigma 0.07/0.09; gamma peak enhancement.
- Directional spreading around the normalized wind vector.
- Deterministic Gaussian complex H0(k) coefficients, seeded for reproducible tests.
- Deep-water dispersion omega(k)=sqrt(g|k|).
- Time evolution H(k,t)=H0(k)e^(i omega t)+conj(H0(-k))e^(-i omega t).
- Three frequency fields: height, horizontal displacement X and Z.
- Three 2D inverse FFTs; inverse output is retained in GPU storage buffers for vertex-stage consumption.
- Nyquist components are removed from the corresponding odd displacement direction so the mirrored field remains Hermitian and the inverse transform stays real.

The CPU reference checks JONSWAP peak behavior, deterministic spectrum creation, directional changes, Hermitian symmetry, temporal evolution and near-zero imaginary residue.

## GPU path

src/spectral-ocean.js evolves H0 on WebGPU and runs three inverse FFTs through transformToBuffer. The height and displacement outputs remain GPU-resident; CPU readback is only used for QA. webgpu-spectral-ocean.html renders the height field in a WebGPU vertex shader, with normals derived from neighboring height samples.

The renderer is intentionally a lab harness, not the Tidebound renderer. It validates spectral physics and GPU-resident data flow without changing the existing WebGL2 production pipeline.

## Integration boundary

Tidebound currently uses Three.js WebGL2 ShaderMaterial, Gerstner height sampling and a CPU/GPU wave synchronization contract. WebGPU buffers cannot be bound directly to that WebGL renderer. A production integration requires either a WebGL2 FFT/texture adapter or an explicit renderer migration with a verified CPU sampling bridge. Do not replace Gerstner until the new path passes boat floatation, shore, wake, fauna, storm and low-tier GPU regression tests.


## WebGL2 compatibility and low-tier physics bridge

The WebGL2 path now uses MRT (two RGBA32F color attachments) to evolve and inverse-transform the height/X-displacement and Z-displacement fields together. A 256² update is 20 draw calls instead of 40. The GPU fields remain resident as textures for the Three.js vertex shader.

For CPU boat physics, a deterministic 64² low-pass spectrum is derived from the same H0(k) coefficients and evaluated in a Web Worker. The worker runs a height-only inverse FFT (one IFFT, not all three fields), shares the 256 m periodic domain and the same time-evolution model, and performs no GPU readback during gameplay. In the six-ground GTX 1650 run, worker compute was about 5–10 ms with snapshot age generally around 55–120 ms. The 64² low-pass comparison against the GPU visual field at 10 m/s showed about 0.063–0.069 m RMS height error and 0.195–0.252 m maximum sampled error, depending on the GPU visual grid. Treat these as measured reference-run values, not universal hardware guarantees.

The optional 64² local GPU patch readback remains available for QA, but is not used by the game physics loop. The CPU bridge is a low-pass approximation of the visible 256² surface; high-frequency ripples remain visual-only.


The game selects a 128² visual grid for detected GTX 9xx/10xx/16xx and integrated low-tier GPUs, and 256² for higher-tier devices. The development query parameter spectralGrid=128 or spectralGrid=256 can force either profile. The CPU physics grid remains 64² in both profiles.

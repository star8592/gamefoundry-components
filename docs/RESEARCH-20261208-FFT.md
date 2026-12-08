# WebGPU FFT backend research and kernel · 2026-12-08

## Pinned source study

reed-soul/SeedOcean at 115e0ba0d79c46fcb1a0fe27df2046651aa2c103 (MIT):

- src/core/fft/fft.js implements a Stockham-style butterfly table and ping-pong compute passes using Three TSL.
- src/core/fft/ocean-simulator.js evolves a directional JONSWAP-like spectrum and runs cascaded height/displacement fields.
- src/core/fft/defaults.js defines cascade sizes, lengths, wind and spectral parameters.

The source is a complete ocean-oriented path, but its implementation is coupled to Three's WebGPU/TSL renderer and multiple spectral fields. The GFC kernel below is independently implemented and does not vendor SeedOcean code.

## GFC module: 2D radix-2 DIT FFT

src/webgpu-fft.js provides a renderer-independent WebGPU GPUDevice API:

- 2D complex forward and inverse transforms for power-of-two grids from 8 to 1024.
- Horizontal and vertical passes, explicit bit-reversal, radix-2 butterflies and ping-pong storage buffers.
- Inverse normalization by N squared.
- Reusable compute pipeline, bind groups and parameter buffers; no per-stage pipeline compilation.
- CPU reference implementation for deterministic validation.

Algorithm distinction: this is radix-2 decimation-in-time with explicit bit reversal, not Stockham autosort. It is a general FFT building block, not a complete ocean spectrum. It does not yet generate a JONSWAP/Phillips spectrum, evolve H(k,t), produce displacement/slope fields, or bind an ocean height texture.

## WebGPU hardware discovery

Chrome/ANGLE WebGL2 was already hardware accelerated on both development GPUs. A separate WebGPU adapter probe showed that headless Chrome on Z890 without a desktop display returned no usable WebGPU adapter. On the XPS desktop session, Chrome with the Vulkan WebGPU backend returned an NVIDIA Turing adapter on the GTX 1650 4GB. This is why WebGPU validation is run on the XPS display session rather than treating a SwiftShader adapter as hardware evidence.

## Actual GTX 1650 WebGPU compute result

The kernel has now passed headed Chrome/Vulkan WebGPU compute on the XPS NVIDIA GTX 1650 4GB (adapter vendor NVIDIA, architecture Turing). Impulse spectra were exact; deterministic complex round-trip maximum error was 1.79e-6; browser errors were zero.

| Grid | Complex samples | Compute passes | Forward | Inverse |
|---:|---:|---:|---:|---:|
| 128² | 16,384 | 17 | 3.9 ms | 4.1 ms |
| 256² | 65,536 | 19 | 4.8 ms | 4.5 ms |
| 512² | 262,144 | 21 | 7.4 ms | 7.0 ms |
| 1024² | 1,048,576 | 23 | 24.2 ms | 24.7 ms |

Timings include command submission and GPU readback; they are kernel validation measurements, not a complete ocean-frame budget. The 512² result is a useful candidate for a future mid-tier cascade; 1024² is suitable for slower/high-quality updates rather than an assumed 60Hz per-frame transform. The WebGL2 Gerstner backend remains the fallback on machines without a hardware WebGPU adapter.

## Adoption boundary

Keep the FFT kernel independent from Tidebound. The next step after hardware validation is a spectrum/evolution layer with one or more cascades, followed by a GPU-resident height/displacement output. Only then compare it against the existing Gerstner surface. Do not read back the full FFT field to CPU every frame; that would defeat the GPU path.

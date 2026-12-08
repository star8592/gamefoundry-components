import { fft2DReference, createWebGPUFFT } from './webgpu-fft.js';

const TAU = Math.PI * 2;
const G = 9.81;

function validGrid(n) {
  return Number.isInteger(n) && n >= 8 && n <= 1024 && (n & (n - 1)) === 0;
}
function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}
function makeRandom(seed) {
  let state = seed >>> 0 || 1;
  let spare = null;
  const uniform = () => {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    return ((state >>> 0) + 0.5) / 4294967296;
  };
  return () => {
    if (spare !== null) { const value = spare; spare = null; return value; }
    const r = Math.sqrt(-2 * Math.log(uniform()));
    const a = TAU * uniform();
    spare = r * Math.sin(a);
    return r * Math.cos(a);
  };
}
function validateOptions(options) {
  const o = {
    length: 256, windSpeed: 10, windDirection: [1, 0], fetch: 50000,
    gamma: 3.3, alpha: 0.0081, gravity: G, directionalSpread: 8,
    amplitude: 1, choppiness: 0.85, seed: 0x4f434541, ...options,
  };
  if (!Number.isFinite(o.length) || o.length <= 0 ||
      !Number.isFinite(o.windSpeed) || o.windSpeed <= 0 ||
      !Number.isFinite(o.fetch) || o.fetch <= 0 ||
      !Number.isFinite(o.gamma) || o.gamma < 1 ||
      !Number.isFinite(o.alpha) || o.alpha <= 0 ||
      !Number.isFinite(o.gravity) || o.gravity <= 0 ||
      !Number.isFinite(o.directionalSpread) || o.directionalSpread < 0 ||
      !Number.isFinite(o.amplitude) || o.amplitude < 0 ||
      !Number.isFinite(o.choppiness) || o.choppiness < 0 ||
      !Number.isInteger(o.seed)) throw new RangeError('invalid JONSWAP ocean parameters');
  if (!Array.isArray(o.windDirection) || o.windDirection.length !== 2 ||
      !o.windDirection.every(Number.isFinite)) throw new TypeError('windDirection must be a finite 2D vector');
  const dirLength = Math.hypot(...o.windDirection);
  if (dirLength < 1e-8) throw new RangeError('windDirection cannot be zero');
  o.windDirection = [o.windDirection[0] / dirLength, o.windDirection[1] / dirLength];
  return o;
}
function directionalNormalization(spread) {
  const steps = 1024, dx = TAU / steps;
  let sum = 0;
  for (let i = 0; i <= steps; i++) {
    const theta = -Math.PI + i * dx;
    const v = Math.pow(Math.max(0, Math.cos(theta * 0.5)), 2 * spread);
    sum += v * (i === 0 || i === steps ? 0.5 : 1);
  }
  return sum * dx || 1;
}

/** JONSWAP frequency density S(omega), in deep-water angular-frequency form. */
export function jonswapFrequencyDensity(omega, options = {}) {
  const o = validateOptions(options);
  if (!Number.isFinite(omega) || omega <= 0) return 0;
  const peakOmega = 22 * Math.cbrt((o.gravity * o.gravity) / (o.windSpeed * o.fetch));
  const sigma = omega <= peakOmega ? 0.07 : 0.09;
  const peak = (omega - peakOmega) / (sigma * peakOmega);
  const peakEnhancement = Math.pow(o.gamma, Math.exp(-0.5 * peak * peak));
  return o.alpha * o.gravity * o.gravity / Math.pow(omega, 5) *
    Math.exp(-1.25 * Math.pow(peakOmega / omega, 4)) * peakEnhancement;
}

/** Deterministic H0(k) field with directional JONSWAP energy and Gaussian phases. */
export function createJonswapSpectrum(n, options = {}) {
  if (!validGrid(n)) throw new RangeError('spectral grid must be a power of two from 8 to 1024');
  const o = validateOptions(options), random = makeRandom(o.seed);
  const out = new Float32Array(n * n * 2), dk = TAU / o.length;
  const norm = directionalNormalization(o.directionalSpread);
  const windAngle = Math.atan2(o.windDirection[1], o.windDirection[0]);
  const peakOmega = 22 * Math.cbrt((o.gravity * o.gravity) / (o.windSpeed * o.fetch));
  for (let y = 0; y < n; y++) {
    const iy = y <= n / 2 ? y : y - n, ky = iy * dk;
    for (let x = 0; x < n; x++) {
      const ix = x <= n / 2 ? x : x - n, kx = ix * dk, k = Math.hypot(kx, ky);
      if (k < 1e-8) continue;
      const omega = Math.sqrt(o.gravity * k);
      const sigma = omega <= peakOmega ? 0.07 : 0.09;
      const peak = (omega - peakOmega) / (sigma * peakOmega);
      const enhancement = Math.pow(o.gamma, Math.exp(-0.5 * peak * peak));
      const density = o.alpha * o.gravity * o.gravity / Math.pow(omega, 5) *
        Math.exp(-1.25 * Math.pow(peakOmega / omega, 4)) * enhancement;
      const dOmegaDk = 0.5 * Math.sqrt(o.gravity / k);
      const theta = wrapAngle(Math.atan2(ky, kx) - windAngle);
      const directional = Math.pow(Math.max(0, Math.cos(theta * 0.5)), 2 * o.directionalSpread) / norm;
      const spectralDensity2D = density * dOmegaDk * directional / k;
      // Convert continuous spectral density to the unnormalised DFT coefficients used by the 1/N² IFFT.
      const scale = Math.sqrt(Math.max(0, spectralDensity2D * dk * dk * o.amplitude * o.amplitude) * 0.5) * n * n;
      const index = (y * n + x) * 2;
      out[index] = random() * scale;
      out[index + 1] = random() * scale;
    }
  }
  return out;
}

/** Evolve H0 into height and horizontal-displacement frequency fields. */
export function evolveJonswapSpectrum(h0, n, time, options = {}) {
  if (!validGrid(n)) throw new RangeError('spectral grid must be a power of two from 8 to 1024');
  if (!(h0 instanceof Float32Array) || h0.length !== n * n * 2) throw new TypeError('H0 must contain N*N complex values');
  if (!Number.isFinite(time)) throw new RangeError('time must be finite');
  const o = validateOptions(options);
  const height = new Float32Array(h0.length), displacementX = new Float32Array(h0.length), displacementZ = new Float32Array(h0.length);
  const dk = TAU / o.length;
  for (let y = 0; y < n; y++) {
    const iy = y <= n / 2 ? y : y - n, ky = iy * dk;
    for (let x = 0; x < n; x++) {
      const ix = x <= n / 2 ? x : x - n, kx = ix * dk, k = Math.hypot(kx, ky);
      const index = (y * n + x) * 2, mirror = (((n - y) % n) * n + ((n - x) % n)) * 2;
      if (k < 1e-8) continue;
      const phase = Math.sqrt(o.gravity * k) * time, c = Math.cos(phase), s = Math.sin(phase);
      const ar = h0[index], ai = h0[index + 1], br = h0[mirror], bi = -h0[mirror + 1];
      const hr = ar * c - ai * s + br * c + bi * s;
      const hi = ar * s + ai * c - br * s + bi * c;
      height[index] = hr; height[index + 1] = hi;
      // A Nyquist bin is its own mirror; zero its ambiguous odd displacement component to preserve Hermitian symmetry.
      const sx = -(x === n / 2 ? 0 : kx) / k * o.choppiness;
      const sz = -(y === n / 2 ? 0 : ky) / k * o.choppiness;
      displacementX[index] = hi * sx; displacementX[index + 1] = -hr * sx;
      displacementZ[index] = hi * sz; displacementZ[index + 1] = -hr * sz;
    }
  }
  return { height, displacementX, displacementZ };
}

/** Height-only CPU evolution for low-cost boat physics snapshots; skips both horizontal-displacement IFFTs. */
export function evolveJonswapHeightSpectrum(h0, n, time, options = {}) {
  if (!validGrid(n)) throw new RangeError('spectral grid must be a power of two from 8 to 1024');
  if (!(h0 instanceof Float32Array) || h0.length !== n * n * 2) throw new TypeError('H0 must contain N*N complex values');
  if (!Number.isFinite(time)) throw new RangeError('time must be finite');
  const o = validateOptions(options), height = new Float32Array(h0.length), dk = TAU / o.length;
  for (let y = 0; y < n; y++) {
    const iy = y <= n / 2 ? y : y - n, ky = iy * dk;
    for (let x = 0; x < n; x++) {
      const ix = x <= n / 2 ? x : x - n, kx = ix * dk, k = Math.hypot(kx, ky);
      if (k < 1e-8) continue;
      const index = (y * n + x) * 2, mirror = (((n - y) % n) * n + ((n - x) % n)) * 2;
      const phase = Math.sqrt(o.gravity * k) * time, c = Math.cos(phase), sn = Math.sin(phase);
      const ar = h0[index], ai = h0[index + 1], br = h0[mirror], bi = -h0[mirror + 1];
      height[index] = ar * c - ai * sn + br * c + bi * sn;
      height[index + 1] = ar * sn + ai * c - br * sn + bi * c;
    }
  }
  return height;
}

/** CPU IFFT for the height field only; used by the low-frequency physics worker. */
export function computeSpectralHeightField(h0, n, time, options = {}) {
  return fft2DReference(evolveJonswapHeightSpectrum(h0, n, time, options), n, { inverse: true });
}

/** CPU reference IFFT for validation; each returned field is interleaved complex data. */
export function computeSpectralSpatialFields(h0, n, time, options = {}) {
  const frequency = evolveJonswapSpectrum(h0, n, time, options);
  return {
    ...frequency,
    height: fft2DReference(frequency.height, n, { inverse: true }),
    displacementX: fft2DReference(frequency.displacementX, n, { inverse: true }),
    displacementZ: fft2DReference(frequency.displacementZ, n, { inverse: true }),
  };
}

export const WEBGPU_SPECTRAL_EVOLUTION_WGSL = [
'struct Params { n:u32, length:f32, time:f32, gravity:f32, choppiness:f32, pad0:u32, pad1:u32, pad2:u32, };',
'@group(0) @binding(0) var<storage,read> h0:array<vec2<f32>>;',
'@group(0) @binding(1) var<storage,read_write> heightFreq:array<vec2<f32>>;',
'@group(0) @binding(2) var<storage,read_write> displacementXFreq:array<vec2<f32>>;',
'@group(0) @binding(3) var<storage,read_write> displacementZFreq:array<vec2<f32>>;',
'@group(0) @binding(4) var<uniform> p:Params;',
'@compute @workgroup_size(64)',
'fn main(@builtin(global_invocation_id) gid:vec3<u32>){',
' let id=gid.x; let total=p.n*p.n; if(id>=total){return;}',
' let x=id%p.n; let y=id/p.n;',
' let sx=select(f32(x),f32(x)-f32(p.n),x>p.n/2u);',
' let sy=select(f32(y),f32(y)-f32(p.n),y>p.n/2u);',
' let dk=6.283185307179586/p.length; let kx=sx*dk; let ky=sy*dk; let k=length(vec2<f32>(kx,ky));',
' if(k<0.0000001){heightFreq[id]=vec2<f32>(0.0);displacementXFreq[id]=vec2<f32>(0.0);displacementZFreq[id]=vec2<f32>(0.0);return;}',
' let mirrorX=(p.n-x)%p.n; let mirrorY=(p.n-y)%p.n; let mirror=mirrorY*p.n+mirrorX;',
' let h=h0[id]; let hm=vec2<f32>(h0[mirror].x,-h0[mirror].y);',
' let phase=sqrt(p.gravity*k)*p.time;',
' let forward=vec2<f32>(cos(phase),sin(phase)); let backward=vec2<f32>(cos(phase),-sin(phase));',
' let H=vec2<f32>(h.x*forward.x-h.y*forward.y,h.x*forward.y+h.y*forward.x)+vec2<f32>(hm.x*backward.x-hm.y*backward.y,hm.x*backward.y+hm.y*backward.x);',
' heightFreq[id]=H; let minusI=vec2<f32>(H.y,-H.x);',
' let dispKx=select(kx,0.0,x==p.n/2u); let dispKy=select(ky,0.0,y==p.n/2u);',
' displacementXFreq[id]=minusI*(-dispKx/k*p.choppiness); displacementZFreq[id]=minusI*(-dispKy/k*p.choppiness);',
'}'
].join('\n');

const PARAM_BYTES = 32;

/**
 * GPU-resident JONSWAP evolution + three inverse FFTs. Outputs stay in storage
 * buffers so a WebGPU vertex/render pipeline can consume them without readback.
 */
export async function createWebGPUSpectralOcean(device, n = 256, options = {}) {
  if (!device || typeof device.createShaderModule !== 'function' || !device.queue) throw new TypeError('A valid WebGPU GPUDevice is required');
  if (!validGrid(n)) throw new RangeError('spectral grid must be a power of two from 8 to 1024');
  const o = validateOptions(options), byteSize = n * n * 2 * Float32Array.BYTES_PER_ELEMENT;
  if (byteSize > device.limits.maxStorageBufferBindingSize) throw new RangeError('spectral buffer exceeds device storage limit');
  const usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
  const h0Data = createJonswapSpectrum(n, o);
  const h0Buffer = device.createBuffer({ size: byteSize, usage, label: 'GFC JONSWAP H0 spectrum' });
  device.queue.writeBuffer(h0Buffer, 0, h0Data);
  const frequencyBuffers = ['height frequency','displacement X frequency','displacement Z frequency'].map(label =>
    device.createBuffer({ size: byteSize, usage, label: 'GFC '+label }));
  const spatialBuffers = ['spatial height','spatial displacement X','spatial displacement Z'].map(label =>
    device.createBuffer({ size: byteSize, usage, label: 'GFC '+label }));
  const paramsBuffer = device.createBuffer({ size: PARAM_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label: 'GFC JONSWAP parameters' });
  const module = device.createShaderModule({ code: WEBGPU_SPECTRAL_EVOLUTION_WGSL, label: 'GFC JONSWAP evolution' });
  const pipeline = await device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'main' } });
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: h0Buffer } },
      { binding: 1, resource: { buffer: frequencyBuffers[0] } },
      { binding: 2, resource: { buffer: frequencyBuffers[1] } },
      { binding: 3, resource: { buffer: frequencyBuffers[2] } },
      { binding: 4, resource: { buffer: paramsBuffer } },
    ],
  });
  const fft = await createWebGPUFFT(device, n);
  let disposed = false, lastTime = null, updates = 0;
  async function update(time) {
    if (disposed) throw new Error('Spectral ocean is disposed');
    if (!Number.isFinite(time)) throw new RangeError('simulation time must be finite');
    const packed = new ArrayBuffer(PARAM_BYTES), u32 = new Uint32Array(packed), f32 = new Float32Array(packed);
    u32[0] = n; f32[1] = o.length; f32[2] = time; f32[3] = o.gravity; f32[4] = o.choppiness;
    device.queue.writeBuffer(paramsBuffer, 0, packed);
    const encoder = device.createCommandEncoder({ label: 'GFC JONSWAP evolution encoder' });
    const pass = encoder.beginComputePass(); pass.setPipeline(pipeline); pass.setBindGroup(0, bindGroup);
    pass.dispatchWorkgroups(Math.ceil(n * n / 64)); pass.end(); device.queue.submit([encoder.finish()]);
    await fft.transformToBuffer(frequencyBuffers[0], spatialBuffers[0], { inverse: true });
    await fft.transformToBuffer(frequencyBuffers[1], spatialBuffers[1], { inverse: true });
    await fft.transformToBuffer(frequencyBuffers[2], spatialBuffers[2], { inverse: true });
    lastTime = time; updates++;
    return { time, updates };
  }
  async function readBuffer(source) {
    const readback = device.createBuffer({ size: byteSize, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const encoder = device.createCommandEncoder(); encoder.copyBufferToBuffer(source, 0, readback, 0, byteSize);
    device.queue.submit([encoder.finish()]); await device.queue.onSubmittedWorkDone();
    await readback.mapAsync(GPUMapMode.READ);
    const result = new Float32Array(readback.getMappedRange().slice(0)); readback.unmap(); readback.destroy();
    return result;
  }
  return {
    size: n, length: o.length,
    heightBuffer: spatialBuffers[0], displacementXBuffer: spatialBuffers[1], displacementZBuffer: spatialBuffers[2],
    update,
    async readback() {
      if (disposed) throw new Error('Spectral ocean is disposed');
      const [height, displacementX, displacementZ] = await Promise.all(spatialBuffers.map(readBuffer));
      return { height, displacementX, displacementZ };
    },
    diagnostics() {
      return { size:n,length:o.length,windSpeed:o.windSpeed,windDirection:[...o.windDirection],gamma:o.gamma,choppiness:o.choppiness,
        updates,lastTime,computeBackend:'WebGPU JONSWAP + radix-2 DIT IFFT',gpuResidentOutput:true,
        spatialFields:['height','displacementX','displacementZ'],fft:fft.diagnostics() };
    },
    dispose() {
      if (disposed) return; disposed = true; fft.dispose(); h0Buffer.destroy(); paramsBuffer.destroy();
      for (const b of [...frequencyBuffers,...spatialBuffers]) b.destroy();
    },
  };
}

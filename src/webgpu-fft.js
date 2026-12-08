const TAU = Math.PI * 2;

function isPowerOfTwo(n) {
  return Number.isInteger(n) && n >= 8 && n <= 1024 && (n & (n - 1)) === 0;
}
function validateInput(input, n) {
  if (!(input instanceof Float32Array) || input.length !== n * n * 2) {
    throw new TypeError('FFT input must be a Float32Array with N*N complex pairs');
  }
}
function reverseBits(value, bits) {
  let x = value, result = 0;
  for (let i = 0; i < bits; i++) {
    result = (result << 1) | (x & 1);
    x >>>= 1;
  }
  return result;
}
function fft1D(data, n, offset, stride, inverse) {
  const bits = Math.log2(n);
  for (let i = 0; i < n; i++) {
    const j = reverseBits(i, bits);
    if (j <= i) continue;
    const a = (offset + i * stride) * 2;
    const b = (offset + j * stride) * 2;
    const ar = data[a], ai = data[a + 1];
    data[a] = data[b]; data[a + 1] = data[b + 1];
    data[b] = ar; data[b + 1] = ai;
  }
  for (let stage = 1; stage <= bits; stage++) {
    const span = 1 << stage, half = span >> 1;
    for (let group = 0; group < n; group += span) {
      for (let j = 0; j < half; j++) {
        const angle = (inverse ? 1 : -1) * TAU * j / span;
        const wr = Math.cos(angle), wi = Math.sin(angle);
        const ia = (offset + (group + j) * stride) * 2;
        const ib = (offset + (group + j + half) * stride) * 2;
        const br = data[ib], bi = data[ib + 1];
        const tr = wr * br - wi * bi, ti = wr * bi + wi * br;
        const ar = data[ia], ai = data[ia + 1];
        data[ia] = ar + tr; data[ia + 1] = ai + ti;
        data[ib] = ar - tr; data[ib + 1] = ai - ti;
      }
    }
  }
}

/** CPU reference implementation for tests and deterministic validation. */
export function fft2DReference(input, n, { inverse = false } = {}) {
  if (!isPowerOfTwo(n)) throw new RangeError('FFT size must be a power of two from 8 to 1024');
  validateInput(input, n);
  const out = new Float32Array(input);
  for (let y = 0; y < n; y++) fft1D(out, n, y * n, 1, inverse);
  for (let x = 0; x < n; x++) fft1D(out, n, x, n, inverse);
  if (inverse) {
    const scale = 1 / (n * n);
    for (let i = 0; i < out.length; i++) out[i] *= scale;
  }
  return out;
}

export const WEBGPU_FFT_WGSL = [
'struct Params { n:u32, axis:u32, stage:u32, mode:u32, inverse:u32, pad0:u32, pad1:u32, pad2:u32, };',
'@group(0) @binding(0) var<storage,read> src:array<vec2<f32>>;',
'@group(0) @binding(1) var<storage,read_write> dst:array<vec2<f32>>;',
'@group(0) @binding(2) var<uniform> p:Params;',
'fn reverseBits(value:u32,bits:u32)->u32 {',
'  var x=value; var result=0u;',
'  for(var i=0u;i<bits;i=i+1u){result=(result<<1u)|(x&1u);x=x>>1u;}',
'  return result;',
'}',
'fn cmul(a:vec2<f32>,b:vec2<f32>)->vec2<f32>{return vec2<f32>(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x);}',
'@compute @workgroup_size(64)',
'fn main(@builtin(global_invocation_id) gid:vec3<u32>){',
'  let id=gid.x; let total=p.n*p.n;',
'  if(id>=total){return;}',
'  let x=id%p.n; let y=id/p.n;',
'  let coord=select(y,x,p.axis==0u);',
'  if(p.mode==0u){',
'    let bits=u32(log2(f32(p.n)));',
'    let reversed=reverseBits(coord,bits);',
'    let sourceIndex=select(reversed*p.n+x,y*p.n+reversed,p.axis==0u);',
'    dst[id]=src[sourceIndex];',
'  }else if(p.mode==1u){',
'    let span=1u<<(p.stage+1u); let half=span>>1u;',
'    let group=coord/span; let within=coord%span; let j=within%half;',
'    let first=group*span+j; let second=first+half;',
'    let i0=select(first*p.n+x,y*p.n+first,p.axis==0u);',
'    let i1=select(second*p.n+x,y*p.n+second,p.axis==0u);',
'    let a=src[i0]; let b=src[i1];',
'    let sign=select(-1.0,1.0,p.inverse!=0u);',
'    let angle=sign*6.283185307179586*f32(j)/f32(span);',
'    let twiddle=vec2<f32>(cos(angle),sin(angle));',
'    let product=cmul(twiddle,b);',
'    dst[id]=select(a+product,a-product,within>=half);',
'  }else{',
'    let scale=select(1.0,1.0/f32(total),p.inverse!=0u);',
'    dst[id]=src[id]*scale;',
'  }',
'}'
].join('\n');

/**
 * Create a reusable 2D radix-2 DIT FFT on a host-provided WebGPU device.
 * Horizontal and vertical axes each use bit-reversal plus butterfly stages;
 * two storage buffers ping-pong between dispatches. Inverse transforms are
 * normalized by N*N. This is a compute kernel, not a complete ocean spectrum.
 */
export async function createWebGPUFFT(device, n = 128) {
  if (!device || typeof device.createShaderModule !== 'function' || !device.queue) {
    throw new TypeError('A valid WebGPU GPUDevice is required');
  }
  if (!isPowerOfTwo(n)) throw new RangeError('FFT size must be a power of two from 8 to 1024');
  const total = n * n, byteSize = total * 2 * Float32Array.BYTES_PER_ELEMENT;
  if (byteSize > device.limits.maxStorageBufferBindingSize) {
    throw new RangeError('FFT storage buffer exceeds this device limit');
  }
  const storageUsage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
  const buffers = [
    device.createBuffer({ size: byteSize, usage: storageUsage, label: 'GFC FFT ping' }),
    device.createBuffer({ size: byteSize, usage: storageUsage, label: 'GFC FFT pong' }),
  ];
  const readback = device.createBuffer({
    size: byteSize,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    label: 'GFC FFT readback',
  });
  const module = device.createShaderModule({ code: WEBGPU_FFT_WGSL, label: 'GFC radix-2 2D FFT' });
  const pipeline = await device.createComputePipelineAsync({
    layout: 'auto',
    compute: { module, entryPoint: 'main' },
  });
  const bindLayout = pipeline.getBindGroupLayout(0);
  const passes = [];
  let current = 0;
  const addPass = (mode, axis, stage, srcIndex, dstIndex) => {
    const params = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const bindGroup = device.createBindGroup({
      layout: bindLayout,
      entries: [
        { binding: 0, resource: { buffer: buffers[srcIndex] } },
        { binding: 1, resource: { buffer: buffers[dstIndex] } },
        { binding: 2, resource: { buffer: params } },
      ],
    });
    passes.push({ mode, axis, stage, params, bindGroup });
  };
  addPass(0, 0, 0, current, 1 - current); current = 1 - current;
  for (let stage = 0; stage < Math.log2(n); stage++) {
    addPass(1, 0, stage, current, 1 - current); current = 1 - current;
  }
  addPass(0, 1, 0, current, 1 - current); current = 1 - current;
  for (let stage = 0; stage < Math.log2(n); stage++) {
    addPass(1, 1, stage, current, 1 - current); current = 1 - current;
  }
  addPass(2, 0, 0, current, 1 - current); current = 1 - current;
  const outputIndex = current;
  let disposed = false;

  async function transform(input, { inverse = false } = {}) {
    if (disposed) throw new Error('WebGPUFFT is disposed');
    validateInput(input, n);
    device.queue.writeBuffer(buffers[0], 0, input);
    const inverseFlag = inverse ? 1 : 0;
    for (const pass of passes) {
      device.queue.writeBuffer(pass.params, 0, new Uint32Array([
        n, pass.axis, pass.stage, pass.mode, inverseFlag, 0, 0, 0,
      ]));
    }
    const encoder = device.createCommandEncoder({ label: 'GFC FFT command encoder' });
    for (const pass of passes) {
      const compute = encoder.beginComputePass();
      compute.setPipeline(pipeline);
      compute.setBindGroup(0, pass.bindGroup);
      compute.dispatchWorkgroups(Math.ceil(total / 64));
      compute.end();
    }
    encoder.copyBufferToBuffer(buffers[outputIndex], 0, readback, 0, byteSize);
    device.queue.submit([encoder.finish()]);
    await device.queue.onSubmittedWorkDone();
    await readback.mapAsync(GPUMapMode.READ);
    const output = new Float32Array(readback.getMappedRange().slice(0));
    readback.unmap();
    return output;
  }

  async function transformToBuffer(inputBuffer, outputBuffer, { inverse = false } = {}) {
    if (disposed) throw new Error('WebGPUFFT is disposed');
    if (!inputBuffer || !outputBuffer || inputBuffer === outputBuffer ||
        inputBuffer.size < byteSize || outputBuffer.size < byteSize) {
      throw new TypeError('FFT source and destination GPU buffers must be distinct and at least N*N complex pairs');
    }
    const inverseFlag = inverse ? 1 : 0;
    for (const pass of passes) {
      device.queue.writeBuffer(pass.params, 0, new Uint32Array([
        n, pass.axis, pass.stage, pass.mode, inverseFlag, 0, 0, 0,
      ]));
    }
    const encoder = device.createCommandEncoder({ label: 'GFC FFT buffer transform' });
    encoder.copyBufferToBuffer(inputBuffer, 0, buffers[0], 0, byteSize);
    for (const pass of passes) {
      const compute = encoder.beginComputePass();
      compute.setPipeline(pipeline);
      compute.setBindGroup(0, pass.bindGroup);
      compute.dispatchWorkgroups(Math.ceil(total / 64));
      compute.end();
    }
    encoder.copyBufferToBuffer(buffers[outputIndex], 0, outputBuffer, 0, byteSize);
    device.queue.submit([encoder.finish()]);
    await device.queue.onSubmittedWorkDone();
    return outputBuffer;
  }

  return {
    size: n,
    transform,
    transformToBuffer,
    diagnostics() {
      return { size: n, complexSamples: total, passesPerTransform: passes.length, workgroupSize: 64, bufferBytes: byteSize, backend: 'WebGPU radix-2 DIT ping-pong' };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const b of buffers) b.destroy();
      readback.destroy();
      for (const p of passes) p.params.destroy();
    },
  };
}

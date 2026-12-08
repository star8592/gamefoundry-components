import { createWebGPUFFT } from './webgpu-fft.js';

const output = document.getElementById('result');
const report = { ready: false, errors: [] };
window.__fftQA = report;

try {
  if (!navigator.gpu) throw new Error('navigator.gpu unavailable');
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) throw new Error('No WebGPU adapter');
  const device = await adapter.requestDevice();
  const info = adapter.info;
  const benchmarks = [];

  for (const n of [128, 256, 512, 1024]) {
    const fft = await createWebGPUFFT(device, n);
    const impulse = new Float32Array(n*n*2); impulse[0] = 1;
    let t0 = performance.now();
    const impulseSpectrum = await fft.transform(impulse);
    const impulseMs = performance.now() - t0;
    let impulseError = 0;
    for (let i=0;i<n*n;i++)impulseError=Math.max(impulseError,Math.abs(impulseSpectrum[i*2]-1),Math.abs(impulseSpectrum[i*2+1]));

    const input = new Float32Array(n*n*2);
    for(let i=0;i<n*n;i++){input[i*2]=Math.sin(i*.013)+Math.cos(i*.071)*.2;input[i*2+1]=Math.cos(i*.023)*.35;}
    t0=performance.now();
    const spectrum=await fft.transform(input);
    const forwardMs=performance.now()-t0;
    t0=performance.now();
    const restored=await fft.transform(spectrum,{inverse:true});
    const inverseMs=performance.now()-t0;
    let roundTripError=0;
    for(let i=0;i<input.length;i++)roundTripError=Math.max(roundTripError,Math.abs(input[i]-restored[i]));

    benchmarks.push({
      ...fft.diagnostics(),
      impulseError,roundTripError,impulseMs,forwardMs,inverseMs,
    });
    fft.dispose();
  }

  Object.assign(report,{
    ready:true,
    adapter:{vendor:info.vendor,architecture:info.architecture,device:info.device,description:info.description},
    benchmarks,
    browser:navigator.userAgent,
  });
  output.textContent=JSON.stringify(report,null,2);
  device.destroy();
} catch(error) {
  report.errors.push(String(error));
  report.ready=true;
  output.textContent=JSON.stringify(report,null,2);
}

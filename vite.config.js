import {defineConfig} from 'vite';
import {resolve} from 'node:path';
export default defineConfig({build:{rollupOptions:{input:{main:resolve('index.html'),vegetation:resolve('vegetation.html'),forest:resolve('forest.html'),painterly:resolve('painterly.html'),impostor:resolve('impostor.html'),terrain:resolve('terrain.html'),wake:resolve('wake.html'),fft:resolve('webgpu-fft.html'),spectralOcean:resolve('webgpu-spectral-ocean.html'),webgl2SpectralOcean:resolve('webgl2-spectral-ocean.html')}}}});

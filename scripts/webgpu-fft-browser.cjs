const {chromium}=require('playwright'),{spawn}=require('node:child_process'),fs=require('node:fs');
(async()=>{let browser;const server=spawn('node',['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','43485','--strictPort'],{stdio:'ignore'});try{
for(let i=0;i<80;i++){try{if((await fetch('http://127.0.0.1:43485/webgpu-fft.html')).ok)break}catch{}await new Promise(r=>setTimeout(r,200))}
browser=await chromium.launch({headless:false,executablePath:'/usr/bin/google-chrome',args:['--enable-webgpu','--enable-unsafe-webgpu','--enable-features=Vulkan,UseSkiaRenderer','--use-vulkan','--ignore-gpu-blocklist','--disable-gpu-sandbox'],env:{...process.env,__NV_PRIME_RENDER_OFFLOAD:'1',__GLX_VENDOR_LIBRARY_NAME:'NVIDIA',__VK_LAYER_NV_optimus:'NVIDIA_only'}});
const page=await browser.newPage({viewport:{width:1000,height:720}}),errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
await page.goto('http://127.0.0.1:43485/webgpu-fft.html');await page.waitForFunction(()=>window.__fftQA?.ready,{timeout:60000});
const report=await page.evaluate(()=>({...window.__fftQA}));report.browserErrors=errors;
fs.mkdirSync('evidence/webgpu-fft',{recursive:true});fs.writeFileSync('evidence/webgpu-fft/gtx1650-report.json',JSON.stringify(report,null,2));await page.screenshot({path:'evidence/webgpu-fft/gtx1650.png'});
console.log(report);
if(!report.adapter?.vendor?.toLowerCase().includes('nvidia')||!report.adapter?.architecture?.toLowerCase().includes('turing')||report.errors.length||errors.length||report.benchmarks?.length!==4||report.benchmarks.some(b=>b.impulseError>1e-3||b.roundTripError>1e-3))process.exitCode=1;
}finally{await browser?.close();server.kill('SIGTERM')}})().catch(e=>{console.error(e);process.exitCode=1});

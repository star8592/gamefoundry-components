const {chromium}=require('playwright'),{spawn}=require('node:child_process'),fs=require('node:fs');
(async()=>{let browser;const server=spawn('node',['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','43487','--strictPort'],{stdio:'ignore'});try{
 for(let i=0;i<80;i++){try{if((await fetch('http://127.0.0.1:43487/webgpu-spectral-ocean.html')).ok)break}catch{}await new Promise(r=>setTimeout(r,200))}
 browser=await chromium.launch({headless:false,executablePath:'/usr/bin/google-chrome',args:['--enable-webgpu','--enable-unsafe-webgpu','--enable-features=Vulkan,UseSkiaRenderer','--use-vulkan','--ignore-gpu-blocklist','--disable-gpu-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 await page.goto('http://127.0.0.1:43487/webgpu-spectral-ocean.html');await page.waitForFunction(()=>window.__spectralOceanQA?.ready,{timeout:90000});await page.waitForTimeout(1200);
 const report=await page.evaluate(()=>({...window.__spectralOceanQA}));report.browserErrors=errors;
 fs.mkdirSync('evidence/spectral-ocean',{recursive:true});fs.writeFileSync('evidence/spectral-ocean/gtx1650-report.json',JSON.stringify(report,null,2));await page.screenshot({path:'evidence/spectral-ocean/gtx1650.png'});await page.evaluate(()=>window.__pauseSpectralAnimation?.());const benchmarks=await page.evaluate(()=>window.__runSpectralBenchmarks());report.spectralBenchmarks=benchmarks;fs.writeFileSync('evidence/spectral-ocean/gtx1650-report.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report,null,2));
 if(!report.adapter?.vendor?.toLowerCase().includes('nvidia')||report.errors.length||errors.length||!report.field||report.field.heightImaginaryMax>1e-4||report.field.heightRms<0.05||report.field.heightRms>2||report.frames<5||!report.spectralBenchmarks||report.spectralBenchmarks.length!==4||report.spectralBenchmarks.some(b=>b.heightImaginaryMax>1e-4||b.heightRms<0.05||b.heightRms>2))process.exitCode=1;
}finally{await browser?.close();server.kill('SIGTERM')}})().catch(e=>{console.error(e);process.exitCode=1});

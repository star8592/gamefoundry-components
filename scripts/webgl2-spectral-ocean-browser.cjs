const {chromium}=require('playwright'),{spawn}=require('node:child_process'),fs=require('node:fs');
(async()=>{let browser;const server=spawn('node',['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','43489','--strictPort'],{stdio:'ignore'});try{
 for(let i=0;i<80;i++){try{if((await fetch('http://127.0.0.1:43489/webgl2-spectral-ocean.html')).ok)break}catch{}await new Promise(r=>setTimeout(r,200))}
 browser=await chromium.launch({headless:false,executablePath:'/usr/bin/google-chrome',args:['--ignore-gpu-blocklist','--enable-webgl','--enable-webgl2','--disable-gpu-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 await page.goto('http://127.0.0.1:43489/webgl2-spectral-ocean.html');await page.waitForFunction(()=>window.__webgl2SpectralQA?.ready,{timeout:90000});await page.waitForTimeout(800);
 const report=await page.evaluate(()=>({...window.__webgl2SpectralQA}));report.browserErrors=errors;
 fs.mkdirSync('evidence/webgl2-spectral-ocean',{recursive:true});await page.screenshot({path:'evidence/webgl2-spectral-ocean/gtx1650.png'});
 await page.evaluate(()=>window.__pauseWebGL2Spectral?.());const benchmarks=await page.evaluate(()=>window.__runWebGL2Benchmarks());report.spectralBenchmarks=benchmarks;
 fs.writeFileSync('evidence/webgl2-spectral-ocean/gtx1650-report.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report,null,2));
 if(!report.extensions?.webgl2||!report.extensions?.floatColor||report.errors.length||errors.length||!report.field||report.field.heightImaginaryMax>2e-4||report.field.referenceMaxAbsError>1e-3||report.field.sampleBridgeError>1e-5||report.field.heightRms<.05||report.field.heightRms>2||benchmarks.length!==3||benchmarks.some(b=>b.heightImaginaryMax>2e-4||b.heightRms<.05||b.heightRms>2||!b.windRebuildChanged||b.windReferenceError>1e-3))process.exitCode=1;
}finally{await browser?.close();server.kill('SIGTERM')}})().catch(e=>{console.error(e);process.exitCode=1});

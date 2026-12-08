const {chromium}=require('playwright'),{spawn}=require('node:child_process'),fs=require('node:fs');
(async()=>{let browser;const server=spawn('node',['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','43481','--strictPort'],{stdio:'ignore'});try{
for(let i=0;i<100;i++){try{if((await fetch('http://127.0.0.1:43481/wake.html')).ok)break}catch{}await new Promise(r=>setTimeout(r,200))}
browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--enable-webgl','--ignore-gpu-blocklist','--use-gl=angle','--use-angle=vulkan'],env:{...process.env,__NV_PRIME_RENDER_OFFLOAD:'1',__GLX_VENDOR_LIBRARY_NAME:'NVIDIA',__VK_LAYER_NV_optimus:'NVIDIA_only'}});
const page=await browser.newPage({viewport:{width:1280,height:720}}),errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
await page.goto('http://127.0.0.1:43481/wake.html');await page.waitForFunction(()=>window.__wakeQA?.ready&&window.__wakeQA.frames>180,{timeout:30000});
const coastal=await page.evaluate(()=>({...window.__wakeQA,field:window.__wakeInspect()}));await page.screenshot({path:'evidence/wake-field/coastal.png'});
await page.evaluate(()=>window.__wakeSetCenter(5.1,-2.4));await page.waitForFunction(()=>Math.abs(window.__wakeQA.wake.center.x-5)<.01&&Math.abs(window.__wakeQA.wake.center.z+2.5)<.01);const scroll=await page.evaluate(()=>({...window.__wakeQA.wake,field:window.__wakeInspect()}));
await page.evaluate(()=>window.__wakeSetCenter(0,0));await page.waitForFunction(()=>Math.abs(window.__wakeQA.wake.center.x)<.01&&Math.abs(window.__wakeQA.wake.center.z)<.01);
await page.locator('[data-state="storm"]').click();await page.waitForFunction(()=>window.__wakeQA?.state==='storm'&&window.__wakeQA.frames>300);await page.waitForTimeout(3000);
const storm=await page.evaluate(()=>({...window.__wakeQA}));await page.screenshot({path:'evidence/wake-field/storm.png'});
await page.locator('#toggle').click();await page.waitForTimeout(1000);const disabled=await page.evaluate(()=>({...window.__wakeQA}));await page.screenshot({path:'evidence/wake-field/disabled.png'});
const report={coastal,scroll,storm,disabled,errors};fs.writeFileSync('evidence/wake-field/report.json',JSON.stringify(report,null,2));console.log(report);
if(errors.length||!coastal.gpu.includes('NVIDIA')||coastal.wake.drawCallsPerUpdate!==1||coastal.wake.emitters!==1||coastal.wake.frames<180||coastal.field.coverage[0]<.001||coastal.field.coverage[2]<.001||scroll.center.x!==5||scroll.center.z!==-2.5||disabled.wake.enabled!==false)process.exitCode=1;
}finally{await browser?.close();server.kill('SIGTERM')}})().catch(e=>{console.error(e);process.exitCode=1});

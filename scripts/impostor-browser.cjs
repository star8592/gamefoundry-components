const {chromium}=require('playwright'),{spawn}=require('node:child_process'),fs=require('node:fs');
(async()=>{let browser;const server=spawn('node',['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','43461','--strictPort'],{stdio:'ignore'});try{
for(let i=0;i<80;i++){try{if((await fetch('http://127.0.0.1:43461/impostor.html')).ok)break}catch{}await new Promise(r=>setTimeout(r,200))}
browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--enable-webgl','--ignore-gpu-blocklist','--use-gl=angle','--use-angle=vulkan'],env:{...process.env,__NV_PRIME_RENDER_OFFLOAD:'1',__GLX_VENDOR_LIBRARY_NAME:'NVIDIA',__VK_LAYER_NV_optimus:'NVIDIA_only'}});
const page=await browser.newPage({viewport:{width:1280,height:720}}),errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
await page.goto('http://127.0.0.1:43461/impostor.html');await page.waitForFunction(()=>window.__vegetationQA?.frames>100);
const near=await page.evaluate(()=>({...window.__vegetationQA}));await page.screenshot({path:'evidence/impostor-oak/near.png'});
await page.locator('#far').click();await page.waitForTimeout(2500);const far=await page.evaluate(()=>({...window.__vegetationQA}));await page.screenshot({path:'evidence/impostor-oak/far.png'});
const report={near,far,errors};fs.writeFileSync('evidence/impostor-oak/report.json',JSON.stringify(report,null,2));console.log(report);if(errors.length||near.forest.triangles!==2000||far.forest.triangles!==2000||near.coverage.some(x=>x<0.01||x>0.95))process.exitCode=1;
}finally{await browser?.close();server.kill('SIGTERM')}})().catch(e=>{console.error(e);process.exitCode=1});

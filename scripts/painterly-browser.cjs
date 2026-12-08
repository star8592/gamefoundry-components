const {chromium}=require('playwright'),{spawn}=require('node:child_process'),fs=require('node:fs');
(async()=>{const server=spawn('python3',['-m','http.server','43451','--bind','127.0.0.1','--directory','dist'],{stdio:'ignore'});let b;try{
for(let i=0;i<80;i++){try{if((await fetch('http://127.0.0.1:43451/painterly.html')).ok)break}catch{}await new Promise(r=>setTimeout(r,200))}
b=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--enable-webgl','--ignore-gpu-blocklist','--use-gl=angle','--use-angle=vulkan'],env:{...process.env,__NV_PRIME_RENDER_OFFLOAD:'1',__GLX_VENDOR_LIBRARY_NAME:'NVIDIA',__VK_LAYER_NV_optimus:'NVIDIA_only'}});
const p=await b.newPage({viewport:{width:1280,height:720}}),errors=[],results=[];p.on('pageerror',e=>errors.push(String(e)));p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
await p.goto('http://127.0.0.1:43451/painterly.html');await p.waitForFunction(()=>window.__paintQA?.frames>15);
for(const name of ['gouache','impasto','soft']){await p.locator('#'+name).click();await p.waitForTimeout(700);results.push({name,...await p.evaluate(()=>window.__paintQA)});await p.screenshot({path:'evidence/painterly/'+name+'.png'});}
const report={results,errors};fs.writeFileSync('evidence/painterly/report.json',JSON.stringify(report,null,2));console.log(report);if(errors.length)process.exitCode=1;
}finally{await b?.close();server.kill()}})().catch(e=>{console.error(e);process.exitCode=1});

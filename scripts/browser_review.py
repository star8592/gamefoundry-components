import base64,json,os,pathlib,signal,subprocess,tempfile,time,urllib.request,websocket,sys
R=pathlib.Path(__file__).resolve().parent
OUT=R.parent/'evidence'
mode=sys.argv[1] if len(sys.argv)>1 else 'vulkan'
flags=['--use-angle=swiftshader-webgl','--enable-unsafe-swiftshader'] if mode=='software' else ['--enable-gpu','--ignore-gpu-blocklist','--use-gl=angle','--use-angle=gl']
env=dict(os.environ)
if mode=='hardware':env.update(__NV_PRIME_RENDER_OFFLOAD='1',__GLX_VENDOR_LIBRARY_NAME='nvidia')
if mode in ('vulkan','terrain'):
 flags=['--enable-gpu','--ignore-gpu-blocklist','--use-angle=vulkan','--enable-features=Vulkan','--disable-vulkan-surface','--enable-unsafe-webgpu']
 env.update(VK_ICD_FILENAMES='/usr/share/vulkan/icd.d/nvidia_icd.json')
with tempfile.TemporaryDirectory(prefix='gfc-review-') as profile:
 p=subprocess.Popen(['google-chrome','--headless=new','--no-sandbox','--disable-dev-shm-usage','--ozone-platform=headless','--disable-background-timer-throttling','--disable-renderer-backgrounding','--remote-debugging-port=0','--remote-allow-origins=*','--user-data-dir='+profile,'--window-size=960,720',*flags,'about:blank'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,start_new_session=True,env=env)
 try:
  portfile=pathlib.Path(profile)/'DevToolsActivePort'
  for _ in range(120):
   if portfile.exists():break
   time.sleep(.1)
  assert portfile.exists()
  port=portfile.read_text().splitlines()[0]
  targets=json.load(urllib.request.urlopen('http://127.0.0.1:'+port+'/json/list'))
  ws=websocket.create_connection(next(t['webSocketDebuggerUrl'] for t in targets if t['type']=='page'),timeout=30,suppress_origin=True)
  seq=0;errors=[]
  def call(method,params=None):
   global seq
   seq+=1;ws.send(json.dumps({'id':seq,'method':method,'params':params or {}}))
   while True:
    m=json.loads(ws.recv());q=m.get('params',{})
    if m.get('method')=='Runtime.exceptionThrown':errors.append(q)
    if m.get('method')=='Runtime.consoleAPICalled' and q.get('type')=='error':errors.append(q.get('args'))
    if m.get('id')==seq:
     if 'error' in m:raise RuntimeError(m['error'])
     return m.get('result',{})
  def js(expr):
   q=call('Runtime.evaluate',{'expression':expr,'returnByValue':True,'awaitPromise':True})
   if q.get('exceptionDetails'):raise RuntimeError(q['exceptionDetails'])
   return q.get('result',{}).get('value')
  def wait(expr,seconds=45):
   end=time.monotonic()+seconds
   while time.monotonic()<end:
    try:
     if js(expr):return
    except RuntimeError as e:
     if not any(x in str(e) for x in ['Execution context was destroyed','Cannot find context']):raise
    time.sleep(.18)
   raise AssertionError((expr,errors,js('document.body?.innerText.slice(0,300)')))
  def shot(name):
   (OUT/name).write_bytes(base64.b64decode(call('Page.captureScreenshot',{'format':'jpeg','quality':84})['data']))
  def navigate(url,ready):
   call('Page.navigate',{'url':url});wait(ready,60)
  call('Page.enable');call('Runtime.enable')
  call('Emulation.setDeviceMetricsOverride',{'width':960,'height':720,'deviceScaleFactor':1,'mobile':False})
  navigate(os.environ.get('GFC_URL','http://127.0.0.1:5173/'),"window.__gfc?.ready||window.__gfc?.error")
  time.sleep(2)
  cases=[('terrain-sky',{'terrain':'finite','water':'off','clouds':'off','sky':'clear'}),('water-optics',{'terrain':'finite','water':'volumetric','clouds':'off','sky':'haze'}),('clouds-legacy',{'terrain':'finite','water':'off','clouds':'legacy','sky':'clear'}),('clouds-realistic',{'terrain':'off','water':'off','clouds':'realistic','sky':'clear'}),('composition',{'terrain':'finite','water':'volumetric','clouds':'legacy','sky':'clear'})]
  results={}
  for name,opts in cases:
   errors.clear()
   js("delete window.__gfc.error;delete window.__gfc.errorDiagnostics;"+';'.join("document.querySelector('#"+k+"').value="+json.dumps(v) for k,v in opts.items())+";document.querySelector('#apply').click()")
   wait("window.__gfc?.ready||window.__gfc?.error",40);time.sleep(2)
   d=js("({ready:__gfc.ready,gpu:__gfc.gpu,fps:__gfc.fps,spec:__gfc.spec,error:__gfc.error,diagnostics:__gfc.errorDiagnostics})")
   d['consoleErrors']=list(errors);results[name]=d
   print(name,json.dumps(d)[:6000],flush=True)
   if d.get('ready'):shot(name+'.jpg')
  (OUT/'browser-review.json').write_text(json.dumps(results,indent=2))
  assert all(d['ready'] and d.get('fps',0)>0 and not d['consoleErrors'] for d in results.values()),results
 finally:
  try:os.killpg(p.pid,signal.SIGTERM)
  except ProcessLookupError:pass
  p.wait(timeout=10)

"""Serve production index.html on loopback with isolated user profiles."""
import os,sys,threading,functools,pathlib,contextlib,http.server,statistics
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[1]
OUT=pathlib.Path(os.environ.get('NEXUS_TEST_OUT',ROOT/'out/tests'))
OUT.mkdir(exist_ok=True,parents=True)
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
@contextlib.contextmanager
def launch(webgl=True,base=None):
 base=base or os.environ.get('NEXUS_TEST_BASE',ROOT/'app')
 srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(base)))
 threading.Thread(target=srv.serve_forever,daemon=True).start()
 with sync_playwright() as pw:
  args=['--disable-background-networking','--disable-dev-shm-usage','--no-first-run']
  args+=['--enable-unsafe-swiftshader','--use-angle=swiftshader'] if webgl else ['--disable-webgl']
  browser=pw.chromium.launch(executable_path=os.environ.get('NEXUS_CHROME'),args=args,headless=True)
  try:yield browser,'http://127.0.0.1:%d/index.html'%srv.server_port
  finally:browser.close();srv.shutdown();srv.server_close()
def page(browser,url,mobile=False,width=None,height=None):
 ctx=browser.new_context(viewport={'width':width or (393 if mobile else 1440),'height':height or (852 if mobile else 900)},has_touch=mobile,is_mobile=mobile,accept_downloads=True)
 p=ctx.new_page();errors=[]
 p.set_default_timeout(8000)
 p.on('pageerror',lambda e:(errors.append(str(e)),print('ERROR',e)))
 p.on('console',lambda m:print(m.type,m.text[:220]) if m.type in ('error','warning') else None)
 p.on('request',lambda r:errors.append('External request '+r.url) if r.url.startswith('http') and not r.url.startswith(url.split('/index')[0]+'/') else None)
 p.goto(url);p.wait_for_selector('body.ready',state='attached',timeout=13500)
 p.evaluate('document.fonts.ready');p.wait_for_timeout(850)
 return p,errors
def snap(p,name,ms=300):
 p.wait_for_timeout(ms);p.screenshot(path=OUT/(name+'.png'),timeout=16000)
def press(p,action,key=None,where=''):
 s=where+' [data-a="'+action+'"]'+('' if key==None else '[data-k="'+key+'"]')
 p.locator(s+':visible').first.click()
def star(p,title,mobile=False):
 x,y=p.evaluate('(title)=>{let s=NexusState.scene;let h=s.hit.find(h=>s.byId.get(h.id).n.title===title);return [h.x,h.y]}',title)
 if mobile:p.touchscreen.tap(x,y)
 else:p.mouse.click(x,y)
 p.locator('#panel').wait_for()
if __name__=='__main__':
 with launch('--fallback' not in sys.argv) as (b,url):
  for m,name in [(False,'desktop'),(True,'mobile')]:
   p,errors=page(b,url,m)
   snap(p,name)
   print(name,p.evaluate('NexusState.scene.stats'),p.evaluate('NexusState.ms'))
   star(p,'Atlas',m);snap(p,name+'-atlas',790)
   print(p.locator('#panel').inner_text()[:240])
   assert not errors,errors
   p.context.close()

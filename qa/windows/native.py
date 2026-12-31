"""Owner-dispatched standard Windows runner only; real installed app, no mocked picker."""
import argparse, hashlib, json, os, pathlib, socket, subprocess, time, urllib.request
from playwright.sync_api import sync_playwright, expect
A=argparse.ArgumentParser();A.add_argument('--app',required=True);A.add_argument('--picker',required=True);A.add_argument('--work',required=True);args=A.parse_args()
assert os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('RUNNER_ENVIRONMENT')=='github-hosted' and os.environ.get('GITHUB_REPOSITORY','').lower()=='geminert6-art/nexus'
assert os.environ['GITHUB_ACTOR']==os.environ['GITHUB_REPOSITORY_OWNER'] and (os.environ['GITHUB_EVENT_NAME']=='workflow_dispatch' or (os.environ['GITHUB_EVENT_NAME']=='push' and os.environ['GITHUB_REF']=='refs/heads/fix/native-qualification-and-integrity'))
work=pathlib.Path(args.work); file=work/'Nexus native QA beacon.md'; file.write_text('## Native preview beacon\nSynthetic and read only.\n',encoding='utf8'); original=file.read_bytes()
results={}; proc=None; browser=None

def check(name):
 results[name]=True; print(name,'PASS',flush=True)

def start(pw):
 global proc,browser
 with socket.socket() as s:
  s.bind(('127.0.0.1',0));port=s.getsockname()[1]
 env=os.environ.copy();env['WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS']=f'--remote-debugging-address=127.0.0.1 --remote-debugging-port={port}'
 proc=subprocess.Popen([args.app],env=env)
 deadline=time.monotonic()+60
 port_open=False;devtools_version=False;devtools_page=False;connect_error='none'
 local=urllib.request.build_opener(urllib.request.ProxyHandler({}))
 while time.monotonic()<deadline:
  if proc.poll() is not None:raise RuntimeError('Installed NEXUS exited before ready')
  try:
   with socket.create_connection(('127.0.0.1',port),timeout=1):pass
   port_open=True
   with local.open(f'http://127.0.0.1:{port}/json/version',timeout=2) as r:info=json.load(r)
   devtools_version=bool(info.get('Browser'))
   with local.open(f'http://127.0.0.1:{port}/json/list',timeout=2) as r:targets=json.load(r)
   devtools_page=any(x.get('type')=='page' for x in targets)
   browser=pw.chromium.connect_over_cdp(f'http://127.0.0.1:{port}',timeout=4000);break
  except Exception as e:connect_error=type(e).__name__;time.sleep(.4)
 if not browser:
  print('Local CDP diagnostics',{'portOpen':port_open,'version':devtools_version,'pageTarget':devtools_page,'lastErrorType':connect_error},flush=True)
  subprocess.run([args.picker,str(proc.pid),'diagnose'],timeout=8,check=False)
  raise RuntimeError('Native WebView2 did not become available')
 deadline=time.monotonic()+35
 while time.monotonic()<deadline:
  for context in browser.contexts:
   for p in context.pages:
    if p.url=='https://nexus.invalid/index.html':
     p.set_default_timeout(12000);p.wait_for_selector('body.ready',state='attached',timeout=35000)
     assert p.evaluate('!!window.chrome.webview && isSecureContext && !!indexedDB && NexusState.nodes.size>=24')
     p.wait_for_function("NexusState.scene.hit.some(h=>NexusState.scene.byId.get(h.id)?.n.title==='Atlas')",timeout=15000)
     return p
  time.sleep(.25)
 raise RuntimeError('Actual native page not ready')

def press(p,a,k=None):
 p.locator(f'[data-a="{a}"]'+('' if k is None else f'[data-k="{k}"]')+':visible').first.click(timeout=12000)

def stop(require_graceful=False):
 global proc,browser
 if proc and proc.poll() is None:
  # Ask the single owned application's main window to close normally first.
  subprocess.run(['powershell','-NoProfile','-Command',f'$p=Get-Process -Id {proc.pid} -ErrorAction SilentlyContinue;if($p){{$null=$p.CloseMainWindow()}}'],timeout=12,check=False)
  try:proc.wait(timeout=15)
  except subprocess.TimeoutExpired:
   subprocess.run(['taskkill','/PID',str(proc.pid),'/T','/F'],timeout=15,check=False);proc.wait(timeout=15)
   if require_graceful:raise RuntimeError('Native process failed to close gracefully')
 if browser:
  try:browser.close()
  except Exception:pass
 proc=None;browser=None

def picker(kind,path=None):
 assert proc and proc.poll() is None
 subprocess.run([args.picker,str(proc.pid),kind]+([] if path is None else [str(path)]),timeout=35,check=True)

try:
 with sync_playwright() as pw:
  p=start(pw);check('actual-installed-webview-startup')
  x,y=p.evaluate("()=>{const s=NexusState.scene,h=s.hit.find(h=>s.byId.get(h.id).n.title==='Atlas');return [h.x,h.y]}")
  p.mouse.click(x,y);expect(p.locator('#panel h1')).to_have_text('Atlas');check('actual-graph-selection')
  press(p,'close');press(p,'create');press(p,'new','note');p.fill('#title','Native QA persistence');p.fill('#editor','Synthetic Windows note, persisted locally.');press(p,'doneEditing');expect(p.locator('#panel')).to_contain_text('Synthetic Windows note');check('edit-note')
  press(p,'close');press(p,'create');press(p,'connect','file');picker('cancel');p.wait_for_timeout(500);assert p.evaluate('NexusState.ws.sources.length===0');check('native-picker-cancel')
  # Cancel leaves the create menu open. Query actual rendered controls.
  if not p.locator('[data-a=connect][data-k=file]:visible').count():press(p,'create')
  press(p,'connect','file');picker('file',file);expect(p.locator('#preview')).to_contain_text('Native preview beacon',timeout=20000)
  assert p.evaluate('NexusState.ws.sources.length===1');check('native-file-picker-index-preview')
  press(p,'disconnect');press(p,'confirm');p.wait_for_function('NexusState.ws.sources.length===0');assert file.read_bytes()==original;check('revocation-original-preserved')
  stop(require_graceful=True);p=start(pw);assert p.evaluate("NexusState.ws.items.some(n=>n.title==='Native QA persistence'&&n.body==='Synthetic Windows note, persisted locally.')");check('normal-process-relaunch-persistence')
  stop()
finally:
 stop()
 # Aggregate booleans only; no paths, raw browser contents, or user data.
 (work/'summary.json').write_text(json.dumps({'source':os.environ.get('GITHUB_SHA'),'passed':len(results)==7,'checks':results,'installedExeSha256':hashlib.sha256(pathlib.Path(args.app).read_bytes()).hexdigest(),'installerSha256':hashlib.sha256(pathlib.Path('out/NEXUS-Setup-x64.exe').read_bytes()).hexdigest()},indent=2))
assert len(results)==7

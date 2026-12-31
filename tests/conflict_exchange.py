"""Encrypted exchange upgrade: explicit review, cancellation, intact recovery and both edits."""
from browser import *
from playwright.sync_api import expect
import json
phrase='Synthetic sync passphrase for branch test'
def setup(p):
 p.evaluate('''async()=>{const dir=await navigator.storage.getDirectory();window.shared=await dir.getFileHandle('Exchange.nexus',{create:true});window.showOpenFilePicker=async()=>[shared];window.readExchange=async()=>await (await shared.getFile()).text();window.writeExchange=async text=>{const stream=await shared.createWritable();await stream.write(text);await stream.close()}}''')
def edit(p,body):
 press(p,'search');p.fill('#find','Field notes');p.locator('#results .item').filter(has_text='Field notes').first.click();press(p,'edit');p.fill('#editor',body);press(p,'doneEditing');press(p,'close')
def review(p):
 if not p.locator('[data-a=transfer][data-k=exchange]:visible').count():press(p,'sync')
 press(p,'transfer','exchange');p.fill('#password',phrase);press(p,'unlock');p.locator('[data-a=applySync]').wait_for(timeout=15000)
def commit(p):
 press(p,'applySync');p.locator('#veil').wait_for(state='hidden',timeout=18000)
def bodies(p):
 return p.evaluate("NexusState.ws.items.filter(n=>n.body==='First divergent note'||n.body==='Second divergent note').map(n=>[n.id,n.rev,n.body]).sort((a,b)=>a[0].localeCompare(b[0]))")
with launch(False) as (b,url):
 p,e=page(b,url);q,f=page(b,url,True);setup(p);setup(q)
 press(p,'sync');press(p,'transfer','save');p.fill('#password',phrase);p.fill('#repeat',phrase)
 with p.expect_download(timeout=15000) as dl:press(p,'unlock')
 path=OUT/'branch-base.nexus';dl.value.save_as(path);base=path.read_text();assert json.loads(base)['format']=='NEXUS/1';press(p,'close')
 press(q,'sync');
 with q.expect_file_chooser() as chooser:press(q,'transfer','load')
 chooser.value.set_files(str(path));q.fill('#password',phrase);press(q,'unlock');commit(q)
 edit(p,'First divergent note');edit(q,'Second divergent note')
 p.evaluate('v=>writeExchange(v)',base);review(p);commit(p);first=p.evaluate('readExchange()');assert json.loads(first)['format']=='NEXUS/1'
 q.evaluate('v=>writeExchange(v)',first);review(q);expect(q.locator('#modal')).to_contain_text('Older NEXUS versions cannot unlock');expect(q.locator('[data-a=applySync]')).to_have_text('Apply and upgrade file')
 press(q,'cancel');assert q.evaluate('readExchange()')==first
 review(q)
 # Inject an application shortcut at the exact async activation boundary, when
 # the modal has closed but the durable workspace switch is still underway.
 q.evaluate("""()=>{window.qaShortcut=null;const veil=document.querySelector('#veil');const observer=new MutationObserver(()=>{if(veil.hidden){observer.disconnect();const before=NexusState.ws.items.length;document.dispatchEvent(new KeyboardEvent('keydown',{key:'n',ctrlKey:true,bubbles:true}));window.qaShortcut={before,after:NexusState.ws.items.length}}});observer.observe(veil,{attributes:true,attributeFilter:['hidden']})}""")
 commit(q);upgraded=q.evaluate('readExchange()');assert json.loads(upgraded)['format']=='NEXUS/2';assert len(bodies(q))==2
 assert q.evaluate('qaShortcut!==null&&qaShortcut.before===qaShortcut.after'),q.evaluate('qaShortcut')
 recovery=q.evaluate('''async()=>{const d=await new Promise((res,rej)=>{const r=indexedDB.open('nexus-atlas',1);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});try{return await new Promise((res,rej)=>{const r=d.transaction('local','readonly').objectStore('local').get('recovery:'+NexusState.ws.id);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}finally{d.close()}}''');assert recovery==first
 p.evaluate('v=>writeExchange(v)',upgraded);review(p);commit(p);assert bodies(p)==bodies(q)
 q.evaluate('v=>writeExchange(v)',p.evaluate('readExchange()'));review(q);commit(q);assert bodies(q)==bodies(p);assert json.loads(q.evaluate('readExchange()'))['format']=='NEXUS/2'
 # The browser bridge also refuses a downgrade on the actual selected handle.
 prior=q.evaluate('readExchange()')
 assert q.evaluate("""async old=>{const bridge=await import('./bridge.js'),x=await bridge.call('openExchange');try{await bridge.call('commitExchange',{token:x.token,text:old});return false}catch(e){return e.message.includes('downgrade')}}""",first)
 assert q.evaluate('readExchange()')==prior
 # Simulate a legitimate asynchronous local edit completing after review.
 before=q.evaluate('readExchange()');review(q)
 q.evaluate("""async()=>{const {touch}=await import('./model.js');const db=await import('./storage.js');const n=NexusState.ws.items.find(n=>n.body==='First divergent note');n.body='New local edit during review';touch(n);await db.put('space:'+NexusState.ws.id,NexusState.ws)}""")
 press(q,'applySync');expect(q.locator('#toast')).to_contain_text('Local workspace changed during review',timeout=15000)
 assert q.evaluate('readExchange()')==before
 assert q.evaluate("NexusState.ws.items.some(n=>n.body==='New local edit during review')")
 q.reload();q.wait_for_selector('body.ready',state='attached');assert q.evaluate("NexusState.ws.items.some(n=>n.body==='New local edit during review')")
 assert not e+f,e+f;print('V1 unchanged before approval; explicit V2 review/cancel; byte-exact recovery; two-profile convergence; stale local refusal PASS')

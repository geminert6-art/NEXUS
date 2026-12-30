"""Real encrypted file exchange on two browser profiles with picker fixtures."""
from browser import *
from playwright.sync_api import expect
phrase='Synthetic sync passphrase'
def action(p,name,key=None):press(p,name,key)
def setup(p):
 p.evaluate("""async()=>{
 const dir=await navigator.storage.getDirectory()
 window.shared=await dir.getFileHandle('Exchange.nexus',{create:true})
 window.showOpenFilePicker=async()=>[shared]
 window.readExchange=async()=>await (await shared.getFile()).text()
 window.writeExchange=async text=>{const stream=await shared.createWritable();await stream.write(text);await stream.close()}
 }""")
def edit(p,title,body):
 action(p,'search');p.fill('#find',title);p.locator('#results .item').filter(has_text=title).first.click()
 action(p,'edit');p.fill('#editor',body);action(p,'doneEditing');action(p,'close')
def review(p):
 action(p,'sync');action(p,'transfer','exchange');p.fill('#password',phrase);action(p,'unlock')
 p.locator('[data-a=applySync]').wait_for(timeout=15000)
def commit(p):
 action(p,'applySync');p.locator('#veil').wait_for(state='hidden',timeout=18000)
def read(p,t):
 return p.evaluate("t=>NexusState.ws.items.find(n=>n.title===t)?.body",t)
with launch(False) as (b,url):
 p,errors=page(b,url);q,errors2=page(b,url,True)
 setup(p);setup(q)
 action(p,'sync');action(p,'transfer','save');p.fill('#password',phrase);p.fill('#repeat',phrase)
 with p.expect_download(timeout=15000) as dl:action(p,'unlock')
 path=OUT/'exchange.nexus';dl.value.save_as(path);action(p,'close')
 action(q,'sync')
 with q.expect_file_chooser() as fc:action(q,'transfer','load')
 fc.value.set_files(str(path));q.fill('#password',phrase);action(q,'unlock');commit(q)
 edit(q,'Field notes','Second profile edit')
 edit(p,'Print tests','First profile edit')
 p.evaluate("text=>writeExchange(text)",path.read_text())
 review(p);commit(p)
 q.evaluate("text=>writeExchange(text)",p.evaluate("readExchange()"))
 review(q);commit(q)
 assert read(q,'Print tests')=='First profile edit'
 p.evaluate("text=>writeExchange(text)",q.evaluate("readExchange()"))
 review(p);commit(p)
 assert read(p,'Field notes')=='Second profile edit'
 print('Bidirectional propagation across isolated profiles passed.')
 review(p);p.evaluate("async()=>writeExchange((await readExchange())+' ')");action(p,'applySync')
 expect(p.locator('#toast')).to_contain_text('changed during review',timeout=12000)
 assert p.evaluate("readExchange()").endswith(' ')
 assert not errors+errors2
 print('Stale write refused, external edit preserved.')

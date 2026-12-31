"""Actual rendered checklist targets and durable storage-failure visibility."""
from browser import launch,page,press
from playwright.sync_api import expect
BODY='```md\n- [ ] Example only\n```\n\n- [ ] Actual task\n\n1. [ ] Ordered task\n\n> - [ ] Quoted task'
EXPECTED=BODY.replace('- [ ] Actual task','- [x] Actual task').replace('1. [ ] Ordered task','1. [x] Ordered task').replace('> - [ ] Quoted task','> - [x] Quoted task')
def check(b,url,mobile):
 p,errors=page(b,url,mobile)
 press(p,'create');press(p,'new','note');p.fill('#title','Checklist integrity fixture');p.fill('#editor',BODY);press(p,'doneEditing')
 expect(p.locator('#panel [data-a=tick]')).to_have_count(3)
 for k in ['4','6','8']:press(p,'tick',k)
 assert p.evaluate("NexusState.ws.items.find(n=>n.title==='Checklist integrity fixture').body")==EXPECTED
 # A synthetic storage error in this isolated test profile only. Do not modify user data.
 p.evaluate("()=>{window.__savedPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...args){throw Error('Synthetic save fault')}}")
 press(p,'tick','4');expect(p.locator('#state')).to_have_text('Save failed');expect(p.locator('#state')).to_be_visible()
 # Check durable IndexedDB separately from the live in-memory note.
 durable="""async()=>{const d=await new Promise((res,rej)=>{const r=indexedDB.open('nexus-atlas',1);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});try{return await new Promise((res,rej)=>{const r=d.transaction('local','readonly').objectStore('local').get('space:'+NexusState.ws.id);r.onsuccess=()=>res(r.result.items.find(n=>n.title==='Checklist integrity fixture').body);r.onerror=()=>rej(r.error)})}finally{d.close()}}"""
 failed=EXPECTED.replace('- [x] Actual task','- [ ] Actual task')
 assert p.evaluate("NexusState.ws.items.find(n=>n.title==='Checklist integrity fixture').body")==failed
 assert p.evaluate(durable)==EXPECTED
 p.evaluate("()=>{IDBObjectStore.prototype.put=window.__savedPut}")
 press(p,'tick','6');expect(p.locator('#state')).not_to_have_text('Save failed')
 recovered=failed.replace('1. [x] Ordered task','1. [ ] Ordered task')
 assert p.evaluate(durable)==recovered
 p.reload();p.wait_for_selector('body.ready',state='attached');p.wait_for_timeout(350)
 assert p.evaluate("NexusState.ws.items.find(n=>n.title==='Checklist integrity fixture').body")==recovered
 assert not errors,errors
 p.context.close();print('integrity', 'mobile' if mobile else 'desktop','PASS')
if __name__=='__main__':
 with launch(False) as (b,url):
  for m in [False,True]:check(b,url,m)

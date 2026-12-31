"""A pending browser index scan cannot restore a revoked source's handles."""
from browser import launch,page,press
from playwright.sync_api import expect
with launch(False) as(b,url):
 p,errors=page(b,url)
 p.evaluate('''async()=>{const root=await navigator.storage.getDirectory();const folder=await root.getDirectoryHandle('Revocation fixture',{create:true});const f=await folder.getFileHandle('Private fixture.md',{create:true});const w=await f.createWritable();await w.write('Synthetic source contents');await w.close();window.showDirectoryPicker=async()=>folder}''')
 press(p,'create');press(p,'connect','folder');expect(p.locator('#panel')).to_contain_text('Private fixture.md',timeout=15000)
 p.evaluate('''async()=>{const bridge=await import('./bridge.js');window.qaRoot=NexusState.ws.sources[0].id;window.qaChild=Array.from(NexusState.nodes.values()).find(n=>n.title==='Private fixture.md').id;const original=FileSystemDirectoryHandle.prototype.values;let pause;const gate=new Promise(res=>pause=res);window.releaseScan=pause;window.scanStarted=false;FileSystemDirectoryHandle.prototype.values=async function*(){if(this.name==='Revocation fixture'){window.scanStarted=true;await gate}yield* original.call(this)};window.qaPending=bridge.call('scan',{token:qaRoot,excerpts:true}).then(()=>({ok:true}),e=>({ok:false,error:e.message}));}''')
 p.wait_for_function('()=>window.scanStarted===true')
 press(p,'disconnect');press(p,'confirm');expect(p.locator('#panel')).to_contain_text('Connect a folder')
 p.evaluate('()=>releaseScan()');assert p.evaluate('qaPending').get('ok') is False
 assert p.evaluate('''async()=>{const bridge=await import('./bridge.js');try{await bridge.readBytes(qaChild);return false}catch(e){return true}}''')
 assert p.evaluate('''async()=>{const db=await import('./storage.js');return !await db.get('grant:'+qaRoot)&&!await db.get('cat:'+qaRoot)}''')
 assert p.evaluate('''async()=>{const dir=await (await navigator.storage.getDirectory()).getDirectoryHandle('Revocation fixture');return (await (await (await dir.getFileHandle('Private fixture.md')).getFile()).text())==='Synthetic source contents'}''')
 assert not errors,errors;print('Pending scan denied after revoke, cached child read denied, database grant/cache absent, original unchanged PASS')

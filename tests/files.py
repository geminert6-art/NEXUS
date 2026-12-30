"""Exercise real origin-private filesystem handles. Only the picker itself is substituted."""
from browser import *
from playwright.sync_api import expect
from reportlab.pdfgen import canvas
from io import BytesIO
import base64
pdf=BytesIO();c=canvas.Canvas(pdf)
for i in [1,2]:c.drawString(110,650,'Synthetic location • Page '+str(i));c.showPage()
c.save()
data=base64.b64encode(pdf.getvalue()).decode()
with launch(False) as (b,url):
 p,e=page(b,url)
 p.evaluate("""async pdf=>{
 const root=await navigator.storage.getDirectory(),folder=await root.getDirectoryHandle('Field archive',{create:true})
 window.putFixture=async (name,s)=>{const f=await folder.getFileHandle(name,{create:true}),w=await f.createWritable();await w.write(s);await w.close()}
 await putFixture('North.md','# Northern lighthouse\\n\\nThe sunrise at sea.')
 await putFixture('Trip.pdf',Uint8Array.from(atob(pdf),c=>c.charCodeAt(0)))
 await putFixture('Deep.webp',await (await fetch('sky.webp')).blob())
 await putFixture('Huge.txt',new Uint8Array(8388609))
 await putFixture('.invisible','Hidden content')
 await folder.getDirectoryHandle('Subfolder',{create:true})
 window.showDirectoryPicker=async()=>folder
 }""",data)
 press(p,'create');press(p,'connect','folder')
 expect(p.locator('#panel')).to_contain_text('North.md',timeout=15000)
 expect(p.locator('#panel')).to_contain_text('5 indexed')
 press(p,'open',where='#panel .list:first-of-type') if False else None
 p.locator('#panel .item').filter(has_text='North.md').first.click()
 expect(p.locator('#preview')).to_contain_text('Northern lighthouse')
 press(p,'copyNote');expect(p.locator('#editor')).to_have_value('# Northern lighthouse\n\nThe sunrise at sea.')
 press(p,'doneEditing');press(p,'close');print('Folder grant, hidden exclusion, Markdown copy OK')
 def find(name):
  press(p,'search');p.fill('#find',name);p.locator('#results .item').filter(has_text=name).first.click()
 find('Trip.pdf')
 p.locator('#preview canvas').wait_for(timeout=16000);press(p,'pdfNext')
 expect(p.locator('#preview')).to_contain_text('2 / 2')
 snap(p,'file-pdf');press(p,'close')
 find('Deep.webp');p.locator('#preview img').wait_for();snap(p,'file-image');press(p,'close')
 find('Huge.txt');expect(p.locator('#preview')).to_contain_text('8 MB');press(p,'close')
 print('Two page PDF, WebP and 8 MB guard OK')
 p.evaluate("putFixture('New sunrise.txt','Added while open')")
 for i in range(40):
  if p.evaluate("Array.from(NexusState.nodes.values()).some(n=>n.title==='New sunrise.txt')"):break
  p.wait_for_timeout(500)
 else:raise AssertionError('No update')
 print('Live polling OK')
 p.reload();p.wait_for_selector('body.ready',state='attached');p.wait_for_timeout(800)
 find('New sunrise.txt');expect(p.locator('#preview')).to_contain_text('Added while open')
 press(p,'close');press(p,'settings');press(p,'sources');press(p,'disconnect');press(p,'confirm')
 expect(p.locator('#panel')).to_contain_text('Connect a folder')
 assert p.evaluate("""async()=>{const root=await navigator.storage.getDirectory(),dir=await root.getDirectoryHandle('Field archive'),f=await dir.getFileHandle('North.md');return (await (await f.getFile()).text()).includes('sunrise at sea')}""")
 print('Reload, preview, disconnect and original preservation OK')
 assert not e,e

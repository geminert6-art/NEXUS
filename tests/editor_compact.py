from browser import launch,page,press
from playwright.sync_api import expect
with launch(False) as(b,url):
 p,errors=page(b,url,True,width=393,height=460)
 press(p,'create');press(p,'new','note');p.fill('#title','Compact editor');p.fill('#editor','Keyboard-height editor test')
 top=p.locator('#panel .bar [data-a=doneEditing]');expect(top).to_be_visible();box=top.bounding_box();assert box and box['y']>=0 and box['y']+box['height']<460
 top.click();expect(p.locator('#panel h1')).to_have_text('Compact editor');expect(p.locator('#panel')).to_contain_text('Keyboard-height editor test');assert not errors,errors
 print('Compact editor Done action visible and usable PASS')

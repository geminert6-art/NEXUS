"""Walk the installed web payload using actual clicks, file transfer and fresh profiles."""
from browser import *
from playwright.sync_api import expect
import traceback
PASSWORD='Synthetic local phrase 9381!'
def test(b,url,mobile=False):
 p,errors=page(b,url,mobile)
 tag='phone' if mobile else 'desktop'
 def go(a,k=None,where=''):press(p,a,k,where)
 def close():go('close')
 def create(kind,title,body):
  go('create');go('new',kind)
  p.fill('#title',title);p.fill('#editor',body);p.fill('#tags','one, two')
  go('doneEditing');expect(p.locator('#panel h1').first).to_have_text(title)
 def find(t):
  go('search');p.fill('#find',t);p.locator('#results .item').filter(has_text=t).first.click()
 try:
  star(p,'Atlas',mobile)
  go('addTask');p.fill('#title','Trace stars');p.select_option('#edit-status','doing');p.fill('#edit-due','2027-05-28')
  go('doneEditing');expect(p.locator('#task-status')).to_have_value('doing')
  p.select_option('#task-status','done');close()
  go('tasks');go('taskFilter','done');expect(p.locator('#panel')).to_contain_text('Trace stars')
  close();print(tag,'task + project OK')
  create('note','Amber Beacon','## Sunset\n\nThe shore at dusk.\n\n- [ ] Pack lens\n\n[[Atlas]]\n<script>throw Error("bad")</script>')
  expect(p.locator('#panel h2')).to_contain_text('Sunset')
  assert p.locator('#panel script').count()==0
  go('tick');p.wait_for_timeout(220)
  assert '- [x] Pack' in p.evaluate("NexusState.ws.items.find(n=>n.title==='Amber Beacon').body")
  go('link');p.fill('#find','Lunar calendar');p.locator('#results .item').filter(has_text='Lunar calendar').click()
  expect(p.locator('#relations')).to_contain_text('Manual')
  go('edit');p.fill('#editor','An amber telescope and a lighthouse. [[Atlas]]');p.wait_for_timeout(720);expect(p.locator('#saved')).to_have_text('Saved locally')
  snap(p,tag+'-editor');close();p.reload();p.wait_for_selector('body.ready',state='attached');p.wait_for_timeout(650)
  find('Amber Beacon');expect(p.locator('#panel')).to_contain_text('telescope')
  print(tag,'Markdown, escaping, links, edit and reboot OK')
  go('archive');go('settings');go('archiveView');go('restore');close()
  go('marks');p.fill('#place','Dawn');go('saveMark');go('jump')
  go('spaces');p.fill('#spName','Second home');go('addSpace');expect(p.locator('#empty')).to_be_visible()
  go('spaces');p.locator('#modal .item').filter(has_text='Personal').click();expect(p.locator('#space')).to_have_text('Personal')
  print(tag,'archive, restore, bookmark, switch OK')
  go('sync');go('transfer','save')
  p.fill('#password',PASSWORD);p.fill('#repeat',PASSWORD)
  file=OUT/(tag+'-test.nexus')
  with p.expect_download(timeout=20000) as dl:go('unlock')
  dl.value.save_as(file);assert 'Amber Beacon' not in file.read_text()
  close()
  q,errs=page(b,url,not mobile)
  press(q,'sync')
  with q.expect_file_chooser() as fc:press(q,'transfer','load')
  fc.value.set_files(str(file))
  q.fill('#password',PASSWORD);press(q,'unlock');press(q,'applySync')
  q.locator('#modal').wait_for(state='hidden')
  press(q,'search');q.fill('#find','Amber Beacon');expect(q.locator('#results')).to_contain_text('Amber Beacon')
  print(tag,'encrypted transfer into independent profile OK')
  q.context.close()
  if not mobile:
   go('ask');p.fill('#askText','ocean at dawn');go('answer')
   p.locator('#answer .item').first.wait_for(timeout=45000)
   snap(p,'semantic');print('actual MiniLM inference',p.locator('#answer').inner_text()[:230])
  assert not errors+errs,errors+errs
 except Exception:
  snap(p,tag+'-failure');print(p.locator('body').inner_text()[-800:]);raise
 finally:p.context.close()
if __name__=='__main__':
 with launch('--fallback' not in sys.argv) as (b,url):
  for m in [False,True]:test(b,url,m)

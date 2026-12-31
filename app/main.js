import {blank,seed,types,symbols,touch,make,uid,graph,makeIndex,search,today} from './model.js'
import {icons} from './icons.js'
import {Scene} from './scene.js'
import * as db from './storage.js'
import {call,events,platform,readBytes,pickCreative} from './bridge.js'
import {inspectCreative,projectMetadata,classifyCreative} from './creative.js'
import {seal,unseal,portable,merge,requiresV2} from './sync.js'
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)]
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const icon=k=>k?`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${icons[k]||icons.star}</svg>`:''
const btn=(a,label,i='',arg='',cl='')=>`<button type="button" class="${cl}" data-a="${a}" data-k="${esc(arg)}" aria-label="${esc(label||a)}">${icon(i)}${esc(label)}</button>`
const action=(a,label,i,k,main=false)=>btn(a,label,i,k,main?'primary':'subtle')
const item=(a,k,i,label,sub='',tail='',cl='')=>`<button class="item ${cl}" data-a="${a}" data-k="${esc(k)}">${icon(i)}<span><strong>${esc(label)}</strong>${sub?'<small>'+esc(sub)+'</small>':''}</span>${tail?'<span class="tail">'+esc(tail)+'</span>':icon('chevron-right')}</button>`
const cap=(s,extra='')=>`<div class="caption">${esc(s)}${extra}</div>`
const list=s=>`<div class="list">${s}</div>`
const empty=s=>`<p class="center">${esc(s)}</p>`
const field=(name,label,value='',attrs='')=>`<label>${esc(label)}<input id="${name}" value="${esc(value)}" ${attrs}></label>`
const select=(name,label,opts,v)=>`<label>${label}<select id="${name}">${opts.map(([key,text])=>`<option value="${esc(key)}" ${key===v?'selected':''}>${esc(text)}</option>`).join('')}</select></label>`
const pretty=d=>new Date(d).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
const size=n=>n>1048576?(n/1048576).toFixed(1)+' MB':n>1024?Math.ceil(n/1024)+' KB':n+' B'
const status={open:'To do',doing:'In progress',done:'Done'}
const safeName=s=>s.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').slice(0,100)||'Workspace'
const pane=$('#panel'),veil=$('#veil'),dialog=$('#modal')
const S=window.NexusState={nodes:new Map(),edges:[],points:[],filter:new Set(),index:[],generation:0,scans:new Set(),errors:new Map(),cache:new Map(),queries:new Map(),seq:0}
let w,spaces,scene,worker,current,modal,afterBuild,editing,anchor,cleanup,toastTimer,backstack=[],view,activeJob,focusReturn
let askWorker,assistantSeq=0,exchangeToken=null,applyingSync=false
const saveStatus=new Map();let saveSequence=0
let creativeJob=false,creativeReader=null
function releaseCreative(){
 const r=creativeReader;creativeReader=null;A.confirmCreative=null;A.handoffCreative=null
 if(r)r.close().catch(()=>{})
}
const A={}
const active=()=>!pane.hidden,over=()=>!veil.hidden
function toast(s,len=3100){const el=$('#toast');el.textContent=s;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,len)}
function fail(e){console.warn(e);toast(e?.message||String(e),5500)}
async function run(a,k='',el=null){if(applyingSync||(activeJob&&modal==='review'&&a!=='applySync'))return;try{if(A[a])await A[a](k,el)}catch(e){fail(e)}}
function persist(){
 const ws=w,id=ws.id,seq=++saveSequence
 const before=saveStatus.get(id);saveStatus.set(id,{seq,error:before?.error||false})
 const p=db.save(ws,spaces)
 p.then(()=>{if(saveStatus.get(id)?.seq===seq){saveStatus.delete(id);if(w.id===id)indicator()}}).catch(e=>{
  if(saveStatus.get(id)?.seq===seq){saveStatus.set(id,{seq,error:true});if(w.id===id)indicator()}
  if(w.id===id)toast('Storage error. Export a backup before leaving. '+e.message,9000)
 })
 return p
}
function record(action,title,id,update=true){
 w.log.unshift({time:Date.now(),action,title,id});w.log.length=Math.min(w.log.length,250)
 if(update)rebuild()
 return persist()
}
function clearMedia(){cleanup?.();cleanup=null}
function closeModal(){
 if(!over())return
 if(modal==='review'||modal==='password'){
  if(exchangeToken)call('endExchange',{token:exchangeToken}).catch(()=>{})
  exchangeToken=null;A.unlock=null;A.applySync=null
 }
 if(modal==='creative')releaseCreative()
 if(modal==='create')anchor=null
 if(modal==='confirm')A.confirm=null
 veil.hidden=true;dialog.replaceChildren();modal=null;scene.freeze=false;scene.paint()
 if(!applyingSync)for(const e of $$('header,nav,footer,#panel,#mobile-tools,#map'))e.inert=false
 focusReturn?.focus?.({preventScroll:true})
}
function closePanel(back=true){
 flush();clearMedia();current=null;view=null;backstack=[];pane.hidden=true;pane.replaceChildren()
 $('#shade').hidden=true;scene.release(back);nav('home')
}
function dismiss(){
 if(creativeJob&&modal==='creative'){closeModal();return}
 if(applyingSync||(activeJob&&modal==='review')){toast('Finishing the file write…');return}
 if(over())closeModal()
 else if(active())closePanel()
 else if(platform==='Android')call('exit')
}
window.nexusBack=dismiss
function nav(a){$$('nav button').forEach(b=>b.classList.toggle('current',b.dataset.a===a))}
function bar(title,i,close,extra=''){
 return `<div class="bar">${extra}<div class="eyebrow">${icon(i)}${esc(title)}</div>${btn(close,'','x')}</div>`
}
function panel(title,i,html,{wide=false,id='',mode='',back=false}={}){
 closeModal();flush();clearMedia()
 current=id;view=mode
 pane.className=wide?'wide':'';pane.hidden=false;$('#shade').hidden=false
 pane.setAttribute('aria-label',title)
 pane.innerHTML=bar(title,i,'close',back?btn('back','','arrow-left'):'')+'<div class="content">'+html+'</div>'
 pane.scrollTop=0;pane.focus({preventScroll:true});nav(mode)
 if(id)scene.focus(id);else scene.release()
}
function popup(title,i,html,mode='',custom=false){
 if(!over())focusReturn=document.activeElement
 modal=mode;veil.hidden=false;scene.freeze=true
 for(const e of $$('header,nav,footer,#panel,#mobile-tools,#map'))e.inert=true
 dialog.setAttribute('aria-label',title)
 dialog.innerHTML=custom?html:bar(title,i,'cancel')+'<div class="content">'+html+'</div>'
 dialog.scrollTop=0;dialog.focus({preventScroll:true})
 const target=dialog.querySelector('[autofocus]');if(target)target.focus()
}
function confirmBox(title,text,label,fn){
 A.confirm=async()=>{closeModal();await fn()}
 popup(title,'circle-help','<p>'+esc(text)+'</p><div class="actions">'+action('confirm',label,'check','',true)+btn('cancel','Cancel')+'</div>','confirm')
}
function options(){
 document.body.classList.toggle('reduced',!w.options.motion)
 document.body.classList.toggle('low',w.options.quality==='low')
 scene.opts=w.options;scene.resize()
}
function apply(){
 const points=S.points.filter(p=>{const n=S.nodes.get(p.id);return n&&(!S.filter.size||S.filter.has(n.type))&&(w.options.showDone||n.status!=='done')})
 scene.set(points,S.edges,S.nodes)
 $('#counts').textContent=points.length.toLocaleString()+' stars  ·  '+scene.edges.length.toLocaleString()+' links'
 $('#filter').textContent=S.filter.size?[...S.filter].map(t=>types[t]).join(' + '):'All stars'
 const box=$('#empty');box.hidden=points.length>0
 if(!points.length)box.innerHTML=icon('orbit')+(S.nodes.size?'<h1>No matching stars</h1>'+action('clearFilters','Clear filters','sliders-horizontal'):'<h1>A new universe</h1><p>Give an idea a home, or map a folder you choose.</p><div class="actions">'+action('create','Create star','plus','',true)+action('connect','Link folder','folder-plus','folder')+'</div>')
}
function loaded(d){
 if(d.generation!==S.generation)return
 S.points=d.points;S.edges=d.edges;S.ms=d.ms
 S.links=new Map()
 for(const {a,b,reason} of d.edges){
  for(const [from,to] of [[a,b],[b,a]]){
   if(!S.links.has(from))S.links.set(from,[])
   S.links.get(from).push({id:to,reason})
  }
 }
 apply()
 if(!document.body.classList.contains('ready')){document.body.classList.add('ready');setTimeout(()=>$('#splash')?.remove(),550)}
 if(afterBuild){const f=afterBuild;afterBuild=null;f()}
 if(current&&!editing&&view==='detail'&&$('#relations'))$('#relations').innerHTML=relationships(current)
}
function rebuild(fn){
 if(fn)afterBuild=fn
 S.nodes=new Map(w.items.filter(n=>!n.archived).map(n=>[n.id,n]))
 for(const src of w.sources){
  const cat=S.cache.get(src.id)
  if(src.kind==='file'&&cat?.entries?.length){
   const f=cat.entries[0];S.nodes.set(src.id,{...f,parent:'',id:src.id,source:true,token:f.id})
  }else S.nodes.set(src.id,{...src,type:src.kind,source:true})
  if(src.kind==='folder')for(const n of cat?.entries||[])S.nodes.set(n.id,n)
 }
 for(const n of S.nodes.values())if(!n.rev)n.links=w.localLinks?.[n.id]||[]
 const nodes=[...S.nodes.values()],generation=++S.generation,positions=w.positions,automatic=w.options.automatic
 $('#space').textContent=w.title
 if(worker)worker.postMessage({nodes,generation,positions,automatic})
 else{S.index=makeIndex(nodes);loaded({...graph(nodes,positions,automatic),generation})}
}
function query(q,limit=80){
 if(!worker)return Promise.resolve(search(S.index,q,limit))
 return new Promise(resolve=>{const seq=++S.seq;S.queries.set(seq,resolve);worker.postMessage({type:'search',seq,q,limit})})
}
function ensure(id){
 if(!scene.byId.has(id)){S.filter.clear();if(S.nodes.get(id)?.status==='done')w.options.showDone=true;apply()}
}
function indicator(){
 const failed=!!saveStatus.get(w?.id)?.error,state=$('#state'),button=state.closest('button')
 state.textContent=failed?'Save failed':S.scans.size?'Indexing…':S.errors.size?'Check sources':'Local only'
 button.classList.toggle('save-error',failed)
 button.setAttribute('aria-label',failed?'Save failed. Sync and backups':'Sync and backups')
}
const pendingScans=new Map()
async function refresh(id,manual=false){
 const ws=w,src=w.sources.find(s=>s.id===id)
 if(!src||src.kind==='app'||S.scans.has(id))return
 S.scans.add(id);indicator()
 const excerpts=ws.options.excerpts
 try{
  const data=await call('scan',{token:id,manual,excerpts})
  if(w!==ws||!w.sources.includes(src)||w.options.excerpts!==excerpts)return
  const old=S.cache.get(id)
  S.errors.delete(id)
  const changed=!old||old.entries.length!==data.entries.length||old.entries.some((n,i)=>{
   const b=data.entries[i];return b.id!==n.id||n.title!==b.title||n.mtime!==b.mtime||n.size!==b.size||n.snippet!==b.snippet
  })
  data.checked=Date.now();S.cache.set(id,data)
  if(changed||manual){await db.put('cat:'+id,data);if(w!==ws||!w.sources.includes(src))return;rebuild()}
  if(manual)toast(data.entries.length+' items indexed'+(data.partial?' · Limit reached':''))
 }catch(e){if(ws===w&&w.sources.includes(src)){S.errors.set(id,e.message);if(manual)fail(e)}}
 finally{
  S.scans.delete(id);indicator()
  if(view==='sources'&&!over())sources()
  if(current===id&&view==='detail'&&src.kind==='folder'&&!over())detail(id,false)
  if(ws===w&&w.sources.includes(src)&&excerpts!==w.options.excerpts)schedule(id)
 }
}
function schedule(id){clearTimeout(pendingScans.get(id));pendingScans.set(id,setTimeout(()=>refresh(id),900))}
function refreshAll(){if(!document.hidden)for(const src of w.sources)if(src.kind!=='app')schedule(src.id)}
async function activate(space,guard=null){
 if(w){closeModal();closePanel(false);await persist()}
 if(guard)await guard()
 w=S.ws=space;S.cache.clear();S.errors.clear();S.filter.clear();afterBuild=null
 askWorker?.terminate();askWorker=null
 for(const src of w.sources){
  const c=await db.get('cat:'+src.id)
  if(c){if(!w.options.excerpts)c.entries.forEach(n=>n.snippet='');S.cache.set(src.id,c)}
 }
 scene.reset(w.camera);options();rebuild();indicator();await persist();refreshAll()
}
function freePoint(){
 const z=scene.scale,origin=scene.camera
 for(let i=0;i<140;i++){
  const r=100*Math.sqrt(i)/z,a=i*2.4,x=origin.x+Math.cos(a)*r,y=origin.y+Math.sin(a)*r
  if(!S.points.some(p=>Math.hypot(p.x-x,p.y-y)*z<89))return {x,y}
 }
 return {x:origin.x+Math.random()*400,y:origin.y+Math.random()*400}
}
function nodeRow(n,reason='',a='open'){
 if(!n)return ''
 const t=n.type
 return item(a,n.id,n.status==='done'?'circle-check':symbols[t],n.title,
  reason||[n.creative?'Creative project':types[t],t==='task'?status[n.status]:n.path||n.tags?.map(t=>'#'+t).join(' '),n.due].filter(Boolean).join('  ·  '),
  n.pinned?'Pinned':'',n.status==='done'?'done':'')
}
function relationships(id){
 const all=S.links.get(id)||[]
 return cap('Connections  ·  '+all.length,btn('link','Link star','link-2',id,'mini'))+list(all.slice(0,10).map(x=>nodeRow(S.nodes.get(x.id),x.reason)).join('')||empty('Link another star or use [[references]] in a note.'))+(all.length>10?btn('related','View all connections','network',id):'')
}
const checklistLine=/^([\t ]*(?:>[\t ]*)*(?:[-*+]|\d{1,9}[.)])[\t ]+)\[([ xX])\](?=[\t ]+)/
function md(text,id){
 const parser=window.markdownit({html:false,linkify:false,breaks:true})
 parser.renderer.rules.image=(tokens,i)=>esc(tokens[i].content||'Image')
 parser.renderer.rules.link_open=()=>'<span class="faint">'
 parser.renderer.rules.link_close=()=>'</span>'
 parser.renderer.rules.list_item_open=(tokens,i,opts,env,self)=>{
  const line=tokens[i].map?.[0];if(Number.isInteger(line))tokens[i].attrSet('data-source-line',String(line))
  return self.renderToken(tokens,i,opts)
 }
 const lines=(text||'').split('\n')
 const html=parser.render(text||'')
 const t=document.createElement('template');t.innerHTML=html
 if(id)for(const li of t.content.querySelectorAll('li')){
  const n=li.firstElementChild?.tagName==='P'?li.firstElementChild:li
  const first=n.firstChild
  if(first?.nodeType!==3)continue
  const m=first.data.match(/^\[([ xX])\]\s+/);if(!m)continue
  const line=Number(li.dataset.sourceLine)
  if(!Number.isInteger(line)||!checklistLine.test(lines[line]||''))continue
  first.data=first.data.slice(m[0].length)
  n.insertAdjacentHTML('afterbegin',btn('tick','',m[1]===' '?'square':'square-check-big',String(line),'tick'))
  n.firstElementChild.setAttribute('aria-label',m[1]===' '?'Mark complete':'Mark incomplete')
 }
 const walk=document.createTreeWalker(t.content,NodeFilter.SHOW_TEXT)
 const targets=[];let n
 while(n=walk.nextNode())if(!n.parentElement?.closest('pre,code,button')&&n.data.includes('[['))targets.push(n)
 for(const node of targets){
  let prev=0;const f=document.createDocumentFragment()
  for(const m of node.data.matchAll(/\[\[([^\]\n]+)\]\]/g)){
   f.append(node.data.slice(prev,m.index))
   const b=document.createElement('button');b.className='wiki';b.dataset.a='wiki';b.dataset.k=m[1].trim();b.textContent=m[1];f.append(b);prev=m.index+m[0].length
  }
  f.append(node.data.slice(prev));node.replaceWith(f)
 }
 return '<div class="markdown">'+t.innerHTML+'</div>'
}
function progress(tasks){
 const done=tasks.filter(t=>t.status==='done').length
 return `<div class="between"><small>Progress</small><small>${done} of ${tasks.length} tasks</small></div><div class="progress"><i style="width:${done*100/Math.max(1,tasks.length)}%"></i></div>`
}
function taskRow(n){
 const due=n.due&&n.due<today()&&n.status!=='done'?'Overdue · '+n.due:n.due
 const desc=[status[n.status],due,n.parent?S.nodes.get(n.parent)?.title:''].filter(Boolean).join('  ·  ')
 return '<div class="row task-line">'+btn('toggleDone','',n.status==='done'?'circle-check':'circle',n.id,'quiet')+item('open',n.id,'',n.title,desc,'',n.status==='done'?'done':'')+'</div>'
}
function detail(id,track=true){
 if(!S.nodes.has(id))return toast('This star is unavailable. Refresh its source or check the archive.')
 if(track){
  if(current&&current!==id)backstack.push({id:current})
  else if(!current&&active()&&['library','tasks','history','sources','marks','projects'].includes(view))backstack.push({view})
 }
 ensure(id)
 const n=S.nodes.get(id),native=!n.rev
 let html=`<h1 class="${n.type==='project'?'serif':''}">${esc(n.title)}</h1>`
 if(n.parent&&S.nodes.has(n.parent))html+=btn('open',S.nodes.get(n.parent).title,'arrow-up-right',n.parent,'mini subtle')
 if(n.tags?.length)html+='<div class="tags">'+n.tags.map(t=>btn('tag','#'+t,'',t,'tag')).join('')+'</div>'
 if(n.type==='task'){
  html+=`<div class="row">${select('task-status','Status',Object.entries(status),n.status)}${field('task-due','Due date',n.due,'type="date"')}</div>`
 }
 if(!native){
  html+='<div class="actions">'+action('edit','Edit','pencil',id,true)+action('pin',n.pinned?'Unpin':'Pin','pin',id)+action('reveal',n.creative?'Locate star':'Locate','crosshair',id)+'</div>'
  if(n.body)html+=md(n.body,id)
  else if(n.type==='note'||n.type==='idea')html+='<p class="intro">Choose Edit to begin writing.</p>'
  if(n.type==='project'){
   if(n.creative)html+=creativePanel(n)
   const sub=[...S.nodes.values()].filter(x=>x.parent===id)
   const tasks=sub.filter(x=>x.type==='task')
   html+=cap('Project tasks',btn('addTask','Add task','plus',id,'mini'))+progress(tasks)+list(tasks.map(taskRow).join('')||empty('Add your first project task.'))
   html+=cap('Notes & ideas',btn('addNote','Add note','plus',id,'mini'))+list(sub.filter(x=>x.type!=='task').map(x=>nodeRow(x)).join(''))
  }
 }else if(n.type==='file'){
  html+='<p class="wrap">'+esc(n.path||'Linked document')+'  ·  '+size(n.size||0)+(n.mtime?'  ·  '+pretty(n.mtime):'')+'</p>'
  html+='<div class="actions">'+(platform!=='Browser'?action('native','Open in app','arrow-up-right',id,true):'')+action('reveal','Locate','crosshair',id)+'</div><div class="preview" id="preview">Reading preview…</div>'
 }else if(n.type==='folder'){
  const kids=[...S.nodes.values()].filter(x=>x.parent===id)
  html+='<div class="actions">'+action('explore','Explore','scan',id,true)+action('refresh','Refresh','refresh-cw',id)+(platform==='Windows'?action('native','Open folder','folder-open',id):'')+'</div>'
  const source=id.split(':')[0],cat=S.cache.get(source)
  if(S.errors.has(source))html+='<p class="notice">'+esc(S.errors.get(source))+'</p>'
  else if(cat)html+='<p>'+cat.entries.length+' indexed  ·  '+cat.skipped+' skipped'+(cat.partial?'  ·  Limit reached':'')+'</p>'
  html+=cap('Contents  ·  '+kids.length)+list(kids.slice(0,15).map(x=>nodeRow(x)).join('')||empty(S.scans.has(source)?'Indexing…':'This folder has no visible items.'))+(kids.length>15?btn('folderList','Browse all','folder-open',id):'')
 }else html+='<p>Linked application on this device</p><div class="actions">'+action('native','Launch application','play',id,true)+'</div>'
 html+='<div id="relations">'+relationships(id)+'</div><hr><div class="between">'+btn('link','Manage links','link-2',id,'mini quiet')+
 (!native?btn('archive','Archive','archive',id,'mini quiet'):n.source?btn('disconnect','Disconnect','unlink-2',id,'mini quiet'):btn('sources','Sources','hard-drive','','mini quiet'))+'</div>'
 panel(types[n.type],symbols[n.type],html,{id,mode:'detail',back:!!backstack.length})
 if(n.type==='file')preview(n).catch(e=>{if($('#preview')&&current===id)$('#preview').textContent=e.message})
 if(track)record('Opened',n.title,id,false)
}
function flush(){
 if(!editing)return
 clearTimeout(editing.timer);if(editing.dirty)saveEditor()
 editing=null
}
function saveEditor(){
 if(!editing||!editing.dirty)return
 const {n}=editing
 n.title=$('#title').value.trim()||'Untitled';n.body=$('#editor').value
 n.tags=[...new Set($('#tags').value.split(/[, #]+/).map(t=>t.trim().toLowerCase()).filter(Boolean))].slice(0,20)
 n.parent=$('#parent')?.value||''
 if(n.type==='task'){n.status=$('#edit-status').value;n.due=$('#edit-due').value}
 touch(n);editing.dirty=false
 const rev=n.rev
 return record('Edited',n.title,n.id).then(()=>{if(editing?.n===n&&!editing.dirty&&n.rev===rev)$('#saved').textContent='Saved locally'}).catch(()=>{if(editing?.n===n){editing.dirty=true;$('#saved').textContent='Save failed'}})
}
function edit(id){
 const n=S.nodes.get(id)
 if(!n?.rev)return
 const projects=[...S.nodes.values()].filter(x=>x.type==='project')
 const html=`<input class="edit-title" id="title" maxlength="240" aria-label="Title" placeholder="Untitled" value="${esc(n.title)}">
 <div class="toolbar">${[['bold','Bold'],['italic','Italic'],['heading','H2'],['check','Checklist'],['quote','Quote'],['wiki','[[Link]]']].map(([k,t])=>btn('format',t,'',k)).join('')}${btn('togglePreview','Preview','eye','','mini')}</div>
 <textarea id="editor" spellcheck="true" aria-label="Markdown" placeholder="Write in Markdown…"></textarea><div id="rendered" hidden></div>
 <div class="between"><small id="saved">Saved locally</small>${btn('exportNote','Export .md','download',id,'mini quiet')}</div>
 ${field('tags','Tags',n.tags.join(', '),'placeholder="ideas, writing" maxlength="500"')}
 ${n.type!=='project'?select('parent','Project',[['','No project'],...projects.map(p=>[p.id,p.title])],n.parent):''}
 ${n.type==='task'?'<div class="row">'+select('edit-status','Status',Object.entries(status),n.status)+field('edit-due','Due date',n.due,'type="date"')+'</div>':''}
 <div class="actions">${action('doneEditing','Done','check',id,true)}${btn('archive','Archive','archive',id,'quiet')}</div>`
 panel('Edit '+types[n.type].toLowerCase(),'square-pen',html,{wide:true,id,mode:'edit',back:true})
 // Keep the completion action reachable while the native keyboard reduces the viewport.
 pane.querySelector('.bar [data-a=close]').insertAdjacentHTML('beforebegin',btn('doneEditing','Done','check',id,'editor-done'))
 editing={n,dirty:false};$('#editor').value=n.body
 if(n.title==='Untitled'){$('#title').focus();$('#title').select()}else $('#editor').focus()
}
function changed(){
 if(!editing)return
 editing.dirty=true;$('#saved').textContent='Saving…'
 clearTimeout(editing.timer);editing.timer=setTimeout(saveEditor,450)
}
function create(type,title='Untitled',parent='',body=''){
 const n=make(type,title,{parent,body})
 const at=anchor
 if(current&&current!==n.id)backstack.push({id:current})
 closeModal();flush()
 if(!parent||at)w.positions[n.id]=at||freePoint()
 anchor=null;w.items.unshift(n);S.filter.clear()
 record('Created',n.title,n.id);afterBuild=()=>edit(n.id)
 if(!worker)edit(n.id)
}
function createMenu(at=null){
 anchor=at
 popup('Create a star','plus',list([
  ['note','A Markdown page for your thoughts'],['project','Group notes, ideas and tasks'],['task','Track a next step and due date'],['idea','Capture a spark for later']
 ].map(([t,d])=>item('new',t,symbols[t],types[t],d)).join(''))+cap('From this device')+list(item('connect','folder','folder-plus','Link folder','Index the files inside a folder you choose')+item('connect','file','paperclip','Link file','Preview a document or media file')+item('importCreative','','orbit','Import creative project','Index a selected .g6project manifest')+(platform!=='Browser'?item('connect','app','app-window','Link application','Launch a selected app from your map'):'')),'create')
}
const shortRev=id=>id.slice(0,6)+'…'+id.slice(-6)
const counted=(n,word)=>n+' '+word+(n===1?'':'s')
function creativePanel(n){
 const c=projectMetadata(n.creative),siblings=w.items.filter(x=>x.creative?.projectId===c.projectId&&x.id!==n.id)
 const collision=siblings.some(x=>x.creative.revisionId===c.revisionId&&x.creative.fingerprint!==c.fingerprint)
 return '<section class="creative-card" aria-label="Creative project reference">'+cap('CREATIVE PROJECT  ·  CUT')+
  '<div class="creative-state"><span class="creative-dot"></span><strong>Locate package</strong><small>File access stays on this device</small></div>'+
  '<dl class="creative-facts"><dt>Original title</dt><dd>'+esc(c.title)+'</dd><dt>Revision</dt><dd class="mono">'+esc(shortRev(c.revisionId))+'</dd><dt>Declared contents</dt><dd>'+counted(c.documents,'document')+' · '+counted(c.assets,'asset')+'</dd><dt>Declared missing</dt><dd>'+c.missing+'</dd></dl>'+
  (collision?'<p class="notice">Revision identity collision. Separate references are preserved; do not overwrite either original.</p>':siblings.length?'<p class="notice">Multiple revisions are preserved as separate stars.</p>':'')+
  btn('locateCreative','Locate this revision','folder-open',n.id,'primary')+
  '<p class="creative-foot">A metadata reference, not editable media. Re-select the original package to check its manifest. No source file, editor or transfer is opened automatically.</p>'+
  (siblings.length?cap('Other project references')+list(siblings.filter(x=>!x.archived).slice(0,10).map(x=>nodeRow(x,'Revision '+shortRev(x.creative.revisionId))).join('')):'')+
  '</section>'
}
async function chooseCreative(id=''){
 if(creativeJob)return
 const workspace=w, original=id?workspace.items.find(n=>n.id===id):null
 if(id&&!original?.creative)return
 closeModal();flush();clearTimeout(toastTimer);$('#toast').hidden=true;creativeJob=true
 // The OS picker starts only from this explicit user action.
 let r,review=false
 try{
  r=await pickCreative()
  if(!r||w!==workspace)return
  popup('Checking selected manifest','orbit','<p role="status">Reading manifest metadata… No media is copied or opened.</p>','creative')
  creativeReader=r
  const m=projectMetadata(await inspectCreative(r))
  if(creativeReader!==r||w!==workspace||modal!=='creative')return
  review=true
  const summary='<div class="creative-review"><h2>'+esc(m.title)+'</h2><p>CUT · Revision '+esc(shortRev(m.revisionId))+'</p>'+
   '<p>'+counted(m.documents,'document')+' · '+counted(m.assets,'declared asset')+' · '+m.missing+' declared missing</p><p class="notice">Manifest structure and checksum checked. Document and media contents have not been verified. The original file will remain untouched. A project reference contains only portable metadata.</p></div>'
  if(original){
   const c=original.creative
   if(c.projectId!==m.projectId||c.revisionId!==m.revisionId||c.fingerprint!==m.fingerprint){
    closeModal();throw new Error('This package does not match this project revision. Import it separately to preserve both references.')
   }
   const desc=platform==='Windows'?'Show selected file':platform==='Android'?'Share selected file':'Done'
   popup('Matching manifest','shield-check',summary+'<p>'+esc(platform==='Windows'?'Explorer will reveal the selected file; choose how to open or send it.':platform==='Android'?'Choose the receiving app in Android’s share sheet, for example OfflineBridge if available. This shares the entire selected file.':'Use your file manager to open or send this selected project. This browser does not launch installed editors.')+'</p><div class="actions">'+action('handoffCreative',desc,platform==='Android'?'share-2':'folder-open','',true)+btn('cancel','Cancel')+'</div>','creative')
   A.handoffCreative=async()=>{
    if(creativeReader!==r||w!==workspace)return
    try{
     if(creativeJob)return
     creativeJob=true
     if(r.handoff){
      const again=await inspectCreative(r)
      if(creativeReader!==r||w!==workspace)return
      if(again.projectId!==m.projectId||again.revisionId!==m.revisionId||again.fingerprint!==m.fingerprint)throw new Error('Selected manifest changed. Locate the package again.')
      await r.handoff()
     }
     if(creativeReader===r)toast('Selected manifest matched this reference')
    }finally{creativeJob=false;if(creativeReader===r)closeModal()}
   }
   return
  }
  const state=classifyCreative(workspace.items,m)
  let desc=state.kind==='collision'?'This revision ID is already indexed with different manifest content. Add a separate conflict reference; nothing is overwritten.':state.kind==='revision'?'An earlier or divergent revision is already indexed. This becomes a separate reference.':state.kind==='same'?'This exact manifest is already indexed.': 'Add a creative project reference to this workspace?'
  popup('Review creative project','orbit',summary+'<p>'+esc(desc)+'</p><div class="actions">'+action('confirmCreative',state.kind==='same'?'View reference':state.kind==='collision'?'Keep separate reference':'Add reference','check','',true)+btn('cancel','Cancel')+'</div>','creative')
  A.confirmCreative=async()=>{
   if(w!==workspace||creativeReader!==r)return
   if(creativeJob)return
   const latest=classifyCreative(workspace.items,m)
   if(latest.kind==='same'){
    closeModal()
    if(latest.card.archived){toast('This reference is archived. Restore it from the archive.');browse('archive');return}
    detail(latest.card.id);return
   }
   creativeJob=true;A.confirmCreative=null
   popup('Saving creative reference','orbit','<p role="status">Saving the project reference locally…</p>','creative')
   const n=make('project',m.title+(latest.kind==='collision'?' (revision conflict)':''),{creative:m})
   workspace.positions[n.id]=freePoint();workspace.items.unshift(n);S.filter.clear()
   try{
    await record('Indexed creative project',n.title,n.id)
    if(w===workspace&&creativeReader===r&&modal==='creative'){closeModal();detail(n.id)}
   }catch(e){
    workspace.items=workspace.items.filter(x=>x.id!==n.id);workspace.log=workspace.log.filter(x=>x.id!==n.id);delete workspace.positions[n.id]
    if(w===workspace)rebuild()
    if(creativeReader===r)closeModal()
    throw e
   }finally{creativeJob=false}
  }
 }catch(e){
  if(r&&!review&&creativeReader!==r)return // user closed the metadata check
  if(creativeReader===r&&modal==='creative')closeModal()
  throw e
 }finally{
  creativeJob=false
  if(r&&creativeReader!==r)await r.close().catch(()=>{})
 }
}
async function preview(n){
 const box=$('#preview')
 if(n.size>8388608){box.textContent='Previews are limited to 8 MB. Open this file in its usual application.';return}
 const ext=n.title.split('.').pop().toLowerCase()
 const media={png:'image/png',jpeg:'image/jpeg',jpg:'image/jpeg',webp:'image/webp',gif:'image/gif',bmp:'image/bmp',mp3:'audio/mpeg',wav:'audio/wav',flac:'audio/flac',ogg:'audio/ogg',mp4:'video/mp4',webm:'video/webm',m4a:'audio/mp4'}
 if(!media[ext]&& !'pdf md markdown txt json csv ts js py html xml yaml yml rs java css c cpp h kt cs log ini toml sql gitignore sh'.split(' ').includes(ext)){box.textContent='No inline preview for this format. The file stays in its original location.';return}
 const data=await readBytes(n.token||n.id);if(!box.isConnected)return
 if(media[ext]){
  const mime=media[ext],tag=mime.startsWith('image')?'img':mime.split('/')[0]
  const el=document.createElement(tag),url=URL.createObjectURL(new Blob([data],{type:mime}))
  el.src=url;el.controls=true;el.alt=n.title;el.onerror=()=>box.textContent='This device cannot decode the selected media.'
  box.replaceChildren(el);cleanup=()=>{if(tag!=='img')el.pause();URL.revokeObjectURL(url)}
 }else if(ext==='pdf'){
  const pdf=await import('./lib/pdf.js')
  if(!box.isConnected)return
  pdf.GlobalWorkerOptions.workerSrc=new URL('./lib/pdf.worker.js',import.meta.url).href
  const job=pdf.getDocument({data,isEvalSupported:false,useSystemFonts:true,disableAutoFetch:true,disableStream:true})
  cleanup=()=>job.destroy()
  const doc=await job.promise;let page=1,renderGeneration=0
  async function load(){
   const requested=page,generation=++renderGeneration
   const p=await doc.getPage(requested),v=p.getViewport({scale:1}),vp=p.getViewport({scale:Math.min(2.1,1550/Math.max(v.height,v.width))})
   const c=document.createElement('canvas');c.width=vp.width;c.height=vp.height
   await p.render({canvasContext:c.getContext('2d'),viewport:vp}).promise
   if(!box.isConnected||generation!==renderGeneration)return
   box.innerHTML='<div class="between">'+btn('pdfPrev','Previous','chevron-left','','mini')+'<small>'+requested+' / '+doc.numPages+'</small>'+btn('pdfNext','Next','chevron-right','','mini')+'</div>'
   box.append(c);box.querySelector('[data-a=pdfPrev]').disabled=requested===1;box.querySelector('[data-a=pdfNext]').disabled=requested===doc.numPages
  }
  A.pdfNext=()=>{if(page<doc.numPages){page++;return load()}}
  A.pdfPrev=()=>{if(page>1){page--;return load()}}
  await load()
 }else{
  const text=new TextDecoder().decode(data)
  if(text.includes('\0')){box.textContent='Binary content cannot be displayed as text.';return}
  const sample=text.slice(0,64000)
  box.innerHTML=action('copyNote','Copy into a note','copy')+(text.length>sample.length?'<p>Showing the first 64,000 characters.</p>':'')+
    (/^(md|markdown)$/.test(ext)?md(sample):'<pre>'+esc(sample)+'</pre>')
  A.copyNote=()=>{if(text.length>1000000)throw new Error('Choose a text file under one million characters.');create('note',n.title.replace(/\.[^.]+$/,''),'',text)}
 }
}
let modeFilter='',pageOffset=0
function browse(mode='library',filter='',root='',offset=0){
 modeFilter=filter;pageOffset=offset
 const title={tasks:'Tasks',library:'Library',projects:'Projects',archive:'Archive',folderList:'Folder contents',related:'Connections'}[mode]
 const nodes=[...S.nodes.values()]
 let data=nodes,tabs='',html=''
 if(mode==='tasks'){
  data=nodes.filter(n=>n.type==='task').sort((a,b)=>(a.due||'z').localeCompare(b.due||'z'))
  const late=n=>n.status!=='done'&&n.due&&n.due<today()
  html=progress(data)
  tabs=[['','All'],['open','To do'],['doing','In progress'],['done','Done'],['late','Overdue']].map(([k,t])=>btn('taskFilter',t,'',k,k===filter?'current':'')).join('')
  if(filter)data=data.filter(n=>filter==='late'?late(n):n.status===filter)
 }else if(mode==='library'){
  tabs=[['','All'],...Object.entries(types),['pinned','Pinned']].map(([k,t])=>btn('libFilter',t,'',k,k===filter?'current':'')).join('')
  if(filter)data=data.filter(n=>filter==='pinned'?n.pinned:n.type===filter)
 }else if(mode==='projects')data=nodes.filter(n=>n.type==='project')
 else if(mode==='archive')data=w.items.filter(n=>n.archived)
 else if(mode==='folderList')data=nodes.filter(n=>n.parent===root)
 else if(mode==='related')data=(S.links.get(root)||[]).map(x=>S.nodes.get(x.id)).filter(Boolean)
 if(mode!=='tasks')data.sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||a.title.localeCompare(b.title))
 const extra=mode==='tasks'?action('new','New task','plus','task',true):mode==='projects'?action('new','New project','plus','project',true)+btn('importCreative','Import creative','orbit','','subtle'):mode==='library'?action('create','Create','plus','',true)+btn('sources','Sources','hard-drive','','subtle'):''
 const heading=`<div class="between"><h1>${title}</h1><div class="row">${extra}</div></div>`
 html=heading+(tabs?'<div class="tabs">'+tabs+'</div>':'')+html
 html+=cap(data.length+' '+(data.length===1?'item':'items'),btn('search','Search','search','','mini'))
 const each=n=>mode==='tasks'?taskRow(n):mode==='archive'?item('restore',n.id,'archive-restore',n.title,types[n.type],'Restore'):mode==='projects'?nodeRow(n)+progress(nodes.filter(x=>x.parent===n.id&&x.type==='task')):nodeRow(n)
 html+=list(data.slice(offset,offset+80).map(each).join('')||empty('No items here yet.'))
 if(data.length>80)html+='<div class="between">'+(offset?btn('prevPage','Previous','chevron-left'):'')+'<small>'+Math.min(offset+1,data.length)+'–'+Math.min(offset+80,data.length)+'</small>'+(offset+80<data.length?btn('nextPage','Next','chevron-right'):'')+'</div>'
 A.prevPage=()=>browse(mode,filter,root,Math.max(0,offset-80));A.nextPage=()=>browse(mode,filter,root,offset+80)
 if(mode==='library')html+='<hr><div class="actions">'+btn('projects','Projects','orbit')+btn('archiveView','Archive','archive')+'</div>'
 panel(title,mode==='tasks'?'list-checks':'library',html,{mode})
}
function bookmarks(){
 const dest=scene.returnTo||scene.camera
 const h=field('place','Name this view','','maxlength="80" placeholder="A place to come back to"')+action('saveMark','Save view','bookmark','',true)+cap('Saved views')+list(w.marks.filter(m=>!m.archived).map(m=>'<div class="row">'+item('jump',m.id,'map-pin',m.title,Math.round(m.camera.z*100)+'% zoom')+btn('deleteMark','','trash-2',m.id,'quiet')+'</div>').join('')||empty('Pan and zoom the map, then save its position here.'))
 A.saveMark=()=>{const title=$('#place').value.trim();if(!title)return $('#place').focus();w.marks.push(touch({id:uid(),title,camera:{...dest}}));record('Bookmarked',title,null,false);bookmarks()}
 panel('Spatial bookmarks','bookmark','<h1>Bookmarks</h1>'+h,{mode:'marks'})
}
function historyView(){
 panel('Activity','history','<div class="between"><h1>Activity</h1>'+btn('clearHistory','Clear','trash-2','','mini quiet')+'</div>'+cap('On this device')+list(w.log.map(e=>S.nodes.has(e.id)?item('open',e.id,symbols[S.nodes.get(e.id).type],e.title,e.action+'  ·  '+pretty(e.time)):'<div class="block wrap"><strong>'+esc(e.title)+'</strong><small>'+esc(e.action)+'  ·  '+pretty(e.time)+'</small></div>').join('')||empty('Activity will appear here.')),{mode:'history'})
}
function sources(){
 const html='<h1>Local sources</h1><p>Only files and applications you select are accessible. Previews are read-only.</p><div class="actions">'+action('connect','Folder','folder-plus','folder',true)+action('connect','File','file-plus-2','file')+(platform!=='Browser'?action('connect','App','app-window','app'):'')+'</div>'+
 cap('This device  ·  '+platform)+w.sources.map(s=>{
  const c=S.cache.get(s.id)
  const status=S.scans.has(s.id)?'Indexing…':S.errors.get(s.id)||(s.kind==='app'?'Launch shortcut':c?c.entries.length+' indexed, '+c.skipped+' skipped'+(c.partial?' · Limited':'')+'  ·  '+pretty(c.checked):'Waiting for index')
  return '<div class="block">'+item('open',s.id,symbols[s.kind],s.title,status)+'<div class="row">'+(s.kind!=='app'?btn('refresh','Refresh','refresh-cw',s.id,'mini'):'')+btn('disconnect','Disconnect','unlink-2',s.id,'mini quiet')+'</div></div>'
 }).join('')+(!w.sources.length?empty('Connect a folder to create its constellation.'):'')+cap('Indexing')+toggle('excerpts','Index short text excerpts','Include the beginning of supported text files in local search.')+
 '<p class="notice">Hidden entries and node_modules are skipped. Each folder is limited to '+(platform==='Windows'?'6,000':'4,000')+' items. Refresh picks up provider changes while NEXUS is open.</p>'
 panel('Sources','hard-drive',html,{mode:'sources'})
}
async function attach(src){
 if(!src)return
 const at=anchor
 closeModal();closePanel(false);w.sources.push(src);w.positions[src.id]=at||freePoint();anchor=null
 await record('Connected',src.title,src.id)
 if(src.kind!=='app')await refresh(src.id,true)
 if(S.nodes.has(src.id))detail(src.id)
}
async function connect(kind){
 if(kind==='app'&&platform==='Android'){
  const apps=await call('apps')
  popup('Choose an application','app-window',field('appFind','Search installed apps','','autofocus')+'<div id="apps"></div>','apps')
  const show=()=>$('#apps').innerHTML=list(apps.filter(x=>x.title.toLowerCase().includes($('#appFind').value.toLowerCase())).map(x=>item('bind',x.package,'app-window',x.title,x.package)).join('')||empty('No matching applications.'))
  $('#appFind').oninput=show;show();return
 }
 return attach(await call(kind==='app'?'pickApp':kind==='folder'?'pickFolder':'pickFile'))
}
function disconnect(id){
 const src=w.sources.find(s=>s.id===id);if(!src)return
 confirmBox('Disconnect '+src.title+'?','Remove its permission and cached index from this device. Original files will stay where they are.','Disconnect',async()=>{
  await call('forget',{token:id});await db.drop('cat:'+id);S.cache.delete(id);S.errors.delete(id)
  w.sources=w.sources.filter(s=>s.id!==id)
  const from=k=>k===id||k.startsWith(id+':')
  for(const n of w.items)n.links=n.links.filter(k=>!from(k))
  for(const k in w.localLinks)if(from(k))delete w.localLinks[k];else w.localLinks[k]=w.localLinks[k].filter(x=>!from(x))
  for(const k in w.positions)if(from(k))delete w.positions[k]
  closePanel();await record('Disconnected',src.title);indicator();sources()
 })
}
const commands=[
 ['create','Create a star','plus'],['newNote','New note','file-text'],['newTask','New task','circle-check'],['newProject','New project','orbit'],['importCreative','Import creative project','orbit'],['newIdea','New idea','lightbulb'],
 ['library','Browse library','library'],['projects','Manage projects','folder-kanban'],['tasks','Track tasks','list-checks'],['marks','Spatial bookmarks','bookmark'],['history','Activity history','history'],
 ['folder','Link a folder','folder-plus'],['file','Link a file','file-plus-2'],...(platform!=='Browser'?[['app','Link an application','app-window']]:[]),
 ['sources','Manage sources','hard-drive'],['filters','Filter stars','sliders-horizontal'],['ask','Ask NEXUS offline','sparkles'],['fit','Fit all stars','scan'],['spaces','Switch workspace','layers'],['sync','Sync and backups','lock-keyhole'],['settings','Settings','settings-2'],['archiveView','Restore archived stars','archive'],['help','Keyboard and gestures','keyboard']]
function palette(initial='',linkId=''){
 if(editing)saveEditor()
 const searching=initial.startsWith('>')
 const html=`<div class="field">${icon(linkId?'link-2':searching?'command':'search')}<input autofocus id="find" autocomplete="off" aria-label="Search" placeholder="${linkId?'Link a star…':'Search or type > for commands'}" value="${esc(initial)}">${btn('cancel','','x')}</div><div class="results" id="results"></div>`
 popup('Search your universe','search',html,'search',true)
 const input=$('#find'),results=$('#results');input.focus();input.setSelectionRange(initial.length,initial.length)
 let serial=0,sel=0
 const show=async()=>{
  const seq=++serial,q=input.value.trim(),cmd=q.startsWith('>')&&!linkId
  let html=''
  if(cmd)html=cap('Commands')+list(commands.filter(([,t])=>t.toLowerCase().includes(q.slice(1).trim().toLowerCase())).map(([a,t,i])=>item(a,'',i,t)).join('')||empty('No matching commands.'))
  else{
   let ids=await query(q,100);if(seq!==serial||!results.isConnected)return
   if(linkId){
    const links=(S.links.get(linkId)||[]).filter(x=>x.reason==='Manual').map(x=>x.id)
    if(!q)ids=[...new Set([...links,...ids])]
    ids=ids.filter(k=>k!==linkId)
    html=cap('Manual links  ·  '+links.length)+list(ids.map(k=>{const n=S.nodes.get(k);return n?item('linkTo',k,links.includes(k)?'check':'plus',n.title,types[n.type],links.includes(k)?'Remove':'Link'):''}).join('')||empty('No matching stars.'))
   }else{
    html=cap(q?'Search results':'Recent stars',btn('commands','Commands','command','','mini'))+list(ids.slice(0,q?80:7).map(k=>nodeRow(S.nodes.get(k))).join('')||empty('No matching stars. Try a different phrase.'))
    html+='<hr><p>Use <code>#tag</code>, <code>type:note</code>, <code>is:done</code> or <code>is:pinned</code></p>'
   }
  }
  results.innerHTML=html;sel=0;results.querySelector('.item')?.classList.add('selected')
 }
 A.linkTo=async k=>{
  const a=S.nodes.get(linkId),b=S.nodes.get(k)
  if(!a||!b)return
  const linked=a.links.includes(k)||b.links.includes(linkId)
  const patch=(n,id,add)=>{
   n.links=n.links.filter(k=>k!==id);if(add)n.links.push(id)
   if(n.rev)touch(n);else{w.localLinks??={};w.localLinks[n.id]=n.links}
  }
  patch(a,k,!linked);if(b.links.includes(linkId))patch(b,linkId,false)
  await record(linked?'Unlinked':'Linked',a.title+' × '+b.title,linkId)
  closeModal();detail(linkId,false);toast(linked?'Manual connection removed':'Stars connected')
 }
 input.oninput=show;input.onkeydown=e=>{
  const rows=results.querySelectorAll('.item');if(!rows.length)return
  if(e.key==='Enter'){e.preventDefault();rows[sel]?.click()}
  if(['ArrowDown','ArrowUp'].includes(e.key)){
   e.preventDefault();rows[sel]?.classList.remove('selected');sel=(sel+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length
   rows[sel].classList.add('selected');rows[sel].scrollIntoView({block:'nearest'})
  }
 }
 show()
}
function toggle(key,label,description){
 return `<div class="block between"><div class="flex"><h3>${esc(label)}</h3><p>${esc(description)}</p></div><button class="switch" role="switch" aria-label="${esc(label)}" aria-checked="${w.options[key]}" data-a="option" data-k="${key}"></button></div>`
}
function settings(){
 const h='<h1>Settings</h1><p>'+esc(w.title)+'  ·  '+platform+'  ·  NEXUS 1.1.0-rc1</p>'+cap('Workspace')+
 list(item('spaces','','layers','Workspaces',spaces.length+' local workspace'+(spaces.length===1?'':'s'))+item('sources','','hard-drive','Local sources',w.sources.length+' connected')+item('sync','','lock-keyhole','Sync and backups','Encrypted workspace files')+item('archiveView','','archive','Archive','Restore hidden stars'))+
 cap('Appearance')+toggle('motion','Orbital movement','Animate stars and camera transitions.')+toggle('labels','Star labels','Show names on the map.')+toggle('automatic','Automatic connections','Connect shared tags and [[references]].')+toggle('showDone','Completed tasks','Keep finished tasks visible on the map.')+
 select('quality','Visual quality',[['auto','Adaptive'],['low','Battery saver'],['high','High detail']],w.options.quality)+
 '<small>'+esc(scene.stats?.renderer||'Adaptive')+'  ·  Adaptive mode lowers resolution on slow frames.</small>'+
 cap('About')+list(item('help','','keyboard','Controls and shortcuts')+item('privacy','','shield-check','Privacy and licenses'))+
 (w.items.some(n=>n.starter&&!n.archived)?'<hr>'+btn('clean','Archive example stars','archive','','quiet'):'')
 panel('Preferences','settings-2',h,{mode:'settings'})
}
function workspaceMenu(){
 popup('Workspaces','layers',list(spaces.map(x=>item('switch',x.id,'orbit',x.title,'',x.id===w.id?'Current':'')).join(''))+cap('Manage')+
 field('spName','Workspace name','','placeholder="A new workspace" maxlength="65"')+'<div class="actions">'+action('addSpace','Create blank','plus','',true)+btn('renameSpace','Rename current','pencil')+'</div>','spaces')
}
function filters(){
 popup('Filter the map','sliders-horizontal',list(Object.entries(types).map(([t,name])=>item('filter',t,symbols[t],name,'',S.filter.has(t)?'Selected':String([...S.nodes.values()].filter(n=>n.type===t).length),S.filter.has(t)?'on':'')).join(''))+'<div class="actions">'+action('cancel','Show map','check','',true)+btn('clearFilters','Reset')+'</div>','filters')
}
function help(){
 const rows=[['Click or tap','Inspect a star and its connections'],['Drag background','Pan the map'],['Wheel or pinch','Zoom around your pointer or fingers'],['Drag a star','Move it. On touch, hold briefly first.'],['Double-tap empty sky','Create a star at this location'],['Ctrl K  /  Ctrl P','Search  /  Run a command'],['Ctrl N  /  Ctrl S','New note  /  Save a note'],['+  −  0','Zoom in, out, or fit all stars'],['Esc  /  Android Back','Close the current layer'],['Arrow keys  /  Enter','Move the focused map or open its nearest star'],['[[Title]]','Connect a note to a matching title'],['#tag  type:task','Filter search by tags or type']]
 panel('Field guide','keyboard','<h1 class="serif">Find your way</h1>'+rows.map(([a,b])=>'<div class="block"><h3>'+esc(a)+'</h3><p>'+esc(b)+'</p></div>').join('')+'<div class="actions">'+action('commands','Command palette','command')+'</div>',{mode:'help'})
}
function privacy(){
 panel('About NEXUS','shield-check','<h1>Local by design</h1><p>Notes, activity, attachments and local indexes are stored in your device profile. Device storage protection applies. Workspace transfers are encrypted separately.</p><p>Access begins with your file or application picker. Disconnect a source to clear its permission and cached index. Titles in activity history can be cleared separately. Linked originals stay on this device.</p><p>The bundled MiniLM model runs on this device only when you ask. It ranks passages. No cloud account, analytics or remote assistant is used.</p>'+cap('Credits and licenses')+list(['inter','instrument-serif','ibm-plex-mono','lucide-static','markdown-it','pdfjs-dist','onnx','minilm','webview2','webview2-notice','entities','linkify-it','mdurl','punycode.js','uc.micro','argparse'].map(n=>item('license',n,'book-open',n)).join('')),{mode:'privacy'})
}
function ask(){
 panel('On-device intelligence','sparkles','<h1 class="serif">Ask your universe</h1><p>Find passages related by meaning, even when the words differ. The English MiniLM model runs offline on this device.</p>'+field('askText','What are you looking for?','','placeholder="Where did I write about the ocean?" maxlength="350"')+'<div class="actions">'+action('answer','Find passages','sparkles','',true)+'</div><div id="answer"></div><p class="notice">Ranks up to '+(platform==='Android'?50:96)+' likely matches by meaning. Answers are excerpts with links to their sources. No prompts leave this device.</p>',{mode:'ask'})
 $('#askText').focus();$('#askText').onkeydown=e=>{if(e.key==='Enter')run('answer')}
}
function answer(){
 const q=$('#askText').value.trim(),box=$('#answer')
 if(!q)return $('#askText').focus()
 const words=q.toLowerCase().split(/\s+/).filter(x=>x.length>3)
 const rows=[...S.nodes.values()].map(n=>{
  const body=(n.body||n.snippet||'').trim(),text=[n.title,...(n.tags||[]),body.slice(0,720)].join(' ')
  return {id:n.id,text,excerpt:body.slice(0,290),score:words.filter(x=>text.toLowerCase().includes(x)).length,updated:n.updated||0}
 }).sort((a,b)=>b.score-a.score||b.updated-a.updated).slice(0,platform==='Android'?50:96)
 if(!rows.length){box.innerHTML=empty('Create or link a star to search.');return}
 const seq=++assistantSeq
 if(!askWorker)askWorker=new Worker('./assistant.js')
 box.innerHTML=empty('Loading the local model…')
 askWorker.onerror=()=>{box.innerHTML=empty('Local model unavailable on this renderer. Try universal search.');askWorker?.terminate();askWorker=null}
 askWorker.onmessage=({data:d})=>{
  if(seq!==d.id||!box.isConnected)return
  if(d.error){box.innerHTML=empty('Local model unavailable. '+d.error)+btn('search','Open search','search');return}
  if(d.progress){box.innerHTML=empty('Reading '+d.progress+' of '+rows.length+' stars…');return}
  box.innerHTML=cap('Related passages')+d.rank.map(r=>{
   const n=S.nodes.get(r.id);if(!n)return ''
   return '<div class="block">'+nodeRow(n,'Semantic match')+(r.excerpt?'<p class="wrap">'+esc(r.excerpt)+'</p>':'')+'</div>'
  }).join('')
  S.semantic=true
 }
 askWorker.postMessage({id:seq,text:q,rows})
}
async function syncView(){
 const ws=w,has=await db.get('recovery:'+w.id)
 if(w!==ws)return
 const h='<h1 class="serif">Sync your universe</h1><p>Keep a shared encrypted file on a drive or a provider you trust. Review and merge changes each time you sync.</p>'+
 cap('Workspace file')+list(item('transfer','save','download','Export encrypted copy','Start here on your first device')+item('transfer','load','upload','Import or merge','Open a copy on another device')+item('transfer','exchange','refresh-cw','Sync with file','Merge both ways and update the selected file')+(has?item('recovery','','rotate-ccw','Save recovery copy','Encrypted file from before the last write'):''))+
 '<p class="notice">Includes notes, tasks, projects (including creative project references), archived items, manual links between personal stars, positions and bookmarks. File contents, device shortcuts, permissions and activity stay local. Reconnect local sources separately.</p>'+
 cap('How it works')+'<p>Export once, then import on your other device. Use Sync with file on each device in turn. Wait for your storage provider to finish copying the latest version first. Conflicting edits are preserved as separate copies.</p><p>AES-GCM encryption protects the transfer file. Use a strong unique passphrase and keep it safe. There is no password reset.</p>'
 panel('Sync and backups','lock-keyhole',h,{mode:'sync'})
}
// Review covers personal data, grants, local positions and history, not the
// independently animated camera. Refuse stale reviews rather than replace a
// newer local edit with an older async merge result.
function reviewState(x){return JSON.stringify([x.id,x.title,x.items,x.marks,x.positions,x.sources||[],x.localLinks||{},x.options||{},x.log||[]])}
async function transfer(mode){
 if(activeJob)return
 let file=null
 if(mode==='load'){const text=await call('load');if(!text)return;file={text}}
 if(mode==='exchange'){file=await call('openExchange');if(!file)return}
 exchangeToken=file?.token||null
 const ws=w
 const label=mode==='save'?'Export encrypted copy':mode==='load'?'Unlock and review':'Review sync'
 const formatWarning=mode==='save'&&requiresV2(portable(ws))?'<p class="notice">This export includes conflict lineage (NEXUS/2). Update all devices before importing it; older versions cannot unlock this copy. Your existing encrypted files remain unchanged.</p>':''
 popup(label,'lock-keyhole','<p>'+esc(file?.title||ws.title)+'</p>'+formatWarning+field('password','Passphrase · at least 12 characters','','type="password" minlength="12" autocomplete="off" autofocus')+(mode==='save'?field('repeat','Confirm passphrase','','type="password" autocomplete="off"'):'')+'<div class="actions">'+action('unlock',label,'lock-keyhole','',true)+btn('cancel','Cancel')+'</div><p id="transferMessage"></p>','password')
 A.unlock=async()=>{
  if(activeJob)return
  const pass=$('#password').value
  if(pass.length<12)throw new Error('Use at least 12 characters.')
  if(mode==='save'&&pass!==$('#repeat').value)throw new Error('The passphrases do not match.')
  const msg=$('#transferMessage');msg.textContent='Working locally…';activeJob=true
  try{
   if(mode==='save'){
    const text=await seal(portable(ws),pass)
    if(!msg.isConnected)return
    if(await call('save',{name:safeName(ws.title)+'.nexus',text})){closeModal();toast('Encrypted export saved');record('Exported',ws.title,null,false)}
    return
   }
   const remote=await unseal(file.text,pass)
   if(!msg.isConnected||w!==ws)return
   const found=spaces.find(s=>s.id===remote.id)
   if(mode==='exchange'&&remote.id!==ws.id)throw new Error('Switch to this workspace or use Import first.')
   const base=found?(remote.id===ws.id?ws:await db.get('space:'+remote.id)):{...blank(remote.title),id:remote.id}
   const reviewed=reviewState(base)
   const requireCurrent=async()=>{
    if(w!==ws)throw new Error('Workspace changed during review. Reopen the file.')
    if(base===ws){if(reviewState(ws)!==reviewed)throw new Error('Local workspace changed during review. Reopen the file.')}
    else if(found){const latest=await db.get('space:'+remote.id);if(!latest||reviewState(latest)!==reviewed)throw new Error('Local workspace changed during review. Reopen the file.')}
    else if(spaces.some(s=>s.id===remote.id))throw new Error('Workspace already exists. Reopen the file.')
   }
   const {result,stats}=await merge(base,remote);if(!msg.isConnected||w!==ws)return
   await requireCurrent();if(!msg.isConnected||w!==ws)return
   const sourceFormat=JSON.parse(file.text).format,upgrading=mode==='exchange'&&sourceFormat==='NEXUS/1'&&requiresV2(portable(result))
   const title=upgrading?'Apply and upgrade file':mode==='exchange'?'Apply and update file':found?'Merge changes':'Import workspace'
   const upgradeWarning=upgrading?'<p class="notice">This updates the selected encrypted file to NEXUS/2 so distinct conflict branches can be tracked. Older NEXUS versions cannot unlock the upgraded file. Update both devices first. This device saves an exact encrypted recovery copy before writing.</p>':''
   popup('Review changes','shield-check','<h2 class="wrap">'+esc(remote.title)+'</h2><p>'+stats.added+' new  ·  '+stats.updated+' updated  ·  '+stats.conflicts+' conflict copies</p><p class="notice">'+(mode==='exchange'?'Writes the merged version back to your encrypted file and saves a recovery copy on this device.':'The original file remains untouched.')+'</p>'+upgradeWarning+'<div class="actions">'+action('applySync',title,'check','',true)+btn('cancel','Cancel')+'</div>','review')
   A.applySync=async()=>{
    if(activeJob||w!==ws)return
    activeJob=true;applyingSync=true
    let fileCommitted=false
    try{
     await requireCurrent()
     if(mode==='exchange'){
      const text=await seal(portable(result),pass,{minimumFormat:sourceFormat})
      await requireCurrent()
      await db.put('recovery:'+ws.id,file.text)
      await requireCurrent()
      await call('commitExchange',{token:file.token,text})
      fileCommitted=true
     }
     await requireCurrent()
     if(base===ws){result.camera=ws.camera;result.sources=ws.sources;result.options=ws.options}
     // Activate rechecks the old workspace after its final local save and
     // before switching. Append a new workspace only within this guard.
     await activate(result,async()=>{await requireCurrent();if(!found)spaces.push({id:result.id,title:result.title})})
     await record(mode==='exchange'?'Synced':'Imported',result.title,null,false)
     toast('Workspace saved · '+stats.conflicts+' conflict copies')
    }catch(e){
     closeModal()
     if(mode==='exchange')await syncView()
     if(fileCommitted)throw new Error('The shared file was updated, but local changes could not be safely applied. Reopen the file; the original encrypted recovery copy is available.')
     throw e
    }finally{activeJob=false;applyingSync=false;A.applySync=null;if(!over())for(const e of $$('header,nav,footer,#panel,#mobile-tools,#map'))e.inert=false}
   }
  }finally{activeJob=false;msg.textContent=''}
 }
}
function goBack(){
 if(editing){const id=current;flush();detail(id,false);return}
 const b=backstack.pop()
 if(b?.id)detail(b.id,false)
 else if(b?.view)run(b.view)
 else closePanel()
}
Object.assign(A,{
 home:()=>{closeModal();closePanel(false);scene.fly({x:0,y:0,z:1})},
 cancel:dismiss,close:()=>closePanel(),back:goBack,
 fit:()=>{closeModal();closePanel(false);scene.fit()},in:()=>scene.zoom(1.36),out:()=>scene.zoom(.735),
 search:()=>palette(),commands:()=>palette('>'),tag:k=>palette('#'+k),link:id=>palette('',id),
 open:id=>{closeModal();detail(id)},reveal:id=>{closePanel(false);ensure(id);scene.reveal(id)},
 explore:id=>{const pts=scene.points.filter(p=>p.id===id||p.n.parent===id);closePanel(false);scene.fit(pts,true)},
 native:async id=>{const n=S.nodes.get(id);if(!n)return;await call(n.type==='app'?'launch':'open',{token:n.token||id});record('Launched',n.title,id,false)},
 sync:syncView,transfer,recovery:async()=>call('save',{name:safeName(w.title)+'-recovery.nexus',text:await db.get('recovery:'+w.id)}),
 sources,connect,disconnect,bind:async k=>attach(await call('bindApp',{token:k})),refresh:id=>refresh(id.split(':')[0],true),
 folder:()=>connect('folder'),file:()=>connect('file'),app:()=>connect('app'),
 importCreative:()=>chooseCreative(),locateCreative:id=>chooseCreative(id),
 create:()=>createMenu(),new:k=>create(k),newNote:()=>create('note'),newTask:()=>create('task'),newProject:()=>create('project'),newIdea:()=>create('idea'),addTask:id=>create('task','Untitled',id),addNote:id=>create('note','Untitled',id),
 edit,doneEditing:id=>{flush();detail(id,false)},
 togglePreview:(k,el)=>{
  const area=$('#editor'),out=$('#rendered')
  area.hidden=!area.hidden;out.hidden=!area.hidden;out.innerHTML=area.hidden?md(area.value):''
  el.innerHTML=icon(area.hidden?'pencil':'eye')+(area.hidden?'Write':'Preview')
 },
 format:k=>{
  const el=$('#editor');if(el.hidden)$('[data-a=togglePreview]').click()
  const [before,after]=({bold:['**','**'],italic:['*','*'],heading:['## ',''],check:['- [ ] ',''],quote:['> ',''],wiki:['[[',']]']})[k]
  const a=el.selectionStart,b=el.selectionEnd,text=el.value.slice(a,b)
  const prefix=(!after&&a&&el.value[a-1]!=='\n'?'\n':'')+before
  el.setRangeText(prefix+text+after,a,b,'end');el.focus();el.setSelectionRange(a+prefix.length,a+prefix.length+text.length);changed()
 },
 exportNote:async id=>{saveEditor();const n=S.nodes.get(id);if(await call('save',{name:safeName(n.title)+'.md',text:n.body}))toast('Markdown exported')},
 toggleDone:id=>{const n=S.nodes.get(id);n.status=n.status==='done'?'open':'done';touch(n);record(n.status==='done'?'Completed':'Reopened',n.title,id);if(view==='tasks')browse('tasks',modeFilter);else if(current)detail(current,false)},
 tick:k=>{
  const n=S.nodes.get(current),line=Number(k)
  if(!n?.rev||!Number.isInteger(line)||line<0)return
  const lines=n.body.split('\n');if(!checklistLine.test(lines[line]||''))return
  lines[line]=lines[line].replace(checklistLine,(whole,before,value)=>before+'['+(value===' '?'x':' ')+']')
  n.body=lines.join('\n')
  touch(n);record('Updated checklist',n.title,n.id);detail(n.id,false)
 },
 wiki:title=>{const n=[...S.nodes.values()].find(n=>n.title.toLowerCase()===title.toLowerCase());if(n)detail(n.id);else create('note',title)},
 pin:id=>{const n=S.nodes.get(id);n.pinned=!n.pinned;touch(n);record(n.pinned?'Pinned':'Unpinned',n.title,id);detail(id,false)},
 archive:id=>{
  flush();const n=S.nodes.get(id);if(!n?.rev)return
  n.archived=true;touch(n);closePanel();record('Archived',n.title,id);toast('Archived · Restore from Settings')
 },
 restore:id=>{const n=w.items.find(n=>n.id===id);n.archived=false;touch(n);record('Restored',n.title,n.id);browse('archive')},
 clean:()=>confirmBox('Archive example stars?','This also archives examples you have edited. All can be restored in Settings.','Archive examples',()=>{
  for(const n of w.items)if(n.starter&&!n.archived){n.archived=true;touch(n)}
  record('Archived','Example stars');closePanel();toast('Example stars archived')
 }),
 library:()=>browse('library'),tasks:()=>browse('tasks'),projects:()=>browse('projects'),archiveView:()=>browse('archive'),
 folderList:id=>browse('folderList','',id),related:id=>browse('related','',id),
 taskFilter:k=>browse('tasks',k),libFilter:k=>browse('library',k),
 marks:bookmarks,jump:id=>{const m=w.marks.find(m=>m.id===id);closePanel(false);scene.fly(m.camera)},
 deleteMark:id=>{const m=w.marks.find(m=>m.id===id);m.archived=true;touch(m);persist();bookmarks()},
 history:historyView,clearHistory:()=>confirmBox('Clear history?','Remove the activity list on this device. Your stars stay in place.','Clear history',()=>{w.log=[];persist();historyView()}),
 settings,help,privacy,license:async k=>{const t=await (await fetch('licenses/'+k+'.txt')).text();popup(k,'book-open','<pre>'+esc(t)+'</pre>','license')},
 filters,filter:k=>{if(S.filter.has(k))S.filter.delete(k);else S.filter.add(k);apply();filters()},
 clearFilters:()=>{S.filter.clear();w.options.showDone=true;persist();apply();closeModal()},
 spaces:workspaceMenu,switch:async id=>{if(id===w.id)return closeModal();await activate(await db.get('space:'+id));toast('Switched to '+w.title)},
 addSpace:async()=>{const t=$('#spName').value.trim();if(!t)return $('#spName').focus();const n=blank(t);spaces.push({id:n.id,title:n.title});await activate(n)},
 renameSpace:()=>{const t=$('#spName').value.trim();if(!t)return $('#spName').focus();w.title=t;spaces.find(n=>n.id===w.id).title=t;record('Renamed workspace',t);closeModal()},
 option:async(k,el)=>{
  w.options[k]=!w.options[k];el.setAttribute('aria-checked',String(w.options[k]));options();rebuild();persist()
  if(k==='excerpts'){
   askWorker?.terminate();askWorker=null
   if(!w.options.excerpts){for(const [id,c] of S.cache){c.entries.forEach(n=>n.snippet='');await db.put('cat:'+id,c)}rebuild()}
   refreshAll()
  }
 },
 ask,answer
})
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-a]')
 if(b&&!b.disabled){
  if(over()&&modal==='search'&&b.classList.contains('item')&&b.dataset.a!=='linkTo')closeModal()
  run(b.dataset.a,b.dataset.k||'',b)
 }else if(e.target===veil||e.target===$('#shade'))dismiss()
})
document.addEventListener('input',e=>{if(editing&&pane.contains(e.target))changed()})
document.addEventListener('change',e=>{
 if(applyingSync)return
 const id=e.target.id,v=e.target.value
 if(id==='quality'){w.options.quality=v;scene.slow=false;options();persist()}
 else if(id==='task-status'||id==='task-due'){
  const n=S.nodes.get(current);if(!n?.rev)return;n[id==='task-status'?'status':'due']=v;touch(n);record('Updated task',n.title,n.id)
 }
})
document.addEventListener('keydown',e=>{
 const k=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey
 if(applyingSync){
  if(k==='escape'||mod&&['k','p','n','s'].includes(k))e.preventDefault()
  // Do not block ordinary browser/system navigation; only app shortcuts.
  return
 }
 if(k==='escape'){e.preventDefault();dismiss();return}
 if(k==='tab'&&(over()||active())){
  const scope=over()?dialog:pane,items=[...scope.querySelectorAll('button,input,textarea,select')].filter(x=>x.offsetWidth&&!x.disabled)
  if(items.length&&((e.shiftKey&&document.activeElement===items[0])||(!e.shiftKey&&document.activeElement===items.at(-1)))){e.preventDefault();items[e.shiftKey?items.length-1:0].focus()}
 }
 if(k==='enter'&&over()&&modal==='password'){e.preventDefault();run('unlock');return}
 if(mod&&k==='s'){e.preventDefault();if(editing)saveEditor();else if(!over())run('sync');return}
 if(mod&&['k','p','n'].includes(k)){
  e.preventDefault()
  if(over()&&modal!=='search')return
  if(k==='n')create('note');else palette(k==='p'?'>':'')
  return
 }
 if(over()||active()||e.target.matches('input,textarea,select'))return
 const a=({'+':'in','=':'in','-':'out','0':'fit','/':'search','?':'help'})[k]
 if(a){e.preventDefault();run(a)}
})
document.addEventListener('visibilitychange',()=>{if(w){if(document.hidden){saveEditor();persist()}else refreshAll()}})
window.addEventListener('pagehide',()=>{if(w){saveEditor();persist()}})
events.addEventListener('change',e=>schedule(e.detail))
events.addEventListener('resume',()=>{if(w)refreshAll()})
async function start(){
 $$('[data-i]').forEach(el=>el.outerHTML=icon(el.dataset.i))
 $$('button[aria-label]').forEach(b=>b.title=b.getAttribute('aria-label'))
 scene=S.scene=new Scene({
  select:id=>run('open',id),create:at=>{if(!applyingSync)createMenu(at)},
  camera:c=>{if(w&&!applyingSync){w.camera=c;persist()}},
  move:(id,p)=>{if(applyingSync)return;w.positions[id]=p;const n=S.nodes.get(id);if(n.rev)touch(n);record('Moved',n.title,id)}
 })
 try{
  worker=new Worker('./worker.js',{type:'module'})
  worker.onmessage=({data})=>{if(data.seq){S.queries.get(data.seq)?.(data.ids);S.queries.delete(data.seq)}else loaded(data)}
  worker.onerror=()=>{worker.terminate();worker=null;for(const f of S.queries.values())f([]);S.queries.clear();if(w)rebuild()}
 }catch(e){worker=null}
 await db.connect()
 const meta=await db.get('spaces'),initial=meta?await db.get('space:'+meta.current):seed()
 spaces=meta?.list||[{id:initial.id,title:initial.title}]
 await activate(initial)
 setInterval(refreshAll,platform==='Browser'?12000:platform==='Android'?60000:90000)
}
start().catch(e=>{fail(e);$('#boot').textContent='Startup failed. '+e.message})

export const uid=()=>crypto.randomUUID().replaceAll('-','')
export const today=()=>{let d=new Date();return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)}
export const types={project:'Project',note:'Note',idea:'Idea',task:'Task',folder:'Folder',file:'File',app:'Application'}
export const symbols={project:'orbit',note:'file-text',idea:'lightbulb',task:'circle',folder:'folder',file:'file',app:'app-window'}
export function touch(item){
 const heads=item.resolution?.heads||[];delete item.resolution;delete item.copyAdvance
 item.history=[...new Set([item.rev,...heads,...(item.history||[])].filter(Boolean))].slice(0,80)
 item.rev=uid();item.updated=Date.now();return item
}
export function make(type,title,props={}){
 return touch({id:uid(),type,title,body:'',tags:[],parent:'',status:'open',due:'',links:[],created:Date.now(),...props})
}
export function blank(title){
 return {id:uid(),title,items:[],marks:[],sources:[],positions:{},log:[],camera:null,options:{automatic:true,excerpts:false,motion:!matchMedia('(prefers-reduced-motion: reduce)').matches,labels:true,quality:'auto',showDone:true}}
}
export function seed(){
 const w=blank('Personal')
 const samples=[
 ['project','Atlas',-17,-23,'A field guide to the places, ideas and small discoveries that stay with us.','studio',null],
 ['note','Field notes',-175,-119,'## The quiet hour\n\nBefore the first ferry leaves, everything is silver. I want to keep that feeling in the opening sequence of [[Atlas]].\n\n> Travel is a way of learning to look again.\n\n- [x] Record the shoreline\n- [ ] Photograph the morning fog\n- [ ] Write a short introduction','travel',0],
 ['idea','The blue hour',112,-151,'Pair the stillness of dawn with a single recording from [[Sound journal]].','light',0],
 ['task','Choose the cover',130,75,'Review the contact sheet and pick one image with room for a title.','print',0],
 ['task','Edit the introduction',-129,110,'Use [[Field notes]] as a starting point.','writing',0],
 ['note','Visual language',-226,8,'## A quieter page\n\nA large margin, a fine rule, a single photograph. Leave enough space for the reader.','design',0],
 ['project','Observatory',-411,-167,'An ongoing collection of places to see the night sky.','research'],
 ['note','Lunar calendar',-515,-250,'Track the next clear moonless evening. Add dates to the observing log.','sky',6],
 ['idea','Night walks',-311,-295,'A walking route after dark, inspired by [[The blue hour]].','travel',6],
 ['task','Pack the tripod',-550,-75,'Remember the quick release plate.','gear',6],
 ['note','Dark sites',-376,-44,'Look beyond the ridge where the city lights recede.','sky',6],
 ['project','Studio',384,-103,'Ideas and experiments in photography, sound and print.','studio'],
 ['note','Sound journal',277,-229,'Wind in the pines. A train in the distance. The tick of a cooling camera.','audio',11],
 ['idea','Slow cinema',485,-248,'Hold the shot long enough for something unexpected to happen.','film',11],
 ['task','Scan negatives',534,-52,'Archive the last roll of film.','photo',11],
 ['note','Print tests',323,41,'Compare two uncoated papers and the warm cotton stock.','print',11],
 ['project','Reading room',-332,214,'The books, essays and questions I keep returning to.','writing'],
 ['note','Commonplace',-516,157,'A notebook of small observations. Start with [[Field notes]].','words',16],
 ['task','Finish the essay',-439,303,'Draft three paragraphs on noticing.','writing',16],
 ['idea','Ways of seeing',-207,274,'A collection of sketches from the window.','design',16],
 ['project','Horizons',277,223,'Trips worth planning and landscapes worth remembering.','travel'],
 ['note','Coast road',110,266,'A route from the harbor to the last lighthouse, with room to stop for photographs.','travel',20],
 ['idea','Island archive',415,304,'Map each island as a chapter in [[Atlas]].','research',20],
 ['task','Trace the route',491,159,'Mark potential stops and water sources.','maps',20]]
 samples.forEach(([type,title,x,y,body,tags,p],i)=>{
  const n=make(type,title,{body,tags:[tags],starter:true,parent:p!=null?w.items[p].id:'',pinned:i===0,status:i===4?'done':i===3?'doing':'open'})
  w.items.push(n);w.positions[n.id]={x,y}
 })
 w.log.push({time:Date.now(),action:'Created personal workspace',title:'24 editable examples'})
 return w
}
export function hash(s){let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0}
export function graph(nodes,positions={},automatic=true){
 const ids=new Map(nodes.map(n=>[n.id,n])),edges=[],seen=new Set(),degree={},tags=new Map(),titles=new Map(),kids=new Map(),coords=new Map()
 const add=(a,b,reason)=>{
  if(!a||!b||a===b||!ids.has(a)||!ids.has(b))return
  const k=a<b?a+'|'+b:b+'|'+a;if(seen.has(k))return
  seen.add(k);edges.push({a,b,reason});degree[a]=(degree[a]||0)+1;degree[b]=(degree[b]||0)+1
 }
 for(const n of nodes){
  if(!titles.has(n.title.toLowerCase()))titles.set(n.title.toLowerCase(),n.id)
  for(const id of n.links||[])add(n.id,id,'Manual')
  if(n.parent&&ids.has(n.parent)){
   if(!kids.has(n.parent))kids.set(n.parent,[])
   kids.get(n.parent).push(n.id)
   add(n.parent,n.id,n.type==='file'||n.type==='folder'?'Folder':'Project')
  }
 }
 if(automatic)for(const n of nodes){
  for(const m of (n.body||'').matchAll(/\[\[([^\]\n]+)\]\]/g))add(n.id,titles.get(m[1].trim().toLowerCase()),'Reference')
  for(let tag of n.tags||[]){
   tag=tag.toLowerCase()
   if(tags.has(tag))add(n.id,tags.get(tag),'#'+tag)
   else tags.set(tag,n.id)
  }
 }
 const slots=new Map()
 for(const list of kids.values())list.forEach((id,i)=>slots.set(id,i))
 let outer=0
 function locate(n,depth=0){
  if(coords.has(n.id))return coords.get(n.id)
  let pos=positions[n.id]
  if(!pos&&depth<18&&ids.has(n.parent)){
   const p=locate(ids.get(n.parent),depth+1),count=kids.get(n.parent).length,i=slots.get(n.id)
   const tight=count>22&&n.type==='file'
   const a=hash(n.parent)*.01+(tight?i*2.399963:i*6.283/Math.min(count,10))
   const d=tight?19+Math.sqrt((i+1)/count)*Math.min(250,110+Math.sqrt(count)*2):105+Math.floor(i/10)*88+(i%2)*22
   pos={x:p.x+Math.cos(a)*d,y:p.y+Math.sin(a)*d*(tight?.74:1)}
  }
  if(!pos){
   const i=outer++,a=i*2.4,d=Math.sqrt(i)*270
   pos={x:Math.cos(a)*d,y:Math.sin(a)*d}
  }
  coords.set(n.id,pos);return pos
 }
 const points=nodes.map(n=>{
  const hub=n.type==='project'||n.type==='folder'&&!n.parent
  return {id:n.id,...locate(n),hub,score:(n.pinned?100:0)+(hub?50:0)+Math.min(degree[n.id]||0,30),degree:degree[n.id]||0,phase:hash(n.id)%6283/1000,siblings:kids.get(n.parent)?.length||0,children:kids.get(n.id)?.length||0}
 }).sort((a,b)=>b.score-a.score)
 return {points,edges}
}
export function makeIndex(items){
 return items.map(n=>({id:n.id,t:n.title.toLowerCase(),ty:n.type,txt:[n.body,n.path,n.snippet,...(n.tags||[])].join(' ').toLowerCase(),tags:n.tags||[],status:n.status||'open',p:n.pinned,u:n.updated||n.mtime||0}))
}
export function search(rows,q,limit=80){
 const terms=q.toLowerCase().trim().split(/\s+/).filter(Boolean),out=[]
 outer:for(const row of rows){
  let score=row.p?4:0
  for(const term of terms){
   if(term.startsWith('type:')){if(row.ty!==term.slice(5))continue outer}
   else if(term.startsWith('is:')){if(term==='is:pinned'?!row.p:row.status!==term.slice(3))continue outer}
   else if(term[0]==='#'){if(!row.tags.some(t=>t.toLowerCase().startsWith(term.slice(1))))continue outer}
   else if(row.t===term)score+=40
   else if(row.t.startsWith(term))score+=24
   else if(row.t.includes(term))score+=14
   else if(row.txt.includes(term))score+=5
   else continue outer
  }
  out.push({id:row.id,score,u:row.u})
 }
 return out.sort((a,b)=>b.score-a.score||b.u-a.u).slice(0,limit).map(n=>n.id)
}

import {uid,touch} from './model.js'
import {projectMetadata} from './creative.js'
const enc=new TextEncoder(),dec=new TextDecoder(),limit=24*1024*1024
function b64(b){let s='';for(let i=0;i<b.length;i+=24576)s+=String.fromCharCode(...b.subarray(i,i+24576));return btoa(s)}
function un64(s){const str=atob(s),b=new Uint8Array(str.length);for(let i=0;i<b.length;i++)b[i]=str.charCodeAt(i);return b}
async function key(password,salt){
 if(password.length<12)throw new Error('Use at least 12 characters for the passphrase.')
 const raw=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey'])
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
export async function seal(data,password,{minimumFormat='NEXUS/1'}={}){
 if(!['NEXUS/1','NEXUS/2'].includes(minimumFormat))throw new Error('Unsupported workspace format.')
 const format=minimumFormat==='NEXUS/2'||requiresV2(data)?'NEXUS/2':'NEXUS/1',plain=enc.encode(JSON.stringify(data))
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12))
 const k=await key(password,salt)
 const payload=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(format)},k,plain)
 const text=JSON.stringify({format,salt:b64(salt),iv:b64(iv),data:b64(new Uint8Array(payload))})
 if(text.length>limit)throw new Error('Workspace exceeds the 24 MB encrypted file limit.')
 return text
}
const valid=id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id)
const point=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.abs(p.x)<1e9&&Math.abs(p.y)<1e9
const camera=p=>point(p)&&Number.isFinite(p.z)&&p.z>=.012&&p.z<=90
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k)
const object=o=>o!==null&&typeof o==='object'&&!Array.isArray(o)
const exact=(o,keys)=>object(o)&&Object.keys(o).length===keys.length&&keys.every(k=>own(o,k))
const sorted=a=>[...new Set(a)].sort()
const canon=x=>Array.isArray(x)?'['+x.map(canon).join(',')+']':object(x)?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')+'}':JSON.stringify(x)
async function stableId(domain,...parts){
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(JSON.stringify(['NEXUS/2/'+domain,...parts]))))
 return [...bytes.slice(0,16)].map(b=>b.toString(16).padStart(2,'0')).join('')
}
const badReceipt=()=>{throw new Error('Invalid conflict lineage. Keep independent backups and reopen the file.')}
function receipts(n){
 const out={}
 if(own(n,'conflictOrigin')){
  const p=n.conflictOrigin
  if(!exact(p,['id','rev'])||!valid(p.id)||!valid(p.rev)||p.id===n.id)badReceipt()
  out.conflictOrigin={id:p.id,rev:p.rev}
 }
 if(own(n,'resolution')){
  const r=n.resolution
  if(!exact(r,['winner','heads'])||!valid(r.winner)||!Array.isArray(r.heads)||r.heads.length<2||r.heads.length>64||!r.heads.every(valid)||!r.heads.includes(r.winner)||r.heads.includes(n.rev)||canon(r.heads)!==canon(sorted(r.heads)))badReceipt()
  out.resolution={winner:r.winner,heads:[...r.heads]}
 }
 if(own(n,'copyAdvance')){
  const q=n.copyAdvance,p=out.conflictOrigin
  if(!p||out.resolution||!exact(q,['tip'])||!valid(q.tip)||q.tip===p.rev)badReceipt()
  out.copyAdvance={tip:q.tip}
 }
 return out
}
async function verifyReceipts(w){
 for(const field of ['items','marks'])for(const n of w[field]){
  const p=n.conflictOrigin,r=n.resolution,q=n.copyAdvance
  if(p&&n.id!==await stableId('conflict-id',w.id,field,p.id,p.rev))badReceipt()
  if(r&&n.rev!==await stableId('resolution',w.id,field,n.id,r.winner,r.heads))badReceipt()
  if(q&&n.rev!==await stableId('conflict-advance',w.id,field,p.id,p.rev,q.tip))badReceipt()
 }
}
export function requiresV2(w){return [...w.items,...w.marks].some(n=>own(n,'conflictOrigin')||own(n,'resolution')||own(n,'copyAdvance'))}
async function check(d,format){
 const bad=()=>{throw new Error('Invalid workspace data.')}
 if(!object(d)||!valid(d.id)||typeof d.title!=='string'||!Array.isArray(d.items)||!Array.isArray(d.marks)||!object(d.positions)||d.items.length>40000||d.marks.length>40000)bad()
 const ids=new Set()
 for(const n of [...d.items,...d.marks]){
  if(!object(n)||!valid(n.id)||ids.has(n.id)||!valid(n.rev)||typeof n.title!=='string'||!Array.isArray(n.history)||!n.history.every(valid))bad()
  ids.add(n.id)
 }
 for(const n of d.items){
  if(!['note','idea','task','project'].includes(n.type)||!Array.isArray(n.tags)||!n.tags.every(x=>typeof x==='string')||!Array.isArray(n.links)||!n.links.every(valid)||typeof n.body!=='string'||(n.parent&&!valid(n.parent))||!['done','open','doing'].includes(n.status)||typeof n.due!=='string')bad()
 }
 for(const m of d.marks)if(!camera(m.camera))bad()
 for(const [k,p] of Object.entries(d.positions))if(!valid(k)||!point(p))bad()
 for(const n of d.items)if(Object.hasOwn(n,'creative')){if(n.type!=='project')bad();projectMetadata(n.creative)}
 const clean=portable(d,{keepReceipts:format==='NEXUS/2'});await verifyReceipts(clean);return clean
}
export async function unseal(text,password){
 if(typeof text!=='string'||text.length>limit)throw new Error('Choose a .nexus file under 24 MB.')
 let payload,format
 try{
  const envelope=JSON.parse(text)
  format=envelope.format;if(format!=='NEXUS/1'&&format!=='NEXUS/2')throw Error()
  const k=await key(password,un64(envelope.salt))
  payload=await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(envelope.iv),additionalData:enc.encode(format)},k,un64(envelope.data))
 }catch(e){throw new Error('Cannot unlock this workspace. Check the passphrase and file.')}
 return check(JSON.parse(dec.decode(payload)),format)
}
const itemFields=['id','type','title','body','tags','parent','status','due','links','history','rev']
const markFields=['id','title','history','rev']
const select=(o,fields)=>Object.fromEntries(fields.filter(k=>Object.hasOwn(o,k)).map(k=>[k,o[k]]))
// Optional generated metadata may be absent in old workspaces. Keep legitimate
// scalar values but never carry arbitrary nested objects under these keys.
const timestamp=v=>Number.isSafeInteger(v)&&v>=0&&v<=8640000000000000
function generated(o,dates,flags){
 const result={}
 for(const k of dates)if(Object.hasOwn(o,k)&&timestamp(o[k]))result[k]=o[k]
 for(const k of flags)if(Object.hasOwn(o,k)&&typeof o[k]==='boolean')result[k]=o[k]
 return result
}
function position(p,withZoom=false){
 if(!(withZoom?camera(p):point(p)))throw new Error('Invalid workspace position.')
 return withZoom?{x:p.x,y:p.y,z:p.z}:{x:p.x,y:p.y}
}
function portableItem(n,allowed,keepReceipts=true){
 const selected={...select(n,itemFields),...generated(n,['created','updated'],['pinned','starter','archived']),...(keepReceipts?receipts(n):{})}
 if(Object.hasOwn(selected,'parent')&&selected.parent!==''&&!valid(selected.parent))delete selected.parent
 selected.links=n.links.filter(k=>allowed.has(k))
 if(n.type==='project'&&Object.hasOwn(n,'creative'))selected.creative=projectMetadata(n.creative)
 // Allowlisted card fields never carry a token, URI, path or availability bit.
 return selected
}
function portableMark(m,keepReceipts=true){return {...select(m,markFields),...generated(m,['updated'],['archived']),...(keepReceipts?receipts(m):{}),camera:position(m.camera,true)}}
export function portable(w,{keepReceipts=true}={}){
 const allowed=new Set(w.items.map(n=>n.id))
 return {id:w.id,title:w.title,items:w.items.map(n=>portableItem(n,allowed,keepReceipts)),marks:w.marks.map(m=>portableMark(m,keepReceipts)),positions:Object.fromEntries(Object.entries(w.positions).filter(([k])=>allowed.has(k)).map(([k,p])=>[k,position(p)]))}
}
// Stable, content-independent conflict lineage. Never delete legacy copies or
// deduplicate records by title/body; each meaningful edit remains recoverable.
const branch=n=>n.resolution?.winner||n.rev
const heads=n=>n.resolution?.heads||[n.rev]
const known=n=>new Set([n.rev,...n.history,...heads(n)])
const grants=n=>(n.links||[]).filter(x=>!valid(x))
function combineHistory(a,b,priority,rev){
 const ranks=new Map()
 for(const arr of [a.history,b.history])arr.forEach((v,i)=>ranks.set(v,Math.min(ranks.get(v)??Infinity,i)))
 const rest=[...ranks].sort((x,y)=>x[1]-y[1]||x[0].localeCompare(y[0])).map(x=>x[0])
 return [...new Set([...sorted(priority),...rest])].filter(x=>x!==rev).slice(0,80)
}
export async function merge(w,remote){
 w=structuredClone(w);remote=structuredClone(remote)
 if(w.id!==remote.id)throw new Error('Different workspace. Import this file as its own workspace first.')
 await check(portable(w),'NEXUS/2');remote=await check(portable(remote),'NEXUS/2')
 const result=structuredClone(w),stats={added:0,updated:0,conflicts:0},ids=new Map()
 const allowed=new Set([...w.items,...remote.items].map(n=>n.id))
 const localItems=new Set(w.items.map(n=>n.id)),remoteItems=new Set(remote.items.map(n=>n.id))
 for(const field of ['items','marks'])for(const n of [...w[field],...remote[field]]){
  if(ids.has(n.id)&&ids.get(n.id)!==field)badReceipt();ids.set(n.id,field)
 }
 for(const field of ['items','marks']){
  const local=new Map(w[field].map(n=>[n.id,{n,p:w.positions[n.id]}])),incoming=new Map(remote[field].map(n=>[n.id,{n,p:remote.positions[n.id]}])),out=new Map(),proposals=[]
  const semantic=(q,withoutLinks=false)=>{
   const v=field==='items'?portableItem(q.n,allowed,false):portableMark(q.n,false)
   delete v.id;delete v.rev;delete v.history;if(v.links)v.links=sorted(v.links)
   if(withoutLinks)delete v.links
   return canon(v)
  }
  const equal=(a,b)=>semantic(a)===semantic(b)
  // A V1 export cannot include a link to an unavailable star. Only permit
  // differences explained by that missing endpoint, never a content mismatch.
  function subsetLinks(a,b){
   if(field!=='items'||a!==local.get(a.n.id)||b!==incoming.get(b.n.id)||semantic(a,true)!==semantic(b,true))return null
   const x=new Set(a.n.links.filter(k=>allowed.has(k))),y=new Set(b.n.links.filter(k=>allowed.has(k)))
   if([...x].some(k=>!y.has(k)&&(!localItems.has(k)||remoteItems.has(k)))||[...y].some(k=>!x.has(k)&&(!remoteItems.has(k)||localItems.has(k))))return null
   return [...new Set([...x,...y])]
  }
  function freshId(){for(let i=0;i<8;i++){const id=uid();if(!ids.has(id))return id}badReceipt()}
  function makePair(n,p){return {n,p:p?position(p):undefined}}
  function freshCopy(loser,id,rev,origin){
   const n=field==='items'?portableItem(loser.n,allowed,false):portableMark(loser.n,false)
   n.id=id;n.rev=rev;n.history=[origin.rev];n.conflictOrigin=origin;n.title+=' (conflict copy)'
   return makePair(n,loser.p)
  }
  async function propose(loser){
   const origin={id:loser.n.id,rev:branch(loser.n)},id=await stableId('conflict-id',w.id,field,origin.id,origin.rev),rev=await stableId('conflict-rev',w.id,field,origin.id,origin.rev)
   if(id===origin.id||ids.has(id)&&ids.get(id)!==field)badReceipt()
   ids.set(id,field);if(field==='items')allowed.add(id)
   proposals.push(freshCopy(loser,id,rev,origin))
  }
  const creativeKey=n=>n.creative&&[n.creative.projectId,n.creative.revisionId,n.creative.fingerprint]
  function creativeConflict(a,b){
   const seen=[...local.values(),...incoming.values(),...out.values(),...proposals].some(q=>q.n.id!==a.n.id&&q.n.history.includes(b.n.rev)&&canon(q.n.creative??null)===canon(b.n.creative??null))
   if(!seen){
    const n=portableItem(b.n,allowed,false);n.id=freshId();ids.set(n.id,field);allowed.add(n.id);n.title+=' (creative conflict copy)';n.archived=false
    proposals.push(makePair(touch(n),b.p))
   }
   return makePair(structuredClone(a.n),a.p)
  }
  async function pristineTip(n){
   const p=n.conflictOrigin;if(!p||n.resolution)return null
   const tip=n.copyAdvance?.tip||p.rev
   const expected=tip===p.rev?await stableId('conflict-rev',w.id,field,p.id,p.rev):await stableId('conflict-advance',w.id,field,p.id,p.rev,tip)
   return expected===n.rev?tip:null
  }
  async function advanceKnown(source,primary){
   const s=source.n,p=primary.n,pred=s.history[0]
   // Only a direct predecessor and an untouched canonical copy are proof.
   if(s.resolution||s.copyAdvance||!valid(pred)||!p.resolution||p.resolution.winner===pred||!p.resolution.heads.includes(pred))return null
   const groups=new Map()
   for(const q of [...local.values(),...incoming.values(),...out.values(),...proposals])if(q.n.conflictOrigin?.id===s.id){if(!groups.has(q.n.id))groups.set(q.n.id,[]);groups.get(q.n.id).push(q)}
   const matching=[]
   for(const group of groups.values()){
    if(!group.some(q=>q.n.conflictOrigin.rev===pred||q.n.copyAdvance?.tip===pred))continue
    const tips=await Promise.all(group.map(q=>pristineTip(q.n)))
    if(tips.every(t=>t===pred)&&group.every(q=>q.n.rev===group[0].n.rev&&equal(q,group[0])))matching.push(group[0])
   }
   if(matching.length!==1)return null
   const q=matching[0],origin=q.n.conflictOrigin,rev=await stableId('conflict-advance',w.id,field,origin.id,origin.rev,s.rev)
   const n=freshCopy(source,q.n.id,rev,origin).n
   n.copyAdvance={tip:s.rev};n.history=[...new Set([q.n.rev,...q.n.history])].slice(0,80)
   proposals.push(makePair(n,source.p||q.p));return pred
  }
  async function reconcile(l,o){
   const a=l.n,b=o.n
   if(canon(a.conflictOrigin??null)!==canon(b.conflictOrigin??null))badReceipt()
   if(field==='items'&&(a.creative||b.creative)&&canon(creativeKey(a)??null)!==canon(creativeKey(b)??null))return creativeConflict(l,o)
   const localGrants=grants(a)
   function finish(winner,{history,receipt,rev,pos=winner.p,links}={}){
    const n=structuredClone(winner.n)
    if(history)n.history=history;if(rev)n.rev=rev;if(receipt){delete n.copyAdvance;n.resolution=receipt}
    if(n.links)n.links=[...new Set([...(links||n.links.filter(valid)),...localGrants])]
    return makePair(n,pos)
   }
   if(a.rev===b.rev){
    const links=equal(l,o)?undefined:subsetLinks(l,o)
    if(links===null||canon(a.resolution??null)!==canon(b.resolution??null)||canon(a.copyAdvance??null)!==canon(b.copyAdvance??null))badReceipt()
    const history=canon(a.history)===canon(b.history)?a.history:combineHistory(a,b,heads(a),a.rev)
    return finish(l,{history,pos:l.p||o.p,links})
   }
   if(a.conflictOrigin){const p=a.conflictOrigin,genesis=await stableId('conflict-rev',w.id,field,p.id,p.rev)
    if(a.rev===genesis)return finish(o,{pos:o.p||l.p});if(b.rev===genesis)return finish(l,{pos:l.p||o.p})
   }
   const ai=a.history.includes(b.rev),bi=b.history.includes(a.rev)
   if(ai&&bi)badReceipt();if(ai)return finish(l,{pos:l.p||o.p});if(bi)return finish(o,{pos:o.p||l.p})
   const x=branch(a),y=branch(b),ak=known(a),bk=known(b);let winner,pos,links,superseded=null
   if(x===y){links=equal(l,o)?undefined:subsetLinks(l,o);if(links===null)badReceipt();winner=l;pos=l.p||o.p}
   else if(ak.has(y)&&!bk.has(x)){
    winner=l;pos=l.p
    // Ordinary continuation of the former primary, not another concurrent head.
    if(!a.resolution&&!a.copyAdvance&&b.resolution?.winner===y&&a.history.includes(y)&&!b.resolution.heads.some(h=>h!==y&&a.history.includes(h)))superseded=y
   }
   else if(bk.has(x)&&!ak.has(y)){
    winner=o;pos=o.p
    if(!b.resolution&&!b.copyAdvance&&a.resolution?.winner===x&&b.history.includes(x)&&!a.resolution.heads.some(h=>h!==x&&b.history.includes(h)))superseded=x
   }
   else if((superseded=await advanceKnown(o,l))){winner=l;pos=l.p}
   else if((superseded=await advanceKnown(l,o))){winner=o;pos=o.p}
   else{winner=x<y?l:o;pos=winner.p;await propose(winner===l?o:l)}
   const hs=sorted([...heads(a),...heads(b)]).filter(h=>h!==superseded);if(hs.length>64)throw new Error('Too many concurrent revisions. Keep separate exports and reconcile manually.')
   const win=branch(winner.n),rev=await stableId('resolution',w.id,field,a.id,win,hs)
   return finish(winner,{history:combineHistory(a,b,[a.rev,b.rev,...hs,...(superseded?[superseded]:[])],rev),receipt:{winner:win,heads:hs},rev,pos,links})
  }
  for(const id of new Set([...local.keys(),...incoming.keys()])){
   const a=local.get(id),b=incoming.get(id)
   if(a&&b)out.set(id,await reconcile(a,b))
   else if(a)out.set(id,makePair(structuredClone(a.n),a.p))
   else{out.set(id,makePair(structuredClone(b.n),b.p));stats.added++}
  }
  for(let i=0;i<proposals.length;i++){
   const p=proposals[i],old=out.get(p.n.id)
   if(old)out.set(p.n.id,await reconcile(old,p))
   else{out.set(p.n.id,p);stats.conflicts++}
   if(proposals.length>40000||out.size>40000)throw new Error('Workspace exceeds the conflict safety limit.')
  }
  result[field]=[...out.values()].map(q=>q.n)
  for(const [id,q] of out){
   if(q.p)result.positions[id]=q.p;else delete result.positions[id]
   const a=local.get(id);if(a&&(canon(a.n)!==canon(q.n)||canon(a.p??null)!==canon(q.p??null)))stats.updated++
  }
 }
 await check(portable(result),'NEXUS/2')
 return {result,stats}
}

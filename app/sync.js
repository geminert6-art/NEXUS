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
export async function seal(data,password){
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12))
 const k=await key(password,salt)
 const payload=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode('NEXUS/1')},k,enc.encode(JSON.stringify(data)))
 const text=JSON.stringify({format:'NEXUS/1',salt:b64(salt),iv:b64(iv),data:b64(new Uint8Array(payload))})
 if(text.length>limit)throw new Error('Workspace exceeds the 24 MB encrypted file limit.')
 return text
}
const valid=id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id)
const point=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.abs(p.x)<1e9&&Math.abs(p.y)<1e9
const camera=p=>point(p)&&Number.isFinite(p.z)&&p.z>=.012&&p.z<=90
function check(d){
 const bad=()=>{throw new Error('Invalid workspace data.')}
 if(!d||!valid(d.id)||typeof d.title!=='string'||!Array.isArray(d.items)||!Array.isArray(d.marks)||!d.positions||d.items.length>40000)bad()
 const ids=new Set()
 for(const n of [...d.items,...d.marks]){
  if(!valid(n.id)||ids.has(n.id)||!valid(n.rev)||typeof n.title!=='string'||!Array.isArray(n.history)||!n.history.every(valid))bad()
  ids.add(n.id)
 }
 for(const n of d.items){
  if(!['note','idea','task','project'].includes(n.type)||!Array.isArray(n.tags)||!n.tags.every(x=>typeof x==='string')||!Array.isArray(n.links)||!n.links.every(valid)||typeof n.body!=='string'||(n.parent&&!valid(n.parent))||!['done','open','doing'].includes(n.status)||typeof n.due!=='string')bad()
 }
 for(const m of d.marks)if(!camera(m.camera))bad()
 for(const [k,p] of Object.entries(d.positions))if(!valid(k)||!point(p))bad()
 for(const n of d.items)if(Object.hasOwn(n,'creative')){if(n.type!=='project')bad();projectMetadata(n.creative)}
 return portable(d)
}
export async function unseal(text,password){
 if(typeof text!=='string'||text.length>limit)throw new Error('Choose a .nexus file under 24 MB.')
 let payload
 try{
  const envelope=JSON.parse(text)
  if(envelope.format!=='NEXUS/1')throw Error()
  const k=await key(password,un64(envelope.salt))
  payload=await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(envelope.iv),additionalData:enc.encode('NEXUS/1')},k,un64(envelope.data))
 }catch(e){throw new Error('Cannot unlock this workspace. Check the passphrase and file.')}
 return check(JSON.parse(dec.decode(payload)))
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
function portableItem(n,allowed){
 const selected={...select(n,itemFields),...generated(n,['created','updated'],['pinned','starter','archived'])}
 if(Object.hasOwn(selected,'parent')&&selected.parent!==''&&!valid(selected.parent))delete selected.parent
 selected.links=n.links.filter(k=>allowed.has(k))
 if(n.type==='project'&&Object.hasOwn(n,'creative'))selected.creative=projectMetadata(n.creative)
 // Allowlisted card fields never carry a token, URI, path or availability bit.
 return selected
}
export function portable(w){
 const allowed=new Set(w.items.map(n=>n.id))
 return {id:w.id,title:w.title,items:w.items.map(n=>portableItem(n,allowed)),marks:w.marks.map(m=>({...select(m,markFields),...generated(m,['updated'],['archived']),camera:position(m.camera,true)})),positions:Object.fromEntries(Object.entries(w.positions).filter(([k])=>allowed.has(k)).map(([k,p])=>[k,position(p)]))}
}
// Resolve by revision ancestry. Preserve both variants when branches diverge.
export function merge(w,remote){
 if(w.id!==remote.id)throw new Error('Different workspace. Import this file as its own workspace first.')
 const result=structuredClone(w),stats={added:0,updated:0,conflicts:0}
 for(const field of ['items','marks']){
  const local=new Map(result[field].map(n=>[n.id,n]))
  for(const incoming of remote[field]){
   const n=local.get(incoming.id),other=structuredClone(incoming)
   if(!n){
    result[field].push(other);stats.added++
    if(remote.positions[other.id])result.positions[other.id]=remote.positions[other.id]
   }else if(field==='items'&&(n.creative||other.creative)&&
     JSON.stringify(n.creative&&[n.creative.projectId,n.creative.revisionId,n.creative.fingerprint])!==JSON.stringify(other.creative&&[other.creative.projectId,other.creative.revisionId,other.creative.fingerprint])){
    // Preserve creative identity even if an encrypted workspace supplied a
    // conflicting record under the same NEXUS ID/revision. Never auto-replace.
    if(result.items.some(c=>c.id!==n.id&&c.history.includes(other.rev)&&JSON.stringify(c.creative)===JSON.stringify(other.creative)))continue
    other.id=uid();other.title+=' (creative conflict copy)';other.archived=false
    result.items.push(touch(other));stats.conflicts++
   }else if(n.rev===other.rev||n.history.includes(other.rev))continue
   else if(other.history.includes(n.rev)){
    if(field==='items')other.links.push(...n.links.filter(id=>!valid(id)))
    Object.assign(n,other);stats.updated++
    if(remote.positions[other.id])result.positions[other.id]=remote.positions[other.id]
   }else{
    stats.conflicts++;other.id=uid();other.title+=' (conflict copy)';other.archived=false
    result[field].push(touch(other));
    // Remember both branch ancestries, including delayed older revisions.
    const ancestry=[other.history[0]]
    for(let i=0;i<Math.max(n.history.length,other.history.length-1);i++){
     if(n.history[i])ancestry.push(n.history[i]);if(other.history[i+1])ancestry.push(other.history[i+1])
    }
    n.history=[...new Set(ancestry)].slice(0,79);touch(n)
   }
  }
 }
 return {result,stats}
}

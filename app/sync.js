import {uid,touch} from './model.js'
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
 const point=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.abs(p.x)<1e9&&Math.abs(p.y)<1e9
 for(const m of d.marks)if(!point(m.camera)||!Number.isFinite(m.camera.z)||m.camera.z<.012||m.camera.z>90)bad()
 for(const [k,p] of Object.entries(d.positions))if(!valid(k)||!point(p))bad()
 return d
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
export function portable(w){
 const allowed=new Set(w.items.map(n=>n.id))
 return {id:w.id,title:w.title,items:w.items.map(n=>({...n,links:n.links.filter(k=>allowed.has(k))})),marks:w.marks,positions:Object.fromEntries(Object.entries(w.positions).filter(([k])=>allowed.has(k)))}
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
   }else if(n.rev===other.rev||n.history.includes(other.rev))continue
   else if(other.history.includes(n.rev)){
    if(field==='items')other.links.push(...n.links.filter(id=>!valid(id)))
    Object.assign(n,other);stats.updated++
    if(remote.positions[other.id])result.positions[other.id]=remote.positions[other.id]
   }else{
    stats.conflicts++;other.id=uid();other.title+=' (conflict copy)';other.archived=false
    result[field].push(touch(other));n.history=[...new Set([other.history[0],...n.history])].slice(0,80);touch(n)
   }
  }
 }
 return {result,stats}
}

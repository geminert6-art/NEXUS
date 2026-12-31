import {uid} from './model.js'
import {get,put,drop} from './storage.js'
export const platform=window.NexusAndroid?'Android':window.chrome?.webview?'Windows':'Browser'
const pending=new Map(),chunks=new Map(),handles=new Map()
const revoked=new Set()
function requireActive(root){if(revoked.has(root))throw new Error('Source disconnected. Select it again.')}
export const events=new EventTarget()
export function un64(s){
 const t=atob(s),bytes=new Uint8Array(t.length)
 for(let i=0;i<t.length;i++)bytes[i]=t.charCodeAt(i)
 return bytes
}
window.nexusReceive=msg=>{
 if(msg.event)return events.dispatchEvent(new CustomEvent(msg.event,{detail:msg.root}))
 const p=pending.get(msg.id);if(!p)return
 clearTimeout(p.timer);pending.delete(msg.id)
 if(msg.ok)p.resolve(msg.data);else p.reject(new Error(msg.error||'Action failed.'))
}
window.nexusChunk=(key,data,end)=>{
 const all=chunks.get(key)||[];all.push(data)
 if(!end){chunks.set(key,all);return}
 chunks.delete(key);window.nexusReceive(JSON.parse(new TextDecoder().decode(un64(all.join('')))))
}
if(platform==='Windows')window.chrome.webview.addEventListener('message',e=>window.nexusReceive(e.data))
export function call(op,args={}){
 if(platform==='Browser')return web(op,args)
 const id=uid()
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{pending.delete(id);reject(new Error('The system took too long to respond.'))},300000)
  pending.set(id,{resolve,reject,timer})
  const raw=JSON.stringify({id,op,...args})
  if(platform==='Android')window.NexusAndroid.postMessage(raw)
  else window.chrome.webview.postMessage(raw)
 })
}
export async function readBytes(id){
 if(platform!=='Browser')return un64(await call('preview',{token:id}))
 const root=id.split(':')[0];requireActive(root)
 const grant=await get('grant:'+root);requireActive(root)
 if(!grant)throw new Error('Reconnect the source to read this file.')
 const h=id===root?grant:handles.get(id)
 if(!h)throw new Error('Reconnect the source to read this file.')
 const f=await h.getFile()
 if(f.size>8388608)throw new Error('Previews are limited to 8 MB.')
 requireActive(root);const bytes=new Uint8Array(await f.arrayBuffer());requireActive(root)
 if(!await get('grant:'+root))throw new Error('Source disconnected. Select it again.')
 requireActive(root);return bytes
}
let exchange=null
function exchangeVersion(s){
 if(typeof s!=='string'||s.length>25165824||new TextEncoder().encode(s).length>25165824)return 0
 return s.startsWith('{"format":"NEXUS/1",')?1:s.startsWith('{"format":"NEXUS/2",')?2:0
}
async function web(op,a){
 try{
  if(op==='pickFile'||op==='pickFolder'){
   const dir=op==='pickFolder'
   if(!(dir?window.showDirectoryPicker:window.showOpenFilePicker))throw new Error('Use an installed build for file access.')
   const h=dir?await showDirectoryPicker({mode:'read'}):(await showOpenFilePicker({multiple:false}))[0]
   const id='g'+uid();await put('grant:'+id,h)
   return {id,kind:dir?'folder':'file',title:h.name}
  }
  if(op==='scan'){
   requireActive(a.token)
   const h=await get('grant:'+a.token)
   requireActive(a.token)
   if(!h)throw new Error('Reconnect this source.')
   if(await h.queryPermission({mode:'read'})!=='granted'&&(!a.manual||await h.requestPermission({mode:'read'})!=='granted'))throw new Error('Refresh to allow access again.')
   return scan(h,a.token,a.excerpts)
  }
  if(op==='forget'){
   revoked.add(a.token)
   for(const k of handles.keys())if(k.startsWith(a.token+':')||k===a.token)handles.delete(k)
   await drop('grant:'+a.token);return true
  }
  if(op==='save'){
   const link=document.createElement('a'),url=URL.createObjectURL(new Blob([a.text],{type:'application/octet-stream'}))
   link.href=url;link.download=a.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),10000);return true
  }
  if(op==='load'){
   return new Promise((res,rej)=>{
    const i=document.createElement('input');i.type='file';i.accept='.nexus';i.oncancel=()=>res(null)
    i.onchange=async()=>{try{const f=i.files[0];if(!f)return res(null);if(f.size>25165824)throw new Error('Select a workspace under 24 MB.');res(await f.text())}catch(e){rej(e)}}
    i.click()
   })
  }
  if(op==='openExchange'){
   const [h]=await showOpenFilePicker({multiple:false,types:[{description:'NEXUS workspace',accept:{'application/octet-stream':['.nexus']}}]})
   if(await h.requestPermission({mode:'readwrite'})!=='granted')throw new Error('Write permission is required.')
   const f=await h.getFile();if(f.size>25165824)throw new Error('File exceeds 24 MB.')
   const text=await f.text(),token=uid()
   if(!exchangeVersion(text))throw new Error('Select an exported NEXUS workspace.')
   exchange={h,text,token};return {text,token,title:f.name}
  }
  if(op==='endExchange'){if(exchange?.token===a.token)exchange=null;return true}
  if(op==='commitExchange'){
   if(!exchange||exchange.token!==a.token)throw new Error('Reopen the workspace file.')
   const {h,text}=exchange;exchange=null
   if(await (await h.getFile()).text()!==text)throw new Error('The file changed during review. Reopen it.')
   if(!exchangeVersion(a.text)||exchangeVersion(a.text)<exchangeVersion(text))throw new Error('Invalid workspace format or downgrade. Reopen the file.')
   const stream=await h.createWritable();await stream.write(a.text);await stream.close()
   if(await (await h.getFile()).text()!==a.text)throw new Error('Write verification failed.')
   return true
  }
  throw new Error('Use an installed build for this action.')
 }catch(e){if(e.name==='AbortError')return null;throw e}
}
export async function scan(h,root,excerpts){
 requireActive(root)
 const queue=[{h,parent:root,path:''}],result={entries:[],skipped:0,partial:false},next=new Map()
 let budget=600
 while(queue.length){
  requireActive(root)
  const {h,parent,path}=queue.shift()
  for await(const c of h.kind==='directory'?h.values():[h]){
   requireActive(root)
   if(result.entries.length>=4000){result.partial=true;queue.length=0;break}
   if(c.name.startsWith('.')||c.name==='node_modules'){result.skipped++;continue}
   const rel=path+c.name
   const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(rel))
   const id=root+':'+[...new Uint8Array(digest).slice(0,16)].map(x=>x.toString(16).padStart(2,'0')).join('')
   const dir=c.kind==='directory',entry={id,parent,type:dir?'folder':'file',title:c.name,path:rel,size:0,mtime:0,snippet:''}
   if(dir)queue.push({h:c,parent:id,path:rel+'/'})
   else try{
    const f=await c.getFile();entry.size=f.size;entry.mtime=f.lastModified
    if(excerpts&&budget>0&&/\.(md|txt|csv|json|js|ts|py|java|kt|rs|css|html|yaml|yml)$/i.test(c.name)){
     entry.snippet=await f.slice(0,480).text();budget--
    }
   }catch(e){result.skipped++;continue}
   next.set(id,c);result.entries.push(entry)
  }
 }
 requireActive(root)
 if(!await get('grant:'+root))throw new Error('Source disconnected. Select it again.')
 requireActive(root)
 for(const k of handles.keys())if(k.startsWith(root+':'))handles.delete(k)
 for(const [k,v] of next)handles.set(k,v)
 return result
}

// One explicitly picked object; neither path nor native token is saved.
export async function pickCreative(){
 if(platform!=='Browser'){
  const selected=await call('pickCreative')
  if(!selected)return null
  const token=selected.token
  return {size:selected.size,
   async read(offset,count){
    const bytes=new Uint8Array(count)
    for(let p=0;p<count;p+=1<<20){
     const want=Math.min(1<<20,count-p),b=un64(await call('creativeRange',{token,offset:offset+p,count:want}))
     if(b.length!==want)throw new Error('Selected file is unavailable.')
     bytes.set(b,p)
    }
    return bytes
   },
   close:()=>call('creativeClose',{token}),handoff:()=>call('creativeHandOff',{token})}
 }
 return new Promise((res,rej)=>{
  const i=document.createElement('input');i.type='file';i.accept='.g6project';i.oncancel=()=>res(null)
  i.onchange=()=>{
   const f=i.files[0];if(!f)return res(null)
   if(!/\.g6project$/i.test(f.name))return rej(new Error('Choose a .g6project file.'))
   res({size:f.size,read:async (offset,count)=>new Uint8Array(await f.slice(offset,offset+count).arrayBuffer()),close:async()=>{}})
  }
  i.click()
 })
}

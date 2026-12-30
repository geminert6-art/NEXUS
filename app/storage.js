let db
export async function connect(){
 db=await new Promise((res,rej)=>{
  const req=indexedDB.open('nexus-atlas',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('local')
  req.onerror=()=>rej(req.error);req.onsuccess=()=>res(req.result)
 })
}
function op(fn,write){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('local',write?'readwrite':'readonly')
  let req=fn(tx.objectStore('local'))
  tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error||new Error('Storage unavailable.'))
 })
}
export const get=k=>op(s=>s.get(k)),put=(k,v)=>op(s=>s.put(v,k),true),drop=k=>op(s=>s.delete(k),true)
export function save(w,spaces){
 return op(s=>{s.put(w,'space:'+w.id);return s.put({current:w.id,list:spaces},'spaces')},true)
}

// Read-only g6.project metadata profile, independent of the editor and transfer
// engine. No archive extraction, execution, media reads or network requests.
const LIMIT=1<<30, MANIFEST=1<<20, DIR=4<<20
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const hash=/^[a-f0-9]{64}$/
const mime=/^[a-z][a-z0-9.+-]{0,31}\/[a-z0-9][a-z0-9.+-]{0,63}$/
const feature=/^[a-z][a-z0-9-]{0,30}(\.[a-z][a-z0-9-]{0,30}){1,4}$/
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true})
const reject=reason=>{throw new Error('Cannot index project: '+reason+'.')}
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b
const label=x=>typeof x==='string'&&enc.encode(x).length>0&&enc.encode(x).length<=256&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(x)
function keys(o,req,opt=[]){
 if(!obj(o)||req.some(k=>!Object.hasOwn(o,k))||Object.keys(o).some(k=>!req.includes(k)&&!opt.includes(k)))reject('unexpected manifest fields')
}
function strictJSON(bytes){
 // A bounded token reader rejects duplicate names and non-exact JSON numbers.
 // JSON.parse alone discards duplicate keys, so don't parse the whole object with it.
 const s=dec.decode(bytes);let p=0,n=0
 const ws=()=>{while(p<s.length&&/[ \t\r\n]/.test(s[p]))p++}
 function string(){
  const start=p++;while(p<s.length){
   const c=s[p++]
   if(c==='"'){
    let x;try{x=JSON.parse(s.slice(start,p))}catch{reject('invalid JSON string')}
    if(/[\ud800-\udfff]/u.test(x))reject('invalid Unicode')
    return x
   }
   if(c==='\\')p++
  }
  reject('invalid JSON string')
 }
 function parse(depth){
  if(++n>120000||depth>32)reject('manifest complexity')
  ws();const c=s[p]
  if(c==='"')return string()
  if(c==='{'||c==='['){
   p++;ws();const o=c==='{', end=o?'}':']',a=o?Object.create(null):[]
   if(s[p]===end){p++;return a}
   while(p<s.length){
    ws();if(o){
     if(s[p]!=='"')reject('invalid key')
     const k=string();if(enc.encode(k).length>256||Object.hasOwn(a,k))reject('duplicate or oversized key')
     ws();if(s[p++]!==':')reject('invalid object')
     a[k]=parse(depth+1)
    }else a.push(parse(depth+1))
    ws();if(s[p]===end){p++;return a}
    if(s[p++]!==',')reject('invalid JSON')
   }
   reject('incomplete JSON')
  }
  const m=/^(?:true|false|null|-?(?:0|[1-9][0-9]*))/.exec(s.slice(p))
  if(!m)reject('invalid JSON token')
  p+=m[0].length;const value=JSON.parse(m[0])
  if(typeof value==='number'&&(!Number.isSafeInteger(value)||String(value)!==m[0]))reject('non-exact integer')
  return value
 }
 const result=parse(0);ws();if(p!==s.length||!obj(result))reject('trailing or invalid JSON')
 return result
}
const canon=x=>Array.isArray(x)?'['+x.map(canon).join(',')+']':obj(x)?'{'+Object.keys(x).sort().map(k=>canon(k)+':'+canon(x[k])).join(',')+'}':JSON.stringify(x).replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029')
const sha=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('')
function manifest(b,entries){
 if(b.length>MANIFEST)reject('manifest too large')
 const m=strictJSON(b),ids=new Set(),members=new Map(),shared=new Map()
 keys(m,['format','major','minor','projectId','revisionId','parents','title','ownerApp','documents','assets','requiredFeatures'],['extensions'])
 if(m.format!=='g6.project'||m.major!==1||!int(m.minor,0,65535)||m.ownerApp!=='cut'||!label(m.title))reject('unsupported project profile')
 function id(v){if(typeof v!=='string'||!uuid.test(v)||ids.has(v))reject('invalid or repeated identifier');ids.add(v)}
 id(m.projectId);id(m.revisionId)
 if(!Array.isArray(m.parents)||m.parents.length>2)reject('invalid parents')
 m.parents.forEach(id);m.parents.sort()
 if(!Array.isArray(m.requiredFeatures)||m.requiredFeatures.length)reject('unsupported required features')
 if(Object.hasOwn(m,'extensions')&&(!obj(m.extensions)||Object.keys(m.extensions).length>64||Object.entries(m.extensions).some(([k,v])=>!feature.test(k)||typeof v!=='boolean')))reject('unsupported extensions')
 let total=0,missing=0
 function member(name,size){if(!members.has(name)){members.set(name,size);total+=size;if(total>LIMIT)reject('project exceeds size budget')}}
 for(const group of ['documents','assets']){
  const rows=m[group]
  if(!Array.isArray(rows)||rows.length>9999)reject('resource count')
  for(const r of rows){
   if(group==='documents'){
    keys(r,['id','kind','schemaMajor','sha256','bytes'])
    if(r.kind!=='cut.timeline'||r.schemaMajor!==1||!int(r.bytes,2,8<<20))reject('unsupported document')
   }else{
    keys(r,['id','label','mediaType','bytes','sha256','storage'])
    if(!label(r.label)||typeof r.mediaType!=='string'||!mime.test(r.mediaType)||!int(r.bytes,0,LIMIT)||!['embedded','missing'].includes(r.storage))reject('invalid asset metadata')
   }
   id(r.id);if(typeof r.sha256!=='string'||!hash.test(r.sha256))reject('invalid resource digest')
   if(group==='documents')member('docs/'+r.id+'.json',r.bytes)
   else{
    const v=r.bytes+':'+r.storage
    if(shared.has(r.sha256)&&shared.get(r.sha256)!==v)reject('inconsistent shared assets')
    shared.set(r.sha256,v)
    if(r.storage==='missing')missing++
    else member('media/'+r.sha256.slice(0,2)+'/'+r.sha256,r.bytes)
   }
  }
  rows.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)
 }
 if(members.size+1!==entries.size)reject('unexpected archive members')
 for(const [name,size] of members)if(entries.get(name)?.size!==size)reject('missing or inconsistent declared member')
 if(enc.encode(canon(m)).length>MANIFEST)reject('canonical manifest too large')
 const logical={...m,assets:m.assets.map(({storage,...rest})=>rest)}
 return {title:m.title,projectId:m.projectId,revisionId:m.revisionId,parents:m.parents,ownerApp:m.ownerApp,documents:m.documents.length,assets:m.assets.length,missing,
  fingerprint:sha(enc.encode(canon(logical)))}
}
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength)
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=(n>>>1)^((n&1)?0xedb88320:0);return n>>>0})
const crc32=b=>{let c=0xffffffff;for(const x of b)c=(c>>>8)^crcTable[(c^x)&255];return (~c)>>>0}
const nameOK=n=>n==='project.json'||
 (n.startsWith('docs/')&&n.endsWith('.json')&&uuid.test(n.slice(5,-5)))||
 /^media\/[a-f0-9]{2}\/[a-f0-9]{64}$/.test(n)&&n.slice(6,8)===n.slice(9,11)
const u64=(v,p)=>{
 const hi=v.getUint32(p+4,true),lo=v.getUint32(p,true)
 if(hi||lo>LIMIT)reject('ZIP64 value exceeds profile')
 return lo
}
function sizes(raw,extra){
 const need=raw.filter(x=>x===0xffffffff).length,d=view(extra)
 if(need?extra.length!==4+need*8||d.getUint16(0,true)!==1||d.getUint16(2,true)!==need*8:extra.length!==0)reject('invalid ZIP64 extra')
 let p=4
 return raw.map(x=>{if(x===0xffffffff){x=u64(d,p);p+=8}if(x>LIMIT)reject('ZIP offset or size exceeds profile');return x})
}
// Read metadata and structural local headers only, never the document/media bytes.
// All reads are range-checked first; only bounded STORE/ZIP64 profiles are accepted.
export async function inspectCreative(reader){
 const len=reader.size
 if(!int(len,22,LIMIT))reject('project exceeds the 1 GiB metadata-indexing profile')
 async function read(offset,count){
  if(!int(offset,0,len)||!int(count,0,DIR)||offset+count>len)reject('invalid archive offsets')
  const r=await reader.read(offset,count)
  if(!(r instanceof Uint8Array)||r.length!==count)reject('unable to read selected file')
  return r
 }
 const tail=view(await read(len-22,22))
 if(tail.getUint32(0,true)!==0x06054b50||tail.getUint16(4,true)||tail.getUint16(6,true)||tail.getUint16(20,true))reject('invalid ZIP end')
 let values=[tail.getUint16(8,true),tail.getUint16(10,true),tail.getUint32(12,true),tail.getUint32(16,true)],end=len-22
 const sentinel=i=>i<2?0xffff:0xffffffff
 if(values.some((v,i)=>v===sentinel(i))){
  const loc=view(await read(end-20,20)),off=u64(loc,8)
  if(loc.getUint32(0,true)!==0x07064b50||loc.getUint32(4,true)||loc.getUint32(16,true)!==1||off+56!==end-20)reject('ZIP64 locator mismatch')
  const z=view(await read(off,56))
  if(z.getUint32(0,true)!==0x06064b50||u64(z,4)!==44||z.getUint16(14,true)>45||z.getUint32(16,true)||z.getUint32(20,true))reject('ZIP64 end mismatch')
  values=values.map((v,i)=>{const n=u64(z,[24,32,40,48][i]);if(v!==sentinel(i)&&v!==n)reject('conflicting ZIP ends');return n});end=off
 }
 const [count,total,cdSize,cdOffset]=values
 if(!int(count,1,10000)||count!==total||cdOffset+cdSize!==end||cdSize>count*(46+73+28)||cdSize>DIR)reject('archive directory limits')
 const cd=await read(cdOffset,cdSize),d=view(cd),entries=new Map();let p=0
 for(let i=0;i<count;i++){
  if(p+46>cdSize||d.getUint32(p,true)!==0x02014b50)reject('invalid central directory')
  const flags=d.getUint16(p+8,true),method=d.getUint16(p+10,true),crc=d.getUint32(p+16,true),n=d.getUint16(p+28,true),extra=d.getUint16(p+30,true),attr=d.getUint32(p+38,true),host=cd[p+5],mode=attr>>>16
  if((flags&~0x800)||method||d.getUint16(p+6,true)>45||!([0,3,10,19].includes(host))||
   d.getUint16(p+32,true)||d.getUint16(p+34,true)||d.getUint16(p+36,true)||(attr&0xffff&~0x20)||(mode&~0o100777)||([0,10].includes(host)&&mode)||
   n<1||n>73||extra>28||p+46+n+extra>cdSize)reject('unsupported member profile')
  const [size,packed,offset]=sizes([d.getUint32(p+24,true),d.getUint32(p+20,true),d.getUint32(p+42,true)],cd.subarray(p+46+n,p+46+n+extra))
  if(size!==packed)reject('STORE size mismatch')
  const raw=cd.subarray(p+46,p+46+n)
  if(raw.some(x=>x>127))reject('non-ASCII member')
  const name=dec.decode(raw)
  if(!nameOK(name)||entries.has(name)||offset>=cdOffset)reject('invalid or duplicate member')
  entries.set(name,{name,n,flags,crc,size,offset,tm:d.getUint16(p+12,true),date:d.getUint16(p+14,true)});p+=46+n+extra
 }
 if(p!==cdSize)reject('unclaimed central directory bytes')
 let next=0
 for(const e of [...entries.values()].sort((a,b)=>a.offset-b.offset)){
  if(e.offset!==next||e.offset+30+e.n>cdOffset)reject('overlapping or unclaimed archive data')
  const h=await read(e.offset,30+e.n),v=view(h),extra=v.getUint16(28,true)
  if(v.getUint32(0,true)!==0x04034b50||v.getUint16(4,true)>45||v.getUint16(6,true)!==e.flags||v.getUint16(8,true)||v.getUint16(10,true)!==e.tm||v.getUint16(12,true)!==e.date||v.getUint32(14,true)!==e.crc||v.getUint16(26,true)!==e.n||extra>20||e.offset+30+e.n+extra+e.size>cdOffset||dec.decode(h.subarray(30))!==e.name)reject('local header mismatch')
  const [size,packed]=sizes([v.getUint32(22,true),v.getUint32(18,true)],extra?await read(e.offset+30+e.n,extra):new Uint8Array())
  if(size!==e.size||packed!==e.size)reject('local member size mismatch')
  e.start=e.offset+30+e.n+extra;next=e.start+e.size
 }
 if(next!==cdOffset)reject('archive extent mismatch')
 const e=entries.get('project.json')
 if(!e||e.size>MANIFEST)reject('missing or oversized manifest')
 const b=await read(e.start,e.size)
 if(crc32(b)!==e.crc)reject('manifest checksum mismatch')
 const result=manifest(b,entries);result.fingerprint=await result.fingerprint
 return result
}
export function projectMetadata(x){
 // A card and its sync envelope contain only validated, portable scalars.
 // Never store a native token, path, media, or a claim of local availability.
 if(!obj(x)||!label(x.title)||typeof x.projectId!=='string'||!uuid.test(x.projectId)||typeof x.revisionId!=='string'||!uuid.test(x.revisionId)||x.projectId===x.revisionId||x.ownerApp!=='cut'||typeof x.fingerprint!=='string'||!hash.test(x.fingerprint)||!Array.isArray(x.parents)||x.parents.length>2||new Set([x.projectId,x.revisionId,...x.parents]).size!==2+x.parents.length||x.parents.some(p=>typeof p!=='string'||!uuid.test(p))||!int(x.documents,0,9999)||!int(x.assets,0,9999)||!int(x.missing,0,x.assets))reject('invalid creative card')
 return {title:x.title,projectId:x.projectId,revisionId:x.revisionId,ownerApp:x.ownerApp,fingerprint:x.fingerprint,parents:[...x.parents],documents:x.documents,assets:x.assets,missing:x.missing}
}
export function classifyCreative(items,meta){
 const related=items.filter(n=>n.creative?.projectId===meta.projectId)
 const matching=related.filter(n=>n.creative.revisionId===meta.revisionId)
 if(matching.some(n=>n.creative.fingerprint!==meta.fingerprint))return {kind:'collision'}
 if(matching.length)return {kind:'same',card:matching[0]}
 return {kind:related.length?'revision':'new'}
}

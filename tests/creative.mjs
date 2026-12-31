import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {inspectCreative,projectMetadata,classifyCreative} from '../app/creative.js'
import {make,uid} from '../app/model.js'
import {portable,seal,unseal,merge} from '../app/sync.js'
const root=new URL('./creative-fixtures/',import.meta.url),index=JSON.parse(fs.readFileSync(new URL('index.json',root),'utf8'))
const load=n=>fs.readFileSync(new URL(n+'.g6project',root))
const read=(bytes,ranges=[])=>inspectCreative({size:bytes.length,read:(o,n)=>{ranges.push([o,o+n]);return new Uint8Array(bytes.subarray(o,o+n))}})
test('Independent toolkit metadata corpus; no document/media validation claim',async()=>{
 const payloadOnly=['duplicate-json-document','wrong-media-hash']
 let passed=0,rejected=0,metadataOnly=0
 for(const [name,row] of Object.entries(index)){
  const b=load(name)
  if(row.valid){
   assert.equal((await read(b)).fingerprint,row.logicalSha256,name);passed++
  }else if(payloadOnly.includes(name)){
   assert.ok((await read(b)).fingerprint,name);metadataOnly++
  }else{await assert.rejects(read(b),/Cannot index project/,name);rejected++}
 }
 console.log({passed,rejected,metadataOnly})
 assert.ok(passed>=6&&rejected>=23)
})
test('No resource payload ranges requested by manifest reader',async()=>{
 const b=load('embedded'),ranges=[]
 await read(b,ranges)
 for(let p=0;b.readUInt32LE(p)===0x04034b50;){
  const n=b.readUInt16LE(p+26),x=b.readUInt16LE(p+28),size=b.readUInt32LE(p+22),name=b.toString('ascii',p+30,p+30+n),start=p+30+n+x
  if(name!=='project.json')for(const [a,z] of ranges)assert.ok(z<=start||a>=start+size,'resource payload '+name+' was read')
  p=start+size
 }
})
test('ZIP64 local extras, logically identical missing media and bounded requests',async()=>{
 const a=await read(load('embedded')),b=await read(load('missing'))
 assert.equal(a.fingerprint,b.fingerprint);assert.notEqual(a.missing,b.missing)
 assert.equal((await read(load('forced-zip64'))).fingerprint,a.fingerprint)
 await assert.rejects(inspectCreative({size:2**31,read(){throw Error('unbounded read')}}),/profile/)
 await assert.rejects(inspectCreative({size:22,read:()=>new Uint8Array(2)}),/unable to read/)
})
test('Metadata scalar allowlist and backwards compatible encrypted workspace',async()=>{
 const meta=await read(load('embedded')),n=make('project',meta.title,{creative:{...meta,token:'PRIVATE-TOKEN',path:'PRIVATE-PATH'},permission:'PRIVATE-GRANT',token:'PRIVATE-TOKEN'})
 const w={id:uid(),title:'Fixture',items:[n],marks:[],positions:{[n.id]:{x:2,y:3,path:'PRIVATE-PATH'}},sources:[{path:'PRIVATE-SOURCE'}]}
 const data=portable(w),s=JSON.stringify(data)
 assert.ok(!s.includes('PRIVATE-'))
 const plain=await unseal(await seal(data,'Synthetic private phrase 231'),'Synthetic private phrase 231')
 assert.deepEqual(plain,data)
 assert.throws(()=>projectMetadata({...meta,revisionId:meta.projectId}),/invalid creative card/)
 assert.throws(()=>projectMetadata({...meta,ownerApp:'https://invalid.example'}),/invalid creative card/)
 const forged=structuredClone(data);forged.items[0].creative.available=true;forged.items[0].creative.uri='PRIVATE-URI'
 const imported=await unseal(await seal(forged,'Synthetic private phrase 231'),'Synthetic private phrase 231')
 assert.ok(!JSON.stringify(imported).includes('PRIVATE-URI'));assert.equal(imported.items[0].creative.available,undefined)
 // Generated values are optional typed scalars, not arbitrary metadata bags.
 // A user can still deliberately put filesystem-looking text in a note/title.
 const malformed=structuredClone(data),item=malformed.items[0]
 item.created={path:'PRIVATE-CREATED'};item.updated={privateLocator:'PRIVATE-UPDATED'}
 item.archived={uri:'PRIVATE-FLAG'};item.pinned='PRIVATE-BOOLEAN';item.starter=1
 item.title='Selected C:/example/project.g6project';item.body='My notes about /storage/example'
 const bookmark={id:uid(),rev:uid(),title:'View',history:[],updated:{token:'PRIVATE-MARK'},archived:[],camera:{x:0,y:1,z:2,path:'PRIVATE-CAMERA'}}
 malformed.marks.push(bookmark)
 const safe=await unseal(await seal(malformed,'Synthetic private phrase 231'),'Synthetic private phrase 231')
 assert.ok(!JSON.stringify(safe).includes('PRIVATE-'))
 assert.equal(safe.items[0].title,item.title);assert.equal(safe.items[0].body,item.body)
 for(const k of ['created','updated','archived','pinned','starter'])assert.ok(!Object.hasOwn(safe.items[0],k),k)
 assert.deepEqual(safe.marks[0].camera,{x:0,y:1,z:2});assert.ok(!Object.hasOwn(safe.marks[0],'updated')&&!Object.hasOwn(safe.marks[0],'archived'))
 const legitimate=structuredClone(data)
 Object.assign(legitimate.items[0],{created:0,updated:1700000000000,archived:false,pinned:true,starter:false})
 legitimate.marks.push({...bookmark,updated:1700000000000,archived:false,camera:{x:0,y:1,z:2}})
 assert.deepEqual(await unseal(await seal(legitimate,'Synthetic private phrase 231'),'Synthetic private phrase 231'),portable(legitimate))
 const bounds=structuredClone(data);bounds.items[0].updated=8640000000000001;bounds.items[0].created=-1
 assert.ok(!Object.hasOwn(portable(bounds).items[0],'updated')&&!Object.hasOwn(portable(bounds).items[0],'created'))
 bounds.positions[bounds.items[0].id]={x:{token:'PRIVATE-POINT'},y:1};assert.throws(()=>portable(bounds),/Invalid workspace position/)
})
test('Exact duplicate, independent revision, same-revision collision are distinct',async()=>{
 const a=await read(load('embedded')),alias=await read(load('missing')),c=await read(load('collision')),d=await read(load('revision'))
 const card=make('project',a.title,{creative:a}),items=[card]
 assert.equal(classifyCreative(items,a).kind,'same');assert.equal(classifyCreative(items,alias).kind,'same')
 assert.equal(classifyCreative(items,c).kind,'collision');assert.equal(classifyCreative(items,d).kind,'revision')
 assert.equal(classifyCreative(items,{...d,projectId:uid()}).kind,'new')
 const w={id:uid(),title:'Fixture',items,marks:[],positions:{}}
 const r=structuredClone(w);r.items[0].creative=c
 const merged=await merge(w,r)
 assert.equal(merged.stats.conflicts,1);assert.equal(merged.result.items.length,2)
 assert.equal((await merge(merged.result,r)).stats.conflicts,0)
 assert.deepEqual(merged.result.items.map(x=>x.creative.fingerprint),[a.fingerprint,c.fingerprint])
})

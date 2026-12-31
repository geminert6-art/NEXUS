import test from 'node:test'
import assert from 'node:assert/strict'
import {make,touch,uid} from '../app/model.js'
import {merge,portable,seal,unseal} from '../app/sync.js'
const ids=w=>w.items.map(n=>[n.id,n.rev,n.body,n.conflictOrigin??null]).sort((a,b)=>a[0].localeCompare(b[0]))
const values=w=>w.items.map(n=>n.body).sort()
const combine=async(a,b)=>(await merge(a,b)).result
const fixture=()=>({id:uid(),title:'Fixture',items:[make('note','Original',{body:'base'})],marks:[],positions:{}})
const fork=(w,body)=>{const x=structuredClone(w);x.items[0].body=body;touch(x.items[0]);return x}
test('Parallel merge converges; true copy edits survive',async()=>{
 const seed=fixture(),a=fork(seed,'A'),b=fork(seed,'B'),c=fork(seed,'C'),primary=seed.items[0].id
 const ab=await combine(a,b),ba=await combine(b,a),ac=await combine(a,c),ca=await combine(c,a),bc=await combine(b,c)
 assert.deepEqual(ids(ab),ids(ba));assert.deepEqual(values(await combine(ab,ba)),['A','B'])
 const abc=await combine(ab,ac),other=await combine(ca,bc)
 assert.deepEqual(values(abc),['A','B','C']);assert.deepEqual(ids(abc),ids(other));assert.deepEqual(ids(await combine(abc,other)),ids(abc))
 const copyId=ab.items.find(n=>n.id!==primary).id,x=structuredClone(ab),y=structuredClone(ba)
 x.items.find(n=>n.id===copyId).body='left edit';touch(x.items.find(n=>n.id===copyId))
 y.items.find(n=>n.id===copyId).body='right edit';touch(y.items.find(n=>n.id===copyId))
 const edits=await combine(x,y);assert.equal(edits.items.length,3);assert(edits.items.some(n=>n.body==='left edit'));assert(edits.items.some(n=>n.body==='right edit'));assert.deepEqual(ids(edits),ids(await combine(y,x)))
 const aged=structuredClone(ab);for(let i=0;i<95;i++){const n=aged.items.find(n=>n.id===copyId);n.body='edited '+i;touch(n)}
 const agedSync=await combine(aged,ba);assert.equal(agedSync.items.length,2);assert(agedSync.items.some(n=>n.body==='edited 94'))
 assert.equal((await combine(fork(seed,'same'),fork(seed,'same'))).items.length,2)
 const legacy=structuredClone(ab);legacy.items.push(make('note','Original (conflict copy)',{body:ab.items.find(n=>n.id===copyId).body}));assert.equal((await combine(ab,legacy)).items.length,3)
 for(let i=0;i<80;i++){const p=fork(seed,'p'+i),q=fork(seed,'q'+i),r=fork(seed,'r'+i),pq=await combine(p,q),pr=await combine(p,r),qr=await combine(q,r);assert.deepEqual(ids(await combine(pq,pr)),ids(await combine(qr,pq)))}
})
test('Compatible version only upgrades for real receipts; corruption refuses',async()=>{
 const seed=fixture(),pass='Synthetic passphrase only 123',legacy=await seal(portable(seed),pass)
 assert.equal(JSON.parse(legacy).format,'NEXUS/1');assert.deepEqual((await unseal(legacy,pass)).items,seed.items)
 const ab=await combine(fork(seed,'A'),fork(seed,'B')),text=await seal(portable(ab),pass)
 assert.equal(JSON.parse(text).format,'NEXUS/2');assert.deepEqual(ids(await unseal(text,pass)),ids(ab))
 assert.equal(JSON.parse(await seal(portable(seed),pass,{minimumFormat:'NEXUS/2'})).format,'NEXUS/2')
 const altered=JSON.parse(text);altered.format='NEXUS/1';await assert.rejects(unseal(JSON.stringify(altered),pass))
 const malformed=structuredClone(ab);malformed.items.find(n=>n.resolution).resolution.winner=uid();await assert.rejects(unseal(await seal(malformed,pass),pass),/Invalid conflict lineage/)
 const corrupt=structuredClone(ab);corrupt.items[0].body+=' edited without revision';await assert.rejects(merge(ab,corrupt),/Invalid conflict lineage/)
})
test('Positions are view data; derived IDs fail closed on unrelated collision',async()=>{
 const seed=fixture(),id=seed.items[0].id,a=structuredClone(seed),b=structuredClone(seed)
 a.positions[id]={x:1,y:2};b.positions[id]={x:3,y:4};assert.deepEqual((await combine(a,b)).positions[id],{x:1,y:2});assert.deepEqual((await combine(b,a)).positions[id],{x:3,y:4})
 touch(a.items[0]);a.items[0].body='left';touch(b.items[0]);b.items[0].body='right';a.items[0].links=['g-private']
 const ab=await combine(a,b),copy=ab.items.find(n=>n.id!==id).id
 assert.deepEqual(ab.positions[ab.items.find(n=>n.body==='left').id],{x:1,y:2});assert.deepEqual(ab.positions[ab.items.find(n=>n.body==='right').id],{x:3,y:4});assert(ab.items.find(n=>n.id===id).links.includes('g-private'));assert(!JSON.stringify(portable(ab)).includes('g-private'))
 const occupied=structuredClone(a);occupied.marks.push(touch({id:copy,title:'Unrelated',camera:{x:1,y:2,z:1}}));await assert.rejects(merge(occupied,b),/Invalid conflict lineage/)
})
test('Only a proven direct continuation advances an untouched derived copy',async()=>{
 const s=fixture(),primary=s.items[0].id,a=fork(s,'A1'),b=fork(s,'B1')
 a.items[0].rev='1'.repeat(32);b.items[0].rev='2'.repeat(32)
 const ab=await combine(a,b),copy=ab.items.find(n=>n.id!==primary).id
 assert.equal(ab.items.find(n=>n.id===primary).body,'A1')
 const b2=fork(b,'B2');b2.items[0].rev='3'.repeat(32)
 const continued=await combine(ab,b2);assert.equal(continued.items.length,2);assert.equal(continued.items.find(n=>n.id===copy).body,'B2');assert.deepEqual(ids(continued),ids(await combine(b2,ab)))
 const b3=fork(b2,'B3');b3.items[0].rev='4'.repeat(32)
 const continued3=await combine(continued,b3);assert.equal(continued3.items.length,2);assert.equal(continued3.items.find(n=>n.id===copy).body,'B3')
 assert.deepEqual(ids(await combine(continued3,ab)),ids(continued3))
 const edited=structuredClone(ab);const n=edited.items.find(n=>n.id===copy);n.body='B1 independently edited';touch(n)
 const preserve=await combine(edited,b2);assert.deepEqual(values(preserve),['A1','B1 independently edited','B2'])
 const archived=structuredClone(ab);const q=archived.items.find(n=>n.id===copy);q.archived=true;touch(q)
 const withArchive=await combine(archived,b2);assert(withArchive.items.find(n=>n.id===copy).archived);assert.equal(withArchive.items.length,3)
 const gap=await combine(ab,b3);assert.deepEqual(values(gap),['A1','B1','B3'])
 const otherB2=fork(b,'B2 alternative');otherB2.items[0].rev='5'.repeat(32);const other=await combine(ab,otherB2)
 const nested=await combine(continued,other);assert.deepEqual(values(nested),['A1','B2','B2 alternative']);assert.deepEqual(ids(nested),ids(await combine(other,continued)))
})
test('Actual legacy V1 encryption strips unknown lineage and preserves user text',async()=>{
 const w=fixture(),pass='Synthetic migration phrase 321';w.items[0].body='Intentionally retained user text';w.items[0].conflictOrigin={id:'not-valid',rev:'not-valid'};w.items[0].copyAdvance={tip:'private-token'}
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),encoder=new TextEncoder()
 const raw=await crypto.subtle.importKey('raw',encoder.encode(pass),'PBKDF2',false,['deriveKey'])
 const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode('NEXUS/1')},key,encoder.encode(JSON.stringify(w)))
 const old=JSON.stringify({format:'NEXUS/1',salt:Buffer.from(salt).toString('base64'),iv:Buffer.from(iv).toString('base64'),data:Buffer.from(encrypted).toString('base64')})
 const imported=await unseal(old,pass);assert.equal(imported.items[0].body,'Intentionally retained user text');assert(!Object.hasOwn(imported.items[0],'conflictOrigin')&&!Object.hasOwn(imported.items[0],'copyAdvance'))
 const preserved=await seal(imported,pass);assert.equal(JSON.parse(preserved).format,'NEXUS/1')
})
test('Bookmarks preserve independent camera edits and archival intent',async()=>{
 const s=fixture(),m=touch({id:uid(),title:'Position',camera:{x:1,y:1,z:1}});s.marks=[m]
 const a=structuredClone(s),b=structuredClone(s);a.marks[0].camera={x:3,y:4,z:2};touch(a.marks[0]);b.marks[0].camera={x:-7,y:2,z:3};b.marks[0].archived=true;touch(b.marks[0]);const ab=await combine(a,b),ba=await combine(b,a)
 assert.equal(ab.marks.length,2);assert.equal(ab.marks.filter(q=>q.archived).length,1);assert.deepEqual(ab.marks.map(q=>[q.id,q.rev,q.camera]).sort(),ba.marks.map(q=>[q.id,q.rev,q.camera]).sort())
})
test('Long sequential continuation does not consume concurrent-head budget',async()=>{
 const s=fixture(),a=fork(s,'A1'),b=fork(s,'B1');a.items[0].rev='1'.repeat(32);b.items[0].rev='2'.repeat(32)
 const primary=s.items[0].id;let merged=await combine(a,b);const id=merged.items.find(n=>n.id!==primary).id;let tip=b
 for(let i=2;i<=110;i++){tip=fork(tip,'B'+i);merged=await combine(merged,tip);assert.equal(merged.items.length,2);assert.equal(merged.items.find(n=>n.id===id).body,'B'+i);assert.equal(merged.items.find(n=>n.id===primary).resolution.heads.length,2)}
})
test('Same-revision links omitted by a portable subset are preserved without forgiving real disagreement',async()=>{
 const w=fixture(),linked=make('note','Linked');w.items.push(linked);w.items[0].links=[linked.id];touch(w.items[0]);const subset=structuredClone(w);subset.items.pop();const portableSubset=portable(subset)
 const both=await combine(w,portableSubset);assert.deepEqual(both.items[0].links,[linked.id]);assert.deepEqual((await combine(portableSubset,w)).items.find(n=>n.id===w.items[0].id).links,[linked.id]);assert.equal(both.items.length,2)
 const mismatch=structuredClone(w);mismatch.items[0].links=[];await assert.rejects(merge(w,mismatch),/Invalid conflict lineage/)
})
test('Long winning-primary continuation keeps other live branch and prunes old head',async()=>{
 const s=fixture(),a=fork(s,'A1'),b=fork(s,'B1');a.items[0].rev='1'.repeat(32);b.items[0].rev='2'.repeat(32)
 const primary=s.items[0].id;let merged=await combine(a,b),tip=a;const copy=merged.items.find(n=>n.id!==primary).id
 for(let i=2;i<=110;i++){tip=fork(tip,'A'+i);const left=await combine(merged,tip),right=await combine(tip,merged);assert.deepEqual(ids(left),ids(right));merged=left;assert.equal(merged.items.length,2);assert.equal(merged.items.find(n=>n.id===primary).body,'A'+i);assert.equal(merged.items.find(n=>n.id===copy).body,'B1');assert.equal(merged.items.find(n=>n.id===primary).resolution.heads.length,2)}
 const later=await combine(merged,b);assert.equal(later.items.length,2);assert.equal(later.items.find(n=>n.id===copy).body,'B1')
})

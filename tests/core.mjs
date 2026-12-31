import test from 'node:test'
import assert from 'node:assert/strict'
import {graph,make,makeIndex,search,touch,uid} from '../app/model.js'
import {merge,portable,seal,unseal} from '../app/sync.js'
const ws={id:uid(),title:'Synthetic',items:[make('note','My Lighthouse',{body:'Fixture text',tags:['travel']})],positions:{},marks:[]}
test('Portable copy strips granted links, paths, activity and local positions',()=>{
 const c=structuredClone(ws);c.sources=[{path:'DO-NOT-TRANSFER'}];c.items[0].links=['gpath'];c.positions.gpath={x:0,y:1};c.log=['sensitive']
 const s=JSON.stringify(portable(c))
 assert.ok(!s.includes('gpath')&&!s.includes('DO-NOT-TRANSFER')&&!s.includes('sensitive'))
})
test('Authenticated encryption, wrong passphrase, corrupt payload',async()=>{
 const p='Synthetic passphrase for test',t=await seal(portable(ws),p)
 assert.ok(!t.includes('Lighthouse'))
 assert.deepEqual((await unseal(t,p)).items,ws.items)
 await assert.rejects(unseal(t,'wrong passphrase'))
 const c=JSON.parse(t);c.data='!' + c.data.slice(1)
 await assert.rejects(unseal(JSON.stringify(c),p))
})
test('Merge newer, stale, divergent, then converge',async()=>{
 const a=structuredClone(ws),b=structuredClone(ws)
 a.items[0].body='A';touch(a.items[0]);b.items[0].body='B';touch(b.items[0])
 assert.equal((await merge(ws,a)).result.items[0].body,'A')
 assert.equal((await merge(a,ws)).result.items[0].body,'A')
 const x=await merge(a,b)
 assert.equal(x.stats.conflicts,1);assert.deepEqual(x.result.items.map(n=>n.body).sort(),['A','B'])
 assert.equal((await merge(b,x.result)).stats.conflicts,0)
})
test('References, project membership, tag and manual edges',()=>{
 let p=make('project','First'),n=make('note','Second',{parent:p.id,tags:['tag']}),t=make('task','Task',{body:'[[First]]',tags:['tag']}),a=make('idea','Title',{links:[n.id]})
 assert.deepEqual(new Set(graph([p,n,t,a]).edges.map(e=>e.reason)),new Set(['Reference','Project','#tag','Manual']))
 assert.equal(graph([p,n,t,a],{},false).edges.length,2)
 assert.deepEqual(search(makeIndex([p,n,t,a]),'type:task #tag'),[t.id])
})
test('12,000 files and indexed search',()=>{
 const rows=[{type:'folder',id:'root',title:'Synthetic'},...Array.from({length:12000},(_,i)=>({type:'file',id:'n'+i,title:'File '+i,parent:'root'}))]
 const before=performance.now(),g=graph(rows),idx=makeIndex(rows),middle=performance.now()
 assert.equal(g.edges.length,12000);assert.equal(search(idx,'11999')[0],'n11999')
 console.log('Graph + index',Math.round(middle-before),'ms, search',Math.round(performance.now()-middle),'ms')
})
test('Older revision of a preserved divergent branch does not create another copy',async()=>{
 const a=structuredClone(ws),b=structuredClone(ws)
 a.items[0].body='A';touch(a.items[0]);b.items[0].body='B1';touch(b.items[0]);const prior=structuredClone(b)
 b.items[0].body='B2';touch(b.items[0]);const merged=(await merge(a,b)).result
 const again=await merge(merged,prior)
 assert.equal(again.stats.conflicts,0);assert.deepEqual(again.result.items.map(n=>n.body).sort(),['A','B2'])
})

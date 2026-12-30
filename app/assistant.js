// Optional on-device English semantic retrieval. All model resources are bundled.
importScripts('lib/ort.js')
let model,vocab
const cache=new Map()
async function initialize(){
 if(model)return
 ort.env.wasm.numThreads=1
 ort.env.wasm.wasmPaths={mjs:new URL('lib/core.js',location.href).href,wasm:new URL('lib/core.wasm',location.href).href}
 const words=await (await fetch('model/vocab.txt')).text()
 vocab=new Map(words.split(/\r?\n/).map((w,i)=>[w,i]))
 const bytes=await (await fetch('model/minilm.onnx')).arrayBuffer()
 model=await ort.InferenceSession.create(new Uint8Array(bytes),{executionProviders:['wasm'],graphOptimizationLevel:'all'})
}
function tokenizer(text){
 const result=[101]
 for(const word of text.toLowerCase().normalize('NFD').replace(/\p{Mn}/gu,'').match(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu)||[]){
  let begin=0
  if(word.length>100){result.push(100);continue}
  while(begin<word.length){
   let end=word.length,id
   while(end>begin){id=vocab.get((begin?'##':'')+word.slice(begin,end));if(id!=null)break;end--}
   if(id==null){result.push(100);break}
   result.push(id);begin=end
  }
  if(result.length>=95)break
 }
 return [...result.slice(0,95),102]
}
async function embed(text){
 if(cache.has(text))return cache.get(text)
 const ids=tokenizer(text),n=ids.length,t=v=>new ort.Tensor('int64',BigInt64Array.from(v,x=>BigInt(x)),[1,n])
 const inputs={input_ids:t(ids),attention_mask:t(ids.map(()=>1)),token_type_ids:t(ids.map(()=>0))}
 const results=await model.run(inputs)
 const hidden=results.last_hidden_state||Object.values(results)[0],dim=hidden.dims.at(-1),vec=new Float32Array(dim)
 for(let i=0;i<hidden.data.length;i++)vec[i%dim]+=hidden.data[i]
 const norm=Math.hypot(...vec)||1
 for(let i=0;i<vec.length;i++)vec[i]/=norm
 for(const t of Object.values(results))t.dispose?.()
 for(const t of Object.values(inputs))t.dispose?.()
 if(cache.size>460)cache.clear()
 cache.set(text,vec);return vec
}
onmessage=async({data:{id,text,rows}})=>{
 try{
  await initialize()
  const q=await embed(text),rank=[]
  for(const row of rows){
   const v=await embed(row.text);let score=0;for(let j=0;j<v.length;j++)score+=q[j]*v[j]
   rank.push({...row,score})
   if(rank.length%5===0)postMessage({id,progress:rank.length})
  }
  postMessage({id,rank:rank.sort((a,b)=>b.score-a.score).slice(0,8)})
 }catch(e){postMessage({id,error:String(e.message||e).slice(0,250)})}
}

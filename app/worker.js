import {graph,makeIndex,search} from './model.js'
let rows=[]
onmessage=({data:d})=>{
 if(d.type==='search'){postMessage({seq:d.seq,ids:search(rows,d.q,d.limit)});return}
 const start=performance.now()
 rows=makeIndex(d.nodes)
 postMessage({generation:d.generation,...graph(d.nodes,d.positions,d.automatic),ms:performance.now()-start})
}

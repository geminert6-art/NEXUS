// Deterministic purpose-only synthetic workspace; encrypted with random nonce/salt.
import {writeFile,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {make,touch} from '../../app/model.js'
import {seal,unseal,portable} from '../../app/sync.js'
const pass='Synthetic native exchange fixture 123'
const [mode,dir]=process.argv.slice(2)
if(mode==='write'){
 const note=make('note','Native branch fixture',{body:'Synthetic base revision'})
 const base={id:'e12c54b18caf432d9ac116c9e3dcae01',title:'Native exchange fixture',items:[note],marks:[],positions:{}}
 const remote=structuredClone(base);remote.items[0].body='Native remote divergent content';touch(remote.items[0])
 for(const [name,w] of [['Nexus QA base.nexus',base],['Nexus QA remote.nexus',remote]]){
  const text=await seal(portable(w),pass);if(JSON.parse(text).format!=='NEXUS/1')throw Error('Expected V1 source fixture');await writeFile(join(dir,name),text)
 }
}else if(mode==='verify'){
 const text=await readFile(join(dir,'remote-result.nexus'),'utf8');if(JSON.parse(text).format!=='NEXUS/2')throw Error('Expected upgraded V2 file');
 const base=await unseal(await readFile(join(dir,'Nexus QA base.nexus'),'utf8'),pass),w=await unseal(text,pass)
 const bodies=w.items.map(n=>n.body).sort();if(JSON.stringify(bodies)!==JSON.stringify(['Native local divergent content','Native remote divergent content']))throw Error('Both true branches not preserved');
 const original=w.items.find(n=>n.id===base.items[0].id),copy=w.items.find(n=>n.id!==base.items[0].id)
 if(w.id!==base.id||w.items.length!==2||!original?.resolution||copy?.conflictOrigin?.id!==original.id)throw Error('Workspace/receipt identity mismatch')
 if(JSON.stringify(w)!==JSON.stringify(portable(w)))throw Error('Unexpected local-only fields')
 console.log('Actual selected native V2 payload decrypted, exact workspace lineage and both divergent bodies preserved.')
}else throw Error('Expected write or verify')

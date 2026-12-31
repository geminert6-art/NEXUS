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
 const text=await readFile(join(dir,'remote-result.nexus'),'utf8');if(JSON.parse(text).format!=='NEXUS/2')throw Error('Expected upgraded V2 file');const w=await unseal(text,pass);const bodies=w.items.map(n=>n.body).sort();if(JSON.stringify(bodies)!==JSON.stringify(['Native local divergent content','Native remote divergent content']))throw Error('Both true branches not preserved');console.log('Actual selected native V2 payload decrypted, both divergent bodies preserved.')
}else throw Error('Expected write or verify')

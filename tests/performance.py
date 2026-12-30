from browser import *
import json
with launch() as (b,url):
 p,e=page(b,url)
 r=p.evaluate("""async()=>{
 const {graph}=await import('./model.js'),s=NexusState.scene
 const nodes=[{id:'root',type:'folder',title:'Personal archive'},...Array.from({length:6000},(_,i)=>({id:'file'+i,type:'file',title:'Draft '+i+'.txt',parent:'root'}))]
 let t=performance.now()
 const g=graph(nodes),built=performance.now()-t
 s.set(g.points,g.edges,new Map(nodes.map(n=>[n.id,n])))
 const results={built,views:[]}
 for(const z of [1,30]){
  s.reset({x:0,y:0,z});let samples=[]
  for(let i=0;i<18;i++){
   const t=performance.now();s.render(t);samples.push(performance.now()-t)
   await new Promise(requestAnimationFrame)
  }
  samples.sort((a,b)=>a-b);results.views.push({...s.stats,z,median:samples[9],p90:samples[16]})
 }
 s.reset({x:0,y:0,z:1});return results
}""")
 print(json.dumps(r));assert r['views'][1]['candidates']<6001
 snap(p,'stress')
 q,errors=page(b,url,True)
 c=q.context.new_cdp_session(q)
 def touch(name,points):
  c.send('Input.dispatchTouchEvent',{'type':name,'touchPoints':[{'x':x,'y':y,'id':i} for i,(x,y) in enumerate(points)]})
 touch('touchStart',[(130,400),(260,400)])
 touch('touchMove',[(74,400),(319,400)])
 touch('touchEnd',[])
 q.wait_for_timeout(500)
 zoom=q.evaluate('NexusState.scene.camera.z')
 print('pinch zoom ratio',zoom)
 assert zoom>1.45
 assert not errors and not e

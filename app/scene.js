import {types} from './model.js'
const TAU=Math.PI*2,clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2})
const baseCam={x:0,y:0,z:1}
class Stars{
 constructor(el,low){
  this.el=el;this.data=new Float32Array(6*32768)
  try{
   if(low)throw Error()
   const g=el.getContext('webgl2',{alpha:true,antialias:false,depth:false,powerPreference:'low-power',premultipliedAlpha:true})
   if(!g)throw Error()
   this.gl=g
   const prog=g.createProgram()
   for(const [type,src] of [[g.VERTEX_SHADER,`#version 300 es
   layout(location=0) in vec4 point;
   layout(location=1) in vec2 kind;
   uniform vec3 size;
   out vec3 glow;
   void main(){
     gl_Position=vec4(point.x*2./size.x-1.,1.-point.y*2./size.y,0.,1.);
     gl_PointSize=max(1.,point.z*size.z);
     glow=vec3(point.w,kind);
   }`],[g.FRAGMENT_SHADER,`#version 300 es
   precision mediump float;
   in vec3 glow;
   out vec4 color;
   void main(){
     vec2 q=abs(gl_PointCoord*2.-1.);
     float d=length(q);
     float r=glow.z;
     float v=glow.y<.5 ? 1.-smoothstep(.15,1.,d) :
       .14*exp(-d*4.)+.48*exp(-d*15.)+1.-smoothstep(r*.4,r,d);
     if(glow.y>1.5) v+=.42*exp(-min(q.x,q.y)*155.)*exp(-d*4.4);
     float a=clamp(v*glow.x,0.,1.);
     color=vec4(a*.97,a*.985,a,a);
   }`]]){
    const shader=g.createShader(type);g.shaderSource(shader,src);g.compileShader(shader);if(!g.getShaderParameter(shader,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(shader))
    g.attachShader(prog,shader)
   }
   g.linkProgram(prog);if(!g.getProgramParameter(prog,g.LINK_STATUS))throw Error()
   g.useProgram(prog);this.size=g.getUniformLocation(prog,'size')
   g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer())
   g.enableVertexAttribArray(0);g.vertexAttribPointer(0,4,g.FLOAT,false,24,0)
   g.enableVertexAttribArray(1);g.vertexAttribPointer(1,2,g.FLOAT,false,24,16)
   g.enable(g.BLEND);g.blendFunc(g.ONE,g.ONE);g.clearColor(0,0,0,0)
   el.addEventListener('webglcontextlost',()=>{this.gl=null;el.hidden=true})
  }catch(e){this.gl=null;el.hidden=true}
 }
 start(w,h,r){this.i=0;this.w=w;this.h=h;this.r=r}
 push(x,y,d,a,k=0,core=.1){
  let i=this.i,b=this.data
  if(i+6>b.length){b=new Float32Array(b.length*2);b.set(this.data);this.data=b}
  b[i++]=x;b[i++]=y;b[i++]=d;b[i++]=a;b[i++]=k;b[i++]=core;this.i=i
 }
 draw(c){
  const g=this.gl,b=this.data
  if(g){
   g.viewport(0,0,this.el.width,this.el.height);g.clear(g.COLOR_BUFFER_BIT)
   g.uniform3f(this.size,this.w,this.h,this.r)
   g.bufferData(g.ARRAY_BUFFER,b.subarray(0,this.i),g.DYNAMIC_DRAW)
   g.drawArrays(g.POINTS,0,this.i/6);return
  }
  for(let i=0;i<this.i;i+=6){
   const x=b[i],y=b[i+1],r=b[i+2]/2,k=b[i+4],core=b[i+5]
   c.globalAlpha=Math.min(1,b[i+3])
   if(k){
    const grad=c.createRadialGradient(x,y,0,x,y,r)
    for(const [s,v] of [[0,1],[core*.69,.98],[core,.4],[.2,.12],[.52,.026],[1,0]])grad.addColorStop(s,'rgba(242,246,255,'+v+')')
    c.fillStyle=grad;c.fillRect(x-r,y-r,2*r,2*r)
   }else{c.fillStyle='white';c.fillRect(x-r*.6,y-r*.6,r*1.2,r*1.2)}
  }
  c.globalAlpha=1
 }
}
export class Scene{
 constructor(cb){
  this.cb=cb;this.canvas=document.querySelector('#map');this.ctx=this.canvas.getContext('2d')
  this.sky=document.querySelector('#sky');this.light=document.querySelector('#light')
  this.stars=new Stars(this.light,window.NexusAndroid?.reducedGraphics())
  this.opts={motion:true,quality:'auto',labels:true};this.pointers=new Map()
  this.camera={...baseCam};this.hit=[];this.samples=[];this.cost=0
  this.frame=this.frame.bind(this);this.resize();this.set([],[],new Map());this.bind()
  addEventListener('resize',()=>this.resize());document.addEventListener('visibilitychange',()=>this.paint())
  document.fonts.ready.then(()=>this.paint())
 }
 resize(){
  this.w=innerWidth;this.h=innerHeight;this.mobile=this.w<=740||this.h<=520;this.rot=this.h>this.w*1.2
  this.origin={x:this.w/2,y:this.h*.495}
  this.base=this.rot?Math.min((this.w-34)/680,(this.h-157)/1180):Math.min((this.w-(this.mobile?60:170))/1200,(this.h-(this.mobile?84:165))/700,1.6)
  this.base=Math.max(.2,this.base)
  this.low=this.opts.quality==='low'||this.opts.quality==='auto'&&this.slow
  this.ratio=Math.min(devicePixelRatio||1,this.low?1.15:this.mobile?1.8:2)
  for(const el of [this.canvas,this.light]){el.width=this.w*this.ratio;el.height=this.h*this.ratio}
  this.ctx.setTransform(this.ratio,0,0,this.ratio,0,0)
  if(this.active)this.focus(this.active,0)
  this.paint()
 }
 set(points,edges,nodes){
  this.points=points.map(p=>({...p,n:nodes.get(p.id)})).filter(p=>p.n)
  this.byId=new Map(this.points.map(p=>[p.id,p]));this.edges=edges.filter(e=>this.byId.has(e.a)&&this.byId.has(e.b))
  this.adj=new Map(this.points.map(p=>[p.id,[]]))
  for(const e of this.edges){this.adj.get(e.a).push(e);this.adj.get(e.b).push(e)}
  this.grid=new Map()
  for(const p of this.points){
   const k=Math.floor(p.x/64)+','+Math.floor(p.y/64)
   if(!this.grid.has(k))this.grid.set(k,[])
   this.grid.get(k).push(p)
  }
  this.paint()
 }
 get scale(){return this.base*this.camera.z}
 delta(x,y,z=this.camera.z){const s=this.base*z;return this.rot?{x:y/s,y:-x/s}:{x:x/s,y:y/s}}
 world(p,c=this.camera){const d=this.delta(p.x-this.origin.x,p.y-this.origin.y,c.z);return {x:c.x+d.x,y:c.y+d.y}}
 project(p){
  const x=(p.x-this.camera.x)*this.scale,y=(p.y-this.camera.y)*this.scale
  return {x:this.origin.x+(this.rot?-y:x),y:this.origin.y+(this.rot?x:y)}
 }
 visible(){
  if(this.points.length<450||this.drag?.kind==='star')return this.points
  const a=this.world({x:-120,y:-120}),b=this.world({x:this.w+120,y:this.h+120})
  const i=Math.floor(Math.min(a.x,b.x)/64),j=Math.floor(Math.min(a.y,b.y)/64),k=Math.floor(Math.max(a.x,b.x)/64),l=Math.floor(Math.max(a.y,b.y)/64)
  if((k-i+1)*(l-j+1)>this.grid.size*1.2)return this.points
  const out=[]
  for(let x=i;x<=k;x++)for(let y=j;y<=l;y++){const list=this.grid.get(x+','+y);if(list)out.push(...list)}
  return out.sort((a,b)=>b.score-a.score)
 }
 reset(c){this.active=this.hover=this.transition=this.returnTo=this.inertia=null;this.camera={...(c||baseCam)};this.paint()}
 fly(dest,ms=600){
  this.inertia=null;dest={x:dest.x,y:dest.y,z:clamp(dest.z,.012,90)}
  this.transition=null
  if(ms&&this.opts.motion)this.transition={dest,from:{...this.camera},start:performance.now(),ms}
  else{this.camera=dest;this.changed()}
  this.paint()
 }
 changed(){
  clearTimeout(this.store)
  this.store=setTimeout(()=>{if(!this.active&&!this.transition)this.cb.camera({...this.camera})},250)
 }
 zoom(factor,point=this.origin,animate=true){
  const c=animate&&this.transition?this.transition.dest:this.camera
  const p=this.world(point,c),z=clamp(c.z*factor,.012,90),off=this.delta(point.x-this.origin.x,point.y-this.origin.y,z)
  this.fly({x:p.x-off.x,y:p.y-off.y,z},animate?260:0)
 }
 fit(points=this.points,local=false){
  if(!points.length)return this.fly(baseCam)
  let l=Infinity,t=l,r=-l,b=-l
  for(const p of points){l=Math.min(l,p.x);t=Math.min(t,p.y);r=Math.max(r,p.x);b=Math.max(b,p.y)}
  const z=Math.min((this.w-(this.mobile?66:210))/Math.max(1,this.rot?b-t:r-l),(this.h-(this.mobile?190:200))/Math.max(1,this.rot?r-l:b-t))/this.base
  this.fly({x:(l+r)/2,y:(b+t)/2,z:local?Math.max(z,this.camera.z*1.6):Math.min(z,1.12)})
 }
 focus(id,ms=610){
  const p=this.byId.get(id);if(!p)return
  if(!this.active)this.returnTo={...this.camera}
  this.active=id;this.hover=null
  const panel=document.querySelector('#panel'),box=panel.getBoundingClientRect()
  const z=clamp(Math.max(this.camera.z,1.34/this.base),.015,7/this.base)
  const loc=this.mobile?{x:this.w*.5,y:Math.max(50,box.top*.5)}:{x:(this.w-box.width)*.5+16,y:this.h*.48}
  const off=this.delta(loc.x-this.origin.x,loc.y-this.origin.y,z)
  this.fly({x:p.x-off.x,y:p.y-off.y,z},ms)
 }
 release(back=true){
  this.active=this.hover=null
  if(back&&this.returnTo)this.fly(this.returnTo,490)
  else this.transition=null
  this.returnTo=null;this.paint()
 }
 threshold(p){return p.n.type==='file'&&p.siblings>22?Math.max(1.25,Math.sqrt(p.siblings)*.215):0}
 reveal(id){
  const p=this.byId.get(id);if(!p)return
  this.release(false)
  this.fly({x:p.x,y:p.y,z:Math.max(1.32/this.base,this.threshold(p)*1.15/this.base)})
  this.flash=id;clearTimeout(this.flashTimer);this.flashTimer=setTimeout(()=>{this.flash=null;this.paint()},2500)
 }
 paint(){
  clearTimeout(this.timer)
  if(!this.raf&&!document.hidden&&!this.freeze)this.raf=requestAnimationFrame(this.frame)
 }
 frame(time){
  this.raf=null;if(document.hidden||this.freeze)return
  const dt=Math.min(48,time-(this.last||time));this.last=time
  if(this.transition){
   const {start,from,dest,ms}=this.transition,k=clamp((time-start)/ms,0,1),f=k*k*(3-2*k)
   this.camera={x:from.x+(dest.x-from.x)*f,y:from.y+(dest.y-from.y)*f,z:from.z*Math.pow(dest.z/from.z,f)}
   if(k===1){this.transition=null;this.changed()}
  }
  if(this.inertia){
   const v=this.inertia
   this.camera.x+=v.x*dt;this.camera.y+=v.y*dt
   v.x*=Math.pow(.9,dt/16);v.y*=Math.pow(.9,dt/16)
   if(Math.hypot(v.x,v.y)*this.scale<.02){this.inertia=null;this.changed()}
  }
  const stamp=performance.now();this.render(this.opts.motion?time:0)
  const cost=performance.now()-stamp
  this.samples.push(cost);if(this.samples.length>140)this.samples.shift()
  this.cost=clamp(this.cost+(cost>17?1:-.25),0,30)
  if(this.cost>22&&!this.low&&this.opts.quality==='auto'){this.slow=true;this.resize()}
  if(this.transition||this.inertia)this.paint()
  else if(this.opts.motion)this.timer=setTimeout(()=>this.paint(),this.low?100:this.active?82:this.mobile?49:32)
 }
 render(time){
  const {w,h,ctx:c,camera:cam,active,stars:s,mobile,low}=this
  const selected=active||this.hover,adj=this.adj.get(selected)||[],near=new Set()
  for(const e of adj)if(e.reason!=='Folder'||near.size<12)near.add(e.a===selected?e.b:e.a)
  c.clearRect(0,0,w,h);s.start(w,h,this.ratio)
  const label=Math.round(cam.z*100)+'%',level=document.querySelector('#level')
  if(level.textContent!==label)level.textContent=label
  this.sky.style.transform='translate3d('+(-Math.tanh(cam.x/950)*w*.032)+'px,'+(-Math.tanh(cam.y/950)*h*.032)+'px,0) scale('+Math.max(1.08,1.12+Math.log(cam.z)*.045)+')'
  this.sky.style.opacity=active?'.39':'1'
  const visible=[],projected=new Map(),buckets=new Map(),far=cam.z<.55,dense=this.points.length>(mobile?70:150)
  this.hit=[]
  const candidates=this.visible()
  for(const p of candidates){
   let {x,y}=this.project(p)
   if(x< -110||y< -110||x>w+110||y>h+110)continue
   const chosen=p.id===selected||p.id===this.flash,related=near.has(p.id),special=chosen||related||p.id===this.drag?.id
   const th=this.threshold(p),file=p.n.type==='file'
   if((this.scale<th||far&&file)&&!special){
    s.push(x,y,1.3+2.2*Math.sin(p.phase*5)**2,(active?.3:1)*(.28+.44*Math.cos(p.phase*7)**2))
    if(far||this.scale<th*.7||p.phase/TAU>(this.scale/th)**5)continue
   }
   if(time&&!special){const d=(p.hub?1.6:3)*Math.min(1,cam.z);x+=d*Math.cos(time*.00018+p.phase);y+=d*Math.sin(time*.00021+p.phase)}
   if(!special&&(far||dense&&!p.hub)){
    const size=mobile?41:34
    const key=far&&p.n.parent&&this.byId.has(p.n.parent)?'g'+p.n.parent:far&&p.hub?'g'+p.id:(file?'f':'o')+Math.round(x/size)+','+Math.round(y/size)
    if(buckets.has(key)){const a=buckets.get(key);a.push(p);if(a.length<20)s.push(x,y,4,.38);continue}
    buckets.set(key,[p]);p.group=buckets.get(key)
   }else p.group=null
   let light=selected?(chosen?1:related?.95:active?.11:.4):1
   if(p.n.status==='done'&&!chosen)light*=.48
   const hub=p.hub||p.n.pinned,peak=hub&&p.n.pinned
   const v={x,y,p,chosen,related,light,hub,peak,file}
   projected.set(p.id,v);visible.push(v)
  }
  const drawn=new Set()
  let lines=0
  c.lineCap='round'
  for(const a of visible)for(const e of this.adj.get(a.p.id)||[]){
   if(drawn.has(e))continue
   const b=projected.get(e.a===a.p.id?e.b:e.a);if(!b)continue
   drawn.add(e)
   const main=selected&&(e.a===selected||e.b===selected)
   if(e.reason==='Folder'&&(this.byId.get(e.a)?.children||0)>18&&(!main||!near.has(e.a===selected?e.b:e.a)))continue
   if(!main&&lines>(low?540:1400))continue
   const d=dist(a,b);if(d<9)continue
   const opacity=main?.8:(selected?active?.035:.09:1)*(e.reason==='Manual'?.49:e.reason==='Project'?.34:e.reason[0]==='#'?.22:.27)*clamp(250/d,.33,1)
   c.strokeStyle='rgba(224,231,244,'+opacity+')';c.lineWidth=main?1.15:.85
   if(e.reason[0]==='#')c.setLineDash([2,5])
   c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();c.setLineDash([]);lines++
  }
  const labels=[]
  for(const v of visible){
   const {x,y,p,light,chosen,hub,peak,related}=v,count=p.group?.length||1
   const size=(peak?175:hub?111:p.degree>2?62:40)*(mobile?.84:1)*(chosen?1.31:1)*(dense&&!hub&&!chosen?.7:1)
   s.push(x,y,size,light*(hub?1.3:1.09)*(1+.05*Math.sin(p.phase+time*.001)),hub||chosen?2:1,hub?.095:.14)
   if(hub&&!low){
    s.push(x,y,size*1.65,light*.32,1,.013)
    for(let i=1;i<=(peak?58:24);i++){
     const a=i*2.4+p.phase+time*.000021,r=7+Math.sqrt(i)*(peak?10:7.3),dx=r*Math.cos(a),dy=r*.52*Math.sin(a)
     s.push(x+.91*dx+.41*dy,y-.41*dx+.91*dy,1.36+i%4*.56,light*(.13+i%7*.068))
    }
   }
   if(hub||chosen||count>1){
    const r=(peak?21:hub?15:12)*(mobile?.85:1)+(chosen?5:0)
    c.save();c.translate(x,y);c.rotate(-.5+p.phase*.07)
    c.lineWidth=.9;c.strokeStyle='rgba(250,251,255,'+(chosen?.86:.35)*light+')';c.beginPath();c.arc(0,0,r,0,TAU);c.stroke()
    if(peak||chosen||count>1){
     c.rotate(-.38);c.beginPath();c.ellipse(0,0,r*2.14,r*.77,0,0,TAU);c.stroke()
     const a=p.phase+time*.00025;c.fillStyle='rgba(255,255,255,'+light+')';c.beginPath();c.arc(Math.cos(a)*r*2.14,Math.sin(a)*r*.77,1.8,0,TAU);c.fill()
    }
    c.restore()
   }
   if(p.n.status==='done'){c.strokeStyle='#ffffff65';c.beginPath();c.arc(x,y,6,0,TAU);c.stroke()}
   const hit={x,y,r:hub?22:mobile?18:13,id:p.id,group:p.group};v.hit=hit;this.hit.push(hit)
   if(chosen||related||this.opts.labels&&(!far||hub||count>1)&&(!dense||hub||cam.z>.95))labels.push(v)
  }
  s.draw(c)
  labels.sort((a,b)=>b.chosen-a.chosen||b.related-a.related||b.p.score-a.p.score)
  const used=[],limit=mobile?16:low?28:Math.min(52,Math.max(26,Math.floor(w*h/26000)))
  c.textAlign='center';c.textBaseline='middle'
  for(const v of labels){
   const {x,y,p,light,chosen,hub,peak,related}=v
   if(used.length>=limit||light<.2)continue
   if(mobile&&!hub&&!chosen&&!related&&cam.z<1.08&&p.degree<2)continue
   const size=(peak?21:hub?16:p.degree>2?13:12)*(mobile?.91:1)+(chosen?1:0)
   const cap=mobile?19:cam.z>2?36:25,count=p.group?.length||1
   let title=p.n.title.length>cap?p.n.title.slice(0,cap-1)+'…':p.n.title
   if(count>1)title+='  ·  '+count
   else if(p.children>22)title+='  ·  '+p.children
   c.font=(hub?'580 ':'460 ')+size+'px Inter, sans-serif'
   const width=c.measureText(title).width,sub=cam.z>2.3&&!mobile&&count===1?types[p.n.type]:''
   const tx=clamp(x,15+width/2,w-15-width/2),gap=(peak?37:hub?28:18)*(mobile?.88:1)
   let ty=y+gap
   const b={x:tx-width/2-4,y:ty-size*.65-2,w:width+8,h:size+(sub?21:5)}
   const bad=()=>ty<(mobile?70:77)||ty>h-(mobile?90:72)||used.some(u=>b.x<u.x+u.w+5&&b.x+b.w+5>u.x&&b.y<u.y+u.h+5&&b.y+b.h+5>u.y)
   if(!chosen&&bad()){ty=y-gap-(sub?12:0);b.y=ty-size*.65-2;if(bad())continue}
   if(!chosen&&!mobile&&tx<100&&Math.abs(ty-h/2)<185)continue
   c.globalAlpha=light*(hub||chosen?1:.84);c.shadowColor='black';c.shadowBlur=low?2:6;c.strokeStyle='#040508af';c.lineWidth=3;c.lineJoin='round'
   c.strokeText(title,tx,ty);c.fillStyle='#f7f8fa';c.fillText(title,tx,ty)
   if(sub){c.font='11px Inter';c.fillStyle='#aaaeb9';c.fillText(sub,tx,ty+17)}
   c.globalAlpha=1;c.shadowBlur=0;used.push(b);v.hit.label=b
  }
  this.stats={nodes:this.points.length,candidates:candidates.length,visible:visible.length,lines,labels:used.length,renderer:s.gl?'WebGL 2':'Canvas 2D',ratio:this.ratio}
 }
 find(pt){
  let best=null,d=Infinity
  for(const hit of this.hit){
   const l=dist(pt,hit);if(l<hit.r&&l<d){best=hit;d=l}
   const b=hit.label;if(!best&&b&&pt.x>=b.x&&pt.x<=b.x+b.w&&pt.y>=b.y&&pt.y<=b.y+b.h)best=hit
  }
  return best
 }
 bind(){
  const el=this.canvas,pos=e=>({x:e.clientX,y:e.clientY}),hover=id=>{if(id!==this.hover){this.hover=id;el.style.cursor=id?'pointer':'grab';this.paint()}}
  el.addEventListener('contextmenu',e=>e.preventDefault())
  el.addEventListener('touchend',e=>{if(e.cancelable)e.preventDefault()},{passive:false})
  el.addEventListener('wheel',e=>{e.preventDefault();this.zoom(Math.exp(-clamp(e.deltaY*(e.deltaMode?13:1),-230,230)*(e.ctrlKey?.011:.002)),pos(e),false)},{passive:false})
  el.onpointerdown=e=>{
   if(e.button!==0)return
   const pt=pos(e);this.pointers.set(e.pointerId,pt);el.setPointerCapture(e.pointerId);this.inertia=this.transition=null
   if(this.pointers.size===2){
    const [a,b]=[...this.pointers.values()]
    this.drag={kind:'pinch',initial:this.camera.z,at:this.world(mid(a,b)),d:Math.max(1,dist(a,b))};return
   }
   if(this.pointers.size>2)return
   const hit=this.find(pt)
   this.drag={kind:'tap',hit,id:hit?.id,start:pt,last:pt,at:performance.now(),stamp:performance.now(),touch:e.pointerType==='touch'}
  }
  el.onpointermove=e=>{
   const pt=pos(e)
   if(!this.pointers.has(e.pointerId)){if(!this.active&&e.pointerType!=='touch')hover(this.find(pt)?.id);return}
   this.pointers.set(e.pointerId,pt)
   const d=this.drag,now=performance.now();if(!d)return
   if(d.kind==='pinch'){
    if(this.pointers.size!==2)return
    const [a,b]=[...this.pointers.values()],m=mid(a,b),z=clamp(d.initial*dist(a,b)/d.d,.012,90)
    const off=this.delta(m.x-this.origin.x,m.y-this.origin.y,z)
    this.camera={x:d.at.x-off.x,y:d.at.y-off.y,z};this.changed();this.paint();return
   }
   if(d.kind==='tap'){
    if(dist(pt,d.start)<(d.touch?7:4))return
    d.kind=d.id&&!(d.hit.group?.length>1)&&(!d.touch||now-d.at>310)?'star':'pan'
    hover(null);el.style.cursor='grabbing'
   }
   if(d.kind==='star'){
    const p=this.byId.get(d.id),q=this.world(pt)
    if(p){p.x=q.x;p.y=q.y}
   }else{
    const delta=this.delta(d.last.x-pt.x,d.last.y-pt.y),dt=Math.max(9,now-d.stamp)
    this.camera.x+=delta.x;this.camera.y+=delta.y;d.v={x:delta.x/dt,y:delta.y/dt}
   }
   d.last=pt;d.stamp=now;this.paint()
  }
  const up=(e,cancel=false)=>{
   this.pointers.delete(e.pointerId);if(this.pointers.size)return
   const d=this.drag;this.drag=null;el.style.cursor='grab';if(!d)return
   if(d.kind==='tap'&&!cancel){
    if(d.hit){if(d.hit.group?.length>1&&this.camera.z<89)this.fit(d.hit.group,true);else this.cb.select(d.id)}
    else{
     const now=performance.now()
     if(this.prev&&now-this.prev.t<315&&dist(this.prev.pt,d.start)<18){this.cb.create(this.world(d.start));this.prev=null}
     else this.prev={t:now,pt:d.start}
    }
   }
   if(d.kind==='pan'&&d.v&&d.touch&&this.opts.motion&&performance.now()-d.stamp<70)this.inertia=d.v
   if(d.kind==='star'){
    const p=this.byId.get(d.id);if(p)this.cb.move(d.id,{x:p.x,y:p.y})
   }
   this.changed();this.paint()
  }
  el.onpointerup=e=>up(e);el.onpointercancel=e=>up(e,true);el.onpointerleave=()=>{if(!this.drag)hover(null)}
  el.onkeydown=e=>{
   const v={ArrowLeft:[-100,0],ArrowRight:[100,0],ArrowUp:[0,-100],ArrowDown:[0,100]}[e.key]
   if(v){e.preventDefault();const p=this.delta(...v);this.fly({x:this.camera.x+p.x,y:this.camera.y+p.y,z:this.camera.z},160)}
   else if(e.key==='Enter'){const n=[...this.hit].sort((a,b)=>dist(a,this.origin)-dist(b,this.origin))[0];if(n)this.cb.select(n.id)}
  }
 }
}

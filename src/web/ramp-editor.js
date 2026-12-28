'use strict'
// The speed curve editor of the simple editor: presets and points that are dragged or moved with the arrow keys.
// get() returns the points of the selected clip; remember(tag) starts an undo step, set(points) shows a change
// and save() keeps it.
window.RampEditor=(box,{target,get,remember,set,save,cancel})=>{
 const make=(tag,cls='',text='')=>{const x=document.createElement(tag);x.className=cls;x.textContent=text;if(tag==='button')x.type='button';return x}
 const draw=(tag,attrs)=>{const x=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))x.setAttribute(k,v);return x}
 const number=v=>String(Math.round(v*100)/100).replace('.',',')
 // The speed axis is logarithmic: 1× is in the middle, 0,25× at the bottom and 4× at the top.
 const top=v=>(1-Math.log2(v/Ramp.min)/Math.log2(Ramp.max/Ramp.min))*100
 const speedOf=y=>Ramp.min*Math.pow(Ramp.max/Ramp.min,1-Math.max(0,Math.min(1,y)))
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
 const tidy=(x,d)=>Math.round(x*10**d)/10**d
 // Points keep one percent apart.
 const gap=.01

 const presets=make('div','ramp-presets')
 presets.setAttribute('role','group');presets.setAttribute('aria-label','Mẫu đường cong')
 const buttons=Object.values(Ramp.presets).map(({name,points})=>{
  const b=make('button','',name)
  b.onclick=()=>change(structuredClone(points))
  presets.append(b)
  return {b,points}
 })
 const graph=make('div','ramp-graph'),area=make('div','ramp-area')
 graph.setAttribute('role','group');graph.setAttribute('aria-label','Đường cong tốc độ: ngang là vị trí trong đoạn, dọc là tốc độ')
 for(const v of [4,2,1,.5,.25]){
  const tick=make('span','ramp-tick',number(v)+'×')
  tick.style.top=top(v)+'%';tick.setAttribute('aria-hidden','true')
  area.append(tick)
 }
 const svg=draw('svg',{viewBox:'0 0 100 100',preserveAspectRatio:'none','aria-hidden':'true'})
 for(const v of [4,2,1,.5,.25])svg.append(draw('line',{x1:0,x2:100,y1:top(v),y2:top(v),class:v===1?'ramp-one':'ramp-line'}))
 const path=draw('path',{class:'ramp-curve'}),head=draw('line',{class:'ramp-head',y1:0,y2:100,x1:0,x2:0})
 svg.append(path,head);area.append(svg);graph.append(area)
 const actions=make('div','pair')
 const add=make('button','','＋ Thêm điểm'),remove=make('button','','Xóa điểm')
 actions.append(add,remove)
 const now=make('small','ramp-now'),live=make('p','ramp-live')
 live.setAttribute('role','status')
 box.append(presets,graph,actions,now,live,
  make('p','','Kéo điểm, hoặc chọn điểm rồi dùng phím mũi tên; Delete để xóa. Xem trước đổi tốc độ gần đúng, tệp xuất mới khớp từng khung.'))

 let points=[],nodes=[],chosen=0,place=0,held=null,own=false,began
 const label=(x,i)=>'Điểm '+(i+1)+', '+Math.round(x.p*100)+'%, '+number(x.v)+' lần'
 function show(list){
  points=list
  while(nodes.length>list.length)nodes.pop().remove()
  while(nodes.length<list.length){
   const node=make('button','ramp-point'),i=nodes.length
   node.onfocus=()=>{chosen=i;state()}
   node.onkeydown=e=>key(e,i)
   node.onpointerdown=e=>drag(e,i)
   area.append(node);nodes.push(node)
  }
  list.forEach((x,i)=>{
   const node=nodes[i]
   node.style.left=x.p*100+'%';node.style.top=top(x.v)+'%'
   node.setAttribute('aria-label',label(x,i));node.title=label(x,i)
  })
  let line=''
  for(let i=0;i<=200;i++)line+=(i?'L':'M')+i/2+' '+top(Ramp.speedAt(list,i/200)).toFixed(2)
  path.setAttribute('d',line)
  state()
 }
 function state(){
  chosen=Math.min(chosen,points.length-1)
  nodes.forEach((node,i)=>node.classList.toggle('chosen',i===chosen))
  add.disabled=points.length>=Ramp.most
  remove.disabled=chosen<=0||chosen>=points.length-1
  for(const {b,points:own} of buttons)b.setAttribute('aria-pressed',String(own.length===points.length&&own.every((x,i)=>x.p===points[i].p&&x.v===points[i].v)))
 }
 // One change of its own undo step.
 function change(list,tag){
  remember(tag);set(list);save()
 }
 // The first and the last point stay at the ends; the others stay between their neighbours.
 function moved(i,p,v){
  const list=points.map(x=>({...x}))
  if(i&&i<list.length-1)list[i].p=tidy(clamp(p,list[i-1].p+gap,list[i+1].p-gap),4)
  list[i].v=tidy(clamp(v,Ramp.min,Ramp.max),3)
  return list
 }
 function drag(e,i){
  if(e.button)return
  e.preventDefault()
  const node=nodes[i],old=points,from=points[i],x=e.clientX,y=e.clientY
  node.focus({preventScroll:true});node.setPointerCapture(e.pointerId)
  let moving=false
  held?.(true)
  began=target()
  const stop=(keep,after=fn=>fn())=>{
   done();held=null
   for(const type of ends)window.removeEventListener(type,released,true)
   node.onpointermove=null
   if(moving)after(()=>keep||target()!==began?save():cancel(old))
  }
  const done=Segments.escapable(()=>stop(false))
  // The window sees the release too when the point has left the page.
  const ends=['pointerup','pointercancel'],released=x=>{if(x.pointerId===e.pointerId)stop(true)}
  for(const type of ends)window.addEventListener(type,released,true)
  held=stop
  node.onpointermove=m=>{
   // The release was missed, as it can be outside the browser.
   if(!m.buttons)return stop(false)
   if(target()!==began)return stop(true)
   // A press that shakes a little is still a press.
   if(!moving&&Math.hypot(m.clientX-x,m.clientY-y)<3)return
   if(!moving){remember();moving=true}
   const r=area.getBoundingClientRect()
   let v=speedOf((top(from.v)/100*r.height+m.clientY-y)/r.height)
   if(Math.abs(Math.log2(v))<.06)v=1
   own=true
   try{set(moved(i,from.p+(m.clientX-x)/r.width,v))}finally{own=false}
  }
 }
 function key(e,i){
  if(e.ctrlKey||e.metaKey||e.altKey)return
  if(held)return e.preventDefault()
  const x=points[i],big=e.shiftKey
  const step={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key]
  if(step){
   e.preventDefault()
   let v=x.v*Math.pow(2,step[1]*(big?.5:.125))
   if(Math.abs(Math.log2(v))<.05)v=1
   const list=moved(i,x.p+step[0]*(big?.05:.01),v)
   if(list[i].p===x.p&&list[i].v===x.v)return
   change(list,'ramp-key:'+i)
   live.textContent=label(points[i],i)
  }else if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();drop()}
 }
 function drop(){
  const i=chosen
  if(i<=0||i>=points.length-1){live.textContent='Điểm đầu và điểm cuối không xóa được.';return}
  chosen=i-1
  change(points.filter((x,k)=>k!==i))
  nodes[chosen].focus({preventScroll:true})
  live.textContent='Đã xóa điểm '+(i+1)+'.'
 }
 remove.onclick=drop
 add.onclick=()=>{
  // At the playhead when it is clear of the other points, else in the widest space.
  let p=place
  if(points.some(x=>Math.abs(x.p-p)<.02)){
   let width=0
   for(let i=1;i<points.length;i++)if(points[i].p-points[i-1].p>width){width=points[i].p-points[i-1].p;p=points[i-1].p+width/2}
   if(width<2*gap)return
  }
  p=tidy(p,4)
  const next=[...points,{p,v:tidy(Ramp.speedAt(points,p),3)}].sort((a,b)=>a.p-b.p)
  chosen=next.findIndex(x=>x.p===p)
  change(next)
  nodes[chosen].focus({preventScroll:true})
  live.textContent='Đã thêm '+label(points[chosen],chosen).toLowerCase()+'.'
 }
 return {
  draw(){
   // Drawn anew by others, or in the middle of a change when the next clip begins to play, the curve may be another one:
   // the drag ends with what it did so far, and never reaches that curve.
   if(!own||began!==target())held?.(true,queueMicrotask)
   const list=get();if(list)show(list)
  },
  // p: where the playhead is on the curve.
  playhead(p){
   place=clamp(p,0,1)
   if(box.hidden||!points.length)return
   head.setAttribute('x1',place*100);head.setAttribute('x2',place*100)
   const text='Tại đầu phát: '+number(Ramp.speedAt(points,place))+' lần'
   if(now.textContent!==text)now.textContent=text
  }
 }
}

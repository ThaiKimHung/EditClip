'use strict'
;(()=>{
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b))
const end=l=>l.at+l.duration
const fields=['x','y','scale','rotation','opacity']
const media=l=>l.kind==='video'||l.kind==='audio'
const sourceAt=(l,t)=>(l.offset||0)+(l.reverse?l.duration-t:t)*(l.speed||1)
function interpolate(keys,t){
 const b=keys.find(k=>k.t>=t)||keys.at(-1)
 const a=keys.findLast(k=>k.t<=t)||keys[0]
 const f=a.t===b.t?0:(t-a.t)/(b.t-a.t)
 const key={t}
 for(const field of fields)key[field]=a[field]+f*(b[field]-a[field])
 return key
}
// [a,b] is a slice in local presentation time. Reversed clips count from the high source bound.
function slice(l,a,b){
 const next={...l,at:l.at+a,duration:b-a}
 if(media(l))next.offset=Math.max(0,sourceAt(l,l.reverse?b:a))
 if(l.keys?.length){
  const keys=[...l.keys].sort((x,y)=>x.t-y.t)
  next.keys=[interpolate(keys,a),...keys.filter(k=>k.t>a&&k.t<b),interpolate(keys,b)].map(k=>({...k,t:k.t-a}))
 }
 return next
}
function compatible(a,b){
 if(a===b||a.locked||b.locked||a.kind!==b.kind||a.id!==b.id||a.text!==b.text||Math.abs(end(a)-b.at)>.001)return false
 if(media(a)&&(!!a.reverse!==!!b.reverse||(a.speed||1)!==(b.speed||1)||Math.abs(sourceAt(a,a.duration)-sourceAt(b,0))>.001))return false
 for(const field of new Set([...Object.keys(a),...Object.keys(b)])){
  if(!['uid','at','offset','duration','keys'].includes(field)&&JSON.stringify(a[field])!==JSON.stringify(b[field]))return false
 }
 if(!!a.keys?.length!==!!b.keys?.length)return false
 if(a.keys?.length){
  const left=interpolate(a.keys,a.duration),right=interpolate(b.keys,0)
  if(fields.some(f=>Math.abs(left[f]-right[f])>1e-6))return false
 }
 return true
}
function join(a,b){
 const merged={...a,duration:a.duration+b.duration}
 if(media(a)&&a.reverse)merged.offset=b.offset
 if(a.keys?.length)merged.keys=[...a.keys.filter(k=>k.t<a.duration),interpolate(a.keys,a.duration),...b.keys.filter(k=>k.t>0).map(k=>({...k,t:k.t+a.duration}))]
 return merged
}
if(typeof module!=='undefined'){module.exports={slice,compatible,join,sourceAt};return}
const names={image:'Ảnh',video:'Video',audio:'Âm thanh',text:'Chữ',subtitle:'Phụ đề',base:'Gốc'}
const clock=t=>{const cs=Math.round(t*100);return Math.floor(cs/6000)+':'+(cs%6000/100).toFixed(2).padStart(5,'0')}
window.LayerTimeline=function(host,ctx){
 host.classList.add('lt-host')
 const node=(parent,tag,cls,text='')=>{
  const el=document.createElement(tag)
  el.className='lt-'+cls;el.textContent=text;parent.append(el)
  return el
 }
 const button=(parent,title,text,fn)=>{
  const b=node(parent,'button','button',text)
  b.type='button';b.title=title;b.setAttribute('aria-label',title);b.onclick=fn
  return b
 }
 host.replaceChildren()
 const toolbar=node(host,'div','toolbar'),stamp=node(toolbar,'output','stamp')
 const split=button(toolbar,'Tách lớp tại đầu phát','✂ Tách',()=>{
  const {layers,selected,time}=ctx.get(),l=layers.find(v=>v.uid===selected)
  if(!l||l.locked||time-l.at<.1||end(l)-time<.1)return
  const right={...slice(l,time-l.at,l.duration),uid:crypto.randomUUID()}
  ctx.change(rows=>rows.splice(rows.findIndex(v=>v.uid===selected),1,slice(l,0,time-l.at),right))
  ctx.select(right.uid)
 })
 function pair(l,layers){
  if(!l)return
  const right=layers.find(b=>compatible(l,b))
  if(right)return [l,right]
  const left=layers.find(a=>compatible(a,l))
  if(left)return [left,l]
 }
 const merge=button(toolbar,'Nối các đoạn liền nhau cùng nguồn và thuộc tính','Nối',()=>{
  const {layers,selected}=ctx.get(),p=pair(layers.find(l=>l.uid===selected),layers)
  if(!p)return
  const [a,b]=p
  ctx.change(rows=>{
   rows.splice(rows.findIndex(l=>l.uid===b.uid),1)
   Object.assign(rows.find(l=>l.uid===a.uid),join(a,b))
  })
  ctx.select(a.uid)
 })
 const snap=button(toolbar,'Căn mốc khi kéo · Giữ Alt để bỏ qua','Căn mốc',()=>snap.setAttribute('aria-pressed',String(!snapping())))
 const snapping=()=>snap.getAttribute('aria-pressed')==='true'
 snap.setAttribute('aria-pressed','true')
 const info=node(toolbar,'span','hint','Kéo để di chuyển · Kéo cạnh để cắt')
 button(toolbar,'Thu vừa toàn bộ','Vừa khung',()=>{zoom.value=0;draw();scroll.scrollLeft=0})
 const zoom=node(toolbar,'input','zoom')
 Object.assign(zoom,{type:'range',min:0,max:14,step:.1,value:0,title:'Thu phóng timeline'})
 zoom.setAttribute('aria-label',zoom.title)
 const scroll=node(host,'div','scroll'),grid=node(scroll,'div','grid')
 const head=158,peaks=new Map()
 let px=1,span=0,cursor,rows=[],drag=null,frame=0,sel,wasSelected
 const left=()=>scroll.scrollLeft/px
 const right=()=>left()+Math.max(0,scroll.clientWidth-head)/px
 function samples(id){
  if(!peaks.has(id)){
   peaks.set(id,null)
   fetch('peaks/'+encodeURIComponent(id)).then(r=>r.ok?r.json():[]).then(data=>{
    peaks.set(id,Array.isArray(data)?data:[]);schedule()
   }).catch(()=>peaks.set(id,[]))
  }
  return peaks.get(id)
 }
 const atPointer=e=>clamp((e.clientX-grid.getBoundingClientRect().left-head)/px,0,span)
 function tick(){
  if(!cursor)return
  const {time,selected,layers}=ctx.get()
  if(selected!==wasSelected&&!drag)return draw()
  cursor.style.left=head+time*px+'px'
  stamp.textContent=clock(time)
  split.disabled=!sel||sel.locked||time-sel.at<.1||end(sel)-time<.1
 }
 function showBar(bar,l){
  bar.style.left=(head+l.at*px)+'px';bar.style.width=Math.max(2,l.duration*px)+'px'
 }
 function draw(){
  if(drag)return
  const {layers,assets,clips=[],duration,selected}=ctx.get()
  wasSelected=selected
  sel=layers.find(l=>l.uid===selected)
  merge.disabled=!pair(sel,layers)
  span=Math.max(.01,duration||Math.max(1,...layers.map(end)))
  const fit=Math.max(1,scroll.clientWidth-head-3)/span
  px=Math.max(fit,Math.min(600,fit*2**Number(zoom.value)))
  grid.style.width=head+span*px+'px'
  grid.replaceChildren();rows=[]
  const ruler=node(grid,'div','ruler')
  node(ruler,'div','label','LỚP  /  GIÂY')
  function row(l,i){
   const base=!l,track=node(grid,'div','row'),label=node(track,'div','label')
   if(base){label.textContent='Video gốc';return track}
   node(label,'span','kind',names[l.kind]+' '+(i+1)).onclick=()=>ctx.select(l.uid)
   if(l.uid===selected)label.classList.add('lt-selected')
   const toggle=(field,title,icon)=>{
    const b=button(label,title,icon,()=>ctx.change(rows=>{
     const target=rows.find(x=>x.uid===l.uid)
     target[field]=!target[field]
    }))
    b.setAttribute('aria-pressed',String(!!l[field]))
    b.disabled=field!=='locked'&&!!l.locked
   }
   toggle('locked',l.locked?'Mở khóa':'Khóa',l.locked?'🔒':'🔓')
   toggle('hidden',l.hidden?'Hiện lớp':'Ẩn lớp',l.hidden?'○':'◉')
   if(media(l))toggle('muted',l.muted?'Bật tiếng':'Tắt tiếng',l.muted?'🔇':'♪')
   return track
  }
  function add(track,l,base=false){
   const m=assets.find(a=>a.id===l.id)
   const bar=node(track,'div','block')
   bar.dataset.kind=base?'base':l.kind
   if(l.hidden)bar.classList.add('lt-dim')
   if(!base&&l.uid===selected)bar.classList.add('lt-active')
   const strip=node(bar,'div','strip')
   if(l.kind==='image'&&m){
    const img=node(strip,'img','thumb')
    img.src='file/'+encodeURIComponent(l.id);img.alt=''
   }
   const caption=node(bar,'span','caption',l.text||m?.name||names[l.kind])
   bar.title=caption.textContent+' · '+clock(l.at)+' – '+clock(end(l))
   showBar(bar,l)
   rows.push({bar,l,m,strip})
   if(base)return
   for(const key of l.keys||[])if(key.t>=0&&key.t<=l.duration){
    const mark=node(bar,'span','key');mark.style.left=100*key.t/l.duration+'%'
   }
   if(!l.locked){
    for(const side of ['start','end'])node(bar,'span','edge').dataset.side=side
   }
   bar.onpointerdown=e=>start(e,l,bar,m)
  }
  for(let i=layers.length-1;i>=0;i--)add(row(layers[i],i),layers[i])
  const base=row(null)
  let pos=0
  for(const c of clips){
   const duration=c.end-c.start
   add(base,{id:c.id,kind:'video',at:pos,duration,offset:c.start},true)
   pos+=duration
  }
  cursor=node(grid,'div','cursor')
  tick();schedule()
  if(selected!==undefined&&sel){
   const active=grid.querySelector('.lt-active')?.parentElement
   if(active&&active.offsetTop<scroll.scrollTop+26)scroll.scrollTop=active.offsetTop-26
   else if(active&&active.offsetTop+active.offsetHeight>scroll.scrollTop+scroll.clientHeight)scroll.scrollTop=active.offsetTop+active.offsetHeight-scroll.clientHeight
  }
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(paint)}
 function paint(){
  frame=0
  const r=grid.firstElementChild
  if(!r||drag)return
  r.querySelectorAll('.lt-mark').forEach(el=>el.remove())
  let step=.1
  while(step*px<70)step*=2
  for(let t=Math.ceil(left()/step)*step;t<=right()&&t<=span;t+=step){
   const mark=node(r,'span','mark',clock(t))
   mark.style.left=head+t*px+'px'
  }
  for(const {l,m,bar,strip} of rows){
   if(!m||!media(l))continue
   const a=Math.max(l.at,left()),b=Math.min(end(l),right()),y=bar.parentElement.offsetTop-scroll.scrollTop
   if(a>=b||y<-42||y>scroll.clientHeight){strip.replaceChildren();continue}
   const keep=new Set()
   if(l.kind==='video'){
    const width=94
    for(let i=Math.floor((a-l.at)*px/width);i*width<(b-l.at)*px;i++){
     const t=sourceAt(l,Math.min(l.duration,(i+.5)*width/px))
     const src='thumb/'+encodeURIComponent(l.id)+'?time='+Math.max(0,Math.min(m.len-.05,t)).toFixed(2)
     let img=strip.querySelector('img[data-frame="'+i+'"]')
     if(!img){img=node(strip,'img','thumb');img.dataset.frame=i;img.alt='';img.style.left=i*width+'px'}
     if(img.getAttribute('src')!==src)img.src=src
     keep.add(img)
    }
   }
   const data=m.a===false?null:samples(l.id)
   if(data?.length&&m.len>0){
    const wave=strip.querySelector('canvas')||node(strip,'canvas','wave')
    keep.add(wave)
    wave.width=Math.ceil((b-a)*px);wave.height=l.kind==='audio'?28:14
    wave.style.left=(a-l.at)*px+'px'
    const g=wave.getContext('2d');g.fillStyle='#8df6d9'
    for(let x=0;x<wave.width;x+=2){
     const v=sourceAt(l,a-l.at+x/px)/m.len*data.length
     const h=Math.max(1,Math.round(wave.height*data[clamp(Math.floor(v),0,data.length-1)]))
     g.fillRect(x,(wave.height-h)/2,1,h)
    }
   }
   for(const child of [...strip.children])if(!keep.has(child))child.remove()
  }
 }
 function start(e,l,bar,m){
  if(e.button!==0)return
  e.stopPropagation();e.preventDefault()
  if(l.locked){ctx.select(l.uid);return}
  bar.setPointerCapture(e.pointerId)
  const {layers,time,clips=[]}=ctx.get(),side=e.target.dataset.side
  const points=[0,time,span,...layers.filter(x=>x.uid!==l.uid).flatMap(x=>[x.at,end(x)])]
  let p=0
  for(const c of clips)points.push(p+=c.end-c.start)
  const first=atPointer(e)
  drag={l}
  bar.onpointermove=ev=>{
   if(!drag||Math.abs(ev.clientX-e.clientX)<2&&!drag.changed)return
   drag.changed=true
   const dx=atPointer(ev)-first
   let x=(side==='end'?end(l):l.at)+dx
   if(snapping()&&!ev.altKey){
    let best=7/px
    const raw=x
    for(const pt of points)for(const target of side?[pt]:[pt,pt-l.duration]){
     if(Math.abs(raw-target)<best){best=Math.abs(raw-target);x=target}
    }
   }
   const speed=l.speed||1,offset=l.offset||0
   const before=media(l)&&m?(l.reverse?(m.len-offset)/speed-l.duration:offset/speed):span
   const after=media(l)&&m?(l.reverse?offset/speed:(m.len-offset)/speed-l.duration):span
   const min=Math.min(.1,l.duration)
   if(side==='start')drag.l=slice(l,clamp(x-l.at,-Math.min(l.at,Math.max(0,before)),l.duration-min),l.duration)
   else if(side==='end')drag.l=slice(l,0,clamp(x-l.at,min,Math.min(span-l.at,l.duration+Math.max(0,after))))
   else drag.l={...l,at:clamp(x,0,span-l.duration)}
   showBar(bar,drag.l)
   info.textContent=clock(drag.l.at)+' – '+clock(end(drag.l))
  }
  function finish(ev){
   if(!drag)return
   const next=drag;drag=null
   bar.onpointermove=bar.onpointerup=bar.onlostpointercapture=null
   info.textContent='Kéo để di chuyển · Kéo cạnh để cắt'
   if(ev.type==='pointerup'){
    if(next.changed)ctx.change(rows=>Object.assign(rows.find(x=>x.uid===l.uid),next.l))
    ctx.select(l.uid)
    if(!next.changed)ctx.seek(first)
   }
   draw()
  }
  bar.onpointerup=bar.onlostpointercapture=finish
 }
 grid.onpointerdown=e=>{
  if(e.button!==0||e.target.closest('.lt-label'))return
  const seek=ev=>ctx.seek(atPointer(ev))
  grid.setPointerCapture(e.pointerId);grid.onpointermove=seek
  grid.onlostpointercapture=()=>grid.onpointermove=null
  seek(e)
 }
 scroll.onscroll=schedule
 zoom.oninput=()=>{draw();scroll.scrollLeft=ctx.get().time*px-(scroll.clientWidth-head)/2}
 new ResizeObserver(()=>{if(scroll.clientWidth)draw()}).observe(scroll)
 draw()
 return {draw,tick}
}
})()

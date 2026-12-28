'use strict'
;(()=>{
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b))
const end=l=>l.at+l.duration
const fields=['x','y','scale','rotation','opacity']
const media=l=>l.kind==='video'||l.kind==='audio'
const Ramp=typeof module!=='undefined'?require('./ramp.js'):window.Ramp
const sourceAt=(l,t)=>Ramp.sourceTime(l,t)
const motion=typeof module!=='undefined'?require('./motion.js'):window.Motion
const Moves=typeof module!=='undefined'?require('./moves.js'):window.Moves
const interpolate=(l,t)=>motion.pose(l,t)
// [a,b] is a slice in local presentation time. Reversed clips count from the high source bound.
// With `edge` the user moves an end of the layer; otherwise a part of it is taken.
function slice(l,a,b,edge){
 // A deep copy: the two pieces of a cut must not share keyframes or volume points.
 const next={...structuredClone(l),at:l.at+a,duration:b-a}
 if(media(l))Object.assign(next,Ramp.part(l,a,b))
 if(l.keys?.length){
  next.keys=motion.cut(l,a,b)
 }
 if(l.animLoop)next.animLoop={...l.animLoop,start:(l.animLoop.start||0)+a}
 // An effect with a beat goes on where it was.
 if(l.act)next.act=(edge?Moves.stretch:Moves.cut)(l,a,b)
 return next
}
// Fields that belong to one end of a layer. A cut is not an end, so each piece keeps only its outer one.
const starts=['fadeIn','animIn'],ends=['fadeOut','animOut']
const has=(l,names)=>names.some(n=>l[n])
const without=(l,names)=>{for(const n of names)delete l[n];return l}
// The two pieces of a layer split at local time t. Trimming uses slice, which keeps both ends.
function cutAt(l,t){
 // The old 'fade' is one value for both ends, so it is rewritten as two animations that look the same.
 if(motion.old(l)==='fade'){
  const [animIn,animOut]=motion.shownAnims(l)
  l={...l,transition:'',animIn,animOut}
 }
 const a=without(slice(l,0,t),ends),b=without(slice(l,t,l.duration),starts)
 // Sliding in belongs to the start.
 if(b.transition==='slide')b.transition=''
 return [a,b]
}
// Whether the repeating animation of b goes on where that of a stops.
function sameLoop(a,b){
 const p=motion.loop(a),q=motion.loop(b)
 if(!p||!q)return p===q
 const turns=(p.start+a.duration-q.start)/p.period
 return p.type===q.type&&p.period===q.period&&Math.abs(turns-Math.round(turns))<1e-4
}
// The curve of two joined layers, or null when they do not have one that goes on from the first to the second.
function joinedRamp(a,b){
 const [x,y]=a.reverse?[b,a]:[a,b],span=l=>l.duration*(l.speed||1)
 return media(a)?Ramp.join(x.ramp,y.ramp,span(x)/(span(x)+span(y))):null
}
function compatible(a,b){
 if(a===b||a.locked||b.locked||a.kind!==b.kind||a.id!==b.id||a.text!==b.text||Math.abs(end(a)-b.at)>.001||has(a,ends)||has(b,starts))return false
 const slid=a.transition==='slide'&&!b.transition
 const curved=!!joinedRamp(a,b)
 if(media(a)&&(!!a.reverse!==!!b.reverse||!curved&&(a.speed||1)!==(b.speed||1)||Math.abs(sourceAt(a,a.duration)-sourceAt(b,0))>.001))return false
 for(const field of new Set([...Object.keys(a),...Object.keys(b)])){
  if(['uid','at','offset','duration','keys','group','act','over','animLoop',...starts,...ends].includes(field)||field==='transition'&&slid||curved&&['speed','ramp'].includes(field))continue
  if(JSON.stringify(a[field])!==JSON.stringify(b[field]))return false
 }
 if(!sameLoop(a,b))return false
 if(!!a.keys?.length!==!!b.keys?.length||!Moves.follows(a,b))return false
 if(a.keys?.length){
  const left=interpolate(a,a.duration),right=interpolate(b,0)
  // The part that a followed object has in size and angle must go on as well, or it would become the layer's own.
  if(fields.some(f=>Math.abs(left[f]-right[f])>1e-6)||Math.abs((left.spin??0)-(right.spin??0))>1e-6||Math.abs((left.grow??1)-(right.grow??1))>1e-6)return false
 }
 return true
}
function join(a,b){
 const merged=without({...a,duration:a.duration+b.duration},ends)
 for(const n of ends)if(n in b)merged[n]=b[n]
 if(b.over)merged.over=true
 if(media(a)&&a.reverse)merged.offset=b.offset
 const ramp=joinedRamp(a,b)
 if(ramp)Object.assign(merged,{ramp,speed:(a.duration*(a.speed||1)+b.duration*(b.speed||1))/merged.duration})
 if(a.keys?.length)merged.keys=[...a.keys.filter(k=>k.t<a.duration),{...interpolate(a,a.duration),...(b.keys[0].t===0&&b.keys[0].ease?{ease:b.keys[0].ease}:{}),t:a.duration},...b.keys.filter(k=>k.t>0).map(k=>({...k,t:k.t+a.duration}))]
 return merged
}
// While a pointer drags, Escape takes the drag back and does nothing else: no shortcut sees it and no window closes.
// Returns what to call when the drag ends. A key still held after it cancelled stays swallowed until it comes up.
function escapable(cancel,target=window){
 let taken=false
 const listen=on=>{for(const type of ['keydown','keyup'])target[on?'addEventListener':'removeEventListener'](type,key,{capture:true})}
 function key(e){
  if(e.key!=='Escape')return
  // A new press, when the release of the last one was missed, belongs to others again.
  if(taken&&(e.type==='keyup'||!e.repeat))return listen(false)
  e.preventDefault();e.stopImmediatePropagation()
  if(!taken&&e.type==='keydown'){taken=true;cancel()}
 }
 listen(true)
 return ()=>{if(!taken)listen(false)}
}
if(typeof module!=='undefined'){module.exports={slice,cutAt,compatible,join,sourceAt,escapable};return}
window.Segments={slice,cutAt,compatible,join,sourceAt,escapable}
const names={image:'Ảnh',video:'Video',audio:'Âm thanh',text:'Chữ',subtitle:'Phụ đề',adjust:'Điều chỉnh',base:'Gốc'}
// Edge colours of the groups. The number beside them says the same without colour.
const tints=['#ffd166','#ff7ab6','#7aa7ff','#a6e22e','#ff9f5a','#c99bff']
const clock=t=>{const cs=Math.round(t*100);return Math.floor(cs/6000)+':'+(cs%6000/100).toFixed(2).padStart(5,'0')}
const mac=/Mac|iPhone|iPad/.test(navigator.platform)
// Label column, ruler height, row height and video thumbnail width, as in timeline.css.
const head=158,TOP=25,ROW=42,THUMB=94
// Thumbnail times land on a grid of powers of two, so zooming and trimming ask for the same frames again.
const frameTime=(t,spacing,len)=>{
 const q=.125*2**Math.max(0,Math.floor(Math.log2(spacing/.125)))
 return clamp(Math.floor(t/q)*q,0,Math.floor(Math.max(0,len-.05)/q)*q).toFixed(3)
}
window.LayerTimeline=function(host,ctx){
 host.classList.add('lt-host')
 const node=(parent,tag,cls,text='')=>{
  const el=document.createElement(tag)
  el.className='lt-'+cls;el.textContent=text;parent?.append(el)
  return el
 }
 const button=(parent,title,text,fn)=>{
  const b=node(parent,'button','button',text)
  b.type='button';b.title=title;b.setAttribute('aria-label',title);b.onclick=fn
  return b
 }
 const label=(el,text)=>{if(el.title!==text){el.title=text;el.setAttribute('aria-label',text)}}
 const chosen=()=>{const s=ctx.get();return s.selection||new Set(s.selected?[s.selected]:[])}
 host.replaceChildren()
 const toolbar=node(host,'div','toolbar'),stamp=node(toolbar,'output','stamp')
 const split=button(toolbar,'Tách lớp tại đầu phát','✂ Tách',()=>{
  const {time}=ctx.get(),uids=chosen()
  let made=[]
  ctx.change(rows=>{
   const next=Edits.split(rows,uids,time,()=>crypto.randomUUID())
   made=next.made
   rows.splice(0,rows.length,...next.layers)
  })
  if(made.length>1&&ctx.selectMany)ctx.selectMany(made)
  else if(made.length)ctx.select(made.at(-1))
 })
 function pair(l,layers){
  if(!l)return
  const right=layers.find(b=>compatible(l,b)&&!Moves.parted(layers,l,b))
  if(right)return [l,right]
  const left=layers.find(a=>compatible(a,l)&&!Moves.parted(layers,a,l))
  if(left)return [left,l]
 }
 // Why two parts cannot be joined, shown on the disabled button.
 function blocker(l,layers){
  if(!l)return 'chọn một đoạn trước'
  if(l.locked)return 'đoạn đang khóa'
  const next=layers.filter(x=>x!==l&&x.kind===l.kind&&x.id===l.id&&x.text===l.text&&(Math.abs(end(x)-l.at)<=.001||Math.abs(end(l)-x.at)<=.001))
  if(!next.length)return 'không có đoạn cùng nguồn nằm liền sát'
  if(next.some(x=>compatible(l,x)||compatible(x,l)))return 'có lớp khác nằm giữa hai đoạn'
  return next.every(x=>x.locked)?'đoạn liền sát đang khóa':'đoạn liền sát có mốc nguồn hoặc thuộc tính khác'
 }
 const merge=button(toolbar,'Nối','Nối',()=>{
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
 // Shows the frame under the mouse without moving the playhead.
 let hovering=false,hoverAt=null,hoverFrame=0
 try{hovering=localStorage.getItem('lumacut.hover')==='1'}catch{}
 const hover=button(toolbar,'Xem theo chuột: hiện khung hình tại con trỏ khi đang dừng','Xem theo chuột',()=>{
  hovering=!hovering
  hover.setAttribute('aria-pressed',String(hovering))
  try{localStorage.setItem('lumacut.hover',hovering?'1':'0')}catch{}
  if(!hovering)peek(null)
 })
 hover.setAttribute('aria-pressed',String(hovering))
 let blade=false
 const arrow=button(toolbar,'Công cụ chọn (A)','↖',()=>setBlade(false))
 const knife=button(toolbar,'Công cụ cắt (B): bấm lên lớp để tách · Giữ Alt để bỏ căn mốc','🔪',()=>setBlade(true))
 function setBlade(value){
  blade=value
  arrow.setAttribute('aria-pressed',String(!value));knife.setAttribute('aria-pressed',String(value))
  host.classList.toggle('lt-blade',value)
 }
 setBlade(false)
 const hint='Kéo để di chuyển · Shift kéo vùng trống để chọn nhiều'
 const info=node(toolbar,'span','hint',hint)
 button(toolbar,'Thu nhỏ timeline','−',()=>zoomBy(-1))
 const zoom=node(toolbar,'input','zoom')
 Object.assign(zoom,{type:'range',min:0,max:14,step:.1,value:0,title:'Thu phóng timeline'})
 zoom.setAttribute('aria-label',zoom.title)
 button(toolbar,'Phóng to timeline','＋',()=>zoomBy(1))
 button(toolbar,'Thu vừa toàn bộ','Vừa khung',()=>fit())
 const scroll=node(host,'div','scroll'),grid=node(scroll,'div','grid')
 scroll.tabIndex=-1
 const ruler=node(grid,'div','ruler')
 node(ruler,'div','label','LỚP  /  GIÂY')
 const cursor=node(grid,'div','cursor'),box=node(grid,'div','marquee'),peekLine=node(grid,'div','peek')
 box.hidden=peekLine.hidden=true
 // The in/out range: a bar with two handles on the ruler, and shade over the time outside it.
 const shade=[node(grid,'div','outside'),node(grid,'div','outside')],band=node(ruler,'div','range')
 const range=()=>Edits.cleanRange(ctx.get().range,span)
 const handles=['from','to'].map(side=>{
  const b=button(ruler,'','',()=>{})
  b.className='lt-handle';b.dataset.side=side
  b.onpointerdown=e=>dragHandle(e,b,side)
  b.onkeydown=e=>{
   const r=range(),step={ArrowLeft:-1,ArrowRight:1}[e.key]
   if(!r||!step&&!['Home','End','Delete','Backspace'].includes(e.key))return
   e.preventDefault()
   if(e.key==='Delete'||e.key==='Backspace')return ctx.range(null)
   const to=step?r[side]+step*(e.shiftKey?1:1/(ctx.get().fps||30)):e.key==='Home'?0:span
   ctx.range(Edits.dragRange(r,side,to,span),'range:'+side)
  }
  return b
 })
 function drawRange(r=range()){
  for(const el of [band,...shade,...handles])el.hidden=!r
  if(!r)return
  const a=head+r.from*px,b=head+r.to*px
  Object.assign(band.style,{left:a+'px',width:b-a+'px'})
  Object.assign(shade[0].style,{left:head+'px',width:a-head+'px'})
  Object.assign(shade[1].style,{left:b+'px',width:(span-r.to)*px+'px'})
  handles[0].style.left=a+'px';handles[1].style.left=b+'px'
  label(handles[0],'Điểm đầu vùng xuất tại '+clock(r.from))
  label(handles[1],'Điểm cuối vùng xuất tại '+clock(r.to))
 }
 function dragHandle(e,b,side){
  const was=range()
  if(e.button!==0||!was)return
  e.stopPropagation();e.preventDefault()
  b.focus({preventScroll:true});b.setPointerCapture(e.pointerId)
  const points=snapPoints(new Set())
  let next
  b.onpointermove=ev=>{
   if(!next&&Math.abs(ev.clientX-e.clientX)<3)return
   next=Edits.dragRange(was,side,snapped(points,atPointer(ev),ev),span)||was
   drawRange(next)
   info.textContent=clock(next.from)+' – '+clock(next.to)
  }
  const stop=commit=>{
   b.onpointermove=b.onpointerup=b.onlostpointercapture=null
   done()
   info.textContent=hint
   if(next&&commit)ctx.range(next)
   else drawRange()
  }
  const done=escapable(()=>stop(false))
  b.onpointerup=b.onlostpointercapture=ev=>stop(ev.type==='pointerup')
 }
 const form=node(host,'dialog','markerform')
 form.setAttribute('aria-label','Sửa mốc đánh dấu')
 const cache=new Map(),peaks=new Map()
 let shown=[],px=1,span=.01,drag=null,sweep=null,frame=0,wasSelected,markerState=''
 const left=()=>scroll.scrollLeft/px
 const right=()=>left()+Math.max(0,scroll.clientWidth-head)/px
 // Thumbnails and waveforms each start FFmpeg on the server, so only a few are asked for at once.
 const images=[],waves=[]
 let imaging=0,waving=0
 function want(img,src){
  if(img.dataset.want===src)return
  img.dataset.want=src
  if(!img.dataset.busy&&!images.includes(img))images.push(img)
  pump()
 }
 function pump(){
  while(imaging<4&&images.length){
   const img=images.shift(),src=img.dataset.want
   if(!img.isConnected){delete img.dataset.want;continue}
   if(img.getAttribute('src')===src)continue
   imaging++;img.dataset.busy=1
   img.onload=img.onerror=()=>{
    img.onload=img.onerror=null;delete img.dataset.busy;imaging--
    if(img.dataset.want!==img.getAttribute('src'))images.push(img)
    pump()
   }
   img.src=src
  }
  while(waving<2&&waves.length){
   const id=waves.shift()
   waving++
   fetch('peaks/'+encodeURIComponent(id)).then(r=>r.ok?r.json():[]).catch(()=>[]).then(data=>{
    peaks.set(id,Array.isArray(data)?data:[]);waving--;schedule();pump()
   })
  }
 }
 function samples(id){
  if(!peaks.has(id)){peaks.set(id,null);waves.push(id);pump()}
  return peaks.get(id)
 }
 const atPointer=e=>clamp((e.clientX-grid.getBoundingClientRect().left-head)/px,0,span)
 const showBar=(bar,l)=>{bar.style.left=(head+l.at*px)+'px';bar.style.width=Math.max(2,l.duration*px)+'px'}
 function createBar(row,base){
  const bar=node(row,'div','block')
  const parts={bar,strip:node(bar,'div','strip'),caption:node(bar,'span','caption')}
  if(!base){
   bar.tabIndex=0
   bar.setAttribute('role','button')
  }
  return parts
 }
 function createRow(uid){
  const el=node(null,'div','row'),tag=node(el,'div','label'),row={el,tag,sig:'',parts:[]}
  el.dataset.uid=uid
  if(uid==='base'){tag.textContent='Video gốc';return row}
  const picked=e=>e.shiftKey||(mac?e.metaKey:e.ctrlKey)?'toggle':e.altKey?'single':undefined
  row.name=node(tag,'span','kind')
  row.name.onclick=e=>ctx.select(row.l.uid,picked(e))
  row.name.ondblclick=()=>ctx.select(row.l.uid,'single')
  row.group=node(tag,'span','group')
  const toggle=field=>button(tag,field,'',()=>{
   const l=row.l,sel=chosen(),value=!l[field]
   // Locking applies to the whole selection, the other switches to their own row.
   const uids=field==='locked'&&sel.has(l.uid)?sel:new Set([l.uid])
   ctx.change(rows=>{for(const x of rows)if(uids.has(x.uid))x[field]=value})
  })
  row.locked=toggle('locked');row.hidden=toggle('hidden');row.muted=toggle('muted')
  row.parts=[createBar(el)]
  const bar=row.parts[0].bar
  bar.dataset.uid=uid
  bar.onpointerdown=e=>start(e,row,bar)
  // A compound opens; Alt with the click still picks it alone out of its group.
  bar.ondblclick=e=>{if(e.shiftKey||(mac?e.metaKey:e.ctrlKey))return;if(row.l.inside&&!e.altKey)ctx.openCompound(row.l.uid);else ctx.select(row.l.uid,'single')}
  return row
 }
 function flag(b,on,title,icon){
  label(b,title)
  if(b.textContent!==icon)b.textContent=icon
  b.setAttribute('aria-pressed',String(on))
 }
 function updateBar(part,l,m,kind){
  const {bar,strip,caption}=part
  // Another kind of source draws another kind of strip.
  if(bar.dataset.kind!==kind)strip.replaceChildren()
  bar.dataset.kind=kind
  bar.classList.toggle('lt-dim',!!l.hidden)
  const text=l.inside?'⧉ Clip ghép · '+(l.inside.layers?.length||0)+' lớp':l.kind==='adjust'?Look.area(l)?'Che mờ vùng':Moves.types[Moves.clean(l)?.type]?.label||'Lớp điều chỉnh':l.text||m?.name||names[l.kind]
  if(caption.textContent!==text)caption.textContent=text
  bar.title=text+' · '+clock(l.at)+' – '+clock(end(l))
  showBar(bar,l)
  part.l=l;part.m=m
  if(l.kind==='image'&&m&&!strip.querySelector('img'))node(strip,'img','thumb').alt=''
 }
 function updateRow(row,l,i,m,team){
  row.name.textContent=names[l.kind]+' '+(i+1)
  row.group.hidden=!team
  row.group.textContent=team?'N'+team:''
  row.group.title=team?'Nhóm '+team:''
  flag(row.locked,!!l.locked,l.locked?'Mở khóa':'Khóa',l.locked?'🔒':'🔓')
  flag(row.hidden,!!l.hidden,l.hidden?'Hiện lớp':'Ẩn lớp',l.hidden?'○':'◉')
  flag(row.muted,!!l.muted,l.muted?'Bật tiếng':'Tắt tiếng',l.muted?'🔇':'♪')
  row.hidden.disabled=row.muted.disabled=!!l.locked
  row.muted.hidden=!media(l)
  const part=row.parts[0],{bar}=part
  updateBar(part,l,m,l.kind)
  const tint=team?tints[(team-1)%tints.length]:''
  for(const el of [bar,row.group])el.style.setProperty('--group',tint)
  bar.classList.toggle('lt-grouped',!!team)
  if(team)bar.title+=' · Nhóm '+team
  bar.setAttribute('aria-label',names[l.kind]+': '+part.caption.textContent+', '+clock(l.at)+' đến '+clock(end(l))+(team?', thuộc nhóm '+team:'')+(l.locked?', đang khóa':''))
  for(const el of bar.querySelectorAll('.lt-key,.lt-edge'))el.remove()
  for(const key of l.keys||[])if(key.t>=0&&key.t<=l.duration){
   const mark=node(bar,'span','key');mark.style.left=100*key.t/l.duration+'%'
  }
  if(!l.locked)for(const side of ['start','end'])node(bar,'span','edge').dataset.side=side
  part.beats=Edits.beatTimes(l);row.beats=l.beats
 }
 function updateBase(row,clips,assets){
  let pos=0
  clips.forEach((c,i)=>{
   const part=row.parts[i]??=createBar(row.el,true),duration=c.end-c.start
   updateBar(part,{id:c.id,kind:'video',at:pos,duration,offset:c.start},assets.find(a=>a.id===c.id),'base')
   pos+=duration
  })
  for(const part of row.parts.splice(clips.length))part.bar.remove()
 }
 // Builds only the rows in view. Rows are kept by layer, so focus and loaded thumbnails survive a redraw.
 function render(){
  const s=ctx.get(),{layers,assets,clips=[]}=s,n=layers.length,sel=chosen()
  const first=Math.max(0,Math.floor((scroll.scrollTop-TOP)/ROW)-1),last=Math.min(n,Math.ceil((scroll.scrollTop+scroll.clientHeight)/ROW)+1)
  const wanted=new Set()
  for(let r=first;r<=last;r++)wanted.add(r)
  const focus=grid.contains(document.activeElement)?document.activeElement:null
  // A row that holds focus or the pointer must stay even when it scrolls away.
  for(const uid of [focus?.closest('.lt-row')?.dataset.uid,drag?.l.uid]){
   if(uid===undefined)continue
   const i=layers.findIndex(l=>l.uid===uid)
   if(uid==='base')wanted.add(n);else if(i>=0)wanted.add(n-1-i)
  }
  const next=[],teams=[...Edits.groups(layers).keys()]
  let before=ruler
  for(const r of [...wanted].sort((a,b)=>a-b)){
   const i=n-1-r,l=r<n?layers[i]:null,key=l?l.uid:'base'
   const row=cache.get(key)||createRow(key)
   cache.delete(key);cache.set(key,row)
   row.el.style.top=TOP+r*ROW+'px'
   row.el.classList.toggle('lt-odd',r%2===0)
   const m=l&&assets.find(a=>a.id===l.id)
   const team=l?teams.indexOf(l.group)+1:0
   const sig=px+(l?'|'+i+'|'+team+'|'+(m?.name||'')+JSON.stringify({...l,beats:l.beats?.length}):'|'+JSON.stringify(clips.map(c=>[c.id,c.start,c.end])))
   row.l=l
   if(row.sig!==sig||l&&row.beats!==l.beats){
    row.sig=sig
    if(l)updateRow(row,l,i,m,team);else updateBase(row,clips,assets)
   }
   if(drag?.next?.has(key))showBar(row.parts[0].bar,drag.next.get(key))
   if(l){
    const active=sel.has(l.uid),{bar}=row.parts[0]
    row.tag.classList.toggle('lt-selected',active)
    bar.classList.toggle('lt-active',active)
    bar.classList.toggle('lt-primary',l.uid===s.selected)
    bar.setAttribute('aria-pressed',String(active))
   }
   if(before.nextSibling!==row.el)grid.insertBefore(row.el,before.nextSibling)
   before=row.el
   next.push(row)
  }
  for(const row of shown)if(!next.includes(row))row.el.remove()
  shown=next
  if(focus?.isConnected&&document.activeElement!==focus)focus.focus({preventScroll:true})
  for(const key of cache.keys()){
   if(cache.size<=60)break
   if(!cache.get(key).el.isConnected)cache.delete(key)
  }
 }
 function markers(){
  return Edits.cleanMarkers(ctx.get().markers)
 }
 function drawMarkers(){
  const list=markers(),state=px+JSON.stringify(list)+span
  if(state===markerState)return
  markerState=state
  const held=[...ruler.querySelectorAll('.lt-marker')].indexOf(document.activeElement)
  for(const el of ruler.querySelectorAll('.lt-marker'))el.remove()
  list.forEach((m,i)=>{
   if(m.t>span)return
   const b=button(ruler,'Mốc '+(m.label||i+1)+' tại '+clock(m.t),m.label)
   b.className='lt-marker'
   b.style.left=head+m.t*px+'px';b.style.setProperty('--mark',m.color)
   b.onpointerdown=e=>dragMarker(e,b,i,m)
   b.ondblclick=()=>editMarker(i)
   b.onclick=e=>{if(!e.detail)editMarker(i)}
   b.onkeydown=e=>{
    const step={ArrowLeft:-1,ArrowRight:1}[e.key]
    if(e.key==='Delete'||e.key==='Backspace')ctx.mark(rows=>rows.filter((x,k)=>k!==i))
    else if(step){
     const to=clamp(m.t+step/(ctx.get().fps||30),0,span)
     ctx.mark(rows=>rows.map((x,k)=>k===i?{...x,t:to}:x),'marker:'+i)
    }else return
    e.preventDefault()
   }
  })
  if(held>=0)ruler.querySelectorAll('.lt-marker')[held]?.focus({preventScroll:true})
 }
 function dragMarker(e,b,i,m){
  if(e.button!==0||!ctx.mark)return
  e.stopPropagation()
  b.setPointerCapture(e.pointerId)
  let to
  b.onpointermove=ev=>{
   if(to===undefined&&Math.abs(ev.clientX-e.clientX)<3)return
   to=atPointer(ev)
   b.style.left=head+to*px+'px'
   info.textContent=clock(to)
  }
  const stop=commit=>{
   b.onpointermove=b.onpointerup=b.onlostpointercapture=null
   done()
   info.textContent=hint
   if(!commit)b.style.left=head+m.t*px+'px'
   else if(to!==undefined)ctx.mark(rows=>rows.map((x,k)=>k===i?{...x,t:to}:x))
   else ctx.seek(m.t)
  }
  const done=escapable(()=>stop(false))
  b.onpointerup=b.onlostpointercapture=()=>stop(true)
 }
 const colours={'#ffd166':'Vàng','#ff6b6b':'Đỏ','#64efcc':'Xanh ngọc','#7aa7ff':'Xanh dương','#d59bff':'Tím'}
 function editMarker(i){
  const m=markers()[i]
  if(!m||!ctx.mark)return
  form.replaceChildren()
  const field=(text,tag)=>{const l=node(form,'label','field',text);return node(l,tag,'input')}
  const name=field('Tên mốc','input')
  name.value=m.label;name.maxLength=60
  const color=field('Màu','select')
  for(const [value,text] of Object.entries({...colours,...(colours[m.color]?{}:{[m.color]:'Màu khác'})}))color.add(new Option(text,value,false,value===m.color))
  const actions=node(form,'div','actions')
  const done=fn=>()=>{form.close();if(fn)ctx.mark(fn)}
  const save=done(rows=>rows.map((x,k)=>k===i?{...x,label:name.value,color:color.value}:x))
  button(actions,'Xóa mốc','Xóa mốc',done(rows=>rows.filter((x,k)=>k!==i)))
  button(actions,'Hủy','Hủy',done())
  button(actions,'Lưu mốc','Lưu',save)
  name.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();save()}}
  form.showModal()
  name.select()
 }
 function tick(){
  const {time,selected,layers,peek:at}=ctx.get()
  if(selected!==wasSelected&&!drag)return draw()
  cursor.style.left=head+time*px+'px'
  peekLine.hidden=at==null
  if(at!=null)peekLine.style.left=head+at*px+'px'
  stamp.textContent=clock(time)
  const sel=chosen()
  split.disabled=!Edits.targets(layers,sel,time).some(l=>time-l.at>=.1&&end(l)-time>=.1)
 }
 function draw(){
  if(drag)return
  const {layers,duration,selected}=ctx.get()
  const moved=selected!==wasSelected
  wasSelected=selected
  const sel=layers.find(l=>l.uid===selected)
  merge.disabled=!pair(sel,layers)
  label(merge,merge.disabled?'Không nối được: '+blocker(sel,layers):'Nối các đoạn liền nhau cùng nguồn và thuộc tính')
  span=Math.max(.01,duration||layers.reduce((a,l)=>Math.max(a,end(l)),1))
  const whole=Math.max(1,scroll.clientWidth-head-3)/span
  px=Math.max(whole,Math.min(600,whole*2**Number(zoom.value)))
  grid.style.width=head+span*px+'px'
  grid.style.height=TOP+(layers.length+1)*ROW+'px'
  if(moved&&sel)showRow(layers.length-1-layers.indexOf(sel))
  render();drawMarkers();drawRange();tick();schedule()
 }
 function showRow(r){
  const top=TOP+r*ROW
  if(top<scroll.scrollTop+TOP)scroll.scrollTop=top-TOP
  else if(top+ROW>scroll.scrollTop+scroll.clientHeight)scroll.scrollTop=top+ROW-scroll.clientHeight
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(paint)}
 function paint(){
  frame=0
  render()
  for(const el of ruler.querySelectorAll('.lt-mark'))el.remove()
  let step=.1
  while(step*px<70)step*=2
  for(let t=Math.ceil(left()/step)*step;t<=right()&&t<=span;t+=step){
   const mark=node(ruler,'span','mark',clock(t))
   mark.style.left=head+t*px+'px'
  }
  for(const row of shown)for(const part of row.parts)content(drag?.next?.has(row.el.dataset.uid)?{...part,l:drag.next.get(row.el.dataset.uid)}:part)
 }
 // Thumbnails, waveform and beats of the visible part of one bar.
 function content({l,m,strip,beats}){
  const a=Math.max(l.at,left()),b=Math.min(end(l),right())
  const keep=new Set()
  if(a<b&&beats?.length){
   const ticks=strip.querySelector('.lt-beats')||node(strip,'canvas','beats')
   keep.add(ticks)
   ticks.width=Math.ceil((b-a)*px);ticks.height=8
   ticks.style.left=(a-l.at)*px+'px'
   const g=ticks.getContext('2d');g.fillStyle='#fff'
   let last=-9
   for(const t of beats){
    const x=(t-a)*px
    if(x>=0&&x<=ticks.width&&x-last>=4){g.fillRect(x,0,1,8);last=x}
   }
   ticks.dataset.count=beats.length
  }
  if(l.kind==='image'&&m)want(strip.querySelector('img'),'file/'+encodeURIComponent(l.id))
  if(!m||!media(l))return
  if(a>=b){strip.replaceChildren();return}
  if(l.kind==='video'){
   for(let i=Math.floor((a-l.at)*px/THUMB);i*THUMB<(b-l.at)*px;i++){
    const t=sourceAt(l,Math.min(l.duration,(i+.5)*THUMB/px))
    let img=strip.querySelector('img[data-frame="'+i+'"]')
    if(!img){img=node(strip,'img','thumb');img.dataset.frame=i;img.alt='';img.style.left=i*THUMB+'px'}
    keep.add(img)
    want(img,'thumb/'+encodeURIComponent(l.id)+'?time='+frameTime(t,THUMB/px*Ramp.paceAt(l,Math.min(l.duration,(i+.5)*THUMB/px)),m.len))
   }
  }
  const data=m.a===false?null:samples(l.id)
  if(data?.length&&m.len>0){
   const wave=strip.querySelector('.lt-wave')||node(strip,'canvas','wave')
   keep.add(wave)
   const state=[a,b,px,l.at,l.offset,l.speed,l.duration,l.reverse,l.kind,l.id,JSON.stringify(l.ramp)].join()
   if(wave.dataset.state!==state){
    wave.dataset.state=state
    wave.width=Math.ceil((b-a)*px);wave.height=l.kind==='audio'?28:14
    wave.style.left=(a-l.at)*px+'px'
    const g=wave.getContext('2d');g.fillStyle='#8df6d9'
    for(let x=0;x<wave.width;x+=2){
     const v=sourceAt(l,a-l.at+x/px)/m.len*data.length
     const h=Math.max(1,Math.round(wave.height*data[clamp(Math.floor(v),0,data.length-1)]))
     g.fillRect(x,(wave.height-h)/2,1,h)
    }
   }
  }
  for(const child of [...strip.children])if(!keep.has(child))child.remove()
 }
 // Times that dragging sticks to: ends of other layers and clips, beats, markers, the playhead.
 function snapPoints(moving){
  const {layers,time,clips=[]}=ctx.get()
  const points=[0,time,span,...markers().map(m=>m.t)]
  for(const x of layers)if(!moving.has(x.uid))points.push(x.at,end(x),...Edits.beatTimes(x))
  let p=0
  for(const c of clips)points.push(p+=c.end-c.start)
  return points.sort((a,b)=>a-b)
 }
 function nearest(points,x){
  let low=0,high=points.length-1
  while(low<high){
   const mid=(low+high)>>1
   if(points[mid]<x)low=mid+1;else high=mid
  }
  return low&&x-points[low-1]<points[low]-x?points[low-1]:points[low]
 }
 // The time `t`, pulled to a point that is close enough.
 function snapped(points,t,e){
  const p=nearest(points,t)
  return snapping()&&!e.altKey&&Math.abs(p-t)<7/px?p:t
 }
 function start(e,row,bar){
  if(e.button!==0)return
  e.stopPropagation();e.preventDefault()
  scroll.focus({preventScroll:true})
  const l=row.l
  if(blade)return ctx.cut(l.uid,snapped([ctx.get().time,...markers().map(m=>m.t)].sort((a,b)=>a-b),atPointer(e),e))
  // Ctrl or ⌘ adds to the selection with a click, and drags copies away with a drag.
  const copying=mac?e.metaKey:e.ctrlKey
  if(e.shiftKey){ctx.select(l.uid,'toggle');return}
  // Alt with a click picks one member of a group; Alt with a drag moves as usual, without snapping.
  const alone=e.altKey
  if(l.locked){ctx.select(l.uid,copying?'toggle':alone?'single':undefined);return}
  const {layers,assets}=ctx.get(),side=copying?undefined:e.target.dataset.side,sel=chosen(),m=assets.find(a=>a.id===l.id)
  const mine=sel.has(l.uid)?sel:new Set(Edits.members(layers,l.uid)),single=sel.size===1&&sel.has(l.uid)
  const group=!side?layers.filter(x=>mine.has(x.uid)&&!x.locked):[l]
  // Originals stay while copies move, so the copies may snap to them.
  const points=snapPoints(new Set(copying?[]:group.map(x=>x.uid)))
  const ghosts=[]
  const low=-Math.min(...group.map(x=>x.at)),high=Math.max(0,span-Math.max(...group.map(end)))
  const first=atPointer(e)
  // The change below writes into the layer objects, so remember where this one was.
  const was={at:l.at,end:end(l),duration:l.duration}
  bar.setPointerCapture(e.pointerId)
  drag={l}
  // The pull towards a point, from whichever edge is closest.
  const pull=(edges,dx)=>{
   let best=7/px,shift=0
   for(const edge of edges){
    const d=nearest(points,edge+dx)-edge-dx
    if(Math.abs(d)<best){best=Math.abs(d);shift=d}
   }
   return dx+shift
  }
  bar.onpointermove=ev=>{
   if(!drag||Math.abs(ev.clientX-e.clientX)<(copying?4:2)&&!drag.next&&drag.by===undefined)return
   let dx=atPointer(ev)-first
   if(snapping()&&!ev.altKey)dx=pull(side==='end'?[end(l)]:side?[l.at]:group.flatMap(x=>[x.at,end(x)]),dx)
   // How far each end can go before the source is over.
   const reach=media(l)&&m?[0,m.len].map(s=>Ramp.localTime(l,s)).sort((a,b)=>a-b):[-span,l.duration+span]
   const before=-reach[0],after=reach[1]-l.duration
   const min=Math.min(.1,l.duration)
   let next
   if(side==='start')next=[slice(l,clamp(dx,-Math.min(l.at,Math.max(0,before)),l.duration-min),l.duration,true)]
   else if(side==='end')next=[slice(l,0,clamp(l.duration+dx,min,Math.min(span-l.at,l.duration+Math.max(0,after))),true)]
   else{
    const d=group.length>1?clamp(dx,low,high):clamp(l.at+dx,0,span-l.duration)-l.at
    next=group.map(x=>({...x,at:x.at+d}))
    if(copying){
     drag.by=d
     next.forEach((x,i)=>{
      const ghost=ghosts[i]??=node(grid,'div','ghost')
      ghost.style.top=TOP+(layers.length-1-layers.indexOf(group[i]))*ROW+'px'
      showBar(ghost,x)
     })
     bar.style.cursor='copy'
     const own=next.find(x=>x.uid===l.uid)
     info.textContent='Bản sao: '+clock(own.at)+' – '+clock(end(own))+(next.length>1?' · '+next.length+' lớp':'')
     return
    }
   }
   drag.next=new Map(next.map(x=>[x.uid,x]))
   for(const r of shown){
    const changed=drag.next.get(r.el.dataset.uid)
    if(changed)showBar(r.parts[0].bar,changed)
   }
   const own=drag.next.get(l.uid)
   info.textContent=clock(own.at)+' – '+clock(end(own))+(next.length>1?' · '+next.length+' lớp':'')
  }
  function finish(ev){
   if(!drag)return
   const {next,by}=drag;drag=null
   bar.onpointermove=bar.onpointerup=bar.onlostpointercapture=null
   done()
   for(const ghost of ghosts)ghost.remove()
   bar.style.cursor=''
   info.textContent=hint
   for(const r of shown)r.sig=''
   if(ev.type==='pointerup'&&copying){
    if(by===undefined)ctx.select(l.uid,'toggle')
    else ctx.copyMove(new Set(group.map(x=>x.uid)),by)
   }else if(ev.type==='pointerup'){
    if(next)ctx.change(rows=>{
     for(const x of rows){
      const changed=next.get(x.uid)
      if(changed)Object.assign(x,side?changed:{at:changed.at})
     }
     // With "Khép khoảng trống" on, a shorter layer pulls the later ones of its kind along.
     const cut=next.get(l.uid)
     if(!side||!ctx.get().ripple||cut.duration>=was.duration)return
     const gap=side==='start'?{from:was.at,to:cut.at}:{from:end(cut),to:was.end}
     rows.splice(0,rows.length,...Edits.close(rows,[{kind:l.kind,...gap}]))
    })
    ctx.select(l.uid,next&&group.length>1?'keep':next?single?'single':undefined:alone?'single':undefined)
    if(!next)ctx.seek(first)
   }
   draw()
  }
  // An event of no type: neither a change nor a copy.
  const done=escapable(()=>finish({}))
  bar.onpointerup=bar.onlostpointercapture=finish
 }
 // Shift and drag over empty space selects every layer the rectangle touches. Ctrl or ⌘ adds to the selection.
 function marquee(e){
  const at=ev=>{const r=grid.getBoundingClientRect();return [ev.clientX-r.left,ev.clientY-r.top]}
  const [x0,y0]=at(e),add=mac?e.metaKey:e.ctrlKey
  let found
  grid.setPointerCapture(e.pointerId)
  grid.onpointermove=ev=>{
   const [x1,y1]=at(ev)
   if(!found&&Math.abs(x1-x0)<3&&Math.abs(y1-y0)<3)return
   Object.assign(box.style,{left:Math.min(x0,x1)+'px',top:Math.min(y0,y1)+'px',width:Math.abs(x1-x0)+'px',height:Math.abs(y1-y0)+'px'})
   box.hidden=false
   const {layers}=ctx.get(),n=layers.length
   const from=(Math.min(x0,x1)-head)/px,to=(Math.max(x0,x1)-head)/px
   const r0=Math.floor((Math.min(y0,y1)-TOP)/ROW),r1=Math.floor((Math.max(y0,y1)-TOP)/ROW)
   found=layers.filter((l,i)=>n-1-i>=r0&&n-1-i<=r1&&l.at<=to&&end(l)>=from).map(l=>l.uid)
   const hit=new Set(found)
   for(const row of shown)if(row.l)row.parts[0].bar.classList.toggle('lt-swept',hit.has(row.l.uid))
  }
  const stop=commit=>{
   grid.onpointermove=grid.onlostpointercapture=null
   done()
   box.hidden=true
   for(const row of shown)for(const part of row.parts)part.bar.classList.remove('lt-swept')
   if(found&&commit)ctx.selectMany?.(found,add)
  }
  const done=escapable(()=>stop(false))
  grid.onlostpointercapture=()=>stop(true)
 }
 grid.onpointerdown=e=>{
  if(e.button!==0||e.target.closest('.lt-label,.lt-marker,.lt-handle'))return
  e.preventDefault()
  scroll.focus({preventScroll:true})
  if(e.shiftKey)return marquee(e)
  const seek=ev=>ctx.seek(atPointer(ev))
  grid.setPointerCapture(e.pointerId);grid.onpointermove=seek
  const was=ctx.get().time,stop=()=>{grid.onpointermove=grid.onlostpointercapture=null;done()}
  const done=escapable(()=>{stop();ctx.seek(was)})
  grid.onlostpointercapture=stop
  seek(e)
 }
 // Zooms by powers of two and keeps the time `at` at the same place on screen.
 function zoomBy(step,at=ctx.get().time,x){
  let place=x??head+at*px-scroll.scrollLeft
  if(place<head||place>scroll.clientWidth)place=(head+scroll.clientWidth)/2
  // The slider does nothing above the largest scale, so start from the scale in use.
  const whole=Math.max(1,scroll.clientWidth-head-3)/span
  zoom.value=clamp(Math.log2(px/whole)+step,0,14)
  draw()
  scroll.scrollLeft=head+at*px-place
 }
 function fit(){zoom.value=0;draw();scroll.scrollLeft=0}
 // Scrolls sideways so that the time is in view.
 function reveal(t){
  const x=head+t*px-scroll.scrollLeft
  if(x<head||x>scroll.clientWidth-20)scroll.scrollLeft=t*px-40
 }
 // Gives keyboard focus to a layer, or to the one `step` rows below it.
 function focusLayer(uid,step=0){
  const {layers}=ctx.get(),n=layers.length,i=layers.findIndex(l=>l.uid===uid)
  if(i<0)return
  const r=clamp(n-1-i+step,0,n-1)
  showRow(r);render();schedule()
  cache.get(layers[n-1-r].uid)?.parts[0].bar.focus({preventScroll:true})
 }
 function peek(t){
  hoverAt=t
  if(!hoverFrame)hoverFrame=requestAnimationFrame(()=>{hoverFrame=0;ctx.peek?.(hoverAt)})
 }
 scroll.addEventListener('pointermove',e=>{
  // Not during a drag, and not over the names of the rows.
  if(hovering)peek(e.buttons||e.pointerType==='touch'||e.clientX-scroll.getBoundingClientRect().left<head?null:atPointer(e))
 })
 scroll.addEventListener('pointerleave',()=>{if(hovering)peek(null)})
 scroll.addEventListener('pointerdown',()=>{if(hovering)peek(null)},true)
 scroll.onscroll=schedule
 scroll.addEventListener('wheel',e=>{
  if(!e.ctrlKey&&!e.metaKey)return
  e.preventDefault()
  const x=e.clientX-scroll.getBoundingClientRect().left
  zoomBy(-e.deltaY*(e.deltaMode?.1:.01),atPointer(e),x)
 },{passive:false})
 zoom.oninput=()=>{draw();scroll.scrollLeft=ctx.get().time*px-(scroll.clientWidth-head)/2}
 new ResizeObserver(()=>{if(scroll.clientWidth)draw()}).observe(scroll)
 draw()
 return {draw,tick,toolbar,hint:info,zoomBy,fit,reveal,focusLayer,setBlade,blade:()=>blade}
}
})()

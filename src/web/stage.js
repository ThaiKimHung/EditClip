'use strict'
// Editing on the picture: select, move, scale and turn layers, type into text, and the safe area guides.
// It draws above the preview and never touches the preview nodes themselves.
;(()=>{
 const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
 const {animated,pose,putKey,textLayer}=Motion
 // Approximate share of a 9:16 picture covered by each app's own buttons and captions: [left, top, width, height].
 const zones={
  tiktok:[[0,0,1,.08],[0,.78,1,.22],[.85,.42,.15,.36]],
  reels:[[0,0,1,.14],[0,.65,1,.35],[.85,.45,.15,.2]],
  shorts:[[0,0,1,.1],[0,.78,1,.22],[.84,.42,.16,.36]]
 }
 const limits=l=>textLayer(l)?[.01,.3]:[.01,2]
 window.LayerStage=(view,frame,overlay,ctx)=>{
  const make=(parent,tag,cls,label)=>{
   const node=document.createElement(tag)
   node.className=cls
   if(label){node.setAttribute('aria-label',label);node.title=label}
   parent.append(node)
   return node
  }
  const layer=make(view,'div','st-layer'),guides=make(layer,'div','st-guides'),boxes=make(layer,'div','st-boxes')
  let drag=null,editor=null,safe='',grid=false
  // The frame in the coordinates of the stage layer.
  const area=()=>{
   const a=frame.getBoundingClientRect(),b=layer.getBoundingClientRect()
   return {x:a.left-b.left,y:a.top-b.top,w:frame.clientWidth,h:frame.clientHeight}
  }
  // Sound has no place on the picture, nor has an adjustment layer that covers all of it.
  const positioned=l=>l.kind!=='audio'&&(l.kind!=='adjust'||!!Look.area(l))
  const visible=(l,time)=>positioned(l)&&!l.hidden&&time>=l.at&&time<l.at+l.duration
  // What the moving effects above a layer do to it at a time.
  const cameras=(l,time,f)=>{const {layers}=ctx.get();return Moves.cameras(layers,layers.findIndex(x=>x.uid===l.uid),time,f.w/f.h)}
  // Where a layer is drawn. The preview gives layer i the z-index i+1.
  function place(l,index,time,f){
   const node=[...overlay.children].find(x=>x.style.zIndex===String(index+1))
   if(!node)return
   const list=cameras(l,time,f),p=Moves.seen(animated(l,time-l.at),list,f.w/f.h),{crop}=Look.spec(l),zoom=l.kind==='adjust'?Moves.zoom(list):1
   // The node keeps the shape of the uncropped picture; only the visible part gets a box.
   const shape=node.tagName==='DIV'?1:(1-crop.t-crop.b)/(1-crop.l-crop.r)
   return {l,x:f.x+p.x*f.w,y:f.y+p.y*f.h,w:Math.max(12,node.offsetWidth*zoom),h:Math.max(12,node.offsetHeight*zoom*shape),angle:p.rotation,node}
  }
  function hit(px,py){
   const {layers,time}=ctx.get(),f=area()
   for(let i=layers.length-1;i>=0;i--){
    if(!visible(layers[i],time))continue
    const box=place(layers[i],i,time,f)
    if(!box)continue
    const a=-box.angle*Math.PI/180,dx=px-box.x,dy=py-box.y
    if(Math.abs(dx*Math.cos(a)-dy*Math.sin(a))<=box.w/2&&Math.abs(dx*Math.sin(a)+dy*Math.cos(a))<=box.h/2)return box
   }
  }
  const rect=(node,x,y,w,h)=>Object.assign(node.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'})
  function drawBoxes(){
   const {layers,time,selection,selected}=ctx.get(),f=area()
   const shown=editor?[]:layers.flatMap((l,i)=>selection.has(l.uid)&&visible(l,time)?place(l,i,time,f)||[]:[])
   while(boxes.children.length>shown.length)boxes.lastChild.remove()
   shown.forEach((b,i)=>{
    const node=boxes.children[i]||make(boxes,'div','st-box')
    node.dataset.uid=b.l.uid
    rect(node,b.x-b.w/2,b.y-b.h/2,b.w,b.h)
    node.style.transform='rotate('+b.angle+'deg)'
    node.classList.toggle('st-locked',!!b.l.locked)
    // Handles belong to the layer the inspector shows.
    const handles=b.l.uid===selected&&!b.l.locked
    // The turn handle goes above the box, else below, else inside: wherever it can still be reached.
    const a=b.angle*Math.PI/180,reach=d=>{
     const x=b.x-Math.sin(a)*d,y=b.y+Math.cos(a)*d
     return x>8&&y>8&&x<layer.clientWidth-8&&y<layer.clientHeight-8
    }
    node.dataset.turn=reach(-b.h/2-22)?'above':reach(b.h/2+22)?'below':'inside'
    if(handles===!!node.firstChild)return
    node.replaceChildren()
    if(!handles)return
    for(const corner of ['nw','ne','sw','se']){
     const h=make(node,'button','st-handle st-'+corner,'Kéo để đổi cỡ')
     h.type='button';h.tabIndex=-1;h.dataset.handle='scale'
    }
    const turn=make(node,'button','st-handle st-turn','Kéo để xoay · Giữ Shift để xoay từng 15°')
    turn.type='button';turn.tabIndex=-1;turn.dataset.handle='turn'
   })
  }
  function drawGuides(){
   const f=area()
   rect(guides,f.x,f.y,f.w,f.h)
   const state=[safe,grid,Math.abs(f.w/f.h-9/16)<.01].join()
   if(guides.dataset.state===state)return
   guides.dataset.state=state
   guides.replaceChildren()
   if(grid)for(const [cls,prop] of [['st-third-x','left'],['st-third-y','top']])for(const at of ['33.333%','66.667%'])make(guides,'i',cls).style[prop]=at
   if(!safe)return
   const tall=Math.abs(f.w/f.h-9/16)<.01
   if(tall)for(const [x,y,w,h] of zones[safe])Object.assign(make(guides,'i','st-zone').style,{left:x*100+'%',top:y*100+'%',width:w*100+'%',height:h*100+'%'})
   make(guides,'small','st-note').textContent=tall?'Vùng bị che, gần đúng':'Vùng an toàn chỉ dành cho khung 9:16'
  }
  function tick(){
   if(!frame.clientWidth)return
   drawGuides();drawBoxes()
  }
  const lines=(x,y)=>{
   for(const el of layer.querySelectorAll('.st-snap'))el.remove()
   const f=area()
   if(x!==undefined)rect(make(layer,'i','st-snap'),f.x+x*f.w,f.y,1,f.h)
   if(y!==undefined)rect(make(layer,'i','st-snap'),f.x,f.y+y*f.h,f.w,1)
  }
  // Writes values to the key at the playhead when the layer has keys, as the inspector does.
  function apply(row,values,time){
   if(row.keys?.length)putKey(row,clamp(time-row.at,0,row.duration),values)
   else Object.assign(row,values)
  }
  const current=(l,time)=>pose(l,clamp(time-l.at,0,l.duration))
  // What a move takes along: the selected layers on screen, and every member of a selected group, so that the
  // group keeps its shape. Locked layers stay.
  function movers(layers,selection,time){
   const teams=Edits.groups(layers)
   return layers.filter(l=>selection.has(l.uid)&&!l.locked&&positioned(l)&&(visible(l,time)||teams.has(l.group)))
  }
  // Where it is now, or everywhere it will be.
  const places=(l,time)=>visible(l,time)||!l.keys?.length?[current(l,time)]:l.keys
  // Keeps a moving group inside the picture as a whole, instead of squeezing its members against the edge.
  function within(group,prop,delta,time){
   if(group.length<2||!group.some(l=>l.group))return delta
   const at=group.flatMap(l=>places(l,time).map(p=>p[prop]??.5))
   return clamp(delta,Math.min(0,-Math.min(...at)),Math.max(0,1-Math.max(...at)))
  }
  // How far each of them has to go so that it moves by dx and dy, parts of the picture, on the screen: moving effects
  // above a layer enlarge and turn that. A group stays inside the picture as a whole.
  function steps(group,dx,dy,time){
   const f=area(),lists=group.map(l=>cameras(l,time,f)),aspect=f.w/f.h
   const own=(list,dx,dy)=>{
    if(!list.length)return [dx,dy]
    const a=Moves.unseen({x:.5,y:.5},list,aspect),b=Moves.unseen({x:.5+dx,y:.5+dy},list,aspect)
    return [b.x-a.x,b.y-a.y]
   }
   if(lists.every(list=>JSON.stringify(list)===JSON.stringify(lists[0]))){
    const [x,y]=own(lists[0]||[],dx,dy),step=[within(group,'x',x,time),within(group,'y',y,time)]
    return new Map(group.map(l=>[l.uid,step]))
   }
   // Under different effects each one goes its own way. When one comes to the edge, all of them slide along it.
   if(group.some(l=>l.group)){
    // How far each member goes to the right, left, down and up with dx and dy, and how far it can.
    const walls=group.flatMap((l,i)=>{
     const [a,b]=own(lists[i],1,0),[c,d]=own(lists[i],0,1),at=places(l,time)
     return [['x',a,c],['y',b,d]].flatMap(([prop,p,q])=>{
      const all=at.map(v=>v[prop]??.5),size=Math.hypot(p,q)
      return [[p/size,q/size,Math.max(0,1-Math.max(...all))/size],[-p/size,-q/size,Math.max(0,Math.min(...all))/size]]
     })
    })
    const beyond=([p,q,room])=>p*dx+q*dy-room
    for(let n=0;n<200;n++){
     const wall=walls.reduce((a,b)=>beyond(b)>beyond(a)?b:a),far=beyond(wall)
     if(far<1e-7)break
     dx-=far*wall[0];dy-=far*wall[1]
    }
    // Members at opposite edges can leave no way that keeps the shape.
    if(walls.some(wall=>beyond(wall)>1e-4))dx=dy=0
   }
   return new Map(group.map((l,i)=>[l.uid,own(lists[i],dx,dy)]))
  }
  // A layer on screen moves at the playhead, like one moved alone. One that is not on screen moves as a whole.
  function shift(row,dx,dy,time){
   const move=(value,delta)=>clamp(value+delta,0,1)
   if(visible(row,time)){
    const p=current(row,time)
    apply(row,{x:move(p.x,dx),y:move(p.y,dy)},time)
   }else for(const at of [row,...row.keys||[]]){
    at.x=move(at.x??.5,dx);at.y=move(at.y??.5,dy)
   }
  }
  // The centre or an edge of the box sticks to the centre or an edge of the picture.
  function magnet(value,half,size){
   let best=6/size,result=value,line
   for(const [target,guide] of [[.5,.5],[half,0],[1-half,1]])if(Math.abs(value-target)<best){
    best=Math.abs(value-target);result=target;line=guide
   }
   return [result,line]
  }
  layer.onpointerdown=e=>{
   if(e.button!==0||editor)return
   e.preventDefault()
   view.focus({preventScroll:true})
   const origin=layer.getBoundingClientRect(),px=e.clientX-origin.left,py=e.clientY-origin.top
   const handle=e.target.dataset.handle,{time}=ctx.get(),f=area()
   let target
   if(handle){
    const uid=e.target.parentElement.dataset.uid,{layers}=ctx.get(),i=layers.findIndex(l=>l.uid===uid)
    target=place(layers[i],i,time,f)
   }else{
    target=hit(px,py)
    const toggle=e.shiftKey||e.ctrlKey||e.metaKey
    if(!target){if(!toggle)ctx.select(null);return}
    if(toggle){ctx.select(target.l.uid,'toggle');return}
    ctx.select(target.l.uid,ctx.get().selection.has(target.l.uid)?'keep':undefined)
   }
   if(!target)return
   // Nothing can be dragged, but Alt still picks this member alone.
   if(target.l.locked){if(e.altKey&&!handle)ctx.select(target.l.uid,'single');return}
   const {layers,selection}=ctx.get()
   const group=handle?[target.l]:movers(layers,selection,time)
   drag={handle,target,group,time,f,px,py,alone:e.altKey,write:null}
   layer.setPointerCapture(e.pointerId)
  }
  layer.onpointermove=e=>{
   if(!drag){
    if(e.buttons)return
    const origin=layer.getBoundingClientRect()
    layer.style.cursor=e.target.dataset.handle?'':hit(e.clientX-origin.left,e.clientY-origin.top)?'move':'default'
    return
   }
   const {handle,target,group,time,f,px,py}=drag
   const origin=layer.getBoundingClientRect(),x=e.clientX-origin.left,y=e.clientY-origin.top
   if(!drag.write&&Math.hypot(x-px,y-py)<3)return
   const start=current(target.l,time)
   let write
   if(handle==='scale'){
    const ratio=Math.hypot(x-target.x,y-target.y)/Math.max(1,Math.hypot(px-target.x,py-target.y))
    const scale=clamp(start.scale*ratio,...limits(target.l))
    write=row=>apply(row,{scale},time)
   }else if(handle==='turn'){
    let angle=start.rotation+(Math.atan2(y-target.y,x-target.x)-Math.atan2(py-target.y,px-target.x))*180/Math.PI
    angle=((angle+540)%360)-180
    if(e.shiftKey)angle=Math.round(angle/15)*15
    else if(Math.abs(angle-Math.round(angle/90)*90)<3)angle=Math.round(angle/90)*90
    // The layer stays in the turn it is in, or it would spin back to the next key. Without an object there is no
    // need for more than one turn.
    angle+=360*Math.round((start.rotation-angle)/360)
    const rotation=start.spin===undefined&&Math.abs(angle)>360&&Math.abs(start.rotation)<=360?angle-360*Math.sign(angle):angle
    write=row=>apply(row,{rotation},time)
   }else{
    let dx=(x-px)/f.w,dy=(y-py)/f.h,lineX,lineY
    if(!e.altKey){
     const a=target.angle*Math.PI/180
     const halfW=(Math.abs(target.w*Math.cos(a))+Math.abs(target.h*Math.sin(a)))/2/f.w
     const halfH=(Math.abs(target.w*Math.sin(a))+Math.abs(target.h*Math.cos(a)))/2/f.h
     // The place without the movement of coming in or going out, which is over soon.
     const at=Moves.seen(start,cameras(target.l,time,f),f.w/f.h)
     let to
     ;[to,lineX]=magnet(at.x+dx,halfW,f.w);dx=to-at.x
     ;[to,lineY]=magnet(at.y+dy,halfH,f.h);dy=to-at.y
    }
    lines(lineX,lineY)
    const by=steps(group,dx,dy,time)
    write=row=>shift(row,...by.get(row.uid),time)
   }
   drag.write=write
   ctx.preview(new Map(group.map(l=>{
    const draft=structuredClone(l)
    write(draft)
    return [l.uid,draft]
   })))
  }
  function finish(commit){
   if(!drag)return
   const {write,group,handle,target,alone}=drag
   drag=null
   lines()
   ctx.preview(null)
   // A plain click on one of several selected layers selects just that one, with its group. With Alt, it alone.
   if(commit&&!write&&!handle)ctx.select(target.l.uid,alone?'single':undefined)
   if(commit&&write){
    const uids=new Set(group.map(l=>l.uid))
    ctx.change(rows=>{for(const row of rows)if(uids.has(row.uid)&&!row.locked)write(row)})
   }
  }
  layer.onpointerup=()=>finish(true)
  layer.onpointercancel=layer.onlostpointercapture=()=>finish(false)
  function type(box){
   const l=box.l,input=make(layer,'textarea','st-editor','Sửa nội dung chữ · Enter để lưu, Shift Enter xuống dòng')
   input.value=l.text||''
   const style=getComputedStyle(box.node),f=area()
   const size=parseFloat(style.fontSize)||16
   const width=Math.max(box.w+size*2,160),height=Math.max(box.h+8,size*2)
   rect(input,clamp(box.x-width/2,f.x,Math.max(f.x,f.x+f.w-width)),box.y-height/2,width,height)
   input.style.fontSize=size+'px'
   editor=input
   const close=save=>{
    if(editor!==input)return
    editor=null
    const value=input.value
    input.remove()
    if(save&&value!==l.text)ctx.change(rows=>{
     const row=rows.find(r=>r.uid===l.uid)
     if(row&&!row.locked)row.text=value
    })
    else tick()
   }
   input.onblur=()=>close(true)
   input.onpointerdown=e=>e.stopPropagation()
   input.onkeydown=e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(false);view.focus()}
    else if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();close(true);view.focus()}
   }
   tick()
   input.select()
  }
  layer.ondblclick=e=>{
   if(editor)return
   const origin=layer.getBoundingClientRect(),box=hit(e.clientX-origin.left,e.clientY-origin.top)
   if(!box)return
   ctx.select(box.l.uid,'single')
   if(textLayer(box.l)&&!box.l.locked)type(box)
  }
  // Arrow keys. Returns false when nothing on the picture can move, so the keys keep their other meaning.
  function nudge(dx,dy){
   const {layers,selection,time}=ctx.get()
   const group=movers(layers,selection,time),uids=group.map(l=>l.uid)
   if(!group.some(l=>visible(l,time)))return false
   const by=steps(group,dx,dy,time)
   ctx.change(rows=>{
    for(const row of rows)if(uids.includes(row.uid))shift(row,...by.get(row.uid),time)
   },'nudge:'+uids)
  }
  // Lets the user draw a box around something in the main video. Resolves to its middle and size as parts of the
  // frame without moving effects, or to null. It begins where layer l is. Layers are hidden meanwhile, so that they
  // cannot cover it.
  function pick(l){
   const {layers,time}=ctx.get(),shape=frame.clientWidth/frame.clientHeight
   const start=Moves.seen(current(l,time),cameras(l,time,area()),shape),list=Moves.cameras(layers,-1,time,shape)
   return new Promise(resolve=>{
    const box={x:clamp(start.x,.1,.9),y:clamp(start.y,.1,.9),w:.16,h:.16*frame.clientWidth/frame.clientHeight}
    box.h=Math.min(.5,box.h)
    const cover=make(layer,'div','st-pick'),target=make(cover,'div','st-target','Khung chọn vật thể. Phím mũi tên để dời, Shift và mũi tên để đổi cỡ, Enter để bám, Esc để hủy.')
    target.tabIndex=0;target.setAttribute('role','group')
    const bar=make(layer,'div','st-pick-bar')
    make(bar,'span','').textContent='Kéo khung bao quanh vật thể, chọn chỗ có nhiều chi tiết'
    const go=make(bar,'button','primary'),no=make(bar,'button','')
    go.type=no.type='button';go.textContent='Bám theo';no.textContent='Hủy'
    const show=()=>{
     const f=area()
     box.w=clamp(box.w,.03,1);box.h=clamp(box.h,.03,1)
     box.x=clamp(box.x,box.w/2,1-box.w/2);box.y=clamp(box.y,box.h/2,1-box.h/2)
     rect(cover,f.x,f.y,f.w,f.h);rect(target,(box.x-box.w/2)*f.w,(box.y-box.h/2)*f.h,box.w*f.w,box.h*f.h)
    }
    const watch=new ResizeObserver(show)
    // The frame can move without changing its size.
    watch.observe(frame);watch.observe(view)
    view.classList.add('st-picking')
    const end=value=>{
     document.removeEventListener('keydown',keys,true);view.removeEventListener('pointerdown',beside,true);view.removeEventListener('mousedown',beside,true);view.removeEventListener('dblclick',beside,true)
     watch.disconnect();cover.remove();bar.remove();view.classList.remove('st-picking')
     // A key that is still held down would press the button that gets the focus next.
     const hush=e=>{if(e.type==='keydown'&&e.repeat){e.preventDefault();e.stopPropagation()}else for(const n of ['keydown','keyup'])document.removeEventListener(n,hush,true)}
     for(const n of ['keydown','keyup'])document.addEventListener(n,hush,true)
     view.focus({preventScroll:true});
     if(!value)return resolve(null)
     const {x,y}=Moves.unseen(value,list,shape),k=Moves.zoom(list)
     resolve({x,y,w:value.w/k,h:value.h/k})
    }
    go.onclick=()=>end({...box});no.onclick=()=>end(null)
    let from=null
    const at=e=>{const r=cover.getBoundingClientRect();return {x:clamp((e.clientX-r.left)/r.width,0,1),y:clamp((e.clientY-r.top)/r.height,0,1)}}
    cover.onpointerdown=e=>{
     e.stopPropagation()
     if(e.button!==0)return
     e.preventDefault();target.focus({preventScroll:true})
     from={...at(e),box:{...box},move:e.target===target};cover.setPointerCapture(e.pointerId)
    }
    // Inside the box it is moved, elsewhere a new one is drawn.
    cover.onpointermove=e=>{
     if(!from)return
     const p=at(e),dx=p.x-from.x,dy=p.y-from.y
     if(from.move){box.x=from.box.x+dx;box.y=from.box.y+dy}
     else if(Math.hypot(dx*cover.clientWidth,dy*cover.clientHeight)>4)Object.assign(box,{x:from.x+dx/2,y:from.y+dy/2,w:Math.abs(dx),h:Math.abs(dy)})
     show()
    }
    cover.onpointerup=cover.onpointercancel=()=>from=null
    bar.onpointerdown=e=>e.stopPropagation()
    // Around the picture nothing can be touched, and a click there or on the text leaves the focus where it is.
    const beside=e=>{if(!cover.contains(e.target)&&!e.target.closest('.st-pick-bar button')){e.preventDefault();e.stopPropagation()}}
    for(const name of ['pointerdown','mousedown','dblclick'])view.addEventListener(name,beside,true)
    cover.ondblclick=e=>e.stopPropagation()
    // Keys work wherever the focus is.
    const keys=e=>{
     if(e.isComposing)return
     // The key that opened this may still be down.
     if(e.repeat&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.stopPropagation();return}
     if(e.key==='Escape'){e.preventDefault();e.stopPropagation();end(null);return}
     // The buttons keep their own keys, and no shortcut may change the project meanwhile.
     e.stopPropagation()
     if(e.key==='Tab'||e.target===go||e.target===no)return
     const way={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
     if(e.key==='Enter'){e.preventDefault();end({...box})}
     else if(way){
      e.preventDefault()
      if(e.shiftKey){box.w+=way[0]*.02;box.h-=way[1]*.02}else{box.x+=way[0]*.01;box.y+=way[1]*.01}
      show()
     }
    }
    document.addEventListener('keydown',keys,true)
    show();target.focus({preventScroll:true})
   })
  }
  new ResizeObserver(tick).observe(frame)
  new ResizeObserver(tick).observe(view)
  return {
   tick,nudge,pick,
   guide(name){safe=Object.hasOwn(zones,name)?name:'';tick()},
   thirds(on){grid=on;tick()}
  }
 }
})()

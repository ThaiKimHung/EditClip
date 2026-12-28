'use strict';
(()=>{
 const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
 const names={video:'Video',image:'Ảnh',text:'Chữ',subtitle:'Phụ đề',audio:'Âm thanh',adjust:'Lớp điều chỉnh'},title=l=>Look.area(l)?'Che mờ một vùng':names[l.kind]
 const motion=typeof module!=='undefined'?require('./motion.js'):window.Motion
 const {pose,putKey,animated,textLayer,sameKey,eases}=motion
 const {sourceTime,localTime,paceAt,along,average,mirror}=typeof module!=='undefined'?require('./ramp.js'):window.Ramp
 const local=(l,time)=>clamp(time-l.at,0,l.duration)
 // Only layers around the playhead get an element, because every media element holds a decoder.
 const AHEAD=4,BEHIND=1,DECODERS=8
 const isMedia=l=>l.kind==='video'||l.kind==='audio'
 // The layers that need an element: all on screen and the selected one, then those that start soon or have just
 // ended, nearest first, while decoders are free.
 function near(layers,time,selected){
  const wanted=new Map(),spare=[]
  let decoders=0
  const want=l=>{wanted.set(l.uid,l);if(isMedia(l))decoders++}
  for(const l of layers){
   const wait=l.at-time,gone=time-l.at-l.duration
   if(l.uid===selected||!l.hidden&&wait<=0&&gone<0)want(l)
   else if(!l.hidden&&wait<AHEAD&&gone<BEHIND)spare.push([wait>0?wait:gone*AHEAD/BEHIND,l])
  }
  for(const [,l] of spare.sort((a,b)=>a[0]-b[0]))if(!isMedia(l)||decoders<DECODERS)want(l)
  return wanted
 }
 const round=x=>Math.round(x*1000)/1000
 // ramp: the points of a speed curve, whose average is then the speed. Without them the speed is constant. When the
 // slower layer does not fit, it uses less of its source and the points stay as they were drawn.
 function retime(l,speed,end,ramp){
  if(ramp)speed=average(ramp)
  const old={...l},curved=old.ramp||ramp,ratio=(l.speed||1)/speed
  const length=Math.min(l.duration*ratio,end-l.at)
  if(length<.04)return
  if(l.reverse)l.offset=(l.offset||0)+Math.max(0,l.duration*ratio-length)*speed
  l.speed=speed
  l.duration=length
  if(ramp)l.ramp=ramp;else delete l.ramp
  // Keys stay on their moments of the source. The path along an object belongs to the main video, which goes on at its
  // own speed.
  const stretch=l.follow?1:ratio,move=(from,to,t)=>curved&&!l.follow?localTime(to,sourceTime(from,t)):from===old?t*stretch:t/stretch
  const last=pose(old,move(l,old,length))
  const keys=(old.keys||[]).map(k=>({...k,t:move(old,l,k.t)}))
  l.keys=keys.filter(k=>k.t<=length+1e-9)
  if(l.keys.length<keys.length)putKey(l,length,last)
 }
 if(typeof module!=='undefined'){
  module.exports={pose,animated,sourceTime,retime,putKey,near}
  return
 }
 const el=(parent,tag,label='',cls='')=>{
  const node=document.createElement(tag)
  node.className=cls
  if(label)node.textContent=label
  parent.append(node)
  return node
 }
 // Entry and exit choices: [label when entering, label when leaving].
 const animations={
  '':['Không','Không'],fade:['Mờ dần','Mờ dần'],
  left:['Từ trái vào','Ra bên trái'],right:['Từ phải vào','Ra bên phải'],
  up:['Từ trên xuống','Ra phía trên'],down:['Từ dưới lên','Ra phía dưới'],
  zoom:['Phóng to','Thu nhỏ'],pop:['Nảy lên','Nảy đi'],spin:['Xoay vào','Xoay ra']
 }
 const loops={'':'Không',pulse:'Nhịp đập',sway:'Lắc lư',float:'Bồng bềnh lên xuống',drift:'Đung đưa ngang',shake:'Rung nhẹ',blink:'Nhấp nháy',turn:'Xoay tròn'}
 // Panels in panel-*.js add their own controls here. Each one receives (ui, layer).
 const panels=window.LayerPanels??={}
 window.LayerInspector=(host,overlay,ctx)=>{
  host.classList.add('li-inspector')
  overlay.classList.add('li-overlay')
  const nodes=new Map()
  let previous,playing=false,draft,updateTime=()=>{}
  // The curve editor of the clips. It stays the same one while the panel around it is built again, so a point keeps the
  // focus. Its left end is where the layer starts, also in reverse, where the curve of the source is turned around.
  const rampBox=document.createElement('div'),shownLayer=()=>{const {layers,selected}=ctx.get();return draft?.uid===selected?draft:layers.find(x=>x.uid===selected)}
  const turned=(l,points)=>l.reverse?mirror(points):points
  let rampTag
  const rampEditor=RampEditor(rampBox,{
   target:()=>ctx.get().selected,
   get(){const l=shownLayer(),points=l&&Ramp.clean(l.ramp);return points&&turned(l,points)},
   remember:tag=>rampTag=tag,
   set(points){
    const {layers,selected,duration}=ctx.get(),l=layers.find(x=>x.uid===selected)
    if(!l||l.locked)return
    draft=structuredClone(l);retime(draft,1,duration,turned(l,points))
    rampEditor.draw();tick()
   },
   save(){
    const made=draft
    draft=null
    if(made)ctx.change(all=>{const row=all.find(x=>x.uid===made.uid);if(row&&!row.locked)for(const k of ['offset','speed','duration','ramp','keys'])row[k]=made[k]},rampTag&&rampTag+':'+made.uid)
   },
   cancel(){draft=null;rampEditor.draw();tick()}
  })
  function sync(node,l,t,active){
   const at=t=>clamp(sourceTime(l,t),0,Number.isFinite(node.duration)?Math.max(0,node.duration-.001):Infinity)
   if(!active){
    if(!node.paused)node.pause()
    // A layer that starts soon already holds its first frame, so it appears without a flash.
    if(t<0&&!node.seeking&&Math.abs(node.currentTime-at(0))>.004)node.currentTime=at(0)
    return
   }
   // A curve is followed in small steps.
   const speed=along(l)?Math.round(paceAt(l,t)*50)/50:l.speed||1
   const target=at(t)
   const play=playing&&!l.reverse
   node.muted=!!(l.muted||l.reverse)
   node.volume=clamp(Sound.gain(l,t),0,1)
   if(node.playbackRate!==speed)node.playbackRate=speed
   if(!play&&!node.paused)node.pause()
   if(Math.abs(node.currentTime-target)>(play ? .12*(along(l)?Math.max(1,speed):1) : .004)&&!(playing&&node.seeking)){
    node.currentTime=target
   }
   if(play&&node.paused&&!node.ended)node.play().catch(()=>{})
  }
  function release(node){
   if(node.pause){node.pause();node.removeAttribute('src');node.load()}
   node.fx?.canvas.remove()
   node.remove()
  }
  // The preview may play a light copy of a video.
  const address=l=>window.LightCopy?LightCopy.src(l.id):'file/'+encodeURIComponent(l.id)
  const origin=l=>l.kind==='video'?address(l):l.id||''
  function create(l){
   const tag=textLayer(l)||l.kind==='adjust'?'div':l.kind==='image'?'img':l.kind
   if(!['div','img','audio','video'].includes(tag))return
   const node=el(overlay,tag,'','li-'+l.kind)
   node.hidden=true
   node.dataset.kind=l.kind
   node.dataset.source=origin(l)
   if(tag!=='div'){
    if(node.pause){
     node.preload='auto'
     node.playsInline=true
     node.onloadedmetadata=()=>{tick();ctx.loaded?.()}
    }
    node.src=address(l)
    node.decode?.().catch(()=>{})
   }
   nodes.set(l.uid,node)
   return node
  }
  // A LUT that was read shows at once. During playback the next frame does that: the time known here is from before
  // the reading, and media would jump back to it. The panel is not built again, someone may be typing in it.
  Look.onlut=()=>{
   if(!playing)tick()
   const {layers,selected}=ctx.get(),l=layers.find(x=>x.uid===selected)
   if(l)for(const note of host.querySelectorAll('[data-lut]'))note.hidden=Look.lutFailed(l)!==(note.dataset.lut==='failed')
  }
  function tick(run=playing){
   playing=!!run
   const {layers:stored,time,selected}=ctx.get(),layers=draft?stored.map(l=>l.uid===draft.uid?draft:l):stored
   const wanted=near(layers,time,selected)
   for(const [uid,node] of nodes){
    const l=wanted.get(uid)
    if(l&&node.dataset.source===origin(l)&&node.dataset.kind===l.kind)continue
    release(node);nodes.delete(uid)
   }
   for(const canvas of overlay.querySelectorAll('canvas.li-fx'))if(!canvas.source.isConnected)canvas.remove()
   // Without a size while the window closes.
   const box={width:overlay.clientWidth,height:overlay.clientHeight},aspect=box.width/box.height||1
   const acting=layers.some(l=>l.act),lights=acting?Moves.lights(layers):[]
   ctx.camera?.(acting?Moves.cameras(layers,-1,time,aspect):[])
   layers.forEach((l,index)=>{
    if(!wanted.has(l.uid))return
    const node=nodes.get(l.uid)||create(l)
    if(!node)return
    Look.put(node,'zIndex',String(index+1))
    const t=time-l.at,active=!l.hidden&&t>=0&&t<l.duration
    if(isMedia(l))sync(node,l,t,active)
    const hidden=!active||l.kind==='audio'
    if(node.hidden!==hidden)node.hidden=hidden
    if(hidden){Look.hide(node);return}
    const moved=acting?Moves.cameras(layers,index,time,aspect):[],p=Moves.seen(animated(l,t),moved,aspect)
    // It covers the whole frame or an area, which has a position as other layers do.
    if(l.kind==='adjust'){Look.backdrop(node,l,p,box,t,{css:Moves.css(moved,box.width,box.height),zoom:Moves.zoom(moved),light:lights[index]});return}
    Look.put(node,'left',p.x*100+'%')
    Look.put(node,'top',p.y*100+'%')
    Look.put(node,'transform','translate(-50%,-50%) rotate('+p.rotation+'deg)')
    // Look sets the opacity of pictures, which it may have to hide behind its canvas.
    if(textLayer(l))Look.put(node,'opacity',p.opacity)
    ;(textLayer(l)?TextStyle:Look).paint(node,l,t,p,box)
   })
   updateTime(time)
   const l=rampBox.isConnected&&shownLayer(),span=l&&l.duration*(l.speed||1)
   if(l&&along(l)){
    const p=(sourceTime(l,local(l,time))-(l.offset||0))/span
    rampEditor.playhead(l.reverse?1-p:p)
   }
  }
  // The panel is built again after every change. A change made by leaving a field for another one arrives while
  // the browser is still moving the focus, or before the click on a button is complete, so building waits for
  // that. The focus then goes to the new copy of the control that had it.
  let changing=false,held=false,waiting=false
  const settle=()=>setTimeout(()=>{
   changing=false
   if(!waiting||held)return
   waiting=false
   build()
  })
  host.addEventListener('change',()=>{changing=true;settle()},true)
  host.addEventListener('pointerdown',()=>held=true,true)
  const letGo=()=>{if(held){held=false;settle()}}
  // The end of a press can get lost, for example in the list of a select or when the window loses the focus.
  // Moving without a button, or a key, shows that it is over.
  for(const type of ['pointerup','pointercancel','keydown'])window.addEventListener(type,letGo,true)
  // Not while capturing: the field that a press takes the focus from is blurred as well.
  window.addEventListener('blur',e=>{if(e.target===window)letGo()})
  window.addEventListener('pointermove',e=>{if(!e.buttons)letGo()},true)
  // Finds all controls with the same name as this one, now or after the panel was built again.
  const alike=node=>{
   const name=x=>x.tagName+(x.dataset.key||x.dataset.sound||x.getAttribute('aria-label')||x.closest('label')?.firstChild?.textContent||x.textContent)
   const own=name(node)
   return ()=>[...host.querySelectorAll('input,select,textarea,button,summary')].filter(x=>name(x)===own)
  }
  function build(){
   const node=host.contains(document.activeElement)&&document.activeElement!==host?document.activeElement:null
   const find=node&&alike(node),at=find?.().indexOf(node)
   panel()
   if(!node||host.contains(document.activeElement))return
   const next=find()[at]
   next?.focus({preventScroll:true})
   // As after Tab: typing replaces the number.
   if(next?.type==='number')next.select()
  }
  function draw(){
   draft=null
   if((changing||held)&&ctx.get().selected===previous){waiting=true;tick()}
   else{waiting=false;build()}
  }
  function panel(){
   const {layers,selected,assets}=ctx.get()
   updateTime=()=>{}
   tick()
   const l=layers.find(item=>item.uid===selected)
   const scroll=previous===selected?host.scrollTop:0
   previous=selected
   host.replaceChildren()
   if(!l){
    el(host,'h3','Thuộc tính lớp')
    el(host,'p','Chọn một lớp trên timeline để chỉnh vị trí, âm thanh hoặc hiệu ứng.')
    return
   }
   const heading=el(host,'div','','li-heading')
   el(heading,'strong',title(l))
   el(heading,'small',round(l.duration)+' giây')
   if(l.locked)el(host,'p','Mở khóa lớp trên timeline để chỉnh sửa.')
   if(l.hidden)el(host,'p','Lớp này đang ẩn.')
   if(Edits.members(layers,l.uid).length>1)el(host,'p','Lớp thuộc một nhóm. Bảng này chỉ chỉnh lớp đang hiện.')
   const body=el(host,'fieldset')
   body.disabled=!!l.locked
   if(Moves.under(layers,layers.indexOf(l))>=0){
    const part=el(body,'p',Look.area(l)?'Vùng che này nằm trên một hiệu ứng động nên không đi cùng hình bên dưới. Nếu đang che vật trong video gốc, hãy đưa nó xuống. Nếu đang che ảnh hoặc video nằm trên hiệu ứng, hãy giữ nguyên, vì đưa xuống sẽ làm lộ phần đó. '
     :'Lớp này nằm trên một hiệu ứng động nên không đi cùng hình bên dưới và có thể lệch khỏi vật. Khi đưa xuống, ảnh hoặc video nằm trên hiệu ứng có thể che mất nó, và vùng che đang nằm trên nó phải được đưa xuống riêng. ')
    const down=el(part,'button','Đưa xuống dưới hiệu ứng')
    down.type='button';down.dataset.key='under'
    down.onclick=()=>ctx.change(all=>{
     const next=Moves.lower(all,all.findIndex(x=>x.uid===l.uid),ctx.get().time,overlay.clientWidth/(overlay.clientHeight||1))
     all.splice(0,all.length,...next)
    })
   }
   const edit=fn=>{
    draft=null
    ctx.change(all=>{
     const row=all.find(a=>a.uid===l.uid)
     if(row&&!row.locked)fn(row)
    })
   }
   const section=name=>el(body,'h4',name)
   const button=(parent,label,fn)=>{
    const b=el(parent,'button',label)
    b.type='button'
    b.onclick=fn
    return b
   }
   function numeric(parent,label,value,min,max,step,apply,slider=false){
    const box=el(parent,'label',label)
    const read=slider?el(box,'output'):null
    const input=el(box,'input')
    input.type=slider?'range':'number'
    Object.assign(input,{min,max,step,value:round(value)})
    // Otherwise the readout inside the label becomes the name of the slider.
    if(slider)input.setAttribute('aria-label',label)
    const get=()=>clamp(input.valueAsNumber,min,max)
    if(read)read.value=input.value
    input.oninput=()=>{
     if(!Number.isFinite(get()))return
     if(read)read.value=get()
     draft=structuredClone(l)
     apply(draft,get())
     tick()
    }
    input.onchange=()=>{
     if(!Number.isFinite(get())){draw();return}
     const n=get()
     edit(row=>apply(row,n))
    }
    return input
   }
   function options(prop,labels){
    const group=el(body,'div','','li-options')
    for(const [value,label] of Object.entries(labels)){
     const btn=button(group,label,()=>edit(row=>row[prop]=value))
     btn.setAttribute('aria-pressed',String((l[prop]||'')===value))
    }
   }
   // Changes the preview while the control is being used without saving yet.
   const preview=fn=>{draft=structuredClone(l);fn(draft);tick()}
   function choose(parent,label,value,labels,apply){
    const input=el(el(parent,'label',label),'select')
    for(const [id,name] of Object.entries(labels))input.add(new Option(name,id,false,id===value))
    input.onchange=()=>edit(row=>apply(row,input.value))
    return input
   }
   function color(parent,label,value,apply){
    const input=el(el(parent,'label',label),'input')
    input.type='color';input.value=value
    input.oninput=()=>preview(row=>apply(row,input.value))
    input.onchange=()=>edit(row=>apply(row,input.value))
    return input
   }
   function toggle(parent,label,value,apply){
    const box=el(parent,'label','','li-check'),input=el(box,'input')
    input.type='checkbox';input.checked=!!value
    box.append(' '+label)
    input.onchange=()=>edit(row=>apply(row,input.checked))
    return input
   }
   const ui={node:()=>nodes.get(l.uid),body,ctx,el,edit,preview,section,button,numeric,options,choose,color,toggle,draw}
   if(textLayer(l)){
    const box=el(body,'label','Nội dung')
    const input=el(box,'textarea')
    input.rows=3;input.value=l.text||''
    input.oninput=()=>{draft={...l,text:input.value};tick()}
    input.onchange=()=>edit(row=>row.text=input.value)
    panels.text?.(ui,l)
   }
   if(Look.area(l))panels.cover?.(ui,l)
   if(l.kind!=='audio'){
    // An adjustment layer without an area covers the whole frame: only its strength can change over time.
    const adjust=l.kind==='adjust'&&!Look.area(l),blend=l.kind==='adjust'
    section(adjust?'Cường độ':'Biến đổi')
    const keyBar=el(body,'div','','li-options')
    const keys=l.keys||[]
    const back=button(keyBar,'‹',()=>ctx.seek(l.at+keys.findLast(k=>k.t<local(l,ctx.get().time)-.001).t))
    const mark=button(keyBar,'',()=>{
     const t=local(l,ctx.get().time)
     edit(row=>{
      if(keys.some(k=>sameKey(k,t))){
       if(keys.length===1)Object.assign(row,pose(row,t))
       row.keys=keys.filter(k=>!sameKey(k,t))
      }else putKey(row,t,{})
     })
    })
    const next=button(keyBar,'›',()=>ctx.seek(l.at+keys.find(k=>k.t>local(l,ctx.get().time)+.001).t))
    back.title='Mốc trước';next.title='Mốc sau'
    const grid=el(body,'div','','li-grid')
    const fields={}
    for(const [prop,label,min,max,mult] of adjust?[['opacity','Cường độ (%)',0,100,100]]:[['x','X (%)',0,100,100],['y','Y (%)',0,100,100],['scale',textLayer(l)?'Cỡ chữ (%)':'Chiều rộng (%)',1,textLayer(l)?30:200,100],['rotation','Xoay (°)',...keys.some(k=>'spin' in k||Math.abs(k.rotation)>360)?[-motion.furthest,motion.furthest]:[-360,360],1],['opacity',blend?'Cường độ (%)':'Độ mờ (%)',0,100,100]]){
     const input=numeric(grid,label,0,min,max,.1,(row,value)=>{
      if(keys.length)putKey(row,local(l,ctx.get().time),{[prop]:value/mult})
      else row[prop]=value/mult
     })
     fields[prop]={input,mult}
    }
    const clock=el(grid,'small')
    const easing=choose(body,'Nhịp chuyển động sau mốc','',Object.fromEntries(Object.entries(eases).map(([id,x])=>[id,x.label])),(row,value)=>{
     const t=local(l,ctx.get().time),key=row.keys.findLast(k=>k.t<=t+.001)
     if(key)key.ease=value
    })
    updateTime=time=>{
     const t=local(l,time),p=pose(l,t)
     back.disabled=!keys.some(k=>k.t<t-.001)
     next.disabled=!keys.some(k=>k.t>t+.001)
     const label=keys.some(k=>sameKey(k,t))?'◆ Xóa keyframe':'◇ Thêm keyframe'
     if(mark.textContent!==label)mark.textContent=label
     const stamp=keys.length+' mốc · '+t.toFixed(2)+'s'
     if(clock.textContent!==stamp)clock.textContent=stamp
     const segment=keys.findLast(k=>k.t<=t+.001&&k.t<keys.at(-1).t)
     easing.disabled=!segment
     if(document.activeElement!==easing)easing.value=segment?.ease||''
     for(const [prop,{input,mult}] of Object.entries(fields)){
      const value=round(p[prop]*mult)
      if(document.activeElement!==input&&input.valueAsNumber!==value)input.value=value
     }
    }
    updateTime(ctx.get().time)
    if(!adjust)panels.follow?.(ui,l)
    section('Hiệu ứng vào và ra')
    const shown=motion.shownAnims(l),motionGrid=el(body,'div','','li-grid')
    // Writing one side also writes the other, so an old `transition` is carried over.
    const setSide=(side,patch)=>row=>{
     const [first,second]=motion.shownAnims(row).map(a=>({type:a.type,duration:round(a.duration)}))
     const list=[first,second],own=list[side],other=list[1-side]
     Object.assign(own,patch)
     if(own.type){
      const room=Math.max(.1,row.duration-(other.type?other.duration:0))
      own.duration=round(clamp(own.duration||.5,.1,Math.min(3,room)))
     }
     row.animIn=first;row.animOut=second;row.transition=''
    }
    const keep=(input,key)=>{input.dataset.key=key;return input}
    ;['vào','ra'].forEach((word,side)=>{
     const labels=Object.fromEntries(Object.entries(animations).filter(([id])=>!adjust||id===''||id==='fade').map(([id,x])=>[id,x[side]]))
     keep(choose(motionGrid,'Hiệu ứng '+word,shown[side].type,labels,(row,value)=>setSide(side,{type:value})(row)),'anim-'+side)
     const time=keep(numeric(motionGrid,'Thời gian '+word+' (giây)',shown[side].duration||.5,.1,3,.1,(row,n)=>setSide(side,{duration:n})(row)),'anim-time-'+side)
     time.disabled=!shown[side].type
    })
    if(!adjust){
     const now=motion.loop(l)
     keep(choose(motionGrid,'Lặp lại',now?.type||'',loops,(row,type)=>{if(type)row.animLoop={period:2,...row.animLoop,type};else delete row.animLoop}),'anim-loop')
     const time=keep(numeric(motionGrid,'Thời gian một vòng (giây)',now?.period||2,.4,10,.1,(row,n)=>{if(row.animLoop)row.animLoop.period=n}),'anim-loop-time')
     time.disabled=!now
    }
   }
   if(l.kind==='video'||l.kind==='audio'){
    section('Phát lại')
    const curved=!!along(l),pair=el(body,'div','','li-options')
    for(const [on,label] of [[false,'Tốc độ đều'],[true,'Đường cong']])button(pair,label,()=>{
     // A new curve starts flat at the speed of the layer, and without it the layer keeps its length and average speed.
     if(on!==curved)edit(row=>{if(on)retime(row,1,ctx.get().duration,Ramp.flat(row.speed||1));else delete row.ramp})
    }).setAttribute('aria-pressed',String(curved===on))
    if(curved){body.append(rampBox);rampEditor.draw()}
    else numeric(body,'Tốc độ (×)',l.speed||1,.25,4,.05,(row,n)=>retime(row,n,ctx.get().duration))
    toggle(body,'Đảo ngược',l.reverse,(row,on)=>row.reverse=on)
    panels.sound?.(ui,l)
   }
   if(l.kind==='image'||l.kind==='video'){
    if(l.sticker)panels.sticker?.(ui,l)
    panels.visual?.(ui,l)
   }
   if(l.kind==='adjust')panels.adjust?.(ui,l)
   host.scrollTop=scroll
  }
  new ResizeObserver(()=>tick()).observe(overlay)
  return {draw,tick}
 }
})()

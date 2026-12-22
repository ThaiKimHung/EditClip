'use strict';
(()=>{
 const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
 const names={video:'Video',image:'Ảnh',text:'Chữ',subtitle:'Phụ đề',audio:'Âm thanh'}
 const props=['x','y','scale','rotation','opacity']
 const defaults={x:.5,y:.5,scale:.4,rotation:0,opacity:1}
 const textLayer=l=>l.kind==='text'||l.kind==='subtitle'
 const local=(l,time)=>clamp(time-l.at,0,l.duration)
 const round=x=>Math.round(x*1000)/1000
 const sameKey=(k,t)=>Math.abs(k.t-t)<.001
 function pose(l,t){
  const keys=l.keys||[]
  const a=keys.findLast(k=>k.t<=t)||keys[0]||l
  const b=keys.find(k=>k.t>t)||a
  const fraction=a===b?0:(t-a.t)/(b.t-a.t)
  const result={}
  for(const prop of props){
   const initial=l[prop]??(prop==='scale'&&textLayer(l)?.07:defaults[prop])
   const start=a[prop]??initial
   result[prop]=start+((b[prop]??initial)-start)*fraction
  }
  return result
 }
 function putKey(l,t,values){
  const keys=l.keys??=[]
  const key=keys.find(k=>sameKey(k,t))
  if(key)Object.assign(key,values)
  else keys.push({...pose(l,t),...values,t})
  keys.sort((a,b)=>a.t-b.t)
 }
 function animated(l,t){
  const p=pose(l,t)
  if(l.transition==='fade')p.opacity*=clamp(Math.min(t,l.duration-t)/Math.min(.35,l.duration/2),0,1)
  if(l.transition==='slide')p.x-=clamp(1-t/Math.min(.35,l.duration),0,1)
  return p
 }
 function sourceTime(l,t){
  return (l.offset||0)+(l.reverse?l.duration-t:t)*(l.speed||1)
 }
 function retime(l,speed,end){
  const ratio=(l.speed||1)/speed
  const length=Math.min(l.duration*ratio,end-l.at)
  if(length<.04)return
  if(l.reverse)l.offset=(l.offset||0)+Math.max(0,l.duration*ratio-length)*speed
  const last=pose(l,length/ratio)
  const keys=(l.keys||[]).map(k=>({...k,t:k.t*ratio}))
  l.keys=keys.filter(k=>k.t<=length)
  if(l.keys.length<keys.length)putKey(l,length,last)
  l.speed=speed
  l.duration=length
 }
 if(typeof module!=='undefined'){
  module.exports={pose,animated,sourceTime,retime,putKey}
  return
 }
 const el=(parent,tag,label='',cls='')=>{
  const node=document.createElement(tag)
  node.className=cls
  if(label)node.textContent=label
  parent.append(node)
  return node
 }
 const effects={'':'Gốc',mono:'Đen trắng',warm:'Nắng ấm',bold:'Rực rỡ'}
 const transitions={'':'Không',fade:'Mờ dần',slide:'Trượt vào'}
 const filters={mono:'grayscale(1)',warm:'sepia(.3) saturate(1.1)',bold:'saturate(1.35) contrast(1.1)'}
 window.LayerInspector=(host,overlay,ctx)=>{
  host.classList.add('li-inspector')
  overlay.classList.add('li-overlay')
  const nodes=new Map()
  let previous,playing=false,draft,updateTime=()=>{}
  function sync(node,l,time,active){
   if(!active){
    if(!node.paused)node.pause()
    return
   }
   const speed=l.speed||1
   const target=clamp(sourceTime(l,time),0,Number.isFinite(node.duration)?Math.max(0,node.duration-.001):Infinity)
   const play=playing&&!l.reverse
   node.muted=!!(l.muted||l.reverse)
   node.volume=clamp(l.volume??1,0,1)
   if(node.playbackRate!==speed)node.playbackRate=speed
   if(!play&&!node.paused)node.pause()
   if(Math.abs(node.currentTime-target)>(play ? .12 : .004)&&!(playing&&node.seeking)){
    node.currentTime=target
   }
   if(play&&node.paused&&!node.ended)node.play().catch(()=>{})
  }
  function tick(run=playing){
   playing=!!run
   const {layers,time}=ctx.get()
   const height=overlay.clientHeight
   for(const original of layers){
    const l=draft?.uid===original.uid?draft:original
    const node=nodes.get(l.uid)
    if(!node)continue
    const t=time-l.at,active=!l.hidden&&t>=0&&t<l.duration
    if(l.kind==='video'||l.kind==='audio')sync(node,l,t,active)
    node.hidden=!active||l.kind==='audio'
    if(node.hidden)continue
    const p=animated(l,t),style=node.style
    style.left=p.x*100+'%'
    style.top=p.y*100+'%'
    style.transform='translate(-50%,-50%) rotate('+p.rotation+'deg)'
    style.opacity=p.opacity
    if(textLayer(l)){
     if(node.textContent!==l.text)node.textContent=l.text||''
     style.fontSize=height*p.scale+'px'
    }else{
     style.width=p.scale*100+'%'
     style.filter=(filters[l.fx]||'')+' brightness('+(1+(l.brightness||0))+') contrast('+(l.contrast??1)+') saturate('+(l.saturation??1)+')'
    }
   }
   updateTime(time)
  }
  function reconcile(layers){
   for(const [uid,node] of nodes){
    if(layers.some(l=>l.uid===uid&&node.dataset.source===(l.id||'')&&node.dataset.kind===l.kind))continue
    if(node.pause){node.pause();node.removeAttribute('src');node.load()}
    node.remove();nodes.delete(uid)
   }
   layers.forEach((l,index)=>{
    let node=nodes.get(l.uid)
    if(!node){
     const tag=textLayer(l)?'div':l.kind==='image'?'img':l.kind
     if(!['div','img','audio','video'].includes(tag))return
     node=el(overlay,tag,'','li-'+l.kind)
     node.hidden=true
     node.dataset.kind=l.kind
     node.dataset.source=l.id||''
     if(tag!=='div'){
      if(node.pause){
       node.preload='metadata'
       node.playsInline=true
       node.onloadedmetadata=()=>tick()
      }
      node.src='file/'+encodeURIComponent(l.id)
     }
     nodes.set(l.uid,node)
    }
    node.style.zIndex=index+1
   })
  }
  function draw(){
   const {layers,selected,assets}=ctx.get()
   draft=null
   updateTime=()=>{}
   reconcile(layers)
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
   const title=el(host,'div','','li-heading')
   el(title,'strong',names[l.kind])
   el(title,'small',round(l.duration)+' giây')
   if(l.locked)el(host,'p','Mở khóa lớp trên timeline để chỉnh sửa.')
   if(l.hidden)el(host,'p','Lớp này đang ẩn.')
   const body=el(host,'fieldset')
   body.disabled=!!l.locked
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
   if(textLayer(l)){
    const box=el(body,'label','Nội dung')
    const input=el(box,'textarea')
    input.rows=3;input.value=l.text||''
    input.oninput=()=>{draft={...l,text:input.value};tick()}
    input.onchange=()=>edit(row=>row.text=input.value)
   }
   if(l.kind!=='audio'){
    section('Biến đổi')
    const keyBar=el(body,'div','','li-options')
    const keys=l.keys||[]
    const back=button(keyBar,'‹',()=>ctx.seek(l.at+keys.findLast(k=>k.t<local(l,ctx.get().time)-.001).t))
    const toggle=button(keyBar,'',()=>{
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
    for(const [prop,label,min,max,mult] of [['x','X (%)',0,100,100],['y','Y (%)',0,100,100],['scale',textLayer(l)?'Cỡ chữ (%)':'Chiều rộng (%)',1,textLayer(l)?30:200,100],['rotation','Xoay (°)',-360,360,1],['opacity','Độ mờ (%)',0,100,100]]){
     const input=numeric(grid,label,0,min,max,.1,(row,value)=>{
      if(keys.length)putKey(row,local(l,ctx.get().time),{[prop]:value/mult})
      else row[prop]=value/mult
     })
     fields[prop]={input,mult}
    }
    const clock=el(grid,'small')
    updateTime=time=>{
     const t=local(l,time),p=pose(l,t)
     back.disabled=!keys.some(k=>k.t<t-.001)
     next.disabled=!keys.some(k=>k.t>t+.001)
     const label=keys.some(k=>sameKey(k,t))?'◆ Xóa keyframe':'◇ Thêm keyframe'
     if(toggle.textContent!==label)toggle.textContent=label
     const stamp=keys.length+' mốc · '+t.toFixed(2)+'s'
     if(clock.textContent!==stamp)clock.textContent=stamp
     for(const [prop,{input,mult}] of Object.entries(fields)){
      const value=round(p[prop]*mult)
      if(document.activeElement!==input&&input.valueAsNumber!==value)input.value=value
     }
    }
    updateTime(ctx.get().time)
    section('Chuyển cảnh')
    options('transition',transitions)
   }
   if(l.kind==='video'||l.kind==='audio'){
    section('Phát lại')
    numeric(body,'Tốc độ (×)',l.speed||1,.25,4,.05,(row,n)=>retime(row,n,ctx.get().duration))
    const reverse=el(body,'label','','li-check'),check=el(reverse,'input')
    check.type='checkbox';check.checked=!!l.reverse
    reverse.append(' Đảo ngược')
    check.onchange=()=>edit(row=>row.reverse=check.checked)
    numeric(body,'Âm lượng (%)',(l.volume??1)*100,0,100,1,(row,n)=>row.volume=n/100,true)
    if(l.reverse)el(body,'small','Dựng thử MP4 để nghe âm thanh đảo ngược.')
   }
   if(l.kind==='image'||l.kind==='video'){
    section('Màu sắc')
    options('fx',effects)
    numeric(body,'Độ sáng',l.brightness??0,-1,1,.01,(row,n)=>row.brightness=n,true)
    numeric(body,'Tương phản',l.contrast??1,0,2,.01,(row,n)=>row.contrast=n,true)
    numeric(body,'Bão hòa',l.saturation??1,0,2,.01,(row,n)=>row.saturation=n,true)
    if(l.lut)el(body,'p',assets.find(m=>m.id===l.lut)?.name||l.lut)
    const lutBar=el(body,'div','','li-options')
    button(lutBar,'Chọn LUT .cube',async()=>{
     try{
      const id=await ctx.importLut()
      if(id)edit(row=>row.lut=id)
     }catch(e){el(body,'p',e.message)}
    })
    if(l.lut)button(lutBar,'Gỡ LUT',()=>edit(row=>delete row.lut))
    el(body,'small','Màu xem nhanh là ước tính. Dựng thử MP4 để xem màu chính xác và LUT.')
   }
   host.scrollTop=scroll
  }
  new ResizeObserver(()=>tick()).observe(overlay)
  return {draw,tick}
 }
})()

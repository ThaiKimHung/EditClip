'use strict'
;(()=>{
 // Every change redraws the inspector, so remember which control had the focus.
 let refocus
 const searching=new Set(),messages=new Map()
 // Whether separating keeps the other part too. Not a setting of the project.
 let rest=false
 const beatText=beats=>{
  if(!beats?.length)return ''
  const gaps=beats.slice(1).map((t,i)=>t-beats[i]).sort((a,b)=>a-b)
  return beats.length+' nhịp'+(gaps.length?' · khoảng '+Math.round(60/gaps[gaps.length>>1])+' BPM':'')
 }
 ;(window.LayerPanels??={}).sound=(ui,l)=>{
  const {body,ctx,el,edit,section,button,numeric,choose,toggle}=ui
  const local=()=>Math.min(l.duration,Math.max(0,ctx.get().time-l.at))
  const keep=(node,key)=>{
   node.dataset.sound=key
   // The inspector keeps the focus after a change.
   if(node.tagName!=='BUTTON')return node
   const run=node.onclick,id=l.uid+key
   node.onclick=e=>{
    if(document.activeElement===node)refocus=id
    return run.call(node,e)
   }
   if(refocus===id){refocus=null;node.focus({preventScroll:true})}
   return node
  }
  const percent=(parent,key,label,value,min,max,apply)=>{
   const input=numeric(parent,label,value*100,min,max,1,(row,n)=>apply(row,n/100),true)
   // The value readout inside the label would otherwise take the name of the slider.
   input.setAttribute('aria-label',label)
   return keep(input,key)
  }
  section('Chỉnh tiếng')
  const volume=percent(body,'volume','Âm lượng (%)',Sound.envelope(l,local()),0,200,(row,n)=>{
   if(row.volKeys?.length)Sound.putPoint(row,local(),n)
   else row.volume=n
  })
  const bar=el(body,'div','','li-options')
  const seek=p=>{if(p)ctx.seek(l.at+p.t)}
  const inside=()=>Sound.points(l).filter(p=>p.t>=-.02&&p.t<=l.duration+.02)
  const back=button(bar,'‹',()=>seek(inside().findLast(p=>p.t<local()-.02)))
  const mark=keep(button(bar,'◇ Thêm điểm',()=>{
   const t=local()
   edit(row=>Sound.pointAt(row,t)?Sound.removePoint(row,t):Sound.putPoint(row,t,Sound.envelope(row,t)))
  }),'mark')
  const next=button(bar,'›',()=>seek(inside().find(p=>p.t>local()+.02)))
  for(const [node,label] of [[back,'Điểm âm lượng trước'],[next,'Điểm âm lượng sau']]){node.title=label;node.setAttribute('aria-label',label)}
  if(l.volKeys?.length){
   el(body,'small',inside().length+' điểm âm lượng. Kéo thanh Âm lượng để đặt mức tại đầu phát.')
   keep(button(el(body,'div','','li-options'),'Xóa mọi điểm âm lượng',()=>{
    const t=local()
    edit(row=>{row.volume=Sound.envelope(row,t);delete row.volKeys})
   }),'clear')
  }
  const grid=el(body,'div','','li-grid'),fades=Sound.fades(l)
  for(const [i,field,label] of [[0,'fadeIn','Mờ dần vào (giây)'],[1,'fadeOut','Nhỏ dần ra (giây)']]){
   keep(numeric(grid,label,fades[i],0,Math.max(0,Math.min(10,l.duration-fades[1-i])),.1,(row,n)=>{
    const now=Sound.fades(row)
    now[i]=Math.max(0,Math.min(n,row.duration-now[1-i]))
    ;[row.fadeIn,row.fadeOut]=now
   }),field)
  }
  percent(body,'pan','Cân bằng trái – phải',Sound.value(l.pan,-1,1,0),-100,100,(row,n)=>row.pan=n)
  const voices=choose(body,'Đổi giọng',l.voice||'',Sound.voices,(row,v)=>row.voice=v)
  voices.className='sound-voice'
  keep(voices,'voice')
  percent(body,'denoise','Khử tiếng ồn (%)',Sound.value(l.denoise,0,1,0),0,100,(row,n)=>row.denoise=n)
  keep(toggle(body,'Làm rõ giọng nói',l.enhance,(row,on)=>row.enhance=on),'enhance')
  keep(toggle(body,'Giữ cao độ giọng khi đổi tốc độ',l.keepPitch!==false,(row,on)=>row.keepPitch=on),'pitch')
  keep(toggle(body,'Chuẩn hóa độ to',l.level===true,(row,on)=>{if(on)row.level=true;else delete row.level}),'level')
  if(ctx.get().assets.find(m=>m.id===l.id)?.a!==false){
   const split=el(body,'div','','li-options')
   for(const [part,label] of [['voice','Giữ giọng nói'],['bed','Giữ nhạc nền']])keep(button(split,label,()=>ctx.stems(l.uid,part,rest)),'stems-'+part)
   const box=el(body,'label','','li-check'),other=el(box,'input')
   other.type='checkbox';other.checked=rest
   box.append(' Giữ phần còn lại thành lớp riêng')
   other.onchange=()=>rest=other.checked
  }
  if(l.kind==='audio'){
   percent(body,'duck','Tự nhỏ khi video gốc có tiếng nói (%)',Sound.value(l.duck,0,1,0),0,100,(row,n)=>row.duck=n)
   keep(toggle(body,'Giảm nhạc nền khi lớp này phát',l.lowersMusic===true,(row,on)=>row.lowersMusic=on),'lowers')
   const actions=el(body,'div','','li-options')
   const find=keep(button(actions,'Tìm nhịp',async()=>{
    const {uid,id}=l
    searching.add(uid);messages.delete(uid)
    find.disabled=true;note.textContent='Đang tìm nhịp…'
    try{
     const beats=await Beats.analyze('file/'+encodeURIComponent(l.id))
     searching.delete(uid)
     // The media may have been replaced meanwhile.
     if(beats.length)edit(row=>{if(row.id===id)row.beats=beats})
     else messages.set(uid,'Không thấy nhịp rõ ràng trong âm thanh này.')
    }catch{messages.set(uid,'Không đọc được âm thanh của tệp này.')}
    searching.delete(uid)
    if(ctx.get().selected===uid)ui.draw()
   }),'beats')
   find.disabled=searching.has(l.uid)
   if(l.beats?.length)keep(button(actions,'Xóa nhịp',()=>edit(row=>delete row.beats)),'unbeat')
   const note=el(body,'small',searching.has(l.uid)?'Đang tìm nhịp…':messages.get(l.uid)||beatText(l.beats))
   note.setAttribute('role','status')
  }
  el(body,'p','Đổi giọng, khử ồn, làm rõ, chuẩn hóa độ to, trái – phải, cao độ và tự nhỏ tiếng chỉ nghe được trong bản dựng.')
  if((l.volume??1)>1||l.volKeys?.some(k=>k.v>1))el(body,'small','Mức trên 100% chỉ nghe được trong bản dựng.')
  if(l.reverse)el(body,'small','Dựng thử MP4 để nghe âm thanh đảo ngược.')
  // The playhead moves without a redraw.
  let shown,dragging=false
  volume.addEventListener('input',()=>dragging=true)
  volume.addEventListener('change',()=>dragging=false)
  ;(function follow(){
   if(!mark.isConnected)return
   const t=local()
   if(t!==shown){
    shown=t
    const all=inside(),label=Sound.pointAt(l,t)?'◆ Xóa điểm':'◇ Thêm điểm'
    if(mark.textContent!==label)mark.textContent=label
    back.disabled=!all.some(p=>p.t<t-.02)
    next.disabled=!all.some(p=>p.t>t+.02)
    if(!dragging){
     volume.value=Math.round(Sound.envelope(l,t)*100)
     volume.parentElement.querySelector('output').value=volume.value
    }
   }
   requestAnimationFrame(follow)
  })()
 }
})()

'use strict'
// "Bản xem nhẹ": the preview plays a small copy of large videos. Exports and analyses read the originals.
;(()=>{
 // Transparent videos get no copy, it would lose the transparency.
 const large=m=>!!m.video&&!m.image&&!m.alpha&&(Math.max(m.w,m.h)>1920||m.codec==='hevc')
 if(typeof module!=='undefined'){module.exports={large};return}
 const store='lumacut.proxy',listeners=[]
 let on=false,ready=new Set(),note='',timer,polling=false
 try{on=localStorage.getItem(store)==='1'}catch{}
 const src=id=>'file/'+encodeURIComponent(id)+(on&&ready.has(id)?'?proxy=1':'')
 function paint(){
  for(const b of document.querySelectorAll('.light-copy')){
   b.setAttribute('aria-pressed',String(on))
   b.textContent='Bản xem nhẹ'+(on?note:'')
   b.title='Xem trước video lớn hơn Full HD bằng bản nhẹ 960 px. Xuất video vẫn dùng bản gốc.'
  }
 }
 const notify=()=>{paint();listeners.forEach(fn=>fn())}
 // Asks the service which copies are there; each question also starts the next missing one.
 async function poll(){
  clearTimeout(timer)
  if(polling||!on)return
  polling=true
  if(!document.hidden)try{
   const ids=d.assets.filter(large).map(m=>m.id)
   const r=ids.length?await api('proxy',{ids}):{ready:[],failed:[]}
   const changed=r.ready.length!==ready.size||r.ready.some(id=>!ready.has(id))
   const left=ids.length-r.ready.length-r.failed.length
   note=left?(r.making?' · đang tạo ':' · chờ tạo ')+(ids.length-left+1)+'/'+ids.length:r.failed.length?' · lỗi '+r.failed.length:''
   ready=new Set(r.ready)
   if(changed)notify();else paint()
  }catch{}
  polling=false
  if(on)timer=setTimeout(poll,3000)
 }
 // The original at time t, for a picture that has to have its full quality.
 function original(id,t){
  return new Promise((ok,no)=>{
   const video=document.createElement('video')
   video.muted=true;video.preload='auto'
   video.onerror=()=>no(Error('Không đọc được video gốc.'))
   video.onloadeddata=()=>{
    if(Math.abs(video.currentTime-t)<.001)return ok(video)
    video.onseeked=()=>ok(video)
    video.currentTime=t
   }
   video.src='file/'+encodeURIComponent(id)
  })
 }
 document.addEventListener('click',e=>{
  if(!e.target.closest('.light-copy'))return
  on=!on;note=''
  try{localStorage.setItem(store,on?'1':'0')}catch{}
  notify();poll()
 })
 document.addEventListener('DOMContentLoaded',()=>{paint();poll()})
 window.LightCopy={src,original,listen:fn=>listeners.push(fn)}
})()

'use strict'
// "Bám theo vật thể" in the layer panel, for everything that has a place on the picture.
;(()=>{
 let open=false,size=false,turn=false,shown=null
 window.LayerPanels??={}
 window.LayerPanels.follow=({body,ctx,el,button},l)=>{
  const following=!!l.follow&&!!l.keys?.length
  if(shown!==l.uid){shown=l.uid;if(following){size=/size/.test(l.follow);turn=/turn/.test(l.follow)}}
  const box=el(body,'details','','li-group')
  box.open=open||following
  el(box,'summary','Bám theo vật thể')
  box.ontoggle=()=>open=box.open
  const inside=el(box,'div')
  const choice=(label,key,value,set)=>{
   const check=el(inside,'label','','li-check'),input=el(check,'input')
   input.type='checkbox';input.checked=value;input.dataset.key=key
   check.append(' '+label)
   input.onchange=()=>set(input.checked)
  }
  choice('Đổi cỡ theo vật thể','follow-size',size,v=>size=v)
  choice('Xoay theo vật thể','follow-turn',turn,v=>turn=v)
  const bar=el(inside,'div','','li-options')
  button(bar,following?'Bám lại':'Chọn vật thể…',()=>ctx.follow(l.uid,size,turn)).dataset.key='follow'
  if(following)button(bar,'Bỏ bám',()=>ctx.unfollow(l.uid)).dataset.key='unfollow'
  el(inside,'small','Lớp di chuyển theo một vật trong video gốc, giữ khoảng cách như tại đầu phát. Khi xoay theo, lớp quay quanh vật như được dán lên nó. Vị trí được ghi thành keyframe. Nếu sau đó bạn dời lớp sang lúc khác, cắt hoặc đổi tốc độ video gốc, hãy bám lại.')
 }
})()

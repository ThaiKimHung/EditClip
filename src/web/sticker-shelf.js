'use strict'
// The shelf to choose a sticker from, its picture as a PNG file or, moving, as an animated WebP, and its colour in the
// layer panel.
;(()=>{
 const node=(parent,tag,text='',cls='')=>{
  const made=document.createElement(tag)
  made.textContent=text;made.className=cls
  if(tag==='button')made.type='button'
  parent.append(made)
  return made
 }
 const source=(id,color,long,phase)=>'data:image/svg+xml,'+encodeURIComponent(Stickers.svg(id,color,long,phase).svg)
 // The drawing as a picture file of the given type.
 async function render(canvas,id,color,long,type,phase){
  const {w,h}=Stickers.svg(id,color,long),image=new Image()
  image.src=source(id,color,long,phase)
  await image.decode()
  canvas.width=w;canvas.height=h
  canvas.getContext('2d').drawImage(image,0,0,w,h)
  // Quality 1 is lossless for WebP.
  const blob=await new Promise(ok=>canvas.toBlob(ok,type,1))
  // A browser that cannot write the type gives a PNG instead.
  if(blob?.type!==type)throw Error('Không vẽ được nhãn dán.')
  return blob
 }
 async function file(id,color){
  const s=Stickers.get(id),canvas=document.createElement('canvas')
  if(!s.period)return new File([await render(canvas,id,color,1000,'image/png')],'nhan-dan.png')
  const n=Math.round(s.period*Stickers.FPS),frames=[]
  for(let i=0;i<n;i++)frames.push({file:new Uint8Array(await (await render(canvas,id,color,600,'image/webp',i/n)).arrayBuffer()),ms:1000/Stickers.FPS})
  return new File([Stickers.animation(canvas.width,canvas.height,frames)],'nhan-dan.webp')
 }
 // Words are found without their marks: "mui ten" finds "Mũi tên".
 const plain=s=>s.normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/gi,'d').toLowerCase().trim()
 // box is an empty dialog. choose(id,color) is called after it has closed.
 function shelf(box,choose){
  let own=''
  const head=node(box,'div','','sk-head')
  node(head,'h3','Nhãn dán và hình khối')
  const find=node(node(head,'label','Tìm'),'input')
  find.type='search';find.placeholder='mũi tên, khung, đăng ký…'
  const tint=node(node(head,'label','Màu'),'input')
  tint.type='color';tint.value='#ff3b30'
  const reset=node(head,'button','Màu gốc')
  node(head,'button','Đóng').onclick=()=>box.close()
  const list=node(box,'div','','sk-list'),cards=[]
  for(const [title,items] of Object.entries(Stickers.groups)){
   const part=node(list,'section')
   node(part,'h4',title)
   const grid=node(part,'div','','sk-grid')
   for(const [id,s] of Object.entries(items)){
    const card=node(grid,'button','','sk-card'),image=node(card,'img')
    image.alt='';card.dataset.sticker=id
    node(card,'span',s.name)
    card.onclick=()=>{box.close();choose(id,own||s.color)}
    cards.push({id,part,card,image,words:plain(s.name+' '+title)})
   }
  }
  const none=node(list,'p');none.setAttribute('role','status')
  const paint=()=>{reset.disabled=!own;for(const c of cards)c.image.src=source(c.id,own,160)}
  // Moving stickers move while the shelf is open, unless the system asks for less motion.
  const calm=matchMedia('(prefers-reduced-motion: reduce)'),movers=cards.filter(c=>Stickers.get(c.id).period)
  let timer
  const tick=()=>{
   if(!box.open){clearInterval(timer);timer=0;return}
   if(calm.matches)return
   const now=performance.now()/1000
   for(const c of movers)if(!c.card.hidden){const {period}=Stickers.get(c.id);c.image.src=source(c.id,own,160,now%period/period)}
  }
  const search=()=>{
   const words=plain(find.value).split(/\s+/)
   for(const c of cards)c.card.hidden=!words.every(w=>c.words.includes(w))
   for(const part of new Set(cards.map(c=>c.part)))part.hidden=!part.querySelector('.sk-card:not([hidden])')
   none.textContent=cards.some(c=>!c.card.hidden)?'':'Không có nhãn dán nào khớp.'
  }
  find.oninput=search
  tint.oninput=()=>{own=tint.value;paint()}
  reset.onclick=()=>{own='';paint();tint.focus()}
  return {open(){find.value='';search();paint();box.showModal();timer||=setInterval(tick,1000/Stickers.FPS)}}
 }
 const panels=window.LayerPanels??={}
 panels.sticker=({body,ctx,el},l)=>{
  const s=Stickers.clean(l.sticker)
  if(!s)return
  const input=el(el(body,'label','Màu nhãn dán'),'input')
  input.type='color';input.value=s.color;input.dataset.key='sticker-color'
  input.onchange=()=>ctx.recolour(l.uid,input.value)
 }
 window.StickerShelf={shelf,file}
})()

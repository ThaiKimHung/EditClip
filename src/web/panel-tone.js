'use strict'
// "Chỉnh màu chuyên sâu": HSL bands with an eyedropper, curves and colour wheels. Layers, adjustment layers and main
// clips use the same component.
// io: value() gives the stored settings, live(tone) shows them while something is dragged, commit(tone) saves them as one
// step, frame() is the preview that the eyedropper reads. tone is null when nothing changes.
;(()=>{
 // Kept while the page is open, across redraws, layers and clips.
 let open=false,tab='hsl',band='red',channel='m'
 const tabs={hsl:'HSL',curves:'Đường cong',wheels:'Vòng màu'}
 const bandNames={red:['Đỏ','#e5484d'],orange:['Cam','#f5872b'],yellow:['Vàng','#e8c530'],green:['Xanh lá','#3fb950'],aqua:['Xanh ngọc','#27c2c2'],blue:['Xanh dương','#3b82f6'],purple:['Tím','#8b5cf6'],magenta:['Hồng','#e255b5']}
 const channelNames={m:['Chung','#e6e9f2'],r:['Đỏ','#ff6b6b'],g:['Lục','#5fd47a'],b:['Lam','#6ea8ff']}
 const wheelNames={shadows:'Vùng tối',midtones:'Trung tính',highlights:'Vùng sáng',offset:'Toàn bộ'}
 const straight=[[0,0],[1,1]]
 const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
 const round=x=>Math.round(x*1000)/1000
 const el=(parent,tag,cls='',text='')=>{
  const node=document.createElement(tag)
  if(cls)node.className=cls
  if(text)node.textContent=text
  parent.append(node)
  return node
 }
 const button=(parent,cls,text,key,click)=>{
  const b=el(parent,'button',cls,text)
  b.type='button';b.dataset.key=key
  if(click)b.onclick=click
  return b
 }
 // Follows a press until it is released. A press that does not move changes nothing, so that double clicks work; `now`
 // says that the press itself already changed something.
 function drag(e,move,end,now){
  if(e.button)return
  e.preventDefault()
  e.currentTarget.focus({preventScroll:true})
  const {clientX,clientY}=e
  let moved=false
  const on=e=>{
   if(!moved&&Math.hypot(e.clientX-clientX,e.clientY-clientY)<3)return
   moved=true;move(e)
  }
  const up=()=>{
   for(const [type,fn] of listeners)window.removeEventListener(type,fn)
   if(moved||now)end()
  }
  const listeners=[['pointermove',on],['pointerup',up],['pointercancel',up]]
  for(const [type,fn] of listeners)window.addEventListener(type,fn)
 }
 // The topmost picture of the preview under a point, drawn around that pixel into `loupe`: its colour, or null.
 function pixel(root,loupe,x,y){
  const area=root.getBoundingClientRect()
  if(x<area.left||x>=area.right||y<area.top||y>=area.bottom)return null
  const pictures=[...root.querySelectorAll('video,img,canvas:not(.backdrop)')].filter(n=>!n.hidden&&n.offsetWidth&&getComputedStyle(n).opacity!=='0')
  // Layers above have a higher z-index; of equal ones the later element is on top.
  pictures.reverse().sort((a,b)=>(+b.style.zIndex||0)-(+a.style.zIndex||0))
  const context=loupe.getContext('2d',{willReadFrequently:true})
  context.imageSmoothingEnabled=false
  for(const node of pictures){
   // The place on the element before its turn, flip and zoom.
   const box=node.getBoundingClientRect(),transform=getComputedStyle(node).transform,m=new DOMMatrix(transform==='none'?undefined:transform)
   const dx=x-box.left-box.width/2,dy=y-box.top-box.height/2,det=m.a*m.d-m.b*m.c
   const u=(m.d*dx-m.c*dy)/det+node.offsetWidth/2,v=(m.a*dy-m.b*dx)/det+node.offsetHeight/2
   if(!(u>=0&&v>=0&&u<node.offsetWidth&&v<node.offsetHeight))continue
   const w=node.videoWidth||node.naturalWidth||node.width,h=node.videoHeight||node.naturalHeight||node.height
   if(!w||!h)continue
   context.clearRect(0,0,loupe.width,loupe.height)
   context.drawImage(node,Math.floor(u/node.offsetWidth*w)-4,Math.floor(v/node.offsetHeight*h)-4,9,9,0,0,loupe.width,loupe.height)
   const middle=loupe.width/2,[r,g,b,a]=context.getImageData(middle,middle,1,1).data
   if(a>127)return [r,g,b]
  }
  return null
 }
 function eyedropper(root,done){
  // Inside an open dialog, or it would be behind it.
  const cover=el(root.closest('dialog')||document.body,'div','tone-pick'),lens=el(cover,'div','tone-loupe')
  const loupe=el(lens,'canvas'),name=el(lens,'span')
  loupe.width=loupe.height=90
  lens.hidden=true
  const read=e=>pixel(root,loupe,e.clientX,e.clientY)
  const close=colour=>{
   window.removeEventListener('keydown',escape,true)
   cover.remove()
   done(colour)
  }
  const escape=e=>{
   if(e.key!=='Escape')return
   e.preventDefault();e.stopPropagation()
   close(null)
  }
  window.addEventListener('keydown',escape,true)
  cover.onpointermove=e=>{
   const colour=read(e)
   lens.hidden=!colour
   if(!colour)return
   lens.style.left=Math.min(e.clientX+16,innerWidth-110)+'px';lens.style.top=Math.min(e.clientY+16,innerHeight-130)+'px'
   loupe.style.borderColor='rgb('+colour+')'
   name.textContent=bandNames[Tone.band(...colour)]?.[0]||'Xám'
  }
  cover.onclick=e=>close(read(e))
 }

 window.ToneEditor=(parent,io)=>{
  const host=el(parent,'div')
  let message=''
  const current=()=>Tone.clean(io.value())||{}
  const next=(part,key,value)=>{
   const tone=current()
   return Tone.clean({...tone,[part]:{...tone[part],[key]:value}})
  }
  const apply=tone=>{io.commit(tone);draw()}
  const reset=(body,part,label)=>button(body,'tone-wide','Đặt lại','tone-reset',()=>{
   const tone=current()
   delete tone[part]
   apply(Tone.clean(tone))
  }).setAttribute('aria-label','Đặt lại '+label)
  // One slider from -100 to 100 %. Returns a setter for its readout.
  function slider(body,key,label,value,change){
   const box=el(body,'label','',label),read=el(box,'output'),input=el(box,'input')
   Object.assign(input,{type:'range',min:-100,max:100,step:1,value:Math.round(value*100)})
   input.dataset.key=key;input.setAttribute('aria-label',label)
   read.value=input.value
   input.oninput=()=>{read.value=input.value;change(input.value/100,io.live)}
   input.onchange=()=>change(input.value/100,io.commit)
   return {input,set(v){input.value=Math.round(v*100);read.value=input.value}}
  }
  function hsl(body){
   const chips=el(body,'div','tone-chips')
   for(const [id,[name,colour]] of Object.entries(bandNames)){
    const chip=button(chips,current().hsl?.[id]?'tone-changed':'','','tone-band-'+id,()=>{band=id;message='';draw()})
    chip.style.background=colour;chip.title=name
    chip.setAttribute('aria-label',name);chip.setAttribute('aria-pressed',String(band===id))
   }
   el(body,'small','',message||'Dải màu: '+bandNames[band][0])
   for(const [i,label] of ['Sắc độ','Bão hòa','Độ sáng'].entries())
    slider(body,'tone-hsl-'+i,label,current().hsl?.[band]?.[i]||0,(v,send)=>{
     const row=[...current().hsl?.[band]||[0,0,0]]
     row[i]=v
     send(next('hsl',band,row))
    })
   button(body,'tone-wide','Chấm màu','tone-pick',()=>eyedropper(io.frame(),colour=>{
    if(colour){
     const found=Tone.band(...colour)
     if(found)band=found
     message=found?'':'Chỗ này gần như xám nên không thuộc dải màu nào.'
    }
    draw()
    host.querySelector('[data-key="tone-pick"]')?.focus({preventScroll:true})
   })).title='Bấm vào hình xem trước để chọn dải màu. Esc để hủy.'
   reset(body,'hsl','HSL')
  }
  function curves(body){
   const bar=el(body,'div','tone-tabs')
   for(const [id,[name]] of Object.entries(channelNames))
    button(bar,'',name,'tone-channel-'+id,()=>{channel=id;draw()}).setAttribute('aria-pressed',String(channel===id))
   const graph=el(body,'div','tone-graph')
   graph.innerHTML='<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="tone-grid" d="M25 0V100M50 0V100M75 0V100M0 25H100M0 50H100M0 75H100M0 100L100 0"/><path class="tone-line"/></svg>'
   const line=graph.querySelector('.tone-line')
   line.style.stroke=channelNames[channel][1]
   let list=(current().curves?.[channel]||straight).map(p=>[...p]),dots=[]
   const place=()=>{
    const f=Tone.curve(list)
    line.setAttribute('d','M'+Array.from({length:65},(_,i)=>(i/64*100).toFixed(2)+' '+(100-f(i/64)*100).toFixed(2)).join('L'))
    dots.forEach((dot,i)=>{
     const [x,y]=list[i]
     dot.style.left=x*100+'%';dot.style.top=(1-y)*100+'%'
     dot.setAttribute('aria-label','Điểm '+(i+1)+': vào '+Math.round(x*100)+'%, ra '+Math.round(y*100)+'%')
    })
   }
   const value=()=>next('curves',channel,list)
   // x stays strictly between the neighbours.
   const move=(i,x,y)=>{list[i]=[round(clamp(x,i?list[i-1][0]+.01:0,i<list.length-1?list[i+1][0]-.01:1)),round(clamp(y,0,1))];place()}
   const at=e=>{const box=graph.getBoundingClientRect();return [(e.clientX-box.left)/box.width,1-(e.clientY-box.top)/box.height]}
   const follow=(e,i,now)=>{
    drag(e,e=>{move(i,...at(e));io.live(value())},()=>apply(value()),now)
    // A new point was pressed through the graph.
    dots[i].focus({preventScroll:true})
   }
   const remove=i=>{
    if(list.length<=2)return
    list.splice(i,1)
    apply(value())
    host.querySelector('[data-key="tone-point-'+Math.max(0,i-1)+'"]')?.focus({preventScroll:true})
   }
   const point=i=>{
    const dot=button(graph,'tone-point','','tone-point-'+i)
    dot.onpointerdown=e=>{e.stopPropagation();follow(e,i)}
    dot.ondblclick=()=>remove(i)
    dot.onkeydown=e=>{
     const step=e.shiftKey?.05:.01,way={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,step],ArrowDown:[0,-step]}[e.key]
     if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();remove(i)}
     else if(way){
      e.preventDefault()
      const before=String(list[i])
      move(i,list[i][0]+way[0],list[i][1]+way[1])
      if(String(list[i])===before)return
      apply(value())
      host.querySelector('[data-key="tone-point-'+i+'"]')?.focus({preventScroll:true})
     }
    }
    return dot
   }
   dots=list.map((p,i)=>point(i))
   // A press beside the points makes a new one and drags it.
   graph.onpointerdown=e=>{
    const [x,y]=at(e)
    // A locked layer: the graph is no control of the form, so it is not disabled with it.
    if(e.button||graph.closest('fieldset:disabled')||list.length>=10||list.some(p=>Math.abs(p[0]-x)<.02))return
    let i=list.findIndex(p=>p[0]>x)
    if(i<0)i=list.length
    list.splice(i,0,[x,y]);move(i,x,y)
    for(const dot of dots)dot.remove()
    dots=list.map((p,i)=>point(i))
    place()
    io.live(value())
    follow(e,i,true)
   }
   place()
   el(body,'small','','Bấm để thêm điểm, kéo để chỉnh, bấm đúp hoặc phím Delete để xóa. Phím mũi tên dịch điểm đang chọn.')
   reset(body,'curves','đường cong')
  }
  function wheels(body){
   const grid=el(body,'div','tone-wheels')
   for(const [id,name] of Object.entries(wheelNames)){
    const box=el(grid,'div')
    el(box,'span','',name)
    let [r,g,b,level]=current().wheels?.[id]||[0,0,0,0]
    const disc=button(box,'tone-disc','','tone-disc-'+id),dot=el(disc,'i')
    disc.setAttribute('aria-label','Vòng màu '+name.toLowerCase()+'. Phím mũi tên đổi màu, Delete đặt lại.')
    disc.title='Kéo để chọn màu, bấm đúp để đặt lại'
    // The place of the dot and the three colour values are two ways to write the same thing.
    let x=(2*r-g-b)/3,y=(g-b)/Math.sqrt(3)
    const place=()=>{dot.style.left=50+50*x+'%';dot.style.top=50-50*y+'%'}
    const value=()=>next('wheels',id,[r,g,b,level])
    const move=(px,py)=>{
     const far=Math.max(1,Math.hypot(px,py)),angle=Math.atan2(py,px),length=Math.min(1,Math.hypot(px,py))
     x=px/far;y=py/far
     ;[r,g,b]=[0,1,2].map(c=>round(length*Math.cos(angle-c*2*Math.PI/3)))
     place()
    }
    const rest=()=>{apply(next('wheels',id,[0,0,0,0]));host.querySelector('[data-key="tone-disc-'+id+'"]')?.focus({preventScroll:true})}
    disc.onpointerdown=e=>drag(e,e=>{
     const at=disc.getBoundingClientRect()
     move((e.clientX-at.left)/at.width*2-1,1-(e.clientY-at.top)/at.height*2)
     io.live(value())
    },()=>apply(value()))
    disc.ondblclick=rest
    disc.onkeydown=e=>{
     const step=e.shiftKey?.2:.05,way={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,step],ArrowDown:[0,-step]}[e.key]
     if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();rest()}
     else if(way){
      e.preventDefault()
      move(x+way[0],y+way[1])
      apply(value())
      host.querySelector('[data-key="tone-disc-'+id+'"]')?.focus({preventScroll:true})
     }
    }
    place()
    const bar=slider(box,'tone-level-'+id,'Mức sáng',level,(v,send)=>{level=v;send(value())})
    bar.input.setAttribute('aria-label','Mức sáng '+name.toLowerCase())
    bar.input.ondblclick=rest
   }
   reset(body,'wheels','vòng màu')
  }
  function draw(){
   const focused=host.contains(document.activeElement)&&document.activeElement.dataset.key
   host.replaceChildren()
   const box=el(host,'details','tone-box')
   box.open=open
   el(box,'summary','','Chỉnh màu chuyên sâu').dataset.key='tone-title'
   box.ontoggle=()=>open=box.open
   const bar=el(box,'div','tone-tabs')
   bar.setAttribute('role','group');bar.setAttribute('aria-label','Công cụ màu')
   for(const [id,name] of Object.entries(tabs))
    button(bar,'',name,'tone-tab-'+id,()=>{tab=id;message='';draw()}).setAttribute('aria-pressed',String(tab===id))
   const body=el(box,'div')
   ;({hsl,curves,wheels})[tab](body)
   if(focused)host.querySelector('[data-key="'+focused+'"]')?.focus({preventScroll:true})
  }
  draw()
  return {draw}
 }
})()

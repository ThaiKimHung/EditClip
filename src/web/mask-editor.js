'use strict'
// The window where the mask of a layer is painted with a brush or drawn point by point, over the frame that the layer
// shows now. What the mask takes away is darkened.
window.MaskEditor=(()=>{
 let box
 const node=(parent,tag,text='',cls='')=>{
  const made=document.createElement(tag)
  made.textContent=text;made.className=cls
  if(tag==='button')made.type='button'
  parent.append(made)
  return made
 }
 // The part of the picture that the layer uses, flipped as it is shown.
 function frame(source,s,ratio){
  const nw=source?.videoWidth||source?.naturalWidth,nh=source?.videoHeight||source?.naturalHeight,ready=nw&&nh&&(source.readyState??2)>1
  const wide=1-s.crop.l-s.crop.r,tall=1-s.crop.t-s.crop.b,shape=(ready?nw/nh:ratio)*wide/tall
  const canvas=document.createElement('canvas'),W=canvas.width=Math.round(Math.min(960,540*shape)),H=canvas.height=Math.max(2,Math.round(W/shape)),x=canvas.getContext('2d')
  x.fillStyle='#667085';x.fillRect(0,0,W,H)
  if(ready){
   x.translate(s.flipX?W:0,s.flipY?H:0);x.scale(s.flipX?-1:1,s.flipY?-1:1)
   x.drawImage(source,s.crop.l*nw,s.crop.t*nh,wide*nw,tall*nh,0,0,W,H)
  }
  return canvas
 }
 // done gets the new mask, or null when nothing is left of it.
 function open({mask,source,s,ratio,done}){
  box?.remove()
  box=node(document.getElementById('layersWindow'),'dialog','','mk-window')
  const pen=mask.type==='pen',picture=frame(source,s,ratio),W=picture.width,H=picture.height
  // Its place becomes part of the points, so that what is drawn stays under the pointer.
  const settled=list=>list.map(([x,y])=>[x+mask.x-.5,y+mask.y-.5])
  let now={...structuredClone(mask),x:.5,y:.5,...(pen?{path:settled(mask.path)}:{strokes:mask.strokes.map(t=>({...t,points:settled(t.points)}))})}
  const past=[],keep=()=>{past.push(structuredClone(now));if(past.length>100)past.shift()}
  const title=node(box,'h3',pen?'Vẽ mặt nạ bằng bút':'Tô mặt nạ bằng cọ')
  title.id='maskTitle';box.setAttribute('aria-labelledby','maskTitle')
  node(box,'p',pen?'Bấm vào hình để thêm điểm, kéo điểm để sửa. Chọn điểm rồi dùng phím mũi tên để dịch, Delete để xóa.':'Kéo trên hình để tô phần của mặt nạ. Phần tối là phần bị ẩn.')
  const bar=node(box,'div','','mk-bar'),area=node(box,'div','','mk-area'),view=node(area,'canvas')
  view.width=W;view.height=H
  area.style.aspectRatio=W+'/'+H;area.style.width='min(100%,'+W+'px,calc(62dvh*'+(W/H).toFixed(4)+'))'
  const veil=document.createElement('canvas')
  veil.width=W;veil.height=H
  let size=.15,erase=false,stroke=null
  function draw(){
   const x=veil.getContext('2d'),y=view.getContext('2d'),shown=Drawn.clean(now)
   x.globalCompositeOperation='source-over';x.clearRect(0,0,W,H)
   if(shown)Drawn.paint(x,shown,W,H)
   x.globalCompositeOperation=now.invert?'source-in':'source-out'
   x.fillStyle='#000';x.fillRect(0,0,W,H)
   y.globalAlpha=1;y.drawImage(picture,0,0);y.globalAlpha=.65;y.drawImage(veil,0,0)
   undo.disabled=!past.length
  }
  const place=e=>{const r=view.getBoundingClientRect();return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height]}
  const far=(a,b)=>Math.hypot((a[0]-b[0])*W,(a[1]-b[1])*H)/H
  let dots
  function handles(focus){
   dots?.remove()
   dots=node(area,'div','','mk-dots')
   now.path.forEach((p,i)=>{
    const dot=node(dots,'button')
    dot.setAttribute('aria-label','Điểm '+(i+1))
    const put=()=>{dot.style.left=p[0]*100+'%';dot.style.top=p[1]*100+'%'}
    const move=(x,y)=>{p[0]=Math.min(1.2,Math.max(-.2,x));p[1]=Math.min(1.2,Math.max(-.2,y));put();draw()}
    put()
    dot.onpointerdown=e=>{
     if(e.button)return
     dot.setPointerCapture(e.pointerId)
     let moved=false
     dot.onpointermove=m=>{if(!moved){moved=true;keep()}move(...place(m))}
     dot.onlostpointercapture=()=>dot.onpointermove=null
    }
    dot.onkeydown=e=>{
     const step={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
     if(step){e.preventDefault();if(!e.repeat)keep();move(p[0]+step[0]*(e.shiftKey?.05:.005),p[1]+step[1]*(e.shiftKey?.05:.005))}
     if((e.key==='Delete'||e.key==='Backspace')&&now.path.length>3){e.preventDefault();keep();now.path.splice(i,1);handles(Math.min(i,now.path.length-1));draw()}
    }
    if(i===focus)dot.focus()
   })
  }
  const control=(text,run)=>{const b=node(bar,'button',text);b.onclick=run;return b}
  if(pen){
   const smooth=node(bar,'label'),check=node(smooth,'input')
   check.type='checkbox';check.checked=now.smooth;smooth.append(' Đường cong')
   check.onchange=()=>{keep();now.smooth=check.checked;draw()}
   view.onpointerdown=e=>{
    if(e.button||now.path.length>=200)return
    e.preventDefault();keep()
    // The new point goes into the side that it makes the least longer.
    const p=place(e),longer=now.path.map((a,i)=>{const b=now.path[(i+1)%now.path.length];return far(a,p)+far(p,b)-far(a,b)}),at=longer.indexOf(Math.min(...longer))+1
    now.path.splice(at,0,p);handles(at);draw()
   }
  }else{
   const wide=node(node(bar,'label','Cỡ cọ '),'input')
   wide.type='range';wide.min=1;wide.max=60;wide.value=size*100
   wide.oninput=()=>size=wide.value/100
   const rubber=control('Tẩy',()=>{erase=!erase;rubber.setAttribute('aria-pressed',erase)})
   rubber.setAttribute('aria-pressed','false')
   control('Xóa hết',()=>{keep();now.strokes=[];draw()})
   const count=()=>now.strokes.reduce((n,t)=>n+t.points.length,0)
   view.onpointerdown=e=>{
    if(e.button)return
    if(count()>=Drawn.MOST||now.strokes.length>=500)return note.textContent='Mặt nạ đã có quá nhiều nét. Hãy hoàn tác hoặc xóa bớt.'
    e.preventDefault();view.setPointerCapture(e.pointerId);keep()
    stroke={w:size,...(erase&&{erase:true}),points:[place(e)]}
    now.strokes.push(stroke);draw()
   }
   view.onpointermove=e=>{
    if(!stroke)return
    const p=place(e)
    if(far(p,stroke.points.at(-1))<.006||count()>=Drawn.MOST)return
    stroke.points.push(p);draw()
   }
   view.onlostpointercapture=()=>stroke=null
  }
  const undo=control('Hoàn tác nét',()=>{if(!past.length)return;now=past.pop();if(pen)handles();draw()})
  if(pen)undo.textContent='Hoàn tác'
  const note=node(box,'p');note.setAttribute('role','status')
  const foot=node(box,'div','','mk-bar'),save=node(foot,'button','Xong','primary')
  save.onclick=()=>{box.close();if(past.length)done(Drawn.clean(now))}
  node(foot,'button','Hủy').onclick=()=>box.close()
  // The shortcuts of the layer window must not act on the layers behind.
  box.onkeydown=e=>e.stopPropagation()
  box.oncancel=e=>e.stopPropagation()
  if(pen)handles()
  draw()
  box.showModal();save.focus()
 }
 return {open}
})()

'use strict'
// Masks that are drawn: a closed line (pen), strokes (brush) or words (text). The project keeps the points and the words,
// not a picture: the preview paints them on a canvas, the export writes them as an ASS script that libass paints.
// Places and lengths are parts of the picture: x of its width; y, the size of the words and the strokes of its height.
;(()=>{
 const node=typeof module!=='undefined'
 const Text=()=>node?require('./textstyle.js'):window.TextStyle
 const types={pen:'Vẽ bằng bút',brush:'Tô bằng cọ',text:'Chữ'}
 const MOST=4000
 const num=(v,min,max,base)=>Number.isFinite(v)?Math.round(Math.min(max,Math.max(min,v))*1e4)/1e4:base
 const points=(v,most)=>(Array.isArray(v)?v:[]).filter(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])).slice(0,most).map(p=>[num(p[0],-1,2),num(p[1],-1,2)])
 // What each kind starts with, so that choosing it shows something.
 const first={
  pen:{path:[[.5,.15],[.8,.5],[.5,.85],[.2,.5]],smooth:true},
  brush:{strokes:[{w:.3,points:[[.35,.5],[.65,.5]]}]},
  text:{text:'CHỮ',font:'arial-black',size:.5}
 }
 // The safe copy of a drawn mask, or null when there is nothing in it.
 function clean(m){
  if(!m||!Object.hasOwn(types,m.type||''))return null
  const out={type:m.type,x:num(m.x,0,1,.5),y:num(m.y,0,1,.5),feather:num(m.feather,0,1,0),invert:m.invert===true}
  if(m.type==='pen'){
   out.path=points(m.path,200);out.smooth=m.smooth===true
   return out.path.length>2?out:null
  }
  if(m.type==='brush'){
   let left=MOST
   out.strokes=[]
   for(const s of Array.isArray(m.strokes)?m.strokes.slice(0,500):[]){
    const list=points(s?.points,left)
    left-=list.length
    if(list.length)out.strokes.push({w:num(s.w,.005,1,.1),...(s.erase===true&&{erase:true}),points:list})
   }
   return out.strokes.some(s=>!s.erase)?out:null
  }
  out.text=typeof m.text==='string'?m.text.slice(0,200):'';out.size=num(m.size,.05,2,.5)
  out.font=Text().isFont(m.font)?m.font:'arial'
  return out.text.trim()?out:null
 }
 // The closed line in pixels: the first point, and for each side the four points of a cubic curve or the two of a line.
 function sides(m,W,H){
  const list=m.path.map(([x,y])=>[(x+m.x-.5)*W,(y+m.y-.5)*H]),n=list.length,at=i=>list[(i+n)%n]
  return {from:list[0],to:list.map((p,i)=>{
   const q=at(i+1),a=at(i-1),b=at(i+2)
   // Catmull and Rom: the curve goes through every point.
   return m.smooth?[p[0]+(q[0]-a[0])/6,p[1]+(q[1]-a[1])/6,q[0]-(b[0]-p[0])/6,q[1]-(b[1]-p[1])/6,...q]:q
  })}
 }
 const line=(s,m,W,H)=>s.points.map(([x,y])=>[(x+m.x-.5)*W,(y+m.y-.5)*H])
 // The words as TextStyle lays them out, moved from the middle of the picture to their place.
 function words(m,W,H){
  const T=Text(),em=m.size*H,look=T.layout({kind:'text',text:m.text,font:m.font,color:'#ffffff',box:{opacity:0},stroke:{w:0},shade:0,scale:.1},W/H)
  const dx=(m.x-.5)*W/em,dy=(m.y-.5)*H/em
  return {em,look,items:T.frame(look,0,1).map(i=>({...i,x:i.x+dx,y:i.y+dy}))}
 }
 // ---- Preview ----
 const is=m=>!!m&&Object.hasOwn(types,m.type||'')
 // Fonts of this computer are read after the page opens; a picture of words made before that is out of date.
 const fresh=m=>m?.type==='text'?Text().installed.size:0
 // Paints the mask over a transparent canvas; its alpha says how much shows.
 function paint(x,m,W,H){
  x.save()
  x.fillStyle=x.strokeStyle='#fff';x.lineCap=x.lineJoin='round'
  if(m.type==='pen'){
   const {from,to}=sides(m,W,H)
   x.beginPath();x.moveTo(...from)
   for(const p of to)if(m.smooth)x.bezierCurveTo(...p);else x.lineTo(...p)
   x.fill()
  }else if(m.type==='brush')for(const s of m.strokes){
   const list=line(s,m,W,H)
   x.globalCompositeOperation=s.erase?'destination-out':'source-over'
   x.lineWidth=s.w*H
   x.beginPath();x.moveTo(...list[0])
   // A stroke of one point is a dot.
   for(const p of list.length>1?list.slice(1):list)x.lineTo(...p)
   x.stroke()
  }else{
   const {em,look,items}=words(m,W,H)
   x.fontKerning='none'
   x.font=(look.weight??(look.font==='arial-black'?900:look.bold?700:400))+' '+em+'px '+(look.css??"'"+look.family+"',Arial,sans-serif")
   for(const i of items)x.fillText(i.runs.map(r=>r.text).join(''),W/2+i.x*em,H/2+i.y*em)
  }
  x.restore()
 }
 // ---- Export ----
 const fix=v=>+v.toFixed(2)
 const drawing=(shape,colour)=>'{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H'+colour+'&\\p1}'+shape
 // Every piece of a stroke turns the same way, so that where they overlap stays filled.
 function stroke(list,r){
  const out=[],c=.5523*r
  list.forEach(([x,y],i)=>{
   out.push('m '+[x+r,y].map(fix).join(' ')+' b '+[x+r,y+c,x+c,y+r,x,y+r,x-c,y+r,x-r,y+c,x-r,y,x-r,y-c,x-c,y-r,x,y-r,x+c,y-r,x+r,y-c,x+r,y].map(fix).join(' '))
   const next=list[i+1],long=next&&Math.hypot(next[0]-x,next[1]-y)
   if(!long)return
   const nx=-(next[1]-y)/long*r,ny=(next[0]-x)/long*r
   out.push('m '+[x-nx,y-ny].map(fix).join(' ')+' l '+[next[0]-nx,next[1]-ny,next[0]+nx,next[1]+ny,x+nx,y+ny].map(fix).join(' '))
  })
  return out.join(' ')
 }
 // White on black, for a picture of W x H of which only `view` {x,y,w,h} may be wanted. font and bold name the file that
 // the words need.
 function ass(m,W,H,view={x:0,y:0,w:W,h:H}){
  const events=[],out={}
  m={...m,x:m.x-view.x/W,y:m.y-view.y/H}
  if(m.type==='pen'){
   const {from,to}=sides(m,W,H)
   events.push(drawing('m '+from.map(fix).join(' ')+(m.smooth?' b ':' l ')+to.flat().map(fix).join(' '),'FFFFFF'))
  }else if(m.type==='brush')for(const s of m.strokes)events.push(drawing(stroke(line(s,m,W,H),s.w*H/2),s.erase?'000000':'FFFFFF'))
  else{
   const {em,look,items}=words(m,W,H)
   Object.assign(out,{font:look.font,bold:look.bold,family:look.family})
   events.push(...Text().events(look,items,em,W,H).map(e=>e[1]))
  }
  const script='[Script Info]\nScriptType: v4.00+\nYCbCr Matrix: None\nPlayResX: '+view.w+'\nPlayResY: '+view.h+'\nWrapStyle: 2\nScaledBorderAndShadow: yes\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: S,'+(out.family||'Arial')+',20,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,'+(out.bold?-1:0)+',0,0,0,100,100,0,0,1,0,0,7,0,0,0,1\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n'
  return {...out,script:script+events.map((e,i)=>'Dialogue: '+i+',0:00:00.00,9:00:00.00,S,,0,0,0,,'+e).join('\n')+'\n'}
 }
 // How soft the edge is, in pixels, on both sides.
 const sigma=(m,W,H)=>+(m.feather*Math.min(W,H)/6).toFixed(3)
 const api={MOST,types,first,is,fresh,clean,paint,ass,sigma}
 if(node)module.exports=api;else window.Drawn=api
})()

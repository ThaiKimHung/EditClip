'use strict'
// Moving effects of an adjustment layer (l.act): shaking, zooms on the beat, flashes, shifted colours, grain.
// They work on everything drawn below the layer. Each formula is written once and gives numbers for the preview and
// FFmpeg expressions for the export.
;(()=>{
 const Motion=typeof module!=='undefined'?require('./motion.js'):window.Motion
 const {num}=Motion
 const numbers={
  add:(...a)=>a.reduce((x,y)=>x+y),mul:(...a)=>a.reduce((x,y)=>x*y),sin:Math.sin,cos:Math.cos,exp:Math.exp,min:Math.min,
  part:x=>x-Math.floor(x),within:(x,a,b)=>+(x>=a&&x<b)
 }
 const s=x=>typeof x==='number'?String(+x.toFixed(8)):x
 const words={
  add:(...a)=>'('+a.map(s).join('+')+')',mul:(...a)=>'('+a.map(s).join('*')+')',sin:x=>'sin('+s(x)+')',cos:x=>'cos('+s(x)+')',exp:x=>'exp('+s(x)+')',
  min:(a,b)=>'min('+s(a)+','+s(b)+')',part:x=>'mod('+s(x)+',1)',within:(x,a,b)=>'gte('+s(x)+','+s(a)+')*lt('+s(x)+','+s(b)+')'
 }
 // rate is how often something happens in a second: [usual, least, most]. Flashes stay at three a second or less,
 // because faster ones can harm people with photosensitive epilepsy.
 const types={
  shake:{label:'Rung máy',rate:[3,1,8]},
  pulse:{label:'Giật zoom theo nhịp',rate:[2,.5,6]},
  zoom:{label:'Phóng dần vào'},
  swing:{label:'Lắc nghiêng',rate:[.5,.2,3]},
  flash:{label:'Chớp sáng',rate:[1,.2,3]},
  rgb:{label:'Lệch màu RGB'},
  glitch:{label:'Nhiễu glitch',rate:[1.5,.5,4]},
  grain:{label:'Hạt phim'},
  vhs:{label:'Băng VHS'}
 }
 // The safe numbers of the effect, or null. An area hides something and must stay in its place. from and span say
 // which part of the first layer this one is after a cut.
 function clean(l){
  const a=l?.act
  if(l?.kind!=='adjust'||!a||l.area||typeof a.type!=='string'||!Object.hasOwn(types,a.type))return null
  const [usual,low,high]=types[a.type].rate||[1,1,1]
  return {type:a.type,power:num(a.power,0,1,.5),rate:num(a.rate??usual,low,high,usual),from:num(a.from??0,0,1e6,0),span:num(a.span??l.duration,.01,1e6,1)}
 }
 // The effect of the piece of a layer that starts at local time a.
 const cut=(l,a)=>{const now=clean(l);return now?{...l.act,from:now.from+a,span:now.span}:l.act}
 const follows=(a,b)=>{const x=clean(a),y=clean(b);return !x&&!y||!!x&&!!y&&x.type===y.type&&x.power===y.power&&x.rate===y.rate&&Math.abs(x.from+a.duration-y.from)<.002&&Math.abs(x.span-y.span)<.002}
 const TURN=2*Math.PI
 // [from, to, colours apart, picture aside] within one beat of the glitch.
 const slots=[[0,.07,1,.03],[.07,.13,-.7,-.02],[.3,.35,.5,0],[.38,.43,-1,.015]]
 // The camera at a time counted from the start of the effect: size k, angle in radians and place as parts of the
 // frame. strength (0 to 1) makes the movement smaller. The size grows enough that no edge comes into the picture.
 function camera(o,a,t,strength,aspect){
  const p=a.power,wave=(speed,start)=>o.sin(o.add(o.mul(TURN*a.rate*speed,t),start))
  let k=0,angle=0,x=0,y=0,most=[0,0,0]
  if(a.type==='shake'){
   most=[.022*p,.03*p,.02*p]
   x=o.mul(most[0]/1.5,o.add(wave(1,0),o.mul(.5,wave(1.7,1))))
   y=o.mul(most[1]/1.5,o.add(wave(1.3,2),o.mul(.5,wave(2.1,.5))))
   angle=o.mul(most[2],wave(.9,0))
  }else if(a.type==='pulse')k=o.mul(.3*p,o.exp(o.mul(-5,o.part(o.mul(a.rate,t)))))
  else if(a.type==='zoom')k=o.mul(.6*p/a.span,o.min(t,a.span))
  else if(a.type==='swing'){most=[0,0,.09*p];angle=o.mul(most[2],wave(1,0))}
  else if(a.type==='glitch'){
   most=[.03*p,0,0]
   const beat=o.part(o.mul(a.rate,t))
   x=o.add(...slots.filter(q=>q[3]).map(([from,to,,side])=>o.mul(side*p,o.within(beat,from,to))))
  }else return null
  const [X,Y,A]=most,long=Math.max(aspect,1/aspect),cover=Math.max(1+2*X+long*(1+2*Y)*Math.sin(A),1+2*Y+long*(1+2*X)*Math.sin(A))-1
  const scaled=v=>v===0?0:o.mul(strength,v)
  return {k:o.add(1,o.mul(strength,cover?cover*1.02+.002:k)),angle:scaled(angle),x:scaled(x),y:scaled(y)}
 }
 const cameraAt=(l,t,aspect)=>{const a=clean(l);return a&&camera(numbers,a,a.from+t,Motion.animated(l,t).opacity,aspect)}
 // Where the corners of the picture are read from, for the perspective filter. clock is the local time.
 function corners(l,clock,strength,w,h){
  const a=clean(l),c=a&&camera(words,a,'('+clock+'+'+s(a.from)+')',strength,w/h)
  if(!c)return ''
  const moved=(side,by)=>'('+s(side/2)+'-'+s(side)+'*'+s(by)+')'
  return [[-1,-1],[1,-1],[-1,1],[1,1]].map(([i,j],n)=>{
   const x=moved(i*w,words.mul(i,c.x)),y=moved(j*h,words.mul(j,c.y)),cos=words.cos(c.angle),sin=words.sin(c.angle)
   return 'x'+n+"='"+w/2+'+('+x+'*'+cos+'+'+y+'*'+sin+')/'+c.k+"':y"+n+"='"+h/2+'+('+y+'*'+cos+'-'+x+'*'+sin+')/'+c.k+"'"
  }).join(':')
 }
 const flash=(o,a,t)=>o.mul(a.power,o.exp(o.mul(-6,o.part(o.mul(a.rate,t)))))
 // How far red goes to the right and blue to the left, as a part of the width.
 function apart(a,t){
  if(a.type==='rgb')return .014*a.power
  if(a.type==='vhs')return .006*a.power
  const beat=numbers.part(a.rate*t)
  return a.type==='glitch'?.03*a.power*(slots.find(q=>beat>=q[0]&&beat<q[1])?.[2]||0):0
 }
 const grain=a=>a.type==='grain'?Math.round(8+52*a.power):a.type==='vhs'?Math.round(4+22*a.power):0
 const lines=(a,h)=>a.type==='vhs'?{pitch:Math.max(2,2*Math.round(h/360)),dark:+(.1+.3*a.power).toFixed(3)}:null
 // What the filters do to the colours, for a time window `during` (an FFmpeg expression) of a layer that starts at `at`.
 function filters(l,w,h,at,during){
  const a=clean(l),out=[]
  if(!a)return out
  const shift=(part,when)=>{const n=Math.round(part*w);if(n)out.push('rgbashift=rh='+n+':bh='+-n+":edge=smear:enable='"+during+when+"'")}
  if(a.type==='glitch')for(const [from,to,side] of slots)shift(.03*a.power*side,'*'+words.within(words.part(words.mul(a.rate,'(t-'+at+'+'+s(a.from)+')')),from,to))
  else shift(apart(a,0),'')
  const g=grain(a),q=lines(a,h)
  if(g)out.push("format=yuv420p,noise=c0s="+g+":c0f=t:enable='"+during+"'")
  if(q)out.push('format=yuv444p,drawgrid=w='+2*w+':h='+q.pitch+':x=-1:t='+q.pitch/2+':c=black@'+q.dark+":enable='"+during+"',format=yuv420p")
  return out
 }
 const flashAt=(l,t)=>{const a=clean(l);return a?.type==='flash'?flash(numbers,a,a.from+t):0}
 const flashExpr=(l,clock)=>{const a=clean(l);return a?.type==='flash'?flash(words,a,'('+clock+'+'+s(a.from)+')'):''}
 // The cameras of all layers above number `index` at a time of the timeline, in the order they are drawn.
 function cameras(layers,index,time,aspect){
  const out=[]
  for(let i=index+1;i<layers.length;i++){
   const l=layers[i],t=time-l.at
   if(l.kind!=='adjust'||!l.act||l.hidden||t<0||t>=l.duration)continue
   const c=cameraAt(l,t,aspect)
   if(c)out.push(c)
  }
  return out
 }
 // The pose of a layer as those cameras show it.
 function seen(p,list,aspect){
  for(const c of list){
   const x=(p.x-.5)*aspect,y=p.y-.5,cos=Math.cos(c.angle),sin=Math.sin(c.angle)
   p={...p,x:.5+c.k*(x*cos-y*sin)/aspect+c.x,y:.5+c.k*(x*sin+y*cos)+c.y,scale:p.scale*c.k,rotation:p.rotation+c.angle*180/Math.PI}
  }
  return p
 }
 const api={types,clean,cut,follows,cameraAt,corners,cameras,seen,apart,grain,lines,filters,flashAt,flashExpr}
 if(typeof module!=='undefined'){module.exports=api;return}
 // Moves whole elements of the preview, such as the main video, with the middle of the frame as the fixed point.
 api.move=(nodes,list,w,h)=>{
  const m=new DOMMatrix()
  for(const c of list)m.preMultiplySelf(new DOMMatrix().translateSelf(c.x*w,c.y*h).rotateSelf(c.angle*180/Math.PI).scaleSelf(c.k))
  for(const node of nodes){
   const style=node.style,value=list.length?m.toString():''
   if(style.transform!==value)style.transform=value
   if(list.length)style.transformOrigin=(w/2-node.offsetLeft)+'px '+(h/2-node.offsetTop)+'px'
  }
 }
 window.Moves=api
})()

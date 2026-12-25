'use strict'
// Moving effects of an adjustment layer (l.act): shaking, zooms on the beat, flashes, shifted colours, grain.
// They work on everything drawn below the layer. Each formula is written once and gives numbers for the preview and
// FFmpeg expressions for the export.
;(()=>{
 const Motion=typeof module!=='undefined'?require('./motion.js'):window.Motion
 const {num}=Motion
 const numbers={
  add:(...a)=>a.reduce((x,y)=>x+y),mul:(...a)=>a.reduce((x,y)=>x*y),sin:Math.sin,cos:Math.cos,exp:Math.exp,min:Math.min,max:Math.max,
  part:x=>x-Math.floor(x),within:(x,a,b)=>+(x>=a&&x<b)
 }
 const s=x=>typeof x==='number'?String(+x.toFixed(8)):x
 const words={
  add:(...a)=>'('+a.map(s).join('+')+')',mul:(...a)=>'('+a.map(s).join('*')+')',sin:x=>'sin('+s(x)+')',cos:x=>'cos('+s(x)+')',exp:x=>'exp('+s(x)+')',
  min:(a,b)=>'min('+s(a)+','+s(b)+')',max:(a,b)=>'max('+s(a)+','+s(b)+')',part:x=>'('+s(x)+'-floor('+s(x)+'))',within:(x,a,b)=>'gte('+s(x)+','+s(a)+')*lt('+s(x)+','+s(b)+')'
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
 // which part of the first layer this one is after a cut. from is below zero when the layer begins earlier.
 function clean(l){
  const a=l?.act
  if(l?.kind!=='adjust'||!a||l.area||typeof a.type!=='string'||!Object.hasOwn(types,a.type))return null
  const [usual,low,high]=types[a.type].rate||[1,1,1]
  return {type:a.type,power:num(a.power,0,1,.5),rate:num(a.rate??usual,low,high,usual),from:num(a.from??0,-1e6,1e6,0),span:num(a.span??l.duration,.01,1e6,1)}
 }
 // The effect of the piece of a layer that starts at local time a.
 const cut=(l,a)=>{const now=clean(l);return now?{...l.act,from:now.from+a,span:now.span}:l.act}
 // The effect of a layer whose edges were moved to the local times a and b. A zoom that is there from its start to its
 // end fills the new length; beats stay where they are.
 function stretch(l,a,b){
  const now=clean(l)
  if(now?.type!=='zoom')return cut(l,a)
  const near=.002,whole=now.from<near&&now.from+l.duration>now.span-near||now.from+a<near&&now.from+b>now.span-near
  if(!whole)return cut(l,a)
  const {from,span,...act}=l.act
  return act
 }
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
  else if(a.type==='zoom')k=o.mul(.6*p/a.span,o.min(o.max(t,0),a.span))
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
 // The strength of a layer at a local time, and as an FFmpeg expression that can be multiplied: with keys it is a sum.
 // Values that are no numbers count as full strength in both.
 function strength(l,t){
  const v=+Motion.animated(l,t).opacity
  return Number.isFinite(v)?Math.max(0,Math.min(1,v)):1
 }
 function level(l,clock){
  const expr=Motion.expression(l,'opacity',0,1,1,clock)
  return Number.isFinite(+expr)?expr:'('+expr+')'
 }
 const cameraAt=(l,t,aspect)=>{const a=clean(l);return a&&camera(numbers,a,a.from+t,strength(l,t),aspect)}
 // Where the corners of the picture are read from, for the perspective filter. clock is the local time.
 function corners(l,clock,w,h){
  const a=clean(l),c=a&&camera(words,a,'('+clock+'+'+s(a.from)+')',level(l,clock),w/h)
  if(!c)return ''
  const moved=(side,by)=>'('+s(side/2)+'-'+s(side)+'*'+s(by)+')'
  return [[-1,-1],[1,-1],[-1,1],[1,1]].map(([i,j],n)=>{
   const x=moved(i*w,words.mul(i,c.x)),y=moved(j*h,words.mul(j,c.y)),cos=words.cos(c.angle),sin=words.sin(c.angle)
   return 'x'+n+"='"+w/2+'+('+x+'*'+cos+'+'+y+'*'+sin+')/'+c.k+"':y"+n+"='"+h/2+'+('+y+'*'+cos+'-'+x+'*'+sin+')/'+c.k+"'"
  }).join(':')
 }
 // More than three flashes in a second can harm, also when they come from several layers. For every layer this gives
 // the local time from which it may flash: 0, or later while layers that began before it flash, or never. After that
 // the last flashes of those and its own first ones keep the limit together. The numbers are made safe as in the
 // export, and the work does not grow with the length of a layer, because the preview asks for every frame.
 function lights(layers){
  const out=layers.map(()=>0),items=[]
  layers.forEach((l,i)=>{
   const a=l.hidden?null:clean(l)
   // One without any strength is not seen.
   if(a?.type!=='flash'||!a.power||!l.keys?.length&&num(l.opacity??1,0,1,1)===0)return
   const at=num(l.at,0,1e6,0),duration=num(l.duration,.001,1e6,1)
   items.push({l:{...l,at,duration},i,at,duration,step:1/a.rate,first:Math.ceil(a.from*a.rate-1e-6)/a.rate-a.from})
  })
  items.sort((x,y)=>x.at-y.at||x.i-y.i)
  // The times of the last three flashes, the end of the layers that flash, and the last of those.
  let seen=[],busy=-1,last
  for(const x of items){
   const {l,i,at,duration,step,first}=x,beat=n=>first+n*step,after=t=>Math.max(0,Math.floor((t-first)/step+1e-6)+1)
   // It gets bright at t and then with every beat.
   const calm=t=>{
    const n=after(t),rises=[t,beat(n),beat(n+1),beat(n+2)].filter(v=>v<duration-1e-6)
    // Frames round the times: the flashes of two layers may come a frame closer to each other than those of one.
    return at+t>busy-1e-3&&[...seen,...rises.map(v=>at+v)].every((v,k,all)=>k<3||v-all[k-3]>(k-3<seen.length?1+FRAME:1)-1e-3)
   }
   // The piece after a cut goes on with the flash it was cut in. When keys would make it brighter there, that rest of
   // a flash is left out.
   const goes=last&&Math.abs(last.at+last.duration-at)<.002&&follows(last.l,l),rises=goes&&first>1e-3&&flashAt(l,0)>flashAt(last.l,last.duration)+.04
   let from=rises?first<duration?first:Infinity:goes||first>1e-3&&calm(0)?0:Infinity
   // Later than a second after the others every beat is free.
   for(let n=Math.max(0,Math.ceil((busy-1e-3-at-first)/step)),k=0;from===Infinity&&k<8&&beat(n)<duration-1e-6;n++,k++)if(calm(beat(n)))from=beat(n)
   out[i]=from
   if(from===Infinity)continue
   const next=after(from),end=Math.ceil((duration-1e-6-first)/step)-1,mine=goes&&!from&&first>1e-3?[]:[at+from]
   for(let n=Math.max(next,end-2);n<=end;n++)mine.push(at+beat(n))
   seen=[...seen,...mine].slice(-3)
   if(at+duration>=busy){busy=at+duration;last=x}
  }
  return out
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
 // The longest frame of an export.
 const FRAME=1/24
 // A flash keeps the strength that the layer has a frame after it began, because keys in between would make flashes of
 // their own. since comes from lights().
 function flashAt(l,t,since=0){
  const a=clean(l)
  if(a?.type!=='flash'||!(t>=since-1e-4))return 0
  return flash(numbers,a,a.from+t)*strength(l,Math.max(0,Math.floor(a.rate*(a.from+t))/a.rate-a.from)+FRAME)
 }
 function flashExpr(l,clock,since=0){
  const a=clean(l)
  if(a?.type!=='flash'||since>=l.duration)return ''
  const t='('+clock+'+'+s(a.from)+')',begun='(max(0,'+words.add('floor('+words.mul(a.rate,t)+')/'+s(a.rate),-a.from)+')+'+s(FRAME)+')'
  return flash(words,a,t)+(since>0?'*gte('+clock+','+s(since-1e-4)+')':'')+'*'+level(l,begun)
 }
 // The cameras of all layers above number `index` at a time of the timeline, in the order they are drawn.
 function cameras(layers,index,time,aspect){
  const out=[]
  for(let i=index+1;i<layers.length;i++){
   const l=layers[i],t=time-l.at
   if(l.kind!=='adjust'||!l.act||l.hidden||!(t>=0&&t<l.duration))continue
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
 // The same way back: what lies at a place of the moved picture.
 function unseen(p,list,aspect){
  for(const c of [...list].reverse()){
   const X=(p.x-.5-c.x)*aspect/c.k,Y=(p.y-.5-c.y)/c.k,cos=Math.cos(c.angle),sin=Math.sin(c.angle)
   p={...p,x:.5+(X*cos+Y*sin)/aspect,y:.5+Y*cos-X*sin,scale:p.scale/c.k,rotation:p.rotation-c.angle*180/Math.PI}
  }
  return p
 }
 const zoom=list=>list.reduce((k,c)=>k*c.k,1)
 const from=l=>+l.at||0,till=l=>from(l)+(+l.duration||0)
 const meet=(a,b)=>from(a)<till(b)-1e-6&&from(b)<till(a)-1e-6
 const steers=l=>!l.hidden&&!!cameraAt(l,0,1)
 // An area that hides something and a layer that follows an object belong to the picture, so they lie below the
 // effects that move it. Above, the picture would move away under them. Gives that place, or -1 when all is well.
 const under=(layers,i,l=layers[i])=>l.kind!=='audio'&&!l.hidden&&(l.area||l.follow)?layers.findIndex((x,n)=>n<i&&steers(x)&&meet(x,l)):-1
 const picture=x=>(x.kind==='video'||x.kind==='image')&&!x.sticker
 const covered=l=>Array.isArray(l.over)?l.over:[]
 // Such a layer keeps the uids of the photos and videos that it has lain on, also when they are hidden or moved to
 // another time later. It may cover them, so it never goes below them by itself. Writes into the layers.
 function mark(layers){
  layers.forEach((l,i)=>{
   const on=l.kind!=='audio'&&(l.area||l.follow)?layers.filter((x,n)=>picture(x)&&(covered(l).includes(x.uid)||n<i&&meet(x,l))):[]
   if(on.length)l.over=on.map(x=>x.uid)
   else delete l.over
  })
  return layers
 }
 // The place below the effects to which it can go without uncovering anything, or -1.
 function free(layers,i,l=layers[i]){
  const to=under(layers,i,l)
  return to<0||layers.some((x,n)=>n>=to&&picture(x)&&(covered(l).includes(x.uid)||n<i&&meet(x,l)))?-1:to
 }
 const put=(layers,i,to,l)=>{const out=[...layers];out.splice(i,1);out.splice(to,0,l);return out}
 // Those that stay above an effect. The panel says what that means and offers lower().
 const strays=layers=>layers.filter((l,i)=>under(layers,i)>=0)
 // Puts the others there after an edit, see mark().
 function settle(layers){
  for(let i=0;i<layers.length;i++){
   const to=free(layers,i)
   if(to>=0)layers=put(layers,i,to,layers[i])
  }
  return layers
 }
 // Layer l as it has to be at place `to` below them, so that it is seen where it was at that time.
 function sunk(layers,i,to,time,aspect){
  const l=layers[i],t=time-l.at,list=t<0||t>=l.duration?[]:cameras(layers.slice(0,i),to-1,time,aspect)
  if(!list.length)return l
  const {opacity,...own}=Motion.pose({...l,keys:[]},0),p=Motion.pose(l,t),q=unseen(p,list,aspect)
  const inside=v=>Math.max(0,Math.min(1,v)),move=o=>({...o,x:inside(o.x+q.x-p.x),y:inside(o.y+q.y-p.y),scale:Math.max(.01,o.scale*q.scale/p.scale),rotation:o.rotation+q.rotation-p.rotation})
  return {...l,...move(own),...l.keys?.length&&{keys:l.keys.map(key=>move({...own,...key}))}}
 }
 function lower(layers,i,time,aspect){
  const to=under(layers,i)
  if(to<0)return layers
  const {over,...l}=sunk(layers,i,to,time,aspect)
  return put(layers,i,to,l)
 }
 // Layer i as it is when it follows an object from now on. settle() may put it lower, where it keeps its place.
 function joining(layers,i,time,aspect){
  const to=under(layers,i)<0?free(layers,i,{...layers[i],follow:true}):-1
  return to<0?layers[i]:sunk(layers,i,to,time,aspect)
 }
 const api={types,clean,cut,stretch,lights,unseen,zoom,under,mark,strays,settle,lower,joining,follows,strength,cameraAt,corners,cameras,seen,apart,grain,lines,filters,flashAt,flashExpr}
 if(typeof module!=='undefined'){module.exports=api;return}
 // The movement as CSS, with the middle of the frame as the fixed point.
 api.css=(list,w,h)=>{
  const m=new DOMMatrix()
  for(const c of list)m.preMultiplySelf(new DOMMatrix().translateSelf(c.x*w,c.y*h).rotateSelf(c.angle*180/Math.PI).scaleSelf(c.k))
  return list.length?m.toString():''
 }
 // Moves whole elements of the preview, such as the main video.
 api.move=(nodes,list,w,h)=>{
  const value=api.css(list,w,h)
  for(const node of nodes){
   const style=node.style
   if(style.transform!==value)style.transform=value
   if(list.length)style.transformOrigin=(w/2-node.offsetLeft)+'px '+(h/2-node.offsetTop)+'px'
  }
 }
 window.Moves=api
})()

'use strict'
// Moving effects of an adjustment layer (l.act): shaking, zooms on the beat, flashes, shifted colours, grain.
// They work on everything drawn below the layer. Each formula is written once and gives numbers for the preview and
// FFmpeg expressions for the export.
;(()=>{
 const Motion=typeof module!=='undefined'?require('./motion.js'):window.Motion
 const {num,EARLY}=Motion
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
 // Beats begin early like the layers of an export, so that a frame exactly on one shows it.
 const beat=(o,rate,t)=>o.part(o.mul(rate,o.add(t,EARLY)))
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
  }else if(a.type==='pulse')k=o.mul(.3*p,o.exp(o.mul(-5,beat(o,a.rate,t))))
  else if(a.type==='zoom')k=o.mul(.6*p/a.span,o.min(o.max(t,0),a.span))
  else if(a.type==='swing'){most=[0,0,.09*p];angle=o.mul(most[2],wave(1,0))}
  else if(a.type==='glitch'){
   most=[.03*p,0,0]
   const now=beat(o,a.rate,t)
   x=o.add(...slots.filter(q=>q[3]).map(([from,to,,side])=>o.mul(side*p,o.within(now,from,to))))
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
 // The longest frame of an export.
 const FRAME=1/24
 // The local time of the first flash that begins in a layer. Before that it shows the rest of an earlier one.
 const first=a=>Math.ceil((a.from-EARLY)*a.rate)/a.rate-a.from
 // More than three flashes in a second can harm, also when they come from several layers. For every layer this gives
 // since, the local time from which it may flash: 0, or later while layers that began before it flash, or Infinity.
 // After that the last flashes of those and its own first ones keep the limit together. Pieces of one layer count as
 // that layer, and rest is how strong the flash is that such a piece goes on with. The numbers are made safe as in the
 // export, and the work does not grow with the length of a layer, because the preview asks for every frame.
 function lights(layers){
  const out=layers.map(()=>({since:0})),rows=[],chains=[]
  layers.forEach((l,i)=>{
   const a=l.hidden?null:clean(l)
   // One without any strength is not seen.
   if(a?.type!=='flash'||!a.power||!l.keys?.length&&num(l.opacity??1,0,1,1)===0)return
   const at=num(l.at,0,1e6,0),end=at+num(l.duration,.001,1e6,1)
   rows.push({l,i,a,at,end,rate:a.rate,zero:at-a.from})
  })
  rows.sort((x,y)=>x.at-y.at||x.i-y.i)
  for(const x of rows){
   const c=chains.find(c=>c.rate===x.rate&&Math.abs(c.end-x.at)<EARLY&&Math.abs(c.zero-x.zero)<EARLY)
   if(c){c.parts.push(x);c.end=x.end}
   else chains.push({parts:[x],at:x.at,end:x.end,rate:x.rate,zero:x.zero})
  }
  // The last three flashes so far and the end of the layers that flash. Beat number n of a chain is at zero+n/rate.
  let seen=[],busy=-1
  for(const c of chains){
   const time=n=>c.zero+n/c.rate,after=t=>Math.ceil((t-c.zero-EARLY)*c.rate),start=after(c.at)
   // It gets bright at t: with a beat, or at its start in the middle of a flash.
   const rise=(t,regular)=>({t,regular,rate:c.rate,zero:c.zero})
   // Frames round the times. Beats of one rhythm move alike, others may come a frame closer to each other.
   const alike=(x,y)=>{const n=(x.zero-y.zero)*x.rate;return x.regular&&y.regular&&x.rate===y.rate&&Math.abs(n-Math.round(n))<EARLY*x.rate}
   const calm=(t,regular)=>{
    const n=after(t)+regular,next=[rise(t,regular),...[n,n+1,n+2].map(n=>rise(time(n),true))].filter(x=>x.t<c.end-1e-6)
    return t>busy-1e-3&&[...seen,...next].every((x,k,all)=>k<3||x.t-all[k-3].t>(alike(x,all[k-3])?1:1+FRAME)-1e-3)
   }
   const inside=time(start)-c.at>1e-3&&calm(c.at,false)
   let from=inside?c.at:Infinity
   // Later than a second after the others every beat is free.
   for(let n=Math.max(start,after(busy)),k=0;from===Infinity&&k<8&&time(n)<c.end-1e-6;n++,k++)if(calm(time(n),true))from=time(n)
   if(from<Infinity){
    const last=after(c.end)-1
    seen.push(rise(from,!inside))
    for(let n=Math.max(after(from)+!inside,last-2);n<=last;n++)seen.push(rise(time(n),true))
    seen=seen.slice(-3)
    busy=Math.max(busy,c.end)
   }
   let rest
   for(const {l,i,a,at,end} of c.parts){
    const since=from-at<1e-3?0:from<end-1e-6?from-at:Infinity
    out[i]=rest===undefined?{since}:{since,rest}
    if(c.parts.length<2)continue
    // The flash that is on at the end of this piece.
    const begun=time(after(end)-1)-at
    if(since===Infinity)rest=0
    else if(begun>=-EARLY||rest===undefined)rest=a.power*strength(l,Math.max(0,begun)+FRAME)
   }
  }
  return out
 }
 // It falls from its beginning.
 const fall=(o,a,t)=>o.exp(o.mul(-6,beat(o,a.rate,t)))
 // How far red goes to the right and blue to the left, as a part of the width.
 function apart(a,t){
  if(a.type==='rgb')return .014*a.power
  if(a.type==='vhs')return .006*a.power
  const now=beat(numbers,a.rate,t)
  return a.type==='glitch'?.03*a.power*(slots.find(q=>now>=q[0]&&now<q[1])?.[2]||0):0
 }
 const grain=a=>a.type==='grain'?Math.round(8+52*a.power):a.type==='vhs'?Math.round(4+22*a.power):0
 const lines=(a,h)=>a.type==='vhs'?{pitch:Math.max(2,2*Math.round(h/360)),dark:+(.1+.3*a.power).toFixed(3)}:null
 // What the filters do to the colours, for a time window `during` (an FFmpeg expression) of a layer that starts at `at`.
 function filters(l,w,h,at,during){
  const a=clean(l),out=[]
  if(!a)return out
  const shift=(part,when)=>{const n=Math.round(part*w);if(n)out.push('rgbashift=rh='+n+':bh='+-n+":edge=smear:enable='"+during+when+"'")}
  if(a.type==='glitch')for(const [from,to,side] of slots)shift(.03*a.power*side,'*'+words.within(beat(words,a.rate,'(t-'+at+'+'+s(a.from)+')'),from,to))
  else shift(apart(a,0),'')
  const g=grain(a),q=lines(a,h)
  if(g)out.push("format=yuv420p,noise=c0s="+g+":c0f=t:enable='"+during+"'")
  if(q)out.push('format=yuv444p,drawgrid=w='+2*w+':h='+q.pitch+':x=-1:t='+q.pitch/2+':c=black@'+q.dark+":enable='"+during+"',format=yuv420p")
  return out
 }
 // A flash keeps the strength that the layer has a frame after it began, because keys in between would make flashes of
 // their own. since and rest come from lights().
 function flashAt(l,t,{since=0,rest}={}){
  const a=clean(l)
  if(a?.type!=='flash'||!(t>=since-EARLY))return 0
  const begun=Math.floor(a.rate*(a.from+t+EARLY))/a.rate-a.from
  return (rest!==undefined&&t<first(a)-EARLY?rest:a.power*strength(l,Math.max(0,begun)+FRAME))*fall(numbers,a,a.from+t)
 }
 function flashExpr(l,clock,{since=0,rest}={}){
  const a=clean(l)
  if(a?.type!=='flash'||since>=l.duration)return ''
  const t='('+clock+'+'+s(a.from)+')',begun='(max(0,'+words.add('floor('+words.mul(a.rate,words.add(t,EARLY))+')/'+s(a.rate),-a.from)+')+'+s(FRAME)+')'
  let strong=words.mul(a.power,level(l,begun))
  if(rest!==undefined&&first(a)>EARLY)strong='if(lt('+clock+','+s(first(a)-EARLY)+'),'+s(rest)+','+strong+')'
  return strong+'*'+fall(words,a,t)+(since>0?'*gte('+clock+','+s(since-EARLY)+')':'')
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
 const tied=l=>l.kind==='adjust'?!!l.area:l.kind!=='audio'&&!!l.follow
 const under=(layers,i,l=layers[i])=>tied(l)&&!l.hidden?layers.findIndex((x,n)=>n<i&&steers(x)&&meet(x,l)):-1
 const picture=x=>(x.kind==='video'||x.kind==='image')&&!x.sticker
 // Such a layer may cover a photo or a video that lies above an effect. It gets the mark `over` once it has lain on one,
 // and keeps it through every cut and copy, also when the other one is hidden, cut or somewhere else by then. So does
 // one that is above an effect already, and an adjustment of everything, which can be given an area later. Writes into
 // the layers; called before and after every edit and before they are copied.
 function mark(layers){
  layers.forEach((l,i)=>{if((l.kind==='adjust'||tied(l))&&!l.over&&(under(layers,i)>=0||layers.some((x,n)=>n<i&&picture(x)&&meet(x,l))))l.over=true})
  return layers
 }
 // The lowest place to which it can go by itself, below as many of the effects as possible, or -1. It never goes below a
 // photo or a video that it would be put below at this time. With the mark all others that stay above the effect are in
 // the way too, and also for a photo or a video that something covers, because the cover could not come along.
 function free(layers,i,l=layers[i]){
  if(!tied(l)||l.hidden)return -1
  const bound=l.over||picture(l)&&layers.some((c,k)=>k>i&&tied(c)&&(c.over||meet(c,l)))
  const stays=(y,x)=>!tied(y)||y.hidden||!meet(x,y)
  return layers.findIndex((x,n)=>n<i&&steers(x)&&meet(x,l)&&!layers.some((y,k)=>k>n&&k!==i&&picture(y)&&(k<i&&meet(y,l)||bound&&stays(y,x))))
 }
 const put=(layers,i,to,l)=>{const out=[...layers];out.splice(i,1);out.splice(to,0,l);return out}
 // Those that stay above an effect. The panel says what that means and offers lower().
 const strays=layers=>layers.filter((l,i)=>under(layers,i)>=0)
 // Puts the others there after an edit.
 function settle(layers){
  for(let again=true;again;){
   again=false
   for(let i=0;i<layers.length;i++){
    const l=layers[i],to=free(layers,i)
    if(to<0)continue
    layers=put(layers,i,to,l)
    // A photo that follows something may have been in the way of others until now.
    again||=picture(l)
   }
  }
  return layers
 }
 // One step up. What would be put back below an effect goes on to the next photo or video, on which it can lie.
 function raise(layers,i){
  const l=layers[i],next=put(layers,i,i+1,l),on=layers.findIndex((x,k)=>k>i+1&&picture(x)&&meet(x,l))
  return free(next,i+1)<0||on<0||layers.slice(i+1,on+1).some(x=>x.locked)?next:put(layers,i,on,l)
 }
 // Whether joining two pieces would take one of them past something that is seen with it, or one with the mark past any
 // photo or video.
 function parted(layers,a,b){
  const [i,j]=[layers.indexOf(a),layers.indexOf(b)].sort((x,y)=>x-y)
  return a.kind!=='audio'&&layers.slice(i+1,j).some(x=>x.kind!=='audio'&&!x.hidden&&(meet(x,a)||meet(x,b))||(a.over||b.over)&&picture(x))
 }
 // Layer l as it has to be below those cameras, so that it is seen at its time t where it was. What follows an object
 // keeps the path of that; any other path goes there as a whole.
 function sunk(l,list,t,aspect){
  if(!list.length)return l
  const {opacity,...own}=Motion.pose({...l,keys:[]},0),p=Motion.pose(l,t),q=unseen(p,list,aspect),inside=v=>Math.max(0,Math.min(1,v))
  const move=o=>{
   const n=l.follow?{...o,x:o.x+q.x-p.x,y:o.y+q.y-p.y,scale:o.scale*q.scale/p.scale,rotation:o.rotation+q.rotation-p.rotation}:unseen(o,list,aspect)
   return {...n,x:inside(n.x),y:inside(n.y),scale:Math.max(.01,n.scale)}
  }
  return {...l,...move(own),...l.keys?.length&&{keys:l.keys.map(key=>move({...own,...key}))}}
 }
 // Settles `rows`, the layers after l was changed so that it goes below effects, and others with it. They are to be seen
 // where they were at this time. An area that lies on a photo or a video has to stay where it is on that, so both must get
 // the same change.
 // Where they would not, as for one that is hidden or there at a time without the effect, nothing is changed: from their
 // old places all of them move with the picture alike. One that is hidden goes below when it is shown.
 function carry(layers,l,rows,time,aspect){
  const next=settle(rows)
  if(time<from(l)||time>=till(l))return next
  const effects=next.filter(steers),places=list=>new Map(list.map((x,n)=>[x.uid,n])),was=places(layers),now=places(next)
  const above=(place,x,e)=>place.get(x.uid)>place.get(e.uid)
  // The effects of this time that move x from now on.
  const passed=new Map(next.map(x=>[x,effects.filter(e=>time>=from(e)&&time<till(e)&&meet(x,e)&&above(was,x,e)&&!above(now,x,e))]))
  const alike=(a,b)=>String(passed.get(a).map(e=>e.uid))===String(passed.get(b).map(e=>e.uid))
  // Whether an effect moves only one of the two while both are there.
  const apart=(place,a,b)=>effects.some(e=>above(place,a,e)!==above(place,b,e)&&Math.min(till(e),till(a),till(b))-Math.max(from(e),from(a),from(b))>1e-6)
  const off=(p,c)=>c.kind==='adjust'&&c.area&&above(was,c,p)&&above(now,c,p)&&meet(c,p)&&!alike(c,p)&&(c.hidden||!apart(was,c,p)&&!apart(now,c,p))
  if(next.some(p=>picture(p)&&next.some(c=>off(p,c))))return next
  return next.map(x=>sunk(x,cameras(passed.get(x),-1,time,aspect),time-from(x),aspect))
 }
 function lower(layers,i,time,aspect){
  const to=under(layers,i)
  if(to<0)return layers
  const {over,...l}=layers[i]
  return carry(layers,l,put(layers,i,to,l),time,aspect)
 }
 // The point nearest to [x,y] that lies behind none of the walls. Each wall [p,q,room] allows p*x+q*y<=room, with p and q
 // as a direction of length one, and [0,0] is always allowed. That point is the one asked for, or on a wall, or in the
 // corner of two.
 function nearest(walls,[x,y]){
  const spots=[[x,y]]
  walls.forEach(([p,q,room],i)=>{
   const far=p*x+q*y-room
   spots.push([x-far*p,y-far*q])
   for(const [u,v,other] of walls.slice(i+1)){const d=p*v-q*u;if(Math.abs(d)>1e-9)spots.push([(room*v-q*other)/d,(p*other-room*u)/d])}
  })
  const far=([a,b])=>Math.hypot(a-x,b-y)
  return spots.filter(([a,b])=>walls.every(([p,q,room])=>p*a+q*b<room+1e-7)).reduce((a,b)=>far(b)<far(a)?b:a,[0,0])
 }
 // The layers when number i follows an object from now on, which may put it lower.
 function joining(layers,i,time,aspect){
  const l={...layers[i],follow:true}
  return carry(layers,l,layers.map((x,n)=>n===i?l:x),time,aspect)
 }
 // The areas above a photo or a video, wherever they are, that do not follow anything. They stay behind when it does.
 const loose=(layers,i)=>picture(layers[i])?layers.filter((c,n)=>n>i&&c.kind==='adjust'&&c.area&&!c.follow&&!c.hidden&&meet(c,layers[i])):[]
 const api={types,clean,cut,stretch,lights,unseen,zoom,under,mark,strays,settle,raise,parted,lower,joining,loose,nearest,follows,strength,cameraAt,corners,cameras,seen,apart,grain,lines,filters,flashAt,flashExpr}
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

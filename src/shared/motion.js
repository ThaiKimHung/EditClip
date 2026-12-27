'use strict'
// Position, size, rotation and opacity over time. The preview evaluates pose()/animated();
// the renderer turns the same data into FFmpeg expressions with expression(). Keep them equal.
;(()=>{
 const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
 const props=['x','y','scale','rotation','opacity']
 // The largest angle, in degrees either way: a layer on a wheel turns many times.
 const furthest=1e5
 const defaults={x:.5,y:.5,scale:.4,rotation:0,opacity:1}
 const textLayer=l=>l.kind==='text'||l.kind==='subtitle'
 const sameKey=(k,t)=>Math.abs(k.t-t)<.001
 // The easing of a key shapes the segment that starts there. No value means linear, as in older projects.
 const eases={
  '':{label:'Đều',at:u=>u,expr:u=>u},
  in:{label:'Nhanh dần',at:u=>u*u,expr:u=>'pow('+u+',2)'},
  out:{label:'Chậm dần',at:u=>1-(1-u)**2,expr:u=>'(1-pow(1-'+u+',2))'},
  inout:{label:'Mềm hai đầu',at:u=>u*u*(3-2*u),expr:u=>'pow('+u+',2)*(3-2*'+u+')'},
  hold:{label:'Giữ rồi nhảy',at:u=>u<1?0:1,expr:u=>'gte('+u+',1)'}
 }
 const ease=key=>eases[Object.hasOwn(eases,key?.ease||'')?key?.ease||'':'']
 const initial=(l,prop)=>l[prop]??(prop==='scale'&&textLayer(l)?.07:defaults[prop])
 function pose(l,t){
  const keys=l.keys||[]
  const a=keys.findLast(k=>k.t<=t)||keys[0]||l
  const b=keys.find(k=>k.t>t)||a
  const fraction=a===b?0:ease(a).at(clamp((t-a.t)/(b.t-a.t),0,1))
  const result={}
  for(const prop of props){
   const start=a[prop]??initial(l,prop)
   result[prop]=start+((b[prop]??initial(l,prop))-start)*fraction
  }
  // The part of the size and of the angle that came from a followed object, see follow.js. They stay with the keys
  // through every cut.
  if((a.grow??b.grow)!==undefined)result.grow=(a.grow??1)+((b.grow??1)-(a.grow??1))*fraction
  if((a.spin??b.spin)!==undefined)result.spin=(a.spin??0)+((b.spin??0)-(a.spin??0))*fraction
  return result
 }
 function putKey(l,t,values){
  const keys=l.keys??=[]
  const key=keys.find(k=>sameKey(k,t))
  if(key)Object.assign(key,values)
  else{
   const before=keys.findLast(k=>k.t<t)
   keys.push({...pose(l,t),...(before?.ease?{ease:before.ease}:{}),...values,t})
  }
  keys.sort((a,b)=>a.t-b.t)
 }
 // Keys for the part [a,b] of a layer, with times counted from a. A curve that is cut in the middle
 // is replaced by short straight steps because half of an eased segment is not itself an eased segment.
 function cut(l,a,b){
  const keys=[...l.keys].sort((x,y)=>x.t-y.t),times=new Set([a,b])
  keys.forEach((key,i)=>{
   if(key.t>a&&key.t<b)times.add(key.t)
   const next=keys[i+1]
   if(!next||!key.ease||key.ease==='hold'||key.t>=b||next.t<=a||key.t>=a&&next.t<=b)return
   const from=Math.max(a,key.t),to=Math.min(b,next.t)
   for(let n=1;n<8;n++)times.add(from+(to-from)*n/8)
  })
  return [...times].sort((x,y)=>x-y).map(t=>{
   const at=keys.findLast(k=>k.t<=t),next=keys[keys.indexOf(at)+1],key={...pose({...l,keys},t),t:t-a}
   if(at?.ease&&t<b&&(at.ease==='hold'||at.t>=a&&(!next||next.t<=b)))key.ease=at.ease
   return key
  })
 }
 function num(value,low,high,fallback=low){
  return Number.isFinite(+value)?+clamp(+value,low,high).toFixed(6):fallback
 }
 // That rounds times to millionths of a second. The frame that a layer or a beat begins with, or that a layer ends
 // before, must not change sides for it, so an export counts all of them this much earlier. Not a whole number of
 // millionths or of thirds of them, or a rounded time could still meet a frame.
 const EARLY=1.05e-5
 // Entry and exit animations. A side type names the edge the layer comes from or leaves to.
 const moves={
  fade:{fade:1},
  left:{x:-1},right:{x:1},up:{y:-1},down:{y:1},
  zoom:{fade:1,shrink:.7},
  pop:{pop:1},
  spin:{fade:1,shrink:.7,turn:180}
 }
 const modern=l=>l.animIn!==undefined||l.animOut!==undefined
 // The old `transition` field keeps its own rendering until one of the new fields is written.
 const old=l=>modern(l)?'':l.transition
 // [in, out], each {type,duration}. Together they are never longer than the layer.
 function anims(l){
  const list=[l.animIn,l.animOut].map(a=>({type:Object.hasOwn(moves,a?.type||'')?a.type:'',duration:num(a?.duration??.5,.1,3,.5)}))
  const sum=list.reduce((n,a)=>n+(a.type?a.duration:0),0)
  if(sum>l.duration)for(const a of list)a.duration=num(a.duration*l.duration/sum,0,3,0)
  return list
 }
 // What a panel should show, translating the old transition into the matching new choice.
 function shownAnims(l){
  const short=Math.min(.35,l.duration/2)
  if(old(l)==='fade')return [{type:'fade',duration:short},{type:'fade',duration:short}]
  if(old(l)==='slide')return [{type:'left',duration:Math.min(.35,l.duration)},{type:'',duration:.5}]
  return anims(l)
 }
 // Animations that repeat for as long as the layer is shown. Each entry is what a property gains, or for size and
 // opacity is multiplied by, at the angle w: text for FFmpeg and a function for the preview. The size never grows,
 // because a layer is drawn at its largest key.
 const loops={
  pulse:{scale:['(0.94+0.06*cos(W))',w=>.94+.06*Math.cos(w)]},
  sway:{rotation:['6*sin(W)',w=>6*Math.sin(w)]},
  float:{y:['0.02*sin(W)',w=>.02*Math.sin(w)]},
  drift:{x:['0.02*sin(W)',w=>.02*Math.sin(w)]},
  shake:{x:['0.006*sin(3*(W))',w=>.006*Math.sin(3*w)],y:['0.006*sin(2*(W))',w=>.006*Math.sin(2*w)]},
  blink:{opacity:['(0.6+0.4*cos(W))',w=>.6+.4*Math.cos(w)]},
  turn:{rotation:['(W)*180/PI',w=>w*180/Math.PI]}
 }
 // {type,period,start} or null. `start` is the time already gone through when the layer begins, so a cut goes on
 // where it was. Shorter than 0.4 s, a blink would flash more than three times a second.
 function loop(l){
  const a=l.animLoop
  if(!Object.hasOwn(loops,a?.type||''))return null
  const period=num(a.period??2,.4,10,2),start=Number.isFinite(+a.start)?+a.start%period:0
  return {type:a.type,period,start:num(start<0?start+period:start,0,period,0)}
 }
 function repeat(p,l,t){
  const a=loop(l)
  if(a)for(const [prop,[,at]] of Object.entries(loops[a.type])){
   const v=at(2*Math.PI*(t+a.start)/a.period)
   if(prop==='scale'||prop==='opacity')p[prop]*=v;else p[prop]+=v
  }
  return p
 }
 function repeatExpression(expr,l,prop,clock){
  const a=loop(l),text=a&&loops[a.type][prop]?.[0].replaceAll('W','2*PI*('+clock+'+'+a.start+')/'+a.period)
  return !text?expr:prop==='scale'||prop==='opacity'?'('+expr+')*'+text:expr+'+'+text
 }
 // `u` runs from 0 (away) to 1 (at rest) and `q` is the eased distance that is left.
 function animate(p,l,t){
  anims(l).forEach((a,out)=>{
   if(!a.type||!a.duration)return
   const m=moves[a.type],u=clamp((out?l.duration-t:t)/a.duration,0,1),q=(1-u)**2
   if(m.fade)p.opacity*=u
   if(m.pop){p.opacity*=Math.min(1,4*u);p.scale*=.4+.6*(1+2.70158*(u-1)**3+1.70158*(u-1)**2)}
   if(m.shrink)p.scale*=1-m.shrink*q
   if(m.x)p.x+=m.x*q
   if(m.y)p.y+=m.y*q
   if(m.turn)p.rotation+=(out?m.turn:-m.turn)*q
  })
  return p
 }
 function animatedExpression(expr,l,prop,clock){
  anims(l).forEach((a,out)=>{
   if(!a.type||!a.duration)return
   const m=moves[a.type],u='clip('+(out?'('+num(l.duration,0,1e7,0)+'-'+clock+')':clock)+'/'+a.duration+',0,1)',q='pow(1-'+u+',2)'
   const factors=[]
   if(prop==='opacity'){
    if(m.fade)factors.push(u)
    if(m.pop)factors.push('min(1,4*'+u+')')
   }
   if(prop==='scale'){
    if(m.pop)factors.push('(0.4+0.6*(1+2.70158*pow('+u+'-1,3)+1.70158*pow('+u+'-1,2)))')
    if(m.shrink)factors.push('(1-'+m.shrink+'*'+q+')')
   }
   if(factors.length)expr='('+expr+')*'+factors.join('*')
   if((prop==='x'||prop==='y')&&m[prop])expr+=(m[prop]<0?'-':'+')+q
   if(prop==='rotation'&&m.turn)expr+=(out?'+':'-')+m.turn+'*'+q
  })
  return expr
 }
 function animated(l,t){
  const p=pose(l,t)
  if(old(l)==='fade')p.opacity*=clamp(Math.min(t,l.duration-t)/Math.min(.35,l.duration/2),0,1)
  if(old(l)==='slide')p.x-=clamp(1-t/Math.min(.35,l.duration),0,1)
  return animate(repeat(p,l,t),l,t)
 }
 // The value of one property as an FFmpeg expression of `clock`, which starts at zero with the layer.
 function expression(l,prop,min,max,base,clock='t'){
  const normal=num(l[prop],min,max,base),points=new Map()
  for(const k of l.keys||[])points.set(num(k.t,0,l.duration),{value:num(k[prop],min,max,normal),ease:ease(k)})
  const keys=[...points].sort((a,b)=>a[0]-b[0])
  let expr=keys.length?String(keys[0][1].value):String(normal)
  for(let i=1;i<keys.length;i++){
   const [a,from]=keys[i-1],[b,to]=keys[i]
   if(to.value!==from.value)expr+='+'+(to.value-from.value)+'*'+from.ease.expr('clip(('+clock+'-'+a+')/('+b+'-'+a+'),0,1)')
  }
  if(prop==='x'&&old(l)==='slide')expr+='-max(0,1-'+clock+'/'+Math.min(.35,l.duration)+')'
  return animatedExpression(repeatExpression(expr,l,prop,clock),l,prop,clock)
 }
 const api={EARLY,pose,putKey,cut,animated,expression,num,eases,props,furthest,textLayer,sameKey,anims,shownAnims,old,loop}
 if(typeof module!=='undefined')module.exports=api;else window.Motion=api
})()

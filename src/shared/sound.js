'use strict'
// Loudness of a sound over time. The preview uses it and src/server/layers/sound.cjs renders the same data.
// Volume points are kept in source seconds, so trimming, splitting, speed and reverse need no rewrite.
;(()=>{
 const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
 const value=(x,min,max,fallback)=>x!==null&&x!==''&&Number.isFinite(+x)?clamp(+x,min,max):fallback
 const round=x=>Math.round(x*1000)/1000
 const voices={'':'Giữ nguyên',deep:'Trầm',high:'Cao',robot:'Rô-bốt',phone:'Điện thoại',echo:'Tiếng vọng',hall:'Hội trường'}
 const limit=200,near=.02
 const volume=l=>value(l.volume,0,2,1)
 const sourceTime=(l,t,d=l.duration)=>(l.offset||0)+(l.reverse?d-t:t)*(l.speed||1)
 function localTime(l,s,d=l.duration){
  const t=(s-(l.offset||0))/(l.speed||1)
  return l.reverse?d-t:t
 }
 const stored=l=>Array.isArray(l.volKeys)?l.volKeys.filter(k=>Number.isFinite(k?.t)&&k.t>=0&&k.t<1e7&&Number.isFinite(k?.v)).slice(0,limit):[]
 // Volume points as times inside the layer, in playing order.
 const points=(l,d=l.duration)=>stored(l).map(k=>({t:localTime(l,k.t,d),v:clamp(k.v,0,2),key:k})).sort((a,b)=>a.t-b.t)
 // The volume at time t without the fades.
 function envelope(l,t){
  const all=points(l)
  if(!all.length)return volume(l)
  const a=all.findLast(p=>p.t<=t)||all[0],b=all.find(p=>p.t>t)||a
  return a===b?a.v:a.v+(b.v-a.v)*clamp((t-a.t)/(b.t-a.t),0,1)
 }
 // Fade in and fade out in seconds. They never overlap, also after the layer was trimmed.
 function fades(l,d=l.duration){
  const a=value(l.fadeIn,0,10,0),b=value(l.fadeOut,0,10,0),scale=a+b>d?d/(a+b):1
  return [a*scale,b*scale]
 }
 const ramp=(t,d,a,b)=>clamp(Math.min(a?t/a:1,b?(d-t)/b:1),0,1)
 const gain=(l,t)=>envelope(l,t)*ramp(t,l.duration,...fades(l))
 const pointAt=(l,t)=>points(l).find(p=>Math.abs(p.t-t)<=near)
 function putPoint(l,t,v){
  const found=pointAt(l,t)
  if(found)found.key.v=v
  else if(stored(l).length<limit)(l.volKeys??=[]).push({t:round(sourceTime(l,t)),v})
  l.volKeys?.sort((a,b)=>a.t-b.t)
 }
 // Removing the last point keeps its volume for the whole layer.
 function removePoint(l,t){
  const found=pointAt(l,t)
  if(!found)return
  l.volKeys=l.volKeys.filter(k=>k!==found.key)
  if(!l.volKeys.length){l.volume=found.v;delete l.volKeys}
 }
 function musicGain(opt,t,total){
  const fade=Math.min(value(opt.musicFade,0,10,0),total/2)
  return value(opt.level,0,1,0)*ramp(t,total,fade,fade)
 }
 const api={gain,envelope,fades,points,pointAt,putPoint,removePoint,sourceTime,musicGain,value,voices}
 if(typeof module!=='undefined')module.exports=api;else window.Sound=api
})()

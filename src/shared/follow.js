'use strict'
// Turns the path of a followed object into keys of a layer. samples are rows [time in the layer, x, y, size], with
// x and y as parts of the frame and size 1 where the object was chosen.
;(()=>{
 const Motion=typeof module!=='undefined'?require('./motion.js'):window.Motion
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
 // How many keys a followed layer gets at most, which keeps the timeline and the export quick.
 const MOST=240
 // Averages out the last fraction of a pixel, which would make a still layer tremble. The size needs more of it.
 function smooth(samples,column,reach){
  return samples.map(([t],i)=>{
   let sum=0,weight=0
   // The same number on both sides, so that the ends of the path do not move.
   const r=Math.min(reach,i,samples.length-1-i)
   for(let k=i-r;k<=i+r;k++){const w=r+1-Math.abs(k-i);sum+=samples[k][column]*w;weight+=w}
   return sum/weight
  })
 }
 // The rows that straight lines between them need to stay within `limit` of all others.
 function reduce(rows,limit){
  const keep=new Set([0,rows.length-1]),open=[[0,rows.length-1]]
  while(open.length){
   const [a,b]=open.pop()
   let worst=limit,where=0
   for(let i=a+1;i<b;i++){
    const u=(rows[i].t-rows[a].t)/(rows[b].t-rows[a].t)
    const off=Math.max(...['x','y','scale'].map(p=>Math.abs(rows[a][p]+(rows[b][p]-rows[a][p])*u-rows[i][p])))
    if(off>worst){worst=off;where=i}
   }
   if(where){keep.add(where);open.push([a,where],[where,b])}
  }
  return [...keep].sort((a,b)=>a-b).map(i=>rows[i])
 }
 // The keys that keep the layer where it is on the object at time `start`. size also lets it grow with the object.
 function keys(l,samples,start,size=false){
  if(samples.length<2)return null
  const xs=smooth(samples,1,2),ys=smooth(samples,2,2),sizes=smooth(samples,3,6)
  const from=samples.reduce((best,row,i)=>Math.abs(row[0]-start)<Math.abs(samples[best][0]-start)?i:best,0)
  const base=Motion.pose(l,start),text=Motion.textLayer(l),most=text?.3:2
  const rows=samples.map(([t],i)=>{
   const k=size?sizes[i]/sizes[from]:1
   return {t,x:clamp(xs[i]+(base.x-xs[from])*k,0,1),y:clamp(ys[i]+(base.y-ys[from])*k,0,1),scale:clamp(base.scale*k,.01,most)}
  }).filter(row=>row.t<=l.duration+.001)
  let limit=.0015,out=reduce(rows,limit)
  while(out.length>MOST)out=reduce(rows,limit*=1.4)
  // Turning and opacity keep the keys they had.
  const times=new Set(out.map(r=>r.t)),between=t=>{
   const b=out.find(r=>r.t>=t)||out.at(-1),a=out.findLast(r=>r.t<=t)||out[0],u=a===b?0:(t-a.t)/(b.t-a.t)
   return {t,x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u,scale:a.scale+(b.scale-a.scale)*u}
  }
  for(const k of l.keys||[])if(![...times].some(t=>Math.abs(t-k.t)<.001))times.add(k.t)
  return [...times].sort((a,b)=>a-b).map(t=>{
   const {rotation,opacity,scale}=Motion.pose(l,t),row=between(t)
   return {t,x:+row.x.toFixed(5),y:+row.y.toFixed(5),scale:+(size?row.scale:scale).toFixed(5),rotation,opacity}
  })
 }
 // Back to one place, the one at time t. Without a time the middle of the path.
 function stop(l,t=l.duration/2){
  Object.assign(l,Motion.pose(l,clamp(t,0,l.duration)));l.keys=[];delete l.follow
 }
 const api={keys,stop,smooth,reduce,MOST}
 if(typeof module!=='undefined')module.exports=api;else window.Follow=api
})()

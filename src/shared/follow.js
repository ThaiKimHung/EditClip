'use strict'
// Turns the path of a followed object into keys of a layer. samples are rows [time in the layer, x, y, size, angle],
// with x and y as parts of the frame, size 1 where the object was chosen and the angle in degrees, which may be absent.
;(()=>{
 const Motion=typeof module!=='undefined'?require('./motion.js'):window.Motion
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
 const FRAME=1/30
 // How many keys the path gets at most, which keeps the timeline and the export quick. Longer layers need more.
 const most=l=>Math.max(240,Math.round(l.duration*8))
 // Averages out the last fraction of a pixel, which would make a still layer tremble. The size needs more of it.
 function smooth(samples,column,reach){
  return samples.map(([t],i)=>{
   let sum=0,weight=0
   // The same number on both sides, so that the ends of the path do not move.
   let r=Math.min(reach,i,samples.length-1-i)
   // Rows are missing where the object was hidden; what comes after such a gap says nothing about before.
   while(r&&samples[i+r][0]-samples[i-r][0]>(2*r+.5)*FRAME)r--
   for(let k=i-r;k<=i+r;k++){const w=r+1-Math.abs(k-i);sum+=samples[k][column]*w;weight+=w}
   return sum/weight
  })
 }
 // The rows that straight lines between them need to stay within `limit` of all others. A property may count more or
 // less than the others, see `scales`.
 function reduce(rows,limit,scales={x:1,y:1,scale:1}){
  const props=Object.keys(scales)
  const keep=new Set([0,rows.length-1]),open=[[0,rows.length-1]]
  while(open.length){
   const [a,b]=open.pop()
   let worst=limit,where=0
   for(let i=a+1;i<b;i++){
    const u=(rows[i].t-rows[a].t)/(rows[b].t-rows[a].t)
    const off=Math.max(...props.map(p=>Math.abs(rows[a][p]+(rows[b][p]-rows[a][p])*u-rows[i][p])*scales[p]))
    if(off>worst){worst=off;where=i}
   }
   if(where){keep.add(where);open.push([a,where],[where,b])}
  }
  return [...keep].sort((a,b)=>a-b).map(i=>rows[i])
 }
 // An angle without its whole turns, which nobody sees once the turning is over.
 const rest=a=>a-360*Math.round(a/360)
 // About how wide the layer is, as a part of the frame. The size of text is the height of its letters as a
 // part of the height of the frame.
 const width=(l,scale,aspect)=>Motion.textLayer(l)?Math.min(.9,l.kind==='text'?scale*.5/(aspect||1)*Math.max(1,...String(l.text||'').split('\n').map(s=>s.length)):.9):scale
 // What the layer does besides moving: rows of turning, opacity and size, with eased parts as short straight steps.
 // Empty when none of them changes. The parts of size and angle that came from an object are taken out.
 function own(l){
  const keys=[...l.keys||[]].sort((a,b)=>a.t-b.t),times=new Set([0,l.duration])
  keys.forEach((key,i)=>{
   if(key.t>=0&&key.t<=l.duration)times.add(key.t)
   const next=keys[i+1],length=next?.t-key.t
   if(!next||!key.ease)return
   if(key.ease==='hold'){if(length>.004)times.add(next.t-.002)}
   else for(let n=1;n<8;n++)times.add(key.t+length*n/8)
  })
  const rows=[...times].filter(t=>t>=0&&t<=l.duration).sort((a,b)=>a-b).map(t=>{
   const {rotation,opacity,scale,grow=1,spin=0}=Motion.pose(l,t)
   return {t,rotation:rotation-spin,opacity,scale:scale/grow}
  })
  const out=reduce(rows,.0005,{rotation:.01,opacity:1,scale:1})
  return out.length<3&&['rotation','opacity','scale'].every(p=>Math.abs(out[0][p]-out.at(-1)[p])<1e-6)?[]:out
 }
 // The keys that keep the layer where it is on the object at time `start`. size also lets it grow with the object.
 // aspect, the width of the frame by its height, lets it turn with the object and around it, as if it were glued on.
 // told.off becomes how far, in parts of the frame, the layer may be from the path when that needs too many keys,
 // and told.beyond how far the path leaves the frame, where the middle of a layer cannot go.
 function keys(l,samples,start,size=false,told={},aspect=0){
  if(samples.length<2)return null
  const xs=smooth(samples,1,2),ys=smooth(samples,2,2),sizes=smooth(samples,3,6)
  const turn=aspect>0&&samples[0].length>4,angles=turn?smooth(samples,4,3):[]
  const from=samples.reduce((best,row,i)=>Math.abs(row[0]-start)<Math.abs(samples[best][0]-start)?i:best,0)
  const base=Motion.pose(l,start),largest=Motion.textLayer(l)?.3:2,seen=base.grow??1,turned=rest(base.spin??0)
  let beyond=0
  const rows=samples.map(([t],i)=>{
   const k=size?sizes[i]/sizes[from]:1,a=turn?angles[i]-angles[from]:0,cos=Math.cos(a*Math.PI/180),sin=Math.sin(a*Math.PI/180)
   const dx=base.x-xs[from],dy=base.y-ys[from]
   const x=xs[i]+(dx*cos-dy*sin/(aspect||1))*k,y=ys[i]+(dx*sin*(aspect||1)+dy*cos)*k
   if(t<=l.duration+.001)beyond=Math.max(beyond,-x,x-1,-y,y-1)
   return {t,k,a,x:clamp(x,0,1),y:clamp(y,0,1)}
  }).filter(row=>row.t<=l.duration+.001)
  // An angle counts by how far it moves the edge of the layer; a degree is always as much as may be off, or more.
  const scales={x:1,y:1,k:base.scale,a:Math.max(.0015,width(l,base.scale,aspect)*Math.PI/360)}
  let limit=.0015,out=reduce(rows,limit,scales)
  while(out.length>most(l))out=reduce(rows,limit*=1.15,scales)
  told.off=limit;told.beyond=beyond
  const at=t=>{
   const b=out.find(r=>r.t>=t)||out.at(-1),a=out.findLast(r=>r.t<=t)||out[0],u=a===b?0:(t-a.t)/(b.t-a.t),mix=p=>a[p]+(b[p]-a[p])*u
   // The layer's own size goes on from what is seen at the start; a size from an earlier object ends here.
   const {rotation,opacity,scale,grow=1,spin=0}=Motion.pose(l,t),own=scale/grow*seen,now=clamp(own*mix('k'),.01,largest)
   return {t,x:+mix('x').toFixed(5),y:+mix('y').toFixed(5),scale:now,rotation:rotation-spin+turned+mix('a'),opacity,...size&&{grow:now/own},...turn&&{spin:mix('a')}}
  }
  // The layer's own times come first: next to a jump a moment earlier is a different value.
  const times=own(l).map(r=>r.t),mine=[...times]
  for(const {t} of out)if(!mine.some(x=>Math.abs(x-t)<.001))times.push(t)
  return times.sort((a,b)=>a-b).map(at)
 }
 // Back to one place, the one at time t, with the size seen there. Turning, opacity and the layer's own changes of
 // size go on.
 function stop(l,t=l.duration/2){
  const {grow=1,spin=0,...place}=Motion.pose(l,clamp(t,0,l.duration)),{x,y}=place,turned=rest(spin)
  place.rotation+=turned-spin
  const keys=own(l).map(row=>({...row,x,y,rotation:row.rotation+turned,scale:clamp(row.scale*grow,.01,Motion.textLayer(l)?.3:2)}))
  Object.assign(l,keys.length?{x,y}:place);l.keys=keys;delete l.follow
 }
 const api={keys,stop,most}
 if(typeof module!=='undefined')module.exports=api;else window.Follow=api
})()

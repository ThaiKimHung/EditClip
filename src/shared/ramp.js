'use strict'
// Speed curves (c.ramp): the speed of a clip changes along its kept source. p is the position in the source that
// is left after removed parts (0 to 1), v the speed there. Renderer and previews use the same mapping.
// Video and sound layers of the timeline have them too (l.ramp), see `along`.
;(()=>{
// The editor offers up to `most` points. Cutting and lengthening may need more, up to `limit`, to change nothing else.
const min=.25,max=4,most=12,limit=48
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
// The usable points of project data, or null: then the constant speed applies.
function clean(raw){
 if(!Array.isArray(raw)||raw.length<2||raw.length>limit)return null
 const out=[]
 for(const row of raw){
  const p=row?.p,v=row?.v
  if(!Number.isFinite(p)||!Number.isFinite(v)||(out.length?!(p>out.at(-1).p):p!==0))return null
  out.push({p,v:clamp(v,min,max)})
 }
 return out.at(-1).p===1?out:null
}
// Eased between two points, on the logarithmic scale the editor shows.
function speedAt(points,p){
 let i=0
 while(i<points.length-2&&p>points[i+1].p)i++
 const a=points[i],b=points[i+1],u=clamp((p-a.p)/(b.p-a.p),0,1)
 return a.v*Math.pow(b.v/a.v,u*u*(3-2*u))
}
// The mapping is a table of short pieces of constant speed, about 600 over the clip, so that both directions are
// exact and FFmpeg can evaluate the same numbers. q is output time per second of kept source.
function pieces(points){
 const out=[]
 let q=0
 for(let i=0;i<points.length-1;i++){
  const a=points[i],b=points[i+1],n=a.v===b.v?1:Math.max(1,Math.ceil((b.p-a.p)*600-1e-9)),step=(b.p-a.p)/n
  for(let k=0;k<n;k++){
   const p=a.p+k*step,v=speedAt(points,p+step/2)
   out.push({p,q,v});q+=step/v
  }
 }
 return {rows:out,total:q}
}
const last=(rows,key,x)=>{
 let lo=0,hi=rows.length-1
 while(lo<hi){const m=(lo+hi+1)>>1;if(rows[m][key]<=x)lo=m;else hi=m-1}
 return rows[lo]
}
// The mapping for a clip that keeps `kept` seconds of source. The output is a whole number of 30 fps frames, and
// the table is stretched by the little that rounding adds. out and src are exact inverses. A layer says its own length.
function curve(points,kept,exact){
 const {rows,total}=pieces(points),whole=Math.max(kept,exact?1e-6:1/30)
 const length=exact||Math.max(1,Math.round(whole*total*30))/30,k=length/(whole*total)
 const out=s=>{const u=s/whole,r=last(rows,'p',u);return (r.q+(u-r.p)/r.v)*whole*k}
 const src=t=>{const q=t/(whole*k),r=last(rows,'q',q);return (r.p+(q-r.q)*r.v)*whole}
 // Source seconds per output second at output time t.
 const speed=t=>last(rows,'q',t/(whole*k)).v/k
 return {length,out,src,speedAt:speed,pieces:rows.map(r=>({s:r.p*whole,t:r.q*whole*k,v:r.v/k}))}
}
const length=(points,kept)=>curve(points,kept).length
const sourceToOutput=(points,s,kept)=>curve(points,kept).out(s)
const outputToSource=(points,t,kept)=>curve(points,kept).src(t)
const flat=v=>[0,.25,.5,.75,1].map(p=>({p,v:clamp(v,min,max)}))
const slowest=points=>Math.min(...points.map(x=>x.v))

const tidy=(x,d)=>Math.round(x*10**d)/10**d
// The curve between positions a and b of the old one, as a curve of its own: for split, trimmed and new clips.
// Outside 0 and 1 the speed of the nearest end continues. Points are added until every source moment keeps its
// speed to within about a percent, as far as the limit allows.
function slice(raw,a,b){
 const points=clean(raw)
 if(!points)return null
 if(!(b-a>1e-6))return flat(speedAt(points,clamp(a,0,1))).filter((x,i)=>!i||i===4)
 const at=u=>speedAt(points,clamp(a+u*(b-a),0,1))
 const point=u=>({p:u,v:at(u)})
 const inner=points.map(x=>(x.p-a)/(b-a)).filter(u=>u>.01&&u<.99)
 let out=[point(0),...inner.map(point),point(1)]
 // Output seconds per source second between a and b on the old curve; the ends continue at their speed.
 const {rows,total}=pieces(points)
 const q=p=>{const r=last(rows,'p',clamp(p,0,1));return p>1?total+(p-1)/points.at(-1).v:p<0?p/points[0].v:r.q+(p-r.p)/r.v}
 const pace=(q(b)-q(a))/(b-a)
 const worst=list=>{
  let error=0,where=0
  for(let i=1;i<400;i++){
   const u=i/400,off=Math.abs(Math.log(speedAt(list,u)/at(u)))
   if(off>error){error=off;where=u}
  }
  return {error,where}
 }
 // The least telling points go when there are too many.
 while(out.length>limit){
  let drop=1,best=Infinity
  for(let i=1;i<out.length-1;i++){
   const {error}=worst(out.filter((x,k)=>k!==i))
   if(error<best){best=error;drop=i}
  }
  out.splice(drop,1)
 }
 const room=Math.min(limit,Math.max(most,out.length+4))
 while(out.length<room){
  const {error,where}=worst(out)
  if(error<Math.log(1.01)||out.some(x=>Math.abs(x.p-where)<.01))break
  out.push(point(where));out.sort((x,y)=>x.p-y.p)
 }
 out=out.map(x=>({p:tidy(x.p,6),v:x.v}))
 // What is left of the error would add up over a long clip, so all speeds share it and the length stays exact.
 const scaled=k=>out.map(x=>({p:x.p,v:tidy(clamp(x.v*k,min,max),6)}))
 if(Math.abs(pieces(scaled(1)).total/pace-1)<1e-6)return scaled(1)
 let low=.97,high=1.03
 for(let i=0;i<30;i++){const k=(low+high)/2;if(pieces(scaled(k)).total>pace)low=k;else high=k}
 return scaled((low+high)/2)
}

// The curve of a layer, or null. p runs over the source that the layer uses, forwards also when it plays in reverse, so
// that every moment of the source keeps its speed. That source is always duration*speed long: l.speed is the average.
// The last curve of each list of points is kept, because previews ask for it many times a frame. So a change of the
// points always makes a new list.
const made=new WeakMap()
function along(l,d=l.duration){
 if(!Array.isArray(l.ramp))return null
 const span=d*(l.speed||1),old=made.get(l.ramp)
 if(old?.d===d&&old.span===span)return old.curve
 const points=d>0&&clean(l.ramp),next=points?curve(points,span,d):null
 made.set(l.ramp,{d,span,curve:next})
 return next
}
// The source time a layer of d seconds shows at its local time t, and back. Both go on beyond its ends.
function sourceTime(l,t,d=l.duration){
 const u=l.reverse?d-t:t,c=along(l,d)
 return (l.offset||0)+(c?c.src(u):u*(l.speed||1))
}
function localTime(l,s,d=l.duration){
 const u=s-(l.offset||0),c=along(l,d),t=c?c.out(u):u/(l.speed||1)
 return l.reverse?d-t:t
}
// How fast it plays there.
const paceAt=(l,t)=>along(l)?.speedAt(l.reverse?l.duration-t:t)??(l.speed||1)
// The fields of a layer that shows only its local times a to b, or more than it did.
function part(l,a,b){
 const [from,to]=[a,b].map(t=>sourceTime(l,t)).sort((x,y)=>x-y),offset=Math.max(0,from)
 if(!along(l))return {offset}
 const at=s=>(s-(l.offset||0))/(l.duration*(l.speed||1))
 return {offset,speed:(to-from)/(b-a),ramp:slice(l.ramp,at(from),at(to))}
}
// The average speed of a curve, and the curve of a source that is played backwards.
const average=points=>1/pieces(points).total
const mirror=points=>points.map(x=>({p:tidy(1-x.p,6),v:x.v})).reverse()
// The curve of two layers whose source goes on from one to the other, or null. share is the part of the first.
function join(a,b,share){
 const [x,y]=[clean(a),clean(b)]
 if(!x||!y||x.length+y.length-1>limit||Math.abs(Math.log(x.at(-1).v/y[0].v))>.02)return null
 return clean([...x.map(k=>({p:tidy(k.p*share,6),v:k.v})),...y.slice(1).map(k=>({p:tidy(share+k.p*(1-share),6),v:k.v}))])
}

const preset=(name,list)=>({name,points:list.map(([p,v])=>({p,v}))})
const presets={
 montage:preset('Montage',[[0,.8],[.2,2.5],[.4,.5],[.6,2.5],[.8,.5],[1,1.5]]),
 hero:preset('Anh hùng',[[0,2],[.3,2],[.45,.4],[.7,.4],[.85,2],[1,2]]),
 bullet:preset('Đạn bay',[[0,3],[.3,3],[.42,.25],[.58,.25],[.7,3],[1,3]]),
 jump:preset('Nhảy cắt',[[0,1],[.2,1],[.3,4],[.4,1],[.6,1],[.7,4],[.8,1],[1,1]]),
 fastIn:preset('Vào nhanh',[[0,4],[.25,2.5],[.5,1],[1,1]]),
 fastOut:preset('Ra nhanh',[[0,1],[.5,1],[.75,2.5],[1,4]])
}
const api={min,max,most,clean,speedAt,curve,length,sourceToOutput,outputToSource,flat,slowest,slice,presets,along,sourceTime,localTime,paceAt,part,average,mirror,join}
if(typeof module!=='undefined')module.exports=api;else window.Ramp=api
})()

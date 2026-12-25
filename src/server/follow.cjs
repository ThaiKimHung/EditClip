'use strict'
// "Bám theo vật thể": finds where a chosen part of the main video goes, so that a layer can move with it.
// The clips are drawn as in a draft, without words and layers, and the part is looked for in small grey frames.
const fs=require('node:fs'),p=require('node:path')
const Auto=require('../shared/auto.js'),Track=require('../shared/track.js'),{KEPT}=require('./effects.cjs')
const FPS=30,LONGEST=120,SIDE=384
const yieldNow=()=>new Promise(ok=>setImmediate(ok))
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))

// Numbers of source frames, longest first, that can go from an end of a clip when up to `limit` seconds of its output
// may go. The draft has to show the frames of the export, so what goes is a multiple of a tenth of a second on the
// timeline: FFmpeg then rounds the times of the frames that stay as before. A speed that never gives whole frames gets
// the nearest number.
function drops(limit,speed,exact){
 const out=[]
 for(let n=Math.floor(limit*FPS/3)*3;n>0&&out.length<40;n-=3){
  const k=Math.round(n*speed)
  if(Math.abs(n*speed-k)<1e-6&&(exact||k%3===0))out.push(k)
 }
 if(out.length||exact)return out
 let best=0,off=1
 for(let n=Math.floor(limit*speed*FPS),end=Math.max(0,n-200);n>end&&off>1e-6;n--){
  const away=Math.abs(n/speed-Math.round(n/speed))
  if(away<off-1e-9){off=away;best=n}
 }
 return best?[best]:[]
}
// The clip without up to `skip` seconds of its output at the start and `rest` at the end: {c,skip} with what really
// went, or null when no shorter clip shows the same. What was cut out in between, by the user or for being silent, is
// written down as cuts of the user, so that the same frames stay out: ids of silence that was restored count from the
// start of the clip.
function shorten(c,plan,skip,rest){
 const {gaps,speed}=plan,cut=gaps.length>0,total=Math.max(1,Math.round((c.end-c.start)*FPS)),count=total-gaps.reduce((s,g)=>s+g.b-g.a,0)
 // The source frame of a kept frame.
 const source=k=>{for(const g of gaps)if(g.a<=k)k+=g.b-g.a;return k}
 const time=n=>c.start+n/FPS,heads=drops(skip,speed,cut),tails=drops(rest,speed,cut)
 for(let i=0;i<Math.max(heads.length,tails.length);i++){
  const head=heads[Math.min(i,heads.length-1)]||0,tail=tails[Math.min(i,tails.length-1)]||0
  let start=0,end=total,removed=c.removed
  if(cut){
   const first=head?source(head):0,last=tail?source(count-tail-1)+1:total
   // A clip with cuts is drawn in another way, so it keeps one at each new end. It starts at a tenth of a second.
   if(head)start=Math.max(0,Math.floor((first-2)/3)*3)
   if(tail)end=last+2
   if(head&&first-start<2||end>total)continue
   const own=gaps.filter(g=>g.b>first&&g.a<last).map(g=>[Math.max(first,g.a),Math.min(last,g.b)])
   if(head)own.unshift([start,first])
   if(tail)own.push([last,end])
   removed=own.map(([a,b])=>[time(a),b===total?c.end:time(b)])
   // After a clip with cuts its last picture stays for the transition; a cut past the end says so.
   if(!tail)removed.push([c.end,c.end+LONGEST])
   if(removed.length>Auto.MAX)return null
  }else{start=head;end-=tail}
  const out={...c,start:time(start),end:tail?cut?time(end):c.end-tail/FPS:c.end,removed,auto:{}},now=Auto.plan(out,{},0)
  // Nothing follows the clip that lost its end, so the part of a source frame that was there and the rounding of
  // both lengths do not matter.
  if(!now.refused&&Math.abs(now.length-(plan.length-(head+tail)/speed/FPS))<(tail?(.5/speed+1.1)/FPS:1e-6))return {c:out,skip:head/speed/FPS}
 }
 return null
}
// The clips that show in [from,to] and the time their first frame has on the timeline. A clip is shortened to what is
// needed; curves and face framing are planned over a whole clip, and so are a zoom and inserts that show in what stays.
// skips has the seconds that each clip lost at its start.
function parts(clips,opt,from,to){
 let at=0
 const rows=clips.map((c,index)=>{
  const plan=Auto.plan(c,c.auto||opt,index),row={c,index,at,end:at+plan.length,plan}
  at=row.end;return row
 })
 // A transition shows the end of the clip before, for as long as both clips allow.
 const fades=rows.map((r,i)=>rows[i+1]?Math.min(Track.trans(r.c)?.duration||0,r.plan.length,rows[i+1].plan.length):0)
 const first=rows.findIndex((r,i)=>r.end+fades[i]>from),last=rows.findLastIndex(r=>r.at<to)
 if(first<0||last<first)throw Error('Lớp nằm ngoài video gốc.')
 const shown=rows.slice(first,last+1)
 const out=shown.map(({c,at,end,plan},i)=>{
  if(plan.ramp||Track.follows(c,opt))return {c,at}
  // What stays is longer than the transitions at its ends, which a shorter clip would shorten too.
  // It also has more source frames than a clip needs to be allowed.
  const least=Math.max(.5,12/FPS/plan.speed),spare=(wish,fade)=>Math.max(0,Math.min(wish,plan.length-fade)-least)
  const skip=i?0:spare(from-at,shown.length>1?fades[first]:0),rest=i<shown.length-1?0:spare(end-to,i?fades[first+i-1]:0)
  const less=shorten(c,plan,skip,rest)
  if(less){
   // The end of the clip also shows in the transition after it.
   const until=less.skip+Auto.plan(less.c,{},0).length+(shown[i+1]?fades[first+i]:0),shows=(a,b)=>b>less.skip-.1&&a<until+.1
   if(plan.zoom&&shows(plan.zoomAt-.85,plan.zoomAt+.85)||plan.rolls.some(r=>shows(r.s,r.e)))return {c,at}
  }
  return less?{c:less.c,at:at+less.skip,skip:less.skip}:{c,at}
 })
 return {clips:out.map(x=>x.c),at:out[0].at,index:shown[0].index,skips:out.map(x=>x.skip)}
}

// The place where clip `index` goes over into the next one, with a little before and after, for a quick look at the
// transition. at is where to start watching: a clip that cannot be shortened is there as a whole. Words, title and
// sounds stay those of the whole clips.
function joint(clips,opt,index){
 if(!(Number.isInteger(index)&&index>=0&&clips[index+1]))throw Error('Chọn đoạn có một đoạn nối sau.')
 const plans=clips.map((c,i)=>Auto.plan(c,c.auto||opt,i)),lengths=plans.map(x=>x.length),at=lengths.slice(0,index+1).reduce((a,b)=>a+b,0)
 const seconds=Math.min(Track.trans(clips[index])?.duration||0,lengths[index],lengths[index+1])
 // Short clips before the joint show with their own transitions; after it only the next clip does.
 const from=Math.max(at-1.2,0),to=Math.min(at+seconds+1.2,at+lengths[index+1]-.05)
 const part=parts(clips,opt,from,to),first=part.index
 const shown=part.clips.slice(0,index+2-first).map((c,i)=>{
  const {clean,sounds}=plans[first+i],lost=part.skips[i]
  return {...c,...(first+i>index?{trans:undefined}:{}),...(lost===undefined?{}:{[KEPT]:{skip:lost,clean,sounds,opts:clips[first+i].auto||opt}})}
 })
 const until=shown.slice(0,-1).reduce((n,c,i)=>n+Auto.plan(c,c.auto||opt,first+i).length,0)
 return {index:first,clips:shown,at:Math.max(0,until-1.2)}
}
// One grey picture, read at positions between its pixels.
class Frame{
 constructor(data,w,h){this.data=data;this.w=w;this.h=h}
 at(x,y){
  x=clamp(x,0,this.w-1.001);y=clamp(y,0,this.h-1.001)
  const i=x|0,j=y|0,u=x-i,v=y-j,d=this.data,k=j*this.w+i
  return (d[k]*(1-u)+d[k+1]*u)*(1-v)+(d[k+this.w]*(1-u)+d[k+this.w+1]*u)*v
 }
 // A quarter as many pixels in each direction, for the wide search.
 small(){
  if(this.reduced)return this.reduced
  const w=this.w>>2,h=this.h>>2,out=new Uint8Array(w*h)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   let sum=0
   for(let j=0;j<4;j++)for(let i=0;i<4;i++)sum+=this.data[(y*4+j)*this.w+x*4+i]
   out[y*w+x]=sum>>4
  }
  return this.reduced=new Frame(out,w,h)
 }
}
// The middle of the box counts most: its corners usually show what is behind the object.
const weights=new Map()
function weight(n,m){
 const key=n*100+m
 if(!weights.has(key)){
  const w=Float32Array.from({length:n*m},(_,k)=>Math.max(0,1-((k%n+.5)/n*2-1)**2-(((k/n|0)+.5)/m*2-1)**2)),sum=w.reduce((a,b)=>a+b)
  weights.set(key,w.map(x=>x/sum))
 }
 return weights.get(key)
}
// n by m samples of the box, without their mean and with length one, so that light changes do not matter.
// null when the box is a plain area. Samples outside the picture repeat its edge. a turns the box, clockwise.
function patch(frame,x,y,w,h,n,m,into=new Float32Array(n*m),a=0){
 const share=weight(n,m),cos=Math.cos(a),sin=Math.sin(a)
 let mean=0
 for(let j=0,k=0;j<m;j++)for(let i=0;i<n;i++,k++){
  const u=((i+.5)/n-.5)*w,v=((j+.5)/m-.5)*h
  mean+=share[k]*(into[k]=frame.at(x+(u*cos-v*sin)-.5,y+(u*sin+v*cos)-.5))
 }
 let sum=0
 for(let k=0;k<into.length;k++){into[k]=(into[k]-mean)*Math.sqrt(share[k]);sum+=into[k]*into[k]}
 if(sum<4)return null
 const f=1/Math.sqrt(sum)
 for(let k=0;k<into.length;k++)into[k]*=f
 return into
}
const dot=(a,b)=>{let s=0;for(let k=0;k<a.length;k++)s+=a[k]*b[k];return s}
// Where a parabola through three neighbouring scores has its top, from -.5 to .5.
const top=(a,b,c)=>{const d=a-2*b+c;return d<0?clamp((a-c)/(2*d),-.5,.5):0}

// Follows the box from one frame on. next(frame) returns {x,y,s,a,v}, or null while the part is not found. The angle a
// is only looked for with `turn`; it counts on over full turns.
const DEGREE=Math.PI/180
const ROUND='Vùng chọn tròn đều nên không biết góc xoay. Chọn chỗ có chi tiết lệch tâm, hoặc tắt Xoay theo vật thể.'
function tracker(first,box,turn=false){
 const {w,h}=box,n=clamp(Math.round(w/2),8,24),m=clamp(Math.round(h/2),8,24)
 const cn=clamp(Math.round(w/4),4,16),cm=clamp(Math.round(h/4),4,16)
 const original=patch(first,box.x,box.y,w,h,n,m)
 if(!original)throw Error('Vùng chọn quá trơn để bám theo. Chọn chỗ có chi tiết hoặc cạnh rõ hơn.')
 // Along a straight edge every place looks the same.
 const slide=[[1,0],[0,1],[.7,.7],[.7,-.7]].map(([a,b])=>patch(first,box.x+a*w*.12,box.y+b*h*.12,w,h,n,m)).map(q=>q?dot(q,original):1)
 if(Math.max(...slide)>.985)throw Error('Vùng chọn chỉ có cạnh thẳng nên không giữ được vị trí. Chọn chỗ có góc hoặc nhiều chi tiết hơn.')
 // How much better the part looks at its angle than turned a little further.
 const worth=(frame,x,y,s,a)=>{
  const [less,same,more]=[-20,0,20].map(q=>patch(frame,x,y,w*s,h*s,n,m,undefined,a+q*DEGREE)).map(q=>q?dot(q,original):0)
  return same-(less+more)/2
 }
 const clear=turn?worth(first,box.x,box.y,1,0):0
 let gain=0,seen=0
 if(turn&&clear<.015)throw Error(ROUND)
 let near=patch(first.small(),box.x/4,box.y/4,w/4,h/4,cn,cm),model=original.slice()
 const work=new Float32Array(n*m),coarse=new Float32Array(cn*cm)
 let {x,y}=box,s=1,a=0,vx=0,vy=0,va=0,missing=0,usual=.95
 const score=(frame,to,px,py,ps,pa)=>{
  const q=patch(frame,px,py,w*ps,h*ps,n,m,work,pa)
  return q?dot(q,to):-1
 }
 // The best place within `reach` pixels in steps of one, then between the pixels.
 function refine(frame,to,px,py,ps,reach,pa){
  let best={v:-2}
  const seen=new Map(),value=(a,b)=>{
   const key=a+','+b
   if(!seen.has(key))seen.set(key,score(frame,to,px+a,py+b,ps,pa))
   return seen.get(key)
  }
  for(let b=-reach;b<=reach;b++)for(let a=-reach;a<=reach;a++){const v=value(a,b);if(v>best.v)best={v,a,b}}
  const {a,b,v}=best
  return {v,x:px+a+top(value(a-1,b),v,value(a+1,b)),y:py+b+top(value(a,b-1),v,value(a,b+1))}
 }
 // The best angle around `pa`, in steps of `step` degrees and then between them.
 function twist(frame,to,px,py,ps,pa,step,reach){
  const values=Array.from({length:2*reach+3},(_,k)=>score(frame,to,px,py,ps,pa+(k-reach-1)*step*DEGREE))
  let k=1
  for(let i=2;i<=2*reach+1;i++)if(values[i]>values[k])k=i
  return pa+(k-reach-1+top(values[k-1],values[k],values[k+1]))*step*DEGREE
 }
 const next=frame=>{
  const little=frame.small(),wide=missing?1:0
  const guessX=x+vx,guessY=y+vy
  // While the part is hidden it may turn on or wait, so both are tried in turns.
  const guessA=missing%2?a:a+va*(missing+1)
  // The wide search looks a sixth of the picture around the expected place, and everywhere once the part is lost.
  const rx=wide?little.w:Math.ceil(Math.max(little.w/6,w/8)),ry=wide?little.h:Math.ceil(Math.max(little.w/6,h/8))
  const spots=[{x:guessX,y:guessY,v:0}]
  if(near)for(let j=Math.max(0,Math.round(guessY/4)-ry),J=Math.min(little.h,Math.round(guessY/4)+ry);j<=J;j++)
   for(let i=Math.max(0,Math.round(guessX/4)-rx),I=Math.min(little.w,Math.round(guessX/4)+rx);i<=I;i++){
    const q=patch(little,i,j,w*s/4,h*s/4,cn,cm,coarse,guessA)
    if(!q)continue
    // Of two equal places the nearer one is right.
    const v=dot(q,near)-.15*Math.hypot(i*4-guessX,j*4-guessY)/frame.w
    const same=spots.findIndex((o,k)=>k&&Math.abs(o.x-i*4)<9&&Math.abs(o.y-j*4)<9)
    if(same>0){if(v>spots[same].v)spots[same]={x:i*4,y:j*4,v}}
    else if(spots.length<6)spots.push({x:i*4,y:j*4,v})
    else{const low=spots.reduce((l,o,k)=>k&&o.v<spots[l].v?k:l,1);if(v>spots[low].v)spots[low]={x:i*4,y:j*4,v}}
   }
  let found={v:-2}
  for(const o of spots){
   const r=refine(frame,model,o.x,o.y,s,3,guessA)
   r.v-=.15*Math.hypot(r.x-guessX,r.y-guessY)/frame.w
   if(r.v>found.v)found=r
  }
  let angle=guessA
  if(turn){
   angle=twist(frame,model,found.x,found.y,s,guessA,4,3)
   found=refine(frame,model,found.x,found.y,s,1,angle)
  }
  let v=score(frame,model,found.x,found.y,s,angle)
  // Something alike far away is only believed when it looks nearly the same.
  const far=Math.hypot((found.x-guessX)/w,(found.y-guessY)/h)>s
  // An object changes slowly. When it goes, what is behind it may look a little alike: that shows as a sudden drop.
  if(v<(far||missing?Math.max(.85,usual-.06):Math.max(.6,usual-.12))){missing++;vx=vy=0;return null}
  // The part as it was chosen has the last word while it is recognised, so that small errors do not add up.
  const anchor=refine(frame,original,found.x,found.y,s,2,angle),sure=anchor.v>.6
  if(sure)found=anchor
  if(turn)angle=twist(frame,sure?original:model,found.x,found.y,s,angle,3,1)
  // Size, from slightly smaller and larger boxes.
  const step=.04,[less,same,more]=[1-step,1,1+step].map(q=>score(frame,sure?original:model,found.x,found.y,s*q,angle))
  s=clamp(s*(1+step*(same>=less&&same>=more?top(less,same,more):more>less?1:-1)),.2,5)
  // The speed of turning is kept in full: while the part is hidden, less would fall behind with every frame.
  if(!missing){vx=.6*(found.x-x);vy=.6*(found.y-y);va+=.5*(angle-a-va)}
  if(turn)gain+=worth(frame,found.x,found.y,s,angle),seen++
  missing=0;x=found.x;y=found.y;a=angle
  v=score(frame,model,x,y,s,a)
  usual+=.05*(v-usual)
  // While something slides over the object the pattern waits, or it would learn what covers it.
  if(v>Math.max(.7,usual-.06)&&x>w*s*.3&&y>h*s*.3&&x<frame.w-w*s*.3&&y<frame.h-h*s*.3){
   const now=patch(frame,x,y,w*s,h*s,n,m,undefined,a)
   if(now){
    for(let k=0;k<model.length;k++)model[k]=model[k]*.92+now[k]*.08
    const f=1/Math.sqrt(dot(model,model));for(let k=0;k<model.length;k++)model[k]*=f
   }
   const wideNow=patch(little,x/4,y/4,w*s/4,h*s/4,cn,cm,undefined,a)
   if(wideNow)near=near?near.map((q,k)=>q*.92+wideNow[k]*.08):wideNow
  }
  return {x,y,s,a,v}
 }
 // How clear the angle was, against the first frame.
 next.angles=()=>({sum:gain/clear,seen})
 return next
}
// Rows [frame, x, y, size] in order, with the angle in degrees as a fifth number when `turn` is set. Following stops
// after a second without the part; a shorter gap is bridged.
async function follow(read,count,start,box,job={},report=()=>{},turn=false){
 const first=read(start),rows=[[start,box.x,box.y,1,...turn?[0]:[]]]
 const trackers=[]
 let done=0
 for(const way of [1,-1]){
  const next=tracker(first,box,turn);trackers.push(next)
  let missing=0
  for(let i=start+way;i>=0&&i<count;i+=way){
   if(job.cancel)throw Error('Đã hủy')
   const r=next(read(i))
   if(r){rows.push([i,r.x,r.y,r.s,...turn?[r.a/DEGREE]:[]]);missing=0}
   else if(++missing>FPS)break
   if(++done%10===0){report(done);await yieldNow()}
  }
 }
 // Around a plain ball the background is in the corners of the box and looks like an angle, but it does not turn with
 // the ball: then no angle is much better than another one.
 const seen=trackers.reduce((n,x)=>n+x.angles().seen,0)
 if(turn&&seen>=10&&trackers.reduce((n,x)=>n+x.angles().sum,0)<.6*seen)throw Error(ROUND)
 return rows.sort((a,b)=>a[0]-b[0])
}
// box has its middle and size as parts of the frame. at is the timeline time where it was drawn, from and to the time
// of the layer.
async function track({clips,opt,box,at,from,to,turn},dir,job,{render,ff,home}){
 for(const n of [box?.x,box?.y,box?.w,box?.h,at,from,to])if(!Number.isFinite(n))throw Error('Vùng chọn không hợp lệ.')
 if(to-from>LONGEST+.001)throw Error('Bám được tối đa '+LONGEST/60+' phút. Hãy rút ngắn hoặc tách lớp.')
 if(!(to-from>.1)||at<from-.01||at>to+.01)throw Error('Đặt đầu phát trong thời gian của lớp.')
 job.status='Bám vật thể · Chuẩn bị khung hình'
 const part=parts(clips,opt,from,to)
 const {music,loudness,captions,titles,layers,...rest}=opt
 await render(part.clips,{...rest,plain:true,music:'',fade:false,preview:true,draft:true,multitrack:true,previewIndex:part.index},dir,job)
 // The draft has a fixed place; it is taken away before the page can show it as the user's own.
 fs.renameSync(p.join(home,'Preview.mp4'),p.join(dir,'seen.mp4'))
 const [a,b]=Track.size(opt.ratio,480),k=SIDE/Math.max(a,b),w=4*Math.round(a*k/4),h=4*Math.round(b*k/4)
 const skip=Math.max(0,Math.round((from-part.at)*FPS)),length=Math.round((to-from)*FPS)
 // The picture of a draft may start a moment late, as its sound does; an export with layers starts at zero.
 await ff(['-i','seen.mp4','-an','-vf','setpts=PTS-STARTPTS,fps='+FPS+':start_time=0,trim=start_frame='+skip+':end_frame='+(skip+length)+',scale='+w+':'+h+':flags=area,format=gray','-fps_mode','passthrough','-f','rawvideo','seen.raw'],dir,job)
 const size=w*h,total=Math.floor(fs.statSync(p.join(dir,'seen.raw')).size/size)
 if(!total)throw Error('Lớp nằm ngoài video gốc.')
 const start=clamp(Math.round((at-from)*FPS),0,total-1),file=fs.openSync(p.join(dir,'seen.raw'))
 try{
  const read=i=>{const data=new Uint8Array(size);fs.readSync(file,data,0,size,i*size);return new Frame(data,w,h)}
  const area={x:clamp(box.x,0,1)*w,y:clamp(box.y,0,1)*h,w:clamp(box.w,.02,1)*w,h:clamp(box.h,.02,1)*h}
  const rows=await follow(read,total,start,area,job,frame=>{
   job.status='Bám vật thể · Khung hình '+frame+' / '+total
  },turn===true)
  return {
   samples:rows.map(([i,x,y,s,...a])=>[+(i/FPS).toFixed(4),+(x/w).toFixed(5),+(y/h).toFixed(5),+s.toFixed(4),...a.map(q=>+q.toFixed(3))]),
   start:+(start/FPS).toFixed(4),length:total/FPS
  }
 }finally{fs.closeSync(file)}
}
module.exports={track,follow,parts,joint,Frame}

'use strict'
// Editing rules of the layer timeline that need no page. Every function returns new data and leaves its input alone.
;(()=>{
 const node=typeof module!=='undefined'
 const {slice,cutAt,sourceAt}=node?require('./timeline.js'):window.Segments
 const Motion=node?require('./motion.js'):window.Motion
 const Ramp=node?require('./ramp.js'):window.Ramp
 const Moves=node?require('./moves.js'):window.Moves
const Sound=()=>node?require('./sound.js'):window.Sound
 const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
 const end=l=>l.at+l.duration
 const SHORT=.1,STILL=2
 const media=l=>l.kind==='video'||l.kind==='audio'
 // Actions at the playhead apply to the selected layers, or to every layer under it when nothing is selected.
 const targets=(layers,uids,t)=>layers.filter(l=>!l.locked&&(!uids.size||uids.has(l.uid))&&t>l.at+.001&&t<end(l)-.001)

 // Layer groups. `group` is an id shared by at least two layers; a group of one is no group.
 const groupOf=l=>typeof l?.group==='string'&&/^[\w-]{1,40}$/.test(l.group)?l.group:''
 // The groups of a project: id to the uids of its members, in layer order.
 function groups(layers){
  const all=new Map()
  for(const l of layers){const id=groupOf(l);if(id)all.set(id,[...all.get(id)||[],l.uid])}
  // An opened compound (compound.js) stays a group with one layer, or its look would be forgotten.
  for(const [id,uids] of all)if(uids.length<2&&!id.startsWith('c-'))all.delete(id)
  return all
 }
 const members=(layers,uid)=>groups(layers).get(groupOf(layers.find(l=>l.uid===uid)))||[uid]
 // The uids together with everything that is grouped with one of them.
 const expand=(layers,uids)=>new Set([...uids].flatMap(uid=>members(layers,uid)))
 const ungrouped=l=>{const {group,...rest}=l;return rest}
 function tidy(layers){
  const all=groups(layers)
  return layers.map(l=>{
   // Without its path a layer no longer follows anything.
   if(('follow' in l||'grow' in l||'spin' in l)&&!l.keys?.length){const {follow,grow,spin,...rest}=l;l=rest}
   return 'group' in l&&!all.has(groupOf(l))?ungrouped(l):l
  })
 }
 // Puts the unlocked layers among `uids` into one new group. Returns `layers` itself when that changes nothing.
 function group(layers,uids,newId){
  const picked=new Set(layers.filter(l=>uids.has(l.uid)&&!l.locked).map(l=>l.uid))
  if(picked.size<2)return layers
  const now=[...groups(layers).values()]
  if(now.some(m=>m.length===picked.size&&m.every(uid=>picked.has(uid))))return layers
  const id=newId()
  return tidy(layers.map(l=>picked.has(l.uid)?{...l,group:id}:l))
 }
 function ungroup(layers,uids){
  const hit=new Set(layers.filter(l=>uids.has(l.uid)&&!l.locked&&groupOf(l)).map(l=>l.uid))
  return hit.size?tidy(layers.map(l=>hit.has(l.uid)?ungrouped(l):l)):layers
 }
 // Copies of several members are a new group of their own; a lone copy belongs to none.
 function regroup(copies,newId){
  const old=groups(copies),ids=new Map([...old.keys()].map(id=>[id,newId()]))
  return copies.map(l=>ids.has(l.group)?{...l,group:ids.get(l.group)}:'group' in l?ungrouped(l):l)
 }
 function union(spans){
  const out=[]
  for(const [a,b] of [...spans].sort((x,y)=>x[0]-y[0])){
   const last=out.at(-1)
   if(last&&a<=last[1]+1e-6)last[1]=Math.max(last[1],b)
   else out.push([a,b])
  }
  return out
 }
 // "Khép khoảng trống". `removed` lists {kind,from,to} of the time that was deleted or trimmed away. For each kind,
 // the part of that time which no remaining layer of the same kind covers is a gap, and every unlocked layer of that
 // kind moves left by the gap time lying before its start. Other kinds and locked layers never move.
 function close(layers,removed){
  const gaps=new Map()
  for(const kind of new Set(removed.map(r=>r.kind))){
   let free=union(removed.filter(r=>r.kind===kind).map(r=>[r.from,r.to]))
   for(const [a,b] of union(layers.filter(l=>l.kind===kind).map(l=>[l.at,end(l)])))
    free=free.flatMap(([x,y])=>b<=x||a>=y?[[x,y]]:[[x,a],[b,y]].filter(([m,n])=>n-m>1e-6))
   gaps.set(kind,free)
  }
  return layers.map(l=>{
   if(l.locked)return l
   const shift=(gaps.get(l.kind)||[]).reduce((sum,[a,b])=>sum+Math.max(0,Math.min(b,l.at)-a),0)
   return shift>1e-6?{...l,at:Math.max(0,l.at-shift)}:l
  })
 }
 function remove(layers,uids,ripple){
  const gone=l=>uids.has(l.uid)&&!l.locked
  const rest=layers.filter(l=>!gone(l))
  return tidy(ripple?close(rest,layers.filter(gone).map(l=>({kind:l.kind,from:l.at,to:end(l)}))):rest)
 }
 // A group that is split as a whole becomes two: everything of it after t forms a new group. When only some
 // members are selected, both pieces stay in the group.
 function split(layers,uids,t,newId){
  const hit=new Set(targets(layers,uids,t).filter(l=>t-l.at>=SHORT&&end(l)-t>=SHORT)),made=[]
  const out=layers.flatMap(l=>{
   if(!hit.has(l))return [l]
   const [left,right]=cutAt(l,t-l.at)
   right.uid=newId()
   made.push(right.uid)
   return [left,right]
  })
  for(const uidsOf of groups(layers).values()){
   const whole=layers.filter(l=>uidsOf.includes(l.uid))
   if(!whole.some(l=>hit.has(l))||uids.size&&!uidsOf.every(uid=>uids.has(uid)))continue
   const id=newId()
   for(const l of whole)if(!hit.has(l)&&!l.locked&&l.at>=t-.001)out[out.indexOf(l)]={...l,group:id}
   for(const l of out)if(made.includes(l.uid)&&l.group===groupOf(whole[0]))l.group=id
  }
  return {layers:tidy(out),made}
 }
 // side 'left' removes what is before the playhead, 'right' what is after it.
 function trim(layers,uids,t,side,ripple){
  const left=side==='left'
  const hit=new Set(targets(layers,uids,t).filter(l=>(left?end(l)-t:t-l.at)>=SHORT))
  const out=layers.map(l=>!hit.has(l)?l:left?slice(l,t-l.at,l.duration):slice(l,0,t-l.at))
  return ripple?close(out,[...hit].map(l=>({kind:l.kind,from:left?l.at:t,to:left?t:end(l)}))):out
 }
 // Moves the unlocked selected layers together and keeps all of them inside [0,span].
 function move(layers,uids,delta,span){
  const moving=layers.filter(l=>uids.has(l.uid)&&!l.locked)
  if(!moving.length)return layers
  const d=clamp(delta,-Math.min(...moving.map(l=>l.at)),Math.max(0,span-Math.max(...moving.map(end))))
  return layers.map(l=>moving.includes(l)?{...l,at:Math.max(0,l.at+d)}:l)
 }
 // Ctrl+drag: copies of the unlocked layers among `uids`, moved together by `delta`. The originals stay.
 function copyMove(layers,uids,delta,span,newId){
  const next=duplicate(layers,new Set(layers.filter(l=>uids.has(l.uid)&&!l.locked).map(l=>l.uid)),span,newId)
  return {layers:move(next.layers,new Set(next.made),delta,span),made:next.made}
 }
 // "[" and "]": the unlocked layers with something before, or after, t.
 const beside=(layers,t,side)=>layers.filter(l=>!l.locked&&(side==='left'?l.at<t-.001:end(l)>t+.001)).map(l=>l.uid)
 // The in/out range of the finished timeline. Anything unusable means the whole of it.
 function cleanRange(r,span){
  if(!Number.isFinite(r?.from)||!Number.isFinite(r.to))return null
  const from=clamp(r.from,0,span),to=clamp(r.to,0,span)
  return to-from>SHORT-1e-6?{from,to}:null
 }
 // I and O put one end at t. The other goes back to the edge of the timeline when it is no longer beyond it.
 function setRange(r,side,t,span){
  const start=side==='from',next={...cleanRange(r,span)||{from:0,to:span},[side]:start?clamp(t,0,Math.max(0,span-SHORT)):clamp(t,Math.min(SHORT,span),span)}
  if(next.to-next.from<SHORT-1e-6)next[start?'to':'from']=start?span:0
  return cleanRange(next,span)
 }
 // A dragged end of a clean range stops short of the other one.
 const dragRange=(r,side,t,span)=>cleanRange({...r,[side]:side==='from'?clamp(t,0,r.to-SHORT):clamp(t,r.from+SHORT,span)},span)
 // Layers end with the main video. Returns null for a layer that would start after it.
 const fit=(l,span)=>l.at>span-SHORT+1e-6?null:end(l)>span+1e-6?slice(l,0,span-l.at):l
 function paste(items,t,span,newId){
  const base=Math.min(...items.map(l=>l.at))
  return regroup(items.map(l=>fit({...structuredClone(l),uid:newId(),locked:false,at:t+l.at-base},span)).filter(Boolean),newId)
 }
 function duplicate(layers,uids,span,newId){
  const made=regroup(layers.filter(l=>uids.has(l.uid)).map(l=>fit({...structuredClone(l),uid:newId(),locked:false},span)).filter(Boolean),newId)
  return {layers:[...layers,...made],made:made.map(l=>l.uid)}
 }
 // Fields that say what a layer is and when it plays. Everything else is its look, so new fields are copied too.
 const own=['uid','kind','id','at','duration','offset','text','alpha','speed','ramp','reverse','locked','hidden','beats','volKeys','words','group','sticker','over','inside']
 // An adjustment of everything and one that hides an area do not take each other's look: the area would be gone.
 const family=l=>l.kind==='text'||l.kind==='subtitle'?'text':l.kind==='audio'?'sound':l.kind==='adjust'?['circle','rect'].includes(l.area?.shape)?'area':'adjust':'picture'
 function pasteLook(layers,uids,source){
  return layers.map(l=>{
   if(!uids.has(l.uid)||l.locked||family(l)!==family(source))return l
   const next={}
   for(const key of own)if(key in l)next[key]=l[key]
   for(const [key,value] of Object.entries(source))if(!own.includes(key))next[key]=structuredClone(value)
   // The whole effect, also when the source is a piece of a longer layer.
   if(next.act){const {from,span,...act}=next.act;next.act=act}
   if(next.keys?.some(k=>k.t>next.duration))next.keys=Motion.cut(next,0,next.duration)
   return next
  })
 }
 // Changes the length and keeps the frame shown at the start.
 function resize(l,duration){
  if(duration<=l.duration)return slice(l,0,duration,true)
  const next={...l,duration}
  if(l.act)next.act=Moves.stretch(l,0,duration)
  if(media(l))Object.assign(next,Ramp.part(l,0,duration))
  return next
 }
 // What changes when the layer gets a file of its own that holds just the part it shows, starting at zero.
 function ownSource(l,id){
  const from=l.offset||0,next={id,offset:0}
  if(l.volKeys?.length){
   const later=l.volKeys.filter(k=>k.t>from)
   // Points before the start still shaped the volume there, so that value is kept as a point.
   next.volKeys=[...(later.length<l.volKeys.length?[{t:0,v:Sound().envelope(l,l.reverse?l.duration:0)}]:[]),...later.map(k=>({...k,t:k.t-from}))]
  }
  return next
 }
 // Swaps the source and keeps the rest. The length shrinks only when the new source is too short.
 function replaceSource(l,m){
  const kind=m.image?'image':m.video?'video':'audio'
  let next={...l,kind,id:m.id}
  // Beats and volume points are times in the old source.
  delete next.beats;delete next.volKeys;delete next.alpha;delete next.sticker;delete next.inside
  if(m.alpha)next.alpha=true
  if(kind==='image'){delete next.ramp;return {...next,offset:0,speed:1,reverse:false}}
  // With a curve a short source is used up at another moment, and what is shown until then keeps its speeds.
  const curve=l.kind!=='image'&&Ramp.along(l),span=l.duration*(l.speed||1)
  if(curve&&m.len<span)next=slice(next,0,l.reverse?l.duration-curve.out(span-m.len):curve.out(m.len))
  const speed=next.speed||1,duration=Math.min(next.duration,m.len/speed)
  if(!curve&&duration<l.duration){
   next.duration=duration
   if(next.keys?.length)next.keys=Motion.cut(l,0,duration)
  }
  next.offset=clamp(l.kind==='image'?0:l.offset||0,0,Math.max(0,m.len-duration*speed))
  return next
 }
 // Splits the video at t, holds the frame shown there for two seconds and continues the video after it.
 function freeze(layers,uid,t,still,span,newId){
  const l=layers.find(x=>x.uid===uid),local=clamp(t-l.at,0,l.duration)
  const head=local>=SHORT,tail=l.duration-local>=SHORT,at=head?t:l.at
  // With a piece on both sides this is a cut; otherwise the video stays whole and keeps both its ends.
  const [before,after]=head&&tail?cutAt(l,local):head?[slice(l,0,local),null]:[null,{...l}]
  const {keys,speed,ramp,reverse,offset,volume,muted,beats,volKeys,alpha,fadeIn,animIn,fadeOut,animOut,animLoop,follow,...look}=l
  const image={...look,...Motion.pose(l,local),uid:newId(),kind:'image',id:still,at,duration:Math.min(STILL,span-at),offset:0,speed:1,reverse:false,keys:[],transition:''}
  const rest=after&&fit({...after,uid:head?newId():l.uid,at:at+image.duration},span)
  return {layers:layers.flatMap(x=>x===l?[before,image,rest].filter(Boolean):[x]),made:image.uid}
 }
 // Timeline times of the beats of a sound layer. `beats` holds times in the source file.
 function beatTimes(l){
  if(l.kind!=='audio'||!Array.isArray(l.beats))return []
  const out=[]
  for(const beat of l.beats.slice(0,20000)){
   const shown=Ramp.localTime(l,Number(beat))
   if(shown>=-1e-6&&shown<=l.duration+1e-6)out.push(l.at+shown)
  }
  return out.sort((a,b)=>a-b)
 }
 const colour=/^#[0-9a-f]{6}$/i
 function cleanMarkers(list){
  return (Array.isArray(list)?list:[]).filter(m=>m&&Number.isFinite(+m.t))
   .map(m=>({t:Math.max(0,+m.t),label:String(m.label??'').slice(0,60),color:colour.test(m.color)?m.color:'#ffd166'}))
   .sort((a,b)=>a.t-b.t)
 }
 // Adds a marker at t, or removes the one already there.
 function toggleMarker(list,t,near=.05){
  const rows=cleanMarkers(list),i=rows.findIndex(m=>Math.abs(m.t-t)<near)
  if(i<0)return cleanMarkers([...rows,{t:Math.round(t*1000)/1000}])
  rows.splice(i,1)
  return rows
 }
 const nextMarker=(list,t)=>{const rows=cleanMarkers(list);return (rows.find(m=>m.t>t+.001)||rows[0])?.t}
 function beatPoints(layers,markers,span){
  const all=[...cleanMarkers(markers).map(m=>m.t),...layers.filter(l=>!l.hidden).flatMap(beatTimes)].filter(t=>t<=span+1e-6).sort((a,b)=>a-b)
  return all.filter((t,i)=>!i||t-all[i-1]>.001)
 }
 // Lays the selected pictures and videos one after another, each from one beat or marker to the next.
 function beatLayout(layers,uids,points,assets,span){
  const items=layers.filter(l=>uids.has(l.uid)&&!l.locked&&(l.kind==='image'||l.kind==='video')).sort((a,b)=>a.at-b.at)
  const placed=new Map()
  let i=items.length?points.findIndex(p=>p>=items[0].at-.001):-1
  for(const l of items){
   if(i<0||points[i]>span-SHORT)break
   const start=points[i]
   let next=points.findIndex((p,j)=>j>i&&p-start>=SHORT)
   let duration=Math.min(next<0?start+l.duration:points[next],span)-start
   if(l.kind==='video'){
    const m=assets.find(a=>a.id===l.id)
    if(m?.len)duration=Math.min(duration,Ramp.localTime(l,l.reverse?0:m.len))
   }
   placed.set(l,{...resize(l,duration),at:start})
   i=next
  }
  return {layers:layers.map(l=>placed.get(l)||l),count:placed.size}
 }
 const api={groups,members,expand,tidy,group,ungroup,targets,close,remove,split,trim,move,fit,paste,duplicate,pasteLook,family,resize,replaceSource,ownSource,freeze,beatTimes,beatPoints,beatLayout,cleanMarkers,toggleMarker,nextMarker,sourceAt,copyMove,beside,cleanRange,setRange,dragRange}
 if(node)module.exports=api;else window.Edits=api
})()

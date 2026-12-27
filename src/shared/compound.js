'use strict'
// Compound clips ("clip ghép"): layers baked into one see-through video, which keeps them in `inside` so that they can be
// opened again. While open they are a group whose id starts with "c-", and d.compounds[id] keeps the look of the clip.
;(()=>{
 const node=typeof module!=='undefined'
 // Looked up when used: the AI Clips page only needs used().
 const uses=()=>node?{Edits:require('./edits.js'),Motion:require('./motion.js'),Moves:require('./moves.js'),Look:require('./look.js')}:window
 const MAX=5
 const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v)
 const kids=l=>Array.isArray(l?.inside?.layers)?l.inside.layers.filter(object):null
 // How many compounds lie in one another.
 const depth=(layers,left=MAX+1)=>left?layers.reduce((n,l)=>kids(l)?Math.max(n,1+depth(kids(l),left-1)):n,0):0
 // The media that layers need, also those inside compounds.
 function used(layers,out=new Set()){
  for(const l of Array.isArray(layers)?layers:[]){
   if(!object(l))continue
   for(const id of [l.id,l.lut])if(id)out.add(id)
   used(l.inside?.layers,out)
  }
  return out
 }
 // Why these layers cannot be baked so that what is see-through stays right, or ''.
 function refusal(layers){
  const {Look,Moves}=uses()
  if(depth(layers)>=MAX)return 'Clip ghép chỉ lồng được tối đa '+MAX+' cấp.'
  for(const l of layers){
   if(l.hidden)continue
   if((l.kind==='image'||l.kind==='video')&&Look.spec(l).blend)return 'Clip ghép chưa giữ được chế độ hòa trộn. Đổi lớp đó về “Bình thường” hoặc bỏ nó khỏi phần chọn.'
   if(l.kind!=='adjust')continue
   if(Moves.clean(l))return 'Clip ghép chưa làm được hiệu ứng động. Bỏ lớp hiệu ứng động khỏi phần chọn.'
   const s=Look.spec(l)
   if(s.mosaic||s.blur||s.sharpen||s.vignette&&!Look.area(l))return 'Trong clip ghép, lớp điều chỉnh chỉ đổi được màu. Bỏ lớp che mờ, làm nét hoặc tối viền khỏi phần chọn.'
  }
  return ''
 }
 // The opened compound that all of these layers belong to, or ''.
 function teamOf(rows,compounds,uids){
  const ids=new Set(rows.filter(l=>uids.has(l.uid)).map(l=>l.group)),[id]=ids
  return ids.size===1&&id&&object(compounds)&&Object.hasOwn(compounds,id)&&object(compounds[id])?id:''
 }
 // What a new compound takes: the unlocked layers among `uids`, or all of the opened compound they belong to.
 // It starts on a frame, so that layers that start between two frames keep the frames they are shown on.
 function plan(rows,compounds,uids,fps=30){
  const {Edits}=uses(),team=teamOf(rows,compounds,uids)
  const members=rows.filter(l=>team?l.group===team:uids.has(l.uid)&&!l.locked)
  if(!members.length)return {error:'Chọn lớp chưa khóa để ghép.'}
  if(team&&members.some(l=>l.locked))return {error:'Mở khóa mọi lớp trong nhóm rồi ghép lại.'}
  if(team&&rows.some(l=>l.group&&compounds[l.group]?.layer?.group===team))return {error:'Ghép lại clip ghép bên trong trước.'}
  const entry=team?compounds[team]:null
  const start=Math.floor(Math.min(...members.map(l=>l.at))*fps+1e-6)/fps,length=Math.max(...members.map(l=>l.at+l.duration))-start
  const layers=Edits.tidy(members.map(l=>{
   const x={...structuredClone(l),at:l.at-start}
   // Opening put them all in one group; the groups they had before come back.
   if(entry){delete x.group;if(object(entry.groups)&&Object.hasOwn(entry.groups,l.uid))x.group=entry.groups[l.uid]}
   return x
  }))
  const error=refusal(layers)
  return error?{error}:{team,members,entry,start,length,layers}
 }
 // Puts the compound, whose baked file is `id`, where the highest of its layers was.
 function close(rows,{members,entry,start,length,layers},id,span,newId){
  const {Edits,Motion}=uses(),keep=object(entry?.layer)?structuredClone(entry.layer):{}
  const outer={text:'',speed:1,reverse:false,volume:1,muted:false,hidden:false,x:.5,y:.5,scale:1,rotation:0,opacity:1,keys:[],fx:'',transition:'',brightness:0,contrast:1,saturation:1,
   ...keep,uid:newId(),kind:'video',id,alpha:true,at:start,offset:0,duration:length,locked:false,inside:{layers,duration:length}}
  // A voice inside still lowers the music.
  delete outer.lowersMusic
  if(layers.some(l=>l.lowersMusic===true&&!l.hidden&&!l.muted))outer.lowersMusic=true
  const speed=Motion.num(outer.speed,.25,4,1),offset=Motion.num(keep.offset,0,1e7,0),long=Motion.num(keep.duration,.001,1e7,0)
  const trimmed=!!entry&&(offset>.001||long*speed<entry.length-.001),fits=trimmed&&offset+long*speed<=length+.05
  if(fits){outer.offset=offset;outer.duration=long}
  else outer.duration=length/speed
  if(outer.keys?.some(k=>k.t>outer.duration))outer.keys=Motion.cut({...outer,duration:long},0,outer.duration)
  const made=Edits.fit(outer,span)||outer,top=Math.max(...members.map(l=>rows.indexOf(l)))
  const rest=rows.filter(l=>!members.includes(l))
  rest.splice(rows.slice(0,top).filter(l=>!members.includes(l)).length,0,made)
  return {layers:rest,made:made.uid,lost:trimmed&&!fits}
 }
 // Puts the layers of a compound back, whole, from where the clip starts. `cut` counts those that the video is too short for.
 function open(rows,uid,span,newId){
  const {Edits}=uses(),l=rows.find(x=>x.uid===uid),inner=kids(l)
  if(!inner?.length||l.locked)return null
  const team='c-'+newId(),groups={},made=[]
  let cut=0
  for(const {group,...raw} of inner.slice(0,500)){
   if(!(raw.duration>0))continue
   const x={...structuredClone(raw),uid:newId(),group:team,at:l.at+Math.max(0,+raw.at||0)},fitted=Edits.fit(x,span)
   if(group)groups[x.uid]=group
   if(fitted!==x)cut++
   if(fitted)made.push(fitted)
  }
  const {id,inside,uid:old,alpha,...layer}=l
  return {layers:rows.flatMap(x=>x===l?made:[x]),team,entry:{layer,length:inside.duration,groups},made:made.map(x=>x.uid),cut}
 }
 // Forgets the compounds whose group is gone. One that lies inside another keeps that one as well.
 function prune(d){
  if(!d.compounds)return
  const live=new Set((d.layers||[]).map(l=>l.group))
  for(const id of live){const up=d.compounds[id]?.layer?.group;if(up)live.add(up)}
  const kept=Object.entries(d.compounds).filter(([id])=>live.has(id))
  if(kept.length)d.compounds=Object.fromEntries(kept)
  else delete d.compounds
 }
 const holds=(rows,leaves)=>rows.some(l=>leaves(l)||!!kids(l)&&holds(kids(l),leaves))
 // Compounds whose picture or sound has something that `leaves` names are taken apart, so that it can be left out.
 // shortcut: they start whole from the start of the clip, its own look and trimmed start are not kept; bake them again
 // on the server if templates need that.
 function unpack(layers,leaves){
  const {Edits}=uses()
  return layers.flatMap(l=>{
   const inner=kids(l)
   if(!inner||!holds(inner,leaves))return [l]
   return unpack(inner.flatMap(x=>Edits.fit({...x,at:l.at+(+x.at||0)},l.at+l.duration)||[]),leaves)
  })
 }
 const api={MAX,depth,used,refusal,teamOf,plan,close,open,prune,unpack}
 if(node)module.exports=api;else window.Compound=api
})()

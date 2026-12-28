'use strict'
// Keeping the voice or the music of a layer, or of a clip of the main video, as sound layers of their own.
;(()=>{
 const node=typeof module!=='undefined'
 const Edits=node?require('../shared/edits.js'):window.Edits
 const names={voice:'Giọng nói',bed:'Nhạc nền'}
 const other=part=>part==='voice'?'bed':'voice'
 // The two sounds of a finished job as assets of the project.
 const assets=(made,name)=>Object.entries(names).map(([key,label])=>({...made[key],name:label+' · '+name,enabled:false}))
 // What the job was made from. A layer that differs afterwards does not take the result.
 const mark=l=>JSON.stringify([l.id,l.offset||0,l.at,l.duration,l.speed||1,!!l.reverse,l.ramp])
 // A sound layer that plays the sound `id` where and how layer l plays its own.
 const carried=['at','duration','speed','ramp','reverse','volume','volKeys','fadeIn','fadeOut','pan','voice','denoise','enhance','keepPitch','level','hidden','group']
 function sound(l,id,uid){
  const from={...l,...Edits.ownSource(l,id)}
  const layer={uid,kind:'audio',id,offset:0,muted:false,locked:false,x:.5,y:.5,scale:.4,rotation:0,opacity:1,keys:[]}
  for(const key of carried)if(from[key]!==undefined)layer[key]=structuredClone(from[key])
  return layer
 }
 // Changes layer l of rows. made: the job's result. part: 'voice' or 'bed'; rest keeps the other one too.
 function apply(rows,l,made,part,rest,newId){
  const parts=rest?[part,other(part)]:[part]
  if(l.kind==='video'){
   rows.push(...parts.map(key=>sound(l,made[key].id,newId())))
   l.muted=true
   return
  }
  // A sound layer gets the chosen part as its source. Beats are times in the source, which now starts where it did.
  const before=structuredClone(l),own=key=>{
   const next=Edits.ownSource(before,made[key].id)
   if(before.beats)next.beats=before.beats.map(t=>t-(before.offset||0)).filter(t=>t>=0)
   return next
  }
  Object.assign(l,own(part))
  if(rest)rows.push({...structuredClone(before),...own(other(part)),uid:newId()})
 }
 // Why a clip of the main video cannot be separated: its sound layer has to line up with it without any mapping.
 function refuse(c,m,plan){
  if(!m||m.a===false)return 'Đoạn này không có tiếng để tách.'
  if(!(c.volume>0))return 'Đoạn này đang tắt tiếng. Tăng âm lượng gốc rồi thử lại.'
  if(plan.ramp)return 'Chưa tách được đoạn dùng đường cong tốc độ. Hãy chuyển về tốc độ đều 1×.'
  if(plan.speed!==1)return 'Chỉ tách được đoạn ở tốc độ 1×.'
  if(plan.gaps.length)return 'Chưa tách được đoạn có phần đã cắt bỏ ở giữa vì tiếng sẽ lệch hình.'
  return ''
 }
 // The sound layers that stand in for a clip that starts at `at` and lasts `duration` on the timeline.
 function clipSounds(c,made,at,duration,part,rest,newId){
  const l={at,duration,speed:1,reverse:false,volume:c.volume}
  return (rest?[part,other(part)]:[part]).map(key=>sound(l,made[key].id,newId()))
 }
 // Runs the job and waits for its two sounds. say receives the progress.
 async function run(id,offset,length,say){
  if(!await Projects.flush())throw Error('Chưa lưu được dự án.')
  // shortcut: a reload during the job loses its result, resume it as "Chống rung" does if that happens often.
  const job=await api('run',{mode:'stems',id,offset,length})
  for(;;){
   const r=await api('status')
   sameJob(r,job)
   window.resourceProgress?.(r)
   if(r.error)throw Error(r.error)
   if(!r.busy)return r.result
   say(r.status||'Đang xử lý…')
   await new Promise(ok=>setTimeout(ok,350))
  }
 }
 const exported={assets,mark,apply,refuse,clipSounds,run}
 if(node)module.exports=exported;else window.Stems=exported
})()

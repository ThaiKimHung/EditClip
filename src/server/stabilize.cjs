'use strict'
// "Chống rung": writes a steadier copy of a whole video. Every frame keeps its time stamp and the sound is left
// as it is, so the cuts, captions and keys of the project stay valid on the copy.
const fs=require('node:fs'),p=require('node:path'),{spawn}=require('node:child_process'),{randomUUID}=require('node:crypto')
const platform=require('./platform.cjs')
// zoom (%) hides the borders that moving the picture uncovers. smoothing is in frames, reach is for deshake.
const strengths={
 light:{shakiness:4,smoothing:10,zoom:2,reach:16},
 medium:{shakiness:7,smoothing:20,zoom:5,reach:32},
 strong:{shakiness:10,smoothing:45,zoom:9,reach:48}
}
// Whether this FFmpeg has the vidstab filters; asked once.
const found={}
async function hasVidstab(run){
 found.vidstab??=/vidstabtransform/.test(await run('ffmpeg',['-hide_banner','-filters']))
 return found.vidstab
}
// Runs FFmpeg in the temp folder, reporting how far it is in hundredths of the video. The transform file is named without a path, because
// a Windows path cannot be written inside a filter string safely.
function pass(args,dir,job,seconds,report){
 if(job.cancel)throw Error('Đã hủy')
 return new Promise((ok,no)=>{
  const child=job.child=spawn(platform.tool('ffmpeg'),['-hide_banner','-nostdin','-loglevel','error','-y','-progress','pipe:1','-nostats','-protocol_whitelist','file,pipe',...args],{cwd:dir,windowsHide:true})
  let error=''
  child.stdout.setEncoding('utf8').on('data',text=>{
   const at=[...text.matchAll(/out_time_us=(\d+)/g)].at(-1)
   if(at&&at[1]>0)report(Math.min(100,Math.ceil(at[1]/1e4/seconds)))
  })
  child.stderr.setEncoding('utf8').on('data',text=>error=(error+text).slice(-800))
  child.on('error',no).on('close',(code,signal)=>{job.child=null;code!==0||job.cancel?no(Error(job.cancel?'Đã hủy':error||'ffmpeg lỗi '+(code??signal))):ok()})
 })
}
async function stabilize({id,strength},dir,job,{probe,media,run,ff}){
 const level=Object.hasOwn(strengths,strength)?strengths[strength]:strengths.medium
 const source=media(id),meta=await probe(source,job)
 if(!meta.video||meta.image)throw Error('Chỉ chống rung được video.')
 const input=['-i',source],even='crop=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p'
 const video=['-map','0:v:0','-fps_mode','passthrough']
 // The page shows "frame / total" as a progress bar.
 const total=100
 let filter
 if(await hasVidstab(run)){
  job.status='Chống rung · Phân tích chuyển động của cả video'
  await pass([...input,...video,'-vf',even+',vidstabdetect=shakiness='+level.shakiness+':result=shake.trf','-f','null','-'],dir,job,meta.len,frame=>{
   job.status='Chống rung · Bước 1, phân tích cả video (%) '+frame+' / '+total
  })
  filter='vidstabtransform=input=shake.trf:smoothing='+level.smoothing+':zoom='+level.zoom+':optzoom=0:interpol=bicubic'
 }else{
  const k=1+level.zoom/100
  filter='deshake=rx='+level.reach+':ry='+level.reach+",scale=w='2*round(iw*"+k+"/2)':h='2*round(ih*"+k+"/2)',crop=w='2*round(iw/"+k+"/2)':h='2*round(ih/"+k+"/2)'"
 }
 job.status='Chống rung · Tạo video mới'
 // MP4 takes the sound of an MP4 unchanged; the sound of a WebM has to be encoded again.
 const sound=/\.mp4$/i.test(source)?['-c:a','copy']:['-c:a','aac','-b:a','192k']
 await pass([...input,...video,'-map','0:a:0?','-vf',even+','+filter,'-c:v','libx264','-preset','veryfast','-crf','18',...sound,'-movflags','+faststart','steady.mp4'],dir,job,meta.len,frame=>{
  job.status='Chống rung · Bước cuối, tạo video mới (%) '+frame+' / '+total
 })
 await ff(['-i','steady.mp4','-frames:v','1','-vf','scale=300:-2','steady.jpg'],dir,job)
 const made=randomUUID()+'.mp4',file=media(made)
 const result={...await probe(p.join(dir,'steady.mp4'),job),id:made,stable:{id,strength:Object.keys(strengths).find(x=>strengths[x]===level)}}
 // Only finished files reach the media folder; a cancelled or failed job leaves nothing behind.
 fs.renameSync(p.join(dir,'steady.jpg'),file+'.jpg')
 fs.renameSync(p.join(dir,'steady.mp4'),file)
 return result
}
module.exports={stabilize,found}

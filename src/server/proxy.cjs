'use strict'
// The light copies of "Bản xem nhẹ": Media/<id>.proxy.mp4, longer side 960, every frame at its own time. Only the
// preview plays them; exports and analyses read the originals.
const fs=require('node:fs'),p=require('node:path')
const {friendly}=require('../shared/track.js')
const fit="scale=w='if(gte(iw,ih),trunc(min(960,iw)/2)*2,-2)':h='if(gte(iw,ih),-2,trunc(min(960,ih)/2)*2)'"

// Copies are made one at a time in their own lane, not in the job slot: nobody has to wait for one to export. None
// starts while busy() and the encoder runs below normal priority, so a job that starts meanwhile comes first.
module.exports=function({home,media,probe,ff,busy}){
 let making=null
 const failed=new Set()
 const file=id=>media(id)+'.proxy.mp4'
 async function make(id,job){
  const source=media(id),meta=await probe(source,job)
  if(!meta.video||meta.image)throw Error('Chỉ video mới có bản xem nhẹ.')
  const dir=fs.mkdtempSync(p.join(home,'tmp-'))
  try{
   await ff(['-copyts','-i',source,'-map','0:v:0','-map','0:a:0?','-fps_mode','passthrough','-enc_time_base','-1','-vf',fit+',format=yuv420p',
    '-c:v','libx264','-preset','veryfast','-crf','26','-g','15',...(/\.mp4$/i.test(source)?['-c:a','copy']:['-c:a','aac','-b:a','128k']),
    '-movflags','+faststart','light.mp4'],dir,job)
   // Only a finished copy gets the name the preview looks for.
   fs.renameSync(p.join(dir,'light.mp4'),file(id))
  }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})}
 }
 // The copy to send, noted as used so that the automatic cleanup keeps it; null when there is none.
 function serve(id){
  const path=file(id),stat=fs.statSync(path,{throwIfNoEntry:false})
  if(!stat)return null
  if(Date.now()-stat.atimeMs>36e5)try{fs.utimesSync(path,new Date(),stat.mtimeMs/1000)}catch{}
  return path
 }
 // Says which of these videos have their copy, and starts one of the missing ones.
 function want(ids){
  if(!Array.isArray(ids)||ids.length>500)throw Error('Danh sách video không hợp lệ')
  const ready=ids.filter(id=>fs.existsSync(file(id)))
  const next=ids.find(id=>!ready.includes(id)&&!failed.has(id)&&fs.existsSync(media(id)))
  if(next&&!making&&!busy()){
   const job=making={id:next,background:true}
   job.done=make(next,job).catch(e=>{
    // A copy that cannot be made is not tried again until the service restarts.
    if(!job.cancel){failed.add(next);console.error('Bản xem nhẹ:',friendly(e,true))}
   }).finally(()=>making=null)
  }
  return {ready,making:making?.id||null,failed:ids.filter(id=>!ready.includes(id)&&(failed.has(id)||!fs.existsSync(media(id))))}
 }
 function stop(){
  if(making){making.cancel=true;making.child?.kill()}
 }
 return {want,serve,stop,file,busy:()=>!!making,done:()=>making?.done}
}

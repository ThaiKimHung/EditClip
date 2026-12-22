'use strict'
const fs=require('node:fs'),p=require('node:path'),{pipeline}=require('node:stream/promises')
const {variant}=require('./channels.cjs')
const reserve=2**30
const playable=['h264','vp8','vp9','av1']

// Joins channels, folder watching and the queues. projects is a getter because the queues need plan() first.
module.exports=function({channels,projects,media,probe,ff}){
 let importing=0
 const presets=()=>projects().presets()
 function chosen(list){
  if(list===undefined||list===null)return []
  if(!Array.isArray(list)||list.length>20)throw Error('Danh sách kênh không hợp lệ')
  const ids=[...new Set(list)]
  for(const id of ids)channels.get(id)
  return ids
 }
 // One job per channel. Transcripts and features are cached beside the source, so only the first job pays for them.
 function add(pid,{inputs,opt,channels:list}){
  const ids=chosen(list),jobs=projects().queue(pid)
  if(!opt||typeof opt!=='object'||Array.isArray(opt))throw Error('Tùy chọn không hợp lệ')
  const {channelId,...base}=opt
  if(!ids.length)return jobs.change({action:'add',inputs,opt:base})
  let duplicates=0,result
  for(const id of ids){
   result=jobs.change({action:'add',inputs,opt:{...base,channelId:id}})
   duplicates+=result.duplicates
  }
  return {...result,duplicates}
 }
 // Runs inside the job: picks the preset for the channel, then returns the options to analyse and render with.
 async function plan({source,opt},j,run){
  const channel=channels.get(opt.channelId)
  // A preset saved before caption styles existed means the original look, not the style of the page.
  const {captionStyle,...plainCaptions}=opt
  const build=({preset,reason,warnings},type=null)=>({
   opt:{...variant({...(preset?plainCaptions:opt),...preset?.options,rolls:opt.rolls||[]},channel),preset:preset?.name||opt.preset||''},
   about:{channel:channel.name,platform:channel.platform,preset:preset?.name||null,type,reason,warnings}
  })
  if(opt.manual)return build({preset:null,reason:'Thiết lập chọn thủ công',warnings:[]})
  const pick=features=>channels.resolve({channelId:channel.id,features,presets:presets()})
  const first=pick(null)
  if(!Object.keys(channel.presets).some(type=>type!=='general'))return build(first)
  const clips=[{id:source}],meta=await probe(media(source))
  const lines=(await run({mode:'speech',opt:{lang:build(first).opt.lang},clips},j))[source]
  let found=null
  // Telling a conversation apart needs face tracks, which only the scene analysis produces.
  if(channel.presets.podcast)found=await run({mode:'viral',opt:structuredClone(build(first).opt),clips},j)
  const second=pick({duration:meta.len,lines,tracks:(found?.items||[]).map(x=>x.track).filter(Boolean)})
  return {...build(second,second.type),found:second.preset?.id===first.preset?.id?found:null}
 }
 // Channels removed after the folder was added are skipped, so the others keep working.
 function remaining(list=[]){
  if(list.length)channels.ready()
  const all=new Set(channels.list().channels.map(x=>x.id)),left=list.filter(id=>all.has(id))
  if(list.length&&!left.length)throw Error('Các kênh của thư mục này đã bị xóa. Hãy chọn lại kênh.')
  return left
 }
 async function copy(file,temp,job){
  await pipeline(fs.createReadStream(file,{highWaterMark:1<<20}),async function*(chunks){
   for await(const chunk of chunks){
    if(job.cancel)throw Error('Đã hủy')
    yield chunk
   }
  },fs.createWriteStream(temp))
 }
 async function ingest({file,name,pid,options,key,job={}}){
  projects().open(pid);remaining(options.channels)
  importing++
  try{
   const before=fs.statSync(file),meta=await probe(file,job)
   if(!meta.video||meta.image)throw Error('Tệp không có hình')
   const ext=p.extname(name).slice(1).toLowerCase(),direct=['mp4','webm'].includes(ext)&&playable.includes(meta.codec)
   // Named after the content, so repeating an import after a crash reuses the same file and its caches.
   const id=key.slice(0,32).replace(/^(.{8})(.{4})(.{4})(.{4})/,'$1-$2-$3-$4-')+'.'+(direct?ext:'mp4')
   const target=media(id),temp=target+'.import.new'
   if(!fs.existsSync(target))try{
    const disk=fs.statfsSync(p.dirname(target))
    if(disk.bavail*disk.bsize<before.size+reserve)throw Error('Ổ đĩa không đủ chỗ để nhập video')
    if(direct)await copy(file,temp,job)
    else await ff(['-i',file,'-vf','scale=trunc(iw/2)*2:trunc(ih/2)*2','-c:v','libx264','-pix_fmt','yuv420p','-preset','veryfast','-c:a','aac','-f','mp4',temp],undefined,job)
    const after=fs.statSync(file)
    if(after.size!==before.size||after.mtimeMs!==before.mtimeMs||direct&&fs.statSync(temp).size!==before.size)throw Error('Tệp thay đổi trong khi nhập')
    fs.renameSync(temp,target)
   }catch(e){fs.rmSync(temp,{force:true});throw e}
   if(!fs.existsSync(target+'.jpg'))await ff(['-i',target,'-frames:v','1','-vf','scale=300:-2',target+'.jpg'],undefined,job).catch(()=>{})
   if(job.cancel)throw Error('Đã hủy')
   // The project may have been archived while a large file was copied.
   projects().open(pid)
   const list=remaining(options.channels),{duplicates}=add(pid,{inputs:[{id,name,key}],opt:options.opt,channels:list})
   return {duplicate:duplicates>=Math.max(1,list.length)}
  }catch(e){
   // ffprobe and ffmpeg report a locked source as plain text, so open it here to get a code the watcher can retry on.
   if(!job.cancel)await fs.promises.open(file,'r').then(handle=>handle.close())
   throw e
  }finally{importing--}
 }
 function folder(pid,{opt,channels:list}){
  projects().open(pid)
  if(!opt||typeof opt!=='object'||Array.isArray(opt))throw Error('Tùy chọn không hợp lệ')
  return {opt,channels:chosen(list)}
 }
 return {add,plan,ingest,folder,presets,busy:()=>importing>0}
}

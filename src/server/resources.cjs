'use strict'
const fs=require('node:fs'),p=require('node:path'),os=require('node:os')
const {execFile}=require('node:child_process'),{createHash}=require('node:crypto')
const source=/^([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.(?:mp4|mov|webm|mkv|mp3|wav|m4a|ogg))\.(.+)$/i
const generated=/^(?:(?:vi|en|zh|ja|ko|auto)\.words-v[12]\.json(?:\.part-\d+)?|(?:focus-v[67]-(?:5|10)|silence[12])-\d+\.\d{3}-\d+\.\d{3}\.json|features-v[23]\.json|[a-f0-9]{16}\.(?:e5|post\.json)|[a-f0-9]{20}\.titles\.json)$/

function cpuTime(){
 let idle=0,total=0
 for(const {times} of os.cpus()){
  idle+=times.idle
  total+=Object.values(times).reduce((a,b)=>a+b,0)
 }
 return {idle,total}
}
function gpus(){
 const exe=process.platform==='win32'?p.join(process.env.SystemRoot||'C:/Windows','System32','nvidia-smi.exe'):'/usr/bin/nvidia-smi'
 return new Promise(resolve=>execFile(exe,['--query-gpu=utilization.gpu,memory.used,memory.total','--format=csv,noheader,nounits'],{windowsHide:true,timeout:2000},(err,out)=>{
  if(err)return resolve([])
  resolve(out.trim().split(/\r?\n/).map(line=>{
   const [load,used,total]=line.split(',').map(v=>/^\d+$/.test(v.trim())?Number(v):null)
   return {load,used,total}
  }))
 }))
}
function files(dir,visit){
 if(!fs.lstatSync(dir,{throwIfNoEntry:false})?.isDirectory())return
 for(const name of fs.readdirSync(dir)){
  const file=p.join(dir,name),stat=fs.lstatSync(file,{throwIfNoEntry:false})
  if(stat&&!stat.isSymbolicLink())visit(file,name,stat)
 }
}
function size(dir){
 let bytes=0
 files(dir,(file,name,stat)=>{bytes+=stat.isDirectory()?size(file):stat.size})
 return bytes
}

module.exports=function({home,busy}){
 const media=p.join(home,'Media')
 let previous=cpuTime(),sample=null,stamp=0,pending
 function stats(){
  if(pending)return pending
  if(sample&&Date.now()-stamp<1500)return sample
  const next=cpuTime(),delta=next.total-previous.total
  const cpu=delta>0?Math.max(0,Math.min(100,Math.round(100*(1-(next.idle-previous.idle)/delta)))):null
  previous=next
  pending=gpus().then(gpu=>{
   stamp=Date.now()
   return sample={cpu,total:os.totalmem(),free:os.freemem(),gpu}
  }).finally(()=>{pending=null})
  return pending
 }
 function inventory(){
  const entries=[],hash=createHash('sha256')
  let sources=0,cache=0,temp=0
  files(media,(file,name,stat)=>{
   if(!stat.isFile())return
   const parts=name.match(source)
   if(parts&&generated.test(parts[2])&&stat.nlink===1&&fs.lstatSync(p.join(media,parts[1]),{throwIfNoEntry:false})?.isFile()){
    entries.push({name,size:stat.size})
    cache+=stat.size
    hash.update(JSON.stringify([name,stat.size,stat.mtimeMs,stat.ino]))
   }else if(parts&&parts[2].endsWith('.new'))temp+=stat.size
   else sources+=stat.size
  })
  return {sources,cache,temp,entries,token:hash.digest('hex')}
 }
 function storage(){
  const data=inventory()
  files(p.join(home,'Projects'),(file,name,stat)=>{if(stat.isFile()&&name.endsWith('.mp4'))data.temp+=stat.size})
  files(home,(file,name,stat)=>{
   if(stat.isDirectory()&&/^tmp-[a-zA-Z0-9]{6}$/.test(name))data.temp+=size(file)
   if(stat.isFile()&&/^Preview(?:-[a-z0-9-]+)?\.mp4$/i.test(name))data.temp+=stat.size
  })
  return {...data,renders:size(p.join(home,'Renders')),busy:busy()}
 }
 function clean({token}){
  if(busy())throw Error('Hãy chờ các tác vụ kết thúc trước khi dọn cache.')
  // Only remove rediscovered, unchanged sidecars. No path comes from the client.
  const data=inventory()
  if(token!==data.token)throw Error('Cache đã thay đổi. Hãy tải lại danh sách.')
  for(const {name} of data.entries)fs.unlinkSync(p.join(media,name))
  return storage()
 }
 return {stats,storage,clean}
}



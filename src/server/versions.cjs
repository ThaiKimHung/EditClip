'use strict'
// Snapshots of a project's data in Projects/<id>.versions/. Each file is one line of JSON that describes it,
// followed by the gzipped data, so a list only has to read the first bytes of each file.
const fs=require('node:fs'),p=require('node:path'),zlib=require('node:zlib'),{createHash,randomBytes}=require('node:crypto')
const HOUR=3600000,DAY=24*HOUR,EVERY=10*60000,AHEAD=60000
// Automatic snapshots are thinned by age and by these limits. The ones the user saved stay until deleted.
const AUTO=60,NAMED=50,BYTES=150*2**20,HEAD=4096,LARGEST=200*2**20
const pattern=/^\d{13}-[0-9a-f]{8}$/
const sorted=(k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(x=>[x,v[x]])):v
// The fields the server or a single request adds do not count as a change of the project.
const content=({_revision,_export,_save,...data})=>JSON.stringify(data,sorted)
const label=name=>String(name??'').replace(/\s+/g,' ').trim().slice(0,60)
const count=list=>Array.isArray(list)?list.length:0
// Windows scanners hold new files for a moment.
function move(from,to){
 for(let wait=20;;wait*=2)try{return fs.renameSync(from,to)}
 catch(e){
  if(wait>160||!['EBUSY','EPERM','EACCES'].includes(e.code))throw e
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,wait)
 }
}

module.exports=function({dir,now=Date.now}){
 const folder=id=>p.join(dir,id+'.versions')
 function file(id,version){
  if(typeof version!=='string'||!pattern.test(version))throw Error('Không tìm thấy phiên bản')
  return p.join(folder(id),version+'.ver')
 }
 function names(id){
  let found
  try{found=fs.readdirSync(folder(id))}catch(e){if(e.code==='ENOENT')return [];throw e}
  return found.filter(n=>n.endsWith('.ver')&&pattern.test(n.slice(0,-4))).map(n=>n.slice(0,-4)).sort().reverse()
 }
 function header(path){
  const fd=fs.openSync(path,'r')
  try{
   const bytes=fs.fstatSync(fd).size,buffer=Buffer.alloc(Math.min(HEAD,bytes))
   fs.readSync(fd,buffer,0,buffer.length,0)
   const end=buffer.indexOf(10),row=JSON.parse(buffer.toString('utf8',0,end))
   // A file that was cut short is not offered.
   if(end<0||row?.v!==1||!Number.isFinite(row.at)||end+1+row.packed!==bytes)throw Error('Unreadable snapshot')
   return {at:row.at,name:label(row.name),kept:row.kept===true,clips:+row.clips||0,layers:+row.layers||0,hash:row.hash,bytes,start:end+1}
  }finally{fs.closeSync(fd)}
 }
 // Newest first. Files that cannot be read are left alone and left out.
 function rows(id){
  return names(id).flatMap(version=>{
   try{return [{version,...header(file(id,version))}]}catch{return []}
  })
 }
 function store(id,meta,packed){
  fs.mkdirSync(folder(id),{recursive:true})
  const version=String(meta.at).padStart(13,'0')+'-'+randomBytes(4).toString('hex'),target=file(id,version),temp=target+'.new'
  try{
   fs.writeFileSync(temp,Buffer.concat([Buffer.from(JSON.stringify({v:1,...meta,packed:packed.length})+'\n'),packed]))
   move(temp,target)
  }catch(e){
   try{fs.rmSync(temp,{force:true})}catch{}
   throw e
  }
  return version
 }
 // Every one of the last two hours, then one an hour for a day and one a day, up to the limits. Age alone deletes
 // nothing, and it counts from the last snapshot before the newest: neither a pause of months nor a wrong clock
 // may thin out what is there at once. Snapshots from a time when the clock was ahead make room first.
 function prune(id){
  const seen=new Set(),auto=rows(id).filter(row=>!row.kept),past=auto.filter(row=>row.at<=now()+AHEAD)
  const time=Math.min(now(),past[1]?past[1].at+EVERY:Infinity)
  let kept=0,bytes=0
  for(const row of [...past,...auto.filter(row=>!past.includes(row))]){
   const age=time-row.at
   const bucket=age<2*HOUR?row.version:age<DAY?'h'+Math.floor(row.at/HOUR):new Date(row.at).toDateString()
   if(!seen.has(bucket)&&kept<AUTO&&(!kept||bytes+row.bytes<=BYTES)){
    seen.add(bucket);kept++;bytes+=row.bytes
   }else try{fs.rmSync(file(id,row.version),{force:true})}catch{}
  }
 }
 function add(id,data,{kept=false,name=''}={}){
  const text=content(data),hash=createHash('sha256').update(text).digest('hex')
  const list=rows(id),last=list.find(row=>row.at<=now()+AHEAD),same=last?.hash===hash
  name=label(name)
  if(same&&(!kept||last.kept&&(!name||name===last.name)))return {version:last.version,same:true}
  if(kept&&list.filter(x=>x.kept).length>=NAMED)throw Error('Đã đủ '+NAMED+' phiên bản lưu tay. Xóa bớt rồi lưu tiếp.')
  const version=store(id,{at:now(),name,kept,clips:count(data.clips),layers:count(data.layers),hash},zlib.gzipSync(text,{level:4}))
  // Saving the newest automatic snapshot by hand turns it into the saved one.
  if(same&&!last.kept)try{fs.rmSync(file(id,last.version),{force:true})}catch{}
  prune(id)
  return {version,same:false}
 }
 // Snapshots taken on the way must never make the save, relink or restore itself fail.
 const failed=new Map()
 function guard(id,data){
  try{add(id,data);failed.delete(id)}
  catch(e){failed.set(id,now());console.error('Phiên bản:',e.message)}
 }
 return {
  // Before a save: the previous data, unless a snapshot was taken or tried a short while ago.
  auto(id,data){
   if(!data.assets?.length&&!data.layers?.length)return
   try{
    const last=names(id).map(x=>Number(x.slice(0,13))).find(at=>at<=now()+AHEAD)
    if(now()-last<EVERY||Math.abs(now()-(failed.get(id)??-Infinity))<60000)return
   }catch(e){return console.error('Phiên bản:',e.message)}
   guard(id,data)
  },
  before:guard,
  keep:(id,data,name)=>add(id,data,{kept:true,name}),
  list:id=>rows(id).map(({hash,start,...row})=>row),
  read(id,version){
   const path=file(id,version)
   if(!fs.existsSync(path))throw Error('Không tìm thấy phiên bản')
   try{
    const {start}=header(path)
    const data=JSON.parse(zlib.gunzipSync(fs.readFileSync(path).subarray(start),{maxOutputLength:LARGEST}).toString('utf8'))
    if(!Array.isArray(data.assets)||!Array.isArray(data.clips))throw Error('Invalid data')
    return {data,at:Number(version.slice(0,13))}
   }catch{throw Error('Phiên bản này bị hỏng, không khôi phục được.')}
  },
  remove(id,version){fs.rmSync(file(id,version),{force:true})}
 }
}

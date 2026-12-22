'use strict'
const fs=require('node:fs'),p=require('node:path')

const states=['done','skipped','cancelled','error']
const numbers=['created','started','ended','waitMs','runMs','attempt','clips','bytes']
const flags=['gpu','cached']
const labels=['name','preset','channel','platform','error']
// A drive, UNC or file: prefix, or two separators in a row of segments. Swallows the rest of the line because paths may contain spaces.
const paths=/(?:file:\/|[a-z]:[\\/]|\\\\|[^\s"'<>|\\/]*[\\/](?=[^\\/\s][^\\/\r\n]*[\\/]))(?:(?!:\s)[^\r\n"<>|])*/gi

const redact=text=>text.replace(paths,'[đường dẫn]').replace(/\s+/g,' ').trim()
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v)
const isId=v=>typeof v==='string'&&v.length>0&&v.length<=100&&!/[\\/\u0000-\u001f]/.test(v)
const time=v=>Number.isFinite(v)&&v>0?v:null
const count=(v,min)=>Number.isSafeInteger(v)&&v>=min?v:null
const flag=v=>typeof v==='boolean'?v:null
const label=(v,max)=>typeof v==='string'&&v.trim().slice(0,max)||null
const span=(a,b)=>a!==null&&b!==null&&b>=a?b-a:null
const at=row=>row.ended??row.started??row.created
const order=(a,b)=>at(a)-at(b)||(a.runId<b.runId?-1:a.runId>b.runId?1:0)
const fail=message=>{throw Object.assign(Error(message),{input:true})}
const failure=e=>({ok:false,error:e.input?e.message:'Không đọc hoặc ghi được lịch sử xử lý'+(e.code?' ('+e.code+')':'')})

function position(rows,target){
 let low=0,high=rows.length
 while(low<high){
  const mid=(low+high)>>1
  if(order(rows[mid],target)<0)low=mid+1
  else high=mid
 }
 return low
}
function parse(line){
 let raw
 try{raw=JSON.parse(line)}catch{return null}
 if(!object(raw)||!isId(raw.runId)||!isId(raw.jobId)||!isId(raw.pid)||!states.includes(raw.state))return null
 const row={runId:raw.runId,jobId:raw.jobId,pid:raw.pid,state:raw.state}
 for(const key of labels)row[key]=typeof raw[key]==='string'?raw[key]:null
 for(const key of numbers)row[key]=Number.isFinite(raw[key])&&raw[key]>=0?raw[key]:null
 for(const key of flags)row[key]=flag(raw[key])
 return at(row)===null?null:row
}
function bounds({from,to}){
 for(const value of [from,to])if(value!==undefined&&value!==null&&!Number.isFinite(value))fail('Khoảng thời gian không hợp lệ')
 return row=>(from===undefined||from===null||at(row)>=from)&&(to===undefined||to===null||at(row)<=to)
}
function timing(rows){
 const values=rows.map(r=>r.runMs).filter(v=>v!==null).sort((a,b)=>a-b),n=values.length
 return {
  count:n,unknown:rows.length-n,
  average:n?Math.round(values.reduce((a,b)=>a+b,0)/n):null,
  median:n?Math.round((values[(n-1)>>1]+values[n>>1])/2):null
 }
}
function total(rows,key){
 let sum=null,unknown=0
 for(const row of rows){
  if(row[key]!==null)sum=(sum??0)+row[key]
  else if(row.state==='done'||(key==='bytes'&&row.clips>0))unknown++
 }
 return {total:sum,unknown}
}
function metrics(rows){
 const tally=Object.fromEntries(states.map(s=>[s,0]))
 for(const row of rows)tally[row.state]++
 const finished=tally.done+tally.skipped+tally.error,done=rows.filter(r=>r.state==='done')
 return {
  total:rows.length,states:tally,
  errorRate:finished?tally.error/finished:null,
  runMs:{
   cached:timing(done.filter(r=>r.cached===true)),
   uncached:timing(done.filter(r=>r.cached===false)),
   unknown:timing(done.filter(r=>r.cached===null))
  },
  bytes:total(rows,'bytes'),
  clips:total(rows,'clips')
 }
}
function group(rows,key){
 const groups=new Map()
 for(const row of rows){
  if(!groups.has(row[key]))groups.set(row[key],[])
  groups.get(row[key]).push(row)
 }
 return Array.from(groups,([value,members])=>({[key]:value,...metrics(members)}))
}

module.exports=function({home}){
 const file=p.join(home,'History.jsonl'),renders=p.join(home,'Renders')
 let index=null

 function load(){
  if(index)return index
  let text=''
  try{text=fs.readFileSync(file,'utf8')}catch(e){if(e.code!=='ENOENT')throw e}
  const rows=[],runs=new Map(),attempts=new Map()
  let skipped=0
  for(const line of text.split('\n')){
   if(!line.trim())continue
   const row=parse(line)
   if(!row){skipped++;continue}
   if(runs.has(row.runId))continue
   runs.set(row.runId,row)
   rows.push(row)
   remember(attempts,row)
  }
  rows.sort(order)
  return index={rows,runs,attempts,skipped}
 }
 function remember(attempts,row){
  const key=row.pid+'/'+row.jobId
  attempts.set(key,Math.max(attempts.get(key)||0,row.attempt||1))
 }
 function append(row){
  const fd=fs.openSync(file,'a+')
  try{
   const {size}=fs.fstatSync(fd),last=Buffer.alloc(1)
   if(size)fs.readSync(fd,last,0,1,size-1)
   // A crash may have left half a line. Never glue the next row onto it.
   fs.writeFileSync(fd,(size&&last[0]!==10?'\n':'')+JSON.stringify(row)+'\n')
  }finally{fs.closeSync(fd)}
 }
 function outputBytes(names,archive){
  if(names===undefined||names===null)return null
  if(!Array.isArray(names))fail('Danh sách tệp xuất không hợp lệ')
  const all=archive===undefined||archive===null?names:[...names,archive]
  for(const name of all)if(typeof name!=='string'||!name||name==='.'||name.includes('..')||/[\\/:\u0000]/.test(name))fail('Tên tệp xuất không hợp lệ')
  let bytes=0
  for(const name of new Set(all)){
   try{
    const stat=fs.lstatSync(p.join(renders,name))
    if(!stat.isFile())return null
    bytes+=stat.size
   }catch{return null}
  }
  return bytes
 }
 function build(entry,attempts){
  const {jobId,pid,state,names}=entry
  if(!isId(jobId)||!isId(pid))fail('Thiếu mã tác vụ hoặc mã dự án')
  if(!states.includes(state))fail('Chỉ ghi lịch sử cho tác vụ đã kết thúc')
  const created=time(entry.created),started=time(entry.started),ended=time(entry.ended)
  if((ended??started??created)===null)fail('Thiếu mốc thời gian')
  const bytes=outputBytes(names,entry.archive)
  // Redact before cutting, keeping the end of the message where the cause usually is.
  const error=state==='error'&&typeof entry.error==='string'&&redact(entry.error.slice(-2000)).slice(-200)||null
  return {
   runId:entry.runId,jobId,pid,
   name:label(typeof entry.name==='string'?entry.name.split(/[\\/]/).pop():null,160),
   preset:label(entry.preset,60),channel:label(entry.channel,60),platform:label(entry.platform,30),
   state,created,started,ended,
   waitMs:span(created,started),runMs:span(started,ended),
   attempt:count(entry.attempt,1)??(attempts.get(pid+'/'+jobId)||0)+1,
   clips:count(entry.clips,0)??(Array.isArray(names)?names.length:null),
   bytes,gpu:flag(entry.gpu),cached:flag(entry.cached),error
  }
 }

 function record(entry){
  try{
   if(!object(entry)||!isId(entry.runId))fail('Thiếu mã lượt chạy')
   const {rows,runs,attempts}=load()
   const found=runs.get(entry.runId)
   if(found)return {ok:true,added:false,row:{...found}}
   const row=build(entry,attempts)
   try{append(row)}
   // The file may hold part of the row, so read it again next time.
   catch(e){index=null;throw e}
   rows.splice(position(rows,row),0,row)
   runs.set(row.runId,row)
   remember(attempts,row)
   return {ok:true,added:true,row:{...row}}
  }catch(e){return failure(e)}
 }
 function list(query={}){
  try{
   const {pid,state,preset,before}=query,within=bounds(query)
   const limit=Math.max(1,Math.min(500,Math.floor(Number(query.limit??50))||50))
   let cursor=null
   if(before!==undefined&&before!==null){
    const parts=typeof before==='string'&&before.match(/^(\d+(?:\.\d+)?):(.+)$/)
    if(!parts)fail('Con trỏ trang không hợp lệ')
    cursor={ended:Number(parts[1]),runId:parts[2]}
   }
   const {rows,skipped}=load(),items=[]
   let next=null
   for(let i=(cursor?position(rows,cursor):rows.length)-1;i>=0;i--){
    const row=rows[i]
    if((pid!==undefined&&row.pid!==pid)||(state!==undefined&&row.state!==state)||(preset!==undefined&&row.preset!==preset)||!within(row))continue
    if(items.length===limit){
     const last=items[limit-1]
     next=at(last)+':'+last.runId
     break
    }
    items.push({...row})
   }
   return {ok:true,items,next,skipped}
  }catch(e){return failure(e)}
 }
 function summary(query={}){
  try{
   const {pid}=query,within=bounds(query)
   const {rows,skipped}=load()
   const selected=rows.filter(r=>(pid===undefined||r.pid===pid)&&within(r))
   return {ok:true,skipped,...metrics(selected),byPreset:group(selected,'preset'),byChannel:group(selected,'channel')}
  }catch(e){return failure(e)}
 }
 function clear({before}={}){
  const temp=file+'.new'
  try{
   if(!Number.isFinite(before))fail('Cần chọn mốc thời gian để xóa lịch sử')
   index=null
   const {rows,skipped}=load()
   const kept=rows.slice(position(rows,{ended:before,runId:''}))
   const removed=rows.length-kept.length
   if(removed||skipped){
    try{
     fs.writeFileSync(temp,kept.map(row=>JSON.stringify(row)+'\n').join(''))
     fs.renameSync(temp,file)
    }catch(e){
     try{fs.rmSync(temp,{force:true})}catch{}
     throw e
    }
    index=null
   }
   return {ok:true,removed,kept:kept.length,dropped:skipped}
  }catch(e){return failure(e)}
 }
 return {record,list,summary,clear}
}
module.exports.redact=redact

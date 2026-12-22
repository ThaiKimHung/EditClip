'use strict'
const fs=require('node:fs'),p=require('node:path'),{randomUUID,createHash}=require('node:crypto')
const {task,media,home,out}=require('./engine.cjs'),Auto=require('../shared/auto.js'),{write}=require('./store.cjs')
const ranks={high:0,normal:1,low:2}
const rank=x=>ranks[x.priority]??1
// Priority, then the latest 'first' request, then the oldest item. Used to choose between project queues.
const order=(a,b)=>rank(a)-rank(b)||(b.bumped||0)-(a.bumped||0)||(a.created||0)-(b.created||0)
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v)
const sorted=(k,v)=>object(v)?Object.fromEntries(Object.keys(v).sort().map(x=>[x,v[x]])):v
const stable=v=>JSON.stringify(v,sorted)
// The preset name is only a label and does not change what gets rendered.
// An unset caption style is left out, so work done before that choice existed is still recognised.
const hash=({preset,captionStyle,...opt}={})=>createHash('sha256').update(stable(captionStyle?{...opt,captionStyle}:opt)).digest('hex')
const clock=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')
const minute=v=>Number.isInteger(v)&&v>=0&&v<1440
const freeSpace=()=>{const s=fs.statfsSync(out);return s.bavail*s.bsize}
function check(j){if(j.cancel)throw Error('Đã hủy')}

module.exports=function(isBusy,file=p.join(home,'Queue.json'),wake,deps={}){
 const {run=task,now=Date.now,free=freeSpace,onRun,plan}=deps
 const db=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{paused:false,items:[],presets:[]}
 let current=null,timer=null
 const save=()=>write(file,db)
 const kick=()=>(wake||pump)()
 const limits=()=>({gpu:true,background:false,minFreeGB:0,...db.limits})
 // One checkpoint per job. The name must never look like a project file.
 const side=id=>file.replace(/\.json$/,'')+'.job-'+String(id).replace(/[^\w-]/g,'_')+'.ckpt.json'
 function drop(id){
  for(const name of [side(id),side(id)+'.new'])try{fs.rmSync(name,{force:true})}catch{}
 }
 for(const item of db.items){
  if(item.state==='running'){item.state='queued';db.paused=true;item.info='Đã ngắt, bấm tiếp tục để chạy lại'}
  else if(['done','skipped'].includes(item.state))drop(item.id)
 }
 function fingerprint(item){
  let stat
  try{stat=fs.statSync(media(item.source))}catch{throw Error('Thiếu tệp nguồn')}
  return {source:item.source,size:stat.size,mtime:stat.mtimeMs,options:hash(item.opt)}
 }
 function restore(item,mark){
  try{
   const data=JSON.parse(fs.readFileSync(side(item.id),'utf8'))
   if(data.v===1&&stable(data.fingerprint)===stable(mark)&&Array.isArray(data.warnings)
    &&data.items.every(c=>c.id===item.source&&Number.isFinite(c.start)&&Number.isFinite(c.end))
    &&data.outputs.every(x=>x===null||/^Clip-[0-9A-Za-z-]+\.mp4$/.test(x.name)))return data
  }catch{}
  drop(item.id)
  return null
 }
 function inWindow({from,to}){
  const date=new Date(now()),m=date.getHours()*60+date.getMinutes()
  return from<to?m>=from&&m<to:m>=from||m<to
 }
 function lowDisk(gb){
  try{return free()<gb*2**30}catch{return false}
 }
 const pick=()=>db.items.reduce((best,x)=>x.state==='queued'&&!(x.notBefore>now())&&(!best||rank(x)<rank(best))?x:best,null)
 function waiting(){
  if(db.paused||!db.items.some(x=>x.state==='queued'))return null
  const window=db.schedule,{minFreeGB}=limits()
  if(window&&!inWindow(window))return 'Ngoài khung giờ xử lý '+clock(window.from)+'–'+clock(window.to)
  if(minFreeGB&&lowDisk(minFreeGB))return 'Ổ đĩa còn dưới '+minFreeGB+' GB trống, sẽ tự thử lại'
  return pick()?null:'Đang chờ đến giờ hẹn'
 }
 function later(ms){
  clearTimeout(timer)
  timer=setTimeout(kick,ms)
  timer.unref()
 }
 // The item this queue would start now. Arms a timer when queued items have to wait.
 function next(){
  clearTimeout(timer)
  if(db.paused||!db.items.some(x=>x.state==='queued'))return null
  if(!waiting())return pick()
  const due=db.items.filter(x=>x.state==='queued'&&x.notBefore>now()).map(x=>x.notBefore-now())
  later(Math.max(20,Math.min(30000,...due)))
  return null
 }
 function status(){
  return {paused:db.paused,items:db.items.map(({opt,bumped,key,requeued,...item})=>({...item,priority:item.priority||'normal',notBefore:item.notBefore??null,attempt:item.attempt||0,channelId:opt.channelId||null,progress:item.id===current?.id?[current.batch,current.status].filter(Boolean).join(' · '):'',preset:opt.preset||'Tùy chỉnh',min:opt.min})),presets:db.presets,schedule:db.schedule||null,limits:limits(),waiting:waiting()}
 }
 function report(item,names,archive,gpu,cached){
  if(!onRun)return
  try{
   const {preset,channelId}=item.opt,{channel,platform,preset:used}=item.about||{}
   Promise.resolve(onRun({run:randomUUID(),job:item.id,name:item.name,preset:used||preset||'Tùy chỉnh',channelId:channelId||null,channel:channel||null,platform:platform||null,
    state:item.state,created:item.requeued??item.created??null,started:item.started,ended:item.ended,attempt:item.attempt,names:[...names],archive,gpu,cached,
    error:item.state==='error'?item.info:null})).catch(()=>{})
  }catch{}
 }
 async function pump(){
  if(current)return
  const item=next()
  if(!item||isBusy())return
  const j=current={id:item.id,status:'Chuẩn bị'},{gpu,background}=limits()
  if(!gpu)j.gpu=false
  if(background)j.background=true
  const previous={...item}
  item.state='running';item.started=now();item.attempt=(item.attempt||0)+1;delete item.bumped
  // Nothing starts unless the running state is on disk.
  try{save()}catch{db.items[db.items.indexOf(item)]=previous;current=null;later(30000);return}
  let cached=false,names=[],archive=null,unsafe=false
  try{
   const {source,name}=item,mark=fingerprint(item)
   let data=restore(item,mark)
   // Losing the checkpoint only costs time after a crash, so it must not fail the job.
   const keep=()=>{try{write(side(item.id),data)}catch{unsafe=true}}
   cached=!!data
   if(!data){
    // A channel job resolves its options once and keeps them, so editing the channel cannot change a half-finished job.
    const made=plan&&item.opt.channelId?await plan({source,opt:structuredClone(item.opt)},j,run):{opt:item.opt}
    check(j)
    const found=made.found||await run({mode:'viral',opt:structuredClone(made.opt),clips:[{id:source}]},j)
    data={v:1,fingerprint:mark,opt:made.opt,about:made.about,items:found.items,warnings:[...found.warnings,...made.about?.warnings||[]],outputs:[]}
    keep()
   }
   check(j)
   const opt=structuredClone(data.opt||item.opt)
   if(data.about)item.about={...data.about,min:opt.min??55};else delete item.about
   const good=data.items.filter(c=>c.score>=Number(opt.min??55)),fits=good.filter(c=>!opt.maxSeconds||c.end-c.start<=opt.maxSeconds)
   const clips=fits.map(c=>Auto.clip(c,opt,name))
   if(clips.length){
    const reserve=(i,row)=>{data.outputs[i]=row;keep()}
    const result=await run({mode:'batch',clips,opt:{...opt,viral:true},resume:{rows:data.outputs,reserve}},j)
    check(j)
    item.result=result;names=result.names;archive=result.archive||null
    item.state='done';item.info='Đã xuất '+names.length+' clip'
   }else{item.state='skipped';item.info=good.length?'Các cảnh đạt điểm đều dài hơn '+opt.maxSeconds+' giây':'Không có cảnh đạt '+(opt.min??55)+' điểm'}
   if(clips.length&&fits.length<good.length)item.info+=' • Bỏ '+(good.length-fits.length)+' cảnh dài hơn '+opt.maxSeconds+' giây'
   if(data.warnings.length)item.info+=' • '+data.warnings.join(' / ')
   if(unsafe)item.info+=' • Không lưu được điểm khôi phục'
  }catch(e){item.state=j.cancel?'cancelled':'error';item.info=String(e.message).slice(-420)}
  item.ended=now();current=null
  // The checkpoint goes only after the final state is on disk.
  try{save();if(['done','skipped'].includes(item.state))drop(item.id)}catch{}
  report(item,names,archive,j.gpu??null,cached)
  setImmediate(kick)
 }
 function schedule(request,item){
  const {id,notBefore,window}=request,timed='notBefore' in request,windowed='window' in request
  if(id!==undefined&&!item)throw Error('Không tìm thấy tác vụ')
  if(!timed&&!windowed||timed&&!item)throw Error('Lịch không hợp lệ')
  if(timed&&notBefore!==null&&!(Number.isSafeInteger(notBefore)&&notBefore>=0&&notBefore<=8.64e15))throw Error('Giờ hẹn không hợp lệ')
  if(windowed&&window!==null&&!(object(window)&&minute(window.from)&&minute(window.to)&&window.from!==window.to))throw Error('Khung giờ không hợp lệ')
  if(timed){if(notBefore===null)delete item.notBefore;else item.notBefore=notBefore}
  if(windowed)db.schedule=window&&{from:window.from,to:window.to}
 }
 function limit(request){
  const changes={}
  for(const key of ['gpu','background','minFreeGB'])if(request[key]!==undefined)changes[key]=request[key]
  const {gpu=true,background=false,minFreeGB=0}=changes
  if(!Object.keys(changes).length||typeof gpu!=='boolean'||typeof background!=='boolean'||!Number.isFinite(minFreeGB)||minFreeGB<0||minFreeGB>100000)throw Error('Giới hạn tài nguyên không hợp lệ')
  db.limits={...limits(),...changes}
 }
 function change(request){
  const {action,id,inputs,opt}=request
  const item=db.items.find(x=>x.id===id),removed=[]
  let duplicates
  if(action==='add'){
   if(!Array.isArray(inputs)||!inputs.length)throw Error('Chưa chọn video')
   if(!object(opt))throw Error('Tùy chọn không hợp lệ')
   const options=hash(opt),rows=[]
   for(const x of inputs){
    if(!x||!fs.existsSync(media(x.id)))throw Error('Thiếu tệp nguồn')
    const key=x.key??undefined
    if(key!==undefined&&(typeof key!=='string'||!key||key.length>200))throw Error('Mã nhận dạng tệp không hợp lệ')
    const twin=[...db.items,...rows].some(y=>(y.source===x.id||key&&y.key===key)&&(['queued','running'].includes(y.state)||key&&y.state==='done')&&hash(y.opt)===options)
    if(!twin)rows.push({id:randomUUID(),name:String(x.name),source:x.id,...(key&&{key}),opt:structuredClone(opt),state:'queued',created:now()})
   }
   duplicates=inputs.length-rows.length
   db.items.push(...rows)
  }else if(action==='pause')db.paused=true
  else if(action==='resume')db.paused=false
  else if(action==='preset'){
   const name=String(request.name||'').trim().slice(0,60)
   if(!name)throw Error('Hãy đặt tên preset')
   if(!object(opt))throw Error('Tùy chọn không hợp lệ')
   const {rolls,preset,...options}=opt
   const found=db.presets.find(x=>x.name===name)
   if(found)found.options=options
   else db.presets.push({id:randomUUID(),name,options})
  }else if(action==='forget')db.presets=db.presets.filter(x=>x.id!==id)
  else if(action==='clear'){
   const finished=x=>['done','skipped','cancelled'].includes(x.state)
   removed.push(...db.items.filter(finished))
   db.items=db.items.filter(x=>!finished(x))
  }else if(action==='schedule')schedule(request,item)
  else if(action==='limits')limit(request)
  else if(item){
   if(action==='cancel'){
    if(item.id===current?.id){current.cancel=true;current.child?.kill()}
    else if(item.state==='queued'){item.state='cancelled';item.info='Đã hủy'}
   }else if(action==='retry'){
    if(!['running','queued'].includes(item.state)){
     // Running a finished job again is deliberate, so it must not reuse old work.
     if(['done','skipped'].includes(item.state))drop(item.id)
     item.state='queued';item.requeued=now();delete item.info;delete item.result;delete item.ended;delete item.bumped
    }
   }else if(action==='remove'){
    if(item.state!=='running'){removed.push(item);db.items=db.items.filter(x=>x!==item)}
   }else if(action==='first'){
    if(item.state==='queued'){
     item.priority='high';item.bumped=now();delete item.notBefore
     db.items.splice(db.items.indexOf(item),1);db.items.unshift(item)
    }
   }else if(action==='priority'){
    if(!Object.hasOwn(ranks,request.priority))throw Error('Mức ưu tiên không hợp lệ')
    item.priority=request.priority;delete item.bumped
   }else throw Error('Thao tác không hợp lệ')
  }else throw Error('Không tìm thấy tác vụ')
  save()
  for(const x of removed)drop(x.id)
  setImmediate(kick)
  return action==='add'?{...status(),duplicates}:status()
 }
 setImmediate(kick)
 // Returns what to call when the project was saved as well, and what to call when it was not.
 function relink(source,replacement){
  const before=structuredClone(db.items),changed=[]
  const undo=()=>{db.items=before;save()}
  for(const item of db.items){
   let touched=false
   if(item.source===source){item.source=replacement;delete item.key;touched=true}
   for(const roll of item.opt.rolls||[])if(roll.id===source){roll.id=replacement;touched=true}
   if(touched)changed.push(item.id)
  }
  try{save()}catch(e){db.items=before;throw e}
  return {undo,done:()=>changed.forEach(drop)}
 }
 // Channels look presets up across projects, so an id may belong to one project only.
 // The new id follows from the old one and the project, so it stays the same if it could not be stored.
 function claim(seen,project=''){
  let touched=false
  for(const x of db.presets)if(x.id){
   while(seen.has(x.id)){
    x.id=createHash('sha256').update(project+x.id).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*/,'$1-$2-$3-$4-$5')
    touched=true
   }
   seen.add(x.id)
  }
  if(touched)save()
 }
 return {change,status,pump,next,relink,claim,presets:()=>structuredClone(db.presets),busy:()=>!!current}
}
module.exports.order=order

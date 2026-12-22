'use strict'
const fs=require('node:fs'),p=require('node:path'),{randomUUID,createHash}=require('node:crypto')
const {redact}=require('./history.cjs'),{aside}=require('./store.cjs'),Track=require('../shared/track.js'),{friendly}=Track
// Checking the final extension also excludes .part, .crdownload, .tmp and .download files.
const video=/\.(mp4|mov|webm|mkv)$/i
const owned=process.platform==='win32'?/^(media|renders|projects|tmp-.*)$/i:/^(Media|Renders|Projects|tmp-.*)$/
const locks=['EBUSY','EPERM','EACCES'],lockText='Tệp đang bị khóa, sẽ thử lại'
const forbiddenText='Không thể theo dõi thư mục dữ liệu của ứng dụng hoặc thư mục chứa ứng dụng'
const fold=file=>process.platform==='win32'?file.toLowerCase():file
const real=file=>fs.realpathSync.native(file)
function within(parent,child){
 const rel=p.relative(fold(parent),fold(child))
 return rel!=='..'&&!rel.startsWith('..'+p.sep)&&!p.isAbsolute(rel)
}
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v)
const valid=f=>object(f)&&['id','path','pid'].every(k=>typeof f[k]==='string')&&typeof f.enabled==='boolean'&&
 object(f.options)&&object(f.files)&&Object.values(f.files).every(object)&&Array.isArray(f.imported)
// The same content is imported again when the folder's channels or settings differ. The first mark is the one
// written now. The others are those of earlier versions for the same settings: they kept the channels in the
// order they were ticked, had fill as yes or no, and either did not know the caption style or kept an empty one.
const marks=folder=>{
 const {channels,opt}=folder,list=[],plain={...opt}
 if(opt&&'fill' in opt)plain.fill=Track.fill(opt.fill)
 const styled={...plain}
 if(plain.captionStyle==='')delete plain.captionStyle
 const yesNo=x=>['','1'].includes(x.fill)?[{...x,fill:x.fill==='1'}]:[]
 for(const settings of [plain,styled,...yesNo(plain),...yesNo(styled)])for(const order of [[...channels||[]].sort(),channels])
  list.push({...folder,...(opt&&{opt:settings}),channels:order})
 return [...new Set(list.map(x=>createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0,16)))]
}
const receipt=(key,options)=>key+':'+marks(options)[0]
const same=(a,stat)=>a.size===stat.size&&a.mtime===stat.mtimeMs

// ingest({file,name,pid,options,key,job}) is at-least-once: a crash after it resolves but before
// Watch.json is written repeats the call. key is the SHA-256 of the content, so the receiver
// can dedupe on (pid,key). Setting job.cancel and killing job.child asks it to give up.
module.exports=function({home,ingest,interval=5000,settle=2,now=Date.now}){
 fs.mkdirSync(home,{recursive:true})
 const store=p.join(home,'Watch.json')
 // Settle counters and folder errors are rebuilt by scanning, so they are not persisted.
 const live=new Map()
 let state={folders:[]},corrupt=null,unsaved=null,pass=null,timer=null,stops=0,locked=false,active=null
 let raw=null
 try{raw=fs.readFileSync(store,'utf8')}
 catch(e){
  // Unreadable is not corrupt: leave the file alone and refuse to write over it.
  if(e.code!=='ENOENT'){locked=true;corrupt='Không đọc được Watch.json. Hãy đóng chương trình đang mở tệp rồi khởi động lại.'}
 }
 if(raw!==null)try{
  const saved=JSON.parse(raw)
  if(!Array.isArray(saved?.folders)||!saved.folders.every(valid))throw Error('Sai cấu trúc')
  state=saved
 }catch{
  try{
   corrupt='Watch.json bị hỏng, đã giữ lại thành '+p.basename(aside(store))+'. Hãy thêm lại thư mục theo dõi.'
  }catch{locked=true;corrupt='Watch.json bị hỏng và không đổi tên được. Hãy đóng chương trình đang mở tệp rồi khởi động lại.'}
 }
 function save(){
  if(locked)return
  try{
   fs.writeFileSync(store+'.new',JSON.stringify(state))
   fs.renameSync(store+'.new',store)
   unsaved=null
  }catch(e){unsaved='Không lưu được Watch.json, sẽ thử lại. '+friendly(redact(e.message),true)}
 }
 function runtime(id){
  if(!live.has(id))live.set(id,{error:null,pending:new Map()})
  return live.get(id)
 }
 function status(){
  return {
   scanning:!!pass,
   running:!!timer,
   warning:[corrupt,unsaved].filter(Boolean).join(' ')||null,
   folders:state.folders.map(f=>{
    const {error,pending}=runtime(f.id),files=new Map()
    for(const [name,r] of Object.entries(f.files))
     files.set(name,{id:r.id,name,state:r.state,error:friendly(r.error,true)||null,key:r.key||null,size:r.size,at:r.at})
    for(const [name,s] of pending)
     files.set(name,{id:s.id,name,state:'waiting',error:friendly(s.error,true)||null,key:null,size:s.size??null,at:s.at})
    return {id:f.id,path:f.path,pid:f.pid,options:structuredClone(f.options),enabled:f.enabled,error,files:[...files.values()]}
   })
  }
 }
 // True when the folder is, contains, or sits inside the application's own data.
 function forbidden(dir){
  const root=real(home)
  if(within(dir,root))return true
  return fs.readdirSync(root).filter(name=>owned.test(name)).some(name=>{
   let own=p.join(root,name)
   try{own=real(own)}catch{}
   return within(own,dir)
  })
 }
 function add({path,pid,options={}}){
  if(typeof path!=='string'||!p.isAbsolute(path))throw Error('Hãy nhập đường dẫn tuyệt đối của thư mục')
  if(typeof pid!=='string'||!pid)throw Error('Chưa chọn dự án nhận video')
  if(!object(options))throw Error('Tùy chọn nhập không hợp lệ')
  let dir
  try{dir=real(path)}catch{throw Error('Không tìm thấy thư mục')}
  if(!fs.statSync(dir).isDirectory())throw Error('Đường dẫn không phải là thư mục')
  if(forbidden(dir))throw Error(forbiddenText)
  const twice=state.folders.some(f=>{
   let other=f.path
   try{other=real(other)}catch{}
   return fold(other)===fold(dir)
  })
  if(twice)throw Error('Thư mục này đã được theo dõi')
  state.folders.push({id:randomUUID(),path:dir,pid,options:JSON.parse(JSON.stringify(options)),enabled:true,files:{},imported:[]})
 }
 function retry(id){
  for(const f of state.folders)for(const [name,r] of Object.entries(f.files)){
   if(r.id!==id||r.state!=='error')continue
   delete f.files[name]
   runtime(f.id).pending.set(name,{id,size:r.size,mtime:r.mtime,count:0,at:now()})
   return
  }
  throw Error('Không tìm thấy tệp lỗi để thử lại')
 }
 function interrupt(id){
  if(!active||id&&active.id!==id)return
  active.job.cancel=true
  active.job.child?.kill()
 }
 function change({action,id,path,pid,options}={}){
  if(locked)throw Error(corrupt)
  if(action==='add')add({path,pid,options})
  else if(action==='retry')retry(id)
  else if(['enable','disable','remove','update'].includes(action)){
   const folder=state.folders.find(f=>f.id===id)
   if(!folder)throw Error('Không tìm thấy thư mục theo dõi')
   if(action==='update'){
    if(!object(options))throw Error('Tùy chọn nhập không hợp lệ')
    folder.options=JSON.parse(JSON.stringify(options))
   }else if(action==='remove'){
    interrupt(id)
    state.folders.splice(state.folders.indexOf(folder),1)
    live.delete(id)
   }else{
    folder.enabled=action==='enable'
    if(!folder.enabled){interrupt(id);live.delete(id)}
   }
  }else throw Error('Thao tác không hợp lệ')
  save()
  return status()
 }
 // Folder settings are a snapshot, so B-roll replaced in the project has to be replaced here too.
 function relink(pid,source,replacement){
  let touched=false
  for(const f of state.folders)if(f.pid===pid){
   const rolls=(f.options.opt?.rolls||[]).filter(roll=>roll.id===source),before=marks(f.options)
   if(!rolls.length)continue
   for(const roll of rolls)roll.id=replacement
   // Only the file name changed, so videos imported with these settings still count as imported.
   const [after]=marks(f.options)
   f.imported=f.imported.map(mark=>before.includes(mark.split(':').at(-1))?mark.slice(0,mark.lastIndexOf(':')+1)+after:mark)
   touched=true
  }
  // An import in progress queues its job later, so its copy of the settings needs the new file as well.
  if(active?.pid===pid)for(const roll of active.options.opt?.rolls||[])if(roll.id===source)roll.id=replacement
  if(touched)save()
 }
 // Returns null when the folder stops being wanted partway through a large file.
 async function digest(file,wanted){
  const hash=createHash('sha256')
  let bytes=0
  for await(const chunk of fs.createReadStream(file,{highWaterMark:1<<20})){
   if(!wanted())return null
   hash.update(chunk)
   bytes+=chunk.length
  }
  return {key:hash.digest('hex'),bytes}
 }
 async function handle(folder,dir,name,pending,wanted){
  const file=p.join(dir,name),stat=await fs.promises.lstat(file)
  if(!stat.isFile())return pending.delete(name)
  const record=Object.hasOwn(folder.files,name)?folder.files[name]:null
  if(record&&same(record,stat))return pending.delete(name)
  let seen=pending.get(name)
  const unsettled=(s,id)=>pending.set(name,{id,size:s.size,mtime:s.mtimeMs,count:0,at:now()})
  if(!seen||!same(seen,stat))return unsettled(stat,seen?.id||record?.id||randomUUID())
  seen.count++
  if(seen.count<settle||!stat.size)return
  // A locked import is tried again without reading the whole file a second time.
  if(!seen.key){
   const result=await digest(file,wanted)
   if(!result)return
   const after=await fs.promises.lstat(file)
   if(!after.isFile()||!same(seen,after)||result.bytes!==after.size)return unsettled(after,seen.id)
   seen.key=result.key
  }
  if(!wanted())return
  const {key}=seen,next={id:seen.id,size:seen.size,mtime:seen.mtime,key}
  // Settings may be edited while the import runs, so remember what it was started with.
  const options=structuredClone(folder.options),known=marks(options).map(x=>key+':'+x),job={}
  if(record?.key===key&&['done','duplicate'].includes(record.state))next.state=record.state
  else if(state.folders.some(f=>f.pid===folder.pid&&known.some(mark=>f.imported.includes(mark))))next.state='duplicate'
  else try{
   active={id:folder.id,pid:folder.pid,options,job}
   const result=await ingest({file,name,pid:folder.pid,options,key,job})
   next.state=result?.duplicate?'duplicate':'done'
   folder.imported.push(receipt(key,options))
  }catch(e){
   // The folder may already be enabled again by the time a cancelled import unwinds.
   if(!wanted()||job.cancel)return
   // An unreadable channel list is not the file's fault, so it never uses up the attempts.
   if(e?.wait){seen.error=redact(e.message);return}
   seen.tries=(seen.tries||0)+1
   if(locks.includes(e?.code)&&seen.tries<10){seen.error=lockText;return}
   next.state='error'
   next.error=redact(friendly(e))
  }finally{active=null}
  next.at=now()
  folder.files[name]=next
  pending.delete(name)
  save()
 }
 // A failure that is not a lock is kept on the file so it is not retried until the file changes.
 function fail(folder,name,pending,e){
  if(e.code==='ENOENT')return pending.delete(name)
  const seen=pending.get(name)
  if(locks.includes(e.code)){
   if(seen)seen.error=lockText
   return
  }
  const message=friendly(e)
  if(seen?.size===undefined)return pending.set(name,{id:seen?.id||randomUUID(),error:message,at:now()})
  folder.files[name]={id:seen.id,size:seen.size,mtime:seen.mtime,state:'error',error:message,at:now()}
  pending.delete(name)
  save()
 }
 async function visit(folder,stopped){
  const run=runtime(folder.id),{pending}=run
  const wanted=()=>stopped===stops&&folder.enabled&&state.folders.includes(folder)
  if(!wanted())return
  let dir,entries
  try{
   dir=await fs.promises.realpath(folder.path)
   if(forbidden(dir))throw Error(forbiddenText)
   entries=await fs.promises.readdir(dir,{withFileTypes:true})
  }catch(e){
   run.error=e.code?'Không truy cập được thư mục, sẽ tự thử lại ('+e.code+')':e.message
   pending.clear()
   return
  }
  run.error=null
  const names=new Set(entries.filter(x=>x.isFile()&&!x.name.startsWith('.')&&video.test(x.name)).map(x=>x.name))
  // Imported history stays when a source disappears; unfinished and failed entries do not.
  for(const name of pending.keys())if(!names.has(name))pending.delete(name)
  for(const [name,r] of Object.entries(folder.files))if(r.state==='error'&&!names.has(name)){
   delete folder.files[name]
   save()
  }
  for(const name of [...names].sort()){
   if(!wanted())return
   try{await handle(folder,dir,name,pending,wanted)}
   catch(e){if(wanted())fail(folder,name,pending,e)}
  }
 }
 async function poll(){
  const stopped=stops
  if(unsaved)save()
  for(const folder of [...state.folders])await visit(folder,stopped)
 }
 function scan(){
  if(!pass)pass=poll().finally(()=>{pass=null})
  return pass.then(status)
 }
 function start(){
  if(timer)return
  timer=setInterval(()=>scan().catch(()=>{}),interval)
  timer.unref()
 }
 function stop(){
  clearInterval(timer)
  timer=null
  stops++
  interrupt()
 }
 return {status,change,relink,scan,start,stop,busy:()=>!!pass}
}

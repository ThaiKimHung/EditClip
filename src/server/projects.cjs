'use strict'
const fs=require('node:fs'),p=require('node:path'),{randomUUID}=require('node:crypto')
const createQueue=require('./queue.cjs'),{write}=require('./store.cjs'),Template=require('../shared/template.js')
const TEMPLATES=200
const uuid=/^[a-f0-9-]{36}$/
const two=n=>String(n).padStart(2,'0')
// No colons, so the name also works as a file name on Windows.
const stamp=at=>{const d=new Date(at);return two(d.getHours())+'h'+two(d.getMinutes())+' '+two(d.getDate())+'-'+two(d.getMonth()+1)+'-'+d.getFullYear()}
const copies=presets=>presets.map(x=>x.id?{...x,id:randomUUID()}:x)
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'))
const blank=name=>({name,assets:[],clips:[],opt:{ratio:'16:9',fill:'',level:.18,music:'',lang:'vi'},studio:{items:[],opt:{}}})
const clean=name=>String(name||'').trim().slice(0,120)||'Dự án mới'

module.exports=function({home,media,probe,active,onRun,plan}){
 const dir=p.join(home,'Projects'),queues=new Map()
 fs.mkdirSync(dir,{recursive:true})
 const versions=require('./versions.cjs')({dir}),templates=p.join(home,'Templates')
 const file=id=>p.join(dir,id+'.json')
 const queueFile=id=>p.join(dir,id+'.queue.json')
 const preview=id=>p.join(dir,id+'.mp4')
 const legacy=p.join(home,'Project.json'),oldQueue=p.join(home,'Queue.json')
 // Commit the default project last so an interrupted upgrade can be retried.
 if(!fs.existsSync(file('default'))){
  const data=fs.existsSync(legacy)?read(legacy):blank('Dự án mới')
  if(fs.existsSync(oldQueue))write(queueFile('default'),read(oldQueue))
  write(file('default'),{updated:fs.existsSync(legacy)?fs.statSync(legacy).mtimeMs:Date.now(),archived:false,data:{...data,_revision:1}})
 }
 const busy=()=>[...queues.values()].some(q=>q.busy())
 // Only one job runs at a time, so choose the best one across all projects.
 function pump(){
  let best,owner
  for(const q of queues.values()){
   const item=q.next()
   if(item&&(!best||createQueue.order(item,best)<0)){best=item;owner=q}
  }
  if(!active()&&!busy())owner?.pump()
 }
 function attach(id){
  queues.set(id,createQueue(()=>!!active()||busy(),queueFile(id),pump,{plan,onRun:onRun&&(row=>onRun({...row,pid:id}))}))
 }
 attach('default')
 for(const name of fs.readdirSync(dir))if(/^[a-f0-9-]{36}\.json$/.test(name))attach(name.slice(0,-5))
 const seen=new Set()
 // Failing to store the new ids must not keep the app from starting; they are assigned again next time.
 for(const [id,q] of queues)try{q.claim(seen,id)}catch{}
 function get(id){
  if(!queues.has(id))throw Error('Không tìm thấy dự án')
  return read(file(id))
 }
 function open(id){
  const row=get(id)
  if(row.archived)throw Error('Hãy khôi phục dự án đã lưu trữ')
  return row
 }
 function commit(id,row){
  row.updated=Date.now()
  row.data._revision=(row.data._revision||0)+1
  write(file(id),row)
  return {id,revision:row.data._revision}
 }
 function create(data,presets=[]){
  const id=randomUUID()
  write(queueFile(id),{paused:false,presets,items:[]})
  const result=commit(id,{data:{...data,_revision:0},archived:false})
  attach(id)
  return result
 }
 let fallback
 function defaultId(){
  if(fallback)return fallback
  for(const id of queues.keys())if(!get(id).archived)return fallback=id
  throw Error('Không có dự án đang mở')
 }
 function list(){
  const projects=Array.from(queues,([id,q])=>{
   const {updated,archived,data}=get(id),items=q.status().items
   const missing=[],assets=data.assets||[]
   let thumbnail=null
   for(const m of assets){
    if(!fs.existsSync(media(m.id)))missing.push(m.id)
    else if(!thumbnail&&m.video&&fs.existsSync(media(m.id)+'.jpg'))thumbnail='thumb/'+m.id
   }
   const status=active()===id||q.busy()?'Đang xử lý':items.some(x=>x.state==='queued')?'Đang chờ':
    items.at(-1)?.state==='error'?'Có lỗi':data.studio?.last||data._export||items.some(x=>x.state==='done')?'Đã xuất':'Chưa xuất'
   return {id,name:data.name,updated,archived,thumbnail,status,missing}
  })
  return {defaultId:projects.find(x=>!x.archived)?.id,projects:projects.sort((a,b)=>b.updated-a.updated)}
 }
 function save(id,data){
  const row=open(id)
  if(data._revision!==undefined&&data._revision!==row.data._revision)throw Error('Dự án đã thay đổi ở tab khác. Tải lại trước khi sửa tiếp.')
  if(!Array.isArray(data.assets)||!Array.isArray(data.clips))throw Error('Dữ liệu dự án không hợp lệ')
  for(const m of data.assets)media(m.id)
  versions.auto(id,row.data)
  row.data={...data,name:clean(data.name),_revision:row.data._revision,_export:row.data._export}
  return commit(id,row)
 }
 async function change({action,id,name,source,replacement}){
  if(action==='create')return create(blank(clean(name)))
  const row=get(id),q=queues.get(id)
  if(action==='duplicate')return create({...row.data,name:clean(name||row.data.name+' (bản sao)')},copies(q.presets()))
  if(action==='rename')row.data.name=clean(name)
  else if(action==='archive'){
   if(active()===id||q.busy()||q.status().items.some(x=>x.state==='queued'))throw Error('Hãy hoàn tất hoặc hủy các tác vụ trước khi lưu trữ')
   if(![...queues.keys()].some(key=>key!==id&&!get(key).archived))throw Error('Cần giữ ít nhất một dự án hoạt động')
   row.archived=true
  }else if(action==='restore')row.archived=false
  else if(action==='relink'){
   const m=row.data.assets.find(x=>x.id===source)
   if(!m||fs.existsSync(media(source)))throw Error('Chỉ liên kết lại tệp bị thiếu')
   if(!!m.lut!==replacement.endsWith('.cube'))throw Error('Chọn đúng loại tệp gốc')
   const meta=m.lut?{lut:true}:await probe(media(replacement))
   if(!!m.image!==!!meta.image)throw Error('Chọn đúng loại ảnh hoặc video')
   if(!!m.video!==!!meta.video||meta.len+.1<m.len)throw Error('Chọn lại tệp cùng loại và đủ thời lượng')
   if(active()===id||q.busy()||get(id).data._revision!==row.data._revision)throw Error('Dự án đang xử lý hoặc đã thay đổi')
   versions.before(id,row.data)
   Object.assign(m,meta)
   // Only replace media references, never caption text or user-entered titles.
   function replace(obj){
    for(const [k,v] of Object.entries(obj)){
     if((k==='id'||k==='music'||k==='lut')&&v===source)obj[k]=replacement
     else if(v&&typeof v==='object')replace(v)
    }
   }
   replace(row.data)
   const queued=q.relink(source,replacement)
   let result
   try{fallback=null;result=commit(id,row)}
   catch(e){queued.undo();throw e}
   queued.done()
   return result
  }else throw Error('Thao tác không hợp lệ')
  fallback=null
  return commit(id,row)
 }
 function versionList(id){
  get(id)
  return {versions:versions.list(id)}
 }
 function version(id,{action,version:wanted,name}){
  if(action==='save'){
   const {same}=versions.keep(id,open(id).data,name)
   return {...versionList(id),same}
  }
  const row=get(id)
  if(action==='remove'){versions.remove(id,wanted);return versionList(id)}
  if(action!=='restore')throw Error('Thao tác không hợp lệ')
  // Restoring never touches this project: the snapshot becomes a new one.
  const {data,at}=versions.read(id,wanted)
  for(const m of data.assets)media(m.id)
  versions.before(id,row.data)
  const suffix=' (bản '+stamp(at)+')'
  return create({...data,name:clean(row.data.name).slice(0,120-suffix.length)+suffix},copies(queues.get(id).presets()))
 }
 function templateFile(id){
  if(typeof id!=='string'||!uuid.test(id))throw Error('Không tìm thấy mẫu')
  return p.join(templates,id+'.json')
 }
 function template(id){
  const path=templateFile(id)
  if(!fs.existsSync(path))throw Error('Không tìm thấy mẫu')
  try{
   const row=read(path)
   return {name:clean(row.name),created:+row.created||0,data:Template.clean(row.data)}
  }catch{throw Error('Mẫu này bị hỏng, không dùng được.')}
 }
 // Files that cannot be read are left alone and left out.
 function templateList(){
  const names=fs.existsSync(templates)?fs.readdirSync(templates):[]
  const rows=names.filter(n=>n.endsWith('.json')&&uuid.test(n.slice(0,-5))).flatMap(n=>{
   const id=n.slice(0,-5)
   try{
    const {name,created,data}=template(id)
    return [{id,name,created,ratio:data.opt.ratio,slots:data.slots.map(x=>({length:x.length,source:x.length*(x.speed||1)})),layers:data.layers.length,missing:data.assets.filter(m=>!fs.existsSync(media(m.id))).length}]
   }catch{return []}
  })
  return {templates:rows.sort((a,b)=>b.created-a.created)}
 }
 async function templateChange(pid,{action,id,name,text,spoken,videos,mode}){
  if(action==='save'){
   const {data}=open(pid)
   if(templateList().templates.length>=TEMPLATES)throw Error('Đã đủ '+TEMPLATES+' mẫu. Xóa bớt rồi lưu tiếp.')
   const made=Template.fromProject(data,{text:text!==false,spoken:spoken===true})
   fs.mkdirSync(templates,{recursive:true})
   write(templateFile(randomUUID()),{name:clean(name||data.name),created:Date.now(),data:made})
  }else if(action==='rename'){
   const row=template(id)
   write(templateFile(id),{...row,name:clean(name||row.name)})
  }else if(action==='remove')fs.rmSync(templateFile(id),{force:true})
  else if(action==='use'){
   const {name:title,data}=template(id)
   if(!Array.isArray(videos)||!videos.length||videos.length>Template.VIDEOS)throw Error('Chọn từ 1 đến '+Template.VIDEOS+' video.')
   const found=new Map(),rows=[]
   for(const video of videos){
    const source=video?.id
    if(!found.has(source)){
     if(!fs.existsSync(media(source)))throw Error('Video đã chọn không còn trên máy. Hãy chọn video khác.')
     const meta=await probe(media(source))
     if(!meta.video||meta.image)throw Error('Chỗ trống chỉ nhận video.')
     found.set(source,{...meta,id:source,name:String(video.name||'Video').slice(0,200)})
    }
    rows.push(found.get(source))
   }
   const made=Template.build(data,rows,{mode:mode==='repeat'?'repeat':'drop',name:clean(name||title),newId:randomUUID})
   return {...create(made.data),shortened:made.shortened,cut:made.cut}
  }else throw Error('Thao tác không hợp lệ')
  return templateList()
 }
 function exported(id){
  const row=get(id)
  row.data._export=Date.now()
  write(file(id),row)
 }
 return {get,open,defaultId,list,save,change,versionList,version,templateList,templateChange,preview,exported,busy,pump,queue:id=>queues.get(id),
  presets:()=>Array.from(queues,([id,q])=>q.presets().map(x=>({...x,pid:id}))).flat()}
}

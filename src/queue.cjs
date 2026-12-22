'use strict'
const fs=require('node:fs'),p=require('node:path'),{randomUUID}=require('node:crypto')
const {task,media,home}=require('./engine.cjs'),Auto=require('./auto.js')
module.exports=function(isBusy,file=p.join(home,'Queue.json'),wake){
 const db=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{paused:false,items:[],presets:[]}
 let current=null
 const save=()=>{fs.writeFileSync(file+'.new',JSON.stringify(db));fs.renameSync(file+'.new',file)}
 for(const item of db.items)if(item.state==='running'){item.state='queued';db.paused=true;item.info='Đã ngắt, bấm tiếp tục để chạy lại'}
 function status(){
 return {paused:db.paused,items:db.items.map(({opt,...item})=>({...item,progress:item.id===current?.id?[current.batch,current.status].filter(Boolean).join(' · '):'',preset:opt.preset||'Tùy chỉnh',min:opt.min})),presets:db.presets}
 }
 async function pump(){
 if(current||db.paused||isBusy())return
 const item=db.items.find(x=>x.state==='queued')
 if(!item)return
 const j=current={id:item.id,status:'Chuẩn bị'}
 item.state='running';item.started=Date.now();save()
 try{
 const {opt,source,name}=item
 const result=await task({mode:'viral',opt,clips:[{id:source}]},j)
 if(j.cancel)throw Error('Đã hủy')
 const clips=result.items.filter(c=>c.score>=Number(opt.min??55)).map(c=>Auto.clip(c,opt,name))
 if(clips.length){
 item.result=await task({mode:'batch',clips,opt:{...opt,viral:true}},j)
 item.state='done';item.info='Đã xuất '+item.result.names.length+' clip'
 }else{item.state='skipped';item.info='Không có cảnh đạt '+opt.min+' điểm'}
 if(result.warnings.length)item.info+=' • '+result.warnings.join(' / ')
 }catch(e){item.state=j.cancel?'cancelled':'error';item.info=String(e.message).slice(-420)}
 finally{item.ended=Date.now();current=null;save();setImmediate(wake||pump)}
 }
 function change({action,id,inputs,opt,name}){
 const item=db.items.find(x=>x.id===id)
 if(action==='add'){
 if(!Array.isArray(inputs)||!inputs.length)throw Error('Chưa chọn video')
 const rows=inputs.map(x=>{
 if(!fs.existsSync(media(x.id)))throw Error('Thiếu tệp nguồn')
 return {id:randomUUID(),name:String(x.name),source:x.id,opt:structuredClone(opt),state:'queued',created:Date.now()}
 })
 db.items.push(...rows)
 }else if(action==='pause')db.paused=true
 else if(action==='resume')db.paused=false
 else if(action==='preset'){
 name=String(name||'').trim().slice(0,60)
 if(!name)throw Error('Hãy đặt tên preset')
 const {rolls,preset,...options}=opt
 const found=db.presets.find(x=>x.name===name)
 if(found)found.options=options
 else db.presets.push({id:randomUUID(),name,options})
 }else if(action==='forget')db.presets=db.presets.filter(x=>x.id!==id)
 else if(action==='clear')db.items=db.items.filter(x=>!['done','skipped','cancelled'].includes(x.state))
 else if(item){
 if(action==='cancel'){
 if(item.id===current?.id){current.cancel=true;current.child?.kill()}
 else if(item.state==='queued'){item.state='cancelled';item.info='Đã hủy'}
 }else if(action==='retry'&&!['running','queued'].includes(item.state)){
 item.state='queued';delete item.info;delete item.result;delete item.ended
 }else if(action==='remove'&&item.state!=='running')db.items=db.items.filter(x=>x!==item)
 else if(action==='first'&&item.state==='queued'){
 db.items.splice(db.items.indexOf(item),1);db.items.unshift(item)
 }
 }else throw Error('Không tìm thấy tác vụ')
 save();setImmediate(pump);return status()
 }
 setImmediate(pump)
 function relink(source,replacement){
 for(const item of db.items){
 if(item.source===source)item.source=replacement
 for(const roll of item.opt.rolls||[])if(roll.id===source)roll.id=replacement
 }
 save()
 }
 return {change,status,pump,relink,busy:()=>!!current}
}

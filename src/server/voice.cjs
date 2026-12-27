'use strict'
// Vietnamese speech without a network, see ai/voice/README.md. The voice needs about a gigabyte of memory, so its
// process ends a minute after the last sentence.
const fs=require('node:fs'),p=require('node:path'),{fork}=require('node:child_process'),{randomUUID}=require('node:crypto')
const {write}=require('./store.cjs')
const folder=p.join(__dirname,'../../ai/voice/vieneu'),REST=60000
const files=['config.json','tokenizer.json','codec_browser_onnx_meta.json','voices.json','sea-g2p.wasm','sea-g2p.bin.br','vieneu_prefill.onnx','vieneu_decode_step.onnx','vieneu_acoustic_cached.onnx','vieneu_backbone_shared.data','vieneu_v3_heads.npz','moss_audio_tokenizer_decode_step.onnx','moss_audio_tokenizer_decode_shared.data']
  .map(name=>'ai/voice/vieneu/'+name)
const missing=()=>files.filter(name=>!fs.existsSync(p.join(__dirname,'../..',name)))
let list
// What the page needs to know about the voices; the first one is the usual one.
function voices(){
 try{list??=JSON.parse(fs.readFileSync(p.join(folder,'voices.json'),'utf8')).map(({id,name,gender,region,style})=>({id,name,gender,region,style}))}catch{return []}
 return [...list,...cloned()]
}
// Voices made from a recording belong to this copy of the program and stay out of the source: Voices/<id>.json and an
// example <id>.m4a beside the projects.
const own=name=>p.join(require('./engine.cjs').home,'Voices',name),OWN=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
function cloned(){
 let names
 try{names=fs.readdirSync(own(''))}catch{return []}
 return names.filter(f=>f.endsWith('.json')&&OWN.test(f.slice(0,-5))).flatMap(f=>{
  // One damaged file does not hide the other voices.
  try{const {name,created}=JSON.parse(fs.readFileSync(own(f),'utf8'));return [{id:f.slice(0,-5),name:String(name),created,own:true}]}catch{return []}
 }).sort((a,b)=>a.created-b.created)
}
function title(name){
 const text=String(name??'').normalize('NFC').replace(/[\p{Cc}\s]+/gu,' ').trim()
 if(!text||text.length>60)throw Error('Hãy đặt tên giọng dài từ 1 đến 60 ký tự.')
 return text
}
const forget=id=>{for(const end of ['.json','.json.new','.m4a'])fs.rmSync(own(id+end),{force:true,maxRetries:3})}
// data: {speaker,codes} from voice-clone.cjs. example: a file with a sentence read by the new voice, which is moved here
// first, so a voice in the list is always whole.
function add(name,data,example){
 const id=randomUUID()
 name=title(name)
 fs.mkdirSync(own(''),{recursive:true})
 try{
  fs.renameSync(example,own(id+'.m4a'))
  write(own(id+'.json'),{name,created:Date.now(),...data})
 }catch(e){forget(id);throw e}
 return id
}
function change({action,id,name}){
 if(!cloned().some(v=>v.id===id))throw Error('Không tìm thấy giọng này.')
 if(action==='rename')write(own(id+'.json'),{...JSON.parse(fs.readFileSync(own(id+'.json'),'utf8')),name:title(name)})
 else if(action==='remove')forget(id)
 else throw Error('Thao tác với giọng không hợp lệ.')
 return voices()
}
const known=id=>voices().some(v=>v.id===id)?id:voices()[0]?.id

let worker,rest
function start(){
 clearTimeout(rest)
 if(worker?.connected&&!worker.killed)return worker
 const child=worker=fork(p.join(__dirname,'voice-worker.cjs'),{windowsHide:true,stdio:['ignore','ignore','pipe','ipc']})
 child.log=''
 child.stderr.setEncoding('utf8').on('data',s=>child.log=(child.log+s).slice(-450))
 child.once('close',()=>{if(worker===child)worker=null})
 return child
}
function release(child){
 rest=setTimeout(()=>child.kill('SIGKILL'),REST)
 // Neither the voice nor this clock keeps the server running.
 rest.unref();child.unref();child.channel?.unref();child.stderr.unref()
}
// voice: an id, or {file} of a voice that is being made.
async function synthesize(text,output,dir,j={},voice){
 const input=String(text??'').normalize('NFC').replace(/\0/g,' ').replace(/[^\S\r\n]+/gu,' ').trim()
 if(j.cancel)throw Error('Đã hủy')
 if(!/[\p{L}\d]/u.test(input))throw Error('Hãy nhập nội dung cần đọc.')
 if(!p.isAbsolute(output))throw Error('Đường dẫn WAV cần là đường dẫn tuyệt đối.')
 if(missing().length)throw Error('Thiếu tệp giọng đọc: '+missing().map(f=>p.basename(f)).join(', ')+'. Xem ai/voice/README.md.')
 const id=known(voice),child=j.child=start(),status=j.status
 child.ref();child.channel.ref();child.stderr.ref()
 try{
  await new Promise((ok,no)=>{
   const finish=(done,value)=>{child.off('message',hear);child.off('close',closed);child.off('error',no);done(value)}
   const hear=m=>{
    if(m.total){
     // A job that counts sentences itself goes on counting those.
     if(status&&!/\d$/.test(status))j.status=status+' · '+m.piece+' / '+m.total
    }
    else if(m.error){
     if(m.last&&worker===child)worker=null
     finish(no,Error('Không tạo được giọng đọc. '+m.error))
    }
    else finish(ok)
   }
   const closed=()=>finish(no,Error(j.cancel?'Đã hủy':'Không tạo được giọng đọc. '+child.log))
   child.on('message',hear).on('close',closed).on('error',no)
   child.send({text:input,voice:id,file:voice?.file??(OWN.test(id)?own(id+'.json'):undefined),output},e=>{if(e)finish(no,e)})
  })
 }finally{
  if(j.child===child)j.child=null
  if(status)j.status=status
  if(worker===child)release(child)
 }
 if(j.cancel)throw Error('Đã hủy')
 return output
}
// A short example of a voice, or undefined.
const example=id=>{const file=OWN.test(id)?own(id+'.m4a'):p.join(folder,'samples',known(id)+'.m4a');return id===known(id)&&fs.existsSync(file)?file:undefined}
module.exports={synthesize,voices,known,example,add,change,title,files}

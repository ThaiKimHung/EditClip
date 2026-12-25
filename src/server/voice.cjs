'use strict'
// Vietnamese speech without a network, see ai/voice/README.md. The voice needs about a gigabyte of memory, so its
// process ends a minute after the last sentence.
const fs=require('node:fs'),p=require('node:path'),{fork}=require('node:child_process')
const folder=p.join(__dirname,'../../ai/voice/vieneu'),REST=60000
const files=['config.json','tokenizer.json','codec_browser_onnx_meta.json','voices.json','sea-g2p.wasm','sea-g2p.bin.br','vieneu_prefill.onnx','vieneu_decode_step.onnx','vieneu_acoustic_cached.onnx','vieneu_backbone_shared.data','vieneu_v3_heads.npz','moss_audio_tokenizer_decode_step.onnx','moss_audio_tokenizer_decode_shared.data']
  .map(name=>'ai/voice/vieneu/'+name)
const missing=()=>files.filter(name=>!fs.existsSync(p.join(__dirname,'../..',name)))
let list
// What the page needs to know about the voices; the first one is the usual one.
function voices(){
 try{list??=JSON.parse(fs.readFileSync(p.join(folder,'voices.json'),'utf8')).map(({id,name,gender,region,style})=>({id,name,gender,region,style}))}catch{return []}
 return list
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
async function synthesize(text,output,dir,j={},voice){
 const input=String(text??'').normalize('NFC').replace(/\0/g,' ').replace(/[^\S\r\n]+/gu,' ').trim()
 if(j.cancel)throw Error('Đã hủy')
 if(!/[\p{L}\d]/u.test(input))throw Error('Hãy nhập nội dung cần đọc.')
 if(!p.isAbsolute(output))throw Error('Đường dẫn WAV cần là đường dẫn tuyệt đối.')
 if(missing().length)throw Error('Thiếu tệp giọng đọc: '+missing().map(f=>p.basename(f)).join(', ')+'. Xem ai/voice/README.md.')
 const child=j.child=start(),status=j.status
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
   child.send({text:input,voice:known(voice),output},e=>{if(e)finish(no,e)})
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
const example=id=>{const file=p.join(folder,'samples',known(id)+'.m4a');return id===known(id)&&fs.existsSync(file)?file:undefined}
module.exports={synthesize,voices,known,example,files}

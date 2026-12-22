'use strict'
const fs=require('node:fs'),p=require('node:path'),{spawn}=require('node:child_process')
const binary=p.resolve(__dirname,'../../bin/voice/piper.exe')
const model=p.resolve(__dirname,'../../ai/voice/vi_VN-vais1000-medium.onnx')

async function synthesize(text,output,dir,j={}){
 const input=String(text??'').normalize('NFC').replace(/[\s\0]+/gu,' ').trim()
 if(j.cancel)throw Error('Đã hủy')
 if(!/[\p{L}\d]/u.test(input))throw Error('Hãy nhập nội dung cần đọc.')
 if(!p.isAbsolute(output))throw Error('Đường dẫn WAV cần là đường dẫn tuyệt đối.')
 if(![binary,model,model+'.json'].every(file=>fs.existsSync(file)))throw Error('Thiếu giọng tiếng Việt. Chạy ai/voice/install.ps1 để cài Piper và VAIS1000.')
 await new Promise((resolve,reject)=>{
  const child=j.child=spawn(binary,['-m',model,'--espeak_data',p.join(p.dirname(binary),'espeak-ng-data'),'--sentence_silence','0.12','-f',output],{cwd:dir,windowsHide:true,stdio:['pipe','ignore','pipe']})
  let log='',failure
  child.on('error',e=>failure=e)
  child.stdin.on('error',e=>failure=e)
  child.stderr.setEncoding('utf8').on('data',chunk=>log=(log+chunk).slice(-450))
  child.once('close',code=>{
   if(j.child===child)j.child=null
   if(j.cancel)return reject(Error('Đã hủy'))
   if(failure||code||!(fs.statSync(output,{throwIfNoEntry:false})?.size>44))return reject(Error('Không tạo được giọng đọc. '+(failure?.message||log)))
   resolve()
  })
  // Piper treats each input line as a separate WAV, overwriting the previous one.
  child.stdin.end(input+'\n','utf8')
 })
 return output
}
module.exports={synthesize}

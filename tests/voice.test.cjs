'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),p=require('node:path')
const {synthesize}=require('../src/server/voice.cjs')
test('skip empty text or cancelled speech before spawning',async()=>{
 await assert.rejects(synthesize('   '),/nội dung/)
 await assert.rejects(synthesize('Đọc câu này.',null,null,{cancel:true}),/hủy/)
})
test('offline Vietnamese speech creates audible mono PCM in a WAV file',async t=>{
 if(!fs.existsSync(p.resolve(__dirname,'../bin/voice/piper.exe'))||!fs.existsSync(p.resolve(__dirname,'../ai/voice/vi_VN-vais1000-medium.onnx')))return t.skip('Run ai/voice/install.ps1 first')
 const dir=fs.mkdtempSync(p.join(os.tmpdir(),'voice-test-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}))
 const file=p.join(dir,'read aloud.wav'),j={}
 await synthesize('Xin chào, tôi tên là Minh.\nHôm nay là thứ hai.',file,dir,j)
 const data=fs.readFileSync(file)
 assert.equal(data.toString('ascii',0,4),'RIFF')
 assert.equal(data.toString('ascii',8,12),'WAVE')
 assert.equal(data.readUInt16LE(22),1)
 assert.equal(data.readUInt32LE(24),22050)
 assert.equal(data.readUInt16LE(34),16)
 assert.equal(data.readUInt32LE(40)+44,data.length)
 assert.ok(data.length>2*44100)
 let peak=0
 for(let i=44;i<data.length;i+=2)peak=Math.max(peak,Math.abs(data.readInt16LE(i)))
 assert.ok(peak>512)
 assert.equal(j.child,null)
})

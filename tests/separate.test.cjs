'use strict'
const assert=require('node:assert/strict'),test=require('node:test')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const needs=require('./needs.cjs')
test('Spleeter separates Vietnamese speech and a tone, retaining exact cut length',{skip:needs('onnxruntime-node',...needs.voice,'ai/separate/vocals.fp16.onnx','ai/separate/accompaniment.fp16.onnx')},async t=>{
 const dir=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-stems-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}))
 const {ff,probe}=require('../src/server/engine.cjs')
 const {synthesize}=require('../src/server/voice.cjs')
 const {separate}=require('../src/server/separate.cjs')
 const src=path.join(dir,'mix.wav')
 await synthesize('Hôm nay chúng ta sẽ cùng nhau khám phá thành phố Hà Nội vào một buổi sáng mùa thu.',path.join(dir,'spoken.wav'),dir,{})
 await ff(['-i','spoken.wav','-f','lavfi','-i','sine=frequency=660:duration=4','-filter_complex','[0:a][1:a]amix=inputs=2:duration=longest:normalize=0','-t','4',src],dir)
 await assert.rejects(separate(src,0,1,dir,{cancel:true}),/Đã hủy/)
 const {voice,bed}=await separate(src,.2,3,dir,{})
 async function toneRatio(file){
  const m=await probe(file)
  assert.ok(m.a&&Math.abs(m.len-3)<.001)
  await ff(['-i',file,'-ac','1','-ar','8000','-f','f32le','out.raw'],dir)
  const raw=fs.readFileSync(path.join(dir,'out.raw'))
  let x=0,y=0,energy=0
  for(let i=0;i<raw.length/4;i++){
   const f=raw.readFloatLE(4*i),phase=i*2*Math.PI*660/8000
   x+=f*Math.cos(phase);y+=f*Math.sin(phase);energy+=f*f
  }
  assert.ok(energy>1)
  return 2*(x*x+y*y)/(energy*raw.length/4)
 }
 const speech=await toneRatio(voice),music=await toneRatio(bed)
 t.diagnostic(JSON.stringify({speech,music}))
 assert.ok(music>speech*3)
})

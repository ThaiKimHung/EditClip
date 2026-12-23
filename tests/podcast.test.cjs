'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto')
// No model is loaded here, only the package that would run it.
const skip=require('./needs.cjs')('onnxruntime-node')
const {select,splitSuggestion}=skip?{}:require('../src/server/speaker.cjs')
const {pathFor}=skip?{}:require('../src/server/face.cjs')
const face=(x,lip=0)=>({x,y:.4,w:.14,h:.24,confidence:.96,lip})
test('split requires sustained simultaneous stable faces, not short cutaways',{skip},()=>{
 const pair=[face(.75),face(.25)]
 const rows=Array.from({length:50},(_,i)=>i%5?[...pair]:[])
 assert.deepEqual(splitSuggestion(rows,10),{left:.25,right:.75,leftY:.4,rightY:.4,coverage:.8})
 assert.equal(splitSuggestion(rows.slice(0,19),10),null)
 assert.equal(splitSuggestion(rows.map((_,i)=>[pair[i%2]]),10),null)
 assert.equal(splitSuggestion(rows.map(()=>[...pair,face(.5)]),10),null)
 assert.equal(splitSuggestion(rows.map(()=>[face(.45),face(.55)]),10),null)
 assert.equal(splitSuggestion(rows.map((_,i)=>[face(i%2?.1:.35),face(.7)]),10),null)
})
test('overlap and short dropouts do not cause repeated switches, one turn eases to new centre',{skip},()=>{
 const sequence=Array.from({length:100},(_,i)=>{
  if(i===18)return []
  const motion=i%2?.25:0
  return [face(.25,i<50?motion:0),face(.75,i>=35?motion:0)]
 })
 const {chosen,switches}=select(sequence,sequence.map(()=>.2),10)
 assert.equal(switches,1)
 assert.equal(chosen[45][0].x,.25)
 const {offsets}=pathFor(chosen,16/9,0,10)
 assert.ok(offsets[0]<.2&&offsets.at(-1)>.8)
 for(let i=1;i<offsets.length;i++)assert.ok(Math.abs(offsets[i]-offsets[i-1])<.3)
})
test('portrait preview and export stack left above right, preserve audio, landscape stays unchanged',{skip},async t=>{
 const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-podcast-'))
 t.after(()=>fs.rmSync(home,{force:true,recursive:true,maxRetries:3}))
 const {ff,media,task,probe}=require('../src/server/engine.cjs')
 const id=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','color=blue:s=640x360:r=30,drawbox=x=0:y=0:w=320:h=360:c=red:t=fill','-f','lavfi','-i','sine=frequency=400','-t','1','-c:v','libx264','-c:a','aac',media(id)])
 const clips=[{id,start:0,end:1,volume:1,lines:[],splitScreen:true,track:{split:{left:.25,right:.75,leftY:.42,rightY:.42}}}]
 for(const [mode,ratio] of [['preview','9:16'],['merge','9:16'],['merge','16:9']]){
  const result=await task({mode,clips,opt:{ratio,face:true,fill:true}},{gpu:false})
  const file=mode==='preview'?path.join(home,'Preview.mp4'):path.join(home,'Renders',result[0])
  const m=await probe(file)
  assert.ok(m.a&&Math.abs(m.len-1)<.1)
  assert.equal(m.h,ratio==='9:16'?1280:720)
  await ff(['-ss','0.4','-i',file,'-frames:v','1','-vf','scale=4:4','-pix_fmt','rgb24','-f','rawvideo','color.raw'],home)
  const rgb=fs.readFileSync(path.join(home,'color.raw'))
  const isRed=i=>rgb[3*i]>rgb[3*i+2]
  assert.equal(isRed(3),ratio==='9:16')
  assert.equal(isRed(12),ratio==='16:9')
 }
})

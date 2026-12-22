'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto')
test('compose animated layers and synchronized audio on a 720p timeline',async t=>{
 const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-compose-'))
 t.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))
 const {media,ff,task,probe}=require('../src/server/engine.cjs')
 const id=randomUUID()+'.mp4',pic=randomUUID()+'.png',tone=randomUUID()+'.wav'
 await ff(['-f','lavfi','-i','color=blue:s=320x180:r=30','-f','lavfi','-i','sine=frequency=440','-t','2','-c:v','libx264','-c:a','aac',media(id)])
 await ff(['-f','lavfi','-i','color=red:s=64x64','-frames:v','1',media(pic)])
 await ff(['-f','lavfi','-i','sine=frequency=1000','-t','2',media(tone)])
 const lut=randomUUID()+'.cube'
 fs.writeFileSync(media(lut),'LUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n')
 const layers=[
  {kind:'video',id,at:.1,duration:.75,offset:.1,reverse:true,speed:2,scale:.25,x:.15,y:.15,fx:'bold',transition:'slide'},
  {kind:'image',id:pic,at:0,duration:2,fx:'bold',lut,keys:[{t:0,x:.25,y:.5,scale:.1,opacity:1,rotation:0},{t:2,x:.75,y:.5,scale:.25,rotation:45,opacity:.6}]},
  {kind:'audio',id:tone,at:.2,duration:1,speed:.25,volume:.9},
  {kind:'subtitle',text:'Thử 100%: màu',at:.3,duration:1.5,scale:.06,y:.85,transition:'fade'}]
 const clips=[{id,start:0,end:1,volume:1},{id,start:1,end:2,volume:1}]
 await task({mode:'preview',clips,opt:{multitrack:true,layers,resolution:720,fps:30}},{gpu:false})
 const names=await task({mode:'merge',clips,opt:{multitrack:true,layers,resolution:720,fps:30}},{gpu:false})
 for(const file of [path.join(home,'Preview.mp4'),path.join(home,'Renders',names[0])]){
 const m=await probe(file)
 assert.equal(m.w,1280);assert.equal(m.h,720);assert.ok(m.a&&Math.abs(m.len-2)<.08)
 await ff(['-ss','1','-i',file,'-vf','crop=480:100:400:562','-frames:v','1','-pix_fmt','gray','-f','rawvideo','sub.raw'],home)
 assert.ok(fs.readFileSync(path.join(home,'sub.raw')).filter(x=>x>220).length>100)
 await ff(['-i',file,'-vn','-ac','1','-ar','8000','-f','s16le','audio.raw'],home)
 const audio=fs.readFileSync(path.join(home,'audio.raw'))
 function level(ms,hz){
  let cos=0,sin=0
  for(let n=0;n<800;n++){
   const sample=audio.readInt16LE(2*(8*ms+n)),angle=2*Math.PI*n*hz/8000
   cos+=sample*Math.cos(angle);sin+=sample*Math.sin(angle)
  }
  return Math.hypot(cos,sin)/400
 }
 assert.ok(level(50,1000)<100&&level(500,1000)>500&&level(1400,1000)<100)
 assert.ok(level(1400,440)>500)
 for(const [time,x] of [[.2,384],[1.6,832]]){
  await ff(['-ss',String(time),'-i',file,'-vf','crop=8:8:'+x+':360','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','pixel.raw'],home)
  const [red,,blue]=fs.readFileSync(path.join(home,'pixel.raw'))
  assert.ok(red>blue,[red,blue].join(','))
 }
 }
})

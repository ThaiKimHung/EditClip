'use strict'
// "Chuẩn hóa độ to": a layer is brought to -16 LUFS by a plain gain before its volume.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto')
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-level-'))
test.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))
const {media,ff,task}=require('../src/server/engine.cjs')
const sound=require('../src/server/layers/sound.cjs'),{read}=require('../src/server/loudness.cjs')

async function source(expression,seconds){
 const id=randomUUID()+'.wav'
 await ff(['-f','lavfi','-i','aevalsrc='+expression+':s=48000:d='+seconds,'-c:a','pcm_s16le',media(id)])
 return id
}
const measure=async(file,from=0,length=60)=>read(await ff(['-ss',String(from),'-t',String(length),'-i',file,'-map','0:a:0','-af','ebur128=metadata=1:peak=true,ametadata=print:file=-','-f','null','-']))
const near=(actual,expected,tolerance,label)=>assert.ok(Math.abs(actual-expected)<=tolerance,label+': '+actual.toFixed(2)+' not within '+tolerance+' of '+expected)
const boost=(id,l={})=>{
 const row={duration:4,speed:1,...l}
 return sound.level({l:row,d:row.duration,speed:row.speed,input:['-ss',String(row.offset||0),'-t',String(row.duration*row.speed),'-i',media(id)],ff,dir:home,j:{}})
}
const decibels=filters=>+/volume=(-?[\d.]+)dB/.exec(filters[0])[1]

test('the gain is measured on the used part, capped, and limited only near the peak',async()=>{
 const quiet=await source('0.05*sin(2*PI*1000*t)',4)
 const lift=await boost(quiet)
 assert.equal(lift.length,1,'no limiter far from the peak: '+lift)
 near(decibels(lift),-16-(await measure(media(quiet))).I,.3,'gain')
 near(decibels(await boost(await source('0.003*sin(2*PI*1000*t)',4))),20,.001,'cap')
 near(decibels(await boost(await source('0.9*sin(2*PI*1000*t)',4))),-12,1,'loud sound is lowered')
 const spiky=await boost(await source('0.08*sin(2*PI*500*t)+0.5*lt(mod(t\\,1)\\,0.001)',4))
 assert.match(spiky.join(','),/alimiter/)
 assert.deepEqual(await boost(await source('0',4)),[])
 // Loud first half, quiet second half: only the second half is used.
 const halves=await source('if(lt(t\\,4)\\,0.5\\,0.05)*sin(2*PI*1000*t)',8)
 near(decibels(await boost(halves,{offset:4})),decibels(await boost(quiet)),.4,'used part only')
})

test('the export hears the layer at -16 LUFS before its volume, and silence stays silent',async()=>{
 const base=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','color=navy:s=320x180:r=30','-t','8','-c:v','libx264','-preset','ultrafast',media(base)])
 const id=await source('0.05*sin(2*PI*1000*t)*gte(t\\,1)+0.4*lt(mod(t\\,1)\\,0.001)*gte(t\\,1)',5)
 const layer={uid:'a',kind:'audio',id,at:0,duration:4,offset:1,speed:1,volume:1}
 const render=async extra=>{
  const name=await task({mode:'preview',clips:[{id:base,start:0,end:8,volume:1}],opt:{multitrack:true,resolution:720,fps:30,layers:[{...layer,...extra},{...layer,uid:'b',at:5,offset:0,duration:1,level:true}]}},{gpu:false})
  return path.join(home,name)
 }
 let out=await render({level:true})
 const full=(await measure(out,0,4))
 near(full.I,-16,1,'level')
 assert.ok(full.TP<-.5,'peak '+full.TP)
 assert.ok(!((await measure(out,4.1,1.8)).I>-60),'the silent layer and the gap stay silent')
 out=await render({level:true,volume:.5})
 near((await measure(out,0,4)).I,full.I-6,.5,'volume comes after')
 out=await render({})
 assert.ok((await measure(out,0,4)).I<-28,'without the field the layer is as quiet as its source')
})

test('speed, reverse, effects and fades keep the length',async()=>{
 const id=await source('0.02*sin(2*PI*500*t)+0.6*lt(mod(t\\,1)\\,0.001)',6)
 for(const l of [{},{speed:2,duration:2},{reverse:true},{enhance:true,fadeIn:1}]){
  const row={at:0,duration:4,speed:1,level:true,...l}
  const chain=sound.layer({l:row,at:0,d:row.duration,speed:row.speed,boost:await boost(id,row)})
  await ff(['-t',String(row.duration*row.speed),'-i',media(id),'-af',chain,'-f','f32le','-ac','2','-ar','48000',path.join(home,'out.raw')])
  assert.equal(fs.statSync(path.join(home,'out.raw')).size,row.duration*48000*8,JSON.stringify(l))
 }
})

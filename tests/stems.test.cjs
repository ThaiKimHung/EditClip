'use strict'
// "Giữ giọng nói" / "Giữ nhạc nền". The models are not on every computer, so the parts that need them are stubbed.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const Module=require('node:module'),{randomUUID}=require('node:crypto')
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-split-'))
test.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))
const {media,ff,task,probe}=require('../src/server/engine.cjs')
const Stems=require('../src/web/stems.js'),Track=require('../src/shared/track.js'),Auto=require('../src/shared/auto.js')
const separatePath=require.resolve('../src/server/separate.cjs')
const models=['vocals','accompaniment'].map(x=>path.resolve(__dirname,'../ai/separate',x+'.fp16.onnx'))

async function samples(input){
 await ff(['-i',input,'-map','0:a:0','-ac','2','-ar','48000','-f','f32le',path.join(home,'samples.raw')])
 const data=fs.readFileSync(path.join(home,'samples.raw'))
 return new Float32Array(data.buffer,data.byteOffset,data.length/4)
}
async function source(expression,seconds){
 const id=randomUUID()+'.wav'
 await ff(['-f','lavfi','-i','aevalsrc='+expression+':s=48000:d='+seconds,'-c:a','pcm_s16le',media(id)])
 return id
}
const made={voice:{id:'v.wav',len:4,a:true,video:false},bed:{id:'b.wav',len:4,a:true,video:false}}
let next=0
const newId=()=>'new'+(++next)

test('a video layer is muted and the kept part plays where the layer did',()=>{
 const l={uid:'a',kind:'video',id:'x.mp4',at:2,duration:4,offset:10,speed:2,reverse:true,volume:.7,fadeIn:1,fadeOut:.5,level:true,muted:false,x:.2,brightness:.4,volKeys:[{t:9,v:.2},{t:14,v:1}],group:'g1'}
 const rows=[l]
 Stems.apply(rows,l,made,'bed',false,newId)
 assert.equal(rows.length,2)
 assert.equal(l.muted,true)
 assert.equal(l.id,'x.mp4')
 const {uid,volKeys,...sound}=rows[1]
 assert.deepEqual(sound,{kind:'audio',id:'b.wav',offset:0,muted:false,locked:false,x:.5,y:.5,scale:.4,rotation:0,opacity:1,keys:[],at:2,duration:4,speed:2,reverse:true,volume:.7,fadeIn:1,fadeOut:.5,level:true,group:'g1'})
 assert.deepEqual(volKeys.map(k=>k.t),[0,4],'volume points move with the start of the part')
 const both=[{...l,uid:'a',muted:false}]
 Stems.apply(both,both[0],made,'voice',true,newId)
 assert.deepEqual(both.map(x=>x.id),['x.mp4','v.wav','b.wav'])
 assert.notEqual(both[1].uid,both[2].uid)
})

test('a sound layer gets the part as its source, the other one becomes a layer of its own',()=>{
 const l={uid:'a',kind:'audio',id:'x.wav',at:1,duration:3,offset:5,speed:1,volume:1,duck:.5,beats:[4,6,7.5]}
 const rows=[l]
 Stems.apply(rows,l,made,'voice',false,newId)
 assert.equal(rows.length,1)
 assert.deepEqual([l.id,l.offset,l.at,l.duck,l.uid],['v.wav',0,1,.5,'a'])
 assert.deepEqual(l.beats,[1,2.5])
 const again={uid:'b',kind:'audio',id:'x.wav',at:1,duration:3,offset:5,speed:1},both=[again]
 Stems.apply(both,again,made,'bed',true,newId)
 assert.deepEqual(both.map(x=>[x.id,x.offset,x.at]),[['b.wav',0,1],['v.wav',0,1]])
 assert.notEqual(both[1].uid,'b')
})

test('changes are noticed and only plain clips of the main video are separated',()=>{
 const l={id:'x',at:1,duration:2}
 assert.equal(Stems.mark(l),Stems.mark({...l,x:.3,volume:.2}))
 for(const change of [{id:'y'},{at:2},{duration:1},{offset:1},{speed:2},{reverse:true}])assert.notEqual(Stems.mark(l),Stems.mark({...l,...change}))
 const clip={start:0,end:4,volume:1,lines:[]},ask=(c,m={a:true})=>Stems.refuse(c,m,Auto.plan(c,{},0))
 assert.equal(ask(clip),'')
 assert.match(ask(clip,{a:false}),/không có tiếng/)
 assert.match(ask({...clip,volume:0}),/tắt tiếng/)
 assert.match(ask({...clip,speed:2}),/1×/)
 assert.match(ask({...clip,ramp:[{p:0,v:1},{p:1,v:2}]}),/đường cong/)
 assert.match(ask({...clip,removed:[[1,2]]}),/cắt bỏ/)
 const [sound]=Stems.clipSounds({volume:.8},made,6,4,'voice',false,newId)
 assert.deepEqual([sound.kind,sound.id,sound.at,sound.duration,sound.offset,sound.speed,sound.volume],['audio','v.wav',6,4,0,1,.8])
})

test('the job hands the used part of the source to the separator and publishes two sounds',async t=>{
 const asked=[]
 require.cache[separatePath]={id:separatePath,filename:separatePath,loaded:true,exports:{separate:async(input,start,duration,dir,j,opt)=>{
  asked.push([input,start,duration,opt])
  const parts={voice:path.join(dir,'voice.wav'),bed:path.join(dir,'bed.wav')}
  for(const file of Object.values(parts))await ff(['-f','lavfi','-i','sine=frequency=440','-t',String(duration),file],dir)
  return parts
 }}}
 t.after(()=>delete require.cache[separatePath])
 const id=await source('0.2*sin(2*PI*440*t)',6)
 const out=await task({mode:'stems',id,offset:1,length:2},{})
 assert.deepEqual(asked,[[media(id),1,2,{keep:true}]])
 for(const part of [out.voice,out.bed]){
  assert.match(part.id,/^[a-f0-9-]{36}\.wav$/)
  assert.equal(part.video,false)
  assert.ok(Math.abs((await probe(media(part.id))).len-2)<.01)
 }
 assert.notEqual(out.voice.id,out.bed.id)
 // The end of the file is the end of the part.
 await task({mode:'stems',id,offset:5,length:60},{})
 assert.ok(Math.abs(asked[1][2]-1)<.01)
 for(const bad of [{offset:-1},{offset:'1'},{offset:6.5},{length:0},{length:NaN},{length:'2'},{id:'../x.wav'},{id:undefined}])
  await assert.rejects(task({mode:'stems',id,offset:0,length:2,...bad},{}),/không hợp lệ/,JSON.stringify(bad))
 assert.equal(asked.length,2)
 assert.deepEqual(fs.readdirSync(home).filter(x=>x.startsWith('tmp-')),[])
})

test('missing models are reported in their own words',{skip:models.every(fs.existsSync)&&'models are installed'},async()=>{
 const id=await source('0.2*sin(2*PI*440*t)',1)
 await assert.rejects(task({mode:'stems',id,offset:0,length:1},{}),e=>{
  assert.equal(Track.friendly(e,true),'Thiếu mô hình tách giọng. Xem ai/separate/README.md.')
  return true
 })
})

// The real separator with a stand-in for the networks, which gives both parts the same share of every frequency.
test('the two parts keep the level of the source, the dubbing ones are still levelled',async t=>{
 const load=Module._load,exists=fs.existsSync
 class Tensor{constructor(type,data){this.data=data}dispose(){}}
 const ort={Tensor,InferenceSession:{create:async()=>({run:async({x})=>({y:new Tensor('float32',x.data)}),release:async()=>{}})}}
 Module._load=function(name,...rest){return name==='onnxruntime-node'?ort:load.call(this,name,...rest)}
 fs.existsSync=file=>models.includes(file)||exists(file)
 t.after(()=>{Module._load=load;fs.existsSync=exists;delete require.cache[separatePath]})
 delete require.cache[separatePath]
 const {separate}=require(separatePath)
 const id=await source('0.06*sin(2*PI*440*t)+0.04*sin(2*PI*1500*t)',3)
 const dir=fs.mkdtempSync(path.join(home,'sep-'))
 const parts=await separate(media(id),0,3,dir,{},{keep:true})
 const whole=await samples(media(id)),voice=await samples(parts.voice),bed=await samples(parts.bed)
 assert.equal(voice.length,whole.length)
 let worst=0
 // The ends of a resampled sound ring a little.
 for(let i=9600;i<whole.length-9600;i++)worst=Math.max(worst,Math.abs(voice[i]+bed[i]-whole[i]))
 assert.ok(worst<.002,'sum differs by '+worst)
 const rms=x=>Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length)
 assert.ok(Math.abs(rms(voice)/rms(whole)-.5)<.02,'half each: '+rms(voice)/rms(whole))
 const loud=await separate(media(id),0,3,fs.mkdtempSync(path.join(home,'sep-')),{})
 assert.ok(rms(await samples(loud.bed))>rms(whole)*1.5,'the dubbing path is normalised as before')
})

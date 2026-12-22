'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto')
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-sound-'))
test.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))
const {media,ff,task,probe}=require('../src/server/engine.cjs')
const loudness=require('../src/server/loudness.cjs')
const sound=require('../src/server/layers/sound.cjs')
const Sound=require('../src/shared/sound.js'),Beats=require('../src/shared/beats.js')
const RATE=48000

const file=name=>path.join(home,name)
async function samples(input,channels=1){
 await ff(['-i',input,'-map','0:a:0','-ac',String(channels),'-ar',String(RATE),'-f','f32le',file('samples.raw')])
 const data=fs.readFileSync(file('samples.raw'))
 return new Float32Array(data.buffer,data.byteOffset,data.length/4)
}
const slice=(x,a,b)=>x.subarray(Math.round(a*RATE),Math.round(b*RATE))
const db=x=>20*Math.log10(x||1e-9)
const rms=(x,a,b)=>{const part=slice(x,a,b);return db(Math.sqrt(part.reduce((s,v)=>s+v*v,0)/part.length))}
const peak=x=>x.reduce((m,v)=>Math.max(m,Math.abs(v)),0)
// Amplitude of one frequency, so that two sounds in a mix can be told apart.
function tone(x,a,b,hz){
 const part=slice(x,a,b)
 let cos=0,sin=0
 part.forEach((v,i)=>{cos+=v*Math.cos(2*Math.PI*hz*i/RATE);sin+=v*Math.sin(2*Math.PI*hz*i/RATE)})
 return db(2*Math.hypot(cos,sin)/part.length)
}
const near=(actual,expected,tolerance,label)=>assert.ok(Math.abs(actual-expected)<=tolerance,label+': '+actual.toFixed(3)+' not within '+tolerance+' of '+expected)
async function source(expression,seconds,ext='wav'){
 const id=randomUUID()+'.'+ext
 await ff(['-f','lavfi','-i','aevalsrc='+expression+':s=48000:d='+seconds,'-c:a','pcm_s16le',media(id)])
 return id
}
async function video(expression,seconds){
 const id=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','color=navy:s=320x180:r=30','-f','lavfi','-i','aevalsrc='+expression+':s=48000','-t',String(seconds),'-c:v','libx264','-preset','ultrafast','-c:a','aac','-b:a','192k',media(id)])
 return id
}
// One layer through its own filter chain, placed on a silent track of `total` seconds.
async function layer(id,l,total=3){
 const row={at:0,duration:1,speed:1,volume:1,...l}
 const chain=sound.layer({l:row,at:row.at,d:row.duration,speed:row.speed})
 await ff(['-ss',String(row.offset||0),'-t',String(row.duration*row.speed),'-i',media(id),'-f','lavfi','-t',String(total),'-i','anullsrc=r=48000:cl=stereo',
  '-filter_complex','[0:a]'+chain+'[s];[1:a][s]amix=inputs=2:duration=first:normalize=0[a]','-map','[a]','-c:a','pcm_f32le',file('layer.wav')])
 return file('layer.wav')
}
async function render(clipId,seconds,opt){
 const name=await task({mode:'preview',clips:[{id:clipId,start:0,end:seconds,volume:1}],opt:{multitrack:true,resolution:720,fps:30,...opt}},{gpu:false})
 return path.join(home,name)
}

test('a project without the new fields renders with the same filters as before',()=>{
 const l={kind:'audio',volume:.9,fadeIn:0,fadeOut:0,voice:'',denoise:0,enhance:false,pan:0,keepPitch:true,duck:0,volKeys:[]}
 const old='asetpts=PTS-STARTPTS,aresample=48000,adelay=1024S:all=1,atempo=0.5,adelay=1024S:all=1,atempo=0.5,atrim=duration=1,volume=0.9,adelay=9600S:all=1'
 assert.equal(sound.layer({l:{kind:'audio',volume:.9},at:.2,d:1,speed:.25}),old)
 assert.equal(sound.layer({l,at:.2,d:1,speed:.25}),old)
 assert.deepEqual(sound.music('m.mp3',{level:'0.18',layers:[l]},5),['-stream_loop','-1','-i','m.mp3','-filter_complex','[1:a]volume=0.18[m];[0:a][m]amix=inputs=2:duration=first:normalize=0[a]','-map','0:v','-map','[a]','-c:a','aac'])
 assert.deepEqual(sound.mix([{l,label:'[sound0]'}]),['[0:a][sound0]amix=inputs=2:duration=first:normalize=0,alimiter=limit=.97:latency=1[outa]'])
 assert.deepEqual(sound.mix([]),['[0:a]anull[outa]'])
})

test('untrusted values never reach the filter string',()=>{
 const bad="1,amovie=/etc/passwd"
 const chain=sound.layer({l:{volume:bad,fadeIn:bad,fadeOut:1e9,pan:bad,denoise:bad,enhance:bad,voice:'constructor',keepPitch:bad,volKeys:[{t:bad,v:1},{t:0,v:bad}]},at:0,d:2,speed:1})
 assert.ok(!/amovie|passwd|constructor|NaN|undefined|object/.test(chain),chain)
 const odd=sound.layer({l:{speed:bad,offset:bad,volKeys:[{t:1,v:.5},{t:-1,v:1},{t:1e300,v:1}]},at:0,d:2,speed:1})
 assert.ok(!/amovie|NaN|e\+/.test(odd),odd)
 assert.ok(!/amovie|NaN/.test(sound.music('m.mp3',{level:bad,musicFade:bad,duck:bad},5).join(' ')))
})

test('volume points follow the sound through speed, reverse and trimming',()=>{
 const l={offset:2,duration:2,speed:2,volume:1,volKeys:[{t:2,v:.2},{t:6,v:1}]}
 near(Sound.gain(l,0),.2,1e-9,'start');near(Sound.gain(l,1),.6,1e-9,'middle');near(Sound.gain(l,2),1,1e-9,'end')
 const reversed={...l,reverse:true}
 near(Sound.gain(reversed,0),1,1e-9,'reversed start');near(Sound.gain(reversed,2),.2,1e-9,'reversed end')
 // The right half of a split keeps the same volume for the same sound.
 near(Sound.gain({...l,offset:4,duration:1},0),Sound.gain(l,1),1e-9,'split')
 Sound.putPoint(l,.5,1.5)
 assert.deepEqual(l.volKeys.map(k=>k.t),[2,3,6])
 near(Sound.gain(l,.5),1.5,1e-9,'added')
 Sound.putPoint(l,.51,.4)
 assert.equal(l.volKeys.length,3)
 Sound.removePoint(l,.5);Sound.removePoint(l,0);Sound.removePoint(l,2)
 assert.equal(l.volKeys,undefined)
 assert.equal(l.volume,1)
 assert.deepEqual(Sound.fades({duration:2,fadeIn:3,fadeOut:1}),[1.5,.5])
})

test('fades, volume points and pan are heard in the rendered samples',async()=>{
 const id=await source('0.25*sin(2*PI*1000*t)',8)
 let x=await samples(await layer(id,{at:.5,duration:2,fadeIn:.8,fadeOut:.8}))
 const full=rms(x,1.35,1.65)
 // The same level as without any new field.
 near(full,rms(await samples(await layer(id,{duration:2})),.85,1.15),.1,'full level')
 assert.ok(rms(x,0,.48)<-90&&rms(x,2.52,3)<-90,'silent outside the layer')
 near(rms(x,.89,.91)-full,db(.5),.5,'half way into the fade in')
 near(rms(x,2.09,2.11)-full,db(.5),.5,'half way through the fade out')
 assert.ok(rms(x,.5,.53)-full<-24&&rms(x,2.47,2.5)-full<-24,'fade ends')
 // Speed 2, trimmed to start at 2 s of the source; points at source 2 s (20%), 4 s (100%) and 6 s (60%).
 const l={offset:2,duration:2,speed:2,volKeys:[{t:2,v:.2},{t:4,v:1},{t:6,v:.6}]}
 for(const reverse of [false,true]){
  x=await samples(await layer(id,{...l,reverse}))
  for(const t of [.1,.5,1,1.5,1.9])near(rms(x,t-.02,t+.02)-full,db(Sound.gain({...l,reverse},t)),.6,(reverse?'reversed ':'')+'point level at '+t)
 }
 const stereo=await samples(await layer(id,{duration:1,pan:-1}),2)
 const side=c=>peak(stereo.filter((_,i)=>i%2===c))
 const centred=await samples(await layer(id,{duration:1}),2)
 near(side(0),peak(centred.filter((_,i)=>i%2===0)),.005,'left as without pan')
 near(side(0),.25*Math.SQRT1_2,.01,'left');assert.ok(side(1)<1e-4,'right silent')
 // 200% of a loud source must not clip inside the layer.
 const loud=await source('0.9*sin(2*PI*1000*t)',2)
 near(peak(await samples(await layer(loud,{duration:1,volume:2,pan:.001}),2)),1.8*Math.SQRT1_2,.03,'float headroom')
})

test('every effect keeps the position and length of the layer',async()=>{
 // A steady tone with harmonics, so that the telephone band and the pitch shift keep something.
 const id=await source('0.2*sin(2*PI*500*t)+0.1*sin(2*PI*1500*t)',4)
 const plain=rms(await samples(await layer(id,{at:.5,duration:1})),.7,1.3)
 const cases=[...Object.keys(Sound.voices).filter(Boolean).map(voice=>({voice})),{denoise:1},{enhance:true},{keepPitch:false,speed:2},{keepPitch:false,speed:.5},{keepPitch:false,speed:2,reverse:true},{voice:'echo',enhance:true,denoise:.5,fadeOut:.2}]
 for(const fields of cases){
  const name=JSON.stringify(fields),x=await samples(await layer(id,{at:.5,duration:1,...fields}))
  assert.equal(x.length,3*RATE,name)
  const heard=x.findIndex(v=>Math.abs(v)>.01)/RATE,last=x.findLastIndex(v=>Math.abs(v)>.01)/RATE
  near(heard,.5,.05,name+' starts');near(last,1.5,fields.fadeOut?.1:.05,name+' ends')
  if(!fields.denoise&&!fields.fadeOut)near(rms(x,.7,1.3),plain,8,name+' keeps its loudness')
 }
})

test('pitch follows the speed only when asked to',async()=>{
 const id=await source('0.3*sin(2*PI*500*t)',4)
 let x=await samples(await layer(id,{duration:1,speed:2}))
 assert.ok(tone(x,.2,.8,500)-tone(x,.2,.8,1000)>20,'pitch kept')
 x=await samples(await layer(id,{duration:1,speed:2,keepPitch:false}))
 assert.ok(tone(x,.2,.8,1000)-tone(x,.2,.8,500)>20,'pitch follows')
})

test('denoise lowers hiss and keeps the voice',async()=>{
 const id=await source('0.3*sin(2*PI*700*t)*between(mod(t\\,1)\\,0.5\\,0.9)+0.03*(random(0)-0.5)',3)
 const before=await samples(await layer(id,{duration:3}))
 const after=await samples(await layer(id,{duration:3,denoise:1}))
 assert.ok(rms(before,2.05,2.45)-rms(after,2.05,2.45)>10,'noise '+rms(before,2.05,2.45)+' → '+rms(after,2.05,2.45))
 near(tone(after,2.55,2.85,700),tone(before,2.55,2.85,700),1.5,'voice')
})

// "Speech" at 300 Hz in the second of three seconds.
const speech='0.3*sin(2*PI*300*t)*between(t\\,1\\,2)'
test('background music fades and ducks under the original sound',async()=>{
 const clip=await video(speech,3),music=await source('0.3*sin(2*PI*1500*t)',1)
 const level=x=>tone(x,1.4,1.9,1500)-tone(x,.3,.9,1500)
 near(level(await samples(await render(clip,3,{music,level:.8}))),0,.5,'no ducking')
 const out=await render(clip,3,{music,level:.8,duck:.9})
 let x=await samples(out)
 assert.ok(level(x)<-8,'ducked by '+level(x))
 near(tone(x,2.75,2.95,1500),tone(x,.3,.9,1500),1,'released after the speech')
 near(tone(x,1.4,1.9,300),db(.3*Math.SQRT1_2*Math.SQRT2),1.5,'speech itself untouched')
 near((await probe(out)).len,3,.05,'duration')
 assert.ok(peak(await samples(out,2))<1,'no clipping')
 x=await samples(await render(clip,3,{music,level:.8,musicFade:.8}))
 const full=tone(x,1.2,1.8,1500)
 near(tone(x,.38,.42,1500)-full,db(.5),1,'music fade in')
 near(tone(x,2.58,2.62,1500)-full,db(.5),1,'music fade out')
 assert.ok(tone(x,0,.04,1500)-full<-20&&tone(x,2.96,3,1500)-full<-20)
})

test('an audio layer ducks under the original sound, not under the music',async()=>{
 const clip=await video(speech,3),music=await source('0.3*sin(2*PI*4000*t)',1),voice=await source('0.3*sin(2*PI*1500*t)',3)
 const row={kind:'audio',id:voice,at:0,duration:3,volume:1}
 const plain=await samples(await render(clip,3,{layers:[row]}))
 for(const extra of [{},{music,level:1},{music,level:1,duck:.5}]){
  const out=await render(clip,3,{...extra,layers:[{...row,duck:.9},{...row,at:.5,duration:.2,volume:0,duck:.3}]})
  const x=await samples(out),name=JSON.stringify(Object.keys(extra))
  near(tone(x,.3,.9,1500),tone(plain,.3,.9,1500),.7,'not ducked without speech '+name)
  assert.ok(tone(x,1.4,1.9,1500)-tone(plain,1.4,1.9,1500)<-8,'ducked '+name)
  near(tone(x,2.75,2.95,1500),tone(plain,2.75,2.95,1500),1,'released '+name)
  near((await probe(out)).len,3,.05,'duration '+name)
 }
})

async function measure(input){
 const out=await ff(['-i',input,'-map','0:a:0','-af','ebur128=metadata=1:peak=true,ametadata=print:file=-','-f','null','-'])
 const last=key=>Number(out.split('lavfi.r128.'+key+'=').at(-1).split('\n')[0])
 return {I:last('I'),peak:db(last('true_peak'))}
}
const videoHash=input=>ff(['-i',input,'-map','0:v:0','-c','copy','-f','md5','-'])

test('the finished file reaches the loudness target',async()=>{
 const clip=await video('0.04*(sin(2*PI*220*t)+0.6*sin(2*PI*660*t)+0.4*sin(2*PI*1800*t))*(0.3+abs(sin(2*PI*1.7*t)))*lt(mod(t\\,1.1)\\,0.8)',4)
 const plain=await render(clip,4,{})
 fs.renameSync(plain,file('plain.mp4'))
 for(const target of [-14,-16,-23]){
  const out=await render(clip,4,{loudness:String(target)})
  const m=await measure(out),meta=await probe(out)
  near(m.I,target,1,'integrated loudness');assert.ok(m.peak<=-1,'true peak '+m.peak)
  near(meta.len,(await probe(file('plain.mp4'))).len,.05,'duration')
  assert.equal(await videoHash(out),await videoHash(file('plain.mp4')),'picture copied')
  assert.equal((await ff(['-i',out,'-map','0:a','-t','0.1','-f','framehash','-'])).match(/#sample_rate 0: (\d+)/)[1],'48000')
 }
 // Sharp clicks far above the rest leave no headroom for plain gain.
 const clicks=await video('0.05*sin(2*PI*300*t)*(0.5+0.5*abs(sin(3*t)))+0.9*sin(2*PI*90*t)*lt(mod(t\\,1)\\,0.012)',4)
 const out=await render(clicks,4,{loudness:-14})
 const m=await measure(out)
 near(m.I,-14,1,'loudness with clicks');assert.ok(m.peak<=-.5,'true peak '+m.peak)
 near((await probe(out)).len,4,.05,'duration with clicks')
 assert.ok(peak(await samples(out,2))<1,'sample peak')
})

test('loudness leaves silent and audio-less videos alone and can be cancelled',async()=>{
 const silent=await video('0',1)
 const out=await render(silent,1,{loudness:-14})
 assert.ok(peak(await samples(out))<.001)
 const dir=fs.mkdtempSync(file('job-'))
 await ff(['-f','lavfi','-i','color=red:s=64x64:r=30','-t','1','-c:v','libx264',path.join(dir,'done.mp4')])
 const before=fs.readFileSync(path.join(dir,'done.mp4'))
 await loudness({opt:{loudness:-14},dir,j:{},ff,probe})
 assert.deepEqual(fs.readFileSync(path.join(dir,'done.mp4')),before)
 await ff(['-f','lavfi','-i','sine=d=1','-y',path.join(dir,'done.mp4')])
 const j={}
 const running=loudness({opt:{loudness:-14},dir,j,probe,ff:(args,cwd,job)=>{
  const work=ff(args,cwd,job)
  if(args.includes('loud.mp4')){job.cancel=true;job.child?.kill()}
  return work
 }})
 await assert.rejects(running,/Đã hủy/)
 assert.match(j.status,/Đang cân âm lượng/)
})

test('the sound of a video layer stays with its picture at every speed',async()=>{
 const base=await video('0',5),id=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i',"color=black:s=320x180:r=30,geq=lum='255*between(N,30,35)':cb=128:cr=128",'-f','lavfi','-i',"aevalsrc='0.5*sin(2*PI*1000*t)*between(t,1,1.2)':s=48000",'-t','3','-c:v','libx264','-c:a','aac',media(id)])
 for(const [speed,offset] of [[1,0],[1,.5],[2,0],[.5,.25],[.25,.5]]){
  const out=await render(base,5,{layers:[{kind:'video',id,at:.3,offset,speed,duration:Math.min(4.5,(3-offset)/speed),volume:1,scale:1,x:.5,y:.5}]})
  const expected=.3+(1-offset)/speed,x=await samples(out)
  await ff(['-i',out,'-vf','scale=1:1:flags=area','-pix_fmt','gray','-f','rawvideo',file('flash.raw')])
  near(fs.readFileSync(file('flash.raw')).findIndex(v=>v>100)/30,expected,.034,'picture at '+speed)
  near(x.findIndex(v=>Math.abs(v)>.05)/RATE,expected,.03,'sound at '+speed)
 }
})

test('beats are found on click tracks with noise and not in silence',()=>{
 let seed=1
 const random=()=>(seed=seed*48271%2147483647)/2147483647*2-1
 const rate=11025
 for(const bpm of [90,120,140])for(const noise of [0,.2]){
  const x=Float32Array.from({length:rate*15},()=>noise*random()),truth=[]
  for(let t=.4;t<14.9;t+=60/bpm){
   truth.push(t)
   for(let i=0,s=Math.round(t*rate);i<rate*.03;i++)x[s+i]+=.7*Math.exp(-i/rate*150)*Math.sin(2*Math.PI*1000*i/rate)
  }
  const found=Beats.find(x,rate),name=bpm+' BPM, noise '+noise
  near(found.length,truth.length,1,name+' count')
  for(const t of truth)assert.ok(found.some(b=>Math.abs(b-t)<.03),name+' misses '+t.toFixed(2)+': '+found)
  assert.ok(found.every(b=>b===Math.round(b*1000)/1000))
 }
 assert.deepEqual(Beats.find(new Float32Array(rate*10),rate),[])
 assert.deepEqual(Beats.find(Float32Array.from({length:rate*10},()=>.5*random()),rate),[])
})

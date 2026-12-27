'use strict'
// Real renders of the main track: timing of picture and sound, transitions, clip look and export formats.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto'),{execFileSync}=require('node:child_process')
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-export-'))
const {media,ff,task,probe}=require('../src/server/engine.cjs'),{tool}=require('../src/server/platform.cjs')
const exporter=require('../src/server/export.cjs'),effects=require('../src/server/effects.cjs')
test.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))

const file=name=>path.join(home,name)
async function source(filter,seconds,sound='aevalsrc=0:s=48000'){
 const id=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i',filter,'-f','lavfi','-i',sound,'-t',String(seconds),'-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',media(id)])
 return id
}
const merge=async(clips,opt={})=>(await task({mode:'merge',clips,opt:{ratio:'16:9',resolution:480,...opt}},{gpu:false})).map(n=>path.join(home,'Renders',n))[0]
const streams=f=>JSON.parse(execFileSync(tool('ffprobe'),['-v','error','-show_entries','stream=codec_type,codec_name,codec_tag_string,width,height,r_frame_rate,nb_frames,duration','-of','json',f])).streams
// Frame times with the mean of a cropped area, in rgb.
async function frames(f,crop='iw:ih:0:0',size=1){
 await ff(['-i',f,'-an','-vf','crop='+crop+',scale='+size+':'+size,'-fps_mode','passthrough','-pix_fmt','rgb24','-f','rawvideo','frames.raw'],home)
 const data=fs.readFileSync(file('frames.raw'))
 const times=execFileSync(tool('ffprobe'),['-v','error','-select_streams','v','-show_entries','frame=pts_time','-of','csv=p=0',f]).toString().trim().split('\n').map(parseFloat)
 return times.map((t,i)=>({t,rgb:[...data.subarray(i*3*size*size,(i+1)*3*size*size)]}))
}
async function samples(f){
 await ff(['-i',f,'-vn','-ac','1','-ar','8000','-f','s16le','sound.raw'],home)
 const b=fs.readFileSync(file('sound.raw'))
 return Array.from({length:b.length/2},(_,i)=>b.readInt16LE(i*2))
}
const starts=(list,on)=>list.filter((x,i)=>on(x)&&!(i&&on(list[i-1])))
const flashes=async f=>starts(await frames(f),x=>x.rgb[0]>160&&x.rgb[1]>160).map(x=>x.t)
async function beeps(f){
 const out=[]
 ;(await samples(f)).forEach((v,i)=>{if(Math.abs(v)>9000){const t=i/8000;if(!out.length||t-out.at(-1).last>.2)out.push({t,last:t});else out.at(-1).last=t}})
 return out.map(x=>x.t)
}
const rms=(list,from,to)=>Math.sqrt(list.slice(from*8000,to*8000).reduce((s,v)=>s+v*v,0)/((to-from)*8000))
const power=(list,at,hz)=>{let c=0,s=0;for(let n=0;n<800;n++){const v=list[Math.round(at*8000)+n],a=2*Math.PI*n*hz/8000;c+=v*Math.cos(a);s+=v*Math.sin(a)}return Math.hypot(c,s)/400}

// Six seconds of black with a white flash and a 1 kHz beep at 1, 3 and 5 s.
const flash=()=>source("color=black:s=320x180:r=30,drawbox=color=white:t=fill:enable='between(t,0.99,1.19)+between(t,2.99,3.19)+between(t,4.99,5.19)'",6,
 "aevalsrc='sin(2*PI*1000*t)*(between(t,1,1.2)+between(t,3,3.2)+between(t,5,5.2))':s=48000")
// quiet 1.5–2.5 s is cut as frames 48–71, 23 frames.
const gap={quiet:[[1.5,2.5]],auto:{silence:true}},removed=23/30
// What a clip of the flash source should give, worked out without Auto.plan.
function expected(c,fps=30){
 const speed=c.speed||1,cut=c.quiet?removed:0
 return {length:(c.quiet?Math.round((180-23)/speed):Math.round(180/speed))/30,flashes:[1,3,5].map(t=>(t-(t>2?cut:0))/speed)}
}
// Checks total length, and that each visible flash and each beep sit where expected, within a frame.
async function timing(f,clips,fps=30,hidden=[],label=''){
 let at=0
 const want=[]
 for(const c of clips){const x=expected(c,fps);for(const t of x.flashes)want.push(at+t);at+=x.length}
 const meta=await probe(f),video=streams(f).find(s=>s.codec_type==='video'),frame=1/fps
 assert.ok(Math.abs(Number(video.duration)-at)<=frame+.001,label+' picture length '+video.duration+' ≠ '+at)
 // AAC pads the end of the file by up to a packet.
 assert.ok(meta.len-at<=frame+.001&&meta.len>=at-frame,label+' file length '+meta.len+' ≠ '+at)
 // Flashes under B-roll, wholly or in part, are not compared.
 const open=t=>!hidden.some(([a,b])=>t>a-.45&&t<b+.05)
 const seen=(await flashes(f)).filter(open),heard=await beeps(f),shown=want.filter(open)
 assert.equal(heard.length,want.length,label+' beeps '+heard)
 assert.equal(seen.length,shown.length,label+' flashes '+seen+' want '+shown)
 want.forEach((t,i)=>assert.ok(Math.abs(heard[i]-t)<=frame+.025,label+' beep '+heard[i]+' ≠ '+t))
 // The first frame of each stream starts a packet late, so compare sound with picture, and both with the plan.
 shown.forEach((t,i)=>{
  assert.ok(Math.abs(seen[i]-t)<=frame+.025,label+' flash '+seen[i]+' ≠ '+t)
  const beep=heard[want.indexOf(t)]
  assert.ok(Math.abs(seen[i]-beep)<=1/30+.002,label+' picture and sound apart: '+seen[i]+' / '+beep)
 })
}

test('each speed, with and without removed gaps, keeps picture and sound together',async()=>{
 const id=await flash()
 for(const speed of [.25,.5,1,1.5,2,4])for(const cut of [{},gap]){
  const clips=[{id,start:0,end:6,volume:1,speed,...cut}]
  await timing(await merge(clips),clips,30,[],'speed '+speed+(cut.quiet?' with gap':''))
 }
})

test('several clips do not drift, at every frame rate',async()=>{
 const id=await flash(),base={id,start:0,end:6,volume:1}
 const many=Array.from({length:12},()=>({...base}))
 await timing(await merge(many),many,30,[],'12 clips')
 const clips=[{...base,speed:1.3},{...base,speed:.7,...gap},{...base,speed:1.1},{...base,speed:3}]
 for(const fps of [24,25,30,50,60]){
  const out=await merge(clips.map(c=>({...c})),{fps})
  assert.equal(streams(out).find(s=>s.codec_type==='video').r_frame_rate,fps+'/1')
  await timing(out,clips,fps,[],fps+' fps')
 }
})

test('speed, gaps, captions, B-roll, zoom, transitions and layers together',async()=>{
 const id=await flash(),roll=await source('color=0x004000:s=320x180:r=30',5),tone=randomUUID()+'.wav'
 await ff(['-f','lavfi','-i','sine=frequency=300:duration=3','-af','volume=2','-ar','48000',media(tone)])
 const auto={silence:true,zoom:true,roll:true,rollSec:.6,sfx:false,rolls:[{id:roll,name:'b',len:5}]}
 const base={id,start:0,end:6,volume:1}
 const clips=[
  {...base,speed:.5,quiet:gap.quiet,auto,lines:[{s:4,e:4.6,t:'CHỮ PHỤ ĐỀ'}],trans:{type:'fade',duration:.5}},
  {...base,speed:2,trans:{type:'wipeleft',duration:.3}},
  {...base,speed:1.5,quiet:gap.quiet,auto:{silence:true}}]
 const layers=[{kind:'text',text:'Lớp',at:0,duration:2,y:.12,x:.1,scale:.05,keys:[]},{kind:'audio',id:tone,at:.1,duration:1,volume:.2}]
 const out=await merge(clips,{layers,multitrack:true,resolution:720})
 const [a,b,c]=clips
 assert.equal(a.edits.length,expected(a).length);assert.equal(b.edits.length,3);assert.equal(c.edits.length,expected(c).length)
 assert.equal(a.edits.rolls.length,1)
 const r=a.edits.rolls[0]
 await timing(out,clips,30,[[r.s,r.e]],'combined')
 // The caption source time 4–4.6 s is output time (4 − gap) / speed, and lasts 1.2 s.
 const band=await frames(out,'480:110:400:570'),bright=t=>band.find(x=>x.t>=t).rgb[0]
 const from=(4-removed)*2
 assert.ok(bright(from+.6)>bright(from-.3)+5&&bright(from+.6)>bright(from+1.5)+5,'caption timing '+[bright(from-.3),bright(from+.6),bright(from+1.5)])
 const mid=(await frames(out,'40:40:620:340')).find(x=>x.t>=(r.s+r.e)/2).rgb
 assert.ok(mid[1]>30&&mid[0]<30,'B-roll '+mid)
 assert.ok(power(await samples(out),.5,300)>1000,'audio layer')
})

test('a transition starts at the cut, keeps the length and hides the click',async()=>{
 const hum='aevalsrc=0.5*sin(2*PI*440*t):s=48000'
 // Red for two seconds, then green: a clip ending at 2 s has real green frames left to carry on with.
 const red=await source("color=red:s=320x180:r=30,drawbox=color=0x00ff00:t=fill:enable='gte(t,1.99)'",4,hum),blue=await source('color=blue:s=320x180:r=30',4,hum)
 const next={id:blue,start:0,end:2,volume:1}
 const at=async(f,t,crop='40:40:400:200')=>(await frames(f,crop)).find(x=>x.t>=t-.001).rgb
 const plain=await merge([{id:red,start:0,end:2,volume:1},{...next}])
 const real=await merge([{id:red,start:0,end:2,volume:1,trans:{type:'fade',duration:1}},{...next}])
 assert.equal(streams(real)[0].nb_frames,streams(plain)[0].nb_frames)
 assert.ok((await at(real,1.9))[0]>200,'before the cut')
 const half=await at(real,2.5)
 assert.ok(half[1]>90&&half[2]>90&&half[0]<40,'source frames after the cut mix with the next clip '+half)
 assert.ok((await at(real,3.1))[2]>200&&(await at(real,3.1))[1]<40,'after the transition')
 // With removed gaps, or at the end of the source, the last picture is held instead.
 for(const clip of [{id:red,start:0,end:2,quiet:[[.5,1.2]],auto:{silence:true}},{id:blue,start:2,end:4}]){
  const other=clip.id===red?next:{id:red,start:0,end:2,volume:1},f=await merge([{volume:1,...clip,trans:{type:'fade',duration:1}},{...other}])
  const cut=clip.quiet?2-Math.floor(1.08*30-Math.ceil(.6*30))/30:2,mixed=await at(f,cut+.5)
  if(clip.quiet)assert.ok(mixed[0]>90&&mixed[2]>90&&mixed[1]<40,'held red frame '+mixed)
  else assert.ok(mixed[0]>90&&mixed[2]>90,'held blue frame '+mixed)
 }
 const sound=await samples(real)
 assert.ok(rms(sound,1.996,2.004)<rms(sound,1.9,1.98)*.6&&rms(sound,2.1,2.2)>rms(sound,1.9,1.98)*.8,'short dip at the cut '+[rms(sound,1.996,2.004),rms(sound,1.9,1.98)])
 // Wipe: half way through, one side is already the new clip.
 const wipe=await merge([{id:red,start:0,end:2,volume:1,trans:{type:'wipeleft',duration:1}},{...next}])
 assert.ok((await at(wipe,2.5,'40:40:40:200'))[1]>150&&(await at(wipe,2.5,'40:40:770:200'))[2]>150,'wipe')
 // Every offered transition renders in this FFmpeg.
 for(const type of Object.keys(require('../src/shared/track.js').transitions)){
  const f=await merge([{id:red,start:0,end:.5,volume:1,trans:{type,duration:2}},{...next,end:.4}])
  assert.equal(Number(streams(f)[0].nb_frames),27,type)
 }
})

test('speech is as loud at any speed as it was recorded',async()=>{
 // A voice made of overtones whose pitch and strength move, as in speech.
 const id=await source('color=gray:s=160x90:r=30',6,"aevalsrc='(.4+.3*sin(2*PI*4*t))*("+[1,2,3,5,8,13].map(k=>'sin(2*PI*'+k+'*(140*t+6*sin(2*PI*.7*t)))/'+k).join('+')+")*.4':s=48000")
 const loud=async c=>{const x=await samples(await merge([{id,start:0,end:6,volume:1,...c}]));return rms(x,.2,x.length/8000-.2)}
 const plain=await loud({})
 for(const c of [{speed:.5},{speed:.9},{speed:1.5},{speed:3},{speed:1.5,removed:[[2,3]]}]){
  const off=20*Math.log10(await loud(c)/plain)
  assert.ok(Math.abs(off)<.7,JSON.stringify(c)+' '+off.toFixed(2)+' dB')
 }
 // A clap or a low tone somewhere does not change the speech around it, and loud sound that is not measured, far into a
 // long clip, does not clip.
 const voice="(.4+.3*sin(2*PI*4*t))*("+[1,2,3,5,8,13].map(k=>'sin(2*PI*'+k+'*(140*t+6*sin(2*PI*.7*t)))/'+k).join('+')+")"
 const speech=[]
 for(const extra of ['0',"if(between(t,6,6.01),.9*(random(0)*2-1),0)","if(between(t,6,7.5),.6*sin(2*PI*120*t),0)"]){
  const mixed=await source('color=gray:s=160x90:r=30',9,"aevalsrc='if(between(t,5.9,7.6),0,"+voice+"*.2)+"+extra+"':s=48000")
  speech.push(20*Math.log10(rms(await samples(await merge([{id:mixed,start:0,end:9,volume:1,speed:1.25}])),.2,4.5)))
 }
 // This voice is harder on the measuring than a real one, which stays within .3 dB.
 assert.ok(Math.max(...speech)-Math.min(...speech)<1.2,'speech next to nothing, a clap and a tone '+speech)
 const long=await source('color=gray:s=160x90:r=5',260,"aevalsrc='"+voice+"*if(between(t,103,107),.97,.1)':s=48000"),tops=(await samples(await merge([{id:long,start:0,end:260,volume:1,speed:1.5}]))).filter(x=>Math.abs(x)>32700).length
 assert.ok(tops<10,tops+' samples at the limit')
 // Low notes keep their pitch, and what is as loud as can be does not clip.
 const low=await source('color=gray:s=160x90:r=30',4,"aevalsrc='.95*sin(2*PI*41.2*t)':s=48000")
 for(const speed of [.75,1.5]){
  const x=await samples(await merge([{id:low,start:0,end:4,volume:1,speed}]))
  let c=0;for(let i=4000;i<12000;i++)if(x[i-1]<0&&x[i]>=0)c++
  assert.ok(Math.abs(c-41.2)<2,speed+' crosses '+c);assert.ok(Math.max(...x.map(Math.abs))<32760)
 }
})

test('fades leave the transition bright and speed keeps the pitch',async()=>{
 const white=await source('color=white:s=320x180:r=30',4,'aevalsrc=0.5*sin(2*PI*1000*t):s=48000')
 const clips=[{id:white,start:0,end:2,volume:1,speed:2,trans:{type:'fade',duration:.5}},{id:white,start:0,end:2,volume:1,speed:.5}]
 const f=await merge(clips,{fade:true}),luma=await frames(f),at=t=>luma.find(x=>x.t>=t).rgb[0]
 assert.ok(at(0)<40&&at(.5)>200&&at(1.02)>200&&at(1.3)>200&&at(4.95)<60,[at(0),at(.5),at(1.02),at(1.3),at(4.95)].join())
 const sound=await samples(f)
 for(const t of [.3,2.5])assert.ok(power(sound,t,1000)>8000&&power(sound,t,2000)<1500&&power(sound,t,500)<1500,'pitch at '+t)
})

test('flip, rotation, framing, colour and backgrounds reach the pixels',async()=>{
 // Left half red, right half blue, top strip green.
 const id=await source('color=red:s=320x180:r=30,drawbox=x=160:w=160:color=blue:t=fill,drawbox=h=20:color=0x00ff00:t=fill',1)
 const shot=async(clip,opt,x,y)=>{
  const f=await merge([{id,start:0,end:.3,volume:1,...clip}],opt)
  return (await frames(f,'8:8:iw*'+x+'-4:ih*'+y+'-4'))[1].rgb
 }
 const is=(rgb,name)=>{
  const [r,g,b]=rgb,ok={red:r>180&&g<60&&b<60,blue:b>180&&r<60&&g<60,green:g>180&&r<60&&b<60,black:r+g+b<30}[name]
  assert.ok(ok,name+' expected, got '+rgb)
 }
 is(await shot({},{},.25,.5),'red');is(await shot({flip:true},{},.25,.5),'blue')
 is(await shot({rotate:90},{},.55,.2),'red');is(await shot({rotate:90},{},.45,.8),'blue')
 is(await shot({rotate:180},{},.25,.95),'green');is(await shot({rotate:270},{},.55,.8),'red')
 // Wide to tall: the manual position chooses the part that stays.
 const tall={ratio:'9:16',fill:'1'}
 is(await shot({cx:0},tall,.5,.5),'red');is(await shot({cx:1},tall,.5,.5),'blue');is(await shot({cx:1,flip:true},tall,.5,.5),'red')
 is(await shot({zoom:2,cx:1},{},.1,.5),'blue');is(await shot({zoom:2,cy:0},{},.25,.05),'green');is(await shot({zoom:2,cy:1},{},.25,.05),'red')
 // Fitted, zoomed: still a fitted picture with bars.
 is(await shot({zoom:2,cx:0},tall,.5,.5),'red');is(await shot({zoom:2,cx:0},{ratio:'9:16'},.5,.05),'black')
 is(await shot({},{ratio:'9:16',bg:'#00ff00'},.5,.05),'green')
 is(await shot({adj:{saturation:0}},{ratio:'9:16',bg:'#0000ff'},.5,.05),'blue')
 const blurred=await shot({},{ratio:'9:16',fill:'blur'},.2,.22),sharp=await shot({},{ratio:'9:16',fill:'blur'},.2,.5)
 assert.ok(blurred[0]>150&&sharp[0]>180,'blurred backdrop '+blurred)
 const base=await shot({},{},.25,.5)
 assert.ok((await shot({adj:{brightness:-.3}},{},.25,.5))[0]<base[0]-50)
 assert.ok((await shot({adj:{saturation:0}},{},.25,.5))[2]>40)
 assert.ok((await shot({adj:{contrast:.3}},{},.25,.5))[2]>base[2]+15)
 assert.ok((await shot({adj:{temperature:-1}},{},.25,.5))[0]<base[0]-30)
})

test('without the new fields the filter chain is the old one',()=>{
 assert.equal(effects.picture({},{ratio:'16:9'},{},1280,720,''),'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1')
 assert.equal(effects.picture({fx:'mono',speed:1,zoom:1,cx:.5,rotate:0},{ratio:'9:16',fill:true},{},720,1280,''),'scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,setsar=1,hue=s=0')
})

test('ratios, resolutions, codecs and other formats',async()=>{
 const id=await source('testsrc2=s=320x180:r=30',2,'aevalsrc=0.5*sin(2*PI*440*t):s=48000')
 const clip=()=>({id,start:0,end:1,volume:1})
 for(const [ratio,w,h] of [['4:5',480,600],['3:4',480,640],['4:3',640,480],['21:9',1120,480],['2:3',480,720],['other',854,480]]){
  const v=streams(await merge([clip()],{ratio}))[0]
  assert.deepEqual([v.width,v.height],[w,h],ratio)
 }
 const hevc=streams(await merge([clip(),clip()],{codec:'hevc',quality:'small'}))[0]
 assert.deepEqual([hevc.codec_name,hevc.codec_tag_string],['hevc','hvc1'])
 const layered=streams(await merge([clip()],{codec:'hevc',layers:[{kind:'text',text:'x',at:0,duration:1,keys:[]}],multitrack:true}))[0]
 assert.deepEqual([layered.codec_name,layered.codec_tag_string],['hevc','hvc1'])
 const size=async q=>fs.statSync(await merge([clip()],{quality:q})).size
 assert.ok(await size('small')<await size('standard')&&await size('standard')<await size('high'))
 for(const [format,codec] of [['mp3','mp3'],['wav','pcm_s16le']]){
  const out=await merge([clip()],{format})
  assert.ok(out.endsWith('.'+format))
  assert.deepEqual(streams(out).map(s=>s.codec_name),[codec])
  assert.ok(rms(await samples(out),.2,.8)>5000)
 }
 const gif=await merge(Array.from({length:9},()=>({id,start:0,end:2,volume:1})),{format:'gif',ratio:'9:16',resolution:2160})
 assert.ok(gif.endsWith('.gif'))
 const g=streams(gif)[0]
 assert.deepEqual([g.codec_name,g.width,g.r_frame_rate],['gif',480,'12/1'])
 assert.ok(Number(g.nb_frames)<=15*12&&Number(g.nb_frames)>=15*12-2,'gif frames '+g.nb_frames)
 // Volume above 100% is louder in the file.
 const loud=async v=>rms(await samples(await merge([{...clip(),volume:v}])),.2,.8)
 assert.ok(Math.abs(await loud(2)/await loud(1)-2)<.15)
 // Queued and AI Clips renders stay MP4 whatever a stray format says.
 const viral=await task({mode:'batch',clips:[{...clip(),score:80}],opt:{viral:true,format:'gif',ratio:'16:9'}},{gpu:false})
 assert.match(viral.names[0],/^Clip-01-80pt-.*\.mp4$/)
})

test('draft previews are small, whatever the export size',async()=>{
 const id=await source('testsrc2=s=320x180:r=30',2),clips=[{id,start:0,end:1,volume:1}]
 for(const [opt,w,h] of [[{ratio:'16:9',draft:true,resolution:2160},854,480],[{ratio:'9:16',draft:true,resolution:2160},404,720],[{ratio:'16:9',resolution:2160,fps:60,codec:'hevc',format:'gif'},1280,720],[{ratio:'9:16'},720,1280]]){
  await task({mode:'preview',clips:structuredClone(clips),opt:{multitrack:true,...opt}},{gpu:false})
  const v=streams(file('Preview.mp4'))[0]
  assert.deepEqual([v.width,v.height,v.codec_name,v.r_frame_rate],[w,h,'h264','30/1'],JSON.stringify(opt))
 }
})

test('audio layers alone leave the picture stream untouched',async()=>{
 const id=await source('testsrc2=s=320x180:r=30',2),tone=randomUUID()+'.wav'
 await ff(['-f','lavfi','-i','sine=frequency=1000:duration=1','-af','volume=4',media(tone)])
 const md5=async f=>{await ff(['-i',f,'-map','0:v','-c','copy','-f','md5','v.md5'],home);return fs.readFileSync(file('v.md5'),'utf8')}
 const clip=()=>({id,start:0,end:2,volume:1})
 const plain=await merge([clip()]),mixed=await merge([clip()],{layers:[{kind:'audio',id:tone,at:.5,duration:1,volume:1}],multitrack:true})
 assert.equal(await md5(mixed),await md5(plain))
 const sound=await samples(mixed)
 assert.ok(power(sound,1,1000)>1000&&power(sound,.2,1000)<100)
})

test('only hardware encoder failures are retried on the CPU',async()=>{
 const choice={hw:[['hw']],cpu:['cpu']}
 async function attempt(probeOk,failure){
  const used=[],j={}
  const where={j,w:640,h:360,dir:home,ff:async()=>{if(!probeOk)throw Error('Unknown encoder')}}
  const result=await exporter.encode(where,choice,async codec=>{used.push(codec[0]);if(codec[0]==='hw'&&failure)throw Error(failure)}).catch(e=>e.message)
  return {used,result,gpu:j.gpu}
 }
 assert.deepEqual(await attempt(true),{used:['hw'],result:true,gpu:true})
 assert.deepEqual(await attempt(false),{used:['cpu'],result:false,gpu:false})
 assert.deepEqual(await attempt(true,'[h264_nvenc @ 0x1] OpenEncodeSessionEx failed: out of memory (10)'),{used:['hw','cpu'],result:false,gpu:false})
 // The probe still works, so this is the graph's fault: keep the message and do not render twice.
 const broken='[AVFilterGraph @ 0x1] No such filter: nope\n[vost#0:0/h264_nvenc @ 0x2] Could not open encoder before EOF'
 assert.deepEqual(await attempt(true,broken),{used:['hw'],result:broken,gpu:undefined})
 // A real broken graph on the real encoder is run once and reported.
 let runs=0
 await assert.rejects(exporter.encode({ff,j:{},dir:home,w:64,h:64},exporter.profile({}),async codec=>{runs++;await ff(['-f','lavfi','-i','color=s=64x64:d=0.1','-vf','crop=999:999',...codec,'-f','null','-'],home,{})}),/999|crop|Invalid/)
 assert.equal(runs,1)
})

test('when the hardware encoder fails part way, every clip is made again on the CPU',async t=>{
 const id=await flash(),real=exporter.encode,clips=Array.from({length:3},()=>({id,start:0,end:6,volume:1,speed:4})),made=[]
 t.after(()=>exporter.encode=real)
 // The first clip "uses" the hardware encoder, the second falls back.
 let call=0
 exporter.encode=async(where,choice,run)=>{
  await run(choice.cpu)
  made.push(call)
  return call++===0
 }
 const out=await merge(clips)
 assert.equal(made.length,5)
 assert.ok(Math.abs((await probe(out)).len-4.5)<.05)
})

test('a quick look at a joint shows both clips and the transition as the export does',async()=>{
 const red=await source('color=red:s=320x180:r=30',30),blue=await source('color=blue:s=320x180:r=30',30)
 const clips=[{id:blue,start:0,end:5,volume:1},{id:red,start:0,end:20,volume:1,removed:[[2,3]],title:'Mở đầu',trans:{type:'wipeleft',duration:1}},{id:blue,start:0,end:20,volume:1,trans:{type:'fade',duration:1}},{id:red,start:0,end:5,volume:1}]
 const look=async joint=>{await task({mode:'preview',clips:structuredClone(clips),opt:{ratio:'16:9',joint,fade:true,layers:[{kind:'text',text:'x',at:0,duration:1}]}},{gpu:false});return frames(path.join(home,'Preview.mp4'),'40:40:'+(joint===1?'600':'40')+':200')}
 const row=await look(1),length=row.length/30,first=row.findIndex(x=>x.rgb[2]>150)/30
 assert.ok(length>3&&length<5.5,'length '+length)
 assert.ok(row[0].rgb[0]>200&&row.at(-1).rgb[2]>200,'from red to blue without a fade at the ends')
 // The right side changes soon after the joint, which is at least a second from both ends.
 assert.ok(first>1&&first<2.5,'joint at '+first)
 const next=await look(2);assert.ok(next[0].rgb[2]>200&&next.at(-1).rgb[0]>200)
 await assert.rejects(look(3),/đoạn nối sau/);await assert.rejects(look('1'),/đoạn nối sau/)
})

test('a quick look at a joint has the words, title, zoom and sounds of the whole clips',async()=>{
 const id=await source('testsrc2=s=320x180:r=30',24),line=(s,e,t)=>({s,e,t})
 const words='một hai ba bốn năm sáu bảy tám'
 const draft=async(clips,opt)=>{
  const result=await task({mode:'preview',clips:structuredClone(clips),opt:{ratio:'16:9',...opt}},{gpu:false})
  return {at:result.at,rows:await frames(path.join(home,'Preview.mp4'),'iw:ih:0:0',24)}
 }
 const far=(a,b)=>Math.max(...a.map((x,i)=>Math.abs(x-b[i])))
 // auto.zoom has its peak at .65 of the clip unless the story has one.
 const cases={
  plain:[{},{}],
  'title that ended':[{headlineSeconds:3},{}],
  'title with two seconds left of it':[{headlineSeconds:19.5},{}],
  karaoke:[{karaoke:'mint'},{karaoke:'mint'}],
  'zoom elsewhere':[{auto:{zoom:true,zoomPct:30}},{}],
  'zoom at the joint':[{auto:{zoom:true,zoomPct:30},story:{peak:{s:19.4}}},{}],
  curve:[{ramp:[{p:0,v:1},{p:1,v:2}]},{}]
 }
 for(const [name,extra] of Object.entries(cases)){
  const clips=[{id,start:0,end:20,volume:1,title:'Mở đầu',lines:[line(16,20,words)],trans:{type:'wipeleft',duration:.5},...extra[0]},{id,start:2,end:22,volume:1,lines:[line(2.2,9,words)],...extra[1]}]
  const quick=await draft(clips,{joint:0}),full=await draft(clips,{multitrack:true,draft:true})
  const Auto=require('../src/shared/auto.js'),joint=Math.round(Auto.plan(clips[0],clips[0].auto||{},0).length*30),mine=Math.round((quick.at+1.2)*30)
  let worst=0,n=0
  for(let k=-34;k<=45;k++){const a=quick.rows[mine+k],b=full.rows[joint+k];if(a&&b){n++;worst=Math.max(worst,far(a.rgb,b.rgb))}}
  assert.ok(n>75,name+' frames '+n);assert.ok(worst<=15,name+' differs by '+worst)
  if(name!=='curve'&&name!=='zoom at the joint')assert.ok(quick.rows.length<160&&quick.at<.5,name+' is short: '+quick.rows.length+' '+quick.at)
 }
})

test('a look that lifts black leaves black bars black',async()=>{
 const id=await source('color=0xa07050:s=180x320:r=30',1)
 for(const fx of ['faded','soft','vintage','']){
  const bar=(await frames(await merge([{id,start:0,end:1,volume:1,...(fx?{fx}:{})}],{ratio:'16:9'}),'40:40:10:100'))[5].rgb
  assert.ok(Math.max(...bar)<6,fx+' '+bar)
 }
})

test('every colour look of a main clip has the colours that the page shows',async()=>{
 const Look=require('../src/shared/look.js'),Track=require('../src/shared/track.js'),id=await source('color=0xa07050:s=320x180:r=30',1)
 const plain=(await frames(await merge([{id,start:0,end:1,volume:1}])))[5].rgb
 for(const fx of Track.looks.slice(3)){
  const got=(await frames(await merge([{id,start:0,end:1,volume:1,fx}])))[5].rgb
  const want=Look.matrices({fx}).reduce((c,m)=>[0,1,2].map(r=>Math.max(0,Math.min(255,m[r][0]*c[0]+m[r][1]*c[1]+m[r][2]*c[2]+m[r][4]*255))),plain)
  assert.ok(got.every((v,i)=>Math.abs(v-want[i])<=9),fx+' '+got+' / '+want.map(Math.round))
  assert.ok(Look.presets[fx].label)
 }
 assert.equal(Track.look('__proto__'),'');assert.equal(Track.trans({trans:{type:'constructor'}}),null)
})

test('cuts of the user, silence cuts and automatic sounds work together, in the export and in the look at a joint',async()=>{
 const id=await source('testsrc2=s=320x180:r=30',12,'sine=f=300:r=48000')
 const auto={sfx:true,sfxLevel:35},clip=extra=>({id,start:0,end:10,volume:1,auto,trans:{type:'fade',duration:.5},...extra})
 const Auto=require('../src/shared/auto.js')
 const level=(data,t)=>{let sum=0;const a=Math.round(t*8000);for(let i=a;i<a+400;i++)sum+=data[i]**2;return Math.sqrt(sum/400)}
 for(const [name,extra] of Object.entries({none:{},'cut by the user':{removed:[[2,3]]},'cut at both ends':{removed:[[0,1],[9.5,10]]},'fast':{removed:[[2,3]],speed:1.5},silence:{auto:{...auto,silence:true},quiet:[[2,4]]},'silence, sound at the joint':{auto:{...auto,silence:true},quiet:[[2,4]],story:{peak:{s:9.2}}}})){
  const clips=[clip(extra),{id,start:0,end:8,volume:1}],plan=Auto.plan(clips[0],clips[0].auto,0)
  const out=await samples(await merge(structuredClone(clips)));assert.ok(plan.sounds.length,name)
  for(const at of plan.sounds)if(at<plan.length-.1)assert.ok(level(out,at)>level(out,at-.1)*1.05,name+' sound at '+at+': '+level(out,at-.1)+' '+level(out,at))
  const {at}=await task({mode:'preview',clips:structuredClone(clips),opt:{ratio:'16:9',joint:0}},{gpu:false}),look=await samples(path.join(home,'Preview.mp4'))
  const shift=plan.length-(at+1.2)
  for(let t=at+.1;t<at+2;t+=.05)assert.ok(Math.abs(level(look,t)-level(out,t+shift))<=.15*level(out,t+shift)+200,name+' level at '+t+': '+level(look,t)+' '+level(out,t+shift))
 }
})

test('a look at a joint after a short clip shows the end of the transition into it',async()=>{
 const id=await source('testsrc2=s=320x180:r=30',12),clips=[{id,start:0,end:8,volume:1,trans:{type:'fade',duration:1}},{id,start:5,end:6,volume:1,trans:{type:'wipeleft',duration:.5}},{id,start:1,end:9,volume:1}]
 const opt={ratio:'16:9'},read=()=>frames(path.join(home,'Preview.mp4'),'iw:ih:0:0',24)
 const {at}=await task({mode:'preview',clips:structuredClone(clips),opt:{...opt,joint:1}},{gpu:false}),quick=await read()
 await task({mode:'preview',clips:structuredClone(clips),opt:{...opt,multitrack:true,draft:true,joint:1}},{gpu:false});const full=await read()
 assert.ok(full.length>480,'a whole draft ignores the joint')
 for(let k=-34;k<45;k++){const a=quick[Math.round((at+1.2)*30)+k].rgb,b=full[270+k].rgb;assert.ok(Math.max(...a.map((x,i)=>Math.abs(x-b[i])))<=15,'frame '+k)}
 await assert.rejects(task({mode:'preview',clips,opt:{...opt,joint:-1}},{gpu:false}),/đoạn nối sau/)
})

test('a look at a joint after several short clips shows all their transitions',async()=>{
 const id=await source('testsrc2=s=320x180:r=30',12),c=(start,end,type,duration)=>({id,start,end,volume:1,...type&&{trans:{type,duration}}})
 const read=()=>frames(path.join(home,'Preview.mp4'),'iw:ih:0:0',24),opt={ratio:'16:9'},Auto=require('../src/shared/auto.js')
 for(const clips of [[c(0,8,'fade',1),c(5,5.6,'wipeleft',.5),c(8,8.5,'slideup',.5),c(1,9)],[c(0,8,'fade',1),c(5,5.6,'wipeleft',.6),c(8,8.4,'circleopen',.4),c(3,3.5,'fade',.5),c(1,9)]]){
  const joint=clips.length-2,place=Math.round(clips.slice(0,-1).reduce((n,x,i)=>n+Auto.plan(x,{},i).length,0)*30)
  const {at}=await task({mode:'preview',clips:structuredClone(clips),opt:{...opt,joint}},{gpu:false}),quick=await read()
  await task({mode:'preview',clips:structuredClone(clips),opt:{...opt,multitrack:true,draft:true}},{gpu:false});const full=await read()
  assert.ok(quick.length<200)
  for(let k=-35;k<45;k++){const a=quick[Math.round((at+1.2)*30)+k].rgb,b=full[place+k].rgb;assert.ok(Math.max(...a.map((x,i)=>Math.abs(x-b[i])))<=15,clips.length+' clips, frame '+k)}
 }
})

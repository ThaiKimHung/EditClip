'use strict'
// Speed curves: the shared maths, the planner, and real renders where picture, sound and captions must follow
// the curve.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto'),{execFileSync}=require('node:child_process')
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-ramp-'))
const {media,ff,task,probe}=require('../src/server/engine.cjs'),{tool}=require('../src/server/platform.cjs')
const Ramp=require('../src/shared/ramp.js'),Auto=require('../src/shared/auto.js'),Track=require('../src/shared/track.js')
const CaptionLines=require('../src/shared/caplines.js'),effects=require('../src/server/effects.cjs')
test.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))

const close=(a,b,tol,label)=>assert.ok(Math.abs(a-b)<=tol,(label||'')+' '+a+' ≠ '+b)
const curves=Object.fromEntries(Object.entries(Ramp.presets).map(([k,v])=>[k,v.points]))
// Output seconds at kept source second x, integrated from the eased speed itself and not from the table.
function integral(points,kept){
 const n=20000,sum=[0]
 for(let i=0;i<n;i++)sum.push(sum[i]+kept/n/Ramp.speedAt(points,(i+.5)/n))
 return x=>{const u=Math.max(0,Math.min(n,x/kept*n)),k=Math.min(n-1,Math.floor(u));return sum[k]+(u-k)*(sum[k+1]-sum[k])}
}

test('only well formed curves count, and speeds are limited',()=>{
 assert.equal(Ramp.clean([{p:0,v:1},{p:1,v:9}])[1].v,4)
 assert.equal(Ramp.clean([{p:0,v:.01},{p:1,v:1}])[0].v,.25)
 for(const bad of [null,'x',{},[],[{p:0,v:1}],[{p:0,v:1},{p:.5,v:1}],[{p:.1,v:1},{p:1,v:1}],[{p:0,v:1},{p:.5,v:1},{p:.5,v:2},{p:1,v:1}],
  [{p:0,v:'2'},{p:1,v:1}],[{p:0,v:NaN},{p:1,v:1}],[{p:0,v:1},null],Array.from({length:49},(_,i)=>({p:i/48,v:1}))])assert.equal(Ramp.clean(bad),null,JSON.stringify(bad))
 for(const points of Object.values(curves))assert.equal(Ramp.clean(points).length,points.length)
 const clip={id:'a',start:0,end:6}
 assert.equal(Auto.plan({...clip,ramp:[{p:0,v:1}],speed:2},{}).length,3,'a broken curve leaves the constant speed')
 assert.equal(Auto.plan({...clip,ramp:Ramp.flat(.5),speed:2},{}).length,12,'a curve replaces the speed')
})

test('the mapping and its inverse agree, follow the eased speed and end on a whole frame',()=>{
 for(const [name,points] of Object.entries(curves))for(const kept of [.4,3,12.34,300]){
  const curve=Ramp.curve(points,kept),want=integral(points,kept)
  close(curve.length*30,Math.round(curve.length*30),1e-6,name)
  close(curve.length,want(kept),1/60+.001*want(kept),name+' length')
  close(curve.out(0),0,1e-9);close(curve.out(kept),curve.length,1e-9,name)
  let before=-1
  for(let i=0;i<=200;i++){
   const s=kept*i/200,t=curve.out(s)
   assert.ok(t>before,name+' increasing');before=t
   close(curve.src(t),s,1e-7,name+' inverse at '+s)
   close(t,want(s)*curve.length/want(kept),Math.max(.002,.0005*curve.length),name+' shape at '+s)
  }
 }
 close(Ramp.sourceToOutput(Ramp.flat(2),3,6),1.5,1e-9);close(Ramp.outputToSource(Ramp.flat(2),1.5,6),3,1e-9)
 assert.equal(Ramp.length(Ramp.flat(.25),6),24)
})

test('planned times, source times and imported captions follow the curve around cuts',()=>{
 const c={id:'a',start:2,end:14,quiet:[[3.5,4.5]],removed:[[9,10]],ramp:curves.bullet,lines:[{s:11,e:12,t:'một hai',times:[11,11.5]}],story:{peak:{s:8,e:9}}}
 const plan=Auto.plan(c,{silence:true,zoom:true,sfx:true})
 assert.equal(plan.gaps.length,2)
 const want=integral(curves.bullet,plan.ramp.whole),scale=plan.length/want(plan.ramp.whole)
 close(plan.clean[0].s,want(plan.ramp.whole-(c.end-11))*scale,.01,'caption start')
 close(plan.clean[0].times[1],want(plan.ramp.whole-(c.end-11.5))*scale,.01,'word time')
 for(const t of [2,3,5,8.9,10.5,13.9])close(Track.sourceAt(c,plan,plan.map(t)),t,1e-6,'round trip '+t)
 for(const t of [...plan.sounds,plan.zoomAt])assert.ok(t>=0&&t<=plan.length)
 const back=CaptionLines.toClips(plan.clean.map(x=>({s:x.s,e:x.e,t:x.t})),[c],[plan])
 close(back.lines[0][0].s,11,.02,'imported start');close(back.lines[0][0].e,12,.02,'imported end')
 assert.equal(Track.smooth({smooth:true,speed:2,ramp:curves.bullet}),true)
 assert.equal(Track.smooth({smooth:true,speed:.5,ramp:Ramp.flat(2)}),false)
})

test('cut, lengthened and split curves keep the speed at every source moment',()=>{
 const worst=(points,part,a,b)=>{
  let off=0
  for(let i=0;i<=500;i++){
   const u=i/500,want=Ramp.speedAt(points,Math.max(0,Math.min(1,a+u*(b-a))))
   off=Math.max(off,Math.abs(Ramp.speedAt(part,u)/want-1))
  }
  return off
 }
 for(const [name,points] of Object.entries(curves))for(const [a,b] of [[0,.37],[.37,1],[.45,.55],[.2,.9],[-.25,1],[0,1.5],[0,1]]){
  const part=Ramp.slice(points,a,b)
  assert.ok(Ramp.clean(part),name+' '+a+' '+b+' '+JSON.stringify(part))
  assert.ok(worst(points,part,a,b)<.09,name+' '+a+'–'+b+': '+worst(points,part,a,b))
 }
 // A full curve that is lengthened keeps every speed it had and adds exactly the new part.
 const full=Array.from({length:12},(_,i)=>({p:i/11,v:i%2?2.5:.5}))
 for(const [a,b] of [[0,1.1],[-.2,1],[-.1,1.3]]){
  const part=Ramp.slice(full,a,b)
  assert.ok(Ramp.clean(part)&&worst(full,part,a,b)<.01,a+' '+b)
  close(Ramp.length(part,60*(b-a)),Ramp.length(full,60)+60*(-a/.5+(b-1)/2.5),1/30+.001,a+' '+b)
 }
 // A long clip keeps its length to the frame, however it is cut.
 for(const [name,points] of Object.entries({...curves,ease:[{p:0,v:1},{p:1,v:.5}],steep:[{p:0,v:4},{p:1,v:.25}]}))
  for(const cuts of [[0,.1,1],[0,.5,1],[0,.05,.8,1],[0,.2,.4,.6,.8,1]]){
   const parts=cuts.slice(1).map((b,i)=>Ramp.length(Ramp.slice(points,cuts[i],b),600*(b-cuts[i])))
   close(parts.reduce((a,b)=>a+b),Ramp.length(points,600),(cuts.length-2)/30+.001,name+' cut at '+cuts)
  }
 assert.deepEqual(Ramp.slice(curves.hero,0,1),curves.hero)
 assert.notEqual(Ramp.slice(curves.hero,0,1)[0],curves.hero[0])
 assert.equal(Ramp.slice(undefined,0,1),null)
 assert.ok(Ramp.clean(Ramp.slice(curves.hero,.5,.5)))
})

// Twelve seconds: black with a white flash and a 1 kHz beep at every second from 1 to 11.
const marks=Array.from({length:11},(_,i)=>i+1)
let flashSource
const flash=async()=>{
 if(flashSource)return flashSource
 flashSource=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i',"color=black:s=320x180:r=30,drawbox=color=white:t=fill:enable='between(mod(t+0.01,1),0,0.21)*gte(t,0.5)'",
  '-f','lavfi','-i',"aevalsrc='sin(2*PI*1000*t)*lt(mod(t,1),0.2)*gte(t,0.5)':s=48000",'-t','12','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',media(flashSource)])
 return flashSource
}
const render=async(clips,opt={})=>path.join(home,'Renders',(await task({mode:'merge',clips,opt:{ratio:'16:9',resolution:480,...opt}},{gpu:false}))[0])
const probed=f=>JSON.parse(execFileSync(tool('ffprobe'),['-v','error','-show_entries','stream=codec_type,nb_frames,duration,start_time','-of','json',f])).streams
async function frames(f,crop='iw:ih:0:0'){
 await ff(['-i',f,'-an','-vf','crop='+crop+',scale=1:1','-fps_mode','passthrough','-pix_fmt','rgb24','-f','rawvideo','frames.raw'],home)
 const data=fs.readFileSync(path.join(home,'frames.raw'))
 const times=execFileSync(tool('ffprobe'),['-v','error','-select_streams','v','-show_entries','frame=pts_time','-of','csv=p=0',f]).toString().trim().split('\n').map(parseFloat)
 return times.map((t,i)=>({t,rgb:[...data.subarray(i*3,i*3+3)]}))
}
async function samples(f){
 await ff(['-i',f,'-vn','-ac','1','-ar','8000','-f','s16le','sound.raw'],home)
 const b=fs.readFileSync(path.join(home,'sound.raw'))
 return Array.from({length:b.length/2},(_,i)=>b.readInt16LE(i*2))
}
const flashes=async f=>(await frames(f)).filter((x,i,l)=>x.rgb[0]>150&&x.rgb[1]>150&&!(i&&l[i-1].rgb[0]>150)).map(x=>x.t)
// Onsets of the beeps: the level over 5 ms passes a quarter of full scale.
async function beeps(f){
 const s=await samples(f),out=[]
 let last=-1
 for(let i=0;i+40<s.length;i+=8){
  let e=0
  for(let k=i;k<i+40;k++)e+=s[k]*s[k]
  if(Math.sqrt(e/40)>7000){if(last<0||(i-last)/8000>.1)out.push((i+20)/8000);last=i}
 }
 return out
}
// Where the marks of a clip belong in its output, from the curve and the removed parts alone.
function expected(c,plan){
 const gaps=plan.gaps.map(g=>[c.start+g.a/30,c.start+g.b/30]),before=t=>t-c.start-gaps.reduce((s,[a,b])=>s+Math.max(0,Math.min(b,t)-a),0)
 const shown=marks.filter(m=>m>=c.start&&m<c.end-.2&&!gaps.some(([a,b])=>m>a-.21&&m<b+.01))
 if(!c.ramp)return shown.map(m=>before(m)/(c.speed||1))
 const kept=before(c.end),want=integral(c.ramp,kept),scale=plan.length/want(kept)
 return shown.map(m=>want(before(m))*scale)
}
const worst={flash:0,beep:0,apart:0}
// Each flash and each beep within a frame of the curve and of each other, over the whole render.
// Flashes dimmed by a fade or mixed by a transition are not compared; every beep is.
async function sync(f,clips,opt={},label=''){
 let at=0
 const want=[],dim=[]
 for(const [i,c] of clips.entries()){
  const plan=Auto.plan(c,c.auto||opt,i),seconds=(Math.round((at+plan.length)*30)-Math.round(at*30))/30
  want.push(...expected(c,plan).map(t=>at+t))
  if(opt.fade)dim.push([at,at+.4],[at+seconds-.4,at+seconds])
  // Motion interpolation blends a hard flash into the frames around it.
  if(c.smooth)dim.push([at,at+seconds])
  at+=seconds
 }
 const video=probed(f).find(s=>s.codec_type==='video'),audio=probed(f).find(s=>s.codec_type==='audio')
 close(Number(video.duration),at,1/30+.001,label+' picture length');close(Number(audio.duration),at,.05,label+' sound length')
 // AAC priming moves both streams of the file by the same start offset, as in every export.
 const start=Number(video.start_time)
 const seen=(await flashes(f)).map(t=>t-start),heard=(await beeps(f)).map(t=>t-start)
 const clear=t=>!dim.some(([a,b])=>t>a-.05&&t<b),shown=want.filter(clear),lit=seen.filter(clear)
 assert.equal(lit.length,shown.length,label+' flashes '+lit+' want '+shown)
 assert.equal(heard.length,want.length,label+' beeps '+heard+' want '+want)
 want.forEach((t,i)=>{
  worst.beep=Math.max(worst.beep,Math.abs(heard[i]-t));close(heard[i],t,1/30+.002,label+' beep '+i)
 })
 shown.forEach((t,i)=>{
  const beep=heard[want.indexOf(t)]
  worst.flash=Math.max(worst.flash,Math.abs(lit[i]-t));worst.apart=Math.max(worst.apart,Math.abs(lit[i]-beep))
  close(lit[i],t,1/30+.002,label+' flash '+i);close(lit[i],beep,1/30+.002,label+' picture and sound '+i)
 })
 return shown.length
}
const base=async more=>({id:await flash(),start:0,end:12,volume:1,...more})

const report=name=>console.log('worst error in ms, '+name,JSON.stringify(Object.fromEntries(Object.entries(worst).map(([k,v])=>{worst[k]=0;return [k,Math.round(v*1000)]}))))

test('each preset keeps picture and sound on the curve',async()=>{
 for(const speed of [1,.25]){
  const clips=[await base({speed})]
  await sync(await render(clips),clips,{},'constant '+speed)
 }
 report('constant speed, for comparison')
 for(const [name,points] of Object.entries(curves)){
  const clips=[await base({ramp:points})]
  await sync(await render(clips),clips,{},name)
 }
 report('presets')
})

test('sound that starts after or before the picture stays in step at every speed and with cuts',async()=>{
 const late=randomUUID()+'.mp4',early=randomUUID()+'.mp4',source=media(await flash())
 // One file for each stream, so that a shift of one does not move the other.
 const picture=path.join(home,'picture.mp4'),sound=path.join(home,'sound.wav')
 await ff(['-i',source,'-an','-c:v','libx264','-g','15','-pix_fmt','yuv420p',picture]);await ff(['-i',source,'-vn',sound])
 const join=['-map','0:v','-map','1:a','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac'],shift=['-itsoffset','0.5','-ss','0.5']
 await ff(['-i',picture,...shift,'-i',sound,...join,media(late)])
 await ff([...shift,'-i',picture,'-i',sound,...join,media(early)])
 const starts=f=>Object.fromEntries(probed(media(f)).map(s=>[s.codec_type,Number(s.start_time)]))
 assert.ok(starts(late).audio>.4&&starts(late).video<.1,JSON.stringify(starts(late)))
 assert.ok(starts(early).video>.4&&starts(early).audio<.1,JSON.stringify(starts(early)))
 // At .5 rubberband turns a pure tone down so far, depending on where it starts, that its onset cannot be measured.
 for(const [name,id] of Object.entries({late,early}))
  for(const more of [{ramp:Ramp.flat(1)},{ramp:curves.hero},{speed:.75},{removed:[[4.3,5.6]]},{speed:2,removed:[[4.3,5.6]]},{ramp:curves.bullet,removed:[[4.3,5.6]]}]){
   const clips=[await base({...more,id})]
   await sync(await render(clips),clips,{},name+' '+JSON.stringify(more).slice(0,60))
  }
 for(const [name,id] of Object.entries({late,early})){
  // Zoom, a transition and a second clip count frames or samples as well.
  const clips=[await base({end:4,trans:{type:'fade',duration:.3}}),await base({id,auto:{zoom:true}})]
  await sync(await render(clips,{fade:true}),clips,{fade:true},name+' zoom and transition')
  const slow=[await base({id,speed:.75,smooth:true,auto:{zoom:true}})]
  await sync(await render(slow),slow,{},name+' smooth and zoom')
  // What is measured in the sound is on the same clock as the cuts made from it.
  const dir=fs.mkdtempSync(path.join(home,'quiet-')),meta=await probe(media(id))
  assert.equal(meta.apart,true)
  const quiet=await effects.quiet(media(id),meta,{start:0,end:12},dir,{},ff)
  assert.ok(quiet.length>8)
  for(const m of marks)assert.ok(!quiet.some(([a,b])=>m+.1>a&&m+.1<b),name+' beep '+m+' taken for silence '+JSON.stringify(quiet))
  assert.ok(fs.readdirSync(path.dirname(media(id))).some(f=>f.startsWith(id+'.silence2-')),'old results are not used')
 }
 report('streams that start apart')
})

test('a part without any sound samples still finishes at another speed',{timeout:60000},async()=>{
 const id=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','testsrc2=s=160x90:r=30:d=8','-itsoffset','4','-f','lavfi','-i','sine=d=2','-map','0:v','-map','1:a','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',media(id)])
 for(const c of [{start:0,end:2},{start:6.5,end:8}]){
  const job={},stop=setTimeout(()=>{job.cancel=true;job.child?.kill()},20000)
  try{
   const [f]=await task({mode:'merge',clips:[{id,volume:1,speed:.5,...c}],opt:{ratio:'16:9',resolution:480}},job)
   close(Number(probed(path.join(home,'Renders',f)).find(s=>s.codec_type==='video').duration),(c.end-c.start)*2,.05)
  }finally{clearTimeout(stop)}
 }
})

test('a curve keeps in step with silence cuts, removed parts, smooth motion, zoom, fades and transitions',async()=>{
 const quiet=[[3.3,4.7]],auto={silence:true,zoom:true,sfx:false,roll:false}
 const clips=[
  await base({ramp:curves.bullet,quiet,auto,removed:[[7.3,8.6]],trans:{type:'fade',duration:.5},lines:[{s:9.3,e:9.9,t:'CHỮ PHỤ ĐỀ'}],karaoke:'yellow'}),
  await base({ramp:curves.hero,start:.4,end:8,removed:[[0,.8],[7.5,8]],smooth:true}),
  await base({ramp:curves.montage,speed:3,trans:{type:'wipeleft',duration:.3}}),
  await base({speed:1.5,end:6})]
 const opt={fade:true}
 const out=await render(clips,opt)
 assert.ok(await sync(out,clips,opt,'combined')>15,'flashes compared')
 // The caption appears where its source time 9.3 s lies on the curve.
 const c=clips[0],plan=Auto.plan(c,auto,0),want=integral(c.ramp,plan.ramp.whole),scale=plan.length/want(plan.ramp.whole)
 const gaps=plan.gaps.map(g=>[g.a/30,g.b/30]),keptAt=t=>t-gaps.reduce((s,[a,b])=>s+Math.max(0,Math.min(b,t)-a),0)
 const from=want(keptAt(9.3))*scale,to=want(keptAt(9.9))*scale
 const lit=(await frames(out,'iw:ih/4:0:ih*3/4')).filter(x=>x.t>from-.5&&x.t<to+.5)
 const caption=lit.filter(x=>x.rgb[0]>3&&x.rgb[0]<150)
 assert.ok(caption.length,'caption shown')
 close(caption[0].t,from,.05,'caption start');close(caption.at(-1).t,to,.05,'caption end')
 report('combined')
})

test('smooth motion builds new pictures where a curve is slow',async()=>{
 const id=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','testsrc2=s=320x180:r=30','-t','4','-c:v','libx264','-pix_fmt','yuv420p',media(id)])
 // Frames that repeat the one before, in the slow middle of the curve.
 const repeats=async smooth=>{
  const out=await render([{id,start:0,end:4,volume:1,ramp:curves.bullet,smooth}]),curve=Ramp.curve(curves.bullet,4)
  await ff(['-i',out,'-an','-vf','scale=80:45,format=gray','-fps_mode','passthrough','-f','rawvideo','move.raw'],home)
  const raw=fs.readFileSync(path.join(home,'move.raw')),size=80*45
  let same=0,total=0
  for(let k=Math.ceil(curve.out(1.8)*30);k<curve.out(2.2)*30;k++,total++){
   let off=0
   for(let i=0;i<size;i++)off+=Math.abs(raw[k*size+i]-raw[(k-1)*size+i])
   if(off/size<.5)same++
  }
  return same/total
 }
 const plain=await repeats(false),smoothed=await repeats(true)
 assert.ok(plain>.6&&smoothed<.35,'repeated frames '+plain+' / '+smoothed)
})

test('sound keeps its pitch and has no clicks along the curve',async()=>{
 const id=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','color=gray:s=320x180:r=30','-f','lavfi','-i','aevalsrc=0.5*sin(2*PI*440*t):s=48000','-t','8','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',media(id)])
 const out=await render([{id,start:0,end:8,volume:1,ramp:curves.bullet}])
 await ff(['-i',out,'-vn','-ac','1','-ar','48000','-f','f32le','tone.raw'],home)
 const b=fs.readFileSync(path.join(home,'tone.raw')),s=new Float32Array(b.buffer,b.byteOffset,b.length/4)
 const usual=.5*(2*Math.PI*440/48000)**2
 let jump=0
 for(let i=4800;i<s.length-4800;i++)jump=Math.max(jump,Math.abs(s[i]-2*s[i-1]+s[i-2]))
 assert.ok(jump<usual*2.5,'clicks: '+jump/usual)
 for(let at=4800;at+4800<s.length-4800;at+=4800){
  let cos=0,sin=0,crossings=0
  for(let i=at;i<at+4800;i++){const a=2*Math.PI*440*i/48000;cos+=s[i]*Math.cos(a);sin+=s[i]*Math.sin(a);if(s[i-1]<0&&s[i]>=0)crossings++}
  close(crossings,44,1,'pitch at '+at/48000)
  assert.ok(Math.hypot(cos,sin)/2400>.3,'level dips at '+at/48000+': '+Math.hypot(cos,sin)/2400)
 }
})

test('a transition after a curve carries on at its final speed, and volume applies before stretching',async()=>{
 const red=randomUUID()+'.mp4',blue=randomUUID()+'.mp4'
 const make=(id,color)=>ff(['-f','lavfi','-i',color,'-f','lavfi','-i','aevalsrc=0.4*sin(2*PI*440*t):s=48000','-t','4','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',media(id)])
 await make(red,"color=red:s=320x180:r=30,drawbox=color=0x00ff00:t=fill:enable='gte(t,1.99)'");await make(blue,'color=blue:s=320x180:r=30')
 const first={id:red,start:0,end:2,volume:.5,ramp:curves.fastOut,trans:{type:'fade',duration:1}},second={id:blue,start:0,end:2,volume:1}
 const out=await render([first,second])
 const length=Ramp.length(curves.fastOut,2)
 const at=async t=>(await frames(out,'40:40:400:200')).find(x=>x.t>=t-.001).rgb
 assert.ok((await at(length-.1))[0]>200,'before the cut')
 const half=await at(length+.5)
 assert.ok(half[1]>90&&half[2]>90&&half[0]<40,'the source carries on after the cut '+half)
 const sound=await samples(out),rms=(a,b)=>Math.sqrt(sound.slice(a*8000,b*8000).reduce((s,v)=>s+v*v,0)/((b-a)*8000))
 close(rms(.2,length-.2)/rms(length+.2,length+1.8),.5,.05,'clip volume')
})

test('B-roll, sound effects and a transition use their own inputs beside the stretched sound',async()=>{
 const id=randomUUID()+'.mp4',roll=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','color=black:s=320x180:r=30','-f','lavfi','-i','aevalsrc=0.3*sin(2*PI*440*t):s=48000','-t','6','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',media(id)])
 await ff(['-f','lavfi','-i','color=0x00c000:s=320x180:r=30','-t','3','-c:v','libx264','-pix_fmt','yuv420p',media(roll)])
 const auto={roll:true,rollSec:1,sfx:true,sfxLevel:35,rolls:[{id:roll,name:'b',len:3}]}
 const clips=[{id,start:0,end:6,volume:1,ramp:curves.hero,auto,trans:{type:'fade',duration:.4}},{id,start:0,end:2,volume:1,ramp:curves.fastIn}]
 const out=await render(clips),[r]=clips[0].edits.rolls
 const green=(await frames(out,'40:40:400:200')).find(x=>x.t>=(r.s+r.e)/2).rgb
 assert.ok(green[1]>150&&green[0]<60,'B-roll '+green)
 // The chime at the start of the B-roll is heard over the steady tone.
 const sound=await samples(out),peak=(a,b)=>Math.max(...sound.slice(a*8000,b*8000).map(Math.abs))
 assert.ok(peak(r.s,r.s+.1)>peak(r.s-.3,r.s-.1)+1500,'sound effect '+[peak(r.s,r.s+.1),peak(r.s-.3,r.s-.1)])
})

test('a clip without sound, and a curve without cuts at 60 fps, render',async()=>{
 const id=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','color=gray:s=320x180:r=60','-t','4','-c:v','libx264','-pix_fmt','yuv420p',media(id)])
 const out=await render([{id,start:0,end:4,volume:1,ramp:curves.bullet}],{fps:60})
 const length=Ramp.length(curves.bullet,4)
 close(Number(probed(out).find(s=>s.codec_type==='video').duration),length,1/30,'length')
 assert.ok(Math.max(...(await samples(out)).map(Math.abs))<10,'silent')
})

test('the stretcher keeps samples in place where the speed is 1, over many blocks',async()=>{
 const n=48000*30,input=new Float32Array(n*2)
 for(let i=0;i<n;i++){input[2*i]=Math.sin(i*.01)*.5+Math.sin(i*.0317)*.2;input[2*i+1]=Math.cos(i*.023)*.4}
 const from=path.join(home,'a.raw'),to=path.join(home,'b.raw')
 fs.writeFileSync(from,Buffer.from(input.buffer))
 await effects.stretch(from,to,Ramp.curve(Ramp.flat(1),30),{})
 const b=fs.readFileSync(to),out=new Float32Array(b.buffer,b.byteOffset,b.length/4)
 assert.equal(out.length,input.length)
 let off=0
 for(let i=2000;i<out.length-4000;i++)off=Math.max(off,Math.abs(out[i]-input[i]))
 assert.ok(off<1e-4,'difference '+off)
 await assert.rejects(effects.stretch(from,to,Ramp.curve(Ramp.flat(.25),30),{cancel:true}),/Đã hủy/)
})

test('an animated WebP without frames is refused instead of waiting for ever',async()=>{
 const id=randomUUID()+'.webp'
 // Header, canvas and animation chunks as in a real file, without frames.
 const chunk=(tag,body)=>{const h=Buffer.alloc(8);h.write(tag);h.writeUInt32LE(body.length,4);return Buffer.concat([h,body])}
 const body=Buffer.concat([Buffer.from('WEBP'),chunk('VP8X',Buffer.from([2,0,0,0,63,0,0,35,0,0])),chunk('ANIM',Buffer.alloc(6)),chunk('ANMF',Buffer.alloc(16))])
 const head=Buffer.alloc(8);head.write('RIFF');head.writeUInt32LE(body.length,4)
 fs.writeFileSync(media(id),Buffer.concat([head,body]))
 await assert.rejects(probe(media(id)),/WebP này/)
})

'use strict'
// Stabilising, smooth slow motion, bounded layer size, lower music under voice-overs and plain error messages.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto'),{execFileSync}=require('node:child_process')
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-harden-'))
const {media,ff,task,probe,run}=require('../src/server/engine.cjs')
const composite=require('../src/server/composite.cjs'),visual=require('../src/server/layers/visual.cjs')
const stabilizer=require('../src/server/stabilize.cjs')
const Track=require('../src/shared/track.js'),Sound=require('../src/shared/sound.js')
const {near}=require('../src/shared/inspector.js')
test.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))

const raw=async(file,args)=>{
 await ff(['-i',file,...args,'out.raw'],home)
 return fs.readFileSync(path.join(home,'out.raw'))
}
// Gray frames of a video, one buffer each.
async function frames(file,w,h){
 const data=await raw(file,['-an','-vf','scale='+w+':'+h+',format=gray','-fps_mode','passthrough','-f','rawvideo'])
 return Array.from({length:data.length/(w*h)},(_,i)=>data.subarray(i*w*h,(i+1)*w*h))
}
const difference=(a,b)=>a.reduce((n,v,i)=>n+Math.abs(v-b[i]),0)/a.length
const motion=list=>list.slice(1).reduce((n,frame,i)=>n+difference(frame,list[i]),0)/(list.length-1)
const streams=async file=>JSON.parse(await run('ffprobe',['-v','error','-count_packets','-show_entries','stream=codec_type,nb_read_packets,duration','-of','json',file])).streams

test('stabilising keeps frames, length and sound, and a cancelled job leaves nothing',async()=>{
 const id=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','testsrc2=s=400x260:r=30','-f','lavfi','-i','sine=frequency=440','-vf','crop=320:180:40+14*sin(n*2.3):40+10*cos(n*3.1)','-t','2','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',media(id)])
 const shaky=motion(await frames(media(id),160,90)),before=await streams(media(id))
 const sound=await raw(media(id),['-vn','-f','s16le'])
 for(const vidstab of [true,false]){
  stabilizer.found.vidstab=vidstab
  const made=await task({mode:'stabilize',id,strength:'medium'},{})
  assert.deepEqual(made.stable,{id,strength:'medium'})
  assert.ok(made.id!==id&&made.a&&made.w===320&&made.h===180&&Math.abs(made.len-2)<1/30)
  assert.deepEqual(await streams(media(made.id)),before,'same frames, packets and durations')
  assert.deepEqual(await raw(media(made.id),['-vn','-f','s16le']),sound)
  const steady=motion(await frames(media(made.id),160,90))
  assert.ok(steady<shaky*(vidstab?.5:.8),(vidstab?'vidstab ':'deshake ')+steady+' of '+shaky)
  assert.ok(fs.existsSync(media(made.id)+'.jpg'))
 }
 delete stabilizer.found.vidstab
 // A WebM source keeps its sound too, encoded again for the MP4.
 const web=randomUUID()+'.webm'
 await ff(['-f','lavfi','-i','testsrc2=s=160x90:r=25','-f','lavfi','-i','sine=frequency=440','-t','1','-c:v','libvpx','-c:a','libopus',media(web)])
 const made=await task({mode:'stabilize',id:web,strength:'light'},{})
 assert.ok(made.id.endsWith('.mp4')&&made.a&&Math.abs(made.len-1)<.05,made.len)
 const kept=fs.readdirSync(path.join(home,'Media')).sort(),job={}
 const work=task({mode:'stabilize',id,strength:'nonsense'},job)
 const cancel=setInterval(()=>{if(job.child){job.cancel=true;job.child.kill();clearInterval(cancel)}},5)
 await assert.rejects(work,/Đã hủy/)
 assert.deepEqual(fs.readdirSync(path.join(home,'Media')).sort(),kept)
 assert.deepEqual(fs.readdirSync(home).filter(x=>x.startsWith('tmp-')),[])
})

test('smooth slow motion builds new frames without changing the length',async()=>{
 const id=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','color=black:s=320x180:r=30','-f','lavfi','-i','color=white:s=60x60:r=30','-f','lavfi','-i','sine=frequency=440','-filter_complex','[0][1]overlay=x=20+150*t:y=60','-t','1','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',media(id)])
 // Frames that only repeat the one before them.
 const repeats=list=>list.slice(1).filter((frame,i)=>difference(frame,list[i])<.3).length
 const render=async clip=>{
  const [name]=await task({mode:'merge',clips:[{id,start:0,end:1,volume:1,speed:.5,...clip}],opt:{resolution:480}},{gpu:false})
  const file=path.join(home,'Renders',name),list=await frames(file,160,90)
  return {len:(await probe(file)).len,list,repeats:repeats(list)}
 }
 // Without cuts the speed comes first; with a removed silence it comes after, which is a second code path.
 for(const [label,extra,length] of [['plain',{},2],['with a cut',{quiet:[[.2,.8]],auto:{silence:true,pauseSec:.25}},1.3],['with the end cut',{removed:[[.7,1]]},1.4],['very slow, end cut',{removed:[[.7,1]],speed:.25},2.8]]){
  const plain=await render(extra),smooth=await render({...extra,smooth:true})
  assert.ok(Math.abs(plain.len-length)<.1&&Math.abs(smooth.len-plain.len)<.04,label+' length '+plain.len+' '+smooth.len)
  assert.equal(smooth.list.length,plain.list.length,label)
  assert.ok(plain.repeats>plain.list.length*.4,label+' repeats '+plain.repeats)
  assert.ok(smooth.repeats<smooth.list.length*.15,label+' smooth repeats '+smooth.repeats+' of '+smooth.list.length)
  // The last frame is still the moving square and not a black gap.
  assert.ok(smooth.list.at(-1).filter(v=>v>200).length>500,label+' last frame')
 }
 assert.equal(Track.smooth({smooth:true,speed:1}),false)
 assert.equal(Track.smooth({smooth:'yes',speed:.5}),false)
})

test('a narrow crop at a large size is cut to the frame and looks the same',async()=>{
 const id=randomUUID()+'.mp4',base=path.join(home,'base.mp4')
 await ff(['-f','lavfi','-i','testsrc2=s=640x360:r=10','-t','1','-c:v','libx264','-qp','0','-pix_fmt','yuv420p',media(id)])
 await ff(['-f','lavfi','-i','color=black:s=640x360:r=10','-f','lavfi','-i','anullsrc','-t','1','-c:v','libx264','-qp','0','-pix_fmt','yuv420p','-c:a','aac',base])
 const key=(t,o)=>({t,x:.5,y:.5,scale:2,rotation:0,opacity:1,...o})
 const render=async(extra,limit)=>{
  visual.limits.layer=limit
  const dir=fs.mkdtempSync(path.join(home,'tmp-'))
  fs.copyFileSync(base,path.join(dir,'base.mp4'))
  const layer={kind:'video',id,at:0,duration:1,scale:2,x:.5,y:.5,crop:{l:.45,r:.5},muted:true,...extra}
  await composite({layers:[layer],w:640,h:360,fps:10,total:1,dir,j:{gpu:false},ff,media,probe})
  const list=await frames(path.join(dir,'done.mp4'),640,360),graph=fs.readFileSync(path.join(dir,'layers.txt'),'utf8')
  fs.rmSync(dir,{recursive:true,force:true})
  visual.limits.layer=4.2
  return {list,graph}
 }
 // Pixels that match nothing within two pixels in the unbounded render.
 const off=(a,b)=>{
  let count=0
  for(let y=0;y<360;y++)for(let x=0;x<640;x++){
   const v=b[y*640+x]
   let found=false
   for(let j=Math.max(0,y-2);j<=Math.min(359,y+2)&&!found;j++)for(let i=Math.max(0,x-2);i<=Math.min(639,x+2);i++)if(Math.abs(v-a[j*640+i])<=24){found=true;break}
   if(!found)count++
  }
  return count
 }
 for(const [label,extra,allowed] of [
  ['effects',{radius:.5,border:{w:.03,color:'#ff0000'},shadow:.6,vignette:.6},0],
  ['mask and flip',{mask:{type:'linear',x:.5,y:.52,angle:30},flipY:true,x:.2},0],
  ['moving and turning',{keys:[key(0,{x:.1}),key(1,{x:.9,y:.7,rotation:40,scale:1.3})]},100],
  // The whole layer is needed at the start of this zoom, so it is magnified from a small copy.
  ['extreme zoom',{keys:[key(0,{scale:.05}),key(1,{})]},2500]
 ]){
  const want=await render(extra,1e12),got=await render(extra,4.2)
  assert.notEqual(got.graph,want.graph,label+' is bounded')
  for(const n of [0,5,9])assert.ok(off(want.list[n],got.list[n])<=allowed,label+' frame '+n+': '+off(want.list[n],got.list[n]))
 }
 // A video stored lying down is cut along its upright size.
 const lying=randomUUID()+'.mp4',turned=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','testsrc2=s=360x640:r=10','-t','1','-c:v','libx264','-qp','0','-pix_fmt','yuv420p',media(lying)])
 await ff(['-display_rotation','90','-i',media(lying),'-c','copy',media(turned)])
 const want=await render({id:turned,crop:{l:.47,r:.48},y:.3},1e12),got=await render({id:turned,crop:{l:.47,r:.48},y:.3},4.2)
 assert.notEqual(got.graph,want.graph)
 assert.ok(off(want.list[5],got.list[5])===0,'turned source: '+off(want.list[5],got.list[5]))
 // At 4K this layer would be 7680 x 86400, more than FFmpeg can allocate at all.
 const big=fs.mkdtempSync(path.join(home,'tmp-'))
 await ff(['-f','lavfi','-i','color=black:s=3840x2160:r=10','-f','lavfi','-i','anullsrc','-t','0.2','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-c:a','aac',path.join(big,'base.mp4')])
 await composite({layers:[{kind:'video',id,at:0,duration:.2,scale:2,crop:{l:.45,r:.5},muted:true}],w:3840,h:2160,fps:10,total:.2,dir:big,j:{gpu:false},ff,media,probe})
 assert.equal((await probe(path.join(big,'done.mp4'))).w,3840)
 fs.rmSync(big,{recursive:true,force:true})
})

test('a voice-over lowers the music in the export as in the preview',async()=>{
 const id=randomUUID()+'.mp4',song=randomUUID()+'.wav',voice=randomUUID()+'.wav'
 await ff(['-f','lavfi','-i','color=black:s=320x180:r=30','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','6','-c:v','libx264','-c:a','aac',media(id)])
 // The music file is shorter than the video, so it loops.
 await ff(['-f','lavfi','-i','sine=frequency=1000:sample_rate=48000','-t','2.5',media(song)])
 await ff(['-f','lavfi','-i','sine=frequency=300:sample_rate=48000','-t','1',media(voice)])
 const row={kind:'audio',id:voice,at:2,duration:1,volume:1}
 const late={...row,at:4.5,lowersMusic:true}
 const opt={music:song,level:.5,resolution:480,duck:.6}
 const tone=async layers=>{
  const [name]=await task({mode:'merge',clips:[{id,start:0,end:6,volume:1}],opt:{...opt,layers}},{gpu:false})
  const data=await raw(path.join(home,'Renders',name),['-vn','-ac','1','-ar','8000','-f','s16le'])
  // Strength of the 1 kHz music over 0.1 s around a time.
  return time=>{
   let cos=0,sin=0
   for(let n=0;n<800;n++){
    const sample=data.readInt16LE(2*(Math.round(time*8000)-400+n)),angle=2*Math.PI*n/8
    cos+=sample*Math.cos(angle);sin+=sample*Math.sin(angle)
   }
   return Math.hypot(cos,sin)/400
  }
 }
 const layers=[{...row,lowersMusic:true},late]
 const off=await tone([row]),on=await tone(layers)
 for(const time of [.5,1.5,1.85,2.1,2.5,2.9,3.25,3.8,4.35,4.8,5.8]){
  const want=Sound.musicGain(opt,time,6,layers)/opt.level,got=on(time)/off(time)
  assert.ok(Math.abs(got-want)<.08,time+'s: '+got.toFixed(3)+' instead of '+want.toFixed(3))
 }
 assert.ok(on(2.5)/off(2.5)<.3&&on(1)/off(1)>.95)
 // Muted, hidden and video layers do not count; neighbours close enough join.
 assert.deepEqual(Sound.dips([{...late,muted:true},{...late,hidden:true},{...late,kind:'video'},{...late,lowersMusic:1}]),[])
 assert.deepEqual(Sound.dips([{...late,at:2},{...late,at:3.5}]),[[2,4.5]])
})

test('only layers near the playhead get an element',()=>{
 const layer=(uid,at,extra)=>({uid,kind:'video',at,duration:2,...extra})
 const layers=Array.from({length:200},(_,i)=>layer('v'+i,i*18))
 const uids=(list,time,selected)=>[...near(list,time,selected).keys()]
 assert.deepEqual(uids(layers,0),['v0'])
 assert.deepEqual(uids(layers,15),['v1'],'preloaded three seconds early')
 assert.deepEqual(uids(layers,20.5),['v1'],'kept just after its end')
 assert.deepEqual(uids(layers,100,'v150'),['v150'],'the selected layer stays')
 const crowd=Array.from({length:20},(_,i)=>layer('c'+i,1+i*.1))
 assert.equal(uids(crowd,0).length,8,'decoder limit for layers still to come')
 assert.equal(uids(crowd,2.9).length,19,'everything on screen is created')
 assert.deepEqual(uids(crowd,0).slice(0,2),['c0','c1'],'nearest first')
 assert.equal(uids([layer('h',0,{hidden:true})],0).length,0)
})

// Windows reports a crash as a number. Elsewhere there is no number, only the name of a signal.
test('a program that crashes fails its task instead of passing for done',{skip:process.platform==='win32'},()=>{
 const bin=fs.mkdtempSync(path.join(home,'crash-')),id=randomUUID()+'.mp4',from=x=>JSON.stringify(path.join(__dirname,'../src/server',x))
 // It says that it has the filters for stabilising and what a file holds, and then crashes at every real task.
 fs.writeFileSync(path.join(bin,'ffmpeg'),'#!/bin/sh\necho "$*" >> "$(dirname "$0")/calls"\ncase "$*" in *-filters*) echo vidstabtransform;; *) kill -SEGV $$;; esac\n',{mode:0o755})
 fs.writeFileSync(path.join(bin,'ffprobe'),'#!/bin/sh\necho \'{"streams":[{"codec_type":"video","width":16,"height":16}],"format":{"duration":"2"}}\'\n',{mode:0o755})
 const script=`const {ff,task}=require(${from('engine.cjs')}),{sample}=require(${from('layer-media.cjs')})
 const tell=(name,work)=>work.then(()=>console.log(name+' done'),e=>console.log(name+' failed: '+e.message))
 ;(async()=>{await tell('run',ff(['-version']));await tell('picture',sample('${id}',0));await tell('stabilise',task({mode:'stabilize',id:'${id}',strength:'medium'},{}))})()`
 const out=execFileSync(process.execPath,['-e',script],{encoding:'utf8',env:{...process.env,LUMACUT_TEST_HOME:bin,PATH:bin+path.delimiter+process.env.PATH}})
 assert.deepEqual(out.trim().split('\n'),['run failed: ffmpeg lỗi SIGSEGV','picture failed: Không đọc được tệp','stabilise failed: ffmpeg lỗi SIGSEGV'])
 // Nothing goes on after the first step of a task has crashed.
 const calls=fs.readFileSync(path.join(bin,'calls'),'utf8');assert.ok(calls.includes('vidstabdetect=')&&!calls.includes('vidstabtransform='))
})

// The Windows release has FFmpeg 8.0.1. There aselect lets every frame pass, and ass takes the colours of a script for
// those of television unless it says otherwise. Both work in other versions, so other tests may not notice.
test('nothing relies on what FFmpeg 8.0 broke',()=>{
 const files=fs.readdirSync(path.join(__dirname,'../src'),{recursive:true}).filter(f=>/\.c?js$/.test(f)).map(f=>[f,fs.readFileSync(path.join(__dirname,'../src',f),'utf8')])
 let scripts=0
 for(const [name,text] of files){
  assert.doesNotMatch(text,/\baselect=/,name)
  for(const part of text.split('[Script Info]').slice(1)){scripts++;assert.match(part.slice(0,80),/\\nYCbCr Matrix: None\\n/,name)}
 }
 assert.equal(scripts,2)
})

test('technical errors become plain Vietnamese and Vietnamese messages stay',()=>{
 const say=x=>Track.friendly(x,true)
 for(const text of ['Đã hủy','Cần LUT 3D .cube có kích thước 2–128.','Không đọc hoặc ghi được lịch sử xử lý (EACCES)','Đã có “failed take.mp4” trong dự án'])assert.equal(say(text),text)
 for(const [text,expected] of [
  [new TypeError('Cannot convert undefined or null to object'),/Chưa thực hiện được/],
  [new TypeError('Failed to fetch'),/Mất kết nối/],
  ["ENOENT: no such file or directory, open 'C:\\Users\\Hùng\\a.mp4'",/Không tìm thấy tệp/],
  ['[vf#0:0 @ 0x12] Error while filtering: Cannot allocate memory',/không đủ bộ nhớ/],
  ['spawn ffmpeg ENOENT',/Thiếu một thành phần/],
  ['spawn [đường dẫn] ENOENT',/Thiếu một thành phần/],
  ['[mov,mp4 @ 0x12] moov atom not found [đường dẫn]',/Tệp có thể bị hỏng/],
  ["Không đọc được tệp: EIO: i/o error, read",/Ổ đĩa/],
  ["Không đọc được tệp: UNKNOWN: unknown error, open '[đường dẫn]'",/Ổ đĩa/],
  ['ffmpeg lỗi 1',/Không xử lý được video/],
  ['ffmpeg lỗi SIGSEGV',/Không xử lý được video/],
  ['Unexpected token < in JSON at position 0',/không đúng định dạng/]
 ])assert.match(say(text),expected)
})

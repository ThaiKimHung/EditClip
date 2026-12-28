'use strict'
// Transparent imports, the hardware encoder of each vendor, MOV and WebM export, and exporting a part of the timeline.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto'),{execFileSync,spawn}=require('node:child_process'),{once}=require('node:events')
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(p.join(os.tmpdir(),'luma-io-'))
const {media,ff,task,probe}=require('../src/server/engine.cjs'),{tool}=require('../src/server/platform.cjs')
const effects=require('../src/server/effects.cjs'),exporter=require('../src/server/export.cjs'),{frames}=require('../src/server/range.cjs'),Track=require('../src/shared/track.js')
test.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))

const file=name=>p.join(home,name),render=name=>p.join(home,'Renders',name)
const info=f=>JSON.parse(execFileSync(tool('ffprobe'),['-v','error','-count_frames','-show_entries','stream=codec_type,codec_name,codec_tag_string,width,height,r_frame_rate,nb_read_frames','-of','json',f])).streams
const video=f=>info(f).find(s=>s.codec_type==='video')
// Every frame as w x h pixels of rgb, or gray.
async function pixels(f,w,h,format='rgb24'){
 await ff(['-i',f,'-an','-vf','scale='+w+':'+h+':flags=area','-fps_mode','passthrough','-pix_fmt',format,'-f','rawvideo','frames.raw'],home)
 const data=fs.readFileSync(file('frames.raw')),size=w*h*(format==='gray'?1:3)
 return Array.from({length:data.length/size},(_,i)=>data.subarray(i*size,(i+1)*size))
}
async function samples(f){
 await ff(['-i',f,'-vn','-ac','1','-ar','48000','-f','s16le','sound.raw'],home)
 const b=fs.readFileSync(file('sound.raw'))
 return Array.from({length:b.length/2},(_,i)=>b.readInt16LE(i*2))
}
async function source(filter,seconds,sound='anullsrc=r=48000'){
 const id=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i',filter,'-f','lavfi','-i',sound,'-t',String(seconds),'-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',media(id)])
 return id
}
const merge=async(clips,opt={},job={gpu:false})=>(await task({mode:'merge',clips:structuredClone(clips),opt:{ratio:'16:9',resolution:480,...opt}},job)).map(render)[0]

test('transparent videos stay transparent through import and export',{timeout:240000},async t=>{
 const child=spawn(process.execPath,[p.join(__dirname,'../src/server/server.cjs'),'--test'],{env:process.env,windowsHide:true,stdio:['ignore','pipe','pipe']})
 child.stderr.resume()
 t.after(async()=>{const closed=once(child,'close');child.kill();await closed})
 const url=String((await once(child.stdout,'data'))[0]).trim()
 const upload=async name=>{
  const res=await fetch(url+'import/'+name.split('.').pop(),{method:'POST',headers:{origin:url.slice(0,-1)},body:fs.readFileSync(file(name))})
  if(!res.ok)throw Error(await res.text())
  return res.json()
 }
 // A red square in the middle of a transparent picture of odd size.
 const square="color=c=black:s=321x181:r=30:d=1,format=rgba,geq=r=255:g=0:b=0:a='255*between(X,80,240)*between(Y,45,135)'"
 const make=(name,...codec)=>ff(['-f','lavfi','-i',square,'-f','lavfi','-i','sine=d=1','-shortest',...codec,file(name)],home)
 await make('nine.webm','-vf','scale=320:180','-c:v','libvpx-vp9','-pix_fmt','yuva420p','-c:a','libopus')
 await make('eight.webm','-vf','scale=320:180','-c:v','libvpx','-pix_fmt','yuva420p','-auto-alt-ref','0','-c:a','libopus')
 await make('prores.mov','-c:v','prores_ks','-profile:v','4444','-pix_fmt','yuva444p10le','-c:a','pcm_s16le')
 await make('rle.mov','-c:v','qtrle','-pix_fmt','argb','-c:a','pcm_s16le')
 await make('nine.mkv','-vf','scale=320:180','-c:v','libvpx-vp9','-pix_fmt','yuva420p','-c:a','libopus')
 await make('plain.mov','-vf','scale=320:180','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac')
 await make('plain.webm','-vf','scale=320:180','-c:v','libvpx-vp9','-pix_fmt','yuv420p','-c:a','libopus')
 const base=await source('color=c=blue:s=320x180:r=30',1)
 for(const name of ['nine.webm','eight.webm','prores.mov','rle.mov','nine.mkv']){
  const m=await upload(name)
  assert.equal(m.alpha,true,name)
  assert.ok(m.id.endsWith('.webm')&&m.a&&m.w%2===0&&m.h%2===0,name+' '+JSON.stringify(m))
  // Without the mark of the layer, as older projects have it, also with a colour filter in the way.
  for(const extra of [{},{alpha:true},{saturation:.8}]){
   const out=await merge([{id:base,start:0,end:1,volume:1}],{multitrack:true,layers:[{kind:'video',id:m.id,at:0,duration:1,x:.5,y:.5,scale:1,muted:true,...extra}]})
   const [frame]=await pixels(out,9,9),at=(x,y)=>[...frame.subarray((y*9+x)*3,(y*9+x)*3+3)]
   const corner=at(0,0),middle=at(4,4),label=name+' '+JSON.stringify(extra)+' '+corner+' / '+middle
   assert.ok(corner[2]>180&&corner[0]<60,label)
   assert.ok(middle[0]>150&&middle[2]<80,label)
  }
 }
 for(const [name,ext] of [['plain.mov','.mp4'],['plain.webm','.webm']]){
  const m=await upload(name)
  assert.ok(m.id.endsWith(ext)&&!('alpha' in m),name+' '+JSON.stringify(m))
 }
})

test('NVIDIA, Intel and AMD are tried in this order and one vendor is kept for the job',async()=>{
 const choice=exporter.profile({codec:'hevc'})
 assert.deepEqual(choice.hw.map(a=>a[1]),['hevc_nvenc','hevc_qsv','hevc_amf'])
 assert.ok(choice.hw.every(a=>a.includes('hvc1'))&&!choice.hw[1].includes('-look_ahead')&&exporter.profile().hw[1].includes('-look_ahead'))
 // No such hardware here, so FFmpeg is faked: it opens only the encoders in `works`.
 const fake=(works,j={})=>({j,w:64,h:64,dir:home,ff:async args=>{const codec=args[args.indexOf('-c:v')+1];if(!works.includes(codec.split('_')[1]))throw Error('Unknown encoder')}})
 const attempt=async(where,pick=exporter.profile(),failing)=>{
  const used=[]
  const result=await exporter.encode(where,pick,async a=>{used.push(a[1]);if(a[1]===failing)throw Error('['+failing+' @ 0x1] out of memory')})
  return [used,result,where.j.gpu,where.j.encoder]
 }
 assert.deepEqual(await attempt(fake(['nvenc','qsv','amf'])),[['h264_nvenc'],true,true,'NVIDIA NVENC'])
 assert.deepEqual(await attempt(fake(['qsv','amf'])),[['h264_qsv'],true,true,'Intel QSV'])
 assert.deepEqual(await attempt(fake(['amf'])),[['h264_amf'],true,true,'AMD AMF'])
 assert.deepEqual(await attempt(fake([])),[['libx264'],false,false,undefined])
 const j={}
 await attempt(fake(['qsv'],j))
 // NVIDIA works now, but the clips before were made by Intel.
 assert.deepEqual((await attempt(fake(['nvenc','qsv'],j)))[0],['h264_qsv'])
 // Another size is probed again: Intel fails there, and no other vendor takes over.
 assert.deepEqual(await attempt({...fake(['nvenc'],j),w:128}),[['libx264'],false,false,'Intel QSV'])
 assert.deepEqual(await attempt(fake(['qsv','amf']),exporter.profile(),'h264_qsv'),[['h264_qsv','libx264'],false,false,'Intel QSV'])
 assert.deepEqual((await attempt(fake(['nvenc'],{gpu:false})))[0],['libx264'])
})

test('MOV and WebM keep the chosen size and rate',{timeout:240000},async()=>{
 const id=await source('testsrc2=s=320x180:r=30',1,'sine=frequency=440'),clips=[{id,start:0,end:1,volume:1}]
 assert.deepEqual([Track.output({format:'mov'}).format,Track.output({format:'webm'}).format,Track.output({format:'avi'}).format],['mov','webm','mp4'])
 const layers=[{kind:'text',text:'x',at:0,duration:1}]
 for(const extra of [{},{layers,multitrack:true}]){
  for(const [codec,tag] of [['h264','avc1'],['hevc','hvc1']]){
   const out=await merge(clips,{format:'mov',codec,resolution:720,fps:25,...extra})
   assert.ok(out.endsWith('.mov'))
   const v=video(out)
   assert.deepEqual([v.codec_name,v.codec_tag_string,v.width,v.height,v.r_frame_rate,v.nb_read_frames],[codec,tag,1280,720,'25/1','25'])
   assert.deepEqual(info(out).map(s=>s.codec_name),[codec,'aac'])
  }
  const out=await merge(clips,{format:'webm',codec:'hevc',resolution:720,fps:25,...extra}),v=video(out)
  assert.ok(out.endsWith('.webm'))
  assert.deepEqual(info(out).map(s=>s.codec_name),['vp9','opus'])
  assert.deepEqual([v.width,v.height,v.r_frame_rate,v.nb_read_frames],[1280,720,'25/1','25'])
 }
 const size=async quality=>fs.statSync(await merge(clips,{format:'webm',quality})).size
 assert.ok(await size('small')<await size('high'))
})

test('a range is cut to whole frames and ignored when it makes no sense',()=>{
 assert.deepEqual(frames({from:1,to:2},10,30),[30,60])
 assert.deepEqual(frames({from:-5,to:2.04},10,25),[0,51])
 assert.deepEqual(frames({from:9,to:99},10,30),[270,300])
 // The shortest range at the end of a video whose length is not a whole number of frames.
 assert.deepEqual(frames({from:4.345-.1,to:4.345},Math.round(4.345*25)/25,25),[106,109])
 for(const fps of [24,25,30,50,60])for(let end=1;end<3;end+=.0037){
  const [a,b]=frames({from:end-.1,to:end},Math.round(end*fps)/fps,fps)||[]
  assert.ok(b>a&&b-a<=.1*fps+1.5&&b<=Math.round(end*fps),fps+' '+end)
 }
 for(const range of [undefined,null,{},{from:1},{from:'1',to:2},{from:NaN,to:2},{from:1,to:Infinity},{from:2,to:1},{from:1,to:1.05},{from:11,to:12},{from:0,to:10},{from:-1,to:99}])
  assert.equal(frames(range,10,30),undefined,JSON.stringify(range))
})

test('a range holds exactly those frames of the full export, with its sound, music and layers',{timeout:300000},async()=>{
 // Every frame of the source has its own brightness, and a beep starts each second.
 const beeps="aevalsrc='0.5*sin(2*PI*1000*t)*lt(mod(t,1),0.1)':s=48000"
 const id=await source("color=black:s=320x180:r=30,format=gray,geq=lum='mod(N*9,200)+20'",3,beeps),tone=randomUUID()+'.wav'
 await ff(['-f','lavfi','-i','sine=frequency=300:duration=2','-ar','48000',media(tone)])
 const clip={id,start:0,end:3,volume:1},two=[{...clip,trans:{type:'fadeblack',duration:.5}},clip]
 const layered={multitrack:true,music:tone,level:.3,layers:[{kind:'text',text:'Xin chào',at:2.5,duration:2,scale:.2}]}
 // A late range that starts and ends inside a transition, with ducking and a layer that began long before it. Half of
 // the clips carry colour tags, as phone videos do, and the other half none.
 const tagged=randomUUID()+'.mp4'
 await ff(['-i',media(id),'-vf','setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv','-c:v','libx264','-pix_fmt','yuv420p','-c:a','copy',media(tagged)])
 const eight=Array.from({length:8},(_,i)=>({id:i<4?id:tagged,start:i%2*.3,end:i%2*.3+1.4,volume:1,...[2,4,5].includes(i)?{trans:{type:'fadeblack',duration:.5}}:{}}))
 const late8={multitrack:true,music:tone,level:.4,duck:.8,musicFade:4,layers:[{kind:'audio',id:tone,at:6,duration:2,volume:.7,duck:.6},
  {kind:'text',text:'Xin chào',at:.5,duration:10,scale:.2,keys:[{t:0,x:.2},{t:10,x:.8}]}]}
 for(const [label,clips,opt,range,drawn] of [['one clip',[clip],{},{from:1.21,to:2.5}],['layers and music',two,layered,{from:1.21,to:4.33}],
  ['late range',eight,late8,{from:7.2,to:8.6},[3,4,5,6,7]],['late range without layers',eight,{},{from:4,to:7.2},[3,4,5,6]]]){
  const whole=await merge(clips,opt),all=await pixels(whole,32,18,'gray'),heard=await samples(whole)
  const late=Number(execFileSync(tool('ffprobe'),['-v','error','-select_streams','v','-show_entries','stream=start_time','-of','csv=p=0',whole]))||0
  const a=Math.round(range.from*30),b=Math.round(range.to*30),said=[]
  const out=await merge(clips,{...opt,range},{gpu:false,set status(x){said.push(x)}}),part=await pixels(out,32,18,'gray')
  // Only the clips that the range needs are drawn.
  if(drawn)assert.deepEqual(said.filter(x=>x.startsWith('Dựng đoạn')),drawn.map(n=>'Dựng đoạn '+n+' / '+clips.length))
  assert.equal(part.length,b-a,label)
  const apart=(x,y)=>x.reduce((n,v,i)=>n+Math.abs(v-y[i]),0)/x.length
  part.forEach((frame,i)=>assert.ok(apart(frame,all[a+i])<2.5,label+' frame '+i+' differs by '+apart(frame,all[a+i])))
  const cut=await samples(out),from=Math.round((late+a/30)*48000),length=Math.round((b-a)/30*48000)
  assert.ok(Math.abs(cut.length-length)<=2048,label+' sound length '+cut.length+' / '+length)
  let error=0,power=0
  // The very start of an AAC stream is rough.
  for(let i=2048;i<length-2048;i++){error+=(cut[i]-heard[from+i])**2;power+=heard[from+i]**2}
  assert.ok(power>0&&error/power<.05,label+' sound differs '+error/power)
 }
 // The draft preview takes a range too; a batch export does not.
 await task({mode:'preview',clips:structuredClone(two),opt:{ratio:'16:9',multitrack:true,range:{from:1,to:2}}},{gpu:false})
 assert.equal(video(file('Preview.mp4')).nb_read_frames,'30')
 const batch=await task({mode:'batch',clips:[clip],opt:{ratio:'16:9',resolution:480,range:{from:1,to:2}}},{gpu:false})
 assert.equal(video(render(batch[0])).nb_read_frames,'90')
 const webm=await merge(two,{format:'webm',range:{from:2,to:3}})
 assert.equal(video(webm).nb_read_frames,'30')
})

test('clips with other colour tags keep their colours and all their frames',{timeout:240000},async()=>{
 const plain=await source('color=c=0x20a040:s=640x360:r=30,format=yuv420p',2),as=async(filter,...codec)=>{
  const id=randomUUID()+'.mp4'
  await ff(['-i',media(plain),'-vf',filter,'-c:v','libx264','-c:a','copy',...codec,media(id)])
  return id
 }
 const tags=s=>'setparams=colorspace='+s+':color_primaries='+s+':color_trc='+s+':range=tv'
 // The same numbers with the tags of a phone, and the same colour in the matrix of old cameras and in full range.
 const phone=await as(tags('bt709'),'-pix_fmt','yuv420p')
 const old=await as('scale=in_color_matrix=bt709:out_color_matrix=bt601:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv420p,'+tags('smpte170m'),'-pix_fmt','yuv420p')
 const full=await as('scale=in_color_matrix=bt709:out_color_matrix=bt709:in_range=tv:out_range=pc:flags=bicubic+accurate_rnd+full_chroma_int,format=yuvj420p,setparams=colorspace=bt709:range=pc','-pix_fmt','yuvj420p')
 // Chrome records VP8 whose file says BT.709, while FFmpeg marks its frames as bt470bg.
 const vp8=randomUUID()+'.webm'
 await ff(['-i',media(phone),'-c:v','libvpx','-crf','4','-b:v','4M','-c:a','libopus','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709',media(vp8)])
 assert.deepEqual((await probe(media(vp8))).colour,['bt709','bt709','bt709','tv','vp8'])
 const clip=id=>({id,start:0,end:2,volume:1}),marks=f=>execFileSync(tool('ffprobe'),['-v','error','-select_streams','v','-show_entries','stream=color_range,color_space,color_primaries,color_transfer','-of','csv=p=0',f]).toString().trim()
 // The numbers in the file, whatever its tags say.
 const raw=async f=>{
  await ff(['-i',f,'-an','-vf','crop=4:4:20:20,extractplanes=y+u+v[y][u][v];[y]scale=2:2[a];[a][u][v]hstack=3','-fps_mode','passthrough','-pix_fmt','gray','-f','rawvideo','raw.bin'],home)
  const b=fs.readFileSync(file('raw.bin'));return Array.from({length:b.length/12},(_,i)=>[b[i*12],b[i*12+2],b[i*12+4]])
 }
 const same=(list,n,want,label,far=3)=>{assert.equal(list.length,n,label);for(const [i,x] of list.entries())assert.ok(x.every((v,k)=>Math.abs(v-want[k])<=far),label+' frame '+i+' '+x+' / '+want)}
 const [want]=await raw(media(plain)),layer={kind:'image',id:randomUUID()+'.png',at:0,duration:4,x:.8,y:.8,scale:.1,blend:'multiply'}
 await ff(['-f','lavfi','-i','color=c=red:s=40x40','-frames:v','1',media(layer.id)])
 for(const [label,ids] of Object.entries({'untagged first':[plain,phone],'tagged first':[phone,plain],'another matrix':[phone,old],'full range first':[full,phone],'VP8 second':[phone,vp8],zoomed:[plain,phone]})){
  const clips=ids.map(id=>({...clip(id),...(label==='zoomed'?{auto:{zoom:true,zoomPct:12}}:{})})),out=await merge(clips)
  same(await raw(out),120,want,label);assert.equal(marks(out),'tv,bt709,bt709,bt709',label)
  const part=await merge(clips,{range:{from:2.5,to:3.5}})
  same(await raw(part),30,want,label+', a range');assert.equal(marks(part),marks(out),label)
  assert.equal(video(await merge(clips,{format:'gif'})).nb_read_frames,'48',label+', a GIF')
  const mixed=await raw(await merge(clips,{multitrack:true,layers:[layer]}))
  // Blending goes through RGB and back, for clips alike too.
  same(mixed,120,want,label+', a blended layer',7);same(mixed.slice(65),55,mixed[10],label+', the second clip like the first',2)
 }
 const alike=effects.alike,hdr={colour:['bt2020nc','bt2020','arib-std-b67','tv']}
 for(const m of [{},hdr])assert.deepEqual(alike([m,m]),Array(2).fill({convert:'',mark:''}))
 assert.match(alike([hdr,{}])[1].convert,/^,scale=out_range=tv:/)
 assert.match(alike([{colour:['bt2020nc','reserved','smpte2084','tv']},{}])[0].mark,/color_primaries=bt2020:/)
 assert.match(alike([{colour:['ycgco','unknown','unknown','tv','vp8']},{}])[0].convert,/^,scale=out_color_matrix=bt709:/)
 assert.match(alike([hdr,{}])[1].mark,/colorspace=bt2020nc:color_primaries=bt2020:color_trc=arib-std-b67/)
 assert.match(alike([hdr,{image:true}])[1].convert,/out_color_matrix=bt2020:/);assert.match(alike([{},hdr])[1].convert,/out_color_matrix=bt709:/)
})

test('loudness is measured on the range alone',{timeout:120000},async()=>{
 const id=await source('color=black:s=320x180:r=30',6,"aevalsrc='if(lt(t,3),0.02,0.8)*sin(2*PI*1000*t)':s=48000")
 const out=await merge([{id,start:0,end:6,volume:1}],{loudness:-16,range:{from:0,to:3}})
 const said=await ff(['-i',out,'-af','ebur128=metadata=1,ametadata=print:file=-','-f','null','-'],home)
 const level=Number([...said.matchAll(/lavfi\.r128\.I=(-?[\d.]+)/g)].at(-1)[1])
 assert.ok(Math.abs(level+16)<1,'level '+level)
})

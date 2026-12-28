const effects=require('./effects.cjs'),{clock,cacheName}=require('./clock.cjs')
const platform=require('./platform.cjs'),fontFiles=require('./fonts.cjs')
const Words=require('../shared/words.js'),Track=require('../shared/track.js'),CaptionStyle=require('../shared/captionstyle.js')
const exporter=require('./export.cjs')
const fs=require('node:fs'),os=require('node:os'),p=require('node:path'),{spawn}=require('node:child_process'),{randomUUID:uid}=require('node:crypto')
const root=p.resolve(__dirname,'../..'), bin=p.join(root,'bin'), home=process.env.LUMACUT_TEST_HOME||root,data=p.join(home,'Media'),out=p.join(home,'Renders')
for(const dir of [data,out])fs.mkdirSync(dir,{recursive:true})
function media(id){if(!/^[a-f0-9-]{36}\.(mp4|mov|webm|mkv|mp3|wav|m4a|ogg|png|jpg|jpeg|webp|cube)$/i.test(id))throw Error('Tên tệp không hợp lệ');return p.join(data,id)}
// Only queued jobs set job.background. Never call this without a child pid: that would lower the server itself.
function lower(child,job){
 if(job.background&&child.pid)try{os.setPriority(child.pid,os.constants.priority.PRIORITY_BELOW_NORMAL)}catch{}
}
function run(tool,args,cwd=root,job={}){
 if(job.cancel)throw Error('Đã hủy')
 return new Promise((ok,no)=>{
 let child=job.child=spawn(platform.tool(tool),args,{cwd,windowsHide:true}),a='',b=''
 lower(child,job)
 child.stdout.setEncoding('utf8').on('data',d=>a+=d)
 child.stderr.setEncoding('utf8').on('data',d=>b=(b+d).slice(-8000))
 // Except on Windows, a program that crashes has no code, only a signal.
 child.on('error',no).on('close',(code,signal)=>{job.child=null;code!==0||job.cancel?no(Error(job.cancel?'Đã hủy':b.slice(-650)||tool+' lỗi '+(code??signal))):ok(a)})
 })
}
// The colour tags of a stream that has any. FFmpeg marks each VP8 frame as bt470bg whatever the file says, so VP8 is a
// kind of its own.
const colour=v=>{
 const tags=[v?.color_space,v?.color_primaries,v?.color_transfer,v?.color_range].map(x=>x||'unknown')
 if(v?.codec_name==='vp8')tags.push('vp8')
 return tags.some(x=>x!=='unknown')?{colour:tags}:{}
}
async function probe(file,job){
 const info=JSON.parse(await run('ffprobe',['-v','error','-protocol_whitelist','file,pipe','-show_entries','format=duration:stream=codec_type,width,height,codec_name,pix_fmt,disposition,start_time,color_range,color_space,color_primaries,color_transfer:stream_tags=alpha_mode','-of','json',file],undefined,job))
 const v=info.streams.find(x=>x.codec_type==='video'),sound=info.streams.find(x=>x.codec_type==='audio'),a=!!sound,len=Number(info.format.duration)
 // FFmpeg reads no picture from an animated WebP and would wait for one for ever.
 if(/\.webp$/i.test(file)&&!v?.width)throw Error('Không đọc được ảnh WebP này. Tệp có thể bị hỏng.')
 if(v&&/\.(png|jpe?g|webp)$/i.test(file))return {len:5,a:false,video:true,image:true,w:v.width,h:v.height,codec:v.codec_name,...colour(v)}
 if(!(len>0&&Number.isFinite(len)))throw Error('Không đọc được thời lượng')
 // A WebM with transparency reports an opaque pixel format and says it in a tag.
 const alpha=!!v&&!v.disposition?.attached_pic&&(/^(yuva|ayuv|vuya|rgba|bgra|argb|abgr|gbrap|ya\d)/.test(v?.pix_fmt)||Object.entries(v?.tags||{}).some(([k,x])=>k.toLowerCase()==='alpha_mode'&&x==='1'))
 return {len,a,...(alpha?{alpha}:{}),...(a&&v&&Math.abs(sound.start_time-v.start_time)>.03?{apart:true}:{}),video:!!v,w:v?.width,h:v?.height,codec:v?.codec_name,...colour(v)}
}
const ff=(args,dir,j)=>run('ffmpeg',['-hide_banner','-nostdin','-loglevel','error','-y','-protocol_whitelist','file,pipe',...args],dir,j)
const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number(v)||0))
async function speech(id,lang,dir,j){
 const file=media(id),meta=await probe(file)
 if(!meta.a)return []
 if(!['auto','vi','en','zh','ja','ko'].includes(lang))lang='vi'
 let cache=file+'.'+lang+cacheName('.words-v1.json',meta)
 if(fs.existsSync(cache))return JSON.parse(fs.readFileSync(cache))
 const lines=[]
 for(let offset=0;offset<meta.len-.02;offset+=600){
 const length=Math.min(600,meta.len-offset)
 const checkpoint=cache+'.part-'+offset
 if(meta.len>600&&fs.existsSync(checkpoint)){
 const done=JSON.parse(fs.readFileSync(checkpoint));lines.push(...done);continue
 }
 j.status='Whisper Base · Nhận diện phần '+(Math.floor(offset/600)+1)+' / '+Math.ceil(meta.len/600)
 await ff(['-ss',String(offset),'-i',file,'-t',String(length),'-vn','-af',clock(16000),'-ac','1','-ar','16000','-c:a','pcm_s16le','voice.wav'],dir,j)
 await run('whisper-cli',['-m',p.join(bin,'ggml-base.bin'),'-l',lang,'-f','voice.wav','-ojf','-of','words','-ml','44','-sow'],dir,j)
 const part=JSON.parse(fs.readFileSync(p.join(dir,'words.json'))).transcription.map(x=>Words.align(x,offset,offset+length)).filter(x=>x.t&&x.e>x.s)
 if(meta.len>600){fs.writeFileSync(checkpoint+'.new',JSON.stringify(part));fs.renameSync(checkpoint+'.new',checkpoint)}
 lines.push(...part)
 }
 fs.writeFileSync(cache+'.new',JSON.stringify(lines));fs.renameSync(cache+'.new',cache);return lines
}
function stamp(x){let n=Math.round(x*100);return Math.floor(n/360000)+':'+String(Math.floor(n/6000)%60).padStart(2,'0')+':'+String(Math.floor(n/100)%60).padStart(2,'0')+'.'+String(n%100).padStart(2,'0')}
// opt.captions and opt.titles replace the original look of the captions and headline. fonts collects the font
// files those need.
function captions(c,w,h,opt={},fonts=[]){
 const look=CaptionStyle.from(opt),title=CaptionStyle.titles(opt.titles)
 let size=Math.round(Math.min(w,h)*.052)
 let ass='[Script Info]\nScriptType: v4.00+\nYCbCr Matrix: None\nPlayResX: '+w+'\nPlayResY: '+h+'\nWrapStyle: 0\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n'
 for(let [name,align] of [['Sub',2],['Title',8]])ass+='Style: '+name+',Arial,'+(align===8?Math.round(size*1.3):size)+',&H00FFFFFF,&H00FFFFFF,&H00141414,&H80000000,-1,0,0,0,100,100,0,0,1,2,1,'+align+',28,28,'+Math.round(.08*h)+',1\n'
 fontFiles.need(look?.font,title?.font)
 const own=look||title?CaptionStyle.ass(c,w,h,look,title):null
 if(own){
 ass=ass.replace('WrapStyle: 0\n','WrapStyle: 0\nScaledBorderAndShadow: yes\n')+own.styles
 // The original parts are bold Arial, which has to sit next to the chosen faces.
 fonts.push(...own.faces,...(look&&title?[]:[{font:'arial',bold:true}]))
 }
 ass+='[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n'
 function line(a,b,t,style,styled=false){if(b>a&&t)ass+='Dialogue: 0,'+stamp(a)+','+stamp(b)+','+style+',,0,0,0,,'+(styled?t:String(t).replace(/[{}\\\r\n]/g,' '))+'\n'}
 if(!title)line(0,Math.min(c.end-c.start,CaptionStyle.headlineEnd(c)),c.title,'Title')
 for(const x of look?[]:c.lines||[]){
 if(Words.palette[c.karaoke]){
 for(const cue of Words.cues(x))line(Math.max(0,cue.s-c.start),Math.min(c.end,cue.e)-c.start,Words.ass(cue,c.karaoke),'Sub',true)
 }else line(Math.max(0,x.s-c.start),Math.min(c.end,x.e)-c.start,x.t,'Sub')
 }
 return own?ass+own.events:ass
}
// Copies the faces next to the script, so that libass draws with exactly the files the preview measured.
function useFonts(dir,fonts){
 fs.mkdirSync(p.join(dir,'capfonts'),{recursive:true})
 // The id of an installed font is a name from a file, so it is never part of a path.
 for(const [i,{font,bold}] of fonts.entries())fs.copyFileSync(fontFiles.file(font,bold)||platform.font(font,bold),p.join(dir,'capfonts',(font.startsWith('sys:')?'sys'+i:font+(bold?'-bold':''))+'.ttf'))
 const graph=p.join(dir,'graph.txt')
 fs.writeFileSync(graph,fs.readFileSync(graph,'utf8').replace('ass=sub.ass','ass=sub.ass:fontsdir=capfonts'))
}
// The outgoing picture of a transition: the source carries on past the cut when it can, else the last frame stays.
async function tail({c,file,m,end,plan,seconds,out,alike},clip,{opt,dir,j,w,h,fps,follow,track,faces}){
 // tpad only repeats frames of a stream with a known rate, so fps has to come before it.
 // A speed curve carries on at its final speed.
 const T=out.duration,speed=plan.ramp?plan.ramp.speedAt(plan.length):plan.speed,hold='tpad=stop_mode=clone:stop_duration='+T+',fps='+fps
 const save=['-an','-r',String(fps),'-t',String(T),'-c:v','libx264','-preset','ultrafast','-qp','0','-pix_fmt','yuv420p',out.file]
 // A removed part just past the clip must not show up in the transition either.
 const hidden=require('../shared/auto.js').ranges(c.removed).some(([a,b])=>b>end&&a<end+T*speed)
 if(!m.image&&!plan.gaps.length&&!hidden&&m.len-end>.1){
 if(follow)follow=faces.crop(track,end,T*speed,dir,w,h)
 const zoom=plan.zoom?effects.zoomFilter(plan,w,h,seconds)+',':''
 fs.writeFileSync(p.join(dir,'tail.txt'),'[0:v:0]settb=AVTB,setpts=(PTS-STARTPTS)/'+speed+',fps=30,'+effects.picture(c,opt,m,w,h,follow)+alike.convert+','+zoom+hold+alike.mark+'[v]')
 await ff(['-ss',String(end),'-t',String(T*speed+.2),'-i',file,'-/filter_complex','tail.txt','-map','[v]',...save],dir,j)
 // The file can be longer than its picture, which leaves nothing to show.
 if((await probe(p.join(dir,out.file),j).catch(()=>null))?.video)return
 }
 await ff(['-sseof','-0.5','-i',clip,'-vf','reverse,trim=end_frame=1,setpts=PTS-STARTPTS,fps='+fps+','+hold,...save],dir,j)
}
async function render(clips,opt,dir,j,reserve,range){
 const set=Track.output(opt),format=opt.preview||opt.viral?'mp4':set.format,fps=opt.preview||format==='gif'?30:set.fps
 const given=Array.isArray(opt.layers)?opt.layers:[]
 let resolution=Track.resolutions.includes(+opt.resolution)?+opt.resolution:opt.hd?1080:720
 // A draft only has to be watchable; sound and pictures of other formats are cut down anyway.
 if(opt.preview)resolution=Math.min(resolution,opt.draft?480:720)
 else if(['gif','mp3','wav'].includes(format))resolution=480
 let [w,h]=Track.size(opt.ratio,resolution)
 // Tall drafts are also held to 720 lines.
 if(opt.preview&&opt.draft&&h>720)[w,h]=[w,h].map(x=>2*Math.round(x*360/h))
 let list=[],reserved
 const title=()=>(opt.viral?"Clip-"+String(j.batch.split("/")[0]).padStart(2,"0")+"-"+Math.round(clips[0].score||0)+"pt-":"Luma-")+new Date().toISOString().replace(/\D/g,'').slice(0,14)+'-'+uid().slice(0,6)+(opt.viral&&/^[A-Za-z0-9-]{1,80}$/.test(opt.label||'')?'-'+opt.label:'')+'.'+format
 // Every clip is planned first: a transition needs the next clip, and lengths are rounded to whole frames
 // against the running total, so rounding never builds up.
 const items=[]
 let planned=0
 for(const [i,c] of clips.entries()){
 let file=media(c.id),m=await probe(file),start=clamp(c.start,0,m.len),end=clamp(c.end,0,m.len),d=end-start
 if(!m.video||d<.04)throw Error('Đoạn video không hợp lệ')
 const prepared=effects.prepare({...c,start,end},opt,opt.preview?Math.max(0,Number(opt.previewIndex)||0)+i:opt.viral?Number(j.batch.split('/')[0])-1:i)
 const plan=prepared.plan
 if(plan.length<.04)throw Error('Đoạn quá ngắn sau khi cắt')
 c.edits={length:plan.length,removed:plan.gaps.map(g=>[start+g.a/30,start+g.b/30]),rolls:plan.rolls,zoom:plan.zoom,zoomAt:plan.zoomAt,sounds:plan.sounds}
 c.clean=plan.clean
 const from=Math.round(planned*fps)
 planned+=plan.length
 items.push({c,file,m,start,end,d,prepared,plan,at:from,seconds:(Math.round(planned*fps)-from)/fps})
 }
 const alike=effects.alike(items.map(x=>x.m))
 items.forEach((x,i)=>x.alike=alike[i])
 const part=range&&require('./range.cjs').frames(range,Math.round(planned*fps)/fps,fps)
 // The caller records the output name before any rendering starts.
 if(reserve){reserved=title();reserve(reserved,clips[0])}
 for(const [i,x] of items.entries()){
 const next=items[i+1],t=next&&Track.trans(x.c)
 x.out=t?{type:t.type,duration:Math.round(Math.min(t.duration,x.seconds,next.seconds)*fps)/fps,file:'tail'+i+'.mp4'}:null
 }
 const layers=given.filter(x=>!x.hidden&&x.at<planned&&x.duration>0)
 const total=items.reduce((n,x)=>n+x.seconds,0)
 // For a range only the clips that it needs are drawn; all times stay those of the whole timeline.
 const [first,last]=part?require('./range.cjs').needed(items,part,fps,{opt,layers}):[0,items.length-1]
 const redrawn=layers.some(x=>x.kind!=='audio')
 // direct: the last render is already the delivered file, not one that is encoded again.
 const mp4=format==='mp4'||format==='mov',direct=mp4&&!part
 const stage=opt.preview?'preview':redrawn||!direct?'intermediate':'final'
 const choice=exporter.profile(opt,stage),where={ff,dir,j,w,h}
 // Each AAC file carries padding that stream copy would add up, clip after clip. Joined clips therefore keep
 // PCM sound, which is encoded once when they are joined; the picture is still copied.
 // The same padding would shift a single clip against its layers.
 const joined=items.length>1||layers.length>0,aac=['-c:a','aac','-b:a',choice.audio]
 let hardware
 for(let i=first;i<=last;i++){
 const {c,file,m,start,end,d,prepared,plan,seconds,out}=items[i],into=items[i-1]?.out,speed=plan.speed,retimed=!!plan.ramp||speed!==1
 j.status='Dựng đoạn '+(i+1)+' / '+clips.length
 const fonts=[]
 fs.writeFileSync(p.join(dir,'sub.ass'),captions(opt.plain?{...prepared.captionClip,title:'',lines:[]}:prepared.captionClip,w,h,opt,fonts))
 require('./tone.cjs').write(dir,c)
 let follow='',track,faces
 if(Track.follows(c,opt)&&m.w/m.h>9/16){
 faces=require('./face.cjs')
 track=await faces.track(file,m,{start,end},dir,j,ff,opt.speaker!==false)
 if(opt.speaker===false&&c.track?.neutral&&Math.abs(start-c.track.start)<.01&&Math.abs(d-c.track.neutral.length/c.track.rate)<.2){track.offsets=c.track.neutral;track.rate=c.track.rate}
 follow=faces.crop(track,start,d,dir,w,h)
 }
 // Without cuts or time-based cropping the speed is applied first, which keeps every source frame for slow motion.
 const early=retimed&&!plan.gaps.length&&!follow
 const inputFps=plan.gaps.length||plan.zoom?30:fps
 // A picture that starts after the sound keeps its place: its first frame fills the time before.
 let vf=(early?'settb=AVTB,'+(plan.ramp?effects.warp(plan.ramp,'PTS*TB'):'setpts=PTS/'+speed)+',':'')+'fps='+inputFps+':start_time=0'+','+effects.picture(c,opt,m,w,h,follow)+items[i].alike.convert
 if(opt.fade){
 // Fades run before cuts and speed unless those came first, so their times are scaled to match.
 const span=early?seconds:d,k=early?1:speed,len=Math.min(.35*k,span/2)
 // A cut of the user's at either end would swallow the fade, so it starts or ends with the kept picture.
 let head=plan.manual&&plan.gaps[0].a===0?plan.gaps[0].b/30:0
 const last=plan.manual&&plan.gaps.at(-1).b===plan.frames?plan.gaps.at(-1).a/30:span
 let lenIn=len,lenOut=len,outAt=Math.max(0,last-.35*k)
 if(plan.ramp&&!early){
  // Along a curve the fade covers the source that fills its output time.
  const fade=Math.min(.35,plan.length/2),at=t=>Track.sourceAt({start,end},plan,t)-start
  head=at(0);lenIn=at(fade)-head;outAt=Math.min(at(plan.length-fade),last);lenOut=last-outAt
 }
 if(!into)vf+=',fade=in:'+(head?'st='+head+':':'')+'d='+lenIn
 if(!out)vf+=',fade=out:st='+outAt+':d='+lenOut
 }
 let name='c'+i+(joined?'.mov':'.mp4')
 const loud=clamp(c.volume,0,2),sound=['-ss',String(start),'-t',String(d),'-i',file]
 const stretched=plan.ramp&&m.a?await effects.voice(plan,loud,sound,dir,j,ff):''
 const louder=!plan.ramp&&retimed&&m.a&&loud&&!opt.plain?await effects.gain(plan,loud,sound,dir,j,ff):0
 const filters=effects.graph(prepared,m,w,h,dir,media,vf,clamp(c.volume,0,2),{seconds,fps,early,pad:retimed||![30,60].includes(fps),into:i>first?into:undefined,dipIn:!!into,dipOut:!!out,stretched,louder,mark:items[i].alike.mark})
 if(fonts.length)useFonts(dir,fonts)
 const encode=codec=>ff([...(m.image?['-loop','1','-framerate',String(fps)]:['-ss',String(start)]),'-t',String(d),'-i',file,...(m.a?[]:['-f','lavfi','-i','anullsrc=r=48000:cl=stereo']),...filters,'-ac','2','-r',String(fps),...codec,'-pix_fmt','yuv420p',...(joined?['-c:a','pcm_s16le']:aac),name],dir,j)
 const fallback=()=>{
 j.status='Chuyển sang CPU • Dựng đoạn '+(i+1)
 }
 const used=await exporter.encode(where,choice,encode,fallback)
 // Stream copy cannot join two encoders: once one clip falls back, all of them are made on the CPU.
 if(hardware&&!used){list=[];hardware=false;i=first-1;continue}
 hardware=used
 if(out&&i<last)await tail(items[i],name,{opt,dir,j,w,h,fps,follow,track,faces})
 list.push('file '+name)
 }
 if(first)list.unshift(...await require('./range.cjs').filler({ff,dir,j,w,h,fps,frames:items[first].at,from:list[0].slice(5),choice}))
 fs.writeFileSync(p.join(dir,'join.txt'),list.join('\n'))
 j.status='Ghép âm thanh và đóng gói MP4'
 let music=opt.music?require('./layers/sound.cjs').music(media(opt.music),{...opt,layers},total):['-c:a','copy']
 await ff(['-f','concat','-safe','1','-i','join.txt',...music,'-c:v','copy',...(joined?aac:[]),...choice.tag,'-movflags','+faststart',layers.length?'base.mp4':'done.mp4'],dir,j)
 if(layers.length)await require('./composite.cjs')({layers,w,h,fps,total,dir,j,ff,media,probe,choice:exporter.profile(opt,opt.preview?'preview':direct?'final':'intermediate')})
 if(part)await require('./range.cjs').cut({dir,j,ff,run,w,h,fps,frames:part,choice:exporter.profile(opt,opt.preview?'preview':mp4?'final':'intermediate')})
 await require('./loudness.cjs')({opt,dir,j,ff,probe})
 if(opt.preview){fs.renameSync(p.join(dir,'done.mp4'),p.join(home,'Preview.mp4'));return 'Preview.mp4'}
 let name=reserved||title()
 const made=format==='mp4'?'done.mp4':await exporter.convert(ff,dir,j,format,opt)
 fs.renameSync(p.join(dir,made),p.join(out,name));return name
}
async function task(req,j){
 require('./resources.cjs').used(home,req)
 const dir=fs.mkdtempSync(p.join(home,'tmp-'))
 try{
 const {clips,opt,mode}=req
 if(mode==='studio')return await require('./dubbing.cjs').processStudio(req,dir,j,{speech,probe,media,ff,out})
 if(mode==='stabilize')return await require('./stabilize.cjs').stabilize(req,dir,j,{probe,media,run,ff})
 if(mode==='stems')return await require('./stems.cjs')(req,dir,j,{probe,media})
 if(mode==='compound')return await require('./compound.cjs')(req,dir,j,{probe,media,ff})
 if(!clips.length)throw Error('Timeline trống')
 if(mode==='follow')return await require('./follow.cjs').track(req,dir,j,{render,ff,home})
 if(mode==='viral'){
 const result=await require('./rank.cjs').analyze(clips,opt,dir,j,{speech,probe,media,ff})
 await require('./highlights.cjs').enrich(result.items,opt,dir,j,{probe,media,ff,run})
 if(j.titleError)result.warnings.push('Không chạy được Qwen. Đã dùng tiêu đề trích từ lời thoại.')
 return result
 }
 if(mode==='speech'){
 let map={}
 for(const id of new Set(clips.map(c=>c.id))){j.status='Whisper • Đang nghe tệp '+(Object.keys(map).length+1);map[id]=await speech(id,opt.lang,dir,j)}
 return map
 }
 if(mode==='preview'&&opt.joint!==undefined&&!opt.multitrack){
 const {music,layers,...rest}=opt,part=require('./follow.cjs').joint(clips,rest,opt.joint)
 const file=await render(part.clips,{...rest,music:'',fade:false,preview:true,draft:true,multitrack:true,previewIndex:part.index},dir,j)
 return {file,at:part.at}
 }
 if(mode==='preview')return await render(opt.multitrack?clips:[clips[0]],{...opt,preview:true},dir,j,null,opt.multitrack?opt.range:undefined)
 opt.preview=false
 if(!['batch','merge'].includes(mode))throw Error('Chế độ sai')
 let groups=mode==='batch'?clips.map(c=>[c]):[clips],names=[]
 // Set by the queue only; a function cannot arrive in a request body.
 const resume=mode==='batch'&&typeof req.resume?.reserve==='function'?req.resume:null
 for(let i=0;i<groups.length;i++){
 j.batch=(i+1)+'/'+groups.length
 if(resume){
 if(j.cancel)throw Error('Đã hủy')
 const done=resume.rows[i]
 if(done&&fs.existsSync(p.join(out,done.name))){Object.assign(groups[i][0],{edits:done.edits,clean:done.clean});names.push(done.name);continue}
 }
 names.push(await render(groups[i],opt,dir,j,resume&&((name,c)=>resume.reserve(i,{name,edits:c.edits,clean:c.clean})),mode==='merge'&&!opt.viral?opt.range:undefined))
 }
 if(opt.viral){
 const archive='LumaCut-'+uid().replaceAll('-','').slice(0,12)+'.zip'
 const posts='Bai-dang-'+uid().slice(0,8)+'.txt'
 fs.writeFileSync(p.join(out,posts),'\uFEFF'+names.map((name,i)=>[name,clips[i].caption,clips[i].description,clips[i].hashtags].filter(Boolean).join('\r\n\r\n')).join('\r\n\r\n---------------------\r\n\r\n'))
 const index='Danh-sach-'+uid().slice(0,8)+'.json'
 fs.writeFileSync(p.join(out,index),JSON.stringify(names.map((file,i)=>({file,source:clips[i].source,score:clips[i].score,title:clips[i].caption,description:clips[i].description,hashtags:clips[i].hashtags,story:clips[i].story,points:clips[i].points,topic:clips[i].topic,topicStart:clips[i].topicStart,topicEnd:clips[i].topicEnd,signals:clips[i].signals,standalone:clips[i].standalone,splitScreen:!!clips[i].splitScreen&&opt.ratio==="9:16",alternatives:clips[i].choices,writer:clips[i].writer,start:clips[i].start,end:clips[i].end,why:clips[i].why,edits:clips[i].edits,transcript:clips[i].clean,originalTranscript:clips[i].transcript||clips[i].lines})),null,2))
 try{
 j.status='Đóng gói ZIP'
 await new Promise((ok,no)=>{const child=j.child=spawn(platform.tar(),['-a','-cf',archive,index,posts,...names],{cwd:out,windowsHide:true});lower(child,j);child.on('error',no).on('close',code=>code===0?ok():no(Error('zip')))})
 return {names,archive,posts,gpu:j.gpu,encoder:j.encoder}
 }catch(e){if(j.cancel)throw Error('Đã hủy');return {names,posts,gpu:j.gpu,encoder:j.encoder}}
 }
 return names
 }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})}
}
module.exports={task,probe,media,root,out,ff,run,home,captions}

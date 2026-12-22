const effects=require('./effects.cjs')
const Words=require('../shared/words.js')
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
 let child=job.child=spawn(p.join(bin,tool+'.exe'),args,{cwd,windowsHide:true}),a='',b=''
 lower(child,job)
 child.stdout.setEncoding('utf8').on('data',d=>a+=d)
 child.stderr.setEncoding('utf8').on('data',d=>b=(b+d).slice(-8000))
 child.on('error',no).on('close',code=>{job.child=null;code||job.cancel?no(Error(job.cancel?'Đã hủy':b.slice(-650)||tool+' lỗi '+code)):ok(a)})
 })
}
async function probe(file,job){
 const info=JSON.parse(await run('ffprobe',['-v','error','-protocol_whitelist','file,pipe','-show_entries','format=duration:stream=codec_type,width,height,codec_name,disposition','-of','json',file],undefined,job))
 const v=info.streams.find(x=>x.codec_type==='video'),a=info.streams.some(x=>x.codec_type==='audio'),len=Number(info.format.duration)
 if(v&&/\.(png|jpe?g|webp)$/i.test(file))return {len:5,a:false,video:true,image:true,w:v.width,h:v.height,codec:v.codec_name}
 if(!(len>0&&Number.isFinite(len)))throw Error('Không đọc được thời lượng')
 return {len,a,video:!!v,w:v?.width,h:v?.height,codec:v?.codec_name}
}
const ff=(args,dir,j)=>run('ffmpeg',['-hide_banner','-nostdin','-loglevel','error','-y','-protocol_whitelist','file,pipe',...args],dir,j)
const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number(v)||0))
async function speech(id,lang,dir,j){
 const file=media(id),meta=await probe(file)
 if(!meta.a)return []
 if(!['auto','vi','en','zh','ja','ko'].includes(lang))lang='vi'
 let cache=file+'.'+lang+'.words-v1.json'
 if(fs.existsSync(cache))return JSON.parse(fs.readFileSync(cache))
 const lines=[]
 for(let offset=0;offset<meta.len-.02;offset+=600){
 const length=Math.min(600,meta.len-offset)
 const checkpoint=cache+'.part-'+offset
 if(meta.len>600&&fs.existsSync(checkpoint)){
 const done=JSON.parse(fs.readFileSync(checkpoint));lines.push(...done);continue
 }
 j.status='Whisper Base · Nhận diện phần '+(Math.floor(offset/600)+1)+' / '+Math.ceil(meta.len/600)
 await ff(['-ss',String(offset),'-i',file,'-t',String(length),'-vn','-ac','1','-ar','16000','-c:a','pcm_s16le','voice.wav'],dir,j)
 await run('whisper-cli',['-m',p.join(bin,'ggml-base.bin'),'-l',lang,'-f','voice.wav','-ojf','-of','words','-ml','44','-sow'],dir,j)
 const part=JSON.parse(fs.readFileSync(p.join(dir,'words.json'))).transcription.map(x=>Words.align(x,offset,offset+length)).filter(x=>x.t&&x.e>x.s)
 if(meta.len>600){fs.writeFileSync(checkpoint+'.new',JSON.stringify(part));fs.renameSync(checkpoint+'.new',checkpoint)}
 lines.push(...part)
 }
 fs.writeFileSync(cache+'.new',JSON.stringify(lines));fs.renameSync(cache+'.new',cache);return lines
}
function stamp(x){let n=Math.round(x*100);return Math.floor(n/360000)+':'+String(Math.floor(n/6000)%60).padStart(2,'0')+':'+String(Math.floor(n/100)%60).padStart(2,'0')+'.'+String(n%100).padStart(2,'0')}
function captions(c,w,h){
 let size=Math.round(Math.min(w,h)*.052)
 let ass='[Script Info]\nScriptType: v4.00+\nPlayResX: '+w+'\nPlayResY: '+h+'\nWrapStyle: 0\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n'
 for(let [name,align] of [['Sub',2],['Title',8]])ass+='Style: '+name+',Arial,'+(align===8?Math.round(size*1.3):size)+',&H00FFFFFF,&H00FFFFFF,&H00141414,&H80000000,-1,0,0,0,100,100,0,0,1,2,1,'+align+',28,28,'+Math.round(.08*h)+',1\n'
 ass+='[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n'
 function line(a,b,t,style,styled=false){if(b>a&&t)ass+='Dialogue: 0,'+stamp(a)+','+stamp(b)+','+style+',,0,0,0,,'+(styled?t:String(t).replace(/[{}\\\r\n]/g,' '))+'\n'}
 line(0,Math.min(c.end-c.start,c.headlineSeconds||Infinity),c.title,'Title')
 for(const x of c.lines||[]){
 if(Words.palette[c.karaoke]){
 for(const cue of Words.cues(x))line(Math.max(0,cue.s-c.start),Math.min(c.end,cue.e)-c.start,Words.ass(cue,c.karaoke),'Sub',true)
 }else line(Math.max(0,x.s-c.start),Math.min(c.end,x.e)-c.start,x.t,'Sub')
 }
 return ass
}
async function render(clips,opt,dir,j,reserve){
 let [w,h]=({'9:16':[720,1280],'1:1':[720,720],'16:9':[1280,720]})[opt.ratio]||[1280,720]
 const resolution=[720,1080,2160].includes(+opt.resolution)?+opt.resolution:opt.hd?1080:720
 const fps=+opt.fps===60?60:30
 w*=resolution/720;h*=resolution/720
 let list=[],total=0,reserved
 const title=()=>(opt.viral?"Clip-"+String(j.batch.split("/")[0]).padStart(2,"0")+"-"+Math.round(clips[0].score||0)+"pt-":"Luma-")+new Date().toISOString().replace(/\D/g,'').slice(0,14)+'-'+uid().slice(0,6)+(opt.viral&&/^[A-Za-z0-9-]{1,80}$/.test(opt.label||'')?'-'+opt.label:'')+'.mp4'
 for(const [i,c] of clips.entries()){
 j.status='Dựng đoạn '+(i+1)+' / '+clips.length
 let file=media(c.id),m=await probe(file),start=clamp(c.start,0,m.len),end=clamp(c.end,0,m.len),d=end-start
 if(!m.video||d<.04)throw Error('Đoạn video không hợp lệ')
 const prepared=effects.prepare({...c,start,end},opt,opt.preview?Math.max(0,Number(opt.previewIndex)||0):opt.viral?Number(j.batch.split('/')[0])-1:i)
 const plan=prepared.plan
 if(plan.length<.04)throw Error('Đoạn quá ngắn sau khi cắt')
 c.edits={length:plan.length,removed:plan.gaps.map(g=>[start+g.a/30,start+g.b/30]),rolls:plan.rolls,zoom:plan.zoom,zoomAt:plan.zoomAt,sounds:plan.sounds}
 c.clean=plan.clean
 // The caller records the output name before any rendering starts.
 if(reserve&&!reserved){reserved=title();reserve(reserved,c)}
 fs.writeFileSync(p.join(dir,'sub.ass'),captions(prepared.captionClip,w,h))
 let follow=''
 const podcast=c.splitScreen===true&&opt.ratio==='9:16'
 if(!podcast&&opt.fill&&opt.ratio==='9:16'&&opt.face&&m.w/m.h>9/16){
 const faces=require('./face.cjs')
 const track=await faces.track(file,m,{start,end},dir,j,ff,opt.speaker!==false)
 if(opt.speaker===false&&c.track?.neutral&&Math.abs(start-c.track.start)<.01&&Math.abs(d-c.track.neutral.length/c.track.rate)<.2){track.offsets=c.track.neutral;track.rate=c.track.rate}
 follow=faces.crop(track,start,d,dir,w,h)
 }
 const geom=follow||(opt.fill?'increase,crop='+w+':'+h:'decrease,pad='+w+':'+h+':(ow-iw)/2:(oh-ih)/2')
 const fx=({mono:',hue=s=0',warm:',colorbalance=rs=.12:bs=-.1',bold:',eq=saturation=1.35:contrast=1.1'})[c.fx]||''
 const inputFps=plan.gaps.length||plan.zoom?30:fps
 const framing=podcast?require('./face.cjs').podcastFilter(c.track?.split,m,w,h):'scale='+w+':'+h+':force_original_aspect_ratio='+geom+',setsar=1'
 let vf='fps='+inputFps+','+framing+fx
 if(opt.fade)vf+=',fade=in:d='+Math.min(.35,d/2)+',fade=out:st='+Math.max(0,d-.35)+':d='+Math.min(.35,d/2)
 let name='c'+i+'.mp4'
 const filters=effects.graph(prepared,m,w,h,dir,media,vf,clamp(c.volume,0,2))
 const encode=encoder=>ff([...(m.image?['-loop','1','-framerate',String(fps)]:['-ss',String(start)]),'-t',String(d),'-i',file,...(m.a?[]:['-f','lavfi','-i','anullsrc=r=48000:cl=stereo']),...filters,'-ac','2','-r',String(fps),...encoder,'-pix_fmt','yuv420p','-c:a','aac','-b:a','160k',name],dir,j)
 const cpu=['-c:v','libx264','-preset','veryfast','-crf','19']
 if(j.gpu!==false){
 try{await encode(['-c:v','h264_nvenc','-preset','p4','-cq','19','-b:v','0']);j.gpu=true}
 catch(e){if(j.cancel)throw e;j.gpu=false;j.status='Chuyển sang CPU • Dựng đoạn '+(i+1);await encode(cpu)}
 }else await encode(cpu)
 list.push('file '+name);total+=plan.length
 }
 fs.writeFileSync(p.join(dir,'join.txt'),list.join('\n'))
 j.status='Ghép âm thanh và đóng gói MP4'
 let music=opt.music?['-stream_loop','-1','-i',media(opt.music),'-filter_complex','[1:a]volume='+clamp(opt.level,0,1)+'[m];[0:a][m]amix=inputs=2:duration=first:normalize=0[a]','-map','0:v','-map','[a]','-c:a','aac']:['-c:a','copy']
 const layers=Array.isArray(opt.layers)?opt.layers.filter(x=>!x.hidden&&x.at<total&&x.duration>0):[]
 await ff(['-f','concat','-safe','1','-i','join.txt',...music,'-c:v','copy','-movflags','+faststart',layers.length?'base.mp4':'done.mp4'],dir,j)
 if(layers.length)await require('./composite.cjs')({layers,w,h,fps,total,dir,j,ff,media,probe})
 if(opt.preview){fs.renameSync(p.join(dir,'done.mp4'),p.join(home,'Preview.mp4'));return 'Preview.mp4'}
 let name=reserved||title()
 fs.renameSync(p.join(dir,'done.mp4'),p.join(out,name));return name
}
async function task(req,j){
 const dir=fs.mkdtempSync(p.join(home,'tmp-'))
 try{
 const {clips,opt,mode}=req
 if(mode==='studio')return await require('./dubbing.cjs').processStudio(req,dir,j,{speech,probe,media,ff,out})
 if(!clips.length)throw Error('Timeline trống')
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
 if(mode==='preview')return await render(opt.multitrack?clips:[clips[0]],{...opt,preview:true},dir,j)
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
 names.push(await render(groups[i],opt,dir,j,resume&&((name,c)=>resume.reserve(i,{name,edits:c.edits,clean:c.clean}))))
 }
 if(opt.viral){
 const archive='LumaCut-'+uid().replaceAll('-','').slice(0,12)+'.zip'
 const posts='Bai-dang-'+uid().slice(0,8)+'.txt'
 fs.writeFileSync(p.join(out,posts),'\uFEFF'+names.map((name,i)=>[name,clips[i].caption,clips[i].description,clips[i].hashtags].filter(Boolean).join('\r\n\r\n')).join('\r\n\r\n---------------------\r\n\r\n'))
 const index='Danh-sach-'+uid().slice(0,8)+'.json'
 fs.writeFileSync(p.join(out,index),JSON.stringify(names.map((file,i)=>({file,source:clips[i].source,score:clips[i].score,title:clips[i].caption,description:clips[i].description,hashtags:clips[i].hashtags,story:clips[i].story,points:clips[i].points,topic:clips[i].topic,topicStart:clips[i].topicStart,topicEnd:clips[i].topicEnd,signals:clips[i].signals,standalone:clips[i].standalone,splitScreen:!!clips[i].splitScreen&&opt.ratio==="9:16",alternatives:clips[i].choices,writer:clips[i].writer,start:clips[i].start,end:clips[i].end,why:clips[i].why,edits:clips[i].edits,transcript:clips[i].clean,originalTranscript:clips[i].transcript||clips[i].lines})),null,2))
 try{
 j.status='Đóng gói ZIP'
 await new Promise((ok,no)=>{const child=j.child=spawn(p.join(process.env.SystemRoot,'System32','tar.exe'),['-a','-cf',archive,index,posts,...names],{cwd:out,windowsHide:true});lower(child,j);child.on('error',no).on('close',code=>code?no(Error('zip')):ok())})
 return {names,archive,posts,gpu:j.gpu}
 }catch(e){if(j.cancel)throw Error('Đã hủy');return {names,posts,gpu:j.gpu}}
 }
 return names
 }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})}
}
module.exports={task,probe,media,root,out,ff,run,home}

const http=require('node:http'),fs=require('node:fs'),p=require('node:path'),{randomUUID:uid}=require('node:crypto'),{pipeline}=require('node:stream/promises'),{spawn}=require('node:child_process')
const {task,probe,media,root,out,ff,home}=require('./engine.cjs')
const webp=require('./webp.cjs')
const {opener}=require('./platform.cjs')
const {alphaDecoder}=require('./export.cjs')
const {friendly}=require('../shared/track.js'),Lut=require('../shared/lut.js')
let key='/',last=Date.now(),job={},origin
let projects
const history=require('./history.cjs')({home}),channels=require('./channels.cjs')({home})
const automate=require('./automate.cjs')({channels,projects:()=>projects,media,probe,ff})
let watch,closing=false,uploads=0
const known=x=>{if(!x.ok)throw Error(x.error);return x}
function log(row){
 const saved=history.record(row)
 if(!saved.ok)console.error('Lịch sử:',saved.error)
}
// Jobs of several channels for one video look alike until they run, so name the channel up front.
function named(status){
 const names=new Map(channels.list().channels.map(x=>[x.id,x.name]))
 return {...status,items:status.items.map(({channelId,...x})=>({...x,...(x.state==='error'&&x.info&&{info:friendly(x.info,true)}),channel:channelId?names.get(channelId)||(channels.locked()?'Không rõ':'Kênh đã xóa'):null}))}
}
function automation(){
 const {folders,warning}=watch.status(),alive=new Set(channels.list().channels.map(x=>x.id))
 return {...channels.list(),locked:channels.locked(),presets:automate.presets().map(({id,name,pid})=>({id,name,pid})),watch:{warning,folders:folders.map(({options,files,...f})=>({...f,error:f.error||(!channels.locked()&&options.channels.some(id=>!alive.has(id))?'Có kênh đã bị xóa. Hãy chọn lại kênh cho thư mục này.':null),channels:options.channels,preset:options.opt.preset||'',total:files.length,
  files:files.sort((a,b)=>b.at-a.at).slice(0,50).map(({key,...x})=>x)}))}}
}
const resources=require('./resources.cjs')({home,busy:()=>!!job.busy||projects.busy()})
const recent=new Map()
const proxies=require('./proxy.cjs')({home,media,probe,ff,busy:()=>closing||!!job.busy||projects.busy()||uploads>0})
const update=require('./update.cjs')
const {cutout,sample}=require('./layer-media.cjs')
// Pages may load any script or style that sits directly in src/web or src/shared.
const pages=['../shared','../web'].map(x=>p.join(__dirname,x))
const page=name=>pages.map(dir=>p.join(dir,name)).find(f=>fs.existsSync(f))
const server=http.createServer(async(req,res)=>{
 try{
 if(req.headers.host!==origin.slice(7)||(req.headers['sec-fetch-site']==='cross-site'&&req.url!=='/')||!req.url.startsWith(key)||(req.headers.origin&&req.headers.origin!==origin))return res.writeHead(403).end()
 last=Date.now()
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'")
 const [path,query]=req.url.slice(key.length).split('?')
 const pid=new URLSearchParams(query).get('pid')||projects.defaultId()
 const jobs=projects.queue(pid)
 if(!jobs)throw Error('Không tìm thấy dự án')
 const json=x=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(x))}
 if(req.method==='GET'){
 if(path==='queue')return json(named(jobs.status()))
 if(path==='projects')return json(projects.list())
 if(path==='versions')return json(projects.versionList(pid))
 if(path==='templates')return json(projects.templateList())
 if(path==='fonts')return json(require('./fonts.cjs').list())
 if(path==='resources')return json(await resources.stats())
 if(path==='storage')return json(resources.storage())
 if(path==='automation')return json(automation())
 if(path==='history'){
 const all=new URLSearchParams(query).get('all')==='1',scope=all?{}:{pid}
 const list=known(history.list({...scope,limit:50,before:new URLSearchParams(query).get('before')}))
 // The log keeps the original text; the page shows what it means.
 return json({summary:known(history.summary(scope)),list:{...list,items:list.items.map(x=>x.error?{...x,error:friendly(x.error,true)}:x)}})
 }
 if(path==='voices')return json(require('./voice.cjs').voices())
 if(path.startsWith('voices/')){
 const file=require('./voice.cjs').example(path.slice(7))
 if(!file)return res.writeHead(404).end()
 res.setHeader('Content-Type','audio/mp4');return res.end(fs.readFileSync(file))
 }
 if(path==='state')return json(projects.open(pid).data)
 if(path==='status'){
 const {id,busy,status,batch,mode,result,error}=recent.get(pid)||{}
 return json({id,busy,status,batch,mode,result,error})
 }
 if(path==='ping')return json({service:'LumaWeb',version:update.version})
 if(path.startsWith('cover/')){
 const frame=await sample(path.slice(6),new URLSearchParams(query).get('time')||'0',true)
 if(!frame.length)throw Error('Không đọc được khung hình')
 res.setHeader('Content-Type','image/jpeg')
 return res.end(frame)
 }
 if(path.startsWith('peaks/'))return json(await sample(path.slice(6),null))
 if(path.startsWith('thumb/')&&new URLSearchParams(query).has('time')){
 const frame=await sample(path.slice(6),new URLSearchParams(query).get('time'))
 if(frame.length){res.setHeader('Content-Type','image/jpeg');return res.end(frame)}
 }
 if(path.startsWith('get/')){let name=path.slice(4);if(!/^(Clip-[0-9A-Za-z-]+[.]mp4|Bai-dang-[0-9a-f]+[.]txt|LumaCut-[0-9a-f]+[.]zip)$/.test(name))return res.writeHead(404).end();let f=p.join(out,name);res.writeHead(200,{'Content-Disposition':'attachment; filename='+name,'Content-Type':'application/octet-stream','Content-Length':fs.statSync(f).size});return await pipeline(fs.createReadStream(f),res)}
 const asset=path===''?'studio.html':path==='editor'?'index.html':/^[a-z-]+\.(js|css)$/.test(path)?path:''
 if(asset&&page(asset)){
 const type=asset.endsWith('.js')?'text/javascript':asset.endsWith('.css')?'text/css':'text/html'
 res.setHeader('Content-Type',type+';charset=utf-8')
 return res.end(fs.readFileSync(page(asset)))
 }
 const studioOutput=/^studio-output\/Studio-[0-9a-f-]{36}\.mp4$/.test(path)
 if(studioOutput||path==='preview.mp4'||path.startsWith('file/')||path.startsWith('thumb/')){
 let id=path.split('/')[1]||'preview.mp4',thumb=path.startsWith('thumb'),file=studioOutput?p.join(out,id):path==='preview.mp4'?projects.preview(pid):media(id)+(thumb?'.jpg':'');if(path==='preview.mp4')res.setHeader('Cache-Control','no-store')
 // Without a light copy the original is sent.
 if(path.startsWith('file/')&&new URLSearchParams(query).get('proxy')==='1')file=proxies.serve(id)||file
 let size=fs.statSync(file).size,range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/),start=range?+range[1]:0,end=range&&range[2]?Math.min(+range[2],size-1):size-1
 if(start>end)return res.writeHead(416).end()
 const type={webm:'video/webm',wav:'audio/wav',mp3:'audio/mpeg',m4a:'audio/mp4',ogg:'audio/ogg',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',cube:'text/plain'}
 res.writeHead(range?206:200,{'Accept-Ranges':'bytes','Content-Length':end-start+1,'Content-Type':thumb?'image/jpeg':type[file.split('.').at(-1)]||'video/mp4',...(range?{'Content-Range':'bytes '+start+'-'+end+'/'+size}:{})})
 return await pipeline(fs.createReadStream(file,{start,end}),res)
 }
 }
 if(req.method!=='POST'||req.headers.origin!==origin)return res.writeHead(404).end()
 if(closing)throw Error('Dịch vụ đang tắt')
 if(path.startsWith('import/')){
 let ext=path.slice(7).toLowerCase(),id=uid()+'.'+ext,file=media(id)
 uploads++
 // Stops the tools when the page goes away, so a file they cannot finish does not keep the service from closing.
 const work={}
 let alt
 res.on('close',()=>{if(!res.writableEnded){work.cancel=true;work.child?.kill()}})
 try{
 await pipeline(req,fs.createWriteStream(file,{flags:'wx'}))
 if(ext==='cube'){
 if(fs.statSync(file).size>32000000||!/^\s*LUT_3D_SIZE\s+(?:[2-9]|[1-9]\d|1[01]\d|12[0-8])\s*$/m.test(fs.readFileSync(file,'utf8')))throw Error('Cần LUT 3D .cube có kích thước 2–128.')
 const text=fs.readFileSync(file,'utf8'),tidy=Lut.tidy(text)
 if(!Lut.parse(tidy))throw Error('Không đọc được bảng màu trong tệp .cube này. Hãy chọn tệp khác.')
 if(tidy!==text)fs.writeFileSync(file,tidy)
 return json({id,lut:true})
 }
 // H.264 has no transparency, so such a picture becomes a VP9 WebM.
 const encoder=alpha=>alpha?['-c:v','libvpx-vp9','-pix_fmt','yuva420p','-auto-alt-ref','0','-deadline','good','-cpu-used','4','-row-mt','1','-b:v','0','-crf','19','-c:a','libopus','-ac','2','-sn']:['-c:v','libx264','-pix_fmt','yuv420p','-preset','veryfast','-c:a','aac']
 // FFmpeg cannot read an animated WebP, so it is made into a video first. fill repeats a short loop to that many seconds.
 if(ext==='webp'&&webp.animated(file)){
 const anim=webp.read(file),made=anim.alpha?'webm':'mp4'
 alt=uid()+'.'+made
 await webp.video(anim,media(alt),{ff,work,codec:encoder(anim.alpha),fill:Math.min(60,Math.max(0,Number(new URLSearchParams(query).get('fill'))||0))})
 fs.unlinkSync(file);id=alt;file=media(id);ext=made
 }
 let m=await probe(file,work)
 if(['mp3','m4a','wav','ogg'].includes(ext))m.video=false
 if(m.video){
 if(!m.image&&(!['mp4','webm'].includes(ext)||!['h264','vp8','vp9','av1'].includes(m.codec))){
 alt=uid()+(m.alpha?'.webm':'.mp4')
 await ff([...(m.alpha&&['vp8','vp9'].includes(m.codec)?alphaDecoder(m.codec):[]),'-i',file,'-vf','scale=trunc(iw/2)*2:trunc(ih/2)*2',...encoder(m.alpha),media(alt)],undefined,work)
 fs.unlinkSync(file);id=alt;file=media(id);m=await probe(file,work)
 }
 await ff(['-i',file,'-frames:v','1','-vf','scale=300:-2',file+'.jpg'],undefined,work)
 }
 return json({...m,colour:undefined,id})
 }catch(e){for(const f of [file,file+'.jpg',...(alt?[media(alt)]:[])])fs.rmSync(f,{force:true,maxRetries:3});throw e}
 finally{uploads--}
 }
 let body='';req.setEncoding('utf8');for await(const part of req){body+=part;if(body.length>50000000)throw Error('Dự án quá lớn')}
 // The body may have taken longer to arrive than the service had left.
 if(closing)throw Error('Dịch vụ đang tắt')
 if(path==='projects'){
 const spec=JSON.parse(body),result=await projects.change(spec)
 if(spec.action==='relink')watch.relink(spec.id,spec.source,spec.replacement)
 return json(result)
 }
 if(path==='voices'){
 // A job may be reading with it.
 if(job.busy)throw Error('Chờ tác vụ hiện tại hoàn tất.')
 return json(require('./voice.cjs').change(JSON.parse(body)))
 }
 if(path==='versions')return json(projects.version(pid,JSON.parse(body)))
 if(path==='templates')return json(await projects.templateChange(pid,JSON.parse(body)))
 if(path==='storage')return json(resources.clean(JSON.parse(body)))
 if(path==='settings')return json(resources.change(JSON.parse(body)))
 if(path==='proxy')return json(proxies.want(JSON.parse(body).ids))
 if(path==='update')return json(await update.check())
 if(['queue','run'].includes(path))projects.open(pid)
 if(path==='queue'){
 const spec=JSON.parse(body)
 return json(named(spec.action==='add'?automate.add(pid,spec):jobs.change(spec)))
 }
 if(path==='channels'){channels.change(JSON.parse(body));return json(automation())}
 if(path==='watch'){
 const {action,id,path:dir,...spec}=JSON.parse(body)
 watch.change({action,id,path:dir,pid,options:['add','update'].includes(action)?automate.folder(pid,spec):undefined})
 return json(automation())
 }
 if(path==='history')return json(known(history.clear(JSON.parse(body))))
 if(path==='save')return json(projects.save(pid,JSON.parse(body)))
 if(path==='shutdown'){
 if(job.busy||projects.busy()||uploads)throw Error(uploads?'Đang nhập video. Hãy chờ nhập xong rồi tắt.':'Còn tác vụ đang chạy')
 // Imports restart from the source next time, so stop them instead of refusing.
 closing=true;watch.stop();proxies.stop()
 for(let i=0;i<50&&automate.busy();i++)await new Promise(ok=>setTimeout(ok,100))
 json(true);end();return
 }
 if(path==='folder'){const [app,args]=opener(out);spawn(app,args,{windowsHide:true}).on('error',()=>{});return json(true)}
 if(path==='cancel'){if(pid!==job.pid)throw Error('Không có tác vụ trong dự án');job.cancel=true;job.child?.kill();return json(true)}
 if(path==='run'){
 if(job.busy||projects.busy())throw Error('Đang xử lý. Hãy tạm dừng hàng đợi và chờ video hiện tại hoàn tất.')
 let spec=JSON.parse(body)
 job={id:uid(),pid,busy:true,mode:spec.mode,status:'Chuẩn bị…'}
 recent.set(pid,job)
 const started=Date.now(),current=job
 const work=spec.mode==='cutout'?cutout(spec,job):task(spec,job)
 work.then(result=>{
 if(spec.mode==='preview')fs.renameSync(p.join(home,'Preview.mp4'),projects.preview(pid))
 if(['batch','merge'].includes(spec.mode)||spec.mode==='studio'&&spec.action==='export')projects.exported(pid)
 job.result=result
 }).catch(e=>job.error=friendly(e)).finally(()=>{
 if(['batch','merge'].includes(spec.mode)){
 const done=current.result,names=Array.isArray(done)?done:done?.names
 log({runId:uid(),jobId:uid(),pid,state:done?'done':current.cancel?'cancelled':'error',created:started,started,ended:Date.now(),name:'Xuất thủ công',names,archive:done?.archive,gpu:current.gpu,error:current.error})
 }
 job.busy=false;last=Date.now();projects.pump()})
 return json({id:current.id})
 }
 res.writeHead(404).end()
 }catch(e){
 // A download the page gave up on has nothing left to say.
 if(res.headersSent)return res.end()
 // A missing thumbnail or file is an ordinary answer and not worth a log line.
 res.writeHead(400);res.end(friendly(e,req.method==='GET'&&e.code==='ENOENT'))}
})
let idle
// Ends with code 0 by leaving nothing to wait for. Not process.exit(): once ONNX Runtime has made a session, that
// aborts the service on macOS ("mutex lock failed").
function end(){
 clearInterval(idle)
 server.close()
 // The answer gets its time, then whoever keeps a connection is cut off.
 setTimeout(()=>server.closeAllConnections(),500).unref()
 // A child or anything else that is still open stops holding the service; the signal is for a clock that still does.
 // Neither of these two timers keeps it running.
 setTimeout(()=>{
  for(const x of process._getActiveHandles()){x.kill?.();x.unref?.()}
  setTimeout(()=>process.kill(process.pid,'SIGKILL'),500).unref()
 },1500).unref()
}
const testing=process.argv.includes('--test')
// Old cache goes at start and once a day, at a moment when nothing runs.
let cleaned=0
function upkeep(){
 if(Date.now()-cleaned<864e5||job.busy||projects.busy()||uploads||automate.busy()||proxies.busy())return
 try{
  resources.expire(new Set(projects.list().projects.flatMap(x=>projects.queue(x.id).status().items.filter(i=>i.state==='queued').map(i=>i.source))))
  cleaned=Date.now()
 }catch(e){console.error('Dọn cache:',friendly(e,true))}
}
setInterval(()=>{if(projects)upkeep()},36e5).unref()
const launch=url=>{
 if(testing||process.argv.includes('--headless'))return
 const [app,args]=opener(url,true),proc=spawn(app,args,{detached:true,stdio:'ignore'})
 proc.on('error',()=>console.log('Mở trình duyệt tại',url))
 proc.unref()
}
server.on('error',async e=>{
 if(e.code!=='EADDRINUSE'||testing)throw e
 const url='http://127.0.0.1:47831/'
 try{const r=await fetch(url+'ping',{signal:AbortSignal.timeout(2000)});if((await r.json()).service==='LumaWeb')launch(url)}finally{process.exit()}
})
server.listen(testing?0:47831,'127.0.0.1',()=>{
 // A second launcher must not resume queues already owned by the running service.
 projects=require('./projects.cjs')({home,media,probe,active:()=>closing?'closing':job.busy?job.pid:null,plan:automate.plan,
  onRun:({run,job:jobId,channelId,...row})=>{
   // Use the current name so a renamed channel keeps one line, also for jobs that failed before resolving it.
   const channel=channels.list().channels.find(x=>x.id===channelId)
   log({...row,runId:run,jobId,channel:channel?.name||row.channel||(channelId?(channels.locked()?'Không rõ':'Kênh đã xóa'):null),platform:row.platform||channel?.platform})
  }})
 watch=require('./watch.cjs')({home,ingest:automate.ingest})
 watch.start()
 resources.sweep()
 upkeep()
 origin='http://127.0.0.1:'+server.address().port
 let url=origin+key
 console.log(url)
 launch(url)
 if(testing)idle=setInterval(()=>{if(!job.busy&&!projects.busy()&&Date.now()-last>900000){closing=true;watch.stop();proxies.stop();end()}},20000)
})

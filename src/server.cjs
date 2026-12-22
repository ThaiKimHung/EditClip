const http=require('node:http'),fs=require('node:fs'),p=require('node:path'),{randomUUID:uid}=require('node:crypto'),{pipeline}=require('node:stream/promises'),{spawn}=require('node:child_process')
const {task,probe,media,root,out,ff,home}=require('./engine.cjs')
let key='/',last=Date.now(),job={},origin
let projects
const resources=require('./resources.cjs')({home,busy:()=>!!job.busy||projects.busy()})
const recent=new Map()
const {cutout,sample}=require('./layer-media.cjs')
const files=['auto.js','batch.js','words.js','studio.js','studio.css','app.js','app.css','projects.js','projects.css','workspace.js','workspace.css','resources.js','resources.css']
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
 if(path==='queue')return json(jobs.status())
 if(path==='projects')return json(projects.list())
 if(path==='resources')return json(await resources.stats())
 if(path==='storage')return json(resources.storage())
 if(path==='state')return json(projects.open(pid).data)
 if(path==='status'){
 const {busy,status,batch,mode,result,error}=recent.get(pid)||{}
 return json({busy,status,batch,mode,result,error})
 }
 if(path==='ping')return json({service:'LumaWeb',version:'0.9-preview'})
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
 if(path.startsWith('get/')){let name=path.slice(4);if(!/^(Clip-[0-9a-fpt-]+[.]mp4|Bai-dang-[0-9a-f]+[.]txt|LumaCut-[0-9a-f]+[.]zip)$/.test(name))return res.writeHead(404).end();let f=p.join(out,name);res.writeHead(200,{'Content-Disposition':'attachment; filename='+name,'Content-Type':'application/octet-stream','Content-Length':fs.statSync(f).size});return await pipeline(fs.createReadStream(f),res)}
 if(path===''||path==='editor'||files.includes(path)||/^(timeline|inspector|layers|review|dubbing|subtitles)\.(js|css)$/.test(path)){
 const type=path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':'text/html'
 res.setHeader('Content-Type',type+';charset=utf-8')
 return res.end(fs.readFileSync(p.join(__dirname,path==='editor'?'index.html':path||'studio.html')))
 }
 const studioOutput=/^studio-output\/Studio-[0-9a-f-]{36}\.mp4$/.test(path)
 if(studioOutput||path==='preview.mp4'||path.startsWith('file/')||path.startsWith('thumb/')){
 let id=path.split('/')[1]||'preview.mp4',thumb=path.startsWith('thumb'),file=studioOutput?p.join(out,id):path==='preview.mp4'?projects.preview(pid):media(id)+(thumb?'.jpg':'');if(path==='preview.mp4')res.setHeader('Cache-Control','no-store')
 let size=fs.statSync(file).size,range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/),start=range?+range[1]:0,end=range&&range[2]?Math.min(+range[2],size-1):size-1
 if(start>end)return res.writeHead(416).end()
 const type={webm:'video/webm',wav:'audio/wav',mp3:'audio/mpeg',m4a:'audio/mp4',ogg:'audio/ogg',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',cube:'text/plain'}
 res.writeHead(range?206:200,{'Accept-Ranges':'bytes','Content-Length':end-start+1,'Content-Type':thumb?'image/jpeg':type[id.split('.')[1]]||'video/mp4',...(range?{'Content-Range':'bytes '+start+'-'+end+'/'+size}:{})})
 return await pipeline(fs.createReadStream(file,{start,end}),res)
 }
 }
 if(req.method!=='POST'||req.headers.origin!==origin)return res.writeHead(404).end()
 if(path.startsWith('import/')){
 let ext=path.slice(7).toLowerCase(),id=uid()+'.'+ext,file=media(id)
 try{
 await pipeline(req,fs.createWriteStream(file,{flags:'wx'}))
 if(ext==='cube'){
 if(fs.statSync(file).size>32000000||!/^\s*LUT_3D_SIZE\s+(?:[2-9]|[1-9]\d|1[01]\d|12[0-8])\s*$/m.test(fs.readFileSync(file,'utf8')))throw Error('Cần LUT 3D .cube có kích thước 2–128.')
 return json({id,lut:true})
 }
 let m=await probe(file)
 if(['mp3','m4a','wav','ogg'].includes(ext))m.video=false
 if(m.video){
 if(!m.image&&(!['mp4','webm'].includes(ext)||!['h264','vp8','vp9','av1'].includes(m.codec))){
 let alt=uid()+'.mp4'
 await ff(['-i',file,'-vf','scale=trunc(iw/2)*2:trunc(ih/2)*2','-c:v','libx264','-pix_fmt','yuv420p','-preset','veryfast','-c:a','aac',media(alt)])
 fs.unlinkSync(file);id=alt;file=media(id);m=await probe(file)
 }
 await ff(['-i',file,'-frames:v','1','-vf','scale=300:-2',file+'.jpg'])
 }
 return json({...m,id})
 }catch(e){fs.rmSync(file,{force:true});throw e}
 }
 let body='';req.setEncoding('utf8');for await(const part of req){body+=part;if(body.length>50000000)throw Error('Dự án quá lớn')}
 if(path==='projects')return json(await projects.change(JSON.parse(body)))
 if(path==='storage')return json(resources.clean(JSON.parse(body)))
 if(['queue','run'].includes(path))projects.open(pid)
 if(path==='queue')return json(jobs.change(JSON.parse(body)))
 if(path==='save')return json(projects.save(pid,JSON.parse(body)))
 if(path==='shutdown'){
 if(job.busy||projects.busy())throw Error('Còn tác vụ đang chạy')
 json(true);server.close();setTimeout(()=>process.exit(),500);return
 }
 if(path==='folder'){spawn('explorer.exe',[out],{windowsHide:true});return json(true)}
 if(path==='cancel'){if(pid!==job.pid)throw Error('Không có tác vụ trong dự án');job.cancel=true;job.child?.kill();return json(true)}
 if(path==='run'){
 if(job.busy||projects.busy())throw Error('Đang xử lý. Hãy tạm dừng hàng đợi và chờ video hiện tại hoàn tất.')
 let spec=JSON.parse(body)
 job={pid,busy:true,mode:spec.mode,status:'Chuẩn bị…'}
 recent.set(pid,job)
 const work=spec.mode==='cutout'?cutout(spec,job):task(spec,job)
 work.then(result=>{
 if(spec.mode==='preview')fs.renameSync(p.join(home,'Preview.mp4'),projects.preview(pid))
 if(['batch','merge'].includes(spec.mode)||spec.mode==='studio'&&spec.action==='export')projects.exported(pid)
 job.result=result
 }).catch(e=>job.error=e.message).finally(()=>{job.busy=false;last=Date.now();projects.pump()})
 return json(true)
 }
 res.writeHead(404).end()
 }catch(e){if(!res.headersSent)res.writeHead(400);res.end(e.message)}
})
const testing=process.argv.includes('--test')
const launch=url=>{
 if(testing||process.argv.includes('--headless'))return
 const edge=['ProgramFiles(x86)','ProgramFiles','LOCALAPPDATA'].map(k=>p.join(process.env[k]||'','Microsoft','Edge','Application','msedge.exe')).find(x=>fs.existsSync(x))
 const proc=edge?spawn(edge,['--new-window',url],{detached:true,stdio:'ignore'}):spawn('explorer.exe',[url])
 proc.unref()
}
server.on('error',async e=>{
 if(e.code!=='EADDRINUSE'||testing)throw e
 const url='http://127.0.0.1:47831/'
 try{const r=await fetch(url+'ping',{signal:AbortSignal.timeout(2000)});if((await r.json()).service==='LumaWeb')launch(url)}finally{process.exit()}
})
server.listen(testing?0:47831,'127.0.0.1',()=>{
 // A second launcher must not resume queues already owned by the running service.
 projects=require('./projects.cjs')({home,media,probe,active:()=>job.busy?job.pid:null})
 origin='http://127.0.0.1:'+server.address().port
 let url=origin+key
 console.log(url)
 launch(url)
 if(testing)setInterval(()=>{if(!job.busy&&!projects.busy()&&Date.now()-last>900000)process.exit()},20000)
})

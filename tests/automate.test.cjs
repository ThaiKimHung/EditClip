'use strict'
const fs=require('node:fs'),p=require('node:path'),os=require('node:os')
const test=require('node:test'),assert=require('node:assert/strict')
const {createHash,randomUUID}=require('node:crypto'),{spawn}=require('node:child_process'),{once}=require('node:events')
const home=fs.mkdtempSync(p.join(os.tmpdir(),'lumacut-automate-'))
process.env.LUMACUT_TEST_HOME=home
const {media}=require('../src/server/engine.cjs'),createQueue=require('../src/server/queue.cjs')
const createChannels=require('../src/server/channels.cjs'),createAutomate=require('../src/server/automate.cjs')
test.after(()=>fs.rmSync(home,{recursive:true,force:true}))

const words='bước 1 đầu tiên bấm vào cài đặt sau đó hướng dẫn tiếp theo '
const lines=Array.from({length:12},(_,i)=>({s:i*5,e:i*5+4.5,t:words}))
const split=[{offsets:Array(200).fill(.5),rate:10,split:{},multi:200,evidence:100,switches:5}]
function setup({tracks=[],speech=lines,codec='h264',len=60}={}){
 const dir=fs.mkdtempSync(p.join(home,'case-')),calls=[]
 const channels=createChannels({home:dir})
 const presets=[{id:'base',name:'Gốc',options:{seconds:20}},{id:'guide',name:'Hướng dẫn',options:{seconds:40}},{id:'talk',name:'Trò chuyện',options:{seconds:25}}]
 const run=async(req,j)=>{
  calls.push(req)
  if(req.mode==='speech')return {[req.clips[0].id]:speech}
  if(req.mode==='viral')return {warnings:[],items:[{id:req.clips[0].id,start:0,end:20,score:80,title:'A',lines:[],track:tracks[0]},{id:req.clips[0].id,start:0,end:75,score:90,title:'B',lines:[]}]}
  return {names:req.clips.map((c,i)=>'Clip-0'+(i+1)+'-80pt-1-abc-'+req.opt.label+'.mp4'),archive:'LumaCut-abc.zip',gpu:true}
 }
 const probe=async file=>{if(!fs.existsSync(file))throw Error('Không có tệp');return {len,a:true,video:true,codec,w:1920,h:1080}}
 const ff=async args=>{fs.writeFileSync(args.at(-1),'transcoded')}
 const rows=[]
 let archived=false,queue
 const projects={open(){if(archived)throw Error('Hãy khôi phục dự án đã lưu trữ')},queue:()=>queue,presets:()=>presets}
 const automate=createAutomate({channels,projects:()=>projects,media,probe,ff})
 queue=createQueue(()=>false,p.join(dir,'q.json'),undefined,{run,plan:automate.plan,onRun:r=>rows.push(r)})
 const channel=spec=>channels.change({action:'create',...spec}).channels.at(-1).id
 return {dir,automate,queue,channels,channel,calls,rows,archive:()=>{archived=true}}
}
function source(){const id=randomUUID()+'.mp4';fs.writeFileSync(media(id),'video');return id}
async function idle(queue){
 for(let i=0;i<400;i++){
  await new Promise(ok=>setTimeout(ok,5))
  if(!queue.busy()&&!queue.status().items.some(x=>['queued','running'].includes(x.state)))return queue.status().items
 }
 throw Error('Hàng đợi không dừng')
}

test('one job per channel, each with its own ratio, limit and output label',async()=>{
 const t=setup(),a=t.channel({name:'Bếp',platform:'tiktok'}),b=t.channel({name:'Bếp ngắn',platform:'shorts'})
 const added=t.automate.add('x',{inputs:[{id:source(),name:'a.mp4'}],opt:{min:55,ratio:'16:9'},channels:[a,b,a]})
 assert.equal(added.items.length,2)
 const items=await idle(t.queue),batches=t.calls.filter(x=>x.mode==='batch')
 assert.deepEqual(items.map(x=>x.state),['done','done'])
 assert.deepEqual(batches.map(x=>x.opt.ratio),['9:16','9:16'])
 assert.deepEqual(batches.map(x=>x.clips.length),[2,1])
 assert.match(items[1].info,/Bỏ 1 cảnh dài hơn 60 giây/)
 assert.match(items[0].result.names[0],/Bep-TikTok-/)
 assert.deepEqual(t.rows.map(x=>[x.channel,x.platform]),[['Bếp','tiktok'],['Bếp ngắn','shorts']])
 assert.equal(t.rows[0].archive,'LumaCut-abc.zip')
})
test('content type selects the channel preset; manual settings win; unknown falls back',async()=>{
 const t=setup(),id=t.channel({name:'K',platform:'tiktok',defaultPreset:'base',presets:{tutorial:'guide'}})
 t.automate.add('x',{inputs:[{id:source(),name:'a'}],opt:{lang:'vi'},channels:[id]})
 let items=await idle(t.queue)
 assert.equal(items[0].about.type,'tutorial')
 assert.equal(items[0].about.min,55)
 assert.equal(t.calls.find(x=>x.mode==='viral').opt.seconds,40)
 t.automate.add('x',{inputs:[{id:source(),name:'b'}],opt:{seconds:15,manual:true},channels:[id]})
 items=await idle(t.queue)
 assert.equal(items[1].about.preset,null)
 assert.equal(t.calls.filter(x=>x.mode==='viral').at(-1).opt.seconds,15)
 const u=setup({speech:[{s:0,e:30,t:'xin chào các bạn'}]}),k=u.channel({name:'K',platform:'tiktok',defaultPreset:'base',presets:{tutorial:'guide'}})
 u.automate.add('x',{inputs:[{id:source(),name:'a'}],opt:{},channels:[k]})
 items=await idle(u.queue)
 assert.equal(items[0].about.type,'general')
 assert.equal(items[0].about.preset,'Gốc')
})
test('a preset saved before caption styles existed keeps its own look',async()=>{
 const t=setup(),id=t.channel({name:'K',platform:'tiktok',defaultPreset:'base'}),used=async opt=>{
  t.automate.add('x',{inputs:[{id:source(),name:'a'}],opt,channels:[id]})
  await idle(t.queue)
  return t.calls.filter(x=>x.mode==='viral').at(-1).opt.captionStyle
 }
 assert.equal(await used({captionStyle:'news'}),undefined)
 assert.equal(await used({captionStyle:'news',manual:true}),'news')
})
test('podcast needs face tracks and re-analyses only when the preset changes',async()=>{
 const talk=Array.from({length:12},(_,i)=>({s:i*5,e:i*5+4.5,t:'tôi nghĩ chuyện này rất hay và đáng nói'}))
 const t=setup({tracks:split,speech:talk}),id=t.channel({name:'K',platform:'tiktok',defaultPreset:'base',presets:{podcast:'talk'}})
 t.automate.add('x',{inputs:[{id:source(),name:'a'}],opt:{},channels:[id]})
 let items=await idle(t.queue)
 assert.equal(items[0].about.type,'podcast')
 assert.deepEqual(t.calls.filter(x=>x.mode==='viral').map(x=>x.opt.seconds),[20,25])
 const u=setup({speech:talk}),k=u.channel({name:'K',platform:'tiktok',defaultPreset:'base',presets:{podcast:'talk'}})
 u.automate.add('x',{inputs:[{id:source(),name:'a'}],opt:{},channels:[k]})
 await idle(u.queue)
 assert.equal(u.calls.filter(x=>x.mode==='viral').length,1)
})
test('a removed channel fails only its own job',async()=>{
 const t=setup(),a=t.channel({name:'A',platform:'tiktok'}),b=t.channel({name:'B',platform:'reels'})
 t.queue.change({action:'pause'})
 t.automate.add('x',{inputs:[{id:source(),name:'a'}],opt:{},channels:[a,b]})
 t.channels.change({action:'remove',id:a})
 t.queue.change({action:'resume'})
 const items=await idle(t.queue)
 assert.deepEqual(items.map(x=>x.state),['error','done'])
 assert.match(items[0].info,/Không tìm thấy kênh/)
 assert.throws(()=>t.automate.add('x',{inputs:[{id:source(),name:'a'}],opt:{},channels:[a]}),/kênh/)
})
test('ingest is repeatable, keeps the source and leaves nothing behind on failure',async()=>{
 const t=setup(),file=p.join(t.dir,'Phim.MP4');fs.writeFileSync(file,'noi dung '+randomUUID())
 const key=createHash('sha256').update(fs.readFileSync(file)).digest('hex'),row={file,name:'Phim.MP4',pid:'x',options:{opt:{},channels:[]},key}
 await t.automate.ingest(row);await t.automate.ingest(row)
 const items=await idle(t.queue)
 assert.equal(items.length,1)
 assert.match(items[0].source,/^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}\.mp4$/)
 assert.deepEqual(fs.readFileSync(media(items[0].source)),fs.readFileSync(file))
 assert.equal(t.automate.busy(),false)
 const before=fs.readdirSync(p.dirname(media(items[0].source))).length
 t.archive()
 await assert.rejects(t.automate.ingest({...row,key:'f'.repeat(64)}),/lưu trữ/)
 assert.equal(fs.readdirSync(p.dirname(media(items[0].source))).length,before)
 const mov=setup({codec:'prores'}),clip=p.join(mov.dir,'a.mov');fs.writeFileSync(clip,'mov')
 await mov.automate.ingest({...row,file:clip,name:'a.mov',key:'a'.repeat(64)})
 assert.match((await idle(mov.queue))[0].source,/\.mp4$/)
})
test('classification listens in the language the channel uses',async()=>{
 const t=setup(),id=t.channel({name:'K',platform:'tiktok',defaultPreset:'base',presets:{tutorial:'guide'},overrides:{lang:'en'}})
 t.automate.add('x',{inputs:[{id:source(),name:'a'}],opt:{lang:'vi'},channels:[id]})
 await idle(t.queue)
 assert.equal(t.calls.find(x=>x.mode==='speech').opt.lang,'en')
})
test('ingest skips removed channels, fails when none are left, and rejects a source that changed',async()=>{
 const t=setup(),a=t.channel({name:'A',platform:'tiktok'}),b=t.channel({name:'B',platform:'reels'}),file=p.join(t.dir,'a.mp4')
 fs.writeFileSync(file,'x')
 const row={file,name:'a.mp4',pid:'x',options:{opt:{},channels:[a,b]},key:'b'.repeat(64)}
 t.channels.change({action:'remove',id:a})
 await t.automate.ingest(row)
 assert.deepEqual((await idle(t.queue)).map(x=>x.about.channel),['B'])
 t.channels.change({action:'remove',id:b})
 await assert.rejects(t.automate.ingest({...row,key:'c'.repeat(64)}),/đã bị xóa/)
 const mov=p.join(t.dir,'b.mkv');fs.writeFileSync(mov,'part')
 const projects={open(){},queue:()=>t.queue,presets:()=>[]}
 const grows=createAutomate({channels:t.channels,projects:()=>projects,media,probe:async()=>({len:9,video:true,codec:'hevc'}),ff:async args=>{fs.writeFileSync(args.at(-1),'out');fs.appendFileSync(mov,' more')}})
 await assert.rejects(grows.ingest({file:mov,name:'b.mkv',pid:'x',options:{opt:{},channels:[]},key:'d'.repeat(64)}),/thay đổi/)
 assert.equal(fs.readdirSync(p.dirname(media(source()))).some(x=>x.startsWith('dddddddd')),false)
})
test('preset ids are unique across duplicated projects, including old copies',()=>{
 const base=fs.mkdtempSync(p.join(home,'projects-')),dir=p.join(base,'Projects'),old=randomUUID()
 fs.mkdirSync(dir)
 const presets=[{id:'same',name:'P',options:{}}]
 for(const id of ['default',old]){
  fs.writeFileSync(p.join(dir,id+'.json'),JSON.stringify({updated:1,archived:false,data:{name:id,assets:[],clips:[]}}))
  fs.writeFileSync(p.join(dir,id+'.queue.json'),JSON.stringify({paused:true,items:[],presets}))
 }
 const open=()=>require('../src/server/projects.cjs')({home:base,media,probe:null,active:()=>null})
 const projects=open()
 return projects.change({action:'duplicate',id:'default',name:'C'}).then(()=>{
  const ids=projects.presets().map(x=>x.id)
  assert.equal(new Set(ids).size,3)
  assert.equal(projects.queue('default').presets()[0].id,'same')
  assert.deepEqual(open().presets().map(x=>x.id).sort(),ids.sort())
 })
})
test('a tool failure on a locked source carries a code; repeated content is reported as duplicate',{skip:process.platform==='win32'||process.getuid?.()===0},async()=>{
 const t=setup(),file=p.join(t.dir,'a.mp4');fs.writeFileSync(file,'x')
 const row={file,name:'a.mp4',pid:'x',options:{opt:{},channels:[]},key:'e'.repeat(64)}
 const broken=createAutomate({channels:t.channels,projects:()=>({open(){}}),media,probe:async()=>{throw Error('Permission denied')},ff:null})
 fs.chmodSync(file,0)
 await assert.rejects(broken.ingest(row),{code:'EACCES'})
 fs.chmodSync(file,0o600)
 await assert.rejects(broken.ingest(row),e=>e.code===undefined&&/Permission denied/.test(e.message))
 assert.deepEqual(await t.automate.ingest(row),{duplicate:false})
 assert.deepEqual(await t.automate.ingest(row),{duplicate:true})
})
test('a locked channel list is retried by imports instead of looking like deleted channels',async()=>{
 const t=setup(),id=t.channel({name:'A',platform:'tiktok'}),store=p.join(t.dir,'Channels.json'),read=fs.readFileSync,file=p.join(t.dir,'a.mp4')
 fs.writeFileSync(file,'x')
 const row={file,name:'a.mp4',pid:'x',options:{opt:{},channels:[id]},key:'a1'.repeat(32)}
 fs.readFileSync=(name,...args)=>{if(name===store)throw Object.assign(Error('busy'),{code:'EBUSY'});return read(name,...args)}
 let channels
 try{
  channels=createChannels({home:t.dir})
  const locked=createAutomate({channels,projects:()=>({open(){}}),media,probe:null,ff:null})
  await assert.rejects(locked.ingest(row),{code:'EBUSY'})
 }finally{fs.readFileSync=read}
 assert.equal(channels.get(id).name,'A')
})
test('a channel job that is only partly new is not reported as duplicate; a hung probe can be cancelled',async()=>{
 const t=setup(),a=t.channel({name:'A',platform:'tiktok'}),b=t.channel({name:'B',platform:'reels'}),file=p.join(t.dir,'a.mp4')
 fs.writeFileSync(file,'x')
 const row=channels=>({file,name:'a.mp4',pid:'x',options:{opt:{},channels},key:'b2'.repeat(32)})
 assert.deepEqual(await t.automate.ingest(row([a])),{duplicate:false})
 assert.deepEqual(await t.automate.ingest(row([a,b])),{duplicate:false})
 assert.deepEqual(await t.automate.ingest(row([a,b])),{duplicate:true})
 assert.equal((await idle(t.queue)).length,2)
 const job={},hung=createAutomate({channels:t.channels,projects:()=>({open(){}}),media,ff:null,probe:(name,j)=>new Promise((ok,no)=>{j.child={kill:()=>no(Error('Đã hủy'))}})})
 const pending=hung.ingest({...row([]),job})
 job.cancel=true;job.child.kill()
 await assert.rejects(pending,/Đã hủy/)
 assert.equal(hung.busy(),false)
})
test('a relink that cannot be saved leaves the queue as it was, and new preset ids never block startup',async()=>{
 const base=fs.mkdtempSync(p.join(home,'relink-')),dir=p.join(base,'Projects'),old=randomUUID()+'.mp4',fresh=source(),copy=randomUUID()
 fs.mkdirSync(dir)
 const presets=[{id:'same',name:'P',options:{}}],ids=x=>x.presets().map(y=>y.id)
 for(const id of ['default',copy]){
  fs.writeFileSync(p.join(dir,id+'.json'),JSON.stringify({updated:1,archived:false,data:{_revision:1,name:id,assets:[{id:old,video:true,len:1}],clips:[]}}))
  fs.writeFileSync(p.join(dir,id+'.queue.json'),JSON.stringify({paused:true,items:[{id:'j',name:'a',source:old,state:'queued',opt:{}}],presets}))
 }
 const rename=fs.renameSync,open=()=>require('../src/server/projects.cjs')({home:base,media,probe:async()=>({len:1,video:true}),active:()=>null})
 let first
 const failing=(match,work)=>{
  fs.renameSync=(from,to)=>{if(match(to))throw Object.assign(Error('đầy'),{code:'ENOSPC'});return rename(from,to)}
  return Promise.resolve().then(work).finally(()=>{fs.renameSync=rename})
 }
 await failing(to=>to.endsWith('.queue.json'),()=>{
  const early=open()
  assert.equal(early.list().projects.length,2)
  first=ids(early)
  assert.equal(new Set(first).size,2)
 })
 const projects=open()
 // The ids given out while nothing could be stored are the ones used after a restart.
 assert.deepEqual(ids(projects),first)
 await failing(to=>to.endsWith('default.queue.json'),()=>assert.rejects(projects.change({action:'relink',id:'default',source:old,replacement:fresh}),/đầy/))
 assert.equal(projects.queue('default').status().items[0].source,old)
 await failing(to=>to.endsWith('default.json'),()=>assert.rejects(projects.change({action:'relink',id:'default',source:old,replacement:fresh}),/đầy/))
 assert.equal(projects.queue('default').status().items[0].source,old)
 await projects.change({action:'relink',id:'default',source:old,replacement:fresh})
 assert.deepEqual(['default',copy].map(id=>projects.queue(id).status().items[0].source),[fresh,old])
})
test('resume keeps the options chosen before a restart even if the channel changed',async()=>{
 const t=setup(),id=t.channel({name:'A',platform:'tiktok',overrides:{seconds:33}}),file=p.join(t.dir,'r.json'),src=source()
 let first=true
 const seen=[]
 const run=async req=>{
  if(req.mode==='viral')return {warnings:[],items:[{id:src,start:0,end:20,score:80,title:'A',lines:[]}]}
  seen.push(req.opt.seconds)
  if(first){first=false;throw Error('mất điện')}
  return {names:['Clip-01.mp4']}
 }
 const q=createQueue(()=>false,file,undefined,{run,plan:t.automate.plan})
 q.change({action:'add',inputs:[{id:src,name:'a'}],opt:{channelId:id}})
 const [item]=await idle(q)
 assert.equal(item.state,'error')
 t.channels.change({action:'update',id,overrides:{seconds:12}})
 q.change({action:'retry',id:item.id})
 assert.equal((await idle(q))[0].state,'done')
 assert.deepEqual(seen,[33,33])
})
test('server routes for channels, folders and history',async t=>{
 const base=fs.mkdtempSync(p.join(home,'server-')),input=fs.mkdtempSync(p.join(home,'input-'))
 const child=spawn(process.execPath,[p.join(__dirname,'../src/server/server.cjs'),'--test'],{env:{...process.env,LUMACUT_TEST_HOME:base},windowsHide:true,stdio:['ignore','pipe','inherit']})
 t.after(async()=>{if(child.exitCode===null){const closed=once(child,'close');child.kill();await closed}})
 const url=String((await once(child.stdout,'data'))[0]).trim()
 async function api(path,data,origin=url.slice(0,-1)){
  const res=await fetch(url+path,data===undefined?{}:{method:'POST',headers:{origin},body:JSON.stringify(data)})
  if(!res.ok)throw Error(res.status+' '+await res.text())
  return res.json()
 }
 let db=await api('channels',{action:'create',name:'Kênh',platform:'reels'})
 const [channel]=db.channels
 await assert.rejects(api('channels',{action:'create',name:'X',platform:'reels'},'http://evil.test'),/403/)
 const http=require('node:http'),port=new URL(url).port
 const status=(method,headers)=>new Promise((ok,no)=>http.request({host:'127.0.0.1',port,method,path:'/'+(method==='GET'?'automation':'channels'),headers},res=>{res.resume();ok(res.statusCode)}).on('error',no).end(method==='GET'?undefined:'{}'))
 assert.equal(await status('GET',{}),200)
 assert.equal(await status('GET',{host:'evil.test'}),403)
 assert.equal(await status('GET',{'sec-fetch-site':'cross-site'}),403)
 assert.equal(await status('POST',{}),404)
 for(const name of ['automation.js','automation.css'])assert.equal((await fetch(url+name)).status,200)
 await assert.rejects(api('watch',{action:'add',path:p.join(base,'Renders'),opt:{},channels:[]}),/dữ liệu của ứng dụng/)
 await assert.rejects(api('watch',{action:'add',path:input,opt:{},channels:['khong-co']}),/kênh/)
 db=await api('watch',{action:'add',path:input,opt:{preset:'P'},channels:[channel.id]})
 assert.deepEqual(db.watch.folders[0].channels,[channel.id])
 assert.equal('options' in db.watch.folders[0],false)
 db=await api('watch',{action:'disable',id:db.watch.folders[0].id})
 assert.equal(db.watch.folders[0].enabled,false)
 const video=randomUUID()+'.mp4';fs.writeFileSync(p.join(base,'Media',video),'x')
 await api('queue',{action:'pause'})
 const queued=await api('queue',{action:'add',inputs:[{id:video,name:'a'}],opt:{},channels:[channel.id]})
 assert.equal(queued.items[0].channel,'Kênh')
 assert.equal('channelId' in queued.items[0],false)
 // A job that fails during analysis still counts for its channel.
 await api('queue',{action:'resume'})
 for(let i=0;i<300&&(await api('queue')).items[0].state!=='error';i++)await new Promise(ok=>setTimeout(ok,10))
 const groups=(await api('history')).summary.byChannel
 assert.deepEqual(groups.map(x=>[x.channel,x.states.error]),[['Kênh',1]])
 await api('history',{before:Date.now()+1000})
 await api('channels',{action:'remove',id:channel.id})
 assert.equal((await api('queue')).items[0].channel,'Kênh đã xóa')
 assert.match((await api('automation')).watch.folders[0].error,/đã bị xóa/)
 const past=await api('history?all=1')
 assert.equal(past.summary.errorRate,null)
 assert.deepEqual(past.list.items,[])
 await assert.rejects(api('history',{}),/400/)
 // A manual export that fails must still be recorded.
 await api('run',{mode:'batch',clips:[],opt:{}})
 for(let i=0;i<100&&(await api('status')).busy;i++)await new Promise(ok=>setTimeout(ok,10))
 assert.deepEqual((await api('history')).summary.states,{done:0,skipped:0,cancelled:0,error:1})
 // An upload in progress refuses shutdown, and the app stays usable.
 const upload=http.request({host:'127.0.0.1',port,method:'POST',path:'/import/mp4',headers:{origin:url.slice(0,-1)}}),answered=once(upload,'response')
 upload.write('part')
 while(!fs.readdirSync(p.join(base,'Media')).some(x=>x!==video))await new Promise(ok=>setTimeout(ok,5))
 await assert.rejects(api('shutdown',{}),/Đang nhập video/)
 upload.end();(await answered)[0].resume()
 assert.equal((await api('queue')).items.length,1)
 // A page that goes away during an upload leaves neither a file nor a blocked shutdown behind.
 const files=fs.readdirSync(p.join(base,'Media')).length,lost=http.request({host:'127.0.0.1',port,method:'POST',path:'/import/mp4',headers:{origin:url.slice(0,-1)}})
 lost.on('error',()=>{});lost.write('part')
 for(let i=0;fs.readdirSync(p.join(base,'Media')).length===files;i++){assert.ok(i<1000);await new Promise(ok=>setTimeout(ok,5))}
 lost.destroy()
 for(let i=0;fs.readdirSync(p.join(base,'Media')).length>files;i++){assert.ok(i<1000);await new Promise(ok=>setTimeout(ok,5))}
 const closed=once(child,'close')
 await api('shutdown',{})
 await assert.rejects(api('queue',{action:'add',inputs:[{id:video,name:'late'}],opt:{min:1}}))
 await closed
 assert.equal(JSON.parse(fs.readFileSync(p.join(base,'Projects','default.queue.json'))).items.length,1)
})

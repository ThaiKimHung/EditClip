'use strict'
const fs=require('node:fs'),p=require('node:path'),os=require('node:os'),childProcess=require('node:child_process')
const {EventEmitter}=require('node:events'),{PassThrough}=require('node:stream'),{randomUUID}=require('node:crypto')
const test=require('node:test'),assert=require('node:assert/strict')

const home=fs.mkdtempSync(p.join(os.tmpdir(),'lumacut-queue-'))
process.env.LUMACUT_TEST_HOME=home
process.env.SystemRoot??=home
const renders=p.join(home,'Renders')

// Stubs go in before the engine and queue copy these functions.
const spawned=[],priorities=[]
let behave=()=>0,pid=1000
childProcess.spawn=(command,args,options)=>{
 const tool=p.basename(command).replace(/\.exe$/,''),child=new EventEmitter()
 const call={tool,args,cwd:options.cwd,pid:++pid}
 spawned.push(call)
 Object.assign(child,{pid:call.pid,stdout:new PassThrough(),stderr:new PassThrough(),kill:()=>setImmediate(()=>child.emit('close',null))})
 // Decided at spawn time, so changing behave later cannot revive a hung process.
 const code=behave(call)
 setImmediate(()=>{
  if(code==='hang')return
  if(!code&&tool==='ffmpeg')fs.writeFileSync(p.join(call.cwd,args.at(-1)),'video')
  if(!code&&tool==='tar')fs.writeFileSync(p.join(call.cwd,args[2]),'zip')
  child.stdout.on('end',()=>child.emit('close',code))
  child.stdout.resume()
  child.stdout.end(tool==='ffprobe'?JSON.stringify({streams:[{codec_type:'video',width:1280,height:720},{codec_type:'audio'}],format:{duration:'60'}}):'')
 })
 return child
}
const realPriority=os.setPriority
os.setPriority=(...args)=>priorities.push(args)
const engine=require('../src/server/engine.cjs'),realTask=engine.task
let shared=()=>{throw Error('no fake run')}
engine.task=(req,j)=>shared(req,j)
const createQueue=require('../src/server/queue.cjs'),createProjects=require('../src/server/projects.cjs')

test.after(()=>{
 os.setPriority=realPriority
 fs.rmSync(home,{recursive:true,force:true})
})
test.beforeEach(()=>{spawned.length=0;priorities.length=0;behave=()=>0})

const opt=(extra={})=>({ratio:'16:9',min:55,...extra})
function source(body='source'){
 const id=randomUUID()+'.mp4'
 fs.writeFileSync(engine.media(id),body)
 return id
}
const clip=(id,i=0,score=80)=>({id,start:i*10,end:i*10+5,score,title:'Cảnh '+(i+1),lines:[]})
const analysis=(req,count=2)=>({items:Array.from({length:count},(_,i)=>clip(req.clips[0].id,i)),warnings:[]})
const viralCalls=calls=>calls.filter(x=>x.mode==='viral').length

// Behaves like engine batch mode: finished clips are reused, names are reserved before rendering.
function fake({count=2,viral,batch}={}){
 const calls=[],rendered=[]
 async function run(req,j){
  calls.push(req)
  if(req.mode==='viral')return viral?viral(req,j):analysis(req,count)
  const names=[]
  for(const [i,c] of req.clips.entries()){
   const done=req.resume.rows[i]
   if(done&&fs.existsSync(p.join(renders,done.name))){names.push(done.name);continue}
   const name='Clip-0'+(i+1)+'-80pt-'+randomUUID().slice(0,6)+'.mp4'
   req.resume.reserve(i,{name,edits:{length:5},clean:[]})
   if(batch)await batch({i,name,req,j,c})
   if(j.cancel)throw Error('Đã hủy')
   fs.writeFileSync(p.join(renders,name),'clip')
   rendered.push(name);names.push(name)
  }
  return {names,gpu:j.gpu}
 }
 return {run,calls,rendered}
}
// Real engine batch path; only the AI analysis is faked.
const realBatch=(calls=[],count=2)=>async(req,j)=>{calls.push(req);return req.mode==='viral'?analysis(req,count):realTask(req,j)}
const queueFile=()=>p.join(home,randomUUID()+'.queue.json')
function store(file,extra={}){
 fs.writeFileSync(file,JSON.stringify({paused:true,items:[],presets:[],...extra}))
 return file
}
const open=(deps,file=store(queueFile()),busy=()=>false)=>Object.assign(createQueue(busy,file,undefined,deps),{file})
const read=q=>JSON.parse(fs.readFileSync(q.file,'utf8'))
const item=(q,id)=>q.status().items.find(x=>x.id===id)
const checkpoint=(q,id)=>q.file.replace(/\.json$/,'')+'.job-'+id+'.ckpt.json'
const saved=(q,id)=>JSON.parse(fs.readFileSync(checkpoint(q,id),'utf8'))
function add(q,options=opt(),id=source(),extra={}){
 const before=new Set(q.status().items.map(x=>x.id))
 q.change({action:'add',inputs:[{id,name:'video.mp4',...extra}],opt:options})
 return q.status().items.find(x=>!before.has(x.id))?.id
}
async function until(done,label='condition'){
 for(let i=0;i<600;i++){
  if(done())return
  await new Promise(ok=>setTimeout(ok,5))
 }
 assert.fail('Timed out waiting for '+(typeof label==='function'?label():label))
}
const finished=(q,id,state='done')=>until(()=>item(q,id)?.state===state&&!q.busy(),()=>state+' (now '+item(q,id)?.state+': '+item(q,id)?.info+')')
const idle=()=>new Promise(ok=>setTimeout(ok,30))

test('old queue files load and status stays compatible without exposing options',async()=>{
 const id=source(),file=queueFile()
 fs.writeFileSync(file,JSON.stringify({paused:false,presets:[{name:'Demo'}],items:[{id:'legacy',name:'a',source:id,state:'running',opt:{min:60,secret:'x'}}]}))
 const q=open({run:fake().run},file)
 await idle()
 const status=q.status()
 assert.equal(status.paused,true)
 assert.equal(status.items[0].state,'queued')
 assert.equal(status.items[0].preset,'Tùy chỉnh')
 assert.equal(status.items[0].min,60)
 assert.equal(status.items[0].progress,'')
 assert.deepEqual([status.items[0].priority,status.items[0].notBefore,status.items[0].attempt],['normal',null,0])
 assert.deepEqual([status.schedule,status.limits,status.waiting],[null,{gpu:true,background:false,minFreeGB:0},null])
 assert.deepEqual(status.presets,[{name:'Demo'}])
 assert.ok(!('opt' in status.items[0]))
 assert.ok(!JSON.stringify(status).includes('secret'))
 q.change({action:'resume'})
 await finished(q,'legacy')
 assert.equal(item(q,'legacy').attempt,1)
})

test('an interrupted job resumes after analysis without analysing again',async()=>{
 const first=fake({batch:()=>new Promise(()=>{})}),a=open({run:first.run}),id=add(a,opt({seconds:999}))
 a.change({action:'resume'})
 await until(()=>first.calls.length===2,'batch call')
 assert.equal(saved(a,id).items.length,2)
 assert.ok(!/^[a-f0-9-]{36}\.json$/.test(p.basename(checkpoint(a,id))))
 const second=fake(),b=open({run:second.run},a.file)
 await idle()
 assert.equal(b.status().paused,true)
 assert.equal(item(b,id).state,'queued')
 assert.equal(second.calls.length,0)
 b.change({action:'resume'})
 await finished(b,id)
 assert.equal(viralCalls(second.calls),0)
 assert.equal(second.rendered.length,2)
 assert.equal(item(b,id).attempt,2)
 assert.ok(!fs.existsSync(checkpoint(b,id)))
})

test('the analysis may clamp its options without invalidating the checkpoint',async()=>{
 let fail=true
 const f=fake({viral:req=>{req.opt.seconds=180;req.opt.count=5;return analysis(req)},batch:()=>{if(fail)throw Error('hỏng')}})
 const q=open({run:f.run}),id=add(q,opt({seconds:999}))
 q.change({action:'resume'})
 await finished(q,id,'error')
 fail=false
 q.change({action:'retry',id})
 await finished(q,id)
 assert.equal(viralCalls(f.calls),1)
})

test('real engine: a restart keeps finished clips and their index data',async()=>{
 const calls=[],a=open({run:realBatch(calls)}),id=add(a)
 behave=call=>call.tool==='ffmpeg'&&call.args.at(-1)==='c0.mp4'&&spawned.filter(x=>x.args.at(-1)==='c0.mp4').length===2?'hang':0
 a.change({action:'resume'})
 await until(()=>spawned.filter(x=>x.args.at(-1)==='c0.mp4').length===2,'second clip')
 const rows=saved(a,id).outputs
 assert.equal(rows.length,2)
 assert.ok(fs.existsSync(p.join(renders,rows[0].name)))
 assert.ok(!fs.existsSync(p.join(renders,rows[1].name)),'name is reserved before the render finishes')
 spawned.length=0;behave=()=>0
 const b=open({run:realBatch(calls)},a.file)
 b.change({action:'resume'})
 await finished(b,id)
 assert.equal(viralCalls(calls),1)
 assert.equal(spawned.filter(x=>x.args.at(-1)==='c0.mp4').length,1)
 const names=item(b,id).result.names
 assert.equal(names[0],rows[0].name)
 assert.match(names[0],/^Clip-01-80pt-\d{14}-[0-9a-f]{6}\.mp4$/)
 assert.match(names[1],/^Clip-02-80pt-\d{14}-[0-9a-f]{6}\.mp4$/)
 const tar=spawned.find(x=>x.tool==='tar'),index=JSON.parse(fs.readFileSync(p.join(renders,tar.args[3])))
 assert.deepEqual(index.map(x=>x.file),names)
 assert.ok(index.every(x=>x.edits.length>0&&Array.isArray(x.transcript)))
})

test('real engine: a clip renamed into Renders before a crash is never rendered again',async()=>{
 const calls=[],a=open({run:realBatch(calls)}),id=add(a)
 behave=call=>call.tool==='tar'?'hang':0
 a.change({action:'resume'})
 await until(()=>spawned.some(x=>x.tool==='tar'),'zip step')
 const names=saved(a,id).outputs.map(x=>x.name)
 spawned.length=0;behave=()=>0
 const b=open({run:realBatch(calls)},a.file)
 b.change({action:'resume'})
 await finished(b,id)
 assert.deepEqual(item(b,id).result.names,names)
 assert.ok(!spawned.some(x=>x.tool==='ffmpeg'))
 assert.ok(names.every(x=>fs.existsSync(p.join(renders,x))))
})

test('a changed source or changed options discard the checkpoint',async()=>{
 for(const mutate of [
  (q,id,src)=>fs.writeFileSync(engine.media(src),'a longer source file'),
  (q,id,src)=>fs.utimesSync(engine.media(src),new Date(1000),new Date(1000)),
  (q,id)=>{const db=read(q);db.items[0].opt.ratio='9:16';fs.writeFileSync(q.file,JSON.stringify(db))}
 ]){
  let fail=true
  const f=fake({batch:({i})=>{if(fail&&i)throw Error('hỏng')}}),a=open({run:f.run}),src=source(),id=add(a,opt(),src)
  a.change({action:'resume'})
  await finished(a,id,'error')
  const kept=f.rendered[0]
  mutate(a,id,src)
  fail=false
  const b=open({run:f.run},a.file)
  b.change({action:'retry',id})
  await finished(b,id)
  assert.equal(viralCalls(f.calls),2)
  assert.ok(!item(b,id).result.names.includes(kept))
  assert.ok(fs.existsSync(p.join(renders,kept)),'earlier outputs stay')
 }
})

test('option key order does not change the fingerprint',async()=>{
 let fail=true
 const f=fake({batch:()=>{if(fail)throw Error('hỏng')}}),a=open({run:f.run}),id=add(a,{ratio:'16:9',min:55,z:{b:1,a:2}})
 a.change({action:'resume'})
 await finished(a,id,'error')
 const db=read(a);db.items[0].opt={z:{a:2,b:1},min:55,ratio:'16:9'};fs.writeFileSync(a.file,JSON.stringify(db))
 fail=false
 const b=open({run:f.run},a.file)
 b.change({action:'retry',id})
 await finished(b,id)
 assert.equal(viralCalls(f.calls),1)
})

test('a corrupt checkpoint is discarded, not fatal',async()=>{
 for(const damage of [
  ()=>'{not json',
  ()=>'null',
  d=>JSON.stringify({...d,items:'x'}),
  d=>JSON.stringify({...d,outputs:[{name:'../../outside.mp4'}]}),
  d=>JSON.stringify({...d,items:[{...d.items[0],id:'other'}]})
 ]){
  let fail=true
  const f=fake({batch:()=>{if(fail)throw Error('hỏng')}}),q=open({run:f.run}),id=add(q)
  q.change({action:'resume'})
  await finished(q,id,'error')
  fs.writeFileSync(checkpoint(q,id),damage(saved(q,id)))
  fail=false
  q.change({action:'retry',id})
  await finished(q,id)
  assert.equal(viralCalls(f.calls),2)
 }
})

test('cancel between analysis and the first render, then retry',async()=>{
 let q,id,cancel=true
 const f=fake({viral:req=>{if(cancel)q.change({action:'cancel',id});return analysis(req)}})
 q=open({run:f.run});id=add(q)
 q.change({action:'resume'})
 await finished(q,id,'cancelled')
 assert.equal(f.calls.length,1)
 assert.ok(fs.existsSync(checkpoint(q,id)))
 cancel=false
 q.change({action:'retry',id})
 await finished(q,id)
 assert.equal(viralCalls(f.calls),1)
})

test('cancel during rendering keeps finished clips for retry; remove is ignored while running',async()=>{
 let q,id,cancel=true
 const f=fake({batch:({i})=>{if(cancel&&i){q.change({action:'remove',id});q.change({action:'clear'});q.change({action:'cancel',id})}}})
 q=open({run:f.run});id=add(q)
 q.change({action:'resume'})
 await finished(q,id,'cancelled')
 const kept=f.rendered[0]
 cancel=false
 q.change({action:'retry',id})
 await finished(q,id)
 assert.equal(viralCalls(f.calls),1)
 assert.equal(f.rendered.length,2)
 assert.equal(item(q,id).result.names[0],kept)
})

test('cancel racing a finishing job ends cancelled and retry renders nothing again',async()=>{
 let q,id
 const f=fake()
 let late=true
 q=open({run:async(req,j)=>{
  const result=await f.run(req,j)
  if(late&&req.mode==='batch')q.change({action:'cancel',id})
  return result
 }})
 id=add(q)
 q.change({action:'resume'})
 await finished(q,id,'cancelled')
 assert.equal(item(q,id).result,undefined)
 late=false
 q.change({action:'retry',id})
 await finished(q,id)
 assert.equal(f.rendered.length,2)
})

test('real engine: cancel during an encode stops the batch',async()=>{
 const calls=[],q=open({run:realBatch(calls)}),id=add(q)
 behave=call=>call.args.at(-1)==='c0.mp4'?'hang':0
 q.change({action:'resume'})
 await until(()=>spawned.some(x=>x.args.at(-1)==='c0.mp4'),'encode')
 q.change({action:'cancel',id})
 await finished(q,id,'cancelled')
 assert.equal(spawned.filter(x=>x.args.at(-1)==='c0.mp4').length,1)
})

test('checkpoints are removed with done, removed, cleared and relinked jobs',async()=>{
 const broken=fake({batch:()=>{throw Error('hỏng')}})
 for(const action of ['remove','clear','relink']){
  const q=open({run:broken.run}),src=source(),id=add(q,opt(),src)
  q.change({action:'resume'})
  await finished(q,id,'error')
  assert.ok(fs.existsSync(checkpoint(q,id)))
  if(action==='relink'){
   const relinked=q.relink(src,source())
   assert.ok(fs.existsSync(checkpoint(q,id)),'kept until the project is saved')
   relinked.done()
  }
  else if(action==='remove')q.change({action:'remove',id})
  else{
   q.change({action:'clear'})
   assert.ok(fs.existsSync(checkpoint(q,id)),'clear keeps failed jobs')
   q.change({action:'pause'});q.change({action:'retry',id});q.change({action:'cancel',id});q.change({action:'clear'})
  }
  assert.ok(!fs.existsSync(checkpoint(q,id)),action)
 }
 const skipped=fake({viral:req=>({items:[clip(req.clips[0].id,0,10)],warnings:['cảnh báo']})}),q=open({run:skipped.run}),id=add(q)
 q.change({action:'resume'})
 await finished(q,id,'skipped')
 assert.match(item(q,id).info,/cảnh báo/)
 assert.ok(!fs.existsSync(checkpoint(q,id)))
})

test('duplicates are skipped by source or key with the same options',async()=>{
 const f=fake(),q=open({run:f.run}),one=source(),two=source()
 const push=(inputs,options=opt())=>q.change({action:'add',inputs,opt:options})
 assert.equal(push([{id:one,name:'a'},{id:one,name:'a'}]).duplicates,1)
 assert.equal(push([{id:one,name:'a'}],opt({preset:'Tên khác'})).duplicates,1)
 assert.equal(push([{id:one,name:'a'}],opt({captionStyle:''})).duplicates,1,'no caption style is the same as before the choice existed')
 assert.equal(push([{id:one,name:'a'}],opt({ratio:'9:16'})).duplicates,0)
 assert.equal(push([{id:two,name:'b',key:'hash-b'}]).duplicates,0)
 assert.equal(push([{id:source(),name:'copy',key:'hash-b'}]).duplicates,1)
 assert.equal(q.status().items.length,3)
 assert.ok(!('duplicates' in q.status()))
 assert.ok(!('key' in q.status().items[2]))
 q.change({action:'resume'})
 await until(()=>q.status().items.every(x=>x.state==='done'),'all done')
 assert.equal(push([{id:source(),name:'again',key:'hash-b'}]).duplicates,1)
 assert.equal(push([{id:one,name:'a'}]).duplicates,0,'without a key a done source may be added again')
 await until(()=>q.status().items.every(x=>x.state==='done')&&!q.busy(),'all done')
 const done=q.status().items.find(x=>x.name==='b'),count=viralCalls(f.calls)
 q.change({action:'retry',id:done.id})
 await finished(q,done.id)
 assert.equal(viralCalls(f.calls),count+1,'a manual re-run really runs again')
})

test('invalid input is rejected without changing state',()=>{
 const q=open({run:fake().run}),id=add(q),src=source(),before=fs.readFileSync(q.file,'utf8')
 for(const request of [
  {action:'add',inputs:[{id:src,name:'a'}]},
  {action:'add',inputs:[{id:src,name:'a'},{id:src,name:'a',key:5}],opt:opt({x:1})},
  {action:'add',inputs:[{id:src,name:'a'},null],opt:opt()},
  {action:'priority',id,priority:'urgent'},
  {action:'priority',id,priority:'toString'},
  {action:'priority',id:'nope',priority:'high'},
  {action:'schedule'},
  {action:'schedule',id},
  {action:'schedule',notBefore:5},
  {action:'schedule',id:'nope',window:null},
  {action:'schedule',id,notBefore:'5'},
  {action:'schedule',id,notBefore:-1},
  {action:'schedule',window:{from:60,to:60}},
  {action:'schedule',window:{from:0,to:1440}},
  {action:'schedule',window:{from:1.5,to:90}},
  {action:'schedule',id,notBefore:5,window:'x'},
  {action:'limits'},
  {action:'limits',gpu:'false'},
  {action:'limits',background:1},
  {action:'limits',gpu:false,minFreeGB:-1},
  {action:'limits',minFreeGB:'2'},
  {action:'limits',minFreeGB:null},
  {action:'nonsense',id}
 ])assert.throws(()=>q.change(request),undefined,JSON.stringify(request))
 assert.equal(fs.readFileSync(q.file,'utf8'),before)
 assert.equal(q.status().items.length,1)
 assert.equal(item(q,id).notBefore,null)
})

test('priority decides first, then list order, and first still means next',async()=>{
 const order=[],f=fake({viral:req=>{order.push(req.clips[0].id);return analysis(req,1)}}),q=open({run:f.run})
 const sources=Array.from({length:5},()=>source()),ids=sources.map(x=>add(q,opt(),x))
 q.change({action:'priority',id:ids[0],priority:'low'})
 q.change({action:'priority',id:ids[2],priority:'high'})
 q.change({action:'priority',id:ids[3],priority:'high'})
 q.change({action:'schedule',id:ids[4],notBefore:Date.now()+3600000})
 q.change({action:'first',id:ids[4]})
 assert.equal(item(q,ids[4]).notBefore,null)
 q.change({action:'resume'})
 await until(()=>order.length===5&&!q.busy(),'five runs')
 assert.deepEqual(order,[4,2,3,1,0].map(i=>sources[i]))
})

test('projects share one runner and pick the best job across queues',async()=>{
 const root=fs.mkdtempSync(p.join(home,'projects-')),order=[],rows=[]
 let active=0,most=0,hold=true,manual=null
 const f=fake({viral:async req=>{
  most=Math.max(most,++active);order.push(req.clips[0].id)
  await until(()=>!hold,'release')
  active--
  return analysis(req,1)
 }})
 shared=f.run
 const projects=createProjects({home:root,media:engine.media,probe:engine.probe,active:()=>manual,onRun:row=>rows.push(row)})
 const {id:other}=await projects.change({action:'create',name:'Hai'})
 const a=projects.queue('default'),b=projects.queue(other)
 manual='default'
 const sources=Array.from({length:4},()=>source()),push=(q,i)=>q.change({action:'add',inputs:[{id:sources[i],name:'v'+i}],opt:opt()}).items.at(-1).id
 const ids=[push(a,0),push(a,1),push(b,2),push(b,3)]
 a.change({action:'priority',id:ids[0],priority:'low'})
 b.change({action:'priority',id:ids[3],priority:'high'})
 await idle()
 assert.equal(order.length,0,'a manual job blocks the queues')
 manual=null
 projects.pump()
 await until(()=>order.length===1,'first run')
 projects.pump();a.pump();b.pump()
 await idle()
 assert.equal(order.length,1)
 hold=false
 await until(()=>rows.length===4,'all runs')
 assert.equal(most,1)
 assert.deepEqual(order,[3,1,2,0].map(i=>sources[i]))
 assert.deepEqual(rows.map(x=>x.pid),[other,'default',other,'default'])
})

test('notBefore and an overnight window hold jobs until they are due',async()=>{
 let time=new Date(2026,0,10,12,0).getTime()
 const f=fake(),q=open({run:f.run,now:()=>time}),id=add(q)
 q.change({action:'schedule',window:{from:22*60,to:6*60}})
 q.change({action:'resume'})
 await idle()
 assert.equal(f.calls.length,0)
 assert.equal(q.status().waiting,'Ngoài khung giờ xử lý 22:00–06:00')
 assert.deepEqual(q.status().schedule,{from:1320,to:360})
 const due=new Date(2026,0,11,5,0).getTime()
 q.change({action:'schedule',id,notBefore:due})
 time=new Date(2026,0,10,23,0).getTime()
 await q.pump()
 assert.equal(f.calls.length,0)
 assert.equal(q.status().waiting,'Đang chờ đến giờ hẹn')
 time=new Date(2026,0,11,6,0).getTime()
 await q.pump()
 assert.equal(f.calls.length,0,'the end minute is outside the window')
 time=new Date(2026,0,11,5,59).getTime()
 q.pump()
 await finished(q,id)
 assert.equal(item(q,id).notBefore,due)
 q.change({action:'schedule',window:null})
 assert.equal(q.status().schedule,null)
})

test('a running job is not stopped when the window closes',async()=>{
 let time=new Date(2026,0,10,9,30).getTime(),release
 const f=fake({batch:({i})=>i?null:new Promise(ok=>{release=ok})}),q=open({run:f.run,now:()=>time}),id=add(q),next=add(q)
 q.change({action:'schedule',window:{from:540,to:600}})
 q.change({action:'resume'})
 await until(()=>release,'render')
 time=new Date(2026,0,10,11,0).getTime()
 release()
 await finished(q,id)
 await idle()
 assert.equal(item(q,next).state,'queued')
})

test('a waiting job starts by itself through the timer',async()=>{
 const f=fake(),q=open({run:f.run}),id=add(q)
 q.change({action:'schedule',id,notBefore:Date.now()+150})
 q.change({action:'resume'})
 assert.equal(item(q,id).state,'queued')
 await finished(q,id)
})

test('low disk space holds new jobs without failing them',async()=>{
 let space=1*2**30
 const f=fake(),q=open({run:f.run,free:()=>space}),id=add(q)
 q.change({action:'limits',minFreeGB:5})
 q.change({action:'resume'})
 await idle()
 assert.equal(f.calls.length,0)
 assert.equal(item(q,id).state,'queued')
 assert.equal(item(q,id).attempt,0)
 assert.match(q.status().waiting,/dưới 5 GB/)
 space=6*2**30
 assert.equal(q.status().waiting,null)
 q.pump()
 await finished(q,id)
})

test('gpu and background limits reach queued renders only',async()=>{
 const calls=[],q=open({run:realBatch(calls,1)}),id=add(q)
 q.change({action:'limits',gpu:false})
 q.change({action:'limits',background:true})
 assert.deepEqual(q.status().limits,{gpu:false,background:true,minFreeGB:0})
 q.change({action:'resume'})
 await finished(q,id)
 const encodes=spawned.filter(x=>x.args.includes('-c:v')&&x.args.at(-1)==='c0.mp4')
 assert.equal(encodes.length,1)
 assert.ok(encodes[0].args.includes('libx264')&&!encodes[0].args.includes('h264_nvenc'))
 assert.equal(item(q,id).result.gpu,false)
 const lowered=spawned.filter(x=>x.tool!=='ffprobe')
 assert.ok(lowered.some(x=>x.tool==='tar'))
 assert.deepEqual(priorities,lowered.map(x=>[x.pid,os.constants.priority.PRIORITY_BELOW_NORMAL]))
})

test('requests without the new fields behave as before',async()=>{
 const src=source(),clips=()=>[clip(src,0),clip(src,1)]
 const batch=await realTask({mode:'batch',clips:clips(),opt:opt()},{})
 assert.equal(batch.length,2)
 assert.ok(batch.every(x=>/^Luma-\d{14}-[0-9a-f]{6}\.mp4$/.test(x)))
 const viral=await realTask({mode:'batch',clips:clips(),opt:opt({viral:true})},{})
 assert.match(viral.names[0],/^Clip-01-80pt-/)
 assert.match(viral.names[1],/^Clip-02-80pt-/)
 assert.equal(viral.gpu,true)
 assert.equal((await realTask({mode:'merge',clips:clips(),opt:opt()},{})).length,1)
 assert.equal(await realTask({mode:'preview',clips:clips(),opt:opt()},{}),'Preview.mp4')
 assert.ok(spawned.some(x=>x.args.includes('h264_nvenc')))
 assert.equal(priorities.length,0)
 // A request body cannot carry the reserve function, so a forged list of finished clips is ignored.
 const forged=await realTask(JSON.parse(JSON.stringify({mode:'batch',clips:clips(),opt:opt(),resume:{rows:[{name:'../x'}],reserve:true}})),{})
 assert.ok(forged.every(x=>x.startsWith('Luma-')))
})

test('onRun reports each ended run and its failures never affect the queue',async()=>{
 const rows=[]
 let fail=true,calls=0
 const f=fake({batch:({i})=>{if(fail&&i)throw Error('hỏng')}})
 const plan=async({opt})=>({opt,about:{channel:'Kênh',platform:'tiktok',preset:'Mẫu'}})
 const q=open({run:f.run,plan,onRun:row=>{
  rows.push(row)
  if(++calls===1)throw Error('sync')
  return Promise.reject(Error('async'))
 }})
 const id=add(q,opt({channelId:'kenh'}))
 q.change({action:'resume'})
 await finished(q,id,'error')
 fail=false
 q.change({action:'retry',id})
 await finished(q,id)
 const next=add(q)
 await finished(q,next)
 assert.equal(rows.length,3)
 const [bad,good]=rows
 assert.deepEqual(Object.keys(good),['run','job','name','preset','channelId','channel','platform','state','created','started','ended','attempt','names','archive','gpu','cached','error'])
 assert.notEqual(bad.run,good.run)
 assert.deepEqual([bad.job,bad.state,bad.attempt,bad.cached,bad.error,bad.names],[id,'error',1,false,'hỏng',[]])
 assert.deepEqual([good.state,good.attempt,good.cached,good.error,good.gpu],['done',2,true,null,null])
 assert.deepEqual([good.preset,good.channel,good.platform],['Mẫu','Kênh','tiktok'])
 assert.equal(good.names.length,2)
})

test('nothing starts while another job is running or the service is busy',async()=>{
 let busy=true,release
 const f=fake({batch:()=>release?null:new Promise(ok=>{release=ok})}),q=open({run:f.run},store(queueFile()),()=>busy),id=add(q),next=add(q)
 q.change({action:'resume'})
 await idle()
 assert.equal(f.calls.length,0)
 busy=false
 q.pump();q.pump()
 await until(()=>release,'render')
 q.pump()
 q.change({action:'first',id:next})
 await idle()
 assert.equal(f.calls.length,2)
 assert.equal(item(q,next).state,'queued')
 release()
 await finished(q,id)
 await finished(q,next)
})

test('a checkpoint that cannot be written costs resume, not the job',async t=>{
 const rename=fs.renameSync
 t.after(()=>{fs.renameSync=rename})
 let failures=1
 fs.renameSync=(from,to)=>{
  if(to.endsWith('.ckpt.json')&&failures-->0)throw Object.assign(Error('locked'),{code:'EPERM'})
  return rename(from,to)
 }
 const f=fake(),q=open({run:f.run}),brief=add(q)
 q.change({action:'resume'})
 await finished(q,brief)
 assert.doesNotMatch(item(q,brief).info,/khôi phục/)
 failures=Infinity
 const id=add(q)
 await finished(q,id)
 assert.match(item(q,id).info,/Không lưu được điểm khôi phục/)
})

'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),p=require('node:path')
const history=require('../src/server/history.cjs')

function setup(t){
 const home=fs.mkdtempSync(p.join(os.tmpdir(),'luma-history-'))
 t.after(()=>fs.rmSync(home,{recursive:true,force:true}))
 fs.mkdirSync(p.join(home,'Renders'))
 const file=p.join(home,'History.jsonl')
 return {home,file,api:history({home}),render:(name,size)=>fs.writeFileSync(p.join(home,'Renders',name),'x'.repeat(size))}
}
const run=(runId,extra={})=>({runId,jobId:'job-'+runId,pid:'default',state:'done',created:1000,started:2000,ended:5000,...extra})
const ids=result=>result.items.map(x=>x.runId)
const lines=file=>fs.readFileSync(file,'utf8').split('\n').filter(Boolean)

test('rows persist across instances with only whitelisted fields',t=>{
 const {home,file,api,render}=setup(t)
 render('a.mp4',10);render('b.mp4',5);render('all.zip',7)
 const result=api.record(run('r1',{name:'C:\\Users\\Ai Do\\video.mp4',preset:'TikTok',channel:'Kênh A',platform:'tiktok',names:['a.mp4','b.mp4'],archive:'all.zip',gpu:true,cached:false,opt:{music:'secret'},transcript:'lời thoại',source:'/home/x/video.mp4',error:'bỏ qua khi done'}))
 assert.equal(result.ok,true)
 assert.equal(result.added,true)
 const expected={runId:'r1',jobId:'job-r1',pid:'default',name:'video.mp4',preset:'TikTok',channel:'Kênh A',platform:'tiktok',state:'done',created:1000,started:2000,ended:5000,waitMs:1000,runMs:3000,attempt:1,clips:2,bytes:22,gpu:true,cached:false,error:null}
 assert.deepEqual(result.row,expected)
 assert.deepEqual(JSON.parse(lines(file)[0]),expected)
 assert.deepEqual(history({home}).list().items,[expected])
 result.row.state='error'
 api.list().items[0].state='error'
 assert.equal(api.list().items[0].state,'done')
})

test('a run id is written once, also after restart, while a retry is a new row',t=>{
 const {home,file,api}=setup(t)
 api.record(run('r1',{jobId:'j',state:'error',error:'hỏng'}))
 assert.equal(api.record(run('r1',{jobId:'j'})).added,false)
 const again=history({home})
 const repeat=again.record(run('r1',{jobId:'j'}))
 assert.equal(repeat.added,false)
 assert.equal(repeat.row.state,'error')
 assert.equal(lines(file).length,1)
 assert.equal(again.record(run('r2',{jobId:'j',ended:6000})).row.attempt,2)
 assert.equal(history({home}).record(run('r3',{jobId:'j',ended:7000})).row.attempt,3)
 assert.equal(again.record(run('r4',{jobId:'j',pid:'other'})).row.attempt,1)
 assert.equal(again.record(run('r5',{jobId:'j',attempt:9})).row.attempt,9)
 assert.equal(lines(file).length,5)
})

test('corrupt and truncated lines are skipped and the next append starts a new line',t=>{
 const {home,file,api}=setup(t)
 api.record(run('r1'))
 fs.appendFileSync(file,'not json\n{"runId":"x"}\nnull\n\n{"runId":"r2","jobId":"j","pid":"def')
 const next=history({home})
 assert.equal(next.list().skipped,4)
 assert.equal(next.record(run('r3',{ended:6000})).ok,true)
 const reloaded=history({home}).list()
 assert.deepEqual(ids(reloaded),['r3','r1'])
 assert.equal(reloaded.skipped,4)
 assert.equal(history({home}).summary().skipped,4)
})

test('a line truncated inside a multibyte character does not break reading',t=>{
 const {home,file}=setup(t)
 const bytes=Buffer.from(JSON.stringify({runId:'r0',name:'ệ'}))
 fs.writeFileSync(file,bytes.subarray(0,bytes.indexOf(Buffer.from('ệ'))+1))
 const api=history({home})
 assert.equal(api.record(run('r1')).ok,true)
 assert.deepEqual(ids(history({home}).list()),['r1'])
 assert.equal(history({home}).list().skipped,1)
})

test('error rate excludes cancelled runs and is null without finished runs',t=>{
 const {api}=setup(t)
 assert.equal(api.summary().errorRate,null)
 assert.deepEqual(api.summary().bytes,{total:null,unknown:0})
 assert.deepEqual(api.summary().clips,{total:null,unknown:0})
 api.record(run('c1',{state:'cancelled'}))
 assert.equal(api.summary().errorRate,null)
 for(const [id,state] of [['d1','done'],['d2','done'],['s1','skipped'],['e1','error']])api.record(run(id,{state}))
 const out=api.summary()
 assert.equal(out.total,5)
 assert.deepEqual(out.states,{done:2,skipped:1,cancelled:1,error:1})
 assert.equal(out.errorRate,0.25)
})

test('timing keeps cached, uncached and unknown runs apart, grouped by preset and channel',t=>{
 const {api,render}=setup(t)
 render('a.mp4',10);render('b.mp4',20)
 const add=(id,extra)=>api.record(run(id,extra))
 add('u1',{preset:'A',channel:'x',cached:false,started:1000,ended:2000,names:['a.mp4']})
 add('u2',{preset:'A',channel:'x',cached:false,started:1000,ended:3000,names:['b.mp4']})
 add('u3',{preset:'A',channel:'y',cached:false,started:1000,ended:10000,names:['gone.mp4']})
 add('h1',{preset:'A',cached:true,started:1000,ended:1100,clips:0,names:[]})
 add('n1',{preset:'B',started:1000,ended:1500})
 add('n2',{preset:'B',started:undefined})
 add('e1',{preset:'B',state:'error',cached:false,started:1000,ended:99000})
 const out=api.summary()
 assert.deepEqual(out.runMs.uncached,{count:3,unknown:0,average:4000,median:2000})
 assert.deepEqual(out.runMs.cached,{count:1,unknown:0,average:100,median:100})
 assert.deepEqual(out.runMs.unknown,{count:1,unknown:1,average:500,median:500})
 assert.deepEqual(out.bytes,{total:30,unknown:3})
 assert.deepEqual(out.clips,{total:3,unknown:2})
 const a=out.byPreset.find(x=>x.preset==='A'),b=out.byPreset.find(x=>x.preset==='B')
 assert.equal(a.total,4)
 assert.equal(a.errorRate,0)
 assert.deepEqual(a.bytes,{total:30,unknown:1})
 assert.deepEqual(b.states,{done:2,skipped:0,cancelled:0,error:1})
 assert.equal(b.errorRate,1/3)
 assert.deepEqual(b.runMs.cached,{count:0,unknown:0,average:null,median:null})
 assert.deepEqual(b.bytes,{total:null,unknown:2})
 assert.deepEqual(out.byChannel.map(x=>[x.channel,x.total]).sort((m,n)=>String(m[0]).localeCompare(String(n[0]))),[[null,4],['x',2],['y',1]].sort((m,n)=>String(m[0]).localeCompare(String(n[0]))))
 assert.deepEqual(out.byChannel.find(x=>x.channel==='x').runMs.uncached,{count:2,unknown:0,average:1500,median:1500})
})

test('filters and cursor paging stay stable with equal timestamps',t=>{
 const {home,api}=setup(t)
 for(const id of ['b','e','a','d','c'])api.record(run(id,{ended:5000}))
 api.record(run('old',{ended:3000,pid:'p2',preset:'A',state:'error'}))
 api.record(run('new',{ended:9000,preset:'A'}))
 const first=api.list({limit:3})
 assert.deepEqual(ids(first),['new','e','d'])
 // Rows added between pages must not shift the next page.
 api.record(run('later',{ended:9500}))
 api.record(run('f',{ended:5000}))
 const reopened=history({home})
 const second=reopened.list({limit:3,before:first.next})
 assert.deepEqual(ids(second),['c','b','a'])
 const third=reopened.list({limit:3,before:second.next})
 assert.deepEqual(ids(third),['old'])
 assert.equal(third.next,null)
 assert.deepEqual(ids(api.list({pid:'p2'})),['old'])
 assert.deepEqual(ids(api.list({state:'error'})),['old'])
 assert.deepEqual(ids(api.list({preset:'A'})),['new','old'])
 assert.equal(api.list({preset:null}).items.length,7)
 assert.deepEqual(ids(api.list({from:5000,to:5000,limit:2})),['f','e'])
 assert.deepEqual(ids(api.list({from:9000})),['later','new'])
 assert.deepEqual(ids(api.list({to:4999})),['old'])
 assert.equal(api.summary({pid:'p2'}).total,1)
 assert.equal(api.summary({from:5000,to:9000}).total,7)
 assert.equal(api.list({before:'junk'}).ok,false)
 assert.equal(api.list({from:'5000'}).ok,false)
 assert.equal(api.summary({to:NaN}).ok,false)
})

test('limit defaults to 50 and is capped at 500',t=>{
 const {home,file}=setup(t)
 fs.writeFileSync(file,Array.from({length:30000},(_,i)=>JSON.stringify(run('r'+i,{ended:10000+i}))+'\n').join(''))
 const api=history({home})
 assert.equal(api.list().items.length,50)
 assert.equal(api.list({limit:100000}).items.length,500)
 assert.equal(api.list({limit:0}).items.length,50)
 assert.equal(api.list({limit:-3}).items.length,1)
 assert.equal(api.list().items[0].runId,'r29999')
 assert.equal(api.summary().total,30000)
})

test('unsafe output names are rejected and missing outputs are unknown',t=>{
 const {home,file,api,render}=setup(t)
 fs.writeFileSync(p.join(home,'secret.txt'),'secret')
 render('a.mp4',4)
 for(const name of ['../secret.txt','..\\secret.txt','..','.','sub/a.mp4','sub\\a.mp4','/etc/hosts','C:a.mp4','a.mp4\0','',5]){
  assert.equal(api.record(run('bad',{names:[name]})).ok,false,String(name))
  assert.equal(api.record(run('bad',{names:['a.mp4'],archive:name})).ok,false,String(name))
 }
 assert.equal(api.record(run('bad',{names:'a.mp4'})).ok,false)
 assert.equal(fs.existsSync(file),false)
 const missing=api.record(run('m',{names:['a.mp4','gone.mp4']}))
 assert.equal(missing.ok,true)
 assert.equal(missing.row.bytes,null)
 assert.equal(missing.row.clips,2)
 fs.mkdirSync(p.join(home,'Renders','folder'))
 assert.equal(api.record(run('dir',{names:['folder']})).row.bytes,null)
 assert.equal(api.record(run('none')).row.bytes,null)
 assert.equal(api.record(run('empty',{names:[]})).row.bytes,0)
})

test('symlinked outputs are not followed',{skip:process.platform==='win32'},t=>{
 const {home,api}=setup(t)
 fs.writeFileSync(p.join(home,'secret.txt'),'secret')
 fs.symlinkSync(p.join(home,'secret.txt'),p.join(home,'Renders','link.mp4'))
 assert.equal(api.record(run('r',{names:['link.mp4']})).row.bytes,null)
})

test('error text is short and holds no full paths',t=>{
 const {api}=setup(t)
 const samples=[
  'C:\\Users\\Nguoi Dung\\Videos\\my clip.mp4: Invalid data found',
  'ENOENT: no such file, open \'/Users/Nguoi Dung/My Videos/a.mp4\'',
  'lỗi D:/Kho phim/tap 1.mp4',
  '\\\\server\\share\\tap 1.mp4 không mở được',
  'sers\\Nguoi Dung\\Media\\x.mp4: hỏng',
  'file:///home/nguoi/x.mp4 lỗi'
 ]
 for(const [i,error] of samples.entries()){
  const {row}=api.record(run('e'+i,{state:'error',error}))
  assert.doesNotMatch(row.error,/nguoi|Nguoi|Dung|Kho phim|share|[\\]/,error)
  assert.match(row.error,/\[đường dẫn\]/)
 }
 assert.match(api.list({state:'error'}).items.find(x=>x.runId==='e0').error,/Invalid data found/)
 const long=api.record(run('long',{state:'error',error:'a '.repeat(5000)+'nguyên nhân cuối'})).row.error
 assert.ok(long.length<=200)
 assert.ok(long.endsWith('nguyên nhân cuối'))
 assert.equal(api.record(run('plain',{state:'error',error:'Đã hủy 16/9'})).row.error,'Đã hủy 16/9')
})

test('invalid entries are refused without throwing',t=>{
 const {file,api}=setup(t)
 for(const entry of [undefined,null,[],{},run(''),run('r',{jobId:undefined}),run('r',{pid:'a/b'}),run('r',{state:'running'}),run('r',{created:undefined,started:undefined,ended:undefined})]){
  const result=api.record(entry)
  assert.equal(result.ok,false)
  assert.equal(typeof result.error,'string')
 }
 assert.equal(fs.existsSync(file),false)
})

test('a clock going backwards or missing times give null durations',t=>{
 const {api}=setup(t)
 const {row}=api.record(run('back',{created:9000,started:5000,ended:1000,cached:false}))
 assert.equal(row.waitMs,null)
 assert.equal(row.runMs,null)
 assert.deepEqual(api.summary().runMs.uncached,{count:0,unknown:1,average:null,median:null})
 const queued=api.record(run('queued',{state:'cancelled',started:undefined,ended:undefined})).row
 assert.deepEqual([queued.started,queued.ended,queued.waitMs,queued.runMs,queued.gpu,queued.cached,queued.preset],[null,null,null,null,null,null,null])
 assert.equal(api.record(run('same',{started:5000,ended:5000})).row.runMs,0)
})

test('clear removes only older history rows and never touches renders',t=>{
 const {home,file,api,render}=setup(t)
 render('a.mp4',3)
 api.record(run('old',{ended:1000,names:['a.mp4']}))
 api.record(run('edge',{ended:2000}))
 api.record(run('new',{ended:3000}))
 fs.appendFileSync(file,'{"broken')
 for(const before of [undefined,null,'2000',NaN,Infinity])assert.equal(api.clear({before}).ok,false)
 assert.equal(api.clear().ok,false)
 assert.equal(lines(file).length,4)
 assert.deepEqual(api.clear({before:2000}),{ok:true,removed:1,kept:2,dropped:1})
 assert.deepEqual(ids(api.list()),['new','edge'])
 assert.deepEqual(ids(history({home}).list()),['new','edge'])
 assert.equal(api.list().skipped,0)
 assert.equal(fs.existsSync(file+'.new'),false)
 assert.equal(fs.statSync(p.join(home,'Renders','a.mp4')).size,3)
 assert.equal(api.record(run('after',{ended:4000})).added,true)
 assert.deepEqual(api.clear({before:99999}),{ok:true,removed:3,kept:0,dropped:0})
 assert.equal(fs.readFileSync(file,'utf8'),'')
})

test('an unreadable history file returns errors instead of throwing',t=>{
 const {home,file,api}=setup(t)
 fs.mkdirSync(file)
 for(const result of [api.record(run('r1')),api.list(),api.summary(),api.clear({before:1})]){
  assert.equal(result.ok,false)
  assert.match(result.error,/lịch sử/)
  assert.equal(result.error.includes(home),false)
 }
 fs.rmdirSync(file)
 assert.equal(api.record(run('r1')).added,true)
})

test('a failed append does not throw, can be retried and leaves a readable file',t=>{
 const {home,file,api}=setup(t)
 api.record(run('r1'))
 const write=fs.writeFileSync
 const mock=t.mock.method(fs,'writeFileSync',(fd,data)=>{
  write(fd,data.slice(0,20))
  throw Object.assign(Error('disk full at '+file),{code:'ENOSPC'})
 })
 const failed=api.record(run('r2',{ended:6000}))
 mock.mock.restore()
 assert.equal(failed.ok,false)
 assert.match(failed.error,/ENOSPC/)
 assert.equal(failed.error.includes(home),false)
 assert.equal(api.record(run('r2',{ended:6000})).added,true)
 assert.deepEqual(ids(history({home}).list()),['r2','r1'])
 assert.equal(history({home}).list().skipped,1)
})

test('a failed rewrite keeps the previous history',t=>{
 const {file,api}=setup(t)
 api.record(run('r1'))
 const mock=t.mock.method(fs,'renameSync',()=>{throw Object.assign(Error('locked'),{code:'EPERM'})})
 const result=api.clear({before:99999})
 mock.mock.restore()
 assert.equal(result.ok,false)
 assert.equal(fs.existsSync(file+'.new'),false)
 assert.deepEqual(ids(api.list()),['r1'])
})

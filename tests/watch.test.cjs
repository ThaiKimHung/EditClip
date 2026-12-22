'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),p=require('node:path'),os=require('node:os'),{createHash}=require('node:crypto')
const createWatch=require('../src/server/watch.cjs')

function setup(t,{ingest,pid='one',options}={}){
 const root=fs.realpathSync.native(fs.mkdtempSync(p.join(os.tmpdir(),'watch-')))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const home=p.join(root,'app'),input=p.join(root,'input'),calls=[]
 fs.mkdirSync(home)
 fs.mkdirSync(input)
 const make=()=>createWatch({home,ingest:async job=>{calls.push(job);await ingest?.(job)}})
 const watch=make()
 const folder=watch.change({action:'add',path:input,pid,options}).folders[0]
 return {root,home,input,calls,watch,make,folder}
}
const put=(dir,name,text)=>{const file=p.join(dir,name);fs.writeFileSync(file,text);return file}
// First sighting plus two unchanged scans.
async function settle(watch,passes=3){for(let i=0;i<passes;i++)await watch.scan()}
async function until(done){
 for(let i=0;!done();i++){
  assert.ok(i<1000,'timed out')
  await new Promise(ok=>setTimeout(ok,2))
 }
}
const states=watch=>Object.fromEntries(watch.status().folders[0].files.map(f=>[f.name,f.state]))
function spy(t,replacement){
 const original=fs.createReadStream,opened=[]
 fs.createReadStream=(file,...args)=>{
  opened.push(file)
  return replacement?replacement(original,file,...args):original(file,...args)
 }
 t.after(()=>{fs.createReadStream=original})
 return opened
}

test('a growing file is imported only after it stops changing',async t=>{
 const {input,calls,watch}=setup(t,{options:{preset:'a'}})
 const file=put(input,'long.MP4','start')
 for(let i=0;i<4;i++){
  await watch.scan()
  fs.appendFileSync(file,'more')
 }
 await settle(watch,2)
 assert.equal(calls.length,0)
 assert.equal(states(watch)['long.MP4'],'waiting')
 await watch.scan()
 const key=createHash('sha256').update(fs.readFileSync(file)).digest('hex')
 assert.deepEqual(calls,[{file,name:'long.MP4',pid:'one',options:{preset:'a'},key,job:{}}])
 assert.equal(states(watch)['long.MP4'],'done')
})

test('empty files wait and only video extensions are accepted',async t=>{
 const {input,calls,watch}=setup(t)
 put(input,'empty.mp4','')
 for(const name of ['a.mp4','b.mov','c.webm','d.MKV'])put(input,name,name)
 for(const name of ['.hidden.mp4','x.mp4.part','x.mp4.crdownload','x.tmp','x.download','note.txt','song.mp3'])put(input,name,name)
 fs.mkdirSync(p.join(input,'sub.mp4'))
 put(p.join(input,'sub.mp4'),'nested.mp4','nested')
 await settle(watch,5)
 assert.deepEqual(calls.map(c=>c.name),['a.mp4','b.mov','c.webm','d.MKV'])
 assert.equal(states(watch)['empty.mp4'],'waiting')
 assert.equal(Object.keys(states(watch)).length,5)
})

test('symlinks are ignored',async t=>{
 const {root,input,calls,watch}=setup(t)
 const outside=put(root,'outside.mp4','outside')
 try{fs.symlinkSync(outside,p.join(input,'link.mp4'))}
 catch(e){if(e.code==='EPERM')return t.skip('symlinks need privileges here');throw e}
 await settle(watch,4)
 assert.equal(calls.length,0)
 assert.deepEqual(states(watch),{})
})

test('identical content is a duplicate for the same project, not for another',async t=>{
 const {root,input,calls,watch}=setup(t)
 put(input,'a.mp4','same')
 await settle(watch)
 put(input,'copy.mp4','same')
 await settle(watch)
 assert.equal(calls.length,1)
 assert.deepEqual(states(watch),{'a.mp4':'done','copy.mp4':'duplicate'})
 const second=p.join(root,'second'),third=p.join(root,'third')
 for(const dir of [second,third]){fs.mkdirSync(dir);put(dir,'b.mp4','same')}
 watch.change({action:'add',path:second,pid:'one'})
 watch.change({action:'add',path:third,pid:'two'})
 await settle(watch)
 assert.deepEqual(calls.map(c=>c.pid),['one','two'])
 assert.equal(calls[0].key,calls[1].key)
 assert.deepEqual(watch.status().folders.map(f=>f.files.at(-1).state),['duplicate','duplicate','done'])
})

test('a failed import does not loop, then retry or a change tries again',async t=>{
 let broken=true
 const {input,calls,watch,make}=setup(t,{ingest:job=>{if(broken&&job.name==='bad.mp4')throw Error('Tệp hỏng')}})
 const bad=put(input,'bad.mp4','bad')
 put(input,'good.mp4','good')
 await settle(watch,8)
 assert.equal(calls.length,2)
 assert.deepEqual(states(watch),{'bad.mp4':'error','good.mp4':'done'})
 const failed=watch.status().folders[0].files.find(f=>f.name==='bad.mp4')
 assert.equal(failed.error,'Tệp hỏng')
 await settle(make(),4)
 assert.equal(calls.length,2)
 fs.appendFileSync(bad,'changed')
 await settle(watch,5)
 assert.equal(calls.length,3)
 broken=false
 const after=watch.change({action:'retry',id:failed.id})
 assert.equal(after.folders[0].files.find(f=>f.id===failed.id).state,'waiting')
 await settle(watch,2)
 assert.equal(calls.length,4)
 assert.equal(states(watch)['bad.mp4'],'done')
 assert.throws(()=>watch.change({action:'retry',id:failed.id}),/thử lại/)
})

test('restart neither re-imports nor re-hashes handled files',async t=>{
 const {input,calls,watch,make,folder}=setup(t,{ingest:job=>{if(job.name==='bad.mp4')throw Error('x')}})
 put(input,'a.mp4','a')
 put(input,'copy.mp4','a')
 put(input,'bad.mp4','bad')
 await settle(watch)
 const opened=spy(t),again=make()
 await settle(watch,4)
 await settle(again,4)
 assert.equal(calls.length,2)
 assert.deepEqual(opened,[])
 assert.equal(again.status().folders[0].id,folder.id)
 assert.deepEqual(states(again),{'a.mp4':'done','bad.mp4':'error','copy.mp4':'duplicate'})
 // A new timestamp on the same content is re-hashed once and stays done.
 fs.utimesSync(p.join(input,'a.mp4'),new Date(1000),new Date(1000))
 await settle(again,5)
 assert.equal(opened.length,1)
 assert.equal(calls.length,2)
 assert.equal(states(again)['a.mp4'],'done')
})

test('a file that changes while being hashed settles again',async t=>{
 const {input,calls,watch}=setup(t)
 const file=put(input,'a.mp4','a')
 let once=true
 spy(t,(original,...args)=>{
  if(once){once=false;fs.appendFileSync(file,'late')}
  return original(...args)
 })
 await settle(watch)
 assert.equal(calls.length,0)
 assert.equal(states(watch)['a.mp4'],'waiting')
 await settle(watch,2)
 assert.equal(calls.length,1)
})

test('a locked file is retried and other read errors are recorded once',async t=>{
 const {input,calls,watch}=setup(t)
 put(input,'busy.mp4','busy')
 put(input,'broken.mp4','broken')
 put(input,'fine.mp4','fine')
 let code='EBUSY'
 const opened=spy(t,(original,file,...args)=>{
  const fault=file.endsWith('busy.mp4')?code:file.endsWith('broken.mp4')?'EIO':null
  if(fault)throw Object.assign(Error(fault),{code:fault})
  return original(file,...args)
 })
 await settle(watch,5)
 assert.deepEqual(calls.map(c=>c.name),['fine.mp4'])
 assert.deepEqual(states(watch),{'broken.mp4':'error','busy.mp4':'waiting','fine.mp4':'done'})
 assert.match(watch.status().folders[0].files.find(f=>f.name==='busy.mp4').error,/bị khóa/)
 assert.equal(opened.filter(f=>f.endsWith('broken.mp4')).length,1)
 code=null
 await watch.scan()
 assert.equal(states(watch)['busy.mp4'],'done')
})

test('data directories, their parents and repeated folders are rejected',t=>{
 const {root,home,input,watch}=setup(t)
 const add=path=>()=>watch.change({action:'add',path,pid:'one'})
 const elsewhere=p.join(root,'elsewhere')
 fs.mkdirSync(p.join(elsewhere,'deep'),{recursive:true})
 for(const dir of ['Media','Renders/sub','Projects','tmp-abc123','inbox'])fs.mkdirSync(p.join(home,dir),{recursive:true})
 for(const dir of [home,root,p.parse(root).root,p.join(home,'Media'),p.join(home,'Renders','sub'),p.join(home,'Projects'),p.join(home,'tmp-abc123')])
  assert.throws(add(dir),/dữ liệu của ứng dụng/,dir)
 fs.symlinkSync(p.join(home,'Media'),p.join(root,'alias'),'junction')
 assert.throws(add(p.join(root,'alias')),/dữ liệu của ứng dụng/)
 fs.rmSync(p.join(home,'Renders'),{recursive:true})
 fs.symlinkSync(elsewhere,p.join(home,'Renders'),'junction')
 assert.throws(add(p.join(elsewhere,'deep')),/dữ liệu của ứng dụng/)
 assert.throws(add(input),/đã được theo dõi/)
 assert.throws(add(input+p.sep),/đã được theo dõi/)
 assert.throws(add('input'),/tuyệt đối/)
 assert.throws(add(p.join(root,'missing')),/Không tìm thấy/)
 assert.throws(add(put(root,'file.mp4','x')),/không phải là thư mục/)
 assert.throws(()=>watch.change({action:'add',path:p.join(home,'inbox')}),/dự án/)
 assert.throws(()=>watch.change({action:'add',path:p.join(home,'inbox'),pid:'one',options:[]}),/Tùy chọn/)
 assert.equal(add(p.join(home,'inbox'))().folders.length,2)
 for(const action of ['enable','disable','remove','retry'])assert.throws(()=>watch.change({action,id:'nope'}),/Không tìm thấy/)
 assert.throws(()=>watch.change({action:'explode'}),/không hợp lệ/)
})

test('a folder that later points into app data is not scanned',async t=>{
 const {home,input,calls,watch}=setup(t)
 fs.mkdirSync(p.join(home,'Renders'))
 put(p.join(home,'Renders'),'export.mp4','export')
 fs.rmdirSync(input)
 fs.symlinkSync(p.join(home,'Renders'),input,'junction')
 await settle(watch,4)
 assert.equal(calls.length,0)
 assert.match(watch.status().folders[0].error,/dữ liệu của ứng dụng/)
})

test('an unreachable folder shows an error, spares the others and recovers',async t=>{
 const {root,input,calls,watch}=setup(t)
 const other=p.join(root,'other'),away=p.join(root,'away')
 fs.mkdirSync(other)
 watch.change({action:'add',path:other,pid:'one'})
 put(input,'a.mp4','a')
 put(other,'b.mp4','b')
 await watch.scan()
 fs.renameSync(input,away)
 await settle(watch,2)
 assert.match(watch.status().folders[0].error,/Không truy cập được/)
 assert.equal(watch.status().folders[1].error,null)
 assert.deepEqual(calls.map(c=>c.name),['b.mp4'])
 fs.renameSync(away,input)
 await settle(watch)
 assert.equal(watch.status().folders[0].error,null)
 assert.deepEqual(calls.map(c=>c.name),['b.mp4','a.mp4'])
})

test('passes never overlap',async t=>{
 let release,entered
 const gate=new Promise(r=>release=r),started=new Promise(r=>entered=r)
 const {input,calls,watch}=setup(t,{ingest:()=>{entered();return gate}})
 put(input,'a.mp4','a')
 await settle(watch,2)
 assert.equal(watch.busy(),false)
 const first=watch.scan()
 await started
 const second=watch.scan(),third=watch.scan()
 assert.equal(watch.busy(),true)
 assert.equal(watch.status().scanning,true)
 release()
 const results=await Promise.all([first,second,third])
 assert.equal(calls.length,1)
 assert.equal(results[2].scanning,false)
 assert.equal(watch.busy(),false)
})

for(const action of ['disable','remove','stop'])test(action+' during a pass stops further imports',async t=>{
 let ctx
 ctx=setup(t,{ingest:()=>action==='stop'?ctx.watch.stop():ctx.watch.change({action,id:ctx.folder.id})})
 put(ctx.input,'a.mp4','a')
 put(ctx.input,'b.mp4','b')
 await settle(ctx.watch)
 assert.deepEqual(ctx.calls.map(c=>c.name),['a.mp4'])
 const [row]=ctx.watch.status().folders
 if(action==='remove')assert.equal(row,undefined)
 else assert.equal(row.files.find(f=>f.name==='a.mp4').state,'done')
 assert.deepEqual(fs.readdirSync(ctx.input),['a.mp4','b.mp4'])
})

test('re-enabling a disabled folder settles files again',async t=>{
 const {input,calls,watch,folder}=setup(t)
 put(input,'a.mp4','a')
 await settle(watch,2)
 watch.change({action:'disable',id:folder.id})
 await settle(watch,3)
 assert.equal(calls.length,0)
 watch.change({action:'enable',id:folder.id})
 await settle(watch,2)
 assert.equal(calls.length,0)
 await watch.scan()
 assert.equal(calls.length,1)
})

test('corrupt state is kept aside and the service starts empty',async t=>{
 const {home,input,make}=setup(t)
 const texts=['{broken','{"folders":[{"id":1}]}','null']
 for(const text of texts){
  put(home,'Watch.json',text)
  const watch=make()
  assert.match(watch.status().warning,/Watch\.json\.bad/)
  assert.deepEqual(watch.status().folders,[])
  await watch.scan()
  assert.equal(watch.change({action:'add',path:input,pid:'one'}).folders.length,1)
  assert.equal(make().status().warning,null)
 }
 const kept=fs.readdirSync(home).filter(x=>x.startsWith('Watch.json.bad')).map(x=>fs.readFileSync(p.join(home,x),'utf8'))
 assert.deepEqual(kept.sort(),texts.sort())
})

test('a failed save warns, does not repeat the import and is written later',async t=>{
 const {home,input,calls,watch,make}=setup(t)
 put(input,'a.mp4','a')
 await settle(watch,2)
 const blocker=p.join(home,'Watch.json.new')
 fs.mkdirSync(blocker)
 await settle(watch,3)
 assert.equal(calls.length,1)
 assert.match(watch.status().warning,/Không lưu được/)
 fs.rmdirSync(blocker)
 await watch.scan()
 assert.equal(watch.status().warning,null)
 assert.equal(states(make())['a.mp4'],'done')
})

test('source files stay untouched through import, failure and removal',async t=>{
 const {input,watch,folder}=setup(t,{ingest:job=>{if(job.name==='b.mp4')throw Error('x')}})
 const files=['a.mp4','b.mp4','c.mp4'].map(name=>put(input,name,name==='c.mp4'?'a.mp4':name))
 const snapshot=()=>files.map(f=>[fs.readFileSync(f,'utf8'),fs.statSync(f).mtimeMs])
 const before=snapshot()
 await settle(watch,4)
 watch.change({action:'remove',id:folder.id})
 assert.deepEqual(snapshot(),before)
 assert.deepEqual(fs.readdirSync(input),['a.mp4','b.mp4','c.mp4'])
 assert.deepEqual(watch.status().folders,[])
})

test('start polls on an interval and stop clears it',t=>{
 const {watch}=setup(t)
 assert.equal(watch.status().running,false)
 watch.start()
 watch.start()
 assert.equal(watch.status().running,true)
 watch.stop()
 assert.equal(watch.status().running,false)
})

test('a lock during ingest is retried without reading the file again, then given up',async t=>{
 const opened=spy(t)
 let locked=1
 const {input,calls,watch}=setup(t,{ingest:()=>{if(locked-->0)throw Object.assign(Error('busy'),{code:'EBUSY'})}})
 put(input,'a.mp4','a')
 await settle(watch)
 assert.equal(states(watch)['a.mp4'],'waiting')
 await watch.scan()
 assert.equal(states(watch)['a.mp4'],'done')
 assert.equal(calls.length,2)
 assert.equal(opened.length,1)
 locked=Infinity
 put(input,'b.mp4','b')
 await settle(watch,20)
 assert.equal(states(watch)['b.mp4'],'error')
 assert.equal(calls.length,12)
})
test('the same video reaches folders with different options; update changes options in place',async t=>{
 const {root,input,calls,watch,folder}=setup(t,{options:{channels:['A']}}),other=p.join(root,'other')
 fs.mkdirSync(other)
 const second=watch.change({action:'add',path:other,pid:'one',options:{channels:['B']}}).folders[1]
 put(input,'a.mp4','same');put(other,'a.mp4','same')
 await settle(watch)
 assert.deepEqual(calls.map(c=>c.options.channels),[['A'],['B']])
 watch.change({action:'update',id:folder.id,options:{channels:['C']}})
 await settle(watch)
 assert.equal(calls.length,2)
 put(input,'new.mp4','new')
 await settle(watch)
 assert.deepEqual(calls.at(-1).options.channels,['C'])
 assert.throws(()=>watch.change({action:'update',id:second.id,options:null}))
})
test('removing, disabling or stopping interrupts a running import without recording an error',async t=>{
 for(const action of ['remove','disable','stop']){
  let started
  const {input,watch,folder}=setup(t,{ingest:({job})=>new Promise((ok,no)=>{started=true;job.child={kill:()=>no(Error('Đã hủy'))}})})
  put(input,'a.mkv','a')
  await settle(watch,2)
  const pass=watch.scan()
  await until(()=>started)
  action==='stop'?watch.stop():watch.change({action,id:folder.id})
  await pass
  assert.ok(!watch.status().folders[0]?.files.some(x=>x.state==='error'),action)
 }
})
test('an unreadable state file is never overwritten',async t=>{
 const {home,input,make}=setup(t),store=p.join(home,'Watch.json'),before=fs.readFileSync(store,'utf8'),read=fs.readFileSync
 fs.readFileSync=(file,...args)=>{if(file===store)throw Object.assign(Error('busy'),{code:'EBUSY'});return read(file,...args)}
 let watch
 try{watch=make()}finally{fs.readFileSync=read}
 assert.match(watch.status().warning,/Không đọc được/)
 assert.throws(()=>watch.change({action:'add',path:input,pid:'one'}))
 await watch.scan()
 assert.equal(fs.readFileSync(store,'utf8'),before)
 assert.equal(fs.existsSync(store+'.bad'),false)
})
test('ingest errors do not reveal application paths',async t=>{
 const {input,watch}=setup(t,{ingest:()=>{throw Error('spawn /opt/app/bin/ffprobe.exe ENOENT')}})
 put(input,'a.mp4','a')
 await settle(watch)
 assert.doesNotMatch(watch.status().folders[0].files[0].error,/opt|bin/)
 assert.match(watch.status().folders[0].files[0].error,/Thiếu một thành phần/)
})

test('re-enabling a folder while a cancelled import unwinds does not record an error',async t=>{
 let fail,calls=0
 const {input,watch,folder}=setup(t,{ingest:()=>++calls===1?new Promise((ok,no)=>{fail=()=>no(Error('Đã hủy'))}):undefined})
 put(input,'a.mkv','a')
 await settle(watch,2)
 const pass=watch.scan()
 await until(()=>fail)
 watch.change({action:'disable',id:folder.id});watch.change({action:'enable',id:folder.id})
 fail();await pass
 assert.notEqual(states(watch)['a.mkv'],'error')
 await settle(watch)
 assert.equal(states(watch)['a.mkv'],'done')
})

test('relinked B-roll is replaced only in folders of that project',t=>{
 const {watch,make,root}=setup(t,{options:{opt:{rolls:[{id:'old'},{id:'keep'}]}}}),other=p.join(root,'other')
 fs.mkdirSync(other)
 watch.change({action:'add',path:other,pid:'two',options:{opt:{rolls:[{id:'old'}]}}})
 watch.relink('one','old','new')
 assert.deepEqual(make().status().folders.map(f=>f.options.opt.rolls.map(r=>r.id)),[['new','keep'],['old']])
})

test('a relink or another channel order does not import the same video again',async t=>{
 const options={channels:['A','B'],opt:{rolls:[{id:'old'}]}},{input,calls,watch,folder}=setup(t,{options})
 put(input,'a.mp4','same')
 await settle(watch)
 watch.relink('one','old','new')
 put(input,'b.mp4','same')
 await settle(watch)
 watch.change({action:'update',id:folder.id,options:{channels:['B','A'],opt:{rolls:[{id:'new'}]}}})
 put(input,'c.mp4','same')
 await settle(watch)
 assert.equal(calls.length,1)
 assert.deepEqual(states(watch),{'a.mp4':'done','b.mp4':'duplicate','c.mp4':'duplicate'})
})
test('an unreadable channel list never uses up the attempts of a file',async t=>{
 let locked=true
 const {input,watch}=setup(t,{ingest:()=>{if(locked)throw Object.assign(Error('Không đọc được Channels.json'),{code:'EBUSY',wait:true})}})
 put(input,'a.mp4','a')
 await settle(watch,20)
 assert.equal(states(watch)['a.mp4'],'waiting')
 assert.match(watch.status().folders[0].files[0].error,/Channels/)
 locked=false
 await watch.scan()
 assert.equal(states(watch)['a.mp4'],'done')
})

test('history follows the settings used: a changed folder does not hide videos from other channels',async t=>{
 const {root,input,calls,watch,folder}=setup(t,{options:{channels:['A']}}),other=p.join(root,'other')
 fs.mkdirSync(other)
 put(input,'a.mp4','same')
 await settle(watch)
 watch.change({action:'update',id:folder.id,options:{channels:['B']}})
 watch.change({action:'add',path:other,pid:'one',options:{channels:['B']}})
 put(other,'a.mp4','same')
 await settle(watch)
 assert.deepEqual(calls.map(c=>c.options.channels),[['A'],['B']])
 // Touching a file that was already imported is still not a new video.
 fs.utimesSync(p.join(input,'a.mp4'),1,1)
 watch.change({action:'update',id:folder.id,options:{channels:['C']}})
 await settle(watch)
 assert.equal(calls.length,2)
})
test('settings edited or relinked during an import',async t=>{
 let release
 const {input,calls,watch,folder}=setup(t,{options:{opt:{rolls:[{id:'old'}]}},ingest:()=>new Promise(ok=>{release=ok})})
 put(input,'a.mp4','a')
 await settle(watch,2)
 const pass=watch.scan()
 await until(()=>release)
 watch.relink('two','old','wrong')
 watch.relink('one','old','new')
 watch.change({action:'update',id:folder.id,options:{opt:{}}})
 assert.deepEqual(calls[0].options.opt.rolls,[{id:'new'}])
 release();await pass
 // Imported with the earlier settings, so a copy is new for the current ones.
 put(input,'b.mp4','a')
 release=null
 await settle(watch,2)
 const again=watch.scan()
 await until(()=>release)
 release();await again
 assert.equal(calls.length,2)
})
test('files imported by versions that kept the order of the channels are still recognised',async t=>{
 const {home,input,calls,watch,make}=setup(t,{options:{channels:['b','a'],opt:{min:5}}})
 put(input,'one.mp4','same')
 await settle(watch)
 assert.equal(calls.length,1)
 const file=p.join(home,'Watch.json'),state=JSON.parse(fs.readFileSync(file,'utf8')),[f]=state.folders
 const mark=options=>f.imported[0].split(':')[0]+':'+createHash('sha256').update(JSON.stringify(options)).digest('hex').slice(0,16)
 assert.notEqual(f.imported[0],mark(f.options))
 f.imported=[mark(f.options)]
 fs.writeFileSync(file,JSON.stringify(state))
 const next=make()
 put(input,'copy.mp4','same')
 await settle(next)
 assert.equal(calls.length,1)
 assert.equal(states(next)['copy.mp4'],'duplicate')
})
test('saving a folder again without a change does not import its files again',async t=>{
 // What was stored, what the page sends now, whether the content is known.
 for(const [before,after,known] of [
  [{},{captionStyle:''},true],[{captionStyle:''},{captionStyle:''},true],[{},{captionStyle:'news'},false],
  [{fill:true},{fill:'1',captionStyle:''},true],[{fill:false},{fill:'',captionStyle:''},true],[{fill:true},{fill:'blur',captionStyle:''},false],[{fill:true},{fill:'',captionStyle:''},false]
 ])for(const written of ['now','then']){
  const {home,input,calls,watch,make,folder}=setup(t,{options:{channels:['b','a'],opt:{min:5,...before}}})
  put(input,'one.mp4','same')
  await settle(watch)
  let next=watch
  if(written==='then'){
   // The mark as earlier versions wrote it: a plain hash of the settings.
   const file=p.join(home,'Watch.json'),state=JSON.parse(fs.readFileSync(file,'utf8')),[f]=state.folders
   f.imported=[f.imported[0].split(':')[0]+':'+createHash('sha256').update(JSON.stringify({...f.options,channels:['a','b']})).digest('hex').slice(0,16)]
   fs.writeFileSync(file,JSON.stringify(state))
   next=make()
  }
  next.change({action:'update',id:folder.id,options:{channels:['a','b'],opt:{min:5,...after}}})
  put(input,'copy.mp4','same')
  await settle(next)
  const label=JSON.stringify([before,after,written])
  assert.equal(states(next)['copy.mp4'],known?'duplicate':'done',label)
  assert.equal(calls.length,known?1:2,label)
 }
})

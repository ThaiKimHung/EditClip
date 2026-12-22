'use strict'
const fs=require('node:fs'),p=require('node:path'),os=require('node:os')
const {spawn,execFileSync}=require('node:child_process'),{once}=require('node:events')
const test=require('node:test'),assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')

test('v0.5 migration, queue isolation, relink and restart',async t=>{
 const home=fs.mkdtempSync(p.join(os.tmpdir(),'lumacut-projects-'))
 let child,url
 async function launch(){
  child=spawn(process.execPath,[p.join(__dirname,'../src/server/server.cjs'),'--test'],{env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
  url=String((await once(child.stdout,'data'))[0]).trim()
 }
 t.after(async()=>{
  if(child&&child.exitCode===null){const closed=once(child,'close');child.kill();await closed}
  fs.rmSync(home,{recursive:true,force:true})
 })
 async function api(path,data,pid){
  const res=await fetch(url+path+(pid?'?pid='+pid:''),data===undefined?{}:{method:'POST',headers:{origin:url.slice(0,-1)},body:JSON.stringify(data)})
  if(!res.ok)throw Error(await res.text())
  return res.json()
 }
 const source=randomUUID()+'.mp4',replacement=randomUUID()+'.mp4'
 const old={name:'Cũ',assets:[{id:source,video:true,len:1}],clips:[{id:source,start:0,end:1,lines:[{t:'Lời gốc'}]}],opt:{},studio:{items:[{id:source}],last:{names:['old.mp4']}}}
 const queue={paused:false,items:[{id:'legacy',source,state:'running',opt:{}}],presets:[{name:'Demo'}]}
 fs.writeFileSync(p.join(home,'Project.json'),JSON.stringify(old))
 fs.writeFileSync(p.join(home,'Queue.json'),JSON.stringify(queue))
 await launch()
 const db=await api('projects')
 assert.deepEqual(db.projects[0].missing,[source])
 assert.equal(db.projects[0].status,'Đang chờ')
 const state=await api('state')
 assert.deepEqual(state,{...old,_revision:1})
 const jobs=await api('queue')
 assert.equal(jobs.paused,true)
 assert.equal(jobs.items[0].state,'queued')
 assert.deepEqual(jobs.presets,queue.presets)
 const {id}=await api('projects',{action:'duplicate',id:db.defaultId,name:'Copy'})
 assert.deepEqual((await api('queue',undefined,id)).items,[])
 assert.deepEqual((await api('queue',undefined,id)).presets,queue.presets)
 const copy=await api('state',undefined,id)
 copy.clips[0].start=.2
 await api('save',copy,id)
 await assert.rejects(api('save',copy,id),/tab/)
 await assert.rejects(api('state',undefined,'../bad'))
 assert.deepEqual(await api('state'),state)
 execFileSync(require('../src/server/platform.cjs').tool('ffmpeg'),['-loglevel','error','-f','lavfi','-i','color=size=64x64:duration=1',p.join(home,'Media',replacement)],{windowsHide:true})
 await api('projects',{action:'relink',id:db.defaultId,source,replacement})
 assert.equal((await api('queue')).items[0].source,replacement)
 assert.equal((await api('state')).studio.items[0].id,replacement)
 await api('projects',{action:'archive',id})
 await assert.rejects(api('state',undefined,id))
 await api('projects',{action:'restore',id})
 await api('projects',{action:'rename',id,name:'Mới'})
 const blank=await api('projects',{action:'create',name:'Trống'})
 assert.deepEqual((await api('state',undefined,blank.id)).assets,[])
 const closed=once(child,'close')
 await api('shutdown',{})
 await closed
 await launch()
 const restored=await api('state',undefined,id)
 assert.equal(restored.name,'Mới')
 assert.equal(restored.clips[0].start,.2)
 assert.equal(restored.clips[0].id,source)
 assert.equal((await api('state')).clips[0].id,replacement)
 assert.deepEqual(JSON.parse(fs.readFileSync(p.join(home,'Project.json'))),old)
 assert.deepEqual(JSON.parse(fs.readFileSync(p.join(home,'Queue.json'))),queue)
})

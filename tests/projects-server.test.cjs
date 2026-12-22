'use strict'
// Versions and templates through the real service, with a real render of a project made from a template.
const fs=require('node:fs'),p=require('node:path'),os=require('node:os')
const {spawn,execFileSync,spawnSync}=require('node:child_process'),{once}=require('node:events')
const test=require('node:test'),assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const {tool}=require('../src/server/platform.cjs')

test('versions, restore and templates through the service',{timeout:240000},async t=>{
 const home=fs.mkdtempSync(p.join(os.tmpdir(),'lumacut-server-'))
 let child,url
 async function launch(){
  child=spawn(process.execPath,[p.join(__dirname,'../src/server/server.cjs'),'--test'],{env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','pipe']})
  child.stderr.resume()
  url=String((await once(child.stdout,'data'))[0]).trim()
 }
 async function stop(){const closed=once(child,'close');child.kill();await closed}
 t.after(async()=>{
  if(child&&child.exitCode===null)await stop()
  fs.rmSync(home,{recursive:true,force:true,maxRetries:3})
 })
 async function api(path,data,pid){
  const res=await fetch(url+path+(pid?'?pid='+encodeURIComponent(pid):''),data===undefined?{}:{method:'POST',headers:{origin:url.slice(0,-1)},body:data instanceof Buffer?data:JSON.stringify(data)})
  if(!res.ok)throw Error(await res.text())
  return res.json()
 }
 await launch()
 const media=p.join(home,'Media')
 const ff=args=>execFileSync(tool('ffmpeg'),['-v','error',...args],{windowsHide:true})
 const clip=async(colour,seconds)=>{
  const file=p.join(home,colour+'.mp4')
  ff(['-f','lavfi','-i','color=c='+colour+':s=320x180:r=30','-f','lavfi','-i','sine=frequency=440','-t',String(seconds),'-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',file])
  return {...await api('import/mp4',fs.readFileSync(file)),name:colour+'.mp4'}
 }
 const blue=await clip('blue',3),green=await clip('green',3),short=await clip('yellow',1)
 ff(['-f','lavfi','-i','color=c=red:s=100x100','-frames:v','1',p.join(home,'logo.png')])
 const logo={...await api('import/png',fs.readFileSync(p.join(home,'logo.png'))),name:'logo.png',enabled:false}
 ff(['-f','lavfi','-i','sine=frequency=900','-t','6',p.join(home,'music.wav')])
 const music={...await api('import/wav',fs.readFileSync(p.join(home,'music.wav'))),name:'music.wav'}

 const {id}=await api('projects',{action:'create',name:'Gốc: thử'})
 let data=await api('state',undefined,id)
 const list=()=>api('versions',undefined,id).then(x=>x.versions)
 const save=async next=>{
  await api('save',next,id)
  return api('state',undefined,id)
 }
 data.assets=[blue,green,logo,music]
 data.clips=[{id:blue.id,start:0,end:2,title:'Riêng tư',volume:1,fx:'',lines:[{s:0,e:1,t:'lời nói'}]},{id:green.id,start:0,end:2,title:'',volume:1,fx:'',lines:[]}]
 data.layers=[{uid:'a',kind:'image',id:logo.id,at:0,duration:4,x:.8,y:.2,scale:.25},{uid:'b',kind:'text',text:'Xin chào',at:3,duration:1,x:.5,y:.7,scale:.1}]
 data.opt={...data.opt,music:music.id}
 data=await save(data)
 assert.deepEqual(await list(),[],'an empty project is not worth keeping')
 data.name='Gốc: đã sửa'
 data=await save(data)
 assert.equal((await list()).length,1)
 data.clips[0].end=1.5
 data=await save(data)
 assert.equal((await list()).length,1,'not again within ten minutes')

 // Saved by hand: the data as it is now.
 let reply=await api('versions',{action:'save',name:'Trước khi phá'},id)
 assert.equal(reply.same,false)
 assert.equal(reply.versions[0].name,'Trước khi phá')
 assert.deepEqual([reply.versions[0].clips,reply.versions[0].layers,reply.versions[0].kept],[2,2,true])
 assert.equal((await api('versions',{action:'save'},id)).same,true)
 const saved=reply.versions[0].version

 data.clips=[data.clips[1]]
 data=await save(data)
 await api('queue',{action:'preset',name:'Mẫu cài đặt',opt:{seconds:10}},id)
 const made=await api('versions',{action:'restore',version:saved},id)
 assert.notEqual(made.id,id)
 const restored=await api('state',undefined,made.id)
 assert.match(restored.name,/^Gốc: đã sửa \(bản \d\dh\d\d \d\d-\d\d-\d{4}\)$/)
 assert.equal(restored.clips.length,2)
 assert.equal(restored.clips[0].end,1.5)
 assert.equal(restored._export,undefined)
 assert.equal((await api('state',undefined,id)).clips.length,1,'the project itself is untouched')
 const queue=await api('queue',undefined,made.id)
 assert.deepEqual(queue.items,[])
 assert.deepEqual(queue.presets.map(x=>x.name),['Mẫu cài đặt'])
 assert.notEqual(queue.presets[0].id,(await api('queue',undefined,id)).presets[0].id)
 // The state before the restore was kept, although the ten minutes had not passed.
 assert.equal((await list())[0].clips,1)

 for(const bad of ['../default','..\\x',saved+'/../x',null]){
  await assert.rejects(api('versions',{action:'restore',version:bad},id),/Không tìm thấy phiên bản/)
  await assert.rejects(api('versions',{action:'remove',version:bad},id),/Không tìm thấy phiên bản/)
 }
 for(const pid of ['../default','__proto__','x/../default'])await assert.rejects(api('versions',undefined,pid),/Không tìm thấy dự án/)
 await assert.rejects(api('versions',{action:'nope'},id),/Thao tác không hợp lệ/)
 // Only the page itself may ask.
 assert.equal((await fetch(url+'versions?pid='+id,{method:'POST',body:'{}'})).status,404)
 assert.equal((await fetch(url+'templates',{method:'POST',headers:{origin:'http://example.invalid'},body:'{}'})).status,403)
 reply=await api('versions',{action:'remove',version:saved},id)
 assert.ok(!reply.versions.some(x=>x.version===saved))

 // A relink takes a version first. Media that only a version refers to is still listed as missing after a restore.
 fs.renameSync(p.join(media,green.id),p.join(home,'kept-green.mp4'))
 data=await api('state',undefined,id)
 data.name='Trước liên kết'
 data=await save(data)
 const before=(await list()).length
 const replacement=await clip('white',3)
 await api('projects',{action:'relink',id,source:green.id,replacement:replacement.id})
 const after=await list()
 assert.equal(after.length,before+1)
 assert.equal((await api('state',undefined,id)).clips[0].id,replacement.id)
 const old=await api('versions',{action:'restore',version:after[0].version},id)
 assert.equal((await api('state',undefined,old.id)).clips[0].id,green.id)
 const missing=(await api('projects')).projects.find(x=>x.id===old.id).missing
 assert.deepEqual(missing,[green.id])
 // Cleaning the cache never removes a source file.
 const storage=await api('storage')
 await api('storage',{token:storage.token})
 assert.ok(fs.existsSync(p.join(media,blue.id)))
 fs.renameSync(p.join(home,'kept-green.mp4'),p.join(media,green.id))

 // A version folder that cannot be written must not lose the save.
 const {id:blocked}=await api('projects',{action:'create',name:'Kẹt'})
 fs.writeFileSync(p.join(home,'Projects',blocked+'.versions'),'x')
 let other=await api('state',undefined,blocked)
 other.assets=[blue];other.clips=[{id:blue.id,start:0,end:1,title:'',volume:1,fx:'',lines:[]}]
 await api('save',other,blocked)
 other=await api('state',undefined,blocked)
 other.name='Vẫn lưu'
 await api('save',other,blocked)
 assert.equal((await api('state',undefined,blocked)).name,'Vẫn lưu')
 await assert.rejects(api('versions',{action:'save'},blocked))

 // Old project files without the new folders, and an archived project.
 await stop();await launch()
 assert.ok((await api('versions',undefined,id)).versions.length)
 await api('projects',{action:'archive',id:blocked})
 await assert.rejects(api('versions',{action:'save'},blocked),/khôi phục/)
 await assert.rejects(api('templates',{action:'save',name:'x'},blocked),/khôi phục/)

 // Templates.
 assert.deepEqual((await api('templates')).templates,[])
 data=await api('state',undefined,id)
 data.clips=[{id:blue.id,start:0,end:2,title:'Riêng tư',volume:1,fx:'',lines:[{s:0,e:1,t:'lời nói'}],trans:{type:'fade',duration:.3}},{id:green.id,start:0,end:2,title:'',volume:1,fx:'mono',lines:[]}]
 data.assets=[blue,green,logo,music]
 data=await save(data)
 let templates=(await api('templates',{action:'save',name:' Vlog ngắn ',text:false},id)).templates
 assert.equal(templates.length,1)
 const [template]=templates
 assert.deepEqual([template.name,template.ratio,template.slots.length,template.layers,template.missing],['Vlog ngắn','16:9',2,2,0])
 assert.deepEqual(template.slots,[{length:2,source:2},{length:2,source:2}])
 const stored=fs.readFileSync(p.join(home,'Templates',template.id+'.json'),'utf8')
 for(const secret of ['Riêng tư','lời nói','Xin chào',blue.id])assert.ok(!stored.includes(secret),secret)
 templates=(await api('templates',{action:'rename',id:template.id,name:'Vlog 2 cảnh'})).templates
 assert.equal(templates[0].name,'Vlog 2 cảnh')
 fs.writeFileSync(p.join(home,'Templates',randomUUID()+'.json'),'{broken')
 assert.equal((await api('templates')).templates.length,1)

 const use=(videos,extra)=>api('templates',{action:'use',id:template.id,videos:videos.map(({id,name})=>({id,name})),...extra},id)
 await assert.rejects(use([logo]),/chỉ nhận video/)
 await assert.rejects(use([music]),/chỉ nhận video/)
 await assert.rejects(use([]),/Chọn từ 1/)
 await assert.rejects(use([{id:'../../Project.json',name:'x'}]),/Tên tệp không hợp lệ/)
 await assert.rejects(use([{id:randomUUID()+'.mp4',name:'x'}]),/không còn trên máy/)
 for(const bad of ['../Project','../../x',null,randomUUID()])await assert.rejects(api('templates',{action:'use',id:bad,videos:[{id:blue.id}]}),/Không tìm thấy mẫu/)
 await assert.rejects(api('templates',{action:'remove',id:'../Project'}),/Không tìm thấy mẫu/)
 assert.ok(fs.existsSync(p.join(home,'Projects','default.json')))

 assert.equal((await api('state',undefined,(await use([green])).id)).clips.length,1)
 const both=await api('state',undefined,(await use([green],{mode:'repeat'})).id)
 assert.equal(both.clips.length,2)
 assert.deepEqual(both.layers.map(l=>l.text),[undefined,'Nhập chữ'])
 const result=await use([green,short],{name:'Video mới'})
 assert.equal(result.shortened,1)
 assert.equal(result.cut,2)
 const fresh=await api('state',undefined,result.id)
 assert.equal(fresh.name,'Video mới')
 assert.deepEqual(fresh.clips.map(c=>[c.id,c.title,c.lines.length]),[[green.id,'',0],[short.id,'',0]])
 assert.ok(Math.abs(fresh.clips[1].end-1)<.05)
 assert.deepEqual(fresh.layers.map(l=>[l.kind,l.duration]),[['image',3]])
 assert.deepEqual((await api('queue',undefined,result.id)).items,[])

 // The new project really renders: 3 seconds, green then yellow, with the red logo and the music.
 await api('run',{mode:'merge',clips:fresh.clips,opt:{...fresh.opt,layers:fresh.layers,multitrack:true}},result.id)
 let status
 for(;;){
  await new Promise(ok=>setTimeout(ok,200))
  status=await api('status',undefined,result.id)
  if(!status.busy)break
 }
 assert.equal(status.error,undefined)
 const out=p.join(home,'Renders',status.result[0])
 const length=+execFileSync(tool('ffprobe'),['-v','error','-show_entries','format=duration','-of','csv=p=0',out]).toString()
 assert.ok(Math.abs(length-3)<.15,'length '+length)
 const pixel=(time,x,y)=>[...execFileSync(tool('ffmpeg'),['-v','error','-ss',String(time),'-i',out,'-frames:v','1','-vf','crop=2:2:'+x+':'+y,'-pix_fmt','rgb24','-f','rawvideo','-'])].slice(0,3)
 const [r,g,b]=pixel(.5,100,400)
 assert.ok(g>90&&r<60&&b<60,'green '+[r,g,b])
 const late=pixel(2.6,100,400)
 // The second slot is black and white, so the yellow video comes out as a light grey.
 assert.ok(late[0]>180&&Math.abs(late[0]-late[1])<8&&Math.abs(late[1]-late[2])<8,'grey '+late)
 const corner=pixel(.5,1024,144)
 assert.ok(corner[0]>180&&corner[1]<60&&corner[2]<60,'logo '+corner)
 // The template's music (900 Hz) is in the mix; the videos only carry 440 Hz.
 const report=spawnSync(tool('ffmpeg'),['-v','info','-i',out,'-vn','-af','bandpass=f=900:width_type=h:w=20,volumedetect','-f','null','-']).stderr.toString()
 const level=+/mean_volume: (-?[\d.]+)/.exec(report)[1]
 assert.ok(level>-45,'music '+level)

 // Missing template media is reported, and the project made from the template can relink it.
 fs.renameSync(p.join(media,logo.id),p.join(home,'kept-logo.png'))
 assert.equal((await api('templates')).templates[0].missing,1)
 const lacking=await use([blue])
 assert.deepEqual((await api('projects')).projects.find(x=>x.id===lacking.id).missing,[logo.id])
 const other2={...await api('import/png',fs.readFileSync(p.join(home,'logo.png')))}
 await api('projects',{action:'relink',id:lacking.id,source:logo.id,replacement:other2.id})
 assert.equal((await api('state',undefined,lacking.id)).layers[0].id,other2.id)
 assert.deepEqual((await api('templates',{action:'remove',id:template.id})).templates,[])
 assert.equal(fs.existsSync(p.join(home,'Templates',template.id+'.json')),false)
})

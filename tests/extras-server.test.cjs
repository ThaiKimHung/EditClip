'use strict'
// Light copies, the cache setting, the version and separating voice and music through the real service.
const fs=require('node:fs'),p=require('node:path'),os=require('node:os')
const {spawn,execFileSync}=require('node:child_process'),{once}=require('node:events')
const test=require('node:test'),assert=require('node:assert/strict')
const {tool}=require('../src/server/platform.cjs')
const models=['vocals','accompaniment'].map(x=>p.resolve(__dirname,'../ai/separate',x+'.fp16.onnx'))

test('the new routes of the service',{timeout:240000},async t=>{
 const home=fs.mkdtempSync(p.join(os.tmpdir(),'lumacut-extras-'))
 fs.mkdirSync(p.join(home,'tmp-old123'))
 const past=new Date(Date.now()-3*864e5);fs.utimesSync(p.join(home,'tmp-old123'),past,past)
 const child=spawn(process.execPath,[p.join(__dirname,'../src/server/server.cjs'),'--test'],{env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','pipe']})
 child.stderr.resume()
 t.after(async()=>{
  const closed=once(child,'close');child.kill();await closed
  fs.rmSync(home,{recursive:true,force:true,maxRetries:3})
 })
 const url=String((await once(child.stdout,'data'))[0]).trim()
 assert.ok(!fs.existsSync(p.join(home,'tmp-old123')),'left over job folders go at start')
 const post=(path,data)=>fetch(url+path,{method:'POST',headers:{origin:url.slice(0,-1)},body:data instanceof Buffer?data:JSON.stringify(data)})
 const api=async(path,data)=>{
  const res=data===undefined?await fetch(url+path):await post(path,data)
  if(!res.ok)throw Error(await res.text())
  return res.json()
 }
 const wait=async(done,ask)=>{for(;;){const r=await ask();if(done(r))return r;await new Promise(ok=>setTimeout(ok,200))}}
 assert.equal((await api('ping')).version,require('../src/server/update.cjs').version)
 assert.equal((await api('storage')).cacheDays,0)
 assert.deepEqual(await api('settings',{cacheDays:7}),{cacheDays:7})
 assert.equal((await api('storage')).cacheDays,7)
 assert.equal((await post('settings',{cacheDays:8})).status,400)

 const file=p.join(home,'big.mp4')
 execFileSync(tool('ffmpeg'),['-v','error','-f','lavfi','-i','testsrc2=s=2560x1440:r=30','-f','lavfi','-i','sine','-t','1','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-c:a','aac',file],{windowsHide:true})
 const {id}=await api('import/mp4',fs.readFileSync(file))
 const get=async suffix=>{const r=await fetch(url+'file/'+id+suffix);return {type:r.headers.get('content-type'),size:(await r.arrayBuffer()).byteLength}}
 const whole=(await get('')).size
 assert.equal((await get('?proxy=1')).size,whole,'without a copy the original is sent')
 await wait(r=>r.ready.includes(id),()=>api('proxy',{ids:[id]}))
 const light=await get('?proxy=1')
 assert.equal(light.type,'video/mp4')
 assert.equal(light.size,fs.statSync(p.join(home,'Media',id+'.proxy.mp4')).size)
 assert.equal((await get('')).size,whole)
 assert.equal((await post('proxy',{ids:['../x']})).status,400)
 assert.equal((await fetch(url+'proxy',{method:'POST',body:'{}'})).status,404,'only the page may ask')

 if(!models.every(fs.existsSync)){
  await api('run',{mode:'stems',id,offset:0,length:1})
  const r=await wait(r=>!r.busy,()=>api('status'))
  assert.equal(r.error,'Thiếu mô hình tách giọng. Xem ai/separate/README.md.')
 }
})

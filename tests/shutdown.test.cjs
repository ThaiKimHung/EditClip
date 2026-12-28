'use strict'
// "Tắt web" ends the service with code 0 and in time, also after a model has worked in it and with a connection open.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path'),os=require('node:os'),net=require('node:net')
const {spawn}=require('node:child_process'),{once}=require('node:events')
const needs=require('./needs.cjs'),folder=p.join(__dirname,'../ai/voice/vieneu')

async function service(t){
 const home=fs.mkdtempSync(p.join(os.tmpdir(),'luma-down-'))
 const child=spawn(process.execPath,[p.join(__dirname,'../src/server/server.cjs'),'--test'],{env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','pipe']})
 let errors=''
 child.stderr.on('data',s=>errors+=s)
 const closed=once(child,'close')
 t.after(async()=>{child.kill('SIGKILL');await closed;fs.rmSync(home,{recursive:true,force:true,maxRetries:3})})
 const url=String((await once(child.stdout,'data'))[0]).trim()
 const api=async(path,body)=>{
  const res=await fetch(url+path,body===undefined?{}:{method:'POST',headers:{origin:url.slice(0,-1)},body:Buffer.isBuffer(body)?body:JSON.stringify(body)})
  if(!res.ok)throw Error(await res.text())
  return res.json()
 }
 // A page that holds its connection: a request that never ends.
 const held=()=>{
  const {port}=new URL(url),socket=net.connect(+port,'127.0.0.1',()=>socket.write('POST /save HTTP/1.1\r\nHost: 127.0.0.1:'+port+'\r\nOrigin: http://127.0.0.1:'+port+'\r\nContent-Length: 10\r\n\r\n{'))
  socket.on('error',()=>{});t.after(()=>socket.destroy())
  return once(socket,'connect')
 }
 const end=async()=>{
  const from=Date.now()
  assert.equal(await api('shutdown',{}),true)
  const [code,signal]=await closed
  assert.deepEqual([code,signal],[0,null],errors)
  assert.ok(Date.now()-from<4000,(Date.now()-from)+' ms')
 }
 return {api,held,end}
}

test('the service ends with code 0 while connections are open',{timeout:60000},async t=>{
 const s=await service(t)
 await s.held();await s.api('ping')
 await s.end()
})

test('the service ends with code 0 after a model has worked in it',{timeout:240000,skip:needs(...needs.clone)},async t=>{
 const s=await service(t)
 const {id}=await s.api('import/m4a',fs.readFileSync(p.join(folder,'samples/minh-triet.m4a')))
 await s.api('run',{mode:'studio',action:'clone',name:'An',consent:true,id})
 for(;;){
  const job=await s.api('status')
  assert.equal(job.error,undefined)
  if(!job.busy){assert.ok(job.result?.id,JSON.stringify(job));break}
  await new Promise(ok=>setTimeout(ok,300))
 }
 await s.end()
})

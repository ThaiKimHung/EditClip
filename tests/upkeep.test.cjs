'use strict'
// Cache that cleans itself, leftover job folders and the check for a new version.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const resources=require('../src/server/resources.cjs'),update=require('../src/server/update.cjs')

const id=n=>'12345678-1234-1234-1234-12345678901'+n+'.mp4'
function setup(t){
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'luma-upkeep-'))
 t.after(()=>fs.rmSync(home,{recursive:true,force:true}))
 for(const sub of ['Media','Renders','Projects'])fs.mkdirSync(path.join(home,sub))
 const file=name=>path.join(home,name)
 const put=(name,days=0)=>{
  fs.writeFileSync(file(name),'x')
  const at=new Date(Date.now()-days*864e5)
  fs.utimesSync(file(name),at,at)
 }
 return {home,file,put}
}

test('the setting is off by default and a broken file is the default',t=>{
 const {home,file}=setup(t),api=resources({home,busy:()=>false})
 assert.equal(api.storage().cacheDays,0)
 assert.deepEqual(api.change({cacheDays:30}),{cacheDays:30})
 assert.equal(api.storage().cacheDays,30)
 for(const bad of [1,'7',-7,undefined])assert.throws(()=>api.change({cacheDays:bad}),/không hợp lệ/)
 assert.equal(api.storage().cacheDays,30)
 for(const text of ['{','null','{"cacheDays":"7"}','{"cacheDays":5}']){
  fs.writeFileSync(file('Settings.json'),text)
  assert.equal(api.storage().cacheDays,0,text)
 }
})

test('only old unused cache goes; media, exports and projects stay',t=>{
 const {home,file,put}=setup(t)
 let running=false
 const api=resources({home,busy:()=>running})
 const old=['Media/'+id(1),'Media/'+id(1)+'.jpg','Media/'+id(1)+'.notes.json','Media/'+id(1)+'.vi.words-v1.json.new','Renders/clip.mp4','Projects/default.json']
 const stale=['Media/'+id(1)+'.features-v3.json','Media/'+id(1)+'.proxy.mp4']
 const kept=['Media/'+id(2)+'.features-v3.json','Media/'+id(3)+'.features-v3.json']
 for(const name of [...old,...stale])put(name,40)
 put('Media/'+id(2),40);put('Media/'+id(3),40)
 put(kept[0],40);put(kept[1],2)
 const all=[...old,...stale,...kept]
 const there=()=>all.filter(name=>fs.existsSync(file(name)))
 api.expire()
 assert.deepEqual(there(),all,'off')
 api.change({cacheDays:30})
 running=true;api.expire()
 assert.deepEqual(there(),all,'not while something runs')
 running=false;api.expire(new Set([id(2)]))
 assert.deepEqual(there(),[...old,...kept],'a waiting job keeps its cache')
 api.change({cacheDays:7});api.expire()
 assert.deepEqual(there(),[...old,kept[1]])
})

test('a job or preview that uses a source keeps its cache, without changing when it was written',t=>{
 const {home,file,put}=setup(t),api=resources({home,busy:()=>false})
 const a='Media/'+id(1)+'.features-v3.json',b='Media/'+id(2)+'.features-v3.json'
 put('Media/'+id(1),40);put('Media/'+id(2),40);put(a,40);put(b,40)
 const written=fs.statSync(file(a)).mtimeMs
 resources.used(home,{clips:[{id:id(1)}]})
 assert.ok(Math.abs(fs.statSync(file(a)).mtimeMs-written)<1)
 api.change({cacheDays:30});api.expire()
 assert.ok(fs.existsSync(file(a))&&!fs.existsSync(file(b)))
 assert.doesNotThrow(()=>resources.used(path.join(home,'missing'),id(1)))
})

test('job folders left for more than a day are removed',t=>{
 const {home,file}=setup(t),api=resources({home,busy:()=>false})
 const age=(name,days)=>{const at=new Date(Date.now()-days*864e5);fs.utimesSync(file(name),at,at)}
 for(const name of ['tmp-old123','tmp-new123','tmp-keepme-too','other'])fs.mkdirSync(file(name))
 fs.writeFileSync(file('tmp-old123/raw.bin'),'x');fs.writeFileSync(file('tmp-abc123'),'a file')
 for(const name of ['tmp-old123','tmp-keepme-too','other','tmp-abc123'])age(name,2)
 age('tmp-new123',.5)
 api.sweep()
 assert.deepEqual(['tmp-old123','tmp-new123','tmp-keepme-too','other','tmp-abc123'].map(x=>fs.existsSync(file(x))),[false,true,true,true,true])
})

test('the check for a new version',async()=>{
 const page='https://github.com/ThaiKimHung/EditClip/releases/tag/v9'
 const answer=(status,body)=>async()=>({status,ok:status<300,json:async()=>body})
 const state=async get=>(await update.check(get)).state
 let asked
 const found=await update.check(async(url,init)=>{asked={url,init};return answer(200,{tag_name:'v1.0.0',html_url:page})()})
 assert.deepEqual(found,{state:'newer',current:update.version,latest:'v1.0.0',url:page})
 assert.equal(asked.url,'https://api.github.com/repos/ThaiKimHung/EditClip/releases/latest')
 assert.deepEqual(asked.init.headers,{'User-Agent':'LumaCut'})
 assert.ok(asked.init.signal instanceof AbortSignal&&!('body' in asked.init))
 assert.equal(await state(answer(200,{tag_name:'v'+update.version,html_url:page})),'latest')
 assert.equal(await state(answer(200,{tag_name:'v0.1',html_url:page})),'latest')
 assert.equal(await state(answer(404)),'none')
 assert.equal(await state(answer(403)),'offline')
 assert.equal(await state(async()=>{throw TypeError('fetch failed')}),'offline')
 assert.equal(await state(async()=>({status:200,ok:true,json:async()=>{throw Error('not json')}})),'offline')
 for(const bad of [{tag_name:'v9',html_url:'https://evil.example/ThaiKimHung/EditClip/'},{tag_name:'v9',html_url:'https://github.com/ThaiKimHung/EditClip/../../x/y'},{tag_name:'v9',html_url:'javascript:alert(1)'},{tag_name:'<img>',html_url:page},{}])
  assert.equal(await state(answer(200,bad)),'none',JSON.stringify(bad))
 assert.ok(update.newer('1.0.0','1.0.0-preview')&&update.newer('v0.10','0.9-preview')&&!update.newer('1.0.0-rc','1.0.0')&&!update.newer('0.9.0','0.9'))
})

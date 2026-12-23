'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),p=require('node:path')
const resources=require('../src/server/resources.cjs')

test('cleanup is limited to unchanged analysis files and blocked during processing',t=>{
 const home=fs.mkdtempSync(p.join(os.tmpdir(),'luma-resource-'))
 t.after(()=>fs.rmSync(home,{recursive:true,force:true}))
 for(const sub of ['Media','Projects','Renders','tmp-abcd12'])fs.mkdirSync(p.join(home,sub))
 const src='Media/12345678-1234-1234-1234-123456789012.mp4'
 const keep=[src,src+'.jpg',src+'.unknown.json',src+'.vi.words-v1.json.new','Renders/clip.mp4','Queue.json','Projects/default.json','Projects/default.mp4','tmp-abcd12/raw.bin']
 const cache=['vi.words-v1.json','vi.words-v2.json','features-v3.json','focus-v7-5-1.000-2.000.json','silence2-0.000-2.000.json','en.words-v1.json.part-600','features-v2.json','focus-v6-5-1.000-2.000.json','silence1-0.000-2.000.json','123456789abcdef0.e5','123456789abcdef0.post.json','123456789abcdef01234.titles.json'].map(s=>src+'.'+s)
 for(const file of [...keep,...cache])fs.writeFileSync(p.join(home,file),'x')
 let running=true
 const api=resources({home,busy:()=>running})
 const info=api.storage()
 assert.equal(info.cache,12)
 assert.equal(info.temp,3)
 assert.equal(info.renders,1)
 assert.equal(info.sources,3)
 assert.throws(()=>api.clean(info),/tác vụ/)
 running=false
 fs.appendFileSync(p.join(home,cache[0]),'y')
 assert.throws(()=>api.clean(info),/thay đổi/)
 assert.equal(api.storage().entries.length,12)
 assert.equal(api.clean({...api.storage(),entries:keep}).cache,0)
 for(const file of keep)assert.equal(fs.readFileSync(p.join(home,file),'utf8'),'x')
})

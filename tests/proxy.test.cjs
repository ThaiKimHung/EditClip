'use strict'
// "Bản xem nhẹ": a small copy with every frame at its own time, counted and cleaned as cache.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {execFileSync}=require('node:child_process'),{randomUUID}=require('node:crypto')
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-light-'))
test.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))
const {media,ff,probe}=require('../src/server/engine.cjs'),{tool}=require('../src/server/platform.cjs')
const proxies=require('../src/server/proxy.cjs'),resources=require('../src/server/resources.cjs'),{large}=require('../src/web/proxy.js')

const info=(file,...args)=>JSON.parse(execFileSync(tool('ffprobe'),['-v','error',...args,'-of','json',file],{windowsHide:true,maxBuffer:1e8}))
const frames=file=>info(file,'-select_streams','v:0','-show_entries','frame=pts_time,key_frame').frames
const streams=file=>info(file,'-show_entries','stream=codec_type,codec_name,width,height,pix_fmt,start_time').streams
let busy=false
const light=proxies({home,media,probe,ff,busy:()=>busy})
// Frames that come at uneven times, as phones record them.
async function video(size,ext='mp4'){
 const id=randomUUID()+'.'+ext
 await ff(['-f','lavfi','-i','testsrc2=s='+size+':r=30:d=2','-f','lavfi','-i','sine=frequency=440:d=2','-vf',"select='not(eq(mod(n\\,5)\\,2))'",'-fps_mode','vfr',
  ...(ext==='webm'?['-c:v','libvpx-vp9','-deadline','realtime','-cpu-used','8','-c:a','libopus']:['-c:v','libx264','-preset','ultrafast','-c:a','aac']),media(id)])
 return id
}
async function make(id){
 light.want([id])
 await light.done()
 return light.file(id)
}

test('only large or HEVC videos get a copy',()=>{
 assert.ok(large({video:true,w:2560,h:1440}))
 assert.ok(large({video:true,w:1080,h:2400}))
 assert.ok(large({video:true,w:640,h:360,codec:'hevc'}))
 for(const m of [{video:true,w:1920,h:1080},{video:true,w:3840,h:2160,alpha:true},{video:true,image:true,w:4000,h:3000},{video:false}])assert.ok(!large(m),JSON.stringify(m))
})

test('the copy keeps every frame, its time and the length, and only its size is smaller',async()=>{
 for(const [size,wide,high,ext] of [['2560x1440',960,540,'mp4'],['1440x2560',540,960,'mp4'],['2002x1126',960,540,'webm'],['320x180',320,180,'mp4']]){
  const id=await video(size,ext),out=await make(id),name=size+' '+ext
  const [picture,sound]=streams(out)
  assert.deepEqual([picture.codec_name,picture.pix_fmt,picture.width,picture.height,sound.codec_name],['h264','yuv420p',wide,high,'aac'],name)
  const a=frames(media(id)),b=frames(out)
  assert.equal(b.length,a.length,name)
  // WebM keeps its times in milliseconds.
  b.forEach((f,i)=>assert.ok(Math.abs(f.pts_time-a[i].pts_time)<.0015,name+' frame '+i+': '+f.pts_time+' for '+a[i].pts_time))
  assert.ok(Math.abs((await probe(out)).len-(await probe(media(id))).len)<.06,name+' length')
  const keys=b.flatMap((f,i)=>f.key_frame?[i]:[])
  assert.ok(keys.every((k,i)=>!i||k-keys[i-1]<=15),name+' key frames '+keys)
  assert.throws(()=>media(path.basename(out)),/không hợp lệ/,'a copy is not media')
 }
 assert.deepEqual(fs.readdirSync(home).filter(x=>x.startsWith('tmp-')),[])
})

test('one copy at a time, none while a job runs, and a failure is told once',async()=>{
 const first=await video('2560x1440'),second=await video('2560x1440'),broken=randomUUID()+'.mp4'
 fs.writeFileSync(media(broken),'not a video')
 busy=true
 assert.deepEqual(light.want([first,second]),{ready:[],making:null,failed:[]})
 busy=false
 assert.equal(light.want([first,second]).making,first)
 assert.equal(light.want([second,first]).making,first)
 await light.done()
 assert.deepEqual(light.want([first]).ready,[first])
 light.want([broken]);await light.done()
 assert.deepEqual(light.want([broken]),{ready:[],making:null,failed:[broken]})
 assert.throws(()=>light.want(['../x.mp4']),/không hợp lệ/)
 assert.throws(()=>light.want('x'),/không hợp lệ/)
 assert.equal(light.want([second]).making,second)
 const done=light.done()
 light.stop();await done
 assert.ok(!fs.existsSync(light.file(second)))
 assert.deepEqual(fs.readdirSync(home).filter(x=>x.startsWith('tmp-')),[])
})

test('copies are counted as cache and cleaned, the sources stay',async()=>{
 const id=await video('2560x1440')
 await make(id)
 const api=resources({home,busy:()=>false}),before=api.storage()
 const entry=before.entries.find(x=>x.name===id+'.proxy.mp4')
 assert.ok(entry&&before.cache>=entry.size)
 api.clean(before)
 assert.ok(fs.existsSync(media(id))&&!fs.existsSync(light.file(id)))
})

'use strict'
// Animated WebP: frames are laid on the canvas as browsers do it, hostile files are refused without leaving anything
// behind, and the service turns the file into an ordinary video, repeating a short loop when asked to.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path'),os=require('node:os')
const {execFileSync,spawn}=require('node:child_process'),{once}=require('node:events')
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(p.join(os.tmpdir(),'luma-webp-test-'))
const temp=p.join(home,'temp');fs.mkdirSync(temp);process.env.TMPDIR=process.env.TMP=process.env.TEMP=temp
const {ff,probe}=require('../src/server/engine.cjs'),{tool}=require('../src/server/platform.cjs')
const webp=require('../src/server/webp.cjs'),{animation}=require('../src/shared/stickers.js')
test.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))

const file=name=>p.join(home,name)
const codec=['-c:v','libvpx-vp9','-pix_fmt','yuva420p','-auto-alt-ref','0','-deadline','good','-cpu-used','4','-b:v','0','-crf','4']
// A still WebP of w x h pixels, each given by paint(x,y) as [r,g,b,a].
function still(w,h,paint,lossless=true){
 const raw=Buffer.alloc(w*h*4)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)raw.set(paint(x,y),(y*w+x)*4)
 return execFileSync(tool('ffmpeg'),['-v','error','-f','rawvideo','-pix_fmt','rgba','-s',w+'x'+h,'-i','pipe:0','-c:v','libwebp',...(lossless?['-pix_fmt','bgra','-lossless','1']:['-quality','95']),'-f','webp','pipe:1'],{input:raw})
}
const solid=(w,h,color,lossless)=>still(w,h,()=>color,lossless)
const put=(name,data)=>{fs.writeFileSync(file(name),data);return file(name)}
// Every frame of a video as RGBA.
function decoded(path,w,h){
 const raw=execFileSync(tool('ffmpeg'),['-v','error',...(path.endsWith('.webm')?['-c:v','libvpx-vp9']:[]),'-i',path,'-fps_mode','passthrough','-f','rawvideo','-pix_fmt','rgba','pipe:1'],{maxBuffer:1<<28})
 return Array.from({length:raw.length/(w*h*4)},(_,i)=>raw.subarray(i*w*h*4,(i+1)*w*h*4))
}
const at=(frame,w,x,y)=>[...frame.subarray((y*w+x)*4,(y*w+x)*4+4)]
const near=(got,want,label)=>assert.ok(want[3]===0?got[3]<8:got.every((v,i)=>Math.abs(v-want[i])<14),label+': '+got+' want '+want)

const red=[220,30,30,255],green=[30,200,30,128],blue=[30,30,220,128],white=[240,240,240,255]
const composed=()=>animation(64,48,[
 {file:solid(64,48,red),ms:100},
 {file:solid(20,10,green),x:10,y:6,w:20,h:10,ms:40,blend:true,dispose:true},
 {file:solid(16,16,blue),x:40,y:20,w:16,h:16,ms:60},
 // Lossy, so with an ALPH chunk, and its left half see-through.
 {file:still(16,8,x=>x<8?[0,0,0,0]:white,false),x:0,y:40,w:16,h:8,ms:40,blend:true}
])

test('frames are placed, blended and disposed of, at their own times',{timeout:60000},async()=>{
 const anim=webp.read(put('composed.webp',composed()))
 assert.deepEqual([anim.width,anim.height,anim.frames.length,anim.alpha],[64,48,4,true])
 await webp.video(anim,file('composed.webm'),{ff,work:{},codec})
 const made=decoded(file('composed.webm'),64,48),mixed=[125,115,30,255]
 // 100, 40, 60 and 40 ms at 50 frames a second.
 assert.equal(made.length,12)
 const want=(n,x,y,color)=>near(at(made[n],64,x,y),color,'frame '+n+' at '+x+','+y)
 want(0,20,11,red);want(4,48,28,red)
 want(5,20,11,mixed);want(6,2,2,red)
 // The green rectangle is cleared after its time, and blue replaces the red with its own transparency.
 want(7,20,11,[0,0,0,0]);want(7,48,28,blue);want(9,48,28,blue);want(9,2,2,red)
 want(10,3,44,red);want(11,12,44,white);want(11,48,28,blue)
 assert.equal(fs.readdirSync(temp).length,0)
})

test('an opaque animation has no transparency, and times of 10 ms or less last 100 ms',{timeout:60000},async()=>{
 const anim=webp.read(put('opaque.webp',animation(33,21,[{file:solid(33,21,red),ms:0},{file:solid(33,21,white),ms:10},{file:solid(33,21,red),ms:11}])))
 assert.deepEqual([anim.alpha,anim.frames.map(f=>f.ms)],[false,[100,100,11]])
 await webp.video(anim,file('opaque.mp4'),{ff,work:{},codec:['-c:v','libx264','-pix_fmt','yuv420p']})
 const m=await probe(file('opaque.mp4'))
 // 60 frames a second at most: 6 + 6 + 1.
 assert.deepEqual([m.w,m.h,Math.round(m.len*60)],[32,20,13])
 assert.deepEqual([webp.rate([{ms:40}]),webp.rate([{ms:60000}]),webp.rate([{ms:33},{ms:34}])],[[1000,40],[300000,60000],[60,1]])
})

test('a damaged or lying file is refused with a plain message',{timeout:60000},async()=>{
 const good=Buffer.from(composed()),frame={file:solid(2,2,red),ms:40}
 const changed=fn=>{const b=Buffer.from(good);fn(b);return b}
 const anmf=good.indexOf('ANMF'),vp8l=good.indexOf('VP8L')
 assert.ok(anmf>0&&vp8l>0&&good.indexOf('ALPH')>0,'the test file has both kinds of frame')
 const bad={
  cut:good.subarray(0,good.length>>1),
  'short header':good.subarray(0,20),
  'long chunk':changed(b=>b.writeUInt32LE(0xfffffff0,anmf+4)),
  'long riff':changed(b=>b.writeUInt32LE(good.length,4)),
  'frame outside':changed(b=>b.writeUIntLE(40,anmf+8,3)),
  'wrong frame size':changed(b=>b.writeUIntLE(30,anmf+14,3)),
  'no bitstream':changed(b=>b.write('JUNK',vp8l)),
  'bad bitstream':changed(b=>b[vp8l+8]=0),
  'no frames':animation(8,8,[])
 }
 for(const [name,data] of Object.entries(bad))assert.throws(()=>webp.read(put('bad.webp',data)),/bị hỏng|cắt dở/,name)
 assert.throws(()=>webp.read(put('bad.webp',changed(b=>b.writeUIntLE(4096,24,3)))),/quá lớn/,'wide canvas')
 assert.throws(()=>webp.read(put('bad.webp',animation(2,2,Array(2001).fill(frame)))),/quá lớn/,'too many frames')
 assert.throws(()=>webp.read(put('bad.webp',animation(2,2,[{...frame,ms:600001}]))),/quá lớn/,'too long')
 const huge=webp.read(put('bad.webp',animation(2560,1440,[{...frame,w:2,h:2,ms:599983},{...frame,w:2,h:2,ms:17}])))
 await assert.rejects(webp.video(huge,file('huge.webm'),{ff,work:{},codec}),/quá lớn/,'too many pixels')
 // A header that is right with a body that is not.
 const rotten=webp.read(put('bad.webp',changed(b=>b.fill(255,vp8l+13,vp8l+8+b.readUInt32LE(vp8l+4)))))
 await assert.rejects(webp.video(rotten,file('rotten.webm'),{ff,work:{},codec}),/bị hỏng/)
 assert.equal(fs.readdirSync(temp).length,0)
})

test('cancelling stops the work and leaves no files of it',{timeout:60000},async()=>{
 const one=solid(1280,720,red),anim=webp.read(put('long.webp',animation(1280,720,Array(600).fill({file:one,ms:100}))))
 const work={},start=Date.now()
 setTimeout(()=>{work.cancel=true;work.child?.kill()},700)
 await assert.rejects(webp.video(anim,file('long.webm'),{ff,work,codec}),/Đã hủy/)
 assert.ok(Date.now()-start<15000)
 assert.equal(fs.readdirSync(temp).length,0)
})

test('the service makes a video of an animated WebP and keeps a still one a picture',{timeout:120000},async t=>{
 const child=spawn(process.execPath,[p.join(__dirname,'../src/server/server.cjs'),'--test'],{env:process.env,windowsHide:true,stdio:['ignore','pipe','pipe']})
 child.stderr.resume()
 t.after(async()=>{const closed=once(child,'close');child.kill();await closed})
 const url=String((await once(child.stdout,'data'))[0]).trim()
 const upload=(data,query='')=>fetch(url+'import/webp'+query,{method:'POST',headers:{origin:url.slice(0,-1)},body:data})
 const media=()=>fs.readdirSync(p.join(home,'Media')),path=id=>p.join(home,'Media',id)
 // A square that is on the left for half a second and on the right for the other half.
 const half=x=>({file:solid(20,20,white),x,y:10,w:20,h:20,ms:500})
 const loop=animation(100,40,[{file:solid(100,40,[0,0,0,0]),ms:40},half(10),{file:solid(100,40,[0,0,0,0]),ms:40},half(70)])
 const m=await (await upload(loop,'?fill=12')).json()
 assert.ok(m.id.endsWith('.webm')&&m.alpha&&m.video&&!m.image&&!m.a&&m.w===100&&m.h===40,JSON.stringify(m))
 // 1.08 s repeated 12 times.
 assert.ok(Math.abs(m.len-12.96)<.06,String(m.len))
 assert.ok(media().includes(m.id+'.jpg'))
 const frames=decoded(path(m.id),100,40),n=frames.length/12
 // 40 and 500 ms give 50 frames a second.
 assert.equal(n,54)
 for(const i of [1,30])for(const x of [20,80])assert.deepEqual(at(frames[i+11*n],100,x,20),at(frames[i],100,x,20),'the last repeat is the first one')
 near(at(frames[10],100,20,20),white,'left');near(at(frames[10],100,80,20),[0,0,0,0],'right is see-through')
 // Without fill the loop is played once.
 const once1=await (await upload(loop)).json()
 assert.ok(Math.abs(once1.len-1.08)<.02,String(once1.len))
 const plain=await (await upload(animation(40,40,[{file:solid(40,40,red),ms:100},{file:solid(40,40,white),ms:100}]))).json()
 assert.ok(plain.id.endsWith('.mp4')&&!plain.alpha&&plain.codec==='h264',JSON.stringify(plain))
 const picture=await (await upload(solid(40,30,red))).json()
 assert.ok(picture.id.endsWith('.webp')&&picture.image&&picture.w===40,JSON.stringify(picture))
 // Its encoder would need gigabytes: the header is enough to refuse it.
 const huge=Buffer.from(animation(100,40,[half(10)]));huge.writeUIntLE(4095,24,3);huge.writeUIntLE(1023,27,3)
 const before=media().sort()
 const refused=await upload(huge);assert.ok(!refused.ok);assert.match(await refused.text(),/quá lớn/)
 for(const data of [loop.subarray(0,loop.length-9),Buffer.from('RIFF\x04\0\0\0WEBP','latin1')]){
  const res=await upload(data)
  assert.ok(!res.ok)
  assert.match(await res.text(),/ảnh WebP|WebP động/)
 }
 assert.deepEqual(media().sort(),before)
 assert.equal(fs.readdirSync(temp).filter(x=>x.startsWith('luma-webp-')).length,0)
})

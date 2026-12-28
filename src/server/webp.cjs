'use strict'
// Animated WebP, which FFmpeg cannot read. The RIFF container is read here, FFmpeg decodes each frame as a still
// WebP, and the frames are laid on the canvas as browsers do it and fed to FFmpeg as a video of a constant rate.
const fs=require('node:fs'),os=require('node:os'),p=require('node:path'),{spawn}=require('node:child_process')
const {tool}=require('./platform.cjs')
// The file is not trusted: these bound memory, disk and time. The encoder needs about 1.5 GB for a
// see-through frame of that area. pixels is the total of all frames of the video.
const MAX={file:100e6,side:4096,area:2560*1440,frames:2000,seconds:600,pixels:15e9}
const broken=()=>Error('Tệp WebP động bị hỏng hoặc bị cắt dở.')
const tooBig=()=>Error('Ảnh WebP động quá lớn. Mỗi khung hình tối đa bằng 2560×1440 điểm ảnh, tối đa 2000 khung hình và 10 phút.')

// Whether the file says at its start that it moves.
function animated(file){
 const head=Buffer.alloc(21),fd=fs.openSync(file,'r')
 try{fs.readSync(fd,head,0,21,0)}finally{fs.closeSync(fd)}
 return head.toString('latin1',0,4)==='RIFF'&&head.toString('latin1',8,16)==='WEBPVP8X'&&!!(head[20]&2)
}
function chunks(buf){
 const out=[]
 for(let i=0;i+8<=buf.length;){
  const size=buf.readUInt32LE(i+4)
  if(size>buf.length-i-8)throw broken()
  out.push({type:buf.toString('latin1',i,i+4),data:buf.subarray(i+8,i+8+size),whole:buf.subarray(i,i+8+size+(size&1))})
  i+=8+size+(size&1)
 }
 return out
}
// The size the bitstream itself gives, which is what a decoder will allocate.
function bitstream({type,data}){
 if(type==='VP8 '){
  if(data.length<10||data.readUIntBE(3,3)!==0x9d012a)throw broken()
  return {w:data.readUInt16LE(6)&0x3fff,h:data.readUInt16LE(8)&0x3fff}
 }
 if(data.length<5||data[0]!==0x2f)throw broken()
 const bits=data.readUInt32LE(1)
 return {w:(bits&0x3fff)+1,h:(bits>>>14&0x3fff)+1,alpha:!!(bits>>>28&1)}
}
const u24=(b,i)=>b.readUIntLE(i,3)
function read(file){
 if(fs.statSync(file).size>MAX.file)throw Error('Ảnh WebP động tối đa 100 MB.')
 const buf=fs.readFileSync(file)
 if(buf.length<12||buf.toString('latin1',0,4)!=='RIFF'||buf.toString('latin1',8,12)!=='WEBP'||buf.readUInt32LE(4)+8>buf.length)throw broken()
 const all=chunks(buf.subarray(12,buf.readUInt32LE(4)+8)),head=all[0]
 if(head?.type!=='VP8X'||head.data.length<10)throw broken()
 const width=u24(head.data,4)+1,height=u24(head.data,7)+1
 if(width>MAX.side||height>MAX.side||width*height>MAX.area)throw tooBig()
 const frames=[]
 let total=0
 for(const {type,data} of all){
  if(type!=='ANMF')continue
  if(data.length<16)throw broken()
  const x=u24(data,0)*2,y=u24(data,3)*2,w=u24(data,6)+1,h=u24(data,9)+1
  if(x+w>width||y+h>height)throw broken()
  const inner=chunks(data.subarray(16)),image=inner.find(c=>c.type==='VP8 '||c.type==='VP8L')
  if(!image)throw broken()
  const size=bitstream(image)
  if(size.w!==w||size.h!==h)throw broken()
  const mask=image.type==='VP8 '&&inner.find(c=>c.type==='ALPH')
  // Browsers show a frame of 10 ms or less for 100 ms.
  const ms=u24(data,12)>10?u24(data,12):100
  total+=ms
  frames.push({x,y,w,h,ms,image,mask,opaque:!mask&&!size.alpha,blend:!(data[15]&2),dispose:!!(data[15]&1)})
  if(frames.length>MAX.frames||total>MAX.seconds*1000)throw tooBig()
 }
 if(!frames.length)throw broken()
 // Whether any picture of the video can be see-through, as far as the headers tell.
 const covers=(a,b)=>a.x<=b.x&&a.y<=b.y&&a.x+a.w>=b.x+b.w&&a.y+a.h>=b.y+b.h
 const first=frames[0]
 const alpha=!(first.opaque&&covers(first,{x:0,y:0,w:width,h:height}))||frames.some((f,i)=>{
  const next=frames[i+1]
  return i>0&&!f.blend&&!f.opaque||f.dispose&&!!next&&!(next.opaque&&covers(next,f))
 })
 return {width,height,frames,alpha}
}

// The frame as a WebP file of its own.
function still({w,h,image,mask}){
 const parts=[image.whole]
 if(mask){
  const x=Buffer.alloc(18)
  x.write('VP8X');x.writeUInt32LE(10,4);x[8]=0x10;x.writeUIntLE(w-1,12,3);x.writeUIntLE(h-1,15,3)
  parts.unshift(x,mask.whole)
 }
 // An odd last chunk may come without its padding byte.
 if(image.whole.length&1)parts.push(Buffer.alloc(1))
 const riff=Buffer.from('RIFF0000WEBP')
 riff.writeUInt32LE(4+parts.reduce((n,b)=>n+b.length,0),4)
 return Buffer.concat([riff,...parts])
}
// Frames as RGBA buffers, in order. One FFmpeg decodes a batch of them, small enough to keep on disk.
async function* decode(frames,{ff,dir,work}){
 for(let from=0;from<frames.length;){
  let to=from,area=0
  do area+=frames[to].w*frames[to++].h
  while(to<frames.length&&to-from<48&&area+frames[to].w*frames[to].h<=1<<23)
  const batch=frames.slice(from,to)
  batch.forEach((f,i)=>fs.writeFileSync(p.join(dir,i+'.webp'),still(f)))
  try{
   await ff([...batch.flatMap((f,i)=>['-i',i+'.webp']),...batch.flatMap((f,i)=>['-map',i+':v','-frames:v','1','-sws_flags','accurate_rnd+full_chroma_int','-f','rawvideo','-pix_fmt','rgba',i+'.raw'])],dir,work)
  }catch(e){throw work.cancel?e:broken()}
  for(const [i,f] of batch.entries()){
   const rgba=fs.readFileSync(p.join(dir,i+'.raw'))
   if(rgba.length!==f.w*f.h*4)throw broken()
   yield rgba
  }
  from=to
 }
}
function draw(canvas,width,f,rgba){
 for(let row=0;row<f.h;row++){
  let to=((f.y+row)*width+f.x)*4,from=row*f.w*4
  if(!f.blend||f.opaque){rgba.copy(canvas,to,from,from+f.w*4);continue}
  for(const end=from+f.w*4;from<end;from+=4,to+=4){
   const a=rgba[from+3]
   if(a===255)rgba.copy(canvas,to,from,from+4)
   else if(a){
    const under=canvas[to+3]*(255-a)/255,out=a+under
    for(let c=0;c<3;c++)canvas[to+c]=(rgba[from+c]*a+canvas[to+c]*under)/out+.5
    canvas[to+3]=out+.5
   }
  }
 }
}

const gcd=(a,b)=>b?gcd(b,a%b):a
// Frames a second as a fraction: exact for the times of the file, from 5 to 60.
function rate(frames){
 const step=frames.reduce((g,f)=>gcd(f.ms,g),0),k=Math.ceil(step/200)
 return 1000*k/step>60?[60,1]:[1000*k,step]
}
// Writes the video to `out`, with `codec` as the arguments of its encoder. A video shorter than `fill` seconds
// repeats until it lasts that long.
async function video(anim,out,{ff,work,codec,fill=0}){
 const {width,height,frames}=anim,[num,den]=rate(frames)
 let at=0,done=0
 const times=frames.map(f=>{const end=Math.round((at+=f.ms)*num/den/1000),n=end-done;done=end;return n})
 if(!done)done=times[times.length-1]=1
 const loops=Math.max(1,Math.ceil(fill*num/den/done))
 if(done*loops*width*height>MAX.pixels)throw tooBig()
 const dir=fs.mkdtempSync(p.join(os.tmpdir(),'luma-webp-'))
 let child,closed
 try{
  const once=loops>1?p.join(dir,'once'+p.extname(out)):out
  child=spawn(tool('ffmpeg'),['-hide_banner','-nostdin','-loglevel','error','-y','-protocol_whitelist','file,pipe','-f','rawvideo','-pix_fmt','rgba','-s',width+'x'+height,'-framerate',num+'/'+den,'-i','pipe:0',
   '-vf','scale='+Math.max(2,width-width%2)+':'+Math.max(2,height-height%2),...codec,once],{windowsHide:true,stdio:['pipe','ignore','pipe']})
  let said=''
  child.stderr.on('data',d=>said=(said+d).slice(-650))
  child.stdin.on('error',()=>{})
  closed=new Promise((ok,no)=>{child.on('error',no).on('close',code=>code===0?ok():no(Error(said||'ffmpeg lỗi '+code)))})
  closed.catch(()=>{})
  // Asked to end, FFmpeg would still wait for the rest of the pipe: it has to be killed outright.
  const stop={kill:()=>child.kill('SIGKILL')}
  const canvas=Buffer.alloc(width*height*4)
  let i=0
  for await(const rgba of decode(frames,{ff,dir,work})){
   const f=frames[i]
   draw(canvas,width,f,rgba)
   work.child=stop
   for(let n=times[i];n>0;n--){
    if(work.cancel)throw Error('Đã hủy')
    // The write has to end before the canvas changes again.
    if(await new Promise(ok=>child.stdin.write(canvas,ok))){await closed;throw broken()}
   }
   if(f.dispose)for(let row=0;row<f.h;row++){const from=((f.y+row)*width+f.x)*4;canvas.fill(0,from,from+f.w*4)}
   i++
  }
  work.child=stop
  child.stdin.end()
  await closed
  if(work.cancel)throw Error('Đã hủy')
  // The encoded loop is copied, not encoded again.
  if(loops>1)await ff(['-stream_loop',String(loops-1),'-i',once,'-c','copy','-movflags','+faststart',out],dir,work)
 }catch(e){
  throw work.cancel?Error('Đã hủy'):e
 }finally{
  if(child){child.kill('SIGKILL');await closed.catch(()=>{})}
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})
 }
}
module.exports={animated,read,video,rate}

'use strict'
const fs=require('node:fs'),p=require('node:path'),{spawn}=require('node:child_process'),{randomUUID}=require('node:crypto')
const {root,media,probe,ff}=require('./engine.cjs')
const {tool}=require('./platform.cjs'),{clock}=require('./clock.cjs')
function processVideo(args,job){
 const child=spawn(tool('ffmpeg'),['-nostdin','-v','error','-protocol_whitelist','file,pipe',...args],{windowsHide:true})
 let message=''
 child.stderr.on('data',d=>message=(message+d).slice(-800))
 child.stdin.on('error',()=>{})
 const done=new Promise((ok,no)=>{
  child.on('error',no)
  child.on('close',code=>code!==0||job?.cancel?no(Error(job?.cancel?'Đã hủy':message||'Không đọc được tệp')):ok())
 })
 done.catch(()=>{})
 return {child,done}
}
async function collect(args){
 const {child,done}=processVideo([...args,'pipe:1'])
 const chunks=[]
 for await(const chunk of child.stdout)chunks.push(chunk)
 await done
 return Buffer.concat(chunks)
}
const cached=new Map(),waiting=[]
let running=0
async function sample(id,time,cover=false){
 const path=media(id),key=id+':'+time
 if(!cover&&cached.has(key))return cached.get(key)
 const work=(async()=>{
  if(running>=2)await new Promise(resolve=>waiting.push(resolve))
  running++
  try{
   if(time!==null){
    const t=Math.max(0,Number(time)||0)
    return await collect(['-ss',String(t),'-i',path,'-frames:v','1','-vf',cover?'scale=1920:1920:force_original_aspect_ratio=decrease':'scale=150:-2','-q:v',cover?'2':'5','-c:v','mjpeg','-f','image2pipe'])
   }
   const meta=await probe(path)
   if(!meta.a)return []
   const data=await collect(['-i',path,'-vn','-af',clock(1000),'-ac','1','-ar','1000','-f','s16le'])
   const peaks=[],step=Math.max(2,Math.ceil(data.length/2400)*2)
   for(let i=0;i<data.length;i+=step){
    let peak=0
    for(let j=i;j<Math.min(data.length,i+step);j+=2)peak=Math.max(peak,Math.abs(data.readInt16LE(j)))
    peaks.push(peak/32768)
   }
   return peaks
  }finally{running--;waiting.shift()?.()}
 })()
 if(cover)return work
 cached.set(key,work)
 if(cached.size>240)cached.delete(cached.keys().next().value)
 try{return await work}catch(e){cached.delete(key);throw e}
}
const pixels=320*320
async function mask(session,rgb,ort){
 const values=new Float32Array(3*pixels),mean=[.485,.456,.406],std=[.229,.224,.225]
 for(let c=0;c<3;c++)for(let i=0;i<pixels;i++)values[c*pixels+i]=(rgb[i*3+c]/255-mean[c])/std[c]
 const result=await session.run({[session.inputNames[0]]:new ort.Tensor('float32',values,[1,3,320,320])})
 const data=result[session.outputNames[0]].data
 const alpha=Buffer.alloc(pixels)
 for(let i=0;i<pixels;i++)alpha[i]=Math.round(255*Math.min(1,Math.max(0,data[i])))
 for(const tensor of Object.values(result))tensor.dispose()
 return alpha
}
async function cutout(spec,job){
 const source=media(spec.id),m=await probe(source)
 if(!m.video)throw Error('Chọn video hoặc ảnh')
 const image=!!m.image,id=randomUUID()+(image?'.png':'.webm'),file=media(id)
 const start=image?0:Math.max(0,Number(spec.offset)||0),duration=Math.min(m.len-start,Number(spec.length)||m.len)
 if(!(duration>0))throw Error('Mốc cắt không hợp lệ')
 job.status='Nạp mô hình tách nền'
 const ort=require('onnxruntime-node')
 const session=await ort.InferenceSession.create(p.join(root,'ai','u2netp.onnx'),{intraOpNumThreads:4})
 const input=image?['-i',source]:['-ss',String(start),'-t',String(duration),'-i',source]
 const dec=processVideo([...input,'-an','-vf','fps=30,scale=320:320','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],job)
 const w=image?m.w:2*Math.ceil(m.w/2),h=image?m.h:2*Math.ceil(m.h/2)
 const enc=processVideo([...input,'-f','rawvideo','-pix_fmt','gray','-s','320x320','-r','30','-i','pipe:0','-filter_complex',
  '[0:v]fps=30,scale='+w+':'+h+'[base];[1:v]scale='+w+':'+h+'[a];[base][a]alphamerge=shortest=1[out]','-map','[out]',
  ...(image?['-frames:v','1','-pix_fmt','rgba']:['-map','0:a?','-c:a','libopus','-c:v','libvpx-vp9','-pix_fmt','yuva420p','-auto-alt-ref','0','-deadline','realtime','-cpu-used','5','-b:v','0','-crf','28']),file],job)
 job.child={kill:()=>{dec.child.kill();enc.child.kill()}}
 let frame=0,raw=Buffer.alloc(0)
 try{
  for await(const part of dec.child.stdout){
   raw=Buffer.concat([raw,part])
   while(raw.length>=pixels*3){
    if(job.cancel)throw Error('Đã hủy')
    job.status='Tách nền AI · '+(++frame)+' / '+(image?1:Math.ceil(duration*30))
    const alpha=await mask(session,raw,ort)
    await new Promise((ok,no)=>enc.child.stdin.write(alpha,e=>e?no(e):ok()))
    raw=raw.subarray(pixels*3)
   }
  }
  enc.child.stdin.end()
  await Promise.all([dec.done,enc.done])
  await ff(['-i',file,'-frames:v','1','-vf','scale=300:-2',file+'.jpg'],root,job)
  return {...await probe(file),id,alpha:true}
 }catch(e){
  dec.child.kill();enc.child.kill()
  await Promise.allSettled([dec.done,enc.done])
  fs.rmSync(file,{force:true});fs.rmSync(file+'.jpg',{force:true})
  throw e
 }finally{await session.release()}
}
module.exports={cutout,sample}

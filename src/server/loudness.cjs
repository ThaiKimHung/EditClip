'use strict'
const fs=require('node:fs'),p=require('node:path')
const targets=[-14,-16,-23]
// Anything quieter is treated as silence; raising it would only blow up hiss.
const silence=-60
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x)).toFixed(2)
// ebur128 reports through metadata on stdout; the last value of each key covers the whole file.
function read(out){
 const last=key=>{
  const name='lavfi.r128.'+key+'=',at=out.lastIndexOf(name)
  return at<0?NaN:parseFloat(out.slice(at+name.length,at+name.length+24))
 }
 return {I:last('I'),LRA:last('LRA'),TP:20*Math.log10(last('true_peak'))}
}
// Two-pass EBU R128 normalisation of done.mp4 in the job folder. The picture is copied.
module.exports=async function loudness({opt,dir,j,ff,probe}){
 const target=Number(opt.loudness)
 if(!targets.includes(target))return
 const source=p.join(dir,'done.mp4'),meta=await probe(source,j)
 if(!meta.a)return
 async function measure(file){
  return read(await ff(['-i',file,'-map','0:a:0','-af','ebur128=metadata=1:peak=true,ametadata=print:file=-','-f','null','-'],dir,j))
 }
 j.status='Đang đo độ to âm thanh'
 const before=await measure('done.mp4')
 if(!(before.I>silence))return
 const encode=filter=>ff(['-i','done.mp4','-map','0:v:0?','-map','0:a:0','-c:v','copy','-af',filter+',aresample=48000,atrim=duration='+meta.len,'-ar','48000','-c:a','aac','-b:a','192k','-movflags','+faststart','loud.mp4'],dir,j)
 j.status='Đang cân âm lượng theo chuẩn đã chọn'
 await encode('loudnorm=I='+target+':TP=-1.5:LRA='+clamp((before.LRA||0)+1,11,50)+':measured_I='+clamp(before.I,-99,0)+':measured_LRA='+clamp(before.LRA||0,0,99)+':measured_TP='+clamp(before.TP,-99,99)+':measured_thresh='+clamp(before.I-10,-99,0)+':linear=true')
 let after=await measure('loud.mp4')
 // Sharp peaks can leave loudnorm far from the target. Then use plain gain with a true peak limiter.
 for(let gain=target-before.I,tries=0;Math.abs(after.I-target)>.7&&tries<3;tries++){
  await encode('volume='+clamp(gain,-60,60)+'dB,aresample=192000,alimiter=limit=0.8:attack=5:release=50:level=false:latency=1')
  after=await measure('loud.mp4')
  gain+=target-after.I
 }
 fs.renameSync(p.join(dir,'loud.mp4'),source)
}
module.exports.read=read

'use strict'
// The one place that chooses video encoders for the main track and the layers, and writes the other export formats.
const Track=require('../shared/track.js')
// The graphics cards in the order they are tried: NVIDIA, Intel, AMD.
const vendors={nvenc:'NVIDIA NVENC',qsv:'Intel QSV',amf:'AMD AMF'}
const hardware=(codec,cq)=>{
 const q=String(cq)
 return [['-c:v',codec+'_nvenc','-preset','p4','-cq',q,'-b:v','0'],
  // Only the H.264 encoder of Intel has the look_ahead switch.
  ['-c:v',codec+'_qsv','-preset','medium','-global_quality',q,...(codec==='h264'?['-look_ahead','0']:[])],
  ['-c:v',codec+'_amf','-rc','cqp','-qp_i',q,'-qp_p',q]]
}
// FFmpeg's own vp8 and vp9 decoders drop transparency.
const alphaDecoder=codec=>['-c:v',codec==='vp8'?'libvpx':'libvpx-vp9']
// stage: 'preview' is a fast draft, 'intermediate' is encoded again later and so stays near lossless, 'final' is delivered.
function profile(opt={},stage='final'){
 if(stage==='preview')return {cpu:['-c:v','libx264','-preset','ultrafast','-crf','28'],audio:'160k',tag:[]}
 if(stage==='intermediate')return {hw:hardware('h264',12),cpu:['-c:v','libx264','-preset','ultrafast','-crf','12'],audio:'320k',tag:[]}
 const {codec,quality}=Track.output(opt)
 if(codec==='hevc'){
  const q={small:30,standard:23,high:19}[quality],tag=['-tag:v','hvc1']
  return {hw:hardware('hevc',q).map(x=>[...x,...tag]),cpu:['-c:v','libx265','-preset','veryfast','-crf',String(q),'-x265-params','log-level=error',...tag],audio:'160k',tag}
 }
 const q={small:26,standard:19,high:16}[quality]
 return {hw:hardware('h264',q),cpu:['-c:v','libx264','-preset','veryfast','-crf',String(q)],audio:'160k',tag:[]}
}
// Messages the hardware encoder writes itself, or that FFmpeg writes when an encoder cannot be opened.
// A broken filter graph produces neither.
const hardwareError=/\[(h264|hevc)_(nvenc|qsv|amf) @|Error while opening encoder|Unknown encoder/
const probes=new WeakMap()
// Encodes two blank frames to learn whether the hardware encoder works at this size.
async function usable({ff,dir,j,w,h},args,again){
 const known=probes.get(j)||new Map(),key=args.join(' ')+w+'x'+h
 probes.set(j,known)
 if(!again&&known.has(key))return known.get(key)
 let ok=true
 try{await ff(['-f','lavfi','-i','color=s='+w+'x'+h,'-frames:v','2',...args,'-pix_fmt','yuv420p','-f','null','-'],dir,j)}
 catch(e){if(j.cancel)throw e;ok=false}
 known.set(key,ok)
 return ok
}
// Calls run(videoArgs) with the hardware encoder of the first vendor that works, otherwise the CPU. Other failures are
// reported as they are instead of rendering a second time. Returns true when the hardware encoder made the file.
async function encode(where,choice,run,onFallback){
 const {j}=where
 if(choice.hw&&j.gpu!==false){
  for(const args of choice.hw){
   // Clips are joined by stream copy, so the vendor that worked first is kept for the whole job.
   const name=vendors[String(args[1]).split('_')[1]]
   if(j.encoder&&j.encoder!==name||!await usable(where,args))continue
   j.encoder=name
   try{await run(args);j.gpu=true;return true}
   catch(e){if(j.cancel||!hardwareError.test(e.message)&&await usable(where,args,true))throw e}
   break
  }
  j.gpu=false
  onFallback?.()
 }
 await run(choice.cpu)
 return false
}
const webmQuality={small:40,standard:32,high:26}
// Turns the finished done.mp4 into another format and returns the new file name.
async function convert(ff,dir,j,format,opt){
 const name='done.'+format
 if(format==='webm')j.status='Nén video WebM (VP9)'
 const args=format==='gif'?['-t',String(Track.gifSeconds),'-i','done.mp4','-vf','fps=12,scale=480:-2:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse','-loop','0']
  :format==='mov'?['-i','done.mp4','-map','0','-c','copy','-movflags','+faststart']
  :format==='webm'?['-i','done.mp4','-c:v','libvpx-vp9','-row-mt','1','-deadline','good','-cpu-used','4','-crf',String(webmQuality[Track.output(opt).quality]),'-b:v','0','-pix_fmt','yuv420p','-c:a','libopus','-b:a','128k']
  :['-i','done.mp4','-vn',...(format==='mp3'?['-c:a','libmp3lame','-b:a','192k']:['-c:a','pcm_s16le'])]
 await ff([...args,name],dir,j)
 return name
}
module.exports={profile,encode,convert,hardwareError,hardware,alphaDecoder}

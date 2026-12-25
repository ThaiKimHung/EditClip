'use strict'
const fs=require('node:fs'),path=require('node:path')
const {num}=require('../shared/motion.js')
const {lights}=require('../shared/moves.js')
const exporter=require('./export.cjs')
const text=require('./layers/text.cjs'),visual=require('./layers/visual.cjs'),sound=require('./layers/sound.cjs'),adjust=require('./layers/adjust.cjs')
// The size the filters receive. Phone videos and photos may carry a note to turn them, which decoding applies
// and probe does not report, so one decoded frame is asked.
async function decoded(file,{ff,dir,j}){
 await ff(['-i',file,'-frames:v','1','-pix_fmt','yuv444p','-f','yuv4mpegpipe','size.y4m'],dir,j)
 const head=fs.readFileSync(path.join(dir,'size.y4m')).toString('latin1',0,80)
 fs.rmSync(path.join(dir,'size.y4m'))
 return [+/ W(\d+)/.exec(head)[1],+/ H(\d+)/.exec(head)[1]]
}
// Draws the layers over base.mp4. Each kind of layer is built by its own module in layers/.
// With audio layers only, base.mp4 already has the final picture and it is copied.
module.exports=async function composite({layers,w,h,fps,total,dir,j,ff,media,probe,choice=exporter.profile()}){
 const args=['-i','base.mp4'],graph=[],tracks=[],picture=layers.some(l=>l.kind!=='audio')
 let input=1,video='[0:v]'
 const since=lights(layers)
 j.status='Ghép các lớp hình, chữ và âm thanh'
 for(const [i,l] of layers.entries()){
  const at=num(l.at,0,total),d=num(l.duration,.001,total-at),speed=num(l.speed,.25,4,1)
  // No media of its own: it filters what has been drawn up to here.
  if(l.kind==='adjust'){video=adjust({l,i,video,at,d,total,w,h,fps,dir,media,graph,since:since[i]});continue}
  const image=l.kind==='image'
  let src,scale
  if(['text','subtitle'].includes(l.kind))({src,scale}=await text({l,i,d,w,h,fps,dir,j,ff}))
  else{
   if(!['video','image','audio'].includes(l.kind))throw Error('Loại lớp không hợp lệ')
   const file=media(l.id),meta=await probe(file)
   if(image!==!!meta.image)throw Error('Loại tệp của lớp không phù hợp')
   const decoder=l.alpha&&file.endsWith('.webm')?['-c:v','libvpx-vp9']:[]
   args.push(...(image?['-loop','1','-framerate',String(fps)]:['-ss',String(num(l.offset,0,meta.len))]),'-t',String(image?d:d*speed),...decoder,'-protocol_whitelist','file,pipe','-i',file)
   const index=input++
   if(meta.a&&!l.muted){
    const label='[sound'+i+']'
    graph.push('['+index+':a]'+sound.layer({l,at,d,speed})+label)
    tracks.push({l,label,at,d})
   }
   if(l.kind==='audio')continue
   // Only a layer that would be far larger than the frame needs to know which way the source is turned.
   const size=visual.huge(l,meta.w,meta.h,w,h)||visual.huge(l,meta.h,meta.w,w,h)?await decoded(file,{ff,dir,j}):undefined
   src=visual.picture({l,i,index,image,speed,w,h,d,fps,size,dir,media,graph})
  }
  video=visual.place({l,i,src,scale,video,at,d,w,h,fps,graph})
 }
 if(picture)graph.push(video+'fps='+fps+'[outv]')
 graph.push(...sound.mix(tracks))
 fs.writeFileSync(path.join(dir,'layers.txt'),graph.join(';\n'))
 const encode=codec=>ff([...args,'-/filter_complex','layers.txt','-map',picture?'[outv]':'0:v','-map','[outa]','-t',String(total),...codec,...(picture?['-pix_fmt','yuv420p']:[]),'-c:a','aac','-b:a','160k','-movflags','+faststart','done.mp4'],dir,j)
 if(!picture)return encode(['-c:v','copy',...choice.tag])
 await exporter.encode({ff,dir,j,w,h},choice,encode)
}

'use strict'
const fs=require('node:fs'),path=require('node:path')
const {num}=require('../shared/motion.js')
const text=require('./layers/text.cjs'),visual=require('./layers/visual.cjs'),sound=require('./layers/sound.cjs')
// Draws the layers over base.mp4. Each kind of layer is built by its own module in layers/.
module.exports=async function composite({layers,w,h,fps,total,dir,j,ff,media,probe}){
 const args=['-i','base.mp4'],graph=[],tracks=[]
 let input=1,video='[0:v]'
 j.status='Ghép các lớp hình, chữ và âm thanh'
 for(const [i,l] of layers.entries()){
  const at=num(l.at,0,total),d=num(l.duration,.001,total-at),speed=num(l.speed,.25,4,1)
  const image=l.kind==='image'
  let src
  if(['text','subtitle'].includes(l.kind))src=text({l,i,d,w,h,fps,dir})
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
   src=visual.picture({l,i,index,image,speed,w,h,d,fps,dir,media,graph})
  }
  video=visual.place({l,i,src,video,at,d,w,h,fps,graph})
 }
 graph.push(video+'fps='+fps+'[outv]')
 graph.push(...sound.mix(tracks))
 fs.writeFileSync(path.join(dir,'layers.txt'),graph.join(';\n'))
 const encode=codec=>ff([...args,'-/filter_complex','layers.txt','-map','[outv]','-map','[outa]','-t',String(total),...codec,'-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-movflags','+faststart','done.mp4'],dir,j)
 if(j.gpu!==false){
  try{return await encode(['-c:v','h264_nvenc','-preset','p4','-cq','19','-b:v','0'])}
  catch(error){if(j.cancel)throw error;j.gpu=false}
 }
 await encode(['-c:v','libx264','-preset','veryfast','-crf','19'])
}

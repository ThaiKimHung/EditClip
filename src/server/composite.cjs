'use strict'
const fs=require('node:fs'),path=require('node:path')
const {num}=require('../shared/motion.js')
const {lights}=require('../shared/moves.js')
const Ramp=require('../shared/ramp.js')
const exporter=require('./export.cjs'),{warp}=require('./effects.cjs')
const text=require('./layers/text.cjs'),visual=require('./layers/visual.cjs'),sound=require('./layers/sound.cjs'),adjust=require('./layers/adjust.cjs')
// The size the filters receive. Phone videos and photos may carry a note to turn them, which decoding applies
// and probe does not report, so one decoded frame is asked.
async function decoded(file,{ff,dir,j}){
 await ff(['-i',file,'-frames:v','1','-pix_fmt','yuv444p','-f','yuv4mpegpipe','size.y4m'],dir,j)
 const head=fs.readFileSync(path.join(dir,'size.y4m')).toString('latin1',0,80)
 fs.rmSync(path.join(dir,'size.y4m'))
 return [+/ W(\d+)/.exec(head)[1],+/ H(\d+)/.exec(head)[1]]
}
// What is see-through takes the colour next to it. A compound stores colour at half size and may be scaled when it is
// used, and either would draw the black under it into its edges.
// lut has to stay in grey, or it would change one of the three colours only.
function bleed(video,graph){
 graph.push(video+'format=gbrap,split=3[solid][spread][cover]','[spread]premultiply=inplace=1,gblur=sigma=2:planes=15,unpremultiply=inplace=1,format=gbrp[around]',
  '[cover]alphaextract,split[whole][shown]',"[shown]format=gray,lut=c0='if(val,255,0)',format=gray,format=gbrp[where]",'[solid]format=gbrp[own]','[around][own][where]maskedmerge[colour]','[colour][whole]alphamerge[bled]')
 return '[bled]'
}
// What the first d seconds of a layer with a speed curve need: `used` seconds of its file after `from`, the curve in playing
// order for its sound, and the filters that bring its frames to their time. Nothing when it has none.
function curved(raw,d,fps){
 const ramp=Ramp.clean(raw.ramp)
 if(!ramp)return
 const l={...raw,ramp,offset:num(raw.offset,0,1e7,0),speed:num(raw.speed,.25,4,1),duration:num(raw.duration,.001,1e7)}
 const span=l.duration*l.speed,all=Ramp.along(l),play=l.reverse?Ramp.curve(Ramp.mirror(ramp),span,l.duration):all
 const used=Math.min(span,play.src(d)),skip=l.reverse?span-used:0,rate=',fps='+fps+':start_time=0'
 let timing='settb=AVTB,'+warp(all,'PTS*TB'+(skip?'+'+skip.toFixed(9):''))+rate
 // Backwards the frames are first put on their time as if they played forwards, ending on a whole frame, and then turned
 // around. Turning them first would lose where in the source each one was.
 if(l.reverse){
  const n=Math.ceil(d*fps-1e-6)
  timing=timing.replace(rate,',setpts=PTS+('+(n/fps-l.duration).toFixed(9)+')/TB'+rate+',tpad=stop_mode=clone:stop='+n+',trim=end_frame='+n+',reverse')
 }
 return {l,from:l.offset+skip,used,play:{...play,length:d},timing}
}
// Draws the layers over base.mp4. Each kind of layer is built by its own module in layers/.
// With audio layers only, base.mp4 already has the final picture and it is copied.
// A compound clip is drawn on a see-through `base` instead, and `alpha` says how to write it.
// Clips keep the colour tags of their files, and FFmpeg would start the graph anew where these change in base.mp4,
// losing frames.
module.exports=async function composite({layers,w,h,fps,total,dir,j,ff,media,probe,choice=exporter.profile(),base=['-reinit_filter','0','-i','base.mp4'],alpha}){
 const args=[...base],graph=[],tracks=[],picture=!!alpha||layers.some(l=>l.kind!=='audio')
 let input=1,video='[0:v]'
 const light=lights(layers)
 j.status='Ghép các lớp hình, chữ và âm thanh'
 for(const [i,l] of layers.entries()){
  const at=num(l.at,0,total),d=num(l.duration,.001,total-at),speed=num(l.speed,.25,4,1)
  // No media of its own: it filters what has been drawn up to here.
  if(l.kind==='adjust'){
   // On a see-through canvas one that only changes colours gets the colours alone, and what is see-through stays so.
   const tint=alpha&&adjust.tints(l)
   if(tint){graph.push(video+'split[group'+i+'a][group'+i+'b]','[group'+i+'b]alphaextract[stencil'+i+']','[group'+i+'a]format=yuv420p[flat'+i+']');video='[flat'+i+']'}
   video=adjust({l,i,video,at,d,total,w,h,fps,dir,media,graph,light:light[i],alpha:alpha&&!tint})
   if(tint){graph.push(video+'[stencil'+i+']alphamerge[whole'+i+']');video='[whole'+i+']'}
   continue
  }
  const image=l.kind==='image'
  let src,scale
  if(['text','subtitle'].includes(l.kind))({src,scale}=await text({l,i,d,w,h,fps,dir,j,ff}))
  else{
   if(!['video','image','audio'].includes(l.kind))throw Error('Loại lớp không hợp lệ')
   const file=media(l.id),meta=await probe(file)
   if(image!==!!meta.image)throw Error('Loại tệp của lớp không phù hợp')
   // The file itself says whether it is transparent: an imported one has no mark in older projects.
   const decoder=(meta.alpha||l.alpha)&&file.endsWith('.webm')?exporter.alphaDecoder(meta.codec):[]
   const curve=image?undefined:curved(l,d,fps)
   const opened=[...(image?['-loop','1','-framerate',String(fps)]:['-ss',String(num(curve?curve.from:l.offset,0,meta.len))]),'-t',String(image?d:curve?num(curve.used,.001,1e7):d*speed),...decoder,'-protocol_whitelist','file,pipe','-i',file]
   // The stretched sound of a curve is a file of its own, beside the one with the picture.
   const own=!!curve&&!!meta.a&&!l.muted,heard=own?await sound.curved({l,i,curve:curve.play,used:curve.used,input:opened,ff,dir,j}):opened
   const index=input
   if(!own||l.kind!=='audio'){args.push(...opened);input++}
   if(meta.a&&!l.muted){
    const label='[sound'+i+']',row=curve?.l||l
    if(own){args.push(...heard);input++}
    const boost=l.level===true?await sound.level({l:row,d,speed,input:heard,ready:own,ff,dir,j}):[]
    graph.push('['+(own?input-1:index)+':a]'+sound.layer({l:row,at,d,speed,boost,ready:own})+label)
    tracks.push({l,label,at,d})
   }
   if(l.kind==='audio')continue
   // Only a layer that would be far larger than the frame, or has a drawn mask, needs to know which way the source is turned.
   const size=visual.sized(l,meta,w,h)?await decoded(file,{ff,dir,j}):undefined
   src=visual.picture({l,i,index,image,alpha:meta.alpha,speed,timing:curve?.timing,w,h,d,fps,size,dir,media,graph})
  }
  video=visual.place({l,i,src,scale,video,at,d,w,h,fps,graph,alpha:!!alpha})
 }
 if(alpha)video=bleed(video,graph)
 if(picture)graph.push(video+'fps='+fps+'[outv]')
 graph.push(...sound.mix(tracks))
 fs.writeFileSync(path.join(dir,'layers.txt'),graph.join(';\n'))
 if(alpha)return ff([...args,'-/filter_complex','layers.txt','-map','[outv]','-map','[outa]','-t',String(total),...alpha],dir,j)
 const encode=codec=>ff([...args,'-/filter_complex','layers.txt','-map',picture?'[outv]':'0:v','-map','[outa]','-t',String(total),...codec,...(picture?['-pix_fmt','yuv420p']:[]),'-c:a','aac','-b:a','160k','-movflags','+faststart','done.mp4'],dir,j)
 if(!picture)return encode(['-c:v','copy',...choice.tag])
 await exporter.encode({ff,dir,j,w,h},choice,encode)
}

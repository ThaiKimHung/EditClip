'use strict'
const fs=require('node:fs'),path=require('node:path')
function num(value,low,high,fallback=low){
 return Number.isFinite(+value)?+Math.max(low,Math.min(high,+value)).toFixed(6):fallback
}
// Local time starts at zero even for an overlay placed in the middle of a project.
function curve(layer,prop,min,max,base,clock='t'){
 const normal=num(layer[prop],min,max,base)
 const points=new Map()
 for(const k of layer.keys||[])points.set(num(k.t,0,layer.duration),num(k[prop],min,max,normal))
 const keys=[...points].sort((a,b)=>a[0]-b[0])
 if(!keys.length)return String(normal)
 let expr=String(keys[0][1])
 for(let i=1;i<keys.length;i++){
  const [a,v]=keys[i-1],[b,u]=keys[i]
  if(v!==u)expr+='+'+(u-v)+'*clip(('+clock+'-'+a+')/('+b+'-'+a+'),0,1)'
 }
 return expr
}
module.exports=async function composite({layers,w,h,fps,total,dir,j,ff,media,probe}){
 const args=['-i','base.mp4'],graph=[],audio=['[0:a]']
 let input=1,video='[0:v]'
 j.status='Ghép các lớp hình, chữ và âm thanh'
 for(const [i,l] of layers.entries()){
  const at=num(l.at,0,total),d=num(l.duration,.001,total-at),speed=num(l.speed,.25,4,1)
  const image=l.kind==='image',text=['text','subtitle'].includes(l.kind)
  const local='(t-'+at+')'
  let src,meta
  if(text){
   const content=String(l.text??'')
   fs.writeFileSync(path.join(dir,'label'+i+'.txt'),content)
   const lines=content.split(/\r?\n/).length
   const ch=Math.min(h*2,Math.ceil(h*Math.min(.3,Math.max(l.scale||.07,...(l.keys||[]).map(k=>Number(k.scale)||0)))*lines*1.8/2)*2+24)
   const font=curve(l,'scale',.01,.3,.07)
   const box=l.kind==='subtitle'?':box=1:boxcolor=black@0.72:boxborderw=6':''
   src='color=black@0:s='+w+'x'+ch+':r='+fps+':d='+d+',format=rgba,drawtext=fontfile=arialbd.ttf:textfile=label'+i+'.txt:expansion=none:fontcolor=white:shadowcolor=black:shadowx=2:shadowy=2:fontsize=\'('+font+')*'+h+'\':x=(w-text_w)/2:y=(h-text_h)/2'+box
   if(!fs.existsSync(path.join(dir,'arialbd.ttf')))fs.copyFileSync(path.join(process.env.WINDIR,'Fonts','arialbd.ttf'),path.join(dir,'arialbd.ttf'))
  }else{
   if(!['video','image','audio'].includes(l.kind))throw Error('Loại lớp không hợp lệ')
   const file=media(l.id)
   meta=await probe(file)
   if(image!==!!meta.image)throw Error('Loại tệp của lớp không phù hợp')
   const decoder=l.alpha&&file.endsWith('.webm')?['-c:v','libvpx-vp9']:[]
   args.push(...(image?['-loop','1','-framerate',String(fps)]:['-ss',String(num(l.offset,0,meta.len))]),'-t',String(image?d:d*speed),...decoder,'-protocol_whitelist','file,pipe','-i',file)
   const index=input++
   if(meta.a&&!l.muted){
    const tempo=speed<.5?'atempo=0.5,atempo='+speed*2:speed>2?'atempo=2,atempo='+speed/2:'atempo='+speed
    const label='[sound'+i+']'
    graph.push('['+index+':a]asetpts=PTS-STARTPTS,'+(l.reverse?'areverse,':'')+tempo+',aresample=48000,atrim=duration='+d+',volume='+num(l.volume,0,2,1)+',adelay='+Math.round(at*48000)+'S:all=1'+label)
    audio.push(label)
   }
   if(l.kind==='audio')continue
   const scale=curve(l,'scale',.01,2,.5)
   src='['+index+':v]'+(l.reverse&&!image?'reverse,':'')+'setpts=(PTS-STARTPTS)/'+(image?1:speed)+',fps='+fps+',scale=w=\'max(2,round(('+scale+')*'+w+'/2)*2)\':h=-2:eval=frame,setsar=1'
   const fx={mono:'hue=s=0',warm:'colorbalance=rs=.12:bs=-.1',bold:'eq=saturation=1.35:contrast=1.1'}
   const brightness=num(l.brightness,-1,1,0),contrast=num(l.contrast,0,2,1),saturation=num(l.saturation,0,2,1)
   const grading=[]
   if(Object.hasOwn(fx,l.fx))grading.push(fx[l.fx])
   if(brightness||contrast!==1||saturation!==1)grading.push('eq=brightness='+brightness+':contrast='+contrast+':saturation='+saturation)
   if(l.lut){
    if(!/\.cube$/i.test(l.lut))throw Error('Cần tệp LUT .cube')
    fs.copyFileSync(media(l.lut),path.join(dir,'grade'+i+'.cube'))
    grading.push('lut3d=file=grade'+i+'.cube')
   }
   if(grading.length){
    // Some color filters negotiate a pixel format without an alpha channel.
    if(image||l.alpha){
     graph.push(src+',format=rgba,split[color'+i+'][mask'+i+']')
     graph.push('[mask'+i+']alphaextract[alpha'+i+']')
     graph.push('[color'+i+']'+grading.join(',')+'[graded'+i+']')
     src='[graded'+i+'][alpha'+i+']alphamerge'
    }else src+=','+grading.join(',')
   }
  }
  const opacity=curve(l,'opacity',0,1,1,'T'),rotation=curve(l,'rotation',-3600,3600,0)
  src+=',format=rgba'
  if(opacity!=='1')src+=Number.isFinite(+opacity)?',colorchannelmixer=aa='+opacity:",geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*("+opacity+")':interpolation=nearest"
  if(rotation!=='0')src+=",rotate=angle='("+rotation+")*PI/180':ow='ceil(hypot(iw,ih)/2)*2':oh=ow:c=none"
  if(l.transition==='fade'){
   const t=Math.min(.35,d/2)
   src+=',fade=in:alpha=1:d='+t+',fade=out:alpha=1:st='+(d-t)+':d='+t
  }
  graph.push(src+',setpts=PTS-STARTPTS+'+at+'/TB[overlay'+i+']')
  const x=curve(l,'x',0,1,.5,local)+(l.transition==='slide'?'-max(0,1-'+local+'/'+Math.min(.35,d)+')':'')
  const y=curve(l,'y',0,1,.5,local)
  const output='[mix'+i+']'
  graph.push(video+'[overlay'+i+']overlay=x=\'('+x+')*W-w/2\':y=\'('+y+')*H-h/2\':enable=\'gte(t,'+at+')*lt(t,'+(at+d)+')\':eof_action=pass:repeatlast=1'+output)
  video=output
 }
 graph.push(video+'fps='+fps+'[outv]')
 graph.push(audio.join('')+(audio.length>1?'amix=inputs='+audio.length+':duration=first:normalize=0,alimiter=limit=.97:latency=1':'anull')+'[outa]')
 fs.writeFileSync(path.join(dir,'layers.txt'),graph.join(';\n'))
 const encode=codec=>ff([...args,'-/filter_complex','layers.txt','-map','[outv]','-map','[outa]','-t',String(total),...codec,'-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-movflags','+faststart','done.mp4'],dir,j)
 if(j.gpu!==false){
  try{return await encode(['-c:v','h264_nvenc','-preset','p4','-cq','19','-b:v','0'])}
  catch(error){if(j.cancel)throw error;j.gpu=false}
 }
 await encode(['-c:v','libx264','-preset','veryfast','-crf','19'])
}

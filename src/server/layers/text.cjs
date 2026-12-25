'use strict'
const fs=require('node:fs'),path=require('node:path')
const Motion=require('../../shared/motion.js'),TextStyle=require('../../shared/textstyle.js'),{font}=require('../platform.cjs')
// Layers with style fields are drawn by libass from a script that textstyle.js lays out.
// The alpha option of the ass filter squares see-through colours in some FFmpeg versions, so the script
// is drawn on black and on white instead: the difference is the transparency, the black copy the colour.
async function styled({l,i,d,w,h,fps,dir,j,ff}){
 const out=TextStyle.ass(l,{w,h,fps,d})
 // One folder per face, so that libass can only pick the intended file whatever is installed.
 const faces='face-'+out.font+(out.bold?'-bold':'')
 fs.mkdirSync(path.join(dir,faces),{recursive:true})
 fs.copyFileSync(font(out.font,out.bold),path.join(dir,faces,'face.ttf'))
 fs.writeFileSync(path.join(dir,'label'+i+'.ass'),out.script)
 const draw=colour=>'color='+colour+':s='+out.W+'x'+out.H+':r='+fps+':d='+(out.still?1/fps:out.cycle<out.frames?out.cycle/fps:d)+',format=gbrp,ass=filename=label'+i+'.ass:fontsdir='+faces
 const black='[black'+i+']',white='[white'+i+']',paint='[paint'+i+']',mask='[mask'+i+']',alpha='[alpha'+i+']'
 const scale=out.resized?{value:out.big,moving:true,size:'clip('+Motion.expression(l,'scale',.01,.3,.07)+',.01,.3)'}:null
 const chain=draw('black')+',split'+black+paint+';'+draw('white')+white+';'+white+black+'blend=all_mode=subtract,negate,extractplanes=g'+alpha+';'+paint+'format=gbrap'+mask+';'+mask+alpha+'alphamerge,unpremultiply=inplace=1'+(out.still?',loop=loop='+(out.frames+2)+':size=1,setpts=N/('+fps+'*TB)':'')
 if(out.still||out.cycle===out.frames)return {src:chain,scale}
 // A repeating effect is drawn once into a small file and played over and over.
 const name='cycle'+i+'.mkv'
 fs.writeFileSync(path.join(dir,'cycle'+i+'.txt'),chain+'[drawn]')
 await ff(['-/filter_complex','cycle'+i+'.txt','-map','[drawn]','-frames:v',String(out.cycle),'-c:v','ffv1','-pix_fmt','bgra',name],dir,j)
 return {src:'movie=filename='+name+':loop=0,settb=1/'+fps+',setpts=N,trim=end_frame='+(out.frames+3)+',format=gbrap',scale}
}
// Pictures that repeat go on for three frames after the layer. place() may not be able to add any, since their frame rate
// is unknown by then.
// Resolves to src, a filter chain that generates one text layer on a transparent strip, and scale when place()
// has to change its size over time.
module.exports=async function text(layer){
 if(TextStyle.styled(layer.l))return styled(layer)
 // No style fields: exactly the look that projects made before styles existed.
 const {l,i,d,w,h,fps,dir}=layer
 const content=String(l.text??''),file='font'+i+'.ttf'
 fs.writeFileSync(path.join(dir,'label'+i+'.txt'),content)
 fs.copyFileSync(font('arial'),path.join(dir,file))
 const lines=content.split(/\r?\n/).length
 const largest=Math.min(.3,Math.max(l.scale||.07,...(l.keys||[]).map(k=>Number(k.scale)||0)))
 const height=Math.min(h*2,Math.ceil(h*largest*lines*1.8/2)*2+24)
 const box=l.kind==='subtitle'?':box=1:boxcolor=black@0.72:boxborderw=6':''
 return {src:'color=black@0:s='+w+'x'+height+':r='+fps+':d='+d+',format=rgba,drawtext=fontfile='+file+':textfile=label'+i+'.txt:expansion=none:fontcolor=white:shadowcolor=black:shadowx=2:shadowy=2:fontsize=\'('+Motion.expression(l,'scale',.01,.3,.07)+')*'+h+'\':x=(w-text_w)/2:y=(h-text_h)/2'+box}
}

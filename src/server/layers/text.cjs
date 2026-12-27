'use strict'
const fs=require('node:fs'),path=require('node:path')
const Motion=require('../../shared/motion.js'),TextStyle=require('../../shared/textstyle.js'),{font}=require('../platform.cjs')
const fonts=require('../fonts.cjs')
// A font that shows nothing for a character it does not have, instead of a box. For drawtext of FFmpeg 8.0 the end of a
// line is one; in every version emoji are, which styled text leaves out as well.
function boxless(data){
 const table=name=>{for(let i=12;i<12+16*data.readUInt16BE(4);i+=16)if(data.toString('latin1',i,i+4)===name)return data.readUInt32BE(i+8)}
 const loca=data.readUInt32BE(0)===0x10000&&table('loca')
 if(!loca)return data
 // Glyph 0 is the box: its outline now ends where it starts, and it takes no room.
 const size=data.readUInt16BE(table('head')+50)?4:2
 data.copy(data,loca,loca+size,loca+2*size);data.writeUInt16BE(0,table('hmtx'))
 return data
}
// Layers with style fields are drawn by libass from a script that textstyle.js lays out.
// The alpha option of the ass filter squares see-through colours in some FFmpeg versions, so the script
// is drawn on black and on white instead: the difference is the transparency, the black copy the colour.
// One folder per face, so that libass can only pick the intended file whatever is installed.
function face(name,bold,i,dir){
 fonts.need(name)
 const faces='face-'+(name.startsWith('sys:')?'sys'+i:name+(bold?'-bold':''))
 fs.mkdirSync(path.join(dir,faces),{recursive:true})
 fs.copyFileSync(fonts.file(name,bold)||font(name,bold),path.join(dir,faces,'face.ttf'))
 return faces
}
async function styled({l,i,d,w,h,fps,dir,j,ff}){
 fonts.need(l.font)
 const out=TextStyle.ass(l,{w,h,fps,d})
 const faces=face(out.font,out.bold,i,dir)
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
 const lines=String(l.text??'').replace(/\r?\n$/,'').split(/\r?\n/),file='font'+i+'.ttf'
 // drawtext cannot measure a line with nothing in it; as the first one it made the whole text disappear.
 fs.writeFileSync(path.join(dir,'label'+i+'.txt'),lines.map(x=>x||' ').join('\n'))
 fs.writeFileSync(path.join(dir,file),boxless(fs.readFileSync(font('arial'))))
 // drawtext of FFmpeg 8.0 crashes when it gets another size between two frames. Text that changes its size is drawn at
 // the largest, on a strip with room for whole lines, which place() then shrinks.
 const size=Motion.expression(l,'scale',.01,.3,.07),largest=TextStyle.largest(l),moving=!Number.isFinite(+size)
 const width=moving?Math.max(w,Math.min(w*4,Math.ceil(h*largest*Math.max(...lines.map(x=>x.length))/2)*2+24)):w
 const height=Math.min(h*(moving?3:2),Math.ceil(h*largest*lines.length*1.8/2)*2+24)
 const box=l.kind==='subtitle'?':box=1:boxcolor=black@0.72:boxborderw=6':''
 return {src:'color=black@0:s='+width+'x'+height+':r='+fps+':d='+d+',format=rgba,drawtext=fontfile='+file+':textfile=label'+i+'.txt:expansion=none:fontcolor=white:shadowcolor=black:shadowx=2:shadowy=2:fontsize=\'('+(moving?largest:size)+')*'+h+'\':x=(w-text_w)/2:y=(h-text_h)/2'+box,
  scale:moving?{value:largest,moving,size}:undefined}
}
module.exports.face=face

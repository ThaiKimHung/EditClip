'use strict'
const fs=require('node:fs'),path=require('node:path')
const Motion=require('../../shared/motion.js'),Look=require('../../shared/look.js')
const {num}=Motion
// Scales and grades an image or video input. Pushes helper lines to graph and returns the open chain.
function picture({l,i,index,image,speed,w,fps,dir,media,graph}){
 const scale=Motion.expression(l,'scale',.01,2,.5)
 let src='['+index+':v]'+(l.reverse&&!image?'reverse,':'')+'setpts=(PTS-STARTPTS)/'+(image?1:speed)+',fps='+fps+',scale=w=\'max(2,round(('+scale+')*'+w+'/2)*2)\':h=-2:eval=frame,setsar=1'
 const brightness=num(l.brightness,-1,1,0),contrast=num(l.contrast,0,2,1),saturation=num(l.saturation,0,2,1)
 const grading=[],preset=Look.preset(l.fx).ff
 if(preset)grading.push(preset)
 if(brightness||contrast!==1||saturation!==1)grading.push('eq=brightness='+brightness+':contrast='+contrast+':saturation='+saturation)
 if(l.lut){
  if(!/\.cube$/i.test(l.lut))throw Error('Cần tệp LUT .cube')
  fs.copyFileSync(media(l.lut),path.join(dir,'grade'+i+'.cube'))
  grading.push('lut3d=file=grade'+i+'.cube')
 }
 if(!grading.length)return src
 if(!image&&!l.alpha)return src+','+grading.join(',')
 // Some color filters negotiate a pixel format without an alpha channel.
 graph.push(src+',format=rgba,split[color'+i+'][mask'+i+']')
 graph.push('[mask'+i+']alphaextract[alpha'+i+']')
 graph.push('[color'+i+']'+grading.join(',')+'[graded'+i+']')
 return '[graded'+i+'][alpha'+i+']alphamerge'
}
// Applies opacity, rotation and position to any visible layer, text included, and draws it on `video`.
// Pushes graph lines and returns the label of the new picture.
function place({l,i,src,video,at,d,graph}){
 const opacity=Motion.expression(l,'opacity',0,1,1,'T'),rotation=Motion.expression(l,'rotation',-3600,3600,0)
 src+=',format=rgba'
 if(opacity!=='1')src+=Number.isFinite(+opacity)?',colorchannelmixer=aa='+opacity:",geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*("+opacity+")':interpolation=nearest"
 if(rotation!=='0')src+=",rotate=angle='("+rotation+")*PI/180':ow='ceil(hypot(iw,ih)/2)*2':oh=ow:c=none"
 if(l.transition==='fade'){
  const t=Math.min(.35,d/2)
  src+=',fade=in:alpha=1:d='+t+',fade=out:alpha=1:st='+(d-t)+':d='+t
 }
 graph.push(src+',setpts=PTS-STARTPTS+'+at+'/TB[overlay'+i+']')
 const local='(t-'+at+')',x=Motion.expression(l,'x',0,1,.5,local),y=Motion.expression(l,'y',0,1,.5,local),output='[mix'+i+']'
 graph.push(video+'[overlay'+i+']overlay=x=\'('+x+')*W-w/2\':y=\'('+y+')*H-h/2\':enable=\'gte(t,'+at+')*lt(t,'+(at+d)+')\':eof_action=pass:repeatlast=1'+output)
 return output
}
module.exports={picture,place}

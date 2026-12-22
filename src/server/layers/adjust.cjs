'use strict'
// Adjustment layers: a copy of everything drawn so far is filtered and laid back over the original with the strength
// of the layer. Look.backdrop() is the browser preview.
const Motion=require('../../shared/motion.js'),Look=require('../../shared/look.js')
const visual=require('./visual.cjs')
// Pushes graph lines and returns the label of the new picture. Outside its time the frames pass through untouched.
module.exports=function adjust({l,i,video,at,d,total,w,h,fps,dir,media,graph}){
 const s=Look.spec(l),colours=visual.colours({l,i,s,dir,media})
 const shaped=!!(s.blur||s.sharpen||s.vignette)
 const strength=Motion.expression(l,'opacity',0,1,1,'(T-'+at+')')
 if(!colours.length&&!shaped||+strength===0)return video
 graph.push(video+'split[kept'+i+'][seen'+i+']')
 let src='[seen'+i+']'+(colours.join(',')||'null')
 // Only the parts of a layer's shape that make sense for a whole picture.
 if(shaped)src=visual.shape(src,i,{...s,radius:0,mask:null,border:null,shadow:0},w,graph)
 if(!Number.isFinite(+strength)){
  // The strength changes over time. Only four pixels per frame are evaluated and then stretched to the frame.
  graph.push(src+',format=yuv420p[plain'+i+']')
  graph.push('color=white:s=2x2:r='+fps+':d='+total+',format=gray,geq=lum=\'255*clip('+strength+',0,1)\',scale=w='+w+':h='+h+':flags=neighbor,setsar=1[veil'+i+']')
  src='[plain'+i+'][veil'+i+']alphamerge'
 }else if(+strength<1)src+=',format=yuva420p,lutyuv=a='+Math.round(255*+strength)
 else src+=',format=yuv420p'
 graph.push(src+'[filtered'+i+']')
 graph.push('[kept'+i+'][filtered'+i+']overlay=enable=\'gte(t,'+at+')*lt(t,'+(at+d)+')\':eof_action=pass:repeatlast=1[mix'+i+']')
 return '[mix'+i+']'
}

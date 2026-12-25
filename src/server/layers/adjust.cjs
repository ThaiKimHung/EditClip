'use strict'
// Adjustment layers: a copy of everything drawn so far is filtered and laid back over the original with the strength
// of the layer. Look.backdrop() is the browser preview.
const Motion=require('../../shared/motion.js'),Look=require('../../shared/look.js'),Moves=require('../../shared/moves.js')
const visual=require('./visual.cjs')
// Pushes graph lines and returns the label of the new picture. Outside its time the frames pass through untouched.
module.exports=function adjust({l,i,video,at,d,total,w,h,fps,dir,media,graph,since}){
 const s=Look.spec(l),colours=visual.colours({l,i,s,dir,media})
 const area=Look.area(l)
 const start=at
 // Times are rounded to millionths of a second. The frame a layer starts with must not fall before it for that.
 at=Math.max(0,at-1e-5)
 // The size the page shows when the project has none.
 if(area)l={...l,scale:l.scale??Motion.pose(l,0).scale}
 // The dark corners belong to the whole picture.
 if(area)s.vignette=0
 const shaped=!!(s.blur||s.sharpen||s.vignette)
 const strength=Motion.expression(l,'opacity',0,1,1,'(T-'+at+')')
 if(+strength===0)return video
 const during='gte(t,'+at+')*lt(t,'+(at+d)+')'
 // The whole picture moves first. perspective counts frames from one; it rests outside the time of the layer. Less
 // strength is less movement here, not a second picture that shines through.
 const clock='((on-1)/'+fps+'-'+start+')',corners=Moves.corners(l,clock,Motion.expression(l,'opacity',0,1,1,clock),w,h)
 if(corners){graph.push(video+'perspective=sense=source:eval=frame:interpolation=cubic:'+corners+":enable='"+during+"'[moved"+i+']');video='[moved'+i+']'}
 const acts=Moves.filters(l,w,h,start,during),flash=Moves.flashExpr(l,'(T-'+start+')',since)
 // White over the picture, as strong as the flash at that moment.
 const lit=picture=>{
  if(!flash)return picture
  graph.push('color=white:s=2x2:r='+fps+':d='+total+",format=yuva444p,geq=lum=235:cb=128:cr=128:a='255*clip(if(gte(T,"+at+'),'+flash+'*'+strength+",0),0,1)',scale=w="+w+':h='+h+':flags=neighbor,setsar=1[light'+i+']')
  graph.push(picture+'[light'+i+"]overlay=enable='"+during+"':eof_action=pass:repeatlast=1[lit"+i+']')
  return '[lit'+i+']'
 }
 if(!colours.length&&!shaped&&!s.mosaic&&!acts.length)return lit(video)
 if(s.mosaic){const side=Look.tile(s.mosaic,w);colours.push('pixelize=w='+side+':h='+side)}
 const from=graph.length
 graph.push(video+'split[kept'+i+'][seen'+i+']')
 let src='[seen'+i+']'+(colours.join(',')||'null')
 // Only the parts of a layer's shape that make sense for a whole picture.
 if(shaped)src=visual.shape(src,i,{...s,radius:0,mask:null,border:null,shadow:0},w,graph)
 // Outside the time of the layer the filters rest, or a second of blur would cost as much as blurring the whole video.
 const rest=part=>part.replace(/(^|[,\]])((?:eq|lut3d|colorchannelmixer|colorbalance|hue|premultiply|gblur|unpremultiply|convolution|blend|pixelize)=(?:'[^']*'|[^,;'\[])*)/g,"$1$2:enable='"+during+"'")
 for(let k=from;k<graph.length;k++)graph[k]=rest(graph[k])
 src=[rest(src),...acts].join(',')
 if(area){
  // A white shape is drawn on black like any other layer, with its movement, turn and strength. That picture then says
  // where the filtered one shows.
  const n='area'+i
  graph.push(src+',format=yuv420p[plain'+i+']')
  graph.push('color=black:s='+w+'x'+h+':r='+fps+':d='+total+',format=yuv420p[void'+n+']')
  const drawn=visual.place({l,i:n,src:visual.cover({l,area,w,h,d,fps}),scale:null,video:'[void'+n+']',at,d,w,h,fps,graph,first:Math.ceil(at*fps-1e-9)})
  // The brightness of that picture runs from 16 to 235, transparency from 0 to 255.
  graph.push(drawn+'extractplanes=y,lut=c0=\'clip((val-16)*255/219,0,255)\'[veil'+i+']')
  src='[plain'+i+'][veil'+i+']alphamerge'
 }else if(!Number.isFinite(+strength)){
  // The strength changes over time. Only four pixels per frame are evaluated and then stretched to the frame.
  graph.push(src+',format=yuv420p[plain'+i+']')
  graph.push('color=white:s=2x2:r='+fps+':d='+total+',format=gray,geq=lum=\'255*clip('+strength+',0,1)\',scale=w='+w+':h='+h+':flags=neighbor,setsar=1[veil'+i+']')
  src='[plain'+i+'][veil'+i+']alphamerge'
 }else if(+strength<1)src+=',format=yuva420p,lutyuv=a='+Math.round(255*+strength)
 else src+=',format=yuv420p'
 graph.push(src+'[filtered'+i+']')
 graph.push('[kept'+i+'][filtered'+i+']overlay=enable=\''+during+'\':eof_action=pass:repeatlast=1[mix'+i+']')
 return lit('[mix'+i+']')
}

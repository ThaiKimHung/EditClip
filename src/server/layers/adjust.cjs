'use strict'
// Adjustment layers: a copy of everything drawn so far is filtered and laid back over the original with the strength
// of the layer. Look.backdrop() is the browser preview.
const Motion=require('../../shared/motion.js'),Look=require('../../shared/look.js'),Moves=require('../../shared/moves.js')
const visual=require('./visual.cjs')
// Whether it changes nothing but colours, each pixel by itself.
const tints=l=>{const s=Look.spec(l);return !Moves.clean(l)&&!s.mosaic&&!s.blur&&!s.sharpen&&!(s.vignette&&!Look.area(l))}
const plain={radius:0,mask:null,border:null,shadow:0}
// The filters of a layer on a see-through picture (gbrap, colours not weighted). What mixes or moves pixels takes the
// alpha along and works on colours weighted by it, so over an even background it looks as if done with that background.
// Colours, dark corners, grain and lines leave the alpha alone. Returns the open chain.
function through({src,l,i,s,colours,acts,w,graph,during}){
 const weighted=filters=>',premultiply=inplace=1,'+filters+',unpremultiply=inplace=1'
 const flat=(name,filters)=>{
  graph.push(src+',split['+name+i+'a]['+name+i+'b]','['+name+i+'b]alphaextract['+name+i+'c]','['+name+i+'a]format=gbrp,'+filters.join(',')+',format=gbrp['+name+i+'d]')
  src='['+name+i+'d]['+name+i+'c]alphamerge'
 }
 if(colours.length)flat('tint',colours)
 if(s.mosaic){const side=Look.tile(s.mosaic,w);src+=weighted('pixelize=w='+side+':h='+side)}
 if(s.blur)src=visual.shape(src,i,{...s,...plain,sharpen:0,vignette:0},w,graph)
 if(s.sharpen){
  // Divided by the most that can come out: an alpha above one has to divide its colour before it is cut off, or edges
  // would shine. convolution reads whole numbers only.
  const a=Math.round(1000*s.sharpen),most=1000+4*a,kernel='0 '+-a+' 0 '+-a+' '+most+' '+-a+' 0 '+-a+' 0'
  src+=',format=gbrap16le'+weighted('convolution='+[0,1,2,3].map(n=>n+"m='"+kernel+"':"+n+'rdiv='+1/most).join(':'))+",convolution=3m='0 0 0 0 1 0 0 0 0':3rdiv="+most/1000+',format=gbrap'
 }
 if(s.vignette)src=visual.shape(src,i,{...s,...plain,blur:0,sharpen:0},w,graph)
 const shifts=acts.filter(x=>x.startsWith('rgbashift')),rest=acts.filter(x=>!x.startsWith('rgbashift'))
 if(shifts.length){
  // Each colour now has an alpha of its own, but a picture has only one. Halfway between their mean and the largest is
  // nearest to the truth, with every colour made up for the difference as over a medium grey. Where the three are the
  // same this changes nothing.
  const at=(...names)=>names.map(name=>'['+name+i+']').join(''),half=",lutrgb=r='(val+1)/2':g='(val+1)/2':b='(val+1)/2'"
  graph.push(src+',premultiply=inplace=1,split'+at('partA','partB'),at('partA')+'format=gbrp,'+shifts.join(',')+at('parted'))
  graph.push(at('partB')+'alphaextract,format=gbrp,'+shifts.join(',')+',split'+at('ownA','ownB'),at('ownA')+'null'+half+at('ownhalf'))
  for(const c of 'rgb')graph.push((c==='r'?at('ownB')+'extractplanes=r+g+b'+at('r','g','b')+';':'')+at(c)+'split'+at(c+'1',c+'2'))
  graph.push(at('r1','g1')+'blend=all_mode=lighten'+at('more'),at('more','b1')+'blend=all_mode=lighten'+at('most'),at('r2','g2','b2','most')+"mix=inputs=4:weights='1 1 1 3',split=3"+at('one','oneA','oneB'))
  graph.push(at('oneA')+'format=gbrp'+half+at('onehalf'),at('oneB')+'format=gbrp'+at('top'))
  graph.push(at('parted','ownhalf')+'blend=all_mode=grainextract'+at('grey'),at('grey','onehalf')+'blend=all_mode=grainmerge'+at('tinted'),at('tinted','top')+'blend=all_mode=darken'+at('split'))
  src=at('split','one')+'alphamerge,unpremultiply=inplace=1'
 }
 // At full colour size, or the black under what is see-through would get into its edges.
 if(rest.length)flat('film',rest.map(x=>x.replaceAll('format=yuv420p','format=yuv444p')))
 return src
}
// Pushes graph lines and returns the label of the new picture. Outside its time the frames pass through untouched.
// alpha: the picture is the see-through canvas of a compound clip.
module.exports=function adjust({l,i,video,at,d,total,w,h,fps,dir,media,graph,light,alpha}){
 const s=Look.spec(l),colours=visual.colours({l,i,s,dir,media})
 const area=Look.area(l)
 // The size the page shows when the project has none.
 if(area)l={...l,scale:l.scale??Motion.pose(l,0).scale}
 // The dark corners belong to the whole picture.
 if(area)s.vignette=0
 const shaped=!!(s.blur||s.sharpen||s.vignette)
 const strength=Motion.expression(l,'opacity',0,1,1,'(T-'+at+')')
 if(+strength===0)return video
 // What covers something lasts a hair longer than that, whichever way the times of the two were rounded.
 const more=area?Motion.EARLY/2:0,during=visual.during(at,d,more)
 // The whole picture moves first. perspective counts frames from one; it rests outside the time of the layer. Less
 // strength is less movement here, not a second picture that shines through.
 const clock='((on-1)/'+fps+'-'+at+')',corners=Moves.corners(l,clock,w,h)
 if(corners){graph.push(video+(alpha?"format=gbrap,premultiply=inplace=1:enable='"+during+"',":'')+'perspective=sense=source:eval=frame:interpolation=cubic:'+corners+":enable='"+during+"'"+(alpha?",unpremultiply=inplace=1:enable='"+during+"'":'')+'[moved'+i+']');video='[moved'+i+']'}
 const acts=Moves.filters(l,w,h,at,during),flash=Moves.flashExpr(l,'(T-'+at+')',light)
 // White over the picture, as strong as the flash at that moment.
 const lit=picture=>{
  if(!flash)return picture
  graph.push('color=white:s=2x2:r='+fps+':d='+total+",format=yuva444p,geq=lum=235:cb=128:cr=128:a='255*clip(if(gte(T,"+(at-Motion.EARLY)+'),'+flash+",0),0,1)',scale=w="+w+':h='+h+':flags=neighbor,setsar=1[light'+i+']')
  graph.push(picture+'[light'+i+"]overlay=enable='"+during+"':eof_action=pass:repeatlast=1[lit"+i+']')
  return '[lit'+i+']'
 }
 if(!colours.length&&!shaped&&!s.mosaic&&!acts.length)return lit(video)
 if(s.mosaic&&!alpha){const side=Look.tile(s.mosaic,w);colours.push('pixelize=w='+side+':h='+side)}
 const from=graph.length
 graph.push(video+(alpha?'format=gbrap,':'')+'split[kept'+i+'][seen'+i+']')
 let src='[seen'+i+']'+(!alpha&&colours.join(',')||'null')
 // Only the parts of a layer's shape that make sense for a whole picture.
 if(alpha)src=through({src,l,i,s,colours,acts,w,graph,during})
 else if(shaped)src=visual.shape(src,i,{...s,...plain},w,graph)
 // Outside the time of the layer the filters rest, or a second of blur would cost as much as blurring the whole video.
 const rest=part=>part.replace(/(^|[,\]])((?:eq|lut3d|colorchannelmixer|colorbalance|hue|premultiply|gblur|unpremultiply|convolution|blend|pixelize)=(?:'[^']*'|[^,;'\[])*)/g,"$1$2:enable='"+during+"'")
 for(let k=from;k<graph.length;k++)graph[k]=rest(graph[k])
 // A white shape is drawn on black like any other layer, with its movement, turn and strength. That picture then says
 // where the filtered one shows.
 const shape=()=>{
  const n='area'+i
  graph.push('color=black:s='+w+'x'+h+':r='+fps+':d='+total+',format=yuv420p[void'+n+']')
  return visual.place({l,i:n,src:visual.cover({l,area,w,h,d,fps}),scale:null,video:'[void'+n+']',at,d,w,h,fps,graph,when:during,first:Math.max(0,Math.ceil((at-Motion.EARLY-more)*fps))})
 }
 if(alpha){
  // Mixed with what was there as weighted colours, and the alpha likewise.
  const when=":enable='"+during+"'",steady=Number.isFinite(+strength),mask='[veil'+i+']',output='[mix'+i+']'
  if(!area&&+strength===1){graph.push('[kept'+i+']nullsink',rest(src)+output);return output}
  graph.push(rest(src+',premultiply=inplace=1')+'[filtered'+i+']',rest('[kept'+i+']premultiply=inplace=1')+'[weighted'+i+']')
  if(area)graph.push(shape()+'format=gbrap,colorchannelmixer=ar=1:aa=0'+mask)
  else if(!steady){const v="'255*clip("+strength+",0,1)'";graph.push('color=white:s=2x2:r='+fps+':d='+total+',format=gbrap,geq=r='+v+':g='+v+':b='+v+':a='+v+',scale=w='+w+':h='+h+':flags=neighbor,setsar=1'+mask)}
  graph.push('[weighted'+i+'][filtered'+i+']'+(area||!steady?mask+'maskedmerge=':'blend=all_opacity='+(1-strength)+':')+when.slice(1)+',unpremultiply=inplace=1'+when+output)
  return output
 }
 src=[rest(src),...acts].join(',')
 if(area){
  graph.push(src+',format=yuv420p[plain'+i+']')
  const drawn=shape()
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
module.exports.tints=tints

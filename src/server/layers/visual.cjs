'use strict'
const fs=require('node:fs'),path=require('node:path')
const Motion=require('../../shared/motion.js'),Look=require('../../shared/look.js'),tones=require('../tone.cjs'),fonts=require('../fonts.cjs')
const Drawn=require('../../shared/drawn.js'),{face}=require('./text.cjs')
const {num,EARLY}=Motion
const even=x=>Math.max(2,Math.round(x/2)*2)
const sizeExpr=(l,clock)=>Motion.expression(l,'scale',.01,2,.5,clock)
// A size that changes over time is rendered at its largest keyed value and shrunk at the very end,
// in place(). The filters in between only ever see frames of one size.
function baseScale(l){
 const expr=sizeExpr(l)
 if(Number.isFinite(+expr))return {value:+expr,expr,moving:false}
 const normal=num(l.scale,.01,2,.5),value=l.keys?.length?Math.max(...l.keys.map(k=>num(k.scale,.01,2,normal))):normal
 return {value,expr:String(value),moving:true}
}
// A narrow crop at a large size makes a layer many times taller than the frame, which costs gigabytes for each
// frame. Layers of more than a few frames are bounded; ordinary ones (up to twice the frame) are left alone.
// Both numbers are in frame areas; tests change them to render the unbounded reference.
const limits={layer:4.2,window:9}
// The layer at its largest: cw x ch source pixels after the crop, shown W x H.
function full(l,sw,sh,w){
 const {crop}=Look.spec(l),W=even(baseScale(l).value*w)
 const cw=Math.max(1,Math.round(sw*+(1-crop.l-crop.r).toFixed(6))),ch=Math.max(1,Math.round(sh*+(1-crop.t-crop.b).toFixed(6)))
 return {cw,ch,W,H:even(W*ch/cw)}
}
const huge=(l,sw,sh,w,h)=>{const {W,H}=full(l,sw,sh,w);return W*H>limits.layer*w*h}
// Whether composite.cjs has to ask for the size of the source.
const sized=(l,m,w,h)=>[Look.spec(l)].some(s=>Drawn.is(s.mask)||Drawn.is(s.toneMask))||huge(l,m.w,m.h,w,h)||huge(l,m.h,m.w,w,h)
// Half the width and height, in layer pixels, of the part around the centre that can ever be inside the frame.
function reach(l,value,d,fps,w,h){
 let U=0,V=0
 for(let n=0;n<=Math.ceil(d*fps);n++){
  const p=Motion.animated(l,Math.min(d,n/fps)),f=num(p.scale,.001,4,value)/value
  const x=num(p.x,-1,2,.5)*w,y=num(p.y,-1,2,.5)*h,angle=num(p.rotation,-2*Motion.furthest,2*Motion.furthest,0)*Math.PI/180
  const cos=Math.cos(angle),sin=Math.sin(angle)
  for(const dx of [-x,w-x])for(const dy of [-y,h-y]){
   U=Math.max(U,Math.abs(dx*cos+dy*sin)/f);V=Math.max(V,Math.abs(dy*cos-dx*sin)/f)
  }
 }
 return [U,V]
}
// How a huge layer is made smaller. Normally only the part that can be seen is kept (`cut`), which looks the same.
// An extreme keyed zoom needs the whole layer at some moment: it is drawn small and magnified at the end (`shrink`).
function bound(l,[sw,sh],w,h,d,fps){
 if(!huge(l,sw,sh,w,h))return
 const s=Look.spec(l),scale=baseScale(l),{cw,ch,W,H}=full(l,sw,sh,w),size=Look.sizes(s,W)
 const margin=4+size.pad+3*size.blur+3*Math.max(0,...[s.mask,s.toneMask].filter(Drawn.is).map(m=>Drawn.sigma(m,W,H)))
 const [U,V]=reach(l,scale.value,d,fps,w,h).map(x=>2*Math.ceil(x+margin))
 const kw=Math.min(W,U),kh=Math.min(H,V)
 if(kw*kh<=limits.window*w*h){
  // The same number of source pixels goes from both sides, so the centre of the layer stays where it was. An even
  // number keeps the colour samples of the source where they were.
  const k=W/cw,trim=(length,keep)=>2*Math.max(0,Math.floor((length-Math.ceil(keep/k)-4)/4))
  const m=trim(cw,kw),n=trim(ch,kh)
  return {cut:{m,n,w:even((cw-2*m)*k),h:even((ch-2*n)*k),kw,kh,x:(W-kw)/2,y:(H-kh)/2,W,H}}
 }
 // The smaller layer must fit a canvas of twice the frame, turned in any direction if it rotates.
 const turns=Motion.expression(l,'rotation',-Motion.furthest,Motion.furthest,0)!=='0'
 const most=Math.min(1,.98*(turns?2*Math.min(w,h)/Math.hypot(W,H):Math.min(2*w/W,2*h/H)))
 // Whole pixels of a tiny picture distort its shape once magnified, so take the size that rounds best.
 let best
 for(let n=Math.max(2,2*Math.floor(W*most/2));n>=2&&n>=W*most*.7;n-=2){
  const exact=n*H/W,error=Math.abs(even(exact)-exact)/exact
  if(!best||error<best.error)best={w:n,h:even(exact),error}
 }
 // Magnification of each axis at the largest size. A turned picture must be magnified evenly.
 return {shrink:{w:best.w,h:best.h,x:W/best.w,y:turns?W/best.w:H/best.h}}
}
// Masks, vignette and corners are measured on the whole layer, also when only a window of it is drawn.
const within=(expr,view)=>view?expr.replace(/\b[XYWH]\b/g,v=>({X:'(X+'+view.x+')',Y:'(Y+'+view.y+')',W:view.W,H:view.H})[v]):expr
const shrunk=new WeakMap()
// Keys a colour to transparency and keeps the transparency the picture already had.
function chromaKey(src,i,key,graph){
 const spill=Look.despill(key.color)
 graph.push(src+',format=yuva444p,split[keyed'+i+'][owned'+i+']')
 graph.push('[owned'+i+']alphaextract[own'+i+']')
 graph.push('[keyed'+i+']chromakey=color=0x'+key.color.slice(1)+':similarity='+key.similarity+':blend='+key.smooth+',split[seen'+i+'][holes'+i+']')
 graph.push('[holes'+i+']alphaextract[hole'+i+']')
 graph.push('[own'+i+'][hole'+i+']blend=all_mode=multiply[matte'+i+']')
 graph.push('[seen'+i+']format=gbrap'+(spill?',despill=type='+spill+(spill==='blue'?':green=0:blue=-1':''):'')+'[clean'+i+']')
 return '[clean'+i+'][matte'+i+']alphamerge,format=rgba'
}
// A still picture as large as the layer, computed once from its first frame and then repeated.
function still(label,r,g,b,a,graph){
 graph.push('['+label+'in]trim=end_frame=1,geq=r=\''+r+'\':g=\''+g+'\':b=\''+b+'\':a=\''+a+'\'['+label+']')
}
// Turns ['label'in], frames of the layer, into one black picture of the same size with a drawn mask in white: ['label'].
// whole is the size of the layer, view the part of it that is drawn when it is huge.
function stencil(label,m,{whole:[W,H],view,dir,graph}){
 // Its words are laid out with the widths of the font, so an installed one has to be known first.
 fonts.need(m.font)
 const out=Drawn.ass(m,W,H,view&&{x:view.x,y:view.y,w:view.kw,h:view.kh}),sigma=Drawn.sigma(m,W,H)
 fs.writeFileSync(path.join(dir,label+'.ass'),out.script)
 const faces=out.font?':fontsdir='+face(out.font,out.bold,label,dir):''
 graph.push('['+label+'in]trim=end_frame=1,format=rgb24,lutrgb=r=0:g=0:b=0,ass=filename='+label+'.ass'+faces+',format=gbrp'+(sigma>.05?',gblur=sigma='+sigma+':steps=2':'')+(m.invert?',negate':'')+'['+label+']')
}
// Blur, sharpen, vignette, mask, rounded corners, border and shadow, on planar RGB with alpha.
function shape(src,i,s,width,graph,view,whole,dir){
 const size=Look.sizes(s,width)
 let chain=src+',format=gbrap'
 if(size.blur>.05)chain+=',premultiply=inplace=1,gblur=sigma='+size.blur+':steps=2,unpremultiply=inplace=1'
 if(s.sharpen){
  // convolution reads whole numbers only.
  const a=Math.round(1000*s.sharpen),kernel='0 '+-a+' 0 '+-a+' '+(1000+4*a)+' '+-a+' 0 '+-a+' 0'
  chain+=',convolution=0m=\''+kernel+'\':1m=\''+kernel+'\':2m=\''+kernel+'\':3m=\'0 0 0 0 1 0 0 0 0\':0rdiv=.001:1rdiv=.001:2rdiv=.001:3rdiv=1'
 }
 // Multiplies colour by `light` and transparency by `cover`, both fixed in time.
 const multiply=(name,light,cover)=>{
  const label=name+i,level=within('255*'+light,view)
  graph.push(chain+',split['+label+'main]['+label+'in]')
  still(label,level,level,level,within('255*'+cover,view),graph)
  chain='['+label+'main]['+label+']blend=all_mode=multiply'
 }
 if(Drawn.is(s.mask)){
  const label='drawn'+i
  graph.push(chain+',split['+label+'main]['+label+'in]')
  stencil(label,s.mask,{whole,view,dir,graph})
  // White whose transparency is the mask, so that multiplying leaves the colours alone.
  graph.push('['+label+']format=rgba,colorchannelmixer=rr=0:ra=1:gg=0:ga=1:bb=0:ba=1:ar=1:aa=0,format=gbrap['+label+'cut]')
  chain='['+label+'main]['+label+'cut]blend=all_mode=multiply'
  s={...s,mask:null}
 }
 const round=s.radius?Look.rounded(s.radius,0).expr():'1'
 const light=s.vignette?Look.vignette(s.vignette).expr():'1',cut=s.mask?Look.mask(s.mask).expr():'1'
 if(size.border){
  if(s.vignette||s.mask)multiply('shade',light,cut)
  const [r,g,b]=[1,3,5].map(n=>parseInt(s.border.color.slice(n,n+2),16)),edge=within('255*(1-'+Look.rounded(s.radius,size.border).expr()+')',view)
  graph.push(chain+',split=3[framed'+i+'][solid'+i+'in][edge'+i+'in]')
  still('solid'+i,r,g,b,255,graph)
  still('edge'+i,edge,edge,edge,edge,graph)
  chain='[framed'+i+'][solid'+i+'][edge'+i+']maskedmerge'
  if(s.radius)multiply('round','1',round)
 }else if(s.vignette||s.mask||s.radius)multiply('shade',light,s.mask&&s.radius?cut+'*'+round:s.mask?cut:round)
 if(s.shadow){
  const {pad,offset,sigma,opacity}=size,grow=(x,y)=>'pad=w=iw+'+2*pad+':h=ih+'+2*pad+':x='+x+':y='+y+':color=black@0'
  graph.push(chain+',split[upper'+i+'][lower'+i+']')
  graph.push('[lower'+i+']'+grow(pad+offset,pad+offset)+',alphaextract,lut=c0=\'val*'+opacity+'\',gblur=sigma='+sigma+':steps=2[cast'+i+']')
  graph.push('[upper'+i+']'+grow(pad,pad)+',split[top'+i+'][solidity'+i+']')
  graph.push('[solidity'+i+']alphaextract[topalpha'+i+']')
  // Black shadow under the picture: the alphas screen together and the colour is weighted by its own.
  graph.push('[topalpha'+i+'][cast'+i+']blend=all_mode=screen[union'+i+']')
  graph.push('[top'+i+']premultiply=inplace=1[weighted'+i+']')
  chain='[weighted'+i+'][union'+i+']alphamerge,unpremultiply=inplace=1'
 }
 return chain
}
// The colour filters of a layer, in the order they apply. Adjustment layers use them too.
function colours({l,i,s,dir,media}){
 const brightness=num(l.brightness,-1,1,0),contrast=num(l.contrast,0,2,1),saturation=num(l.saturation,0,2,1)
 const list=[],preset=Look.preset(l.fx).ff
 if(preset)list.push(preset)
 if(brightness||contrast!==1||saturation!==1)list.push('eq=brightness='+brightness+':contrast='+contrast+':saturation='+saturation)
 if(l.lut){
  if(!/\.cube$/i.test(l.lut))throw Error('Cần tệp LUT .cube')
  fs.copyFileSync(media(l.lut),path.join(dir,'grade'+i+'.cube'))
  list.push('lut3d=file=grade'+i+'.cube')
 }
 if(s.temperature)list.push('colorchannelmixer=rr='+(1+.25*s.temperature).toFixed(4)+':bb='+(1-.25*s.temperature).toFixed(4))
 if(s.hue)list.push('hue=h='+s.hue)
 // Professional grading is the last colour step. With a mask, picture() applies it beside the rest.
 if(s.tone&&!s.toneMask){tones.write(dir,{tone:s.tone});list.push(tones.grade(s.tone))}
 return list
}
// Scales and grades an image or video input. Pushes helper lines to graph and returns the open chain.
// timing: the filters that bring the frames of a layer with a speed curve to their time.
function picture({l,i,index,image,alpha,speed,timing,w,h,d,fps,size,dir,media,graph}){
 const fit=size&&bound(l,size,w,h,d,fps),cut=fit?.cut,shrink=fit?.shrink
 if(shrink)shrunk.set(l,shrink)
 const s=Look.spec(l),scale=baseScale(l),keepX=+(1-s.crop.l-s.crop.r).toFixed(6),keepY=+(1-s.crop.t-s.crop.b).toFixed(6)
 // A picture that starts after the sound of its file keeps its place; its first frame fills the time before.
 let src='['+index+':v]'+(timing||(l.reverse&&!image?'reverse,setpts=(PTS-STARTPTS)/'+speed+',fps='+fps:'setpts=PTS/'+(image?1:speed)+',fps='+fps+':start_time=0'))
 // Cut in source pixels before scaling, so that a narrow crop never enlarges the whole source first.
 if(Look.cropped(s))src+=',crop=w=\'max(1,round(iw*'+keepX+'))\':h=\'max(1,round(ih*'+keepY+'))\':x=\'round(iw*'+s.crop.l+')\':y=\'round(ih*'+s.crop.t+')\':exact=1'
 if(cut)src+=',crop=w=iw-'+2*cut.m+':h=ih-'+2*cut.n+':x='+cut.m+':y='+cut.n+':exact=1,scale=w='+cut.w+':h='+cut.h+',crop='+cut.kw+':'+cut.kh+',setsar=1'
 else if(shrink)src+=',scale=w='+shrink.w+':h='+shrink.h+',setsar=1'
 else src+=',scale=w=\'max(2,round(('+scale.expr+')*'+w+'/2)*2)\':h=-2:eval=frame,setsar=1'
 if(s.chroma)src=chromaKey(src,i,s.chroma,graph)
 const width=shrink?shrink.w:even(scale.value*w)
 // Drawn masks need the height too, so composite.cjs always gives the size of the source with them.
 const whole=shrink?[shrink.w,shrink.h]:size&&(({W,H})=>[W,H])(full(l,...size,w))
 if(s.flipX)src+=',hflip'
 if(s.flipY)src+=',vflip'
 // Before the colours, so that skin is still found under any look.
 if(s.skin){tones.write(dir,{skin:s.skin});src+=tones.smooth(s.skin,width,i,image||alpha||l.alpha||s.chroma?'gbrap':'gbrp')}
 const grading=colours({l,i,s,dir,media})
 if(grading.length){
  if(!image&&!alpha&&!l.alpha&&!s.chroma)src+=','+grading.join(',')
  else{
   // Some color filters negotiate a pixel format without an alpha channel.
   graph.push(src+',format=rgba,split[color'+i+'][mask'+i+']')
   graph.push('[mask'+i+']alphaextract[alpha'+i+']')
   graph.push('[color'+i+']'+grading.join(',')+'[graded'+i+']')
   src='[graded'+i+'][alpha'+i+']alphamerge'
  }
 }
 if(s.tone&&s.toneMask){
  // An ungraded and a graded copy, joined where a still picture of the mask says.
  tones.write(dir,{tone:s.tone})
  const drawn=Drawn.is(s.toneMask),level=drawn?'':within('255*'+Look.mask(s.toneMask).expr(),cut)
  graph.push(src+',format=gbrap,split=3[unmasked'+i+'][masked'+i+'][tone'+i+'in]')
  graph.push('[masked'+i+']'+tones.grade(s.tone)+'[toned'+i+']')
  if(drawn){stencil('tone'+i,s.toneMask,{whole,view:cut,dir,graph});graph.push('[tone'+i+']format=gbrap[tonal'+i+']')}
  else still('tone'+i,level,level,level,'255',graph)
  src='[unmasked'+i+'][toned'+i+'][ton'+(drawn?'al':'e')+i+']maskedmerge=planes=7'
 }
 return Look.shaped(s)?shape(src,i,s,width,graph,cut,whole,dir):src
}
// The shape of an area as a white still picture, no larger than what can show of it.
function cover({l,area,w,h,d,fps}){
 const source=[1000,Math.round(1000*area.tall)],fit=bound(l,source,w,h,d,fps),cut=fit?.cut,{W,H}=full(l,...source,w)
 if(fit?.shrink)shrunk.set(l,fit.shrink)
 const [width,height]=cut?[cut.kw,cut.kh]:fit?[fit.shrink.w,fit.shrink.h]:[W,H]
 const alpha=within(Look.mask({type:area.shape,x:.5,y:.5,w:1,h:1,angle:0,feather:area.feather,invert:false}).expr(),cut)
 // It lasts longer than the layer, whose time place() keeps: rounding to frames must not end it early.
 return 'color=white:s='+width+'x'+height+':r='+fps+',format=rgba,trim=end_frame=1,geq=r=255:g=255:b=255:a=\'255*'+alpha+'\',loop=-1:1:0,setpts=N/('+fps+'*TB),trim=duration='+(d+3/fps)
}
// Multiplies the alpha of the layer by an expression of time. Only four pixels per frame are
// evaluated; they are then stretched to the size of the layer.
function fade(src,i,opacity,d,fps,graph){
 graph.push(src+',split[held'+i+'][dimmed'+i+']')
 graph.push('[dimmed'+i+']alphaextract,split[alone'+i+'][sized'+i+']')
 graph.push('color=white:s=2x2:r='+fps+':d='+d+',format=gray,geq=lum=\'255*clip('+opacity+',0,1)\'[level'+i+']')
 graph.push('[level'+i+'][sized'+i+']scale=w=rw:h=rh:flags=neighbor,setsar=1[veil'+i+']')
 graph.push('[alone'+i+'][veil'+i+']blend=all_mode=multiply[faded'+i+']')
 return '[held'+i+'][faded'+i+']alphamerge'
}
// When a layer that starts at `at` and lasts d is drawn, as a condition for FFmpeg. more adds that time at both ends.
const during=(at,d,more=0)=>'gte(t,'+(at-EARLY-more)+')*lt(t,'+(at+d-EARLY+more)+')'
// Applies opacity, rotation and position to any visible layer, text included, and draws it on `video`.
// Pushes graph lines and returns the label of the new picture. first is the number of the first frame of the video that
// shows the layer, for one that must be right on every frame: its clock then starts as late as that frame does.
function place({l,i,src,scale,video,at,d,w,h,fps,graph,first,when=during(at,d),alpha}){
 const exact=first!==undefined,late=exact?Math.max(0,first/fps-at).toFixed(9):0,since=t=>exact?'('+t+'+'+late+')':t
 const opacity=Motion.expression(l,'opacity',0,1,1,since('T')),rotation=Motion.expression(l,'rotation',-Motion.furthest,Motion.furthest,0,since('t'))
 const pictured=l.kind==='image'||l.kind==='video',blend=pictured?Look.blends[Look.spec(l).blend][1]:''
 if(pictured||l.kind==='adjust')scale=baseScale(l)
 src+=',format=rgba'
 if(opacity!=='1'){
  if(Number.isFinite(+opacity))src+=',colorchannelmixer=aa='+opacity
  else src=fade(src,i,opacity,exact?d+3/fps:d,fps,graph)
 }
 // The corners are cleared: without a colour they would keep what an earlier frame had there.
 if(rotation!=='0')src+=",rotate=angle='("+rotation+")*PI/180':ow='ceil(hypot(iw,ih)/2)*2':oh=ow:c=black@0"
 if(Motion.old(l)==='fade'){
  const t=Math.min(.35,d/2)
  src+=',fade=in:alpha=1:d='+t+',fade=out:alpha=1:st='+(d-t)+':d='+t
 }
 // Changing the size must be the last step: FFmpeg would scale the frames back to the first size
 // wherever it has to convert the pixel format later on.
 let resize=''
 const shrink=shrunk.get(l)
 if(shrink){
  // perspective keeps the size of its input, so zooming inside a canvas of fixed size never makes a huge frame.
  const size='('+Motion.expression(l,'scale',.01,2,.5,since('(max(0,on-1)/'+fps+')'))+')/'+scale.value
  const half=(side,zoom)=>side+'/2/max(0.001,'+size+'*'+zoom+')'
  const dx=half('W',shrink.x),dy=half('H',shrink.y)
  const left="'W/2-"+dx+"'",right="'W/2+"+dx+"'",top="'H/2-"+dy+"'",bottom="'H/2+"+dy+"'"
  resize=',pad=w='+2*even(w)+':h='+2*even(h)+':x=(ow-iw)/2:y=(oh-ih)/2:color=black@0,perspective=sense=source:eval=frame:x0='+left+':y0='+top+':x1='+right+':y1='+top+':x2='+left+':y2='+bottom+':x3='+right+':y3='+bottom
 }else if(scale?.moving){
  const factor='('+(scale.size||sizeExpr(l,since('t')))+')/'+scale.value
  resize=',scale=w=\'max(2,round(iw*'+factor+'/2)*2)\':h=\'max(2,round(ih*'+factor+'/2)*2)\':eval=frame'
 }
 // The last frame is held until the layer is over, also when its file ends early. After setpts tpad would not know the
 // frame rate, and in the format that overlay takes a frame more costs nothing. The video below must be what ends the
 // picture: with eof_action=repeat the last frame of an export got lost.
 const lead=exact?first:Math.floor((at+EARLY)*fps),delay=format=>',format='+format+',tpad=stop_mode=clone:stop='+(Math.ceil(d*fps)+2)+",setpts='round(PTS-STARTPTS+"+lead/fps+"/TB)'"
 const local='(t-'+at+')',x=Motion.expression(l,'x',0,1,.5,local),y=Motion.expression(l,'y',0,1,.5,local),output='[mix'+i+']'
 // overlay of YUV starts on even pixels. A compound is drawn in RGB and has to put its layers on the same ones.
 // Blending is done in RGB in both.
 const even2=expr=>alpha&&!blend?'floor(trunc('+expr+')/2)*2':expr
 const position='x=\''+even2('('+x+')*W-w/2')+'\':y=\''+even2('('+y+')*H-h/2')+'\':enable=\''+when+'\':eof_action=pass:repeatlast=1'
 if(!blend){
  // Padding by odd amounts must stay exact before magnifying, so that path keeps full colour resolution.
  // A see-through canvas is planar RGB: with alpha below, overlay gets the colours of YUV wrong on some frames.
  graph.push(src+(resize?',format='+(shrink?'yuva444p':'yuva420p')+resize:'')+delay(alpha?'gbrap':'yuva420p')+'[overlay'+i+']')
  graph.push(video+'[overlay'+i+']overlay='+position+(alpha?':format=gbrp':'')+output)
  return output
 }
 // Blending needs the layer on a canvas of the frame size: its colour and, separately, its alpha.
 graph.push(src+',format=gbrap,split[paint'+i+'][cover'+i+']')
 graph.push('[paint'+i+']format=gbrp'+resize+delay('gbrap')+'[overlay'+i+']')
 graph.push('[cover'+i+']alphaextract,format=gbrp'+resize+delay('gbrap')+'[matte'+i+'b]')
 if(alpha){
  graph.push(video+'split=3[mix_canvas'+i+'][mix_solid'+i+'][mix_clear'+i+']','[mix_clear'+i+']alphaextract,format=gbrp[mix_there'+i+']')
  video='[mix_solid'+i+']'
 }
 graph.push(video+'format=gbrp,split=4[under'+i+'][below'+i+'][blank'+i+'][void'+i+']')
 graph.push('[blank'+i+']lutrgb=r=0:g=0:b=0[black'+i+']')
 graph.push('[void'+i+']lutrgb=r=0:g=0:b=0[empty'+i+']')
 graph.push('[black'+i+'][overlay'+i+']overlay=format=gbrp:'+position+'[placed'+i+']')
 graph.push('[empty'+i+'][matte'+i+'b]overlay=format=gbrp:'+position+'[area'+i+']')
 if(alpha){
  // The formula of the W3C for a see-through canvas: the layer blends as far as something is below it and is itself
  // where nothing is. Then it goes over the canvas like any other.
  graph.push('[placed'+i+']split[mix_alone'+i+'][mix_mixing'+i+']','[below'+i+'][mix_mixing'+i+']blend=all_mode='+blend+'[blent'+i+']')
  graph.push('[mix_alone'+i+'][blent'+i+'][mix_there'+i+']maskedmerge[mix_toned'+i+']','[area'+i+']extractplanes=g[mix_own'+i+']','[mix_toned'+i+'][mix_own'+i+']alphamerge[mix_top'+i+']')
  graph.push('[under'+i+']nullsink','[mix_canvas'+i+'][mix_top'+i+']overlay=format=gbrp'+output)
  return output
 }
 graph.push('[below'+i+'][placed'+i+']blend=all_mode='+blend+'[blent'+i+']')
 graph.push('[under'+i+'][blent'+i+'][area'+i+']maskedmerge,format=yuv420p'+output)
 return output
}
module.exports={during,cover,picture,place,sized,limits,colours,shape}

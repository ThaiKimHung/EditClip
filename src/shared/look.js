'use strict'
// Colour, shape and compositing of picture layers. paint() is the browser preview of what
// src/server/layers/visual.cjs renders; every option must be handled in both.
;(()=>{
 const Motion=typeof module!=='undefined'?require('./motion.js'):window.Motion
 const Lut=typeof module!=='undefined'?require('./lut.js'):window.Lut
 const Moves=typeof module!=='undefined'?require('./moves.js'):window.Moves
 const Tone=typeof module!=='undefined'?require('./tone.js'):window.Tone
 const Drawn=typeof module!=='undefined'?require('./drawn.js'):window.Drawn
 const {num}=Motion
 const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
 // New presets are a colour matrix (rr,rg,rb,gr,gg,gb,br,bg,bb) followed by eq, so that
 // the preview can use the same numbers as the export.
 const presets={
  '':{label:'Gốc'},
  mono:{label:'Đen trắng',css:'grayscale(1)',ff:'hue=s=0'},
  warm:{label:'Nắng ấm',css:'sepia(.3) saturate(1.1)',ff:'colorbalance=rs=.12:bs=-.1'},
  bold:{label:'Rực rỡ',css:'saturate(1.35) contrast(1.1)',ff:'eq=saturation=1.35:contrast=1.1'},
  cinema:{label:'Điện ảnh',mix:[1.08,0,0,0,1,0,0,0,.9],eq:{contrast:1.15,saturation:.85}},
  vintage:{label:'Hoài cổ',mix:[.65,.4,.1,.2,.8,.06,.15,.3,.5],eq:{contrast:.9,brightness:.03}},
  cool:{label:'Lạnh',mix:[.88,0,0,0,1,0,0,0,1.16]},
  faded:{label:'Phai màu',eq:{contrast:.78,brightness:.07,saturation:.7}},
  contrast:{label:'Tương phản cao',eq:{contrast:1.4,saturation:1.05}},
  soft:{label:'Dịu nhẹ',eq:{contrast:.9,brightness:.05,saturation:1.1}},
  noir:{label:'Đen trắng đậm',eq:{contrast:1.4,brightness:-.04,saturation:0}},
  sunset:{label:'Hoàng hôn',mix:[1.15,.05,0,0,.96,0,0,0,.8],eq:{saturation:1.15}},
  skin:{label:'Da hồng hào',mix:[1.05,.02,0,.01,1,0,.02,.02,.97],eq:{contrast:.95,brightness:.04,saturation:1.05}},
  food:{label:'Món ngon',mix:[1.1,.02,0,0,1.02,0,0,0,.9],eq:{contrast:1.08,brightness:.02,saturation:1.3}},
  nature:{label:'Thiên nhiên',mix:[.97,.02,0,0,1.06,0,0,.02,1.02],eq:{contrast:1.08,saturation:1.28}},
  teal:{label:'Cam xanh điện ảnh',mix:[1.2,-.04,-.12,-.03,1.03,.02,-.16,.12,1.06],eq:{contrast:1.12,saturation:.98}},
  film:{label:'Phim nhựa',mix:[1.02,.03,0,.02,.98,.02,.03,.05,.86],eq:{contrast:.92,brightness:.03,saturation:.88}},
  pastel:{label:'Pastel',mix:[1.02,.02,.02,.02,1,.02,.03,.02,1.04],eq:{contrast:.82,brightness:.07,saturation:.85}},
  moody:{label:'Trầm lắng',mix:[.96,0,0,0,.98,.02,0,.03,1.02],eq:{contrast:1.18,brightness:-.05,saturation:.68}},
  summer:{label:'Mùa hè',mix:[1.06,.02,0,.01,1.02,0,0,.03,1],eq:{contrast:1.05,brightness:.04,saturation:1.2}},
  mint:{label:'Xanh bạc hà',mix:[.92,.02,0,.02,1.05,.02,0,.06,1],eq:{contrast:.95,brightness:.03,saturation:.95}},
  night:{label:'Đêm neon',mix:[1.04,0,.08,0,.9,.06,.08,0,1.18],eq:{contrast:1.2,brightness:-.03,saturation:1.3}},
  golden:{label:'Giờ vàng',mix:[1.12,.05,0,.02,1.01,0,0,.02,.82],eq:{contrast:1.04,brightness:.03,saturation:1.12}},
  rose:{label:'Hồng phấn',mix:[1.08,.02,.02,0,.96,.02,.04,.02,1.02],eq:{contrast:.92,brightness:.04,saturation:.95}},
  sepia:{label:'Nâu đỏ',mix:[.45,.62,.13,.36,.56,.11,.28,.43,.09],eq:{contrast:1.05}},
  bleach:{label:'Bạc màu gắt',eq:{contrast:1.35,brightness:.02,saturation:.45}},
  matte:{label:'Đen mờ',mix:[1,0,.03,0,1,.02,.02,.02,1],eq:{contrast:.8,brightness:.05,saturation:.92}},
  forest:{label:'Rừng sâu',mix:[.92,.04,0,.02,1.02,0,0,.05,.88],eq:{contrast:1.12,brightness:-.03,saturation:.95}},
  ocean:{label:'Biển xanh',mix:[.88,.02,.02,0,1.02,.04,0,.08,1.12],eq:{contrast:1.06,saturation:1.15}},
  snow:{label:'Tuyết trắng',mix:[.96,0,.02,0,1,.02,.02,.02,1.08],eq:{contrast:.96,brightness:.09,saturation:.8}},
  coffee:{label:'Quán cà phê',mix:[1.08,.06,0,.03,.95,0,.02,.04,.78],eq:{contrast:1.02,brightness:-.01,saturation:.82}},
  retro:{label:'Băng từ 90',mix:[1.05,0,.06,.02,.95,.04,.06,0,1.05],eq:{contrast:.88,brightness:.03,saturation:1.25}},
  drama:{label:'Kịch tính',mix:[1.05,0,-.04,0,1,0,-.04,.04,1.04],eq:{contrast:1.32,brightness:-.05,saturation:.82}},
  clean:{label:'Trong trẻo',mix:[1,0,0,0,1.02,0,0,0,1.05],eq:{contrast:1.06,brightness:.05,saturation:1.08}}
 }
 const mixNames=['rr','rg','rb','gr','gg','gb','br','bg','bb']
 for(const x of Object.values(presets))if(x.mix||x.eq){
  const chain=[]
  if(x.mix)chain.push('colorchannelmixer='+x.mix.map((v,i)=>mixNames[i]+'='+v).join(':'))
  if(x.eq)chain.push('eq='+Object.entries(x.eq).map(([k,v])=>k+'='+v).join(':'))
  x.ff=chain.join(',')
 }
 const preset=id=>presets[Object.hasOwn(presets,id||'')?id||'':'']
 // [label, FFmpeg blend mode, CSS mix-blend-mode]
 const blends={
  '':['Bình thường'],
  multiply:['Nhân','multiply','multiply'],
  screen:['Màn hình','screen','screen'],
  overlay:['Chồng lớp','overlay','overlay'],
  darken:['Làm tối','darken','darken'],
  lighten:['Làm sáng','lighten','lighten'],
  softlight:['Ánh sáng dịu','softlight','soft-light'],
  hardlight:['Ánh sáng gắt','hardlight','hard-light'],
  add:['Cộng sáng','addition','plus-lighter'],
  difference:['Khác biệt','difference','difference']
 }
 const masks={'':'Không',circle:'Tròn / bầu dục',rect:'Chữ nhật',linear:'Đường thẳng',...Drawn.types}
 const hex=v=>/^#[0-9a-f]{6}$/i.test(v)?String(v).toLowerCase():''
 // The shape of a mask, or null for none.
 const shapeMask=m=>Drawn.is(m)?Drawn.clean(m):m&&m.type&&Object.hasOwn(masks,m.type)?{
  type:m.type,x:num(m.x,0,1,.5),y:num(m.y,0,1,.5),w:num(m.w,.01,2,.6),h:num(m.h,.01,2,.6),
  angle:num(m.angle,-180,180,0),feather:num(m.feather,0,1,0),invert:m.invert===true
 }:null
 // The safe numbers behind the optional fields of a layer. Project files are not trusted.
 function spec(l){
  const crop={}
  for(const side of 'ltrb')crop[side]=num(l.crop?.[side],0,.9,0)
  for(const [a,b] of [['l','r'],['t','b']]){
   const sum=crop[a]+crop[b]
   if(sum>.95){crop[a]=+(crop[a]*.95/sum).toFixed(6);crop[b]=+(crop[b]*.95/sum).toFixed(6)}
  }
  const c=l.chroma,borderWidth=num(l.border?.w,0,.2,0)
  return {
   crop,flipX:l.flipX===true,flipY:l.flipY===true,
   radius:num(l.radius,0,.5,0),
   border:borderWidth?{w:borderWidth,color:hex(l.border.color)||'#ffffff'}:null,
   shadow:num(l.shadow,0,1,0),
   temperature:num(l.temperature,-1,1,0),hue:num(l.hue,-180,180,0),
   mosaic:num(l.mosaic,0,1,0),blur:num(l.blur,0,1,0),sharpen:num(l.sharpen,0,1,0),vignette:num(l.vignette,0,1,0),
   blend:Object.hasOwn(blends,l.blend||'')?l.blend||'':'',
   mask:shapeMask(l.mask),
   // Professional colour grading, where it applies, and skin smoothing. An adjustment layer has only the first.
   tone:Tone.clean(l.tone),toneMask:l.kind==='adjust'?null:shapeMask(l.toneMask),skin:l.kind==='adjust'?0:Tone.strength(l.skin),
   chroma:c&&hex(c.color)?{color:hex(c.color),similarity:num(c.similarity,.01,1,.15),smooth:num(c.smooth,0,1,.05)}:null
  }
 }
 // The part of the picture an adjustment layer covers, or null for all of it: its place, size and turn are those of
 // other layers, `tall` is its height in widths and `feather` how soft its edge is.
 const shapes={circle:'Hình tròn',rect:'Chữ nhật'}
 function area(l){
  const a=l.area
  return l.kind==='adjust'&&a&&Object.hasOwn(shapes,a.shape)?{shape:a.shape,tall:num(a.tall,.1,5,1),feather:num(a.feather,0,1,0)}:null
 }
 // The side of the squares of the mosaic in a frame of this width. Even, because colour is
 // stored at half size and would drift away from squares with an odd side.
 const tile=(mosaic,width)=>Math.max(2,2*Math.round(width*(.002+.038*mosaic)))
 const cropped=s=>!!(s.crop.l||s.crop.t||s.crop.r||s.crop.b)
 // Features that change the shape or need the picture as a whole, after the colour grading.
 const shaped=s=>!!(s.blur||s.sharpen||s.vignette||s.mask||s.radius||s.border||s.shadow)
 const needsCanvas=(s,l)=>!!(shaped(s)||s.tone||s.skin||s.chroma||cropped(s)||s.flipX||s.flipY||s.temperature||s.hue||preset(l.fx).mix||preset(l.fx).eq)
 // Lengths in pixels for a picture that is W pixels wide after cropping.
 function sizes(s,W){
  const offset=s.shadow?Math.round(W*.04*s.shadow):0,sigma=s.shadow?+Math.max(.5,W*.02*s.shadow).toFixed(3):0
  return {
   blur:+(s.blur*W*.03).toFixed(3),
   border:s.border?Math.max(1,Math.round(s.border.w*W)):0,
   offset,sigma,pad:s.shadow?offset+Math.ceil(2.5*sigma):0,
   opacity:s.shadow?+(.35+.4*s.shadow).toFixed(3):0
  }
 }
 const despill=color=>{
  const [r,g,b]=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16))
  return g>r&&g>b?'green':b>r&&b>g?'blue':''
 }
 // Each map exists twice: as a function for the preview and as a geq expression for the export.
 // X and Y are pixel indices, W and H the size of the picture.
 const box=(dx,dy,r)=>Math.hypot(Math.max(dx,0),Math.max(dy,0))+Math.min(Math.max(dx,dy),0)-r
 const boxExpr=(dx,dy,r)=>'(hypot(max('+dx+',0),max('+dy+',0))+min(max('+dx+','+dy+'),0)-'+r+')'
 function rounded(radius,inset){
  return {
   at(X,Y,W,H){
    const r=Math.max(0,radius*Math.min(W,H)-inset)
    return clamp(.5-box(Math.abs(X+.5-W/2)-(W/2-inset-r),Math.abs(Y+.5-H/2)-(H/2-inset-r),r),0,1)
   },
   expr(){
    const r='max(0,'+radius+'*min(W,H)-'+inset+')'
    return 'clip(.5-'+boxExpr('(abs(X+.5-W/2)-(W/2-'+inset+'-'+r+'))','(abs(Y+.5-H/2)-(H/2-'+inset+'-'+r+'))',r)+',0,1)'
   }
  }
 }
 function vignette(v){
  return {
   at(X,Y,W,H){
    const u=clamp((Math.hypot((X+.5-W/2)/(W/2),(Y+.5-H/2)/(H/2))/Math.SQRT2-.3)/.7,0,1)
    return 1-v*u*u*(3-2*u)
   },
   expr(){
    const u='clip((hypot((X+.5-W/2)/(W/2),(Y+.5-H/2)/(H/2))/sqrt(2)-.3)/.7,0,1)'
    return '(1-'+v+'*pow('+u+',2)*(3-2*'+u+'))'
   }
  }
 }
 function mask(m){
  if(Drawn.is(m))return {at:drawnAt(m)}
  const a=m.angle*Math.PI/180,sin=+Math.sin(a).toFixed(6),cos=+Math.cos(a).toFixed(6)
  return {
   at(X,Y,W,H){
    const x=X+.5-m.x*W,y=Y+.5-m.y*H,rx=m.w*W/2,ry=m.h*H/2
    const d=m.type==='linear'?x*sin+y*cos:m.type==='rect'?box(Math.abs(x)-rx,Math.abs(y)-ry,0):(Math.hypot(x/rx,y/ry)-1)*Math.min(rx,ry)
    const c=clamp(.5-d/Math.max(1,m.feather*Math.min(W,H)/2),0,1)
    return m.invert?1-c:c
   },
   expr(){
    const x='(X+.5-'+m.x+'*W)',y='(Y+.5-'+m.y+'*H)',rx='('+m.w+'*W/2)',ry='('+m.h+'*H/2)'
    const d=m.type==='linear'?'('+x+'*'+sin+'+'+y+'*'+cos+')':m.type==='rect'?boxExpr('(abs('+x+')-'+rx+')','(abs('+y+')-'+ry+')',0):'((hypot('+x+'/'+rx+','+y+'/'+ry+')-1)*min('+rx+','+ry+'))'
    const c='clip(.5-'+d+'/max(1,'+m.feather+'*min(W,H)/2),0,1)'
    return m.invert?'(1-'+c+')':c
   }
  }
 }

 // ---- Browser preview ----
 // Writes a style only when it changed, because this runs for every layer on every frame.
 function put(node,name,value){
  const written=node.written??={}
  if(written[name]!==value){written[name]=value;node.style[name]=value}
 }
 // RGB to limited range BT.601 and back, as FFmpeg converts before its YUV filters.
 const luma=(r,g,b)=>16+.256788*r+.504129*g+.097906*b
 const chromaU=(r,g,b)=>128-.148223*r-.290993*g+.439216*b
 const chromaV=(r,g,b)=>128+.439216*r-.367788*g-.071427*b
 // One plane of the eq filter, with its integer arithmetic (it truncates the brightness to hundredths).
 function level(value,contrast,brightness){
  const c=Math.trunc(Math.fround(contrast)*4096),b=Math.floor(Math.trunc(100*Math.fround(brightness)+100)*511/200)-128-Math.floor(c/32)
  return clamp(Math.floor(Math.round(value)*c/4096)+b,0,255)
 }
 // The tables of LUT files by their id: null while one is read, false when it cannot be used.
 const luts=new Map(),isCube=l=>/\.cube$/i.test(l.lut)
 async function readLut(id,wait){
  let table=null
  try{
   const reply=await fetch('file/'+encodeURIComponent(id))
   // FFmpeg does not pass over a byte order mark either.
   if(reply.ok)table=Lut.parse(new TextDecoder('utf-8',{ignoreBOM:true}).decode(await reply.arrayBuffer()))||false
  }catch{}
  if(table===null)return setTimeout(readLut,wait,id,Math.min(60000,wait*2))
  luts.set(id,table)
  api.onlut?.()
 }
 function lutOf(l){
  if(!l.lut||!isCube(l))return null
  if(!luts.has(l.lut)){luts.set(l.lut,null);readLut(l.lut,1000)}
  return luts.get(l.lut)||null
 }
 const lutFailed=l=>!!l.lut&&(!isCube(l)||luts.get(l.lut)===false)
 // Changes RGBA data in place: green screen, preset, brightness/contrast/saturation, LUT, temperature, hue, and then the
 // professional grading, only as far as `cover` says when it has a mask.
 function grade(data,s,l,lut,cover){
  const toned=s.tone&&Tone.lut(s.tone)
  const look=preset(l.fx),brightness=num(l.brightness,-1,1,0),contrast=num(l.contrast,0,2,1),saturation=num(l.saturation,0,2,1)
  const graded=[look.eq,{brightness,contrast,saturation}].filter(x=>x&&((x.brightness||0)!==0||(x.contrast??1)!==1||(x.saturation??1)!==1))
  const angle=s.hue*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle)
  const key=s.chroma&&[1,3,5].map(i=>parseInt(s.chroma.color.slice(i,i+2),16))
  const keyU=key&&Math.round(chromaU(...key)),keyV=key&&Math.round(chromaV(...key)),spill=s.chroma&&despill(s.chroma.color)
  const point=[0,0,0]
  const m=look.mix,warm=1+.25*s.temperature,cold=1-.25*s.temperature
  for(let i=0;i<data.length;i+=4){
   let r=data[i],g=data[i+1],b=data[i+2]
   if(key){
    const diff=Math.hypot(chromaU(r,g,b)-keyU,chromaV(r,g,b)-keyV)/(255*Math.SQRT2)
    data[i+3]*=s.chroma.smooth>.0001?clamp((diff-s.chroma.similarity)/s.chroma.smooth,0,1):+(diff>s.chroma.similarity)
    if(spill==='green')g-=Math.max(0,g-(r+b)/2)
    if(spill==='blue')b-=Math.max(0,b-(r+g)/2)
   }
   if(m){
    const R=m[0]*r+m[1]*g+m[2]*b,G=m[3]*r+m[4]*g+m[5]*b,B=m[6]*r+m[7]*g+m[8]*b
    r=clamp(R,0,255);g=clamp(G,0,255);b=clamp(B,0,255)
   }
   const toRgb=(Y,U,V)=>{
    const c=1.164383*(Y-16)
    r=clamp(c+1.596027*(V-128),0,255);g=clamp(c-.391762*(U-128)-.812968*(V-128),0,255);b=clamp(c+2.017232*(U-128),0,255)
   }
   for(const x of graded){
    const contrast=x.contrast??1,brightness=x.brightness||0,saturation=x.saturation??1
    let Y=luma(r,g,b),U=chromaU(r,g,b),V=chromaV(r,g,b)
    if(contrast!==1||brightness)Y=level(Y,contrast,brightness)
    if(saturation!==1){U=level(U,saturation,0);V=level(V,saturation,0)}
    toRgb(Y,U,V)
   }
   if(lut){
    point[0]=r;point[1]=g;point[2]=b
    Lut.apply(lut,point)
    r=point[0];g=point[1];b=point[2]
   }
   if(s.temperature){r=clamp(r*warm,0,255);b=clamp(b*cold,0,255)}
   if(s.hue){
    const U=chromaU(r,g,b)-128,V=chromaV(r,g,b)-128
    toRgb(luma(r,g,b),cos*U-sin*V+128,sin*U+cos*V+128)
   }
   if(toned){
    point[0]=r;point[1]=g;point[2]=b
    Lut.apply(toned,point)
    const k=cover?cover[i/4]:1
    r+=(point[0]-r)*k;g+=(point[1]-g)*k;b+=(point[2]-b)*k
   }
   data[i]=r;data[i+1]=g;data[i+2]=b
  }
 }
 function sharpen(image,amount){
  const {width:w,height:h,data}=image,from=data.slice()
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=(y*w+x)*4,up=y?i-w*4:i,down=y<h-1?i+w*4:i,left=x?i-4:i,right=x<w-1?i+4:i
   for(let c=0;c<3;c++)data[i+c]=(1+4*amount)*from[i+c]-amount*(from[up+c]+from[down+c]+from[left+c]+from[right+c])
  }
 }
 function canvasOf(holder,name,width,height){
  const c=(holder.buffers??={})[name]??=document.createElement('canvas')
  if(c.width!==width||c.height!==height){c.width=width;c.height=height}
  return c
 }
 // A gaussian blur that repeats the edge pixels, so borders do not fade like a plain canvas filter.
 function blurred(holder,source,sigma){
  const w=source.width,h=source.height,p=Math.ceil(sigma*3)
  const wide=canvasOf(holder,'wide',w+2*p,h+2*p),x=wide.getContext('2d')
  x.clearRect(0,0,wide.width,wide.height)
  for(const [sx,sw,dx,dw] of [[0,1,0,p],[0,w,p,w],[w-1,1,p+w,p]])
   for(const [sy,sh,dy,dh] of [[0,1,0,p],[0,h,p,h],[h-1,1,p+h,p]])x.drawImage(source,sx,sy,sw,sh,dx,dy,dw,dh)
  const out=canvasOf(holder,'soft',w,h),y=out.getContext('2d')
  y.clearRect(0,0,w,h);y.filter='blur('+sigma+'px)';y.drawImage(wide,-p,-p);y.filter='none'
  return out
 }
 function shapeMaps(holder,s,W,H,border){
  const key=JSON.stringify([s.vignette,s.mask,Drawn.fresh(s.mask),s.radius,border,W,H])
  if(holder.mapKey===key)return holder.maps
  const vig=s.vignette&&vignette(s.vignette),cut=s.mask&&mask(s.mask),round=s.radius&&rounded(s.radius,0),inner=border&&rounded(s.radius,border)
  const gain=new Float32Array(W*H),alpha=new Float32Array(W*H),edge=new Float32Array(W*H),cover=new Float32Array(W*H)
  for(let y=0,i=0;y<H;y++)for(let x=0;x<W;x++,i++){
   gain[i]=vig?vig.at(x,y,W,H):1
   alpha[i]=cut?cut.at(x,y,W,H):1
   edge[i]=inner?1-inner.at(x,y,W,H):0
   cover[i]=round?round.at(x,y,W,H):1
  }
  holder.mapKey=key
  return holder.maps={gain,alpha,edge,cover}
 }
 // A drawn mask as a function of the pixel. The export paints it by itself, see visual.cjs.
 function drawnAt(m){
  let show
  return (X,Y,W,H)=>{
   if(!show){
    const holder={},canvas=canvasOf(holder,'mask',W,H),sigma=Drawn.sigma(m,W,H)
    Drawn.paint(canvas.getContext('2d'),m,W,H)
    show=(sigma>.05?blurred(holder,canvas,sigma):canvas).getContext('2d').getImageData(0,0,W,H).data
   }
   const c=show[4*(Y*W+X)+3]/255
   return m.invert?1-c:c
  }
 }
 // How far the grading applies at every pixel of the picture.
 function coverage(holder,m,W,H){
  const key=JSON.stringify([m,Drawn.fresh(m),W,H])
  if(holder.coverKey!==key){
   const at=mask(m).at,cover=new Float32Array(W*H)
   for(let y=0,i=0;y<H;y++)for(let x=0;x<W;x++,i++)cover[i]=at(x,y,W,H)
   holder.coverKey=key;holder.cover=cover
  }
  return holder.cover
 }
 // Draws the finished layer into holder.canvas. Returns the width of that canvas relative to the picture.
 function compose(holder,source,nw,nh,s,l,W,lut){
  const {crop}=s,keepX=1-crop.l-crop.r,keepY=1-crop.t-crop.b
  const H=Math.max(2,Math.round(W/keepX*nh/nw*keepY)),size=sizes(s,W)
  let pic=canvasOf(holder,'pic',W,H)
  const x=pic.getContext('2d',{willReadFrequently:true})
  x.save()
  x.clearRect(0,0,W,H)
  x.translate(s.flipX?W:0,s.flipY?H:0);x.scale(s.flipX?-1:1,s.flipY?-1:1)
  const look=preset(l.fx)
  x.filter=!s.skin&&look.css||'none'
  x.drawImage(source,crop.l*nw,crop.t*nh,keepX*nw,keepY*nh,0,0,W,H)
  x.restore()
  // The export smooths the skin before any colour, so the CSS look comes afterwards here.
  if(s.skin){
   const image=x.getImageData(0,0,W,H)
   Tone.smooth(image.data,W,H,s.skin)
   x.putImageData(image,0,0)
   if(look.css){x.save();x.filter=look.css;x.globalCompositeOperation='copy';x.drawImage(pic,0,0);x.restore()}
  }
  if(lut||s.tone||s.chroma||s.temperature||s.hue||look.mix||look.eq||(l.brightness||0)!==0||(l.contrast??1)!==1||(l.saturation??1)!==1){
   const image=x.getImageData(0,0,W,H)
   grade(image.data,s,l,lut,s.tone&&s.toneMask?coverage(holder,s.toneMask,W,H):null)
   x.putImageData(image,0,0)
  }
  if(size.blur>.05){
   const soft=blurred(holder,pic,size.blur)
   x.clearRect(0,0,W,H);x.drawImage(soft,0,0)
  }
  if(s.sharpen||s.vignette||s.mask||s.radius||size.border){
   const image=x.getImageData(0,0,W,H),data=image.data
   if(s.sharpen)sharpen(image,s.sharpen)
   const {gain,alpha,edge,cover}=shapeMaps(holder,s,W,H,size.border)
   const color=size.border?[1,3,5].map(i=>parseInt(s.border.color.slice(i,i+2),16)):[0,0,0]
   for(let i=0,p=0;p<W*H;p++,i+=4){
    const e=edge[p]
    for(let c=0;c<3;c++)data[i+c]=data[i+c]*gain[p]*(1-e)+color[c]*e
    data[i+3]=(data[i+3]*alpha[p]*(1-e)+255*e)*cover[p]
   }
   x.putImageData(image,0,0)
  }
  const out=holder.canvas,{pad,offset}=size,fullW=W+2*pad,fullH=H+2*pad
  if(out.width!==fullW||out.height!==fullH){out.width=fullW;out.height=fullH}
  const o=out.getContext('2d')
  o.clearRect(0,0,fullW,fullH)
  if(s.shadow){
   const dark=canvasOf(holder,'dark',W,H),d=dark.getContext('2d')
   d.clearRect(0,0,W,H);d.drawImage(pic,0,0)
   d.globalCompositeOperation='source-in';d.fillStyle='#000';d.fillRect(0,0,W,H);d.globalCompositeOperation='source-over'
   o.globalAlpha=size.opacity;o.filter='blur('+size.sigma+'px)'
   o.drawImage(dark,pad+offset,pad+offset)
   o.globalAlpha=1;o.filter='none'
  }
  o.drawImage(pic,pad,pad)
  return fullW/W
 }
 // Widest the layer gets, so the preview keeps one resolution while its size animates.
 const widest=l=>l.keys?.length?Math.max(...l.keys.map(k=>num(k.scale??l.scale,.01,2,.4))):num(l.scale,.01,2,.4)
 function render(node){
  const holder=node.fx
  if(!holder)return
  const {l,s,p,box,lut}=holder.args
  const video=node.tagName==='VIDEO',nw=video?node.videoWidth:node.naturalWidth,nh=video?node.videoHeight:node.naturalHeight
  if(!nw||!nh||video&&node.readyState<2)return
  // Video is redrawn every frame, so it is kept smaller than a still picture.
  const W=Math.max(2,Math.min(video?640:960,Math.round(widest(l)*box.width*(window.devicePixelRatio||1))))
  const key=JSON.stringify([s,Drawn.fresh(s.mask),Drawn.fresh(s.toneMask),l.fx,l.brightness,l.contrast,l.saturation,lut&&l.lut,W,node.currentSrc||node.src,video?node.currentTime:0])
  if(key!==holder.key){
   holder.spread=compose(holder,node,nw,nh,s,l,W,lut)
   holder.key=key
  }
  put(holder.canvas,'width',p.scale*holder.spread*100+'%')
 }
 function hide(node){
  if(node.fx)node.fx.canvas.hidden=true
 }
 function drop(node){
  node.fx?.canvas.remove()
  delete node.fx
 }
 function attach(node){
  if(!node.fx){
   const canvas=document.createElement('canvas')
   canvas.className='li-fx'
   canvas.source=node
   node.after(canvas)
   node.fx={canvas}
   if(!node.fxEvents){
    node.fxEvents=true
    const again=()=>{if(node.fx){node.fx.key='';render(node)}}
    for(const name of ['load','loadeddata','seeked'])node.addEventListener(name,again)
   }
  }
  return node.fx
 }
 // p is the animated pose, box the preview size in pixels.
 function paint(node,l,t,p,box){
  const style=node.style,s=spec(l),lut=lutOf(l)
  put(node,'mixBlendMode',blends[s.blend][2]||'')
  put(node,'width',p.scale*100+'%')
  if(!lut&&!needsCanvas(s,l)){
   drop(node)
   put(node,'opacity',p.opacity)
   put(node,'filter',[preset(l.fx).css||'','brightness('+(1+(l.brightness||0))+')','contrast('+(l.contrast??1)+')','saturate('+(l.saturation??1)+')'].join(' ').trim())
   return
  }
  const holder=attach(node),canvas=holder.canvas
  for(const name of ['left','top','transform','zIndex','mixBlendMode'])put(canvas,name,style[name])
  put(canvas,'opacity',p.opacity)
  canvas.hidden=false
  put(node,'filter','')
  // The element stays in the page to decode and play; only the canvas is seen.
  put(node,'opacity',0)
  holder.args={l,s,p,box,lut}
  render(node)
 }
 // ---- Adjustment layers ----
 // The colour steps of src/server/layers/adjust.cjs, in its order, as 4x5 SVG colour matrices.
 // `lut`, when given, and the table of the professional grading stand between them as they are.
 function matrices(l,lut){
  const track=typeof module!=='undefined'?require('./track.js'):window.Track
  const s=spec(l),look=preset(l.fx),steps=[],neutral={brightness:0,contrast:1,saturation:1,temperature:0}
  const tone=values=>{
   const a={...neutral,...values}
   if(Object.keys(neutral).every(k=>a[k]===neutral[k]))return
   // The eq filter counts brightness in whole levels and truncates on the way, as level() does.
   const eq=a.brightness!==0||a.contrast!==1||a.saturation!==1
   if(eq)a.brightness=(Math.floor(Math.trunc(100*Math.fround(a.brightness)+100)*511/200)-256)/255
   steps.push(track.matrix(a))
  }
  const rgb=rows=>rows.map(r=>[...r,0,0]).concat([[0,0,0,1,0]])
  if(look.mix)steps.push(rgb([0,3,6].map(i=>look.mix.slice(i,i+3))))
  if(l.fx==='mono')tone({saturation:0})
  if(l.fx==='bold')tone({saturation:1.35,contrast:1.1})
  if(look.eq)tone(look.eq)
  tone({brightness:num(l.brightness,-1,1,0),contrast:num(l.contrast,0,2,1),saturation:num(l.saturation,0,2,1)})
  if(lut)steps.push(lut)
  tone({temperature:s.temperature})
  if(s.hue){
   // Turns the two colour differences and leaves the brightness, like the hue filter.
   const cos=Math.cos(s.hue*Math.PI/180),sin=Math.sin(s.hue*Math.PI/180)
   const u=[-.168736,-.331264,.5],v=[.5,-.418688,-.081312],y=[.299,.587,.114]
   const U=u.map((x,i)=>cos*x-sin*v[i]),V=u.map((x,i)=>sin*x+cos*v[i])
   steps.push(rgb([[0,1.402],[-.344136,-.714136],[1.772,0]].map(([a,b])=>y.map((x,i)=>x+a*U[i]+b*V[i]))))
  }
  if(s.tone)steps.push(Tone.lut(s.tone))
  return steps
 }
 const svg=(parent,tag,values)=>{
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag)
  for(const [key,value] of Object.entries(values))node.setAttribute(key,value)
  parent.append(node)
  return node
 }
 // Lut.curves as filter steps: each channel alone through its curves, the sum, and the curve of the sum.
 function table(filter,lut,n,values){
  const {terms,tables}=lut.curves??=Lut.curves(lut),name=k=>'lut'+n+k
  const transfer=(rows,values)=>{
   const node=svg(filter,'feComponentTransfer',values)
   'RGB'.split('').forEach((c,i)=>svg(node,'feFunc'+c,{type:'table',tableValues:rows[i].map(v=>v.toFixed(4)).join(' ')}))
  }
  terms.forEach((rows,k)=>{
   const row=[0,1,2,3,4].map(i=>+(i===k)).join(' ')
   svg(filter,'feColorMatrix',{in:n?name('from'):'SourceGraphic',values:[row,row,row,'0 0 0 1 0'].join(' ')})
   transfer(rows,{result:name(k)})
  })
  const add=(a,b)=>svg(filter,'feComposite',{operator:'arithmetic',k2:1,k3:1,...a&&{in:a},in2:b})
  add(name(0),name(1));add('',name(2))
  transfer(tables,{...values})
 }
 // Matrices and tables, one after the other, as the content of an SVG filter.
 function chain(filter,steps){
  steps.forEach((step,n)=>{
   // A table starts from a named picture, because it uses it three times.
   const next=steps[n+1]?.size?{result:'lut'+(n+1)+'from'}:null
   if(step.size)table(filter,step,n,next)
   else svg(filter,'feColorMatrix',{values:step.flat().join(' '),...next})
  })
 }
 // Squares of `side` pixels: one point of each square is kept and spread over it.
 function squares(filter,side,after){
  const half=Math.floor(side/2),part={x:0,y:0,width:side,height:side}
  svg(filter,'feFlood',{x:half,y:half,width:1,height:1,'flood-color':'#fff',result:'dot'})
  svg(filter,'feComposite',{in:'dot',in2:'dot',operator:'over',...part})
  svg(filter,'feTile',{result:'dots'})
  svg(filter,'feComposite',{in:after,in2:'dots',operator:'in'})
  svg(filter,'feMorphology',{operator:'dilate',radius:half,result:'squares'})
  // A square cut by the right or bottom edge may have lost its point. Its neighbour then goes on there.
  for(const [way,from,to] of [['dx','squares','wide'],['dy','wide','all']]){
   svg(filter,'feOffset',{in:from,[way]:half+1,result:'next'})
   svg(filter,'feComposite',{in:from,in2:'next',operator:'over',result:to})
  }
 }
 // Red to the right and blue to the left by n pixels. What is missing at the edge stays as it was.
 function split(filter,n){
  const part=(rows,by,name)=>{
   svg(filter,'feColorMatrix',{in:'SourceGraphic',values:rows+' 0 0 0 1 0',result:name})
   if(!by)return
   svg(filter,'feOffset',{in:name,dx:by,result:name+'by'})
   svg(filter,'feComposite',{in:name+'by',in2:name,operator:'over',result:name})
  }
  part('1 0 0 0 0 0 0 0 0 0 0 0 0 0 0',n,'red');part('0 0 0 0 0 0 0 0 0 0 0 0 1 0 0',-n,'blue');part('0 0 0 0 0 0 1 0 0 0 0 0 0 0 0',0,'green')
  svg(filter,'feComposite',{operator:'arithmetic',k2:1,k3:1,in:'red',in2:'green',result:'two'})
  svg(filter,'feComposite',{operator:'arithmetic',k2:1,k3:1,in:'two',in2:'blue'})
 }
 // Grain is added to the picture and taken from it alike, so that dark places do not get lighter. The browser draws
 // one of a few patterns for every frame of a film.
 const patterns=8
 function speckle(filter,strength,seed){
  svg(filter,'feTurbulence',{type:'fractalNoise',baseFrequency:.5,numOctaves:1,seed,result:'noise'})
  svg(filter,'feColorMatrix',{in:'noise',values:'0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 1',result:'grey'})
  svg(filter,'feComposite',{operator:'arithmetic',k2:1,k3:strength,k4:-strength/2,in:'SourceGraphic',in2:'grey'})
 }
 let filters=0
 // The preview of an adjustment layer: an element over the frame that filters what lies behind it. p is the
 // animated pose, whose opacity is the strength, and box the preview size in pixels. With an area it is as large as that.
 // t is the local time, for effects that move. view says what effects above it do: css for the frame, zoom for an area,
 // which p has moved already. light is what Moves.lights() says about it.
 function backdrop(node,l,p,box,t=0,{css='',zoom=1,light}={}){
  const act=Moves.clean(l),shift=act?Math.round(Moves.apart(act,act.from+t)*box.width):0,grain=act?Moves.grain(act)/60:0
  const s=spec(l),lut=lutOf(l),steps=matrices(l,lut),part=area(l),side=s.mosaic?tile(s.mosaic,box.width):0,key=JSON.stringify([steps.map(x=>x===lut?l.lut:x.size?s.tone:x),s.sharpen,side,shift,grain])
  if(part)s.vignette=0
  if(node.adjust?.key!==key){
   const id=node.adjust?.id||'adjust'+ ++filters
   node.replaceChildren()
   const holder=svg(node,'svg',{width:0,height:0,'aria-hidden':'true'})
   const filter=name=>svg(holder,'filter',{id:id+name,'color-interpolation-filters':'sRGB',x:'0',y:'0',width:'100%',height:'100%'})
   if(steps.length)chain(filter('c'),steps)
   const a=s.sharpen
   if(a)svg(filter('s'),'feConvolveMatrix',{order:3,kernelMatrix:[0,-a,0,-a,1+4*a,-a,0,-a,0].join(' '),preserveAlpha:'true',edgeMode:'duplicate'})
   // The picture under the squares is blurred first, so that a square has the colour of its place and not of one point.
   if(side)squares(filter('m'),side,'SourceGraphic')
   if(shift)split(filter('r'),shift)
   if(grain)for(let i=0;i<patterns;i++)speckle(filter('g'+i),grain,i*7+1)
   node.adjust={id,key,mosaic:side?'blur('+(side/4).toFixed(1)+'px) url(#'+id+'m)':'',colour:steps.length?'url(#'+id+'c)':'',sharpen:a?'url(#'+id+'s)':'',shift:shift?'url(#'+id+'r)':''}
  }
  const sigma=s.blur*box.width*.03
  put(node,'backdropFilter',[l.fx==='warm'?preset(l.fx).css:'',node.adjust.colour,node.adjust.mosaic,sigma>.05?'blur('+sigma.toFixed(2)+'px)':'',node.adjust.sharpen,node.adjust.shift,grain?'url(#'+node.adjust.id+'g'+Math.floor(t*30)*3%patterns+')':''].filter(Boolean).join(' '))
  // Black laid over the filtered picture with the strength of the vignette, which reaches the corners at 100 %.
  const stops=Array.from({length:11},(x,i)=>{const u=i/10;return 'rgba(0,0,0,'+(s.vignette*u*u*(3-2*u)).toFixed(4)+') '+(30+70*u)+'%'})
  const images=[],places=[],lit=Moves.flashAt(l,t,light),lines=act&&Moves.lines(act,box.height)
  const over=(image,place='0 0')=>{images.push(image);places.push(place)}
  // The element has the strength of the layer, a flash has one of its own.
  const whole=lit?Math.max(lit,Moves.strength(l,t)):p.opacity,white=lit&&lit/whole
  if(white>.002)over('linear-gradient(rgba(255,255,255,'+white.toFixed(3)+'),rgba(255,255,255,'+white.toFixed(3)+'))')
  if(lines)over('repeating-linear-gradient(rgba(0,0,0,'+lines.dark+') 0 '+lines.pitch/2+'px,transparent 0 '+lines.pitch+'px)')
  if(s.vignette)over('radial-gradient(ellipse farthest-corner,'+stops.join(',')+')')
  put(node,'backgroundImage',images.join(','));put(node,'backgroundPosition',images.length?places.join(','):'')
  put(node,'opacity',whole)
  const W=p.scale/zoom*box.width,H=part?W*part.tall:0,soft=part?.feather*Math.min(W,H)/2||0
  put(node,'inset',part?'auto':'');put(node,'width',part?W+'px':'');put(node,'height',part?H+'px':'')
  put(node,'left',part?p.x*100+'%':'');put(node,'top',part?p.y*100+'%':'')
  put(node,'transform',part?'translate(-50%,-50%) rotate('+p.rotation+'deg)'+(zoom===1?'':' scale('+zoom+')'):css)
  // Hard edges are cut by the box itself, soft ones by a mask that ends half its width inside and is cut outside.
  put(node,'borderRadius',part?.shape==='circle'?'50%':'')
  const ramp=way=>'linear-gradient(to '+way+',rgba(0,0,0,.5),#000 '+(soft/2).toFixed(1)+'px,#000 calc(100% - '+(soft/2).toFixed(1)+'px),rgba(0,0,0,.5))'
  const inner=100*(1-soft/Math.max(1,Math.min(W,H)))
  put(node,'maskImage',soft<1?'':part.shape==='circle'?'radial-gradient(closest-side,#000 '+inner.toFixed(1)+'%,rgba(0,0,0,.5))':ramp('right')+','+ramp('bottom'))
  put(node,'maskComposite',soft<1?'':'intersect')
 }
 const api={area,shapes,tile,lutFailed,chain,matrices,backdrop,presets,preset,paint,hide,put,spec,blends,masks,sizes,despill,rounded,vignette,mask,cropped,shaped,needsCanvas,grade,sharpen}
 if(typeof module!=='undefined')module.exports=api;else window.Look=api
})()

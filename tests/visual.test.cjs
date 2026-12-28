'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto')
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-visual-'))
const {media,ff}=require('../src/server/engine.cjs')
const composite=require('../src/server/composite.cjs')
const Motion=require('../src/shared/motion.js')
test.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))
const W=320,H=180,FPS=30
const files={}
const file=async(key,ext,args)=>{
 files[key]=randomUUID()+'.'+ext
 await ff([...args,media(files[key])])
}
test.before(async()=>{
 await file('red','png',['-f','lavfi','-i','color=red:s=100x100','-frames:v','1'])
})
const probe=async f=>{
 const image=/\.png$/.test(f)
 return {len:image?5:2,a:false,video:true,image}
}
// Composites layers over a flat base and returns a reader for single frames of the result.
async function render(layers,{base='blue',total=2,w=W,h=H}={}){
 const dir=fs.mkdtempSync(path.join(home,'job-'))
 await ff(['-f','lavfi','-i','color='+base+':s='+w+'x'+h+':r='+FPS+':d='+total,'-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t',String(total),'-c:v','libx264','-qp','0','-pix_fmt','yuv420p','-c:a','aac','base.mp4'],dir)
 await composite({layers,w,h,fps:FPS,total,dir,j:{gpu:false},ff,media,probe})
 // The green of all frames, as (frame, x, y).
 const green=async()=>{
  await ff(['-i','done.mp4','-vf','format=gbrp,extractplanes=g','-pix_fmt','gray','-f','rawvideo','all.raw'],dir)
  const all=fs.readFileSync(path.join(dir,'all.raw'));return (n,x,y)=>all[(n*h+Math.round(y))*w+Math.round(x)]
 }
 return Object.assign(async time=>{
  await ff(['-ss',String(time),'-i','done.mp4','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','frame.raw'],dir)
  const data=fs.readFileSync(path.join(dir,'frame.raw'))
  const at=(x,y)=>[...data.subarray((y*w+x)*3,(y*w+x)*3+3)]
  at.count=match=>{
   let n=0
   for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(match(at(x,y)))n++
   return n
  }
  return at
 },{green})
}
const red=([r,g,b])=>r>180&&g<70&&b<70
const blue=([r,g,b])=>b>180&&r<70&&g<70
const close=(a,b,tolerance=8)=>a.every((v,i)=>Math.abs(v-b[i])<=tolerance)
const still=(extra)=>({kind:'image',id:files.red,at:0,duration:2,scale:.25,x:.5,y:.5,...extra})

test('animation preview and FFmpeg expression give the same numbers',async()=>{
 const evaluate=(expr,t)=>Function('t','clip','pow','min','max','gte','return '+expr)(t,(x,a,b)=>Math.min(b,Math.max(a,x)),Math.pow,Math.min,Math.max,(a,b)=>+(a>=b))
 for(const type of ['fade','left','right','up','down','zoom','pop','spin']){
  const l={duration:3,x:.4,y:.6,scale:.5,rotation:10,opacity:.8,animIn:{type,duration:1},animOut:{type,duration:.5}}
  for(const t of [0,.2,.7,1,2,2.6,2.99]){
   const pose=Motion.animated(l,t)
   for(const prop of Motion.props){
    const value=evaluate(Motion.expression(l,prop,-999,999,0),t)
    assert.ok(Math.abs(value-pose[prop])<1e-6,[type,prop,t,value,pose[prop]].join(' '))
   }
  }
  const rest=Motion.animated(l,1.5)
  assert.deepEqual([rest.x,rest.y,rest.scale,rest.rotation,rest.opacity],[.4,.6,.5,10,.8])
  assert.notDeepEqual(Motion.animated(l,.1),Motion.animated(l,1.5))
 }
})

test('a repeating animation gives the same numbers in both, also with entry, exit and keys',()=>{
 const evaluate=(expr,t)=>Function('t','clip','pow','min','max','gte','cos','sin','PI','return '+expr)(t,(x,a,b)=>Math.min(b,Math.max(a,x)),Math.pow,Math.min,Math.max,(a,b)=>+(a>=b),Math.cos,Math.sin,Math.PI)
 const base={duration:3,x:.4,y:.6,scale:.5,rotation:10,opacity:.8}
 for(const type of ['pulse','sway','float','drift','shake','blink','turn'])for(const extra of [{},{animIn:{type:'pop',duration:1},animOut:{type:'spin',duration:.5}},{keys:[{t:0,...base},{t:2,...base,x:.7,scale:.3}]}]){
  const l={...base,...extra,animLoop:{type,period:1.3,start:.4}}
  for(const t of [0,.2,.7,1,2,2.6,2.99])for(const prop of Motion.props){
   const value=evaluate(Motion.expression(l,prop,-999,999,0),t),want=Motion.animated(l,t)[prop]
   assert.ok(Math.abs(value-want)<1e-5,[type,prop,t,value,want].join(' '))
  }
  assert.ok(Motion.animated(l,1.2).scale<=Motion.animated({...l,animLoop:undefined},1.2).scale)
  assert.notDeepEqual(Motion.animated(l,1.2),Motion.animated({...l,animLoop:undefined},1.2))
 }
 assert.equal(Motion.loop({animLoop:{type:'toString'}}),null)
 assert.deepEqual(Motion.loop({animLoop:{type:'blink',period:.01,start:'x'}}),{type:'blink',period:.4,start:0})
})

test('a repeating animation is exported',async()=>{
 const at=await render([still({animLoop:{type:'pulse',period:2}}),still({x:.2,scale:.1,animLoop:{type:'blink',period:2}})])
 const big=(await at(0)).count(red),small=(await at(1)).count(red)
 assert.ok(small<big*.9&&small>big*.6,big+' '+small)
 const dim=(await at(1))(64,90)
 assert.ok(red((await at(0))(64,90))&&dim[0]<90&&dim[2]>160,String(dim))
 const text=await render([{kind:'text',text:'XIN',at:0,duration:2,scale:.2,x:.5,y:.5,animLoop:{type:'pulse',period:2}}])
 const white=p=>p.every(v=>v>190),counts=[(await text(0)).count(white),(await text(1)).count(white)]
 assert.ok(counts[1]<counts[0]&&counts[1]>counts[0]*.5,String(counts))
})

test('animation durations are clamped and old transitions keep their meaning',()=>{
 const [a,b]=Motion.anims({duration:1,animIn:{type:'fade',duration:3},animOut:{type:'left',duration:1}})
 assert.ok(a.duration+b.duration<=1.000001)
 assert.equal(Motion.anims({duration:9,animIn:{type:'x\'',duration:'1;a'}})[0].type,'')
 assert.equal(Motion.anims({duration:9,animIn:{type:'fade'}})[0].duration,.5)
 assert.equal(Motion.anims({duration:9,animIn:{type:'fade',duration:99}})[0].duration,3)
 const slide={duration:4,x:.5,transition:'slide'}
 assert.equal(Motion.animated(slide,0).x,-.5)
 assert.equal(Motion.shownAnims(slide)[0].type,'left')
 assert.equal(Motion.shownAnims({duration:4,transition:'fade'})[1].type,'fade')
 // Once a new field exists the old value is ignored.
 assert.equal(Motion.animated({...slide,animIn:{type:''}},0).x,.5)
})

test('entry and exit animations render in the export, for pictures and text',async()=>{
 const at=await render([still({animIn:{type:'left',duration:.5},animOut:{type:'fade',duration:.5}})])
 assert.ok(blue((await at(0))(160,90)),'not on screen yet')
 assert.ok(red((await at(1))(160,90)))
 const ending=(await at(1.75))(160,90)
 assert.ok(ending[0]>90&&ending[0]<170&&ending[2]>90,'half faded '+ending)
 const text=await render([{kind:'text',text:'XIN CHÀO',at:0,duration:2,scale:.15,x:.5,y:.5,animIn:{type:'zoom',duration:1}}])
 const white=p=>p.every(v=>v>190)
 const small=(await text(.1)).count(white),big=(await text(1.5)).count(white)
 assert.ok(big>100&&small<big*.3,small+' '+big)
})

// FFmpeg 8.0, the one in the Windows release, crashes when drawtext gets another size between two frames.
test('plain text that changes its size is drawn at one size, and all of it shows while it is small',async()=>{
 const text=require('../src/server/layers/text.cjs'),dir=fs.mkdtempSync(path.join(home,'text-'))
 const words={kind:'text',text:'XIN CHÀO',at:0,duration:2,scale:.15,x:.5,y:.5},grow=[{t:0,scale:.05},{t:1,scale:.05},{t:2,scale:.3}]
 for(const extra of [{animIn:{type:'zoom',duration:1}},{animOut:{type:'pop',duration:1}},{keys:grow},{kind:'subtitle',animIn:{type:'spin',duration:1}}]){
  const {src,scale}=await text({l:{...words,...extra},i:0,d:2,w:W,h:H,fps:FPS,dir}),size=/fontsize='([^']*)'/.exec(src)[1]
  assert.match(size,/^\([\d.]+\)\*180$/,JSON.stringify(extra));assert.ok(scale.moving&&/\bt\b/.test(scale.size))
 }
 // Lines that are far wider and blocks that are far taller than the frame once they are large.
 const box=at=>{let l=W,r=0,t=H,b=0;for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(at(x,y)[0]>120){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)}return [l,r,t,b]}
 for(const lines of ['H'.repeat(32),Array(8).fill('HH').join('\n')]){
  const [moving,rest]=await Promise.all([{keys:grow},{scale:.05}].map(async x=>box(await (await render([{...words,text:lines,...x}]))(.5))))
  assert.ok(moving.every((v,i)=>Math.abs(v-rest[i])<=3),moving+' '+rest)
 }
})

test('a keyframed or animated size changes in the export, also with rotation and opacity',async()=>{
 const at=await render([still({keys:[{t:0,scale:.1,x:.5,y:.5,opacity:1,rotation:0},{t:2,scale:.5,x:.5,y:.5,opacity:1,rotation:0}]})])
 const first=(await at(0)).count(red),last=(await at(1.9)).count(red)
 assert.ok(Math.abs(first-32*32)<200,'first '+first)
 assert.ok(Math.abs(last-154*154)<1500,'last '+last)
 const turned=await render([still({rotation:90,opacity:.9,animIn:{type:'zoom',duration:1}})])
 const small=(await turned(.2)).count(([r])=>r>60),big=(await turned(1.5)).count(([r])=>r>180)
 assert.ok(Math.abs(big-80*80)<500&&small<big*.6,small+' '+big)
})

const Look=require('../src/shared/look.js')
const green=([r,g,b])=>g>180&&r<70&&b<70
const black=p=>p.every(v=>v<30)
const white=p=>p.every(v=>v>225)
test.before(async()=>{
 // 200x100: red left half, green right half.
 await file('halves','png',['-f','lavfi','-i','color=red:s=200x100,drawbox=x=100:y=0:w=100:h=100:color=0x00ff00:t=fill','-frames:v','1'])
 await file('white','png',['-f','lavfi','-i','color=white:s=100x100','-frames:v','1'])
 await file('grey','png',['-f','lavfi','-i','color=0x808080:s=100x100','-frames:v','1'])
 // Green screen with a red block, and a transparent left quarter that must stay transparent.
 await file('screen','png',['-f','lavfi','-i','color=0x00ff00:s=200x200,drawbox=x=60:y=60:w=80:h=80:color=red:t=fill,format=rgba,geq=r=\'r(X,Y)\':g=\'g(X,Y)\':b=\'b(X,Y)\':a=\'if(lt(X,50),0,255)\'','-frames:v','1'])
 await file('moving','mp4',['-f','lavfi','-i','color=0x00ff00:s=160x160:r=30,drawbox=x=40:y=40:w=80:h=80:color=red:t=fill','-t','2','-c:v','libx264','-pix_fmt','yuv420p'])
 await file('cutout','webm',['-f','lavfi','-i','color=red:s=100x100:r=30,format=yuva420p,geq=lum=\'lum(X,Y)\':cb=\'cb(X,Y)\':cr=\'cr(X,Y)\':a=\'if(lt(X,50),0,255)\'','-t','2','-c:v','libvpx-vp9','-pix_fmt','yuva420p','-auto-alt-ref','0'])
})
// A 160x80 picture in the middle of the 320x180 frame: x 80..240, y 50..130.
const halves=extra=>still({id:files.halves,scale:.5,...extra})
const square=(id,extra)=>still({id,scale:.25,...extra})

test('spec clamps every number and rejects unknown names and colours',()=>{
 const s=Look.spec({crop:{l:.9,r:.9,t:'x',b:7},radius:9,border:{w:5,color:'red;x'},shadow:-1,temperature:'1:enable=0',hue:999,blur:2,blend:'normal\'[a]',mask:{type:'star'},chroma:{color:'#00ff00:x=1'}})
 assert.ok(s.crop.l+s.crop.r<=.95&&s.crop.t===0&&s.crop.b===.9)
 assert.deepEqual([s.radius,s.border,s.shadow,s.temperature,s.hue,s.blur,s.blend,s.mask,s.chroma],[.5,{w:.2,color:'#ffffff'},0,0,180,1,'',null,null])
 assert.ok(!Look.needsCanvas(Look.spec({}),{}))
 assert.equal(Object.keys(Look.presets).length,34)
})

test('crop, flip, rounded corners, border and shadow',async()=>{
 let p=await (await render([halves({crop:{l:.5}})]))(1)
 // Cropped to the green half, and the result is as wide as the size says.
 assert.ok(green(p(84,90))&&green(p(236,90))&&blue(p(76,90))&&blue(p(244,90)),'crop')
 assert.ok(green(p(160,14))&&blue(p(160,6)),'cropped height')
 p=await (await render([halves({flipX:true})]))(1)
 assert.ok(green(p(100,90))&&red(p(220,90)),'flip')
 p=await (await render([halves({crop:{t:.5},flipY:true})]))(1)
 assert.ok(red(p(100,90))&&blue(p(100,66))&&blue(p(100,114)),'vertical crop')
 p=await (await render([square(files.red,{radius:.5})]))(1)
 assert.ok(red(p(160,90))&&red(p(160,53))&&red(p(123,90))&&blue(p(124,54))&&blue(p(196,126)),'a square becomes a circle')
 p=await (await render([square(files.red,{border:{w:.1,color:'#ffffff'}})]))(1)
 assert.ok(white(p(124,90))&&white(p(160,54))&&white(p(196,126))&&red(p(160,90))&&red(p(132,90))&&blue(p(116,90)),'border')
 p=await (await render([square(files.red,{radius:.5,border:{w:.1,color:'#ffffff'}})]))(1)
 assert.ok(white(p(124,90))&&red(p(160,90))&&blue(p(124,54)),'round border')
 p=await (await render([square(files.red,{shadow:1})],{base:'white'}))(1)
 const cast=p(201,100)
 assert.ok(cast[0]<180&&Math.abs(cast[0]-cast[2])<8,'shadow below right '+cast)
 assert.ok(white(p(110,42))&&red(p(160,90))&&red(p(123,53)),'picture stays in place and in front '+p(110,42))
})

// The export converts to the video colour space, so compare against the flat colour after that.
test('colour adjustments and presets match the numbers the preview uses',async()=>{
 const colour=[90,140,200]
 await file('flat','png',['-f','lavfi','-i','color=0x5a8cc8:s=100x100','-frames:v','1'])
 const cases=[{temperature:1},{temperature:-.6},{hue:90},{hue:-150},{brightness:.15,contrast:1.3,saturation:.5},...Object.keys(Look.presets).filter(id=>Look.presets[id].mix||Look.presets[id].eq).map(fx=>({fx})),{fx:'vintage',saturation:1.4,temperature:.5,hue:20}]
 for(const extra of cases){
  const made=(await (await render([square(files.flat,extra)]))(1))(160,90)
  const data=Uint8ClampedArray.from([...colour,255])
  Look.grade(data,Look.spec(extra),extra)
  assert.ok(close(made,[...data.subarray(0,3)],8),JSON.stringify(extra)+' export '+made+' preview '+[...data.subarray(0,3)])
  assert.ok(!close(made,colour,3),'no effect: '+JSON.stringify(extra))
 }
})

test('blur, sharpen and vignette',async()=>{
 let p=await (await render([halves({blur:1})]))(1)
 const middle=p(160,90)
 assert.ok(middle[0]>60&&middle[0]<200&&middle[1]>60&&middle[1]<200,'edge is blurred '+middle)
 assert.ok(red(p(84,54)),'picture edges do not fade '+p(84,54))
 await file('soft','png',['-f','lavfi','-i','color=0x606060:s=100x100,drawbox=x=50:y=0:w=50:h=100:color=0xa0a0a0:t=fill','-frames:v','1'])
 const plain=(await (await render([square(files.soft)]))(1))(160,90),sharp=(await (await render([square(files.soft,{sharpen:1})]))(1))(160,90)
 assert.ok(sharp[0]>plain[0]+20,'overshoot at the edge '+[plain,sharp])
 p=await (await render([square(files.white,{vignette:1})]))(1)
 assert.ok(white(p(160,90))&&p(123,53)[0]<60&&p(160,52)[0]>90&&p(160,52)[0]<200,'vignette '+[p(123,53),p(160,52)])
})

test('sharpening keeps flat colours and gives the edges of the preview at any strength',async()=>{
 // As many pixels as it is shown with, so that nothing is scaled.
 await file('step','png',['-f','lavfi','-i','color=0x606060:s=80x80,drawbox=x=40:y=0:w=40:h=80:color=0xa0a0a0:t=fill','-frames:v','1'])
 const before=(await (await render([square(files.step)]))(1)),row=p=>Array.from({length:40},(_,x)=>p(140+x,90))
 for(const sharpen of [.013,.1,.25,.35,.5,.7,1]){
  const p=await (await render([square(files.step,{sharpen})]))(1)
  for(const x of [135,185])assert.ok(close(p(x,90),before(x,90),1),'flat at '+sharpen+': '+before(x,90)+' became '+p(x,90))
  const image={width:40,height:1,data:Uint8ClampedArray.from(row(before).flatMap(c=>[...c,255]))}
  Look.sharpen(image,sharpen)
  row(p).forEach((c,x)=>assert.ok(close(c,[...image.data.subarray(4*x,4*x+3)],3),sharpen+' at '+x+': export '+c+' preview '+image.data.subarray(4*x,4*x+3)))
 }
})

test('masks: circle, rectangle, straight line, feather and invert',async()=>{
 const at=async mask=>(await render([square(files.red,{mask})]))(1)
 let p=await at({type:'circle',w:1,h:1})
 assert.ok(red(p(160,90))&&blue(p(124,54)),'circle')
 p=await at({type:'rect',w:.5,h:.5,x:.25,y:.25})
 assert.ok(red(p(140,70))&&blue(p(180,110))&&blue(p(180,70)),'rect')
 p=await at({type:'linear'})
 assert.ok(red(p(160,70))&&blue(p(160,110)),'line shows the top')
 p=await at({type:'linear',angle:90,invert:true})
 assert.ok(blue(p(140,90))&&red(p(180,90)),'turned and inverted')
 p=await at({type:'circle',w:.6,h:.6,invert:true})
 assert.ok(blue(p(160,90))&&red(p(123,53)),'inverted circle')
 p=await at({type:'linear',feather:1})
 const half=p(160,90)
 assert.ok(half[0]>90&&half[0]<170&&half[2]>90&&half[2]<170,'feather '+half)
})

test('green screen is removed and existing transparency survives every step',async()=>{
 const chroma={color:'#00ff00',similarity:.2,smooth:.05}
 const layer=extra=>still({id:files.screen,scale:.5,...extra})
 let p=await (await render([layer({chroma})]))(1)
 // 160x160 at x 80..240, y 10..170.
 assert.ok(red(p(160,90))&&blue(p(210,40))&&blue(p(95,90)),'keyed '+[p(160,90),p(210,40),p(95,90)])
 p=await (await render([layer({})]))(1)
 assert.ok(green(p(210,40))&&blue(p(95,90)),'png transparency')
 // Every step at once: the transparent quarter and the keyed area stay clear.
 p=await (await render([layer({chroma,flipY:true,temperature:.2,hue:5,blur:.02,sharpen:.3,vignette:.2,mask:{type:'rect',w:1,h:1},radius:.1,opacity:.99,fx:'cinema',animIn:{type:'fade',duration:.5},rotation:.01})]))(1)
 assert.ok(p(160,90)[0]>150&&blue(p(95,90))&&blue(p(210,40)),'all steps '+[p(160,90),p(95,90),p(210,40)])
 p=await (await render([layer({shadow:.5,radius:.2})],{base:'white'}))(1)
 assert.ok(white(p(95,90)),'no shadow or paint where the picture is transparent '+p(95,90))
})

test('green screen on video, and a transparent WebM keeps its transparency through effects',async()=>{
 let at=await render([{kind:'video',id:files.moving,at:0,duration:2,scale:.5,x:.5,y:.5,chroma:{color:'#00ff00',similarity:.2},flipX:true,shadow:.3}])
 let p=await at(1)
 assert.ok(red(p(160,90))&&blue(p(95,30)),'keyed video '+[p(160,90),p(95,30)])
 at=await render([{kind:'video',id:files.cutout,alpha:true,at:0,duration:2,scale:.25,x:.5,y:.5,temperature:.3,blur:.05,flipX:true,keys:[{t:0,x:.5,y:.5,scale:.25,opacity:1},{t:2,x:.5,y:.5,scale:.25,opacity:.8}]}])
 p=await at(1)
 assert.ok(p(140,90)[0]>150&&blue(p(180,90)),'flipped cut-out '+[p(140,90),p(180,90)])
})

test('blend modes use the video below and respect transparency and opacity',async()=>{
 const base=[64,128,192],grey=128
 const f={multiply:(a,b)=>a*b/255,screen:(a,b)=>255-(255-a)*(255-b)/255,overlay:(a,b)=>a<128?2*a*b/255:255-2*(255-a)*(255-b)/255,darken:Math.min,lighten:Math.max,hardlight:(a,b)=>b<128?2*a*b/255:255-2*(255-a)*(255-b)/255,add:(a,b)=>Math.min(255,a+b),difference:(a,b)=>Math.abs(a-b)}
 const flat=(await (await render([],{base:'0x4080c0'}))(1))(10,10)
 assert.ok(close(flat,base,6),String(flat))
 for(const [blend,formula] of Object.entries(f)){
  const p=await (await render([square(files.grey,{blend})],{base:'0x4080c0'}))(1)
  assert.ok(close(p(160,90),flat.map(a=>formula(a,grey)),8),blend+' '+p(160,90))
  assert.ok(close(p(20,20),flat,3),blend+' leaves the rest '+p(20,20))
 }
 const soft=(await (await render([square(files.white,{blend:'softlight'})],{base:'0x4080c0'}))(1))(160,90)
 assert.ok(soft.every((v,i)=>v>flat[i]+10),'softlight with white lightens '+soft)
 const half=(await (await render([square(files.grey,{blend:'multiply',opacity:.5})],{base:'0x4080c0'}))(1))(160,90)
 assert.ok(close(half,flat.map(a=>a*.75),8),'half opacity '+half)
 // Transparent pixels of the layer leave the video alone; moving, growing and fading layers still blend.
 const at=await render([still({id:files.screen,scale:.5,blend:'multiply',chroma:{color:'#00ff00',similarity:.2}})],{base:'white'})
 const p=await at(1)
 assert.ok(red(p(160,90))&&white(p(95,90))&&white(p(210,40)),'alpha '+[p(160,90),p(95,90),p(210,40)])
 const moving=await render([square(files.grey,{blend:'multiply',at:.5,duration:1,animIn:{type:'zoom',duration:.5},rotation:20})],{base:'white'})
 assert.ok(white((await moving(.2))(160,90))&&white((await moving(1.8))(160,90)),'only during the layer')
 const count=async t=>(await moving(t)).count(([r])=>r<235)
 const early=await count(.6),late=await count(1.2)
 assert.ok(late>6000&&early<late*.7,early+' '+late)
})

test('animated opacity gives the same result as before for a fraction of the cost',async()=>{
 const at=await render([square(files.red,{keys:[{t:0,x:.5,y:.5,scale:.25,opacity:0},{t:2,x:.5,y:.5,scale:.25,opacity:1}]})])
 for(const [time,level] of [[.5,.25],[1,.5],[1.5,.75]]){
  const p=(await at(time))(160,90)
  assert.ok(close(p,[255*level,0,254*(1-level)],6),time+' '+p)
 }
})

test('tiny, huge, tall and odd-sized layers with everything on still render together',async()=>{
 await file('odd','png',['-f','lavfi','-i','testsrc2=s=101x57,format=rgb24','-frames:v','1'])
 await file('tall','png',['-f','lavfi','-i','color=red:s=31x211','-frames:v','1'])
 const all={crop:{l:.13,t:.07,r:.11,b:.19},flipX:true,flipY:true,radius:.3,border:{w:.07,color:'#123456'},shadow:.8,temperature:-.4,hue:33,blur:.4,sharpen:.6,vignette:.5,brightness:.05,fx:'vintage',
  mask:{type:'circle',w:1.3,h:1.1,feather:.4},chroma:{color:'#0000ff',similarity:.1},animIn:{type:'spin',duration:.6},animOut:{type:'pop',duration:.6},keys:[{t:0,x:.3,y:.3,scale:.01,rotation:0,opacity:.3},{t:2,x:.7,y:.6,scale:.6,rotation:200,opacity:1}]}
 const layers=[
  {...all,kind:'image',id:files.odd,at:0,duration:2},
  {...all,kind:'image',id:files.tall,at:0,duration:2,blend:'screen',keys:[],scale:.01,x:.1,y:.5},
  {...all,kind:'image',id:files.odd,at:.5,duration:1,blend:'difference',keys:[],scale:2,x:.5,y:.5,crop:{l:.9,r:.9},animIn:{type:'fade'},animOut:{type:'zoom'}},
  {kind:'video',id:files.moving,at:1,duration:1,scale:.33,x:.8,y:.2,reverse:true,speed:2,blur:.1,radius:.2,opacity:.7},
  {kind:'text',text:'Chữ nảy',at:0,duration:2,scale:.3,x:.5,y:.5,animIn:{type:'pop',duration:1},animOut:{type:'spin',duration:1}}]
 const p=await (await render(layers))(1.2)
 assert.ok(p.count(x=>!blue(x))>1000)
})

test('a layer that starts late appears on time through shape, fade and blend steps',async()=>{
 const at=await render([square(files.red,{at:1.5,duration:.5,radius:.2,shadow:.4,blend:'lighten',animIn:{type:'fade',duration:.2}})])
 assert.ok(blue((await at(1.4))(160,90)))
 const p=(await at(1.9))(160,90)
 assert.ok(p[0]>180&&p[2]>180,'lighten over blue '+p)
})

test('every layer is drawn on the frames of its time, no more and no fewer, and pieces of a cut one leave no gap',async()=>{
 const {cutAt}=require('../src/shared/timeline.js'),source='color=white:s=64x36:d=6:r=',total=2.5
 await file('white','png',['-f','lavfi','-i','color=white:s=64x36','-frames:v','1'])
 for(const rate of [24,25,30])await file('film'+rate,'mp4',['-f','lavfi','-i',source+rate,'-c:v','libx264','-qp','0','-pix_fmt','yuv420p'])
 // One beside the other, all with the same times.
 const kinds=Object.entries({
  image:{kind:'image',id:files.white},text:{kind:'text',text:'██\n██',scale:.15},'text with a style':{kind:'text',text:'██\n██',scale:.15,color:'#ffffff'},wave:{kind:'text',text:'█',scale:.3,color:'#ffffff',effect:'wave'},blend:{kind:'image',id:files.white,blend:'add'},fading:{kind:'image',id:files.white,opacity:.8,keys:[{t:0,opacity:.8},{t:.3,opacity:1}]},
  'film 24':{kind:'video',id:files.film24},'film 25, slow':{kind:'video',id:files.film25,speed:.5},'film 30, fast':{kind:'video',id:files.film30,speed:1.25},'film 30, backwards':{kind:'video',id:files.film30,reverse:true}
 }),wrong=[]
 // On frames whose times are rounded up and down, and between frames.
 for(const [at,to] of [[1/3,2],[2/3,4/3],[0,2/3],[.35,1.35],[31/30,2.017]])for(const cut of [0,(to-at)*.4,Math.round((at+(to-at)*.4)*FPS)/FPS-at]){
  const layers=kinds.map(([,l],i)=>({at,duration:to-at,offset:0,speed:1,x:(i+.5)/kinds.length,y:.5,scale:.1,opacity:1,keys:[],...l}))
  const seen=await (await render(cut?layers.flatMap(l=>cutAt(l,cut)):layers,{base:'black',total})).green()
  kinds.forEach(([name],i)=>{
   const off=Array.from({length:total*FPS},(_,n)=>n).filter(n=>seen(n,(i+.5)*W/kinds.length,H/2)>60!==(n/FPS>=at-1e-6&&n/FPS<to-1e-6))
   if(off.length)wrong.push([name,cut?'cut at '+(at+cut).toFixed(3):'whole',at.toFixed(3),to.toFixed(3),'frames',off].join(' '))
  })
 }
 assert.deepEqual(wrong,[])
})

test('an export has all of its frames when layers end with it, and a layer whose file ends early holds its last frame',async()=>{
 await file('white','png',['-f','lavfi','-i','color=white:s=64x36','-frames:v','1']);await file('clip','mp4',['-f','lavfi','-i','color=white:s=64x36:r=30:d=2','-c:v','libx264','-pix_fmt','yuv420p'])
 const text={kind:'text',text:'Ánh sáng',at:1,duration:1,x:.5,y:.8,scale:.1},row=(x,more)=>still({id:files.white,at:1,duration:1,scale:.1,x,y:.2,...more})
 // Which of the inputs FFmpeg finishes last is a matter of luck, so more than once.
 for(const layers of [[row(.2),row(.5),row(.8)],[row(.2,{kind:'video',id:files.clip,speed:2}),row(.5,{blend:'screen'}),{...text,effect:'wave',color:'#ffffff'},{...text,y:.5,color:'#ffffff'},text]])for(let n=0;n<4;n++){
  const at=await (await render(layers,{base:'black'})).green();assert.notEqual(at(59,0,0),undefined,layers.length+' layers: the last frame is missing')
  for(const l of layers)if(l.kind!=='text')assert.ok(at(59,l.x*W,l.y*H)>200)
 }
 // Only a tenth of a second is left of this file.
 const at=await (await render([row(.5,{kind:'video',id:files.clip,offset:1.9,at:.5})],{base:'black'})).green()
 for(const [n,on] of [[14,false],[15,true],[20,true],[44,true],[45,false]])assert.equal(at(n,.5*W,.2*H)>200,on,'frame '+n)
})

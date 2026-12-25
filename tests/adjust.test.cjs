'use strict'
// Adjustment layers rendered with real FFmpeg: what changes, when, how strongly, and what stays untouched.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto')
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-adjust-'))
const {media,ff}=require('../src/server/engine.cjs')
const composite=require('../src/server/composite.cjs')
const Look=require('../src/shared/look.js'),Track=require('../src/shared/track.js')
test.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))
const W=320,H=180,FPS=30
const files={}
test.before(async()=>{
 files.red=randomUUID()+'.png';files.green=randomUUID()+'.png'
 await ff(['-f','lavfi','-i','color=red:s=100x100','-frames:v','1',media(files.red)])
 await ff(['-f','lavfi','-i','color=0x00ff00:s=100x100','-vf','drawbox=x=25:y=25:w=50:h=50:color=white:t=fill','-frames:v','1',media(files.green)])
 files.invert=randomUUID()+'.cube'
 let cube='LUT_3D_SIZE 2\n'
 for(const b of [0,1])for(const g of [0,1])for(const r of [0,1])cube+=(1-r)+' '+(1-g)+' '+(1-b)+'\n'
 fs.writeFileSync(media(files.invert),cube)
})
const probe=async f=>({len:5,a:false,video:true,image:/\.png$/.test(f)})
// A picture with detail everywhere, so that a shift of colour, brightness or position shows.
const busy='testsrc2'
async function render(layers,{total=2,source=busy,filter='null',fps=FPS}={}){
 const dir=fs.mkdtempSync(path.join(home,'job-'))
 await ff(['-f','lavfi','-i',source+(source.includes('=')?':':'=')+'s='+W+'x'+H+':r='+fps+':d='+total+','+filter,'-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t',String(total),'-c:v','libx264','-qp','0','-pix_fmt','yuv420p','-c:a','aac','base.mp4'],dir)
 // Lossless, so that frames of two renders can be compared exactly.
 await composite({layers,w:W,h:H,fps,total,dir,j:{gpu:false},ff,media,probe,choice:{cpu:['-c:v','libx264','-qp','0'],audio:'160k',tag:[]}})
 return async time=>{
  await ff(['-ss',String(time),'-i','done.mp4','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','frame.raw'],dir)
  const data=fs.readFileSync(path.join(dir,'frame.raw'))
  const at=(x,y)=>[...data.subarray((y*W+x)*3,(y*W+x)*3+3)]
  at.data=data
  at.mean=()=>data.reduce((n,x)=>n+x,0)/data.length
  return at
 }
}
const difference=(a,b)=>a.data.reduce((n,x,i)=>Math.max(n,Math.abs(x-b.data[i])),0)
const close=(a,b,tolerance=8)=>a.every((v,i)=>Math.abs(v-b[i])<=tolerance)
const adjust=extra=>({kind:'adjust',at:.5,duration:1,opacity:1,keys:[],fx:'',brightness:0,contrast:1,saturation:1,...extra})
const picture=extra=>({kind:'image',id:files.red,at:0,duration:2,scale:.25,x:.5,y:.5,...extra})

test('an adjustment layer changes only its own time and nothing outside it',async()=>{
 const plain=await render([picture()])
 const layered=await render([picture(),adjust({brightness:.3,saturation:0,temperature:.6,hue:40,blur:.3,vignette:.7,sharpen:.4})])
 for(const t of [0,.25,.45,1.55,1.9])assert.equal(difference(await plain(t),await layered(t)),0,'untouched at '+t)
 for(const t of [.5,1,1.45])assert.ok(difference(await plain(t),await layered(t))>40,'changed at '+t)
})

test('a neutral or switched-off layer leaves the picture as it was',async()=>{
 const plain=await render([])
 for(const layer of [adjust(),adjust({brightness:.5,opacity:0}),adjust({hidden:false,fx:'no-such-preset'})])
  assert.equal(difference(await plain(1),await (await render([layer]))(1)),0)
})

test('strength blends between the original and the filtered picture, also over time',async()=>{
 const source='color=c=0x606060',full=adjust({at:0,duration:2,brightness:.4})
 const plain=(await (await render([],{source}))(1))(160,90),bright=(await (await render([full],{source}))(1))(160,90)
 assert.ok(bright[0]-plain[0]>60)
 const half=(await (await render([{...full,opacity:.5}],{source}))(1))(160,90)
 assert.ok(close(half,plain.map((v,i)=>(v+bright[i])/2),3),[plain,half,bright].join(' / '))
 const faded=await render([{...full,animIn:{type:'fade',duration:1},animOut:{type:'fade',duration:.5}}],{source})
 const at=async t=>(await faded(t))(160,90)[0]
 const [a,b,c,d]=[await at(0),await at(.5),await at(1.2),await at(1.75)]
 assert.ok(Math.abs(a-plain[0])<=3,'starts at the original '+a)
 assert.ok(Math.abs(b-(plain[0]+bright[0])/2)<=6,'half way '+b)
 assert.ok(Math.abs(c-bright[0])<=3,'full '+c)
 assert.ok(Math.abs(d-(plain[0]+bright[0])/2)<=8,'fading out '+d)
 const keyed=await render([{...full,keys:[{t:0,opacity:0},{t:2,opacity:1}]}],{source})
 const mid=(await keyed(1))(160,90)[0]
 assert.ok(Math.abs(mid-(plain[0]+bright[0])/2)<=5,'keyed '+mid)
})

test('only what lies below changes, with blend modes, masks, chroma key, animation and several adjustments',async()=>{
 const below=picture({scale:.3,x:.2,mask:{type:'circle',w:1,h:1}})
 const above=picture({scale:.2,x:.8})
 const mono=adjust({at:0,duration:2,saturation:0})
 const read=await render([below,mono,above])
 const at=await read(1)
 const left=at(64,90),right=at(256,90)
 assert.ok(Math.abs(left[0]-left[1])<=4&&Math.abs(left[1]-left[2])<=4,'below turned grey '+left)
 assert.ok(right[0]>200&&right[1]<60,'above stays red '+right)
 // As the lowest layer it touches only the main video; as the top one it touches everything.
 const lowest=(await (await render([mono,below,above]))(1))(64,90)
 assert.ok(lowest[0]>200&&lowest[1]<60,'lowest '+lowest)
 const top=(await (await render([below,above,mono]))(1))(256,90)
 assert.ok(Math.abs(top[0]-top[2])<=4,'top '+top)
 // Two stacked layers apply one after the other.
 const source='color=c=0x606060'
 const once=(await (await render([adjust({brightness:.15})],{source}))(1))(160,90)[0]
 const twice=(await (await render([adjust({brightness:.15}),adjust({brightness:.15})],{source}))(1))(160,90)[0]
 const none=(await (await render([],{source}))(1))(160,90)[0]
 assert.ok(twice-once>.8*(once-none),[none,once,twice].join())
 // A blend mode below and above it, a chroma key and an animated layer all survive the splitting.
 const mix=[picture({blend:'screen',scale:.3,x:.3}),adjust({at:.5,duration:1,fx:'mono'}),
  {kind:'image',id:files.green,at:0,duration:2,scale:.3,x:.7,chroma:{color:'#00ff00'},keys:[{t:0,x:.7,y:.5,scale:.3},{t:2,x:.7,y:.5,scale:.5,rotation:90}]},
  adjust({at:0,duration:2,brightness:.1}),picture({blend:'multiply',scale:.2,x:.5})]
 const out=await render(mix),frame=await out(1)
 assert.equal(frame.data.length,W*H*3)
 assert.ok(frame(224,90).every(v=>v>200),'keyed picture above the first adjustment keeps its white block '+frame(224,90))
 assert.ok(difference(await (await render(mix.filter(l=>l.fx!=='mono')))(.2),await out(.2))===0,'the mono layer is off before .5')
})

test('a LUT file and a preset apply to everything below',async()=>{
 const source='color=c=0x202020'
 const inverted=(await (await render([adjust({at:0,duration:2,lut:files.invert})],{source}))(1))(10,10)
 assert.ok(inverted[0]>200,'inverted '+inverted)
 await assert.rejects(render([adjust({lut:'x.png'})]),/LUT/)
})

test('the preview matrices give the same colours as the export',async()=>{
 const layer=adjust({at:0,duration:2,brightness:.12,contrast:1.25,saturation:.6,temperature:.5,hue:35})
 const steps=Look.matrices(layer)
 assert.equal(steps.length,3)
 for(const colour of [[180,90,60],[60,140,170],[128,128,128]]){
  const source='color=c=0x'+colour.map(v=>v.toString(16).padStart(2,'0')).join('')
  const original=(await (await render([],{source}))(1))(9,9)
  const exported=(await (await render([layer],{source}))(1))(9,9)
  const expected=steps.reduce((c,m)=>[0,1,2].map(r=>Math.max(0,Math.min(255,m[r][0]*c[0]+m[r][1]*c[1]+m[r][2]*c[2]+m[r][4]*255))),original)
  assert.ok(close(exported,expected,9),colour+': export '+exported+', preview '+expected.map(Math.round))
 }
 assert.equal(Track.matrix({brightness:0,contrast:1,saturation:1,temperature:0}).length,4)
 assert.deepEqual(Look.matrices(adjust()),[])
})

test('the filters of a short layer rest outside its time',()=>{
 const adjustLayer=require('../src/server/layers/adjust.cjs'),{EARLY}=require('../src/shared/motion.js'),graph=[]
 adjustLayer({l:adjust({at:100,duration:1,brightness:.2,blur:.5,sharpen:.4,vignette:.5}),i:0,video:'[v]',at:100,d:1,total:300,w:W,h:H,fps:FPS,dir:home,media,graph})
 const all=graph.join(';'),costly=all.match(/(?<![a-z])(?:gblur|convolution|premultiply|eq|blend)=[^;[]*/g)||[]
 assert.ok(all.includes('gblur='),all)
 for(const part of costly)assert.ok(part.includes("enable='gte(t,"+(100-EARLY)+")*lt(t,"+(101-EARLY)+")'"),part)
})

// How far a pixel is from the plain picture.
const off=(a,b,x,y)=>Math.max(...a(x,y).map((v,i)=>Math.abs(v-b(x,y)[i])))
// Fine squares everywhere: whatever hides them changes every pixel.
const fine={source:'color=gray',filter:"geq=lum='if(mod(floor(X/2)+floor(Y/2),2),235,16)':cb=128:cr=128"}
const hide=extra=>adjust({x:.5,y:.5,scale:.25,rotation:0,mosaic:.5,area:{shape:'rect',tall:1,feather:0},...extra})
// The share of changed pixels inside and outside of a shape; pixels near its edge do not count.
function covered(a,b,inside){
 const sum={in:[0,0],out:[0,0]}
 for(let y=1;y<H;y+=2)for(let x=1;x<W;x+=2){
  const d=inside(x,y);if(Math.abs(d)<4)continue
  const row=sum[d<0?'in':'out'];row[0]++;if(off(a,b,x,y)>12)row[1]++
 }
 return {in:sum.in[1]/sum.in[0],out:sum.out[1]/Math.max(1,sum.out[0]),size:sum.in[0]}
}
const box=(cx,cy,w,h)=>(x,y)=>Math.max(Math.abs(x-cx)-w/2,Math.abs(y-cy)-h/2)
const round=(cx,cy,w,h)=>(x,y)=>(Math.hypot((x-cx)/w*2,(y-cy)/h*2)-1)*Math.min(w,h)/2

test('an area hides only what lies in it, wherever it is, and follows its keys',async()=>{
 const plain=await render([],fine)
 const cases=[
  ['rect',hide(),1,box(160,90,80,80)],
  ['circle',hide({area:{shape:'circle',tall:1.5,feather:0},x:.3,y:.6}),1,round(96,108,80,120)],
  ['partly outside',hide({x:.02,y:0,scale:.4}),1,box(6.4,0,128,128)],
  ['larger than the picture',hide({scale:2,area:{shape:'rect',tall:5,feather:0}}),1,box(160,90,640,3200)],
  ['turned',hide({scale:.5,rotation:90,area:{shape:'rect',tall:.4,feather:0}}),1,box(160,90,64,160)],
  ['moving',hide({keys:[{t:0,x:.2,y:.3,scale:.2},{t:1,x:.8,y:.7,scale:.4}]}),1,box(160,90,96,96)],
  ['blurred instead',hide({mosaic:0,blur:1}),1,box(160,90,80,80)]
 ]
 for(const [name,layer,t,inside] of cases){
  const at=await render([layer],fine),got=covered(await at(t),await plain(t),inside)
  assert.ok(got.in>.9&&got.out<.004&&got.size>150,name+' '+JSON.stringify(got))
  for(const rest of [.3,1.7])assert.equal(difference(await at(rest),await plain(rest)),0,name+' rests at '+rest)
 }
})

test('an area at full strength leaves nothing of the picture, at half strength half, and a soft edge fades',async()=>{
 // Fine stripes: their mean is grey, so what remains of them is what was not hidden.
 const source={source:'color=gray',filter:"geq=lum='if(mod(floor(X/2),2),235,16)':cb=128:cr=128"}
 const full={at:0,duration:2,scale:.6},stripes=async extra=>{const p=await (await render([hide({...full,...extra})],source))(1);return x=>Math.abs(p(x,90)[0]-p(x+2,90)[0])}
 const hard=await stripes(),half=await stripes({opacity:.5}),soft=await stripes({area:{shape:'rect',tall:.9,feather:.6}})
 const mean=(f,a,b)=>{let n=0,sum=0;for(let x=a;x<b;x+=2){sum+=f(x);n++}return sum/n}
 assert.ok(mean(hard,70,250)<45,'hidden '+mean(hard,70,250));assert.ok(mean(hard,2,60)>200)
 assert.ok(mean(half,70,250)>90&&mean(half,70,250)<150,'half '+mean(half,70,250))
 assert.ok(mean(soft,140,180)<45);assert.ok(mean(soft,68,76)>mean(soft,140,180)+40,'soft edge '+mean(soft,68,76))
})

test('odd values of an area from a project file are made safe',()=>{
 assert.equal(Look.area({kind:'adjust',area:{shape:'__proto__'}}),null);assert.equal(Look.area({kind:'adjust',area:7}),null)
 assert.equal(Look.area({kind:'image',area:{shape:'rect'}}),null)
 assert.deepEqual(Look.area({kind:'adjust',area:{shape:'rect',tall:'x',feather:-3}}),{shape:'rect',tall:1,feather:0})
 assert.equal(Look.area({kind:'adjust',area:{shape:'rect',tall:1e9}}).tall,5)
})

test('an area hides every frame that the preview hides: at its start, its end, a split and other frame rates',async()=>{
 const inside=box(160,90,80,80),missed=[]
 for(const fps of [24,30,60]){
  const plain=await render([],{...fine,fps})
  for(const layers of [[[.51,1]],[[2/fps,1]],[[1/fps,1]],[[.5,1]],[[0,1.01],[1.01,.7]],[[.333,2]]]){
   const at=await render(layers.map(([at,duration])=>hide({at,duration})),{...fine,fps}),shows=n=>layers.some(([a,d])=>n/fps-a>=-1e-9&&n/fps-a<d-1e-9)
   const edges=new Set(layers.flatMap(([a,d])=>[a,a+d].flatMap(t=>[-1,0,1].map(k=>Math.round(t*fps)+k))))
   for(const n of edges)if(n>=0&&n<2*fps&&shows(n)){
    const got=covered(await at((n-.3)/fps<0?0:(n-.3)/fps),await plain((n-.3)/fps<0?0:(n-.3)/fps),inside).in
    if(!(got>.9))missed.push([fps,JSON.stringify(layers),n,got.toFixed(2)].join(' '))
   }
  }
 }
 assert.deepEqual(missed,[])
})

test('an area hides every frame of a video that begins and ends with it, whatever the speed and the frame rate',async()=>{
 // Fine stripes, which nothing but the area can take away.
 for(const rate of [24,25,30]){files['stripes'+rate]=randomUUID()+'.mp4';await ff(['-f','lavfi','-i','color=gray:s=160x90:d=5:r='+rate+",format=gray,geq=lum='if(mod(floor(X/2),2),255,0)'",'-c:v','libx264','-qp','0','-pix_fmt','yuv420p',media(files['stripes'+rate])])}
 const open=[]
 for(const [rate,speed,fps,from,to,reverse] of [[25,2,60,13,46],[24,.5,30,11,22],[25,1,30,5,28,true],[24,1.25,25,10,21]])for(const early of [0,3]){
  const at=from/fps,film={kind:'video',id:files['stripes'+rate],at,duration:to/fps-at,offset:0,speed,reverse:!!reverse,x:.5,y:.5,scale:1,opacity:1,keys:[]},start=(from-early)/fps
  const cover=adjust({at:start,duration:to/fps-start,mosaic:100,blur:20,scale:2,x:.5,y:.5,area:{shape:'rect',tall:1,feather:0}})
  for(const [name,layers] of [['open',[film]],['covered',[film,cover]]].slice(early?1:0)){
   const made=await render(layers,{source:'color=gray',fps})
   for(const n of [from,to-1,to]){const f=await made(Math.max(0,(n-.3)/fps)),rough=Array.from({length:60},(_,i)=>Math.abs(f(100+i,90)[0]-f(104+i,90)[0])).reduce((a,b)=>a+b)/60;if(name==='covered'?rough>20:rough>20!==n<to)open.push([name,rate,speed,fps,'frame',n,rough.toFixed()].join(' '))}
  }
 }
 assert.deepEqual(open,[])
})

test('a turning area leaves nothing where it was before',async()=>{
 const thin={shape:'rect',tall:.15,feather:0},plain=await render([],fine)
 const moving=await render([hide({at:0,duration:2,scale:.5,area:thin,keys:[{t:0,rotation:0,scale:.5},{t:1.5,rotation:90,scale:.5}]})],fine)
 const got=covered(await moving(1.8),await plain(1.8),box(160,90,24,160))
 assert.ok(got.in>.9&&got.out<.004,JSON.stringify(got))
})

test('a very large area costs no more than the picture needs, and an area without a size is as large as the page shows',async()=>{
 const plain=await render([],fine),t=1
 for(const [name,extra,inside] of [
  ['huge, turned',{scale:2,rotation:30,area:{shape:'rect',tall:5,feather:0}},()=>-99],
  ['tall circle',{scale:1,area:{shape:'circle',tall:5,feather:0}},round(160,90,320,1600)],
  ['tall circle, turned',{scale:.6,rotation:90,area:{shape:'circle',tall:5,feather:0}},round(160,90,960,192)],
  ['huge at some moment',{keys:[{t:0,scale:2,x:.5,y:.5},{t:.5,scale:.25,x:.5,y:.5}],area:{shape:'rect',tall:1,feather:0}},box(160,90,80,80)],
  ['no size',{scale:undefined,area:{shape:'rect',tall:.5,feather:0}},box(160,90,128,64)]
 ]){
  const layer=hide(extra),got=covered(await (await render([layer],fine))(t),await plain(t),inside)
  assert.ok(got.in>.9&&got.out<.004,name+' '+JSON.stringify(got))
 }
 const visual=require('../src/server/layers/visual.cjs')
 for(const rotation of [0,30]){
  const l=hide({scale:2,rotation,area:{shape:'rect',tall:5,feather:0}}),[,w,h]=/s=(\d+)x(\d+)/.exec(visual.cover({l,area:Look.area(l),w:3840,h:2160,d:1,fps:30}))
  assert.ok(w*h<=9*3840*2160,w+'x'+h)
 }
})

test('a turning picture leaves no trace either',async()=>{
 const source={source:'color=c=0x404040'},plain=await render([],source)
 for(const extra of [{},{blend:'add'}]){
  const turning=await render([picture({scale:.5,crop:{t:.42,b:.42},keys:[{t:0,rotation:0,scale:.5,x:.5,y:.5},{t:1.5,rotation:90,scale:.5,x:.5,y:.5}],...extra})],source)
  const got=covered(await turning(1.8),await plain(1.8),box(160,90,25.6,160))
  assert.ok(got.in>.9&&got.out<.004,JSON.stringify([extra,got]))
 }
})

test('an area jumps, fades and turns on the same frame as in the preview',async()=>{
 const Motion=require('../src/shared/motion.js'),thin={shape:'rect',tall:.2,feather:0},wrong=[]
 for(const fps of [24,30,60]){
  const plain=await render([],{...fine,fps})
  for(const at of [.5,10/fps,.4137])for(const [name,extra] of Object.entries({
   size:{scale:.4,keys:[{t:0,scale:.4,ease:'hold'},{t:.5,scale:.1}]},
   strength:{scale:.4,keys:[{t:0,opacity:1,ease:'hold'},{t:.5,opacity:0}]},
   turn:{scale:.5,area:thin,keys:[{t:0,rotation:0,ease:'hold'},{t:.5,rotation:90}]},
   place:{scale:.3,keys:[{t:0,x:.3,ease:'hold'},{t:.5,x:.7}]},
   huge:{scale:2,area:{shape:'rect',tall:5,feather:0},keys:[{t:0,scale:2,ease:'hold'},{t:.5,scale:.1}]}
  })){
   const l=hide({at,duration:1,...extra}),made=await render([l],{...fine,fps}),jump=Math.round((at+.5)*fps)
   for(let n=jump-2;n<=jump+2;n++){
    // Exactly on the jump either side is right.
    if(Math.abs(n/fps-at-.5)<1e-6)continue
    const p=Motion.animated(l,n/fps-at),w=p.scale*W,h=w*l.area.tall,turned=p.rotation===90
    const t=(n-.3)/fps,got=covered(await made(t),await plain(t),p.opacity?box(p.x*W,p.y*H,turned?h:w,turned?w:h):()=>99)
    if(p.opacity&&!(got.in>.9)||got.out>.004)wrong.push([fps,at.toFixed(4),name,n-jump,JSON.stringify(got)].join(' '))
   }
  }
 }
 assert.deepEqual(wrong,[])
})

'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto')
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-tone-'))
const {media,ff,probe}=require('../src/server/engine.cjs')
const composite=require('../src/server/composite.cjs'),effects=require('../src/server/effects.cjs'),visual=require('../src/server/layers/visual.cjs'),tones=require('../src/server/tone.cjs')
const Tone=require('../src/shared/tone.js'),Look=require('../src/shared/look.js'),Lut=require('../src/shared/lut.js'),Template=require('../src/shared/template.js')
test.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))
const W=320,H=180,FPS=30
// A chart of flat patches, four in a row and two rows.
const chart=[[200,60,50],[60,160,80],[50,90,190],[205,150,125],[128,128,128],[220,200,60],[140,70,160],[40,40,40]]
const spot=i=>[(i%4)*80+40,Math.floor(i/4)*90+45]
const grade={hsl:{red:[.8,0,0],blue:[0,-.7,.3],green:[-.5,.4,-.2]},curves:{m:[[0,0],[.5,.62],[1,1]],b:[[0,.05],[1,.9]]},wheels:{shadows:[.6,-.3,-.3,.2],highlights:[-.2,0,.4,0],offset:[0,0,0,-.1]}}
const files={}
async function charted(colours){
 const dir=fs.mkdtempSync(path.join(home,'chart-')),data=Buffer.alloc(W*H*3),id=randomUUID()+'.png'
 for(let y=0;y<H;y++)for(let x=0;x<W;x++)data.set(colours[Math.floor(y/90)*4+Math.floor(x/80)],(y*W+x)*3)
 fs.writeFileSync(path.join(dir,'chart.raw'),data)
 await ff(['-f','rawvideo','-pix_fmt','rgb24','-s',W+'x'+H,'-i','chart.raw','-frames:v','1',media(id)],dir)
 return id
}
test.before(async()=>{
 const dir=fs.mkdtempSync(path.join(home,'cut-'))
 files.chart=await charted(chart)
 // The left half is transparent.
 files.cutout=randomUUID()+'.png'
 await ff(['-f','lavfi','-i','color=0xc8503c:s=100x100,format=rgba,geq=r=\'r(X,Y)\':g=\'g(X,Y)\':b=\'b(X,Y)\':a=\'if(lt(X,50),0,255)\'','-frames:v','1',media(files.cutout)],dir)
})
const layer=extra=>({kind:'image',id:files.chart,at:0,duration:1,scale:1,x:.5,y:.5,...extra})
// Composites layers over a flat base and reads the first frame.
async function render(layers,base='blue'){
 const dir=fs.mkdtempSync(path.join(home,'job-'))
 await ff(['-f','lavfi','-i','color='+base+':s='+W+'x'+H+':r='+FPS+':d=1','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','1','-c:v','libx264','-qp','0','-pix_fmt','yuv420p','-c:a','aac','base.mp4'],dir)
 await composite({layers,w:W,h:H,fps:FPS,total:1,dir,j:{gpu:false},ff,media,probe})
 return read(dir,'done.mp4')
}
async function read(dir,file){
 await ff(['-i',file,'-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','frame.raw'],dir)
 const data=fs.readFileSync(path.join(dir,'frame.raw'))
 return (x,y)=>[...data.subarray((y*W+x)*3,(y*W+x)*3+3)]
}
const far=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])))
// What the preview shows for a colour that looks like `rgb` before the grading.
const preview=(rgb,l)=>{
 const data=Uint8ClampedArray.from([...rgb,255])
 Look.grade(data,Look.spec(l),l)
 return [...data.subarray(0,3)]
}

test('neutral settings are an exact identity',()=>{
 const neutral={hsl:{red:[0,0,0]},curves:{m:[[0,0],[1,1]],r:[[0,0],[.3,.3],[1,1]]},wheels:{offset:[0,0,0,0]}}
 assert.equal(Tone.clean(neutral),null)
 assert.equal(Tone.clean(),null)
 const table=Tone.lut(null),point=[0,0,0]
 for(let i=0;i<500;i++){
  const rgb=[i*37%256,i*91%256,i*53%256]
  assert.deepEqual(Tone.at(null,...rgb.map(v=>v/255)),rgb.map(v=>v/255))
  point.splice(0,3,...rgb);Lut.apply(table,point)
  assert.ok(far(point,rgb)<.001,rgb+' '+point)
 }
})

test('HSL leaves greys alone and reaches only its own band',()=>{
 const tone=Tone.clean({hsl:Object.fromEntries(Object.keys(Tone.bands).map(k=>[k,[1,1,1]]))})
 for(let v=0;v<=1;v+=1/32)assert.deepEqual(Tone.at(tone,v,v,v),[v,v,v])
 const red=Tone.clean({hsl:{red:[0,-1,0]}})
 assert.deepEqual(Tone.at(red,.1,.6,.2),[.1,.6,.2])
 const [r,g,b]=Tone.at(red,.9,.1,.1)
 assert.ok(Math.abs(r-g)<1e-9&&Math.abs(g-b)<1e-9,'pure red turns grey')
 // Between two bands both count, so nothing jumps.
 let last
 for(let hue=0;hue<=360;hue++){
  const x=hue/60,c=[0,4,2].map(n=>Math.max(0,Math.min(1,Math.abs((x+n)%6-3)-1))*.8+.1),out=Tone.at(red,...c)
  if(last)assert.ok(far(out,last)<.06,'jump at '+hue)
  last=out
 }
 assert.equal(Tone.band(200,30,30),'red');assert.equal(Tone.band(30,60,200),'blue');assert.equal(Tone.band(205,150,125),'orange');assert.equal(Tone.band(90,92,91),null)
})

test('curves stay monotone and wheels act on their part of the brightness',()=>{
 for(const list of [[[0,0],[.3,.05],[.35,.9],[1,1]],[[0,0],[.5,.5],[.51,1],[1,1]],[[.2,.1],[.4,.1],[.8,.9]]]){
  const f=Tone.curve(list)
  let last=f(0)
  for(let i=0;i<=1000;i++){const v=f(i/1000);assert.ok(v>=last-1e-9&&v>=0&&v<=1,list+' at '+i);last=v}
  for(const [x,y] of list)assert.ok(Math.abs(f(x)-y)<1e-9)
 }
 const lift=(name,v)=>Tone.at(Tone.clean({wheels:{[name]:[0,0,0,.4]}}),v,v,v)[0]-v
 assert.ok(Math.abs(lift('shadows',0)-.1)<1e-9&&lift('shadows',1)===0)
 assert.ok(Math.abs(lift('highlights',1-.1)-.081)<1e-9&&lift('highlights',0)===0)
 assert.ok(lift('midtones',.5)>lift('midtones',.1))
 assert.ok(Math.abs(lift('offset',.2)-.1)<1e-9&&Math.abs(lift('offset',.8)-.1)<1e-9)
 assert.ok(Math.abs(lift('shadows',.3)+lift('midtones',.3)+lift('highlights',.3)-lift('offset',.3))<1e-9)
})

test('clean refuses hostile input',()=>{
 for(const raw of ['x',5,[],{hsl:'red'},{hsl:{red:[1,'1:enable=0',0]}},{hsl:{red:[NaN,0,0]}},{hsl:{red:[Infinity,0,0]}},{hsl:{red:new Array(3)}},{hsl:{red:new Array(1e7).fill(1)}},
  {curves:{m:new Array(1e6).fill([0,0])}},{curves:{m:[[0,0],[.5,1],[.5,0]]}},{curves:{m:[[0,'0'],[1,1]]}},{wheels:{offset:[1,1,1]}},
  JSON.parse('{"__proto__":{"hsl":{"red":[1,1,1]}}}'),JSON.parse('{"hsl":{"__proto__":{"red":[1,1,1]},"constructor":[1,1,1]}}'),Object.create({hsl:{red:[1,1,1]}})])
  assert.equal(Tone.clean(raw),null)
 assert.deepEqual(Tone.clean({hsl:{red:[9,-9,0]},curves:{g:[[-3,9],[2,-9]]},extra:1}),{hsl:{red:[1,-1,0]},curves:{g:[[0,1],[1,0]]}})
 assert.equal(Tone.strength('1'),0);assert.equal(Tone.strength(9),1);assert.equal(Tone.strength(NaN),0)
 const s=Look.spec({tone:{hsl:{red:['a']}},toneMask:{type:'x\''},skin:'1'})
 assert.deepEqual([s.tone,s.toneMask,s.skin],[null,null,0])
 const adjust=Look.spec({kind:'adjust',skin:1,toneMask:{type:'rect'}})
 assert.deepEqual([adjust.skin,adjust.toneMask],[0,null])
})

test('the cube file is the table of the preview',()=>{
 const table=Lut.parse(Tone.cube(grade))
 assert.equal(table.size,33)
 assert.ok(Tone.lut(grade).data.every((v,i)=>Math.abs(v-table.data[i])<1e-5))
 assert.equal(Tone.lut(structuredClone(grade)),Tone.lut(grade),'cached')
})

test('a layer looks in the export as in the preview, and an adjustment layer too',async()=>{
 // The export without the grading tells what the colours are after the conversions of the video.
 const plain=await render([layer()]),made=await render([layer({tone:grade})])
 const over=await render([layer(),{kind:'adjust',at:0,duration:1,tone:grade}])
 // The preview's colours as a picture of their own, so that both go through the same conversions to video. An
 // adjustment layer grades what has already been through them once.
 const shown=await render([layer({id:await charted(chart.map(c=>preview(c,{tone:grade})))})])
 const below=await render([layer({id:await charted(chart.map((c,i)=>preview(plain(...spot(i)),{tone:grade})))})])
 let changed=0
 for(let i=0;i<chart.length;i++){
  assert.ok(far(made(...spot(i)),shown(...spot(i)))<=3,'layer patch '+i+' export '+made(...spot(i))+' preview '+shown(...spot(i)))
  assert.ok(far(over(...spot(i)),below(...spot(i)))<=3,'adjustment patch '+i+' export '+over(...spot(i))+' preview '+below(...spot(i)))
  if(far(made(...spot(i)),plain(...spot(i)))>10)changed++
 }
 assert.ok(changed>=5,'the grading does something: '+changed)
})

test('a mask keeps the grading inside it',async()=>{
 const toneMask={type:'rect',x:.25,y:.5,w:.5,h:1,angle:0,feather:0,invert:false}
 const made=await render([layer({tone:grade,toneMask})])
 const shown=await render([layer({id:await charted(chart.map((c,i)=>i%4<2?preview(c,{tone:grade}):c))})])
 for(let i=0;i<chart.length;i++)assert.ok(far(made(...spot(i)),shown(...spot(i)))<=3,'patch '+i+' '+made(...spot(i))+' '+shown(...spot(i)))
 // The preview has the same coverage.
 const cover=Look.mask(Look.spec({toneMask}).toneMask)
 assert.deepEqual([cover.at(10,10,W,H),cover.at(300,10,W,H)],[1,0])
 const data=Uint8ClampedArray.from([...chart[0],255,...chart[0],255])
 Look.grade(data,Look.spec({tone:grade,toneMask}),{},null,[1,0])
 assert.deepEqual([...data.subarray(4,7)],chart[0]);assert.notDeepEqual([...data.subarray(0,3)],chart[0])
})

test('transparent parts stay transparent with grading, mask and skin smoothing',async()=>{
 const cut=extra=>layer({id:files.cutout,scale:.5,...extra})
 for(const extra of [{tone:grade},{tone:grade,toneMask:{type:'circle',w:2,h:2}},{skin:1},{skin:1,tone:grade}]){
  const made=await render([cut(extra)])
  assert.ok(far(made(100,90),[0,0,254])<=4,'transparent half '+made(100,90)+' '+JSON.stringify(extra))
  assert.ok(far(made(220,90),[0,0,254])>50,'picture '+made(220,90))
 }
})

test('skin smoothing softens noisy skin, keeps other colours and edges, and matches the preview',async()=>{
 const dir=fs.mkdtempSync(path.join(home,'skin-')),data=Buffer.alloc(W*H*3)
 let seed=7
 const noise=()=>(seed=seed*16807%2147483647)%21-10
 // Noisy skin, then noisy blue; a dark line runs through the skin.
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const base=x>=150&&x<160?[30,20,20]:x<160?[205,150,125]:[40,70,200],n=noise()
  data.set(base.map(v=>v+n),(y*W+x)*3)
 }
 fs.writeFileSync(path.join(dir,'face.raw'),data)
 tones.write(dir,{skin:1})
 await ff(['-f','rawvideo','-pix_fmt','rgb24','-s',W+'x'+H,'-i','face.raw','-frames:v','1','-filter_complex','[0:v]null'+tones.smooth(1,W)+',format=rgb24','-f','rawvideo','out.raw'],dir)
 const out=fs.readFileSync(path.join(dir,'out.raw'))
 const spread=(buffer,x0,x1)=>{
  let sum=0,square=0,n=0
  for(let y=10;y<H-10;y++)for(let x=x0;x<x1;x++){const v=buffer[(y*W+x)*3];sum+=v;square+=v*v;n++}
  return Math.sqrt(square/n-(sum/n)**2)
 }
 assert.ok(spread(out,10,140)<spread(data,10,140)/2,'skin '+spread(data,10,140)+' -> '+spread(out,10,140))
 for(let y=0;y<H;y++)for(let x=150;x<W;x++)assert.equal(out[(y*W+x)*3],data[(y*W+x)*3],'the dark line and the blue are untouched at '+x+','+y)
 const rgba=new Uint8ClampedArray(W*H*4)
 for(let p=0;p<W*H;p++)rgba.set([...data.subarray(3*p,3*p+3),255],4*p)
 Tone.smooth(rgba,W,H,1)
 let worst=0
 for(let p=0;p<W*H;p++)for(let c=0;c<3;c++)worst=Math.max(worst,Math.abs(rgba[4*p+c]-out[3*p+c]))
 assert.ok(worst<=1,'preview and export differ by '+worst)
})

test('a main clip is graded and smoothed as the preview says',async()=>{
 const run=async(clip,source=files.chart)=>{
  const dir=fs.mkdtempSync(path.join(home,'main-'))
  tones.write(dir,clip)
  fs.writeFileSync(path.join(dir,'graph.txt'),'[0:v]format=yuv420p,'+effects.picture(clip,{ratio:'16:9'},{},W,H,'')+'[v]')
  await ff(['-i',media(source),'-/filter_complex','graph.txt','-map','[v]','-frames:v','1','-pix_fmt','yuv420p','-c:v','libx264','-qp','0','out.mp4'],dir)
  return read(dir,'out.mp4')
 }
 const plain=await run({}),made=await run({tone:grade}),soft=await run({skin:1,tone:grade})
 // lut3d of a main clip reads the picture after it has been video once.
 const shown=await run({},await charted(chart.map((c,i)=>preview(plain(...spot(i)),{tone:grade}))))
 for(let i=0;i<chart.length;i++){
  const want=shown(...spot(i))
  assert.ok(far(made(...spot(i)),want)<=3,'patch '+i+' '+made(...spot(i))+' '+want)
  assert.ok(far(soft(...spot(i)),want)<=4,'with skin smoothing, patch '+i+' '+soft(...spot(i))+' '+want)
 }
})

test('a whole export of a main clip writes the tables it needs',async()=>{
 const {task,out}=require('../src/server/engine.cjs')
 const dir=fs.mkdtempSync(path.join(home,'source-')),id=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','color=0x5a8cc8:s=320x180:r=30','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','1.2','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',media(id)],dir)
 const clip={id,start:0,end:1.2,volume:1,title:'',fx:'',lines:[],tone:grade,skin:.5,trans:{type:'fade',duration:.3}}
 const [name]=await task({mode:'merge',clips:[clip,{...clip,trans:undefined,tone:{hsl:{blue:[1,0,0]}}}],opt:{ratio:'16:9',fill:'',resolution:480,captionStyle:'clean'}},{})
 assert.ok((await probe(path.join(out,name))).len>2)
})

test('untouched clips and layers keep their filters, and templates keep the new fields',()=>{
 const before=effects.picture({},{ratio:'16:9'},{},1280,720,'')
 assert.equal(effects.picture({tone:{hsl:{red:[0,0,0]}},skin:0},{ratio:'16:9'},{},1280,720,''),before)
 const chain=l=>{const graph=[];return visual.picture({l,i:0,index:1,image:false,speed:1,w:W,h:H,d:1,fps:30,dir:home,media,graph})+graph}
 assert.equal(chain({scale:.5,tone:{wheels:{}},toneMask:{type:'circle'},skin:0}),chain({scale:.5}))
 const video=randomUUID()+'.mp4'
 const t=Template.fromProject({assets:[{id:video,name:'a'}],opt:{ratio:'16:9'},clips:[{id:video,start:0,end:2,tone:grade,skin:.4,lines:[]}],layers:[{uid:'1',kind:'adjust',at:0,duration:1,tone:grade,skin:1}]})
 assert.deepEqual(t.slots[0].tone,Tone.clean(grade));assert.equal(t.slots[0].skin,.4)
 const made=Template.build(t,[{id:video,name:'a',len:5}],{name:'x',newId:()=>'2'})
 assert.deepEqual(made.data.clips[0].tone,Tone.clean(grade));assert.equal(made.data.clips[0].skin,.4)
 assert.deepEqual(made.data.layers[0].tone,grade)
})

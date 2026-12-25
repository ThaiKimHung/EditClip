'use strict'
// Moving effects of adjustment layers rendered with real FFmpeg, against the numbers that the preview uses.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto')
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-moves-'))
const {media,ff}=require('../src/server/engine.cjs')
const composite=require('../src/server/composite.cjs')
const Moves=require('../src/shared/moves.js'),Motion=require('../src/shared/motion.js'),Edits=require('../src/shared/edits.js'),{cutAt,compatible,join}=require('../src/shared/timeline.js')
test.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))
const W=320,H=180,FPS=30
const files={}
test.before(async()=>{
 files.red=randomUUID()+'.png';files.green=randomUUID()+'.png'
 await ff(['-f','lavfi','-i','color=red:s=100x100','-frames:v','1',media(files.red)])
 await ff(['-f','lavfi','-i','color=0x00ff00:s=100x100','-vf','drawbox=x=25:y=25:w=50:h=50:color=white:t=fill','-frames:v','1',media(files.green)])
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

const act=(type,extra,more)=>adjust({at:0,duration:2,act:{type,power:1,...extra},...more})
// Middle and size of what is white on black. Green stays in its place when colours part.
const blob=f=>{let n=0,x=0,y=0;for(let i=0;i<W*H;i++)if(f.data[i*3+1]>128){n++;x+=i%W;y+=i/W|0}return {n,x:(x/n+.5)/W,y:(y/n+.5)/H}}
const square='color=black',mark='drawbox=x=210:y=40:w=30:h=30:c=white:t=fill',at0={x:225/W,y:55/H,scale:30/W,rotation:0,opacity:1}

test('the camera of every effect is where the preview puts it, frame by frame',async()=>{
 for(const [type,extra] of [['shake',{rate:3}],['shake',{rate:8,from:.7}],['pulse',{rate:2}],['zoom',{}],['swing',{rate:.7}],['glitch',{rate:1.5}]]){
  const l=act(type,extra,{at:.5,duration:1}),out=await render([l],{source:square,filter:mark})
  let moved=0
  for(const n of [3,14,15,16,17,21,24,29,33,40,44,45,50]){
   const got=blob(await out((n-.3)/FPS)),p=Moves.seen(at0,Moves.cameras([l],-1,n/FPS,W/H),W/H)
   assert.ok(Math.abs(got.x-p.x)*W<1.2&&Math.abs(got.y-p.y)*H<1.2,[type,n,got.x*W,p.x*W,got.y*H,p.y*H].join(' '))
   assert.ok(Math.abs(Math.sqrt(got.n)/30-p.scale/at0.scale)<.06,[type,n,'size',Math.sqrt(got.n)/30,p.scale/at0.scale].join(' '))
   moved=Math.max(moved,Math.abs(p.x-at0.x)*W)
   if(n<15||n>=45)assert.deepEqual(p,at0)
  }
  assert.ok(moved>2,type+' moves '+moved)
 }
})

test('no edge comes into the picture, whatever the shape of the frame, and less strength moves less',async()=>{
 for(const type of Object.keys(Moves.types))for(const aspect of [16/9,9/16,1,21/9])for(const power of [.2,1])for(const opacity of [1,.4]){
  const l=act(type,{power},{opacity})
  for(let t=0;t<2;t+=1/60){
   const c=Moves.cameraAt(l,t,aspect);if(!c)break
   // The corners of the frame, taken back to the picture they are read from.
   for(const i of [-.5,.5])for(const j of [-.5,.5]){
    const x=(i-c.x)*aspect,y=j-c.y,cos=Math.cos(c.angle),sin=Math.sin(c.angle)
    assert.ok(Math.abs((x*cos+y*sin)/c.k)<=aspect/2+1e-6&&Math.abs((y*cos-x*sin)/c.k)<=.5+1e-6,[type,aspect,power,opacity,t].join(' '))
   }
  }
 }
 const out=await render([act('shake',{rate:8}),act('swing',{rate:2})],{source:'color=white'})
 for(const t of [.1,.5,.77,1.3])assert.ok((await out(t)).data.every(v=>v>245),'no dark edge at '+t)
 const far=o=>Math.abs(Moves.cameraAt(act('zoom',{},{opacity:o}),2,1).k-1)
 assert.ok(Math.abs(far(.5)-far(1)/2)<1e-9)
 const none=act('shake',{},{opacity:0}),plain=await render([])
 assert.equal(difference(await (await render([none]))(1),await plain(1)),0)
})

test('flashes, shifted colours, grain and lines show in their time only',async()=>{
 const grey='color=c=0x505050',plain=await render([],{source:grey})
 const flash=act('flash',{rate:1},{at:.5,duration:1}),lit=await render([flash],{source:grey})
 for(const n of [14,15,18,25,44,45]){
  const was=(await plain(n/FPS-.01))(50,50)[0],now=(await lit(n/FPS-.01))(50,50)[0],want=n<15||n>=45?was:was+(255-was)*Moves.flashAt(flash,n/FPS-.5)
  assert.ok(Math.abs(now-want)<6,'flash '+n+': '+now+' want '+want)
 }
 // A white square: red comes out on its right, blue on its left.
 const l=act('rgb',{},{at:.5,duration:1}),out=await render([l],{source:square,filter:mark}),n=Math.round(Moves.apart(Moves.clean(l),0)*W)
 assert.ok(n>=4)
 const f=await out(1),right=f(239+n-1,55),left=f(210-n+1,55)
 assert.ok(right[0]>150&&right[2]<90&&left[2]>150&&left[0]<90,right+' / '+left)
 assert.equal(difference(await out(.3),await (await render([],{source:square,filter:mark}))(.3)),0)
 // Colours part only in the slots of the glitch.
 const g=act('glitch',{rate:1}),torn=await render([g],{source:square,filter:mark})
 for(const [n,apart] of [[1,true],[6,false],[12,true],[20,false]]){
  const f=await torn((n-.3)/FPS);let colour=0
  for(let i=0;i<W*H;i++)if(Math.abs(f.data[i*3]-f.data[i*3+2])>90)colour++
  assert.equal(colour>60,apart,'glitch '+n+' '+colour);assert.equal(Moves.apart(Moves.clean(g),n/FPS)!==0,apart)
 }
 for(const type of ['grain','vhs']){
  const out=await render([act(type,{},{at:.5,duration:1})],{source:grey}),a=await out(.9),b=await out(.934),spread=x=>{const m=x.mean();return Math.sqrt(x.data.reduce((s,v)=>s+(v-m)**2,0)/x.data.length)}
  assert.ok(spread(a)>4&&difference(a,b)>15,type+' '+spread(a)+' '+difference(a,b))
  assert.ok(Math.abs(a.mean()-(await plain(.9)).mean())<(type==='vhs'?22:3),type+' brightness')
  assert.equal(difference(await out(.3),await plain(.3)),0)
 }
})

test('tape lines make colours darker, not paler',async()=>{
 const red='color=c=0xd05030',f=await (await render([act('vhs',{})],{source:red}))(1),was=await (await render([],{source:red}))(1)
 const mean=(f,c)=>{let n=0;for(let i=c;i<f.data.length;i+=3)n+=f.data[i];return n*3/f.data.length}
 const part=[0,1,2].map(c=>mean(f,c)/mean(was,c))
 assert.ok(part.every(x=>x>.7&&x<.9)&&Math.max(...part)-Math.min(...part)<.1,part.join(' '))
})

test('a layer above does not move, colours of the same layer still work, and many effects fit in one graph',async()=>{
 const above=picture({x:.2,y:.5,scale:.2})
 const out=await render([act('shake',{rate:5},{saturation:0}),above]),f=await out(1.1)
 assert.ok(close(f(64,90),[254,0,0],12),'above '+f(64,90))
 const grey=f(200,100);assert.ok(Math.max(...grey)-Math.min(...grey)<8,'grey '+grey)
 await render(Object.keys(Moves.types).map((type,i)=>act(type,{},{at:i*.1,duration:.8,opacity:.7,keys:[{t:0,opacity:.2},{t:.8,opacity:1}]})))
})

test('a cut goes on with the beat, the pieces join again, and data of a project is checked',()=>{
 for(const type of Object.keys(Moves.types)){
  const l={...act(type,{rate:1.3}),uid:'a',duration:4},[a,b]=cutAt(l,1.37),[c,e]=cutAt(b,.9)
  for(let t=0;t<4;t+=.11){
   const [part,local]=t<1.37?[a,t]:t<2.27?[c,t-1.37]:[e,t-2.27]
   assert.deepEqual([Moves.cameraAt(part,local,1.5),Moves.flashAt(part,local)].map(x=>JSON.stringify(x,(k,v)=>typeof v==='number'?+v.toFixed(6):v)),[Moves.cameraAt(l,t,1.5),Moves.flashAt(l,t)].map(x=>JSON.stringify(x,(k,v)=>typeof v==='number'?+v.toFixed(6):v)),type+' at '+t)
  }
  assert.ok(compatible(a,{...c,uid:'c'})&&!compatible(a,{...c,act:{...c.act,power:.1}}))
  const whole=join(join(a,c),e);assert.deepEqual(Moves.clean({...whole}),{...Moves.clean(l),from:0})
 }
 for(const bad of [undefined,{},{type:'toString'},{type:7},'shake'])assert.equal(Moves.clean(adjust({act:bad})),null)
 assert.equal(Moves.clean({kind:'image',act:{type:'shake'}}),null);assert.equal(Moves.clean(adjust({act:{type:'shake'},area:{shape:'rect'}})),null)
 assert.deepEqual(Moves.clean(adjust({act:{type:'flash',power:9,rate:50}})),{type:'flash',power:1,rate:3,from:0,span:1})
 const l={...act('pulse'),uid:'a'},other={...adjust({at:0,duration:2}),uid:'b'}
 assert.deepEqual(Edits.pasteLook([other],new Set(['b']),l)[0].act,l.act)
})

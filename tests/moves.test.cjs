'use strict'
// Moving effects of adjustment layers rendered with real FFmpeg, against the numbers that the preview uses.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto')
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-moves-'))
const {media,ff}=require('../src/server/engine.cjs')
const composite=require('../src/server/composite.cjs')
const Moves=require('../src/shared/moves.js'),Motion=require('../src/shared/motion.js'),Edits=require('../src/shared/edits.js'),{slice,cutAt,compatible,join}=require('../src/shared/timeline.js')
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

test('strength with keys is the same in the export as in the preview, for movement and for flashes',async()=>{
 const keys={rising:[{t:0,opacity:.2},{t:1.5,opacity:1}],falling:[{t:.1,opacity:1},{t:1,opacity:.6,ease:'inout'},{t:1.6,opacity:0}]}
 for(const [type,extra] of [['shake',{rate:3}],['pulse',{rate:2}],['zoom',{}],['swing',{rate:.7}],['glitch',{rate:1.5}]])for(const [name,list] of Object.entries(keys)){
  const l=act(type,extra,{at:.2,duration:1.7,keys:list}),out=await render([l],{source:square,filter:mark})
  for(const n of [3,8,17,29,41,52,58]){
   const got=blob(await out((n-.3)/FPS)),p=Moves.seen(at0,Moves.cameras([l],-1,n/FPS,W/H),W/H)
   assert.ok(Math.abs(got.x-p.x)*W<1.2&&Math.abs(got.y-p.y)*H<1.2&&Math.abs(Math.sqrt(got.n)/30-p.scale/at0.scale)<.06,[type,name,n,got.x*W,p.x*W,got.y*H,p.y*H,got.n].join(' '))
  }
 }
 const grey='color=c=0x505050',was=(await (await render([],{source:grey}))(1))(50,50)[0]
 for(const [name,list] of Object.entries(keys)){
  const l=act('flash',{rate:1.7},{at:.2,duration:1.7,keys:list}),out=await render([l],{source:grey})
  for(const n of [6,8,12,20,24,25,30,41,42,50]){
   const now=(await out((n-.3)/FPS))(50,50)[0],want=was+(255-was)*Moves.flashAt(l,n/FPS-.2)
   assert.ok(Math.abs(now-want)<6,'flash '+name+' '+n+': '+now+' want '+want)
  }
  // Each flash is as strong as the layer is a frame after it begins.
  for(const beat of [0,1,2]){const t=beat/1.7;assert.ok(Math.abs(Moves.flashAt(l,t+1e-6)-Motion.pose(l,t+1/24).opacity)<.001)}
 }
 // Keys in between make no flashes of their own, in the preview and in the export.
 for(const ease of ['','hold']){
  const l=act('flash',{rate:.8},{keys:Array.from({length:21},(_,i)=>({t:i/10,opacity:i%2?1:.1,ease}))}),out=await render([l],{source:grey}),light=[]
  for(let n=0;n<60;n++)light.push(((await out(Math.max(0,(n-.3)/FPS)))(50,50)[0]-was)/(255-was))
  light.forEach((v,n)=>assert.ok(Math.abs(v-Moves.flashAt(l,n/FPS))<.04,ease+' frame '+n+': '+v+' want '+Moves.flashAt(l,n/FPS)))
  assert.ok(worst(light)<=1&&worst(shine([l],2))<=1,ease+' '+worst(light))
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

// How often it gets clearly brighter in the worst second, from the brightness of every frame.
const worst=(light,fps=FPS)=>{
 const rises=[];let low=light[0]
 for(let i=1;i<light.length;i++){low=Math.min(low,light[i]);if(light[i]>low+.04){rises.push(i);low=light[i]}}
 return Math.max(0,...rises.map(a=>rises.filter(b=>b>=a&&b<a+fps-.5).length))
}
const flashes=(at,duration,more={})=>act('flash',{rate:3,...more},{at,duration})
const shine=(layers,total)=>{const since=Moves.lights(layers);return Array.from({length:Math.round(total*FPS)},(_,n)=>1-layers.reduce((dark,l,i)=>{const t=n/FPS-l.at+1e-6;return dark*(l.hidden||t<0||t>=l.duration-1e-5?1:1-Moves.flashAt(l,t,since[i]))},1))}
test('several flash layers together keep to three flashes a second, and one alone is left as it is',async()=>{
 const sets={
  shifted:[flashes(0,2),flashes(1/6,2)],three:[flashes(0,2),flashes(1/9,2),flashes(2/9,2)],row:Array.from({length:10},(_,i)=>flashes(i*.2,.2)),
  second:[flashes(0,.9),flashes(.9,.9),flashes(1.8,1)],inside:[flashes(0,3),flashes(1,.5)],slow:[flashes(0,3,{rate:1}),flashes(.5,2,{rate:1}),flashes(.7,2,{rate:.4})],
  late:[flashes(0,2,{from:.3})],hidden:[{...flashes(0,2),hidden:true},flashes(.1,2)]
 }
 for(const [name,set] of Object.entries(sets)){const n=worst(shine(set,3));assert.ok(n>=1&&n<=3,name+' '+n)}
 // Any mixture, on frames of any phase.
 let seed=5;const random=()=>(seed=seed*16807%2147483647)/2147483647
 for(let k=0;k<1500;k++){
  const set=Array.from({length:1+random()*7|0},()=>flashes(Math.round(random()*90)/30,Math.round(3+random()*60)/30,{rate:.2+2.8*random(),from:random()<.5?0:random()*2-1,power:.3+.7*random()}))
  const n=worst(shine(set,6));assert.ok(n<=3,k+': '+n+' '+JSON.stringify(set.map(l=>[l.at,l.duration,l.act])))
  // The same on exact times instead of frames: any four flashes that are seen take a second or more.
  const since=Moves.lights(set),times=[]
  set.forEach((l,i)=>{
   const {rate,from}=Moves.clean(l)
   for(let n=Math.floor(from*rate);n<=(from+l.duration)*rate;n++){const t=n/rate-from;if(t>since[i]-1e-6&&t>=-1e-9&&t<l.duration-1e-6)times.push(l.at+t)}
   const before=Math.ceil(from*rate-1e-6)/rate-from
   if(since[i]===0&&before>1e-3&&!set.some((x,j)=>j!==i&&Math.abs(x.at+x.duration-l.at)<.002&&Moves.follows(x,l)))times.push(l.at)
  })
  times.sort((a,b)=>a-b).forEach((t,i)=>assert.ok(i<3||t-times[i-3]>1-2e-3,k+' flashes at '+times.slice(i-3,i+1)))
  // An export shows a flash from the next frame on. Between the first and the fourth is still a whole second.
  for(const fps of [24,25,30,60]){const frames=times.map(t=>Math.ceil(t*fps-1e-6));frames.forEach((n,i)=>assert.ok(i<3||n-frames[i-3]>=fps,k+' at '+fps+' fps: frames '+frames.slice(i-3,i+1)))}
  assert.ok(times.length>0,k+' none')
 }
 assert.deepEqual(Moves.lights(sets.hidden),[0,0]);assert.equal(Moves.lights([sets.shifted[0],adjust()])[0],0)
 // What is not seen does not count, but strength that changes does.
 for(const none of [{opacity:0},{act:{type:'flash',power:0,rate:3}}])assert.deepEqual(Moves.lights([{...flashes(0,2),...none},flashes(.1,2)])[1],0)
 assert.notEqual(Moves.lights([{...flashes(0,2),opacity:0,keys:[{t:0,opacity:0},{t:1,opacity:1}]},flashes(.1,2)])[1],0)
 // A piece too short for a second flash keeps the one it has.
 assert.deepEqual(Moves.lights([flashes(0,.2,{from:.1})]),[0])
 // Numbers of a project file are not trusted, and long layers take no more time than short ones.
 assert.deepEqual(Moves.lights([flashes('0.5','2'),flashes(.6,2)]),Moves.lights([flashes(.5,2),flashes(.6,2)]))
 for(const odd of [1e300,Infinity,NaN,-5,'x',null,{}]){Moves.lights([flashes(0,odd),flashes(odd,2),flashes(0,odd,{from:odd,rate:odd})]);Moves.lights([flashes(odd,odd)])}
 const long=Array.from({length:300},(_,i)=>flashes(i*.01,1e6)),began=process.hrtime.bigint();for(let i=0;i<30;i++)Moves.lights(long)
 assert.ok(Number(process.hrtime.bigint()-began)<1.5e9,'time')
 for(const huge of [1e300,-1e300]){const a=Moves.clean(flashes(0,1,{from:huge,span:huge}));assert.ok(Math.abs(a.from)<=1e6&&a.span>0&&a.span<=1e6)}
 // Cutting a layer whose strength rises quickly does not make more flashes of it. Slow fades are left alone.
 const jump={...flashes(0,2),uid:'j',keys:[{t:0,opacity:0,ease:'hold'},{t:.05,opacity:1}]},parts=cutAt(jump,.06),uncut=shine([jump],2)
 assert.ok(worst(shine(parts,2))<=3,'cut '+worst(shine(parts,2)));shine(parts,2).forEach((v,n)=>assert.ok(n<10||Math.abs(v-uncut[n])<1e-6,'after the cut at '+n))
 const slow={...flashes(0,3),uid:'s',keys:[{t:0,opacity:.1},{t:3,opacity:1}]};for(const t of [.05,.4,1.2])assert.deepEqual(Moves.lights(cutAt(slow,t)),[0,0])
 // Pieces of one layer look like the whole.
 const l={...flashes(0,3,{rate:2.3}),uid:'a'},[a,b]=cutAt(l,1.1),[c,e]=cutAt(b,.2)
 const whole=shine([l],3);shine([a,c,e],3).forEach((v,i)=>assert.ok(Math.abs(v-whole[i])<1e-6,'piece at '+i))
 // Two layers whose times are a second apart, but a frame less than that at 24 frames a second.
 const near=[flashes(1/24+1e-4,.76),flashes(1/24+1e-4+.9995,.9)],film=await render(near,{source:'color=c=0x202020',fps:24}),dim=[]
 for(let n=0;n<48;n++)dim.push(((await film(Math.max(0,(n-.3)/24)))(50,50)[0]-32)/223)
 assert.ok(worst(dim,24)<=3,'at 24 fps '+worst(dim,24));assert.ok(worst(dim,48)>=5)
 // The export does the same.
 for(const name of ['shifted','row']){
  const out=await render(sets[name],{source:'color=c=0x202020'}),want=shine(sets[name],2),light=[]
  for(let n=0;n<60;n++)light.push(((await out(Math.max(0,(n-.3)/FPS)))(50,50)[0]-32)/223)
  assert.ok(worst(light)<=3,name+' export '+worst(light))
  light.forEach((v,n)=>assert.ok(Math.abs(v-want[n])<.04,name+' frame '+n+': '+v+' want '+want[n]))
 }
})

test('a zoom fills a layer whose ends are moved, a cut one goes on evenly, and beats stay in place',()=>{
 const size=(l,t)=>Moves.cameraAt(l,t,1).k,full=1.6
 const l={...act('zoom'),uid:'a',at:10,duration:4},edge=(l,a,b)=>slice(l,a,b,true)
 for(const x of [edge(l,0,10),edge(l,-6,4),edge(edge(l,-6,4),6,10),edge(edge(l,0,2),0,4),Edits.resize(l,9),Edits.resize(edge(l,0,7),5)]){
  assert.ok(Math.abs(size(x,0)-1)<1e-9&&Math.abs(size(x,x.duration)-full)<1e-9&&Math.abs(size(x,x.duration/2)-1.3)<1e-9,JSON.stringify([x.at,x.duration,x.act]))
 }
 const [a,b]=cutAt(l,2),longer=edge(b,0,5),earlier=edge(b,-3,2)
 assert.ok(Math.abs(size(longer,0)-size(a,2))<1e-9&&Math.abs(size(longer,5)-full)<1e-9)
 assert.ok(Math.abs(size(earlier,0)-1)<1e-9&&Math.abs(size(earlier,5)-full)<1e-9)
 assert.ok(compatible(a,{...edge(edge(b,0,5),0,2),uid:'c'}))
 // What is taken away is not squeezed into the rest.
 assert.ok(Math.abs(size(Edits.trim([l],new Set(['a']),12,'left')[0],0)-1.3)<1e-9)
 const p={...act('pulse',{rate:1.3}),uid:'p',at:10,duration:4},wide=edge(p,-3,6)
 for(let t=0;t<4;t+=.17)assert.ok(Math.abs(size(p,t)-size(wide,t+3))<1e-9)
 const c=Edits.pasteLook([{...adjust({duration:2}),uid:'n'}],new Set(['n']),b)[0]
 assert.deepEqual(c.act,{type:'zoom',power:1})
})

test('an area and a layer that follows an object go below the effects that move the picture',async()=>{
 const zoom={...act('zoom'),uid:'zoom'},area={...adjust({at:0,duration:2,x:225/W,y:55/H,scale:.16,rotation:0,mosaic:0,blur:0,brightness:-1,area:{shape:'rect',tall:1,feather:0}}),uid:'area'},text={uid:'t',kind:'text',at:0,duration:2}
 const order=list=>Moves.settle(list).map(l=>l.uid).join(' ')
 assert.equal(order([zoom,area]),'area zoom');assert.equal(order([text,zoom,{...zoom,uid:'b'},{...area},{...area,uid:'2'}]),'t area 2 zoom b')
 assert.equal(order([zoom,{...text,follow:true}]),'t zoom');assert.equal(order([zoom,text]),'zoom t')
 for(const calm of [{...zoom,hidden:true},{...zoom,at:2},{...zoom,act:{type:'flash'}}])assert.equal(order([calm,area]),'zoom area')
 // One that may cover a photo or a video in between is left, but it can be told and put there. Nobody hides words or
 // stickers of their own.
 const pip={uid:'pip',kind:'video',at:0,duration:2},kept=[zoom,pip,area]
 assert.equal(Moves.settle(kept),kept);assert.equal(Moves.under(kept,2),0);assert.deepEqual(Moves.strays(kept).map(l=>l.uid),['area']);assert.equal(Moves.lower(kept,2,0,W/H).map(l=>l.uid).join(' '),'area zoom pip')
 for(const x of [text,{...text,kind:'subtitle'},{...pip,at:5},{...pip,kind:'image',sticker:{id:'arrow'}},{...pip,kind:'audio'}])assert.equal(order([zoom,x,area]),'area zoom '+x.uid)
 for(const x of [{...pip,kind:'image'},{...pip,hidden:true}])assert.equal(order([zoom,x,area]),'zoom pip area')
 // Nothing of the white mark is to be seen at any time.
 const white=async set=>{const out=await render(set,{source:square,filter:mark});let most=0;for(const t of [.05,.7,1.4,1.95])most=Math.max(most,blob(await out(t)).n);return most}
 assert.ok(await white([zoom,area])>200,'the test shows the fault');assert.equal(await white(Moves.settle([zoom,area])),0)
})

test('an area that covers a photo or a video above an effect never slips under it by itself',()=>{
 const zoom={...act('zoom'),uid:'zoom'},pip={uid:'pip',kind:'video',at:0,duration:2},area={...adjust({at:0,duration:2,x:.3,y:.4,scale:.2,area:{shape:'rect',tall:1,feather:0}}),uid:'area'}
 // Edits one after the other, as change() does them.
 const edit=(list,fn)=>Moves.settle(Moves.mark(Edits.tidy(fn(Moves.mark(structuredClone(list)))))),set=(uid,more)=>list=>list.map(l=>l.uid===uid?{...l,...more}:l),order=list=>list.map(l=>l.uid).join(' ')
 const all=edit([zoom,pip],list=>[...list,structuredClone(area)]);assert.equal(order(all),'zoom pip area')
 for(const [away,back] of [[{hidden:true},{hidden:false}],[{at:9},{at:0}],[{duration:.1,at:1.9},{duration:2,at:0}]]){
  const gone=edit(all,set('pip',away));assert.equal(order(gone),'zoom pip area',JSON.stringify(away));assert.equal(order(edit(gone,set('pip',back))),'zoom pip area')
 }
 // Its pieces and copies are where it was, also those that meet no video.
 const short=edit(all,set('pip',{duration:.5})),cut=edit(short,list=>list.flatMap(l=>{if(l.uid!=='area')return [l];const [a,b]=cutAt(l,1);return [a,{...b,uid:'b'}]}))
 assert.equal(order(cut),'zoom pip area b');assert.equal(order(edit(short,list=>[...list,{...structuredClone(list[2]),uid:'copy'}])),'zoom pip area copy')
 // A new one that covers no video goes to the picture, and one that was all right is put back when it is raised.
 const more=edit(short,list=>[...list,{...area,uid:'new',at:1,duration:1,x:.7}]);assert.equal(order(more),'new zoom pip area')
 assert.equal(order(edit([area,zoom],()=>[zoom,area])),'area zoom')
 // One like it that was left above does not keep a new one there.
 assert.equal(order(edit(short,list=>[...list,{...area,uid:'new',at:1,duration:1}])),'new zoom pip area')
 // While the video is somewhere else, nothing that is done with the effect, the area or their order puts it below.
 const cover=list=>list.find(l=>l.area),swap=(a,b)=>list=>{const i=list.findIndex(l=>l.uid===a),j=list.findIndex(l=>l.uid===b),out=[...list];[out[i],out[j]]=[out[j],out[i]];return out}
 for(const [there,back] of [
  [set('zoom',{act:{type:'rgb',power:1}}),set('zoom',{act:zoom.act})],[set('zoom',{hidden:true}),set('zoom',{hidden:false})],[set('area',{hidden:true}),set('area',{hidden:false})],
  [set('zoom',{at:9}),set('zoom',{at:0})],[set('area',{at:9}),set('area',{at:0})],[swap('pip','area'),swap('pip','area')],[swap('zoom','area'),swap('zoom','area')],
  [list=>list,list=>[...list.filter(l=>!l.area),{...structuredClone(cover(list)),uid:'area'}]],[list=>list,list=>list.flatMap(l=>l.area?cutAt(l,1).map((x,i)=>({...x,uid:'area'+(i||'')})):[l])]
 ]){
  const gone=edit(all,set('pip',{at:9})),last=edit(edit(edit(gone,there),back),set('pip',{at:0})),at=last.findIndex(l=>l.uid==='pip')
  assert.ok(last.every((l,i)=>!l.area||i>at),order(last))
 }
 // The list of what it lies on is not a look, stays out of templates, and can be nonsense in a file.
 assert.deepEqual(all.at(-1).over,['pip']);assert.equal('over' in Edits.pasteLook([{...area,uid:'n'}],new Set(['n']),all.at(-1))[0],false)
 for(const over of ['pip',{},7,[7,null],['toString']])assert.equal(order(edit([area,zoom],()=>[zoom,{...pip,at:9},{...area,over}])),'area zoom pip')
 // The button takes it away: from then on the area belongs to the picture.
 const down=edit(all,list=>Moves.lower(list,2,0,1.6));assert.equal(order(down),'area zoom pip');assert.ok(!('over' in down[0]))
 // The effect is moved over it in time, shown, or chosen later.
 for(const calm of [{at:5},{hidden:true},{act:{type:'rgb',power:1}}])assert.equal(order(edit([{...zoom,...calm},area],set('zoom',{at:0,hidden:false,act:zoom.act}))),'area zoom')
})

test('whatever is edited, an area never goes below a photo or a video that it has lain on by itself, and others never stay above an effect',()=>{
 let seed=11;const random=()=>(seed=seed*16807%2147483647)/2147483647,pick=list=>list[random()*list.length|0],meet=(a,b)=>a.at<b.at+b.duration-1e-6&&b.at<a.at+a.duration-1e-6
 const still=l=>(l.kind==='video'||l.kind==='image')&&!l.sticker,steers=l=>!l.hidden&&['zoom','shake'].includes(l.act?.type),box=()=>adjust({at:random()*4|0,duration:1+(random()*3|0),x:.5,y:.5,scale:.2,area:{shape:'rect',tall:1,feather:0}})
 let moved=0,left=0
 for(let run=0;run<1500;run++){
  let next=0;const id=()=>'n'+next++
  let list=[{...act('zoom'),uid:id(),duration:4},{uid:id(),kind:'video',at:0,duration:2},{...act('shake'),uid:id(),at:1},{uid:id(),kind:'image',at:2,duration:2},{uid:id(),kind:'image',sticker:{id:'arrow'},at:0,duration:4},{...box(),uid:id()}].sort(()=>random()-.5)
  // What every area lay on at any time, copies and pieces with what the first one lay on.
  const lain=new Map(),note=()=>list.forEach((l,i)=>{if(l.area)list.forEach((x,n)=>{if(still(x)&&n<i&&meet(x,l))lain.set(l.uid,new Set([...lain.get(l.uid)||[],x.uid]))})})
  for(let step=0;step<14;step++){
   list=Moves.mark(structuredClone(list));note()
   const l=pick(list),i=list.indexOf(l),copy=x=>{const uid=id();lain.set(uid,new Set(lain.get(x.uid)));return {...structuredClone(x),uid}}
   const edits=[()=>{l.at=random()*5|0},()=>{l.duration=1+(random()*4|0)},()=>{l.hidden=!l.hidden},()=>{if(l.act)l.act={type:pick(['zoom','rgb','shake']),power:1}},()=>{const j=Math.max(0,Math.min(list.length-1,i+pick([-1,1])));[list[i],list[j]]=[list[j],list[i]]},
    ()=>{if(l.duration>1){const [a,b]=cutAt(l,1),uid=copy(l).uid;list.splice(i,1,a,{...b,uid})}},()=>{if(list.length<12)list.push(copy(l))},()=>{if(list.length>4)list.splice(i,1)},()=>{if(list.length<12)list.push({...box(),uid:id()})}]
   pick(edits)()
   const before=Moves.mark(Edits.tidy(list));list=before;note();const after=Moves.settle(before),place=new Map(after.map((x,n)=>[x.uid,n]))
   assert.deepEqual(after.map(x=>x.uid).sort(),before.map(x=>x.uid).sort())
   before.forEach((a,n)=>{if(a.area)for(const uid of lain.get(a.uid)||[]){const m=before.findIndex(x=>x.uid===uid);if(m>=0&&m<n)assert.ok(place.get(uid)<place.get(a.uid),run+': '+a.uid+' slipped below '+uid)}})
   after.forEach((a,n)=>{
    const to=a.area&&!a.hidden?after.findIndex((x,m)=>m<n&&steers(x)&&meet(x,a)):-1
    if(to<0)return
    left++;assert.ok(after.some((x,m)=>m>to&&still(x)&&lain.get(a.uid)?.has(x.uid)),run+': '+a.uid+' stays above without a reason');assert.ok(Moves.strays(after).includes(a))
   })
   if(after!==before)moved++
   list=after
  }
 }
 assert.ok(moved>500&&left>500,moved+' '+left)
})

test('a layer that is put below an effect is seen where it was at the playhead, with all of its keys',()=>{
 const aspect=W/H,zoom={...act('zoom'),uid:'zoom'},swing={...act('swing',{rate:.7}),uid:'swing'},above={...act('shake'),uid:'shake'}
 const keys=[{t:0,x:.2,y:.3,scale:.2,rotation:5,opacity:1},{t:2,x:.5,y:.4,scale:.3,rotation:40,opacity:.5}]
 for(const own of [{x:.3,y:.4,scale:.2,rotation:10},{x:.3,y:.4,scale:.2,rotation:10,keys},{}])for(const time of [.4,1.3]){
  const l={uid:'a',kind:'text',follow:true,at:0,duration:2,...own},layers=[zoom,swing,l,above],seen=(list,uid)=>{const i=list.findIndex(x=>x.uid===uid);return Moves.seen(Motion.pose(list[i],time),Moves.cameras(list,i,time,aspect),aspect)}
  const next=Moves.lower(layers,2,time,aspect);assert.equal(next.map(x=>x.uid).join(' '),'a zoom swing shake')
  const a=seen(layers,'a'),b=seen(next,'a');for(const k of ['x','y','scale','rotation','opacity'])assert.ok(Math.abs(a[k]-b[k])<1e-9,k+' '+a[k]+' '+b[k])
  // Its movement goes on: every key is moved alike.
  if(own.keys){const d=next[0].keys.map((k,i)=>k.x-keys[i].x);assert.ok(Math.abs(d[0]-d[1])<1e-9&&Math.abs(d[0])>.005)}
  // The same when it begins to follow something, and nothing changes where it does not go lower.
  const {follow,...text}=l;assert.deepEqual(Moves.joining([zoom,swing,text,above],2,time,aspect).x,next[0].x)
  assert.equal(Moves.joining([text,zoom],0,time,aspect),text);const photo={uid:'p',kind:'image',at:0,duration:2},blocked=[zoom,photo,text];assert.equal(Moves.joining(blocked,2,time,aspect),text)
 }
 // The playhead is somewhere else: it is not seen now, so it keeps its numbers.
 const l={uid:'a',kind:'text',follow:true,at:0,duration:1,x:.3,y:.4};assert.deepEqual(Moves.lower([zoom,l],1,1.5,aspect)[0],l)
})

test('numbers of a project file that are none do not stop the preview, and the export draws the same',async()=>{
 const real=list=>list.every(c=>Object.values(c).every(Number.isFinite))
 for(const type of ['zoom','shake','pulse','swing','glitch'])for(const odd of ['x',{},null,1e300,-1e300,'2',[],NaN])for(const l of [act(type,{},{at:odd}),act(type,{},{duration:odd}),act(type,{},{opacity:odd}),act(type,{},{keys:[{t:0,opacity:odd},{t:1,opacity:.5}]}),act(type,{power:odd,rate:odd,from:odd,span:odd})])for(const t of [0,.4,1.7]){
  const list=Moves.cameras([l],-1,t,W/H);assert.ok(real(list),JSON.stringify([l,list]));assert.ok(Object.values(Moves.seen(at0,list,W/H)).every(Number.isFinite))
 }
 for(const opacity of ['x',{},1e300,-1e300,'0.4']){
  const l=act('zoom',{},{opacity}),out=await render([l],{source:square,filter:mark}),got=blob(await out(1.5)),p=Moves.seen(at0,Moves.cameras([l],-1,1.5+.3/FPS,W/H),W/H)
  assert.ok(Math.abs(got.x-p.x)*W<1.5&&Math.abs(got.y-p.y)*H<1.5,JSON.stringify(opacity)+' '+[got.x,p.x,got.y,p.y])
 }
})

test('a place on the moved picture is found again without the movement',()=>{
 const list=Moves.cameras([act('shake'),act('zoom'),act('swing')],-1,1.23,16/9)
 for(const [x,y] of [[.5,.5],[.1,.8],[.93,.2]]){const p=Moves.unseen(Moves.seen({x,y,scale:1,rotation:0},list,16/9),list,16/9);assert.ok(Math.abs(p.x-x)+Math.abs(p.y-y)<1e-9)}
 assert.ok(Math.abs(Moves.zoom(list)-list[0].k*list[1].k*list[2].k)<1e-12)
})

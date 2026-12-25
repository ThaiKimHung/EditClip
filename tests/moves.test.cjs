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
  for(const beat of [0,1,2]){const t=beat/1.7;assert.ok(Math.abs(Moves.flashAt(l,t+1e-6)-Motion.pose(l,t+1/24).opacity)<.003)}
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
const shine=(layers,total,fps=FPS)=>{const light=Moves.lights(layers);return Array.from({length:Math.round(total*fps)},(_,n)=>1-layers.reduce((dark,l,i)=>{const t=n/fps-l.at;return dark*(l.hidden||t<-Motion.EARLY||t>=l.duration-Motion.EARLY?1:1-Moves.flashAt(l,t,light[i]))},1))}
const since=layers=>Moves.lights(layers).map(x=>x.since)
// The value of an FFmpeg expression, for sweeps over more frames than could be rendered.
const ffmpeg=(text,vars)=>Function(...Object.keys(vars),'floor','exp','sin','cos','max','min','pow','clip','gte','lt','iff','return '+text.replace(/\bif\(/g,'iff(').replace(/--/g,'- -'))(...Object.values(vars),Math.floor,Math.exp,Math.sin,Math.cos,Math.max,Math.min,Math.pow,(x,a,b)=>Math.min(b,Math.max(a,x)),(a,b)=>+(a>=b),(a,b)=>+(a<b),(x,a,b)=>x?a:b)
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
  const free=since(set),times=[]
  set.forEach((l,i)=>{
   const {rate,from}=Moves.clean(l)
   for(let n=Math.floor(from*rate);n<=(from+l.duration)*rate;n++){const t=n/rate-from;if(t>free[i]-1e-6&&t>=-1e-9&&t<l.duration-1e-6)times.push(l.at+t)}
   const before=Math.ceil(from*rate-1e-6)/rate-from
   if(free[i]===0&&before>1e-3&&!set.some((x,j)=>j!==i&&Math.abs(x.at+x.duration-l.at)<.002&&Moves.follows(x,l)))times.push(l.at)
  })
  times.sort((a,b)=>a-b).forEach((t,i)=>assert.ok(i<3||t-times[i-3]>1-2e-3,k+' flashes at '+times.slice(i-3,i+1)))
  // An export shows a flash from the next frame on. Between the first and the fourth is still a whole second.
  for(const fps of [24,25,30,60]){const frames=times.map(t=>Math.ceil((t-Motion.EARLY)*fps));frames.forEach((n,i)=>assert.ok(i<3||n-frames[i-3]>=fps,k+' at '+fps+' fps: frames '+frames.slice(i-3,i+1)))}
  assert.ok(times.length>0,k+' none')
 }
 assert.deepEqual(since(sets.hidden),[0,0]);assert.equal(since([sets.shifted[0],adjust()])[0],0)
 // What is not seen does not count, but strength that changes does.
 for(const none of [{opacity:0},{act:{type:'flash',power:0,rate:3}}])assert.deepEqual(since([{...flashes(0,2),...none},flashes(.1,2)])[1],0)
 assert.notEqual(since([{...flashes(0,2),opacity:0,keys:[{t:0,opacity:0},{t:1,opacity:1}]},flashes(.1,2)])[1],0)
 // A piece too short for a second flash keeps the one it has.
 assert.deepEqual(since([flashes(0,.2,{from:.1})]),[0])
 // Two layers one after the other in the same rhythm need no pause.
 assert.deepEqual(since([flashes(0,1),flashes(1,1),flashes(7/3,1)]),[0,0,0])
 // Numbers of a project file are not trusted, and long layers take no more time than short ones.
 assert.deepEqual(Moves.lights([flashes('0.5','2'),flashes(.6,2)]),Moves.lights([flashes(.5,2),flashes(.6,2)]))
 for(const odd of [1e300,Infinity,NaN,-5,'x',null,{}]){Moves.lights([flashes(0,odd),flashes(odd,2),flashes(0,odd,{from:odd,rate:odd})]);Moves.lights([flashes(odd,odd)])}
 const long=Array.from({length:300},(_,i)=>flashes(i*.01,1e6)),began=process.hrtime.bigint();for(let i=0;i<30;i++)Moves.lights(long)
 assert.ok(Number(process.hrtime.bigint()-began)<1.5e9,'time')
 for(const huge of [1e300,-1e300]){const a=Moves.clean(flashes(0,1,{from:huge,span:huge}));assert.ok(Math.abs(a.from)<=1e6&&a.span>0&&a.span<=1e6)}
 // Pieces of one layer look like the whole.
 const l={...flashes(0,3,{rate:2.3}),uid:'a'},[a,b]=cutAt(l,1.1),[c,e]=cutAt(b,.2)
 const whole=shine([l],3);shine([a,c,e],3).forEach((v,i)=>assert.ok(Math.abs(v-whole[i])<1e-6,'piece at '+i))
 // Two layers whose times are a second apart, but a frame less than that at 24 frames a second.
 const near=[flashes(1/24+1e-4,.76),flashes(1/24+1e-4+.9995,.9)],film=await render(near,{source:'color=c=0x202020',fps:24}),dim=[]
 for(let n=0;n<48;n++)dim.push(((await film(Math.max(0,(n-.3)/24)))(50,50)[0]-32)/223)
 assert.ok(worst(dim,24)<=3,'at 24 fps '+worst(dim,24));assert.ok(worst(dim,48)>=5)
 // A layer from the very start that ends on a beat, whose time is rounded up: that beat is not in it.
 for(const fps of [24,30,60]){
  const film=await render([flashes(0,2/3),flashes(.75,1)],{source:'color=c=0x202020',fps}),dim=[];for(let n=0;n<fps*1.5;n++)dim.push(((await film(Math.max(0,(n-.3)/fps)))(50,50)[0]-32)/223)
  assert.ok(worst(dim,fps)<=3,'at '+fps+' fps '+worst(dim,fps));assert.ok(dim[Math.round(fps*2/3)]<.02,fps+' fps: '+dim[Math.round(fps*2/3)])
 }
 // The export does the same.
 for(const name of ['shifted','row']){
  const out=await render(sets[name],{source:'color=c=0x202020'}),want=shine(sets[name],2),light=[]
  for(let n=0;n<60;n++)light.push(((await out(Math.max(0,(n-.3)/FPS)))(50,50)[0]-32)/223)
  assert.ok(worst(light)<=3,name+' export '+worst(light))
  light.forEach((v,n)=>assert.ok(Math.abs(v-want[n])<.04,name+' frame '+n+': '+v+' want '+want[n]))
 }
})

test('cutting flash layers changes nothing, alone or among others, with and without keys, and keeps the limit',()=>{
 let seed=23;const random=()=>(seed=seed*16807%2147483647)/2147483647
 const pieces=(l,cuts)=>{const out=[];let rest=l,done=0;for(const t of cuts){const [a,b]=cutAt(rest,t-done);out.push(a);rest=b;done=t}return [...out,rest]}
 for(let k=0;k<1500;k++){
  const keyed=k%2,set=Array.from({length:1+random()*4|0},(_,i)=>{
   const l={...flashes(Math.round(random()*90)/30,Math.round(12+random()*70)/30,{rate:.2+2.8*random(),from:random()<.5?0:random(),power:.3+.7*random()}),uid:'l'+i}
   if(keyed)l.keys=Array.from({length:2+random()*6|0},()=>({t:random()*l.duration,opacity:random(),ease:['','hold','in'][random()*3|0]})).sort((a,b)=>a.t-b.t)
   return l
  })
  const parts=set.flatMap(l=>{
   const {rate,from}=Moves.clean(l),cuts=Array.from({length:random()*4|0},()=>.05+random()*(l.duration-.1)).sort((a,b)=>a-b)
   // The strength of a flash is that of a frame after it began, which a cut within that frame takes away.
   const all=pieces(l,cuts.filter((t,i)=>(!i||t-cuts[i-1]>.05)&&(!keyed||[t,t+.001].every(t=>{const x=(from+t)*rate;return (x-Math.floor(x))/rate>.045}))))
   // Which piece lies on top does not matter.
   return random()<.5?all:all.reverse()
  })
  // The export says the same as the preview about every piece.
  const light=Moves.lights(parts);parts.forEach((l,i)=>{const expr=Moves.flashExpr(l,'t',light[i]),value=ffmpeg('t=>('+(expr||0)+')',{});for(let n=0;n<9;n++){const t=l.duration*(n+.37)/9,want=Moves.flashAt(l,t,light[i]),got=value(t);assert.ok(Math.abs(got-want)<1e-4,k+' piece '+i+' at '+t+': '+got+' preview '+want)}})
  const a=shine(set,6),b=shine(parts,6);a.forEach((v,n)=>assert.ok(Math.abs(v-b[n])<(keyed?.03:1e-4),k+' frame '+n+': '+v+' cut '+b[n]))
  assert.ok(worst(b)<=3,k+' '+worst(b))
 }
 // Also with a cut anywhere, one after the other, while the strength jumps.
 for(let k=0;k<600;k++){
  const l={...flashes(Math.round(random()*30)/30,2.5,{rate:1+2*random()}),uid:'l',keys:Array.from({length:26},(_,i)=>({t:i/10,opacity:random(),ease:'hold'}))},n=worst(shine(pieces(l,Array.from({length:12},(_,i)=>.05+i*.2+random()*.1)),4))
  assert.ok(n<=3,k+' '+n)
 }
 // Whatever is done with the pieces and at any frame rate: one is deleted, moved by a hair or by a beat, copied, or gets
 // another strength.
 const some=list=>list[random()*list.length|0]
 for(let k=0;k<2500;k++){
  const grid=some([24,25,30,60]),near=x=>random()<.7?Math.round(x*grid)/grid:x,rows=Array.from({length:1+random()*3|0},()=>flashes(near(random()*2.5),Math.max(.1,near(.2+random()*2.8)),{rate:some([3,3,1,1.5,2.5,.2+2.8*random()]),from:some([0,random()*2-1]),power:.2+.8*random()}))
  for(let n=random()*7|0;n>0;n--){
   const i=random()*rows.length|0,l=rows[i]
   some([()=>{if(l.duration>.12)rows.splice(i,1,...cutAt(l,.05+random()*(l.duration-.1)))},()=>{if(l.duration>.12)rows.splice(i,1,...cutAt(l,.05+random()*(l.duration-.1)))},()=>{if(rows.length>1)rows.splice(i,1)},
    ()=>{l.at=Math.max(0,l.at+some([-.0015,.0015,-.00004,.004,.02,1/3,-1/3,1]))},()=>{l.act={...l.act,power:.2+.8*random()}},()=>{l.keys=Array.from({length:2+random()*6|0},()=>({t:random()*l.duration,opacity:random(),ease:some(['','hold','in'])})).sort((a,b)=>a.t-b.t)},
    ()=>rows.push({...structuredClone(l),at:l.at+some([0,1/6,.5,1])})])()
  }
  for(const fps of [24,25,30,50,60]){const n=worst(shine(rows,8,fps),fps);assert.ok(n<=3,k+' at '+fps+' fps: '+n+' '+JSON.stringify(rows.map(l=>[l.at,l.duration,l.act,l.keys])))}
 }
 // A first piece that is short by itself does not open the limit for the others.
 const mixed=[{...flashes(0,1.02,{rate:1}),uid:'a'},...pieces({...flashes(1.053,2),uid:'b'},[.1])];assert.ok(worst(shine(mixed,4))<=3);assert.ok(since(mixed)[2]>.1)
})

test('a frame exactly on a beat shows it, in the preview and in the export, whatever the start',()=>{
 // Also when the layer begins a hair after a frame, or a rounding away from it.
 for(const fps of [24,25,30,60])for(let tenth=0;tenth<=30;tenth++)for(const hair of [0,4e-5,1e-5,3e-7])for(const type of ['flash','pulse','glitch'])for(const rate of type==='flash'?[1,1.5,3]:[1.5,2,4]){
  const at=tenth/10+hair,l=act(type,{rate},{at,duration:2.4}),clock=n=>'('+n+'/'+fps+'-'+at+')',frames=[]
  for(let n=Math.ceil((at-Motion.EARLY)*fps);n<(at+2.4-Motion.EARLY)*fps;n++){
   const t=n/fps-at
   if(type==='flash'){
    const want=Moves.flashAt(l,t),got=ffmpeg(Moves.flashExpr(l,'(T-'+at+')'),{T:n/fps});assert.ok(Math.abs(want-got)<1e-6,[type,fps,at,rate,n,want,got].join(' '))
    if(!frames.length||got>frames.at(-1)[1]+.04)frames.push([n,got]);else frames.at(-1)[1]=got
   }else{
    const {k,x}=Moves.cameraAt(l,t,W/H),corner=+ffmpeg(/x0='([^']*)'/.exec(Moves.corners(l,clock('(on-1)'),W,H))[1],{on:n+1})
    // The left edge of the frame, taken back to the picture.
    assert.ok(Math.abs(corner-(W/2+(-W/2-x*W)/k))<1e-3,[type,fps,at,rate,n,corner,W/2+(-W/2-x*W)/k].join(' '))
   }
  }
  // Beats come as evenly as the frames allow, and three of them take a second at the highest rate.
  if(type==='flash'&&rate===3)frames.forEach(([n],i)=>assert.ok(i<3||n-frames[i-3][0]===fps,[fps,at,n,frames[i-3]?.[0]].join(' ')))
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
 const zoom={...act('zoom'),uid:'zoom'},pip={uid:'pip',kind:'video',at:0,duration:2,offset:0,speed:1},area={...adjust({at:0,duration:2,x:.3,y:.4,scale:.2,area:{shape:'rect',tall:1,feather:0}}),uid:'area'}
 // Edits one after the other, as change() does them.
 const edit=(list,fn)=>Moves.mark(Moves.settle(Edits.tidy(fn(Moves.mark(structuredClone(list)))))),set=(uid,more)=>list=>list.map(l=>l.uid===uid?{...l,...more}:l),order=list=>list.map(l=>l.uid).join(' ')
 const all=edit([zoom,pip],list=>[...list,structuredClone(area)]);assert.equal(order(all),'zoom pip area');assert.equal(all.at(-1).over,true)
 const covered=(list,name)=>{const at=Math.max(...list.map((l,i)=>l.kind==='video'?i:-1));assert.ok(at>=0&&list.some(l=>l.area)&&list.every((l,i)=>!l.area||i>at),name+': '+order(list))}
 for(const [away,back] of [[{hidden:true},{hidden:false}],[{at:9},{at:0}],[{duration:.1,at:1.9},{duration:2,at:0}]]){
  const gone=edit(all,set('pip',away));assert.equal(order(gone),'zoom pip area',JSON.stringify(away));assert.equal(order(edit(gone,set('pip',back))),'zoom pip area')
 }
 // While the video is somewhere else, nothing that is done with the effect, the area or their order puts it below.
 let next=0;const id=()=>'n'+next++,swap=(a,b)=>list=>{const i=list.findIndex(l=>l.uid===a),j=list.findIndex(l=>l.uid===b),out=[...list];[out[i],out[j]]=[out[j],out[i]];return out}
 const both=list=>list.filter(l=>l.uid!=='zoom'),shape=all.at(-1).area,same=list=>list
 for(const [name,there,back] of [
  ['another effect',set('zoom',{act:{type:'rgb',power:1}}),set('zoom',{act:zoom.act})],['effect hidden',set('zoom',{hidden:true}),set('zoom',{hidden:false})],['area hidden',set('area',{hidden:true}),set('area',{hidden:false})],
  ['effect moved',set('zoom',{at:9}),set('zoom',{at:0})],['area moved',set('area',{at:9}),set('area',{at:0})],['video raised and lowered',swap('pip','area'),swap('pip','area')],
  ['whole picture and back',set('area',{area:undefined}),set('area',{area:shape})],['area cut',same,list=>list.flatMap(l=>l.area?cutAt(l,1).map((x,i)=>({...x,uid:'area'+(i||'')})):[l])],
  ['area pasted',same,list=>[...list.filter(l=>!l.area),...Edits.paste(list.filter(l=>l.area),0,20,id)]],['both cut out and pasted',same,list=>[zoom,...Edits.paste(both(list),0,20,id)]],
  ['both cut out, then pasted',list=>(next=both(list).length&&next,held=structuredClone(both(list)),[zoom]),list=>[...list,...Edits.paste(held,0,20,id)]],
  ['copies, then without the first ones',list=>Edits.duplicate(list,new Set(['pip','area']),20,id).layers,list=>list.filter(l=>!['pip','area'].includes(l.uid))]
 ]){
  const last=edit(edit(edit(edit(all,set('pip',{at:9})),there),back),list=>list.map(l=>l.kind==='video'?{...l,at:0}:l));covered(last,name)
 }
 // The video itself is cut, the part under the area is deleted, and another part takes its place.
 const long=edit([zoom,{...pip,duration:4},structuredClone(area)],same),cut=edit(long,list=>Edits.split(list,new Set(['pip']),2.5,()=>'right').layers),part=edit(cut,list=>list.filter(l=>l.uid!=='pip'))
 covered(edit(part,set('right',{at:0})),'another part')
 // A template keeps the mark.
 const Template=require('../src/shared/template.js'),made=Template.fromProject({clips:[{id:files.red,start:0,end:9}],opt:{},layers:edit(all,set('pip',{at:5})).map(l=>l.kind==='video'?{...l,id:'11111111-1111-1111-1111-111111111111.mp4'}:l),assets:[{id:'11111111-1111-1111-1111-111111111111.mp4',name:'x',video:true}]})
 assert.equal(made.layers.find(l=>l.area).over,true)
 // Its pieces and copies are where it was, also those that meet no video.
 const short=edit(all,set('pip',{duration:.5})),halves=edit(short,list=>list.flatMap(l=>{if(l.uid!=='area')return [l];const [a,b]=cutAt(l,1);return [a,{...b,uid:'b'}]}))
 assert.equal(order(halves),'zoom pip area b');assert.equal(order(edit(short,list=>[...list,{...structuredClone(list[2]),uid:'copy'}])),'zoom pip area copy')
 // They can be joined again, and the mark of one of them is enough.
 const [left,right]=halves.slice(2);assert.ok(compatible(left,{...right,over:undefined})&&compatible({...left,over:undefined},right));assert.equal(join({...left,over:undefined},right).over,true);assert.ok(!('over' in join(...cutAt({...area,uid:'x'},1))))
 // A new one that covers no video at this time goes to the picture, also when an old one like it was left above.
 for(const x of [.7,.3])assert.equal(order(edit(short,list=>[...list,{...area,uid:'new',at:1,duration:1,x}])),'new zoom pip area')
 assert.equal(order(edit([area,zoom],()=>[structuredClone(zoom),structuredClone(area)])),'area zoom')
 // The effect is moved over it in time, shown, or chosen later.
 for(const calm of [{at:5},{hidden:true},{act:{type:'rgb',power:1}}])assert.equal(order(edit([{...zoom,...calm},structuredClone(area)],set('zoom',{at:0,hidden:false,act:zoom.act}))),'area zoom')
 // With a video between two effects it goes below the upper one, so that it still covers the video.
 const shake={...act('shake'),uid:'shake'},two=edit([shake,pip,zoom],list=>[...list,structuredClone(area)]);assert.equal(order(two),'shake pip area zoom');assert.deepEqual(Moves.strays(two).map(l=>l.uid),['area'])
 // The video is gone: now it belongs to the main one.
 assert.equal(order(edit(all,list=>list.filter(l=>l.uid!=='pip'))),'area zoom')
 // The mark is not a look, and can be nonsense in a file.
 assert.equal('over' in Edits.pasteLook([{...area,uid:'n'}],new Set(['n']),all.at(-1))[0],false);assert.equal(Edits.pasteLook([all.at(-1)],new Set(['area']),area)[0].over,true)
 for(const over of ['pip',{},7,[7,null],null,0])assert.equal(order(edit([zoom,area],()=>[structuredClone(zoom),{...area,over}])),'area zoom')
 // The button takes it below all effects. Raised by the user it goes past one only to lie on a photo or a video there.
 const down=edit(all,list=>Moves.lower(list,2,0,1.6));assert.equal(order(down),'area zoom pip');assert.ok(!('over' in down[0]))
 const raise=list=>Moves.raise(list,list.findIndex(l=>l.area)),text={uid:'text',kind:'text',at:0,duration:2};assert.equal(order(edit(down,raise)),'zoom pip area')
 for(const other of [[],[{...pip,at:5}],[{...pip,locked:true}],[text]])assert.equal(order(edit([structuredClone(area),zoom,...other],raise)),['area zoom',...other.map(l=>l.uid)].join(' '))
 assert.equal(order(edit([structuredClone(area),text,zoom,{...pip,at:5}],raise)),'text area zoom pip')
 // That leaves no mark: a video at another time is not in its way later.
 assert.equal(order(edit(edit([{...zoom,at:5},structuredClone(area),text,{...pip,at:9}],raise),set('zoom',{at:0}))),'area zoom text pip')
 // An old project has no marks. What lies above an effect there may cover something that is somewhere else now.
 assert.equal(order(edit(edit([zoom,{...pip,at:9},structuredClone(area)],set('zoom',{duration:1.9})),set('pip',{at:0}))),'zoom pip area')
 // It covered everything before it was given an area.
 const blur={...structuredClone(area),area:undefined},later=edit(edit(edit([zoom,pip,blur],set('pip',{at:9})),set('area',{area:shape})),set('pip',{at:0}));assert.equal(order(later),'zoom pip area')
 // A photo that follows an object goes below by itself, and what it was in the way of goes in the same step. The two keep their order.
 const photo={uid:'photo',kind:'image',at:0,duration:2,keys:[{t:0,x:.5,y:.5}]},follow=set('photo',{follow:true})
 assert.equal(order(edit(edit([zoom,photo],list=>[...list,structuredClone(area)]),follow)),'photo area zoom')
 assert.equal(order(edit([zoom,{...structuredClone(area),over:true},photo],follow)),'area photo zoom')
 // It stays when its cover cannot come along because of another video, or when that one follows too but is hidden or at
 // another time. Then the panel says so.
 for(const other of [{...pip,at:9},{...pip,at:9,follow:true,keys:photo.keys},{...pip,hidden:true,follow:true,keys:photo.keys}]){
  const kept=edit(edit([{...zoom,duration:4},photo,other],list=>[...list,structuredClone(area)]),follow);assert.equal(order(kept),'zoom photo pip area');assert.deepEqual(Moves.strays(kept).map(l=>l.uid),['photo','area'])
 }
 // One that goes below an effect at another time makes way for a cover that was looked at before it.
 assert.equal(order(edit([{...act('shake'),uid:'shake',at:1},{...zoom,at:3,duration:1},{...structuredClone(area),over:true,at:3,duration:1},{...photo,follow:true,over:true,at:1}],same)),'photo shake area zoom')
 // Nothing is in its own way, and two of them not in that of each other.
 assert.equal(order(edit([zoom,{...photo,over:true},structuredClone(area)],list=>Moves.joining(list,1,1.5,W/H))),'photo area zoom')
 const film=(uid,more)=>({...pip,uid,follow:true,keys:photo.keys,...more});assert.equal(order(edit([pip,film('one'),zoom],list=>[...list,{...structuredClone(list[1]),uid:'two'}])),'pip one two zoom')
 assert.equal(order(edit([zoom,film('one',{over:true}),film('two',{over:true}),structuredClone(area)],same)),'one two area zoom');assert.equal(order(edit([film('one'),zoom],list=>Moves.raise(list,0))),'one zoom')
 // Pieces with something between them that is seen at the same time, or that one of them may cover, are not joined.
 const [first,second]=cutAt({...structuredClone(area),duration:4},2).map((l,i)=>({...l,uid:'part'+i})),far={...pip,at:20};assert.ok(compatible(first,second))
 for(const [list,want] of [[[first,second],false],[[first,zoom,second],true],[[second,{...pip,at:1},first],true],[[first,far,second],false],[[first,far,{...second,over:true}],true],[[first,{...text,at:3},second],true],[[first,{...pip,kind:'audio'},second],false],[[first,{...text,at:3,hidden:true},second],false],[[first,{...pip,hidden:true},{...second,over:true}],true]])
  assert.equal(Moves.parted(list,list.find(l=>l.uid==='part0'),list.find(l=>l.uid==='part1')),want,order(list))
 // Without its area a layer covers the whole picture and has no place, also when it still has the path that it followed.
 const whole={...adjust({at:0,duration:2,follow:true,keys:[{t:0,x:.5,y:.5}],act:{type:'zoom',power:1}}),uid:'whole'};assert.equal(order(edit([zoom,whole],same)),'zoom whole');assert.deepEqual(Moves.strays([zoom,whole]),[])
})
let held

test('whatever is edited, no area goes below a photo or a video that it has lain on by itself, and others never stay above an effect',()=>{
 let seed=11;const random=()=>(seed=seed*16807%2147483647)/2147483647,pick=list=>list[random()*list.length|0],meet=(a,b)=>a.at<b.at+b.duration-1e-6&&b.at<a.at+a.duration-1e-6
 const still=l=>(l.kind==='video'||l.kind==='image')&&!l.sticker,steers=l=>!l.hidden&&['zoom','shake'].includes(l.act?.type),tall={shape:'rect',tall:1,feather:0},box=()=>adjust({at:random()*4|0,duration:1+(random()*3|0),x:.5,y:.5,scale:.2,area:tall})
 let moved=0,left=0,joined=0
 for(let run=0;run<2500;run++){
  let next=0,clipboard=[];const id=()=>'n'+next++
  // What a layer shows, whatever its uid is: pieces and copies show the same as the first one.
  const shows=new Map(),lain=new Map(),own=l=>{const uid=id();shows.set(uid,uid);lain.set(uid,new Set());return {...l,uid}},like=(x,uid)=>{shows.set(uid,shows.get(x.uid));lain.set(uid,new Set(lain.get(x.uid)));return uid}
  let list=[own({...act('zoom'),duration:4}),own({kind:'video',at:0,duration:2,offset:0,speed:1}),own({...act('shake'),at:1}),own({kind:'image',at:2,duration:2}),own({kind:'image',sticker:{id:'arrow'},at:0,duration:4}),own({kind:'image',at:1,duration:2,follow:true,keys:[{t:0,x:.5,y:.5}]}),own(box())].sort(()=>random()-.5)
  const covers=l=>l.area||l.was,note=()=>list.forEach((l,i)=>{if(l.area)list.forEach((x,n)=>{if(still(x)&&n<i&&meet(x,l))lain.get(l.uid).add(shows.get(x.uid))})})
  for(let step=0;step<16;step++){
   list=Moves.mark(structuredClone(list));note()
   const l=pick(list),i=list.indexOf(l),copies=(items,at)=>{const base=Math.min(...items.map(x=>x.at));return items.map(x=>({...structuredClone(x),uid:like(x,id()),at:at===undefined?x.at:at+x.at-base}))}
   const edits=[()=>{l.at=random()*5|0},()=>{l.at=random()*5|0},()=>{l.duration=1+(random()*4|0)},()=>{l.hidden=!l.hidden},()=>{if(l.act)l.act={type:pick(['zoom','rgb','shake']),power:1}},()=>{const j=Math.max(0,Math.min(list.length-1,i+pick([-1,1])));[list[i],list[j]]=[list[j],list[i]]},
    ()=>{if(l.duration>1){const [a,b]=cutAt(l,1);list.splice(i,1,a,{...b,uid:like(l,id())})}},()=>{if(list.length<12)list.push(...copies([l]))},()=>{if(list.length>4)list.splice(i,1)},()=>{if(list.length<12)list.push(own(box()))},
    ()=>{if(l.area){l.was=l.area;delete l.area}else if(l.was){l.area=l.was;delete l.was}},()=>{const some=list.filter(x=>covers(x)||still(x)&&random()<.6);clipboard=copies(some);if(random()<.5&&some.length<list.length)list=list.filter(x=>!some.includes(x))},()=>{if(clipboard.length&&list.length<12)list.push(...copies(clipboard,random()*4|0))},
    ()=>{for(const a of list)for(const b of list)if(compatible(a,b)&&!Moves.parted(list,a,b)){list[list.indexOf(a)]=join(a,b);list=list.filter(x=>x!==b);for(const uid of lain.get(b.uid))lain.get(a.uid).add(uid);joined++;return}}]
   pick(edits)()
   const before=Edits.tidy(list),after=Moves.settle(before),place=new Map(after.map((x,n)=>[x.uid,n]))
   assert.deepEqual(after.map(x=>x.uid).sort(),before.map(x=>x.uid).sort())
   before.forEach((a,n)=>{if(a.area)before.forEach((x,m)=>{if(m<n&&still(x)&&(meet(x,a)||lain.get(a.uid).has(shows.get(x.uid))))assert.ok(place.get(x.uid)<place.get(a.uid),run+': '+a.uid+' slipped below '+x.uid)})})
   // For each effect below an area there is a reason why the area is not below that one.
   after.forEach((a,n)=>{
    if(!a.area||a.hidden)return
    const all=after.map((x,m)=>m<n&&steers(x)&&meet(x,a)?m:-1).filter(m=>m>=0);if(all.length)left++
    for(const to of all)assert.ok(after.some((x,m)=>m>to&&still(x)&&(m<n&&meet(x,a)||lain.get(a.uid).size||a.over)),run+': '+a.uid+' stays above without a reason')
    assert.equal(Moves.strays(after).includes(a),all.length>0)
   })
   if(after!==before)moved++
   list=after
  }
 }
 assert.ok(moved>1000&&left>1000&&joined>200,moved+' '+left+' '+joined)
})

// Places of layers as they are seen, and of an area on the photo or video below it: how far from the middle, how large and how turned.
const shown=(list,uid,time)=>{const i=list.findIndex(l=>l.uid===uid);return Moves.seen(Motion.pose(list[i],time-list[i].at),Moves.cameras(list,i,time,W/H),W/H)}
const resting=(list,area,on,time)=>{const c=shown(list,area,time),p=shown(list,on,time),a=-p.rotation*Math.PI/180,x=(c.x-p.x)*W/H,y=c.y-p.y;return [(x*Math.cos(a)-y*Math.sin(a))/p.scale,(x*Math.sin(a)+y*Math.cos(a))/p.scale,c.scale/p.scale,c.rotation-p.rotation]}
const alike=(a,b,name)=>a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-6,name+': '+a+' is not '+b))
const settled=list=>Moves.mark(Moves.settle(Edits.tidy(list)))

test('an area stays on the photo or video that goes below an effect with it, when that follows something and by the button',async()=>{
 const tall={shape:'rect',tall:1,feather:0},photo={uid:'photo',kind:'image',at:0,duration:6,x:.75,y:.35,scale:.3,rotation:20,keys:[{t:0,x:.75,y:.35,scale:.3,rotation:20,opacity:1}]},area={...adjust({at:0,duration:6,x:.72,y:.31,scale:.1,rotation:5,area:tall}),uid:'area'}
 const zoom={...act('zoom',{},{duration:6}),uid:'zoom'},order=list=>list.map(l=>l.uid).join(' '),times=[.1,1,2.9,3,4.4,5.9]
 const moving=[{t:0,x:.6,y:.3,scale:.1,rotation:0,opacity:1},{t:3,x:.8,y:.5,scale:.2,rotation:30,opacity:.5,ease:'inout'},{t:6,x:.7,y:.2,scale:.15,rotation:-10,opacity:1}]
 for(const effects of [[zoom],[{...act('shake',{},{duration:6}),uid:'shake'}],[{...act('swing',{},{duration:6}),uid:'swing'},zoom]])for(const more of [{},{keys:moving},{at:1,duration:1},{at:4,duration:2}])for(const time of [.5,3,5]){
  const rows=Moves.mark([...effects,photo,{...area,...more}]),name=[order(effects),JSON.stringify(more).slice(0,20),time].join(' ')
  // It begins to follow, or it follows already, is above because of another video, and is put below after that is gone.
  for(const next of [Moves.joining(rows,effects.length,time,W/H),Moves.lower(Moves.mark(rows.map(l=>l===photo?{...l,follow:true}:l)),effects.length,time,W/H)]){
   const after=settled(next);assert.equal(order(after),'photo area '+order(effects),name)
   for(const key of ['x','y','scale','rotation'])assert.ok(Math.abs(shown(rows,'photo',time)[key]-shown(after,'photo',time)[key])<1e-6,name+' '+key)
   for(const t of times)if(t>=(more.at||0)&&t<(more.at||0)+(more.duration||6))alike(resting(after,'area','photo',t),resting(rows,'area','photo',t),name+' at '+t)
  }
 }
 // An area lies on it at a time without the effect, or is hidden. It cannot get the same change, so the photo gets none and both move together.
 const short={...zoom,duration:2}
 for(const more of [{at:4,duration:1},{hidden:true}]){
  const rows=Moves.mark([short,photo,{...area,...more}]),next=Moves.joining(rows,1,1,W/H),after=settled(settled(next).map(l=>({...l,hidden:false})))
  assert.equal(order(next),'photo zoom area');assert.ok(next.every(l=>['x','scale'].every(k=>l[k]===rows.find(x=>x.uid===l.uid)[k])));for(const t of [.5,1.5,4.5])if(t>=(more.at||0)&&t<(more.at||0)+(more.duration||6))alike(resting(after,'area','photo',t),resting(rows,'area','photo',t),JSON.stringify(more))
 }
 // Another photo that was below the effect all along makes no difference, nor does an area that another video holds above it, as the panel says.
 for(const [rows,go,want] of [[[{...photo,uid:'low',x:.2},zoom,photo,area],'joining','low photo area zoom'],[[{...photo,uid:'low',x:.2},zoom,{...photo,follow:true},{...photo,uid:'other',kind:'video'},area],'lower','low photo zoom other area']]){
  const list=Moves.mark(structuredClone(rows)),after=settled(Moves[go](list,2,3,W/H));assert.equal(order(after),want)
  for(const uid of ['photo','area'])for(const key of ['x','y','scale'])assert.ok(Math.abs(shown(list,uid,3)[key]-shown(after,uid,3)[key])<1e-6,go+' '+uid+' '+key)
 }
 // An area at another time goes below too, but the effect of now never moves it.
 {
  const rows=Moves.mark([{...zoom,uid:'late',at:3,duration:3},{...zoom,uid:'early',duration:2},{...photo,duration:4},{...area,at:4,duration:1,over:true}]),after=settled(Moves.joining(rows,2,1,W/H))
  assert.equal(order(after),'photo area late early');assert.equal(after[1].x,.72);assert.notEqual(after[0].x,.75)
 }
 // An area below the photo hides nothing of it, so the photo stays where it is seen although the area gets no change.
 for(const more of [{at:3.5,duration:2.5},{hidden:true},{at:3.5,duration:2.5,hidden:true}])for(const go of ['joining','lower']){
  const rows=[{...zoom,duration:3},{...area,...more},go==='lower'?{...photo,follow:true}:photo],after=Moves[go](rows,2,2.5,W/H),name=go+' '+JSON.stringify(more)
  assert.equal(order(after),'photo zoom area',name);assert.equal(after[2].x,area.x)
  for(const key of ['x','y','scale','rotation'])assert.ok(Math.abs(shown(rows,'photo',2.5)[key]-shown(after,'photo',2.5)[key])<1e-6,name+' '+key)
 }
 // With the playhead somewhere else nothing changes, and one that follows the same object keeps to its path.
 assert.ok(Moves.lower(Moves.mark([{...zoom,duration:9},{...photo,follow:true}]),1,7,W/H).every(l=>!l.keys.length||l.keys[0].x===.75))
 const path=[{t:0,x:.72,y:.31,scale:.1,rotation:5},{t:6,x:.52,y:.41,scale:.1,rotation:5}],both=settled(Moves.joining(Moves.mark([zoom,photo,{...area,follow:true,keys:path}]),1,3,W/H)).find(l=>l.uid==='area')
 assert.ok(Math.abs(both.keys[1].x-both.keys[0].x+.2)<1e-9&&Math.abs(both.keys[1].y-both.keys[0].y-.1)<1e-9)
 // Those that would stay behind, for the note about them.
 const loose=more=>Moves.loose([{...area,uid:'below'},photo,{...area,...more}],1).length
 assert.deepEqual([{},{follow:true},{hidden:true},{at:6},{area:undefined}].map(loose),[1,0,0,0,0]);assert.equal(Moves.loose([{...photo,sticker:{id:'arrow'}},area],0).length,0)
 // The white spot of the photo never shows in the film.
 const rows=Moves.mark([{...act('zoom'),uid:'zoom'},{...photo,id:files.green,duration:2,keys:[]},{...area,duration:2,x:.75,y:.35,scale:.16,rotation:20,brightness:-1}]),spot=async list=>{const out=await render(list,{source:'color=black'});let most=0;for(const t of [.05,.5,1,1.5,1.95]){const f=await out(t);let n=0;for(let i=0;i<W*H;i++)if(f.data[i*3]>150&&f.data[i*3+2]>150)n++;most=Math.max(most,n)}return most}
 const next=Moves.joining(rows,1,1,W/H).map(l=>l.uid==='photo'?{...l,keys:[{t:0,...Motion.pose(l,0)}]}:l)
 assert.ok(await spot(settled(rows.map(l=>l.uid==='photo'?next.find(x=>x.uid==='photo'):l)))>50,'the test shows the fault');assert.equal(await spot(settled(next)),0)
})

test('whatever lies above a photo or a video when it goes below an effect, no area comes off it without a word',()=>{
 let seed=5;const random=()=>(seed=seed*16807%2147483647)/2147483647,pick=list=>list[random()*list.length|0],meet=(a,b)=>a.at<b.at+b.duration-1e-6&&b.at<a.at+a.duration-1e-6
 const still=l=>(l.kind==='video'||l.kind==='image')&&!l.sticker,steers=l=>!l.hidden&&['zoom','shake','swing'].includes(l.act?.type),tall={shape:'rect',tall:1,feather:0}
 // The effects that move a layer at a time, whatever that time is of the layer itself.
 const above=(list,l,time)=>list.filter((x,n)=>n>list.indexOf(l)&&steers(x)&&time>=x.at&&time<x.at+x.duration).map(x=>x.uid).join(' ')
 const shared=(a,b)=>{const from=Math.max(a.at,b.at),to=Math.min(a.at+a.duration,b.at+b.duration);return [.02,.3,.5,.8,.98].map(u=>from+(to-from)*u)}
 let kept=0,plain=0,strays=0,sunk=0
 for(let run=0;run<10000;run++){
  const time=()=>({at:random()*4|0,duration:1+(random()*4|0)}),place=()=>({x:.2+random()*.6,y:.2+random()*.6,scale:.05+random()*.3,rotation:random()*60-30}),path=()=>random()<.3?[0,1,3].map(t=>({t,...place(),opacity:1})):[]
  const list=Moves.mark(settled(Array.from({length:3+random()*6|0},(_,n)=>{const uid='n'+n,k=random();return k<.35?{...act(pick(['zoom','shake','swing','rgb'])),uid,...time(),hidden:random()<.1}:k<.65?{uid,kind:pick(['image','video']),...time(),...place(),keys:path(),hidden:random()<.1,...random()<.3&&{follow:true,keys:[{t:0,...place(),opacity:1}]}}:{...adjust({area:tall,...time(),...place(),keys:path(),hidden:random()<.15,...random()<.2&&{over:true}}),uid}})))
  const stray=Moves.strays(list),free=list.filter(l=>still(l)&&!l.follow&&!l.keys.length),l=random()<.5&&stray.length?pick(stray):free.length&&pick(free);if(!l)continue
  const now=l.at+random()*l.duration*.99,i=list.indexOf(l),rows=stray.includes(l)?Moves.lower(list,i,now,W/H):Moves.joining(list,i,now,W/H).map(x=>x.uid===l.uid?{...x,keys:[{t:0,...Motion.pose(x,0)}]}:x),after=settled(rows)
  const find=(all,x)=>all.find(y=>y.uid===x.uid),jumped=x=>{const [a,b]=[shown(list,x.uid,now),shown(after,x.uid,now)];return ['x','y','scale'].some(k=>Math.abs(a[k]-b[k])>1e-6)}
  const off=jumped(l);if(off)plain++;else if(above(list,l,now)!==above(after,find(after,l),now))sunk++
  // Whatever is seen now is seen where it was, unless nothing was changed at all.
  if(!off)for(const x of list)if(!x.hidden&&!x.act&&now>=x.at&&now<x.at+x.duration)assert.ok(!jumped(x),run+': '+x.uid+' jumps')
  if(off)for(const x of rows){const y=find(list,x);assert.ok(x.x===y.x&&x.y===y.y&&x.scale===y.scale,run+': '+x.uid+' was changed')}
  // Each area that was moved by the same effects as the photo or video below it still is where it was on that, but for one
  // that the user puts below it with the button.
  const show=all=>settled(all.map(x=>({...x,...!x.act&&{hidden:false}}))),[one,two]=[show(list),show(after)]
  for(const c of one)if(c.area&&c.uid!==l.uid)for(const p of one){
   if(!still(p)||p.hidden||one.indexOf(p)>one.indexOf(c)||!meet(p,c))continue
   const at=shared(p,c);if(at.some(t=>above(one,p,t)!==above(one,c,t)))continue
   if([after,two].some(all=>Moves.strays(all).some(x=>x.uid===c.uid))){strays++;continue}
   for(const t of at)alike(resting(two,c.uid,p.uid,t),resting(one,c.uid,p.uid,t),run+': '+c.uid+' on '+p.uid+' at '+t);kept++
  }
 }
 assert.ok(kept>2000&&plain>50&&sunk>500&&strays>100,[kept,plain,sunk,strays].join(' '))
})

test('the nearest point behind walls is allowed, and no other allowed one is nearer',()=>{
 let seed=3;const random=()=>(seed=seed*16807%2147483647)/2147483647
 for(let k=0;k<3000;k++){
  const walls=Array.from({length:1+random()*9|0},()=>{const a=random()*2*Math.PI;return [Math.cos(a),Math.sin(a),random()<.3?0:random()*.6]}),wish=[random()*2-1,random()*2-1],far=([x,y])=>Math.hypot(x-wish[0],y-wish[1]),fits=([x,y])=>walls.every(([p,q,r])=>p*x+q*y<=r+1e-6)
  const got=Moves.nearest(walls,wish);assert.ok(fits(got)&&far(got)<=far([0,0])+1e-9)
  for(let n=0;n<60;n++){const r=random()*.3,a=random()*2*Math.PI,x=[got[0]+r*Math.cos(a),got[1]+r*Math.sin(a)];if(fits(x)&&walls.every(([p,q,room])=>p*x[0]+q*x[1]<=room))assert.ok(far(x)>=far(got)-1e-6,k+' nearer')}
 }
 // Two members at opposite edges under a swing: dragging further never brings the group back.
 const t=.09,walls=[[1,0,.01],[-1,0,.01],[Math.cos(t),Math.sin(t),.01],[-Math.cos(t),-Math.sin(t),.01]];let before=0
 for(let y=0;y>-1.2;y-=.02){const [,reached]=Moves.nearest(walls,[0,y]);assert.ok(reached<=before+1e-9,y+' '+reached);before=reached}
 assert.ok(before<-.2)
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
  const {follow,...text}=l,joined=(rows,i)=>Moves.joining(rows,i,time,aspect);assert.deepEqual(joined([zoom,swing,text,above],2),next)
  const photo={uid:'p',kind:'image',at:0,duration:2};assert.deepEqual(joined([text,zoom],0),[l,zoom]);assert.deepEqual(joined([zoom,photo,text],2),[zoom,photo,l])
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

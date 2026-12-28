'use strict'
// Speed curves of video and sound layers (l.ramp): the mapping through every edit, and exports whose frames carry their
// number and whose sound changes its tone every second.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto')
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-layer-ramp-'))
const Ramp=require('../src/shared/ramp.js'),Sound=require('../src/shared/sound.js'),Edits=require('../src/shared/edits.js'),Template=require('../src/shared/template.js')
const {slice,cutAt,compatible,join}=require('../src/shared/timeline.js'),{retime,pose}=require('../src/shared/inspector.js')
const Compound=require('../src/shared/compound.js')
test.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))

const close=(a,b,tol,label='')=>assert.ok(Math.abs(a-b)<=tol,label+' '+a+' ≠ '+b)
const curves=Object.fromEntries(Object.entries(Ramp.presets).map(([k,v])=>[k,v.points]))
let count=0
const newId=()=>'new'+ ++count
// A layer that shows `span` seconds of its source along a curve.
const curved=(points,span,more={})=>{
 const l={uid:'a',kind:'video',id:'x',at:0,duration:span,offset:0,speed:1,reverse:false,volume:1,keys:[],x:.5,y:.5,scale:1,...more}
 retime(l,1,1e6,points)
 return l
}
// Source seconds after the offset at each local time, integrated from the eased speed itself and not from the table.
function integral(points,span){
 const n=20000,sum=[0]
 for(let i=0;i<n;i++)sum.push(sum[i]+span/n/Ramp.speedAt(points,(i+.5)/n))
 return t=>{let a=0,b=n;while(b-a>1){const m=(a+b)>>1;if(sum[m]<=t)a=m;else b=m}return (a+(t-sum[a])/(sum[b]-sum[a]))*span/n}
}
const moments=(l,n=60)=>Array.from({length:n+1},(_,i)=>l.duration*i/n)

test('a layer follows the curve over the source it uses, forwards and in reverse, and back',()=>{
 for(const [name,points] of Object.entries(curves))for(const span of [.2,7]){
  const l=curved(points,span,{offset:3}),want=integral(points,span),back={...l,reverse:true}
  close(l.duration*l.speed,span,1e-9,'the average speed')
  for(const t of moments(l)){
   close(Ramp.sourceTime(l,t),3+want(t),.002*span,name+' at '+t)
   close(Ramp.sourceTime(back,l.duration-t),Ramp.sourceTime(l,t),1e-9,name+' reversed')
   for(const x of [l,back])close(Ramp.localTime(x,Ramp.sourceTime(x,t)),t,1e-7,name+' inverse')
   close(Ramp.paceAt(back,l.duration-t),Ramp.paceAt(l,t),.05,name+' pace')
  }
 }
 // Without a curve nothing changes, whatever the field holds.
 for(const ramp of [undefined,null,'x',[],[{p:0,v:1}],[{p:0,v:'2'},{p:1,v:1}]]){
  const l={offset:2,speed:2,duration:3,ramp}
  assert.deepEqual([Ramp.sourceTime(l,1),Ramp.sourceTime({...l,reverse:true},1),Ramp.localTime(l,4),Ramp.paceAt(l,1)],[4,6,1,2])
  assert.deepEqual(Ramp.part(l,1,2),{offset:4})
 }
})

test('split, trimmed and lengthened layers keep the moment and the speed of everything they still show',()=>{
 for(const [name,points] of Object.entries(curves))for(const reverse of [false,true]){
  const l=curved(points,8,{offset:4,reverse,keys:[{t:0,x:0},{t:2,x:1}]}),D=l.duration
  const same=(part,from,label)=>{
   close(part.at,l.at+from,1e-9,label)
   for(const t of moments(part)){
    close(Ramp.sourceTime(part,t),Ramp.sourceTime(l,from+t),.03,name+(reverse?' reversed ':' ')+label+' at '+t)
    close(Ramp.paceAt(part,t)/Ramp.paceAt(l,from+t),1,.13,name+' speed '+label+' at '+t)
   }
   for(const t of [0,part.duration])close(Ramp.sourceTime(part,t),Ramp.sourceTime(l,from+t),1e-6,label+' end')
  }
  const [a,b]=cutAt(l,D*.4)
  same(a,0,'first');same(b,D*.4,'second')
  same(slice(l,D*.3,D,true),D*.3,'trimmed start');same(slice(l,0,D*.6,true),0,'trimmed end')
  same(slice(l,-.5,D,true),-.5,'longer start');same(slice(l,0,D+.5,true),0,'longer end')
  same(Edits.resize(l,D+.5),0,'resized')
  assert.deepEqual(Edits.resize(l,D+.5).keys,l.keys)
  assert.notEqual(a.ramp,b.ramp)
  // Both pieces can be joined again.
  assert.ok(compatible(a,b),name+' can be joined')
  const whole=join(a,b)
  assert.equal(whole.duration,D);same(whole,0,'joined')
  assert.ok(!compatible(a,{...b,ramp:b.ramp.map(x=>({...x,v:x.v*1.2}))}),'another speed at the seam')
  assert.ok(!compatible(a,(({ramp,...x})=>x)(b)),'one without a curve')
 }
})

test('changing the curve keeps the source and the keys on their moments, and a constant speed removes it',()=>{
 for(const reverse of [false,true]){
  const l={at:1,offset:2,duration:6,speed:1,reverse,keys:[{t:0,x:0},{t:1.5,x:.3},{t:6,x:1}],volKeys:[{t:4,v:.5}]},old=structuredClone(l)
  retime(l,1,1e6,curves.hero)
  close(l.duration*l.speed,6,1e-9);assert.equal(l.offset,2)
  l.keys.forEach((k,i)=>close(Ramp.sourceTime(l,k.t),Ramp.sourceTime(old,old.keys[i].t),1e-6,'key '+i))
  assert.deepEqual(l.volKeys,old.volKeys)
  // Slower than there is room for: the start stays, less of the source is used and the points stay as drawn.
  const start=Ramp.sourceTime(l,0),room=l.duration*.7
  const slow=curves.hero.map(x=>({...x,v:x.v/1.6}));retime(l,1,1+room,slow)
  close(l.duration,room,1e-9);close(Ramp.sourceTime(l,0),start,1e-6,'start');assert.deepEqual(l.ramp,slow)
  close(l.speed,Ramp.average(slow),1e-9);assert.ok(l.offset>=2&&l.offset+l.duration*l.speed<=8+1e-6)
  assert.ok(l.keys.every(k=>k.t<=l.duration+1e-9));close(l.keys.at(-1).t,l.duration,1e-6)
  const span=l.duration*l.speed
  retime(l,2,1e6)
  assert.equal(l.ramp,undefined);assert.equal(l.speed,2);close(l.duration,span/2,1e-9)
 }
 // A path along something in the main video goes on in its own time.
 const f={at:0,offset:0,duration:4,speed:1,follow:true,keys:[{t:0,x:0},{t:1,x:1}]}
 retime(f,1,1e6,curves.montage)
 assert.deepEqual(f.keys.map(k=>k.t),[0,1])
})

test('volume points, beats and other edits know the curve',()=>{
 const points=curves.bullet
 for(const reverse of [false,true]){
  const l=curved(points,8,{kind:'audio',offset:1,reverse,volKeys:[{t:2,v:.2},{t:8,v:1.4}],beats:[1,3,5,9]})
  const level=s=>.2+1.2*Math.max(0,Math.min(1,(s-2)/6)),at=t=>Ramp.sourceTime(l,t)
  for(const t of moments(l))close(Sound.envelope(l,t),level(at(t)),1e-6,'level at '+t)
  const [a,b]=cutAt(l,l.duration*.45)
  for(const t of moments(b))close(Sound.envelope(b,t),Sound.envelope(l,l.duration*.45+t),.008,'second half')
  for(const t of moments(a))close(Sound.envelope(a,t),Sound.envelope(l,t),.008,'first half')
  // What an export draws with straight lines.
  const line=Sound.drawn(l)
  for(const t of moments(l,200)){
   const i=line.findIndex(p=>p.t>=t-1e-9),q=line[i],p=line[i-1]||q
   close(p===q?q.v:p.v+(q.v-p.v)*(t-p.t)/(q.t-p.t),level(at(t)),.02,'drawn at '+t)
  }
  assert.deepEqual(Edits.beatTimes(l).map(t=>Math.round(at(t)*1e6)/1e6).sort((x,y)=>x-y),[1,3,5,9])
  Sound.putPoint(l,1,.7);close(Sound.envelope(l,1),.7,.01);close(l.volKeys.find(k=>k.v===.7).t,at(1),.001)
 }
 const l=curved(points,8,{offset:1,keys:[{t:0,x:0},{t:5,x:1}]})
 // The new source is too short: what still shows keeps its time and speed.
 for(const x of [l,{...l,reverse:true}]){
  const short=Edits.replaceSource(x,{id:'n',video:true,len:5}),start=Ramp.sourceTime(short,0)-Ramp.sourceTime(x,0)
  assert.equal(short.offset,0);close(short.duration*short.speed,5,1e-6)
  for(const t of moments(short))close(Ramp.sourceTime(short,t)-start,Ramp.sourceTime(x,t),.03,'replaced at '+t)
 }
 assert.equal(Edits.replaceSource(l,{id:'p',image:true}).ramp,undefined)
 assert.deepEqual(Edits.replaceSource(l,{id:'n',video:true,len:50}).ramp,l.ramp)
 const frozen=Edits.freeze([l],'a',l.duration/2,'still',1e6,newId).layers
 assert.deepEqual(frozen.map(x=>!!x.ramp),[true,false,true])
 // The look of a layer does not carry its curve, and the other way round.
 const plain={...l,uid:'b',speed:1};delete plain.ramp
 assert.equal(Edits.pasteLook([plain],new Set(['b']),l)[0].ramp,undefined)
 assert.deepEqual(Edits.pasteLook([l],new Set(['a']),plain)[0].ramp,l.ramp)
 // From one beat to the next, no further than the source goes.
 const laid=Edits.beatLayout([l],new Set(['a']),[0,500],[{id:'x',len:10}],1e6).layers[0]
 close(Ramp.sourceTime(laid,laid.duration),10,1e-6,'the end of the source')
 // Templates check it like all else.
 const saved=id=>({v:1,slots:[{length:5}],opt:{},assets:[{id,video:true,len:20}],layers:[{...l,id},{...l,id,ramp:'x'},{...l,kind:'text',text:'a'}]})
 const kept=Template.clean(saved(randomUUID()+'.mp4')).layers
 assert.deepEqual(kept.map(x=>x.ramp),[l.ramp,undefined,undefined])
})

const {media,ff,task}=require('../src/server/engine.cjs')
const RATE=48000,LONG=6,FPS=30
// Each frame shows its number as eight bars, black or white, and the sound is 400 Hz in the first second, 600 in the next...
const hertz=s=>400+200*Math.floor(s)
let numbered,blank
const sources=async()=>{
 if(numbered)return
 blank=randomUUID()+'.mp4';numbered=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','color=black:s=320x180:r=30','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','12','-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-c:a','aac',media(blank)])
 await ff(['-f','lavfi','-i',"color=black:s=320x180:r=30,format=gray,geq=lum='255*mod(floor(N/pow(2,floor(X/40))),2)'",'-f','lavfi','-i',"aevalsrc='0.4*sin(2*PI*t*(400+200*floor(t)))':s=48000",'-t',String(LONG),'-c:v','libx264','-crf','12','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k',media(numbered)])
}
const render=async(layers,seconds)=>path.join(home,'Renders',(await task({mode:'merge',clips:[{id:blank,start:0,end:seconds,volume:1}],opt:{ratio:'16:9',resolution:480,fps:FPS,multitrack:true,layers}},{gpu:false}))[0])
async function numbers(file){
 await ff(['-i',file,'-an','-vf','scale=8:1:flags=area,format=gray','-f','rawvideo','bars.raw'],home)
 const data=fs.readFileSync(path.join(home,'bars.raw'))
 return Array.from({length:data.length/8},(_,n)=>[...data.subarray(8*n,8*n+8)].reduce((sum,v,i)=>sum+(v>110?2**i:0),0))
}
async function samples(file){
 await ff(['-i',file,'-map','0:a:0','-ac','1','-ar',String(RATE),'-f','f32le','heard.raw'],home)
 const data=fs.readFileSync(path.join(home,'heard.raw'))
 return new Float32Array(data.buffer,data.byteOffset,data.length/4)
}
function tone(x,at,hz,wide=.03){
 let cos=0,sin=0
 const a=Math.round((at-wide/2)*RATE),n=Math.round(wide*RATE)
 for(let i=0;i<n;i++){const w=.5-.5*Math.cos(2*Math.PI*i/n),v=(x[a+i]||0)*w;cos+=v*Math.cos(2*Math.PI*hz*i/RATE);sin+=v*Math.sin(2*Math.PI*hz*i/RATE)}
 return 4*Math.hypot(cos,sin)/n
}
// The picture of every output frame is the one the preview shows in the middle of it, within one frame of the source.
function pictures(seen,l,where,label){
 let exact=0,all=0
 for(let n=Math.ceil(l.at*FPS-1e-6);n<(l.at+l.duration)*FPS-1;n++){
  const place=where((n+.5)/FPS-l.at)*30,want=Math.min(LONG*30-1,Math.max(0,Math.floor(place)))
  close(seen[n],want,1,label+' frame '+n)
  // Close to where a frame begins either one is right.
  if(Math.abs(place-Math.round(place))<.1)continue
  all++
  if(seen[n]===want)exact++
 }
 assert.ok(exact>all*.95,label+': '+exact+' of '+all+' frames are exactly the ones')
}
// Halfway between two changes the tone is the right one, and each change is where the curve has it.
function tones(x,l,source,label,gain=()=>1){
 const D=l.duration,which=t=>[0,1,2,3,4,5].map(s=>tone(x,l.at+t,hertz(s+.5))).reduce((best,v,i,list)=>v>list[best]?i:best,0)
 let changes=0
 for(let t=.05;t<D-.05;t+=.02){
  const a=Math.floor(source(t-.035)),b=Math.floor(source(t+.035))
  if(a!==b){changes++;continue}
  assert.equal(which(t),a,label+' tone at '+t.toFixed(2))
  close(tone(x,l.at+t,hertz(a))/gain(t),.4,.12,label+' level at '+t.toFixed(2))
 }
 assert.ok(changes>2,label)
}

test('exported pictures and sound follow the curve, also in reverse and with a trimmed source',{timeout:600000},async()=>{
 await sources()
 for(const [name,more,span] of [['bullet',{},6],['montage',{reverse:true},6],['jump',{offset:1.31,reverse:true},3.27],['fastIn',{offset:1.31},3.27]]){
  const l=curved(curves[name],span,{id:numbered,at:.5,...more}),out=await render([l],Math.min(12,Math.ceil(l.duration+1)))
  pictures(await numbers(out),l,t=>Ramp.sourceTime(l,t),name)
  const x=await samples(out)
  tones(x,l,t=>Ramp.sourceTime(l,t),name)
  assert.ok(tone(x,.3,hertz(more.reverse?5:0))<.01,'silent before the layer')
 }
})

test('a layer longer than the rest of the video, and the pieces of a cut one, are exported on the same curve',{timeout:600000},async()=>{
 await sources()
 for(const reverse of [false,true]){
  const l=curved(curves.hero,6,{id:numbered,at:.4,reverse}),source=t=>Ramp.sourceTime(l,t)
  let out=await render([l],3)
  const shown={...l,duration:2.6}
  pictures(await numbers(out),shown,source,'beyond the end');tones(await samples(out),shown,source,'beyond the end')
  const [a,b]=cutAt(l,Math.round(l.duration*.55*FPS)/FPS)
  out=await render([a,b],Math.ceil(l.at+l.duration))
  // The curve of a piece may be off by a percent, which is a frame here and there.
  const seen=await numbers(out)
  for(let n=Math.ceil(l.at*FPS);n<(l.at+l.duration)*FPS-1;n++)close(seen[n],source((n+.5)/FPS-l.at)*30-.5,1.8,'pieces, frame '+n)
 }
})

test('volume points, fades, loudness and pitch of the sound follow the curve',{timeout:600000},async()=>{
 await sources()
 for(const reverse of [false,true]){
  const l=curved(curves.hero,6,{kind:'audio',id:numbered,at:.5,reverse,volKeys:[{t:1,v:.3},{t:4,v:1.2}],fadeIn:.5,fadeOut:.8}),source=t=>Ramp.sourceTime(l,t)
  const x=await samples(await render([l],Math.ceil(l.duration+1)))
  for(let t=.1;t<l.duration-.1;t+=.05){
   const [a,b]=[t-.035,t+.035].map(u=>Math.floor(source(u)))
   if(a===b)close(tone(x,l.at+t,hertz(a))/.4,Sound.gain(l,t),.12,(reverse?'reversed ':'')+'volume at '+t.toFixed(2))
  }
  // -16 LUFS for the used part, and the pitch going with the speed.
  const loud={...l,level:true,volKeys:undefined,fadeIn:0,fadeOut:0,keepPitch:false},y=await samples(await render([loud],Math.ceil(l.duration+1)))
  let checked=0
  for(let t=.1;t<l.duration-.1;t+=.05){
   const [a,b]=[t-.05,t+.05].map(u=>Math.floor(source(u))),paces=[t-.02,t,t+.02].map(u=>Ramp.paceAt(l,u))
   if(a!==b||Math.max(...paces)/Math.min(...paces)>1.02)continue
   checked++
   const heard=tone(y,l.at+t,hertz(a)*paces[1])
   assert.ok(heard>.12&&heard<.35,'loudness at '+t+': '+heard)
   if(Math.abs(paces[1]-1)>.2)assert.ok(tone(y,l.at+t,hertz(a))<heard/3,'pitch at '+t)
  }
  assert.ok(checked>10)
 }
})

test('a curve inside a compound, and one on the compound itself',{timeout:600000},async()=>{
 await sources()
 const l=curved(curves.bullet,6,{id:numbered,at:0,reverse:true}),inner=Compound.plan([l],undefined,new Set(['a']))
 assert.equal(inner.error,undefined)
 const made=await task({mode:'compound',layers:inner.layers,opt:{ratio:'16:9',resolution:480,fps:FPS},duration:inner.length},{gpu:false})
 const clip=Compound.close([l],inner,made.id,1e6,()=>'clip').layers[0]
 let out=await render([{...clip,at:.2}],Math.ceil(inner.length+1))
 const placed={...l,at:.2}
 pictures(await numbers(out),placed,t=>Ramp.sourceTime(l,t),'baked');tones(await samples(out),placed,t=>Ramp.sourceTime(l,t),'baked')
 retime(clip,1,1e6,curves.fastOut);clip.at=.2
 out=await render([clip],Math.ceil(clip.duration+1))
 const seen=await numbers(out),through=t=>Ramp.sourceTime(l,Ramp.sourceTime(clip,t))
 for(let n=6;n<(clip.at+clip.duration)*FPS-1;n++){
  const t=(n+.5)/FPS-clip.at,low=through(Math.min(clip.duration,t+.05))*30-1.6,high=through(Math.max(0,t-.05))*30+1
  assert.ok(seen[n]>=low&&seen[n]<=high,'both curves, frame '+n+': '+[low,seen[n],high])
 }
})

test('a layer without a curve is made with the filters it always had',()=>{
 const visual=require('../src/server/layers/visual.cjs'),w=640,h=360
 const src=more=>visual.picture({l:{kind:'video',scale:.5,...more},i:0,index:1,image:false,alpha:false,speed:2,w,h,d:1,fps:30,graph:[]})
 const rest=",scale=w='max(2,round((0.5)*640/2)*2)':h=-2:eval=frame,setsar=1"
 assert.equal(src({}),'[1:v]setpts=PTS/2,fps=30:start_time=0'+rest)
 assert.equal(src({reverse:true}),'[1:v]reverse,setpts=(PTS-STARTPTS)/2,fps=30'+rest)
})

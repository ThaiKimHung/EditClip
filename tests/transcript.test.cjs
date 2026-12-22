'use strict'
// Transcript editing: the planner, the panel's cut rules and real renders of removed words.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto')
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-transcript-'))
const {media,ff,task,probe}=require('../src/server/engine.cjs')
const Auto=require('../src/shared/auto.js'),Old=require('./baseline/auto.js'),Track=require('../src/shared/track.js')
const Script=require('../src/web/transcript.js')
test.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))
const close=(a,b,limit,label)=>assert.ok(Math.abs(a-b)<=limit,(label||'')+' '+a+' ≠ '+b)

// A repeatable generator, so a failure can be run again.
function random(seed){return ()=>{seed=(seed*1103515245+12345)%2147483648;return seed/2147483648}}
function randomClip(r){
 const start=r()<.3?0:+(r()*20).toFixed(3),length=r()<.2?+(.1+r()*.4).toFixed(3):+(1+r()*90).toFixed(3),end=start+length
 const spans=n=>Array.from({length:n},()=>{const s=start-1+r()*(length+2);return [s,s+r()*4]})
 const vocabulary=['một','hai','ừm','ờ','à','ừ','ba','bốn','um']
 const lines=[]
 let t=start+r()
 while(t<end&&lines.length<30){
  const words=Array.from({length:1+Math.floor(r()*6)},()=>vocabulary[Math.floor(r()*vocabulary.length)]),e=t+words.length*(.1+r()*.5)
  const times=words.map((w,i)=>+(t+(e-t)*i/words.length).toFixed(3))
  lines.push({s:t,e,t:words.join(' '),...(r()<.8?{times}:{})})
  t=e+(r()<.5?0:r()*2)
 }
 return {id:'a',start,end,lines,quiet:spans(Math.floor(r()*8)),
  ...(r()<.5?{speed:+(.25+r()*3.75).toFixed(2)}:{}),
  ...(r()<.3?{story:{peak:{s:start+r()*length,e:end}}}:{})}
}
const options=r=>({silence:r()<.6,fillers:r()<.6,pauseSec:r()*2,zoom:r()<.5,sfx:r()<.5,roll:r()<.5,rollSec:r()*3,rolls:[{id:'b',name:'b hai',len:8},{id:'c',name:'c',len:3}]})
function same(a,b,label){
 const {map,...x}=a,{map:other,...y}=b
 assert.deepStrictEqual(x,y,label)
}

test('without removed ranges the plan is exactly the previous one',()=>{
 const r=random(7)
 let cuts=0
 for(let i=0;i<3000;i++){
  const c=randomClip(r),opt=options(r),old=Old.plan(c,opt,i%5)
  cuts+=old.gaps.length
  for(const clip of [c,{...c,removed:[]},{...c,removed:'x'},{...c,removed:[[c.end+1,c.end+2],[5,5],[null,9],['1','2']]}]){
   const plan=Auto.plan(clip,opt,i%5)
   same(plan,old,'clip '+i)
   for(let k=0;k<20;k++){const t=c.start-1+k*(c.end-c.start+2)/19;assert.equal(plan.map(t),old.map(t),'map '+i)}
  }
 }
 assert.ok(cuts>1000,'the clips must exercise the cutting: '+cuts)
})

test('removed ranges are validated, sorted, merged and limited',()=>{
 assert.deepEqual(Auto.ranges([[3,4],[1,2],[1.5,2.5],[2.5,2.8],[-1,.5],[9,8],[NaN,1],[0,Infinity],['1','2'],null,7]),[[0,.5],[1,2.8],[3,4]])
 assert.deepEqual(Auto.ranges('nonsense'),[])
 assert.equal(Auto.ranges(Array.from({length:900},(_,i)=>[i*2,i*2+1])).length,500)
})

test('the user\'s cuts apply without any option, down to two frames and up to both ends',()=>{
 const c={id:'a',start:2,end:12.02}
 const plan=removed=>Auto.plan({...c,removed},{})
 assert.deepEqual(plan([[5,5+2/30]]).gaps,[{a:90,b:92}])
 assert.deepEqual(plan([[5,5+1/30]]).gaps,[])
 // n is 301 frames: a cut to the end takes the last one too, and one from the start begins at frame 0.
 assert.deepEqual(plan([[11,12.02]]).gaps,[{a:270,b:301}])
 assert.deepEqual(plan([[11,99]]).gaps,[{a:270,b:301}])
 assert.deepEqual(plan([[0,3]]).gaps,[{a:0,b:30}])
 close(plan([[0,3],[11,13]]).length,(301-30-31)/30,1e-9)
 // Automatic proposals keep their old rule at the end of the clip.
 assert.deepEqual(Auto.plan({...c,quiet:[[11.6,12.02]]},{silence:true,pauseSec:.25}).gaps,Old.plan({...c,quiet:[[11.6,12.02]]},{silence:true,pauseSec:.25}).gaps)
 // Both kinds together are merged.
 const both=Auto.plan({...c,quiet:[[4,6]],removed:[[5,8]]},{silence:true})
 assert.deepEqual(both.gaps,[{a:63,b:180}])
})

test('a plan that would remove everything says so instead of ignoring the cuts',()=>{
 const c={id:'a',start:0,end:4,quiet:[[1,3]],lines:[{s:0,e:4,t:'một hai'}]}
 const all=Auto.plan({...c,removed:[[0,4]]},{silence:true})
 assert.match(all.refused,/cắt hết/)
 assert.deepEqual(all.gaps,[{a:0,b:120}])
 assert.deepEqual(all.clean,[])
 // Only the automatic cuts give way when they alone tip it over.
 const tip=Auto.plan({...c,removed:[[0,1.1],[2.88,4]]},{silence:true})
 assert.equal(tip.refused,undefined)
 assert.deepEqual(tip.gaps,[{a:0,b:33},{a:87,b:120}])
 assert.ok(tip.proposals.every(x=>x.skip))
})

test('captions, lengths and times follow the cuts',()=>{
 const lines=[{s:1,e:3,t:'một hai ba bốn',times:[1,1.5,2,2.5]},{s:4,e:5,t:'năm sáu',times:[4,4.5]}]
 const c={id:'a',start:0,end:10,lines,story:{peak:{s:6,e:7}},speed:2,removed:[[1.5,2.5],[4,5]]}
 const plan=Auto.plan(c,{zoom:true,sfx:true})
 assert.deepEqual(plan.clean.map(x=>x.t),['một bốn'])
 close(plan.clean[0].times[1],.75,1e-9)
 close(plan.length,4,1e-9)
 close(plan.zoomAt,2,1e-9)
 close(Track.sourceAt(c,plan,plan.map(3)),3,1e-9)
 close(Track.gapEnd(c,plan,1.6),2.5,1e-9)
 // A cut of a pause inside a word's time does not take the word away.
 const pause=Auto.plan({id:'a',start:0,end:10,lines:[{s:1,e:5,t:'chờ đã',times:[1,4]}],removed:[[1.6,3.9]]},{})
 assert.deepEqual(pause.clean.map(x=>x.t),['chờ đã'])
 // Each part of a split clip keeps only its own ranges.
 assert.deepEqual(Auto.within({...c,start:0,end:2}).removed,[[1.5,2]])
 assert.deepEqual(Auto.within({...c,start:2,end:10}).removed,[[2,2.5],[4,5]])
 assert.ok(!('removed' in Auto.within({...c,start:6,end:10})))
})

test('cuts sit in the pause between words, at most 80 ms from the word',()=>{
 const c={id:'a',start:0,end:10,lines:[
  {s:1,e:2,t:'ừm chào bạn',times:[1,1.3,1.6]},
  {s:2.1,e:3,t:'nhé',times:[2.1]},
  {s:5,e:9.97,t:'câu đã bị sửa lại',times:[5,6]}]}
 const list=Script.units(c)
 assert.deepEqual(list.map(u=>u.pause?'['+(u.e-u.s).toFixed(2)+']':u.text),['[1.00]','ừm','chào','bạn','nhé','[2.00]','câu đã bị sửa lại'])
 assert.ok(list.at(-1).whole,'a line whose times do not match is one unit')
 const bounds=(i,j=i)=>Script.bounds(c,list,i,j).map(x=>+x.toFixed(3))
 assert.deepEqual(bounds(1),[.92,1.3],'no pause towards the next word of the line')
 assert.deepEqual(bounds(3),[1.6,2.05],'middle of the 100 ms pause')
 assert.deepEqual(bounds(4),[2.05,3.08],'80 ms into the long pause')
 assert.deepEqual(bounds(5),[3.08,4.92],'a pause keeps air on both sides')
 assert.deepEqual(bounds(6),[4.92,10],'a sliver at the end goes too')
 assert.deepEqual(bounds(0),[0,.92],'a pause at the start goes from the start')
 assert.deepEqual(Script.fillers(c,list).map(r=>r.map(x=>+x.toFixed(3))),[[.92,1.3]])
 assert.deepEqual(Script.fillers({...c,removed:[[.92,1.3]]},list),[])
 assert.equal(Script.pauses(c,list,1.5).length,1)
 assert.equal(Script.pauses(c,list,.9).length,2)
 const removed=Script.add([],[Script.bounds(c,list,1,3)]).removed
 assert.deepEqual(list.map(u=>Script.struck(u,removed)),[false,true,true,true,false,false,false])
 const back=Script.restore(removed,Script.bounds(c,list,2,2))
 assert.deepEqual(list.map(u=>Script.struck(u,back)),[false,true,false,true,false,false,false])
 const full=Script.add(Array.from({length:500},(_,i)=>[i*2,i*2+1]),[[5000,5001],[.5,1.5]])
 assert.equal(full.left,1);assert.equal(full.removed.length,500)
 // Pauses measured in the sound show up although the word times cover them.
 const measured=Script.units({id:'a',start:0,end:4,quiet:[[1,3]],lines:[{s:0,e:4,t:'một hai',times:[0,3.2]}]})
 assert.deepEqual(measured.map(u=>u.text||'pause'),['một','pause','hai'])
})

const COLOURS=[[255,0,0],[0,255,0],[0,0,255],[255,255,0],[255,0,255],[0,255,255],[255,255,255],[128,128,128]]
const TONES=[500,700,900,1100,1300,1500,1700,1900]
// Word i fills frames 4+16i to 16+16i with its own colour and tone; 4 frames of black silence follow.
const wordStart=i=>(4+16*i)/30,wordEnd=i=>(16+16*i)/30,TOTAL=132/30
async function spoken(){
 const id=randomUUID()+'.mp4',between=i=>'between(n,'+(4+16*i)+','+(15+16*i)+')'
 const video='color=black:s=320x180:r=30,'+COLOURS.map((c,i)=>"drawbox=color=0x"+c.map(x=>x.toString(16).padStart(2,'0')).join('')+":t=fill:enable='"+between(i)+"'").join(',')
 const sound='aevalsrc='+"'"+TONES.map((hz,i)=>'0.5*sin(2*PI*'+hz+'*t)*gte(t,'+wordStart(i)+')*lt(t,'+wordEnd(i)+')').join('+')+"':s=48000"
 await ff(['-f','lavfi','-i',video,'-f','lavfi','-i',sound,'-t',String(TOTAL),'-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k',media(id)])
 return id
}
async function solid(){
 const id=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','color=0x804000:s=320x180:r=30','-f','lavfi','-i','aevalsrc=0.5*sin(2*PI*2500*t):s=48000','-t','2','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',media(id)])
 return id
}
const merge=async(clips,opt={})=>(await task({mode:'merge',clips,opt:{ratio:'16:9',resolution:480,...opt}},{gpu:false})).map(n=>path.join(home,'Renders',n))[0]
// The word colour of every frame, -1 for black and -2 for anything else.
async function colours(f){
 await ff(['-i',f,'-an','-vf','crop=64:64:(iw-64)/2:(ih-64)/2,scale=1:1','-fps_mode','passthrough','-pix_fmt','rgb24','-f','rawvideo','frames.raw'],home)
 const data=fs.readFileSync(path.join(home,'frames.raw'))
 return Array.from({length:data.length/3},(_,i)=>{
  const rgb=[...data.subarray(i*3,i*3+3)]
  if(rgb.every(x=>x<50))return -1
  const k=COLOURS.findIndex(c=>c.every((x,n)=>Math.abs(x-rgb[n])<60))
  return k<0?-2:k
 })
}
async function samples(f){
 await ff(['-i',f,'-vn','-ac','1','-ar','48000','-f','s16le','sound.raw'],home)
 const b=fs.readFileSync(path.join(home,'sound.raw'))
 return Array.from({length:b.length/2},(_,i)=>b.readInt16LE(i*2))
}
// Which tone sounds in each 10 ms, -1 for silence.
function tones(list,set){
 const out=[]
 for(let from=0;from+960<=list.length;from+=480){
  // rubberband alone already lowers a pure low tone at speed 2, so the bar is well under the source level.
  let best=-1,level=1000
  for(const [i,hz] of set.entries()){
   let c=0,s=0
   for(let n=0;n<960;n++){const a=2*Math.PI*n*hz/48000;c+=list[from+n]*Math.cos(a);s+=list[from+n]*Math.sin(a)}
   const power=Math.hypot(c,s)/480
   if(power>level){level=power;best=i}
  }
  out.push(best)
 }
 return out
}
// First and last time each value is present, as [start,end] in seconds.
function spans(list,step,offset=0){
 const out=new Map()
 list.forEach((k,i)=>{
  if(k<0)return
  const t=i*step+offset
  if(!out.has(k))out.set(k,[t,t+step])
  else{assert.ok(t-out.get(k)[1]<step*1.5,'word '+k+' appears twice');out.get(k)[1]=t+step}
 })
 return out
}

test('removed words are gone from picture and sound, which stay together, with speed 2 and a transition',async()=>{
 const id=await spoken(),next=await solid()
 // Cuts in the middle of the pauses, as the panel makes them: words 1, 3, 4 and the last one.
 const cut=(i,j=i)=>[(2+16*i)/30,(18+16*j)/30]
 const removed=[cut(1),cut(3,4),[(2+16*7)/30,TOTAL]],kept=[0,2,5,6]
 for(const speed of [1,2]){
  const first={id,start:0,end:TOTAL,volume:1,speed,removed,trans:{type:'fade',duration:.4},lines:[]}
  const out=await merge([first,{id:next,start:0,end:2,volume:1}])
  // Source seconds that are left before t: what was cut is listed above.
  const at=t=>(t-removed.reduce((s,[a,b])=>s+Math.max(0,Math.min(b,t)-a),0))/speed
  const length=at(TOTAL)
  close(first.edits.length,length,.5/30,'planned length')
  const meta=await probe(out)
  close(meta.len,length+2,.05,'file length')
  const picture=spans(await colours(out),1/30),sound=spans(tones(await samples(out),[...TONES,2500]),.01,.005)
  // Both streams hold exactly the kept words, and the next clip.
  assert.deepEqual([...picture.keys()].sort(),kept,'pictures at '+speed)
  assert.deepEqual([...sound.keys()].sort((a,b)=>a-b),[...kept,8],'tones at '+speed)
  for(const k of kept){
   const want=[at(wordStart(k)),at(wordEnd(k))],seen=picture.get(k),heard=sound.get(k)
   for(const e of [0,1]){
    close(seen[e],want[e],.04,'picture of word '+k+' at speed '+speed)
    close(heard[e],want[e],.045,'tone of word '+k+' at speed '+speed)
    close(seen[e],heard[e],.045,'picture against sound, word '+k+' at speed '+speed)
   }
  }
  close(sound.get(8)[0],length,.05,'the next clip starts where the cut one ends')
  // Half way through the transition the held last picture (black) mixes with the next clip.
  await ff(['-ss',String(length+.2),'-i',out,'-frames:v','1','-vf','crop=8:8:100:100,scale=1:1','-pix_fmt','rgb24','-f','rawvideo','mix.raw'],home)
  const [red,green]=fs.readFileSync(path.join(home,'mix.raw'))
  close(red,64,25,'mixed red');close(green,32,20,'mixed green')
 }
})

test('a removed part just past the clip does not show in the transition',async()=>{
 const id=await spoken(),next=await solid()
 // The clip ends before word 2, which the user removed: its colour must not flash up while fading out.
 const out=await merge([{id,start:0,end:wordStart(2),volume:1,removed:[[wordStart(2),wordEnd(2)]],trans:{type:'fade',duration:1}},{id:next,start:0,end:2,volume:1}])
 const plain=await colours(out)
 assert.ok(!plain.includes(2),'the removed word is visible')
 await ff(['-ss','1.05','-i',out,'-frames:v','1','-vf','crop=8:8:100:100,scale=1:1','-pix_fmt','rgb24','-f','rawvideo','mix.raw'],home)
 assert.ok(fs.readFileSync(path.join(home,'mix.raw'))[2]<60,'no blue from the word behind the cut')
})

test('a short fade hides each joint of the user\'s cuts, without changing the length',async()=>{
 const id=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','color=gray:s=320x180:r=30','-f','lavfi','-i','aevalsrc=0.5*sin(2*PI*997*t):s=48000','-t','3','-c:v','libx264','-c:a','aac',media(id)])
 const rms=(list,t,half=.0015)=>{const a=Math.round((t-half)*48000),b=Math.round((t+half)*48000);return Math.sqrt(list.slice(a,b).reduce((s,v)=>s+v*v,0)/(b-a))}
 // Removed: frames 30 to 45 and 60 to 75, so the joints are at 1 s and 1.5 s of the result.
 const c={id,start:0,end:3,volume:1,removed:[[1,1.5],[2,2.5]]}
 const out=await merge([c],{format:'wav'}),list=await samples(out),normal=rms(list,.5,.05)
 close(list.length/48000,2,.05,'length')
 // The AAC encoder's priming shifts everything by a few milliseconds; the first sample heard marks it.
 const late=list.findIndex(v=>Math.abs(v)>6000)/48000
 assert.ok(late<.03,'onset '+late)
 for(const t of [1+late,1.5+late]){
  assert.ok(rms(list,t)<normal*.45,'joint at '+t+': '+rms(list,t)+' of '+normal)
  for(const near of [t-.015,t+.015])assert.ok(rms(list,near)>normal*.85,'the fade is only a few ms, at '+near+': '+rms(list,near))
 }
 // The same cuts found automatically sound as before: no dip.
 const auto=await samples(await merge([{id,start:0,end:3,volume:1,quiet:[[.9,1.62],[1.9,2.62]],auto:{silence:true,pauseSec:.25}}],{format:'wav'}))
 assert.ok(rms(auto,1+late)>normal*.6,'automatic cuts are unchanged')
})

test('hundreds of cuts render, fades survive a cut at either end, and nothing left is refused',async()=>{
 const white=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','color=white:s=64x36:r=30','-f','lavfi','-i','sine=frequency=500','-t','70','-c:v','libx264','-preset','ultrafast','-c:a','aac',media(white)])
 const many={id:white,start:0,end:70,volume:1,removed:Array.from({length:500},(_,i)=>[(4*i+1)/30,(4*i+3)/30])}
 const out=await merge([many],{resolution:480})
 assert.equal(many.edits.removed.length,500)
 close((await probe(out)).len,(2100-1000)/30,.05,'length with 500 cuts')
 // One second cut from each end: the 0.35 s fades move to the kept part.
 const faded=await merge([{id:white,start:0,end:4,volume:1,removed:[[0,1],[3,4]]}],{fade:true})
 await ff(['-i',faded,'-an','-vf','scale=1:1','-fps_mode','passthrough','-pix_fmt','gray','-f','rawvideo','luma.raw'],home)
 const luma=[...fs.readFileSync(path.join(home,'luma.raw'))]
 assert.equal(luma.length,60)
 assert.ok(luma[0]<40&&luma[30]>200&&luma[59]<60,'fades '+[luma[0],luma[30],luma[59]])
 await assert.rejects(merge([{id:white,start:0,end:4,volume:1,removed:[[0,4]]}]),/cắt hết/)
})

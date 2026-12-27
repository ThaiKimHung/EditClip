'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const Edits=require('../src/shared/edits.js')
const {compatible,cutAt,join,sourceAt}=require('../src/shared/timeline.js')
const EditHistory=require('../src/web/history.js')
const Motion=require('../src/shared/motion.js'),Sound=require('../src/shared/sound.js')
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' is not '+b)

const layer=(uid,kind,at,duration,more={})=>({uid,kind,id:kind==='text'?undefined:kind+'.src',at,duration,offset:0,speed:1,reverse:false,x:.5,y:.5,scale:.4,rotation:0,opacity:1,keys:[],...more})
let count=0
const newId=()=>'new'+ ++count
const uids=(...list)=>new Set(list)
const times=rows=>rows.map(l=>[l.uid,l.at,l.duration])

test('delete with ripple closes only the time that became empty on that kind',()=>{
 const rows=[layer('a','text',0,2),layer('b','text',2,2),layer('c','text',5,1),layer('v','video',3,2),layer('k','text',6,1,{locked:true})]
 assert.deepEqual(times(Edits.remove(rows,uids('a'),false)).map(x=>x[1]),[2,5,3,6])
 assert.deepEqual(times(Edits.remove(rows,uids('a'),true)),[['b',0,2],['c',3,1],['v',3,2],['k',6,1]],'other kinds and locked layers stay')
 // 'o' covers half of the deleted time, so only the other half closes.
 const covered=[layer('a','text',0,4),layer('o','text',0,2),layer('z','text',6,1)]
 assert.deepEqual(times(Edits.remove(covered,uids('a'),true)),[['o',0,2],['z',4,1]])
 // Two separate removals add up for the layers behind both.
 const two=[layer('a','text',0,1),layer('b','text',2,1),layer('c','text',3,1),layer('d','text',8,1)]
 assert.deepEqual(times(Edits.remove(two,uids('a','c'),true)),[['b',1,1],['d',6,1]])
 assert.equal(Edits.remove([layer('a','text',0,2,{locked:true})],uids('a'),true).length,1,'a locked layer is never removed')
})

test('Q and W trim what the playhead crosses, and keep the source frames',()=>{
 const rows=[layer('v','video',1,6,{offset:2,speed:2}),layer('w','video',7,2),layer('far','video',20,2)]
 const q=Edits.trim(rows,uids('v'),3,'left',false)
 assert.deepEqual([q[0].at,q[0].duration,q[0].offset],[3,4,6])
 const closed=Edits.trim(rows,uids('v'),3,'left',true)
 assert.deepEqual(times(closed),[['v',1,4],['w',5,2],['far',18,2]])
 assert.equal(sourceAt(closed[0],0),6)
 const w=Edits.trim(rows,uids('v'),3,'right',true)
 assert.deepEqual(times(w),[['v',1,2],['w',3,2],['far',16,2]])
 const reversed=Edits.trim([layer('r','video',0,4,{reverse:true,offset:1})],uids(),1,'left',false)[0]
 assert.equal(sourceAt(reversed,0),4)
 assert.equal(Edits.trim(rows,uids('w'),3,'left',false)[0],rows[0],'only the selection when there is one')
})

test('splitting keeps each end effect on its own side, and joining restores both',()=>{
 const l=layer('v','video',0,8,{fadeIn:1,fadeOut:2,animIn:'pop',animOut:{type:'fade'},transition:'slide',volKeys:[{t:1,v:.5}],beats:[1,2]})
 const {layers:[a,b],made}=Edits.split([l],uids(),3,newId)
 assert.deepEqual([a.fadeIn,a.animIn,a.transition,'fadeOut' in a,'animOut' in a],[1,'pop','slide',false,false])
 assert.deepEqual([b.fadeOut,b.animOut,b.transition,'fadeIn' in b,'animIn' in b],[2,{type:'fade'},'',false,false])
 assert.deepEqual([b.uid],made)
 assert.deepEqual([a.volKeys,b.volKeys,a.beats,b.beats],[l.volKeys,l.volKeys,l.beats,l.beats],'source times need no change')
 assert.ok(compatible(a,b))
 const whole=join(a,b)
 for(const key of ['fadeIn','fadeOut','animIn','animOut','transition','duration'])assert.deepEqual(whole[key],l[key],key)
 assert.ok(!compatible({...a,fadeOut:1},b),'an effect at the seam would be lost')
 assert.ok(!compatible(a,{...b,animIn:'pop'}))
 // A repeating animation goes on over a cut, and only pieces where it does can be joined again.
 const swinging={...layer('w','image',0,8),animLoop:{type:'sway',period:3}},[c,e]=cutAt(swinging,4)
 for(const t of [0,1,2.5])assert.ok(Math.abs(Motion.animated(e,t).rotation-Motion.animated(swinging,t+4).rotation)<1e-4)
 assert.ok(compatible(c,e)&&!compatible(c,{...e,animLoop:{type:'sway',period:3}})&&!compatible(c,{...e,animLoop:undefined}))
 assert.deepEqual(join(c,e).animLoop,{type:'sway',period:3,start:0})
 // Trimming keeps the effects of both ends.
 for(const cut of [Edits.trim([l],uids(),3,'left',false)[0],Edits.trim([l],uids(),3,'right',false)[0]])assert.deepEqual([cut.fadeIn,cut.fadeOut,cut.animIn,cut.transition],[1,2,'pop','slide'])
})

test('the pieces of a cut are independent',()=>{
 const l=layer('v','video',0,10,{volKeys:[{t:0,v:1}],keys:[]}),{layers:[a,b]}=Edits.split([l],uids(),5,newId)
 Sound.putPoint(b,0,.2);Motion.putKey(b,1,{x:.9})
 assert.deepEqual([a.volKeys,a.keys,l.volKeys,l.keys],[[{t:0,v:1}],[],[{t:0,v:1}],[]])
 near(Sound.envelope(a,4.9),1)
})

test('a layer with a file of its own keeps its volume over time',()=>{
 for(const extra of [{},{reverse:true},{speed:2},{offset:0}]){
  const l=layer('v','video',0,4,{offset:10,volKeys:[{t:2,v:0},{t:10,v:1},{t:12,v:.1},{t:16,v:.7}],...extra}),own={...l,...Edits.ownSource(l,'new')}
  assert.deepEqual([own.id,own.offset],['new',0])
  for(const t of [0,.5,1,2,3,4])near(Sound.envelope(own,t),Sound.envelope(l,t))
 }
})

test('splitting an old fade leaves no dip at the cut',()=>{
 const l=layer('v','video',0,8,{transition:'fade'}),{layers:[a,b]}=Edits.split([l],uids(),3,newId)
 for(const t of [0,.1,.35,2.9,3])near(Motion.animated(a,t).opacity,Motion.animated(l,t).opacity)
 for(const t of [0,.1,4.7,4.9,5])near(Motion.animated(b,t).opacity,Motion.animated(l,t+3).opacity)
 assert.ok(compatible(a,b))
 for(const t of [0,.1,3,7.9])near(Motion.animated(join(a,b),t).opacity,Motion.animated(l,t).opacity)
})

test('moving, pasting and duplicating stay inside the video',()=>{
 const rows=[layer('a','text',1,2),layer('b','text',4,2),layer('l','text',7,1,{locked:true})]
 assert.deepEqual(Edits.move(rows,uids('a','b','l'),10,8).map(l=>l.at),[3,6,7])
 assert.deepEqual(Edits.move(rows,uids('a','b'),-10,8).map(l=>l.at),[0,3,7])
 const pasted=Edits.paste(rows,5,8,newId)
 assert.deepEqual(pasted.map(l=>[l.at,l.duration,l.locked]),[[5,2,false]])
 assert.deepEqual(Edits.paste(rows.slice(0,2),3,8,newId).map(l=>[l.at,l.duration]),[[3,2],[6,2]])
 assert.deepEqual(Edits.paste(rows.slice(0,2),4,8,newId).map(l=>[l.at,l.duration]),[[4,2],[7,1]])
 const made=Edits.duplicate(rows,uids('l'),7.5,newId).layers.at(-1)
 assert.deepEqual([made.at,made.duration,made.locked,made.uid===rows[2].uid],[7,.5,false,false])
})

test('pasting attributes copies the look and nothing that says what or when',()=>{
 const source=layer('s','video',0,5,{x:.1,fx:'mono',crop:{left:.1},keys:[{t:0,x:0},{t:4,x:1}],volKeys:[{t:1,v:1}],speed:2})
 const target=layer('t','image',3,2,{lut:'old.cube'})
 const [out]=Edits.pasteLook([target],uids('t'),source)
 assert.deepEqual([out.uid,out.kind,out.id,out.at,out.duration,out.speed],['t','image','image.src',3,2,1])
 assert.deepEqual([out.x,out.fx,out.crop],[.1,'mono',{left:.1}])
 assert.ok(!('lut' in out)&&!('volKeys' in out))
 assert.deepEqual(out.keys.map(k=>[k.t,k.x]),[[0,0],[2,.5]],'keys are cut to the shorter layer')
 assert.equal(Edits.pasteLook([layer('n','text',0,1)],uids('n'),source)[0].x,.5,'another family is left alone')
 assert.equal(Edits.pasteLook([{...target,locked:true}],uids('t'),source)[0].x,.5)
})

test('replacing the source keeps the settings and only shortens for a short source',()=>{
 const l=layer('v','video',2,6,{offset:3,x:.2,beats:[1],volKeys:[{t:1,v:1}],alpha:true,fadeIn:1})
 const long=Edits.replaceSource(l,{id:'long',video:true,len:60})
 assert.deepEqual([long.id,long.offset,long.duration,long.x,long.fadeIn],['long',3,6,.2,1])
 assert.ok(!('beats' in long)&&!('volKeys' in long)&&!('alpha' in long))
 const short=Edits.replaceSource(l,{id:'short',video:true,len:4})
 assert.deepEqual([short.offset,short.duration],[0,4])
 assert.equal(Edits.replaceSource(l,{id:'still',video:true,image:true,len:.04}).kind,'image')
})

test('a freeze frame holds two seconds between the two parts of the video',()=>{
 const l=layer('v','video',0,6,{offset:1,x:.3,fadeIn:1,fadeOut:1,keys:[{t:0,x:0},{t:4,x:1}]})
 const {layers,made}=Edits.freeze([layer('under','text',0,1),l],'v',2,'still.jpg',20,newId)
 const [,before,still,after]=layers
 assert.deepEqual(times([before,still,after]).map(x=>x.slice(1)),[[0,2],[2,2],[4,4]])
 assert.deepEqual([still.uid,still.kind,still.id,still.x,still.keys.length],[made,'image','still.jpg',.5,0])
 assert.ok(!still.fadeIn&&!still.fadeOut&&!before.fadeOut&&!after.fadeIn)
 assert.deepEqual([before.fadeIn,after.fadeOut,after.offset],[1,1,3])
 // Near the end of the video there is no room for the rest.
 assert.equal(Edits.freeze([l],'v',5,'still.jpg',6,newId).layers.length,2)
})

test('beats follow offset, speed and reverse',()=>{
 const l=layer('a','audio',10,4,{offset:2,speed:2,beats:[1,2,4,6,10,11]})
 assert.deepEqual(Edits.beatTimes(l),[10,11,12,14])
 assert.deepEqual(Edits.beatTimes({...l,reverse:true}),[10,12,13,14])
 assert.deepEqual(Edits.beatTimes({...l,kind:'video'}),[])
})

test('cutting on the beat lays pictures and videos from one point to the next',()=>{
 const assets=[{id:'video.src',len:1.5}]
 const rows=[layer('i','image',0,9),layer('v','video',.5,9),layer('j','image',1,2),layer('t','text',0,1)]
 const points=Edits.beatPoints([layer('a','audio',0,20,{beats:[1,1.02,3,6]})],[{t:8}],20)
 assert.deepEqual(points,[1,1.02,3,6,8])
 const {layers,count:placed}=Edits.beatLayout(rows,uids('i','v','j','t'),points,assets,20)
 assert.equal(placed,3)
 assert.deepEqual(times(layers),[['i',1,2],['v',3,1.5],['j',6,2],['t',0,1]])
 assert.equal(Edits.beatLayout(rows,uids('t'),points,assets,20).count,0)
})

test('markers toggle, sort and clean what a project file holds',()=>{
 let list=Edits.toggleMarker(undefined,4)
 list=Edits.toggleMarker(list,1)
 assert.deepEqual(list.map(m=>m.t),[1,4])
 assert.equal(Edits.toggleMarker(list,4.02).length,1)
 assert.equal(Edits.nextMarker(list,1),4)
 assert.equal(Edits.nextMarker(list,5),1)
 assert.deepEqual(Edits.cleanMarkers([{t:-3,label:'x'.repeat(99),color:'red;drop'},{t:'no'},null]),[{t:0,label:'x'.repeat(60),color:'#ffd166'}])
})

test('undo and redo keep the project identity and store unchanged data once',()=>{
 const history=EditHistory()
 const lines=Array.from({length:2000},(_,i)=>({s:i,e:i+1,t:'câu '+i}))
 let d={name:'A',_revision:5,output:{fps:30},clips:[{lines}],layers:[]}
 for(let i=0;i<150;i++){history.push(d,0);d.layers.push({uid:String(i)})}
 assert.equal(history.length,150,'at least a hundred steps')
 d.name='B';d._revision=40;d.output={fps:60}
 let step
 for(let i=0;i<120;i++){step=history.undo(d,0);d=step[0]}
 assert.equal(d.layers.length,30)
 assert.deepEqual([d.name,d._revision,d.output.fps,d.clips[0].lines.length],['B',40,60,2000])
 assert.equal(history.redoLength,120)
 d=history.redo(d,0)[0];assert.equal(d.layers.length,31)
 history.push(d,0);d.layers.pop()
 assert.equal(history.redoLength,0,'a new change clears redo')
})

test('steps that change nothing are dropped, and tagged changes join',()=>{
 const history=EditHistory()
 let d={layers:[{x:1}]}
 history.push(d,0);d.layers[0].x=2;history.settle(d,0)
 d=history.undo(d,0)[0]
 history.push(d,0)
 assert.equal(history.settle(d,0),false)
 assert.equal(history.length,0)
 assert.equal(history.redoLength,1,'a change that did nothing leaves redo alone')
 history.push(d,0,'nudge');d.layers[0].x=3
 history.push(d,0,'nudge');d.layers[0].x=4
 assert.equal(history.length,1)
 assert.equal(history.undo(d,0)[0].layers[0].x,1)
 assert.equal(history.undo(d,0),null)
})

test('the export holds the frozen frame for two seconds and then continues',async t=>{
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{randomUUID}=require('node:crypto')
 const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-freeze-'))
 t.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))
 const {media,ff,task}=require('../src/server/engine.cjs'),{sample}=require('../src/server/layer-media.cjs')
 const base=randomUUID()+'.mp4',colours=randomUUID()+'.mp4',still=randomUUID()+'.jpg'
 await ff(['-f','lavfi','-i','color=black:s=320x180:r=30','-t','5','-c:v','libx264','-pix_fmt','yuv420p',media(base)])
 // Red, green, then blue, one second each.
 await ff(['-f','lavfi','-i','color=red:s=320x180:r=30:d=1','-f','lavfi','-i','color=0x00ff00:s=320x180:r=30:d=1','-f','lavfi','-i','color=blue:s=320x180:r=30:d=1','-filter_complex','[0][1][2]concat=n=3','-c:v','libx264','-pix_fmt','yuv420p',media(colours)])
 const video={uid:'v',kind:'video',id:colours,at:0,duration:3,offset:0,speed:1,x:.5,y:.5,scale:.5,rotation:0,opacity:1,keys:[]}
 // What the button does: the frame at the playhead, taken from the cover route, becomes an image.
 fs.writeFileSync(media(still),await sample(colours,'1.500',true))
 const {layers}=Edits.freeze([video],'v',1.5,still,5,newId)
 await task({mode:'preview',clips:[{id:base,start:0,end:5,volume:1}],opt:{multitrack:true,layers,resolution:720,fps:30}},{gpu:false})
 const pixel=async time=>{
  await ff(['-ss',String(time),'-i',path.join(home,'Preview.mp4'),'-vf','crop=8:8:636:356','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','pixel.raw'],home)
  return [...fs.readFileSync(path.join(home,'pixel.raw')).subarray(0,3)]
 }
 const strongest=rgb=>['red','green','blue'][rgb.indexOf(Math.max(...rgb))]
 // Before 1.5 s the video plays; the still holds green until 3.5 s; then the video goes on from its own 1.5 s.
 assert.deepEqual(await Promise.all([.5].map(async x=>strongest(await pixel(x)))),['red'])
 const moving=await pixel(1.2),held=await pixel(2.6),late=await pixel(3.3),resumed=await pixel(3.8),after=await pixel(4.4)
 assert.deepEqual([moving,held,late,resumed,after].map(strongest),['green','green','green','green','blue'])
 for(let i=0;i<3;i++)assert.ok(Math.abs(moving[i]-held[i])<20,'the still matches the video: '+moving+' / '+held)
})

test('the look of an adjustment of everything does not take the area away from one that hides something',()=>{
 const all={uid:'a',kind:'adjust',at:0,duration:2,fx:'warm'},area={uid:'b',kind:'adjust',at:0,duration:2,mosaic:.5,area:{shape:'rect',tall:1,feather:0},x:.2}
 assert.deepEqual(Edits.pasteLook([all,area],new Set(['b']),all)[1],area)
 assert.deepEqual(Edits.pasteLook([{...all,area:{shape:'zzz'}},area],new Set(['b']),{...all,area:{shape:'zzz'}})[1],area)
 const other={...area,uid:'c',mosaic:.9,x:.7};assert.equal(Edits.pasteLook([area,other],new Set(['c']),area)[1].mosaic,.5)
})

test('the in/out range is cleaned against the length of today',()=>{
 assert.deepEqual(Edits.cleanRange({from:1,to:4},10),{from:1,to:4})
 assert.deepEqual(Edits.cleanRange({from:-3,to:99},10),{from:0,to:10})
 assert.deepEqual(Edits.cleanRange({from:2,to:2.1},10),{from:2,to:2.1},'0.1 s is long enough')
 for(const bad of [undefined,null,{},{from:1},{from:'1',to:4},{from:NaN,to:4},{from:1,to:Infinity},{from:4,to:1},{from:2,to:2.05},{from:12,to:20}])assert.equal(Edits.cleanRange(bad,10),null,JSON.stringify(bad))
 assert.equal(Edits.cleanRange({from:0,to:1},.05),null)
})

test('I and O set one end, and a handle stops short of the other',()=>{
 assert.deepEqual(Edits.setRange(undefined,'from',3,10),{from:3,to:10})
 assert.deepEqual(Edits.setRange(undefined,'to',3,10),{from:0,to:3})
 assert.deepEqual(Edits.setRange({from:1,to:8},'from',3,10),{from:3,to:8})
 assert.deepEqual(Edits.setRange({from:1,to:4},'from',6,10),{from:6,to:10},'past the end')
 assert.deepEqual(Edits.setRange({from:5,to:8},'to',2,10),{from:0,to:2},'before the start')
 const last=Edits.setRange(undefined,'from',10,10),first=Edits.setRange(undefined,'to',0,10)
 near(last.from,9.9);near(last.to,10);near(first.from,0);near(first.to,.1)
 assert.equal(Edits.setRange(undefined,'from',0,.05),null)
 const r={from:2,to:5}
 near(Edits.dragRange(r,'from',9,10).from,4.9);near(Edits.dragRange(r,'to',0,10).to,2.1)
 assert.deepEqual(Edits.dragRange(r,'to',99,10),{from:2,to:10})
})

test('[ and ] take the unlocked layers on their side of the playhead, with their groups',()=>{
 const rows=[layer('a','text',0,2),layer('b','text',3,2),layer('c','text',6,2),layer('k','text',0,9,{locked:true}),
  layer('g','text',1,1,{group:'t'}),layer('h','text',7,1,{group:'t'}),layer('m','text',4,1,{group:'t',locked:true})]
 assert.deepEqual(Edits.beside(rows,3,'left'),['a','g'],'starting exactly at the playhead is not left of it')
 assert.deepEqual(Edits.beside(rows,2,'right'),['b','c','h'],'ending exactly at the playhead is not right of it')
 assert.deepEqual([...Edits.expand(rows,Edits.beside(rows,.5,'left'))],['a'])
 assert.deepEqual([...Edits.expand(rows,Edits.beside(rows,1.5,'left'))].sort(),['a','g','h','m'])
})

test('Ctrl+drag leaves the originals and moves copies as new groups inside the timeline',()=>{
 const rows=[layer('a','text',1,2,{group:'t'}),layer('b','text',4,2,{group:'t'}),layer('k','text',0,1,{group:'t',locked:true}),layer('s','text',2,1)]
 const before=structuredClone(rows)
 const {layers,made}=Edits.copyMove(rows,uids('a','b','k'),3,10,newId)
 assert.deepEqual(rows,before,'the input is left alone')
 assert.deepEqual(layers.slice(0,4),before,'originals stay')
 const copies=layers.slice(4)
 assert.deepEqual(copies.map(l=>l.uid),made)
 assert.deepEqual(copies.map(l=>[l.at,l.duration,l.locked]),[[4,2,false],[7,2,false]],'the locked member is not copied')
 assert.ok(copies[0].group&&copies[0].group!=='t'&&copies[0].group===copies[1].group)
 // The group keeps its shape at both ends of the timeline.
 assert.deepEqual(Edits.copyMove(rows,uids('a','b'),99,10,newId).layers.slice(4).map(l=>l.at),[5,8])
 assert.deepEqual(Edits.copyMove(rows,uids('a','b'),-99,10,newId).layers.slice(4).map(l=>l.at),[0,3])
 const lone=Edits.copyMove(rows,uids('a'),1,10,newId).layers.at(-1)
 assert.equal('group' in lone,false,'a lone copy belongs to no group')
 const none=Edits.copyMove(rows,uids('k'),1,10,newId)
 assert.deepEqual([none.layers.length,none.made],[4,[]])
})

'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto')
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-compound-'))
const Compound=require('../src/shared/compound.js'),Edits=require('../src/shared/edits.js')
let count=0
const newId=()=>'new'+ ++count
const layer=(uid,kind,at,duration,more={})=>({uid,kind,id:kind==='text'||kind==='adjust'?undefined:kind+'.src',at,duration,offset:0,speed:1,reverse:false,x:.5,y:.5,scale:.4,rotation:0,opacity:1,keys:[],...more})
const uids=(...list)=>new Set(list)
// What change() in layers.js does after each edit.
const settle=d=>{d.layers=Edits.tidy(d.layers);Compound.prune(d);return d}
const bake=(d,pick,id='baked.webm',span=10)=>{
 const job=Compound.plan(d.layers,d.compounds,pick)
 assert.equal(job.error,undefined)
 const made=Compound.close(d.layers,job,id,span,newId)
 d.layers=made.layers
 return {...made,job,clip:settle(d).layers.find(l=>l.uid===made.made)}
}
const unpack=(d,uid,span=10)=>{
 const made=Compound.open(d.layers,uid,span,newId)
 d.layers=made.layers;(d.compounds??={})[made.team]=made.entry
 settle(d)
 return made
}
const bare=({uid,...l})=>l

test.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))

test('a compound takes the highest place and the earliest start; opening and baking again restores everything',()=>{
 const d={layers:[layer('low','image',0,1),layer('a','video',2,3,{group:'g1',offset:1}),layer('between','image',0,1),layer('b','text',3,4,{text:'x',group:'g1',follow:true,keys:[{t:0,x:.1},{t:1,x:.2}]}),layer('lock','image',0,1,{locked:true}),layer('top','image',0,1)]}
 const before=structuredClone(d.layers.filter(l=>['a','b'].includes(l.uid)))
 const {clip}=bake(d,uids('a','b','lock'))
 assert.deepEqual(d.layers.map(l=>l.uid),['low','between',clip.uid,'lock','top'],'a locked layer stays out')
 assert.deepEqual([clip.kind,clip.alpha,clip.at,clip.duration,clip.x,clip.y,clip.scale],['video',true,2,5,.5,.5,1])
 assert.deepEqual(clip.inside.layers.map(l=>[l.uid,l.at,l.group]),[['a',0,'g1'],['b',1,'g1']])
 assert.equal(clip.inside.duration,5)
 // The look of the clip, trimmed and moved, comes back after the layers were edited.
 Object.assign(clip,{opacity:.5,fx:'warm',animIn:{type:'pop',duration:.4},x:.3,keys:[{t:0,y:.2},{t:4,y:.8}],volume:.4,offset:1,duration:3})
 const open=unpack(d,clip.uid)
 assert.equal(open.cut,0)
 const inner=d.layers.filter(l=>l.group===open.team)
 assert.deepEqual(inner.map(bare),before.map(l=>({...bare(l),group:open.team})),'the layers are back where they were')
 assert.equal(d.layers.indexOf(inner[0]),2)
 assert.ok(!('id' in d.compounds[open.team].layer)&&!('inside' in d.compounds[open.team].layer))
 assert.equal(Compound.teamOf(d.layers,d.compounds,uids(inner[1].uid)),open.team)
 const again=bake(d,uids(inner[0].uid),'again.webm')
 assert.deepEqual([again.clip.id,again.clip.at,again.clip.offset,again.clip.duration,again.lost],['again.webm',2,1,3,false])
 assert.deepEqual([again.clip.opacity,again.clip.fx,again.clip.x,again.clip.volume,again.clip.animIn.type,again.clip.keys.length],[.5,'warm',.3,.4,'pop',2])
 assert.deepEqual(again.clip.inside.layers.map(l=>[l.at,l.group]),[[0,'g1'],[1,'g1']],'their own groups come back')
 assert.equal(d.compounds,undefined)
})

test('a trim that no longer fits is dropped, a span that is too short cuts, and ungrouping forgets the look',()=>{
 const d={layers:[layer('a','video',0,4),layer('b','image',4,4)]}
 const {clip}=bake(d,uids('a','b'))
 Object.assign(clip,{offset:5,duration:3,keys:[{t:0,x:.1},{t:3,x:.9}]})
 const open=unpack(d,clip.uid)
 d.layers=d.layers.filter(l=>l.at<4);settle(d)
 assert.equal(d.layers[0].group,open.team,'a single layer keeps the group')
 const again=bake(d,uids(d.layers[0].uid))
 assert.deepEqual([again.lost,again.clip.offset,again.clip.duration],[true,0,4])
 const shorter=unpack(d,again.clip.uid,2)
 assert.equal(shorter.cut,1)
 assert.equal(d.layers[0].duration,2)
 d.layers=Edits.ungroup(d.layers,uids(d.layers[0].uid));settle(d)
 assert.ok(!d.compounds&&!d.layers[0].group)
})

test('compounds lie in one another up to five deep, and keep their looks while the inner one is open',()=>{
 const d={layers:[layer('a','image',1,2)]}
 let clip=bake(d,uids('a')).clip
 for(let level=2;level<=Compound.MAX;level++)clip=bake(d,uids(clip.uid)).clip
 assert.equal(Compound.depth(d.layers),Compound.MAX)
 assert.match(Compound.plan(d.layers,d.compounds,uids(clip.uid)).error,/5 cấp/)
 clip.opacity=.7
 const outer=unpack(d,clip.uid),inner=d.layers[0]
 const nested=unpack(d,inner.uid)
 assert.ok(d.compounds[outer.team],'the outer one is not forgotten while only the inner group is left')
 assert.match(Compound.plan(d.layers,d.compounds,uids('nothing')).error,/chưa khóa/)
 const back=bake(d,uids(d.layers[0].uid)).clip
 assert.equal(back.group,outer.team)
 assert.ok(!d.compounds[nested.team])
 assert.equal(bake(d,uids(back.uid)).clip.opacity,.7)
})

test('layers that cannot stay see-through are refused; used media and hostile input',()=>{
 const rows=[layer('a','video',0,1,{blend:'screen'})]
 assert.match(Compound.refusal(rows),/hòa trộn/)
 assert.equal(Compound.refusal([{...rows[0],hidden:true}]),'')
 assert.match(Compound.refusal([layer('j','adjust',0,1,{act:{type:'shake'}})]),/hiệu ứng động/)
 assert.match(Compound.refusal([layer('j','adjust',0,1,{mosaic:.5,area:{shape:'rect'}})]),/chỉ đổi được màu/)
 assert.equal(Compound.refusal([layer('j','adjust',0,1,{brightness:.2,fx:'mono',vignette:1,area:{shape:'rect'}})]),'')
 const inside={layers:[layer('i','image',0,1,{id:'in.png',lut:'in.cube'}),null,7,{kind:'video',inside:{layers:'x'}}]}
 assert.deepEqual([...Compound.used([{id:'out.webm',inside},null,'x'])],['out.webm','in.png','in.cube'])
 assert.equal(Compound.open([{uid:'a',inside:{layers:'x'}}],'a',9,newId),null)
 const odd=Compound.open([{uid:'a',at:0,inside:{layers:[null,{},{duration:'x'},{duration:1,at:'b',uid:'z'}]}}],'a',9,newId)
 assert.deepEqual([odd.layers.length,odd.layers[0].at],[1,0])
 const d={layers:[],compounds:JSON.parse('{"__proto__":{},"c-x":1}')}
 Compound.prune(d)
 assert.equal(d.compounds,undefined)
 assert.equal(Compound.teamOf([{uid:'a',group:'__proto__'}],{},uids('a')),'')
})

test('a baked compound looks and sounds like its layers over a coloured video',{timeout:400000},async t=>{
 const {media,ff,task,probe}=require('../src/server/engine.cjs')
 const id=n=>randomUUID()+'.'+n
 const back=id('mp4'),film=id('mp4'),pic=id('png')
 await ff(['-f','lavfi','-i','color=c=0x2060c0:s=640x360:r=30','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','1.5','-c:v','libx264','-crf','12','-pix_fmt','yuv420p','-c:a','aac',media(back)])
 await ff(['-f','lavfi','-i','color=c=0x30a040:s=320x180:r=30','-f','lavfi','-i','sine=frequency=700','-t','1.5','-c:v','libx264','-crf','12','-pix_fmt','yuv420p','-c:a','aac',media(film)])
 // A soft edge from see-through to solid, so that premultiplication errors would show.
 await ff(['-f','lavfi','-i','color=c=0xe03020:s=200x200,format=rgba,geq=r=r(X\\,Y):g=g(X\\,Y):b=b(X\\,Y):a=clip(X*2\\,0\\,255)','-frames:v','1',media(pic)])
 const base={offset:0,speed:1,reverse:false,volume:1,rotation:0,opacity:1,keys:[],brightness:0,contrast:1,saturation:1,fx:''}
 const layers=[
  {...base,uid:'v',kind:'video',id:film,at:.2,duration:1,x:.25,y:.3,scale:.3},
  {...base,uid:'p',kind:'image',id:pic,at:0,duration:1.2,x:.35,y:.45,scale:.3,opacity:.5},
  // The adjustment lies on the video only: inside a compound it changes nothing but the compound's own picture.
  {...base,uid:'a',kind:'adjust',at:.2,duration:1,brightness:.15,area:{shape:'rect',tall:1},x:.2,y:.3,scale:.15},
  {...base,uid:'t',kind:'text',text:'CHỮ CÓ BÓNG',at:0,duration:1.2,x:.6,y:.75,scale:.12,color:'#ffd020',shadow:{color:'#000000',opacity:.6,distance:.08,blur:.06,angle:45}}]
 const opt={ratio:'16:9',resolution:720,fps:30}
 const job=Compound.plan(layers,undefined,uids('v','p','a','t'))
 assert.equal(job.error,undefined)
 const made=await task({mode:'compound',layers:job.layers,opt,duration:job.length},{gpu:false})
 assert.deepEqual([made.w,made.h,made.alpha,made.a,made.video],[1280,720,true,true,true])
 assert.match(made.id,/^[a-f0-9-]{36}\.webm$/)
 assert.ok(Math.abs(made.len-1.2)<.05,'length '+made.len)
 assert.ok(fs.existsSync(media(made.id)+'.jpg'))
 const frame=async(file,time,fmt='rgb24',decoder=[])=>{
  await ff([...decoder,'-i',file,'-vf','select=gte(t\\,'+(time-.001)+')','-frames:v','1','-pix_fmt',fmt,'-f','rawvideo','frame.raw'],home)
  return fs.readFileSync(path.join(home,'frame.raw'))
 }
 // Outside the layers nothing is left.
 const baked=await frame(media(made.id),.5,'rgba',['-c:v','libvpx-vp9'])
 const alpha=(x,y)=>baked[4*(y*1280+x)+3]
 assert.deepEqual([alpha(5,5),alpha(1270,10),alpha(1100,300),alpha(10,710)],[0,0,0,0])
 assert.ok(Math.abs(alpha(250,200)-255)<4,'the video is solid')
 assert.ok(Math.abs(alpha(590,324)-128)<8,'half see-through: '+alpha(590,324))
 const clips=[{id:back,start:0,end:1.5,volume:1}]
 const render=async list=>{
  const names=await task({mode:'merge',clips,opt:{...opt,multitrack:true,layers:list}},{gpu:false})
  return path.join(home,'Renders',names[0])
 }
 const clip=Compound.close(layers,job,made.id,1.5,()=>'clip').layers[0]
 const separate=await render(layers),together=await render([clip])
 for(const time of [.1,.5,1.1,1.4]){
  const a=await frame(separate,time),b=await frame(together,time)
  let sum=0,far=0
  for(let i=0;i<a.length;i++){
   const d=Math.abs(a[i]-b[i])
   sum+=d
   if(d>24)far++
  }
  assert.ok(sum/a.length<1.2,'mean difference '+sum/a.length+' at '+time)
  // Only single pixels at hard edges, where colour is stored at half size.
  assert.ok(far/a.length<.002,'far pixels '+far/a.length+' at '+time)
  // Inside and on the soft edge of the half see-through picture, over the coloured video.
  for(const [x,y] of [[300,324],[420,324],[520,380],[600,380],[200,200]])for(let c=0;c<3;c++){
   const i=3*(y*1280+x)+c
   assert.ok(Math.abs(a[i]-b[i])<=7,'pixel '+[x,y,c,time]+': '+a[i]+' and '+b[i])
  }
 }
 const loud=async file=>{
  await ff(['-i',file,'-vn','-ac','1','-ar','8000','-f','s16le','sound.raw'],home)
  const data=fs.readFileSync(path.join(home,'sound.raw'))
  return [0,.1,.6,1.3].map(t=>{
   let sum=0
   for(let i=0;i<800;i++)sum+=data.readInt16LE(2*(Math.round(t*8000)+i))**2
   return Math.sqrt(sum/800)
  })
 }
 const one=await loud(separate),two=await loud(together)
 assert.ok(one[2]>1000&&one[0]<100,'the sound of the video is there: '+one)
 one.forEach((v,i)=>assert.ok(Math.abs(v-two[i])<v*.1+100,'sound '+one+' and '+two))
 // A compound inside a compound is drawn like any video.
 const outer=Compound.plan([clip],undefined,uids(clip.uid))
 const nested=await task({mode:'compound',layers:outer.layers,opt,duration:outer.length},{gpu:false})
 const again=await frame(media(nested.id),.5,'rgba',['-c:v','libvpx-vp9'])
 for(const [x,y] of [[5,5],[250,200],[520,380],[590,324]])for(let c=0;c<4;c++){
  const i=4*(y*1280+x)+c
  if(c===3||baked[i+3-c]>20)assert.ok(Math.abs(again[i]-baked[i])<=8,'nested '+[x,y,c]+': '+baked[i]+' and '+again[i])
 }
 // Nothing to hear is still a file with silence. Sizes, turns and strengths that change over time also work.
 const moving={...layers[1],at:0,opacity:1,keys:[{t:0,scale:.2,rotation:0},{t:.5,scale:.4,rotation:40}],shadow:.5,radius:.1}
 const tint={...base,uid:'j',kind:'adjust',at:0,duration:.5,fx:'mono',keys:[{t:0,opacity:0},{t:.5,opacity:1}]}
 const quiet=await task({mode:'compound',layers:[moving,tint],opt,duration:.5},{gpu:false})
 assert.equal((await probe(media(quiet.id))).a,true)
 const last=await frame(media(quiet.id),.46,'rgba',['-c:v','libvpx-vp9']),at=(x,y)=>[...last.subarray(4*(y*1280+x),4*(y*1280+x)+4)]
 assert.equal(at(5,5)[3],0,'the adjustment leaves what is see-through')
 const [r,g,bl,al]=at(448,324)
 assert.ok(al>200&&Math.abs(r-g)<30&&Math.abs(g-bl)<30,'greyed: '+[r,g,bl,al])
 for(const [spec,message] of [[{layers:'x'},/không hợp lệ/],[{layers:[null]},/không hợp lệ/],[{layers:[layers[1]],duration:'1[x];movie=/etc/passwd'},/Thời lượng/],
  [{layers:[{...layers[1],blend:'screen'}]},/hòa trộn/],[{layers:[{...layers[1],id:'../../x.png'}]},/không hợp lệ/],[{layers:[{...layers[1],kind:'exe'}]},/Loại lớp/]])
  await assert.rejects(task({mode:'compound',opt,duration:1,...spec},{gpu:false}),message)
 assert.deepEqual(fs.readdirSync(home).filter(n=>n.startsWith('tmp-')),[])
})

test('a compound starts on a frame, so that its layers keep the frames they are shown on',()=>{
 for(const fps of [24,25,30,60]){
  const rows=[layer('a','image',1+.9/fps,1),layer('b','image',1.5+.05/fps,1)],job=Compound.plan(rows,undefined,uids('a','b'),fps)
  assert.ok(Math.abs(job.start*fps-Math.round(job.start*fps))<1e-6&&job.start<=rows[0].at&&rows[0].at-job.start<1/fps)
  rows.forEach((l,i)=>assert.ok(Math.abs(job.start+job.layers[i].at-l.at)<1e-9))
  assert.ok(Math.abs(Compound.plan([layer('c','image',7/fps,1)],undefined,uids('c'),fps).start*fps-7)<1e-6)
 }
})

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

test('flashes are refused, everything else is not; used media and hostile input',()=>{
 const flash=layer('j','adjust',0,1,{act:{type:'flash'}})
 assert.match(Compound.refusal([layer('a','video',0,1),flash]),/Chớp sáng/)
 assert.equal(Compound.refusal([{...flash,hidden:true}]),'')
 assert.equal(Compound.refusal([{...flash,area:{shape:'rect'}}]),'','an area does not flash')
 for(const type of Object.keys(require('../src/shared/moves.js').types))if(type!=='flash')assert.equal(Compound.refusal([layer('j','adjust',0,1,{act:{type}})]),'')
 assert.equal(Compound.refusal([layer('a','video',0,1,{blend:'screen'}),layer('j','adjust',0,1,{mosaic:.5,area:{shape:'rect'}}),layer('k','adjust',0,1,{blur:.5,sharpen:.5,vignette:1})]),'')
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
  [{layers:[layers[1],{...base,kind:'adjust',at:0,duration:1,act:{type:'flash',power:1}}]},/Chớp sáng/],[{layers:[{...layers[1],id:'../../x.png'}]},/không hợp lệ/],[{layers:[{...layers[1],kind:'exe'}]},/Loại lớp/]])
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

// Small pictures drawn without loss, on a see-through canvas and on a coloured video.
const W=320,H=180,TIME=.4
const Look=require('../src/shared/look.js')
const flat={at:0,duration:TIME,opacity:1,keys:[],x:.5,y:.5,rotation:0,brightness:0,contrast:1,saturation:1,fx:''}
const adjust=more=>({...flat,kind:'adjust',...more})
const BLUE=[32,96,192],CREAM=[230,220,200]
let pictures
async function small(){
 if(pictures)return pictures
 const {media,ff}=require('../src/server/engine.cjs'),composite=require('../src/server/composite.cjs')
 const full=randomUUID()+'.png',soft=randomUUID()+'.png'
 // Detail all over, and one that goes from see-through to solid and then ends hard.
 await ff(['-f','lavfi','-i','color=0x4060a0:s=320x180,format=gbrp,geq=r=40+X/2:g=60+Y:b=200-X/2,drawbox=x=40:y=30:w=60:h=80:c=0xc08030:t=fill','-frames:v','1',media(full)])
 await ff(['-f','lavfi','-i','color=0xd06030:s=160x96,format=rgba,geq=r=r(X\\,Y):g=60+X/2:b=b(X\\,Y):a=if(lt(X\\,80)\\,X*3.2\\,255)','-frames:v','1',media(soft)])
 const draw=async(layers,base,filter,fmt,more)=>{
  const dir=fs.mkdtempSync(path.join(home,'small-'))
  if(filter)await ff(['-f','lavfi','-i',filter+':s='+W+'x'+H+':r=30:d='+TIME,'-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t',String(TIME),'-c:v','libx264','-qp','0','-pix_fmt','yuv420p','-c:a','aac','base.mp4'],dir)
  await composite({layers,w:W,h:H,fps:30,total:TIME,dir,j:{gpu:false},ff,media,probe:async()=>({len:5,a:false,video:true,image:true,alpha:true}),...more})
  await ff(['-i',more.alpha?'done.mkv':'done.mp4','-pix_fmt',fmt,'-f','rawvideo','all.raw'],dir)
  const all=fs.readFileSync(path.join(dir,'all.raw')),size=W*H*(fmt==='rgba'?4:3)
  return n=>all.subarray(n*size,n*size+size)
 }
 return pictures={
  back:{...flat,kind:'image',id:full,scale:1},one:{...flat,kind:'image',id:soft,x:.45},two:{...flat,kind:'image',id:soft,scale:.35,x:.65,y:.6},
  direct:(layers,[r,g,b])=>draw(layers,0,'color=c=0x'+[r,g,b].map(v=>v.toString(16).padStart(2,'0')).join(''),'rgb24',{choice:{cpu:['-c:v','libx264','-qp','0'],audio:'160k',tag:[]}}),
  baked:layers=>draw(layers,0,'','rgba',{base:['-f','lavfi','-i','color=black@0:s='+W+'x'+H+':r=30:d='+TIME+',format=gbrap[out0];anullsrc=r=48000:cl=stereo,atrim=duration='+TIME+'[out1]'],alpha:['-c:v','ffv1','-pix_fmt','bgra','-c:a','pcm_s16le','done.mkv']})
 }
}
const over=(p,colour)=>Uint8Array.from({length:W*H*3},(_,i)=>{const n=(i/3|0)*4,a=p[n+3]/255;return Math.round(p[n+i%3]*a+colour[i%3]*(1-a))})
// The mean difference, and the share of values that are far off: single pixels at hard edges, where the export of a
// video stores colour at half size.
function near(a,b,mean,far,name){
 let sum=0,off=0
 for(let i=0;i<a.length;i++){const d=Math.abs(a[i]-b[i]);sum+=d;if(d>24)off++}
 assert.ok(sum/a.length<mean&&off/a.length<far,name+': mean '+(sum/a.length).toFixed(2)+', far '+(100*off/a.length).toFixed(2)+'%')
}
// The formulas of the W3C, for values from 0 to 1.
const mixes={
 multiply:(b,s)=>b*s,screen:(b,s)=>b+s-b*s,darken:Math.min,lighten:Math.max,add:(b,s)=>Math.min(1,b+s),difference:(b,s)=>Math.abs(b-s),
 hardlight:(b,s)=>s<=.5?2*b*s:1-2*(1-b)*(1-s),overlay:(b,s)=>b<=.5?2*b*s:1-2*(1-b)*(1-s)
}

test('blend modes in a compound: as in an export over solid layers, by the formula where it is see-through',{timeout:200000},async()=>{
 const {back,one,two,direct,baked}=await small(),below=(await baked([one]))(3),above=(await baked([two]))(3)
 for(const blend of Object.keys(Look.blends).filter(Boolean)){
  near(over((await baked([back,{...one,blend}]))(3),BLUE),(await direct([back,{...one,blend}],BLUE))(3),2.3,.001,blend+' over a solid layer')
  // One small layer lies half on the other and half on nothing.
  const made=(await baked([one,{...two,blend}]))(3)
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   const i=4*(y*W+x),ab=below[i+3]/255,as=above[i+3]/255,ao=as+ab*(1-as)
   assert.ok(Math.abs(made[i+3]-255*ao)<=2,blend+' alpha at '+[x,y])
   if(!mixes[blend]||ao<.2)continue
   for(let c=0;c<3;c++){
    const b=below[i+c]/255,s=above[i+c]/255,want=(as*((1-ab)*s+ab*mixes[blend](b,s))+(1-as)*ab*b)*255
    assert.ok(Math.abs(made[i+c]*ao-want)<=5,blend+' at '+[x,y,c]+': '+made[i+c]*ao+' want '+want)
   }
  }
 }
 // With everything else that a layer can have, and once more on top of itself.
 const rich={blend:'screen',chroma:{color:'#00ff00',similarity:.1,smooth:.05},border:{w:.03,color:'#ffffff'},shadow:.5,radius:.1,mask:{type:'rect',w:.9,h:.9},rotation:10,tone:{wheels:{shadows:[.3,.1,-.2,.1]}},toneMask:{type:'circle'},blur:.02,keys:[{t:0,scale:.3,opacity:.4},{t:TIME,scale:.5,opacity:1}]}
 near(over((await baked([back,{...one,...rich},{...two,...rich}]))(5),BLUE),(await direct([back,{...one,...rich},{...two,...rich}],BLUE))(5),2.6,.01,'a rich layer')
})

test('blur, mosaic, sharpening and movement in a compound look like the same over any even background',{timeout:200000},async()=>{
 const {back,one,direct,baked}=await small(),area={shape:'circle',tall:1,feather:.3}
 // An odd side of the squares would shift the colours of a normal export, which stores them at half size.
 for(const size of [W,480,720,1080,1920])for(let n=0;n<=100;n++)assert.equal(Look.tile(n/100,size)%2,0)
 for(const [name,more] of Object.entries({
  mosaic:{mosaic:.35},blur:{blur:.3},sharpen:{sharpen:.35},'mosaic in an area':{mosaic:.35,area,scale:.3},'half a blur':{blur:.3,opacity:.5},
  'a blur that grows':{blur:.4,fx:'warm',keys:[{t:0,opacity:0},{t:TIME,opacity:1}]},'a sharp area that moves':{sharpen:.6,area,scale:.3,keys:[{t:0,x:.3},{t:TIME,x:.6}]},
  shake:{act:{type:'shake',power:.8}},pulse:{act:{type:'pulse',power:.8}},zoom:{act:{type:'zoom',power:.8}},swing:{act:{type:'swing',power:.8}}
 })){
  // From the third frame on, so that the frames before show that nothing happens there.
  const l=adjust({at:.1,duration:.3,...more}),solid=await baked([back,l]),shown=await baked([one,l]),still=await baked([one])
  assert.deepEqual(shown(1),still(1),name+' before its time')
  const there=await direct([back,l],BLUE)
  for(const n of [4,10])near(over(solid(n),BLUE),there(n),2.4,.01,name+' over a solid layer '+n)
  for(const colour of [BLUE,CREAM]){
   const want=await direct([one,l],colour)
   for(const n of [4,10])near(over(shown(n),colour),want(n),2.6,.013,name+' over '+colour+' '+n)
  }
  assert.ok(Buffer.compare(shown(10),still(10)),name+' does something')
 }
 // The soft edge of a blur is one in the alpha, and its colour is that of the picture up to the end.
 const p=(await baked([one,adjust({blur:.3})]))(5),at=(x,y)=>[...p.subarray(4*(y*W+x),4*(y*W+x)+4)],edge=[...Array(30).keys()].map(k=>at(209+k,90))
 assert.ok(edge.filter(c=>c[3]>30&&c[3]<225).length>4,'soft '+edge.map(c=>c[3]))
 for(const [r,g,b,a] of edge)if(a>30)assert.ok(r>195&&g>110&&b<60,'no dark fringe '+[r,g,b,a])
})

test('colours that part, grain, tape and dark corners in a compound keep to what is there',{timeout:200000},async()=>{
 const {back,one,direct,baked}=await small(),plain=(await baked([one]))(5)
 for(const [name,more,mean] of [['rgb',{act:{type:'rgb',power:.8}},2.3],['glitch',{act:{type:'glitch',power:.8}},2.8],['grain',{act:{type:'grain',power:.8}},2.3],['vhs',{act:{type:'vhs',power:.8}},9],['vignette',{vignette:.8},2.3]]){
  const l=adjust(more),solid=await baked([back,l]),there=await direct([back,l],BLUE)
  for(const n of [1,5])near(over(solid(n),BLUE),there(n),mean,.012,name+' over a solid layer '+n)
  const p=(await baked([one,l]))(5)
  assert.ok(Buffer.compare(p,plain),name+' does something')
  if(['grain','vignette'].includes(name))for(let i=3;i<p.length;i+=4)assert.equal(p[i],plain[i],name+' leaves the alpha')
  assert.equal(p[3],0)
 }
 // The hard right edge of the picture: red goes on there alone, so what is behind shows through and gets redder.
 const l=adjust({act:{type:'rgb',power:1}}),p=(await baked([one,l]))(5)
 for(const colour of [BLUE,CREAM]){
  const made=over(p,colour),want=(await direct([one,l],colour))(5)
  near(made,want,3,.02,'parted over '+colour)
  const [r,g,b]=made.subarray(3*(90*W+210),3*(90*W+210)+3)
  assert.ok(r-g>colour[0]-colour[1]+20,'red edge over '+colour+': '+[r,g,b])
 }
})

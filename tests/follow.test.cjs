'use strict'
// Following an object: the search in the frames against known paths, the keys made from it, and a whole job on
// real video with cuts and speed.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto')
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-follow-'))
const {media,ff,task,out}=require('../src/server/engine.cjs')
const {follow,parts,Frame}=require('../src/server/follow.cjs')
const Follow=require('../src/shared/follow.js'),Motion=require('../src/shared/motion.js'),Auto=require('../src/shared/auto.js')
test.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))
const W=384,H=216
let seed=7
const random=()=>(seed=(seed*16807)%2147483647)/2147483647
// Smooth random detail, as in filmed pictures.
function texture(w,h,cell){
 const cw=Math.ceil(w/cell)+2,ch=Math.ceil(h/cell)+2,grid=Array.from({length:cw*ch},()=>random()*255)
 return (x,y)=>{
  x=Math.max(0,Math.min(w,x))/cell;y=Math.max(0,Math.min(h,y))/cell
  const i=x|0,j=y|0,u=x-i,v=y-j
  return (grid[j*cw+i]*(1-u)+grid[j*cw+i+1]*u)*(1-v)+(grid[(j+1)*cw+i]*(1-u)+grid[(j+1)*cw+i+1]*u)*v
 }
}
const back=texture(W,H,14),thing=texture(60,60,7)
// A round object of 44 pixels at path(i)={x,y,s,hidden,dim}, over still detail with grain.
function scene(at){
 return i=>{
  const {x,y,s=1,hidden,dim=1,cut}=at(i),data=new Uint8Array(W*H)
  for(let b=0,k=0;b<H;b++)for(let a=0;a<W;a++,k++){
   const u=(a-x)/s,v=(b-y)/s,inside=!hidden&&u*u+v*v<22*22
   data[k]=Math.max(0,Math.min(255,(cut?255-back(W-a,H-b):inside?thing(u+30,v+30):back(a,b))*dim+(random()-.5)*10))
  }
  return new Frame(data,W,H)
 }
}
async function errors(at,count,start,limit,label,sizes=.05){
 const p=at(start),rows=await follow(scene(at),count,start,{x:p.x,y:p.y,w:40,h:40})
 let worst=0
 for(const [i,x,y,s] of rows){
  const want=at(i);if(want.hidden)continue
  worst=Math.max(worst,Math.hypot(x-want.x,y-want.y))
  assert.ok(Math.abs(s/((want.s||1)/(p.s||1))-1)<sizes,label+' size '+s+' at '+i+' want '+(want.s||1)/(p.s||1))
 }
 assert.ok(worst<limit,label+' off by '+worst)
 return rows
}

test('the object is found in both directions, through light, size and fast movement',async()=>{
 const wave=i=>({x:190+110*Math.sin(i/14),y:105+55*Math.cos(i/19)})
 assert.equal((await errors(wave,120,50,1,'wave')).length,120)
 assert.equal((await errors(i=>({...wave(i),dim:.65+.35*Math.cos(i/12)}),90,0,1.2,'light')).length,90)
 assert.equal((await errors(i=>({x:120+i,y:110,s:1+.012*i}),80,0,2,'growing')).length,80)
 assert.equal((await errors(i=>({x:40+i*9,y:60+i*2}),35,17,1.5,'fast')).length,35)
 // A still object does not wander off.
 assert.equal((await errors(()=>({x:200,y:100}),300,0,.5,'still')).length,300)
})

test('a short gap is bridged and following ends when the object is gone or the scene changes',async()=>{
 const move=i=>({x:80+i*2,y:100})
 const bridged=await errors(i=>({...move(i),hidden:i>=30&&i<42}),100,0,2,'gap',.1)
 assert.ok(bridged.some(r=>r[0]>90)&&!bridged.some(r=>r[0]>=32&&r[0]<41),'gap '+bridged.map(r=>r[0]))
 const gone=await errors(i=>({...move(i),hidden:i>=50}),130,0,2,'gone')
 assert.ok(gone.at(-1)[0]>=48&&gone.at(-1)[0]<=51,'last '+gone.at(-1)[0])
 const cut=await errors(i=>({...move(i),hidden:i>=50,cut:i>=50}),130,0,2,'cut')
 assert.ok(cut.at(-1)[0]<=51,'last '+cut.at(-1)[0])
 await assert.rejects(follow(()=>new Frame(new Uint8Array(W*H).fill(90),W,H),10,0,{x:100,y:100,w:40,h:40}),/quá trơn/)
 // Along a straight edge nothing tells one place from the next.
 const pole=new Frame(Uint8Array.from({length:W*H},(_,k)=>Math.abs(k%W-100)<8?220:40),W,H)
 await assert.rejects(follow(()=>pole,10,0,{x:100,y:100,w:40,h:40}),/chỉ có cạnh thẳng/)
 const job={cancel:true}
 await assert.rejects(follow(scene(move),10,0,{x:80,y:100,w:40,h:40},job),/Đã hủy/)
})

const layer=extra=>({uid:'a',kind:'text',text:'Chữ',at:3,duration:4,x:.5,y:.3,scale:.1,rotation:10,opacity:.8,keys:[],...extra})
const samples=Array.from({length:120},(_,i)=>[i/30,.4+.2*Math.sin(i/20),.5+.1*Math.cos(i/25),1+i/240])

test('keys keep the distance to the object, stay few and leave turning and opacity alone',()=>{
 const l=layer(),keys=Follow.keys(l,samples,2)
 assert.ok(keys.length>4&&keys.length<40,String(keys.length))
 const moved={...l,keys},from=samples[60]
 for(const [t,x,y] of samples){
  const p=Motion.pose(moved,t)
  assert.ok(Math.abs(p.x-(l.x+x-from[1]))<.003&&Math.abs(p.y-(l.y+y-from[2]))<.003,'at '+t)
  assert.ok(Math.abs(p.scale-.1)<1e-9&&p.rotation===10&&Math.abs(p.opacity-.8)<1e-9)
 }
 // With the size, the distance grows as well.
 const sized={...l,keys:Follow.keys(l,samples,0,true)},p=Motion.pose(sized,3.5),k=samples[105][3]
 assert.ok(Math.abs(p.scale-.1*k)<.002&&Math.abs(p.y-(samples[105][2]+(.3-samples[0][2])*k))<.004)
 // Keys the layer had still fade it.
 const faded=layer({keys:[{t:0,x:.1,y:.1,scale:.1,rotation:0,opacity:0},{t:4,x:.9,y:.9,scale:.1,rotation:0,opacity:1}]})
 faded.keys=Follow.keys(faded,samples,2)
 assert.ok(Math.abs(Motion.pose(faded,1).opacity-.25)<.01)
 assert.ok(Math.abs(Motion.pose(faded,1).x-Motion.pose(faded,2).x-(samples[30][1]-samples[60][1]))<.004)
 // A trembling path never makes more keys than allowed, and the layer never leaves the frame.
 const wild=Array.from({length:3600},(_,i)=>[i/30,random(),random(),.2+random()*3])
 const many=Follow.keys(layer({duration:120}),wild,0,true)
 assert.ok(many.length<=Follow.MOST&&many.every(k=>k.x>=0&&k.x<=1&&k.y>=0&&k.y<=1&&k.scale<=.3))
 assert.equal(Follow.keys(l,samples.slice(0,1),0),null)
 const still=layer({keys,follow:true});Follow.stop(still,2)
 assert.deepEqual([still.keys.length,'follow' in still,Math.abs(still.x-.5)<.004],[0,false,true])
})

test('only the clips and seconds that are needed are drawn, and their place on the timeline is right',()=>{
 const opt={ratio:'16:9'},c=(start,end,more)=>({id:'x',start,end,...more})
 const long=parts([c(0,10),c(100,3700,{speed:2}),c(0,5)],opt,1000,1004)
 assert.equal(long.clips.length,1);assert.equal(long.index,1)
 const [clip]=long.clips,at=t=>clip.start+(t-long.at)*2
 assert.ok(clip.end-clip.start<12&&Math.abs(at(1000)-(100+(1000-10)*2))<1e-6,JSON.stringify(long))
 assert.ok(clip.end>=100+(1004-10)*2)
 // A clip that is planned as a whole stays whole.
 const cut=parts([c(0,60,{removed:[[1,3]]})],opt,30,32)
 assert.deepEqual([cut.at,cut.clips[0].start,cut.clips[0].end],[0,0,60])
 // The clip before still shows in a transition.
 const list=[c(0,10,{trans:{type:'fade',duration:1}}),c(0,10)],two=parts(list,opt,10.2,12)
 assert.equal(two.clips.length,2)
 assert.ok(Math.abs(two.at+Auto.plan(two.clips[0],opt,0).length-10)<.05)
 assert.throws(()=>parts([c(0,5)],opt,9,10),/ngoài video/)
})

test('a job follows real video through cuts and speed, and leaves nothing behind',async()=>{
 const id=randomUUID()+'.mp4'
 // A badge of 90 pixels with detail in both directions.
 const badge=path.join(home,'badge.png')
 await ff(['-f','lavfi','-i',"nullsrc=s=9x9,geq=lum='mod(X*X*37+Y*Y*53+X*Y*91+X*17+Y*29,251)':cb=128:cr=128,scale=90:90:flags=bicubic",'-frames:v','1',badge])
 await ff(['-f','lavfi','-i','color=c=0x304050:s=640x360:r=30:d=12,noise=alls=12:allf=t','-i',badge,'-filter_complex',"[0][1]overlay=x='20+45*t':y='100+60*sin(t)'[v]",'-map','[v]','-c:v','libx264','-pix_fmt','yuv420p',media(id)])
 const place=s=>({x:(20+45*s+45)/640,y:(100+60*Math.sin(s)+45)/360})
 const clips=[{id,start:0,end:3,volume:1,title:'TIÊU ĐỀ',lines:[{s:0,e:3,t:'chữ che hình'}]},{id,start:1,end:11,volume:1,speed:2,removed:[[4,6]],lines:[]}]
 const from=4,to=6.5,at=5,source=t=>{const k=1+(t-3)*2;return k<4?k:k+2},start=place(source(at))
 const result=await task({mode:'follow',clips,opt:{ratio:'16:9',music:'gone.mp3',fade:true,loudness:-14},box:{...start,w:.13,h:.23},at,from,to},{})
 assert.equal(result.start,1);assert.equal(result.length,2.5)
 let worst=0
 for(const [t,x,y] of result.samples){
  // At the cut the badge jumps; the frame before or after may be shown there.
  const off=[0,-1/30,1/30].map(d=>place(source(from+t+d))).map(want=>Math.hypot((x-want.x)*640,(y-want.y)*360))
  worst=Math.max(worst,Math.abs(from+t-4.5)<.04?Math.min(...off):off[0])
 }
 assert.ok(result.samples.length>70,'rows '+result.samples.length)
 // At double speed one frame is up to four pixels of movement, and the drawn frame may be the one next to it.
 assert.ok(worst<8,'off by '+worst+' pixels of 640')
 assert.deepEqual(fs.readdirSync(home).filter(f=>f.startsWith('tmp-')||f==='Preview.mp4'),[])
 for(const bad of [{box:{x:.5}},{at:9},{to:200}])await assert.rejects(task({mode:'follow',clips,opt:{ratio:'16:9'},box:{...start,w:.1,h:.1},at,from,to,...bad},{}))
})

test('a layer with as many keys as allowed still exports, in the places the preview shows',async()=>{
 const id=randomUUID()+'.mp4',image=randomUUID()+'.png'
 await ff(['-f','lavfi','-i','color=black:s=320x180:r=30:d=8','-c:v','libx264','-pix_fmt','yuv420p',media(id)])
 await ff(['-f','lavfi','-i','color=white:s=40x40','-frames:v','1',media(image)])
 const l={uid:'i',kind:'image',id:image,at:0,duration:8,x:.5,y:.5,scale:.1,rotation:0,opacity:1,speed:1,volume:1,offset:0,fx:'',transition:'',brightness:0,contrast:1,saturation:1}
 l.keys=Array.from({length:Follow.MOST},(_,i)=>({t:i*8/(Follow.MOST-1),x:.5+.3*Math.sin(i/9),y:.5+.25*Math.cos(i/11),scale:.1+.03*Math.sin(i/7),rotation:0,opacity:1}))
 const [f]=await task({mode:'merge',clips:[{id,start:0,end:8,volume:1,title:'',lines:[]}],opt:{ratio:'16:9',resolution:480,layers:[l],multitrack:true}},{})
 const dir=fs.mkdtempSync(path.join(home,'read-'))
 for(const t of [1,3.7,6.5]){
  await ff(['-ss',String(t),'-i',path.join(out,f),'-frames:v','1','-vf','scale=320:180','-pix_fmt','gray','-f','rawvideo','f.raw'],dir)
  const b=fs.readFileSync(path.join(dir,'f.raw'));let x=0,y=0,n=0
  b.forEach((v,i)=>{if(v>128){x+=i%320;y+=i/320|0;n++}})
  const p=Motion.pose(l,t)
  assert.ok(n&&Math.abs(x/n/320-p.x)<.02&&Math.abs(y/n/180-p.y)<.03,[t,x/n/320,p.x,y/n/180,p.y].join(' '))
 }
})

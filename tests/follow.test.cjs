'use strict'
// Following an object: the search in the frames against known paths, the keys made from it, and a whole job on
// real video with cuts and speed.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto')
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-follow-'))
const {media,ff,task,out}=require('../src/server/engine.cjs')
const {follow,parts,Frame}=require('../src/server/follow.cjs')
const Follow=require('../src/shared/follow.js'),Motion=require('../src/shared/motion.js'),Auto=require('../src/shared/auto.js')
const Edits=require('../src/shared/edits.js'),{retime}=require('../src/shared/inspector.js'),{cutAt,compatible}=require('../src/shared/timeline.js')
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
// A round object of 44 pixels at path(i)={x,y,s,a,hidden,dim}, over still detail with grain. a is its angle in degrees.
function scene(at){
 return i=>{
  const {x,y,s=1,a:angle=0,hidden,dim=1,cut}=at(i),data=new Uint8Array(W*H),cos=Math.cos(angle*Math.PI/180),sin=Math.sin(angle*Math.PI/180)
  for(let b=0,k=0;b<H;b++)for(let a=0;a<W;a++,k++){
   const p=(a-x)/s,q=(b-y)/s,u=p*cos+q*sin,v=q*cos-p*sin,inside=!hidden&&u*u+v*v<22*22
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
 // What is behind the object is not taken for it, even when the search finds something a little alike.
 let late=0
 for(let q=0;q<8;q++){
  seed=1000*q+101
  const wall=texture(W,H,10),own=texture(60,60,7),x=100+q*24,y=70+q*9
  const read=i=>{
   const data=new Uint8Array(W*H)
   for(let b=0,k=0;b<H;b++)for(let a=0;a<W;a++,k++)data[k]=Math.max(0,Math.min(255,(i<20&&(a-x)**2+(b-y)**2<484?own(a-x+30,b-y+30):wall(a,b))+(random()-.5)*10))
   return new Frame(data,W,H)
  }
  late+=(await follow(read,60,0,{x,y,w:40,h:40})).filter(row=>row[0]>=20).length
 }
 assert.equal(late,0)
 // Something sliding over the object is not learned as the object.
 for(let q=0;q<4;q++){
  seed=[1077,2077,6077,28077][q]
  const wall=texture(W,H,14),own=texture(60,60,7),mask=texture(60,60,9),X=i=>90+1.4*i,y=90
  const read=i=>{
   const cover=Math.max(0,Math.min(1,(i-20)/36)),data=new Uint8Array(W*H)
   for(let b=0,k=0;b<H;b++)for(let a=0;a<W;a++,k++){
    const u=a-X(i),v=b-y,c=u*u+v*v<484?((u+22)/44<cover?mask:own)(u+30,v+30):wall(a,b)
    data[k]=Math.max(0,Math.min(255,c+(random()-.5)*8))
   }
   return new Frame(data,W,H)
  }
  const rows=await follow(read,100,0,{x:X(0),y,w:40,h:40})
  for(const [i,x,yy] of rows)assert.ok(Math.hypot(x-X(i),yy-y)<6,'covered '+q+' at '+i)
  assert.ok(rows.length>20&&rows.at(-1)[0]<90,'rows '+rows.at(-1)[0])
 }
 const job={cancel:true}
 await assert.rejects(follow(scene(move),10,0,{x:80,y:100,w:40,h:40},job),/Đã hủy/)
})

test('the angle of the object is found in both directions and over full turns, only when asked for',async()=>{
 const run=async(at,count,start)=>{
  const p=at(start),rows=await follow(scene(at),count,start,{x:p.x,y:p.y,w:40,h:40},{},()=>{},true)
  for(const [i,x,y,,a] of rows){
   const want=at(i);if(want.hidden)continue
   assert.ok(Math.abs(a-(want.a-p.a))<1,'angle '+a+' at '+i+' want '+(want.a-p.a))
   assert.ok(Math.hypot(x-want.x,y-want.y)<2,'place at '+i)
  }
  return rows
 }
 assert.equal((await run(i=>({x:190+90*Math.sin(i/14),y:105+50*Math.cos(i/19),a:50*Math.sin(i/9)}),90,40)).length,90)
 const wheel=await run(i=>({x:140+i,y:110,a:9*i}),90,30)
 assert.ok(wheel.length===90&&wheel.at(-1)[4]>530&&wheel[0][4]<-265)
 assert.equal((await run(i=>({x:200,y:100,a:-2*i,s:1+.006*i}),80,0)).length,80)
 const gap=await run(i=>({x:120+i,y:100,a:2*i,hidden:i>=30&&i<42}),90,0)
 assert.ok(gap.some(r=>r[0]>85)&&!gap.some(r=>r[0]>=32&&r[0]<41))
 const gone=await run(i=>({x:80+2*i,y:100,a:i,hidden:i>=50}),110,0)
 assert.ok(gone.at(-1)[0]>=48&&gone.at(-1)[0]<=51,'last '+gone.at(-1)[0])
 assert.ok((await follow(scene(()=>({x:200,y:100})),5,0,{x:200,y:100,w:40,h:40})).every(r=>r.length===4))
 // Rings look the same at every angle. Their place can still be followed.
 const rings=new Frame(Uint8Array.from({length:W*H},(_,k)=>128+90*Math.cos(Math.hypot(k%W-100,(k/W|0)-100)/2.5)),W,H),box={x:100.5,y:100.5,w:40,h:40}
 await assert.rejects(follow(()=>rings,5,0,box,{},()=>{},true),/tròn đều/)
 assert.equal((await follow(()=>rings,5,0,box)).length,5)
})

test('a plain ball has no angle, whatever is behind it, and an outline has one',async()=>{
 const run=(shape,spin,size,wall,turn=true)=>{
  const X=i=>90+1.8*i,Y=i=>100+20*Math.sin(i/15)
  const read=i=>{
   const data=new Uint8Array(W*H),c=Math.cos(spin*i*Math.PI/180),s=Math.sin(spin*i*Math.PI/180)
   for(let b=0,k=0;b<H;b++)for(let a=0;a<W;a++,k++){const p=a-X(i),q=b-Y(i);data[k]=Math.max(0,Math.min(255,(shape(p*c+q*s,q*c-p*s)?235:wall(a,b))+(random()-.5)*8))}
   return new Frame(data,W,H)
  }
  return follow(read,70,0,{x:X(0),y:Y(0),w:size,h:size},{},()=>{},turn)
 }
 const ball=(u,v)=>u*u+v*v<484,square=(u,v)=>Math.abs(u)<17&&Math.abs(v)<17
 let refused=0
 seed=7
 for(const [cell,amount] of [[14,1],[10,1],[7,.8],[14,.5],[10,.3]]){
  const some=texture(W,H,cell),wall=(a,b)=>128+(some(a,b)-128)*amount
  // Either it is refused, or the ball is lost at once and the user is told how far it went.
  for(const size of [50,56]){
   const rows=await run(ball,0,size,wall).catch(e=>{assert.match(e.message,/tròn đều/);refused++;return []})
   assert.ok(rows.length<=10,cell+' '+size+': '+rows.length)
  }
  assert.ok((await run(ball,0,50,wall,false)).length>50)
 }
 assert.ok(refused>=7,'refused '+refused)
 const some=texture(W,H,14),rows=await run(square,3,50,(a,b)=>128+(some(a,b)-128)*.4)
 assert.equal(rows.length,70);for(const [i,,,,a] of rows)assert.ok(Math.abs(a-3*i)<4,'square '+a+' at '+i)
})

test('a fast turning object is found again after it was hidden for a moment',async()=>{
 for(const speed of [4,6,8])for(const length of [8,12,20]){
  const at=i=>({x:120+i,y:100,a:speed*i,hidden:i>=30&&i<30+length}),rows=await follow(scene(at),80,0,{x:120,y:100,w:40,h:40},{},()=>{},true)
  assert.ok(rows.at(-1)[0]===79&&rows.length>=80-length-3,speed+' '+length+': '+rows.length+' to '+rows.at(-1)[0])
  for(const [i,,,,a] of rows)if(!at(i).hidden)assert.ok(Math.abs(a-speed*i)<2,'angle '+a+' at '+i)
 }
 // It does not come back: nothing else is taken for it.
 for(const speed of [2,5,8])assert.ok((await follow(scene(i=>({x:120+i,y:100,a:speed*i,hidden:i>=30})),110,0,{x:120,y:100,w:40,h:40},{},()=>{},true)).at(-1)[0]<=31)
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
 assert.ok(many.length<=Follow.most({duration:120})&&many.every(k=>k.x>=0&&k.x<=1&&k.y>=0&&k.y<=1&&k.scale<=.3))
 assert.equal(Follow.keys(l,samples.slice(0,1),0),null)
 const still=layer({keys,follow:true});Follow.stop(still,2)
 assert.deepEqual([still.keys.length,'follow' in still,Math.abs(still.x-.5)<.004],[0,false,true])
})

test('a layer turns with the object and around it, and its own angle comes back',()=>{
 const wide=16/9,path=Array.from({length:120},(_,i)=>[i/30,.5+.1*Math.sin(i/30),.5,1+i/240,-4*i]),rad=Math.PI/180
 const l=layer({x:.6,y:.45,keys:[{t:0,x:.6,y:.45,scale:.1,rotation:10,opacity:1},{t:4,x:.6,y:.45,scale:.1,rotation:50,opacity:1}]})
 for(const size of [false,true]){
  const followed={...l,follow:'turn',keys:Follow.keys(l,path,1,size,{},wide)}
  for(let i=0;i<120;i++){
   const [t,x,y,s,a]=path[i],turn=(a-path[30][4])*rad,k=size?s/path[30][3]:1,p=Motion.pose(followed,t)
   // In units of the height of the frame, where a turn keeps the distance.
   const dx=(.6-path[30][1])*wide,dy=-.05
   assert.ok(Math.abs((p.x-x)*wide-(dx*Math.cos(turn)-dy*Math.sin(turn))*k)<.006&&Math.abs(p.y-y-(dx*Math.sin(turn)+dy*Math.cos(turn))*k)<.006,'place at '+t)
   assert.ok(Math.abs(p.rotation-(10+10*t+a-path[30][4]))<1.5,'angle '+p.rotation+' at '+t)
  }
  // Stopping, following once more without turning, and a cut give the own angle back; what is seen at the time stays.
  const own=t=>10+10*t,seen=Motion.pose(followed,2).rotation
  const stopped=structuredClone(followed);Follow.stop(stopped,2)
  const again={...l,follow:true,keys:Follow.keys(followed,path,2)},cut=structuredClone({...followed,keys:Motion.cut(followed,1,4),duration:3});Follow.stop(cut,1)
  for(let t=0;t<=3;t+=.25){
   for(const x of [stopped,again])assert.ok(Math.abs(Motion.pose(x,t).rotation-(seen+own(t)-own(2)))<.05,'own angle at '+t)
   assert.ok(Math.abs(Motion.pose(cut,t).rotation-(seen+own(t+1)-own(2)))<.05,'cut at '+t)
  }
  assert.ok(![...stopped.keys,...again.keys].some(k=>'spin' in k))
  // Without keys of its own it is left as it is seen.
  const plain=layer();plain.keys=Follow.keys(plain,path,0,size,{},wide);const at2=Motion.pose(plain,2).rotation;Follow.stop(plain,2)
  assert.deepEqual([plain.keys.length,Math.abs(plain.rotation-at2+360*Math.round((at2-plain.rotation)/360))<1e-6&&Math.abs(plain.rotation)<=180,'spin' in plain],[0,true,false])
 }
 assert.equal('spin' in Edits.tidy([{...l,spin:3,keys:[]}])[0],false)
 // Paths without an angle, and layers that do not ask for it, are as before.
 assert.deepEqual(Follow.keys(l,path,1),Follow.keys(l,path.map(r=>r.slice(0,4)),1,false,{},wide).map(({spin,...k})=>k))
})

test('a gap in the path does not pull the layer off the object',()=>{
 for(const [step,from,to] of [[2/384,30,42],[4/384,30,60]]){
  const line=Array.from({length:80},(_,i)=>[+(i/30).toFixed(4),.05+step*i,.5,1]),gap=line.filter((_,i)=>i<from||i>=to)
  // The layer keeps its place at the playhead, also when that is next to the gap.
  for(const at of [0,from-1,to]){
   const l=layer({x:line[at][1],y:.5});l.keys=Follow.keys(l,gap,line[at][0])
   for(const [t,x] of gap)assert.ok(Math.abs(Motion.pose(l,t).x-x)<.003,at+' at '+t+' off by '+(Motion.pose(l,t).x-x))
  }
 }
})

test('eased and held turning, opacity and size go on as they were',()=>{
 for(const ease of ['','in','out','inout','hold']){
  const l=layer({keys:[{t:.5,x:.1,y:.1,scale:.05,rotation:0,opacity:0,ease},{t:2.5,x:.3,y:.1,scale:.2,rotation:90,opacity:1}]})
  const followed={...l,keys:Follow.keys(l,samples,2),follow:true},stopped=structuredClone(followed);Follow.stop(stopped,1)
  const grown={...l,keys:Follow.keys(l,samples,0,true),follow:'size'}
  for(let t=.01;t<4;t+=.05){
   const was=Motion.pose(l,t),now=Motion.pose(followed,t),after=Motion.pose(stopped,t)
   for(const p of [now,after])assert.ok(Math.abs(p.opacity-was.opacity)<.008&&Math.abs(p.rotation-was.rotation)<.7&&Math.abs(p.scale-was.scale)<.002,[ease,t,p.opacity,was.opacity].join(' '))
   const k=samples[Math.min(119,Math.round(t*30))][3]
   assert.ok(Math.abs(Motion.pose(grown,t).scale-was.scale*k)<.004,'size at '+t)
   assert.ok(Math.abs(after.x-Motion.pose(followed,1).x)<1e-5)
  }
 }
})

test('a jump on any frame stays a jump, whatever the path does there',()=>{
 for(let f=2;f<118;f++){
  const path=Array.from({length:120},(_,i)=>[+(i/30).toFixed(4),.3+.004*(i<=f?i:2*f-i),.5,1])
  const l=layer({keys:[{t:0,x:.3,y:.5,scale:.1,rotation:0,opacity:0,ease:'hold'},{t:f/30,x:.3,y:.5,scale:.1,rotation:0,opacity:1}]})
  const followed={...l,follow:true,keys:Follow.keys(l,path,0)},twice={...l,follow:true,keys:Follow.keys(followed,path,0)}
  for(const [t,want] of [[(f-.1)/30,0],[(f+.02)/30,1],[(f+1)/30,1]])for(const x of [followed,twice])assert.ok(Math.abs(Motion.pose(x,t).opacity-want)<1e-6,f+' at '+t)
 }
})

test('a size of its own comes back after a size from the object, through cuts too',()=>{
 const l=layer({keys:[{t:0,x:.5,y:.3,scale:.05,rotation:0,opacity:1},{t:2,x:.5,y:.3,scale:.15,rotation:0,opacity:1},{t:4,x:.5,y:.3,scale:.05,rotation:0,opacity:1}]})
 const grown={...l,follow:'size',keys:Follow.keys(l,samples,1,true)}
 const k=t=>samples[Math.min(119,Math.round(t*30))][3]/samples[30][3]
 const again={...l,follow:true,keys:Follow.keys(grown,samples,1)},stopped=structuredClone(grown);Follow.stop(stopped,1)
 const right=structuredClone({...grown,keys:Motion.cut(grown,1,4),duration:3});Follow.stop(right,0)
 for(let t=0;t<3.95;t+=.1){
  const was=Motion.pose(l,t).scale
  assert.ok(Math.abs(Motion.pose(grown,t).scale-was*k(t))<.002,'grown '+t)
  assert.ok(Math.abs(Motion.pose(again,t).scale-was)<.002&&Math.abs(Motion.pose(stopped,t).scale-was)<.002,'own '+t)
  if(t<2.95)assert.ok(Math.abs(Motion.pose(right,t).scale-Motion.pose(l,t+1).scale)<.002,'cut '+t)
 }
 assert.ok(![...again.keys,...stopped.keys].some(x=>'grow' in x)&&!('grow' in stopped))
 assert.equal('grow' in Edits.tidy([{...grown,grow:1.2,keys:[]}])[0],false)
})

test('long layers and layers with many keys stay on the object, or the user is told',()=>{
 for(const [duration,own] of [[20,30],[120,0],[120,60]]){
  const path=Array.from({length:duration*30},(_,i)=>[+(i/30).toFixed(4),.5+.2*Math.sin(i/30*2.1)+.05*Math.sin(i/30*7),.5+.15*Math.cos(i/30*1.7),1])
  const l=layer({duration,x:path[0][1],y:path[0][2],keys:Array.from({length:own},(_,i)=>({t:i*duration/own,x:path[0][1],y:path[0][2],scale:.1,rotation:0,opacity:i%2,ease:'inout'}))}),told={}
  const followed={...l,keys:Follow.keys(l,path,0,false,told)}
  for(let i=0;i<path.length;i+=7){const p=Motion.pose(followed,path[i][0]);assert.ok(Math.hypot(p.x-path[i][1],p.y-path[i][2])<told.off*1.5+.002,[duration,own,i].join(' '))}
  assert.ok(told.off<.006,duration+' off '+told.off)
 }
 const told={};Follow.keys(layer({duration:60}),Array.from({length:1800},(_,i)=>[i/30,random(),random(),1]),0,false,told)
 assert.ok(told.off>.006)
})

test('following again starts afresh: no size left from before, no pile of keys',()=>{
 const l=layer(),base=Motion.pose(l,0).scale
 l.keys=Follow.keys(l,samples,0,true);l.follow='size'
 assert.ok(Motion.pose(l,3.9).scale>base*1.4)
 const again={...l,keys:Follow.keys(l,samples,0,false),follow:true}
 for(const k of again.keys)assert.ok(Math.abs(k.scale-base)<.002)
 // The size seen at the playhead stays when following stops.
 const seen=Motion.pose(l,3).scale;Follow.stop(l,3)
 assert.deepEqual([l.keys.length,Math.abs(l.scale-seen)<1e-6],[0,true])
 const busy=layer({duration:120,follow:true})
 for(let i=0;i<4;i++){
  busy.keys=Follow.keys(busy,Array.from({length:3600},(_,i)=>[i/30,random(),random(),1]),60)
  assert.ok(busy.keys.length<=Follow.most(busy),'keys '+busy.keys.length)
 }
})

test('the mark of a followed layer ends with its path, and its speed leaves the path alone',()=>{
 const followed=layer({kind:'video',id:'v',offset:0,speed:1,at:0,follow:true});followed.keys=Follow.keys(followed,samples,0)
 assert.equal(Edits.tidy([followed])[0].follow,true)
 assert.equal('follow' in Edits.tidy([{...followed,keys:[]}])[0],false)
 let n=0
 const frozen=Edits.freeze([followed],'a',2,'still.png',60,()=>'n'+n++),image=frozen.layers.find(x=>x.kind==='image')
 assert.deepEqual([image.keys,'follow' in image],[[],false])
 for(const speed of [2,.5]){
  const l=structuredClone(followed);retime(l,speed,60)
  assert.equal(l.duration,4/speed)
  for(let t=0;t<=Math.min(4,l.duration);t+=.1)assert.ok(Math.abs(Motion.pose(l,t).x-Motion.pose(followed,t).x)<1e-6,speed+' at '+t)
 }
})

test('only the clips and seconds that are needed are drawn, and their place on the timeline is right',()=>{
 const opt={ratio:'16:9'},c=(start,end,more)=>({id:'x',start,end,...more})
 const long=parts([c(0,10),c(100,3700,{speed:2}),c(0,5)],opt,1000,1004)
 assert.equal(long.clips.length,1);assert.equal(long.index,1)
 const [clip]=long.clips,at=t=>clip.start+(t-long.at)*2
 assert.ok(clip.end-clip.start<12&&Math.abs(at(1000)-(100+(1000-10)*2))<1e-6,JSON.stringify(long))
 assert.ok(clip.end>=100+(1004-10)*2)
 // A clip stays whole where its zoom (here around 39 s) or an insert shows, and with a curve or a followed face.
 const span=(more,a,b,o=opt)=>{const cut=parts([c(0,60,more)],o,a,b);return [cut.at,cut.clips[0].start,cut.clips[0].end]}
 assert.deepEqual(span({auto:{zoom:true}},38,39),[0,0,60]);assert.deepEqual(span({auto:{zoom:true}},39.8,41),[0,0,60])
 assert.deepEqual(span({auto:{zoom:true}},30,32),[29.5,29.5,32.5])
 const rolls={roll:true,rolls:[{id:'y',name:'y',len:9}]},insert=Auto.plan(c(0,60),rolls,0).rolls
 assert.ok(insert.length);assert.deepEqual(span({auto:rolls},insert[0].s+.2,insert[0].e-.2),[0,0,60])
 assert.deepEqual(span({ramp:[{p:0,v:1},{p:1,v:1.5}]},30,32),[0,0,60])
 // Cuts of the user, silence and the first or last kept frame at a cut: every moment shows the same source frame.
 const quiet=Array.from({length:150},(_,i)=>[10+i*23.37,11.5+i*23.37])
 const from=(x,plan,t)=>{let k=Math.round(t*plan.speed*30);for(const g of plan.gaps)if(g.a<=k)k+=g.b-g.a;return x.start+k/30}
 for(const speed of [1,2,.85])for(const more of [{removed:[[100,130],[500,500.5]]},{quiet,auto:{silence:true}},{quiet,auto:{silence:true},removed:[[0,4],[700,1900],[3590,3600.02]]}]){
  const x=c(.02,3600.02,{speed,...more}),plan=Auto.plan(x,x.auto||opt,0)
  for(const at of [0,20,95/speed,100/speed,130/speed,700/speed,plan.length/2,plan.length-3]){
   const got=parts([x],opt,at,at+3),[clip]=got.clips,now=Auto.plan(clip,clip.auto||opt,0),label=JSON.stringify([speed,Object.keys(more),at,got])
   assert.ok(clip.end-clip.start<1300&&now.length<8,label)
   for(let t=0;t<2.95;t+=.1){
    // Along whole frames of the timeline, away from rounding.
    const f=Math.round((at+t-got.at)*30)/30
    if(f>=0&&f<now.length-.04)assert.ok(Math.abs(from(clip,now,f)-from(x,plan,got.at+f))<(speed===.85?.04:1e-4),t+' '+from(clip,now,f)+' '+from(x,plan,got.at+f)+' '+label)
   }
   assert.ok(got.at<=at&&got.at+now.length>=Math.min(at+3,plan.length)-1e-6,label)
  }
 }
 // Silence that was restored stays, a cut close to the end of a slow clip is no reason to refuse it, and the last
 // picture of a clip with cuts stands still in a transition however far away they are.
 const restored=c(0,60,{quiet:[[30,32]],auto:{silence:true}});restored.keep=Auto.plan(restored,restored.auto,0).proposals.map(x=>x.id)
 assert.equal(restored.keep.length,1)
 const [back]=parts([restored],opt,20,40).clips
 assert.ok(back.start>10&&!Auto.plan(back,back.auto,0).gaps.length)
 for(const speed of [.25,.4,1])for(let off=-1;off<3;off+=.1)for(const [x,y] of [[c(0,10,{speed,removed:[[9,10]]}),c(0,10)],[c(0,4),c(0,20,{speed,removed:[[0,.5]]})]]){
  const joint=Auto.plan(x,opt,0).length
  for(const [a,b] of [[joint+off-1.5,joint+off],[Math.max(0,joint-off),joint+2]])if(a>=0&&b>a)for(const [i,z] of parts([x,y],opt,a,b).clips.entries())assert.ok(!Auto.plan(z,z.auto||opt,i).refused,[speed,off,i].join(' '))
 }
 const [outgoing]=parts([c(0,60,{removed:[[1,3]],trans:{type:'fade',duration:1}}),c(0,9)],opt,56,59).clips
 assert.ok(outgoing.start>40&&Auto.ranges(outgoing.removed).some(([a,b])=>b>outgoing.end&&a<outgoing.end+1))
 // The length of a real file is hardly ever a whole number of frames.
 for(const speed of [.25,.5,.85,1,1.25,1.5,2,3])for(const more of [{},{removed:[[100,130]]}])for(const tail of [.004,.0133,.02,.03]){
  const x=c(0,1800+tail,{speed,...more}),[clip]=parts([x],opt,400,404).clips
  assert.ok(clip.end-clip.start<50,[speed,tail,Object.keys(more),clip.end-clip.start].join(' '))
 }
 // An odd number of frames at double speed is rounded as before, wherever the clip begins.
 const odd=c(0,20+8/30,{speed:2,removed:[[5+8/30,6.3]]}),joint=Auto.plan(odd,opt,0).length,cut2=parts([odd,c(0,9)],opt,joint-1,joint+1)
 assert.ok(cut2.at>0&&Math.abs(cut2.at+Auto.plan(cut2.clips[0],{},0).length-joint)<1e-6)
 // More cuts than a clip can hold: the whole clip is drawn.
 const many=c(0,1000,{speed:4,quiet:Array.from({length:1100},(_,i)=>[i*.9,i*.9+.5]),auto:{silence:true,pauseSec:.25}})
 assert.ok(Auto.plan(many,many.auto,0).gaps.length>900);assert.equal(parts([many],opt,1,100).clips[0].end,1000)
 // The clip before still shows in a transition.
 const list=[c(0,10,{trans:{type:'fade',duration:1}}),c(0,10)],two=parts(list,opt,10.2,12)
 assert.equal(two.clips.length,2)
 assert.ok(Math.abs(two.at+Auto.plan(two.clips[0],opt,0).length-10)<.05)
 assert.throws(()=>parts([c(0,5)],opt,9,10),/ngoài video/)
 // Wherever a layer starts or ends around a transition, clips stay usable, in a row, and as long as it needs them.
 for(const seconds of [.3,1,2])for(const speed of [.5,.85,1,2])for(const middle of [0,.2,.7])for(let off=-.5;off<2.6;off+=.1){
  const trans={type:'fade',duration:seconds},rows=[c(0,20,{trans,speed}),...middle?[c(3,3+middle,{trans})]:[],c(0,20,{speed})]
  const plans=rows.map((x,i)=>Auto.plan(x,opt,i).length),label=[seconds,speed,middle,off.toFixed(1)].join(' ')
  for(const [from,to] of [[plans[0]+off,plans[0]+off+1],[plans[0]-2,plans[0]+Math.max(.1,off)]]){
   const got=parts(rows,opt,from,to),lengths=got.clips.map((x,i)=>Auto.plan(x,opt,i).length)
   let start=got.at
   got.clips.forEach((x,i)=>{
    const k=got.index+i,whole=plans.slice(0,k).reduce((a,b)=>a+b,0)
    assert.ok(x.end>x.start+.04,label)
    // Nothing moves on the timeline, and every transition that is drawn keeps its length.
    assert.ok(Math.abs(start+(i||x.start===rows[k].start?0:-(x.start-rows[k].start)/(x.speed||1))-whole)<1e-6,label)
    if(i)assert.ok(Math.abs(Math.min(seconds,lengths[i-1],lengths[i])-Math.min(seconds,plans[k-1],plans[k]))<1e-6,label)
    start+=lengths[i]
   })
   assert.ok(got.at<=from&&start>=Math.min(to,plans.reduce((a,b)=>a+b))-1e-6,label)
   const before=got.index-1
   if(before>=0)assert.ok(plans.slice(0,got.index).reduce((a,b)=>a+b)+Math.min(seconds,plans[before],plans[before+1])<=from,label)
  }
 }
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
 // Exactly two minutes from 8.3 s is a little more than 120 in floating point.
 await assert.rejects(task({mode:'follow',clips,opt:{ratio:'16:9'},box:{...start,w:.1,h:.1},at:200,from:8.3,to:128.3},{}),/đầu phát/)
 for(const bad of [{box:{x:.5}},{at:9},{to:200}])await assert.rejects(task({mode:'follow',clips,opt:{ratio:'16:9'},box:{...start,w:.1,h:.1},at,from,to,...bad},{}))
})

test('the path is on the frames an export shows, in one clip and late in a transition',async()=>{
 const id=randomUUID()+'.mp4',badge=path.join(home,'badge.png'),opt={ratio:'16:9'}
 // Eight pixels of 640 a frame, low in the picture where captions are. It turns back every two seconds.
 const X=t=>20+240*Math.abs((t%4)-2)
 await ff(['-f','lavfi','-i','color=c=0x304050:s=640x360:r=30:d=8,noise=alls=8:allf=t','-i',badge,'-f','lavfi','-i','sine=d=8','-filter_complex',"[0][1]overlay=x='20+240*abs(mod(t,4)-2)':y=250[v]",'-map','[v]','-map','2:a','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',media(id)])
 const c=(start,end,more)=>({id,start,end,volume:1,title:'TIÊU ĐỀ RẤT DÀI CHE HÌNH',lines:[{s:start,e:end,t:'một dòng phụ đề dài che lên vật thể ở phía dưới khung hình'}],...more})
 const run=async(clips,at,from,to,source)=>{
  const {samples}=await task({mode:'follow',clips,opt,box:{x:(X(source(at))+45)/640,y:295/360,w:.13,h:.23},at,from,to},{})
  // Mean distance along the movement: a path that is one frame late is eight pixels behind.
  const off=samples.map(([t,x])=>[Math.sign(X(source(from+t)+.001)-X(source(from+t))),x*640-45-X(source(from+t))]).map(([way,d])=>way*d)
  return {rows:samples.length,mean:off.reduce((a,b)=>a+b)/off.length}
 }
 const one=await run([c(0,8)],1,.5,3.5,t=>t)
 assert.ok(one.rows>=89&&Math.abs(one.mean)<2,JSON.stringify(one))
 const late=await run([c(0,2,{trans:{type:'fade',duration:1}}),c(4,8)],4,2.9,5,t=>t+2)
 assert.ok(late.rows>=60&&Math.abs(late.mean)<2,JSON.stringify(late))
 // Words are not drawn: without them there is nothing on this wall to follow.
 const wall=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','color=c=0x304050:s=640x360:r=30:d=3','-c:v','libx264','-pix_fmt','yuv420p',media(wall)])
 for(const y of [.1,.87])await assert.rejects(task({mode:'follow',clips:[{...c(0,3),id:wall}],opt,box:{x:.5,y,w:.5,h:.2},at:1,from:0,to:3},{}),/quá trơn/)
 // Cancelled while the pictures are drawn, nothing stays behind.
 const job={},work=task({mode:'follow',clips:[c(0,8)],opt,box:{x:.5,y:.8,w:.1,h:.2},at:1,from:0,to:7},job)
 while(!job.child)await new Promise(ok=>setTimeout(ok,5))
 job.cancel=true;job.child.kill()
 await assert.rejects(work)
 assert.deepEqual(fs.readdirSync(home).filter(f=>f.startsWith('tmp-')||f==='Preview.mp4'),[])
})

test('a layer with as many keys as allowed still exports, in the places the preview shows',async()=>{
 const id=randomUUID()+'.mp4',image=randomUUID()+'.png'
 await ff(['-f','lavfi','-i','color=black:s=320x180:r=30:d=8','-c:v','libx264','-pix_fmt','yuv420p',media(id)])
 await ff(['-f','lavfi','-i','color=white:s=40x40','-frames:v','1',media(image)])
 const l={uid:'i',kind:'image',id:image,at:0,duration:8,x:.5,y:.5,scale:.1,rotation:0,opacity:1,speed:1,volume:1,offset:0,fx:'',transition:'',brightness:0,contrast:1,saturation:1}
 l.keys=Array.from({length:480},(_,i)=>({t:i*8/479,x:.5+.3*Math.sin(i/9),y:.5+.25*Math.cos(i/11),scale:.1+.03*Math.sin(i/7),rotation:0,opacity:1}))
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

// Middle and long axis, in degrees from 0 to 180, of what is white at time t of an exported file.
async function bar(f,t){
 const dir=fs.mkdtempSync(path.join(home,'read-'))
 await ff(['-ss',String(t),'-i',path.join(out,f),'-frames:v','1','-vf','scale=640:360','-pix_fmt','gray','-f','rawvideo','f.raw'],dir)
 const b=fs.readFileSync(path.join(dir,'f.raw')),at=[];b.forEach((v,i)=>{if(v>215)at.push([i%640,i/640|0])})
 const n=at.length,x=at.reduce((s,p)=>s+p[0],0)/n,y=at.reduce((s,p)=>s+p[1],0)/n
 const [a,c,d]=at.reduce((s,p)=>[s[0]+(p[0]-x)**2,s[1]+(p[1]-y)**2,s[2]+(p[0]-x)*(p[1]-y)],[0,0,0])
 return {n,x,y,angle:(Math.atan2(2*d,a-c)*90/Math.PI+180)%180}
}
const bent=(a,b)=>Math.abs(((a-b)%180+270)%180-90)

test('a bar that turns with an object of a real video is glued to it in the export',async()=>{
 const id=randomUUID()+'.mp4',image=randomUUID()+'.png',badge=path.join(home,'turning.png')
 await ff(['-f','lavfi','-i',"nullsrc=s=9x9,geq=lum='30+mod(X*X*37+Y*Y*53+X*Y*91+X*17+Y*29,151)':cb=128:cr=128,scale=90:90:flags=bicubic,format=rgba",'-frames:v','1',badge])
 await ff(['-f','lavfi','-i','color=c=0x304050:s=640x360:r=30:d=5','-loop','1','-r','30','-i',badge,'-filter_complex',"[1]rotate='-50*t*PI/180':ow=130:oh=130:c=black@0[b];[0][b]overlay=x='100+50*t':y=115:shortest=1[v]",'-map','[v]','-c:v','libx264','-crf','14','-pix_fmt','yuv420p',media(id)])
 await ff(['-f','lavfi','-i','color=white:s=80x16','-frames:v','1',media(image)])
 const clips=[{id,start:0,end:5,volume:1,title:'',lines:[]}],middle=t=>[165+50*t,180],at=1,duration=3.5
 const r=await task({mode:'follow',clips,opt:{ratio:'16:9'},box:{x:middle(2)[0]/640,y:.5,w:.12,h:.21},at:2,from:at,to:at+duration,turn:true},{})
 assert.ok(r.samples.length>=104&&r.samples.every(([t,,,,a])=>Math.abs(a+50*(at+t-2))<1.5),JSON.stringify(r.samples.filter(([t,,,,a])=>Math.abs(a+50*(at+t-2))>=1.5).slice(0,5)))
 // To the right of the badge and above it at 2 s.
 const l={uid:'i',kind:'image',id:image,at,duration,x:(middle(2)[0]+80)/640,y:140/360,scale:80/640,rotation:20,opacity:1,speed:1,volume:1,offset:0,fx:'',transition:'',brightness:0,contrast:1,saturation:1,keys:[]}
 l.keys=Follow.keys(l,r.samples,r.start,false,{},16/9);l.follow='turn'
 const [f]=await task({mode:'merge',clips,opt:{ratio:'16:9',resolution:720,layers:[l],multitrack:true}},{})
 for(const t of [1.2,2,3,4.2]){
  const a=-50*(t-2)*Math.PI/180,[x,y]=middle(t),got=await bar(f,t+.001)
  assert.ok(Math.hypot(got.x-(x+80*Math.cos(a)+40*Math.sin(a)),got.y-(y+80*Math.sin(a)-40*Math.cos(a)))<5,t+' '+JSON.stringify(got))
  assert.ok(bent(got.angle,20-50*(t-2))<3,t+' angle '+got.angle)
 }
})

test('a layer on a wheel goes on turning in the export after many turns',async()=>{
 const id=randomUUID()+'.mp4',image=randomUUID()+'.png'
 await ff(['-f','lavfi','-i','color=black:s=640x360:r=30:d=4','-c:v','libx264','-pix_fmt','yuv420p',media(id)])
 await ff(['-f','lavfi','-i','color=white:s=160x20','-frames:v','1',media(image)])
 const l={uid:'i',kind:'image',id:image,at:0,duration:4,x:.5,y:.5,scale:.25,rotation:0,opacity:1,speed:1,volume:1,offset:0,fx:'',transition:'',brightness:0,contrast:1,saturation:1}
 l.keys=[{t:0,x:.5,y:.5,scale:.25,opacity:1,rotation:3590,spin:3590},{t:4,x:.5,y:.5,scale:.25,opacity:1,rotation:3750,spin:3750}]
 const [f]=await task({mode:'merge',clips:[{id,start:0,end:4,volume:1,title:'',lines:[]}],opt:{ratio:'16:9',resolution:480,layers:[l],multitrack:true}},{})
 for(const t of [1,2,3]){const got=await bar(f,t+.001);assert.ok(bent(got.angle,Motion.pose(l,t).rotation)<3,t+' '+got.angle+' want '+Motion.pose(l,t).rotation%180)}
})

const turning=(speed,x=.5,y=.5,length=4)=>Array.from({length:length*30+1},(_,i)=>[i/30,x,y,1,speed*i/30])
const follows=(l,rows,start=0,told={},turn=true)=>({...l,keys:Follow.keys(l,rows,start,false,told,turn?16/9:0),follow:turn?'turn':true})
test('whole turns do not stay in the keys when the turning is over, and the layer looks the same',()=>{
 const same=(a,b)=>Math.abs(((a-b)%360+540)%360-180)<.05
 for(const keys of [[],[{t:0,rotation:0},{t:4,rotation:30}]])for(const speed of [120,-200,30]){
  const l=follows({...layer({rotation:0}),keys},turning(speed)),at=2.5,seen=Motion.pose(l,at).rotation
  const stopped=structuredClone(l);Follow.stop(stopped,at)
  const again=follows(l,turning(0),at,{},false)
  for(const x of [stopped,again]){
   assert.ok(same(Motion.pose(x,at).rotation,seen),speed+' '+Motion.pose(x,at).rotation+' '+seen)
   for(let t=0;t<=4;t+=.5)assert.ok(Math.abs(Motion.pose(x,t).rotation)<=215,speed+' at '+t+': '+Motion.pose(x,t).rotation)
   assert.ok(Math.abs(Motion.pose(x,4).rotation-Motion.pose(x,0).rotation-(keys.length?30:0))<.1)
  }
 }
})
test('parts are joined only when the turn and the size from the object go on',()=>{
 const l=follows(layer({rotation:0}),turning(60)),[a,b]=cutAt(l,2)
 assert.ok(compatible(a,b))
 const again=follows(b,turning(60,.5,.5,2),0)
 assert.ok(!compatible(a,again))
 const big={...b,keys:b.keys.map(k=>({...k,grow:1.5}))};assert.ok(!compatible(a,big))
})
test('long text turns as exactly as a picture of its width, and a path out of the frame is told',()=>{
 const sway=turning(0).map(([t,x,y,s])=>[t,x,y,s,.7*Math.sin(t*5)])
 const worst=l=>{const k=follows(l,sway);return Math.max(...sway.map(r=>Math.abs(Motion.pose(k,r[0]).rotation-l.rotation-r[4])))}
 const text=worst(layer({text:'Đây là một dòng chữ dài gần hết khung hình nhé',scale:.07}))
 assert.ok(text<.35,'text '+text);assert.ok(worst(layer({text:'A',scale:.03}))<1.01)
 const told={},inside={}
 follows(layer({x:.95,y:.5}),turning(90,.8),0,told);follows(layer({x:.6,y:.5}),turning(90),0,inside)
 assert.ok(told.beyond<=0||told.beyond<.01,'inside '+told.beyond);assert.ok(inside.beyond<=0)
 follows(layer({x:.5,y:.5}),turning(90,.8),1,told);assert.ok(told.beyond>.1,'beyond '+told.beyond)
})

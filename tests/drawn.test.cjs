'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {spawnSync}=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const Drawn=require('../src/shared/drawn.js'),Look=require('../src/shared/look.js'),visual=require('../src/server/layers/visual.cjs')
const composite=require('../src/server/composite.cjs')

test('only drawn masks with something in them are kept, within limits',()=>{
 const pen=Look.spec({mask:{type:'pen',path:[[0,0],[1,0],['x',1],[1,9]],smooth:1,x:'q'}}).mask
 assert.deepEqual(pen,{type:'pen',x:.5,y:.5,feather:0,invert:false,path:[[0,0],[1,0],[1,2]],smooth:false})
 for(const mask of [{type:'pen',path:[[0,0],[1,1]]},{type:'brush',strokes:[{w:1,erase:true,points:[[0,0]]}]},{type:'brush',strokes:'x'},{type:'text',text:'  '},{type:'constructor'}])assert.equal(Look.spec({mask}).mask,null)
 const text=Drawn.clean({type:'text',text:'a'.repeat(300),font:'{x}',size:9})
 assert.deepEqual([text.text.length,text.font,text.size],[200,'arial',2])
 const many=Drawn.clean({type:'brush',strokes:Array.from({length:9},()=>({w:.1,points:Array.from({length:1000},()=>[.5,.5])}))})
 assert.equal(many.strokes.reduce((n,s)=>n+s.points.length,0),Drawn.MOST)
 for(const [type,first] of Object.entries(Drawn.first))assert.ok(Drawn.clean({type,...first}),type)
})

const W=200,H=100
// A white 2:1 picture with the mask, over black. Returns how bright a point of the frame is.
async function shown(t,extra,{w=W,h=H}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'drawn-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const run=args=>{const r=spawnSync('ffmpeg',['-v','error','-y',...args],{cwd:dir});assert.equal(r.status,0,String(r.stderr).slice(-600));return r.stdout}
 run(['-f','lavfi','-i','color=white:s=400x200','-frames:v','1','white.png'])
 run(['-f','lavfi','-i','color=black:s='+w+'x'+h+':r=10:d=0.3','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','0.3','-c:a','aac','-pix_fmt','yuv420p','base.mp4'])
 await composite({layers:[{uid:'a',kind:'image',id:'white.png',at:0,duration:.3,offset:0,x:.5,y:.5,scale:1,opacity:1,rotation:0,...extra}],w,h,fps:10,total:.3,dir,j:{},ff:async args=>run(args),
  media:id=>path.join(dir,id),probe:async()=>({image:true,video:true,w:400,h:200,len:5}),choice:{cpu:['-c:v','libx264','-qp','0'],audio:'160k',tag:[]}})
 const data=run(['-i','done.mp4','-frames:v','1','-vf','format=gray','-f','rawvideo','-'])
 return (x,y)=>data[Math.floor(y*h)*w+Math.floor(x*w)]
}
const lit=(at,x,y)=>assert.ok(at(x,y)>200,x+','+y+' is '+at(x,y)),dark=(at,x,y)=>assert.ok(at(x,y)<60,x+','+y+' is '+at(x,y))

test('the export shows a layer only inside a line, strokes or words',async t=>{
 const square={type:'pen',path:[[.25,.25],[.75,.25],[.75,.75],[.25,.75]]}
 let at=await shown(t,{mask:square})
 lit(at,.5,.5);lit(at,.28,.3);dark(at,.2,.5);dark(at,.5,.15)
 at=await shown(t,{mask:{...square,x:.7,invert:true}})
 dark(at,.7,.5);dark(at,.93,.5);lit(at,.4,.5)
 // A zigzag that crosses itself, with a hole rubbed out: overlaps must not cancel each other.
 at=await shown(t,{mask:{type:'brush',strokes:[{w:.3,points:[[.2,.5],[.8,.5],[.5,.5],[.5,.2]]},{w:.2,erase:true,points:[[.7,.5]]}]}})
 lit(at,.5,.5);lit(at,.35,.5);lit(at,.5,.2);dark(at,.7,.5);dark(at,.5,.8);dark(at,.05,.5)
 at=await shown(t,{mask:{type:'text',text:'I',font:'arial-black',size:.9}})
 lit(at,.5,.5);dark(at,.2,.5);dark(at,.8,.5)
 at=await shown(t,{mask:{...square,feather:1}})
 assert.ok(at(.25,.5)>70&&at(.25,.5)<190,'the edge is soft: '+at(.25,.5))
})

test('a drawn mask keeps its place on a huge layer, which is drawn in part',async t=>{
 // Twice the size: the middle of the layer is at the middle of the frame.
 const l={scale:2,mask:{type:'pen',path:[[.45,.45],[.55,.45],[.55,.55],[.45,.55]]}},limit=visual.limits.layer
 const whole=await shown(t,l)
 visual.limits.layer=.5
 t.after(()=>visual.limits.layer=limit)
 const part=await shown(t,l)
 for(const at of [whole,part]){lit(at,.5,.5);lit(at,.42,.42);dark(at,.35,.5);dark(at,.5,.3)}
})

test('professional grading stays inside a drawn mask',async t=>{
 const at=await shown(t,{tone:{curves:{m:[[0,0],[1,.3]]}},toneMask:{type:'pen',path:[[0,0],[.5,0],[.5,1],[0,1]]}})
 lit(at,.75,.5);assert.ok(at(.25,.5)<at(.75,.5)-60,'graded '+at(.25,.5))
})

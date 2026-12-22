'use strict'
// Timing and shared settings of the main track, without rendering.
const test=require('node:test'),assert=require('node:assert/strict')
const Auto=require('../src/shared/auto.js'),Track=require('../src/shared/track.js')
const close=(a,b,label)=>assert.ok(Math.abs(a-b)<1e-9,(label||'')+' '+a+' ≠ '+b)
// quiet 1.5–2.5 s becomes the removed frames 48–71 (23 frames) of the clip.
const clip={id:'a',start:0,end:12,quiet:[[1.5,2.5]],lines:[{s:4,e:6,t:'một hai',times:[4,5]}],story:{peak:{s:8,e:9}}}
const opt={silence:true,zoom:true,sfx:true,roll:true,rollSec:2,rolls:[{id:'b',name:'b',len:8}]}

test('speed puts every planned time on the output timeline and leaves gaps in source frames',()=>{
 const one=Auto.plan(clip,opt)
 assert.deepEqual(one.gaps,[{a:48,b:71}])
 close(one.length,(360-23)/30)
 assert.equal(one.speed,1)
 close(one.clean[0].s,4-23/30);close(one.clean[0].times[1],5-23/30)
 for(const speed of [.25,.5,2,4]){
  const plan=Auto.plan({...clip,speed},opt)
  assert.deepEqual(plan.gaps,one.gaps)
  close(plan.length,Math.round(337/speed)/30,'length at '+speed)
  close(plan.clean[0].s,(4-23/30)/speed);close(plan.clean[0].e,(6-23/30)/speed);close(plan.clean[0].times[1],(5-23/30)/speed)
  close(plan.map(12),Math.min(plan.length,(12-23/30)/speed))
  close(plan.zoomAt<=plan.length?0:1,0)
  for(const t of [...plan.sounds,...plan.rolls.flatMap(r=>[r.s,r.e]),plan.zoomAt])assert.ok(t>=0&&t<=plan.length,speed+': '+t)
 }
 // B-roll is placed by output length: one per ten seconds.
 assert.equal(Auto.plan({...clip,speed:.5},opt).rolls.length,2)
 assert.equal(Auto.plan({...clip,speed:2},opt).rolls.length,1)
})

test('a missing or senseless speed plays at normal speed, and speed is limited',()=>{
 const plain=Auto.plan(clip,opt)
 for(const speed of [undefined,0,'x',null,1,'1'])assert.equal(Auto.plan({...clip,speed},opt).length,plain.length,String(speed))
 assert.equal(Auto.plan({...clip,speed:100},opt).speed,4)
 assert.equal(Auto.plan({...clip,speed:.01},opt).speed,.25)
})

test('source and output times invert each other around removed gaps',()=>{
 for(const speed of [.5,1,3]){
  const c={...clip,speed},plan=Auto.plan(c,opt)
  for(const t of [0,1,3,7.5,11.9])close(Track.sourceAt(c,plan,plan.map(t)),t)
  close(Track.gapEnd(c,plan,2),71/30);assert.equal(Track.gapEnd(c,plan,71/30),null);assert.equal(Track.gapEnd(c,plan,1),null)
 }
})

test('ratios give even sizes at every resolution and unknown ratios stay 16:9',()=>{
 assert.deepEqual(Track.size('16:9',720),[1280,720]);assert.deepEqual(Track.size('9:16',1080),[1080,1920])
 assert.deepEqual(Track.size('21:9',1080),[2520,1080]);assert.deepEqual(Track.size('nonsense',720),[1280,720])
 assert.deepEqual(Track.size('__proto__',720),[1280,720])
 for(const ratio of ['16:9','9:16','1:1','4:5','3:4','4:3','21:9','2:3'])for(const res of Track.resolutions){
  const [w,h]=Track.size(ratio,res),[a,b]=ratio.split(':').map(Number)
  assert.ok(w%2===0&&h%2===0&&Math.abs(Math.min(w,h)-res)<2&&Math.abs(w/h/(a/b)-1)<.01,ratio+' '+res+' '+w+'x'+h)
 }
})

test('project values are clamped and whitelisted',()=>{
 assert.deepEqual(Track.output({resolution:999,fps:'50',codec:'av1',quality:'x',format:'exe',fade:'yes'}),{resolution:720,fps:50,codec:'h264',quality:'standard',format:'mp4',fade:false})
 assert.deepEqual(Track.trans({trans:{type:'fade',duration:9}}),{type:'fade',duration:2})
 assert.equal(Track.trans({trans:{type:'fade:offset=9',duration:1}}),null)
 assert.equal(Track.trans({trans:{type:'constructor',duration:1}}),null)
 assert.equal(Track.adj({adj:{brightness:0,contrast:1,saturation:1,temperature:0}}),null)
 assert.deepEqual(Track.adj({adj:{brightness:"9'",contrast:5,saturation:-1,temperature:-7}}),{brightness:0,contrast:2,saturation:0,temperature:-1})
 assert.equal(Track.bg('red'),'#000000');assert.equal(Track.bg('#A0B1C2'),'#a0b1c2')
 assert.deepEqual([Track.fill(true),Track.fill('1'),Track.fill('blur'),Track.fill('')],['1','1','blur',''])
 assert.equal(Track.covers('blur'),false)
 assert.equal(Track.rotate({rotate:45}),0);assert.equal(Track.zoom({zoom:50}),4)
})

test('framing keeps the window inside the source',()=>{
 const v=Track.view({cx:1,zoom:2},320,180,720,1280,true)
 close(v.h,90);close(v.w,90*9/16);close(v.x,320-v.w);close(v.y,45)
 assert.deepEqual([v.dx,v.dy,v.dw,v.dh],[0,0,720,1280])
 const fit=Track.view({},320,180,720,1280,false)
 assert.deepEqual([fit.x,fit.y,fit.w,fit.h,fit.dw],[0,0,320,180,720]);close(fit.dy,(1280-405)/2)
})

test('face tracking decides the crop only for a filled tall frame without rotation',()=>{
 const track={start:0,rate:5,offsets:[.2,.8],hits:2},opts={face:true,fill:'1',ratio:'9:16'}
 close(Track.facePosition({track},opts,.1),.5)
 assert.equal(Track.facePosition({track,rotate:90},opts,0),null)
 assert.equal(Track.facePosition({track},{...opts,fill:'blur'},0),null)
 assert.equal(Track.facePosition({track:{...track,hits:0}},opts,0),null)
 assert.equal(Track.follows({splitScreen:true},opts),false)
})

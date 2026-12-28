'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const {slice,compatible,join,sourceAt,escapable}=require('../src/shared/timeline.js')
for(const reverse of [false,true])test('split, interpolate and rejoin, reverse='+reverse,()=>{
 const pose={x:.2,y:.5,scale:1,opacity:1,rotation:0}
 const l={uid:'sample',kind:'video',id:'demo',at:4,duration:8,speed:2,offset:5,reverse,keys:[{...pose,t:1},{...pose,t:5,x:.8,rotation:90}]}
 const a=slice(l,0,3),b={...slice(l,3,8),uid:'second'}
 assert.equal(a.keys.at(-1).x,.5)
 assert.equal(b.keys[0].rotation,45)
 assert.equal(sourceAt(a,a.duration),sourceAt(b,0))
 assert.equal(sourceAt(a,0),sourceAt(l,0))
 assert.equal(sourceAt(b,b.duration),sourceAt(l,l.duration))
 assert.ok(compatible(a,b))
 for(const patch of [{locked:true},{speed:1},{at:8},{offset:99},{id:'other'},{muted:true}])assert.ok(!compatible(a,{...b,...patch}))
 const merged=join(a,b)
 assert.equal(merged.duration,8)
 assert.equal(merged.offset,5)
 assert.deepEqual(merged.keys.map(k=>k.t),[0,1,3,5,8])
})
test('text split retains caption and allows rejoining',()=>{
 const l={uid:'sub',kind:'subtitle',text:'Tiếng Việt',at:1,duration:4}
 const a=slice(l,0,1),b={...slice(l,1,4),uid:'new'}
 assert.ok(compatible(a,b));assert.deepEqual(join(a,b),l)
})
test('Escape during a drag cancels it once and is kept from everyone else, also while it repeats',()=>{
 const target=new EventTarget();let cancelled=0,reached=0
 const send=(type,key,repeat=false)=>target.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),{key,repeat}))
 let done=escapable(()=>{cancelled++;done()},target)
 target.addEventListener('keydown',()=>reached++)
 assert.ok(send('keydown','a'));assert.equal(reached,1)
 assert.ok(!send('keydown','Escape'),'no window closes');send('keydown','Escape',true);send('keyup','Escape')
 assert.deepEqual([cancelled,reached],[1,1])
 send('keydown','Escape');assert.equal(reached,2,'the next press is for others')
 // A drag that ends by itself leaves nothing behind.
 done=escapable(()=>cancelled++,target);done()
 send('keydown','Escape');assert.deepEqual([cancelled,reached],[1,3])
})

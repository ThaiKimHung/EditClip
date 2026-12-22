const test=require('node:test')
const assert=require('node:assert/strict')
const {pose,putKey,animated,sourceTime,retime}=require('../src/shared/inspector.js')
test('animation holds endpoints and interpolates a newly inserted key',()=>{
 const l={duration:8,x:0,y:1,rotation:45,scale:.5,opacity:1}
 putKey(l,2,{x:.2})
 putKey(l,6,{x:.8,scale:.9})
 putKey(l,4,{rotation:90})
 assert.equal(pose(l,0).x,.2)
 assert.equal(pose(l,8).x,.8)
 assert.equal(pose(l,4).x,.5)
 assert.equal(pose(l,4).scale,.7)
 assert.equal(pose(l,5).rotation,67.5)
 assert.equal(l.keys.length,3)
 putKey(l,4,{rotation:45})
 assert.equal(l.keys.length,3)
 l.transition='fade'
 assert.equal(animated(l,8).opacity,0)
 assert.equal(animated(l,.175).opacity,.5)
 l.transition='slide'
 assert.equal(animated(l,0).x,-.8)
})
test('retime preserves source range, clips at end and holds the reverse starting frame',()=>{
 const l={at:2,duration:6,offset:5,speed:1,keys:[{t:0,x:0},{t:6,x:1}]}
 retime(l,2,8)
 assert.equal(l.duration,3)
 assert.equal(sourceTime(l,3),11)
 assert.equal(l.keys[1].t,3)
 l.reverse=true
 retime(l,.5,8)
 assert.equal(l.duration,6)
 assert.equal(sourceTime(l,0),11)
 assert.equal(sourceTime(l,6),8)
 assert.equal(pose(l,6).x,.5)
})

'use strict'
const fs=require('node:fs'),p=require('node:path'),os=require('node:os'),zlib=require('node:zlib')
const test=require('node:test'),assert=require('node:assert/strict')
const createVersions=require('../src/server/versions.cjs')
const MIN=60000,HOUR=60*MIN,DAY=24*HOUR
const project=(n,extra)=>({name:'Dự án',assets:[{id:'a'}],clips:[{n}],layers:[{},{}],...extra})

function setup(t){
 const dir=fs.mkdtempSync(p.join(os.tmpdir(),'lumacut-versions-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const clock={time:Date.UTC(2026,5,15,12,30)}
 return {dir,clock,v:createVersions({dir,now:()=>clock.time}),files:()=>fs.readdirSync(p.join(dir,'x.versions'))}
}

test('a save keeps the previous data at most every ten minutes and only when it changed',t=>{
 const {v,clock}=setup(t)
 v.auto('x',project(1,{_revision:1}))
 clock.time+=9*MIN
 v.auto('x',project(2))
 assert.equal(v.list('x').length,1)
 clock.time+=2*MIN
 v.auto('x',project(1,{_revision:7,_export:5,_save:'a.1'}))
 assert.equal(v.list('x').length,1,'the server fields are not a change')
 v.auto('x',project(2))
 assert.equal(v.list('x').length,2)
 const [latest]=v.list('x')
 assert.deepEqual([latest.clips,latest.layers,latest.kept,latest.name],[1,2,false,''])
 assert.ok(latest.bytes>0)
 assert.deepEqual(v.read('x',latest.version).data,project(2))
 v.auto('empty',{assets:[],clips:[]})
 assert.deepEqual(v.list('empty'),[])
 // Before a relink or restore the ten minutes do not matter.
 v.before('x',project(3))
 assert.equal(v.list('x').length,3)
})

test('saving by hand keeps a named version, promotes an identical automatic one and skips true repeats',t=>{
 const {v,clock}=setup(t)
 v.auto('x',project(1))
 clock.time+=MIN
 assert.equal(v.keep('x',project(1),'  Bản\nđẹp  ').same,false)
 assert.deepEqual(v.list('x').map(x=>[x.name,x.kept]),[['Bản đẹp',true]])
 assert.equal(v.keep('x',project(1),'').same,true)
 assert.equal(v.keep('x',project(1),'Bản đẹp').same,true)
 clock.time+=MIN
 assert.equal(v.keep('x',project(1),'Tên khác').same,false)
 assert.equal(v.list('x').length,2)
 for(let i=2;i<50;i++){clock.time+=MIN;v.keep('x',project(i),'n'+i)}
 assert.equal(v.list('x').length,50)
 assert.throws(()=>v.keep('x',project(99),'quá'),/50 phiên bản/)
 // The automatic ones are not counted and still work when the saved ones are full.
 clock.time+=HOUR
 v.auto('x',project(100))
 assert.equal(v.list('x').length,51)
})

test('automatic versions are thinned by age, never deleted by age alone; saved ones stay',t=>{
 const {v,clock}=setup(t)
 const end=clock.time
 let n=0
 const at=age=>{clock.time=end-age;v.before('x',project(++n))}
 clock.time=end-90*DAY
 v.keep('x',project('old'),'Giữ lâu')
 at(40*DAY)
 at(10*DAY+2*HOUR);at(10*DAY+HOUR);at(10*DAY)
 at(5*HOUR+20*MIN);at(5*HOUR+10*MIN);at(3*HOUR)
 at(90*MIN);at(80*MIN);at(5*MIN)
 const ages=v.list('x').filter(x=>!x.kept).map(x=>(end-x.at)/MIN)
 assert.deepEqual(ages,[5,80,90,180,310,10*24*60,40*24*60])
 assert.deepEqual(v.list('x').filter(x=>x.kept).map(x=>x.name),['Giữ lâu'])
})

test('a clock that was ahead neither fills the list nor wipes the history',t=>{
 for(const [label,ahead,kept] of [['7 hours',7*HOUR],['7 hours, by hand',7*HOUR,true],['40 days',40*DAY],['400 days',400*DAY]]){
  const {v,clock}=setup(t),start=clock.time
  let n=0
  for(let day=20;day>0;day--){clock.time=start-day*DAY;v.auto('x',project(++n))}
  clock.time=start+ahead
  if(kept)v.keep('x',project(++n),'tay');else v.auto('x',project(++n))
  const old=()=>v.list('x').filter(row=>row.at<start-DAY/2).length
  assert.equal(old(),20,label+', while it is ahead')
  // The clock is right again: 70 saves in six minutes, then an hour of them.
  for(let i=0;i<70;i++){clock.time=start+i*5000;v.auto('x',project(++n))}
  assert.equal(v.list('x').length,22,label+', one new version')
  for(let i=70;i<720;i++){clock.time=start+i*5000;v.auto('x',project(++n))}
  assert.equal(old(),20,label+', an hour later')
  assert.ok(v.list('x').length<=28,label+' '+v.list('x').length)
 }
})

test('opening a project again after months keeps its history',t=>{
 const {v,clock}=setup(t)
 for(let day=0;day<10;day++){clock.time+=DAY;v.auto('x',project(day))}
 clock.time+=200*DAY
 v.auto('x',project('new'));clock.time+=20*MIN;v.auto('x',project('newer'))
 assert.equal(v.list('x').length,12)
})

test('at most sixty automatic versions',t=>{
 const {v,clock,files}=setup(t)
 for(let i=0;i<80;i++){clock.time+=MIN;v.before('x',project(i))}
 assert.equal(v.list('x').length,60)
 assert.equal(files().length,60)
 assert.equal(v.read('x',v.list('x')[0].version).data.clips[0].n,79)
})

test('large projects are stored compressed',t=>{
 const {v}=setup(t)
 const data=project(1,{clips:[{lines:Array.from({length:30000},(_,i)=>({s:i,e:i+1,t:'Xin chào các bạn đã đến với kênh'}))}]})
 v.before('x',data)
 assert.ok(v.list('x')[0].bytes<JSON.stringify(data).length/5)
})

test('unreadable files are skipped, bad data is reported and ids cannot leave the folder',t=>{
 const {v,clock,dir}=setup(t)
 const folder=p.join(dir,'x.versions')
 v.before('x',project(1));clock.time+=MIN;v.before('x',project(2));clock.time+=MIN;v.before('x',project(3))
 const [third,second,first]=v.list('x').map(x=>x.version)
 fs.writeFileSync(p.join(folder,'1700000000000-00000000.ver'),'rác')
 fs.writeFileSync(p.join(folder,'1700000000001-00000000.ver'),'')
 fs.writeFileSync(p.join(folder,'1700000000002-00000000.ver.new'),'half')
 fs.truncateSync(p.join(folder,third+'.ver'),fs.statSync(p.join(folder,third+'.ver')).size-5)
 assert.deepEqual(v.list('x').map(x=>x.version),[second,first])
 assert.throws(()=>v.read('x',third),/bị hỏng/)
 // Right length, broken content.
 const file=p.join(folder,second+'.ver'),buffer=fs.readFileSync(file)
 buffer.fill(0,buffer.indexOf(10)+1)
 fs.writeFileSync(file,buffer)
 assert.throws(()=>v.read('x',second),/bị hỏng/)
 for(const bad of ['../x','..%2F..%2Fdefault',null,{},first+'/..'])for(const action of ['read','remove'])assert.throws(()=>v[action]('x',bad),/Không tìm thấy phiên bản/)
 v.remove('x',first)
 assert.equal(v.list('x').some(x=>x.version===first),false)
})

test('a snapshot that cannot be written never throws on the automatic paths',t=>{
 const {v,dir}=setup(t)
 fs.writeFileSync(p.join(dir,'x.versions'),'a file where the folder should be')
 const log=console.error;console.error=()=>{}
 t.after(()=>console.error=log)
 v.auto('x',project(1));v.before('x',project(1))
 assert.throws(()=>v.keep('x',project(1),''))
})

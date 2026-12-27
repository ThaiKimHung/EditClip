'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const Template=require('../src/shared/template.js'),Auto=require('../src/shared/auto.js')
const id=(n,ext='mp4')=>String(n).padStart(8,'0')+'-0000-4000-8000-000000000000.'+ext
const video=id(1),other=id(2),music=id(3,'wav'),logo=id(4,'png'),lut=id(5,'cube'),unused=id(6)
let counter=0
const newId=()=>'uid'+(++counter)
const project=()=>({
 name:'Vlog',
 assets:[{id:video,name:'cũ.mp4',video:true,len:20},{id:unused,name:'b.mp4',video:true,len:5},{id:music,name:'nhạc.wav',video:false,len:30},{id:logo,name:'logo.png',video:true,image:true,len:5},{id:lut,name:'mau.cube',lut:true}],
 clips:[
  {id:video,start:2,end:8,title:'Chuyến đi Đà Lạt',volume:.5,fx:'warm',speed:2,zoom:1.5,cx:.2,flip:true,adj:{brightness:.2},trans:{type:'fade',duration:.4},
   lines:[{s:2,e:4,t:'bí mật của tôi'}],transcript:[{s:2,e:4,t:'bí mật'}],removed:[[3,4]],quiet:[[5,6]],track:{offsets:[1]},headlineSeconds:3,karaoke:'mint',
   description:'riêng tư',auto:{zoom:true,zoomPct:10,silence:true,rolls:[{id:other}]}},
  {id:video,start:10,end:13,title:'',volume:1,fx:'',lines:[]}
 ],
 layers:[
  {uid:'t',kind:'text',text:'Theo dõi nhé',at:0,duration:5,x:.5,y:.2,color:'#ff0000',keys:[{t:0,x:.1},{t:5,x:.9}]},
  {uid:'s',kind:'subtitle',text:'lời tôi nói',at:1,duration:2},
  {uid:'l',kind:'image',id:logo,at:0,duration:5,lut,scale:.2},
  {uid:'m',kind:'audio',id:music,at:0,duration:5,offset:1,volume:.3,beats:[1,2]}
 ],
 markers:[{t:1,label:'đoạn hay',color:'#00ff00'},{t:4.9,label:'',color:'#00ff00'}],
 opt:{ratio:'9:16',fill:'1',level:.3,music:'',lang:'vi',keyword:'bí mật',captions:{preset:'punch'},titles:{color:'#00ffff',seconds:2},duck:.5},
 output:{resolution:1080,fps:60},
 studio:{items:[{id:video}],opt:{}},dubbing:{text:'riêng'}
})

test('a template keeps the look and nothing that was filmed or said',()=>{
 const data={...project(),range:{from:1,to:3}},before=structuredClone(data)
 const t=Template.fromProject(data)
 assert.deepEqual(data,before,'the project is not touched')
 assert.ok(!('range' in t),'the range belongs to this video')
 assert.equal(t.slots.length,2)
 // 6 s of source, without the removed second and the silence, at double speed: what the timeline showed.
 assert.equal(t.slots[0].length,64/30)
 assert.equal(t.slots[1].length,3)
 assert.deepEqual(Object.keys(t.slots[0]).sort(),['adj','cx','effects','flip','fx','headlineSeconds','karaoke','length','speed','title','trans','volume','zoom'])
 assert.equal(t.slots[0].title,'Chuyến đi Đà Lạt')
 assert.deepEqual(t.layers.map(l=>l.kind),['text','image','audio'])
 assert.equal(t.layers[0].text,'Theo dõi nhé')
 assert.deepEqual(t.assets.map(a=>a.id),[music,logo,lut])
 assert.deepEqual(t.opt.ratio,'9:16')
 assert.equal(t.opt.captions.preset,'punch')
 assert.equal(t.opt.titles.seconds,2)
 assert.equal(t.output.fps,60)
 const text=JSON.stringify(t)
 for(const secret of ['bí mật','riêng','lời tôi nói',video,other,'cũ.mp4','quiet','removed','transcript','track'])assert.ok(!text.includes(secret),secret)
})

test('recorded voice-overs stay behind unless they are asked for; other sounds are kept',()=>{
 const data=project()
 data.assets.push({id:other,name:'giọng.wav',video:false,len:9})
 data.layers.push({uid:'v',kind:'audio',id:other,at:0,duration:5,lowersMusic:true})
 assert.ok(!JSON.stringify(Template.fromProject(data)).includes(other))
 const kept=Template.fromProject(data,{spoken:true})
 assert.equal(kept.layers.filter(l=>l.kind==='audio').length,2)
})

test('a layer that follows something in the footage rests in one place, other animations stay',()=>{
 const data=project(),before=structuredClone(data.layers[0].keys)
 Object.assign(data.layers[2],{follow:true,keys:[{t:0,x:.1,y:.1,scale:.2},{t:data.layers[2].duration/2,x:.4,y:.3,scale:.2},{t:data.layers[2].duration,x:.9,y:.9,scale:.2}]})
 const {layers}=Template.fromProject(data),image=layers.find(l=>l.kind==='image')
 assert.deepEqual([image.keys,image.x,image.y,'follow' in image],[[],.4,.3,false])
 assert.equal(layers[0].keys.length,before.length)
})

test('speed curves, groups and adjustment layers are part of a template',()=>{
 const data=project(),ramp=[{p:0,v:3},{p:.5,v:.5},{p:1,v:2}]
 data.clips=[{id:video,start:0,end:6,title:'',volume:1,fx:'',lines:[],ramp}]
 data.layers[0].group=data.layers[2].group='g1'
 data.layers.push({uid:'a',kind:'adjust',id:'../x',at:0,duration:3,opacity:.5,brightness:.2,lut})
 const long=Auto.plan(data.clips[0],data.opt,0).length,t=Template.fromProject(data)
 assert.deepEqual(t.slots[0].ramp,ramp)
 assert.deepEqual(t.layers.map(l=>[l.kind,l.group]),[['text','g1'],['image','g1'],['audio',undefined],['adjust',undefined]])
 assert.deepEqual([t.layers[3].id,t.layers[3].lut,t.layers[3].opacity],[undefined,lut,.5])
 const {data:made,shortened}=Template.build(t,[{id:other,name:'mới.mp4',video:true,len:20}],{newId})
 assert.equal(shortened,0)
 assert.ok(Math.abs(made.clips[0].end-6)<.03,'the slot takes as much footage as before: '+made.clips[0].end)
 assert.ok(Math.abs(Auto.plan(made.clips[0],made.opt,0).length-long)<.04)
 assert.equal(made.layers.at(-1).kind,'adjust')
})

test('the two choices about words',()=>{
 const plain=Template.fromProject(project(),{text:false,spoken:true})
 assert.equal(plain.slots[0].title,'')
 assert.equal(plain.layers[0].text,Template.PLACEHOLDER)
 assert.equal(plain.layers[0].color,'#ff0000')
 assert.equal(plain.layers[1].text,'lời tôi nói')
 assert.equal(plain.markers[0].label,'')
 assert.throws(()=>Template.fromProject({clips:[],assets:[],opt:{}}),/Thêm video/)
})

test('which video goes where',()=>{
 const flat=list=>list.map(x=>x.slot+':'+x.video)
 assert.deepEqual(flat(Template.order(3,5,'drop')),['0:0','1:1','2:2','0:3','1:4'])
 assert.deepEqual(flat(Template.order(3,2,'drop')),['0:0','1:1'])
 assert.deepEqual(flat(Template.order(3,2,'repeat')),['0:0','1:1','2:0'])
 assert.deepEqual(Template.order(3,0,'repeat'),[])
})

test('a new project from a template',()=>{
 counter=0
 const t=Template.fromProject(project())
 const videos=[{id:id(11),name:'một.mp4',video:true,len:30},{id:id(12),name:'hai.mp4',video:true,len:30}]
 const {data,shortened,cut}=Template.build(t,videos,{name:'Mới',newId})
 assert.equal(shortened,0)
 assert.equal(data.name,'Mới')
 assert.deepEqual(data.clips.map(c=>[c.id,c.start,c.end,c.lines.length]),[[id(11),0,4.2667,0],[id(12),0,3,0]])
 // Speed is respected: the slot length is time on the timeline.
 assert.deepEqual(data.clips.map((c,i)=>Auto.plan(c,c.auto||data.opt,i).length),[64/30,3])
 assert.deepEqual(data.clips[0].trans,{type:'fade',duration:.4})
 assert.deepEqual(data.clips[0].auto,{zoom:true,zoomPct:10,sfx:false,sfxLevel:12,tone:'chime',silence:false,fillers:false,roll:false,rolls:[]})
 assert.equal(cut,0)
 assert.deepEqual(data.layers.map(l=>[l.uid,l.at,l.duration]),[['uid1',0,5],['uid2',0,5],['uid3',0,5]])
 assert.deepEqual(data.assets.map(a=>[a.id,a.enabled]),[[music,false],[logo,false],[lut,false],[id(11),undefined],[id(12),undefined]])
 assert.deepEqual(data.studio,{items:[],opt:{}})
 assert.equal(data.markers.length,2)
})

test('short videos shorten their slot and layers are cut at the new end',()=>{
 const t=Template.fromProject(project())
 const {data,shortened,cut}=Template.build(t,[{id:id(11),video:true,len:1},{id:id(12),video:true,len:2}],{name:'Ngắn',newId})
 assert.equal(shortened,2)
 assert.deepEqual(data.clips.map(c=>c.end),[1,2])
 // 0.5 s at double speed plus 2 s: the layers that ran to 5 s end at 2.5 s.
 assert.equal(cut,3)
 for(const l of data.layers)assert.equal(l.at+l.duration,2.5)
 assert.ok(data.layers[0].keys.at(-1).t<=2.5)
 assert.equal(data.layers[2].offset,1)
 assert.deepEqual(data.markers.map(m=>m.t),[1])
})

test('fewer or more videos than slots',()=>{
 const t=Template.fromProject(project()),one=[{id:id(11),video:true,len:30}]
 assert.deepEqual(Template.build(t,one,{name:'a',newId}).data.clips.map(c=>c.end),[4.2667])
 assert.deepEqual(Template.build(t,one,{mode:'repeat',name:'a',newId}).data.clips.map(c=>[c.id,c.end]),[[id(11),4.2667],[id(11),3]])
 const three=[11,12,13].map(n=>({id:id(n),video:true,len:30}))
 const many=Template.build(t,three,{name:'a',newId}).data
 assert.deepEqual(many.clips.map(c=>c.end),[4.2667,3,4.2667])
 assert.equal(many.layers[0].duration,5,'layers keep their times')
 assert.throws(()=>Template.build(t,[],{name:'a',newId}),/ít nhất một/)
})

test('a template file is not trusted',()=>{
 for(const bad of [null,{},{v:2,slots:[{}]},{v:1,slots:[]},{v:1,slots:'x'}])assert.throws(()=>Template.clean(bad),/không hợp lệ/)
 const raw=JSON.parse(`{"v":1,"slots":[{"length":-5,"speed":900,"volume":"x","fx":"evil","zoom":1e9,"rotate":45,"trans":{"type":"';rm","duration":9},"title":{"a":1},"lines":[{"t":"x"}]},null,7],
  "layers":[{"kind":"script","id":"${music}"},{"kind":"video","id":"../../etc/passwd"},{"kind":"audio","id":"${id(99,'wav')}"},
   {"kind":"text","text":5,"at":-3,"duration":1e99,"speed":0,"uid":"keep","lut":"x.cube","keys":"no","__proto__":{"polluted":1},"box":{"constructor":{"prototype":{"polluted":1}}}}],
  "assets":[{"id":"C:\\\\x.mp4"},{"id":"${music}","len":"9","evil":"y","name":3}],
  "opt":{"ratio":"__proto__","fill":"z","bg":"red; drawtext","level":7,"music":"${video}","lang":"xx","captions":"no","loudness":3,"keyword":"k"},
  "markers":[{"t":-1,"color":"url(x)"},5]}`)
 const t=Template.clean(raw)
 assert.deepEqual(t.slots,[{length:.04,volume:1,title:'',fx:'',speed:4,zoom:4}])
 assert.equal(t.layers.length,1)
 const [l]=t.layers
 assert.deepEqual([l.text,l.at,l.duration,l.speed,l.uid,l.lut,l.keys,l.box],['',0,36000,.25,undefined,undefined,[],{}])
 assert.equal({}.polluted,undefined)
 assert.equal(Object.getPrototypeOf(l),Object.prototype)
 assert.deepEqual(t.assets,[{id:music,name:'Tư liệu'}])
 assert.deepEqual(t.opt,{ratio:'16:9',fill:'1',level:1,music:'',lang:'vi',bg:'#000000'})
 assert.deepEqual(t.markers,[{t:0,label:'',color:'#ffd166'}])
 let deep={};for(let i=0;i<50;i++)deep={deep}
 assert.throws(()=>Template.clean({v:1,slots:[{}],layers:[{kind:'text',deep}]}),/không hợp lệ/)
 assert.deepEqual(Template.clean(Template.clean(Template.fromProject(project()))),Template.fromProject(project()),'cleaning twice changes nothing')
})

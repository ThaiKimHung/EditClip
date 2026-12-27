'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path'),os=require('node:os')
const Timelines=require('../src/shared/timelines.js'),Template=require('../src/shared/template.js'),EditHistory=require('../src/web/history.js')
const id=(n,ext='mp4')=>String(n).padStart(8,'0')+'-0000-4000-8000-000000000000.'+ext
let count=0
const newId=()=>'t'+ ++count
const project=()=>({name:'P',assets:[],_revision:4,studio:{items:[]},clips:[{id:id(1),start:0,end:2}],layers:[{uid:'a',kind:'image',id:id(2,'png'),at:0,duration:1}],
 markers:[{t:1}],opt:{ratio:'9:16',fill:'1',lang:'en',music:id(3,'wav'),level:.5,keyword:'x'},output:{resolution:1080,fps:60},range:{from:.5,to:1.5}})
const names=d=>Timelines.list(d).map(t=>(t.active?'*':'')+t.name)

test('add, switch, copy, rename and remove keep every timeline whole and leave the input alone',()=>{
 const one=project(),before=structuredClone(one)
 assert.deepEqual(Timelines.list(one),[{id:'main',name:'Timeline 1',active:true}])
 const two=Timelines.add(one,newId)
 assert.deepEqual(one,before)
 assert.deepEqual(names(two),['Timeline 1','*Timeline 2'])
 assert.deepEqual([two.clips,two.opt.ratio,two.opt.music,two.opt.keyword,two.output,'layers' in two,'markers' in two,'range' in two],[[],'9:16','',undefined,{resolution:1080,fps:60},false,false,false])
 assert.deepEqual([two.name,two._revision,two.studio],['P',4,{items:[]}],'the project itself is shared')
 const back=Timelines.open(two,'main')
 for(const key of Timelines.FIELDS)assert.deepEqual(back[key],one[key],key)
 assert.equal(Timelines.open(back,'main'),back)
 assert.equal(Timelines.open(back,'nothing'),back)
 const three=Timelines.copy(back,'main',newId)
 assert.deepEqual(names(three),['Timeline 1','*Timeline 1 (bản sao)','Timeline 2'])
 three.clips[0].end=9
 assert.equal(Timelines.open(three,'main').clips[0].end,2,'a copy is its own')
 const named=Timelines.rename(three,'main','  '+'x'.repeat(70))
 assert.equal(Timelines.list(named)[0].name,'x'.repeat(60))
 assert.equal(Timelines.rename(named,'main','   '),named)
 const gone=Timelines.remove(named,named.timeline.id)
 assert.deepEqual(names(gone),['x'.repeat(60),'*Timeline 2'],'the neighbour is opened')
 const last=Timelines.remove(gone,'main')
 assert.deepEqual(names(last),['*Timeline 2'])
 assert.equal(Timelines.remove(last,last.timeline.id),last,'the last one stays')
 // Back to one untouched timeline, the project has no extra fields again.
 const plain=Timelines.remove(Timelines.add(one,newId),'t'+count)
 assert.deepEqual(plain,one)
 let many=one
 for(let i=0;i<30;i++)many=Timelines.add(many,newId)
 assert.equal(Timelines.list(many).length,Timelines.MAX)
 assert.equal(Timelines.copy(many,'main',newId),many)
 assert.equal(new Set(Timelines.list(many).map(t=>t.name)).size,Timelines.MAX)
})

test('stored timelines are not trusted',()=>{
 const d={...project(),timeline:{id:'../x',name:7,at:'9'},timelines:[null,'x',{id:'__proto__ x'},{id:'main'},{id:'ok',name:{},clips:'no',layers:[null,{uid:'u'}],opt:{ratio:'__proto__'},compounds:[1]},{id:'ok'}]}
 // A place past the end is the last one.
 assert.deepEqual(names(d),['Timeline','*Timeline 1'])
 const other=Timelines.open(d,'ok')
 assert.deepEqual([other.clips,other.layers,other.opt,'compounds' in other],[[],[{uid:'u'}],d.opt,false])
 assert.equal(Timelines.list({...d,timelines:{}}).length,1)
})

test('media of every timeline is in use, also inside compounds and their remembered looks',()=>{
 const two=Timelines.add(project(),newId)
 two.layers=[{uid:'c',kind:'video',id:id(4,'webm'),inside:{layers:[{kind:'video',id:id(5),inside:{layers:[{kind:'image',id:id(6,'png'),lut:id(7,'cube')}]}}]}}]
 two.compounds={'c-1':{layer:{lut:id(8,'cube')}}}
 const used=Timelines.used(Timelines.open(two,'main'))
 for(const x of [id(1),id(2,'png'),id(3,'wav'),id(4,'webm'),id(5),id(6,'png'),id(7,'cube'),id(8,'cube')])assert.ok(used.has(x),x)
})

test('undo never brings one timeline into another',()=>{
 const history=EditHistory()
 let d=project()
 history.push(d,0);d.clips[0].end=3;history.settle(d,0)
 d=Timelines.add(d,newId)
 history.clear()
 assert.deepEqual([history.length,history.redoLength,history.undo(d,0)],[0,0,null])
 // A step taken afterwards does not carry the other timelines.
 history.push(d,0);d.clips.push({id:id(9),start:0,end:1});history.settle(d,0)
 const [was]=history.undo(d,0)
 assert.deepEqual([was.clips,names(was)],[[],['Timeline 1','*Timeline 2']])
})

test('a template stores the open timeline only, with what lies inside its compounds',()=>{
 const film=id(1),logo=id(2,'png'),baked=id(4,'webm'),hidden=id(6,'png')
 const data={name:'x',assets:[{id:film,video:true,len:9},{id:logo,video:true,image:true,len:5},{id:baked,video:true,alpha:true,len:3},{id:hidden,image:true,video:true,len:5}],
  clips:[{id:film,start:0,end:8}],opt:{ratio:'16:9'},
  layers:[{uid:'c',kind:'video',id:baked,alpha:true,at:1,duration:3,inside:{duration:3,layers:[{uid:'i',kind:'image',id:logo,at:0,duration:3,evil:'x'},{uid:'x',kind:'image',id:'../../etc.png',at:0,duration:1}]}}]}
 data.timelines=[{id:'b',name:'B',clips:[{id:film,start:0,end:1}],layers:[{uid:'z',kind:'image',id:hidden,at:0,duration:1}]}]
 data.timeline={id:'main',name:'A',at:0}
 const made=Template.fromProject(data)
 assert.deepEqual(made.assets.map(m=>m.id),[logo,baked],'the footage stays behind')
 assert.ok(!made.assets.some(m=>m.id===hidden),'the other timeline is left out')
 assert.ok(!('timelines' in made))
 assert.equal(made.layers[0].id,baked)
 assert.deepEqual(made.layers[0].inside.layers.map(l=>l.id),[logo],'inside layers are checked like the others')
 const built=Template.build(made,[{id:film,name:'v',video:true,len:9}],{name:'y',newId:()=>'n'+ ++count})
 assert.equal(built.data.layers[0].inside.layers[0].id,logo)
 // Voice-overs stay behind, so a compound that has one is taken apart.
 const voice=id(7,'wav')
 data.assets.push({id:voice,video:false,len:3})
 data.layers[0].lowersMusic=true
 data.layers[0].inside.layers=[data.layers[0].inside.layers[0],{uid:'v',kind:'audio',id:voice,at:0,duration:3,lowersMusic:true}]
 const without=Template.fromProject(data)
 assert.deepEqual(without.layers.map(l=>[l.id,l.at]),[[logo,1]])
 assert.ok(!without.assets.some(m=>m.id===voice||m.id===baked))
 assert.equal(Template.fromProject(data,{spoken:true}).layers[0].id,baked)
})

test('a relink reaches background timelines and the insides of compounds',async t=>{
 const home=fs.mkdtempSync(p.join(os.tmpdir(),'lumacut-timelines-')),dir=p.join(home,'Projects'),media=x=>p.join(home,x)
 t.after(()=>fs.rmSync(home,{recursive:true,force:true}))
 fs.mkdirSync(dir)
 const lost=id(1,'png'),found=id(2,'png')
 fs.writeFileSync(media(found),'x')
 const layer={uid:'c',kind:'video',id:id(3,'webm'),inside:{layers:[{kind:'image',id:lost}]}}
 fs.writeFileSync(p.join(dir,'default.json'),JSON.stringify({updated:1,archived:false,data:{_revision:1,name:'x',assets:[{id:lost,video:true,image:true,len:5}],clips:[],timeline:{id:'main',name:'A',at:0},
  timelines:[{id:'b',name:'B',clips:[],layers:[layer],opt:{music:lost},compounds:{'c-1':{layer:{lut:lost}}}}]}}))
 const projects=require('../src/server/projects.cjs')({home,media,probe:async()=>({len:5,video:true,image:true}),active:()=>null})
 assert.deepEqual(projects.list().projects[0].missing,[lost])
 await projects.change({action:'relink',id:'default',source:lost,replacement:found})
 const [b]=JSON.parse(fs.readFileSync(p.join(dir,'default.json'))).data.timelines
 assert.deepEqual([b.layers[0].inside.layers[0].id,b.opt.music,b.compounds['c-1'].layer.lut],[found,found,found])
})

'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),p=require('node:path')
const createChannels=require('../src/server/channels.cjs'),{classify,variant}=createChannels

function temp(t){
 const home=fs.mkdtempSync(p.join(os.tmpdir(),'luma-channels-'))
 t.after(()=>fs.rmSync(home,{recursive:true,force:true}))
 return home
}
const add=(store,fields)=>store.change({action:'create',platform:'tiktok',...fields}).channels.at(-1)
function talk(text,seconds=60){
 const words=text.split(' '),lines=[]
 for(let i=0;i<words.length;i+=8){
  const s=lines.length*seconds/Math.ceil(words.length/8)
  lines.push({s,e:s+seconds/Math.ceil(words.length/8)*.9,t:words.slice(i,i+8).join(' ')})
 }
 return {duration:seconds,lines}
}
const chatter=Array(8).fill('hôm nay chúng ta nói chuyện về công việc và cuộc sống').join(' ')
const twoShot={offsets:Array(300).fill(.5),rate:10,split:{left:.25,right:.75,coverage:.9},multi:280,evidence:90,switches:6}
const oneFace={offsets:Array(300).fill(.5),rate:10,split:null,multi:0,evidence:0,switches:0}
const tutorialVi='Hôm nay mình hướng dẫn các bạn cách làm bánh. Nguyên liệu gồm bột và trứng. Bước 1 là đánh trứng thật đều tay. Bước 2 là cho bột vào tô. Sau đó trộn nhẹ cho đến khi mịn. Cuối cùng cho vào lò nướng ba mươi phút là xong món này.'
const tutorialEn='In this tutorial I will show you how to set up the app on your computer. Step one, open the website and click download. Then install the file. Next, select your language. Finally press the start button and you are ready to go with it.'

test('CRUD, persistence and known fields only',t=>{
 const home=temp(t),store=createChannels({home})
 assert.deepEqual(store.list(),{channels:[],warnings:[]})
 const a=add(store,{name:'  Bếp Nhà  ',defaultPreset:'d',presets:{podcast:'x',tutorial:''},overrides:{fps:'60',subs:false},secret:'no'})
 assert.equal(a.name,'Bếp Nhà')
 assert.deepEqual(Object.keys(a),['id','name','platform','defaultPreset','presets','overrides','maxSeconds'])
 assert.deepEqual(a.presets,{podcast:'x'})
 assert.deepEqual(a.overrides,{fps:60,subs:false})
 store.change({action:'update',id:a.id,name:'bếp nhà',platform:'reels',defaultPreset:null,maxSeconds:45})
 const again=createChannels({home}).get(a.id)
 assert.deepEqual(again,{id:a.id,name:'bếp nhà',platform:'reels',defaultPreset:null,presets:{podcast:'x'},overrides:{fps:60,subs:false},maxSeconds:45})
 again.presets.podcast='changed'
 createChannels({home}).list().channels[0].name='changed'
 assert.equal(store.get(a.id).presets.podcast,'x')
 assert.equal(fs.existsSync(p.join(home,'Channels.json.new')),false)
 assert.deepEqual(store.change({action:'remove',id:a.id}).channels,[])
 assert.deepEqual(createChannels({home}).list().channels,[])
})

test('validation failures leave stored data unchanged',t=>{
 const home=temp(t),store=createChannels({home})
 const a=add(store,{name:'Đời Sống'}),b=add(store,{name:'B'})
 const before=fs.readFileSync(p.join(home,'Channels.json'),'utf8')
 const bad=[
  {action:'create',name:'',platform:'tiktok'},{action:'create',name:'   ',platform:'tiktok'},
  {action:'create',name:'x'.repeat(61),platform:'tiktok'},{action:'create',name:5,platform:'tiktok'},
  {action:'create',name:'a\nb',platform:'tiktok'},{action:'create',name:' đỜI SỐNG ',platform:'tiktok'},
  {action:'create',name:'Đời Sống'.normalize('NFD'),platform:'tiktok'},
  {action:'create',name:'C',platform:'youtube'},{action:'create',name:'C',platform:'constructor'},{action:'create',name:'C'},
  {action:'create',name:'C',platform:'tiktok',presets:{vlog:'x'}},{action:'create',name:'C',platform:'tiktok',presets:[]},
  {action:'create',name:'C',platform:'tiktok',presets:{podcast:5}},{action:'create',name:'C',platform:'tiktok',defaultPreset:{}},
  {action:'update',id:b.id,name:'đời sống'},{action:'update',id:'nope',name:'z'},{action:'remove',id:'nope'},
  {action:'publish',id:a.id},{},undefined,
  ...[{ratio:'16:9'},{layers:[]},{rolls:[]},{music:'x'},{unknown:1},{fps:25},{resolution:999},{seconds:4},{seconds:''},{count:1.5},
   {subs:'yes'},{hd:'0'},{karaoke:'red'},{tone:'beep'},{pauseSec:9},{zoomPct:31},{focus:'x'.repeat(201)}].map(overrides=>({action:'update',id:a.id,overrides})),
  ...[9,601,'abc',true].map(maxSeconds=>({action:'update',id:a.id,maxSeconds}))
 ]
 for(const request of bad)assert.throws(()=>store.change(request),Error,JSON.stringify(request))
 assert.throws(()=>store.get('nope'))
 assert.throws(()=>store.resolve({channelId:'nope'}))
 assert.equal(fs.readFileSync(p.join(home,'Channels.json'),'utf8'),before)
 assert.equal(store.list().channels.length,2)
 assert.equal(add(store,{name:'x'.repeat(60)}).name.length,60)
})

test('prototype pollution keys are rejected',t=>{
 const store=createChannels({home:temp(t)}),a=add(store,{name:'A'})
 for(const json of ['{"__proto__":{"polluted":1}}','{"constructor":{"polluted":1}}','{"prototype":1}','{"toString":1}']){
  assert.throws(()=>store.change({action:'update',id:a.id,overrides:JSON.parse(json)}))
  assert.throws(()=>store.change({action:'update',id:a.id,presets:JSON.parse(json)}))
  assert.throws(()=>variant({},{...a,overrides:JSON.parse(json)}))
 }
 assert.throws(()=>store.change({action:'update',id:a.id,overrides:{__proto__:{fps:60}}}))
 assert.throws(()=>store.change({action:'update',id:a.id,defaultPreset:'__proto__'}))
 assert.throws(()=>store.change({action:'__proto__',id:a.id}))
 const out=variant(JSON.parse('{"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":1}},"fps":60}'),a)
 assert.equal(out.polluted,undefined)
 assert.equal(Object.getPrototypeOf(out),Object.prototype)
 assert.equal(Object.hasOwn(out,'constructor'),false)
 assert.equal({}.polluted,undefined)
})

test('resolve order, deleted presets and warnings',t=>{
 const store=createChannels({home:temp(t)})
 const a=add(store,{name:'A',defaultPreset:'def',presets:{podcast:'pod'},overrides:{karaoke:'mint'}})
 const presets=['man','pod','def'].map(id=>({id,name:id,options:{karaoke:'gold',focus:id}}))
 const features={...talk(chatter),tracks:[twoShot]}
 const run=extra=>store.resolve({channelId:a.id,features,presets,...extra})
 let r=run({manualPreset:'man'})
 assert.deepEqual([r.preset.id,r.type,r.warnings],['man','podcast',[]])
 assert.equal(r.options.focus,'man')
 assert.equal(r.options.karaoke,'mint')
 assert.deepEqual([r.options.channelId,r.options.platform,r.options.ratio],[a.id,'tiktok','9:16'])
 assert.equal(run().preset.id,'pod')
 assert.equal(run({features:talk(chatter)}).preset.id,'def')
 r=run({manualPreset:'gone'})
 assert.equal(r.preset.id,'pod')
 assert.equal(r.warnings.length,1)
 r=run({presets:presets.filter(x=>x.id==='def')})
 assert.equal(r.preset.id,'def')
 assert.equal(r.warnings.length,1)
 r=run({manualPreset:'gone',presets:[]})
 assert.equal(r.preset,null)
 assert.equal(r.warnings.length,3)
 assert.ok(r.reason)
 assert.equal(r.options.channelId,a.id)
 r=run({presets:undefined,features:undefined})
 assert.deepEqual([r.preset,r.type],[null,'general'])
 run({manualPreset:'man'}).preset.options.focus='changed'
 assert.equal(presets[0].options.focus,'man')
})

test('classify each content type in Vietnamese and English',()=>{
 const podcast=classify({...talk(chatter),tracks:[twoShot]})
 assert.equal(podcast.type,'podcast')
 assert.equal(podcast.confidence,.85)
 assert.equal(classify({...talk(Array(8).fill('so today we are talking about our work and our life').join(' ')),tracks:[{...twoShot,switches:0}]}).confidence,.7)
 assert.equal(classify({...talk(chatter),tracks:[{...twoShot,split:null}]}).type,'podcast')
 for(const text of [tutorialVi,tutorialVi.normalize('NFD'),tutorialEn])assert.equal(classify(talk(text)).type,'tutorial',text)
 assert.equal(classify({duration:60,lines:[]}).type,'lowtalk')
 assert.equal(classify({duration:60,lines:[{s:0,e:60,t:'[Âm nhạc]'}]}).type,'lowtalk')
 assert.equal(classify({duration:120,lines:[{s:4,e:6,t:'xin chào'}]}).type,'lowtalk')
 for(const result of [podcast,classify(talk(tutorialVi)),classify({duration:60,lines:[]})]){
  assert.ok(result.confidence>0&&result.confidence<1)
  assert.ok(result.reasons.length)
 }
})

test('lines from analysis items keep absolute source timestamps',()=>{
 const {lines}=talk(chatter),later=lines.map(x=>({...x,s:x.s+3600,e:x.e+3600}))
 assert.equal(classify({duration:60,lines:later,tracks:[twoShot]}).type,'podcast')
 assert.equal(classify({duration:60,lines:later.slice(0,1)}).type,'lowtalk')
})

test('ambiguous, weak and empty input stays general',()=>{
 const inputs=[undefined,null,{},{duration:60},{lines:[]},{duration:5,lines:[]},{tracks:[twoShot]},
  talk(chatter),
  {...talk(chatter),tracks:[oneFace]},
  {...talk(chatter),tracks:[null,{},{...twoShot,offsets:Array(50).fill(.5)}]},
  {...talk('xin chào'),tracks:[twoShot]},
  talk('how to be happy is a question many people ask '.repeat(8).trim()),
  talk('bước 1 bước 2 sau đó '+chatter.repeat(8)),
  {...talk(tutorialVi),tracks:[twoShot]}]
 for(const input of inputs){
  const result=classify(input)
  assert.deepEqual([result.type,result.confidence],['general',0],JSON.stringify(input)?.slice(0,200))
  assert.ok(result.reasons.length)
 }
 const features={...talk(tutorialEn),tracks:[twoShot]},copy=structuredClone(features)
 assert.deepEqual(classify(features),classify(features))
 assert.deepEqual(features,copy)
})

test('one source gives separate variants for three platforms without mutation',t=>{
 const store=createChannels({home:temp(t)})
 const source={ratio:'16:9',seconds:'90',subs:true,rolls:[{id:'r',len:3}]},copy=structuredClone(source)
 const out=['tiktok','reels','shorts'].map(platform=>variant(source,add(store,{name:'Kênh '+platform,platform})))
 assert.deepEqual(source,copy)
 assert.deepEqual(out.map(x=>x.ratio),['9:16','9:16','9:16'])
 assert.deepEqual(out.map(x=>x.platform),['tiktok','reels','shorts'])
 assert.deepEqual(out.map(x=>x.maxSeconds),[180,90,60])
 assert.deepEqual(out.map(x=>x.seconds),[90,73,49])
 for(const x of out)assert.ok(x.seconds*1.22+.18<=x.maxSeconds)
 assert.equal(new Set(out.map(x=>x.label)).size,3)
 assert.equal(new Set(out.map(x=>x.channelId)).size,3)
 out[0].rolls[0].len=99
 assert.equal(source.rolls[0].len,3)
 assert.equal(out[1].rolls[0].len,3)
 assert.throws(()=>variant(source,{platform:'x'}))
 assert.throws(()=>variant(source))
})

test('channel limits and overrides',()=>{
 const channel={id:'abc',name:'A',platform:'shorts',overrides:{},maxSeconds:null}
 assert.equal(variant({},channel).seconds,30)
 assert.equal(variant({seconds:15},channel).seconds,15)
 assert.equal(variant(undefined,channel).seconds,30)
 assert.equal(variant({seconds:180},{...channel,maxSeconds:300}).seconds,180)
 assert.equal(variant({seconds:60},{...channel,maxSeconds:10}).seconds,8)
 assert.equal(variant({seconds:60,maxSeconds:999},channel).maxSeconds,60)
 assert.equal(variant({seconds:15},{...channel,overrides:{seconds:90}}).seconds,49)
 const hd=variant({resolution:'2160',fps:30,subs:true,ratio:'1:1'},{...channel,overrides:{hd:'1',fps:60,subs:false}})
 assert.deepEqual([hd.resolution,hd.hd,hd.fps,hd.subs,hd.ratio],[undefined,'1',60,false,'9:16'])
 assert.equal(variant({resolution:2160},channel).resolution,2160)
 assert.equal(variant({},{...channel,overrides:{hd:'',resolution:1080}}).resolution,1080)
})

test('labels are filename safe',()=>{
 const make=(name,id='12345678-aaaa')=>variant({},{id,name,platform:'reels'}).label
 assert.equal(make('Đời sống: Ẩm thực/Việt?'),'Doi-song-Am-thuc-Viet-Reels-12345678')
 for(const name of ['CON','nul','com1','LPT9','..','a<b>:"c"/\\|?*. ','美食频道','x'.repeat(60),'Tên. ']){
  const label=make(name)
  assert.match(label,/^[A-Za-z0-9-]+$/,name)
  assert.ok(label.length<=60,name)
  assert.doesNotMatch(label,/^(con|prn|aux|nul|com\d|lpt\d)(-Reels|$)/i,name)
 }
 assert.match(make('美食频道'),/^Kenh-Reels-/)
 assert.notEqual(make('Bếp','11111111'),make('Bep','22222222'))
})

test('corrupt file is kept aside and the store starts empty',t=>{
 const home=temp(t),file=p.join(home,'Channels.json')
 for(const [i,text] of ['{not json','null','{"channels":5}','{"channels":[{"id":"a","name":"A","platform":"myspace"}]}'].entries()){
  fs.writeFileSync(file,text)
  const store=createChannels({home}),{channels,warnings}=store.list()
  assert.deepEqual(channels,[])
  assert.equal(warnings.length,1)
  assert.equal(fs.existsSync(file),false)
  const kept=fs.readdirSync(home).filter(x=>x.startsWith('Channels.json.bad'))
  assert.ok(kept.some(x=>fs.readFileSync(p.join(home,x),'utf8')===text))
  if(!i)assert.deepEqual(kept,['Channels.json.bad'])
  add(store,{name:'Mới '+i})
  assert.equal(createChannels({home}).list().channels.length,1)
 }
 assert.equal(fs.readFileSync(file+'.bad','utf8'),'{not json')
})

test('a byte order mark from a Windows editor is accepted',t=>{
 const home=temp(t)
 fs.writeFileSync(p.join(home,'Channels.json'),'\uFEFF{"channels":[{"id":"a","name":"A","platform":"shorts"}]}')
 const {channels,warnings}=createChannels({home}).list()
 assert.equal(channels.length,1)
 assert.deepEqual(warnings,[])
})

test('an unreadable or unwritable Channels.json never stops the app, is kept, and hides its path',()=>{
 const fs=require('node:fs'),p=require('node:path'),create=require('../src/server/channels.cjs')
 const dir=fs.mkdtempSync(p.join(require('node:os').tmpdir(),'channels-lock-')),file=p.join(dir,'Channels.json'),read=fs.readFileSync
 try{
  create({home:dir}).change({action:'create',name:'A',platform:'tiktok'})
  const before=read(file,'utf8')
  fs.readFileSync=(name,...args)=>{if(name===file)throw Object.assign(Error('busy '+file),{code:'EBUSY'});return read(name,...args)}
  let store
  try{
   store=create({home:dir})
   assert.match(store.list().warnings[0],/Không đọc được/)
   assert.throws(()=>store.get('x'),{code:'EBUSY'})
   assert.throws(()=>store.change({action:'create',name:'B',platform:'tiktok'}),/Không đọc được/)
  }finally{fs.readFileSync=read}
  // Read again by itself once the lock is gone.
  assert.deepEqual([store.list().channels.map(x=>x.name),store.list().warnings,store.locked()],[['A'],[],false])
  assert.equal(read(file,'utf8'),before)
  fs.mkdirSync(file+'.new')
  assert.throws(()=>create({home:dir}).change({action:'create',name:'B',platform:'tiktok'}),e=>/Không lưu được/.test(e.message)&&!e.message.includes(dir))
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})

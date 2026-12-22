'use strict'
process.env.TZ='Asia/Ho_Chi_Minh'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),p=require('node:path'),vm=require('node:vm')
const web=name=>p.join(__dirname,'../src/web',name),read=name=>fs.readFileSync(web(name),'utf8')
const helpers=require('../src/web/automation.js')
const html=read('studio.html')

// A very small DOM: just what automation.js and batch.js touch. Like a browser, moving or removing
// the focused element blurs it, and innerHTML is refused so server data can only arrive as text.
function dom(){
 const doc={activeElement:null}
 class Node{
  constructor(tag){
   Object.assign(this,{tagName:tag.toUpperCase(),children:[],parentNode:null,className:'',hidden:false,value:'',checked:false,disabled:false,dataset:{},attributes:{},own:'',open:false})
  }
  set innerHTML(v){throw Error('innerHTML used')}
  get textContent(){return this.own+this.children.map(x=>x.textContent??x).join('')}
  set textContent(v){this.replaceChildren();this.own=String(v??'')}
  get nextSibling(){return this.parentNode?.children[this.parentNode.children.indexOf(this)+1]||null}
  get childElementCount(){return this.children.length}
  contains(node){return !!node&&(node===this||this.children.some(x=>x.contains?.(node)))}
  remove(){
   if(this.contains(doc.activeElement))doc.activeElement=doc.body
   const list=this.parentNode?.children
   if(list)list.splice(list.indexOf(this),1)
   this.parentNode=null
  }
  insertBefore(node,ref){
   if(typeof node==='object')node.remove()
   const at=ref?this.children.indexOf(ref):this.children.length
   assert.ok(at>=0,'insertBefore reference is not a child')
   this.children.splice(at,0,node);node.parentNode=this
   return node
  }
  append(...nodes){for(const node of nodes)this.insertBefore(typeof node==='object'?node:text(node),null)}
  replaceChildren(...nodes){for(const child of [...this.children])child.remove();this.own='';this.append(...nodes)}
  setAttribute(k,v){this.attributes[k]=String(v)}
  getAttribute(k){return this.attributes[k]??null}
  removeAttribute(k){delete this.attributes[k]}
  focus(){doc.activeElement=this}
  showModal(){this.open=true}
  close(){this.open=false;this.onclose?.()}
  scrollIntoView(){}
  all(){return [this,...this.children.flatMap(x=>x.all())]}
 }
 function text(value){const n=new Node('#text');n.own=String(value);return n}
 doc.body=new Node('body');doc.activeElement=doc.body
 const ids=new Map()
 for(const [,tag,id] of html.matchAll(/<([a-z0-9]+)[^<>]*? id="([^"]+)"/g)){
  const node=new Node(tag);node.id=id;ids.set(id,node);doc.body.append(node)
 }
 doc.createElement=tag=>new Node(tag)
 doc.getElementById=id=>ids.get(id)||null
 return doc
}

function page({queue,automation,history}={}){
 const document=dom(),calls=[],notices=[],fetched=[]
 const server={
  queue:queue||{paused:false,items:[],presets:[],schedule:null,limits:{gpu:true,background:false,minFreeGB:0},waiting:null},
  automation:automation||{channels:[],warnings:[],presets:[],watch:{warning:null,folders:[]}}
 }
 const context=vm.createContext({
  document,window:{},URLSearchParams,console,confirm:()=>true,
  Option:function(label,value){const n=document.createElement('option');n.textContent=label;n.value=value??label;return n},
  setTimeout:()=>0,clearTimeout(){},setInterval:()=>0,
  Projects:{route:path=>path+'?pid=p1'},
  api:async(route,data)=>{
   calls.push([route,data&&JSON.parse(JSON.stringify(data))])
   if(route==='projects')return {projects:[{id:'p1',name:'Dự án thử'}]}
   if(route==='queue')return structuredClone(data?.action==='add'?{...server.queue,duplicates:server.duplicates||0}:server.queue)
   return structuredClone(server.automation)
  },
  fetch:async url=>{fetched.push(url);return {ok:true,json:async()=>structuredClone(history)}},
  notice:x=>notices.push(x),save:async()=>true,settings(){},results(){},run(){},fit(){},editInfo(){},active(){},
  videos:()=>[{id:'a.mp4',name:'a'},{id:'b.mp4',name:'b'}],start:()=>new Promise(()=>{}),controls:[],
  state:{opt:{roll:false,rolls:[],min:55}},project:{assets:[]}
 })
 context.window.window=context.window
 vm.runInContext("const $=id=>document.getElementById(id),on=(id,fn)=>$(id).onclick=fn\nconst el=(tag,text,cls='')=>{let x=document.createElement(tag);x.textContent=text;x.className=cls;return x}",context)
 vm.runInContext(read('automation.js'),context,{filename:'automation.js'})
 context.Automation=context.window.Automation
 vm.runInContext(read('batch.js'),context,{filename:'batch.js'})
 const $=id=>document.getElementById(id)
 return {document,context,calls,notices,fetched,server,$,draw:next=>{context.next=next;vm.runInContext('drawQueue(next)',context)}}
}
const tick=()=>new Promise(ok=>setImmediate(ok))
const job=(id,extra)=>({id,name:id+'.mp4',state:'queued',preset:'Tùy chỉnh',min:55,priority:'normal',notBefore:null,attempt:0,progress:'',...extra})
const queueOf=(...items)=>({paused:false,items,presets:[],schedule:null,limits:{gpu:true,background:false,minFreeGB:0},waiting:null})
const find=(root,match)=>root.all().find(match)

test('time window keeps overnight ranges and rejects empty or equal times',()=>{
 assert.equal(helpers.parseTime('00:00'),0)
 assert.equal(helpers.parseTime('23:59'),1439)
 for(const bad of ['','24:00','12:60','9:00'])assert.equal(helpers.parseTime(bad),null)
 assert.deepEqual(helpers.windowSpec('08:30','17:00'),{from:510,to:1020})
 assert.deepEqual(helpers.windowSpec('22:00','06:00'),{from:1320,to:360})
 assert.equal(helpers.windowText({from:1320,to:360}),'22:00–06:00 (qua đêm)')
 assert.equal(helpers.windowText({from:0,to:60}),'00:00–01:00')
 assert.throws(()=>helpers.windowSpec('08:00','08:00'),/khác nhau/)
 assert.throws(()=>helpers.windowSpec('08:00',''),/nhập đủ/)
})

test('start time is read and written as local time',()=>{
 const ms=Date.UTC(2026,11,22,2,30)
 assert.equal(helpers.fromLocalInput('2026-12-22T09:30'),ms)
 assert.equal(helpers.toLocalInput(ms),'2026-12-22T09:30')
 assert.equal(helpers.fromLocalInput('2026-12-22'),Date.UTC(2026,11,21,17))
 assert.equal(helpers.toLocalInput(null),'')
 for(const bad of ['','0002-01-01T00:00','2026-02-30T10:00','soon'])assert.equal(helpers.fromLocalInput(bad),null)
})

test('enqueue counts one job per video per channel',()=>{
 assert.match(helpers.enqueueMessage(2,0,0),/^Đã xếp 2 tác vụ\./)
 assert.match(helpers.enqueueMessage(2,3,0),/^Đã xếp 6 tác vụ \(2 video × 3 kênh\)\./)
 assert.match(helpers.enqueueMessage(2,3,4),/^Đã xếp 2 tác vụ .*Bỏ qua 4 tác vụ trùng\./)
 assert.equal(helpers.enqueueMessage(2,0,2),'Không có tác vụ mới. Bỏ qua 2 tác vụ trùng.')
})

test('null is shown as missing data, never as zero',()=>{
 for(const format of [helpers.numberText,helpers.percentText,helpers.sizeText,helpers.durationText,helpers.dateText])
  for(const value of [null,undefined])assert.equal(format(value),helpers.NONE)
 assert.equal(helpers.numberText(0),'0')
 assert.equal(helpers.percentText(0),'0%')
 assert.equal(helpers.sizeText(0),'0 B')
 assert.equal(helpers.totalText({total:null,unknown:0}),helpers.NONE)
 assert.equal(helpers.totalText({total:null,unknown:2}),helpers.NONE+' (chưa tính 2 lượt không rõ)')
 assert.equal(helpers.durationText(125000),'2 phút 5 giây')
})

test('refreshing recent runs keeps the older pages already loaded',()=>{
 const rows=(...ids)=>ids.map(runId=>({runId}))
 assert.deepEqual(helpers.mergeRuns(rows(3,2,1),{items:rows(4,3),next:'x'}),{items:rows(4,3,2,1),reset:false})
 assert.equal(helpers.mergeRuns(rows(2,1),{items:rows(9,8),next:'x'}).reset,true)
 assert.deepEqual(helpers.mergeRuns(rows(2,1),{items:[],next:null}).items,[])
})

test('reordering never moves the focused row',()=>{
 const document=dom(),parent=document.createElement('div')
 const [a,b,c,d]=[1,2,3,4].map(()=>document.createElement('div'))
 parent.append(a,b,c)
 for(const [order,keep] of [[[c,a,b],a],[[b,d,c,a],c],[[a,c],a],[[d,c,b,a],b]]){
  const attached=keep.parentNode===parent
  keep.focus()
  helpers.arrange(parent,order,attached?keep:undefined)
  assert.deepEqual(parent.children,order)
  if(attached)assert.ok(document.activeElement===keep,'focused row lost focus')
 }
})

test('studio.html has unique ids and loads automation.js between studio.js and batch.js',()=>{
 const ids=[...html.matchAll(/ id="([^"]+)"/g)].map(x=>x[1])
 assert.deepEqual(ids.filter((x,i)=>ids.indexOf(x)!==i&&!['sky','night','round'].includes(x)),[])
 const at=name=>html.indexOf('<script src="'+name+'">')
 assert.ok(at('studio.js')<at('automation.js')&&at('automation.js')<at('batch.js'))
 assert.match(html,/href="automation\.css"/)
 assert.doesNotMatch(read('automation.js')+read('batch.js'),/innerHTML|insertAdjacentHTML|outerHTML/)
})

const hostile='<img src=x onerror=alert(1)>"\'&'
test('hostile names stay plain text in channels, folders and queue rows',async()=>{
 const t=page({automation:{channels:[{id:'c1',name:hostile,platform:'tiktok',defaultPreset:'gone',presets:{},overrides:{},maxSeconds:null}],warnings:[hostile],presets:[],
  watch:{warning:null,folders:[{id:'f1',path:hostile,pid:'p1',enabled:true,error:hostile,channels:['c1','removed'],preset:hostile,total:1,
   files:[{id:'x',name:hostile,state:'error',error:hostile,size:null,at:1}]}]}}})
 await t.context.Automation.refresh()
 t.draw(queueOf(job('j1',{name:hostile,state:'error',progress:'',info:hostile,about:{channel:hostile,platform:'reels',preset:hostile,type:null,reason:hostile,warnings:[hostile]}})))
 for(const id of ['channelList','folderList','enqueueChannelList','jobs','autoWarnings']){
  assert.ok(t.$(id).textContent.includes(hostile),id)
  assert.ok(!t.$(id).all().some(x=>x.tagName==='IMG'),id)
 }
 assert.match(t.$('channelList').textContent,/Preset không còn tồn tại/)
 assert.match(t.$('folderList').textContent,/Kênh đã xóa/)
 assert.match(t.$('folderList').textContent,new RegExp(helpers.NONE))
})

test('a queue redraw keeps focus, open select and a half-typed start time',()=>{
 const t=page(),first=job('one'),second=job('two')
 t.draw(queueOf(first,second))
 const rowOf=name=>t.$('jobs').children.find(x=>x.textContent.includes(name))
 const row=rowOf('one.mp4'),select=find(row,x=>x.tagName==='SELECT'),time=find(row,x=>x.type==='datetime-local')
 time.value='2027-01-02T08:00';time.oninput()
 select.focus();select.value='low'
 t.draw(queueOf(second,{...first,progress:'Video 1',attempt:2}))
 assert.equal(rowOf('one.mp4'),row)
 assert.equal(t.document.activeElement,select)
 assert.equal(select.value,'low')
 assert.equal(time.value,'2027-01-02T08:00')
 assert.match(row.textContent,/Lần chạy 2/)
 assert.deepEqual(t.$('jobs').children.map(x=>x===row),[false,true])
 select.blur?.();t.document.body.focus()
 t.draw(queueOf({...first,priority:'high'},second))
 assert.equal(select.value,'high')
 t.draw(queueOf({...first,state:'running'}))
 assert.equal(t.$('jobs').children.length,1)
 assert.equal(find(row,x=>x.className==='row jobPlan').hidden,true)
})

test('queue schedule and limits send what the server expects',async()=>{
 const t=page()
 t.$('windowFrom').value='22:00';t.$('windowTo').value='06:00'
 await t.$('setWindow').onclick()
 assert.deepEqual(t.calls.at(-1),['queue',{action:'schedule',window:{from:1320,to:360}}])
 await t.$('clearWindow').onclick()
 assert.deepEqual(t.calls.at(-1),['queue',{action:'schedule',window:null}])
 t.$('limitCpu').checked=true
 await t.$('limitCpu').onchange()
 assert.deepEqual(t.calls.at(-1),['queue',{action:'limits',gpu:false}])
 t.server.queue=queueOf(job('one'));t.draw(t.server.queue)
 const time=find(t.$('jobs'),x=>x.type==='datetime-local')
 time.value='2027-01-02T08:00'
 await find(t.$('jobs'),x=>x.textContent==='Đặt giờ'&&x.tagName==='BUTTON').onclick()
 assert.deepEqual(t.calls.at(-1),['queue',{action:'schedule',notBefore:helpers.fromLocalInput('2027-01-02T08:00'),id:'one'}])
})

const channel=(id,name)=>({id,name,platform:'shorts',defaultPreset:null,presets:{},overrides:{min:70},maxSeconds:50})
const automationWith=(...channels)=>({channels,warnings:[],presets:[{id:'s1',name:'Mẫu',pid:'p1'}],watch:{warning:null,folders:[]}})
test('enqueue sends checked channels, opt.manual and ignores a double click',async()=>{
 const t=page({automation:automationWith(channel('c1','Một'),channel('c2','Hai'))})
 await t.context.Automation.refresh()
 assert.equal(t.$('enqueueChannels').hidden,false)
 for(const input of t.$('enqueueChannelList').all().filter(x=>x.type==='checkbox')){input.checked=true;input.onchange()}
 assert.equal(t.$('enqueueManual').disabled,false)
 t.$('enqueueManual').checked=true
 t.server.duplicates=1
 const first=t.$('enqueue').onclick()
 assert.equal(t.$('enqueue').disabled,true)
 await first
 const sent=t.calls.filter(x=>x[1]?.action==='add')
 assert.equal(sent.length,1)
 assert.deepEqual(sent[0][1].channels,['c1','c2'])
 assert.equal(sent[0][1].opt.manual,true)
 assert.match(t.notices.at(-1),/^Đã xếp 3 tác vụ \(2 video × 2 kênh\)\. Bỏ qua 1 tác vụ trùng\./)
})

test('without channels the enqueue request stays as before',async()=>{
 const t=page()
 await t.context.Automation.refresh()
 assert.equal(t.$('enqueueChannels').hidden,true)
 await t.$('enqueue').onclick()
 const sent=t.calls.find(x=>x[1]?.action==='add')[1]
 assert.ok(!('channels' in sent)&&!('manual' in sent.opt))
})

test('editing a channel leaves overrides to the server and cannot be submitted twice',async()=>{
 const t=page({automation:automationWith({...channel('c1','Một'),defaultPreset:'gone',presets:{tutorial:'s1'}})})
 await t.context.Automation.refresh()
 find(t.$('channelList'),x=>x.textContent==='Sửa').onclick(null)
 assert.match(t.$('channelPreset').textContent,/Preset không còn tồn tại/)
 const event={preventDefault(){}}
 await Promise.all([t.$('channelForm').onsubmit(event),t.$('channelForm').onsubmit(event)])
 const sent=t.calls.filter(x=>x[0]==='channels')
 assert.equal(sent.length,1)
 assert.deepEqual(sent[0][1],{action:'update',id:'c1',name:'Một',platform:'shorts',defaultPreset:'gone',presets:{tutorial:'s1'},maxSeconds:50})
 assert.equal(t.$('channelForm').hidden,true)
})

test('statistics build a valid query and show null as missing data',async()=>{
 const timing={count:0,unknown:0,average:null,median:null}
 const history={list:{items:[{runId:'r1',name:hostile,state:'error',error:hostile,ended:1,preset:null,channel:null,clips:null,bytes:null,runMs:null,cached:null}],next:'1:r1',skipped:0},
  summary:{total:1,states:{done:0,skipped:0,cancelled:0,error:1},errorRate:null,runMs:{cached:timing,uncached:timing,unknown:timing},
   bytes:{total:null,unknown:0},clips:{total:null,unknown:0},byPreset:[],byChannel:[]}}
 const t=page({history})
 await t.$('openAutomation').onclick()
 await t.$('tabStats').onclick()
 assert.equal(t.fetched.at(-1),'history?pid=p1')
 assert.ok(t.$('runList').textContent.includes(hostile))
 assert.match(t.$('statsSummary').textContent,new RegExp('Dung lượng đã xuất'+helpers.NONE))
 assert.equal(t.$('moreRuns').hidden,false)
 await t.$('moreRuns').onclick()
 assert.equal(t.fetched.at(-1),'history?pid=p1&before=1%3Ar1')
 t.$('scopeAll').checked=true
 await t.$('scopeAll').onchange();await tick()
 assert.equal(t.fetched.at(-1),'history?pid=p1&all=1')
 t.$('clearBefore').value='2026-12-01'
 await t.$('clearHistoryForm').onsubmit({preventDefault(){}})
 assert.deepEqual(t.calls.find(x=>x[0]==='history'),['history',{before:Date.UTC(2026,10,30,17)}])
})

const folder=extra=>({id:'f1',path:'D:\\Video',pid:'p1',enabled:true,error:null,channels:[],preset:'',total:0,files:[],...extra})
test('editing a folder drops deleted channels and sends the current settings',async()=>{
 const warning='Có kênh đã bị xóa. Hãy chọn lại kênh cho thư mục này.'
 const t=page({automation:{...automationWith(channel('c1','Một'),channel('c2','Hai')),watch:{warning:null,folders:[folder({channels:['c1','dead'],error:warning})]}}})
 await t.context.Automation.refresh()
 const list=t.$('folderList')
 assert.match(list.textContent,/Một · Shorts, Kênh đã xóa/)
 assert.equal(find(list,x=>x.textContent===warning).className,'au-warn')
 find(list,x=>x.textContent==='Sửa'&&x.tagName==='BUTTON').onclick(null)
 assert.equal(t.$('folderEdit').hidden,false)
 const boxes=()=>t.$('folderEditChannels').all().filter(x=>x.type==='checkbox')
 assert.deepEqual(boxes().map(x=>x.checked),[true,false])
 const second=boxes()[1]
 second.checked=true;second.onchange()
 await t.context.Automation.refresh()
 assert.equal(boxes()[1],second)
 await t.$('folderEdit').onsubmit({preventDefault(){}})
 const sent=t.calls.find(x=>x[0]==='watch')[1]
 assert.deepEqual({action:sent.action,id:sent.id,channels:sent.channels},{action:'update',id:'f1',channels:['c1','c2']})
 assert.equal(sent.opt.min,55)
 assert.equal(t.$('folderEdit').hidden,true)
})

test('an unreadable Watch.json is shown as an alert',async()=>{
 const warning='Không đọc được Watch.json.'
 const t=page({automation:{...automationWith(),watch:{warning,folders:[]}}})
 await t.context.Automation.refresh()
 assert.equal(t.$('watchWarning').textContent,warning)
 assert.equal(t.$('watchWarning').hidden,false)
 assert.match(t.notices.at(-1),/Watch\.json/)
})

test('changes made while a form is being saved are kept',async()=>{
 const t=page({automation:{...automationWith(channel('c1','Một'),channel('c2','Hai')),watch:{warning:null,folders:[folder({channels:['c1']}),folder({id:'f2',path:'E:\\B',channels:[]})]}}})
 await t.context.Automation.refresh()
 let release
 const send=t.context.api
 t.context.api=async(...args)=>{if(args[1])await new Promise(ok=>{release=ok});return send(...args)}
 const event={preventDefault(){}},edit=(list,i)=>t.$(list).all().filter(x=>x.textContent==='Sửa'&&x.tagName==='BUTTON')[i].onclick(null)
 const box=i=>t.$('folderEditChannels').all().filter(x=>x.type==='checkbox')[i]
 async function during(form,act){
  release=null
  const saving=t.$(form).onsubmit(event)
  for(let i=0;!release;i++){assert.ok(i<1000,'timed out');await tick()}
  act();release();await saving
 }
 edit('folderList',0)
 await during('folderEdit',()=>{box(1).checked=true;box(1).onchange()})
 assert.equal(t.$('folderEdit').hidden,false)
 assert.equal(box(1).checked,true)
 assert.match(t.$('autoStatus').textContent,/lần nữa/)
 await during('folderEdit',()=>edit('folderList',1))
 assert.equal(t.$('folderEdit').hidden,false)
 assert.match(t.$('folderEditTitle').textContent,/E:/)
 await during('folderEdit',()=>{})
 assert.equal(t.$('folderEdit').hidden,true)
 edit('channelList',0)
 await during('channelForm',()=>{edit('channelList',1);t.$('channelName').value='Đang sửa'})
 assert.equal(t.$('channelForm').hidden,false)
 assert.equal(t.$('channelName').value,'Đang sửa')
 // A new channel that is edited further while it is created must be updated, not created twice.
 t.$('newChannel').onclick(null)
 t.$('channelName').value='Ba'
 t.server.automation.channels.push(channel('c3','Ba'))
 await during('channelForm',()=>{t.$('channelName').value='Ba sửa'})
 await during('channelForm',()=>{})
 assert.deepEqual(t.calls.filter(x=>x[0]==='channels').slice(-2).map(x=>[x[1].action,x[1].id]),[['create',undefined],['update','c3']])
 assert.equal(t.$('channelForm').hidden,true)
 t.$('folderPath').value='D:\\C'
 await during('folderForm',()=>{t.$('folderPath').value='D:\\D'})
 assert.equal(t.$('folderPath').value,'D:\\D')
})

test('an unreadable channel list does not clear the channels of a folder',async()=>{
 const state=locked=>({...automationWith(...(locked?[]:[channel('c1','Một')])),locked,watch:{warning:null,folders:[folder({channels:['c1']})]}})
 for(const start of [true,false]){
  const t=page({automation:state(start)})
  await t.context.Automation.refresh()
  assert.match(t.$('folderList').textContent,start?/Không rõ/:/Một/)
  find(t.$('folderList'),x=>x.textContent==='Sửa'&&x.tagName==='BUTTON').onclick(null)
  // The list becomes unreadable, or readable again, while the form is open.
  t.server.automation=state(!start)
  await t.context.Automation.refresh()
  await t.$('folderEdit').onsubmit({preventDefault(){}})
  assert.deepEqual(t.calls.findLast(x=>x[0]==='watch')[1].channels,['c1'])
 }
})

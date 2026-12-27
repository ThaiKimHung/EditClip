'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),p=require('node:path'),vm=require('node:vm')
const createProjects=require('../src/server/projects.cjs')
const {parseProgress}=require('../src/web/resources.js')
const source=name=>fs.readFileSync(p.join(__dirname,'../src/web',name),'utf8')
const settle=()=>new Promise(ok=>setImmediate(ok))

class Store{
 map=new Map();full=false
 get length(){return this.map.size}
 key(i){return [...this.map.keys()][i]??null}
 getItem(key){return this.map.get(key)??null}
 setItem(key,value){
  if(this.full===true||typeof this.full==='function'&&this.full(this))throw Error('QuotaExceededError')
  this.map.set(key,String(value))
 }
 removeItem(key){this.map.delete(key)}
}
function element(tag=''){
 const found=new Map()
 return {tag,children:[],textContent:'',attributes:{},hidden:false,
  elements:[{value:'',focus(){}}],
  append(...nodes){this.children.push(...nodes)},
  replaceChildren(){this.children=[]},
  querySelector(s){if(!found.has(s))found.set(s,element(s));return found.get(s)},
  setAttribute(k,v){this.attributes[k]=String(v)},
  removeAttribute(k){delete this.attributes[k];if(k==='value')delete this.value},
  showModal(){this.open=true},close(){this.open=false},focus(){},click(){}
 }
}
const walk=node=>[node,...node.children.flatMap(walk)]

function server(t){
 const home=fs.mkdtempSync(p.join(os.tmpdir(),'luma-session-'))
 t.after(()=>fs.rmSync(home,{recursive:true,force:true}))
 const projects=createProjects({home,media:id=>p.join(home,id),probe:async()=>({}),active:()=>null})
 return {projects,state:id=>projects.get(id).data}
}

// One browser tab running the real projects.js against the real project store.
async function open(api,{local=new Store(),session=new Store(),pid='default',answers=[],load=true,studio=true}={}){
 const nodes={projectSaved:element(),projectName:element(),openProjects:element()}
 if(studio){nodes.notice=element();nodes.msg=element()}
 else{nodes.saved=element();nodes.status=element()}
 const tab={local,session,answers,asked:[],requests:[],timers:[],listeners:{},notices:[],down:false,loseReply:false,reloaded:0}
 const body=element()
 const location={pathname:'/',search:'?pid='+pid,hash:'',href:'',reload(){tab.reloaded++},replace(){}}
 let ids=0
 const context=vm.createContext({
  localStorage:local,sessionStorage:session,location,URLSearchParams,structuredClone,
  Track:require('../src/shared/track.js'),
  history:{replaceState(){}},
  document:{getElementById:id=>nodes[id]??null,createElement:element,querySelector:()=>null,body,activeElement:null},
  window:{addEventListener:(name,fn)=>tab.listeners[name]=fn},
  confirm:message=>{
   tab.asked.push(message)
   assert.ok(tab.answers.length,'unexpected question: '+message)
   return tab.answers.shift()
  },
  setTimeout:(fn,ms)=>{const timer={id:++ids,fn,ms};tab.timers.push(timer);return timer.id},
  clearTimeout:id=>tab.timers=tab.timers.filter(x=>x.id!==id),
  notice:message=>{tab.notices.push(message);if(nodes.msg)nodes.msg.textContent=message},
  status:message=>{tab.notices.push(message);if(nodes.status)nodes.status.textContent=message},
  busy:false,asset:()=>null,
  blank:()=>({name:'Dự án mới',assets:[],clips:[],opt:{},studio:{items:[],opt:{}}}),
  fetch:async(url,options)=>{
   const [path,query]=url.split('?'),id=new URLSearchParams(query).get('pid')||'default'
   const body=options.body&&JSON.parse(options.body)
   tab.requests.push(path)
   if(tab.down)throw new TypeError('Failed to fetch')
   await tab.gate
   let result
   try{
    if(path==='projects')result=body?await api.projects.change(body):api.projects.list()
    else if(path==='state')result=api.projects.open(id).data
    else if(path==='save')result=api.projects.save(id,body)
    else throw Error('route '+path)
   }catch(e){return {ok:false,text:async()=>e.message}}
   if(tab.loseReply&&path==='save'){tab.loseReply=false;throw new TypeError('Failed to fetch')}
   const text=JSON.stringify(result)
   return {ok:true,json:async()=>JSON.parse(text)}
  }
 })
 vm.runInContext(`async function api(route,data){
  const r=await fetch(route==='projects'?route:Projects.route(route),data===undefined?{}:{method:'POST',body:JSON.stringify(data)})
  if(!r.ok)throw Error(await r.text())
  return r.json()
 }`,context)
 vm.runInContext(source('projects.js')+'\n;globalThis.Projects=Projects',context)
 Object.assign(tab,{context,nodes,location,body,Projects:context.Projects,label:()=>nodes.projectSaved.textContent})
 tab.fire=async()=>{
  assert.equal(tab.timers.length,1)
  const [timer]=tab.timers.splice(0)
  timer.fn()
  await settle()
  return timer.ms
 }
 tab.drafts=()=>[...local.map.keys()].filter(k=>k.startsWith('lumacut.draft.'))
 tab.button=text=>walk(body.children[0].querySelector('section')).find(n=>n.tag==='button'&&n.textContent.startsWith(text))
 if(load){tab.data=await tab.Projects.load();await settle()}
 return tab
}
const rename=async(tab,name)=>{
 tab.data.name=name
 const ok=await tab.Projects.save(tab.data)
 await settle()
 return ok
}
// Leaves a draft behind, as a crash while the service is stopped would.
async function crash(api,name,local){
 const tab=await open(api,{local})
 tab.down=true
 assert.equal(await rename(tab,name),false)
 return tab
}
const change=(api,name,id='default')=>api.projects.save(id,{...api.state(id),name})

test('a successful save clears its stamped draft',async t=>{
 const api=server(t),tab=await open(api)
 let release
 tab.gate=new Promise(ok=>release=ok)
 tab.data.name='Một'
 const done=tab.Projects.save(tab.data)
 const [key]=tab.drafts()
 assert.match(key,/^lumacut\.draft\.default\.[a-z0-9]+$/)
 const row=JSON.parse(tab.local.getItem(key))
 assert.equal(row.v,1)
 assert.equal(row.base,1)
 assert.ok(Math.abs(row.at-Date.now())<5000)
 assert.equal(row.data.name,'Một')
 release()
 assert.equal(await done,true)
 assert.deepEqual(tab.drafts(),[])
 assert.equal(tab.label(),'Đã lưu')
 assert.equal(api.state('default').name,'Một')
})

test('a queued newer edit keeps the draft, rebased on the revision just saved',async t=>{
 const api=server(t),tab=await open(api)
 let release
 tab.gate=new Promise(ok=>release=ok)
 tab.data.name='Một';tab.Projects.save(tab.data)
 tab.data.name='Hai';const last=tab.Projects.save(tab.data)
 // Stop the second request after the first one has succeeded.
 const fetch=tab.context.fetch
 let held
 tab.context.fetch=async(...a)=>{
  const r=await fetch(...a)
  tab.gate=new Promise(ok=>held=ok)
  tab.context.fetch=fetch
  return r
 }
 release()
 await settle()
 const row=JSON.parse(tab.local.getItem(tab.drafts()[0]))
 assert.equal(row.data.name,'Hai')
 assert.equal(row.base,2)
 held()
 assert.equal(await last,true)
 assert.deepEqual(tab.drafts(),[])
})

test('a draft on the same revision survives a crash and can be restored',async t=>{
 const api=server(t),local=new Store()
 await crash(api,'Chưa lưu',local)
 const tab=await open(api,{local,answers:[true]})
 assert.match(tab.asked[0],/Khôi phục ngay/)
 assert.equal(tab.data.name,'Chưa lưu')
 assert.equal(api.state('default').name,'Chưa lưu')
 assert.deepEqual(tab.drafts(),[])
})

test('declining keeps the draft without asking again, even after a later save',async t=>{
 const api=server(t),local=new Store(),session=new Store()
 await crash(api,'Nháp',local)
 const first=await open(api,{local,session,answers:[false]})
 assert.equal(first.data.name,'Dự án mới')
 assert.equal(first.drafts().length,1)
 const again=await open(api,{local,session})
 assert.equal(again.asked.length,0)
 assert.equal(again.drafts().length,1)
 // A new browser session offers it once more.
 const other=await open(api,{local,answers:[false]})
 assert.equal(other.asked.length,1)
 assert.equal(await rename(again,'Việc mới'),true)
 assert.equal(again.drafts().length,1)
 assert.match((await open(api,{local,answers:[false,false]})).asked[0],/dự án riêng/)
})

test('a stale draft can be opened as a separate project without touching the newer one',async t=>{
 const api=server(t),local=new Store()
 await crash(api,'Bản cũ',local)
 change(api,'Bản mới hơn')
 const tab=await open(api,{local,answers:[true]})
 assert.match(tab.asked[0],/dự án riêng/)
 assert.equal(api.state('default').name,'Bản mới hơn')
 const copy=api.projects.list().projects.find(x=>x.id!=='default')
 assert.equal(copy.name,'Bản cũ · Bản nháp')
 assert.equal(tab.location.href,'/?pid='+copy.id)
 assert.deepEqual(tab.drafts(),[])
})

test('a stale draft is kept when the copy cannot be created',async t=>{
 const api=server(t),local=new Store()
 await crash(api,'Bản cũ',local)
 change(api,'Mới')
 const change0=api.projects.change
 api.projects.change=async()=>{throw Error('Đĩa đầy')}
 const tab=await open(api,{local,answers:[true]})
 api.projects.change=change0
 assert.equal(tab.drafts().length,1)
 assert.match(tab.notices.at(-1),/vẫn được giữ.*Đĩa đầy/)
 assert.equal(tab.data.name,'Mới')
})

test('a stale draft is removed only when discarding is confirmed',async t=>{
 const api=server(t),local=new Store(),session=new Store()
 await crash(api,'Bản cũ',local)
 change(api,'Mới')
 const kept=await open(api,{local,session,answers:[false,false]})
 assert.equal(kept.drafts().length,1)
 // Saving newer work never removes a stale draft the user chose to keep.
 assert.equal(await rename(kept,'Mới hơn nữa'),true)
 assert.equal(kept.drafts().length,1)
 assert.equal((await open(api,{local,session})).asked.length,0)
 const gone=await open(api,{local,answers:[false,true]})
 assert.deepEqual(gone.drafts(),[])
 assert.equal(api.state('default').name,'Mới hơn nữa')
})

test('a draft equal to the saved data is dropped silently',async t=>{
 const api=server(t),local=new Store(),saved=api.state('default')
 const data=Object.fromEntries(Object.entries({...saved,_revision:0,_export:5,name:'  '+saved.name+' '}).reverse())
 local.setItem('lumacut.draft.default.x',JSON.stringify({v:1,at:1,base:0,data}))
 const tab=await open(api,{local})
 assert.equal(tab.asked.length,0)
 assert.deepEqual(tab.drafts(),[])
})

test('the old sessionStorage draft is migrated and offered',async t=>{
 const api=server(t),session=new Store()
 session.setItem('lumacut.draft.default',JSON.stringify({...api.state('default'),name:'Phiên trước'}))
 const tab=await open(api,{session,answers:[false]})
 assert.equal(session.getItem('lumacut.draft.default'),null)
 assert.match(tab.drafts()[0],/^lumacut\.draft\.default\.legacy-/)
})

test('the old sessionStorage draft is honoured when it cannot be migrated',async t=>{
 const api=server(t),session=new Store(),local=new Store()
 session.setItem('lumacut.draft.default',JSON.stringify({...api.state('default'),name:'Phiên trước'}))
 local.full=true
 const tab=await open(api,{local,session,answers:[true]})
 assert.equal(tab.data.name,'Phiên trước')
 assert.equal(api.state('default').name,'Phiên trước')
 assert.equal(session.getItem('lumacut.draft.default'),null)
})

test('two tabs keep separate drafts and a save clears only its own',async t=>{
 const api=server(t),local=new Store()
 const a=await open(api,{local}),b=await open(api,{local})
 a.down=true
 await rename(a,'Tab A')
 assert.equal(await rename(b,'Tab B'),true)
 assert.equal(a.drafts().length,1)
 assert.match(local.getItem(a.drafts()[0]),/Tab A/)
})

test('a failed save retries on a bounded backed-off schedule and on the next edit',async t=>{
 const api=server(t),tab=await open(api)
 tab.down=true
 assert.equal(await rename(tab,'Ngoại tuyến'),false)
 assert.match(tab.label(),/Thử lại sau 2 giây/)
 assert.match(tab.notices.at(-1),/Mất kết nối/)
 const waits=[]
 while(tab.timers.length)waits.push(await tab.fire())
 assert.deepEqual(waits,[2000,4000,8000,16000,30000,60000])
 assert.equal(tab.label(),'Chưa lưu · Sửa tiếp để thử lại')
 assert.equal(tab.notices.length,1,'automatic retries stay quiet')
 assert.equal(tab.drafts().length,1)
 await rename(tab,'Sửa tiếp')
 assert.equal(tab.timers[0].ms,2000)
 tab.down=false
 await tab.fire()
 assert.equal(tab.label(),'Đã lưu')
 assert.equal(api.state('default').name,'Sửa tiếp')
 assert.deepEqual(tab.drafts(),[])
 assert.equal(tab.nodes.msg.textContent,'')
 assert.equal(tab.timers.length,0)
})

test('flush tries again after retries are exhausted, and leaving warns until saved',async t=>{
 const api=server(t),tab=await open(api,{studio:false})
 tab.down=true
 await rename(tab,'Đợi')
 while(tab.timers.length)await tab.fire()
 assert.equal(await tab.Projects.flush(),false)
 let prevented=0
 tab.listeners.beforeunload({preventDefault(){prevented++}})
 assert.equal(prevented,1)
 tab.down=false
 assert.equal(await tab.Projects.flush(),true)
 assert.equal(tab.nodes.status.textContent,'Đã lưu lại các thay đổi.')
 assert.equal(tab.timers.length,0)
 tab.listeners.beforeunload({preventDefault(){prevented++}})
 assert.equal(prevented,1)
})

test('leaving the page blurs a focused field so its edit is saved first',async t=>{
 const api=server(t),tab=await open(api)
 let prevented=false
 tab.context.document.activeElement={blur(){tab.data.name='Đang gõ';tab.Projects.save(tab.data)}}
 tab.listeners.beforeunload({preventDefault(){prevented=true}})
 assert.ok(prevented)
 assert.match(tab.local.getItem(tab.drafts()[0]),/Đang gõ/)
})

test('a retry sends the data as it is now, not an undone change',async t=>{
 const api=server(t),tab=await open(api)
 tab.down=true
 tab.data.clips.push({id:'x'})
 await tab.Projects.save(tab.data)
 tab.data.clips.pop()
 tab.down=false
 await tab.fire()
 assert.deepEqual(api.state('default').clips,[])
})

test('a revision conflict is never retried and keeps the draft',async t=>{
 const api=server(t),tab=await open(api)
 change(api,'Tab khác')
 assert.equal(await rename(tab,'Của tôi'),false)
 assert.equal(tab.label(),'Chưa lưu · Xung đột phiên bản')
 assert.equal(tab.timers.length,0)
 const sent=tab.requests.filter(x=>x==='save').length
 assert.equal(await rename(tab,'Của tôi 2'),false)
 assert.equal(await tab.Projects.flush(),false)
 assert.equal(tab.requests.filter(x=>x==='save').length,sent)
 assert.equal(api.state('default').name,'Tab khác')
 const row=JSON.parse(tab.local.getItem(tab.drafts()[0]))
 assert.equal(row.data.name,'Của tôi 2')
 assert.equal(row.base,1)
})

test('a save whose reply was lost is recognised instead of reported as a conflict',async t=>{
 const api=server(t),tab=await open(api)
 tab.loseReply=true
 assert.equal(await rename(tab,'Đã ghi'),false)
 await tab.fire()
 assert.equal(tab.label(),'Đã lưu')
 assert.deepEqual(tab.drafts(),[])
 assert.equal(await rename(tab,'Tiếp theo'),true)
})

test('recovery from a lost reply is only for our own save, not for equal content',async t=>{
 const lost=server(t),mine=await open(lost)
 mine.loseReply=true
 await rename(mine,'A')
 mine.down=true
 for(let i=0;i<9;i++)await rename(mine,'E'+i)
 mine.down=false
 // The reply to the save that follows the recovery is lost as well.
 const fetch=mine.context.fetch
 let saves=0
 mine.context.fetch=(url,options)=>{if(url.startsWith('save')&&++saves===2)mine.loseReply=true;return fetch(url,options)}
 await rename(mine,'B')
 assert.equal(await rename(mine,'C'),true)
 assert.equal(lost.state('default').name,'C')
 // Another tab ends on the same content as our save that never arrived.
 const api=server(t),tab=await open(api)
 tab.down=true
 await rename(tab,'A')
 tab.down=false
 change(api,'Khác');change(api,'A')
 assert.equal(await rename(tab,'B'),false)
 assert.match(tab.label(),/Xung đột/)
 assert.equal(api.state('default').name,'A')
 // Our save arrived, then someone else changed the project.
 const both=server(t),one=await open(both)
 one.loseReply=true
 await rename(one,'A')
 await both.projects.change({action:'rename',id:'default',name:'Tên khác'})
 assert.equal(await rename(one,'B'),false)
 assert.equal(both.state('default').name,'Tên khác')
})

test('a full browser store does not break loading or saving, and is reported',async t=>{
 const api=server(t),local=new Store()
 local.full=true
 const tab=await open(api,{local})
 assert.equal(await rename(tab,'Một'),true)
 tab.down=true
 await rename(tab,'Hai')
 assert.equal(tab.label(),'Chưa lưu · Hết chỗ giữ bản nháp')
 assert.match(tab.notices.at(-1),/đừng đóng tab/)
})

test('quota pressure prunes only drafts of projects that no longer exist',async t=>{
 const api=server(t),local=new Store(),tab=await open(api,{local})
 const row=JSON.stringify({v:1,at:1,base:1,data:{assets:[],clips:[]}})
 local.setItem('lumacut.draft.gone.x',row)
 local.setItem('lumacut.draft.default.x',row)
 local.full=store=>store.map.has('lumacut.draft.gone.x')
 tab.down=true
 await rename(tab,'Một')
 assert.equal(local.getItem('lumacut.draft.gone.x'),null)
 assert.equal(local.getItem('lumacut.draft.default.x'),row)
 assert.match(tab.label(),/Thử lại sau/)
})

test('corrupt drafts are harmless and drafts of missing projects are pruned',async t=>{
 const api=server(t),local=new Store()
 const archived=(await api.projects.change({action:'create',name:'Kho'})).id
 await api.projects.change({action:'archive',id:archived})
 const row=JSON.stringify({v:1,at:1,base:1,data:{assets:[],clips:[]}})
 local.setItem('lumacut.draft.default.bad','{not json')
 local.setItem('lumacut.draft.default.shape','{"v":1,"data":{}}')
 local.setItem('lumacut.draft.default.null','null')
 local.setItem('lumacut.draft.gone.x',row)
 local.setItem('lumacut.draft.'+archived+'.x',row)
 const session=new Store()
 session.setItem('lumacut.draft.default','{broken')
 const tab=await open(api,{local,session})
 assert.equal(tab.asked.length,0)
 assert.equal(local.getItem('lumacut.draft.default.bad'),null)
 assert.equal(local.getItem('lumacut.draft.gone.x'),null)
 assert.equal(local.getItem('lumacut.draft.'+archived+'.x'),row)
 assert.equal(tab.data.name,'Dự án mới')
})

test('the project panel can show a kept draft again or discard it',async t=>{
 const api=server(t),local=new Store(),session=new Store()
 await crash(api,'Nháp',local)
 const tab=await open(api,{local,session,answers:[false]})
 await tab.Projects.show()
 await tab.button('Xem lại bản nháp').onclick()
 assert.equal(tab.reloaded,1)
 const again=await open(api,{local,session,answers:[false]})
 assert.equal(again.asked.length,1)
 await again.Projects.show()
 again.answers.push(true)
 await again.button('Bỏ bản nháp').onclick()
 assert.deepEqual(again.drafts(),[])
})

test('importing a JSON copy still creates a separate project',async t=>{
 const api=server(t),tab=await open(api)
 await tab.Projects.importCopy({...api.state('default'),name:'Nhập'})
 assert.equal(api.projects.list().projects.length,2)
})

// Every status the server can report, read from its source so new ones are covered too.
function statuses(){
 const dir=p.join(__dirname,'../src/server'),found=[]
 const scope={i:1,group:[1,2,3],rows:[1,2,3],rolls:[1,2,3],items:[1,2,3],lines:[1,2,3],clips:[1,2,3],total:4,offset:600,meta:{len:1800},frame:0,image:false,duration:2,map:{},status:'Tạo giọng đọc',m:{piece:1,total:3},keep:true}
 for(const name of fs.readdirSync(dir).filter(x=>x.endsWith('.cjs'))){
  const code=fs.readFileSync(p.join(dir,name),'utf8')
  for(const [,expression] of code.matchAll(/\b(?:j|job)\.status\s*=(?!=)\s*([^;\n]+)/g))
   found.push(new Function('s','with(s){return ('+expression+')}')({...scope}))
  if(['server.cjs','queue.cjs'].includes(name))for(const [,text] of code.matchAll(/\bstatus:'([^']*)'/g))found.push(text)
 }
 return found
}

test('the parser handles every status string in the server',()=>{
 const all=statuses()
 assert.ok(all.length>=30,'found '+all.length)
 let counted=0
 for(const status of all){
  const counter=status.match(/(\d+) \/ (\d+)$/),result=parseProgress(status)
  assert.ok(result.stage,status)
  assert.equal(result.batch,null,status)
  if(counter){
   counted++
   assert.equal(result.current,+counter[1],status)
   assert.equal(result.total,+counter[2],status)
   assert.doesNotMatch(result.stage,/\/|·$/,status)
   assert.ok(result.percent<100,status)
  }else{
   assert.equal(result.stage,status)
   assert.equal(result.total,null,status)
   assert.equal(result.percent,null,status)
  }
  for(const batch of ['2/5','2 / 5'])assert.deepEqual(parseProgress(batch+' · '+status),{...result,batch:{current:2,total:5}})
 }
 assert.ok(counted>=10,'counted '+counted)
})

test('counts are items started and only real totals give a percentage',()=>{
 assert.deepEqual(parseProgress('E5 · Phân tích câu 12 / 340'),{stage:'E5 · Phân tích câu',current:12,total:340,done:11,percent:3,batch:null})
 assert.equal(parseProgress('Dựng đoạn 3 / 3').percent,66)
 assert.equal(parseProgress('Dựng đoạn 1 / 1').percent,0)
 assert.equal(parseProgress('Chuyển sang CPU • Dựng đoạn 2').percent,null)
 // A frame estimate that was overtaken is not a total.
 assert.deepEqual(parseProgress('Tách nền AI · 61 / 60'),{stage:'Tách nền AI',current:null,total:null,done:null,percent:null,batch:null})
 assert.equal(parseProgress('Dựng đoạn 1 / 0').total,null)
 for(const text of ['Nhập video 1 / 3  ·  tập 2.mp4','Đang nhập phần 1/2','phim 9 / 10.mp4']){
  const result=parseProgress(text)
  assert.equal(result.total,null,text)
  assert.equal(result.batch,null,text)
 }
 assert.deepEqual(parseProgress(''),{stage:'',current:null,total:null,done:null,percent:null,batch:null})
 assert.deepEqual(parseProgress(undefined),parseProgress(''))
})

test('the header shows stage, measured counter, clip counter and elapsed time',()=>{
 const host=element(),body=element(),window={}
 let now=1000000,interval
 vm.runInContext(source('resources.js'),vm.createContext({
  window,Date:{now:()=>now},confirm:()=>false,
  document:{getElementById:()=>host,createElement:element,body,hidden:true},
  setTimeout(){},setInterval:fn=>interval=fn,clearInterval:()=>interval=undefined
 }))
 const [button,block]=host.children
 const [stage,counter,meter,rest]=block.children
 assert.equal(block.hidden,true)
 window.resourceProgress({busy:true,batch:'2/5',status:'Dựng đoạn 2 / 4'})
 assert.equal(block.hidden,false)
 assert.equal(stage.textContent,'Dựng đoạn')
 assert.equal(stage.attributes.role,'status')
 assert.equal(counter.textContent,'2 / 4 · 25%')
 assert.equal(meter.max,4)
 assert.equal(meter.value,1)
 assert.equal(meter.attributes['aria-label'],'Dựng đoạn')
 assert.equal(rest.textContent,'Video 2 / 5 · Đã theo dõi 0:00')
 now+=65000
 interval()
 assert.equal(rest.textContent,'Video 2 / 5 · Đã theo dõi 1:05')
 window.resourceProgress({busy:true,status:'Đóng gói ZIP'})
 assert.equal(counter.textContent,'')
 assert.ok(!('value' in meter))
 window.resourceProgress()
 assert.equal(block.hidden,true)
 assert.equal(interval,undefined)
 window.resourceQueue([{state:'done'},{state:'running',progress:'Chuẩn bị',started:now-3723000}])
 assert.equal(rest.textContent,'Đã chạy 1:02:03')
 assert.match(button.title,/^Chuẩn bị/)
 window.resourceQueue([])
 assert.equal(block.hidden,true)
})

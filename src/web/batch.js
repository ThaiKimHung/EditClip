'use strict'
let backend={items:[],presets:[],paused:false}
window.Lang?.own(()=>[...backend.presets.map(x=>x.name),...backend.items.flatMap(x=>[x.name,x.channel,x.preset,x.about?.channel,x.about?.preset])])
function renderRolls(){
 const list=$('rolls');list.replaceChildren()
 for(const m of project.assets.filter(x=>x.roll)){
 const row=el('div','','row roll'),img=new Image(),field=el('input',''),remove=el('button','✕')
 img.src='thumb/'+m.id;img.title=m.name;field.value=m.tags||'';field.placeholder='Từ khóa cho '+m.name;field.maxLength=200
 field.onchange=()=>{m.tags=field.value;settings();editInfo();save()}
 remove.title='Bỏ khỏi kho B-roll'
 remove.onclick=()=>{if(Timelines.used(project).has(m.id)){m.roll=false;m.enabled=false;sources()}else project.assets=project.assets.filter(x=>x.id!==m.id);if(!project.assets.some(x=>x.roll))$('roll').checked=false;settings();renderRolls();editInfo();save()}
 row.append(img,field,remove);list.append(row)
 }
}
on('addRoll',()=>$('rollFiles').click())
$('rollFiles').onchange=async e=>{const files=[...e.target.files];e.target.value='';await ingest(files,true);editInfo()}
function editInfo(){
 const c=active();if(!c)return
 const i=Math.max(0,selected().indexOf(c)),plan=Auto.plan(c,state.opt,i)
 $('runtime').textContent='Gốc '+(c.end-c.start).toFixed(1)+'s → Dựng '+plan.length.toFixed(1)+'s'
 const list=$('proposals');list.replaceChildren()
 if(plan.proposals.length)list.append(el('b','Đánh dấu phần cần bỏ'))
 else list.append(el('small','Không có phần cần cắt tự động.'))
 for(const p of plan.proposals){
 const row=el('div','','row proposal'),check=el('input',''),jump=el('button','▶  '+(p.a/30).toFixed(2)+'s'),desc=el('span',p.label+' · '+((p.b-p.a)/30).toFixed(2)+'s')
 check.type='checkbox';check.checked=!p.skip
 check.onchange=()=>{const keep=new Set(c.keep||[]);if(check.checked)keep.delete(p.id);else keep.add(p.id);c.keep=[...keep];editInfo();save()}
 jump.onclick=()=>{v.currentTime=Math.max(c.start,c.start+p.a/30-.45);v.play().catch(e=>notice(Track.friendly(e)))}
 row.append(check,desc,jump);list.append(row)
 }
 for(const r of plan.rolls)list.append(el('p','B-roll · '+r.s.toFixed(1)+'s · '+r.name+(r.visual?' · Hình ảnh · '+r.visual:r.matched?' · khớp từ khóa':' · luân phiên')))
 if(plan.zoom)list.append(el('p','Zoom '+Math.round(plan.zoom*100)+'% · '+plan.zoomAt.toFixed(1)+'s'))
 if(plan.sounds.length)list.append(el('p','Âm thanh · '+plan.sounds.map(x=>x.toFixed(1)+'s').join(', ')))
}
on('tryRender',()=>run('preview'))
on('closePreview',()=>$('renderModal').close())
$('renderModal').onclose=()=>{$('rendered').pause();$('rendered').removeAttribute('src');$('rendered').load()}
function applyPreset(){
 const preset=backend.presets.find(x=>x.id===$('preset').value)
 if(!preset)return
 // Presets saved before caption styles existed mean the original look.
 setControls({captionStyle:'',...preset.options})
 settings();fit();save();notice('Đã áp dụng '+preset.name+'. B-roll dùng kho video của dự án hiện tại.')
}
$('preset').onchange=applyPreset
function drawQueue(next){
 window.resourceQueue?.(next.items)
 const previous=JSON.stringify(backend.presets);backend=next
 if(previous!==JSON.stringify(next.presets)){
 const select=$('preset'),id=select.value
 select.replaceChildren(new Option('Chọn preset…',''),...next.presets.map(x=>new Option(x.name,x.id)))
 select.value=next.presets.some(x=>x.id===id)?id:''
 }
 $('qCount').textContent=next.items.filter(x=>['running','queued'].includes(x.state)).length
 $('pauseQueue').textContent=next.paused?'Tiếp tục':'Tạm dừng sau video này'
 const jobs=$('jobs')
 const nodes=next.items.map(item=>{
 let view=jobViews.get(item.id)
 if(!view)jobViews.set(item.id,view=jobView(item.id))
 view.update(item,next.paused)
 return view.row
 })
 for(const id of [...jobViews.keys()])if(!next.items.some(x=>x.id===id))jobViews.delete(id)
 if(!nodes.length)nodes.push(noJobs)
 Automation.arrange(jobs,nodes,nodes.find(x=>x.contains(document.activeElement)))
 drawLimits(next)
}
// Rows are kept between polls so focus, open lists and half-typed times survive a redraw.
const jobViews=new Map(),busyJobs=new Set(),noJobs=el('p','Chọn video và bấm “Xếp hàng & xuất theo điểm” để bắt đầu.')
let edits=0
function setText(node,text){
 if(node.textContent!==text)node.textContent=text
 node.hidden=!text
}
function jobView(id){
 const row=el('div','','row job'),detail=el('div','','jobInfo'),name=el('strong',''),meta=el('small',''),info=el('p',''),about=el('small',''),warn=el('small','','jobWarn')
 const plan=el('div','','row jobPlan'),actions=el('div','','row jobActions')
 const rank=el('select',''),time=el('input',''),rankLabel=el('label','Ưu tiên'),timeLabel=el('label','Giờ bắt đầu')
 rank.append(new Option('Cao','high'),new Option('Thường','normal'),new Option('Thấp','low'))
 time.type='datetime-local'
 rankLabel.append(rank);timeLabel.append(time)
 let item,signature='',dirty=false
 async function send(spec){
 if(busyJobs.has(id))return
 busyJobs.add(id)
 try{return await changeJobs({...spec,id})}
 finally{busyJobs.delete(id)}
 }
 async function schedule(notBefore){
 if(!await send({action:'schedule',notBefore}))return
 dirty=false;time.value=Automation.toLocalInput(notBefore)
 }
 function setTime(){
 const ms=Automation.fromLocalInput(time.value)
 if(time.validity?.badInput||ms===null)return notice('Hãy nhập đủ ngày và giờ bắt đầu.')
 return schedule(ms)
 }
 rank.onchange=async()=>{if(!await send({action:'priority',priority:rank.value}))rank.value=item.priority}
 time.oninput=()=>dirty=true
 time.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();setTime()}}
 function button(parent,text,click,cls='outline'){
 const b=el('button',text,cls);b.type='button';b.dataset.key=text;b.onclick=click;parent.append(b)
 return b
 }
 plan.append(rankLabel,timeLabel)
 button(plan,'Đặt giờ',setTime)
 button(plan,'Bỏ giờ hẹn',()=>schedule(null))
 detail.append(name,meta,info,about,warn)
 row.append(detail,actions,plan)
 function buttons(){
 // Only the same button gets focus back, so Enter cannot land on a different action. Its text may have been translated.
 const held=actions.contains(document.activeElement)?document.activeElement.dataset.key:''
 actions.replaceChildren()
 fill()
 if(held)[...actions.children].find(x=>x.dataset.key===held)?.focus()
 }
 function fill(){
 const action=(text,type)=>button(actions,text,()=>{if(type==='first')dirty=false;return send({action:type})})
 if(item.state==='queued')action('Làm trước','first')
 if(['queued','running'].includes(item.state))return action('Hủy','cancel')
 if(item.result){
 button(actions,'Xem tệp',()=>{state.last=item.result;results();save();$('done').scrollIntoView()},'link')
 if(item.result.archive){const link=el('a','Tải ZIP ↓','link');link.href='get/'+item.result.archive;actions.append(link)}
 }
 if(item.state!=='done')action('Thử lại','retry')
 action('Bỏ','remove')
 }
 function update(next,paused){
 item=next
 const labels={queued:paused?'Đang chờ · Tạm dừng':'Đang chờ',running:'Đang xử lý',done:'Hoàn tất',cancelled:'Đã hủy',error:'Có lỗi',skipped:'Không có cảnh đạt điểm'}
 const queued=item.state==='queued',made=item.about
 setText(name,item.name)
 setText(meta,[!made&&item.channel&&'Kênh '+item.channel,made?.preset||item.preset,'Từ '+(made?.min??item.min)+' điểm',labels[item.state],item.attempt>1&&'Lần chạy '+item.attempt,
 queued&&item.notBefore&&'Hẹn '+Automation.dateText(item.notBefore)].filter(Boolean).join(' · '))
 const note=item.progress||item.info||''
 setText(info,note)
 setText(about,made?['Kênh '+made.channel,Automation.platformName(made.platform),made.preset?'Preset '+made.preset:'Không dùng preset kênh',
 Automation.typeName(made.type)&&'Loại (ước đoán): '+Automation.typeName(made.type),made.reason].filter(Boolean).join(' · '):'')
 setText(warn,(made?.warnings||[]).filter(x=>!note.includes(x)).join(' / '))
 plan.hidden=!queued
 if(!queued)dirty=false
 if(document.activeElement!==rank&&rank.value!==item.priority)rank.value=item.priority||'normal'
 const due=Automation.toLocalInput(item.notBefore)
 if(!dirty&&document.activeElement!==time&&time.value!==due)time.value=due
 rank.setAttribute('aria-label','Ưu tiên · '+item.name);time.setAttribute('aria-label','Giờ bắt đầu · '+item.name)
 const shape=JSON.stringify([item.state,item.result])
 if(shape!==signature){signature=shape;buttons()}
 }
 return {row,update}
}
let windowDirty=false
function drawLimits(next){
 setText($('queueWaiting'),next.waiting?'Đang đợi: '+next.waiting:'')
 const from=$('windowFrom'),to=$('windowTo'),plan=next.schedule
 if(!windowDirty&&![from,to].includes(document.activeElement)){
 from.value=plan?Automation.clockText(plan.from):'';to.value=plan?Automation.clockText(plan.to):''
 }
 setText($('windowState'),plan?'Đang chỉ chạy trong khung '+Automation.windowText(plan):'Đang chạy cả ngày.')
 const limits=next.limits
 if(!limits)return
 for(const [id,key,value] of [['limitCpu','checked',!limits.gpu],['limitBackground','checked',limits.background],['limitFree','value',String(limits.minFreeGB)]])
 if(document.activeElement!==$(id))$(id)[key]=value
}
async function changeWindow(value){
 if(!await changeJobs({action:'schedule',window:value}))return
 windowDirty=false;drawLimits(backend)
}
for(const id of ['windowFrom','windowTo'])$(id).oninput=()=>windowDirty=true
on('setWindow',()=>{
 let value
 try{value=Automation.windowSpec($('windowFrom').value,$('windowTo').value)}catch(e){return notice(Track.friendly(e))}
 return changeWindow(value)
})
on('clearWindow',()=>changeWindow(null))
async function changeLimit(spec){
 // On failure, put back what the server still has.
 if(!await changeJobs({action:'limits',...spec})&&backend.limits){
 $('limitCpu').checked=!backend.limits.gpu;$('limitBackground').checked=backend.limits.background;$('limitFree').value=String(backend.limits.minFreeGB)
 }
}
$('limitCpu').onchange=()=>changeLimit({gpu:!$('limitCpu').checked})
$('limitBackground').onchange=()=>changeLimit({background:$('limitBackground').checked})
$('limitFree').onchange=()=>{
 const input=$('limitFree')
 if(input.validity?.badInput)return notice('Dung lượng trống phải là một số.')
 return changeLimit({minFreeGB:input.value===''?0:Number(input.value)})
}
async function changeJobs(spec){
 edits++
 try{const data=await api('queue',spec);drawQueue(data);return data}
 catch(e){notice(Track.friendly(e))}
 finally{edits++}
}
// A poll that started before a change carries old data, so it is dropped.
async function pollQueue(){
 const mine=edits,data=await api('queue')
 if(mine===edits&&JSON.stringify(data)!==JSON.stringify(backend))drawQueue(data)
}
on('savePreset',async()=>{
 const name=prompt('Tên preset',backend.presets.find(x=>x.id===$('preset').value)?.name||'')?.trim().slice(0,60)
 if(!name)return
 if(backend.presets.some(x=>x.name===name)&&!confirm('Cập nhật preset “'+name+'”?'))return
 settings();const data=await changeJobs({action:'preset',name,opt:state.opt})
 if(data){$('preset').value=data.presets.find(x=>x.name===name).id;notice('Đã lưu preset '+name)}
})
on('forget',async()=>{
 const preset=backend.presets.find(x=>x.id===$('preset').value)
 if(!preset)return notice('Chọn preset cần xóa.')
 if(confirm('Xóa preset “'+preset.name+'”?'))await changeJobs({action:'forget',id:preset.id})
})
function openQueue(){$('queuePanel').hidden=false;$('queuePanel').scrollIntoView({block:'start'})}
on('openQueue',openQueue)
on('closeQueue',()=>$('queuePanel').hidden=true)
on('pauseQueue',()=>changeJobs({action:backend.paused?'resume':'pause'}))
on('clearJobs',()=>changeJobs({action:'clear'}))
on('enqueue',async()=>{
 settings()
 if(state.opt.roll&&!state.opt.rolls.length)return notice('Hãy thêm video B-roll hoặc tắt chèn B-roll.')
 const inputs=videos().map(({id,name})=>({id,name})),channels=Automation.chosen()
 const opt={...state.opt,preset:backend.presets.find(x=>x.id===$('preset').value)?.name||'',...(channels.length&&$('enqueueManual').checked&&{manual:true})}
 $('enqueue').disabled=true
 if(!await save()){$("enqueue").disabled=false;return}
 const data=await changeJobs({action:'add',inputs,opt,...(channels.length&&{channels})})
 if(data){openQueue();notice(Automation.enqueueMessage(inputs.length,channels.length,data.duplicates))}
 // A channel may have been removed in another tab.
 else if(channels.length)await Automation.refresh()
 $('enqueue').disabled=false
})
start().then(async()=>{
 Automation.refresh()
 await changeJobs()
 if(backend.items.some(x=>['running','queued'].includes(x.state)))$('queuePanel').hidden=false
 setInterval(()=>pollQueue().catch(()=>{}),2500)
})

'use strict'
let backend={items:[],presets:[],paused:false}
function renderRolls(){
 const list=$('rolls');list.replaceChildren()
 for(const m of project.assets.filter(x=>x.roll)){
 const row=el('div','','row roll'),img=new Image(),field=el('input',''),remove=el('button','✕')
 img.src='thumb/'+m.id;img.title=m.name;field.value=m.tags||'';field.placeholder='Từ khóa cho '+m.name;field.maxLength=200
 field.onchange=()=>{m.tags=field.value;settings();editInfo();save()}
 remove.title='Bỏ khỏi kho B-roll'
 remove.onclick=()=>{if(project.clips.some(x=>x.id===m.id)||project.layers?.some(x=>x.id===m.id)){m.roll=false;m.enabled=false;sources()}else project.assets=project.assets.filter(x=>x.id!==m.id);if(!project.assets.some(x=>x.roll))$('roll').checked=false;settings();renderRolls();editInfo();save()}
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
 jump.onclick=()=>{v.currentTime=Math.max(c.start,c.start+p.a/30-.45);v.play().catch(e=>notice(e.message))}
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
 for(const k of controls)if(k in preset.options)$(k)[$(k).type==='checkbox'?'checked':'value']=preset.options[k]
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
 const jobs=$('jobs');jobs.replaceChildren()
 const labels={queued:next.paused?'Đang chờ · Tạm dừng':'Đang chờ',running:'Đang xử lý',done:'Hoàn tất',cancelled:'Đã hủy',error:'Có lỗi',skipped:'Không có cảnh đạt điểm'}
 if(!next.items.length)jobs.append(el('p','Chọn video và bấm “Xếp hàng & xuất theo điểm” để bắt đầu.'))
 for(const item of next.items){
 const row=el('div','','row job'),detail=el('div','','jobInfo')
 detail.append(el('strong',item.name),el('small',item.preset+' · Từ '+item.min+' điểm · '+labels[item.state]),el('p',item.progress||item.info||''))
 row.append(detail)
 function button(text,action){const b=el('button',text,'outline');b.onclick=()=>changeJobs({action,id:item.id});row.append(b)}
 if(item.state==='queued')button('Ưu tiên','first')
 if(['queued','running'].includes(item.state))button('Hủy','cancel')
 else{
 if(item.result){
 const a=el('button','Xem tệp','link');a.onclick=()=>{state.last=item.result;results();save();$('done').scrollIntoView()};row.append(a)
 if(item.result.archive){const link=el('a','Tải ZIP ↓','link');link.href='get/'+item.result.archive;row.append(link)}
 }
 if(item.state!=='done')button('Thử lại','retry')
 button('Bỏ','remove')
 }
 jobs.append(row)
 }
}
async function changeJobs(spec){
 try{const data=await api('queue',spec);drawQueue(data);return data}
 catch(e){notice(e.message)}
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
 const inputs=videos().map(({id,name})=>({id,name}))
 const opt={...state.opt,preset:backend.presets.find(x=>x.id===$('preset').value)?.name||''}
 $('enqueue').disabled=true
 if(!await save()){$("enqueue").disabled=false;return}
 if(await changeJobs({action:'add',inputs,opt})){openQueue();notice('Đã xếp '+inputs.length+' video. Có thể đóng tab, giữ dịch vụ web chạy.')}
 $('enqueue').disabled=false
})
start().then(async()=>{
 await changeJobs()
 if(backend.items.some(x=>['running','queued'].includes(x.state)))$('queuePanel').hidden=false
 setInterval(async()=>{try{const next=await api('queue');if(JSON.stringify(next)!==JSON.stringify(backend))drawQueue(next)}catch{}},2500)
})

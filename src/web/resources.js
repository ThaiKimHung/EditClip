;(()=>{
 // Counters are read only at the edges, so numbers inside other text are never taken for progress.
 function parseProgress(text){
  const count=(current,total)=>+total>0&&+current<=+total?{current:+current,total:+total}:null
  let stage=String(text||'').trim(),batch=null,step=null
  const head=stage.match(/^(\d+)\s*\/\s*(\d+)(?:\s*·\s*|$)/)
  if(head){batch=count(head[1],head[2]);stage=stage.slice(head[0].length)}
  const tail=stage.match(/^(.*?\S)\s+(\d+) \/ (\d+)$/)
  if(tail){stage=tail[1].replace(/\s*·$/,'');step=count(tail[2],tail[3])}
  // A counter names the item being worked on, so only the ones before it are done.
  const done=step?Math.max(0,step.current-1):null
  return {stage,current:step?.current??null,total:step?.total??null,done,percent:step?Math.floor(100*done/step.total):null,batch}
 }
 if(typeof module!=='undefined'){
  module.exports={parseProgress}
  return
 }
 const host=document.getElementById('resources')
 if(!host)return
 const create=(tag,parent,text='')=>{
  const node=document.createElement(tag)
  parent.append(node)
  node.textContent=text
  return node
 }
 const pct=x=>x==null?'—':x+'%'
 const bytes=x=>{
  const i=Math.min(4,Math.floor(Math.log2(Math.max(x,1))/10))
  return Number((x/1024**i).toFixed(1)).toLocaleString('vi')+' '+['B','KiB','MiB','GiB','TiB'][i]
 }
 async function request(path,data){
  const r=await fetch(path,data?{method:'POST',body:JSON.stringify(data)}:{cache:'no-store'})
  if(!r.ok)throw Error(await r.text())
  return r.json()
 }
 const button=create('button',host)
 button.type='button'
 button.setAttribute('aria-label','Tài nguyên và dung lượng')
 button.title='Tài nguyên và dung lượng'
 const metrics=create('span',button,'Tài nguyên')
 const block=create('div',host),stageName=create('span',block),counter=create('span',block)
 const meter=create('progress',block),overall=create('small',block)
 block.className='jobProgress'
 block.hidden=true
 stageName.setAttribute('role','status')
 const panel=create('dialog',document.body)
 panel.id='resourcePanel'
 panel.setAttribute('aria-label','Tài nguyên và dung lượng')
 const close=create('button',panel,'Đóng')
 close.onclick=()=>panel.close()
 create('h2',panel,'Tài nguyên hệ thống')
 const details=create('div',panel),stage=create('p',panel)
 // The text before the button keeps it clear of the styles of the first and last button of the panel.
 const about=create('p',panel),version=create('span',about,'LumaCut '),newer=create('button',about,'Kiểm tra bản mới'),found=create('span',about)
 newer.type='button';found.setAttribute('role','status')
 request('ping').then(r=>version.textContent='LumaCut '+r.version+' ').catch(()=>{})
 newer.onclick=async()=>{
  newer.disabled=true;found.textContent=' Đang kiểm tra…'
  try{
   const r=await request('update',{})
   found.textContent=' '+{latest:'Đang dùng bản mới nhất.',newer:'Có bản mới '+r.latest+': ',none:'Chưa có bản phát hành nào.',offline:'Không kết nối được GitHub.'}[r.state]
   if(r.state==='newer'){
    const link=create('a',found,'mở trang tải')
    link.href=r.url;link.target='_blank';link.rel='noopener noreferrer'
   }
  }catch(e){found.textContent=' '+Track.friendly(e)}
  newer.disabled=false
 }
 let task='',job='',taskStarted,jobStarted,ticker
 // Unchanged text is left alone so screen readers do not repeat it.
 const write=(node,text)=>{if(node.textContent!==text)node.textContent=text}
 function elapsed(since){
  const s=Math.max(0,Math.floor((Date.now()-since)/1000)),two=n=>String(n).padStart(2,'0')
  return (s<3600?Math.floor(s/60):Math.floor(s/3600)+':'+two(Math.floor(s/60)%60))+':'+two(s%60)
 }
 function progress(){
  const label=task||job
  block.hidden=!label
  if(!label){
   clearInterval(ticker);ticker=undefined
   button.title='Tài nguyên và dung lượng'
   write(stage,'');write(stageName,'')
   return
  }
  ticker??=setInterval(progress,1000)
  const {stage:name,current,total,done,percent,batch}=parseProgress(label)
  const title=name||'Đang xử lý'
  const count=total?current+' / '+total+' · '+percent+'%':''
  // A manual run resumed after a reload is only timed from when this page saw it.
  const since=task?taskStarted:jobStarted
  const rest=[batch&&'Video '+batch.current+' / '+batch.total,since&&(task?'Đã theo dõi ':'Đã chạy ')+elapsed(since)].filter(Boolean).join(' · ')
  write(stageName,title);write(counter,count);write(overall,rest)
  stageName.title=title
  write(stage,[title,count,rest].filter(Boolean).join(' · '))
  button.title=stage.textContent
  meter.setAttribute('aria-label',title)
  meter.setAttribute('aria-valuetext',count||'Đang xử lý, chưa rõ tổng khối lượng')
  if(total){meter.max=total;meter.value=done}
  else meter.removeAttribute('value')
 }
 window.resourceProgress=r=>{
  const next=r?.busy?[r.batch,r.status].filter(Boolean).join(' · '):''
  if(next&&!task)taskStarted=Date.now()
  task=next
  progress()
 }
 window.resourceQueue=items=>{
  const running=items.find(x=>x.state==='running')
  job=running?.progress||''
  jobStarted=running?.started
  progress()
 }
 async function update(){
  if(!document.hidden)try{
   const {cpu,total,free,gpu}=await request('resources')
   const ram='RAM '+pct(Math.round(100*(1-free/total)))
   metrics.textContent='CPU '+pct(cpu)+'   '+ram+'   GPU '+pct(gpu[0]?.load)
   details.replaceChildren()
   create('p',details,'CPU '+pct(cpu)+'   ·   '+ram+'  ('+bytes(total-free)+' / '+bytes(total)+')')
   if(!gpu.length)create('p',details,'Không đọc được GPU và VRAM qua NVIDIA SMI.')
   gpu.forEach(({load,used,total},i)=>create('p',details,'GPU '+(i+1)+'  '+pct(load)+'   ·   VRAM '+(used==null||!total?'—':bytes(used*1048576)+' / '+bytes(total*1048576))))
  }catch{
   metrics.textContent='Tài nguyên —'
   details.textContent='Không lấy được thông tin hệ thống.'
  }
  setTimeout(update,3000)
 }
 update()
 create('h3',panel,'Dung lượng của tất cả dự án')
 const summary=create('div',panel),list=create('ul',panel)
 create('p',panel,'Dọn cache sẽ xóa các tệp phân tích và bản xem nhẹ trong danh sách. Lần xử lý sau có thể mất thêm thời gian để tạo lại.')
 const auto=create('label',panel,'Tự dọn cache sau '),days=create('select',auto)
 for(const [value,name] of [[0,'Tắt'],[7,'7 ngày'],[30,'30 ngày'],[90,'90 ngày']])create('option',days,name).value=value
 days.onchange=async()=>{
  try{await request('settings',{cacheDays:+days.value});message.textContent='Đã lưu.'}
  catch(e){message.textContent=Track.friendly(e)}
 }
 const message=create('p',panel)
 message.setAttribute('role','status')
 const refresh=create('button',panel,'Tải lại'),clear=create('button',panel,'Dọn cache')
 let token
 async function load(remove=false){
  if(refresh.disabled)return
  refresh.disabled=clear.disabled=true
  message.textContent='Đang kiểm tra…'
  try{
   const d=await request('storage',remove?{token}:null)
   token=d.token
   days.value=d.cacheDays
   summary.replaceChildren()
   for(const [key,name] of Object.entries({sources:'Nguồn và ảnh thu nhỏ',cache:'Cache',temp:'Tệp tạm',renders:'Bản xuất'})){
    const row=create('div',summary,name)
    create('strong',row,bytes(d[key]))
   }
   list.replaceChildren()
   list.hidden=!d.entries.length
   for(const {name,size} of d.entries)create('li',list,name+' · '+bytes(size))
   clear.disabled=d.busy||!d.entries.length
   clear.textContent='Dọn cache ('+d.entries.length+')'
   message.textContent=d.busy?'Chờ xử lý xong rồi tải lại để dọn cache.':remove?'Đã dọn cache.':d.entries.length?'':'Không có cache cần dọn.'
  }catch(e){message.textContent=Track.friendly(e)}
  finally{refresh.disabled=false}
 }
 button.onclick=()=>{panel.showModal();load()}
 refresh.onclick=()=>load()
 clear.onclick=()=>{if(confirm('Xóa toàn bộ tệp cache trong danh sách này?'))load(true)}
})()

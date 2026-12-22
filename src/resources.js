;(()=>{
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
 const meter=create('progress',button)
 meter.hidden=true
 const panel=create('dialog',document.body)
 panel.id='resourcePanel'
 panel.setAttribute('aria-label','Tài nguyên và dung lượng')
 const close=create('button',panel,'Đóng')
 close.onclick=()=>panel.close()
 create('h2',panel,'Tài nguyên hệ thống')
 const details=create('div',panel),stage=create('p',panel)
 let task='',job=''
 function progress(){
  const label=task||job
  button.title=label||'Tài nguyên và dung lượng'
  stage.textContent=label
  meter.hidden=!label
  meter.setAttribute('aria-label',label)
  const count=label.match(/(\d+)\s*\/\s*(\d+)\s*$/)
  if(count&&+count[2]>0){
   meter.max=+count[2]
   meter.value=Math.max(0,+count[1]-1)
  }else meter.removeAttribute('value')
 }
 window.resourceProgress=r=>{
  task=r?.busy?[r.batch,r.status].filter(Boolean).join(' · '):''
  progress()
 }
 window.resourceQueue=items=>{
  job=items.find(x=>x.state==='running')?.progress||''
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
 create('p',panel,'Dọn cache sẽ xóa các tệp phân tích trong danh sách. Lần xử lý sau có thể mất thêm thời gian để tạo lại.')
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
  }catch(e){message.textContent=e.message}
  finally{refresh.disabled=false}
 }
 button.onclick=()=>{panel.showModal();load()}
 refresh.onclick=()=>load()
 clear.onclick=()=>{if(confirm('Xóa toàn bộ tệp cache trong danh sách này?'))load(true)}
})()

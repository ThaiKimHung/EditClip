'use strict'
// The "Mẫu dự án" part of the projects dialog: keep a project's look as a template and fill it with other videos.
const Templates=(()=>{
 const {panel,add,perform,request,sheet,current}=Projects.kit
 const details=panel.querySelector('.templates'),summary=details.querySelector('summary'),host=details.querySelector('div')
 const seconds=s=>s.toLocaleString('vi-VN',{minimumFractionDigits:1,maximumFractionDigits:1})+' giây'
 const total=t=>t.slots.reduce((sum,x)=>sum+x.length,0)
 const about=t=>t.ratio+' · '+t.slots.length+' chỗ trống · '+t.layers+' lớp · '+seconds(total(t))
 let status,shown=[]
 window.Lang?.own(()=>shown.map(t=>t.name))

 function list(templates){
  shown=templates
  summary.textContent='Mẫu dự án'+(templates.length?' ('+templates.length+')':'')
  host.replaceChildren()
  status=add(host,'small',status?.textContent||'')
  status.setAttribute('role','status')
  for(const t of templates){
   const item=add(host,'article',''),info=add(item,'div','')
   add(info,'strong',t.name)
   add(info,'small',about(t))
   if(t.missing)add(info,'small','Thiếu '+t.missing+' tệp của mẫu. Dự án tạo ra sẽ có nút liên kết lại.')
   add(item,'button','Dùng mẫu',()=>use(t)).setAttribute('aria-label','Dùng mẫu '+t.name)
   add(item,'button','Đổi tên',async()=>{
    const name=prompt('Tên mẫu',t.name)?.trim()
    if(!name||name===t.name)return
    status.textContent=''
    list((await request('templates',current(),{action:'rename',id:t.id,name})).templates)
    // Redrawing replaced the button, so the focus goes to its successor.
    panel.inert=false
    host.querySelector('[data-id="'+t.id+'"]')?.focus()
   }).dataset.id=t.id
   add(item,'button','Xóa',async()=>{
    if(!confirm('Xóa mẫu “'+t.name+'”? Dự án và tư liệu không bị xóa.'))return
    list((await request('templates',current(),{action:'remove',id:t.id})).templates)
    status.textContent='Đã xóa mẫu.'
    panel.inert=false;summary.focus()
   }).setAttribute('aria-label','Xóa mẫu '+t.name)
  }
  if(!templates.length)add(host,'small','Chưa có mẫu nào. Bấm “Lưu làm mẫu” ở một dự án để tạo.')
 }
 async function draw(){
  try{list((await request('templates',current())).templates)}
  catch(e){host.replaceChildren();add(host,'small',Track.friendly(e))}
 }

 function save(id,name){
  const [box,body]=sheet('templateSave','Lưu làm mẫu')
  const form=add(body,'form','')
  const check=(label,checked)=>{
   const row=add(form,'label',''),input=add(row,'input','')
   input.type='checkbox';input.checked=checked;row.append(label)
   return input
  }
  const named=add(form,'label','Tên mẫu'),field=add(named,'input','')
  field.maxLength=60;field.required=true;field.value=name.slice(0,60)
  const text=check('Giữ tiêu đề và chữ',true),spoken=check('Giữ cả lớp phụ đề và giọng thu âm',false)
  add(form,'small','Mẫu giữ khung hình, màu, tốc độ, chuyển cảnh, lớp phủ, nhạc và kiểu chữ. Lời thoại, phụ đề theo lời và đoạn đã cắt không được lưu.')
  add(form,'button','Lưu mẫu')
  form.onsubmit=e=>{
   e.preventDefault()
   perform(async()=>{
    const reply=await request('templates',id,{action:'save',name:field.value,text:text.checked,spoken:spoken.checked})
    details.open=true
    list(reply.templates)
    status.textContent='Đã lưu mẫu “'+field.value.trim()+'”.'
    box.close()
   },box)
  }
  field.select()
 }

 async function use(t){
  const id=current()
  const [state,projects]=await Promise.all([request('state',id),request('projects',id)])
  const missing=new Set(projects.projects.find(x=>x.id===id)?.missing)
  const library=(state?.assets||[]).filter(m=>m.video&&!m.image&&!m.lut&&!(m.alpha&&m.enabled===false)&&!missing.has(m.id))
  const chosen=[]
  const [box,body]=sheet('templateUse','Dùng mẫu “'+t.name+'”')
  add(body,'small',about(t))
  const form=add(body,'form','')
  const named=add(form,'label','Tên dự án'),field=add(named,'input','')
  field.maxLength=60;field.required=true;field.value=t.name.slice(0,60)
  const pick=add(form,'fieldset','')
  add(pick,'legend','Chọn video theo thứ tự điền vào chỗ trống')
  const grid=add(pick,'div','')
  grid.className='choices'
  const file=add(pick,'input','')
  file.type='file';file.multiple=true;file.hidden=true;file.accept='.mp4,.mov,.webm,.mkv'
  const load=add(pick,'button','＋ Nhập video mới…')
  load.type='button';load.className='secondary';load.onclick=()=>file.click()
  const fewer=add(form,'fieldset','')
  add(fewer,'legend','Ít video hơn số chỗ trống')
  const mode=(value,label,checked)=>{
   const row=add(fewer,'label',''),input=add(row,'input','')
   input.type='radio';input.name='mode';input.value=value;input.checked=checked;input.onchange=()=>show();row.append(label)
   return input
  }
  mode('drop','Bỏ các chỗ trống còn lại',true)
  const repeat=mode('repeat','Dùng lại video cho đủ '+t.slots.length+' chỗ',false)
  const more=add(form,'small','Nhiều video hơn số chỗ trống nên mẫu được lặp lại. Lớp chữ, hình và âm thanh giữ nguyên thời điểm.')
  const plan=add(form,'ol','')
  plan.setAttribute('aria-label','Video của từng chỗ trống')
  const create=add(form,'button','Tạo dự án')
  function choose(m){
   const i=chosen.indexOf(m)
   if(i<0)chosen.push(m);else chosen.splice(i,1)
   show()
  }
  function tile(m){
   const button=add(grid,'button','')
   button.type='button';button.asset=m
   const img=add(button,'img','')
   img.alt='';img.src='thumb/'+m.id
   add(button,'span',m.name)
   add(button,'small',seconds(m.len))
   add(button,'b','')
   button.onclick=()=>choose(m)
  }
  function show(){
   for(const button of grid.children){
    const i=chosen.indexOf(button.asset)
    button.setAttribute('aria-pressed',String(i>=0))
    button.querySelector('b').textContent=i<0?'':i+1
   }
   const n=chosen.length
   fewer.hidden=!n||n>=t.slots.length
   more.hidden=n<=t.slots.length
   create.disabled=!n
   plan.replaceChildren()
   for(const {slot,video} of Template.order(t.slots.length,n,repeat.checked?'repeat':'drop')){
    const {length,source}=t.slots[slot],m=chosen[video],short=source-m.len>.05
    add(plan,'li','Chỗ '+(slot+1)+' ('+seconds(length)+'): '+m.name+(short?' · video ngắn hơn nên đoạn còn '+seconds(length*m.len/source):''))
   }
  }
  file.onchange=()=>perform(async()=>{
   for(const f of [...file.files]){
    const m=await api('import/'+encodeURIComponent(f.name.split('.').pop().toLowerCase()),f)
    if(!m.video||m.image)throw Error(f.name+': chỗ trống chỉ nhận video.')
    const added={...m,name:f.name}
    tile(added);choose(added)
   }
  },box).then(()=>file.value='')
  form.onsubmit=e=>{
   e.preventDefault()
   if(!chosen.length)return
   perform(async()=>{
    const made=await request('templates',id,{action:'use',id:t.id,name:field.value,mode:repeat.checked?'repeat':'drop',videos:chosen.map(({id,name})=>({id,name}))})
    location.href=new URL('editor',location.href).pathname+'?pid='+encodeURIComponent(made.id)
   },box)
  }
  for(const m of library)tile(m)
  if(!library.length)add(pick,'small','Dự án đang mở chưa có video. Hãy nhập video mới.')
  show()
 }
 return {draw,save}
})()

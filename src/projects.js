'use strict'
const Projects=(()=>{
 const by=id=>document.getElementById(id)
 const panel=document.createElement('dialog')
 panel.id='projectPanel'
 panel.innerHTML=`<div class="projectTop"><h2>Dự án</h2><button type="button" aria-label="Đóng">×</button></div>
 <form><input required maxlength="60" placeholder="Tên dự án mới" aria-label="Tên dự án mới"><button>+ Tạo dự án</button></form>
 <label><input type="checkbox"> Xem kho lưu trữ</label><p role="alert"></p><section></section>`
 document.body.append(panel)
 const list=panel.querySelector('section'),form=panel.querySelector('form'),archived=panel.querySelector('label input'),error=panel.querySelector('p')
 panel.querySelector('button').onclick=()=>panel.close()
 let pid,revision,current,chain=Promise.resolve(true),pending=0,dirty=false
 const route=path=>pid?path+'?pid='+encodeURIComponent(pid):path
 const draft=()=>'lumacut.draft.'+pid
 function report(message){
  by('projectSaved').textContent=message
  if(by('saved'))by('saved').textContent=message
 }
 async function load(){
  const db=await api('projects')
  const last=localStorage.getItem('lumacut.last')
  const find=id=>db.projects.find(p=>p.id===id&&!p.archived)
  const requested=new URLSearchParams(location.search).get('pid')
  current=requested?find(requested):find(last)||find(db.defaultId)||db.projects.find(p=>!p.archived)
  if(requested&&!current){
   panel.showModal()
   await render()
   throw Error('Dự án không tồn tại hoặc đã lưu trữ. Hãy chọn dự án khác.')
  }
  if(!current)throw Error('Không có dự án đang hoạt động. Hãy tạo hoặc khôi phục dự án.')
  pid=current.id
  const data=await api('state')||blank()
  revision=data._revision
  localStorage.setItem('lumacut.last',pid)
  history.replaceState(null,'',route(location.pathname)+location.hash)
  const link=by('editor')||document.querySelector('a[href="./"]')
  if(link){
   link.href=route(by('editor')?'editor':'./')
   link.onclick=e=>{e.preventDefault();navigate(link.href)}
  }
  by('projectName').textContent=data.name
  report('Đã lưu')
  let saved
  try{saved=JSON.parse(sessionStorage.getItem(draft()))}catch{}
  if(saved&&saved._revision===revision&&confirm('Có chỉnh sửa chưa lưu trong phiên trước. Khôi phục ngay?')){
   save(saved)
   return saved
  }
  if(current.missing.length){
   panel.showModal()
   render().catch(e=>error.textContent=e.message)
  }
  return data
 }
 function save(data){
  if(!pid||revision===undefined)return Promise.resolve(false)
  const snapshot=structuredClone(data)
  snapshot._revision=revision
  by('projectName').textContent=data.name
  pending++;dirty=true;report('Đang lưu…')
  try{sessionStorage.setItem(draft(),JSON.stringify(snapshot))}catch{}
  chain=chain.then(async()=>{
   snapshot._revision=revision
   try{
    const result=await api('save',snapshot)
    revision=result.revision
    data._revision=revision
    if(pending===1){
     dirty=false;report('Đã lưu')
     try{sessionStorage.removeItem(draft())}catch{}
    }
    return true
   }catch(e){
    report('Chưa lưu')
    if(by('notice'))notice(e.message);else status(e.message)
    return false
   }finally{pending--}
  })
  return chain
 }
 window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=true}})
 async function flush(){
  while(pending)await chain
  return !dirty
 }
 async function navigate(url){
  if(!busy&&await flush())location.href=url
 }
 function add(parent,tag,label,click){
  const node=document.createElement(tag)
  node.textContent=label
  if(click)node.onclick=()=>perform(click)
  parent.append(node)
  return node
 }
 async function perform(action){
  if(panel.inert)return
  panel.inert=true;error.textContent=''
  try{
   if(busy)throw Error('Chờ tác vụ hiện tại hoàn tất.')
   if(!await flush())throw Error('Thay đổi chưa được lưu. Kiểm tra kết nối hoặc lưu bản sao trước khi chuyển dự án.')
   await action()
  }catch(e){error.textContent=e.message}
  finally{panel.inert=false}
 }
 async function change(action,id,name,extra){
  const result=await api('projects',{action,id,name,...extra})
  if(action==='archive'&&id===pid)location.replace(location.pathname)
  else if(['archive','restore'].includes(action)||action==='rename'&&id!==pid)await render()
  else location.href=location.pathname+'?pid='+encodeURIComponent(result.id)
 }
 async function render(){
  const db=await api('projects')
  list.replaceChildren()
  for(const item of db.projects.filter(p=>!!p.archived===archived.checked)){
   const {id,name,thumbnail,updated,status,missing}=item
   const row=add(list,'article','')
   if(id===pid)row.className='isCurrent'
   if(thumbnail){const img=add(row,'img','');img.alt='';img.src=thumbnail}
   else add(row,'i','▶')
   const info=add(row,'div','')
   add(info,'strong',name+(id===pid?' · Đang mở':''))
   add(info,'small',new Date(updated).toLocaleString('vi-VN')+' · '+status)
   if(item.archived){add(row,'button','Khôi phục',()=>change('restore',id));continue}
   if(id!==pid)add(row,'button','Mở',()=>navigate(location.pathname+'?pid='+encodeURIComponent(id)))
   add(row,'button','Đổi tên',()=>{
    const next=prompt('Tên dự án',name)?.trim()
    if(next&&next!==name)return change('rename',id,next)
   })
   add(row,'button','Nhân bản',()=>change('duplicate',id,(name.slice(0,49)+' · Bản sao')))
   add(row,'button','Lưu trữ',()=>{
    if(confirm('Lưu trữ “'+name+'”? Bạn có thể khôi phục trong kho lưu trữ.'))return change('archive',id)
   })
   if(missing.length&&id!==pid)add(info,'small','Thiếu '+missing.length+' tệp')
   if(id===pid)for(const source of missing){
    const file=document.createElement('input')
    file.type='file'
    file.onchange=()=>perform(async()=>{
     const f=file.files[0]
     if(!f)return
     const replacement=await api('import/'+encodeURIComponent(f.name.split('.').pop()),f)
     await change('relink',id,undefined,{source,replacement:replacement.id})
    })
    add(info,'button','Liên kết lại · '+(asset(source)?.name||source),()=>file.click())
   }
  }
  if(!list.children.length)add(list,'small','Chưa có dự án nào ở đây.')
 }
 async function show(create=false){
  if(!panel.open)panel.showModal()
  archived.checked=false
  await perform(render)
  if(create)form.elements[0].focus()
 }
 by('openProjects').onclick=()=>show()
 archived.onchange=()=>perform(render)
 form.onsubmit=e=>{
  e.preventDefault()
  const name=form.elements[0].value.trim()
  if(name)perform(()=>change('create',undefined,name))
 }
 async function importCopy(data){
  if(busy||!await flush())throw Error('Hãy hoàn tất và lưu các thay đổi trước khi nhập.')
  const copy=await api('projects',{action:'create',name:data.name})
  data._revision=copy.revision
  await api('save?pid='+encodeURIComponent(copy.id),data)
  location.href=location.pathname+'?pid='+encodeURIComponent(copy.id)
 }
 return {load,save,flush,route,show,navigate,importCopy}
})()

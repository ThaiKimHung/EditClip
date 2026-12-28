'use strict'
const Projects=(()=>{
 const by=id=>document.getElementById(id)
 const panel=document.createElement('dialog')
 panel.id='projectPanel'
 panel.innerHTML=`<div class="projectTop"><h2>Dự án</h2><button type="button" aria-label="Đóng">×</button></div>
 <form><input required maxlength="60" placeholder="Tên dự án mới" aria-label="Tên dự án mới"><button>+ Tạo dự án</button></form>
 <details class="templates"><summary>Mẫu dự án</summary><div></div></details>
 <label class="archived"><input type="checkbox"> Xem kho lưu trữ</label><p role="alert"></p><section></section>`
 document.body.append(panel)
 let names=[]
 window.Lang?.own(()=>names)
 const list=panel.querySelector('section'),form=panel.querySelector('form'),archived=panel.querySelector('.archived input'),error=panel.querySelector('p')
 panel.querySelector('button').onclick=()=>panel.close()
 let pid,revision,current,known,chain=Promise.resolve(true),pending=0,dirty=false
 let conflict=false,stored=true,version=0,requests=0,tries=0,timer,source,latest,superseded=[],sent=new Set(),warning=''
 const route=path=>pid?path+(path.includes('?')?'&':'?')+'pid='+encodeURIComponent(pid):path
 // One draft per page load, so two tabs never overwrite each other.
 const writer=Date.now().toString(36)+Math.random().toString(36).slice(2,8)
 const prefix='lumacut.draft.',delays=[2000,4000,8000,16000,30000,60000]
 const slot=()=>prefix+pid+'.'+writer
 const clock=at=>new Date(at).toLocaleString('vi-VN')
 const mark=draft=>'lumacut.kept.'+draft.key
 const valid=row=>row?.v===1&&Array.isArray(row.data?.assets)&&Array.isArray(row.data.clips)
 // _revision and _export belong to the server, which also normalises the name. _save only names the request.
 function content(data){
  const {_revision,_export,_save,name,...rest}=data
  return JSON.stringify({...rest,name:String(name||'').trim().slice(0,120)||'Dự án mới'},(key,value)=>
   value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])):value)
 }
 function keys(){
  try{return Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).filter(key=>key.startsWith(prefix))}
  catch{return []}
 }
 function read(key){
  try{
   const raw=localStorage.getItem(key)
   try{return {...JSON.parse(raw),store:localStorage,key,raw}}
   catch{localStorage.removeItem(key)}
  }catch{}
 }
 // Removes a draft only while it still holds what was read.
 function drop(draft){
  try{if(draft.store.getItem(draft.key)===draft.raw)draft.store.removeItem(draft.key)}catch{}
 }
 // Earlier versions kept one unstamped draft in sessionStorage.
 function migrate(){
  const key=prefix+pid
  try{
   const raw=sessionStorage.getItem(key)
   if(!raw)return
   const data=JSON.parse(raw),row={v:1,at:Date.now(),base:data._revision,data}
   if(!valid(row))return
   try{
    localStorage.setItem(key+'.legacy-'+writer,JSON.stringify(row))
    sessionStorage.removeItem(key)
   }catch{return {...row,store:sessionStorage,key,raw}}
  }catch{}
 }
 function drafts(){
  const old=migrate()
  const found=keys().filter(key=>key.startsWith(prefix+pid+'.')).map(read).filter(valid)
  if(old)found.push(old)
  return found.sort((a,b)=>b.at-a.at)
 }
 // Drafts of existing projects, archived ones included, are never pruned.
 function prune(){
  for(const key of keys()){
   if(known.ids.has(key.slice(prefix.length).split('.')[0]))continue
   const draft=read(key)
   // A project created after the list was fetched may already have a draft.
   if(draft&&!(draft.at>=known.asked))drop(draft)
  }
 }
 function hold(){
  latest._revision=revision
  const text=JSON.stringify({v:1,at:Date.now(),base:revision,data:latest})
  for(let attempt=0;attempt<2;attempt++){
   try{
    localStorage.setItem(slot(),text)
    return stored=true
   }catch{if(!attempt)prune()}
  }
  return stored=false
 }
 function report(message){
  by('projectSaved').textContent=message
  if(by('saved'))by('saved').textContent=message
 }
 function say(message){
  warning=message+(stored?'':' Trình duyệt hết chỗ giữ bản nháp, đừng đóng tab.')
  if(by('notice'))notice(warning);else status(warning)
 }
 function recovered(){
  if(warning&&[warning,window.Lang?.t(warning)].includes(by(by('notice')?'msg':'status').textContent)){
   if(by('notice'))notice('');else status('Đã lưu lại các thay đổi.')
  }
  warning=''
 }
 function conflicted(){
  report('Chưa lưu · Xung đột phiên bản')
  say('Dự án đã thay đổi ở tab khác. Tải lại trang rồi chọn mở bản nháp thành một dự án riêng.')
 }
 async function load(){
  const asked=Date.now()
  const db=await api('projects')
  names=db.projects.map(p=>p.name)
  known={asked,ids:new Set(db.projects.map(p=>p.id))}
  prune()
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
  try{localStorage.setItem('lumacut.last',pid)}catch{}
  history.replaceState(null,'',route(location.pathname)+location.hash)
  const link=by('editor')||document.querySelector('a[href="./"]')
  if(link){
   link.href=route(by('editor')?'editor':'./')
   link.onclick=e=>{e.preventDefault();navigate(link.href)}
  }
  by('projectName').textContent=data.name
  report('Đã lưu')
  const restored=await recover(data)
  if(restored)return restored
  if(current.missing.length){
   panel.showModal()
   render().catch(e=>error.textContent=Track.friendly(e))
  }
  return data
 }
 // Returns the draft the user chose to restore. A declined draft stays until the user discards it;
 // once something newer is saved it can only be opened as a separate project.
 async function recover(data){
  const saved=content(data)
  for(const draft of drafts()){
   if(content(draft.data)===saved){drop(draft);continue}
   const fresh=draft.base===revision
   let kept
   try{kept=sessionStorage.getItem(mark(draft))===String(draft.at)}catch{}
   if(!kept){
    const time=clock(draft.at)
    if(fresh){
     if(confirm('Có chỉnh sửa chưa lưu lúc '+time+'. Khôi phục ngay?\nChọn Hủy để giữ bản nháp. Có thể xem lại hoặc xóa trong mục Dự án.')){
      superseded=[draft]
      draft.data._revision=revision
      save(draft.data)
      return draft.data
     }
    }else if(confirm('Bản nháp chưa lưu lúc '+time+' dựa trên phiên bản cũ. Bản đã lưu của dự án sẽ được giữ nguyên.\nMở bản nháp thành một dự án riêng?')){
     try{
      const name=String(draft.data.name||'Dự án mới').slice(0,100)+' · Bản nháp'
      const {_export,...copy}=draft.data
      await openCopy({...copy,name})
      drop(draft)
      return
     }catch(e){
      say('Chưa mở được bản nháp thành dự án riêng, bản nháp vẫn được giữ. '+Track.friendly(e))
      continue
     }
    }else if(confirm('Xóa hẳn bản nháp lúc '+time+'?\nChọn Hủy để giữ lại.')){
     drop(draft)
     continue
    }
    try{sessionStorage.setItem(mark(draft),draft.at)}catch{}
   }
  }
 }
 function save(data){
  if(!pid||revision===undefined)return Promise.resolve(false)
  source=data;tries=0
  by('projectName').textContent=data.name
  return push()
 }
 function push(retry=false){
  clearTimeout(timer)
  // A retry clones the live data again, so it never sends something the page has since undone.
  const data=source,snapshot=structuredClone(data),mine=++version
  dirty=true;latest=snapshot
  hold()
  if(conflict){conflicted();return Promise.resolve(false)}
  pending++;report('Đang lưu…')
  chain=chain.then(()=>send(snapshot,data,mine,retry))
  return chain
 }
 function settled(next){revision=next;sent.clear()}
 // Equal content is not proof of who saved it, so every request carries its own mark.
 async function attempt(snapshot){
  snapshot._revision=revision
  snapshot._save=writer+'.'+(++requests)
  sent.add(snapshot._save)
  settled((await api('save',snapshot)).revision)
 }
 async function send(snapshot,data,mine,retry){
  try{
   if(conflict)return false
   try{await attempt(snapshot)}
   catch(e){
    if(!/thay đổi ở tab khác/.test(e.message))throw e
    // The reply to an earlier attempt can be lost after the service applied it.
    const remote=await api('state')
    if(content(remote)===content(snapshot))settled(remote._revision)
    else if(sent.has(remote._save)&&remote._revision===revision+1){
     // Exactly one change since our last known revision, and it was ours, so newer edits go on top.
     settled(remote._revision)
     await attempt(snapshot)
    }else throw e
   }
   data._revision=revision
   if(mine===version){
    dirty=false
    try{localStorage.removeItem(slot())}catch{}
    superseded.splice(0).forEach(drop)
    report('Đã lưu')
    recovered()
   }else hold()
   return true
  }catch(e){
   if(/thay đổi ở tab khác/.test(e.message)){
    conflict=true
    clearTimeout(timer)
    hold()
    conflicted()
    return false
   }
   // A newer save is already queued and will report for itself.
   if(mine===version){
    const wait=delays[tries++]
    if(wait)timer=setTimeout(()=>push(true),wait)
    report(!stored?'Chưa lưu · Hết chỗ giữ bản nháp':wait?'Chưa lưu · Thử lại sau '+wait/1000+' giây':'Chưa lưu · Sửa tiếp để thử lại')
   }
   if(!retry)say(e.name==='TypeError'?'Mất kết nối với LumaCut. Mở lại Mo-Web.cmd.':Track.friendly(e))
   return false
  }finally{pending--}
 }
 window.addEventListener('beforeunload',e=>{
  // Text fields report a change on blur; without this the text being typed never reaches save().
  document.activeElement?.blur?.()
  if(dirty){e.preventDefault();e.returnValue=true}
 })
 async function flush(){
  if(dirty&&!pending&&!conflict){tries=0;push()}
  while(pending)await chain
  return !dirty
 }
 async function navigate(url){
  if(!busy&&await flush())location.href=url
 }
 function add(parent,tag,label,click,box){
  const node=document.createElement(tag)
  node.textContent=label
  if(click){
   if(tag==='button')node.type='button'
   node.onclick=()=>perform(click,box)
  }
  parent.append(node)
  return node
 }
 // The button of the last action. Waiting takes the focus from it before a new dialog could remember it.
 let opener
 // box is the dialog the action was started from: it waits, and shows what went wrong.
 async function perform(action,box=panel){
  if(box.inert)return
  const message=box.querySelector('p[role=alert]'),focused=document.activeElement
  opener=focused;box.inert=true;message.textContent=''
  try{
   if(busy)throw Error('Chờ tác vụ hiện tại hoàn tất.')
   if(!await flush())throw Error('Thay đổi chưa được lưu. Kiểm tra kết nối hoặc lưu bản sao trước khi chuyển dự án.')
   await action()
  }catch(e){message.textContent=Track.friendly(e)}
  finally{
   box.inert=false
   // Becoming inert took the focus away.
   if(focused?.isConnected&&box.contains(focused)&&document.activeElement===document.body)focused.focus()
  }
 }
 // A request for one project. The api() of the pages always means the open one.
 async function request(path,id,data){
  const r=await fetch(path+'?pid='+encodeURIComponent(id),data===undefined?{}:{method:'POST',body:JSON.stringify(data)})
  if(!r.ok)throw Error(await r.text())
  return r.json()
 }
 // A dialog above the project list. It is built again each time it opens.
 function sheet(id,title){
  const box=document.createElement('dialog')
  box.id=id;box.className='projectSheet'
  box.setAttribute('aria-label',title)
  box.innerHTML='<div class="projectTop"><h2></h2><button type="button" aria-label="Đóng">×</button></div><p role="alert"></p><div class="sheetBody"></div>'
  box.querySelector('h2').textContent=title
  box.querySelector('button').onclick=()=>box.close()
  const from=opener
  box.oncancel=e=>{if(box.inert)e.preventDefault()}
  box.onclose=()=>{
   box.remove()
   if(from?.isConnected)from.focus()
  }
  document.body.append(box)
  box.showModal()
  return [box,box.querySelector('.sheetBody')]
 }
 const bytes=n=>n<1048576?Math.max(1,Math.round(n/1024))+' KB':(n/1048576).toLocaleString('vi-VN',{maximumFractionDigits:1})+' MB'
 async function versions(id,name){
  let {versions:rows}=await request('versions',id)
  window.Lang?.own(()=>rows.map(row=>row.name))
  const [box,body]=sheet('versionSheet','Phiên bản · '+name)
  const form=add(body,'form',''),field=add(form,'input','')
  field.maxLength=60;field.placeholder='Tên phiên bản (không bắt buộc)';field.setAttribute('aria-label','Tên phiên bản (không bắt buộc)')
  add(form,'button','Lưu phiên bản')
  const status=add(body,'small','')
  status.setAttribute('role','status')
  add(body,'small','LumaCut tự giữ lại bản cũ khoảng 10 phút một lần khi bạn chỉnh sửa, và trước khi liên kết lại hoặc khôi phục. Khôi phục luôn tạo dự án mới, dự án này không đổi.')
  const items=add(body,'section','')
  const draw=()=>{
   items.replaceChildren()
   for(const [index,row] of rows.entries()){
    const time=clock(row.at),item=add(items,'article',''),info=add(item,'div','')
    add(info,'strong',row.name||(row.kept?'Đã lưu':'Tự động'))
    add(info,'small',time+' · '+row.clips+' đoạn · '+row.layers+' lớp · '+bytes(row.bytes))
    add(item,'button','Khôi phục thành bản sao',async()=>{
     const made=await request('versions',id,{action:'restore',version:row.version})
     location.href=location.pathname+'?pid='+encodeURIComponent(made.id)
    },box).setAttribute('aria-label','Khôi phục thành bản sao, bản lúc '+time)
    add(item,'button','Xóa',async()=>{
     if(!confirm('Xóa phiên bản lúc '+time+'?'))return
     rows=(await request('versions',id,{action:'remove',version:row.version})).versions
     draw();status.textContent='Đã xóa phiên bản.'
     box.inert=false
     ;(items.children[Math.min(index,rows.length-1)]?.querySelector('button')||field).focus()
    },box).setAttribute('aria-label','Xóa bản lúc '+time)
   }
   if(!rows.length)add(items,'small','Chưa có phiên bản nào.')
  }
  form.onsubmit=e=>{
   e.preventDefault()
   status.textContent=''
   perform(async()=>{
    const result=await request('versions',id,{action:'save',name:field.value})
    rows=result.versions;draw()
    status.textContent=result.same?'Phiên bản mới nhất đã giống hệt, không lưu thêm.':'Đã lưu phiên bản.'
    field.value=''
   },box)
  }
  draw()
 }
 async function change(action,id,name,extra){
  const result=await api('projects',{action,id,name,...extra})
  if(action==='archive'&&id===pid)location.replace(location.pathname)
  else if(['archive','restore'].includes(action)||action==='rename'&&id!==pid)await render()
  else location.href=location.pathname+'?pid='+encodeURIComponent(result.id)
 }
 async function render(){
  const db=await api('projects')
  names=db.projects.map(p=>p.name)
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
   add(row,'button','Phiên bản',()=>versions(id,name))
   add(row,'button','Lưu làm mẫu',()=>Templates.save(id,name))
   add(row,'button','Lưu trữ',()=>{
    if(confirm('Lưu trữ “'+name+'”? Bạn có thể khôi phục trong kho lưu trữ.'))return change('archive',id)
   })
   if(missing.length&&id!==pid)add(info,'small','Thiếu '+missing.length+' tệp')
   if(id===pid)for(const draft of drafts().filter(d=>d.key!==slot())){
    add(info,'button','Xem lại bản nháp · '+clock(draft.at),()=>{
     sessionStorage.removeItem(mark(draft))
     location.reload()
    })
    add(info,'button','Bỏ bản nháp · '+clock(draft.at),()=>{
     if(confirm('Xóa hẳn bản nháp lúc '+clock(draft.at)+'?')){drop(draft);return render()}
    })
   }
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
  if(typeof Templates!=='undefined')await Templates.draw()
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
 async function openCopy(data){
  const copy=await api('projects',{action:'create',name:data.name})
  data._revision=copy.revision
  await api('save?pid='+encodeURIComponent(copy.id),data)
  location.href=location.pathname+'?pid='+encodeURIComponent(copy.id)
 }
 async function importCopy(data){
  if(busy||!await flush())throw Error('Hãy hoàn tất và lưu các thay đổi trước khi nhập.')
  await openCopy(data)
 }
 return {load,save,flush,route,show,navigate,importCopy,kit:{panel,add,perform,request,sheet,current:()=>pid}}
})()

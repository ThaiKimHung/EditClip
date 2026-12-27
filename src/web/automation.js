'use strict'
;(()=>{
 const NONE='Chưa có dữ liệu'
 const PLATFORMS={tiktok:['TikTok',180],reels:['Reels',90],shorts:['Shorts',60]}
 const TYPES=[['podcast','Trò chuyện'],['tutorial','Hướng dẫn'],['lowtalk','Ít lời'],['general','Chung']]
 const RUN_STATES={done:'Hoàn tất',skipped:'Không có cảnh đạt điểm',cancelled:'Đã hủy',error:'Có lỗi'}
 const FILE_STATES={waiting:'Chờ chép xong',done:'Đã xếp hàng',duplicate:'Trùng (cùng kênh và thiết lập), bỏ qua',error:'Có lỗi'}

 const pad=n=>String(n).padStart(2,'0')
 const platformName=id=>PLATFORMS[id]?.[0]||id||''
 const typeName=id=>TYPES.find(x=>x[0]===id)?.[1]||''
 const clockText=m=>pad(Math.floor(m/60))+':'+pad(m%60)
 function parseTime(text){
  const m=/^(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(text||'')
  return m&&+m[1]<24&&+m[2]<60?+m[1]*60+ +m[2]:null
 }
 // from after to means the window runs past midnight.
 function windowSpec(from,to){
  const a=parseTime(from),b=parseTime(to)
  if(a===null||b===null)throw Error('Hãy nhập đủ giờ bắt đầu và giờ kết thúc.')
  if(a===b)throw Error('Giờ bắt đầu và kết thúc phải khác nhau.')
  return {from:a,to:b}
 }
 const windowText=w=>w?clockText(w.from)+'–'+clockText(w.to)+(w.from>w.to?' (qua đêm)':''):''
 // datetime-local values are local time without a zone.
 function toLocalInput(ms){
  if(ms===null||ms===undefined)return ''
  const d=new Date(ms)
  if(Number.isNaN(d.getTime()))return ''
  return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes())
 }
 function fromLocalInput(text){
  const m=/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/.exec(text||'')
  if(!m||+m[1]<1970)return null
  const d=new Date(+m[1],+m[2]-1,+m[3],+(m[4]||0),+(m[5]||0),+(m[6]||0))
  return d.getMonth()===+m[2]-1&&d.getDate()===+m[3]?d.getTime():null
 }
 // One job per video per channel; without channels, one job per video.
 function enqueueMessage(videos,channels,duplicates=0){
  const added=Math.max(0,videos*Math.max(1,channels)-duplicates)
  const skipped=duplicates?' Bỏ qua '+duplicates+' tác vụ trùng.':''
  if(!added)return 'Không có tác vụ mới.'+skipped
  return 'Đã xếp '+added+' tác vụ'+(channels?' ('+videos+' video × '+channels+' kênh)':'')+'.'+skipped+' Có thể đóng tab, giữ dịch vụ web chạy.'
 }
 const known=v=>v!==null&&v!==undefined&&!Number.isNaN(v)
 const numberText=v=>known(v)?v.toLocaleString('vi-VN'):NONE
 const percentText=v=>known(v)?(Math.round(v*1000)/10).toLocaleString('vi-VN')+'%':NONE
 function sizeText(v){
  if(!known(v))return NONE
  const i=Math.min(4,Math.floor(Math.log2(Math.max(v,1))/10))
  return Number((v/1024**i).toFixed(1)).toLocaleString('vi-VN')+' '+['B','KiB','MiB','GiB','TiB'][i]
 }
 function durationText(ms){
  if(!known(ms))return NONE
  if(ms<1000)return 'dưới 1 giây'
  const s=Math.round(ms/1000),h=Math.floor(s/3600),m=Math.floor(s%3600/60)
  return h?h+' giờ '+m+' phút':m?m+' phút '+s%60+' giây':s+' giây'
 }
 const dateText=ms=>known(ms)?new Date(ms).toLocaleString('vi-VN'):NONE
 function totalText({total,unknown}={},format=numberText){
  return format(total)+(unknown?' (chưa tính '+unknown+' lượt không rõ)':'')
 }
 // Keeps already loaded older pages when the newest page is fetched again.
 function mergeRuns(current,page){
  const have=new Set(current.map(x=>x.runId)),fresh=page.items.filter(x=>!have.has(x.runId))
  if(!current.length||!page.next||fresh.length===page.items.length)return {items:page.items,reset:true}
  return {items:[...fresh,...current],reset:false}
 }
 // Reorders children without moving the focused one, so it keeps focus and an open list stays open.
 function arrange(parent,nodes,keep){
  for(const child of [...parent.children])if(!nodes.includes(child))child.remove()
  const anchor=keep&&keep.parentNode===parent?nodes.indexOf(keep):-1
  const end=anchor<0?nodes.length:anchor
  for(let i=0;i<end;i++)if(parent.children[i]!==nodes[i])parent.insertBefore(nodes[i],parent.children[i]||null)
  if(anchor<0)return
  let ref=keep.nextSibling
  for(const node of nodes.slice(anchor+1)){
   if(node===ref)ref=ref.nextSibling
   else parent.insertBefore(node,ref)
  }
 }
 const helpers={NONE,platformName,typeName,clockText,parseTime,windowSpec,windowText,toLocalInput,fromLocalInput,enqueueMessage,numberText,percentText,sizeText,durationText,dateText,totalText,mergeRuns,arrange}
 if(typeof module==='object'&&module.exports)module.exports=helpers
 if(typeof document==='undefined')return

 const dialog=$('automationDialog')
 let data={channels:[],warnings:[],presets:[],watch:{warning:null,folders:[]}},projectNames={}
 window.Lang?.own(()=>[...data.channels.map(x=>x.name),...data.presets.map(x=>x.name),...Object.values(projectNames),...runs.flatMap(r=>[r.name,r.channel,r.preset])])
 let tab='Channels',timer=null,working=false,edits=0,editing=null,folderEditing=null
 let runs=[],cursor=null,summary=null,skippedRows=0
 const enqueueChecked=new Set(),folderChecked=new Set(),editChecked=new Set(),openFolders=new Set()

 const currentPid=()=>new URLSearchParams(Projects.route('x').split('?')[1]||'').get('pid')
 const message=e=>e instanceof TypeError?'Không kết nối được dịch vụ trên máy.':e.message
 function line(id,text){
  const node=$(id)
  if(node.textContent!==text)node.textContent=text
  node.hidden=!text
 }
 // Rebuilds a list only when its content changed, and puts focus back on the same control.
 function redraw(box,signature,build){
  if(box.dataset.signature===signature)return
  const active=document.activeElement,key=active&&box.contains(active)?active.dataset.key:''
  const keys=new Map()
  box.replaceChildren(...build((node,name)=>{node.dataset.key=name;keys.set(name,node);return node}))
  box.dataset.signature=signature
  if(key)keys.get(key)?.focus()
 }
 function button(text,click,cls='outline'){
  const node=el('button',text,cls)
  node.type='button';node.onclick=()=>click(node)
  return node
 }
 // One change at a time. aria-disabled keeps keyboard focus on the pressed button.
 async function act(control,work){
  if(working)return false
  working=true;edits++
  control?.setAttribute('aria-disabled','true')
  line('autoError','');line('autoStatus','')
  try{await work();return true}
  catch(e){line('autoError',message(e));return false}
  finally{working=false;edits++;control?.removeAttribute('aria-disabled')}
 }

 const presetOf=id=>data.presets.find(x=>x.id===id)
 function presetLabel(preset){
  const many=new Set(data.presets.map(x=>x.pid)).size>1
  return preset.name+(many&&projectNames[preset.pid]?' · '+projectNames[preset.pid]:'')
 }
 const presetName=id=>presetOf(id)?presetLabel(presetOf(id)):'Preset không còn tồn tại'
 function fillPresets(select,value,empty){
  const options=[new Option(empty,''),...data.presets.map(x=>new Option(presetLabel(x),x.id))]
  if(value&&!presetOf(value))options.push(new Option('Preset không còn tồn tại',value))
  select.replaceChildren(...options)
  select.value=value||''
 }
 const presetSelects=()=>[['channelPreset','Không dùng preset'],...TYPES.map(([type])=>['type_'+type,'Theo preset mặc định'])]
 const presetSignature=()=>JSON.stringify([data.presets,projectNames])
 let filled=''
 function refillPresets(){
  if(!editing||filled===presetSignature())return
  for(const [id,empty] of presetSelects())if(document.activeElement!==$(id))fillPresets($(id),$(id).value,empty)
  filled=presetSignature()
 }

 const channelLabel=c=>c.name+' · '+platformName(c.platform)
 function channelChecks(box,checked,prefix,changed){
  // While the list cannot be read it is empty, which does not mean that the channels are gone.
  if(!data.locked)for(const id of [...checked])if(!data.channels.some(c=>c.id===id))checked.delete(id)
  redraw(box,JSON.stringify(data.channels.map(c=>[c.id,c.name,c.platform])),keep=>data.channels.map(c=>{
   const label=el('label','','check'),input=el('input','')
   input.type='checkbox';input.checked=checked.has(c.id)
   input.onchange=()=>{if(input.checked)checked.add(c.id);else checked.delete(c.id);changed?.()}
   label.append(keep(input,prefix+c.id),el('span',channelLabel(c)))
   return label
  }))
 }
 function manualState(){$('enqueueManual').disabled=!enqueueChecked.size}

 function channelRow(c,keep){
  const row=el('div','','au-item'),info=el('div','','au-info'),limit=PLATFORMS[c.platform]?.[1]
  const types=TYPES.filter(([type])=>c.presets[type]).map(([type,label])=>label+': '+presetName(c.presets[type]))
  const overrides=Object.keys(c.overrides||{}).length
  info.append(el('strong',c.name),
   el('small',platformName(c.platform)+' · Tối đa '+(c.maxSeconds??limit)+' giây'+(c.maxSeconds?'':' (mặc định)')),
   el('small','Preset mặc định: '+(c.defaultPreset?presetName(c.defaultPreset):'không dùng')))
  if(types.length)info.append(el('small',types.join(' · ')))
  if(overrides)info.append(el('small','Có '+overrides+' tùy chọn ghi đè, giữ nguyên khi sửa.'))
  const edit=keep(button('Sửa',()=>editChannel(c.id)),'edit '+c.id),remove=keep(button('Xóa',node=>removeChannel(c.id,node)),'remove '+c.id)
  edit.setAttribute('aria-label','Sửa kênh '+c.name);remove.setAttribute('aria-label','Xóa kênh '+c.name)
  row.append(info,edit,remove)
  return row
 }
 function editChannel(id){
  const c=data.channels.find(x=>x.id===id)
  editing={id:c?.id||null}
  $('channelFormTitle').textContent=c?'Sửa kênh':'Kênh mới'
  $('channelName').value=c?.name||''
  $('channelPlatform').value=c?.platform||'tiktok'
  $('channelMax').value=c?.maxSeconds??''
  $('channelMax').placeholder=String(PLATFORMS[$('channelPlatform').value][1])
  for(const [select,empty] of presetSelects())fillPresets($(select),select==='channelPreset'?c?.defaultPreset:c?.presets[select.slice(5)],empty)
  filled=presetSignature()
  line('autoError','');line('autoStatus','')
  $('channelForm').hidden=false
  $('channelName').focus()
 }
 function closeForm(){
  editing=null;$('channelForm').hidden=true
  $('newChannel').focus()
 }
 async function removeChannel(id,control){
  const c=data.channels.find(x=>x.id===id)
  if(!c||working)return
  const used=data.watch.folders.filter(f=>f.channels?.includes(id)).map(f=>f.path)
  let question='Xóa kênh “'+c.name+'”? Tác vụ đang chờ của kênh này có thể báo lỗi.'
  if(used.length)question+='\n\nCảnh báo: thư mục đang theo dõi vẫn dùng kênh này:\n'+used.join('\n')+'\nThư mục tiếp tục nhập cho các kênh còn lại, nếu không còn kênh nào thì video mới sẽ báo lỗi. Bấm “Sửa” ở thư mục để chọn lại kênh.'
  if(!confirm(question))return
  if(await act(control,async()=>apply(await api('channels',{action:'remove',id})))){
   if(editing?.id===id)closeForm()
   else $('newChannel').focus()
   line('autoStatus','Đã xóa kênh '+c.name+'.')
  }
 }
 const channelValues=()=>JSON.stringify(['channelName','channelPlatform','channelMax',...presetSelects().map(([id])=>id)].map(id=>$(id).value))
 async function saveChannel(event){
  event.preventDefault()
  if(!editing||working)return
  const presets={},form=editing,before=channelValues()
  for(const [type] of TYPES)if($('type_'+type).value)presets[type]=$('type_'+type).value
  const max=$('channelMax').value
  // overrides is left out on purpose so the server keeps what the channel already has.
  const spec={action:editing.id?'update':'create',...(editing.id&&{id:editing.id}),name:$('channelName').value,platform:$('channelPlatform').value,
   defaultPreset:$('channelPreset').value||null,presets,maxSeconds:max===''?null:Number(max)}
  if(await act($('saveChannel'),async()=>apply(await api('channels',spec)))){
   // Keep a form that was opened or changed while this one was being saved.
   const open=editing&&(editing!==form||channelValues()!==before)
   // The first save of a new channel created it; saving the open form again must update that one.
   if(open&&editing===form&&!form.id)form.id=data.channels.find(c=>c.name.toLowerCase()===spec.name.normalize('NFC').trim().toLowerCase())?.id||null
   if(!open)closeForm()
   line('autoStatus',open?'Đã lưu kênh. Thay đổi bạn vừa nhập thêm chưa được lưu.':'Đã lưu kênh.')
  }
 }

 function folderCard(f,keep){
  const card=el('div','','au-item au-folder'),info=el('div','','au-info'),pid=currentPid()
  const channels=(f.channels||[]).map(id=>data.channels.find(c=>c.id===id)).map(c=>c?channelLabel(c):data.locked?'Không rõ':'Kênh đã xóa')
  info.append(el('strong',f.path),
   el('small',(f.enabled?'Đang theo dõi':'Đã tắt')+' · '+(f.pid===pid?'Dự án này':'Dự án: '+(projectNames[f.pid]||'khác'))+' · Preset: '+(f.preset||'Tùy chỉnh')),
   el('small',channels.length?'Kênh: '+channels.join(', '):'Không theo kênh'))
  const toggle=keep(button(f.enabled?'Tắt theo dõi':'Bật theo dõi',node=>folderAction(f.enabled?'disable':'enable',f.id,node)),'toggle '+f.id)
  const edit=keep(button('Sửa',()=>editFolder(f.id)),'change '+f.id)
  const remove=keep(button('Xóa',node=>{
   if(confirm('Ngừng theo dõi và xóa “'+f.path+'” khỏi danh sách? Việc nhập đang dở sẽ dừng. Nếu thêm lại, video trong thư mục được xét lại từ đầu, chỉ bỏ qua video có tác vụ cùng thiết lập đang chờ, đang chạy hoặc đã hoàn tất còn trong hàng đợi. Tệp gốc không bị xóa.'))folderAction('remove',f.id,node)
  }),'remove '+f.id)
  edit.setAttribute('aria-label','Sửa thư mục '+f.path)
  toggle.setAttribute('aria-label',toggle.textContent+' '+f.path);remove.setAttribute('aria-label','Xóa thư mục '+f.path)
  card.append(info)
  if(f.error)card.append(el('p',f.error,'au-warn'))
  card.append(edit,toggle,remove)
  const failed=f.files.filter(x=>x.state==='error').length
  const details=el('details','','au-files'),head=el('summary','Tệp gần đây: '+f.files.length+' / '+f.total+(failed?' · '+failed+' lỗi':''))
  details.open=openFolders.has(f.id)
  details.ontoggle=()=>{if(details.open)openFolders.add(f.id);else openFolders.delete(f.id)}
  details.append(keep(head,'files '+f.id))
  if(!f.files.length)details.append(el('small','Chưa thấy video nào.'))
  for(const x of f.files){
   const row=el('div','','au-file'),text=el('div','','au-info')
   text.append(el('span',x.name),el('small',(FILE_STATES[x.state]||x.state)+' · '+sizeText(x.size)+' · '+dateText(x.at)))
   if(x.error)text.append(el('small',x.error,'au-error'))
   row.append(text)
   if(x.state==='error'){
    if(f.enabled){
     const retry=keep(button('Thử lại',node=>folderAction('retry',x.id,node)),'retry '+x.id)
     retry.setAttribute('aria-label','Thử lại '+x.name)
     row.append(retry)
    }else text.append(el('small','Bật theo dõi để thử lại.'))
   }
   details.append(row)
  }
  card.append(details)
  return card
 }
 function folderAction(action,id,control){
  return act(control,async()=>apply(await api('watch',{action,id})))
 }
 // The settings a folder keeps for the files it imports later.
 async function snapshot(){
  settings()
  if(state.opt.roll&&!state.opt.rolls.length)throw Error('Hãy thêm video B-roll hoặc tắt chèn B-roll.')
  if(!await save())throw Error('Chưa lưu được dự án nên chưa lưu thư mục.')
  return {...state.opt,preset:backend.presets.find(x=>x.id===$('preset').value)?.name||''}
 }
 function editFolder(id){
  const f=data.watch.folders.find(x=>x.id===id)
  if(!f)return
  folderEditing=id
  editChecked.clear()
  for(const channel of f.channels||[])editChecked.add(channel)
  delete $('folderEditChannels').dataset.signature
  channelChecks($('folderEditChannels'),editChecked,'change channel ')
  $('folderEditTitle').textContent='Sửa thư mục '+f.path
  line('folderEditProject',f.pid===currentPid()?'':'Video vẫn vào dự án “'+(projectNames[f.pid]||'khác')+'”, nhưng thiết lập được lấy từ dự án đang mở.')
  line('autoError','');line('autoStatus','')
  $('folderEdit').hidden=false
  $('folderEdit').scrollIntoView({block:'nearest'})
  ;($('folderEditChannels').children[0]?.children[0]||$('saveFolder')).focus()
 }
 function closeFolderEdit(){
  folderEditing=null;$('folderEdit').hidden=true
 }
 async function saveFolder(event){
  event.preventDefault()
  const id=folderEditing,channels=[...editChecked]
  if(!id||working)return
  if(await act($('saveFolder'),async()=>{
   const opt=await snapshot()
   apply(await api('watch',{action:'update',id,opt,channels}))
  })){
   // Another folder may have been opened for editing while this one was saved.
   const changed=folderEditing===id&&JSON.stringify([...editChecked].sort())!==JSON.stringify([...channels].sort())
   if(changed)return line('autoStatus','Đã lưu thư mục với lựa chọn trước đó. Bạn vừa đổi kênh, hãy bấm Lưu thư mục lần nữa.')
   if(folderEditing===id){closeFolderEdit();$('folderPath').focus()}
   line('autoStatus','Đã lưu thư mục. Thiết lập mới áp dụng cho video nhập từ bây giờ.')
  }
 }
 async function addFolder(event){
  event.preventDefault()
  // Windows "Copy as path" wraps the path in quotes.
  const typed=$('folderPath').value,path=typed.trim().replace(/^"(.*)"$/,'$1')
  if(!path)return line('autoError','Hãy nhập đường dẫn thư mục.')
  const channels=[...folderChecked]
  await act($('addFolder'),async()=>{
   const opt=await snapshot()
   apply(await api('watch',{action:'add',path,opt,channels}))
   if($('folderPath').value===typed)$('folderPath').value=''
   line('autoStatus','Đã thêm thư mục.')
  })
 }

 function apply(next){
  data=next
  channelChecks($('enqueueChannelList'),enqueueChecked,'enqueue ',manualState)
  $('enqueueChannels').hidden=!data.channels.length
  manualState()
  channelChecks($('folderChannels'),folderChecked,'folder ')
  $('folderNoChannels').hidden=!!data.channels.length
  if(folderEditing){
   if(data.watch.folders.some(f=>f.id===folderEditing))channelChecks($('folderEditChannels'),editChecked,'change channel ')
   else closeFolderEdit()
  }
  line('watchWarning',data.watch.warning||'')
  redraw($('autoWarnings'),JSON.stringify(data.warnings),()=>data.warnings.map(x=>el('p',x)))
  redraw($('channelList'),JSON.stringify([data.channels,presetSignature()]),keep=>data.channels.length?data.channels.map(c=>channelRow(c,keep)):[el('p','Chưa có kênh nào.')])
  redraw($('folderList'),JSON.stringify([data.watch.folders,data.channels,data.locked,projectNames,currentPid()]),keep=>data.watch.folders.length?data.watch.folders.map(f=>folderCard(f,keep)):[el('p','Chưa theo dõi thư mục nào.')])
  refillPresets()
 }
 async function refresh(){
  const mine=edits,next=await api('automation')
  if(mine===edits)apply(next)
 }

 // api() would add a second "?" to a route that already has a query, so history builds its own URL.
 async function getHistory(before){
  const base=Projects.route('history'),query=new URLSearchParams()
  if($('scopeAll').checked)query.set('all','1')
  if(before)query.set('before',before)
  const text=String(query)
  const r=await fetch(text?base+(base.includes('?')?'&':'?')+text:base)
  if(!r.ok)throw Error(await r.text())
  return r.json()
 }
 function table(caption,heads,rows){
  const wrap=el('div','','au-scroll'),node=el('table',''),head=el('tr','')
  wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',caption)
  node.append(el('caption',caption))
  for(const text of heads){const th=el('th',text);th.scope='col';head.append(th)}
  node.append(head)
  for(const cells of rows){
   const tr=el('tr','')
   for(const cell of cells){
    const td=el('td','')
    if(typeof cell==='object')td.append(...cell)
    else td.textContent=cell
    tr.append(td)
   }
   node.append(tr)
  }
  wrap.append(node)
  return wrap
 }
 function groupTable(caption,label,groups,key,empty){
  if(!groups.length)return el('p',caption+': '+NONE)
  return table(caption,[label,'Lượt','Hoàn tất','Lỗi','Tỷ lệ lỗi','Clip','Dung lượng','TB chạy mới','TB dùng cache','TB không rõ'],
   groups.map(g=>[g[key]??empty,numberText(g.total),numberText(g.states.done),numberText(g.states.error),percentText(g.errorRate),
    totalText(g.clips),totalText(g.bytes,sizeText),durationText(g.runMs.uncached.average),durationText(g.runMs.cached.average),durationText(g.runMs.unknown.average)]))
 }
 function renderStats(){
  if(!summary)return
  redraw($('statsSummary'),JSON.stringify([summary,skippedRows]),()=>{
   const cards=el('dl','','au-cards')
   for(const [label,value] of [['Tổng lượt chạy',numberText(summary.total)],...Object.entries(RUN_STATES).map(([k,v])=>[v,numberText(summary.states[k])]),
    ['Tỷ lệ lỗi (không tính lượt hủy)',percentText(summary.errorRate)],['Clip đã xuất',totalText(summary.clips)],['Dung lượng đã xuất',totalText(summary.bytes,sizeText)]]){
    const card=el('div','')
    card.append(el('dt',label),el('dd',value))
    cards.append(card)
   }
   const timings=table('Thời gian xử lý các lượt hoàn tất',['Loại','Số lượt đo được','Trung bình','Trung vị','Không đo được'],
    [['uncached','Chạy mới'],['cached','Dùng lại kết quả đã lưu (cache)'],['unknown','Không rõ']].map(([key,label])=>{
     const t=summary.runMs[key]
     return [label,numberText(t.count),durationText(t.average),durationText(t.median),numberText(t.unknown)]
    }))
   const skipped=skippedRows?[el('p',skippedRows+' dòng lịch sử không đọc được đã bị bỏ qua.')]:[]
   return [cards,timings,...skipped]
  })
  redraw($('statsGroups'),JSON.stringify([summary.byPreset,summary.byChannel]),()=>[
   groupTable('Theo preset','Preset',summary.byPreset,'preset','Không rõ'),
   groupTable('Theo kênh','Kênh',summary.byChannel,'channel','Không theo kênh')])
  redraw($('runList'),JSON.stringify(runs),()=>runs.length?[table('Lượt chạy gần đây',['Kết thúc','Video','Trạng thái','Preset','Kênh','Clip','Dung lượng','Thời gian xử lý'],
   runs.map(r=>[dateText(r.ended??r.started??r.created),[el('span',r.name||NONE),...(r.error?[el('small',r.error,'au-error')]:[])],RUN_STATES[r.state]||r.state,
    r.preset??NONE,r.channel?r.channel+(r.platform?' · '+platformName(r.platform):''):'Không theo kênh',numberText(r.clips),sizeText(r.bytes),
    durationText(r.runMs)+' · '+(r.cached===true?'cache':r.cached===false?'chạy mới':'không rõ')]))]:[el('p',NONE)])
  $('moreRuns').hidden=!cursor
 }
 async function loadStats(){
  const mine=edits,all=$('scopeAll').checked,result=await getHistory()
  if(mine!==edits||all!==$('scopeAll').checked)return
  const merged=mergeRuns(runs,result.list)
  runs=merged.items
  if(merged.reset)cursor=result.list.next
  summary=result.summary;skippedRows=result.list.skipped||0
  renderStats()
 }
 function resetStats(){
  runs=[];cursor=summary=null;skippedRows=0
  for(const id of ['statsSummary','statsGroups','runList']){
   $(id).replaceChildren();delete $(id).dataset.signature
  }
  $('moreRuns').hidden=true
 }
 async function moreRuns(){
  if(!cursor)return
  await act($('moreRuns'),async()=>{
   const all=$('scopeAll').checked,result=await getHistory(cursor)
   if(all!==$('scopeAll').checked)return
   const have=new Set(runs.map(x=>x.runId))
   runs=[...runs,...result.list.items.filter(x=>!have.has(x.runId))]
   cursor=result.list.next
   renderStats()
  })
 }
 async function clearHistory(event){
  event.preventDefault()
  const day=$('clearBefore').value,before=fromLocalInput(day)
  if(before===null)return line('autoError','Hãy chọn ngày hợp lệ.')
  if(working||!confirm('Xóa lịch sử trước 00:00 ngày '+new Date(before).toLocaleDateString('vi-VN')+' của mọi dự án? Video đã xuất không bị xóa.'))return
  if(await act($('clearOld'),async()=>{
   const result=await api('history',{before})
   resetStats()
   line('autoStatus','Đã xóa '+result.removed+' dòng lịch sử. Video đã xuất không bị xóa.')
  }))await poll()
 }

 async function poll(){
  clearTimeout(timer)
  if(!dialog.open)return
  try{
   await refresh()
   if(tab==='Stats')await loadStats()
   line('autoOffline','')
  }catch(e){line('autoOffline',message(e))}
  clearTimeout(timer)
  if(dialog.open)timer=setTimeout(poll,5000)
 }
 const TABS=['Channels','Folders','Stats']
 function selectTab(name){
  tab=name
  for(const x of TABS){
   const on=x===name
   $('tab'+x).setAttribute('aria-selected',String(on))
   $('tab'+x).tabIndex=on?0:-1
   $('pane'+x).hidden=!on
  }
  line('autoError','');line('autoStatus','')
  return poll()
 }
 for(const [i,name] of TABS.entries()){
  $('tab'+name).onclick=()=>selectTab(name)
  $('tab'+name).onkeydown=e=>{
   const to={ArrowRight:(i+1)%TABS.length,ArrowLeft:(i+TABS.length-1)%TABS.length,Home:0,End:TABS.length-1}[e.key]
   if(to===undefined)return
   e.preventDefault();$('tab'+TABS[to]).focus();selectTab(TABS[to])
  }
 }
 async function open(){
  if(dialog.open)return
  dialog.showModal()
  line('autoError','');line('autoStatus','')
  try{
   const db=await api('projects')
   projectNames=Object.fromEntries(db.projects.map(x=>[x.id,x.name]))
  }catch(e){line('autoError',message(e))}
  await poll()
 }
 on('openAutomation',open)
 on('automationClose',()=>dialog.close())
 dialog.onclose=()=>clearTimeout(timer)
 on('newChannel',()=>editChannel(null))
 on('cancelChannel',closeForm)
 $('channelForm').onsubmit=saveChannel
 $('channelPlatform').onchange=()=>$('channelMax').placeholder=String(PLATFORMS[$('channelPlatform').value][1])
 $('folderForm').onsubmit=addFolder
 $('folderEdit').onsubmit=saveFolder
 on('cancelFolder',()=>{closeFolderEdit();$('folderPath').focus()})
 for(const id of ['scopeProject','scopeAll'])$(id).onchange=()=>{edits++;resetStats();return poll()}
 on('moreRuns',moreRuns)
 $('clearHistoryForm').onsubmit=clearHistory

 window.Automation={...helpers,
  refresh:()=>refresh().then(()=>{if(data.watch.warning)notice('Theo dõi thư mục: '+data.watch.warning)})
   .catch(e=>notice('Không tải được danh sách kênh: '+message(e))),
  chosen:()=>data.channels.filter(c=>enqueueChecked.has(c.id)).map(c=>c.id)
 }
})()

'use strict'
;(()=>{
 const modal=el('dialog','')
 modal.id='dubDialog'
 modal.innerHTML=`
 <div class="du-bar du-top"><button id="duClose">← Trở về</button><strong>AI Studio</strong>
 <select id="duSource" aria-label="Video nguồn"></select><button id="duImport">＋ Nhập video</button>
 <input id="duFile" type="file" accept=".mp4,.webm,.mov,.mkv" hidden>
 <span class="spacer"></span><small id="duSaved">Cục bộ</small></div>
 <div id="duBody">
 <div class="du-pane">
 <div id="duMonitor"><video id="duVideo" controls playsinline></video><div id="duCaption"></div></div>
 <div class="du-bar"><button id="duSeparate">Tách giọng và nhạc</button><small id="duStemState"></small></div>
 <div id="duStems"></div>
 <div id="duListen" hidden><h3>Nghe thử</h3><audio controls id="duAudio"></audio><a id="duWav">Tải WAV</a></div>
 <h3>Thiết lập xuất</h3>
 <label><input type="checkbox" id="duDub"> Lồng tiếng Việt theo từng câu</label>
 <label>Nền âm thanh<select id="duMix"><option value="original">Tiếng gốc</option><option value="bed">Nhạc đã tách</option><option value="silent">Tắt nền</option></select></label>
 <label>Âm lượng nền<input type="range" id="duLevel" min="0" max="100"><output id="duVolume"></output></label>
 <label>Phụ đề<select id="duSubs"><option value="both">Song ngữ</option><option value="vi">Tiếng Việt</option><option value="source">Nguyên bản</option><option value="none">Tắt</option></select></label>
 <button class="primary du-wide" id="duExport">Xuất MP4</button><button id="duLast" class="du-wide" hidden>Xem bản xuất gần nhất</button>
 <p>Xuất toàn video nguồn. Khi bật lồng tiếng, câu mới hoặc vừa sửa sẽ được đọc lại theo mốc đã đặt.</p>
 </div>
 <div class="du-pane">
 <div class="du-bar du-tabs"><button id="duTabLines">Dịch và phụ đề</button><button id="duTabVoice">Giọng đọc</button><button id="duTabScript">Tóm tắt</button></div>
 <div class="du-bar" id="duVoices"><label>Giọng<select id="duSpeaker"></select></label><button id="duSample">▶ Nghe thử giọng</button><button id="duClone">＋ Nhân bản giọng</button><button id="duRename" hidden>Đổi tên</button><button id="duForget" hidden>Xóa giọng</button></div>
 <div id="duLines">
 <div class="du-bar">
 <select id="duLang" aria-label="Ngôn ngữ gốc"><option value="en">Tiếng Anh</option><option value="zh">Tiếng Trung</option><option value="ja">Tiếng Nhật</option><option value="ko">Tiếng Hàn</option><option value="vi">Tiếng Việt</option></select>
 <button id="duRecognize">Nhận dạng</button><button id="duTranslate" class="primary">Dịch sang tiếng Việt</button><button id="duGenerate">Đọc toàn bộ</button></div>
 <p>Sửa lời gốc bên trái và lời Việt bên phải. Mốc vào, ra tính bằng giây. Kiểm tra tên riêng, số liệu và nghĩa câu trước khi đọc.</p>
 <div class="du-bar"><button id="duAdd">＋ Thêm câu</button><button id="duImportSrt">Nhập SRT</button><input id="duSrt" hidden type="file" accept=".srt"><label><input id="duDual" type="checkbox"> SRT hai thứ tiếng</label><button id="duDownload">Tải SRT</button></div>
 <div id="duRows"></div></div>
 <div id="duVoice" hidden><h3>Giọng đọc tiếng Việt</h3><p>Nhập văn bản để tạo tệp WAV. Có thể dùng giọng đọc này trong kho tư liệu của trình dựng.</p>
 <textarea id="duText" rows="8" placeholder="Nhập nội dung cần đọc…" aria-label="Nội dung tiếng Việt"></textarea>
 <div class="du-bar"><button class="primary" id="duRead">Tạo giọng đọc</button><button id="duReplay">Nghe lại</button></div></div>
 <div id="duScript" hidden><h3>Kịch bản tóm tắt</h3><p>Chọn các câu tiêu biểu theo ngữ nghĩa, ưu tiên bản dịch nếu có. Nhấn mốc thời gian để đối chiếu video nguồn.</p>
 <div class="du-bar"><button id="duSummary" class="primary">Tóm tắt lời thoại</button><button id="duToVoice">Chuyển sang giọng đọc</button><button id="duSaveScript">Tải TXT</button></div><div id="duChapters"></div></div>
 </div></div>
 <div class="du-bar du-foot"><span id="duMessage" role="status"></span><button id="duStop" hidden>Hủy tác vụ</button><button id="duFolder">Mở Renders ↗</button></div>`
 const output=el('dialog','')
 output.id='duExportDialog'
 output.innerHTML='<button>Đóng</button><a>Tải MP4</a><video controls playsinline></video>'
 const maker=el('dialog','')
 maker.id='duMaker'
 maker.setAttribute('aria-labelledby','duMakerTitle')
 maker.innerHTML=`<h3 id="duMakerTitle">Nhân bản giọng</h3>
 <p>Chọn chỗ có 3 đến 8 giây chỉ một người nói rõ, không có nhạc. Giọng mẫu và giọng mới chỉ nằm trên máy này.</p>
 <label>Giọng mẫu<select id="duFrom"></select></label>
 <div class="du-bar"><button id="duFromFile">＋ Chọn tệp</button><button id="duFromMic">● Thu âm</button><input id="duFromInput" type="file" accept=".wav,.mp3,.m4a,.ogg,.mp4,.webm,.mov,.mkv" hidden></div>
 <audio controls id="duFromAudio" aria-label="Nghe giọng mẫu"></audio>
 <label>Bắt đầu từ giây<input type="number" id="duFromStart" min="0" step="0.1" value="0"><button id="duFromHere">Lấy chỗ đang nghe</button></label>
 <label>Tên giọng<input id="duNewName" maxlength="60"></label>
 <label><input type="checkbox" id="duConsent"> Đây là giọng của tôi, hoặc người có giọng này đã đồng ý cho tôi dùng</label>
 <p id="duMakerState" role="status"></p>
 <div class="du-bar"><button class="primary" id="duMake">Tạo giọng</button><button id="duMakerClose">Đóng</button></div>`
 modal.append(maker)
 document.body.append(modal,output)
 const video=$('duVideo'),audio=$('duAudio'),source=$('duSource'),player=output.querySelector('video')
 const db=()=>project.dubbing??={sources:[],text:''}
 let currentDoc,until=Infinity,running=false
 const message=t=>$('duMessage').textContent=t
 const name=()=>asset(currentDoc.id)?.name?.replace(/\.[^.]+$/,'')||'LumaCut'
 const valid=()=>Subtitles.validate(currentDoc.rows,asset(currentDoc.id)?.len)
 const filename=s=>s.replace(/[\\/:*?"<>|]/g,'-')
 async function persist(){
  $('duSaved').textContent='Đang lưu…'
  const ok=await save()
  $('duSaved').textContent=ok?'Đã lưu':'Chưa lưu'
  if(!ok)message('Không lưu được dự án. Kiểm tra kết nối hoặc thay đổi ở tab khác.')
  return ok
 }
 function tab(which){
  for(const key of ['Lines','Voice','Script']){
   $('duTab'+key).setAttribute('aria-pressed',String(which===key))
   $('du'+key).hidden=key!==which
  }
  $('duVoices').hidden=which==='Script'
 }
 for(const k of ['Lines','Voice','Script'])on('duTab'+k,()=>tab(k))
 function controls(){
  const m=asset(currentDoc.id),d=currentDoc
  for(const key of ['Separate','Export','Recognize','Add','ImportSrt'])$('du'+key).disabled=!m
  $('duMix').querySelector('[value=bed]').disabled=!d.stems
  $('duMix').disabled=!d.dub
  $('duLevel').disabled=!d.dub||d.mix==='silent'
  $('duVolume').textContent=d.level+'%'
  $('duReplay').disabled=!db().voice
  $('duSample').disabled=!$('duSpeaker').value
  $('duLast').hidden=!d.last
  $('duTranslate').disabled=d.lang==='vi'||!d.rows.length
  $('duGenerate').disabled=$('duDownload').disabled=$('duSummary').disabled=!d.rows.length
  $('duToVoice').disabled=$('duSaveScript').disabled=!d.script?.length
 }
 function loadDoc(){
  video.pause();audio.pause();until=Infinity
  $('duListen').hidden=true
  const id=source.value
  currentDoc=db().sources.find(x=>x.id===id)
  if(!currentDoc){
   currentDoc={id,lang:'en',rows:[],script:[],level:12,dub:false,mix:'original',subs:'both'}
   if(id)db().sources.push(currentDoc)
  }
  const d=currentDoc
  if(id)video.src='file/'+id
  else{video.removeAttribute('src');video.load()}
  $('duMonitor').hidden=!id
  $('duLang').value=d.lang
  $('duDub').checked=d.dub
  for(const k of ['Mix','Level','Subs'])$('du'+k).value=d[k.toLowerCase()]
  $('duText').value=db().text
  $('duStemState').textContent=d.stems?'Đã tách • WAV':''
  $('duStems').replaceChildren()
  if(d.stems)for(const [key,label] of [['voice','Giọng sạch'],['bed','Nhạc nền']]){
   const b=el('button',label)
   b.onclick=()=>listen(d.stems[key]);$('duStems').append(b)
  }
  renderRows();renderScript();controls();caption()
  message(id?'Nhận dạng lời thoại hoặc nhập SRT để bắt đầu.':'Nhập video để dịch, hoặc tạo giọng đọc từ văn bản.')
 }
 function populate(id){
  source.replaceChildren(...project.assets.filter(m=>m.video&&!m.image).map(m=>new Option(m.name,m.id)))
  if(!source.options.length)source.add(new Option('Chưa có video',''))
  if(id&&asset(id))source.value=id
  loadDoc()
 }
 // The voices that read, by region. The choice belongs to the project.
 async function speakers(){
  const list=$('duSpeaker')
  // Asked for each time, since another tab may have made or deleted a voice.
  try{
   const voices=await api('voices'),styles={tin_tuc:'tin tức',tu_nhien:'tự nhiên',doc_truyen:'kể chuyện'}
   // All at once: the window may have been opened a second time while the list was on its way.
   list.replaceChildren(...['Của bạn','Bắc','Trung','Nam'].map((region,i)=>{
    const group=el('optgroup','');group.label=i?'Miền '+region:region
    group.append(...voices.filter(x=>i?x.region===region:x.own).map(x=>{
     const row=new Option(i?x.name+' · '+(x.gender==='male'?'nam':'nữ')+', '+(styles[x.style]||'tự nhiên'):x.name,x.id)
     // A name the person chose is not translated.
     if(x.own)row.translate=false
     return row
    }))
    return group
   }).filter(group=>group.children.length))
  }catch(e){message(Track.friendly(e))}
  list.value=db().speaker||''
  // The voices of the person come first in the list, but the usual voice stays the first of the others.
  if(list.selectedIndex<0)list.value=list.querySelector('option:not([translate=no])')?.value
  picked()
 }
 function picked(){
  const row=$('duSpeaker').selectedOptions[0]
  $('duSample').disabled=!row
  $('duRename').hidden=$('duForget').hidden=!row||row.translate
 }
 $('duSpeaker').onchange=()=>{db().speaker=$('duSpeaker').value;picked();persist()}
 // Reads the list again, with this voice chosen or the usual one.
 async function relist(id){
  db().speaker=id
  await speakers();await persist()
 }
 async function changeVoice(action,name){
  const id=$('duSpeaker').value
  setBusy(true,false)
  try{
   await api('voices',{action,id,name})
   await relist(action==='rename'?id:undefined)
   message(action==='rename'?'Đã đổi tên giọng.':'Đã xóa giọng. Câu đã đọc vẫn giữ nguyên.')
  }catch(e){await speakers();message(Track.friendly(e))}finally{setBusy(false)}
 }
 on('duRename',()=>{
  const old=$('duSpeaker').selectedOptions[0].text,name=prompt('Tên giọng',old)?.trim().slice(0,60)
  if(name&&name!==old)changeVoice('rename',name)
 })
 on('duForget',()=>{if(confirm('Xóa hẳn giọng này khỏi máy? Các dự án khác đang chọn giọng này sẽ chuyển về giọng mặc định.'))changeVoice('remove')})

 const sample=$('duFromAudio'),say=t=>$('duMakerState').textContent=t
 function samples(id=$('duFrom').value){
  const list=$('duFrom')
  list.replaceChildren(...project.assets.filter(m=>m.a&&!m.image).map(m=>new Option(m.name,m.id)))
  if(!list.options.length)list.add(new Option('Chưa có tệp nào có tiếng',''))
  if(id&&asset(id))list.value=id
  if(list.selectedIndex<0)list.selectedIndex=0
  list.onchange()
 }
 $('duFrom').onchange=()=>{
  const id=$('duFrom').value
  $('duMake').disabled=$('duFromHere').disabled=!id
  if(id===sample.dataset.id)return
  sample.dataset.id=id;$('duFromStart').value=0
  // It was said about the other sample.
  $('duConsent').checked=false
  if(id)sample.src='file/'+id
  else sample.removeAttribute('src')
 }
 // The sample joins the files of the project, where it can be found and used again.
 async function bring(f){
  const ext=f.name.split('.').pop().toLowerCase()
  if(!['wav','mp3','m4a','ogg','mp4','webm','mov','mkv'].includes(ext))throw Error('Tệp mẫu không hỗ trợ.')
  const m={...await api('import/'+ext,f),name:f.name,enabled:false}
  project.assets.push(m)
  if(m.video){sources();populate(source.value)}
  await persist()
  if(!m.a)throw Error('Tệp nguồn không có âm thanh.')
  return m
 }
 on('duClone',()=>{
  video.pause();audio.pause();say('')
  $('duFromMic').hidden=!window.VoiceRecorder
  samples();maker.showModal()
 })
 on('duMakerClose',()=>maker.close())
 maker.onclose=()=>sample.pause()
 maker.oncancel=e=>{if(running)e.preventDefault()}
 on('duFromHere',()=>$('duFromStart').value=sample.currentTime.toFixed(1))
 on('duFromFile',()=>$('duFromInput').click())
 $('duFromInput').onchange=async e=>{
  const f=e.target.files[0];e.target.value=''
  if(!f)return
  setBusy(true,false);say('Đang nhập '+f.name)
  try{samples((await bring(f)).id);say('')}
  catch(err){say(Track.friendly(err))}finally{setBusy(false)}
 }
 on('duFromMic',()=>{sample.pause();window.VoiceRecorder.open({upload:bring,done:m=>samples(m.id)})})
 on('duMake',()=>{
  const name=$('duNewName').value.trim()
  if(!name){say('Hãy đặt tên cho giọng mới.');return $('duNewName').focus()}
  if(!$('duConsent').checked){say('Hãy xác nhận bạn được phép dùng giọng này.');return $('duConsent').focus()}
  // What was filled in stays for another try; the row at the bottom shows how the work goes.
  maker.close()
  work('clone',{id:$('duFrom').value,name,start:+$('duFromStart').value||0,consent:true},async made=>{
   $('duNewName').value='';$('duConsent').checked=false
   await relist(made.id)
  })
 })
 on('duSample',()=>{
  video.pause();$('duListen').hidden=true
  audio.src='voices/'+$('duSpeaker').value
  play()
 })
 const entry=el('button','AI Studio')
 entry.id='openStudio';$('aiJump').after(entry)
 entry.onclick=()=>{
  if(busy)return
  v.pause();populate(db().lastSource||active()?.id);speakers()
  tab(source.value?'Lines':'Voice');modal.showModal()
 }
 source.onchange=()=>{db().lastSource=source.value;loadDoc();tab('Lines');persist()}
 on('duImport',()=>$('duFile').click())
 $('duFile').onchange=async e=>{
  const f=e.target.files[0];e.target.value=''
  if(!f)return
  setBusy(true,false);message('Đang nhập '+f.name)
  try{
   const ext=f.name.split('.').pop().toLowerCase()
   if(!['mov','webm','mp4','mkv'].includes(ext))throw Error('Tệp video không hỗ trợ.')
   const m=await api('import/'+ext,f)
   if(!m.video)throw Error('Không tìm thấy hình.')
   project.assets.push({...m,name:f.name});db().lastSource=m.id
   populate(m.id);tab('Lines');sources();await persist()
  }catch(err){message(Track.friendly(err))}finally{setBusy(false)}
 }
 function setBusy(value,cancel=true){
  running=busy=value
  $('duBody').inert=modal.querySelector('.du-top').inert=maker.inert=value
  $('duStop').hidden=!value||!cancel
  if(value){video.pause();audio.pause()}
 }
 on('duClose',()=>modal.close())
 modal.oncancel=e=>{if(running)e.preventDefault()}
 modal.onclose=()=>{video.pause();audio.pause();video.removeAttribute('src');video.load()}
 on('duFolder',()=>api('folder',{}))
 on('duStop',()=>api('cancel',{}).catch(e=>message(Track.friendly(e))))
 function download(text,ext){
  const a=el('a','')
  a.href=URL.createObjectURL(new Blob(['\uFEFF'+text],{type:'text/plain;charset=utf-8'}))
  a.download=filename(name())+'.'+ext;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
 }
 // Another press that starts something else ends this start, which is no error.
 const play=()=>audio.play().catch(e=>{if(e.name!=='AbortError')message(Track.friendly(e))})
 function listen(track){
  if(!track)return
  video.pause();$('duListen').hidden=false
  audio.src='file/'+track.id
  $('duWav').href=audio.src;$('duWav').download=filename(track.name)
  play()
 }
 function jump(r){
  if(!Number.isFinite(r.s)||!Number.isFinite(r.e))return
  audio.pause();until=r.e;video.currentTime=r.s
  video.play().catch(e=>message(Track.friendly(e)))
 }
 function caption(){
  if(!currentDoc)return
  if(video.currentTime>=until){until=Infinity;video.pause()}
  const i=currentDoc.rows.findIndex(r=>r.s<=video.currentTime&&r.e>video.currentTime)
  const r=currentDoc.rows[i],mode=currentDoc.subs
  const lines=!r||mode==='none'?[]:mode==='vi'?[r.vi]:mode==='source'?[r.t]:[r.t,r.vi]
  $('duCaption').replaceChildren(...[...new Set(lines.filter(Boolean))].map(t=>el('span',t)))
  Array.from($('duRows').children).forEach((n,k)=>n.classList.toggle('current',k===i))
 }
 video.ontimeupdate=caption;video.onpause=()=>until=Infinity
 video.onplay=()=>audio.pause()
 function changed(r){
  delete r.audio
  currentDoc.script=[]
  renderScript();controls();caption();persist()
 }
 function renderRows(){
  const list=$('duRows');list.replaceChildren()
  for(const [index,r] of currentDoc.rows.entries()){
   const row=el('div','','du-cue'),head=el('div','','du-bar'),pair=el('div','','du-pair')
   const button=(title,fn)=>{const b=el('button',title);b.onclick=fn;head.append(b);return b}
   button('▶ '+(index+1),()=>jump(r))
   const warn=el('small','','du-warning')
   const speak=()=>work('read',{text:r.vi,duration:r.e-r.s},track=>{r.audio=track;listen(track)})
   for(const key of ['s','e','t','vi']){
    const number=key==='s'||key==='e'
    const field=el(number?'input':'textarea','')
    const label={s:'Vào',e:'Ra',t:'Lời gốc',vi:'Tiếng Việt'}[key]
    field.setAttribute('aria-label',label+' '+(index+1))
    if(number){field.type='number';field.min='0';field.step='.001'}
    else{field.rows=2;field.placeholder=label}
    field.value=r[key]??''
    field.onchange=()=>{
     if(number&&!Number.isFinite(field.valueAsNumber)){field.value=r[key];return}
     r[key]=number?field.valueAsNumber:field.value.trim()
     r.warnings=key==='t'&&r.vi?['Đã sửa lời gốc. Hãy đối chiếu lại bản dịch.']:[]
     warn.textContent=r.warnings.join(' ');play.disabled=true
     changed(r)
    }
    if(number){if(key==='e')head.append(el('span','→'));head.append(field)}
    else pair.append(field)
   }
   head.append(el('span','','spacer'))
   button('Dịch',()=>work('translate',{rows:[r]},res=>{currentDoc.rows[index]=res[0];currentDoc.script=[]})).disabled=currentDoc.lang==='vi'
   button('Đọc lại',()=>{try{valid();speak()}catch(e){message(Track.friendly(e))}})
   const play=button('Nghe',()=>listen(r.audio));play.disabled=!r.audio
   button('Xóa',()=>{currentDoc.rows.splice(index,1);changed(r);renderRows()})
   warn.textContent=[...(r.warnings||[]),r.audio?.speed>1.5?'Lời đọc nhanh '+r.audio.speed.toFixed(1)+'×. Nên rút ngắn câu.':''].filter(Boolean).join(' ')
   row.append(head,pair,warn);list.append(row)
  }
  controls();caption()
 }
 function renderScript(){
  const list=$('duChapters');list.replaceChildren()
  for(const r of currentDoc.script||[]){
   const row=el('div','','du-chapter'),b=el('button','▶ '+stamp(r.s)+' – '+stamp(r.e)),text=el('textarea','')
   b.onclick=()=>jump(r);text.value=r.t;text.onchange=()=>{r.t=text.value;persist()}
   row.append(b,text);list.append(row)
  }
 }
 function openExport(){
  video.pause();audio.pause()
  const file=currentDoc.last
  if(!/^Studio-[a-f0-9-]{36}\.mp4$/.test(file))return
  player.src='studio-output/'+file
  const a=output.querySelector('a');a.href=player.src;a.download=file
  output.showModal()
 }
 output.querySelector('button').onclick=()=>output.close()
 output.onclose=()=>{player.pause();player.removeAttribute('src');player.load()}
 on('duLast',openExport)
 async function work(action,extra,accept){
  if(running)return
  const d=currentDoc
  setBusy(true);message('Đang chuẩn bị…')
  try{
   if(!await Projects.flush())throw Error('Chưa lưu được dự án.')
   await api('run',{mode:'studio',action,id:d.id,lang:d.lang,voice:$('duSpeaker').value||db().speaker,...extra})
   for(;;){
    const r=await api('status')
    window.resourceProgress?.(r)
    if(r.error)throw Error(r.error)
    if(!r.busy){
     if(r.mode!=='studio'||r.result==null)throw Error('Tác vụ đã bị thay thế.')
     await accept(r.result)
     renderRows();renderScript();controls()
     if(await persist())message(action==='export'?'Đã lưu '+d.last+' trong Renders.':action==='recognize'&&!d.rows.length?'Không có lời rõ. Hãy nhập SRT hoặc thêm câu.':'Đã xong và lưu vào dự án.')
     break
    }
    message(r.status);await new Promise(resolve=>setTimeout(resolve,350))
   }
  }catch(e){message(Track.friendly(e))}finally{setBusy(false);window.resourceProgress?.()}
 }
 for(const key of ['lang','level','mix','dub','subs']){
  const input=$('du'+key[0].toUpperCase()+key.slice(1))
  input.onchange=()=>{
   currentDoc[key]=key==='dub'?input.checked:key==='level'?+input.value:input.value
   if(key==='lang')renderRows()
   controls();caption();persist()
  }
 }
 $('duText').onchange=()=>{db().text=$('duText').value;persist()}
 on('duRead',()=>work('read',{text:$('duText').value},voice=>{
  db().voice=voice;project.assets.push(voice);listen(voice)
 }))
 on('duReplay',()=>listen(db().voice))
 on('duSeparate',()=>work('separate',{},stems=>{
  currentDoc.stems=stems;currentDoc.mix='bed'
  project.assets.push(stems.voice,stems.bed);loadDoc();listen(stems.voice)
 }))
 function replace(rows){currentDoc.rows=rows;currentDoc.script=[]}
 on('duRecognize',()=>{
  if(!currentDoc.rows.length||confirm('Thay lời thoại và bản dịch hiện tại bằng kết quả nhận dạng?'))work('recognize',{},replace)
 })
 on('duTranslate',()=>{
  if(currentDoc.rows.some(r=>r.vi)&&!confirm('Thay bản dịch tiếng Việt hiện tại?'))return
  work('translate',{rows:currentDoc.rows},rows=>replace(rows.map(({audio,...r})=>r)))
 })
 on('duGenerate',()=>work('dub',{rows:currentDoc.rows},rows=>{
  currentDoc.rows=rows;currentDoc.dub=$('duDub').checked=true;listen(rows[0].audio)
 }))
 on('duSummary',()=>work('summary',{rows:currentDoc.rows},script=>currentDoc.script=script))
 on('duToVoice',()=>{
  if(db().text&&!confirm('Thay văn bản giọng đọc bằng kịch bản này?'))return
  db().text=$('duText').value=currentDoc.script.map(r=>r.t).join('\n')
  tab('Voice');persist()
 })
 on('duSaveScript',()=>download(currentDoc.script.map(r=>stamp(r.s)+' – '+stamp(r.e)+'  '+r.t).join('\r\n'),'txt'))
 on('duDownload',()=>{
  try{valid();download(Subtitles.encode(currentDoc.rows,currentDoc.subs==='none'?'both':currentDoc.subs),'srt')}catch(e){message(Track.friendly(e))}
 })
 on('duAdd',()=>{
  const rows=currentDoc.rows,t=video.currentTime||0
  const next=rows.findIndex(r=>r.s>t)
  const index=next<0?rows.length:next
  const s=Math.max(rows[index-1]?.e||0,t),e=Math.min(s+3,rows[index]?.s??asset(currentDoc.id).len)
  if(e-s<.04)return message('Hãy tua tới khoảng trống hoặc chỉnh mốc của câu kế bên.')
  rows.splice(index,0,{s:+s.toFixed(3),e:+e.toFixed(3),t:'',vi:''});currentDoc.script=[];renderRows();persist()
  $('duRows').children[index].querySelector('textarea').focus()
 })
 on('duImportSrt',()=>$('duSrt').click())
 $('duSrt').onchange=async e=>{
  const f=e.target.files[0];e.target.value=''
  if(!f)return
  try{
   const rows=Subtitles.decode(await f.text(),$('duDual').checked)
   Subtitles.validate(rows,asset(currentDoc.id).len)
   if(currentDoc.rows.length&&!confirm('Thay lời thoại hiện tại bằng tệp SRT?'))return
   if(currentDoc.lang==='vi')for(const r of rows)r.vi||=r.t
   replace(rows);renderRows();persist();message('Đã nhập '+rows.length+' câu.')
  }catch(err){message(Track.friendly(err))}
 }
 on('duExport',()=>{
  const {rows,dub,mix,level,subs,stems}=currentDoc
  work('export',{rows,dub,level:mix==='silent'?0:level/100,bed:mix==='bed'?stems?.bed.id:null,subs},res=>{
   currentDoc.rows=res.rows;currentDoc.last=res.name;openExport()
  })
 })
})()

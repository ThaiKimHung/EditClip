'use strict'
;(()=>{
 const win=$('layersWindow'),base=$('mlBase'),music=new Audio(),result=$('mlResult'),player=result.querySelector('video')
 let selected=null,time=0,duration=0,clips=[],playing=false,clock=0,timeline,inspector,raf
 const layers=()=>d.layers||[],active=()=>layers().find(l=>l.uid===selected)
 const message=s=>{$('mlStatus').textContent=s;$('mlStatus').title=s}
 const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
 function filePicker(accept){
  return new Promise(resolve=>{
   const input=document.createElement('input')
   input.type='file';input.accept=accept
   input.onchange=()=>resolve(input.files[0])
   input.oncancel=()=>resolve(null)
   input.click()
  })
 }
 async function upload(f){
  const m=await api('import/'+encodeURIComponent(f.name.split('.').pop().toLowerCase()),f)
  return {...m,name:f.name,enabled:false}
 }
 function change(fn){
  remember()
  fn(d.layers??=[])
  if(!active())selected=null
  redraw()
  save().then(ok=>message(ok?'Đã lưu':'Chưa lưu. Kiểm tra kết nối và phiên đang mở.'))
 }
 function selectLayer(uid){selected=uid;redraw()}
 const ctx={
  get:()=>({layers:layers(),assets:d.assets,selected,time,duration,clips}),
  change,select:selectLayer,seek,
  async importLut(){
   const f=await filePicker('.cube')
   if(!f)return
   const lut=await upload(f)
   d.assets.push(lut)
   return lut.id
  }
 }
 function resizeStage(){
  if(!win.open)return
  const [a,b]=d.opt.ratio.split(':').map(Number),view=$('mlView')
  const w=Math.min(view.clientWidth,view.clientHeight*a/b)
  Object.assign($('mlFrame').style,{width:w+'px',height:w*b/a+'px'})
  inspector?.tick(playing)
 }
 new ResizeObserver(resizeStage).observe($('mlView'))
 function redraw(){
  const l=active(),i=layers().indexOf(l)
  $('mlUndo').disabled=!historyStack.length
  $('mlDelete').disabled=$('mlCopy').disabled=!l||l.locked
  $('mlRaise').disabled=!l||l.locked||i===layers().length-1||!!layers()[i+1]?.locked
  $('mlLower').disabled=!l||l.locked||i<=0||!!layers()[i-1]?.locked
  $('mlCut').disabled=!l||l.locked||!['image','video'].includes(l.kind)
  const list=$('mlAsset'),old=list.value
  list.replaceChildren(...d.assets.filter(m=>!m.lut).map(m=>new Option(m.name,m.id)))
  if(asset(old))list.value=old
  $('mlAdd').disabled=!list.value
  inspector.draw();timeline.draw();paint()
 }
 function sync(node,id,t,volume,rate=1){
  const src='file/'+id
  if(node.getAttribute('src')!==src)node.src=src
  node.volume=clamp(volume??1,0,1)
  if(Math.abs(node.currentTime-t)>(playing?.14*Math.max(1,rate):.005)&&(!playing||!node.seeking))node.currentTime=t
  if(playing&&node.paused)node.play().catch(()=>{})
  if(!playing&&!node.paused)node.pause()
 }
 function paint(){
  const part=clips.find(c=>time<c.at+len(c))||clips.at(-1)
  if(!part)return
  const c=d.clips[part.index]
  const local=clamp(time-part.at,0,part.plan.length),t=Math.min(c.end-.001,Track.sourceAt(c,part.plan,local))
  base.defaultPlaybackRate=base.playbackRate=part.plan.speed
  sync(base,c.id,t,c.volume,part.plan.speed)
  Track.show(base,c,d.opt,asset(c.id),t,'layerTone')
  const before=part.index>0&&Track.trans(d.clips[part.index-1])
  base.parentElement.style.opacity=before?Math.min(1,local/before.duration):1
  $('mlTitle').textContent=local<(c.headlineSeconds||Infinity)?c.title||'':''
  Words.preview($('mlCaption'),c.lines?.length?part.plan.clean:[],local,c.karaoke)
  if(asset(d.opt.music))sync(music,d.opt.music,time%asset(d.opt.music).len,Sound.musicGain(d.opt,time,duration))
  else music.pause()
  $('mlSeek').value=time
  $('mlClock').textContent=fmt(time)+' / '+fmt(duration)
  timeline.tick();inspector.tick(playing)
 }
 function seek(t){
  time=clamp(t,0,duration);clock=performance.now()-time*1000;paint()
 }
 function frame(){
  if(!playing)return
  time=clamp((performance.now()-clock)/1000,0,duration)
  if(time>=duration)return play(false)
  paint();raf=requestAnimationFrame(frame)
 }
 function play(run){
  cancelAnimationFrame(raf)
  playing=run
  if(playing&&time>=duration-.01)time=0
  $('mlPlay').textContent=playing?'Ⅱ':'▶'
  seek(time)
  if(playing)raf=requestAnimationFrame(frame)
 }
 function setup(){
  duration=0
  clips=d.clips.map((c,index)=>{
   const plan=Auto.plan(c,c.auto||d.opt,index),at=duration
   duration+=plan.length
   // start and end span the clip's output length, which is what the timeline measures.
   return {id:c.id,at,index,start:c.start,end:c.start+plan.length,plan}
  })
  $('mlSeek').max=duration
  time=Math.min(time,duration)
  if(!active())selected=layers().at(-1)?.uid||null
  base.onloadeddata=base.onseeked=()=>{if(win.open)paint()}
  redraw();resizeStage()
 }
 on('multi',()=>{
  if(busy)return
  if(!d.clips.length)return status('Thêm một video vào timeline gốc trước khi dựng nhiều lớp.')
  v.pause();win.showModal()
  time=0;selected=null
  $('mlResolution').value=d.output?.resolution||720
  $('mlFps').value=d.output?.fps||30
  inspector??=LayerInspector($('mlInspector'),$('mlOverlay'),ctx)
  timeline??=LayerTimeline($('mlTimeline'),ctx)
  setup();message('Chọn tư liệu để thêm lớp tại đầu phát.')
 })
 on('mlClose',()=>win.close())
 win.oncancel=e=>{if(busy)e.preventDefault()}
 win.onclose=()=>{play(false);draw();status(layers().length?'Có '+layers().length+' lớp phủ. Chọn Dựng nhiều lớp để xem.':'Sẵn sàng')}
 on('mlPlay',()=>play(!playing))
 $('mlSeek').oninput=e=>seek(+e.target.value)
 on('mlFull',()=>document.fullscreenElement?document.exitFullscreen():$('mlView').requestFullscreen())
 on('mlUndo',()=>{
  if(!historyStack.length)return
  play(false);[d,idx]=historyStack.pop()
  if(!d.clips.length){win.close();refresh();return}
  setup();save()
 })
 win.onkeydown=e=>{
  if(busy||e.target.closest('input,textarea,select'))return
  if(e.code==='Space'){e.preventDefault();play(!playing)}
  if(e.ctrlKey&&e.code==='KeyZ'){e.preventDefault();$('mlUndo').click()}
  if(e.key==='Delete')$('mlDelete').click()
 }
 function add(kind,m){
  play(false)
  const text=kind==='text'||kind==='subtitle',fixed=text||kind==='image'
  const at=time>duration-.05?0:time
  const layer={uid:crypto.randomUUID(),kind,id:m?.id,alpha:m?.alpha,text:text?(kind==='text'?'Tiêu đề':'Phụ đề'):'',
   at,duration:Math.min(duration-at,fixed?4:m.len),offset:0,speed:1,reverse:false,volume:1,muted:false,locked:false,hidden:false,
   x:.5,y:kind==='subtitle'?.84:.5,scale:text?(kind==='text'?.08:.05):.4,rotation:0,opacity:1,keys:[],
   fx:'',transition:'',brightness:0,contrast:1,saturation:1}
  time=at;selected=layer.uid
  change(rows=>{if(m&&!asset(m.id))d.assets.push(m);rows.push(layer)})
 }
 const addAsset=m=>add(m.image?'image':m.video?'video':'audio',m)
 on('mlAdd',()=>addAsset(asset($('mlAsset').value)))
 on('mlText',()=>add('text'));on('mlSub',()=>add('subtitle'))
 on('mlCopy',()=>{const l=structuredClone(active());l.uid=selected=crypto.randomUUID();change(rows=>rows.push(l))})
 on('mlDelete',()=>change(rows=>rows.splice(rows.indexOf(active()),1)))
 for(const [id,n] of [['mlRaise',1],['mlLower',-1]])on(id,()=>change(rows=>{
  const i=rows.indexOf(active());rows.splice(i+n,0,rows.splice(i,1)[0])
 }))
 function lockLayer(value,cancel=false){
  busy=value
  for(const el of win.querySelectorAll('.ml-main,#mlTimeline,.ml-top>*:not(#mlCancel):not(#mlStatus)'))el.inert=value
  $('mlCancel').hidden=!cancel
 }
 const formats='.mp4,.webm,.mov,.mkv,.png,.jpg,.jpeg,.webp,.wav,.mp3,.ogg,.m4a'
 async function importFiles(files){
  if(busy||!files.length)return
  play(false);lockLayer(true)
  try{
   for(const f of files){
    if(!formats.split(',').includes('.'+f.name.split('.').pop().toLowerCase()))throw Error('Định dạng không hỗ trợ. Chọn LUT ở bảng màu sắc.')
    message('Đang nhập '+f.name)
    addAsset(await upload(f))
   }
  }catch(e){message(e.message)}finally{lockLayer(false)}
 }
 on('mlImport',async()=>{
  const f=await filePicker(formats)
  if(f)await importFiles([f])
 })
 win.ondragover=e=>{e.preventDefault();e.stopPropagation()}
 win.ondrop=e=>{e.preventDefault();e.stopPropagation();importFiles([...e.dataTransfer.files])}
 for(const id of ['mlResolution','mlFps'])$(id).onchange=()=>{
  d.output={...Track.output(d.output),resolution:+$('mlResolution').value,fps:+$('mlFps').value};save()
 }
 async function runLayers(mode){
  if(busy)return
  play(false)
  const l=active()
  if(mode==='cutout'&&l.kind==='video'&&!confirm('Tách nền từng khung hình có thể mất nhiều thời gian. Tạo bản WebM trong suốt của đoạn đã chọn?'))return
  lockLayer(true,true)
  try{
   if(!await Projects.flush())throw Error('Chưa lưu được dự án.')
   // Batch export renders each clip alone. A draft preview stays small whatever the export size is.
   const opt={...d.opt,...Track.output(d.output),...(mode==='batch'?{}:{layers:layers(),multitrack:true}),draft:mode==='preview'}
   await api('run',mode==='cutout'?{mode,id:l.id,offset:l.offset,length:l.duration*l.speed}:{mode,clips:d.clips,opt})
   while(true){
    const r=await api('status')
    window.resourceProgress?.(r)
    if(r.error)throw Error(r.error)
    if(!r.busy){
     if(mode==='preview'){
      player.src=Projects.route('preview.mp4');player.load();result.showModal();message('Đã dựng bản xem thử.')
     }else if(mode==='cutout'){
      const m={...r.result,enabled:false,name:'Tách nền · '+asset(l.id).name}
      change(()=>{d.assets.push(m);l.id=m.id;l.offset=0;l.alpha=true})
     }else message('Đã xuất '+r.result.length+' tệp vào Renders • '+r.result[0])
     break
    }
    message(r.status||'Đang xử lý…')
    await new Promise(ok=>setTimeout(ok,350))
   }
  }catch(e){message(e.message)}finally{lockLayer(false);window.resourceProgress?.()}
 }
 on('mlCancel',()=>api('cancel',{}))
 on('mlPreview',()=>runLayers('preview'));on('mlExport',()=>{play(false);openExport(runLayers)});on('mlCut',()=>runLayers('cutout'))
 result.querySelector('button').onclick=()=>result.close()
 result.onclose=()=>{player.pause();player.removeAttribute('src');player.load()}
})()

'use strict'
;(()=>{
 const win=$('layersWindow'),base=$('mlBase'),music=new Audio(),result=$('mlResult'),player=result.querySelector('video')
 let selected=null,time=0,duration=0,clips=[],playing=false,clock=0,timeline,inspector,raf
 let stage,selection=new Set(),drafts=null,running=false,rate=1,ripple=false,clipboard=null,joined=false,note=''
 // peek: a time shown under the mouse instead of the playhead. drawing: that time while the layers are drawn.
 let peek=null,drawing=null
 const mac=/Mac|iPhone|iPad/.test(navigator.platform)
 const newId=()=>crypto.randomUUID()
 const put=(rows,next)=>rows.splice(0,rows.length,...next)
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
 async function upload(f,query=''){
  const m=await api('import/'+encodeURIComponent(f.name.split('.').pop().toLowerCase())+query,f)
  return {...m,name:f.name,enabled:false}
 }
 function change(fn,tag){
  // Before the edit too: a project of an older version has no marks yet.
  Moves.mark(d.layers||[])
  // An imported LUT and its first use are one step, see importLut.
  const pushed=!joined&&remember(tag)
  joined=false
  const above=new Set(Moves.strays(d.layers??=[]).map(l=>l.uid)),add=s=>note+=(note?' ':'')+s
  fn(d.layers)
  const tidy=Edits.tidy(d.layers),settled=Moves.settle(tidy),strays=Moves.strays(settled)
  if(strays.some(l=>!above.has(l.uid)))add('⚠ Có vùng che hoặc lớp bám nằm trên hiệu ứng động. Hãy chọn lớp đó để xem cách xử lý.')
  // One that was above until now had its place on the screen, not on the picture.
  else if(Moves.strays(tidy).some(l=>above.has(l.uid)&&!strays.includes(l)))add('⚠ Vùng che hoặc lớp bám vừa xuống dưới hiệu ứng động và có thể đã lệch. Hãy xem lại vị trí của nó.')
  else if(settled!==tidy)add('Đã đặt lớp dưới hiệu ứng động để nó đi cùng hình.')
  put(d.layers,Moves.mark(settled))
  Compound.prune(d)
  const told=note,saved=told||'Đã lưu'
  note=''
  if(pushed&&!historyStack.settle(d,idx)){if(told)message(told);return redraw()}
  if(!active())selected=null
  redraw()
  save().then(ok=>message(ok?saved:'Chưa lưu. Kiểm tra kết nối và phiên đang mở.'))
 }
 // A layer is selected together with its group. how: 'toggle' adds or removes it, 'keep' changes the shown layer
 // inside the selection, 'single' selects one member of a group alone.
 function select(uid,how){
  const part=uid?Edits.members(layers(),uid):[]
  if(how==='toggle'){
   if(selection.has(uid)){
    for(const x of part)selection.delete(x)
    if(part.includes(selected))selected=[...selection].at(-1)??null
   }else{for(const x of part)selection.add(x);selected=uid}
  }else{
   if(how==='single')selection=new Set([uid])
   else if(how!=='keep'||!selection.has(uid))selection=new Set(part)
   selected=uid
  }
  redraw()
 }
 function selectMany(uids,add){
  selection=Edits.expand(layers(),[...add?selection:[],...uids])
  if(!selection.has(selected))selected=[...selection].at(-1)??null
  redraw()
 }
 function reconcile(){
  const alive=new Set(layers().map(l=>l.uid))
  for(const uid of selection)if(!alive.has(uid))selection.delete(uid)
  if(!alive.has(selected))selected=[...selection].at(-1)??null
  if(selected&&!selection.has(selected))selection=new Set(Edits.members(layers(),selected))
 }
 const focusSteady=()=>$('mlInspector').querySelector('[data-key="steady"]')?.focus({preventScroll:true})
 const focusFollow=()=>$('mlInspector').querySelector('[data-key="follow"]')?.focus({preventScroll:true})
 let picking=false
 // The state of this window's job. Another tab of the project may have started its own as soon as this one ended.
 async function progress(job){
  const r=await api('status')
  sameJob(r,job);return r
 }
 const ctx={
  openCompound:uid=>compound.open(uid),
  get:()=>({layers:drafts?layers().map(l=>drafts.get(l.uid)||l):layers(),assets:d.assets,selected,selection,time:drawing??time,peek,duration,clips,range:d.range,markers:d.markers,fps:d.output?.fps||30,ripple}),
  change,select,selectMany,seek,
  peek(t){
   const next=running||busy||picking||t===null?null:clamp(t,0,duration)
   if(next!==peek){peek=next;paint()}
  },
  range(next,tag){change(()=>{if(next)d.range=next;else delete d.range},tag)},
  // The blade splits the one layer that was clicked.
  cut(uid,t){
   if(!Edits.targets(layers(),new Set([uid]),t).some(l=>t-l.at>=.1&&l.at+l.duration-t>=.1))return message('Không tách được: lớp đang khóa hoặc điểm cắt quá sát đầu, cuối.')
   change(rows=>{
    const next=Edits.split(rows,new Set([uid]),t,newId)
    put(rows,next.layers);choose([...Edits.expand(next.layers,next.made)])
   })
  },
  copyMove(uids,delta){
   change(rows=>{
    const next=Edits.copyMove(rows,uids,delta,duration,newId)
    put(rows,next.layers)
    if(next.made.length)choose(next.made)
   })
  },
  // Keeps the voice or the music of a layer, see stems.js. rest keeps the other part as a layer of its own.
  async stems(uid,part,rest){
   const l=layers().find(x=>x.uid===uid)
   if(busy||!l||l.locked)return
   play(false);lockLayer(true,true)
   const mark=Stems.mark(l),name=asset(l.id).name
   try{
    const made=await Stems.run(l.id,l.offset||0,l.duration*(l.speed||1),message)
    change(rows=>{
     d.assets.push(...Stems.assets(made,name))
     const row=rows.find(x=>x.uid===uid)
     if(!row||row.locked||Stems.mark(row)!==mark){note='Lớp đã thay đổi trong lúc tách. Hai phần tiếng nằm trong danh sách tư liệu.';return}
     Stems.apply(rows,row,made,part,rest,newId)
     note='Đã tách tiếng.'
    })
   }catch(e){message(Track.friendly(e))}
   finally{lockLayer(false);window.resourceProgress?.();$('mlInspector').querySelector('[data-sound="stems-'+part+'"]')?.focus({preventScroll:true})}
  },
  // Swaps a video layer for a steadied copy, which has the same timing, or back to the original.
  async stabilize(uid,strength){
   const l=layers().find(x=>x.uid===uid)
   if(busy||!l||l.locked)return
   play(false);lockLayer(true,true)
   try{
    const m=await steady(l.id,strength,message)
    note='Đã chống rung lớp này.'
    change(()=>{if(!asset(m.id))d.assets.push(m);l.id=m.id})
   }catch(e){message(Track.friendly(e))}
   finally{lockLayer(false);window.resourceProgress?.();focusSteady()}
  },
  // Lets a layer move with something in the main video, chosen on the picture at the playhead.
  async follow(uid,size,turn){
   let l=layers().find(x=>x.uid===uid)
   if(busy||picking||!l||l.locked)return
   play(false)
   if(time<l.at||time>=l.at+l.duration)seek(l.at)
   const at=time,[wide,high]=Track.size(d.opt.ratio,720),pose=Motion.pose(l,at-l.at)
   // Everything but the picture waits, so that the layer and the playhead stay as they are.
   const rest=win.querySelectorAll('.ml-left,#mlInspector,#mlTimeline,.pane-split,.ml-controls,.ml-top>*:not(#mlStatus)')
   picking=true;for(const el of rest)el.inert=true
   message('Kéo khung bao quanh vật thể trong video gốc rồi bấm Bám theo.')
   const box=await stage.pick(l),moved='Lớp đã thay đổi trong lúc chọn vật thể. Hãy thử lại.'
   picking=false;for(const el of rest)el.inert=false
   if(!box){message('Đã hủy bám.');return focusFollow()}
   const {at:from,duration:long}=l,same=()=>{
    l=layers().find(x=>x.uid===uid)
    if(!l||l.locked||l.at!==from||l.duration!==long)throw Error(moved)
   }
   lockLayer(true,true)
   try{
    if(!await Projects.flush())throw Error('Chưa lưu được dự án.')
    same()
    const job=await api('run',{mode:'follow',clips:d.clips,opt:d.opt,box,at,from,to:Math.min(duration,from+long),turn:!!turn})
    let r
    while((r=await progress(job)).busy&&!r.error){
     window.resourceProgress?.(r);message(r.status||'Đang xử lý…')
     await new Promise(ok=>setTimeout(ok,350))
    }
    if(r.error)throw Error(r.error)
    same()
    const {samples,start,length}=r.result,told={},before=Moves.mark(layers()),i=before.indexOf(l),after=Moves.joining(before,i,at,wide/high),row=after.find(x=>x.uid===uid)
    const keys=Follow.keys(row,samples,start,size,told,turn?wide/high:0)
    if(!keys)throw Error('Không bám được vật thể. Chọn vùng khác rõ hơn.')
    const first=samples[0][0],last=samples.at(-1)[0],clock=t=>(l.at+t).toFixed(1).replace('.',',')
    note=first>.2||last<length-.2?'Chỉ bám được từ '+clock(first)+' đến '+clock(last)+' giây. Ngoài khoảng này lớp đứng yên.':'Đã bám theo vật thể.'
    if(told.beyond>.005)note+=' Có lúc lớp phải ra ngoài khung hình nên nó dừng ở mép. Đặt lớp gần vật hơn nếu cần.'
    if(told.off>.006)note+=' Vật di chuyển phức tạp nên lớp có thể lệch một chút. Tách lớp thành phần ngắn hơn để bám sát hơn.'
    if(Moves.loose(before,i).length)note+=' Có vùng che xếp trên lớp này mà không bám theo. Nếu nó đang che lớp này, hãy cho nó bám cùng vật.'
    if(after.some((x,n)=>x.uid!==before[n].uid))note+=' Đã đặt lớp dưới hiệu ứng động để nó đi cùng hình.'
    change(rows=>{put(rows,after);Object.assign(row,{keys,follow:[size&&'size',turn&&'turn'].filter(Boolean).join('+')||true})})
   }catch(e){message(Track.friendly(e))}
   finally{lockLayer(false);window.resourceProgress?.();focusFollow()}
  },
  unfollow(uid){
   change(rows=>{const row=rows.find(x=>x.uid===uid);if(row&&!row.locked)Follow.stop(row,time-row.at)})
   focusFollow()
  },
  unstabilize(uid){
   const from=steadyFrom(layers().find(x=>x.uid===uid)?.id)
   if(from)change(rows=>{const row=rows.find(x=>x.uid===uid);if(!row.locked)row.id=from.id})
   focusSteady()
  },
  // The main video, its captions and titles move with the effects above them.
  camera(list){
   const frame=$('mlFrame'),shot=base.parentElement
   // It gets this box, and the backdrop beside it, with the first picture.
   if(shot.matches('.shot'))Moves.move([shot,shot.previousElementSibling,$('mlTitle'),$('mlCaption')].filter(Boolean),list,frame.clientWidth,frame.clientHeight)
  },
  // A layer element has its size now, so the handles on the picture can follow.
  loaded(){stage?.tick()},
  // Shows layers as they would be, during a drag on the picture, without saving.
  preview(map){drafts=map;inspector.tick(playing);stage.tick()},
  // Swaps the picture of a sticker for the same one in another colour.
  async recolour(uid,color){
   const l=layers().find(x=>x.uid===uid),s=Stickers.clean(l?.sticker)
   if(busy||!s||l.locked)return
   play(false);lockLayer(true)
   try{
    const m=await stickerAsset(s.id,color)
    change(()=>{if(!asset(m.id))d.assets.push(m);Object.assign(l,{id:m.id,sticker:{id:s.id,color}})})
   }catch(e){message(Track.friendly(e))}
   finally{lockLayer(false);$('mlInspector').querySelector('[data-key="sticker-color"]')?.focus({preventScroll:true})}
  },
  mark(fn,tag){change(()=>d.markers=fn(Edits.cleanMarkers(d.markers)),tag)},
  async importLut(){
   const f=await filePicker('.cube')
   if(!f)return
   if(!/\.cube$/i.test(f.name))throw Error('Hãy chọn tệp LUT có đuôi .cube.')
   const lut=await upload(f)
   remember()
   d.assets.push(lut)
   // The panel applies it at once, and that change joins this step.
   joined=true;setTimeout(()=>joined=false)
   return lut.id
  }
 }
 const compound=LayerCompound({layers,change,choose,message,play,progress,newId,lock:lockLayer,selection:()=>selection,span:()=>duration,say:s=>note=s})
 function resizeStage(){
  if(!win.open)return
  const [a,b]=d.opt.ratio.split(':').map(Number),view=$('mlView')
  const w=Math.min(view.clientWidth,view.clientHeight*a/b)
  Object.assign($('mlFrame').style,{width:w+'px',height:w*b/a+'px'})
  inspector?.tick(playing)
 }
 new ResizeObserver(resizeStage).observe($('mlView'))
 LightCopy.listen(()=>{if(win.open)paint()})
 // Whether grouping or ungrouping would change anything.
 function changes(command){
  const rows=layers()
  return command(rows,selection,newId)!==rows
 }
 function redraw(){
  reconcile()
  const l=active(),i=layers().indexOf(l),free=layers().some(x=>selection.has(x.uid)&&!x.locked)
  $('mlUndo').disabled=!historyStack.length
  $('mlRedo').disabled=!historyStack.redoLength
  $('mlDelete').disabled=!free
  $('mlCopy').disabled=!l
  $('mlRaise').disabled=!l||l.locked||i===layers().length-1||!!layers()[i+1]?.locked
  $('mlLower').disabled=!l||l.locked||i<=0||!!layers()[i-1]?.locked
  $('mlCut').disabled=!l||l.locked||!['image','video'].includes(l.kind)||!!l.inside
  $('mlCompound').textContent=Compound.teamOf(layers(),d.compounds,selection)?'Ghép lại':'Tạo clip ghép'
  $('mlCompound').disabled=!free
  $('mlOpen').disabled=!l?.inside||!!l.locked
  $('mlFreeze').disabled=!l||l.locked||l.kind!=='video'
  $('mlReplace').disabled=!l||l.locked||!['picture','sound'].includes(Edits.family(l))
  $('mlGroup').disabled=!changes(Edits.group)
  $('mlUngroup').disabled=!changes(Edits.ungroup)
  $('mlRecord').hidden=!window.VoiceRecorder
  const list=$('mlAsset'),old=list.value
  list.replaceChildren(...d.assets.filter(m=>!m.lut).map(m=>new Option(m.name,m.id)))
  if(asset(old))list.value=old
  $('mlAdd').disabled=!list.value
  inspector.draw();timeline.draw();paint()
 }
 // speed is the speed of the clip; the shuttle keys J and L multiply it.
 function sync(node,id,t,volume,speed=1){
  const pace=clamp(speed*Math.max(1,rate),.0625,16)
  const src=LightCopy.src(id)
  if(node.getAttribute('src')!==src)node.src=src
  node.volume=clamp(volume??1,0,1)
  if(node.playbackRate!==pace)node.defaultPlaybackRate=node.playbackRate=pace
  if(Math.abs(node.currentTime-t)>(playing?.14*Math.max(1,pace):.005)&&(!playing||!node.seeking))node.currentTime=t
  if(playing&&node.paused)node.play().catch(()=>{})
  if(!playing&&!node.paused)node.pause()
 }
 function paint(){
  const now=peek??time,part=clips.find(c=>now<c.at+len(c))||clips.at(-1)
  if(!part)return
  const c=d.clips[part.index]
  // The last clip can be gone before the window closes.
  if(!c)return
  const local=clamp(now-part.at,0,part.plan.length),t=Math.min(c.end-.001,Track.sourceAt(c,part.plan,local))
  // A removed part can be shorter than the drift that sync allows, so playback jumps over it here. A picture
  // that is slightly ahead after the jump is not pulled back across the cut.
  let at=t
  if(playing&&part.plan.gaps.length&&!base.seeking&&base.getAttribute('src')===LightCopy.src(c.id)){
   const skip=Track.gapEnd(c,part.plan,base.currentTime),shown=skip??base.currentTime
   if(skip)base.currentTime=skip
   if(Math.abs(part.plan.map(shown)-local)<=.14*Math.max(1,rate))at=shown
  }
  // A curve is followed in small steps.
  sync(base,c.id,at,c.volume,part.plan.ramp?Math.round(part.plan.ramp.speedAt(local)*50)/50:part.plan.speed)
  Track.show(base,c,d.opt,asset(c.id),t,'layerTone')
  const before=part.index>0&&Track.trans(d.clips[part.index-1])
  base.parentElement.style.opacity=before?Math.min(1,local/before.duration):1
  CaptionStyle.preview($('mlCaption'),$('mlTitle'),c,c.lines?.length?part.plan.clean:[],local,d.opt)
  if(asset(d.opt.music))sync(music,d.opt.music,time%asset(d.opt.music).len,Sound.musicGain(d.opt,time,duration,layers()))
  else music.pause()
  $('mlSeek').value=time
  $('mlClock').textContent=fmt(time)+' / '+fmt(duration)
  timeline.tick()
  drawing=now;inspector.tick(playing);stage.tick();drawing=null
 }
 // rate is negative when running backwards; media elements only play forwards.
 function seek(t){
  peek=null;time=clamp(t,0,duration);clock=performance.now()-time*1000/rate;paint()
 }
 function frame(){
  if(!running)return
  time=clamp((performance.now()-clock)*rate/1000,0,duration)
  if(rate>0?time>=duration:time<=0)return play(false)
  paint();timeline.reveal(time);raf=requestAnimationFrame(frame)
 }
 function play(run,speed=1){
  cancelAnimationFrame(raf)
  running=run;rate=run?speed:1;playing=running&&rate>0
  if(playing&&time>=duration-.01)time=0
  $('mlPlay').textContent=!running?'▶':rate===1?'Ⅱ':(rate<0?'◀ ':'▶ ')+Math.abs(rate)+'×'
  seek(time)
  if(running)raf=requestAnimationFrame(frame)
 }
 // J and L start backwards or forwards, and double the speed each time they are pressed again.
 const shuttle=way=>play(true,running&&Math.sign(rate)===way?clamp(rate*2,-4,4):way)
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
  time=0;selected=null;selection.clear();timeline?.setBlade(false)
  $('mlResolution').value=d.output?.resolution||720
  $('mlFps').value=d.output?.fps||30
  inspector??=LayerInspector($('mlInspector'),$('mlOverlay'),ctx)
  stage??=LayerStage($('mlView'),$('mlFrame'),$('mlOverlay'),ctx)
  if(!timeline){timeline=LayerTimeline($('mlTimeline'),ctx);buildTools()}
  setup();message('Chọn tư liệu để thêm lớp tại đầu phát.')
 })
 on('mlClose',()=>win.close())
 win.oncancel=e=>{if(busy||picking)e.preventDefault()}
 document.addEventListener('timelineleave',()=>{if(win.open)play(false)})
 // The other timeline has its own video, layers and settings.
 document.addEventListener('timeline',()=>{
  if(!win.open)return
  if(!d.clips.length){win.close();return status('Timeline này chưa có video. Thêm video rồi mở lại Dựng nhiều lớp.')}
  time=0;peek=null;selected=null;selection.clear();drafts=null
  $('mlResolution').value=d.output?.resolution||720;$('mlFps').value=d.output?.fps||30
  setup()
 })
 win.onclose=()=>{play(false);draw();status(layers().length?'Có '+layers().length+' lớp phủ. Chọn Dựng nhiều lớp để xem.':'Sẵn sàng')}
 on('mlPlay',()=>play(!running))
 $('mlSeek').oninput=e=>seek(+e.target.value)
 on('mlFull',()=>document.fullscreenElement?document.exitFullscreen():$('mlView').requestFullscreen())
 function step(way){
  if(busy)return
  const next=historyStack[way](d,idx)
  if(!next)return redraw()
  play(false);[d,idx]=next
  if(!d.clips.length){win.close();refresh();return}
  const keep=selected
  setup()
  if(!keep)select(null)
  save().then(ok=>message(ok?way==='undo'?'Đã hoàn tác':'Đã làm lại':'Chưa lưu. Kiểm tra kết nối và phiên đang mở.'))
 }
 on('mlUndo',()=>step('undo'));on('mlRedo',()=>step('redo'))
 function add(kind,m,extra){
  play(false)
  const text=kind==='text'||kind==='subtitle',fixed=text||kind==='image'||!!extra?.sticker
  const at=time>duration-.05?0:time
  const layer={uid:crypto.randomUUID(),kind,id:m?.id,alpha:m?.alpha,text:text?(kind==='text'?'Tiêu đề':'Phụ đề'):'',
   at,duration:Math.min(duration-at,fixed?4:m.len),offset:0,speed:1,reverse:false,volume:1,muted:false,locked:false,hidden:false,
   x:.5,y:kind==='subtitle'?.84:.5,scale:text?(kind==='text'?.08:.05):.4,rotation:0,opacity:1,keys:[],
   fx:'',transition:'',brightness:0,contrast:1,saturation:1,...extra}
  time=at;selected=layer.uid
  change(rows=>{if(m&&!asset(m.id))d.assets.push(m);rows.push(layer)})
 }
 const addAsset=m=>add(m.image?'image':m.video?'video':'audio',m)
 on('mlAdd',()=>addAsset(asset($('mlAsset').value)))
 on('mlText',()=>add('text'));on('mlSub',()=>add('subtitle'))
 // An adjustment layer has no media. It changes the look of everything below it while it lasts.
 function adjustment(extra){
  play(false)
  const at=time>duration-.05?0:time
  const layer={uid:newId(),kind:'adjust',at,duration:Math.min(duration-at,4),locked:false,hidden:false,opacity:1,keys:[],
   fx:'',brightness:0,contrast:1,saturation:1,...extra}
  time=at;selected=layer.uid
  change(rows=>rows.push(layer))
 }
 on('mlAdjust',()=>adjustment())
 on('mlAct',()=>adjustment({act:{type:'shake',power:.5}}))
 // An adjustment layer for one area only, which hides what lies under it.
 on('mlHide',()=>adjustment({x:.5,y:.5,scale:.25,rotation:0,mosaic:.4,area:{shape:'circle',tall:1.25,feather:0}}))
 const dialog=(cls,title)=>{
  const box=document.createElement('dialog')
  box.className=cls
  box.setAttribute('aria-label',title)
  win.append(box)
  return box
 }
 const element=(parent,tag,text='')=>{
  const node=document.createElement(tag)
  node.textContent=text
  if(tag==='button')node.type='button'
  parent.append(node)
  return node
 }
 // The picture of a sticker. The project keeps one file for each sticker and colour. A moving one is a video whose
 // loop the service repeats to 12 seconds, so that the layer can be stretched.
 async function stickerAsset(id,color){
  const key=id+color,made=d.assets.find(m=>m.sticker===key)
  const s=Stickers.get(id)
  // A moving one takes a few seconds to make.
  if(!made&&s.period)message('Đang nhập '+s.name)
  return made||{...await upload(await StickerShelf.file(id,color),s.period?'?fill=12':''),name:s.name,sticker:key}
 }
 const stickers=StickerShelf.shelf(dialog('ml-stickers','Nhãn dán và hình khối'),async(id,color)=>{
  if(busy)return
  lockLayer(true)
  try{
   const m=await stickerAsset(id,color),[w,h]=Track.size(d.opt.ratio,720),s=Stickers.get(id)
   // The longer side is about a third of the shorter side of the frame.
   const scale=+(.36*Math.min(w,h)*Math.min(1,m.w/m.h)/w).toFixed(4)
   add(m.image?'image':'video',m,{scale,sticker:{id,color},...s.pop&&{animIn:{type:'pop',duration:.4},animOut:{type:'',duration:.5}}})
  }catch(e){message(Track.friendly(e))}finally{lockLayer(false);$('mlSticker').focus({preventScroll:true})}
 })
 on('mlSticker',()=>{if(!busy){play(false);stickers.open()}})
 // Editing commands. Each one is a single undo step and leaves locked layers alone.
 function removeSelected(){
  const groups=Edits.groups(layers())
  if(layers().some(l=>selection.has(l.uid)&&l.locked&&groups.has(l.group)))note='Lớp đang khóa trong nhóm được giữ lại.'
  change(rows=>put(rows,Edits.remove(rows,selection,ripple)))
 }
 function choose(uids){selection=new Set(uids);selected=uids.at(-1)??null}
 // Grouping and ungrouping leave locked layers as they are, like every other command.
 function group(){
  if(!changes(Edits.group))return message('Chọn ít nhất hai lớp chưa khóa để nhóm.')
  note='Đã nhóm các lớp.'
  change(rows=>put(rows,Edits.group(rows,selection,newId)))
 }
 function ungroup(){
  if(!changes(Edits.ungroup))return message('Chọn một lớp chưa khóa đang thuộc nhóm.')
  note='Đã bỏ nhóm.'
  change(rows=>put(rows,Edits.ungroup(rows,selection)))
 }
 // The pressed button turns itself off, so focus moves to the other one of the pair.
 for(const [id,run,other] of [['mlGroup',group,'mlUngroup'],['mlUngroup',ungroup,'mlGroup']])on(id,()=>{
  const held=document.activeElement===$(id)
  run()
  if(held&&$(id).disabled)$(other).focus({preventScroll:true})
 })
 function copy(){
  const items=Moves.mark(layers()).filter(l=>selection.has(l.uid))
  if(!items.length)return message('Chọn lớp trước khi sao chép.')
  const used=Compound.used(items)
  clipboard=structuredClone({items,primary:active(),assets:d.assets.filter(m=>used.has(m.id))})
  message('Đã sao chép '+items.length+' lớp.')
  return true
 }
 function cut(){
  if(copy()&&layers().some(l=>selection.has(l.uid)&&!l.locked))removeSelected()
 }
 // The copied layers may use assets that an undo has since taken out of the project.
 const restoreAssets=()=>{for(const m of clipboard.assets)if(!asset(m.id))d.assets.push(structuredClone(m))}
 function paste(){
  if(!clipboard)return message('Chưa có lớp nào được sao chép.')
  const made=Edits.paste(clipboard.items,time,duration,newId)
  if(!made.length)return message('Đầu phát ở cuối video nên không dán được.')
  note='Đã dán '+made.length+' lớp.'
  change(rows=>{restoreAssets();rows.push(...made);choose(made.map(l=>l.uid))})
 }
 function pasteLook(){
  if(!clipboard)return message('Chưa có lớp nào được sao chép.')
  const source=clipboard.primary||clipboard.items.at(-1)
  if(!layers().some(l=>selection.has(l.uid)&&!l.locked&&Edits.family(l)===Edits.family(source)))return message('Chọn lớp cùng loại và chưa khóa để dán thuộc tính.')
  note='Đã dán thuộc tính.'
  change(rows=>{restoreAssets();put(rows,Edits.pasteLook(rows,selection,source))})
 }
 function duplicate(){
  if(!selection.size)return
  change(rows=>{
   const next=Edits.duplicate(rows,selection,duration,newId)
   put(rows,next.layers)
   if(next.made.length)choose(next.made)
  })
 }
 function split(){
  change(rows=>{
   const next=Edits.split(rows,selection,time,newId)
   put(rows,next.layers)
   if(next.made.length)choose([...Edits.expand(next.layers,next.made)])
  })
 }
 function trim(side){
  const first=Edits.targets(layers(),selection,time)[0]
  if(!first)return
  change(rows=>put(rows,Edits.trim(rows,selection,time,side,ripple)))
  // With the gap closed the cut has moved; keep the playhead on it.
  const moved=layers().find(l=>l.uid===first.uid)
  if(side==='left'&&moved&&moved.at<time-.001&&ripple)seek(moved.at)
 }
 async function freeze(){
  const l=active()
  if(busy)return
  if(!l||l.kind!=='video'||l.locked)return message('Chọn một lớp video chưa khóa.')
  if(l.alpha)return message('Chưa giữ được khung hình của '+(l.inside?'clip ghép.':'video đã tách nền.'))
  const local=time-l.at
  if(local<0||local>=l.duration||time>duration-.1)return message('Đặt đầu phát bên trong lớp video.')
  play(false);lockLayer(true)
  try{
   message('Đang lấy khung hình…')
   const m=asset(l.id),at=clamp(Edits.sourceAt(l,local),0,Math.max(0,m.len-.05))
   const reply=await fetch('cover/'+encodeURIComponent(l.id)+'?time='+at.toFixed(3))
   if(!reply.ok)throw Error('Không đọc được khung hình.')
   const still={...await upload(new File([await reply.blob()],'khung-hinh.jpg')),name:'Khung hình · '+m.name}
   note='Đã giữ khung hình trong 2 giây.'
   change(rows=>{
    d.assets.push(still)
    const next=Edits.freeze(rows,l.uid,time,still.id,duration,newId)
    put(rows,next.layers);choose([next.made])
   })
  }catch(e){message(Track.friendly(e))}finally{lockLayer(false)}
 }
 const fits=(l,m)=>!m.lut&&(l.kind==='audio'?!m.video&&!m.image:!!(m.video||m.image))
 function swap(uid,m){
  note='Đã thay tư liệu.'
  change(rows=>{
   const i=rows.findIndex(x=>x.uid===uid)
   if(i<0||rows[i].locked)return
   if(!asset(m.id))d.assets.push(m)
   rows[i]=Edits.replaceSource(rows[i],m)
  })
 }
 const replaceBox=dialog('ml-replace','Thay tư liệu')
 function replace(){
  const l=active()
  if(busy)return
  if(!l||l.locked||!['picture','sound'].includes(Edits.family(l)))return message('Chọn một lớp hình, video hoặc âm thanh chưa khóa.')
  play(false)
  replaceBox.replaceChildren()
  element(replaceBox,'h3','Thay tư liệu')
  element(replaceBox,'p','Vị trí, hiệu ứng và thời điểm được giữ nguyên. Lớp chỉ ngắn lại khi tư liệu mới ngắn hơn.')
  const label=element(replaceBox,'label','Tư liệu trong dự án'),list=element(label,'select')
  for(const m of d.assets)if(m.id!==l.id&&fits(l,m))list.add(new Option(m.name,m.id))
  const bar=element(replaceBox,'div')
  element(bar,'button','Nhập tệp mới…').onclick=async()=>{
   const f=await filePicker(formats)
   if(!f)return
   replaceBox.close()
   lockLayer(true)
   try{
    message('Đang nhập '+f.name)
    const m=await upload(f)
    if(!fits(l,m))throw Error(l.kind==='audio'?'Lớp âm thanh cần một tệp âm thanh.':'Lớp này cần hình hoặc video.')
    swap(l.uid,m)
   }catch(e){message(Track.friendly(e))}finally{lockLayer(false)}
  }
  element(bar,'button','Hủy').onclick=()=>replaceBox.close()
  const ok=element(bar,'button','Thay')
  ok.className='primary';ok.disabled=!list.options.length
  ok.onclick=()=>{replaceBox.close();swap(l.uid,asset(list.value))}
  replaceBox.showModal()
 }
 function beatCut(){
  const points=Edits.beatPoints(layers(),d.markers,duration)
  if(!points.length)return message('Chưa có nhịp hoặc mốc. Bấm M để đặt mốc theo nhạc.')
  const next=Edits.beatLayout(layers(),selection,points,d.assets,duration)
  if(!next.count)return message('Chọn các lớp hình hoặc video nằm trước mốc nhịp.')
  note='Đã xếp '+next.count+' lớp theo nhịp.'
  change(rows=>put(rows,next.layers))
 }
 const marker=()=>ctx.mark(rows=>Edits.toggleMarker(rows,time))
 function nextMarker(){
  const t=Edits.nextMarker(d.markers,time)
  if(t===undefined)return message('Chưa có mốc đánh dấu. Bấm M để đặt mốc.')
  play(false);seek(t);timeline.reveal(time)
 }
 function record(){
  if(!window.VoiceRecorder||busy)return
  play(false)
  const at=time
  window.VoiceRecorder.open({
   // The picture plays while the voice is recorded.
   start(){seek(at);play(true);return ()=>play(false)},
   upload,
   done(m){
    if(!win.open)return
    // A voice-over should be heard over the music.
    seek(at);add('audio',m,{lowersMusic:true})
   }
  })
 }
 on('mlCopy',duplicate);on('mlDelete',removeSelected)
 on('mlCompound',compound.make);on('mlOpen',()=>compound.open(selected))
 on('mlFreeze',freeze);on('mlReplace',replace);on('mlRecord',record)
 $('mlGuide').onchange=e=>stage.guide(e.target.value)
 on('mlGrid',()=>{
  const show=$('mlGrid').getAttribute('aria-pressed')!=='true'
  $('mlGrid').setAttribute('aria-pressed',String(show))
  stage.thirds(show)
 })

 // Keyboard. This table both runs the shortcuts and fills the help list. `where` limits an entry to the focused
 // area: a layer on the timeline ('layer') or the picture ('stage'). An entry returning false passes the key on.
 const frameLength=()=>1/(d.output?.fps||30)
 const go=t=>{play(false);seek(t);timeline.reveal(time)}
 const moveSelected=delta=>change(rows=>put(rows,Edits.move(rows,selection,delta,duration)),'move:'+[...selection])
 const focused=()=>document.activeElement?.dataset.uid
 function moveFocused(delta){
  const uid=focused()
  if(!selection.has(uid))select(uid)
  moveSelected(delta)
 }
 const shortcuts=[]
 const key=(group,keys,text,run,where)=>shortcuts.push({group,keys:keys.split(' '),text,run,where})
 key('Lớp trên timeline (đang được chọn bằng Tab)','Enter Space','Chọn lớp đang được trỏ tới',()=>select(focused()),'layer')
 key('Lớp trên timeline (đang được chọn bằng Tab)','Shift+Enter Shift+Space','Chọn thêm hoặc bỏ chọn lớp đang được trỏ tới',()=>select(focused(),'toggle'),'layer')
 key('Lớp trên timeline (đang được chọn bằng Tab)','Alt+Enter Alt+Space','Chọn riêng một lớp trong nhóm',()=>select(focused(),'single'),'layer')
 for(const [code,way,name] of [['ArrowLeft',-1,'trái'],['ArrowRight',1,'phải']]){
  key('Lớp trên timeline (đang được chọn bằng Tab)',code,'Dịch các lớp đã chọn sang '+name+' một khung hình',()=>moveFocused(way*frameLength()),'layer')
  key('Lớp trên timeline (đang được chọn bằng Tab)','Shift+'+code,'Dịch các lớp đã chọn sang '+name+' một giây',()=>moveFocused(way),'layer')
 }
 for(const [code,way,name] of [['ArrowUp',-1,'trên'],['ArrowDown',1,'dưới']])
  key('Lớp trên timeline (đang được chọn bằng Tab)',code,'Chuyển tới lớp ở hàng '+name,()=>timeline.focusLayer(focused(),way),'layer')
 for(const [code,x,y,name] of [['ArrowLeft',-1,0,'sang trái'],['ArrowRight',1,0,'sang phải'],['ArrowUp',0,-1,'lên'],['ArrowDown',0,1,'xuống']]){
  key('Khung hình (sau khi bấm vào hình)',code,'Dịch lớp '+name,()=>stage.nudge(x*.002,y*.002),'stage')
  key('Khung hình (sau khi bấm vào hình)','Shift+'+code,'Dịch lớp '+name+' bước lớn',()=>stage.nudge(x*.02,y*.02),'stage')
 }
 key('Phát và di chuyển','Space','Phát hoặc dừng',()=>play(!running))
 key('Phát và di chuyển','KeyJ','Phát lùi, bấm thêm để nhanh hơn',()=>shuttle(-1))
 key('Phát và di chuyển','KeyK','Dừng',()=>play(false))
 key('Phát và di chuyển','KeyL','Phát tới, bấm thêm để nhanh hơn',()=>shuttle(1))
 key('Phát và di chuyển','ArrowLeft','Lùi một khung hình',()=>go(time-frameLength()))
 key('Phát và di chuyển','ArrowRight','Tới một khung hình',()=>go(time+frameLength()))
 key('Phát và di chuyển','Shift+ArrowLeft','Lùi một giây',()=>go(time-1))
 key('Phát và di chuyển','Shift+ArrowRight','Tới một giây',()=>go(time+1))
 key('Phát và di chuyển','Home','Về đầu video',()=>go(0))
 key('Phát và di chuyển','End','Đến cuối video',()=>go(duration))
 key('Phát và di chuyển','Equal Shift+Equal NumpadAdd','Phóng to timeline quanh đầu phát',()=>timeline.zoomBy(1))
 key('Phát và di chuyển','Minus NumpadSubtract','Thu nhỏ timeline quanh đầu phát',()=>timeline.zoomBy(-1))
 key('Phát và di chuyển','Shift+KeyZ','Thu vừa toàn bộ timeline',()=>timeline.fit())
 key('Công cụ','KeyA','Công cụ chọn',()=>timeline.setBlade(false))
 key('Công cụ','KeyB','Công cụ cắt: bấm lên lớp để tách tại đó',()=>timeline.setBlade(true))
 key('Công cụ','Escape','Rời công cụ cắt',()=>timeline.blade()?timeline.setBlade(false):false)
 key('Chỉnh sửa','Mod+KeyZ','Hoàn tác',()=>step('undo'))
 key('Chỉnh sửa','Mod+Shift+KeyZ Mod+KeyY','Làm lại',()=>step('redo'))
 key('Chỉnh sửa','Mod+KeyA','Chọn tất cả lớp',()=>selectMany(layers().map(l=>l.uid)))
 key('Chỉnh sửa','Escape','Bỏ chọn',()=>selection.size?select(null):false)
 key('Chỉnh sửa','BracketLeft','Chọn các lớp bắt đầu trước đầu phát',()=>selectMany(Edits.beside(layers(),time,'left')))
 key('Chỉnh sửa','BracketRight','Chọn các lớp kết thúc sau đầu phát',()=>selectMany(Edits.beside(layers(),time,'right')))
 // Copying keeps the browser's meaning when text on the page is selected.
 key('Chỉnh sửa','Mod+KeyC','Sao chép lớp',()=>String(getSelection())?false:copy())
 key('Chỉnh sửa','Mod+KeyX','Cắt lớp',cut)
 key('Chỉnh sửa','Mod+KeyV','Dán tại đầu phát',paste)
 key('Chỉnh sửa','Mod+Alt+KeyV','Dán thuộc tính',pasteLook)
 key('Chỉnh sửa','Mod+KeyD','Nhân đôi',duplicate)
 key('Chỉnh sửa','Delete Backspace','Xóa lớp đã chọn',removeSelected)
 key('Chỉnh sửa','Mod+KeyG','Nhóm các lớp đã chọn',group)
 key('Chỉnh sửa','Mod+Shift+KeyG','Bỏ nhóm',ungroup)
 key('Chỉnh sửa','Alt+KeyG','Tạo clip ghép, hoặc ghép lại clip đang mở',compound.make)
 key('Chỉnh sửa','Mod+KeyB','Tách tại đầu phát',split)
 key('Chỉnh sửa','KeyQ','Bỏ phần bên trái đầu phát',()=>trim('left'))
 key('Chỉnh sửa','KeyW','Bỏ phần bên phải đầu phát',()=>trim('right'))
 const rangeEnd=side=>ctx.range(Edits.setRange(d.range,side,time,duration))
 key('Vùng xuất','KeyI','Đặt điểm đầu vùng xuất tại đầu phát',()=>rangeEnd('from'))
 key('Vùng xuất','KeyO','Đặt điểm cuối vùng xuất tại đầu phát',()=>rangeEnd('to'))
 key('Vùng xuất','Shift+KeyX','Bỏ vùng xuất',()=>ctx.range(null))
 key('Mốc đánh dấu','KeyM','Đặt hoặc bỏ mốc tại đầu phát',marker)
 key('Mốc đánh dấu','Shift+KeyM','Đến mốc tiếp theo',nextMarker)
 const help=dialog('ml-help','Phím tắt')
 const showHelp=()=>{play(false);help.showModal()}
 key('Trợ giúp','Shift+Slash','Danh sách phím tắt',showHelp)
 const keyNames={Mod:mac?'⌘':'Ctrl',Alt:mac?'⌥':'Alt',Space:'Phím cách',ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓',Backspace:'⌫',Minus:'−',Slash:'/',Escape:'Esc',BracketLeft:'[',BracketRight:']'}
 const whole={'Shift+Slash':'?',Equal:'=','Shift+Equal':'+'}
 const showKey=combo=>whole[combo]||combo.split('+').map(k=>keyNames[k]||k.replace(/^Key/,'')).join(' + ')
 function fillHelp(){
  const head=element(help,'div')
  element(head,'h3','Phím tắt')
  // First in the dialog, so it takes focus without scrolling the list to its end.
  element(head,'button','Đóng').onclick=()=>help.close()
  let group,list
  const row=(name,text)=>{
   element(list,'dt',name);element(list,'dd',text)
  }
  for(const s of shortcuts){
   if(s.group!==group){element(help,'h4',group=s.group);list=element(help,'dl')}
   // The number pad keys do the same as the ones shown.
   row(s.keys.filter(k=>!k.startsWith('Numpad')).map(showKey).join('  ·  '),s.text)
  }
  element(help,'h4','Chuột');list=element(help,'dl')
  row('Shift hoặc '+keyNames.Mod+' + bấm','Chọn thêm hoặc bỏ chọn một lớp')
  row(keyNames.Alt+' + bấm hoặc bấm đúp','Chọn riêng một lớp trong nhóm')
  row('Shift + kéo vùng trống','Chọn mọi lớp trong vùng kéo')
  row(keyNames.Mod+' + kéo lớp','Nhân đôi và kéo bản sao đi')
  row('Kéo hai đầu vùng trên thước','Chỉnh vùng xuất')
  row(keyNames.Mod+' + lăn chuột','Phóng to, thu nhỏ timeline tại con trỏ')
  row('Giữ '+keyNames.Alt+' khi kéo','Tạm tắt căn mốc')
  row('Bấm đúp vào chữ trên hình','Sửa chữ ngay trên hình')
 }
 fillHelp()
 // A button that the mouse left focused must not be pressed again by Space, which plays or pauses instead.
 let byKeyboard=false,spent=false
 win.addEventListener('keydown',e=>{if(e.key==='Tab')byKeyboard=true},true)
 win.addEventListener('pointerdown',()=>byKeyboard=false,true)
 win.addEventListener('keyup',e=>{if(spent&&e.code==='Space'){e.preventDefault();spent=false}},true)
 document.addEventListener('keydown',e=>{
  // A second Escape would close the window although its cancel event is stopped.
  if(win.open&&busy&&e.key==='Escape')e.preventDefault()
  if(!win.open||busy||picking||e.defaultPrevented||e.isComposing)return
  if([...document.querySelectorAll('dialog[open]')].some(x=>x!==win)||win.querySelector(':popover-open'))return
  const t=e.target
  if(t.closest('textarea,select,[contenteditable],input:not([type=range]):not([type=checkbox]):not([type=color])'))return
  if(t.matches('input[type=range]')&&/^(Arrow|Home|End|Page)/.test(e.code))return
  if(mac?e.ctrlKey:e.metaKey)return
  if(t.closest('button,summary,a,input[type=checkbox],input[type=color]')&&(e.code==='Enter'||e.code==='Space'&&byKeyboard))return
  // The question mark sits on different keys, so it is matched by what it types.
  const combo=e.key==='?'?'Shift+Slash':((mac?e.metaKey:e.ctrlKey)?'Mod+':'')+(e.shiftKey?'Shift+':'')+(e.altKey?'Alt+':'')+e.code
  const area=t.closest('.lt-block')?'layer':t.closest('#mlView')?'stage':''
  for(const s of shortcuts){
   if(!s.keys.includes(combo)||s.where&&s.where!==area)continue
   if(e.repeat&&e.code==='Space'){e.preventDefault();return}
   if(s.run()===false)continue
   e.preventDefault()
   if(e.code==='Space')spent=true
   return
  }
 })
 // Buttons added to the timeline toolbar: the frequent ones in the bar, the rest in a menu.
 function buildTools(){
  const bar=timeline.toolbar
  const tool=(text,title,run,before=timeline.hint)=>{
   const b=element(bar,'button',text)
   b.className='lt-button';b.title=title;b.setAttribute('aria-label',title);b.onclick=run
   bar.insertBefore(b,before)
   return b
  }
  const merge=bar.children[2]
  tool('⇤✂','Bỏ phần bên trái đầu phát (Q)',()=>trim('left'),merge)
  tool('✂⇥','Bỏ phần bên phải đầu phát (W)',()=>trim('right'),merge)
  const gap=tool('Khép','Khép khoảng trống: khi xóa hoặc cắt, các lớp cùng loại phía sau dời sang trái',()=>{
   ripple=!ripple
   gap.setAttribute('aria-pressed',String(ripple))
  })
  gap.setAttribute('aria-pressed','false')
  tool('◆ Mốc','Đặt hoặc bỏ mốc tại đầu phát (M)',marker)
  const menu=element(bar,'div')
  menu.className='ml-menu';menu.popover='auto';menu.id='mlMenu'
  const more=tool('⋯ Thêm','Thêm thao tác',()=>{})
  more.popoverTargetElement=menu
  const items=[['Sao chép','Mod+KeyC',copy],['Cắt','Mod+KeyX',cut],['Dán','Mod+KeyV',paste],['Dán thuộc tính','Mod+Alt+KeyV',pasteLook],['Nhân đôi','Mod+KeyD',duplicate],['Tạo clip ghép','Alt+KeyG',compound.make],['Mở clip ghép','',()=>compound.open(selected)],
   ['Giữ khung hình','',freeze],['Thay tư liệu…','',replace],['Cắt theo nhịp','',beatCut],['Đến mốc tiếp theo','Shift+KeyM',nextMarker],['● Thu âm','',record],['Đặt lại bố cục','',()=>window.Panes?.reset()]]
  for(const [text,combo,run] of items){
   const b=element(menu,'button',text)
   if(combo)element(b,'small',showKey(combo))
   b.onclick=()=>{menu.hidePopover();run()}
   if(run===record)b.dataset.record=1
  }
  menu.addEventListener('beforetoggle',e=>{
   if(e.newState!=='open')return
   const r=more.getBoundingClientRect()
   Object.assign(menu.style,{left:r.left+'px',bottom:innerHeight-r.top+4+'px'})
   menu.querySelector('[data-record]').hidden=!window.VoiceRecorder
  })
  tool('?','Danh sách phím tắt (?)',showHelp)
 }
 for(const [id,n] of [['mlRaise',1],['mlLower',-1]])on(id,()=>change(rows=>{
  const i=rows.indexOf(active())
  if(n>0)put(rows,Moves.raise(rows,i))
  else rows.splice(i-1,0,rows.splice(i,1)[0])
 }))
 function lockLayer(value,cancel=false){
  busy=value
  for(const el of win.querySelectorAll('.ml-main,#mlTimeline,.ml-top>*:not(#mlCancel):not(#mlStatus)'))el.inert=value
  $('mlCancel').hidden=!cancel
 }
 const formats='.mp4,.webm,.mov,.mkv,.png,.jpg,.jpeg,.webp,.wav,.mp3,.ogg,.m4a'
 async function importFiles(files){
  if(busy||picking||!files.length)return
  play(false);lockLayer(true)
  try{
   for(const f of files){
    if(!formats.split(',').includes('.'+f.name.split('.').pop().toLowerCase()))throw Error('Định dạng không hỗ trợ. Chọn LUT ở bảng màu sắc.')
    message('Đang nhập '+f.name)
    addAsset(await upload(f))
   }
  }catch(e){message(Track.friendly(e))}finally{lockLayer(false)}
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
   // Batch export and cut-out never take the range; "Dựng thử" always does, the export dialog has a switch.
   const range=(mode==='preview'||mode==='merge'&&$('rangeOnly').checked)&&exportRange()
   const opt={...d.opt,...Track.output(d.output),...(mode==='batch'?{}:{layers:layers(),multitrack:true}),...(range&&{range}),draft:mode==='preview'}
   const job=await api('run',mode==='cutout'?{mode,id:l.id,offset:l.offset,length:l.duration*l.speed}:{mode,clips:d.clips,opt})
   while(true){
    const r=await progress(job)
    window.resourceProgress?.(r)
    if(r.error)throw Error(r.error)
    if(!r.busy){
     if(mode==='preview'){
      player.src=Projects.route('preview.mp4');player.load();result.showModal();message('Đã dựng bản xem thử.')
     }else if(mode==='cutout'){
      const m={...r.result,enabled:false,name:'Tách nền · '+asset(l.id).name}
      change(()=>{
       d.assets.push(m)
       Object.assign(l,Edits.ownSource(l,m.id),{alpha:true})
       delete l.sticker
      })
     }else message('Đã xuất '+r.result.length+' tệp vào Renders • '+r.result[0])
     break
    }
    message(r.status||'Đang xử lý…')
    await new Promise(ok=>setTimeout(ok,350))
   }
  }catch(e){message(Track.friendly(e))}finally{lockLayer(false);window.resourceProgress?.()}
 }
 on('mlCancel',()=>api('cancel',{}))
 on('mlPreview',()=>runLayers('preview'));on('mlExport',()=>{play(false);openExport(runLayers)});on('mlCut',()=>runLayers('cutout'))
 result.querySelector('button').onclick=()=>result.close()
 result.onclose=()=>{player.pause();player.removeAttribute('src');player.load()}
})()

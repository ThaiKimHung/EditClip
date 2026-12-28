'use strict'
const $=id=>document.getElementById(id),v=$('v'),on=(id,fn)=>$(id).onclick=fn
const blank=()=>({name:'Dự án mới',assets:[],clips:[],opt:{ratio:'16:9',fill:'',lang:'vi',music:'',level:.18}})
let d=blank(),idx=0,historyStack=EditHistory(),busy=false,drag=null,loaded=false,plan=null
const cur=()=>d.clips[idx],asset=id=>d.assets.find(x=>x.id===id),len=c=>c.end-c.start
// len is the length in the source; planOf gives the output timing, after speed and removed gaps.
const planOf=c=>Auto.plan(c,c.auto||d.opt,d.clips.indexOf(c)),outlen=c=>planOf(c).length
const fmt=s=>String(Math.floor(s/60)).padStart(2,'0')+':'+(s%60).toFixed(1).padStart(4,'0')
window.Lang?.own(()=>Lang.names(d))
function status(t){$('status').textContent=t;$('status').title=t}
async function api(path,data){
 if(data instanceof File)window.Lang?.own(()=>[data.name])
 let r=await fetch(path==='projects'||path.includes('?pid=')?path:Projects.route(path),data===undefined?{}:{method:'POST',body:data instanceof File?data:JSON.stringify(data)})
 if(!r.ok)throw Error(await r.text())
 return r.json()
}
function save(){return Projects.save(d)}
function remember(tag){return historyStack.push(d,idx,tag)}
function historyButtons(){$('undo').disabled=!historyStack.length;$('redo').disabled=!historyStack.redoLength}
historyStack.listen(historyButtons)
function refresh(){draw();save()}
// The label under a clip of the timeline: its output length, speed and transition.
function tileLabel(b,c,i){
 const length=outlen(c)
 b.style.width=Math.max(120,Math.min(360,length*12))+'px'
 b.querySelector('small').textContent=fmt(length)+(Ramp.clean(c.ramp)?' · đường cong':Track.speed(c)===1?'':' · '+Track.speed(c)+'×')+(i<d.clips.length-1&&Track.trans(c)?' · ⇄':'')
}
const total=()=>$('total').textContent=d.clips.length+' đoạn   •   '+fmt(d.clips.reduce((s,c)=>s+outlen(c),0))
// How fast the preview plays at output time t. A curve is followed in small steps.
const paceAt=(c,t)=>plan?.ramp?Math.round(plan.ramp.speedAt(t)*50)/50:Track.speed(c)
const rampEditor=RampEditor($('rampEditor'),{
 target:cur,
 get:()=>cur()&&Ramp.clean(cur().ramp),
 remember:tag=>remember(tag&&tag+':'+idx),
 set:points=>{cur().ramp=points;curved()},
 save,
 // The change is taken back, and so is its undo step.
 cancel(points){cur().ramp=points;curved();historyStack.settle(d,idx)}
})
// Shows a changed curve without selecting the clip again, so the playhead stays on its source frame.
function curved(){
 timing();tileLabel($('track').children[idx],cur(),idx);total();rampEditor.draw()
 $('smooth').disabled=!(Track.slowest(cur())<1)
 stylePreview();tick();window.Transcript?.draw()
}
let planned=null
// The curve for the part start to end of clip c, so that each source moment keeps its speed.
function curveFor(next,c){
 if(Ramp.clean(c.ramp)){
  // Cutting a long clip into many parts asks for the same plan each time.
  if(planned?.[0]!==c){planned=[c,planOf(c).ramp];queueMicrotask(()=>planned=null)}
  const {kept,whole}=planned[1]
  const at=x=>x<c.start?(x-c.start)/whole:x>c.end?1+(x-c.end)/whole:kept(x)/whole
  next.ramp=Ramp.slice(c.ramp,at(next.start),at(next.end))
 }
 return next
}
function btn(text,cls,fn){let b=document.createElement('button');b.textContent=text;b.className=cls;b.onclick=fn;b.title=text;return b}
function addClip(m){d.clips.push({id:m.id,start:0,end:m.len,title:'',volume:1,fx:'',lines:[]});idx=d.clips.length-1}
for(const ratio of Object.keys(Track.ratios))$('ratio').add(new Option(ratio,ratio))
for(const [label,list] of Object.entries(Track.transitionGroups)){
 const group=document.createElement('optgroup')
 group.label=label;group.append(...Object.entries(list).map(([id,name])=>new Option(name,id)));$('trans').append(group)
}
for(const id of Track.looks)$('fx').add(new Option(Look.presets[id].label,id))
function resize(){
 let [a,b]=d.opt.ratio.split(':').map(Number),s=$('screen'),w=Math.min(s.clientWidth,s.clientHeight*a/b)
 Object.assign($('frame').style,{width:w+'px',height:w*b/a+'px'})
}
new ResizeObserver(resize).observe($('screen'))
function draw(){
 idx=Math.max(0,Math.min(idx,d.clips.length-1))
 $('project').value=d.name
 $('library').replaceChildren();$('music').replaceChildren(new Option('Không dùng nhạc',''))
 $('count').textContent=d.assets.length
 for(let m of d.assets){
 if(m.lut||m.image||m.alpha&&m.enabled===false)continue
 let b=btn(m.name,'asset',()=>{remember();if(m.video)addClip(m);else d.opt.music=m.id;refresh()})
 if(m.video){let img=new Image();img.src='thumb/'+m.id;b.prepend(img)}
 else{$('music').add(new Option(m.name,m.id));b.prepend('♫ ')}
 $('library').append(b)
 }
 for(let k of ['ratio','level','music','lang'])$(k).value=d.opt[k]
 $('fill').value=Track.fill(d.opt.fill);$('bg').value=Track.bg(d.opt.bg);$('bg').disabled=!!Track.fill(d.opt.fill)
 $('keyword').value=d.opt.keyword??'';$('seconds').value=d.opt.seconds??30
 $('audio').textContent='♫   '+(asset(d.opt.music)?.name||'Chưa chọn nhạc nền')
 $('track').replaceChildren()
 d.clips.forEach((c,i)=>{
 let m=asset(c.id),b=btn((i+1)+'  '+m.name,'clip',()=>select(i))
 b.style.backgroundImage='linear-gradient(#10152955,#0a1826db),url("thumb/'+c.id+'")'
 b.append(document.createElement('small'));tileLabel(b,c,i)
 b.draggable=true;b.ondragstart=()=>drag=i;b.ondragend=()=>drag=null
 b.ondragover=e=>e.preventDefault();b.ondrop=e=>{if(drag===null)return;e.preventDefault();remember();d.clips.splice(i,0,d.clips.splice(drag,1)[0]);idx=i;drag=null;refresh()}
 $('track').append(b)
 })
 total()
 historyButtons()
 select(idx);resize()
 window.Transcript?.draw()
 window.TimelineTabs?.draw()
}
function select(i,play=false){
 v.pause();idx=i;const c=cur()
 $('empty').hidden=!!c;$('params').disabled=!c
 window.CaptionPanel?.sync()
 for(const id of ['split','copy','del','play','seek','export','speech','extract','divide','best','srt'])$(id).disabled=!c
 $('clipname').textContent=c?asset(c.id).name:'Chưa chọn đoạn'
 if(!c){plan=null;v.removeAttribute('src');v.load();const back=$('frame').querySelector('.backdrop');if(back)back.hidden=true;$('subtitle').textContent=$('headline').textContent='';$('time').textContent=$('duration').textContent='00:00.0';$('seek').value=0;return}
 Array.from($('track').children).forEach((b,n)=>b.classList.toggle('selected',i===n))
 $('track').querySelector('.needle')?.remove()
 let bar=document.createElement('span');bar.className='needle';$('track').children[i].append(bar)
 $('track').children[i].scrollIntoView({block:'nearest',inline:'nearest'})
 for(let k of ['start','end','title','volume','fx'])$(k).value=typeof c[k]==='number'?+c[k].toFixed(3):c[k]
 if(v.getAttribute('src')!==LightCopy.src(c.id))v.src=LightCopy.src(c.id)
 v.currentTime=c.start;timing();clipControls()
 if(c.removed)v.currentTime=Track.sourceAt(c,plan,0)
 stylePreview();tick();if(play)v.play().catch(e=>status(Track.friendly(e)))
}
function timing(){
 const c=cur();plan=planOf(c)
 $('seek').max=plan.length;$('duration').textContent=fmt(plan.length)
 $('outlen').textContent='Đoạn này dài '+fmt(plan.length)+' khi xuất'
}
// The light copy of the clip came or went: the same frame, from the other file.
LightCopy.listen(()=>{
 const c=cur();if(!c||v.getAttribute('src')===LightCopy.src(c.id))return
 const t=v.currentTime,playing=!v.paused
 v.src=LightCopy.src(c.id);v.currentTime=t
 if(playing)v.play().catch(()=>{})
})
const framing=()=>Track.show(v,cur(),d.opt,asset(cur().id),v.currentTime,'trackTone')
// Professional grading of the selected clip. Everything moved in one drag is one undo step.
let toning=false
function setTone(t,done){
 const c=cur()
 if(!toning&&JSON.stringify(t)===JSON.stringify(Tone.clean(c.tone)))return
 if(!toning)remember()
 toning=!done
 if(t)c.tone=t;else delete c.tone
 stylePreview()
 if(done)save()
}
const clipTone=ToneEditor($('clipTone'),{value:()=>cur()?.tone,live:t=>setTone(t),commit:t=>setTone(t,true),frame:()=>$('frame')})
// A slider dragged back to where it started ends without a change event.
$('clipTone').addEventListener('pointerdown',()=>toning=false,true)
// The sliders and switches of the selected clip.
function clipControls(){
 const c=cur(),a=c.adj||{},m=asset(c.id)
 $('speed').value=Track.speed(c)
 const curve=!!Ramp.clean(c.ramp)
 $('speedFlat').setAttribute('aria-pressed',String(!curve));$('speedCurve').setAttribute('aria-pressed',String(curve))
 $('speedNumber').hidden=curve;$('rampEditor').hidden=!curve;rampEditor.draw()
 $('smooth').checked=c.smooth===true;$('smooth').disabled=!(Track.slowest(c)<1)
 $('zoom').value=Track.zoom(c);$('zoomText').textContent=Track.zoom(c).toFixed(2)+'×';$('cx').value=Track.cx(c);$('cy').value=Track.cy(c)
 $('rotate').value=Track.rotate(c);$('flip').setAttribute('aria-pressed',String(!!c.flip))
 for(const [k,def] of [['brightness',0],['contrast',1],['saturation',1],['temperature',0]])$(k).value=a[k]??def
 $('skin').value=c.skin??0;clipTone.draw()
 $('steadyOff').hidden=!steadyFrom(c.id)
 if(m.stable)$('steadyLevel').value=m.stable.strength
 const last=idx===d.clips.length-1,t=Track.trans(c)
 $('trans').value=t?.type||'';$('transTime').value=t?.duration??.5
 $('trans').disabled=last;$('transTime').disabled=$('transTry').disabled=last||!t;$('transAll').disabled=last
 // The renderer only follows faces in pictures wider than the frame.
 $('faceNote').hidden=!(Track.follows(c,d.opt)&&m.w/m.h>9/16)
}
function stylePreview(){
 let c=cur();if(!c)return
 v.volume=Math.min(1,c.volume);$('vol').textContent=Math.round(100*c.volume)+'%'
 v.defaultPlaybackRate=v.playbackRate=paceAt(c,plan?.map(v.currentTime)||0)
 framing()
}
function tick(){
 const c=cur();if(!c||!plan)return
 let t=v.currentTime
 window.Transcript?.tick(idx,t)
 // Playback jumps over removed gaps, as the export does.
 const skip=!v.paused&&Track.gapEnd(c,plan,t)
 if(skip){if(skip>=c.end-.012)next();else v.currentTime=skip;return}
 const out=plan.map(t),before=d.clips[idx-1]&&Track.trans(d.clips[idx-1])
 if(plan.ramp){
  const pace=paceAt(c,out)
  if(v.playbackRate!==pace)v.defaultPlaybackRate=v.playbackRate=pace
  rampEditor.playhead(plan.ramp.kept(t)/plan.ramp.whole)
 }
 framing()
 v.parentElement.style.opacity=before&&!v.paused?Math.min(1,out/before.duration):1
 $('seek').value=out;$('time').textContent=fmt(out)
 CaptionStyle.preview($('subtitle'),$('headline'),c,c.lines?.length?plan.clean:[],out,d.opt)
 let bar=$('track').querySelector('.needle');if(bar)bar.style.left=100*Math.min(1,out/plan.length)+'%'
 if(!v.paused&&t>=c.end-.012)next()
}
function next(){if(idx+1<d.clips.length)select(idx+1,true);else v.pause()}
v.onended=next;v.onloadeddata=()=>tick();v.onseeked=()=>{tick();syncMusic()};v.onplay=()=>{syncMusic();$('play').textContent='Ⅱ'};v.onpause=()=>{$('play').textContent='▶';tick()}
v.onerror=()=>{if(cur())status('Không xem trước được định dạng này. Hãy thử MP4 H.264.')}
function loop(){if(!v.paused)tick();requestAnimationFrame(loop)}loop()
$('seek').oninput=()=>{if(cur())v.currentTime=Track.sourceAt(cur(),plan,+$('seek').value)}
on('play',()=>{if(!v.paused)return v.pause();if(v.currentTime>=cur().end-.03||cur().removed&&plan.map(v.currentTime)>=plan.length-.02)v.currentTime=Track.sourceAt(cur(),plan,0);v.play().catch(e=>status(Track.friendly(e)))})
for(let k of ['title','fx','volume','start','end'])$(k).onchange=()=>{
 let c=cur(),val=['start','end','volume'].includes(k)?+$(k).value:$(k).value
 let a={...c,[k]:val}
 if(a.start<0||a.end>asset(c.id).len+.001||len(a)<.05){status('Kiểm tra lại mốc vào và ra');return select(idx)}
 if(a.removed&&Auto.plan(a,a.auto||d.opt).refused){status('Giữa hai mốc này chỉ còn phần đã cắt. Khôi phục trong mục Lời thoại trước.');return select(idx)}
 if(k==='start'||k==='end')curveFor(a,c)
 remember();c[k]=val;if(a.ramp)c.ramp=a.ramp
 if(['title','volume','fx'].includes(k)){stylePreview();tick();save()}else refresh()
}
// Sliders show the change while moving and record one undo step for the whole drag.
function slider(id,set){
 let moving=false
 const apply=()=>{
  if(!moving){remember();moving=true}
  set(cur(),+$(id).value);clipControls();stylePreview()
 }
 $(id).oninput=apply
 // Dragging back to the starting value ends without a change event.
 $(id).onpointerdown=()=>{moving=false}
 $(id).onchange=()=>{if(!moving)apply();moving=false;save()}
}
for(const k of ['zoom','cx','cy'])slider(k,(c,n)=>c[k]=n)
for(const k of ['brightness','contrast','saturation','temperature'])slider(k,(c,n)=>c.adj={...c.adj,[k]:n})
slider('skin',(c,n)=>{if(n)c.skin=n;else delete c.skin})
function edit(fn){remember();fn(cur());refresh()}
$('speed').onchange=()=>edit(c=>c.speed=Track.speed({speed:+$('speed').value}))
// A new curve starts flat at the clip's speed.
on('speedCurve',()=>{if(!Ramp.clean(cur().ramp))edit(c=>c.ramp=Ramp.flat(Track.speed(c)))})
on('speedFlat',()=>{if(cur().ramp)edit(c=>delete c.ramp)})
$('smooth').onchange=()=>edit(c=>c.smooth=$('smooth').checked)
$('rotate').onchange=()=>edit(c=>c.rotate=+$('rotate').value)
on('flip',()=>edit(c=>c.flip=!c.flip))
on('frameReset',()=>edit(c=>{for(const k of ['zoom','cx','cy','rotate','flip'])delete c[k]}))
on('colorReset',()=>edit(c=>{for(const k of ['adj','tone','skin'])delete c[k]}))
on('faceOff',()=>edit(()=>d.opt.face=false))
for(const id of ['trans','transTime'])$(id).onchange=()=>edit(c=>{
 const type=$('trans').value
 if(type)c.trans=Track.trans({trans:{type,duration:$('transTime').value}})
 else delete c.trans
})
on('transAll',()=>{
 const t=Track.trans(cur()),last=d.clips.length-1
 remember()
 // The last clip has nothing to go over into, but keeps what it has for when it is moved.
 d.clips.forEach((c,i)=>{if(i===last)return;if(t)c.trans={...t};else delete c.trans})
 refresh();status(t?'Đã dùng “'+Track.transitions[t.type]+'” cho '+last+' chỗ nối.':'Đã bỏ chuyển cảnh ở '+last+' chỗ nối.')
})
on('transTry',()=>run('preview'))
function saveFile(blob,name){let a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}
on('still',async()=>{
 const c=cur(),t=v.currentTime
 if(v.readyState<2)return status('Chờ video tải xong rồi lưu ảnh.')
 let shot=v
 // The saved picture is never taken from a light copy.
 if(v.getAttribute('src').includes('?proxy=1'))try{shot=await LightCopy.original(c.id,t)}catch(e){return status(Track.friendly(e))}
 Track.still(shot,c,d.opt,asset(c.id),t,Track.output(d.output).resolution,'trackTone').toBlob(blob=>{
  if(!blob)return status('Không lưu được ảnh khung hình.')
  saveFile(blob,d.name+'-khung.jpg');status('Đã lưu ảnh khung hình. Chữ và lớp phủ không nằm trong ảnh.')
 },'image/jpeg',.92)
})
for(let k of ['ratio','fill','bg','level','music','lang'])$(k).onchange=()=>{remember();d.opt[k]=$(k).value;refresh()}
for(const k of ['keyword','seconds'])$(k).onchange=()=>{d.opt[k]=k==='seconds'?+$(k).value:$(k).value;save()}
$('project').onchange=()=>{d.name=$('project').value;save()}
for(const way of ['undo','redo'])on(way,()=>{const step=!busy&&historyStack[way](d,idx);if(step){[d,idx]=step;refresh()}})
on('del',()=>{remember();d.clips.splice(idx,1);refresh()})
on('copy',()=>{remember();d.clips.splice(idx+1,0,structuredClone(cur()));idx++;refresh()})
on('split',()=>{let t=v.currentTime,c=cur();if(t-c.start<.05||c.end-t<.05)return status('Đặt đầu phát bên trong đoạn cần tách')
 const [first,second]=[{...c,end:t},{...c,start:t}].map(part=>curveFor(Auto.within(part),c))
 if(c.removed&&[first,second].some(x=>Auto.plan(x,x.auto||d.opt).refused))return status('Một nửa chỉ còn phần đã cắt. Chọn chỗ tách khác.')
 // The transition stays with the half that still ends at the old cut.
 remember();d.clips.splice(idx+1,0,structuredClone(second));c.end=t;delete c.trans
 if(first.ramp)c.ramp=first.ramp
 if(first.removed)c.removed=first.removed
 else delete c.removed
 idx++;refresh()})
on('clear',()=>Projects.show(true))
on('add',()=>$('files').click())
$('files').onchange=e=>{ingest([...e.target.files]);e.target.value=''}
window.ondragover=e=>e.preventDefault()
window.ondrop=e=>{e.preventDefault();if(e.dataTransfer.files.length)ingest([...e.dataTransfer.files])}
async function ingest(files){
 if(!files.length||busy||!loaded)return
 busy=true;remember();let errors=[]
 for(let f of files){
 if(!/\.(mp4|webm|mov|mkv|mp3|wav|m4a|ogg)$/i.test(f.name)){errors.push(f.name+' • Thêm ảnh hoặc LUT trong Dựng nhiều lớp.');continue}
 try{status('Đang nhập '+f.name);let m=await api('import/'+encodeURIComponent(f.name.split('.').pop()),f)
 m.name=f.name;d.assets.push(m);if(m.video)addClip(m);else d.opt.music=m.id;refresh()
 }catch(e){errors.push(f.name+' • '+Track.friendly(e))}
 }
 busy=false;status(errors.join(' | ')||'Đã nhập '+files.length+' tệp')
}
on('download',()=>{let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(d)],{type:'application/json'}));a.download=d.name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)})
on('open',()=>$('load').click())
$('load').onchange=async e=>{
 try{let obj=JSON.parse(await e.target.files[0].text())
 if(!obj.assets.every(m=>/^[a-f0-9-]{36}\.[a-z0-9]+$/.test(m.id))||!obj.clips.every(c=>obj.assets.some(m=>m.id===c.id)&&len(c)>0&&Array.isArray(c.lines))||!Object.hasOwn(Track.ratios,obj.opt.ratio))throw Error('Tệp dự án sai định dạng')
 await Projects.importCopy(obj)
 }catch(err){status(Track.friendly(err))}e.target.value=''
}
on('folder',()=>api('folder',{}))
for(let k of ['aiTab','editTab'])on(k,()=>{let ai=k==='aiTab';$('edit').hidden=ai;$('auto').hidden=!ai;$('aiTab').classList.toggle('active',ai);$('editTab').classList.toggle('active',!ai)})
// One dialog for the editor and the layer window; exportRun belongs to whichever opened it.
let exportRun
const exportFields={resolution:'hd',fps:'fps',codec:'codec',quality:'quality',format:'format'}
// The in/out range set in the layer window, checked against today's length.
const exportRange=()=>Edits.cleanRange(d.range,d.clips.reduce((s,c)=>s+outlen(c),0))
function exportInfo(){
 const o=Track.output(d.output),video=['mp4','mov','webm'].includes(o.format),layers=!!d.layers?.length
 const range=exportRange(),only=range&&$('rangeOnly').checked
 $('rangeRow').hidden=!range
 if(range)$('rangeText').textContent='Chỉ xuất vùng đã chọn ('+fmt(range.from)+' – '+fmt(range.to)+')'
 const seconds=only?range.to-range.from:d.clips.reduce((s,c)=>s+outlen(c),0),size=Track.estimate(o,d.opt.ratio,seconds)/1048576
 for(const id of ['codec','quality','hd','fps'])$(id).disabled=!video||id==='codec'&&o.format==='webm'
 $('fade').disabled=o.format==='mp3'||o.format==='wav'
 $('exInfo').textContent='Dài '+fmt(seconds)+' • khoảng '+(size<10?size.toFixed(1):Math.round(size))+' MB (ước tính, tùy nội dung)'
 const packed='Video '+o.resolution+'p, '+(o.codec==='hevc'?'H.265':'H.264')+' và âm thanh AAC'
 const notes=[{mp4:packed+'.',mov:packed+', đóng gói MOV.',webm:'Video '+o.resolution+'p, VP9 và âm thanh Opus. Nén lâu hơn MP4.',gif:'Ảnh động rộng 480 px, 12 khung/giây, không tiếng.',mp3:'Âm thanh MP3 192 kbps.',wav:'Âm thanh WAV không nén.'}[o.format]]
 if(o.format==='gif')notes.push(seconds>Track.gifSeconds?'Chỉ lấy '+Track.gifSeconds+' giây đầu.':'Dài tối đa '+Track.gifSeconds+' giây.')
 if(layers)notes.push('“Ghép” gồm các lớp phủ; “Xuất từng đoạn” không gồm lớp phủ.')
 if(layers&&video&&Moves.strays(d.layers).length)notes.push('⚠ Có vùng che hoặc lớp bám nằm trên hiệu ứng động nên có thể lệch khỏi vật. Hãy xem lại lớp đó trong Dựng nhiều lớp.')
 if(only)notes.push('“Xuất từng đoạn” không dùng vùng đã chọn.')
 notes.push('Tệp được lưu trong thư mục Renders.')
 $('exNote').textContent=notes.join(' ')
 $('merge').textContent=(video?'Ghép thành một video':'Ghép thành một tệp')+(layers?' (gồm các lớp)':'')
}
function showOutput(){
 const o=Track.output(d.output)
 for(const [k,id] of Object.entries(exportFields))$(id).value=o[k]
 $('fade').checked=o.fade
}
function openExport(by){
 exportRun=by
 $('rangeOnly').checked=true
 showOutput();exportInfo();$('modal').showModal()
}
function setOutput(patch){
 d.output={...Track.output(d.output),...patch}
 showOutput();exportInfo()
 $('mlResolution').value=d.output.resolution;$('mlFps').value=d.output.fps
 save()
}
for(const [k,id] of Object.entries(exportFields))$(id).onchange=()=>setOutput({[k]:['resolution','fps'].includes(k)?+$(id).value:$(id).value})
$('fade').onchange=()=>setOutput({fade:$('fade').checked})
$('rangeOnly').onchange=exportInfo
for(const b of document.querySelectorAll('[data-preset]'))b.onclick=()=>{
 setOutput(Track.presets[b.dataset.preset])
 if(b.dataset.preset==='social'&&d.opt.ratio!=='9:16')$('exNote').textContent+=' Khung hình đang là '+d.opt.ratio+'; chọn 9:16 ở phần xem trước nếu đăng dọc.'
}
on('export',()=>openExport(run));on('close',()=>$('modal').close())
on('speech',()=>{if(!d.clips.some(c=>c.lines.length)||confirm('Phụ đề hiện có, kể cả chỗ bạn đã sửa, sẽ được thay bằng bản nhận diện mới. Tiếp tục?'))run('speech')})
for(let mode of ['merge','batch'])on(mode,()=>{$('modal').close();exportRun(mode)})
on('cancel',()=>api('cancel',{}))
// The video a steadied copy was made from, when the project still has it.
const steadyFrom=id=>asset(asset(id)?.stable?.id)
// A steadier copy of a video: one made earlier at this strength, else a new one. The layer window uses it too.
async function steady(id,strength,progress){
 const source=steadyFrom(id)||asset(id)
 const made=d.assets.find(m=>m.stable?.id===source.id&&m.stable.strength===strength)
 if(made)return made
 if(!await Projects.flush())throw Error('Chưa lưu được dự án.')
 // Held until this page goes away or the job ends, so that a copy of the tab leaves the job alone.
 let release
 const held=new Promise(ok=>release=ok)
 navigator.locks?.request(steadyMark(),()=>held)
 // Lets this tab, and only this one, find the job again after a reload.
 try{sessionStorage.setItem(steadyMark(),JSON.stringify([source.id,strength]))}catch{}
 try{
  const job=await api('run',{mode:'stabilize',id:source.id,strength}),m=await steadied(progress,job)
  forgetSteady();takeSteady(m)
  return m
 }catch(e){forgetSteady(e);throw e}
 finally{release()}
}
const steadyMark=()=>'lumacut.steady.'+Projects.route('')
// The first tab that receives a finished video takes it. False when another one has.
function takeSteady(m){
 try{
  if(localStorage.getItem(steadyMark())===m.id)return false
  localStorage.setItem(steadyMark(),m.id)
 }catch{}
 return true
}
// A lost connection, which is also how a reload ends the last request, says nothing about the job.
const forgetSteady=e=>{if(!(e instanceof TypeError))try{sessionStorage.removeItem(steadyMark())}catch{}}
// Another tab of the project may start its own job as soon as this one has ended, and only the last one is known.
function sameJob(r,job){
 if(!r.id)throw Error('Dịch vụ đã khởi động lại nên việc này dừng giữa chừng. Hãy chạy lại.')
 if(r.id!==job.id)throw Error('Một tab khác của dự án vừa chạy việc mới nên không nhận được kết quả ở đây. Nếu đang xuất, hãy xem trong thư mục Renders. Nếu không, hãy thử lại.')
}
// Waits for the running job and returns its new video.
async function steadied(progress,job){
 for(;;){
  const r=await api('status')
  // After a reload the job that is found first is the one to wait for.
  sameJob(r,job??=r)
  window.resourceProgress?.(r)
  if(r.error)throw Error(r.error)
  if(!r.busy)return {...r.result,name:'Chống rung · '+(asset(r.result.stable.id)?.name||''),enabled:false}
  progress(r.status||'Đang xử lý…')
  await new Promise(ok=>setTimeout(ok,350))
 }
}
function working(on){
 busy=on;$('cancel').hidden=!on
 if(on)v.pause()
 for(const el of on?document.querySelectorAll('header,main,footer>.bar:first-child,#tracks'):document.querySelectorAll('[inert]'))el.inert=on
}
// After a reload the job still runs or has just ended. Its video joins the project, ready for the same button;
// which clip it was meant for is not known any more.
async function resumeSteady(){
 let mark
 try{mark=JSON.parse(sessionStorage.getItem(steadyMark()))}catch{}
 if(!Array.isArray(mark))return
 // After a reload the lock of the old page is gone within moments. A copy of a tab waits here until that tab is
 // done, or closed.
 const finish=()=>finishSteady(mark)
 return navigator.locks?navigator.locks.request(steadyMark(),finish):finish()
}
async function finishSteady(mark){
 if(busy)return
 try{sessionStorage.removeItem(steadyMark())}catch{}
 const r=await api('status'),made=r.result?.stable
 if(r.mode!=='stabilize'||!r.busy&&!r.error&&(made?.id!==mark[0]||made.strength!==mark[1]))return
 // Another reload has to find it as well.
 if(r.busy)try{sessionStorage.setItem(steadyMark(),JSON.stringify(mark))}catch{}
 working(true)
 try{
  const m=await steadied(status)
  forgetSteady()
  if(!takeSteady(m))return
  if(asset(m.stable.id)&&!asset(m.id)){d.assets.push(m);refresh()}
  $('steadyLevel').value=m.stable.strength
  status('Đã chống rung xong. Chọn đoạn, để nguyên mức rồi bấm “Chống rung đoạn này” để dùng.')
 }catch(e){forgetSteady(e);status(Track.friendly(e))}
 finally{window.resourceProgress?.();working(false)}
}
on('steady',async()=>{
 if(busy)return status('Đang xử lý tác vụ trước')
 const c=cur()
 working(true)
 try{
  const m=await steady(c.id,$('steadyLevel').value,status)
  remember()
  if(!asset(m.id))d.assets.push(m)
  c.id=m.id;refresh()
  status('Đã chống rung đoạn này. Bấm “Dùng lại bản gốc” nếu muốn bỏ.')
 }catch(e){status(Track.friendly(e))}
 finally{window.resourceProgress?.();working(false);$('steady').focus({preventScroll:true})}
})
// Separating voice and music of the selected clip: it is muted and the kept part plays as a sound layer over its time.
async function stemClip(part){
 if(busy)return status('Đang xử lý tác vụ trước')
 const c=cur(),m=asset(c.id),plan=planOf(c),why=Stems.refuse(c,m,plan)
 if(why)return status(why)
 working(true)
 try{
  const made=await Stems.run(c.id,c.start,c.end-c.start,status),i=d.clips.indexOf(c)
  remember()
  d.assets.push(...Stems.assets(made,m.name))
  if(i<0||c.id!==m.id||planOf(c).length!==plan.length){refresh();return status('Đoạn đã thay đổi trong lúc tách. Hai phần tiếng nằm trong kho tư liệu.')}
  const at=d.clips.slice(0,i).reduce((sum,x)=>sum+outlen(x),0)
  ;(d.layers??=[]).push(...Stems.clipSounds(c,made,at,plan.length,part,$('stemRest').checked,()=>crypto.randomUUID()))
  c.volume=0;refresh()
  status('Đã tách tiếng. Nghe trong Dựng nhiều lớp; “Xuất từng đoạn” không gồm tiếng này.')
 }catch(e){status(Track.friendly(e))}
 finally{window.resourceProgress?.();working(false)}
}
on('stemVoice',()=>stemClip('voice'));on('stemBed',()=>stemClip('bed'))
on('steadyOff',()=>{edit(c=>c.id=steadyFrom(c.id).id);$('steady').focus({preventScroll:true})})
async function run(mode){
 if(busy)return status('Đang xử lý tác vụ trước')
 busy=true;$('modal').close();v.pause();$('cancel').hidden=false
 for(let el of document.querySelectorAll('header,main,footer>.bar:first-child,#tracks'))el.inert=true
 try{
 if(!await Projects.flush())return
 // A range is rendered by the layer renderer, also for a project without layers.
 const range=mode==='merge'&&$('rangeOnly').checked&&exportRange()
 const layers=mode==='merge'&&(d.layers?.length||range)?{layers:d.layers||[],multitrack:true,...(range&&{range})}:{}
 await api('run',{mode,clips:d.clips,opt:{...d.opt,...Track.output(d.output),...layers,...(mode==='preview'?{joint:idx}:{})}})
 for(;;){
 let r=await api('status')
 window.resourceProgress?.(r)
 if(r.error)throw Error(r.error)
 if(!r.busy){
 if(mode==='speech'){remember();for(let c of d.clips)c.lines=structuredClone(r.result[c.id].filter(x=>x.e>c.start&&x.s<c.end));refresh();status('Đã nhận diện '+d.clips.reduce((n,c)=>n+c.lines.length,0)+' câu. Kiểm tra lời trước khi xuất.')}
 else if(mode==='preview'){
 const box=$('mlResult'),player=box.querySelector('video')
 player.src=Projects.route('preview.mp4')+'#t='+r.result.at;player.load();box.showModal()
 box.addEventListener('close',()=>$('transTry').focus({preventScroll:true}),{once:true})
 player.play().catch(()=>{});status('Đã dựng chỗ nối để xem thử.')
 }
 else status('Đã xuất '+r.result.length+' tệp vào Renders • '+r.result[0])
 break
 }
 status((r.batch||'')+'   '+r.status);await new Promise(resolve=>setTimeout(resolve,400))
 }
 }catch(e){status(Track.friendly(e))}finally{window.resourceProgress?.();busy=false;$('cancel').hidden=true;document.querySelectorAll('[inert]').forEach(el=>el.inert=false);if(mode==='preview'&&!$('mlResult').open)$('transTry').focus({preventScroll:true})}
}
function replaceCuts(cuts){cuts=cuts.filter(c=>!c.removed||!Auto.plan(c,c.auto||d.opt).refused);if(!cuts.length)return status('Không tìm thấy câu phù hợp. Kiểm tra phụ đề và từ khóa.');remember();d.clips=cuts;idx=0;refresh();status('Đã tạo '+cuts.length+' đoạn • Có thể hoàn tác bằng ↶')}
// Only the part that still ends at the old cut keeps its transition.
function portion(c,start,end){const {trans,...rest}=c;return curveFor(Auto.within({...rest,...(trans&&end>c.end-.05?{trans}:{}),start,end,lines:structuredClone(c.lines.filter(x=>x.s<end&&x.e>start))}),c)}
on('extract',()=>{let q=$('keyword').value.trim().toLocaleLowerCase();if(!q)return status('Nhập từ khóa trước')
 replaceCuts(d.clips.flatMap(c=>c.lines.filter(x=>x.t.toLocaleLowerCase().includes(q)).map(x=>portion(c,Math.max(c.start,x.s-.15),Math.min(c.end,x.e+.15))).filter(x=>len(x)>.05)))})
on('divide',()=>{let n=+$('seconds').value;if(n<1||!isFinite(n))return status('Thời lượng tối thiểu là 1 giây')
 let cuts=[];for(let c of d.clips)for(let t=c.start;t<c.end-.04;t+=n){let end=Math.min(c.end,t+n);cuts.push(portion(c,t,c.end-end<.05?c.end:end));if(c.end-end<.05)break}replaceCuts(cuts)})
setInterval(()=>api('ping').catch(()=>status('Mất kết nối. Mở lại Mo-Web.cmd.')),30000)
// Nothing can be edited until the project has arrived, or what was typed would be lost.
const editor=document.querySelectorAll('header,main,footer')
for(const el of editor)el.inert=true
Projects.load().then(x=>{if(x)d=x;draw();loaded=true;for(const el of editor)el.inert=false;window.Panes?.restore();return resumeSteady()}).catch(e=>status(Track.friendly(e)))


const bg=new Audio()
bg.loop=true
v.addEventListener('pause',()=>bg.pause())
function syncMusic(){
 cancelAnimationFrame(bg.frame)
 if(!d.opt.music||v.paused||!cur()){bg.pause();return}
 let m=asset(d.opt.music);if(!m)return
 if(bg.getAttribute('src')!=='file/'+m.id)bg.src='file/'+m.id
 const sum=list=>list.reduce((s,c)=>s+outlen(c),0),before=sum(d.clips.slice(0,idx)),total=sum(d.clips)
 const time=()=>before+(plan?.map(v.currentTime)||0)
 bg.currentTime=time()%m.len
 // A fading music needs its volume updated while it plays.
 const volume=()=>{
  bg.volume=window.Sound?Sound.musicGain(d.opt,time(),total):+d.opt.level
  if(d.opt.musicFade&&!v.paused&&cur())bg.frame=requestAnimationFrame(volume)
 }
 volume()
 bg.play().catch(()=>{})
}
on('best',()=>{
 const n=+$('seconds').value
 if(!(n>=1))return status('Chọn độ dài ít nhất một giây')
 let cuts=[]
 for(const c of d.clips){
 let best=0,pick=null
 for(let i=0;i<c.lines.length;i++){
 const a=Math.max(c.start,Math.min(c.end-n,c.lines[i].s-.12)),b=Math.min(c.end,a+n)
 let unique=new Set(),score=0
 for(let j=i;j<c.lines.length&&c.lines[j].s<b;j++){
 const x=c.lines[j],weight=Math.max(0,Math.min(x.e,b)-Math.max(a,x.s))/(x.e-x.s)
 for(const word of x.t.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]){
 score+=weight*(unique.has(word)?.25:1);unique.add(word)
 }
 }
 if(score>best){best=score;pick=portion(c,a,b)}
 }
 if(pick)cuts.push(pick)
 }
 if(!cuts.length)return status('Tạo phụ đề trước để phân tích mật độ lời nói.')
 replaceCuts(cuts)
})

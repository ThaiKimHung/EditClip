'use strict'
const $=id=>document.getElementById(id),on=(id,fn)=>$(id).onclick=fn,v=$('preview')
const controls=['lang','seconds','focus','count','min','ratio','hd','fill','subs','instant','face','headline','speaker','karaoke','captionStyle','silence','fillers','fillerList','pauseSec','zoom','zoomPct','roll','rollSec','sfx','sfxLevel','tone']
const blank=()=>({name:'Dự án mới',assets:[],clips:[],opt:{ratio:'16:9',fill:'',level:.18,music:'',lang:'vi'},studio:{items:[],opt:{}}})
let project=blank(),state=project.studio,current=0,busy=false
for(const {id,name} of CaptionStyle.presets)$('captionStyle').add(new Option(name,id))
const selected=()=>state.items.filter(x=>x.selected),asset=id=>project.assets.find(m=>m.id===id),videos=()=>project.assets.filter(x=>x.video&&!x.image&&!x.roll&&x.enabled!==false),active=()=>state.items[current]
const stamp=t=>new Date(Math.max(0,t)*1000).toISOString().slice(t>=3600?11:14,19)
const el=(tag,text,cls='')=>{let x=document.createElement(tag);x.textContent=text;x.className=cls;return x}
const num=(id,min,max)=>Math.min(max,Math.max(min,Math.round(Number($(id).value)||0)))
window.Lang?.own(()=>Lang.names(project))
async function api(route,data){
 if(data instanceof File)window.Lang?.own(()=>[data.name])
 const r=await fetch(route==='projects'?route:Projects.route(route),data===undefined?{}:{method:'POST',body:data instanceof File?data:JSON.stringify(data)})
 if(!r.ok)throw Error(await r.text())
 return r.json()
}
function notice(message){$('notice').hidden=!message;$('msg').textContent=message||''}
function lock(value,cancel=false){
 $('openStudio').disabled=value
 busy=value;$('work').inert=value;$('reset').disabled=value;$('openProjects').disabled=value;$('editor').inert=value;$('cancel').hidden=!cancel
 $('notice').classList.toggle('run',value);if(value)v.pause()
}
function save(){return Projects.save(project)}
// Older projects and presets keep fill as true or false.
function setControls(opt){
 for(const k of controls)if(k in opt)$(k)[$(k).type==='checkbox'?'checked':'value']=k==='fill'?Track.fill(opt[k]):opt[k]
}
function settings(){
 for(let k of controls)state.opt[k]=$(k).type==='checkbox'?$(k).checked:$(k).value
 state.opt.count=num('count',1,30);state.opt.min=num('min',0,100)
 for(const [k,a,b] of [['pauseSec',.25,4],['zoomPct',4,30],['rollSec',.5,6],['sfxLevel',0,35]]){
 state.opt[k]=Math.min(b,Math.max(a,+$(k).value||0));$(k).value=state.opt[k]
 }
 state.opt.rolls=project.assets.filter(m=>m.roll).map(({id,name,len,tags})=>({id,name,len,tags}))
 $('count').value=state.opt.count;$('min').value=state.opt.min
 $('face').disabled=!Track.covers(state.opt.fill)||state.opt.ratio!=='9:16'
 $('speaker').disabled=$('face').disabled||!state.opt.face
 $('captionStyle').disabled=!state.opt.subs
 // A ready-made style brings its own highlight colour.
 $('karaoke').disabled=!state.opt.subs||!!state.opt.captionStyle
 $('go').textContent=state.opt.instant?'✦  Phân tích và tự xuất':'✦  Phân tích & chấm điểm'
}
function sources(){
 const box=$('sources');box.replaceChildren()
 for(const m of project.assets.filter(m=>m.video&&!m.image&&!m.roll)){
 const row=el('label','','source row'),check=el('input',''),img=new Image(),name=el('span',m.name)
 check.type='checkbox';check.checked=m.enabled!==false
 check.onchange=()=>{m.enabled=check.checked;sources();save()}
 img.src='thumb/'+m.id;name.append(el('small',stamp(m.len)+'  ·  '+m.w+' × '+m.h))
 row.append(check,img,name);box.append(row)
 }
 $('total').textContent=videos().length+' video';$('drop').hidden=!!box.childElementCount
 $('enqueue').disabled=$('go').disabled=!videos().length
 renderRolls()
}
async function ingest(files,roll=false){
 if(busy||!files.length)return
 lock(true);let errors=[]
 try{
 for(const [i,f] of files.entries()){
 notice('Nhập video '+(i+1)+' / '+files.length+'  ·  '+f.name)
 try{
 const ext=f.name.split('.').pop().toLowerCase()
 if(!['mp4','mov','webm','mkv'].includes(ext))throw Error('Định dạng chưa hỗ trợ')
 const m=await api('import/'+ext,f)
 if(!m.video)throw Error('Không có hình')
 project.assets.push({...m,name:f.name,roll});if(roll)$('roll').checked=true
 settings();sources();await save()
 }catch(e){errors.push(f.name+' • '+Track.friendly(e))}
 }
 notice(errors.join(' / ')||(state.items.length?'Đã thêm nguồn. Phân tích lại để cập nhật các cảnh bên dưới.':''))
 }finally{lock(false)}
}
for(const k of ['add','drop'])on(k,()=>$('files').click())
$('files').onchange=e=>{ingest([...e.target.files]);e.target.value=''}
document.ondragover=e=>{e.preventDefault();document.body.classList.add('drag')}
document.ondragleave=()=>document.body.classList.remove('drag')
document.ondrop=e=>{e.preventDefault();document.body.classList.remove('drag');ingest([...e.dataTransfer.files])}
function count(){
 const n=selected().length
 $('picked').textContent=n+' / '+state.items.length+' cảnh đã chọn'
 $('send').disabled=$('export').disabled=!n
}
function cards(){
 $('review').hidden=!state.items.length;$('num').textContent=state.items.length+' cảnh'
 let list=$('cards');list.replaceChildren()
 state.items.forEach((x,i)=>{
 const card=el('article','','card'),check=el('input',''),score=el('span',x.score,'ring'),body=el('div','')
 check.type='checkbox';check.checked=x.selected;check.title='Chọn để xuất';check.onclick=e=>e.stopPropagation()
 check.onchange=()=>{x.selected=check.checked;count();save()}
 score.style.setProperty('--pct',x.score+'%');score.append(el('small','/ 100'))
 body.append(el('small',stamp(x.start)+' – '+stamp(x.end)+'   ·   '+asset(x.id).name),el('strong',x.title),el('p',x.why.join('  ·  ')))
 card.append(check,body,score);card.tabIndex=0;card.onclick=()=>show(i);card.onkeydown=e=>{if(e.key==='Enter')show(i)}
 card.classList.toggle('current',i===current);list.append(card)
 });count()
}
function tracking(){return state.opt.face&&Track.covers(state.opt.fill)&&state.opt.ratio==='9:16'}
for(const mode of ['story','post','cut'])on(mode+'Tab',()=>{
 for(const x of ['story','post','cut']){
 $(x+'Pane').hidden=x!==mode
 $(x+'Tab').classList.toggle('chosen',x===mode)
 }
})
$('storyTab').classList.add('chosen')
function moments(c){
 const box=$('moments');box.replaceChildren()
 for(const [key,label] of [['opening','Mở đầu'],['peak','Cao trào'],['ending','Kết thúc']]){
 const x=c.story?.[key]
 if(!x||x.e<=c.start||x.s>=c.end)continue
 const b=el('button','','moment'),a=Math.max(c.start,x.s)
 b.append(el('small','▶  '+label+'  ·  '+stamp(a)+' – '+stamp(Math.min(c.end,x.e))+' · nguồn'),el('span',x.text))
 b.onclick=()=>{v.currentTime=a;v.play().catch(e=>notice(Track.friendly(e)))}
 box.append(b)
 }
 if(!box.childElementCount)box.append(el('p','Chưa đủ lời thoại để xác định điểm nhấn.'))
}
// Saves shortly after typing stops, so a crash cannot lose what has not been blurred yet.
let typing
function typed(){clearTimeout(typing);typing=setTimeout(save,1000)}
for(const k of ['description','hashtags'])$(k).oninput=()=>{active()[k]=$(k).value;typed()}
for(const k of ['description','hashtags'])$(k).onchange=()=>save()
on('copyPost',async()=>{
 const c=active()
 try{await navigator.clipboard.writeText([c.title,c.description,c.hashtags].filter(Boolean).join('\n\n'))
 $('copyPost').textContent='Đã sao chép ✓';setTimeout(()=>$('copyPost').textContent='Sao chép bài đăng',1600)}
 catch{notice('Trình duyệt chặn sao chép. Bạn có thể tải nội dung sau khi xuất.')}
})
function updateTitle(){
 const c=active();if(!c)return
 $('clipTitle').value=c.title
 $('description').value=c.description||'';$('hashtags').value=c.hashtags||''
 const choices=c.choices||[c.title]
 $('writer').textContent=c.title===choices[0]&&c.writer==='Qwen'?'· Qwen':choices.includes(c.title)?'· Gợi ý':'· Đã sửa'
 $('variants').replaceChildren()
 choices.forEach((s,i)=>{
 const b=el('button',i===0&&c.writer==='Qwen'?'✦ AI':'Gợi ý '+(i+1),c.title===s?'chosen':'')
 b.title=s;b.onclick=()=>{c.title=s;cards();updateTitle();tick();save()};$('variants').append(b)
 })
}
$('clipTitle').oninput=()=>{const c=active();c.title=$('clipTitle').value;tick();cards();typed()}
$('clipTitle').onchange=()=>{updateTitle();save()}
function fit(){
 let [a,b]=state.opt.ratio.split(':').map(Number),s=$('screen')
 s.style.aspectRatio=a+'/'+b;s.style.width='min(100%, '+(36*a/b)+'vh)'
 v.style.objectFit=Track.covers(state.opt.fill)?'cover':'contain'
 const track=active()?.track
 $('tracking').textContent=tracking()?(track?.hits?'● Bám mặt · '+track.hits+' / '+track.offsets.length+' mẫu có mặt':track?'Không thấy mặt rõ · Căn giữa':'Căn giữa · Phân tích lại để xem đường bám mặt'):'Khung hình cố định'
 if(tracking()&&state.opt.speaker&&track?.rate===5)$('tracking').textContent+=' · Phân tích lại để bám người nói'
 if(tracking()&&state.opt.speaker&&track?.multi)$('tracking').textContent+=track.evidence?' · '+track.switches+' lần đổi người':' · Chưa rõ người nói'
 $('headlineText').style.fontSize=(6*Math.min(1,b/a))+'cqw'
 Review.layout();editInfo();$('subtitle').style.fontSize=(5*Math.min(1,b/a))+'cqw';tick()
}
function show(i){
 const c=state.items[i];if(!c)return
 current=i;v.pause();updateTitle();moments(c);Review.describe(c)
 ;[...$('cards').children].forEach((node,k)=>node.classList.toggle('current',k===i))
 if(v.getAttribute('src')!=='file/'+c.id)v.src='file/'+c.id
 v.currentTime=c.start
 $('seek').max=c.end-c.start
 $('start').value=+c.start.toFixed(3);$('end').value=+c.end.toFixed(3)
 $('score').textContent=Object.entries(c.points).map(([k,n])=>k+' '+n).join('  ·  ')
 $('lines').replaceChildren()
 for(let l of c.lines){
 let inp=el('input','');inp.value=l.t;inp.title=stamp(l.s)
 inp.onfocus=()=>{v.currentTime=Math.max(l.s,c.start)}
 inp.onchange=()=>{l.t=inp.value;Review.describe(c);editInfo();save();tick()}
 $('lines').append(inp)
 }
 fit()
}
function tick(){
 const c=active();if(!c)return
 const t=v.currentTime
 Review.limit(t)
 // Parts removed in the transcript are jumped over, as in the export.
 const skip=!v.paused&&c.removed&&Track.gapEnd(c,Auto.plan(c,state.opt),t)
 if(skip)return v.currentTime=Math.min(skip,c.end)
 if(t>=c.end&&!v.paused)v.pause()
 $('clock').textContent=stamp(t)+' / '+stamp(c.end);$('seek').value=t-c.start
 const track=c.track
 let pos=.5
 if(tracking()&&track?.offsets?.length){
 const pts=!state.opt.speaker&&track.neutral?track.neutral:track.offsets,u=Math.min(pts.length-1,Math.max(0,(t-track.start)*track.rate)),k=Math.floor(u)
 pos=pts[k]+((pts[k+1]??pts[k])-pts[k])*(u-k)
 }
 Track.behind($('blurBack'),v,state.opt);Review.split(c);v.style.objectPosition=pos*100+'% 50%'
 $('headlineText').textContent=state.opt.headline&&t<c.start+3?c.title:''
 CaptionStyle.preview($('subtitle'),null,{karaoke:state.opt.karaoke},state.opt.subs?c.lines:[],t,state.opt)
}
// The browser delivers the first picture only once the player is on screen, long after 'loadeddata'.
if(v.requestVideoFrameCallback)v.requestVideoFrameCallback(function shown(){if(v.paused)tick();v.requestVideoFrameCallback(shown)})
v.onseeked=tick;v.onplay=()=>{$('play').textContent='Ⅱ';function loop(){tick();if(!v.paused)requestAnimationFrame(loop)}loop()}
v.onpause=()=>$('play').textContent='▶'
on('play',()=>{if(!v.paused)return v.pause();if(v.currentTime>=active().end-.05||v.currentTime<active().start)v.currentTime=active().start;v.play().catch(e=>notice(Track.friendly(e)))})
$('seek').oninput=()=>v.currentTime=active().start+ +$('seek').value
for(let k of ['start','end'])$(k).onchange=()=>{
 let c=active(),a=+$('start').value,b=+$('end').value
 if(a<0||b>asset(c.id).len+.001||b-a<.1){notice('Mốc cắt phải nằm trong video và dài ít nhất 0,1 giây.');show(current);return}
 c.start=a;c.end=b;c.reorder=[];delete c.cover;cards();show(current);save();notice('Đã sửa mốc. Điểm và phụ đề dựa trên đoạn AI chọn ban đầu.')
}
function mark(flag){
 state.items.forEach(x=>x.selected=flag===null?x.score>=state.opt.min:flag)
 cards();save()
}
for(let k of controls)$(k).onchange=()=>{$('preset').value='';settings();if(k==='min')mark(null);fit();save()}
on('all',()=>mark(true));on('none',()=>mark(false));on('threshold',()=>mark(null))
function cuts(){
 return selected().map(c=>({quiet:c.quiet,keep:c.keep,removed:c.removed,auto:structuredClone(state.opt),id:c.id,splitScreen:!!c.splitScreen,visualRolls:c.visualRolls,topic:c.topic,topicStart:c.topicStart,topicEnd:c.topicEnd,signals:c.signals,standalone:c.standalone,points:c.points,source:asset(c.id).name,score:c.score,caption:c.title,description:c.description,hashtags:c.hashtags,story:c.story,karaoke:state.opt.karaoke,why:c.why,transcript:c.lines,start:c.start,end:c.end,volume:1,choices:c.choices,writer:c.title===c.choices?.[0]&&c.writer==='Qwen'?'Qwen':c.choices?.includes(c.title)?'excerpt':'manual',track:c.track&&(!state.opt.speaker&&c.track.neutral?{...c.track,offsets:c.track.neutral}:c.track),headlineSeconds:3,title:state.opt.headline?c.title:'',fx:'',lines:state.opt.subs?c.lines:[]}))
}
function results(){
 const r=state.last;$('done').hidden=!r
 if(!r)return
 $('doneTitle').textContent='Đã xuất '+r.names.length+' video · '+(r.gpu?r.encoder||'NVIDIA NVENC':'CPU')
 $('posts').hidden=!r.posts;if(r.posts)$('posts').href='get/'+r.posts
 $('zip').hidden=!r.archive;if(r.archive)$('zip').href='get/'+r.archive
 $('downloads').replaceChildren()
 for(const name of r.names){const a=el('a',name+' ↓');a.href='get/'+name;$('downloads').append(a)}
}
async function run(mode,resume=false){
 if(busy)return
 settings()
 const opt={...state.opt,viral:true,previewIndex:Math.max(0,selected().indexOf(active()))},clips=mode==='viral'?videos().map(m=>({id:m.id})):mode==='preview'?[Auto.clip(active(),opt,asset(active().id).name)]:cuts()
 if(!resume&&opt.roll&&!opt.rolls.length)return notice('Thêm video B-roll hoặc bỏ chọn Tự chèn B-roll.')
 if(!clips.length&&!resume)return notice('Chọn ít nhất một video hoặc cảnh.')
 lock(true,true);notice('Đang chuẩn bị…');$('notice').scrollIntoView({block:'nearest'})
 let auto=false
 try{
 if(!resume){if(!await save())return;await api('run',{mode,opt,clips})}
 for(;;){
 const r=await api('status')
 window.resourceProgress?.(r)
 if(r.error)throw Error(r.error)
 if(!r.busy){
 if(mode==='preview'){
 $('rendered').src=Projects.route('preview.mp4');$('rendered').load();$('renderModal').showModal();notice('Bản dựng thử đã sẵn sàng.')
 }else if(mode==='viral'){
 state.items=r.result.items;current=0;state.last=null;results()
 mark(null);show(0)
 auto=opt.instant&&selected().length>0&&!r.result.warnings.length
 notice(r.result.warnings.join(' / ')||(!selected().length?'Chưa có cảnh đạt ngưỡng. Bạn có thể chọn thủ công hoặc hạ điểm.':'Đã phân tích xong • '+selected().length+' cảnh đạt ngưỡng.'))
 $('review').scrollIntoView()
 }else{
 state.last=r.result;results();await save();notice('Đã lưu MP4 trong thư mục Renders.');$('done').scrollIntoView()
 }
 break
 }
 notice((r.batch?'Video '+r.batch+'  ·  ':'')+r.status)
 await new Promise(ok=>setTimeout(ok,450))
 }
 }catch(e){notice(Track.friendly(e));$("notice").scrollIntoView()}finally{window.resourceProgress?.();lock(false)}
 if(auto)await run('batch')
}
on('go',()=>run('viral'));on('export',()=>run('batch'));on('cancel',()=>api('cancel',{}))
on('folder',()=>api('folder',{}))
on('shutdown',async()=>{
 if(busy||!confirm('Dừng LumaCut trên máy? Để mở lại, chạy Mo-Web.cmd.'))return
 if(!await Projects.flush())return
 try{await api('shutdown',{})}catch(e){return notice(Track.friendly(e))}
 clearInterval(heartbeat);lock(true);notice('Đã dừng web. Mở Mo-Web.cmd để khởi động lại.')
})
on('send',async()=>{
 // Leaves the button off once the clips are saved: the page is about to change.
 $('send').disabled=true
 const {clips,opt}=project
 const look=CaptionStyle.handover(state.opt,project)
 project.clips=[...clips,...cuts()];project.opt={...opt,ratio:state.opt.ratio,fill:Track.fill(state.opt.fill),face:state.opt.face,speaker:state.opt.speaker,lang:state.opt.lang,...look}
 if(await save())return Projects.navigate(Projects.route('editor'))
 // Nothing was handed over, so a second click must not add the clips twice.
 project.clips=clips;project.opt=opt;$('send').disabled=false
})
on('reset',()=>Projects.show(true))

async function start(){
 lock(true)
 try{
 project=await Projects.load()||blank();state=project.studio??=blank().studio
 setControls(state.opt)
 settings();sources();cards();show(0);results()
 const job=await api('status')
 lock(false)
 if(job.busy&&['viral','batch','preview'].includes(job.mode))await run(job.mode,true)
 }catch(e){notice(Track.friendly(e));lock(false)}
}
const heartbeat=setInterval(()=>api('ping').catch(()=>notice('Mất kết nối. Mở lại Mo-Web.cmd.')),30000)

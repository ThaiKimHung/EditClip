'use strict'
const $=id=>document.getElementById(id),v=$('v'),on=(id,fn)=>$(id).onclick=fn
const blank=()=>({name:'Dự án mới',assets:[],clips:[],opt:{ratio:'16:9',fill:'',lang:'vi',music:'',level:.18}})
let d=blank(),idx=0,historyStack=[],busy=false,drag=null
const cur=()=>d.clips[idx],asset=id=>d.assets.find(x=>x.id===id),len=c=>c.end-c.start
const fmt=s=>String(Math.floor(s/60)).padStart(2,'0')+':'+(s%60).toFixed(1).padStart(4,'0')
function status(t){$('status').textContent=t;$('status').title=t}
async function api(path,data){
 let r=await fetch(path==='projects'||path.includes('?pid=')?path:Projects.route(path),data===undefined?{}:{method:'POST',body:data instanceof File?data:JSON.stringify(data)})
 if(!r.ok)throw Error(await r.text())
 return r.json()
}
function save(){return Projects.save(d)}
function remember(){historyStack.push([structuredClone(d),idx]);if(historyStack.length>25)historyStack.shift()}
function refresh(){draw();save()}
function btn(text,cls,fn){let b=document.createElement('button');b.textContent=text;b.className=cls;b.onclick=fn;b.title=text;return b}
function addClip(m){d.clips.push({id:m.id,start:0,end:m.len,title:'',volume:1,fx:'',lines:[]});idx=d.clips.length-1}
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
 if(m.lut||m.image||m.alpha)continue
 let b=btn(m.name,'asset',()=>{remember();if(m.video)addClip(m);else d.opt.music=m.id;refresh()})
 if(m.video){let img=new Image();img.src='thumb/'+m.id;b.prepend(img)}
 else{$('music').add(new Option(m.name,m.id));b.prepend('♫ ')}
 $('library').append(b)
 }
 for(let k of ['ratio','fill','level','music','lang'])$(k).value=d.opt[k]
 $('audio').textContent='♫   '+(asset(d.opt.music)?.name||'Chưa chọn nhạc nền')
 $('track').replaceChildren()
 d.clips.forEach((c,i)=>{
 let m=asset(c.id),b=btn((i+1)+'  '+m.name,'clip',()=>select(i))
 b.style.width=Math.max(120,Math.min(360,len(c)*12))+'px'
 b.style.backgroundImage='linear-gradient(#10152955,#0a1826db),url("thumb/'+c.id+'")'
 let tag=document.createElement('small');tag.textContent=fmt(len(c));b.append(tag)
 b.draggable=true;b.ondragstart=()=>drag=i;b.ondragend=()=>drag=null
 b.ondragover=e=>e.preventDefault();b.ondrop=e=>{if(drag===null)return;e.preventDefault();remember();d.clips.splice(i,0,d.clips.splice(drag,1)[0]);idx=i;drag=null;refresh()}
 $('track').append(b)
 })
 $('total').textContent=d.clips.length+' đoạn   •   '+fmt(d.clips.reduce((s,c)=>s+len(c),0))
 $('undo').disabled=!historyStack.length
 select(idx);resize()
}
function select(i,play=false){
 v.pause();idx=i;const c=cur()
 $('empty').hidden=!!c;$('params').disabled=!c
 $('lines').replaceChildren()
 for(const id of ['split','copy','del','play','seek','export','speech','extract','divide','best','srt'])$(id).disabled=!c
 $('clipname').textContent=c?asset(c.id).name:'Chưa chọn đoạn'
 if(!c){v.removeAttribute('src');v.load();$('subtitle').textContent=$('headline').textContent='';$('time').textContent=$('duration').textContent='00:00.0';$('seek').value=0;return}
 Array.from($('track').children).forEach((b,n)=>b.classList.toggle('selected',i===n))
 $('track').querySelector('.needle')?.remove()
 let bar=document.createElement('span');bar.className='needle';$('track').children[i].append(bar)
 $('track').children[i].scrollIntoView({block:'nearest',inline:'nearest'})
 for(let k of ['start','end','title','volume','fx'])$(k).value=typeof c[k]==='number'?+c[k].toFixed(3):c[k]
 if(v.getAttribute('src')!=='file/'+c.id)v.src='file/'+c.id
 v.currentTime=c.start;$('seek').max=len(c);$('duration').textContent=fmt(len(c))
 for(let line of c.lines.filter(x=>x.e>c.start&&x.s<c.end)){
 let input=document.createElement('input');input.value=line.t;input.title=fmt(line.s)+' – '+fmt(line.e)
 input.onfocus=()=>{v.currentTime=Math.max(c.start,line.s)}
 input.onchange=()=>{remember();line.t=input.value;save();tick();$('undo').disabled=false}
 $('lines').append(input)
 }
 stylePreview();tick();if(play)v.play().catch(e=>status(e.message))
}
function stylePreview(){
 let c=cur();if(!c)return
 v.volume=c.volume;$('vol').textContent=Math.round(100*c.volume)+'%'
 $('headline').textContent=c.title
 v.style.objectFit=d.opt.fill?'cover':'contain'
 v.style.filter=({mono:'grayscale(1)',warm:'sepia(.22)',bold:'saturate(1.35) contrast(1.1)'})[c.fx]||'none'
}
function tick(){
 const c=cur();if(!c)return
 let t=v.currentTime
 $('headline').textContent=t<c.start+(c.headlineSeconds||Infinity)?c.title:''
 let pos=.5
 if(d.opt.face&&d.opt.ratio==='9:16'&&d.opt.fill&&c.track?.offsets.length){
 let pts=c.track.offsets,u=Math.min(pts.length-1,Math.max(0,(t-c.track.start)*c.track.rate)),k=Math.floor(u)
 pos=pts[k]+((pts[k+1]??pts[k])-pts[k])*(u-k)
 }
 v.style.objectPosition=100*pos+'% 50%'
 $('seek').value=t-c.start;$('time').textContent=fmt(Math.max(0,t-c.start))
 Words.preview($('subtitle'),c.lines,t,c.karaoke)
 let bar=$('track').querySelector('.needle');if(bar)bar.style.left=100*Math.min(1,Math.max(0,(t-c.start)/len(c)))+'%'
 if(!v.paused&&t>=c.end-.012)next()
}
function next(){if(idx+1<d.clips.length)select(idx+1,true);else v.pause()}
v.onended=next;v.onseeked=()=>{tick();syncMusic()};v.onplay=()=>{syncMusic();$('play').textContent='Ⅱ'};v.onpause=()=>$('play').textContent='▶'
v.onerror=()=>{if(cur())status('Không xem trước được định dạng này. Hãy thử MP4 H.264.')}
function loop(){if(!v.paused)tick();requestAnimationFrame(loop)}loop()
$('seek').oninput=()=>{if(cur())v.currentTime=cur().start+ +$('seek').value}
on('play',()=>{if(!v.paused)return v.pause();if(v.currentTime>=cur().end-.03)v.currentTime=cur().start;v.play().catch(e=>status(e.message))})
for(let k of ['title','fx','volume','start','end'])$(k).onchange=()=>{
 let c=cur(),val=['start','end','volume'].includes(k)?+$(k).value:$(k).value
 let a={...c,[k]:val}
 if(a.start<0||a.end>asset(c.id).len+.001||len(a)<.05){status('Kiểm tra lại mốc vào và ra');return select(idx)}
 remember();c[k]=val;if(['title','volume','fx'].includes(k)){stylePreview();save();$('undo').disabled=false}else refresh()
}
for(let k of ['ratio','fill','level','music','lang'])$(k).onchange=()=>{remember();d.opt[k]=$(k).value;refresh()}
$('project').onchange=()=>{d.name=$('project').value;save()}
on('undo',()=>{if(historyStack.length){[d,idx]=historyStack.pop();refresh()}})
on('del',()=>{remember();d.clips.splice(idx,1);refresh()})
on('copy',()=>{remember();d.clips.splice(idx+1,0,structuredClone(cur()));idx++;refresh()})
on('split',()=>{let t=v.currentTime,c=cur();if(t-c.start<.05||c.end-t<.05)return status('Đặt đầu phát bên trong đoạn cần tách')
 remember();d.clips.splice(idx+1,0,{...structuredClone(c),start:t});c.end=t;idx++;refresh()})
on('clear',()=>Projects.show(true))
on('add',()=>$('files').click())
$('files').onchange=e=>{ingest([...e.target.files]);e.target.value=''}
window.ondragover=e=>e.preventDefault()
window.ondrop=e=>{e.preventDefault();if(e.dataTransfer.files.length)ingest([...e.dataTransfer.files])}
async function ingest(files){
 if(!files.length||busy)return
 busy=true;remember();let errors=[]
 for(let f of files){
 if(!/\.(mp4|webm|mov|mkv|mp3|wav|m4a|ogg)$/i.test(f.name)){errors.push(f.name+' • Thêm ảnh hoặc LUT trong Dựng nhiều lớp.');continue}
 try{status('Đang nhập '+f.name);let m=await api('import/'+encodeURIComponent(f.name.split('.').pop()),f)
 m.name=f.name;d.assets.push(m);if(m.video)addClip(m);else d.opt.music=m.id;refresh()
 }catch(e){errors.push(f.name+' • '+e.message)}
 }
 busy=false;status(errors.join(' | ')||'Đã nhập '+files.length+' tệp')
}
on('download',()=>{let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(d)],{type:'application/json'}));a.download=d.name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)})
on('open',()=>$('load').click())
$('load').onchange=async e=>{
 try{let obj=JSON.parse(await e.target.files[0].text())
 if(!obj.assets.every(m=>/^[a-f0-9-]{36}\.[a-z0-9]+$/.test(m.id))||!obj.clips.every(c=>obj.assets.some(m=>m.id===c.id)&&len(c)>0&&Array.isArray(c.lines))||!['16:9','9:16','1:1'].includes(obj.opt.ratio))throw Error('Tệp dự án sai định dạng')
 await Projects.importCopy(obj)
 }catch(err){status(err.message)}e.target.value=''
}
on('folder',()=>api('folder',{}))
for(let k of ['aiTab','editTab'])on(k,()=>{let ai=k==='aiTab';$('edit').hidden=ai;$('auto').hidden=!ai;$('aiTab').classList.toggle('active',ai);$('editTab').classList.toggle('active',!ai)})
on('export',()=>d.layers?.length?$('multi').click():$('modal').showModal());on('close',()=>$('modal').close())
for(let mode of ['speech','merge','batch'])on(mode,()=>run(mode))
on('cancel',()=>api('cancel',{}))
async function run(mode){
 if(busy)return status('Đang xử lý tác vụ trước')
 busy=true;$('modal').close();v.pause();$('cancel').hidden=false
 for(let el of document.querySelectorAll('header,main,footer>.bar:first-child,#tracks'))el.inert=true
 try{
 if(!await Projects.flush())return
 await api('run',{mode,clips:d.clips,opt:{...d.opt,resolution:+$('hd').value||720,fps:+$('fps').value,fade:$('fade').checked}})
 for(;;){
 let r=await api('status')
 window.resourceProgress?.(r)
 if(r.error)throw Error(r.error)
 if(!r.busy){
 if(mode==='speech'){remember();for(let c of d.clips)c.lines=structuredClone(r.result[c.id].filter(x=>x.e>c.start&&x.s<c.end));refresh();status('Đã nhận diện '+d.clips.reduce((n,c)=>n+c.lines.length,0)+' câu. Kiểm tra lời trước khi xuất.')}
 else status('Đã xuất '+r.result.length+' video vào Renders • '+r.result[0])
 break
 }
 status((r.batch||'')+'   '+r.status);await new Promise(resolve=>setTimeout(resolve,400))
 }
 }catch(e){status(e.message)}finally{window.resourceProgress?.();busy=false;$('cancel').hidden=true;document.querySelectorAll('[inert]').forEach(el=>el.inert=false)}
}
function replaceCuts(cuts){if(!cuts.length)return status('Không tìm thấy câu phù hợp. Kiểm tra phụ đề và từ khóa.');remember();d.clips=cuts;idx=0;refresh();status('Đã tạo '+cuts.length+' đoạn • Có thể hoàn tác bằng ↶')}
function portion(c,start,end){return {...c,start,end,lines:structuredClone(c.lines.filter(x=>x.s<end&&x.e>start))}}
on('extract',()=>{let q=$('keyword').value.trim().toLocaleLowerCase();if(!q)return status('Nhập từ khóa trước')
 replaceCuts(d.clips.flatMap(c=>c.lines.filter(x=>x.t.toLocaleLowerCase().includes(q)).map(x=>portion(c,Math.max(c.start,x.s-.15),Math.min(c.end,x.e+.15))).filter(x=>len(x)>.05)))})
on('divide',()=>{let n=+$('seconds').value;if(n<1||!isFinite(n))return status('Thời lượng tối thiểu là 1 giây')
 let cuts=[];for(let c of d.clips)for(let t=c.start;t<c.end-.04;t+=n){let end=Math.min(c.end,t+n);cuts.push(portion(c,t,c.end-end<.05?c.end:end));if(c.end-end<.05)break}replaceCuts(cuts)})
setInterval(()=>api('ping').catch(()=>status('Mất kết nối. Mở lại Mo-Web.cmd.')),30000)
Projects.load().then(x=>{if(x)d=x;draw()}).catch(e=>status(e.message))


const bg=new Audio()
bg.loop=true
v.addEventListener('pause',()=>bg.pause())
function syncMusic(){
 cancelAnimationFrame(bg.frame)
 if(!d.opt.music||v.paused||!cur()){bg.pause();return}
 let m=asset(d.opt.music);if(!m)return
 if(bg.getAttribute('src')!=='file/'+m.id)bg.src='file/'+m.id
 const sum=list=>list.reduce((s,c)=>s+len(c),0),before=sum(d.clips.slice(0,idx)),total=sum(d.clips)
 const time=()=>before+Math.max(0,v.currentTime-cur().start)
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
on('srt',()=>{
 let offset=0,lines=[]
 const stamp=t=>new Date(Math.round(t*1000)).toISOString().slice(11,23).replace('.',',')
 for(let c of d.clips){
 const plan=Auto.plan(c,c.auto||{})
 for(let x of plan.clean){
 if(x.s<x.e&&x.t)lines.push((lines.length+1)+'\r\n'+stamp(offset+x.s)+' --> '+stamp(offset+x.e)+'\r\n'+x.t+'\r\n')
 }
 offset+=plan.length
 }
 if(!lines.length)return status('Chưa có phụ đề.')
 let a=document.createElement('a');a.download=d.name+'.srt';a.href=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/plain'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
})

'use strict'
// "Lời thoại": the words of the whole timeline. Removing words removes their part of the video (c.removed).
;(()=>{
 const node=typeof module!=='undefined'
 const Words=node?require('../shared/words.js'):window.Words
 const Auto=node?require('../shared/auto.js'):window.Auto
 // Shortest pause shown as a chip, and the sound kept next to a word when a cut ends in a pause.
 const PAUSE=.5,PAD=.08

 // Silent stretches of the clip: between words, before the first, after the last, and those measured in the sound.
 function silences(c,words){
  const out=[]
  let last=c.start
  for(const w of words){
   if(w.s>last)out.push([last,w.s])
   last=Math.max(last,w.e)
  }
  if(c.end>last)out.push([last,c.end])
  for(const q of Array.isArray(c.quiet)?c.quiet:[])out.push([Math.max(c.start,q?.[0]),Math.min(c.end,q?.[1])])
  return Auto.ranges(out,Infinity)
 }
 // The same captions as the planner uses: a clip with captions switched off still has its transcript.
 const captions=c=>c.lines?.length?c.lines:c.transcript||[]
 // Words and pauses of one clip in order. A line whose word times no longer match its text is one unit.
 function units(c){
  const words=[]
  for(const line of [...captions(c)].sort((a,b)=>a.s-b.s)){
   const tokens=Words.split(line)
   if(!tokens.length)continue
   const timed=line.times?.length===tokens.length&&line.times.every((t,i)=>t>=(i?line.times[i-1]:line.s-.05)&&t<=line.e)
   for(const t of timed?tokens:[{word:line.t.trim(),s:line.s,e:line.e,whole:true}])
    if(Math.min(t.e,c.end)-Math.max(t.s,c.start)>.05)words.push({s:t.s,e:t.e,text:t.word,...(t.whole&&{whole:true})})
  }
  if(!words.length)return []
  const pauses=silences(c,words).filter(([s,e])=>e-s>=PAUSE-1e-6).map(([s,e])=>({s,e,pause:true}))
  return [...words,...pauses].sort((a,b)=>a.s-b.s||!!a.pause-!!b.pause)
 }
 // A pause cut keeps a little air on both sides, except at the ends of the clip.
 const quietCut=(c,s,e)=>fit(c,s<=c.start+.001?c.start:s+PAD,e>=c.end-.001?c.end:e-PAD)
 // Anything shorter than three frames could vanish when rounded to frames.
 function fit(c,s,e){
  if(e-s<.1){const m=(s+e)/2;s=m-.05;e=m+.05}
  return [Math.max(c.start,s),Math.min(c.end,e)]
 }
 // The source range that removes units i to j: each end sits in the pause next to it, at most PAD from the word.
 function bounds(c,list,i,j){
  const first=list[i],last=list[j]
  const word=(from,way)=>{for(let k=from+way;list[k];k+=way)if(!list[k].pause)return list[k]}
  let s,e
  if(first.pause)s=quietCut(c,first.s,first.e)[0]
  else{
   const p=word(i,-1)
   s=p?Math.min(first.s,Math.max((p.e+first.s)/2,first.s-PAD)):first.s-PAD
   if(!p&&s-c.start<.07)s=c.start
  }
  if(last.pause)e=quietCut(c,last.s,last.e)[1]
  else{
   const n=word(j,1)
   e=n?n.s<=last.e?n.s:Math.min((last.e+n.s)/2,last.e+PAD):last.e+PAD
   if(!n&&c.end-e<.07)e=c.end
  }
  return fit(c,s,e)
 }
 // removed: sorted ranges.
 const struck=(u,removed)=>u.pause?Auto.gone(removed,(u.s+u.e)/2,(u.s+u.e)/2):Auto.gone(removed,u.s,u.e)
 // Joins new cuts to the old ones; `left` counts those that no longer fit in the clip's limit.
 function add(own,cuts){
  const all=Auto.ranges([...own||[],...cuts],Infinity)
  if(all.length<=Auto.MAX)return {removed:all,left:0}
  let removed=Auto.ranges(own),left=0
  for(const r of cuts){
   const next=Auto.ranges([...removed,r],Infinity)
   if(next.length>Auto.MAX)left++
   else removed=next
  }
  return {removed,left}
 }
 const restore=(own,[s,e])=>Auto.ranges(own).flatMap(([a,b])=>b<=s||a>=e?[[a,b]]:[[a,s],[e,b]].filter(([x,y])=>y-x>.07))
 const plain=t=>String(t).toLowerCase().normalize('NFC').replace(/[^\p{L}\d]+/gu,' ').trim()
 const fillerList='ừm, ờ, ờm, à ừ, um, uh, uhm, erm'
 function fillers(c,list,words){
  const wanted=new Set(String(words??fillerList).split(',').map(plain).filter(Boolean)),removed=Auto.ranges(c.removed),out=[]
  const at=list.map((u,i)=>i).filter(i=>!list[i].pause&&!struck(list[i],removed))
  for(let i=0;i<at.length;i++){
   for(let size=Math.min(4,at.length-i);size;size--){
    const chunk=at.slice(i,i+size)
    // A phrase must not jump over a word that is already cut.
    if(list.slice(chunk[0],chunk.at(-1)+1).filter(u=>!u.pause).length!==size)continue
    if(!wanted.has(plain(chunk.map(k=>list[k].text).join(' '))))continue
    out.push(bounds(c,list,chunk[0],chunk.at(-1)))
    i+=size-1;break
   }
  }
  return out
 }
 function pauses(c,list,min){
  const removed=Auto.ranges(c.removed)
  return silences(c,list.filter(u=>!u.pause)).filter(([s,e])=>e-s>=min-1e-6&&!struck({s,e,pause:true},removed)).map(([s,e])=>quietCut(c,s,e))
 }
 if(node){module.exports={units,bounds,struck,add,restore,fillers,pauses};return}

 // Words are never translated (lang.js), so what is said about them is translated here.
 const shown=text=>window.Lang?.t(text)??text
 const make=(tag,text='',cls='')=>{const x=document.createElement(tag);x.textContent=text;if(cls)x.className=cls;if(tag==='button')x.type='button';return x}
 const number=n=>n.toFixed(1).replace('.',',')
 const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')

 const tab=make('button','Lời thoại')
 tab.id='textTab'
 $('aiTab').before(tab)
 const panel=make('div','','tr')
 panel.id='transcript';panel.hidden=true
 panel.innerHTML=`<div class="tr-empty" hidden><p></p><button type="button" class="primary wide">Tạo phụ đề toàn bộ</button></div>
 <div class="tr-search"><input type="search" id="trFind" aria-label="Tìm trong lời thoại" placeholder="Tìm trong lời thoại…"><button type="button" id="trPrev" aria-label="Kết quả trước" title="Kết quả trước">↑</button><button type="button" id="trNext" aria-label="Kết quả sau" title="Kết quả sau">↓</button><small id="trFound" role="status"></small></div>
 <div class="tr-actions"><button type="button" id="trCut" title="Cắt đoạn này (Delete)">Cắt đoạn này</button><button type="button" id="trBack">Khôi phục</button><button type="button" id="trClip">Tạo clip từ đoạn chọn</button></div>
 <details class="group" id="trBatch"><summary>Cắt hàng loạt</summary>
 <button type="button" class="wide" id="trFillers">Cắt mọi từ đệm</button>
 <label>Khoảng lặng dài hơn (giây)<input type="number" id="trMin" min="0.5" max="10" step="0.1" value="1"></label>
 <button type="button" class="wide" id="trPauses">Cắt khoảng lặng</button></details>
 <div id="trText" tabindex="0" role="listbox" aria-multiselectable="true" aria-label="Lời thoại" aria-describedby="trHelp"></div>
 <small id="trHelp">Bấm một từ để xem tại đó. Kéo hoặc Shift + mũi tên để chọn, Delete để cắt. Khi xem trước, chỗ cắt có thể hơi khựng; tệp xuất thì liền.</small>
 <p id="trLive" role="status" aria-live="polite"></p>`
 $('auto').after(panel)
 const side=panel.parentElement,box=$('trText'),empty=panel.querySelector('.tr-empty')

 // groups: one per clip. flat: every unit of the timeline, in order.
 let groups=[],flat=[],anchor=-1,focus=-1,range=[0,-1],now=null,serial=0,hits=[],hit=-1,dragging=false,dragged=false,held=0

 const open=()=>!panel.hidden
 function show(on){
  panel.hidden=!on
  side.classList.toggle('reading',on);side.parentElement.classList.toggle('reading',on)
  tab.classList.toggle('active',on)
  if(!on)return
  $('edit').hidden=$('auto').hidden=true
  for(const id of ['editTab','aiTab'])$(id).classList.remove('active')
  draw();resize()
 }
 tab.onclick=()=>show(true)
 for(const id of ['editTab','aiTab'])$(id).addEventListener('click',()=>show(false))
 empty.querySelector('button').onclick=()=>$('speech').click()

 function build(c,key){
  const root=make('div','','tr-clip'),head=make('div','','tr-head'),items=[],paragraphs=[]
  root.setAttribute('role','group')
  head.setAttribute('aria-hidden','true')
  root.append(head)
  let para,count=0
  for(const u of units(c)){
   if(!para||count>=40){
    para=make('div','','tr-para');para.setAttribute('role','presentation')
    const time=make('span','','tr-time');time.setAttribute('aria-hidden','true')
    para.append(time);root.append(para)
    paragraphs.push({time,s:u.s});count=0
   }
   const label=u.pause?'Khoảng lặng '+number(u.e-u.s)+' giây':u.text
   const span=make('span',u.pause?'['+number(u.e-u.s)+' s]':u.text,'tr-u'+(u.pause?' tr-pause':u.whole?' tr-whole':''))
   span.id='tru'+ ++serial
   span.setAttribute('role','option');span.setAttribute('aria-selected','false')
   if(u.pause)span.setAttribute('aria-label',label)
   if(u.whole)span.title=shown('Câu này đã sửa nên chỉ cắt được cả câu.')
   para.append(span,' ')
   items.push({u,el:span,label,state:''})
   // A long pause ends the paragraph.
   count=u.pause&&u.e-u.s>=1?40:count+1
  }
  if(!items.length)root.append(make('p','Đoạn này chưa có lời thoại.'))
  return {key,root,head,items,paragraphs}
 }
 function draw(){
  if(!open())return
  const clips=d.clips
  let before=0
  const next=clips.map((c,k)=>{
   const key=JSON.stringify([c.id,c.start,c.end,captions(c).map(l=>[l.s,l.e,l.t,l.times]),c.quiet])
   const group=groups[k]?.key===key?groups[k]:build(c,key)
   const plan=planOf(c),removed=Auto.ranges(c.removed),gaps=plan.gaps.map(g=>[c.start+g.a/30,c.start+g.b/30])
   const title='Đoạn '+(k+1)+' · '+(asset(c.id)?.name||'')
   group.root.setAttribute('aria-label',title)
   const head=title+' · '+clock(before)
   if(group.head.textContent!==head)group.head.textContent=head
   for(const p of group.paragraphs){
    const text=clock(before+plan.map(p.s))
    if(p.time.textContent!==text)p.time.textContent=text
   }
   for(const item of group.items){
    const state=struck(item.u,removed)?'cut':struck(item.u,gaps)?'auto':''
    if(state===item.state)continue
    item.state=state
    item.el.classList.toggle('tr-cut',state==='cut');item.el.classList.toggle('tr-auto',state==='auto')
    if(state)item.el.setAttribute('aria-label',(item.u.pause?shown(item.label):item.label)+shown(state==='cut'?', đã cắt':', tự cắt khi xuất'))
    else if(item.u.pause)item.el.setAttribute('aria-label',item.label)
    else item.el.removeAttribute('aria-label')
   }
   before+=plan.length
   return group
  })
  if(next.length!==groups.length||next.some((g,k)=>g!==groups[k])){
   const top=box.scrollTop
   box.replaceChildren(...next.map(g=>g.root))
   box.scrollTop=top
   for(const item of flat){
    item.el.classList.remove('tr-sel','tr-now','tr-focus','tr-hit')
    item.el.setAttribute('aria-selected','false')
   }
   groups=next;flat=[];now=null;hits=[];hit=-1;range=[0,-1]
   groups.forEach((g,k)=>g.items.forEach((item,j)=>{
    item.k=k;item.j=j;item.at=flat.length;item.el.dataset.i=flat.length;flat.push(item)
   }))
   choose(Math.min(anchor,flat.length-1),Math.min(focus,flat.length-1))
   $('trFound').textContent=''
  }
  const words=flat.length>0
  empty.hidden=words&&groups.every(g=>g.items.length)
  empty.querySelector('p').textContent=!clips.length?'Thêm video vào timeline trước.':words?'Có đoạn chưa có lời thoại. Nhận diện giọng nói để cắt video theo chữ.':'Chưa có lời thoại. Nhận diện giọng nói rồi cắt video bằng cách xóa chữ.'
  empty.querySelector('button').hidden=!clips.length
  for(const x of panel.querySelectorAll('.tr-search,.tr-actions,#trBatch,#trText,#trHelp'))x.hidden=!words
  buttons();batch()
  if(cur()&&plan)tick(idx,v.currentTime)
 }

 // Selection: from the anchor to the focused unit.
 const selected=()=>flat.slice(range[0],range[1]+1)
 function choose(a,f){
  flat[focus]?.el.classList.remove('tr-focus')
  anchor=a;focus=f
  const next=a<0||f<0?[0,-1]:[Math.min(a,f),Math.max(a,f)]
  const mark=(i,on)=>{flat[i]?.el.classList.toggle('tr-sel',on);flat[i]?.el.setAttribute('aria-selected',String(on))}
  for(let i=range[0];i<=range[1];i++)if(i<next[0]||i>next[1])mark(i,false)
  for(let i=next[0];i<=next[1];i++)if(i<range[0]||i>range[1]||!flat[i].el.classList.contains('tr-sel'))mark(i,true)
  range=next
  const at=flat[focus]
  if(at){at.el.classList.add('tr-focus');box.setAttribute('aria-activedescendant',at.el.id)}
  else box.removeAttribute('aria-activedescendant')
  buttons()
 }
 function buttons(){
  const rows=selected()
  $('trCut').disabled=!rows.some(x=>x.state!=='cut')
  $('trBack').disabled=!rows.some(x=>x.state==='cut')
  $('trClip').disabled=!rows.some(x=>!x.u.pause)||rows[0].k!==rows.at(-1).k
 }
 const reveal=item=>item.el.scrollIntoView({block:'nearest',inline:'nearest'})
 function seek(item){
  const c=d.clips[item.k]
  if(idx!==item.k)select(item.k)
  v.currentTime=Math.max(c.start,Math.min(c.end-.01,item.u.s+.001))
 }
 // The word being heard. Called for every frame while playing, so only a change touches the page.
 function tick(k,t){
  if(!open())return
  const items=groups[k]?.items||[]
  let lo=0,hi=items.length
  while(lo<hi){const m=(lo+hi)>>1;if(items[m].u.s<=t+.01)lo=m+1;else hi=m}
  const item=items[lo-1]||null
  if(item===now)return
  now?.el.classList.remove('tr-now')
  now=item
  if(!item)return
  item.el.classList.add('tr-now')
  if(!v.paused&&Date.now()>held)reveal(item)
 }
 // Following the playback stops for a while when the reader moves the list.
 for(const type of ['wheel','touchmove','pointerdown','keydown'])box.addEventListener(type,()=>held=Date.now()+4000,{passive:true})

 const unit=e=>e.target.closest?.('.tr-u')
 box.addEventListener('pointerdown',e=>{
  const target=unit(e)
  if(!target||e.button)return
  e.preventDefault();box.focus({preventScroll:true})
  const i=+target.dataset.i
  dragging=true;dragged=e.shiftKey
  choose(e.shiftKey&&anchor>=0?anchor:i,i)
 })
 box.addEventListener('pointermove',e=>{
  if(!dragging)return
  if(!(e.buttons&1))return dragging=false
  const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('.tr-u')
  const i=target&&box.contains(target)?+target.dataset.i:focus
  if(i!==focus){dragged=true;choose(anchor,i)}
 })
 window.addEventListener('pointerup',()=>{
  if(dragging&&!dragged&&flat[focus])seek(flat[focus])
  dragging=false
 })
 // The nearest unit on the line above or below.
 function row(way){
  const from=flat[focus].el.getBoundingClientRect()
  let best=focus,top=null,far=Infinity
  for(let i=focus+way;flat[i];i+=way){
   const r=flat[i].el.getBoundingClientRect()
   if(top===null){if(Math.abs(r.top-from.top)<r.height/2)continue;top=r.top}
   else if(Math.abs(r.top-top)>=r.height/2)break
   if(Math.abs(r.left-from.left)<far){far=Math.abs(r.left-from.left);best=i}
  }
  return best
 }
 box.addEventListener('keydown',e=>{
  if(!flat.length||e.altKey)return
  const mod=e.ctrlKey||e.metaKey
  if(mod&&e.code!=='KeyA')return
  const to=i=>{
   choose(e.shiftKey&&anchor>=0?anchor:i,i)
   reveal(flat[i])
  }
  const step=way=>to(focus<0?now?.at??0:Math.max(0,Math.min(flat.length-1,focus+way)))
  if(mod){choose(0,flat.length-1)}
  else if(e.key==='ArrowLeft')step(-1)
  else if(e.key==='ArrowRight')step(1)
  else if(e.key==='ArrowUp'||e.key==='ArrowDown')focus<0?step(0):to(row(e.key==='ArrowUp'?-1:1))
  else if(e.key==='Home')to(0)
  else if(e.key==='End')to(flat.length-1)
  else if(e.key==='Delete'||e.key==='Backspace')cut()
  else if(e.key==='Enter'){if(flat[focus])seek(flat[focus])}
  else if(e.key==='Escape')choose(focus,focus)
  else return
  // The arrows must not also move the playhead.
  e.preventDefault();e.stopPropagation()
 })
 box.addEventListener('focus',()=>{if(focus<0&&flat.length){const i=now?.at??0;choose(i,i)}})

 function say(text){
  $('trLive').textContent=''
  $('trLive').textContent=text
  status(text)
 }
 const planned=c=>Auto.plan(c,c.auto||d.opt,d.clips.indexOf(c))
 // What a change of the removed ranges would give, without making it. make(c,items) returns the new list.
 function preview(make){
  const out={changes:[],saved:0,left:0,refused:false}
  d.clips.forEach((c,k)=>{
   const made=make(c,groups[k]?.items||[],k)
   if(!made)return
   const next={...c,removed:made.removed},result=planned(next)
   if(result.refused){out.refused=true;return}
   out.saved+=planOf(c).length-result.length
   out.left+=made.left||0
   out.changes.push({k,removed:made.removed,count:made.count})
  })
  return out
 }
 function apply(changes,k,time){
  remember()
  for(const x of changes){
   const c=d.clips[x.k]
   if(x.removed.length)c.removed=x.removed
   else delete c.removed
  }
  idx=k
  refresh()
  // Stay where the change was made instead of at the start of the clip.
  const c=cur()
  v.currentTime=Track.sourceAt(c,plan,plan.map(Math.max(c.start,time)))
 }
 function cutSelection(back){
  const rows=selected()
  if(!rows.length)return
  let start,words=0,quiet=0
  const result=preview((c,items,k)=>{
   const own=rows.filter(x=>x.k===k)
   if(!own.some(x=>(x.state==='cut')===back))return
   const list=items.map(x=>x.u),first=own[0],last=own.at(-1)
   let [s,e]=bounds(c,list,first.j,last.j)
   // Restoring also takes back what a cut reached of the units themselves.
   if(back){s=Math.min(s,first.u.s);e=Math.max(e,last.u.e)}
   start??={k,s}
   for(const x of own)if((x.state==='cut')===back)x.u.pause?quiet++:words++
   return back?{removed:restore(c.removed,[s,e])}:add(c.removed,[[s,e]])
  })
  if(result.refused)return say('Không thể cắt hết cả đoạn. Muốn bỏ đoạn này, hãy bấm Xóa trên timeline.')
  if(result.left)return say('Đoạn này đã đủ '+Auto.MAX+' chỗ cắt. Hãy tách đoạn rồi cắt tiếp.')
  if(!result.changes.length)return
  apply(result.changes,start.k,start.s)
  const what=[words&&words+' từ',quiet&&quiet+' khoảng lặng'].filter(Boolean).join(' và ')
  say((back?'Đã khôi phục ':'Đã cắt ')+what+(back?'':', ngắn đi '+number(result.saved)+' giây')+'.')
 }
 const cut=()=>{if(selected().some(x=>x.state!=='cut'))cutSelection(false)}

 const batches={
  trFillers:{name:()=>'Cắt mọi từ đệm',find:(c,list)=>fillers(c,list,d.opt.fillerList),none:'Không còn từ đệm nào.'},
  trPauses:{name:()=>'Cắt khoảng lặng dài hơn '+number(minimum())+' giây',find:(c,list)=>pauses(c,list,minimum()),none:'Không còn khoảng lặng dài như vậy.'}
 }
 // Not below the shortest chip, so that every batch cut can be seen and restored.
 const minimum=()=>Math.max(PAUSE,Math.min(10,+$('trMin').value||1))
 const bulk=find=>preview((c,items)=>{
  const cuts=find(c,items.map(x=>x.u))
  if(!cuts.length)return
  const made=add(c.removed,cuts)
  return {...made,count:cuts.length-made.left}
 })
 // The buttons show what they would save before anything is cut.
 function batch(){
  if(!open()||!$('trBatch').open)return
  for(const [id,{name,find}] of Object.entries(batches)){
   const result=bulk(find),count=result.changes.reduce((s,x)=>s+x.count,0)
   $(id).textContent=name()+(count?' ('+count+' chỗ, ngắn đi '+number(result.saved)+' giây)':' (không có)')
   $(id).disabled=!count
  }
 }
 for(const [id,{find,none}] of Object.entries(batches))$(id).onclick=()=>{
  box.focus({preventScroll:true})
  const result=bulk(find),count=result.changes.reduce((s,x)=>s+x.count,0)
  if(!count)return say(result.refused?'Cắt như vậy sẽ mất cả đoạn.':none)
  apply(result.changes,idx,cur().start)
  say('Đã cắt '+count+' chỗ, ngắn đi '+number(result.saved)+' giây.'+
   (result.left?' Mỗi đoạn tối đa '+Auto.MAX+' chỗ cắt, còn '+result.left+' chỗ chưa cắt.':'')+
   (result.refused?' Có đoạn được giữ nguyên vì cắt sẽ mất cả đoạn.':''))
 }
 $('trBatch').ontoggle=batch
 $('trMin').oninput=batch

 function newClip(){
  const rows=selected()
  if(!rows.length||rows[0].k!==rows.at(-1).k)return
  const k=rows[0].k,c=d.clips[k],[s,e]=bounds(c,groups[k].items.map(x=>x.u),rows[0].j,rows.at(-1).j)
  const made=portion(c,s,e)
  if(planned(made).refused)return say('Đoạn chọn đã bị cắt hết. Khôi phục trước khi tạo clip.')
  remember()
  d.clips.splice(k+1,0,made);idx=k+1
  choose(-1,-1)
  refresh()
  say('Đã tạo đoạn '+(k+2)+' từ phần đã chọn.')
 }
 // A button may disable itself by what it does, so the keyboard goes back to the text.
 const then=fn=>()=>{fn();box.focus({preventScroll:true})}
 $('trCut').onclick=then(cut)
 $('trBack').onclick=then(()=>cutSelection(true))
 $('trClip').onclick=then(newClip)

 // Searching without accents finds accented words too.
 const bare=t=>t.normalize('NFD').replace(/\p{M}/gu,'').replaceAll('đ','d')
 function search(){
  for(const [a,b] of hits)for(let i=a;i<=b;i++)flat[i]?.el.classList.remove('tr-hit')
  hits=[];hit=-1
  let query=plain($('trFind').value)
  if(!query){$('trFound').textContent='';return}
  const fold=query===bare(query)?bare:t=>t,starts=[],at=[]
  let text=''
  for(const item of flat)if(!item.u.pause){
   const word=fold(plain(item.u.text))
   if(!word)continue
   starts.push(text.length);at.push(item.at);text+=word+' '
  }
  const index=pos=>{
   let lo=0,hi=starts.length
   while(lo<hi){const m=(lo+hi)>>1;if(starts[m]<=pos)lo=m+1;else hi=m}
   return at[lo-1]
  }
  for(let pos=text.indexOf(query);pos>=0;pos=text.indexOf(query,pos+query.length))hits.push([index(pos),index(pos+query.length-1)])
  for(const [a,b] of hits)for(let i=a;i<=b;i++)flat[i].el.classList.add('tr-hit')
  if(!hits.length){$('trFound').textContent='Không thấy';return}
  const from=Math.max(0,hits.findIndex(([a])=>a>=focus))
  go(from)
 }
 function go(n){
  if(!hits.length)return
  hit=(n+hits.length)%hits.length
  const [a,b]=hits[hit]
  choose(a,b)
  flat[a].el.scrollIntoView({block:'center'})
  held=Date.now()+4000
  $('trFound').textContent=(hit+1)+'/'+hits.length
 }
 $('trFind').oninput=search
 $('trFind').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();hits.length?go(hit+(e.shiftKey?-1:1)):search()}}
 $('trPrev').onclick=()=>go(hit-1)
 $('trNext').onclick=()=>go(hit+1)

 window.Transcript={draw,tick}
})()

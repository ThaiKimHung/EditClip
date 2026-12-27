'use strict'
// Draggable dividers of the editor and the layer window. A size is a CSS variable on the page, kept per project.
;window.Panes=(()=>{
 const one=s=>document.querySelector(s),root=document.documentElement
 const main=one('main'),library=one('main>aside'),settings=one('main>aside.right'),footer=one('footer')
 const stack=one('#layersWindow .ml-main'),adds=one('#layersWindow .ml-left'),inspector=one('#mlInspector'),timeline=one('#mlTimeline')
 // way: which pointer direction makes the panel larger. The largest size leaves the middle its own room.
 const pane=(name,label,panel,host,axis,way,min,most)=>({name,label,panel,host,axis,way,min,max:()=>Math.round(Math.max(min,most()))})
 const list=[
  pane(()=>'--pane-left','Độ rộng kho tư liệu',library,main,'x',1,180,()=>Math.min(460,main.clientWidth-settings.offsetWidth-360)),
  // The wider panel of the transcript has a size of its own.
  pane(()=>main.classList.contains('reading')?'--pane-read':'--pane-right','Độ rộng bảng điều chỉnh',settings,main,'x',-1,240,()=>Math.min(620,main.clientWidth-library.offsetWidth-360)),
  pane(()=>'--pane-foot','Chiều cao timeline',footer,footer,'y',-1,200,()=>Math.min(520,innerHeight-main.offsetTop-326)),
  pane(()=>'--pane-mlleft','Độ rộng cột thêm lớp',adds,stack,'x',1,170,()=>Math.min(380,stack.clientWidth-inspector.offsetWidth-302)),
  pane(()=>'--pane-mlright','Độ rộng bảng thuộc tính',inspector,stack,'x',-1,240,()=>Math.min(520,stack.clientWidth-adds.offsetWidth-302)),
  pane(()=>'--pane-timeline','Chiều cao timeline của các lớp',timeline,stack,'y',-1,140,()=>innerHeight-one('.ml-top').offsetHeight-250)
 ]
 const variables=['--pane-left','--pane-right','--pane-read','--pane-foot','--pane-mlleft','--pane-mlright','--pane-timeline']
 let saved={},key
 const size=p=>p.axis==='x'?p.panel.offsetWidth:p.panel.offsetHeight
 // Applies the kept sizes within today's limits. A smaller window does not overwrite them.
 function update(){
  for(const p of list){
   const name=p.name()
   if(name in saved&&p.panel.offsetWidth)root.style.setProperty(name,Math.round(Math.max(p.min,Math.min(saved[name],p.max())))+'px')
  }
  for(const p of list){
   if(!p.panel.offsetWidth)continue
   if(p.axis==='x')p.el.style.left=p.panel.offsetLeft+(p.way>0?p.panel.offsetWidth:0)+'px'
   for(const [attr,value] of [['aria-valuemin',p.min],['aria-valuemax',p.max()],['aria-valuenow',size(p)]])p.el.setAttribute(attr,value)
  }
 }
 function store(){
  if(key)try{localStorage.setItem(key,JSON.stringify(saved))}catch{}
 }
 function set(p,value){
  saved[p.name()]=Math.round(Math.max(p.min,Math.min(value,p.max())))
  update()
 }
 function clear(names){
  for(const name of names){delete saved[name];root.style.removeProperty(name)}
  store();update()
 }
 const reset=()=>clear(variables)
 // Called again once the project, and so its id, is known.
 function restore(){
  const pid=Projects.kit.current()
  if(!pid)return
  key='lumacut.panes.'+pid
  try{
   const kept=JSON.parse(localStorage.getItem(key))
   for(const name of variables)if(Number.isFinite(kept?.[name]))saved[name]=kept[name]
  }catch{}
  update()
 }
 const watch=new ResizeObserver(()=>requestAnimationFrame(update))
 for(const p of list){
  const el=p.el=document.createElement('div')
  el.className='pane-split';el.tabIndex=0
  el.setAttribute('role','separator')
  el.setAttribute('aria-orientation',p.axis==='x'?'vertical':'horizontal')
  el.setAttribute('aria-label',p.label)
  el.title=p.label+' · Kéo hoặc dùng phím mũi tên, bấm đúp để đặt lại'
  el.onpointerdown=e=>{
   if(e.button!==0)return
   e.preventDefault();el.focus();el.setPointerCapture(e.pointerId)
   const at=ev=>p.axis==='x'?ev.clientX:ev.clientY,from=at(e),was=size(p)
   el.onpointermove=ev=>{if(at(ev)!==from)set(p,was+(at(ev)-from)*p.way)}
   el.onlostpointercapture=()=>{el.onpointermove=el.onlostpointercapture=null;store()}
  }
  el.ondblclick=()=>clear([p.name()])
  el.onkeydown=e=>{
   const [less,more]=p.axis==='x'?['ArrowLeft','ArrowRight']:['ArrowUp','ArrowDown'],step=(e.shiftKey?64:16)*p.way
   if(e.key===less||e.key===more)set(p,size(p)+(e.key===more?step:-step))
   else if(e.key==='Home'||e.key==='End')set(p,e.key==='Home'?p.min:p.max())
   else return
   e.preventDefault();store()
  }
  p.host.append(el)
  watch.observe(p.panel)
 }
 watch.observe(main);watch.observe(stack)
 addEventListener('resize',update)
 const again=document.createElement('button')
 again.type='button';again.textContent='Đặt lại bố cục';again.onclick=reset
 one('.ws-side')?.append(again)
 restore()
 return {restore,reset}
})()

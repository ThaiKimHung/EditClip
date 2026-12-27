'use strict'
// The tabs of the project's timelines, above the basic timeline and in the top bar of the layer window, see timelines.js.
window.TimelineTabs=(()=>{
 const make=(tag,text='',cls='')=>{const x=document.createElement(tag);x.textContent=text;x.className=cls;if(tag==='button')x.type='button';return x}
 const newId=()=>crypto.randomUUID()
 let switching=false
 const tell=text=>{status(text);$('mlStatus').textContent=$('mlStatus').title=text}
 // A project that is still loading, or a job that will change it, keeps the timeline open.
 const locked=()=>busy||switching||!loaded
 async function go(command){
  if(locked())return
  switching=true
  try{
   v.pause()
   // What was edited is saved first; a job may have started meanwhile.
   if(!await Projects.flush())return tell('Chưa lưu được dự án nên chưa đổi timeline.')
   if(busy)return
   const next=command(d)
   if(next===d)return
   document.dispatchEvent(new Event('timelineleave'))
   d=next;idx=0
   // Undo would bring one timeline into another.
   historyStack.clear()
   refresh()
   document.dispatchEvent(new Event('timeline'))
  }finally{switching=false}
 }
 const nameOf=id=>Timelines.list(d).find(t=>t.id===id)?.name
 function rename(id){
  if(locked())return
  const name=prompt('Tên timeline',nameOf(id))
  if(name===null)return
  const next=Timelines.rename(d,id,name)
  if(next===d)return
  d=next;save();draw()
 }
 function remove(id){
  if(locked())return
  if(Timelines.list(d).length<2)return tell('Dự án cần ít nhất một timeline.')
  if(confirm('Xóa timeline “'+nameOf(id)+'”? Không hoàn tác được.'))go(x=>Timelines.remove(x,id))
 }
 function host(parent,before){
  const bar=make('div','','timeline-tabs'),tabs=make('div'),plus=make('button','＋'),more=make('button','⋯'),menu=make('div','','ml-menu')
  bar.setAttribute('role','group');bar.setAttribute('aria-label','Các timeline của dự án')
  plus.title='Thêm timeline mới';plus.setAttribute('aria-label',plus.title)
  more.title='Đổi tên, nhân đôi hoặc xóa timeline đang mở';more.setAttribute('aria-label',more.title)
  menu.popover='auto';more.popoverTargetElement=menu
  const open=()=>Timelines.list(d).find(t=>t.active).id
  for(const [text,run] of [['Đổi tên…',rename],['Nhân đôi',id=>go(x=>Timelines.copy(x,id,newId))],['Xóa…',remove]]){
   const b=make('button',text)
   b.onclick=()=>{menu.hidePopover();run(open())}
   menu.append(b)
  }
  menu.addEventListener('beforetoggle',e=>{
   if(e.newState!=='open')return
   const r=more.getBoundingClientRect()
   Object.assign(menu.style,{left:Math.min(r.left,innerWidth-240)+'px',...(r.top>innerHeight/2?{top:'auto',bottom:innerHeight-r.top+4+'px'}:{bottom:'auto',top:r.bottom+4+'px'})})
  })
  plus.onclick=()=>{if(Timelines.list(d).length>=Timelines.MAX)return tell('Tối đa '+Timelines.MAX+' timeline.');go(x=>Timelines.add(x,newId))}
  bar.append(tabs,plus,more,menu)
  parent.insertBefore(bar,before)
  return tabs
 }
 const basic=document.querySelector('footer>.bar:first-child')
 const hosts=[host(basic,basic.querySelector('.space')),host($('mlClose').parentElement,$('mlUndo'))]
 function tab(id){
  const b=make('button')
  b.dataset.id=id;b.translate=false
  b.onclick=()=>go(x=>Timelines.open(x,id))
  b.ondblclick=()=>rename(id)
  return b
 }
 function draw(){
  const list=Timelines.list(d),ids=list.map(t=>t.id).join()
  for(const tabs of hosts){
   // Buttons that stay keep the focus and their double click.
   if(tabs.dataset.ids!==ids){
    const old=new Map([...tabs.children].map(b=>[b.dataset.id,b]))
    tabs.replaceChildren(...list.map(t=>old.get(t.id)||tab(t.id)))
    tabs.dataset.ids=ids
   }
   list.forEach((t,i)=>{
    const b=tabs.children[i]
    b.textContent=b.title=t.name;b.setAttribute('aria-pressed',t.active)
   })
  }
 }
 draw()
 return {draw}
})()

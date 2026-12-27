'use strict'
;(()=>{
 const storage='lumacut.textstyles',limit=30
 // Kept while the inspector redraws the panel after every change.
 const open={}
 let refocus='',message='',typed=''
 // Saved looks come from storage, so they are validated like project data.
 function read(){
  try{
   const rows=JSON.parse(localStorage.getItem(storage))
   if(!Array.isArray(rows))return []
   return rows.filter(r=>typeof r?.name==='string'&&r.name.trim()&&r.style&&typeof r.style==='object').slice(0,limit).map(r=>({name:r.name.trim().slice(0,30),style:TextStyle.clean(r.style)}))
  }catch{return []}
 }
 function write(rows){
  try{localStorage.setItem(storage,JSON.stringify(rows));return true}
  catch{return false}
 }
 // Wrapping belongs to the layout of a layer, so a look without it keeps the current width.
 const choose=(row,look)=>TextStyle.apply(row,{...(row.wrap?{wrap:row.wrap}:{}),...look})
 const same=(l,look)=>{
  const {wrap,...now}=TextStyle.clean(l),{wrap:other,...wanted}=TextStyle.clean(look)
  return JSON.stringify(now)===JSON.stringify(wanted)&&(other===undefined||other===wrap)
 }
 ;(window.LayerPanels??={}).text=(ui,l)=>{
  const {body,ctx,el,edit,button,numeric,color,toggle}=ui
  const s=TextStyle.style(l),styled=TextStyle.styled(l)
  const root=el(body,'div','','tx')
  const key=(node,name)=>(node.dataset.key=name,node)
  const remember=e=>{
   const name=e.target.closest('[data-key]')?.dataset.key
   // Typing a name does not redraw, so there is nothing to return to afterwards.
   if(name&&name!=='name'&&e.target.closest('button'))refocus=name
  }
  root.addEventListener('click',remember,true);root.addEventListener('change',remember,true)
  const set=name=>(row,value)=>row[name]=value
  const part=(name,field)=>(row,value)=>row[name]={...TextStyle.style(row)[name],[field]:value}
  function slider(parent,label,name,value,min,max,step,apply){
   const input=key(numeric(parent,label,value,min,max,step,apply,true),name)
   // The wrapping <label> names the value readout that comes first, not the slider.
   input.setAttribute('aria-label',label)
   return input
  }
  const picker=(parent,label,name,value,apply)=>key(color(parent,label,value,apply),name)
  const check=(parent,label,name,value,apply)=>key(toggle(parent,label,value,apply),name)
  function select(parent,label,name,value,labels,apply){
   return key(ui.choose(parent,label,value,labels,apply),name)
  }
  // A button that shows the look on a sample word.
  function card(parent,label,look,name,apply){
   const b=key(button(parent,'',()=>edit(apply)),name)
   b.className='tx-card'
   b.setAttribute('aria-pressed',String(same(l,look)))
   const sample=el(b,'span','','tx-sample'),row={kind:l.kind,text:'Chữ đẹp',...look,effect:'',wrap:0}
   sample.setAttribute('aria-hidden','true')
   const mini=el(sample,'span')
   TextStyle.show(mini,row,9,Math.min(16,72/TextStyle.layout(row,16/9).width),16/9)
   mini.removeAttribute('aria-label')
   el(b,'span',label)
   return b
  }

  el(root,'h4','Kiểu chữ')
  const grid=el(root,'div','','tx-grid')
  TextStyle.presets.forEach((p,i)=>card(grid,p.name,p.look,'preset'+i,row=>choose(row,p.look)))

  const saved=read()
  if(saved.length){
   el(root,'small','Kiểu của tôi')
   const mine=el(root,'div','','tx-mine')
   saved.forEach((item,i)=>{
    const box=el(mine,'div')
    card(box,item.name,item.style,'mine'+i,row=>choose(row,item.style)).title=item.name
    const remove=key(button(box,'Xóa',()=>{
     write(saved.filter((_,n)=>n!==i));message='Đã xóa kiểu.';refocus='save';ui.draw()
    }),'remove'+i)
    remove.className='tx-remove';remove.setAttribute('aria-label','Xóa kiểu '+item.name)
   })
  }
  const bar=el(root,'div','','tx-save')
  const name=key(el(bar,'input'),'name')
  name.maxLength=30;name.placeholder='Tên kiểu';name.value=typed
  name.setAttribute('aria-label','Tên kiểu')
  name.oninput=()=>typed=name.value
  const save=key(button(bar,'Lưu kiểu của tôi',()=>{
   const rows=read(),title=name.value.trim()||'Kiểu '+(rows.length+1),old=rows.findIndex(r=>r.name===title)
   const item={name:title,style:TextStyle.clean(l)}
   if(old>=0)rows[old]=item
   else if(rows.length>=limit)message='Đã đủ '+limit+' kiểu. Xóa bớt để lưu thêm.'
   else rows.push(item)
   if(old>=0||rows.includes(item)){message=write(rows)?'Đã lưu kiểu.':'Trình duyệt không cho lưu kiểu.';typed=''}
   ui.draw()
  }),'save')

  const what=l.kind==='subtitle'?'phụ đề':'lớp chữ'
  const all=el(root,'div','','li-options')
  key(button(all,'Áp dụng cho mọi '+what,()=>{
   const look=TextStyle.clean(l),other=row=>row.kind===l.kind&&row.uid!==l.uid&&!row.locked
   const count=ctx.get().layers.filter(other).length
   message=count?'Đã áp dụng cho '+count+' '+what+' khác.':'Không có '+what+' nào khác để áp dụng.'
   // Nothing to copy to must not leave an empty undo step.
   if(count)ctx.change(rows=>rows.filter(other).forEach(row=>TextStyle.apply(row,look)))
   else ui.draw()
  }),'all')
  const status=el(root,'small',message)
  status.setAttribute('role','status')
  message=''

  const more=el(root,'details')
  more.open=!!open.more
  // The click comes before the element changes; its toggle event can arrive after a redraw.
  key(el(more,'summary','Tùy chỉnh chữ'),'more').onclick=()=>open.more=!more.open
  TextStyle.menu(select(more,'Phông chữ','font',s.font,{},set('font')),s.font)
  if(styled&&TextStyle.used(l)!==s.font)el(more,'p',TextStyle.missing(s.font)?'Máy này không có phông “'+s.font.slice(4)+'” nên chữ được hiển thị bằng Arial.':'Phông này không đủ dấu tiếng Việt nên chữ được hiển thị bằng Arial.','tx-note')
  const bold=check(more,'Chữ đậm','bold',s.bold,set('bold'))
  bold.disabled=s.font==='arial-black'||s.font==='impact'||TextStyle.installed.get(s.font)?.faces.length===1
  check(more,'Viết hoa toàn bộ','upper',s.upper,set('upper'))
  picker(more,'Màu chữ','color',s.color,set('color'))
  check(more,'Chuyển màu từ trên xuống','gradientOn',s.gradient,(row,on)=>{if(on)row.gradient='#ff5e8a';else delete row.gradient})
  if(s.gradient)picker(more,'Màu phía dưới','gradient',s.gradient,set('gradient'))
  const align=el(more,'div','','li-options')
  align.setAttribute('role','group');align.setAttribute('aria-label','Canh lề')
  for(const [id,label] of [['left','Canh trái'],['center','Canh giữa'],['right','Canh phải']]){
   const b=key(button(align,label,()=>edit(row=>row.align=id)),'align-'+id)
   // Layers without any style keep the old left-aligned lines.
   b.setAttribute('aria-pressed',String((styled?s.align:'left')===id))
  }
  slider(more,'Giãn chữ (%)','spacing',s.spacing*100,-5,50,1,(row,n)=>row.spacing=n/100)
  slider(more,'Giãn dòng','leading',s.leading,.8,2,.05,set('leading'))
  check(more,'Tự xuống dòng','wrapOn',s.wrap,(row,on)=>{if(on)row.wrap=.8;else delete row.wrap})
  if(s.wrap)slider(more,'Bề rộng tối đa (% khung hình)','wrap',s.wrap*100,20,100,1,(row,n)=>row.wrap=n/100)
  slider(more,'Độ dày viền (%)','strokeW',s.stroke.w*100,0,100,1,(row,n)=>part('stroke','w')(row,n/100))
  if(s.stroke.w)picker(more,'Màu viền','strokeColor',s.stroke.color,part('stroke','color'))
  slider(more,'Độ đậm nền (%)','boxOpacity',s.box.opacity*100,0,100,1,(row,n)=>part('box','opacity')(row,n/100))
  if(s.box.opacity){
   picker(more,'Màu nền','boxColor',s.box.color,part('box','color'))
   slider(more,'Lề nền (%)','boxPad',s.box.pad*100,0,100,1,(row,n)=>part('box','pad')(row,n/100))
   slider(more,'Bo góc nền (%)','boxRadius',s.box.radius*100,0,100,1,(row,n)=>part('box','radius')(row,n/100))
  }
  slider(more,'Bóng chữ (%)','shade',s.shade*100,0,100,1,(row,n)=>row.shade=n/100)
  check(more,'Phát sáng quanh chữ','glowOn',s.glow,(row,on)=>{if(on)row.glow='#ff2bd6';else delete row.glow})
  if(s.glow){
   picker(more,'Màu phát sáng','glow',s.glow,set('glow'))
   el(more,'small','Quầng sáng khi xem trước chỉ là gần đúng.')
  }

  el(root,'h4','Hiệu ứng chữ')
  select(root,'Kiểu hiệu ứng','effect',s.effect,TextStyle.effects,set('effect'))
  if(s.effect)slider(root,'Tốc độ hiệu ứng (×)','effectSpeed',s.effectSpeed,.25,4,.25,set('effectSpeed'))
  if(s.effect==='karaoke')picker(root,'Màu chữ đang đọc','hot',s.hot,set('hot'))

  const text=String(l.text||'')
  if(TextStyle.hasEmoji(text))el(root,'p',styled?'Biểu tượng cảm xúc (emoji) không đưa được vào video nên được bỏ qua.':'Biểu tượng cảm xúc (emoji) sẽ không hiện đúng trong video.','tx-note')
  if(/[\u2e80-\u9fff\uac00-\ud7af]/.test(text))el(root,'p','Chữ Hán, Nhật, Hàn có thể không hiện trong video. Dựng thử để kiểm tra.','tx-note')

  if(refocus){
   root.querySelector('[data-key="'+refocus+'"]')?.focus({preventScroll:true})
   refocus=''
  }
 }
})()

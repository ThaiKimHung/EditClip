'use strict'
;(()=>{
 // Sections stay open or closed while the page is open, across redraws and layers.
 const opened=new Set(['color','cover','act'])
 const strengths={light:'Nhẹ',medium:'Vừa',strong:'Mạnh'}
 let strength='medium'
 // Shared by the two panels below: collapsible sections and sliders that keep the focus.
 function tools(ui,l){
  const {body,ctx,el,edit,button,numeric,choose,color,toggle}=ui
  // The inspector keeps the focus after a change; after other events the control may have a new name.
  // `body` is thrown away by the redraw, so the new control is looked up from the panel that stays.
  const host=body.parentElement
  const refocus=(control,key,event='change')=>{
   control.dataset.key=key
   if(event!=='change')control.addEventListener(event,()=>host.querySelector('[data-key="'+key+'"]')?.focus({preventScroll:true}))
   return control
  }
  function group(id,title,reset){
   const box=el(body,'details','','li-group')
   box.open=opened.has(id)
   el(box,'summary',title)
   box.ontoggle=()=>{if(box.open)opened.add(id);else opened.delete(id)}
   const inside=el(box,'div')
   return {inside,done(){
    const reseter=refocus(button(el(inside,'div','','li-options'),'Đặt lại',()=>edit(reset)),id+'-reset','click')
    reseter.setAttribute('aria-label','Đặt lại '+title.toLowerCase())
   }}
  }
  const remove=(...names)=>row=>{for(const name of names)delete row[name]}
  // One slider for a number field, shown in the unit of `scale` (100 for percent).
  const slider=(parent,key,label,value,min,max,apply,scale=100,step=1)=>
   refocus(numeric(parent,label,Math.round(value*scale*10)/10,min,max,step,(row,n)=>apply(row,n/scale),true),key)
  const field=(parent,name,label,value,min,max,scale,step)=>slider(parent,name,label,value,min,max,(row,n)=>row[name]=n,scale,step)
  const note=(parent,text)=>el(parent,'small',text)

  return {refocus,group,remove,slider,field,note}
 }
 // The colour and effect controls. Pictures, videos and adjustment layers have the same ones.
 function tone(ui,l,area){
  const {ctx,el,edit,button,choose}=ui,s=Look.spec(l)
  const {refocus,group,remove,field,note}=tools(ui,l)
  const colour=group('color','Màu sắc',remove('fx','brightness','contrast','saturation','temperature','hue','blur','sharpen','vignette','lut'))
  refocus(choose(colour.inside,'Bộ lọc',Object.hasOwn(Look.presets,l.fx||'')?l.fx||'':'',Object.fromEntries(Object.entries(Look.presets).map(([id,x])=>[id,x.label])),(row,value)=>row.fx=value),'fx')
  field(colour.inside,'brightness','Độ sáng',l.brightness??0,-100,100)
  field(colour.inside,'contrast','Tương phản',l.contrast??1,0,200)
  field(colour.inside,'saturation','Bão hòa',l.saturation??1,0,200)
  field(colour.inside,'temperature','Nhiệt độ màu',s.temperature,-100,100)
  field(colour.inside,'hue','Sắc độ (°)',s.hue,-180,180,1)
  field(colour.inside,'blur','Làm mờ',s.blur,0,100)
  field(colour.inside,'sharpen','Làm nét',s.sharpen,0,100)
  if(!area)field(colour.inside,'vignette','Tối bốn góc',s.vignette,0,100)
  if(l.lut)el(colour.inside,'p',ctx.get().assets.find(m=>m.id===l.lut)?.name||l.lut)
  const bar=el(colour.inside,'div','','li-options')
  button(bar,'Chọn LUT .cube',async()=>{
   try{
    const id=await ctx.importLut()
    if(id)edit(row=>row.lut=id)
   }catch(e){el(colour.inside,'p',Track.friendly(e))}
  })
  if(l.lut)button(bar,'Gỡ LUT',()=>edit(row=>delete row.lut))
  if(l.lut){
   const failed=note(colour.inside,'Không đọc được bảng màu trong LUT này nên không xem nhanh và không dựng được. Hãy gỡ hoặc chọn tệp .cube khác.')
   failed.dataset.lut='failed';failed.hidden=!Look.lutFailed(l)
  }
  note(colour.inside,'Màu xem nhanh là ước tính. Dựng thử MP4 để xem màu chính xác.')
  colour.done()
 }
 const panels=window.LayerPanels??={}
 panels.tone=tone;panels.tools=tools
 panels.visual=(ui,l)=>{
  const {body,ctx,el,edit,button,numeric,choose,color,toggle}=ui,s=Look.spec(l)
  const {refocus,group,remove,slider,field,note}=tools(ui,l)

  if(l.kind==='video'&&!l.alpha){
   const m=ctx.get().assets.find(x=>x.id===l.id)
   const box=el(body,'details','','li-group')
   box.open=opened.has('steady')
   el(box,'summary','Chống rung')
   box.ontoggle=()=>{if(box.open)opened.add('steady');else opened.delete('steady')}
   const inside=el(box,'div')
   const list=el(el(inside,'label','Mức chống rung'),'select')
   for(const [id,name] of Object.entries(strengths))list.add(new Option(name,id,false,id===(m?.stable?.strength||strength)))
   list.onchange=()=>strength=list.value
   const bar=el(inside,'div','','li-options')
   button(bar,'Chống rung lớp này',()=>ctx.stabilize(l.uid,list.value)).dataset.key='steady'
   if(ctx.get().assets.some(x=>x.id===m?.stable?.id))button(bar,'Dùng lại bản gốc',()=>ctx.unstabilize(l.uid))
   el(inside,'small','Tạo bản video mới, hơi phóng to để giấu viền. Thời lượng và âm thanh giữ nguyên.')
  }

  tone(ui,l)

  const frame=group('frame','Cắt và lật',remove('crop','flipX','flipY'))
  const cropGrid=el(frame.inside,'div','','li-grid')
  for(const [side,label,opposite] of [['l','Cắt trái (%)','r'],['r','Cắt phải (%)','l'],['t','Cắt trên (%)','b'],['b','Cắt dưới (%)','t']])
   slider(cropGrid,'crop-'+side,label,s.crop[side],0,90,(row,n)=>{
    const crop=Look.spec(row).crop
    row.crop={...crop,[side]:Math.min(n,+(.95-crop[opposite]).toFixed(2))}
   })
  refocus(toggle(frame.inside,'Lật ngang',s.flipX,(row,on)=>row.flipX=on),'flipX')
  refocus(toggle(frame.inside,'Lật dọc',s.flipY,(row,on)=>row.flipY=on),'flipY')
  frame.done()

  const edge=group('edge','Viền và bóng',remove('radius','border','shadow'))
  field(edge.inside,'radius','Bo góc (%)',s.radius,0,50)
  const setBorder=patch=>row=>row.border={w:0,color:'#ffffff',...Look.spec(row).border,...patch}
  slider(edge.inside,'border','Độ dày viền (%)',s.border?.w||0,0,20,(row,n)=>setBorder({w:n})(row),100,.5)
  refocus(color(edge.inside,'Màu viền',s.border?.color||'#ffffff',(row,value)=>setBorder({color:value})(row)),'border-color')
  field(edge.inside,'shadow','Đổ bóng',s.shadow,0,100)
  edge.done()

  const masking=group('mask','Mặt nạ',remove('mask'))
  const setMask=patch=>row=>row.mask={x:.5,y:.5,w:.6,h:.6,angle:0,feather:0,invert:false,...Look.spec(row).mask,...patch}
  refocus(choose(masking.inside,'Hình mặt nạ',s.mask?.type||'',Look.masks,(row,value)=>{if(value)setMask({type:value})(row);else delete row.mask}),'mask-type')
  if(s.mask){
   const grid=el(masking.inside,'div','','li-grid'),m=s.mask
   const part=(name,label,min,max)=>slider(grid,'mask-'+name,label,m[name],min,max,(row,n)=>setMask({[name]:n})(row))
   part('x','Tâm ngang (%)',0,100)
   part('y','Tâm dọc (%)',0,100)
   if(m.type==='linear')slider(grid,'mask-angle','Góc (°)',m.angle,-180,180,(row,n)=>setMask({angle:n})(row),1)
   else{
    part('w','Rộng (%)',1,200)
    part('h','Cao (%)',1,200)
   }
   part('feather','Làm mềm mép (%)',0,100)
   refocus(toggle(masking.inside,'Đảo ngược mặt nạ',m.invert,(row,on)=>setMask({invert:on})(row)),'mask-invert')
  }
  masking.done()

  const green=group('chroma','Phông xanh',remove('chroma'))
  const setKey=patch=>row=>row.chroma={color:'#00ff00',similarity:.15,smooth:.05,...Look.spec(row).chroma,...patch}
  refocus(toggle(green.inside,'Tách phông màu',s.chroma,(row,on)=>{if(on)setKey({})(row);else delete row.chroma}),'chroma-on')
  if(s.chroma){
   refocus(color(green.inside,'Màu phông',s.chroma.color,(row,value)=>setKey({color:value})(row)),'chroma-color')
   slider(green.inside,'similarity','Độ rộng màu (%)',s.chroma.similarity,1,60,(row,n)=>setKey({similarity:n})(row))
   slider(green.inside,'smooth','Mềm mép (%)',s.chroma.smooth,0,40,(row,n)=>setKey({smooth:n})(row))
   note(green.inside,'Xem nhanh tách phông là gần đúng. Dựng thử MP4 để xem mép chính xác.')
  }
  green.done()

  const mixing=group('blend','Hòa trộn',remove('blend'))
  refocus(choose(mixing.inside,'Chế độ hòa trộn',s.blend,Object.fromEntries(Object.entries(Look.blends).map(([id,x])=>[id,x[0]])),(row,value)=>row.blend=value),'blend')
  if(s.blend)note(mixing.inside,'Màu hòa trộn khi xem nhanh là gần đúng.')
  mixing.done()
 }
})()

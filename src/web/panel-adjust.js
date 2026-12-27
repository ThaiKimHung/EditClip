'use strict'
// Controls of an adjustment layer. Its strength and fades are in the shared part of the panel.
;(()=>{
 const panels=window.LayerPanels??={}
 // What is hidden and how. An area has this at the top of the panel, all of the picture at its end.
 panels.cover=(ui,l)=>{
  const area=Look.area(l),s=Look.spec(l),{refocus,group,slider,field}=panels.tools(ui,l)
  if(area)ui.el(ui.body,'p',(s.mosaic||s.blur?'Che mọi thứ nằm bên dưới vùng này. ':'Vùng này chưa che gì. Hãy tăng Ô vuông che hình hoặc Làm mờ. ')+'Kéo vùng trên hình để đặt chỗ, dùng Bám theo vật thể nếu thứ cần che di chuyển.')
  const cover=group('cover','Vùng và ô vuông',row=>{delete row.mosaic;delete row.area})
  refocus(ui.choose(cover.inside,'Áp dụng cho',area?.shape||'',{'':'Cả khung hình',...Look.shapes},(row,shape)=>{
   if(!shape)return void delete row.area
   // A layer that covered everything has no place yet.
   const {x,y,scale,rotation}=Motion.pose({...row,keys:[]},0)
   Object.assign(row,{x,y,scale,rotation,area:{tall:1,feather:0,...Look.area(row),shape}})
  }),'area-shape')
  if(area){
   slider(cover.inside,'area-tall','Cao so với rộng (%)',area.tall,10,500,(row,n)=>row.area={...Look.area(row),tall:n})
   slider(cover.inside,'area-feather','Viền mềm (%)',area.feather,0,100,(row,n)=>row.area={...Look.area(row),feather:n})
  }
  field(cover.inside,'mosaic','Ô vuông che hình',s.mosaic,0,100)
  cover.done()
  if(area)ui.el(ui.body,'p','Trước khi đăng, hãy xem lại cả đoạn. Khi vật khuất hoặc quay đi, vùng che có thể lệch.')
 }
 // Effects that move. They belong to the whole picture.
 panels.act=(ui,l)=>{
  const a=Moves.clean(l),{refocus,group,slider}=panels.tools(ui,l),box=group('act','Hiệu ứng động',row=>delete row.act)
  refocus(ui.choose(box.inside,'Kiểu',a?.type||'',{'':'Không',...Object.fromEntries(Object.entries(Moves.types).map(([id,x])=>[id,x.label]))},(row,type)=>{
   if(type)row.act={type,power:Moves.clean(row)?.power??.5}
   else delete row.act
  }),'act-type')
  if(a){
   slider(box.inside,'act-power','Mức độ (%)',a.power,0,100,(row,n)=>row.act={...row.act,power:n})
   const rate=Moves.types[a.type].rate
   if(rate)slider(box.inside,'act-rate','Nhịp (lần mỗi giây)',a.rate,rate[1],rate[2],(row,n)=>row.act={...row.act,rate:n},1,.1)
   if(a.type==='flash')ui.el(box.inside,'small','Chớp sáng có thể gây khó chịu cho người nhạy cảm với ánh sáng. LumaCut giới hạn 3 lần mỗi giây, tính chung mọi lớp chớp sáng.')
   const {layers}=ui.ctx.get(),{since}=Moves.lights(layers)[layers.findIndex(x=>x.uid===l.uid)]||{}
   if(a.type==='flash'&&since)ui.el(box.inside,'p',since===Infinity?'Lớp này không chớp, vì chớp thêm sẽ quá 3 lần mỗi giây.':'Lớp này chỉ chớp từ giây '+(+l.at+since).toFixed(1).replace('.',',')+' để không quá 3 lần mỗi giây.')
  }
  box.done()
 }
 panels.adjust=(ui,l)=>{
  const area=Look.area(l),s=Look.spec(l)
  if(!area){
   ui.el(ui.body,'p','Đổi mọi thứ nằm bên dưới lớp này, kể cả video gốc, tiêu đề và phụ đề của video.')
   panels.act(ui,l)
   panels.cover(ui,l)
  }
  panels.tone(ui,l,area)
  if(l.lut){
   const near=ui.el(ui.body,'p','Màu LUT khi xem nhanh là gần đúng. Dựng thử MP4 để xem màu chính xác.')
   near.dataset.lut='shown';near.hidden=Look.lutFailed(l)
  }
  if(s.tone)ui.el(ui.body,'p','Chỉnh màu chuyên sâu khi xem nhanh chỉ gần đúng, nhất là HSL. Dựng thử MP4 để xem màu chính xác.')
  if(s.sharpen||s.blur||s.mosaic)ui.el(ui.body,'p','Ô vuông, làm mờ và làm nét khi xem nhanh là gần đúng.')
 }
})()

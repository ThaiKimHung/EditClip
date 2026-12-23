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
 panels.adjust=(ui,l)=>{
  const area=Look.area(l),s=Look.spec(l)
  if(!area){
   ui.el(ui.body,'p','Đổi mọi thứ nằm bên dưới lớp này, kể cả video gốc, tiêu đề và phụ đề của video.')
   panels.cover(ui,l)
  }
  panels.tone(ui,l,area)
  if(l.lut){
   const near=ui.el(ui.body,'p','Màu LUT khi xem nhanh là gần đúng. Dựng thử MP4 để xem màu chính xác.')
   near.dataset.lut='shown';near.hidden=Look.lutFailed(l)
  }
  if(s.sharpen||s.blur||s.mosaic)ui.el(ui.body,'p','Ô vuông, làm mờ và làm nét khi xem nhanh là gần đúng.')
 }
})()

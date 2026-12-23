'use strict'
// Controls of an adjustment layer. Its strength and fades are in the shared part of the panel.
;(()=>{
 const panels=window.LayerPanels??={}
 panels.adjust=(ui,l)=>{
  ui.el(ui.body,'p','Đổi mọi thứ nằm bên dưới lớp này, kể cả video gốc, tiêu đề và phụ đề của video.')
  panels.tone(ui,l)
  if(l.lut){
   const near=ui.el(ui.body,'p','Màu LUT khi xem nhanh là gần đúng. Dựng thử MP4 để xem màu chính xác.')
   near.dataset.lut='shown';near.hidden=Look.lutFailed(l)
  }
  if(Look.spec(l).sharpen||Look.spec(l).blur)ui.el(ui.body,'p','Làm mờ và làm nét khi xem nhanh là gần đúng.')
 }
})()

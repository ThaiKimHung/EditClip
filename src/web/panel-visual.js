'use strict'
;(window.LayerPanels??={}).visual=(ui,l)=>{
 const {body,ctx,el,edit,section,button,numeric,options}=ui
 section('Màu sắc')
 options('fx',Object.fromEntries(Object.entries(Look.presets).map(([id,x])=>[id,x.label])))
 numeric(body,'Độ sáng',l.brightness??0,-1,1,.01,(row,n)=>row.brightness=n,true)
 numeric(body,'Tương phản',l.contrast??1,0,2,.01,(row,n)=>row.contrast=n,true)
 numeric(body,'Bão hòa',l.saturation??1,0,2,.01,(row,n)=>row.saturation=n,true)
 if(l.lut)el(body,'p',ctx.get().assets.find(m=>m.id===l.lut)?.name||l.lut)
 const bar=el(body,'div','','li-options')
 button(bar,'Chọn LUT .cube',async()=>{
  try{
   const id=await ctx.importLut()
   if(id)edit(row=>row.lut=id)
  }catch(e){el(body,'p',e.message)}
 })
 if(l.lut)button(bar,'Gỡ LUT',()=>edit(row=>delete row.lut))
 el(body,'small','Màu xem nhanh là ước tính. Dựng thử MP4 để xem màu chính xác và LUT.')
}

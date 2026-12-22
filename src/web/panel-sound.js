'use strict'
;(window.LayerPanels??={}).sound=(ui,l)=>{
 const {body,el,numeric}=ui
 numeric(body,'Âm lượng (%)',(l.volume??1)*100,0,200,1,(row,n)=>row.volume=n/100,true)
 if((l.volume??1)>1)el(body,'small','Mức trên 100% chỉ nghe được trong bản dựng.')
 if(l.reverse)el(body,'small','Dựng thử MP4 để nghe âm thanh đảo ngược.')
}

'use strict'
// Making, opening and baking again the compound clips of the layer window, see compound.js.
window.LayerCompound=({layers,selection,span,newId,change,choose,say,message,play,lock,progress})=>{
 const put=(rows,next)=>rows.splice(0,rows.length,...next)
 return {
  async make(){
   if(busy)return
   const job=Compound.plan(layers(),d.compounds,selection(),Track.output(d.output).fps)
   if(job.error)return message(job.error)
   const ids=new Set(job.members.map(l=>l.uid)),before=JSON.stringify(job.members)
   play(false);lock(true,true)
   try{
    if(!await Projects.flush())throw Error('Chưa lưu được dự án.')
    const started=await api('run',{mode:'compound',layers:job.layers,opt:{ratio:d.opt.ratio,...Track.output(d.output)},duration:job.length})
    let r
    while((r=await progress(started)).busy&&!r.error){
     window.resourceProgress?.(r);message(r.status||'Đang xử lý…')
     await new Promise(ok=>setTimeout(ok,350))
    }
    if(r.error)throw Error(r.error)
    const fresh=Compound.plan(layers(),d.compounds,ids,Track.output(d.output).fps)
    if(fresh.error||JSON.stringify(fresh.members)!==before)throw Error('Các lớp đã thay đổi trong lúc ghép. Hãy thử lại.')
    const m={...r.result,enabled:false,name:'Clip ghép · '+fresh.layers.length+' lớp'}
    change(rows=>{
     d.assets.push(m)
     const made=Compound.close(rows,fresh,m.id,span(),newId)
     put(rows,made.layers);choose([made.made])
     say((fresh.team?'Đã ghép lại.':'Đã tạo clip ghép.')+(made.lost?' Phần cắt đầu, cuối trước đây không còn vừa nên đã bỏ.':'')
      +(fresh.layers.some(l=>l.kind==='adjust')?' Lớp điều chỉnh trong clip ghép chỉ còn tác động lên các lớp trong đó.':'')
      +(fresh.layers.some(l=>['image','video'].includes(l.kind)&&!l.hidden&&Look.spec(l).blend)?' Trong clip ghép, lớp hòa trộn chỉ hòa với các lớp bên dưới nó trong clip, chỗ không có lớp nào thì hiện như bình thường.':''))
    })
   }catch(e){message(Track.friendly(e))}
   finally{lock(false);window.resourceProgress?.()}
  },
  open(uid){
   if(busy)return
   const l=layers().find(x=>x.uid===uid)
   if(!l?.inside)return message('Chọn một clip ghép.')
   if(l.locked)return message('Clip ghép đang khóa.')
   play(false)
   const made=Compound.open(layers(),uid,span(),newId)
   if(!made?.made.length)return message('Không mở được: các lớp bên trong nằm ngoài độ dài video.')
   say('Đã mở clip ghép. Sửa xong hãy bấm “Ghép lại”.'+(made.cut?' Một số lớp dài quá video nên bị cắt bớt, bấm ↶ nếu muốn giữ nguyên.':''))
   change(rows=>{put(rows,made.layers);(d.compounds??={})[made.team]=made.entry;choose(made.made)})
  }
 }
}

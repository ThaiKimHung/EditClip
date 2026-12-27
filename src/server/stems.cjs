'use strict'
// "Giữ giọng nói" / "Giữ nhạc nền": the voice and the rest of the part of a file that a layer uses, as two sounds
// at their original level.
const fs=require('node:fs'),{randomUUID}=require('node:crypto')
module.exports=async function stems({id,offset,length},dir,job,{probe,media}){
 const source=media(id)
 if(!Number.isFinite(offset)||offset<0||!Number.isFinite(length)||length<=0)throw Error('Mốc tách âm thanh không hợp lệ')
 const meta=await probe(source,job)
 if(!meta.a)throw Error('Đoạn này không có âm thanh')
 if(offset>=meta.len)throw Error('Mốc tách âm thanh không hợp lệ')
 const parts=await require('./separate.cjs').separate(source,offset,Math.min(length,meta.len-offset),dir,job,{keep:true})
 if(job.cancel)throw Error('Đã hủy')
 const made={},published=[]
 try{
  for(const key of ['voice','bed']){
   const name=randomUUID()+'.wav',info=await probe(parts[key],job)
   fs.renameSync(parts[key],media(name));published.push(name)
   made[key]={...info,video:false,id:name}
  }
 }catch(e){
  for(const name of published)fs.rmSync(media(name),{force:true})
  throw e
 }
 return made
}

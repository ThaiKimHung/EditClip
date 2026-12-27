'use strict'
// Bakes layers into the see-through video of a compound clip, drawn as an export draws them.
const fs=require('node:fs'),p=require('node:path'),{randomUUID}=require('node:crypto')
const Track=require('../shared/track.js'),Compound=require('../shared/compound.js')
module.exports=async function compound({layers,opt,duration},dir,j,{ff,media,probe}){
 if(!Array.isArray(layers)||!layers.length||layers.length>500||!layers.every(l=>l&&typeof l==='object'&&!Array.isArray(l)))throw Error('Danh sách lớp không hợp lệ')
 const refused=Compound.refusal(layers)
 if(refused)throw Error(refused)
 // A number, as it goes into a filter graph.
 const total=Number(duration)
 if(!(total>0&&total<=36000))throw Error('Thời lượng clip ghép không hợp lệ')
 const {resolution,fps}=Track.output(opt),[w,h]=Track.size(opt?.ratio,Math.max(720,resolution))
 // shortcut: voices outside a compound do not lower the sounds inside it; bake those apart, or add a setting when needed.
 // A canvas with nothing on it, and silence.
 const base=['-f','lavfi','-i','color=black@0:s='+w+'x'+h+':r='+fps+':d='+total+',format=gbrap[out0];anullsrc=r=48000:cl=stereo,atrim=duration='+total+'[out1]']
 const alpha=['-c:v','libvpx-vp9','-pix_fmt','yuva420p','-b:v','0','-crf','16','-deadline','good','-cpu-used','4','-row-mt','1','-auto-alt-ref','0','-g','60','-c:a','libopus','-b:a','192k','done.webm']
 await require('./composite.cjs')({layers:layers.filter(x=>!x.hidden&&x.at<total&&x.duration>0),w,h,fps,total,dir,j,ff,media,probe,base,alpha})
 const meta=await probe(p.join(dir,'done.webm'),j),id=randomUUID()+'.webm',file=media(id)
 fs.renameSync(p.join(dir,'done.webm'),file)
 try{await ff(['-i',file,'-frames:v','1','-vf','scale=300:-2',file+'.jpg'],dir,j)}
 catch(e){fs.rmSync(file,{force:true});throw e}
 return {...meta,id,alpha:true}
}

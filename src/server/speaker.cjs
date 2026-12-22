'use strict'
const ort=require('onnxruntime-node'),p=require('node:path')
let mesh
async function mouth(frame,f,aspect){
 mesh??=ort.InferenceSession.create(p.resolve(__dirname,'../../ai/mesh.onnx'),{intraOpNumThreads:2,logSeverityLevel:3})
 const n=256,buf=new Float32Array(n*n*3)
 const side=Math.max(f.w*aspect,f.h)*1.32
 for(let y=0;y<n;y++){
 const py=Math.floor((f.y+(y/n-.5)*side)*240)
 if(py<0||py>=240)continue
 for(let x=0;x<n;x++){
 const px=Math.floor((f.x+(x/n-.5)*side/aspect)*320)
 if(px<0||px>=320)continue
 const i=(py*320+px)*3,o=(y*n+x)*3
 for(let c=0;c<3;c++)buf[o+c]=frame[i+c]/255
 }}
 const out=await (await mesh).run({input_12:new ort.Tensor('float32',buf,[1,n,n,3])})
 if(out.Identity_1.data[0]<0)return null
 const lm=out.Identity.data
 const dist=(a,b)=>Math.hypot(lm[3*a]-lm[3*b],lm[3*a+1]-lm[3*b+1])
 return Math.min(.95,dist(13,14)/Math.max(8,dist(78,308)))
}
function energy(audio,i,fps){
 let a=Math.round(i*8000/fps),b=Math.min(audio.length/2,Math.round((i+1)*8000/fps)),s=0
 for(let k=a;k<b;k++)s+=(audio.readInt16LE(k*2)/32768)**2
 return Math.sqrt(s/Math.max(1,b-a))
}
// Suggest two fixed crops only for sustained two-shots. Brief cutaways
// and individual outliers should not drag either crop toward the centre.
function splitSuggestion(sequence,rate){
 if(sequence.length<rate*2)return null
 const pairs=[]
 for(const faces of sequence){
  const pair=faces.filter(f=>f.w>=.04&&f.h>=.07&&f.confidence>=.8)
  if(pair.length!==2)continue
  const [a,b]=pair.sort((x,y)=>x.x-y.x)
  if(b.x-a.x<Math.max(.26,(a.w+b.w)*.8)||Math.min(a.h,b.h)<.45*Math.max(a.h,b.h))continue
  pairs.push([a,b])
 }
 if(pairs.length<.65*sequence.length)return null
 const median=(i,k)=>pairs.map(row=>row[i][k]).sort((a,b)=>a-b)[Math.floor(pairs.length/2)]
 const left=median(0,'x'),right=median(1,'x'),leftY=median(0,'y'),rightY=median(1,'y')
 const stable=pairs.filter(([a,b])=>Math.abs(a.x-left)<.09&&Math.abs(b.x-right)<.09&&Math.abs(a.y-leftY)<.13&&Math.abs(b.y-rightY)<.13)
 const coverage=stable.length/sequence.length
 return coverage>=.65?{left,right,leftY,rightY,coverage}:null
}
function select(sequence,levels,rate){
 const tracks=[],frames=sequence.map((faces,i)=>{
 let used=new Set()
 return faces.map(f=>{
 let best=null,d=.19
 for(const tr of tracks){
 if(i-tr.last>rate*1.15||used.has(tr))continue
 const a=tr.face,dist=Math.hypot(f.x-a.x,f.y-a.y)+.28*Math.abs(f.w-a.w)
 if(dist<d){best=tr;d=dist}
 }
 if(!best){best={id:tracks.length,open:[],last:i};tracks.push(best)}
 best.last=i;best.face=f;best.open[i]=f.lip;used.add(best)
 return {...f,tid:best.id}
 })
 })
 const ref=Math.max(.002,[...levels].sort((a,b)=>a-b)[Math.floor(.8*levels.length)]||0)
 const strength=(id,i)=>{
 let arr=tracks[id].open,sum=0,seen=0
 for(let k=Math.max(1,i-6);k<=Math.min(i+5,frames.length-1);k++){
 if(arr[k]==null||arr[k-1]==null)continue
 let l=levels[k]||0
 if(l>Math.max(.001,ref*.06)){
 const motion=Math.min(.34,Math.abs(arr[k]-arr[k-1]))
 sum+=(motion+.07*arr[k])*Math.min(1,Math.sqrt(l/ref));seen++
 }}
 return seen>=3?sum/Math.max(8,seen):0
 }
 let current=null,pending=null,hold=0,switches=0,multi=0,evidence=0
 let chosen=frames.map((faces,i)=>{
 if(!faces.length){pending=null;hold=0;return []}
 if(faces.length>1)multi++
 let sorted=faces.map(f=>({...f,power:strength(f.tid,i)})).sort((a,b)=>b.power-a.power||b.w-a.w)
 let old=sorted.find(f=>f.tid===current),winner=sorted[0]
 if(winner.power>.018&&sorted.length>1)evidence++
 if(!old){
 const prior=tracks[current]
 const recent=prior?.open.slice(Math.max(0,i-8),i).some(x=>x!=null)
 pending=null;hold=0
 if(recent&&winner.power<.055&&i>0)return []
 current=winner.tid;hold=0
 }
 else if(winner.tid!==current&&winner.power>Math.max(.023,old.power*1.50+.012)
  &&(old.power<.045||winner.power>old.power*2.2)){
 hold=pending===winner.tid?hold+1:1;pending=winner.tid
 if(hold>=Math.ceil(rate*.8)){current=winner.tid;switches++;hold=0}
 }else hold=0
 return [sorted.find(f=>f.tid===current)||winner]
 })
 for(let i=0;i<chosen.length;){
 const x=chosen[i][0]?.x
 if(x==null){i++;continue}
 let k=i+1
 while(k<chosen.length&&(!chosen[k].length||Math.abs(chosen[k][0].x-x)<.16))k++
 const before=chosen[i-1]?.[0],after=chosen[k]?.[0]
 if(k-i<rate*2.1&&before&&after&&Math.abs(before.x-after.x)<.14)
 for(let a=i;a<k;a++)chosen[a]=[before]
 i=k
 }
 let last
 switches=0
 for(const row of chosen)if(row.length){if(last!=null&&Math.abs(last-row[0].x)>.21)switches++;last=row[0].x}
 return {chosen,multi,evidence,switches}
}
module.exports={mouth,energy,select,splitSuggestion}

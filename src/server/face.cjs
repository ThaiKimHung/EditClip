'use strict'
const fs=require('node:fs'),p=require('node:path'),ort=require('onnxruntime-node')
let session
const clamp=x=>Math.max(0,Math.min(1,x))
const speaker=require('./speaker.cjs'),{clock,cacheName}=require('./clock.cjs')
async function detect(raw){
 session??=ort.InferenceSession.create(p.resolve(__dirname,'../../ai/face.onnx'),{intraOpNumThreads:2,logSeverityLevel:3})
 const n=320*240,buf=new Float32Array(n*3)
 for(let i=0;i<n;i++)for(let k=0;k<3;k++)buf[k*n+i]=(raw[i*3+k]-127)/128
 const {scores,boxes}=await (await session).run({input:new ort.Tensor('float32',buf,[1,3,240,320])})
 const faces=[]
 for(let i=1;i<scores.data.length;i+=2){
 let confidence=scores.data[i];if(confidence<.73)continue
 let off=(i-1)*2,[l,t,r,b]=boxes.data.subarray(off,off+4)
 if(r-l>.025&&b-t>.045)faces.push({x:(l+r)/2,y:(t+b)/2,w:r-l,h:b-t,confidence})
 }
 const keep=[]
 for(let f of faces.sort((a,b)=>b.confidence-a.confidence)){
 if(!keep.some(o=>Math.abs(o.x-f.x)<.38*(o.w+f.w)&&Math.abs(o.y-f.y)<.38*(o.h+f.h)))keep.push(f)
 }
 return keep
}
function pathFor(detections,aspect,start,rate=5){
 const windowWidth=(9/16)/aspect
 let previous=null,miss=0,hits=0,last=.5,points=[]
 for(let faces of detections){
 let best=null,max=-Infinity
 for(let f of faces){
 const dx=previous?Math.abs(f.x-previous.x):0,dy=previous?Math.abs(f.y-previous.y):0
 const score=Math.sqrt(f.w*f.h)*2+f.confidence*.18+(previous?.32*Math.exp(-6*(dx+dy)):0)
 if(score>max){max=score;best=f}
 }
 if(best){previous=best;miss=0;hits++;last=best.x}
 else if(++miss>rate){previous=null;last+=(.5-last)*.19}
 points.push({x:last,seen:!!best})
 }
 const first=points.findIndex(z=>z.seen)
 if(first>0&&first<=rate)for(let i=0;i<first;i++)points[i].x=points[first].x
 let smoothed=points[0]?.x||.5
 const offsets=points.map(({x},i)=>{
 const near=points.slice(Math.max(0,i-1),i+2).map(y=>y.x).sort((a,b)=>a-b)
 let target=near[Math.floor((near.length-1)/2)]
 if(Math.abs(target-smoothed)>.27)smoothed=target
 else if(Math.abs(target-smoothed)>.012)smoothed+=(target-smoothed)*.72
 return windowWidth>=.999?.5:+clamp((smoothed-windowWidth/2)/(1-windowWidth)).toFixed(5)
 })
 // Ease a speaker switch across ~0.4 seconds, centred on the original
 // change. Do not add a trailing delay to pans or ordinary head movement.
 const eased=offsets.slice()
 const radius=Math.max(1,Math.round(rate*.2))
 for(let i=1;i<offsets.length;i++){
  if(Math.abs(offsets[i]-offsets[i-1])<.24)continue
  const a=Math.max(0,i-radius),b=Math.min(offsets.length-1,i+radius)
  for(let k=a+1;k<b;k++){
   const t=(k-a)/(b-a)
   eased[k]=offsets[a]+(offsets[b]-offsets[a])*t*t*(3-2*t)
  }
  i=b
 }
 return {start,rate,hits,offsets:eased}
}
async function track(file,m,c,dir,j,ff,talk=true){
 const rate=talk&&m.a?10:5,levels=[]
 const cache=file+cacheName('.focus-v6-',m)+rate+'-'+Number(c.start).toFixed(3)+'-'+Number(c.end).toFixed(3)+'.json'
 if(fs.existsSync(cache)){
  const data=JSON.parse(fs.readFileSync(cache))
  if(Object.hasOwn(data,'split'))return data
 }
 const all=[],size=320*240*3
 for(let s=c.start;s<c.end-.01;s+=20){
 const d=Math.min(20,c.end-s)
 await ff(['-ss',String(s),'-i',file,'-t',String(d),'-map','0:v:0','-vf','fps='+rate+':start_time=0,scale=320:240','-pix_fmt','rgb24','-f','rawvideo','faces.raw',...(rate===10?['-t',String(d),'-map','0:a:0','-af',clock(8000),'-ac','1','-ar','8000','-f','s16le','voice.raw']:[])],dir,j)
 const buf=fs.readFileSync(p.join(dir,'faces.raw')),audio=rate===10?fs.readFileSync(p.join(dir,'voice.raw')):null
 for(let i=0;i+size<=buf.length;i+=size){
 if(j.cancel)throw Error('Đã hủy')
 const frame=buf.subarray(i,i+size),faces=await detect(frame)
 if(audio){
 levels.push(speaker.energy(audio,i/size,rate))
 if(faces.length>1)for(const f of faces.slice(0,5))f.lip=await speaker.mouth(frame,f,m.w/m.h)
 }
 all.push(faces)
 }
 }
 const info=rate===10?speaker.select(all,levels,rate):null
 const result=pathFor(info?.evidence?info.chosen:all,m.w/m.h,c.start,rate)
 result.split=speaker.splitSuggestion(all,rate)
 if(info)Object.assign(result,{multi:info.multi,evidence:info.evidence,switches:info.switches,neutral:pathFor(all,m.w/m.h,c.start,rate).offsets})
 fs.writeFileSync(cache,JSON.stringify(result));return result
}
function crop(track,start,duration,dir,w,h){
 const pts=track?.offsets
 if(!pts?.length||!track.hits)return ''
 let commands=[]
 for(let i=0;i<Math.ceil(duration*30);i++){
 const t=i/30,u=Math.max(0,Math.min(pts.length-1,(start+t-track.start)*track.rate)),k=Math.floor(u)
 const x=clamp(pts[k]+((pts[k+1]??pts[k])-pts[k])*(u-k))
 if(!Number.isFinite(x))return ''
 commands.push(t.toFixed(6)+' crop@follow x (iw-ow)*'+x.toFixed(5)+';')
 }
 fs.writeFileSync(p.join(dir,'follow.txt'),commands.join('\n'))
 return 'increase,sendcmd=f=follow.txt,crop@follow='+w+':'+h+':(iw-ow)*'+clamp(pts[0])+':(ih-oh)/2'
}
function podcastFilter(split,m,w,h){
 const coordinate=(v,fallback)=>Number.isFinite(v)?clamp(v):fallback
 const left=coordinate(split?.left,.25),right=coordinate(split?.right,.75)
 const even=n=>Math.max(2,2*Math.floor(n/2)),aspect=w/(h/2)
 const width=even(Math.min(m.h*aspect,m.w*Math.max(.32,Math.min(.6,right-left))))
 const height=even(width/aspect)
 function pane(label,x,y){
  const px=2*Math.floor(Math.max(0,Math.min(m.w-width,x*m.w-width/2))/2)
  const py=2*Math.floor(Math.max(0,Math.min(m.h-height,coordinate(y,.42)*m.h-height*.42))/2)
  return '[src'+label+']crop='+[width,height,px,py].join(':')+',scale='+w+':'+h/2+',setsar=1[pane'+label+']'
 }
 return 'split=2[srcL][srcR];'+pane('L',left,split?.leftY)+';'+pane('R',right,split?.rightY)+';[paneL][paneR]vstack=inputs=2'
}
module.exports={track,crop,detect,pathFor,podcastFilter}

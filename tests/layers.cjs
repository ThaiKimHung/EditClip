'use strict'
const {tool}=require('../src/server/platform.cjs')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto'),{execFile,execFileSync}=require('node:child_process')
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-layers-'))
const {media,task,ff,out,root}=require('../src/server/engine.cjs'),{sample,cutout}=require('../src/server/layer-media.cjs')
const video=randomUUID()+'.mp4',photo=randomUUID()+'.png'
const probe=file=>JSON.parse(execFileSync(tool('ffprobe'),['-v','error','-show_streams','-of','json',file],{windowsHide:true})).streams
async function test(){
 await ff(['-f','lavfi','-i','color=c=blue:size=320x180:rate=60','-f','lavfi','-i','sine=frequency=500','-t','1','-c:v','libx264','-c:a','aac',media(video)])
 await ff(['-f','lavfi','-i','color=c=red:size=80x80','-frames:v','1',media(photo)])
 assert.ok((await sample(video,null)).length)
 assert.ok((await sample(video,.5)).length)
 let transparent
 for(const id of [photo,video]){
  const result=await cutout({id,offset:0,length:.22},{})
  assert.ok(result.alpha)
  if(id===video){
   assert.ok(result.a)
   assert.equal(probe(media(result.id))[0].tags.alpha_mode,'1')
   transparent=result.id
  }
  console.log('AI',result)
 }
 const clips=[{id:video,start:0,end:1,lines:[],volume:1}]
 const layers=[{kind:'image',id:photo,x:.25,y:.5,scale:.16,at:0,duration:1,keys:[{t:0,x:.25},{t:1,x:.75}]},{kind:'text',text:'LumaCut',at:0,duration:1,y:.15,scale:.07},{kind:'subtitle',text:'Phụ đề',at:0,duration:1,y:.85,scale:.06},{kind:'audio',id:video,at:0,duration:.5,speed:2,reverse:true,volume:.2}]
 layers.push({kind:'video',id:transparent,alpha:true,at:0,duration:.2,x:.8,y:.2,scale:.2})
 for(const resolution of [720,1080,2160]){
  const fps=resolution===720?30:60
  const opt={resolution,fps,ratio:'16:9',layers,multitrack:true}
  const j={},start=Date.now()
  let peak=0,reading=false
  const check=()=>{if(!reading){reading=true;execFile('nvidia-smi',['--query-gpu=memory.used','--format=csv,noheader,nounits'],{windowsHide:true},(e,v)=>{reading=false;if(!e)peak=Math.max(peak,parseInt(v))})}}
  check()
  const poll=setInterval(check,250)
  let result
  try{result=await task({mode:'merge',clips,opt},j)}finally{clearInterval(poll)}
  const file=path.join(out,result[0])
  const [v,a]=probe(file)
  console.log(resolution,v.width,v.height,v.r_frame_rate,a.codec_name,Date.now()-start,'ms GPU',j.gpu,'peak MiB',peak)
  assert.equal(v.height,resolution);assert.equal(v.r_frame_rate,fps+'/1');assert.equal(a.codec_name,'aac')
  if(resolution===720){
   await task({mode:'preview',clips,opt},{})
   const preview=path.join(home,'Preview.mp4')
   for(const f of [preview,file]){
    for(const t of [.2,.8]){
     const rgb=execFileSync(tool('ffmpeg'),['-loglevel','error','-ss',String(t),'-i',f,'-frames:v','1','-vf','crop=8:8:'+Math.round(1280*(.25+.5*t))+':360','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{windowsHide:true})
     assert.ok(rgb[0]>200&&rgb[2]<50,'overlay '+rgb.slice(0,3).toJSON().data)
    }
   }
  }
 }
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:4}))

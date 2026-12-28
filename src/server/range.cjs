'use strict'
// One part of the timeline (opt.range, in seconds): it is rendered as usual and the last encode keeps the chosen
// frames, so that transitions, music, captions and layers are those of the full export. Only the clips the range needs
// are drawn. Black and silence stand for the time before them and nothing for the time after, so that no position moves:
// music, ducking, layers, their keys and effects need no offset.
// shortcut: music, layers and the last encode still run through the time before the range; offset them if a late range
// of a long timeline takes too long.
const fs=require('node:fs'),p=require('node:path')
const exporter=require('./export.cjs'),{clock}=require('./clock.cjs')
// The first and the past-the-last frame of the full export, or nothing when all of it is wanted.
function frames(range,total,fps){
 const {from,to}=range||{}
 if(!Number.isFinite(from)||!Number.isFinite(to))return
 const a=Math.max(0,Math.min(total,from)),b=Math.max(0,Math.min(total,to))
 // The page allows .1 s up to the exact end, and the end of the export is rounded to a frame.
 if(b-a<.1-.5/fps-1e-9)return
 const part=[Math.round(a*fps),Math.round(b*fps)]
 if(part[0]>0||part[1]<Math.round(total*fps))return part
}
// The first and the last clip that have to be drawn for the frames [a,b). items: {at, the first frame; seconds; out, the
// transition into the next clip}.
function needed(items,[a,b],fps,{opt,layers}){
 // Ducking and the limiter of the mix depend on what was heard just before.
 const before=opt.music&&Number(opt.duck)>0||layers.some(l=>l.kind==='audio'||l.kind==='video')?2*fps:0
 let first=items.findIndex(x=>x.at+Math.round(x.seconds*fps)>a-before)
 // A transition shows the end of the clip before it.
 if(items[first-1]?.out){
  first--
  // That clip is drawn without its own transition and still ends on the same picture, unless that lasts all through it.
  while(items[first-1]?.out&&items[first-1].out.duration>items[first].seconds-1.5/fps)first--
 }
 return [first,items.findLastIndex(x=>x.at<b)]
}
// The files that stand for the frames before the first drawn clip, as lines of the list that joins them. Their picture
// is made from the clip `from`, so that both are marked alike; one second is encoded once and listed again and again.
async function filler({ff,dir,j,w,h,fps,frames,from,choice}){
 const lines=[]
 for(const [name,n,times] of [['black.mov',fps,Math.floor(frames/fps)],['rest.mov',frames%fps,1]]){
  if(!n||!times)continue
  await exporter.encode({ff,dir,j,w,h},choice,codec=>ff(['-i',from,'-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-vf','trim=end_frame=1,drawbox=color=black:t=fill,tpad=stop_mode=clone:stop='+(n-1),'-map','0:v','-map','1:a','-r',String(fps),'-t',String(n/fps),...codec,'-pix_fmt','yuv420p','-c:a','pcm_s16le',name],dir,j))
  lines.push(...Array(times).fill('file '+name))
 }
 return lines
}
// Replaces done.mp4 in the job folder with those frames and their sound.
async function cut({dir,j,ff,run,w,h,fps,frames:[a,b],choice}){
 fs.renameSync(p.join(dir,'done.mp4'),p.join(dir,'whole.mp4'))
 // The picture of a single clip starts a moment late, as its sound does, so the sound is cut that much later too.
 const late=parseFloat(await run('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=start_time','-of','csv=p=0','whole.mp4'],dir,j))||0
 const first=Math.round((late+a/fps)*48000),last=first+Math.round((b-a)/fps*48000)
 const graph='[0:v]trim=start_frame='+a+':end_frame='+b+',setpts=PTS-STARTPTS[v];[0:a]'+clock(48000)+',atrim=start_sample='+first+':end_sample='+last+',asetpts=PTS-STARTPTS[a]'
 j.status='Cắt đoạn đã chọn'
 // Clips keep the colour tags of their files. Where these change, a graph started anew would count the frames from zero.
 await exporter.encode({ff,dir,j,w,h},choice,codec=>ff(['-reinit_filter','0','-i','whole.mp4','-filter_complex',graph,'-map','[v]','-map','[a]','-r',String(fps),...codec,'-pix_fmt','yuv420p','-c:a','aac','-b:a',choice.audio,'-movflags','+faststart','done.mp4'],dir,j))
}
module.exports={frames,needed,filler,cut}

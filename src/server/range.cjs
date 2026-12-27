'use strict'
// One part of the timeline (opt.range, in seconds): everything is rendered as usual and the last encode keeps the
// chosen frames, so that transitions, music, captions and layers are those of the full export.
// shortcut: clips outside the range are rendered too; leave them out (see parts in follow.cjs) if a short part of a
// long timeline takes too long.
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
// Replaces done.mp4 in the job folder with those frames and their sound.
async function cut({dir,j,ff,run,w,h,fps,frames:[a,b],choice}){
 fs.renameSync(p.join(dir,'done.mp4'),p.join(dir,'whole.mp4'))
 // The picture of a single clip starts a moment late, as its sound does, so the sound is cut that much later too.
 const late=parseFloat(await run('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=start_time','-of','csv=p=0','whole.mp4'],dir,j))||0
 const first=Math.round((late+a/fps)*48000),last=first+Math.round((b-a)/fps*48000)
 const graph='[0:v]trim=start_frame='+a+':end_frame='+b+',setpts=PTS-STARTPTS[v];[0:a]'+clock(48000)+',atrim=start_sample='+first+':end_sample='+last+',asetpts=PTS-STARTPTS[a]'
 j.status='Cắt đoạn đã chọn'
 await exporter.encode({ff,dir,j,w,h},choice,codec=>ff(['-i','whole.mp4','-filter_complex',graph,'-map','[v]','-map','[a]','-r',String(fps),...codec,'-pix_fmt','yuv420p','-c:a','aac','-b:a',choice.audio,'-movflags','+faststart','done.mp4'],dir,j))
}
module.exports={frames,cut}

'use strict'
const fs=require('node:fs'),p=require('node:path')
const Auto=require('../shared/auto.js')
async function quiet(file,m,c,dir,j,ff){
 if(!m.a)return []
 const cache=file+'.silence1-'+Number(c.start).toFixed(3)+'-'+Number(c.end).toFixed(3)+'.json'
 if(fs.existsSync(cache))return JSON.parse(fs.readFileSync(cache))
 await ff(['-ss',String(c.start),'-t',String(c.end-c.start),'-i',file,'-vn','-ac','1','-ar','8000','-f','s16le','quiet.raw'],dir,j)
 const data=fs.readFileSync(p.join(dir,'quiet.raw')),levels=[]
 for(let i=0;i<data.length;i+=320){
 let energy=0
 for(let k=i;k<Math.min(data.length,i+320);k+=2)energy+=(data.readInt16LE(k)/32768)**2
 levels.push(Math.sqrt(energy/160))
 }
 const high=[...levels].sort((a,b)=>a-b)[Math.floor(levels.length*.95)]||0
 const threshold=Math.min(.012,high*.075),out=[]
 if(high>.0005){
 for(let i=0;i<levels.length;i++){
 if(levels[i]>threshold)continue
 let a=i
 while(i<levels.length&&levels[i]<=threshold)i++
 if(i-a>=12)out.push([c.start+a*.02,Math.min(c.end,c.start+i*.02)])
 }}
 fs.writeFileSync(cache,JSON.stringify(out));return out
}
function chime(dir,plan,opts){
 const hz=48000,buf=Buffer.alloc(2*Math.ceil(plan.length*hz))
 const vol=Math.min(.35,Math.max(0,Number(opts.sfxLevel??12)/100))
 for(const at of plan.sounds){
 for(let i=0;i<hz*.26;i++){
 const k=2*(Math.round(at*hz)+i)
 if(k>=buf.length)break
 let t=i/hz,amp=Math.min(1,t*200)*Math.exp(-17*t)
 let wave=opts.tone==='pop'?Math.sin(2*Math.PI*(620*t-990*t*t)):.64*Math.sin(2*Math.PI*t*880)+.36*Math.sin(2*Math.PI*t*1320)
 buf.writeInt16LE(Math.round(32767*vol*amp*wave),k)
 }}
 fs.writeFileSync(p.join(dir,'sfx.raw'),buf)
}
function prepare(c,opt,i){
 const opts=c.auto||opt,plan=Auto.plan(c,opts,i)
 return {opts,plan,captionClip:{...c,start:0,end:plan.length,lines:c.lines?.length?plan.clean:[]}}
}
function graph({plan,opts},m,w,h,dir,media,vf,volume){
 const inputs=[],filters=[],a=m.a?'0:a:0':'1:a:0'
 let input=m.a?1:2
 const skip=plan.gaps.map(g=>'between(n,'+g.a+','+(g.b-1)+')').join('+')
 const cut=skip?",select='not("+skip+")',setpts=N/(30*TB)":''
 const acut=skip?",asetnsamples=n=1600:p=1,aselect='not("+skip+")',asetpts=N/SR/TB":''
 let zoom=''
 if(plan.zoom)zoom=",zoompan=z='1+"+plan.zoom+"*max(0,1-abs(on/30-"+plan.zoomAt+")/0.85)':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=1:s="+w+'x'+h+':fps=30'
 filters.push('[0:v:0]'+vf+cut+zoom+'[v0]')
 filters.push('['+a+']aresample=48000,aformat=channel_layouts=stereo,volume='+volume+',apad'+acut+'[voice]')
 let v='v0'
 for(const [i,r] of plan.rolls.entries()){
 const duration=r.e-r.s
 inputs.push('-ss',String(Math.max(0,Number(r.offset)||0)),'-t',String(duration),'-i',media(r.id))
 filters.push('['+(input++)+':v:0]fps=30,scale='+w+':'+h+':force_original_aspect_ratio=increase,crop='+w+':'+h+',setsar=1,setpts=PTS-STARTPTS+'+r.s+'/TB[b'+i+']')
 filters.push('['+v+'][b'+i+']overlay=eof_action=pass:repeatlast=0:enable=\'between(t,'+r.s+','+r.e+')\'[v'+(i+1)+']')
 v='v'+(i+1)
 }
 filters.push('['+v+']ass=sub.ass[outv]')
 if(plan.sounds.length){
 chime(dir,plan,opts)
 inputs.push('-f','s16le','-ar','48000','-ac','1','-i','sfx.raw')
 filters.push('[voice]['+input+':a:0]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95:latency=1[outa]')
 }else filters.push('[voice]anull[outa]')
 fs.writeFileSync(p.join(dir,'graph.txt'),filters.join(';\n'))
 return [...inputs,'-/filter_complex','graph.txt','-map','[outv]','-map','[outa]','-t',String(plan.length)]
}
module.exports={quiet,prepare,graph}

'use strict'
const fs=require('node:fs'),p=require('node:path')
const Auto=require('../shared/auto.js'),Track=require('../shared/track.js')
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
 if(plan.refused)throw Error(plan.refused)
 return {opts,plan,smooth:Track.smooth(c),captionClip:{...c,start:0,end:plan.length,lines:c.lines?.length?plan.clean:[]}}
}
// Framing and colour of one clip. follow is the face tracking crop, which replaces manual framing.
function picture(c,opt,m,w,h,follow){
 const fill=Track.fill(opt.fill),podcast=c.splitScreen===true&&opt.ratio==='9:16'
 const presets={mono:',hue=s=0',warm:',colorbalance=rs=.12:bs=-.1',bold:',eq=saturation=1.35:contrast=1.1'}
 const fx=Object.hasOwn(presets,c.fx)?presets[c.fx]:''
 const a=Track.adj(c)
 let color=fx
 if(a?.temperature)color+=',colorchannelmixer=rr='+(1+.25*a.temperature)+':bb='+(1-.25*a.temperature)
 if(a&&(a.brightness||a.contrast!==1||a.saturation!==1))color+=',eq=brightness='+a.brightness+':contrast='+a.contrast+':saturation='+a.saturation
 const size=w+':'+h,scale='scale='+size+':force_original_aspect_ratio='
 // Followed and split pictures use source coordinates, so they are mirrored afterwards and never turned.
 if(podcast||follow)return (podcast?require('./face.cjs').podcastFilter(c.track?.split,m,w,h):scale+follow+',setsar=1')+(c.flip?',hflip':'')+color
 let pre=({90:'transpose=1,',180:'hflip,vflip,',270:'transpose=2,'})[Track.rotate(c)]||''
 if(c.flip)pre+='hflip,'
 if(Track.manual(c)){
 const z=Track.zoom(c),cover=fill==='1'
 const cw=cover?'min(iw,ih*'+w+'/'+h+')/'+z:'iw/'+z,ch=cover?'min(ih,iw*'+h+'/'+w+')/'+z:'ih/'+z
 pre+="crop=w='"+cw+"':h='"+ch+"':x='(iw-ow)*"+Track.cx(c)+"':y='(ih-oh)*"+Track.cy(c)+"',"
 }
 if(fill==='1')return pre+scale+'increase,crop='+size+',setsar=1'+color
 if(fill==='blur'){
 const small=[w,h].map(x=>2*Math.round(x/16)).join(':')
 return pre+'split[back][front];[back]scale='+small+':force_original_aspect_ratio=increase,crop='+small+',gblur=sigma=3,scale='+size+'[blurred];[front]'+scale+'decrease[fitted];[blurred][fitted]overlay=(W-w)/2:(H-h)/2,setsar=1'+color
 }
 const bg=Track.bg(opt.bg),pad='pad='+size+':(ow-iw)/2:(oh-ih)/2'+(bg==='#000000'?'':':color=0x'+bg.slice(1))
 // Coloured bars and the new colour sliders must not tint each other, so grade before padding.
 if(a||bg!=='#000000')return pre+scale+'decrease,setsar=1'+color+','+pad
 return pre+scale+'decrease,'+pad+',setsar=1'+color
}
function zoomFilter(plan,w,h,from=0){
 return "zoompan=z='1+"+plan.zoom+"*max(0,1-abs(on/30"+(from?'+'+from:'')+"-"+plan.zoomAt+")/0.85)':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=1:s="+w+'x'+h+':fps=30'
}
// Balanced, so that hundreds of cuts do not nest deeply in the expression parser.
const sum=terms=>terms.length>1?'('+sum(terms.slice(0,terms.length>>1))+'+'+sum(terms.slice(terms.length>>1))+')':terms[0]
// A 5 ms ramp on each side of every joint of the user's cuts hides the click. Sound is still in source time here,
// one 1600 sample chunk per source frame, so no length changes.
function joints(plan){
 const ramp=(chunks,gain)=>chunks.length?",aeval=exprs='val(0)*"+gain+"|val(1)*"+gain+"':c=same:enable='"+sum(chunks.map(k=>'eq(n,'+k+')'))+"'":''
 return ramp(plan.gaps.filter(g=>g.a>0).map(g=>g.a-1),'min(1,(1599-mod(n,1600))/240)')+
  ramp(plan.gaps.filter(g=>g.b<plan.frames).map(g=>g.b),'min(1,mod(n,1600)/240)')+
  // After a cut that ends the clip, what the source holds past the planned frames is silenced.
  (plan.gaps.at(-1).b===plan.frames?",volume=0:enable='gte(n,"+plan.frames+")'":'')
}
// seconds: length on the output timeline. early: vf already applied the speed. into: transition from the
// previous clip ({file,type,duration}). dipIn/dipOut: 10 ms sound ramps that hide the click at a transition.
function graph({plan,opts,smooth},m,w,h,dir,media,vf,volume,{seconds=plan.length,fps=30,early=false,pad=false,into,dipIn,dipOut}={}){
 const inputs=[],filters=[],a=m.a?'0:a:0':'1:a:0'
 let input=m.a?1:2
 const terms=plan.gaps.map(g=>'between(n,'+g.a+','+(g.b-1)+')')
 const skip=plan.manual?sum(terms):terms.join('+')
 // A cut of the user's that ends the clip also takes the picture the source holds past the planned frames. Sound
 // must keep coming there (muted above): it is padded without end, and FFmpeg stops on output past -t only.
 const end=plan.gaps.at(-1)
 const vskip=plan.manual&&end.b===plan.frames?skip+'+gte(n,'+plan.frames+')':skip
 const speed=plan.speed
 // A 1/30 time base would truncate retimed stamps, so it is refined first.
 const fine=speed===1?'':',settb=AVTB'
 let cut=skip?",select='not("+vskip+")'"+fine+",setpts=N/("+30*speed+"*TB)":''
 if(!cut&&speed!==1&&!early)cut=fine+',setpts=(PTS-STARTPTS)/'+speed
 const rate=plan.zoom?30:fps
 // Motion interpolation builds new pictures between the slowed ones instead of repeating them.
 const resample=smooth?'minterpolate=fps='+rate+':mi_mode=mci':'fps='+rate
 if(speed!==1&&!early)cut+=','+resample
 if(smooth){
  // With the speed already applied, vf holds the frame rate conversion that has to be replaced.
  if(early){vf=vf.replace(',fps='+rate+',',',');cut=','+resample}
  // It needs frames after the one it is on, so the last source frame is held for it, after the cuts: a cut at the
  // end would remove the held frames. There they last as long as frames of normal speed.
  if(skip)cut=cut.replace(','+resample,',tpad=stop_mode=clone:stop='+Math.ceil(3/speed)+','+resample)
  else vf='tpad=stop_mode=clone:stop=3,'+vf
 }
 const acut=skip?",asetnsamples=n=1600:p=1"+(plan.manual?joints(plan):'')+",aselect='not("+skip+")',asetpts=N/SR/TB":''
 const zoom=plan.zoom?','+zoomFilter(plan,w,h):''
 filters.push('[0:v:0]'+vf+cut+zoom+'[v0]')
 filters.push('['+a+']aresample=48000,aformat=channel_layouts=stereo,volume='+volume+',apad'+acut+(speed===1?'':',rubberband=tempo='+speed+':transients=smooth:window=short')+'[voice]')
 let v='v0'
 for(const [i,r] of plan.rolls.entries()){
 const duration=r.e-r.s
 inputs.push('-ss',String(Math.max(0,Number(r.offset)||0)),'-t',String(duration),'-i',media(r.id))
 filters.push('['+(input++)+':v:0]fps=30,scale='+w+':'+h+':force_original_aspect_ratio=increase,crop='+w+':'+h+',setsar=1,setpts=PTS-STARTPTS+'+r.s+'/TB[b'+i+']')
 filters.push('['+v+'][b'+i+']overlay=eof_action=pass:repeatlast=0:enable=\'between(t,'+r.s+','+r.e+')\'[v'+(i+1)+']')
 v='v'+(i+1)
 }
 // A few spare frames keep retimed pictures from ending a frame short; -t trims them.
 const last='['+v+']ass=sub.ass'+(pad?',tpad=stop_mode=clone:stop_duration=0.2':'')
 const ramp=[...(dipIn?['afade=t=in:d=0.01']:[]),...(dipOut?['afade=t=out:st='+Math.max(0,seconds-.01)+':d=0.01']:[])].join(',')
 let sfx=-1
 if(plan.sounds.length){
 chime(dir,plan,opts)
 inputs.push('-f','s16le','-ar','48000','-ac','1','-i','sfx.raw')
 sfx=input++
 }
 if(into){
 inputs.push('-i',into.file)
 const same=',fps='+fps+',settb=AVTB,format=yuv420p,setsar=1'
 filters.push(last+same+'[incoming]','['+(input++)+':v:0]'+same.slice(1)+'[outgoing]','[outgoing][incoming]xfade=transition='+into.type+':duration='+into.duration+':offset=0[outv]')
 }else filters.push(last+'[outv]')
 if(sfx>=0)filters.push('[voice]['+sfx+':a:0]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95:latency=1'+(ramp?','+ramp:'')+'[outa]')
 else filters.push('[voice]'+(ramp||'anull')+'[outa]')
 fs.writeFileSync(p.join(dir,'graph.txt'),filters.join(';\n'))
 return [...inputs,'-/filter_complex','graph.txt','-map','[outv]','-map','[outa]','-t',String(seconds)]
}
module.exports={quiet,prepare,graph,picture,zoomFilter}

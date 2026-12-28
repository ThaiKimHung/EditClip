'use strict'
const fs=require('node:fs'),p=require('node:path')
const Auto=require('../shared/auto.js'),Track=require('../shared/track.js'),Look=require('../shared/look.js'),Tone=require('../shared/tone.js'),tones=require('./tone.cjs')
const {clock,cacheName}=require('./clock.cjs')
async function quiet(file,m,c,dir,j,ff){
 if(!m.a)return []
 const cache=file+cacheName('.silence1-',m)+Number(c.start).toFixed(3)+'-'+Number(c.end).toFixed(3)+'.json'
 if(fs.existsSync(cache))return JSON.parse(fs.readFileSync(cache))
 await ff(['-ss',String(c.start),'-t',String(c.end-c.start),'-i',file,'-vn','-af',clock(8000),'-ac','1','-ar','8000','-f','s16le','quiet.raw'],dir,j)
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
// What a shortened clip keeps of the plan of the whole one: {skip,clean,sounds,opts}, the times still those of the whole
// clip. A symbol, so that a project cannot bring it.
const KEPT=Symbol('kept')
function prepare(c,opt,i){
 const opts=c.auto||opt,plan=Auto.plan(c,opts,i)
 if(plan.refused)throw Error(plan.refused)
 const kept=c[KEPT]
 if(kept){
 const move=t=>t-kept.skip
 plan.clean=kept.clean.map(x=>({...x,s:move(x.s),e:move(x.e),times:x.times.map(move)}))
 plan.sounds=kept.sounds.map(move).filter(t=>t>=0&&t<plan.length)
 }
 return {opts:kept?.opts||opts,plan,smooth:Track.smooth(c),captionClip:{...c,start:0,end:plan.length,skipped:kept?.skip||0,lines:c.lines?.length?plan.clean:[]}}
}
// Framing and colour of one clip. follow is the face tracking crop, which replaces manual framing.
function picture(c,opt,m,w,h,follow){
 const fill=Track.fill(opt.fill),podcast=c.splitScreen===true&&opt.ratio==='9:16'
 const presets={mono:',hue=s=0',warm:',colorbalance=rs=.12:bs=-.1',bold:',eq=saturation=1.35:contrast=1.1'}
 const more=Track.look(c.fx),fx=Object.hasOwn(presets,c.fx)?presets[c.fx]:more?','+Look.preset(more).ff:''
 const a=Track.adj(c),tone=Tone.clean(c.tone),skin=Tone.strength(c.skin)
 // The files these filters read are written by tones.write. Skin is smoothed before any colour.
 let color=(skin?tones.smooth(skin,w)+',format=yuv420p':'')+fx
 if(a?.temperature)color+=',colorchannelmixer=rr='+(1+.25*a.temperature)+':bb='+(1-.25*a.temperature)
 if(a&&(a.brightness||a.contrast!==1||a.saturation!==1))color+=',eq=brightness='+a.brightness+':contrast='+a.contrast+':saturation='+a.saturation
 if(tone)color+=','+tones.grade(tone)+',format=yuv420p'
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
 // So do the looks of layers, some of which lift black. The first three stay as they were in older projects.
 if(a||tone||bg!=='#000000'||fx&&!Object.hasOwn(presets,c.fx))return pre+scale+'decrease,setsar=1'+color+','+pad
 return pre+scale+'decrease,'+pad+',setsar=1'+color
}
// What each clip adds when the clips differ in their colour tags: one file has one kind of colour, and FFmpeg loses frames
// or shifts colours where the tags change. Clips alike stay as they are. An HDR first clip decides, else BT.709. Pictures
// and clips that say what they are get converted; other clips only get the tags. mark comes last, as the zoom drops tags.
function alike(all){
 const tags=all.map(m=>m.colour||['unknown','unknown','unknown','unknown'])
 if(new Set(tags.map(String)).size<2)return all.map(()=>({convert:'',mark:''}))
 const [space,primaries,curve]=/^(smpte2084|arib-std-b67)$/.test(tags[0][2])&&tags[0][0]==='bt2020nc'?tags[0]:['bt709','bt709','bt709']
 const matrix=x=>({bt470bg:'bt470',bt2020nc:'bt2020'})[x]||x
 // setparams does not know every name that a file can give.
 const mark=',setparams=colorspace='+space+':color_primaries='+(/^(unknown|reserved)$/.test(primaries)?'bt2020':primaries)+':color_trc='+curve+':range=tv'
 return tags.map(([from,,,,vp8],i)=>({mark,convert:',scale='+(vp8&&/^(bt709|bt470bg|smpte170m|smpte240m|fcc|bt2020nc)$/.test(from)?'in_color_matrix='+matrix(from)+':':'')+(all[i].image||from!=='unknown'?'out_color_matrix='+matrix(space)+':':'')+'out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int,format=yuv420p'}))
}
function zoomFilter(plan,w,h,from=0){
 return "zoompan=z='1+"+plan.zoom+"*max(0,1-abs(on/30"+(from?'+'+from:'')+"-"+plan.zoomAt+")/0.85)':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=1:s="+w+'x'+h+':fps=30'
}
// Balanced, so that hundreds of cuts do not nest deeply in the expression parser.
const sum=terms=>terms.length>1?'('+sum(terms.slice(0,terms.length>>1))+'+'+sum(terms.slice(terms.length>>1))+')':terms[0]
// A speed curve as a setpts filter: time is the kept source time of a frame, the result its output time.
// The tree stays shallow for the expression parser.
function warp(curve,time){
 const tree=rows=>{
  if(rows.length===1)return rows[0].t.toFixed(9)+'+(ld(0)-'+rows[0].s.toFixed(9)+')/'+rows[0].v.toFixed(9)
  const half=rows.length>>1
  return 'if(lt(ld(0),'+rows[half].s.toFixed(9)+'),'+tree(rows.slice(0,half))+','+tree(rows.slice(half))+')'
 }
 return "setpts='st(0,"+time+");("+tree(curve.pieces)+")/TB'"
}
// Lets only the frames of sound pass for which `when` is true. That is what aselect is for, but the one of FFmpeg 8.0 and
// 8.0.1, which the Windows release has, lets every frame pass, so that the sound of all cuts stayed in.
const keep=when=>",ametadata=add:key=keep:value=1:enable='"+when+"',ametadata=select:key=keep"
// The sound of a clip up to its cuts, in source time.
function cutSound(plan){
 const terms=plan.gaps.map(g=>'between(n,'+g.a+','+(g.b-1)+')')
 const skip=plan.manual?sum(terms):terms.join('+')
 return ",apad"+(skip?",asetnsamples=n=1600:p=1"+(plan.manual?joints(plan):'')+keep('not('+skip+')')+',asetpts=N/SR/TB':'')
}
// The sound of a clip at a constant speed other than 1.
const tempo=(plan,skip)=>(skip?'':',asetpts=N/SR/TB')+',rubberband=tempo='+plan.speed+':transients=smooth:window=short'
// How much louder that has to be made: rubberband turns speech and chords down by 2 to 4 dB, other sounds hardly.
// One number for the whole clip, so that its own changes stay. It is what half a second loses on average, without the
// quarter that loses most and the one that loses least, so that a clap or a short piece of music does not change the
// speech around it. Twelve parts of a long clip tell enough.
async function gain(plan,volume,input,dir,j,ff){
 const whole=plan.length*plan.speed,parts=whole>240?keep('lt(mod(t,'+whole/12+'),15)')+',asetpts=N/SR/TB':''
 const measure=(n,name)=>',asetnsamples=n='+Math.round(n)+':p=0,astats=metadata=1:reset=1:measure_perchannel=none:measure_overall=RMS_level,ametadata=print:file='+name
 fs.writeFileSync(p.join(dir,'level.txt'),'[0:a:0]'+clock(48000)+',aformat=sample_fmts=fltp:channel_layouts=stereo,volume='+volume+cutSound(plan)+',atrim=duration='+whole+parts+',asplit[a][b];[a]anull'+measure(24000,'before.txt')+'[x];[b]anull'+tempo(plan,plan.gaps.length)+measure(24000/plan.speed,'after.txt')+'[y]')
 await ff([...input,'-/filter_complex','level.txt','-map','[x]','-f','null','-','-map','[y]','-f','null','-'],dir,j)
 // Silence is "-inf".
 const [was,now]=['before.txt','after.txt'].map(name=>{
  const file=p.join(dir,name),text=fs.existsSync(file)?fs.readFileSync(file,'utf8'):''
  return [...text.matchAll(/Overall\.RMS_level=(\S+)/g)].map(x=>Number(x[1])||-200)
 })
 // Only the parts where something is heard, not the pauses.
 const heard=Math.max(-70,[...was].sort((a,b)=>a-b)[Math.floor(was.length*.8)]-20),lost=was.map((v,i)=>v>heard&&now[i]>-200?v-now[i]:null).filter(v=>v!==null).sort((a,b)=>a-b)
 const usual=lost.slice(Math.floor(lost.length/4),Math.ceil(lost.length*3/4))
 return usual.length?Math.min(6,Math.max(0,usual.reduce((a,b)=>a+b)/usual.length)):0
}
// Sound of a clip with a speed curve: the kept sound is written out, then stretched along the curve.
// The file it returns replaces the sound of the source in graph. input selects the clip in the source file.
async function voice(plan,volume,input,dir,j,ff){
 fs.writeFileSync(p.join(dir,'voice.txt'),'[0:a:0]'+clock(48000)+',aformat=channel_layouts=stereo,volume='+volume+cutSound(plan)+'[a]')
 // A little more than is kept, for the last windows.
 await ff([...input,'-/filter_complex','voice.txt','-map','[a]','-t',String(plan.ramp.whole+.1),'-f','f32le','-ar','48000','-ac','2','voice.raw'],dir,j)
 await stretch(p.join(dir,'voice.raw'),p.join(dir,'voice.f32'),plan.ramp,j)
 fs.rmSync(p.join(dir,'voice.raw'))
 return 'voice.f32'
}
// Time stretching that keeps the pitch and follows the curve: 20 ms windows of the source are laid 10 ms apart,
// each taken within 6 ms of where the curve wants it, at the place that best continues the one before.
// Rubberband and atempo drift by several frames when their tempo changes while running.
// Stereo float samples at 48 kHz, read and written in blocks so that long clips need little memory.
// With `glide` the pitch goes with the speed instead, as on a tape: the samples are read at the speed of the curve,
// through a filter that leaves out what would be too high to hear or fold back when it is fast.
async function stretch(from,to,curve,j,glide=false){
 const rate=48000,size=960,hop=480,reach=288,total=Math.round(curve.length*rate)
 // sin(pi x)/(pi x) under a Hann window that ends at 16, in steps of 1/512.
 const sinc=glide&&Float32Array.from({length:16*512+2},(_,i)=>{const x=i/512;return x>=16?0:(x?Math.sin(Math.PI*x)/(Math.PI*x):1)*(.5+.5*Math.cos(Math.PI*x/16))})
 const window=Float64Array.from({length:size},(_,i)=>.5-.5*Math.cos(2*Math.PI*(i+.5)/size))
 const input=fs.openSync(from,'r'),output=fs.openSync(to,'w')
 try{
  const frames=Math.floor(fs.fstatSync(input).size/8),cache=new Float32Array(2*rate*4)
  let base=0,filled=0
  // Makes [a,b) of the source available; the windows only ever move a little backwards.
  const load=(a,b)=>{
   a=Math.max(0,a);b=Math.min(frames,b)
   if(a>=base&&b<=base+filled)return
   base=Math.max(0,a-rate/2);filled=Math.min(cache.length/2,frames-base)
   fs.readSync(input,new Uint8Array(cache.buffer,0,filled*8),0,filled*8,base*8)
  }
  const sample=(i,side)=>i>=base&&i<base+filled?cache[2*(i-base)+side]:0
  const mono=i=>sample(i,0)+sample(i,1)
  const sum=new Float32Array(2*size),block=new Float32Array(2*rate)
  let used=0,previous=null,turn=0
  const flush=()=>{fs.writeSync(output,new Uint8Array(block.buffer,0,used*8));used=0}
  for(let n=0;glide&&n<total;n++){
   const time=n/rate,at=curve.src(time)*rate,step=Math.min(1,1/curve.speedAt(time)),wide=16/step
   const first=Math.ceil(at-wide),last=Math.floor(at+wide)
   load(first,last+1)
   let left=0,right=0
   for(let i=first;i<=last;i++){const k=step*sinc[Math.round(Math.abs(i-at)*step*512)];left+=k*sample(i,0);right+=k*sample(i,1)}
   block[2*used]=left;block[2*used+1]=right
   if(++used===rate){
    flush();await new Promise(setImmediate)
    if(j.cancel)throw Error('Đã hủy')
   }
  }
  for(let pos=-hop;!glide&&pos<total;pos+=hop){
   const time=(pos+hop)/rate
   // In slow motion a sound starts to be heard up to a window early; reading a little behind makes up for it.
   const ideal=Math.round((curve.src(time)-.004*Math.max(0,1-curve.speedAt(time)))*rate)-hop
   let best=ideal
   if(previous!==null){
    const next=previous+hop
    load(Math.min(next,ideal-reach),Math.max(next,ideal+reach)+size)
    if(Math.abs(next-ideal)<=reach)best=next
    else{
     const score=(start,step)=>{
      let match=0,power=1e-9
      for(let i=0;i<hop;i+=step){const x=mono(start+i);match+=x*mono(next+i);power+=x*x}
      return match/Math.sqrt(power)
     }
     let top=-Infinity
     for(let start=ideal-reach;start<=ideal+reach;start+=6){const s=score(start,6);if(s>top){top=s;best=start}}
     const coarse=best
     top=-Infinity
     for(let start=coarse-5;start<=coarse+5;start++){const s=score(start,2);if(s>top){top=s;best=start}}
    }
   }else load(ideal,ideal+size)
   for(let i=0;i<size;i++){sum[2*i]+=window[i]*sample(best+i,0);sum[2*i+1]+=window[i]*sample(best+i,1)}
   previous=best
   // The first half of the sum is complete; the part before time zero is dropped.
   const count=pos<0?0:Math.min(hop,total-pos)
   if(used+count>rate)flush()
   block.set(sum.subarray(0,2*count),2*used);used+=count
   sum.copyWithin(0,2*hop);sum.fill(0,2*(size-hop))
   if(++turn%500===0){
    await new Promise(setImmediate)
    if(j.cancel)throw Error('Đã hủy')
   }
  }
  flush()
 }finally{fs.closeSync(input);fs.closeSync(output)}
}
// A 5 ms ramp on each side of every joint of the user's cuts hides the click. Sound is still in source time here,
// one 1600 sample chunk per source frame, so no length changes.
function joints(plan){
 const ramp=(chunks,gain)=>chunks.length?",aeval=exprs='val(0)*"+gain+"|val(1)*"+gain+"':c=same:enable='"+sum(chunks.map(k=>'eq(n,'+k+')'))+"'":''
 // The ramped chunks do not say that they are stereo, which stops amix. A change of format writes it down again.
 return ramp(plan.gaps.filter(g=>g.a>0).map(g=>g.a-1),'min(1,(1599-mod(n,1600))/240)')+
  ramp(plan.gaps.filter(g=>g.b<plan.frames).map(g=>g.b),'min(1,mod(n,1600)/240)')+',aformat=sample_fmts=fltp:channel_layouts=stereo'+
  // After a cut that ends the clip, what the source holds past the planned frames is silenced.
  (plan.gaps.at(-1).b===plan.frames?",volume=0:enable='gte(n,"+plan.frames+")'":'')
}
// seconds: length on the output timeline. early: vf already applied the speed. into: transition from the
// previous clip ({file,type,duration}). dipIn/dipOut: 10 ms sound ramps that hide the click at a transition.
// stretched: the sound already following the speed curve, see voice. louder: decibels that a constant speed needs,
// with a limiter for the peaks that would get too high.
function graph({plan,opts,smooth},m,w,h,dir,media,vf,volume,{seconds=plan.length,fps=30,early=false,pad=false,into,dipIn,dipOut,stretched,louder,mark=''}={}){
 const inputs=[],filters=[],a=m.a?'0:a:0':'1:a:0'
 let input=m.a?1:2
 const terms=plan.gaps.map(g=>'between(n,'+g.a+','+(g.b-1)+')')
 const skip=plan.manual?sum(terms):terms.join('+')
 // A cut of the user's that ends the clip also takes the picture the source holds past the planned frames. Sound
 // must keep coming there (muted above): it is padded without end, and FFmpeg stops on output past -t only.
 const end=plan.gaps.at(-1)
 const vskip=plan.manual&&end.b===plan.frames?skip+'+gte(n,'+plan.frames+')':skip
 const speed=plan.speed,curve=plan.ramp,retimed=!!curve||speed!==1
 // A 1/30 time base would truncate retimed stamps, so it is refined first.
 const fine=retimed?',settb=AVTB':''
 let cut=skip?",select='not("+vskip+")'"+fine+','+(curve?warp(curve,'N/30'):"setpts=N/("+30*speed+"*TB)"):''
 if(!cut&&retimed&&!early)cut=fine+','+(curve?warp(curve,'(PTS-STARTPTS)*TB'):'setpts=(PTS-STARTPTS)/'+speed)
 const rate=plan.zoom?30:fps
 // Motion interpolation builds new pictures between the slowed ones instead of repeating them.
 const resample=smooth?'minterpolate=fps='+rate+':mi_mode=mci,fps='+rate+':start_time=0':'fps='+rate
 if(retimed&&!early)cut+=','+resample
 if(smooth){
  // With the speed already applied, vf holds the frame rate conversion that has to be replaced.
  if(early){vf=vf.replace(',fps='+rate+':start_time=0,',',');cut=','+resample}
  // It needs frames after the one it is on, so the last source frame is held for it, after the cuts: a cut at the
  // end would remove the held frames. There they last as long as frames of normal speed.
  if(skip)cut=cut.replace(','+resample,()=>',tpad=stop_mode=clone:stop='+Math.ceil(3/(curve?curve.speedAt(plan.length):speed))+','+resample)
  else vf='tpad=stop_mode=clone:stop=3,'+vf
 }
 const zoom=plan.zoom?','+zoomFilter(plan,w,h):''
 filters.push('[0:v:0]'+vf+cut+zoom+mark+'[v0]')
 if(stretched){
  inputs.push('-f','f32le','-ar','48000','-ac','2','-i',stretched)
  filters.push('['+(input++)+':a:0]apad[voice]')
 }else filters.push('['+a+']'+clock(48000)+',aformat=channel_layouts=stereo,volume='+volume+cutSound(plan)+(curve||speed===1?'':tempo(plan,skip)+(louder?',volume='+louder.toFixed(2)+'dB,alimiter=limit=0.98:level=0:latency=1':''))+'[voice]')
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
module.exports={KEPT,quiet,prepare,graph,picture,alike,zoomFilter,warp,voice,stretch,gain}

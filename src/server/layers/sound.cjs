'use strict'
const fs=require('node:fs'),path=require('node:path')
const {num}=require('../../shared/motion.js'),{clock}=require('../clock.cjs')
const Sound=require('../../shared/sound.js')
const {read}=require('../loudness.cjs'),{stretch}=require('../effects.cjs')
// atempo loses half of its window, 1024 samples at 48 kHz, at the start; without the added silence the sound of a
// layer would run ahead of its picture.
function tempo(speed){
 const stages=speed<.5?[.5,speed*2]:speed>2?[2,speed/2]:[speed]
 return stages.filter(x=>x!==1).map(x=>'adelay=1024S:all=1,atempo='+x)
}
const voices={
 deep:'rubberband=pitch=0.78',
 high:'rubberband=pitch=1.35',
 robot:"afftfilt=real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75,volume=5",
 phone:'highpass=f=300,highpass=f=300,lowpass=f=3400,lowpass=f=3400,volume=1.8',
 echo:'aecho=0.8:0.8:250:0.35,volume=1.4',
 hall:'aecho=0.8:0.7:43|71|113|167:0.45|0.35|0.28|0.2,volume=1.4'
}
// afftdn delays its output by this many samples at 48 kHz.
const lag=1200
function denoise(amount){
 return 'highpass=f=80,apad=pad_len='+lag+',afftdn=nr='+num(6+30*amount,6,36)+':nf='+num(-40+15*amount,-40,-25)+',atrim=start_sample='+lag+',asetpts=PTS-STARTPTS'
}
const enhance='highpass=f=80,equalizer=f=250:t=q:w=1:g=-2,equalizer=f=3000:t=q:w=1:g=3,acompressor=threshold=0.1:ratio=3:attack=10:release=150:makeup=1.3,speechnorm=e=2:r=0.0005:p=0.7'
// Balanced so that many points do not nest deeply in the expression parser.
const sum=terms=>terms.length>1?'('+sum(terms.slice(0,terms.length>>1))+'+'+sum(terms.slice(terms.length>>1))+')':terms[0]
function curve(points){
 const n=x=>x.toFixed(6)
 return sum(points.map((p,i)=>{
  if(!i)return n(p.v)
  const a=points[i-1],length=p.t-a.t
  return '('+n(p.v-a.v)+')*'+(length>1e-6?'clip((t-('+n(a.t)+'))/'+n(length)+',0,1)':'gte(t,('+n(a.t)+'))')
 }))
}
// The sound of a layer with a speed curve, already in playing order and at its speeds, made as that of a clip is
// (voice in effects.cjs). used: the seconds of source that `input` opens. Returns the FFmpeg arguments that open it.
async function curved({l,i,curve,used,input,ff,dir,j}){
 const name='curve'+i,time=num(used,.001,1e7),all='apad=whole_dur='+time+',atrim=duration='+time
 await ff([...input,'-map','0:a:0','-af',clock(48000)+',aformat=sample_fmts=fltp:channel_layouts=stereo,'+all+(l.reverse?',areverse':''),'-f','f32le','-ar','48000','-ac','2',name+'.raw'],dir,j)
 await stretch(path.join(dir,name+'.raw'),path.join(dir,name+'.f32'),curve,j,l.keepPitch===false)
 fs.rmSync(path.join(dir,name+'.raw'))
 return ['-f','f32le','-ar','48000','-ac','2','-i',name+'.f32']
}
// Filters for the sound of one layer, placed at its position on the 48 kHz output timeline. boost: see level().
// measure: only what comes before the volume, which is what "Chuẩn hóa độ to" measures.
// ready: the sound comes from curved(), and l has its whole duration, which d may cut short.
function layer({l,at,d,speed,boost=[],measure=false,ready=false}){
 const own={...l,speed,offset:num(l.offset,0,1e7,0)},points=ready?Sound.drawn(own):Sound.points(own,d),[fadeIn,fadeOut]=Sound.fades(l,d).map(x=>num(x,0,10,0))
 const noise=num(l.denoise,0,1,0),clear=l.enhance===true,pan=num(l.pan,-1,1,0)
 const voice=Object.hasOwn(voices,l.voice)?voices[l.voice]:''
 const pitched=!ready&&l.keepPitch===false&&speed!==1
 const effects=[noise&&denoise(noise),clear&&enhance,voice].filter(Boolean)
 const changed=effects.length||points.length||fadeIn||fadeOut||pan||pitched||boost.length||measure
 // Sound that starts after the picture of its file gets the missing silence.
 const chain=[clock(48000)]
 if(l.reverse&&!ready)chain.push('areverse')
 if(!ready)chain.push(...(pitched?['asetrate='+Math.round(48000*speed),'aresample=48000']:tempo(speed)))
 // Float samples, so that nothing clips before the limiter of the mix.
 if(changed)chain.push('aformat=sample_fmts=fltp:channel_layouts=stereo')
 chain.push('atrim=duration='+d)
 // Echo tails and filter latency must not change the length of the layer.
 const made=[...effects,...boost]
 if(made.length)chain.push(...made,'apad=whole_dur='+d,'atrim=duration='+d,'asetpts=N/SR/TB')
 if(measure)return chain.join(',')
 if(points.length)chain.push('asetpts=N/SR/TB','asetnsamples=n=480:p=0',"volume=eval=frame:volume='"+curve(points)+"'")
 else chain.push('volume='+num(l.volume,0,2,1))
 if(fadeIn)chain.push('afade=t=in:st=0:d='+fadeIn)
 if(fadeOut)chain.push('afade=t=out:st='+num(d-fadeOut,0,d)+':d='+fadeOut)
 if(pan)chain.push('pan=stereo|c0='+num(Math.min(1,1-pan),0,1)+'*c0|c1='+num(Math.min(1,1+pan),0,1)+'*c1')
 chain.push('adelay='+Math.round(at*48000)+'S:all=1')
 return chain.join(',')
}
// "Chuẩn hóa độ to": one plain gain that brings the used part of a layer to -16 LUFS, by 20 dB at most, with a
// limiter only where peaks would get too high. Silence, and anything too short to be measured, is left as it is.
// input: the FFmpeg arguments that open that part.
async function level({l,d,speed,input,ready,ff,dir,j}){
 const {I,TP}=read(await ff([...input,'-map','0:a:0','-af',layer({l,at:0,d,speed,measure:true,ready})+',ebur128=metadata=1:peak=true,ametadata=print:file=-','-f','null','-'],dir,j))
 if(!(I>-60))return []
 const gain=Math.min(20,-16-I)
 return ['volume='+gain.toFixed(2)+'dB',...(TP+gain>-1.5?['aresample=192000','alimiter=limit=0.8:attack=5:release=50:level=false:latency=1','aresample=48000']:[])]
}
// The music volume, lowered while layers that ask for it play. Empty when none does.
function lowered(level,layers){
 const {depth,down,up}=Sound.lowering,n=x=>x.toFixed(6)
 const terms=Sound.dips(layers).map(([a,b])=>'clip(min((t-('+n(a-down)+'))/'+down+',('+n(b+up)+'-t)/'+up+'),0,1)')
 // Timestamps are renumbered because the looped music file starts again from zero.
 return terms.length?"aresample=48000,asetpts=N/SR/TB,asetnsamples=n=480:p=0,volume=eval=frame:volume='"+level+'*(1-'+depth+'*'+sum(terms)+")'":''
}
// Lowers a sound while the key has speech. `amount` blends between untouched (0) and fully ducked (1).
const ducker=amount=>'sidechaincompress=threshold=0.012:ratio=20:attack=20:release=400:mix='+amount
// sidechaincompress stops as soon as either input ends and drops what the other one still holds, so both are
// padded with silence. The mix that follows ends with the main track.
const speechBand='highpass=f=150,lowpass=f=4000,aformat=sample_rates=48000:channel_layouts=stereo,apad'
const ducking=l=>l.kind==='audio'?num(l.duck,0,1,0):0
// Layers whose base video carries the original sound, without music, as its second audio stream.
const separateKey=new WeakSet()
// FFmpeg arguments that add the background music (input 1) to the joined main track (input 0).
function music(file,opt,total){
 const level=Math.max(0,Math.min(1,Number(opt.level)||0))
 const fade=num(Math.min(num(opt.musicFade,0,10,0),total/2),0,10,0),duck=num(opt.duck,0,1,0)
 const fades=fade?',afade=t=in:d='+fade+',afade=t=out:st='+num(total-fade,0,total)+':d='+fade:''
 const volume=lowered(level,opt.layers)||'volume='+level
 const graph=duck
  ?'[0:a]asplit=2[o][k];[k]'+speechBand+'[key];[1:a]'+volume+fades+',aformat=sample_rates=48000:channel_layouts=stereo[m];[m][key]'+ducker(duck)+'[d];[o][d]amix=inputs=2:duration=first:normalize=0[a]'
  :'[1:a]'+volume+fades+'[m];[0:a][m]amix=inputs=2:duration=first:normalize=0[a]'
 const keyed=(Array.isArray(opt.layers)?opt.layers:[]).filter(l=>!l.hidden&&ducking(l)&&l.at<total&&l.duration>0)
 for(const l of keyed)separateKey.add(l)
 return ['-stream_loop','-1','-i',file,'-filter_complex',graph,'-map','0:v','-map','[a]',...(keyed.length?['-map','0:a']:[]),'-c:a','aac']
}
// Joins the original sound '[0:a]' with the layers ([{l,label}]) into [outa]. Returns graph lines.
function mix(tracks){
 const lines=[],ducked=tracks.filter(x=>ducking(x.l))
 let main='[0:a]',labels=tracks.map(x=>x.label)
 if(ducked.length){
  let key='[0:a:1]'
  if(!ducked.some(x=>separateKey.has(x.l))){lines.push('[0:a]asplit=2[main][original]');main='[main]';key='[original]'}
  lines.push(key+speechBand+',asplit='+ducked.length+ducked.map((x,i)=>'[key'+i+']').join(''))
  ducked.forEach((x,i)=>{
   const at=tracks.indexOf(x)
   lines.push(x.label+'apad[padded'+i+']','[padded'+i+'][key'+i+']'+ducker(ducking(x.l))+'[duck'+i+']')
   labels[at]='[duck'+i+']'
  })
 }
 const inputs=[main,...labels]
 lines.push(inputs.join('')+(tracks.length?'amix=inputs='+inputs.length+':duration=first:normalize=0,alimiter=limit=.97:latency=1':'anull')+'[outa]')
 return lines
}
module.exports={layer,level,curved,mix,music,tempo}

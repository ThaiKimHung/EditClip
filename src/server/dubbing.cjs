'use strict'
const fs=require('node:fs'),p=require('node:path'),{randomUUID}=require('node:crypto')
const Subs=require('../shared/subtitles.js')
function check(j){if(j.cancel)throw Error('Đã hủy')}
const words=r=>String(r.vi||r.t||'').trim()
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0)
async function summary(rows,j){
 const encode=await require('./rank.cjs').encoder()
 const group=Subs.sentences(rows.map(r=>({...r,t:words(r)})))
 if(!group.length)throw Error('Chưa có câu để tóm tắt.')
 const vec=[]
 for(const [i,r] of group.entries()){
  check(j);j.status='Đọc nội dung · '+(i+1)+' / '+group.length
  vec.push(await encode('passage: '+r.t))
 }
 const mean=new Float32Array(vec[0].length)
 for(const v of vec)for(let k=0;k<v.length;k++)mean[k]+=v[k]/vec.length
 const picks=[],limit=Math.min(6,Math.ceil(Math.sqrt(group.length)))
 while(picks.length<limit){
  let best=-Infinity,index=-1
  for(const [i,r] of group.entries()){
   const similarity=Math.max(0,...picks.map(k=>dot(vec[i],vec[k])))
   if(similarity>.965)continue
   const score=dot(vec[i],mean)-.72*similarity+.02*(i===0||i===group.length-1)+.025*/\d|kết quả|vì vậy|cuối cùng|finally/i.test(r.t)-.08*(r.t.length<12)
   if(score>best){best=score;index=i}
  }
  if(index<0)break
  picks.push(index)
 }
 return picks.sort((a,b)=>a-b).map(i=>group[i])
}
function tempo(n){
 const chain=[]
 while(n>2){chain.push('atempo=2');n/=2}
 while(n<.5){chain.push('atempo=0.5');n*=2}
 return chain.concat('atempo='+n.toFixed(6)).join(',')
}
async function processStudio(req,dir,j,{speech,probe,media,ff,out}){
 const {action,lang,id}=req,rows=req.rows||[],Voice=require('./voice.cjs'),voice=Voice.known(req.voice)
 const created=[]
 async function publish(file,name){
  const meta=await probe(file),id=randomUUID()+'.wav'
  fs.renameSync(file,media(id));created.push(id)
  return {...meta,id,name:name+'.wav',enabled:false}
 }
 async function speak(text,duration){
  text=String(text||'').trim()
  if(!text)throw Error('Hãy nhập lời tiếng Việt trước khi đọc.')
  if(duration!==undefined&&!(Number.isFinite(duration)&&duration>=.04))throw Error('Thời lượng câu không hợp lệ.')
  const input=p.join(dir,'speech.wav'),output=p.join(dir,'ready.wav')
  fs.rmSync(input,{force:true})
  await Voice.synthesize(text,input,dir,j,voice)
  check(j)
  const natural=(await probe(input)).len
  const speed=duration?Math.max(.85,natural/duration):1
  if(speed>4)throw Error('Câu quá dài so với mốc đọc. Hãy rút ngắn lời hoặc kéo dài mốc. '+text.slice(0,55))
  const filter=[tempo(speed),'aresample=48000','loudnorm=I=-17:TP=-2:LRA=9','aresample=48000']
  if(duration)filter.push('apad','atrim=duration='+duration,'afade=t=out:st='+Math.max(0,duration-.018)+':d=0.018')
  await ff(['-i',input,'-af',filter.join(','),'-ar','48000','-ac','1','-c:a','pcm_s16le',output],dir,j)
  return {...await publish(output,'Giọng Việt · '+text.slice(0,32).replace(/[\r\n]+/g,' ')),speed,text,duration,voice}
 }
 try{
  if(action==='read'){j.status='Tạo giọng đọc tiếng Việt';return await speak(req.text,req.duration)}
  if(action==='translate'){
   Subs.validate(rows)
   if(!rows.every(r=>r.t?.trim()))throw Error('Có câu gốc trống.')
   return await require('./translate.cjs').translate(rows,lang,dir,j)
  }
  if(action==='summary'){Subs.validate(rows);return await summary(rows,j)}
  const source=media(id),m=await probe(source)
  if(action==='clone'){
   const name=Voice.title(req.name),start=Number(req.start)||0
   if(req.consent!==true)throw Error('Hãy xác nhận bạn được phép dùng giọng này.')
   if(!m.a)throw Error('Tệp nguồn không có âm thanh.')
   if(start<0||start>=m.len)throw Error('Mốc bắt đầu nằm ngoài tệp mẫu.')
   const Clone=require('./voice-clone.cjs'),load=file=>{const b=fs.readFileSync(p.join(dir,file));return new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))}
   j.status='Đọc giọng mẫu'
   // Longer than what is used, for a pause at the start.
   await ff(['-ss',String(start),'-i',source,'-t','15','-map','0:a:0','-ac','1','-ar',String(Clone.RATE),'-f','f32le','sample.raw'],dir,j)
   check(j)
   const data=await Clone.enroll(load('sample.raw'),async(wave,rate)=>{
    fs.writeFileSync(p.join(dir,'wave.raw'),wave)
    await ff(['-f','f32le','-ar',String(Clone.RATE),'-ac','1','-i','wave.raw','-ar',String(rate),'-f','f32le','rate.raw'],dir,j)
    return load('rate.raw')
   },j)
   j.status='Đọc thử bằng giọng mới'
   const made=p.join(dir,'voice.json'),wav=p.join(dir,'example.wav'),example=p.join(dir,'example.m4a')
   fs.writeFileSync(made,JSON.stringify(data))
   await Voice.synthesize('Xin chào, đây là giọng đọc mới. Mình sẽ đọc lời cho video của bạn.',wav,dir,j,{file:made})
   await ff(['-i',wav,'-af','loudnorm=I=-17:TP=-2:LRA=9,aresample=44100','-c:a','aac','-b:a','88k',example],dir,j)
   check(j)
   return {id:Voice.add(name,data,example)}
  }
  if(action==='recognize'){
   if(!m.a)throw Error('Tệp nguồn không có âm thanh.')
   const raw=await speech(id,lang,dir,j)
   const lines=Subs.sentences(raw)
   for(const [i,r] of lines.entries()){
    r.e=Math.min(r.e,lines[i+1]?.s??m.len,m.len)
    if(lang==='vi')r.vi=r.t
   }
   return lines.filter(x=>x.e-x.s>=.04)
  }
  if(action==='separate'){
   if(!m.a)throw Error('Nguồn không có tiếng để tách.')
   const {voice,bed}=await require('./separate.cjs').separate(source,0,m.len,dir,j)
   check(j)
   return {voice:await publish(voice,'Giọng gốc'),bed:await publish(bed,'Nhạc nền')}
  }
  if(!['dub','export'].includes(action))throw Error('Tác vụ AI Studio không hợp lệ.')
  Subs.validate(rows,m.len)
  const dub=action==='dub'||!!req.dub
  if(dub){
   if(rows.some(r=>!r.vi?.trim()))throw Error('Hãy điền bản tiếng Việt cho tất cả các câu cần đọc.')
   for(const [i,r] of rows.entries()){
    check(j);j.status='Lồng tiếng · '+(i+1)+' / '+rows.length
    const duration=r.e-r.s
    // An export keeps lines that were read with another voice; reading all again makes them alike.
    if(!r.audio||action==='dub'&&r.audio.voice!==voice||r.audio.text!==r.vi.trim()||r.audio.duration!==duration||!fs.existsSync(media(r.audio.id))){
     try{r.audio=await speak(r.vi,duration)}catch(e){
      if(j.cancel)throw e
      throw Error('Câu '+(i+1)+': '+e.message)
     }
    }
   }
  }
  if(action==='dub')return rows
  if(!m.video||m.image)throw Error('Cần video để xuất MP4.')
  j.status='Ghép tiếng và phụ đề'
  const args=['-i',source],mix=[]
  if(dub){
   // Write fitted PCM to its absolute sample offset. Gaps stay silent.
   const raw=p.join(dir,'dub.raw'),fd=fs.openSync(raw,'w')
   try{
    fs.ftruncateSync(fd,Math.round(m.len*48000)*2)
    for(const r of rows){
     check(j)
     await ff(['-i',media(r.audio.id),'-t',String(r.e-r.s),'-ac','1','-ar','48000','-f','s16le','line.raw'],dir,j)
     const bytes=fs.readFileSync(p.join(dir,'line.raw'))
     fs.writeSync(fd,bytes,0,bytes.length,Math.round(r.s*48000)*2)
    }
   }finally{fs.closeSync(fd)}
   args.push('-f','s16le','-ar','48000','-ac','1','-i',raw)
   mix.push('[1:a]aresample=48000,pan=stereo|c0=c0|c1=c0[voice]')
   let label='[voice]'
   const volume=Math.max(0,Math.min(1,Number(req.level)||0))
   if(volume&&(req.bed||m.a)){
    if(req.bed)args.push('-i',media(req.bed))
    mix.push('['+(req.bed?2:0)+':a]aresample=48000,volume='+volume+'[bg]')
    label='[voice][bg]amix=inputs=2:normalize=0:duration=first,'
   }
   mix.push(label+'alimiter=limit=0.95:latency=1[mixed]')
   args.push('-filter_complex',mix.join(';'),'-map','0:v:0','-map','[mixed]')
  }else args.push('-map','0:v:0','-map','0:a?')
  if(req.subs!=='none'){
   fs.writeFileSync(p.join(dir,'bilingual.srt'),'\uFEFF'+Subs.encode(rows,req.subs))
   args.push('-vf',"pad=ceil(iw/2)*2:ceil(ih/2)*2,subtitles=bilingual.srt:force_style='FontName=Arial,FontSize=16,Outline=1,MarginV=18,Alignment=2'")
  }else args.push('-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2')
  const encode=codec=>ff([...args,...codec,'-pix_fmt','yuv420p','-c:a','aac','-b:a','160k','-t',String(m.len),'-movflags','+faststart','final.mp4'],dir,j)
  const exporter=require('./export.cjs')
  await exporter.encode({ff,dir,j,w:2*Math.ceil(m.w/2),h:2*Math.ceil(m.h/2)},{hw:exporter.hardware('h264',19),cpu:['-c:v','libx264','-preset','veryfast','-crf','19']},encode)
  check(j)
  const name='Studio-'+randomUUID()+'.mp4'
  fs.renameSync(p.join(dir,'final.mp4'),p.join(out,name))
  return {name,rows}
 }catch(e){
  for(const id of created)fs.rmSync(media(id),{force:true})
  throw e
 }
}
module.exports={processStudio,summary,tempo}

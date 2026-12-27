'use strict'
// The process that reads text aloud for voice.cjs. It keeps the voice in memory between sentences, and stopping it is
// how a job is cancelled. Messages: {text,voice,output} in, with the file of a voice that was made here, {piece,total}, {done} or {error} out; with
// `last` this process ends.
const fs=require('node:fs'),p=require('node:path')
const Text=require('./voice-text.cjs'),{model,RATE}=require('./voice-model.cjs')
const folder=p.join(__dirname,'../../ai/voice/vieneu'),HOP=RATE/100

// How much is nearly silent at both ends, in samples.
function quiet(wave){
 const loud=i=>{let sum=0;for(let k=i;k<i+HOP;k++)sum+=Math.abs(wave[k]);return sum/HOP>.0056}
 let a=0,b=wave.length-wave.length%HOP
 while(a<b&&!loud(a))a+=HOP
 if(a>=b)return [wave.length,wave.length]
 while(!loud(b-HOP))b-=HOP
 return [a,wave.length-b]
}
// Parts of a short piece that are heard apart from each other, about one for each syllable.
function bursts(wave){
 const level=Array.from({length:Math.floor(wave.length/HOP)},(_,i)=>{let sum=0;for(let k=i*HOP;k<(i+1)*HOP;k++)sum+=wave[k]**2;return Math.sqrt(sum/HOP)})
 const limit=level.reduce((a,v)=>Math.max(a,v),0)*10**(-18/20),found=[]
 level.forEach((v,i)=>{if(!(v>limit))return;const last=found.at(-1);if(last&&i-last[1]<=6)last[1]=i;else found.push([i,i])})
 return found.filter(([a,b])=>b-a>=2).length
}
// After one to three syllables the voice sometimes goes on with words of its own. Then it reads again, twice at most.
async function piece(phonemes,voice,m,options){
 const most=Text.longest(phonemes),count=Text.syllables(phonemes)
 let best
 for(let n=0;n<3;n++){
  const rows=await m.speak(phonemes,voice,most,options),wave=await m.sound(rows),heard=count<=3?bursts(wave):0
  const strange=count<=3&&(heard>count||count<=2&&rows.length>=most-1)
  if(!best||best.strange&&(!strange||heard<best.heard||heard===best.heard&&rows.length<best.length))best={wave,strange,heard,length:rows.length}
  if(!best.strange)break
 }
 return best.wave
}
async function read(text,voice,{reader,m},status=()=>{},options={}){
 const list=Text.pieces(text,reader),parts=[]
 let tail=0,pause=0
 for(const [i,x] of list.entries()){
  if(list.length>1)status(i+1,list.length)
  const phonemes=reader.phonemes(x.text)
  if(!/\p{L}/u.test(phonemes))continue
  const wave=await piece(phonemes,voice,m,options),[before,after]=quiet(wave)
  // The voice makes silence of its own at both ends; only what is missing is added.
  if(parts.length)parts.push(new Float32Array(Math.max(0,Math.round(pause*RATE)-tail-before)))
  parts.push(wave);tail=after;pause=x.pause
 }
 return parts
}
function wav(parts){
 const count=parts.reduce((n,x)=>n+x.length,0),b=Buffer.alloc(44+count*2)
 b.write('RIFF',0);b.writeUInt32LE(36+count*2,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22)
 b.writeUInt32LE(RATE,24);b.writeUInt32LE(RATE*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(count*2,40)
 let at=44
 for(const x of parts)for(const v of x){b.writeInt16LE(Math.round(Math.max(-1,Math.min(1,v))*32767),at);at+=2}
 return b
}
module.exports={read,quiet,bursts,wav,folder}
if(require.main===module){
 let loading
 const load=async()=>{const [reader,m]=await Promise.all([Text.reader(folder),model(folder)]);return {reader,m}}
 const voices=JSON.parse(fs.readFileSync(p.join(folder,'voices.json'),'utf8'))
 process.on('message',async({text,voice,file,output})=>{
  try{
   const parts=await read(text,file?JSON.parse(fs.readFileSync(file,'utf8')):voices.find(v=>v.id===voice)||voices[0],await (loading??=load()),(i,n)=>process.send({piece:i,total:n}))
   if(!parts.length)return process.send({error:'Không có chữ nào đọc được trong nội dung này.'})
   fs.writeFileSync(output,wav(parts))
   process.send({done:true})
  // Whatever went wrong may have left the voice in a bad state, so the next text gets a new process.
  }catch(e){process.send({error:e.message,last:true},()=>process.kill(process.pid,'SIGKILL'))}
 })
 // Not without the server.
 process.on('disconnect',()=>process.kill(process.pid,'SIGKILL'))
}

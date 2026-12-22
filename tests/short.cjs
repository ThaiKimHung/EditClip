'use strict'
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto'),{execFileSync}=require('node:child_process')
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-short-'))
const {task,media,probe,ff}=require('../src/server/engine.cjs')
const baseline=require('./baseline/rank.cjs'),current=require('../src/server/rank.cjs')
async function repeat(){
 const lines=['Muốn tiết kiệm điện, hãy tắt đèn trước khi ra khỏi phòng.','Bạn nên tắt bóng đèn lúc rời phòng để giảm tiền điện.','Để tiết kiệm điện, hãy dùng điều hòa ở 26 độ.'].map((t,i)=>({s:10*i,e:10*i+5,t}))
 const stats=Array.from({length:50},(_,i)=>[i%3?5:35,.12,130])
 for(const ranker of [baseline,current]){
  const rows=await ranker.rank(structuredClone(lines),25,stats,{seconds:5,count:3},{})
  console.log('Duplicate fixture',rows.map(c=>[c.start,c.end,c.score]))
  if(ranker===current)assert.equal(rows.length,2)
 }
}
async function short(){
 const id=randomUUID()+'.mp4'
 execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',`Add-Type -AssemblyName System.Speech
 $voice=New-Object System.Speech.Synthesis.SpeechSynthesizer
 $voice.SetOutputToWaveFile((Join-Path $env:LUMACUT_TEST_HOME 'talk.wav'))
 $voice.Speak("Why do your videos look dark? Stand next to a window and turn off the ceiling light. Now the shadows are soft and the colors are clear. How do you get better sound? Move the microphone closer to your mouth. This simple change removes most of the room noise.")
 $voice.Dispose()`],{windowsHide:true})
 await ff(['-f','lavfi','-i','testsrc2=size=480x270:rate=24','-i',path.join(home,'talk.wav'),'-shortest','-c:v','libx264','-c:a','aac',media(id)])
 const start=Date.now(),clips=[{id}],opt={count:3,seconds:10,lang:'en',face:false,ratio:'9:16',min:55}
 const result=await task({mode:'viral',clips,opt},{})
 assert.ok(result.items.length)
 console.log('Short',await probe(media(id)),Date.now()-start,result.warnings)
 for(const c of result.items){
  assert.ok(c.why.length&&c.story.opening&&c.story.ending&&c.topic)
  assert.equal(Object.keys(c.points).length,7)
  console.log('current',c.start,c.end,c.score,c.title,c.why,c.story.opening.text,c.story.ending.text)
 }
 const speech=()=>JSON.parse(fs.readFileSync(media(id)+'.en.words-v1.json'))
 const old=await baseline.analyze(clips,opt,home,{},{speech,probe,media,ff})
 console.log('baseline',old.items.map(c=>[c.start,c.end,c.score,c.lines.map(x=>x.t).join(' ')]))
 console.log('transcript',speech().map(x=>[x.s,x.e,x.t]))
}
repeat().then(short).catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:4}))

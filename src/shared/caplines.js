'use strict'
// Caption lines as text: subtitle files in and out, and the edits of the caption list. A line is {s,e,t,times?}
// in source seconds of its clip; a cue of a file is {s,e,t} in seconds of the finished video.
;(()=>{
const node=typeof module!=='undefined'
const Words=node?require('./words.js'):window.Words
const Track=node?require('./track.js'):window.Track
const limit=5*1024*1024
const round=x=>Math.round(x*1000)/1000
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))

function decode(buffer){
 const bytes=new Uint8Array(buffer)
 const wide=bytes[0]===0xff&&bytes[1]===0xfe?1:bytes[0]===0xfe&&bytes[1]===0xff?2:0
 if(wide){
  // Big endian is swapped by hand: not every TextDecoder knows it.
  const little=bytes.slice(2,bytes.length-bytes.length%2)
  if(wide===2)for(let i=0;i<little.length;i+=2)[little[i],little[i+1]]=[little[i+1],little[i]]
  return new TextDecoder('utf-16le').decode(little)
 }
 try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
 catch{throw Error('Tệp không phải UTF-8. Hãy lưu lại dạng UTF-8 rồi nhập.')}
}
const entities={amp:'&',lt:'<',gt:'>',nbsp:' ',quot:'"',apos:"'",lrm:'',rlm:''}
const clean=text=>text.replace(/<\/?[A-Za-z\d][^<>]*>|\{\\[^{}]*\}/g,'').replace(/&(\w+);/g,(all,name)=>entities[name]??all)
 .replace(/\s+/g,' ').trim().normalize('NFC').slice(0,500)
const time='(?:(\\d+):)?(\\d{1,2}):(\\d{1,2})(?:[.,](\\d{1,3}))?'
const timing=new RegExp('^\\s*'+time+'\\s*-->\\s*'+time+'(?:\\s|$)')
const starts=/^\s*\d+:.*-->/
// SRT and WebVTT. Cues come back sorted and without overlaps; skipped counts the ones that could not be used.
function parse(text){
 const rows=text.replace(/^\uFEFF/,'').split(/\r\n|\r|\n/),found=[]
 let skipped=0
 for(let i=0;i<rows.length;i++){
  if(!starts.test(rows[i]))continue
  const m=rows[i].match(timing),body=[]
  let j=i+1
  while(j<rows.length&&rows[j].trim()&&!starts.test(rows[j]))body.push(rows[j++])
  // Without a blank line, the number of the next cue ends up in this one.
  if(j<rows.length&&starts.test(rows[j])&&/^\s*\d+\s*$/.test(body.at(-1)||''))body.pop()
  i=j-1
  const seconds=k=>3600*(m[k]||0)+60*m[k+1]+ +m[k+2]+ +(m[k+3]||'').padEnd(3,'0')/1000
  const cue=m&&{s:seconds(1),e:seconds(5),t:clean(body.join(' '))}
  if(cue&&cue.e>cue.s&&cue.t)found.push(cue)
  else skipped++
 }
 const cues=[]
 for(const cue of found.sort((a,b)=>a.s-b.s)){
  const last=cues.at(-1)
  // Two cues starting together are two speakers at once: they become one.
  if(last&&cue.s-last.s<.001){last.t+=' '+cue.t;last.e=Math.max(last.e,cue.e);continue}
  if(last&&last.e>cue.s)last.e=cue.s
  cues.push(cue)
 }
 const usable=cues.filter(c=>c.e-c.s>=.04)
 return {cues:usable,skipped:skipped+cues.length-usable.length}
}

// The caption lines of the whole timeline in seconds of the finished video, after speed and removed gaps.
function rows(plans){
 let offset=0
 return plans.flatMap(plan=>{
  const list=plan.clean.filter(x=>x.s<x.e&&x.t).map(x=>({s:offset+x.s,e:offset+x.e,t:x.t}))
  offset+=plan.length
  return list
 })
}
const stamp=(t,mark)=>new Date(Math.round(t*1000)).toISOString().slice(11,23).replace('.',mark)
function write(list,type){
 if(type==='txt')return '\uFEFF'+list.map(x=>x.t).join('\r\n')+'\r\n'
 const vtt=type==='vtt',text=t=>vtt?t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'):t
 const body=list.map((x,i)=>(i+1)+'\r\n'+stamp(x.s,vtt?'.':',')+' --> '+stamp(x.e,vtt?'.':',')+'\r\n'+text(x.t)+'\r\n').join('\r\n')
 return vtt?'WEBVTT\r\n\r\n'+body:'\uFEFF'+body
}

// Brings cues of the finished video back to the clips. A cue across a cut is divided between the clips, each
// getting the words said during its part. lines[i] belongs to clips[i].
function toClips(cues,clips,plans){
 let from=0
 const parts=clips.map((c,i)=>({c,plan:plans[i],a:from,b:from+=plans[i].length,lines:[]}))
 let used=0,skipped=0
 for(const cue of cues){
  const groups=[]
  for(const word of Words.split(cue)){
   const middle=(word.s+word.e)/2,part=parts.find(p=>middle>=p.a&&middle<p.b)
   if(!part)continue
   if(groups.at(-1)?.part!==part)groups.push({part,words:[]})
   groups.at(-1).words.push(word)
  }
  if(!groups.length){skipped++;continue}
  used++
  for(const {part:{c,plan,a,b,lines},words} of groups){
   const first=Math.max(cue.s,a),last=Math.min(cue.e,b)
   const source=t=>Track.sourceAt(c,plan,t-a)
   // The end is read just before the boundary, or a removed gap right after it would be included.
   const line={s:round(source(first)),e:round(Math.min(c.end,source(last-.0005)+.0005*(plan.ramp?plan.ramp.speedAt(last-a):plan.speed))),t:words.map(w=>w.word).join(' ')}
   if(line.e<=line.s)continue
   // Across a removed gap the words must be placed, or those estimated to lie inside it would be dropped.
   if(plan.gaps.some(g=>c.start+g.a/30<line.e&&c.start+g.b/30>line.s))line.times=words.map((w,k)=>k?round(source(clamp(w.s,first,last))):line.s)
   lines.push(line)
  }
 }
 return {lines:parts.map(p=>p.lines),used,skipped}
}

const count=text=>text.trim().split(/\s+/).filter(Boolean).length
const timed=line=>line.times?.length===count(line.t)
// Word times stay only while there is one for every word.
function retext(line,text){
 line.t=text
 if(line.times&&!timed(line))delete line.times
}
function retime(line,s,e){
 line.s=s;line.e=e
 if(!line.times)return
 const times=line.times.map((t,i)=>i?clamp(t,s,e):s)
 if(times.every((t,i)=>(!i||t>times[i-1])&&t<e))line.times=times
 else delete line.times
}
// Two lines cut at the text cursor, or null when the cursor leaves one side empty.
function split(line,caret){
 const words=[...line.t.matchAll(/\S+/g)],k=words.filter(m=>m.index+m[0].length/2<caret).length
 if(k<1||k>=words.length)return null
 const at=round(Words.split(line)[k].s)
 if(!(at>line.s&&at<line.e))return null
 const text=list=>list.map(m=>m[0]).join(' ')
 const left={...line,e:at,t:text(words.slice(0,k))},right={...line,s:at,t:text(words.slice(k))}
 if(timed(line)){left.times=line.times.slice(0,k);right.times=[at,...line.times.slice(k+1)]}
 else{delete left.times;delete right.times}
 return [left,right]
}
function merge(a,b){
 const line={...a,e:Math.max(a.e,b.e),t:(a.t.trim()+' '+b.t.trim()).trim()}
 delete line.times
 if(timed(a)||timed(b)){
  const times=[...Words.split(a),...Words.split(b)].map(w=>w.s)
  if(times.every((t,i)=>!i||t>times[i-1]))line.times=times
 }
 return line
}
// Replaces a phrase in every line, ignoring case. Lines left empty are removed.
function replace(lines,find,by){
 const needle=find.normalize('NFC')
 let total=0
 if(!needle)return {lines,total}
 const pattern=new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'giu')
 const out=lines.flatMap(line=>{
  const before=line.t.normalize('NFC'),hits=before.match(pattern)?.length
  if(!hits)return [line]
  total+=hits
  const text=before.replace(pattern,()=>by.normalize('NFC')).replace(/\s+/g,' ').trim()
  if(!text)return []
  const next={...line}
  retext(next,text)
  return [next]
 })
 return {lines:out,total}
}

const api={limit,decode,parse,rows,write,toClips,retext,retime,split,merge,replace}
if(node)module.exports=api;else window.CaptionLines=api
})()

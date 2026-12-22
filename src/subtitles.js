'use strict'
;(()=>{
 function stamp(seconds){
  const ms=Math.round(seconds*1000)
  return [Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60].map(n=>String(n).padStart(2,'0')).join(':')+','+String(ms%1000).padStart(3,'0')
 }
 function validate(rows,len=Infinity){
  if(!Array.isArray(rows)||!rows.length)throw Error('Chưa có lời thoại. Nhận dạng, nhập SRT hoặc thêm câu trước.')
  let end=0
  for(const [i,r] of rows.entries()){
   if(!Number.isFinite(r.s)||!Number.isFinite(r.e)||r.s<0||r.e-r.s<.039||r.e>len+.01||r.s<end-.0001)throw Error('Kiểm tra câu '+(i+1)+'. Mốc phải tăng dần, nằm trong video và không chồng nhau.')
   end=r.e
  }
 }
 function encode(rows,mode='both'){
  validate(rows)
  return rows.map(({s,e,t,vi},i)=>{
   const parts=mode==='vi'?[vi]:mode==='source'?[t]:[t,vi]
   const lines=[...new Set(parts.map(x=>String(x||'').replace(/[\r\n]+/g,' ').trim()).filter(Boolean))]
   if(!lines.length)throw Error('Câu '+(i+1)+' chưa có nội dung.')
   return (i+1)+'\r\n'+stamp(s)+' --> '+stamp(e)+'\r\n'+lines.join('\r\n')+'\r\n'
  }).join('\r\n')
 }
 function decode(srt,dual=false){
  const rows=srt.replace(/^\uFEFF/,'').replace(/\r/g,'').trim().split(/\n[ \t]*\n+/).map((chunk,i)=>{
   const lines=chunk.split('\n')
   if(/^\d+$/.test(lines[0].trim()))lines.shift()
   const t=lines.shift().match(/^(\d+):(\d\d):(\d\d)[.,](\d{3})\s*-->\s*(\d+):(\d\d):(\d\d)[.,](\d{3})/)
   if(!t||!lines.length)throw Error('Không đọc được mốc hoặc nội dung SRT ở câu '+(i+1))
   const time=k=>3600*t[k]+60*t[k+1]+Number(t[k+2])+t[k+3]/1000
   return {s:time(1),e:time(5),t:dual?lines[0]:lines.join(' '),vi:dual?lines.slice(1).join(' '):''}
  })
  validate(rows)
  return rows
 }
 // Whisper can split one grammatical sentence into several short fragments.
 function sentences(lines){
  const rows=[]
  for(const x of lines){
   const t=x.t.trim()
   if(!t||/^\s*[\[(].*[\])]\s*$/.test(t))continue
   const last=rows.at(-1)
   if(last&&!/[?!。！？.…]["'”’]?$/u.test(last.t)&&x.s-last.e<.55&&x.e-last.s<10&&last.t.length+t.length<155){
    last.t+=(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]$/u.test(last.t)?'':' ')+t
    last.e=x.e
   }else rows.push({s:x.s,e:x.e,t,vi:''})
  }
  return rows
 }
 const api={encode,decode,validate,stamp,sentences}
 if(typeof module!=='undefined')module.exports=api
 else window.Subtitles=api
})()

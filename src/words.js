'use strict'
;(()=>{
const palette={mint:'#65F5C8',gold:'#FFDA39',pink:'#FF7FB9'}
function align(x,offset,limit){
 const s=offset+x.offsets.from/1000,e=Math.min(limit,offset+x.offsets.to/1000),t=x.text.trim()
 let parts=[]
 for(const token of x.tokens||[]){
 if(!token.text||token.id>=50257||token.text.startsWith('[_'))continue
 if(!parts.length||/^\s/.test(token.text))parts.push({a:offset+token.offsets.from/1000,t:''})
 parts.at(-1).t+=token.text.trim()
 }
 parts=parts.filter(a=>a.t)
 const list=t.split(/\s+/)
 const ok=parts.length===list.length&&parts.every((a,i)=>a.a>=s-.03&&a.a<e&&(!i||a.a>parts[i-1].a))
 return {s,e,t,...(ok?{times:parts.map((a,i)=>i?+a.a.toFixed(3):s)}:{})}
}
function split(line){
 const tokens=line.t.trim().split(/\s+/).filter(Boolean)
 const weights=tokens.map(w=>Math.sqrt(w.length)),total=weights.reduce((s,n)=>s+n,0)
 let pos=0
 const starts=tokens.map((w,i)=>{
 const a=line.s+(line.e-line.s)*pos/total;pos+=weights[i]
 return line.times?.length===tokens.length?line.times[i]:a
 })
 return tokens.map((word,i)=>({word,s:starts[i],e:starts[i+1]??line.e}))
}
function cues(line){
 const words=split(line),out=[]
 for(let i=0;i<words.length;i++){
 const start=Math.floor(i/5)*5,group=words.slice(start,start+5)
 out.push({s:words[i].s,e:words[i].e,group:group.map(x=>x.word),hot:i-start})
 }
 return out
}
function preview(node,lines,t,style){
 const line=lines?.find(x=>x.s<=t&&t<x.e)
 if(!line||!palette[style]){node.textContent=line?.t||'';delete node.dataset.key;return}
 const cue=cues(line).find(x=>x.s<=t&&t<x.e)
 if(!cue){node.textContent='';delete node.dataset.key;return}
 let key=style+cue.s+line.t
 if(node.dataset.key===key)return
 node.dataset.key=key;node.replaceChildren()
 cue.group.forEach((w,i)=>{
 const span=document.createElement('span');span.textContent=(i?' ':'')+w
 if(i===cue.hot)span.style.color=palette[style]
 node.append(span)
 })
}
function ass(x,style){
 const color=palette[style].slice(1).match(/../g).reverse().join('')
 return x.group.map((w,i)=>{
 w=w.replace(/[{}\\\r\n]/g,'')
 return i===x.hot?'{\\1c&H'+color+'&}'+w+'{\\1c&HFFFFFF&}':w
 }).join(' ')
}
const api={align,split,cues,preview,ass,palette}
if(typeof module!=='undefined')module.exports=api
else window.Words=api
})()

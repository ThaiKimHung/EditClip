'use strict'
// Finds the Vietnamese texts that the pages can show, in the pages themselves and in the strings of the code, so that
// lang.test.cjs can tell which of them have no English yet.
const fs=require('node:fs'),path=require('node:path'),Lang=require('../src/web/lang.js')
const src=path.join(__dirname,'../src')
// Instructions for the language models, word lists, spoken numbers and the report of the check program are not interface.
const inner=['server/check.cjs','server/channels.cjs','server/visual-roll.cjs','server/context.cjs','server/rank.cjs','server/highlights.cjs','server/voice-text.cjs','server/translate.cjs','server/story.cjs','server/voice-worker.cjs']
const text=raw=>{try{return Function('return '+raw)()}catch{return ''}}
function code(s){
 const out=[],open=[]
 let i=0,before='',start
 while(i<s.length){
  const c=s[i],two=s.slice(i,i+2)
  if(two==='//'){i=s.indexOf('\n',i);if(i<0)break;continue}
  if(two==='/*'){i=s.indexOf('*/',i)+2;continue}
  if(c==="'"||c==='"'){
   start=i++
   while(s[i]!==c)i+=s[i]==='\\'?2:1
   out.push(text(s.slice(start,++i)));before=c;continue
  }
  if(c==='`'||c==='}'&&open.at(-1)==='`'){
   if(c==='}')open.pop()
   start=++i
   while(i<s.length&&s[i]!=='`'&&s.slice(i,i+2)!=='${')i+=s[i]==='\\'?2:1
   out.push(text('`'+s.slice(start,i)+'`'))
   if(s[i]==='$'){open.push('`');i+=2;before='{'}else{i++;before='`'}
   continue
  }
  if(c==='/'&&(!before||'(,=:[!&|?{};+\n>'.includes(before)||/\b(return|typeof)\s*$/.test(s.slice(Math.max(0,i-9),i)))){
   let inside=false
   for(i++;s[i]!=='/'||inside;i++){if(s[i]==='\\')i++;else if(s[i]==='[')inside=true;else if(s[i]===']')inside=false}
   i++;before='/';continue
  }
  if(c==='{')open.push('{');else if(c==='}')open.pop()
  if(!/\s/.test(c))before=c
  i++
 }
 return out
}
const page=s=>[...s.replace(/<(script|style)\b.*?<\/\1>/gs,'').matchAll(/>([^<>]+)<|\s(?:title|aria-label|placeholder|alt|label)="([^"]+)"/g)].map(m=>(m[1]||m[2]).replace(/&nbsp;/g,' ').replace(/&amp;/g,'&'))
module.exports=()=>{
 const found=new Map()
 for(const name of fs.readdirSync(src,{recursive:true}).map(f=>f.replaceAll('\\','/')).sort()){
  if(!/^(web|shared|server)\/.*\.(c?js|html)$/.test(name)||inner.includes(name)||/^web\/(en-|lang)/.test(name))continue
  const s=fs.readFileSync(path.join(src,name),'utf8')
  // Strings of the code may hold a piece of a page. The tables of letter widths have letters of many languages.
  const texts=name.endsWith('.html')?page(s):code(s).flatMap(x=>/<[a-z]+[\s>]/.test(x)?page('>'+x+'<'):/[ĸſ]/.test(x)?[]:[x])
  for(const line of texts.flatMap(x=>x.split('\n')))if(Lang.vietnamese.test(line)){
   const key=Lang.key(line)
   if(key&&!found.has(key))found.set(key,name)
  }
 }
 return found
}

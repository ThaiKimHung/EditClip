'use strict'
// From Vietnamese text to the pieces the voice reads one after another. The pieces are cut as in VieNeu-TTS
// (vieneu_utils, Apache-2.0): sentences first, then numbers and signs become words, then sentences are put together
// to pieces of a good length. The words and phonemes come from sea-g2p (Apache-2.0) in a WebAssembly module, which can
// reach neither files nor the network.
const fs=require('node:fs'),p=require('node:path'),zlib=require('node:zlib')
const LONGEST=256,SHORTEST=20

async function reader(folder){
 const {instance}=await WebAssembly.instantiate(fs.readFileSync(p.join(folder,'sea-g2p.wasm')))
 const w=instance.exports,words=zlib.brotliDecompressSync(fs.readFileSync(p.join(folder,'sea-g2p.bin.br')))
 const place=bytes=>{const at=w.sea_g2p_alloc(bytes.length);new Uint8Array(w.memory.buffer).set(bytes,at);return at}
 const text=at=>{const memory=Buffer.from(w.memory.buffer);return memory.toString('utf8',at,memory.indexOf(0,at))}
 // The module keeps this memory as its dictionary.
 w.sea_g2p_dictionary(place(words),words.length)
 const name=place(Buffer.from('words\0')),handle=w.sea_g2p_open(name)
 if(!handle)throw Error('Không mở được từ điển đọc: '+text(w.sea_g2p_last_error()))
 function call(run,s){
  const bytes=Buffer.from(s.replaceAll('\0','')+'\0'),at=place(bytes),out=run(at)
  w.sea_g2p_release(at,bytes.length)
  if(!out)throw Error('Không đọc được câu: '+text(w.sea_g2p_last_error()))
  const result=text(out)
  w.sea_g2p_string_free(out)
  return result
 }
 return {
  normalize:s=>call(at=>w.sea_g2p_normalize(handle,at,0),s),
  close:s=>call(at=>w.sea_g2p_punc_norm(at),s),
  // The time for a word grows with the third power of its length, so letters without end are read in parts.
  phonemes:s=>call(at=>w.sea_g2p_phonemize(handle,at,1),s.replace(/[\p{L}\p{M}]{60,}/gu,m=>m.match(/.{1,40}/gu).join(' ')))
 }
}

// ---- Sentences ----
const pairs={'(':')','[':']','{':'}','“':'”','‘':'’','«':'»','‹':'›','「':'」','『':'』'}
const openers=new Set(Object.keys(pairs)),closers=new Set(Object.values(pairs)),ends=new Set('.!?…'),after=new Set([...closers,'"',"'",'’','”'])
function scan(text,quotes){
 const chars=[...text],out=[]
 let start=0,i=0,depth=0,open=false
 while(i<chars.length){
  const c=chars[i]
  if(quotes&&c==='"')open=!open
  else if(quotes&&openers.has(c))depth++
  else if(quotes&&closers.has(c))depth=Math.max(0,depth-1)
  else if(ends.has(c)&&!depth&&!open){
   let j=i+1
   while(ends.has(chars[j]))j++
   while(after.has(chars[j]))j++
   // Not in "3.5" or "8.30".
   if(j>=chars.length||/\s/.test(chars[j])){out.push(chars.slice(start,j).join(''));start=j}
   i=j
   continue
  }
  i++
 }
 out.push(chars.slice(start).join(''))
 return [out.map(s=>s.trim()).filter(Boolean),!depth&&!open]
}
// A sentence is not cut inside quotes or brackets. One that is never closed does not count.
function sentences(text){
 const [out,balanced]=scan(text,true)
 return balanced?out:scan(text,false)[0]
}

// ---- Pieces ----
const joiners=new Set('và nhưng hoặc song rồi nên vì nếu khi để do bởi'.split(' '))
const couples=new Set(['sau khi','trước khi','trong khi','mỗi khi','đến khi','tới khi','cho nên','cho đến','bởi vì','nếu như','tuy nhiên','thế nhưng','vì vậy','vì thế','do đó','sau đó'])
const numbers=new Set('không một mốt hai ba bốn tư năm lăm sáu bảy tám chín mười mươi trăm nghìn ngàn triệu tỷ tỉ linh lẻ phẩy chấm'.split(' '))
const bare=s=>(s||'').replace(/^["'“”‘’()[\]«»…]+|["'“”‘’()[\]«»…]+$/g,'').toLowerCase()
const number=s=>numbers.has(bare(s))||/^\p{Nd}+$/u.test(bare(s))
const size=s=>[...s].length
const span=(words,a,b)=>b<=a?0:words.slice(a,b).reduce((n,w)=>n+size(w),b-a-1)
// A last bit of a few letters may go over the limit: alone it would sound strange.
function fits(now,more,most){
 const total=now?now+1+more:more,slack=Math.min(15,most>>3)
 return total<=most||more<=slack&&total<=most+slack
}
// Where to cut a long run of words: near `target`, best before a joining word, never inside a number.
function cut(words,start,target,most){
 let natural,plain,last=start+1
 for(let j=start+1;j<words.length;j++){
  const left=span(words,start,j)
  if(left>most)break
  last=j
  const word=bare(words[j]),before=bare(words[j-1]),off=Math.abs(left-target)
  if(couples.has(before+' '+word))continue
  if((joiners.has(word)||couples.has(word+' '+bare(words[j+1])))&&!joiners.has(before)&&left>=Math.floor(most/3)&&!(natural?.off<=off))natural={off,j}
  if(!(number(words[j-1])&&number(words[j]))&&!(plain?.off<=off))plain={off,j}
 }
 if(natural||plain)return (natural||plain).j
 while(last>start+1&&couples.has(bare(words[last-1])+' '+bare(words[last])))last--
 return last
}
function divide(part,most){
 const words=part.match(/<en>.*?<\/en>|\S+/gis)||[],out=[]
 let start=0
 while(start<words.length){
  const rest=span(words,start,words.length)
  let full=start+1
  while(full<words.length&&span(words,start,full+1)<=most)full++
  if(rest<=most||fits(span(words,start,full),span(words,full,words.length),most)){out.push(words.slice(start).join(' '));break}
  const end=cut(words,start,rest/Math.ceil(rest/most),most)
  out.push(words.slice(start,end).join(' '));start=end
 }
 return out
}
function pack(list,most=LONGEST){
 const out=[]
 let now=''
 const add=part=>{
  if(now&&!fits(size(now),size(part),most)){out.push(now);now=''}
  now=now?now+' '+part:part
 }
 for(const sentence of list.map(s=>s.trim()).filter(Boolean)){
  if(size(sentence)<=most){add(sentence);continue}
  if(now){out.push(now);now=''}
  for(const part of sentence.split(/(?<=[,;:\-–—])\s+/).map(s=>s.trim()).filter(Boolean)){
   add(part)
   if(now===part&&size(now)>most){const pieces=divide(now,most);now=pieces.pop();out.push(...pieces)}
  }
 }
 if(now)out.push(now)
 return out.map(s=>s.trim()).filter(Boolean)
}
// Hundreds of letters without a space, or pages without a full stop, would take the voice gigabytes of memory, and the
// module gives up on them. Nobody reads such a thing aloud, so it is cut: after a sign if there is one, else anywhere.
const shortWords=text=>text.replace(/\S{201,}/gu,m=>m.match(/.{100,200}(?<=[^\p{L}\p{M}\p{N}])|.{1,200}/gsu).join(' '))
const shortParts=s=>s.length<=2000?[s]:s.match(/\S[^]{0,1999}(?!\S)/gu)
// [{text, pause}]: the pause in seconds after each piece. One or two words alone make the voice invent more, so they
// are read together with a neighbour.
const pauses={para:.7,sentence:.5,minor:.3}
function pieces(text,{normalize,close},most=LONGEST){
 const chunks=[],gaps=[]
 for(const paragraph of shortWords(text).split(/[\r\n]+/).filter(s=>s.trim())){
  const list=pack(sentences(paragraph).flatMap(shortParts).map(normalize),most)
  list.forEach((s,i)=>{if(chunks.length)gaps.push(i?'':'para');chunks.push(close(s))})
 }
 gaps.forEach((g,i)=>{if(!g)gaps[i]=/[.!?]$/.test(chunks[i].trimEnd())?'sentence':'minor'})
 const length=i=>size(chunks[i].trim())
 while(chunks.length>1){
  let i=chunks.reduce((best,_,k)=>length(k)<length(best)?k:best,0)
  if(length(i)>=SHORTEST)break
  // Not over the end of a paragraph if there is a choice, then to the shorter neighbour, then to the next one.
  const worth=(gap,k)=>gap in gaps&&k in chunks?(gaps[gap]!=='para')*1e6-size(chunks[k]):-Infinity
  if(worth(i,i+1)<worth(i-1,i-1))i--
  chunks.splice(i,2,chunks[i]+' '+chunks[i+1]);gaps.splice(i,1)
 }
 return chunks.map((s,i)=>({text:s,pause:pauses[gaps[i]]||0}))
}

// ---- How long a piece may be ----
const vowels=new Set('aeiouyæɐɑɒɔəɘɛɜɤɯɵøœʉʊʌɪɨɚɝᵻᵿ'),markup=/<\/?en>/g
function syllables(phonemes){
 let total=0
 for(const word of phonemes.replace(markup,'').split(/\s+/)){
  let groups=0,inside=false,consonant=true
  for(const c of word){
   if(vowels.has(c)){if(!inside&&consonant)groups++;inside=true;consonant=false}
   else if('ˈˌ'.includes(c)&&groups){inside=false;consonant=true}
   else if('ːˈˌ'.includes(c)||/\p{Nd}/u.test(c))inside=false
   else{inside=false;consonant=true}
  }
  if(/\p{L}/u.test(word))total+=Math.max(1,groups)
 }
 return total
}
// The most frames (80 ms each) that make sense for these phonemes, so that the voice does not go on by itself.
function longest(phonemes){
 const length=size(phonemes.replace(markup,'')),count=Math.max(1,syllables(phonemes)),most=Math.min(300,24+2*length)
 return count<=4&&length<=24*count?Math.min(most,13+5*(count-1)):most
}
module.exports={reader,sentences,pack,pieces,syllables,longest}

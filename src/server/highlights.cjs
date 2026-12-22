'use strict'
const p=require('node:path'),fs=require('node:fs'),{createHash}=require('node:crypto')
const {track}=require('./face.cjs')
const trim=s=>s.replace(/[\r\n\t]+/g,' ').replace(/\s+/g,' ').replace(/[<>|]/g,'').trim()
const upper=s=>s.charAt(0).toUpperCase()+s.slice(1)
function alternatives(c,lang){
 const text=trim(c.lines.map(l=>l.t).join(' '))
 const en=lang==='en'
 if(!text){
 const mark=new Date(c.start*1000).toISOString().slice(11,19)
 return [(c.points?.['Nhịp hình']>=23?'Nhịp hình thay đổi ở ':'Khoảnh khắc nổi bật lúc ')+mark]
 }
 let clauses=text.split(/(?<=[.!?])\s+/).map(x=>x.replace(/^(bạn có biết |bạn biết không[, ]+|vậy thì |xin chào[, ]+|did you know )/i,'')).filter(x=>x.length>=10)
 clauses=clauses.map(s=>/^(tại sao|vì sao|làm sao)/i.test(s)?s.replace(/ không\?$/i,'?'):s)
 let list=clauses.sort((a,b)=>quality(b)-quality(a)).map(x=>upper(x.replace(/[.,;]+$/,'')))
 function quality(s){return (s.includes('?')?5:0)+(/\d/.test(s)?2:0)+(/vì sao|tại sao|sai lầm|bí quyết|why|mistake/i.test(s)?3:0)-(s.length>76?4:0)}
 if(!list.length)list=[text]
 let first=list[0].split(/[,;:]/)[0].trim()
 if(first.length>16&&!first.includes('?')&&first.length<52)list.push((en?'A closer look at ':'Góc nhìn khác về ')+first.charAt(0).toLowerCase()+first.slice(1))
 return list.map(s=>upper(s.length>80?s.slice(0,77).replace(/\s+\S*$/,'')+'…':s)).slice(0,3)
}
function valid(s,source,max=86){
 if(/\bsae\b|(?: là| vì| khi| mà| với| và| của| sẽ| những| để| từ| được| cho| nhưng)$/i.test(s)||!s||s.length<10||s.length>max||/xin lỗi|tôi không|tiêu đề|đây là|assistant|tất nhiên|sorry|as an ai|title:|[<>{}\u3400-\u9fff]/i.test(s))return false
 for(const [a,b] of [['nhỏ nhất','lớn nhất'],['tăng','giảm'],['thấp nhất','cao nhất'],['đúng','sai']]){
 const t=s.toLowerCase(),src=source.toLowerCase()
 if(t.includes(a)&&!src.includes(a)&&src.includes(b)||t.includes(b)&&!src.includes(b)&&src.includes(a))return false
 }
 const digits=source.match(/\d+/g)||[]
 for(const n of s.match(/\d+/g)||[]){const i=digits.indexOf(n);if(i<0)return false;digits.splice(i,1)}
 let words=new Set(source.toLowerCase().match(/[\p{L}\d]+/gu)||[])
 let tokens=s.toLowerCase().match(/[\p{L}\d]+/gu)||[]
 return tokens.filter(x=>words.has(x)).length>=Math.max(2,tokens.length*.35)
}
async function titles(c,file,lang,dir,j,run){
 let choices=alternatives(c,lang)
 const source=trim(c.lines.map(x=>x.t).join(' ')).slice(0,1000)
 if(source.length<15)return {title:choices[0],choices,writer:'excerpt'}
 let path=file+'.'+createHash('sha256').update('v6'+lang+source).digest('hex').slice(0,20)+'.titles.json'
 if(fs.existsSync(path))return JSON.parse(fs.readFileSync(path))
 let en=lang==='en',prompt=en?
 '<|im_start|>system\nWrite a single punchy YouTube Shorts headline in English under 12 words. Preserve facts. No commentary.<|im_end|>\n<|im_start|>user\nTranscript: '+source+'\nWrite the headline only.<|im_end|>\n<|im_start|>assistant\n':
 '<|im_start|>system\nBạn là biên tập viên video ngắn. Chỉ viết một tiêu đề tiếng Việt từ 6 đến 13 từ. Gợi tò mò, giữ đúng dữ kiện. Không trả lời câu hỏi, không thêm số liệu, không giải thích.<|im_end|>\n<|im_start|>user\nLời thoại: Tôi cứ tưởng phải mua máy ảnh đắt tiền. Nhưng chỉ cần đứng cạnh cửa sổ là đủ ánh sáng để quay.\nHãy đặt tên cho video.<|im_end|>\n<|im_start|>assistant\nQuay đẹp chỉ nhờ ánh sáng cửa sổ?<|im_end|>\n<|im_start|>user\nLời thoại: '+source+'\nHãy đặt tên cho video.<|im_end|>\n<|im_start|>assistant\n'
 fs.writeFileSync(p.join(dir,'prompt.txt'),prompt)
 let generated=''
 try{
 const raw=await run('llm/llama-cli',['-m',p.resolve(__dirname,'../../ai/title.gguf'),'-c','2048','-t','4','-n','52','--no-warmup','--no-display-prompt','-no-cnv','--simple-io','--temp','0.35','--seed','23','-f','prompt.txt'],dir,j)
 let candidate=raw.replace(/\[end of text\]/gi,'').trim().split(/[\r\n]/)[0].replace(/^[\s#*"“'•-]+|[\s*"”']+$/g,'').replace(/^(tiêu đề|headline|title)\s*:\s*/i,'')
 if(valid(candidate,source))generated=upper(candidate.replace(/^video\s*:\s*/i,''))
 }catch(e){if(j.cancel)throw e;j.titleError=true}
 choices=[...new Set([generated,...choices].filter(Boolean))].slice(0,3)
 const question=choices.find(s=>s.length<=73&&/^(tại sao|vì sao|làm sao|cách nào|why|how|what)/i.test(s)&&s.endsWith('?'))
 const title=question||choices[0]
 const r={title,choices,writer:generated?'Qwen':'excerpt'}
 if(!j.titleError)fs.writeFileSync(path,JSON.stringify(r))
 return r
}
async function post(c,opt,file,dir,j,run){
 const base=require('./story.cjs').social(c,opt)
 const speech=trim(c.lines.map(l=>l.t).join(' ')).slice(0,850)
 if(speech.length<36)return base
 const cache=file+'.'+createHash('sha256').update('post2'+opt.lang+speech+c.title).digest('hex').slice(0,16)+'.post.json'
 if(fs.existsSync(cache))return {...base,...JSON.parse(fs.readFileSync(cache))}
 const task=opt.lang==='en'?'Write only one engaging and factual sentence for this short video, under 30 words. Do not add hashtags or invent facts.':'Viết duy nhất một câu mô tả video ngắn bằng tiếng Việt, khoảng 20 từ, tự nhiên và cụ thể. Chỉ dùng thông tin trong lời thoại. Không thêm hashtag, không nhắc đến người nói.'
 const prompt='<|im_start|>system\n'+task+'<|im_end|>\n<|im_start|>user\n'+speech+'<|im_end|>\n<|im_start|>assistant\n'
 fs.writeFileSync(p.join(dir,'caption.txt'),prompt)
 try{
 const raw=await run('llm/llama-cli',['-m',p.resolve(__dirname,'../../ai/title.gguf'),'-c','1536','-t','4','-n','90','--no-warmup','--no-display-prompt','-no-cnv','--simple-io','--temp','0.2','--seed','11','-f','caption.txt'],dir,j)
 const text=raw.replace(/\[end of text\]/gi,'').trim().split('\n')[0].replace(/^["“]|["”]$/g,'').trim()
 const neg=/(?:không|chưa|chẳng|đừng|never|not|don't)\s/i
 const main=c.story?.peak?.text||speech
 const words=new Set(main.toLowerCase().match(/[\p{L}\d]{3,}/gu)||[])
 const match=(text.toLowerCase().match(/[\p{L}\d]{3,}/gu)||[]).filter(w=>words.has(w)).length
 if(match>=3&&neg.test(text)===neg.test(main)&&text.length>=28&&text.length<=200&&/[.!?…]$/.test(text)&&!/#|mô tả:|caption:/i.test(text)&&valid(text,speech,200)&&text!==c.title){
 base.description=text
 fs.writeFileSync(cache,JSON.stringify({description:text}))
 }
 }catch(e){if(j.cancel)throw e}
 return base
}
async function enrich(items,opt,dir,j,{probe,media,ff,run}){
 const meta={}
 for(const [i,c] of items.entries()){
 if(j.cancel)throw Error('Đã hủy')
 const file=media(c.id),m=meta[c.id]??=await probe(file)
 const lang=opt.lang==='auto'?(/\b(the|you|this|your|what|they|and|with|have|just)\b/i.test(c.lines.map(x=>x.t).join(' '))?'en':'vi'):opt.lang
 j.status='Đo khoảng lặng · Cảnh '+(i+1)+' / '+items.length
 c.quiet=await require('./effects.cjs').quiet(file,m,c,dir,j,ff)
 j.status='Bám khuôn mặt · Cảnh '+(i+1)+' / '+items.length
 if(m.w/m.h>9/16&&opt.face!==false)c.track=await track(file,m,c,dir,j,ff,opt.speaker!==false)
 j.status='Đặt tiêu đề · Cảnh '+(i+1)+' / '+items.length
 Object.assign(c,await titles(c,file,lang,dir,j,run))
 const previous=new Set(items.slice(0,i).map(x=>x.title))
 if(previous.has(c.title)){
 const unique=c.choices.find(x=>!previous.has(x))
 c.title=unique||c.title+' · '+new Date(c.start*1000).toISOString().slice(11,19)
 if(!unique)c.choices.push(c.title)
 }
 j.status='Mô tả và hashtag · Cảnh '+(i+1)+' / '+items.length
 Object.assign(c,await post(c,{...opt,lang},file,dir,j,run))
 }
 if(opt.roll&&opt.rolls?.length)await require('./visual-roll.cjs').enrich(items,opt,dir,j,{probe,media,ff,run})
}
module.exports={enrich,titles}

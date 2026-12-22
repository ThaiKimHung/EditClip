'use strict'
const fs=require('node:fs'),p=require('node:path')
const dot=(x,y)=>x.reduce((s,v,i)=>s+v*y[i],0)
const cap=x=>Math.min(1,Math.max(0,x))
const unit=v=>{let n=Math.sqrt(dot(v,v))||1;return v.map(x=>x/n)}
const themes=[
 ['Câu hỏi mở','Tại sao điều này xảy ra? Một câu hỏi bất ngờ khiến người xem tò mò muốn tìm lời giải.'],
 ['Bài học thực tế','Cách giải quyết vấn đề cụ thể, các bước thực hiện, mẹo thực tế và sai lầm cần tránh.'],
 ['Kết quả bất ngờ','Thay đổi ngoạn mục trước và sau, kết quả bất ngờ, trải nghiệm cá nhân làm thay đổi suy nghĩ.'],
 ['Mâu thuẫn','Tranh luận gay gắt, quan điểm trái chiều, lật ngược điều nhiều người tin là đúng.'],
 ['Cảm xúc','Câu chuyện xúc động, hài hước, thành công, thất bại và khoảnh khắc đáng nhớ.'],
 ['Dẫn nhập','Xin chào mọi người, hôm nay chúng ta bắt đầu chương trình. Cảm ơn đã xem, hãy đăng ký kênh, hẹn gặp lại.']
]
let model
async function encoder(){
 if(!model)model=(async()=>{
 const ort=require('onnxruntime-node')
 const tokenizer=new (require('@huggingface/tokenizers').Tokenizer)(require('../../ai/tokenizer.json'),require('../../ai/tokenizer_config.json'))
 const session=await ort.InferenceSession.create(p.join(__dirname,'../../ai/model.onnx'),{intraOpNumThreads:4,executionProviders:['cpu']})
 return async text=>{
 let ids=tokenizer.encode(text).ids.slice(0,256);ids[ids.length-1]=2
 const n=ids.length,t=x=>new ort.Tensor('int64',BigInt64Array.from(x,BigInt),[1,n])
 const {last_hidden_state:h}=await session.run({input_ids:t(ids),attention_mask:t(ids.map(()=>1)),token_type_ids:t(ids.map(()=>0))})
 let v=new Float32Array(h.dims[2])
 for(let i=0;i<h.data.length;i++)v[i%v.length]+=h.data[i]
 return unit(v)
 }
 })()
 return model
}
function check(j){if(j.cancel)throw Error('Đã hủy')}
async function signals(file,m,dir,j,ff){
 const path=file+'.features-v2.json'
 if(fs.existsSync(path))return JSON.parse(fs.readFileSync(path))
 const audio=m.a?['-map','0:a:0','-ac','1','-ar','4000','-f','s16le','snd.raw']:[]
 await ff(['-i',file,'-map','0:v:0','-vf','fps=2,scale=48:27,format=gray','-f','rawvideo','pic.raw',...audio],dir,j)
 const a=fs.readFileSync(p.join(dir,'pic.raw')),b=m.a?fs.readFileSync(p.join(dir,'snd.raw')):Buffer.alloc(0)
 const out=[],n=48*27
 for(let i=0;i<a.length;i+=n){
 let delta=0,avg=0,energy=0,k=i/n
 for(let t=i;t<i+n;t++){avg+=a[t];if(i)delta+=Math.abs(a[t]-a[t-n])}
 for(let t=k*4000;t<Math.min(b.length-1,(k+1)*4000);t+=2)energy+=(b.readInt16LE(t)/32768)**2
 out.push([+(delta/n).toFixed(2),+Math.sqrt(energy/2000).toFixed(5),Math.round(avg/n)])
 }
 fs.writeFileSync(path,JSON.stringify(out));return out
}
const q90=arr=>arr.sort((a,b)=>a-b)[Math.floor(arr.length*.9)]||0
const hook=/[?？]|tại sao|vì sao|bạn có biết|đừng |bí mật|sai lầm|bất ngờ|thật ra|hóa ra|không ngờ|làm sao|thử đoán|\b(why|how to|secret|never|mistake|what if|did you know)\b/i
const result=/kết quả|hóa ra|cuối cùng|thế nên|thành công|giải pháp|bài học|tăng |giảm |gấp |thay vì|finally|instead|result|that's why/i
const filler=/^(xin chào|chào mừng|cảm ơn (các bạn|mọi người)|hẹn gặp|đăng ký kênh|welcome back|thanks for watching|please subscribe)/i
function windows(lines,duration,n,stats){
 let spans=[]
 if(!lines.length){
 const times=[0,...stats.flatMap(([v],i)=>v>23?[i/2]:[])]
 for(let s=n/2;s<duration;s+=n/2)times.push(s)
 for(let s of new Set(times)){if(duration-s>=n*.55||s===0)spans.push({start:s,end:Math.min(s+n,duration),lines:[]})}
 return spans
 }
 for(let i=0;i<lines.length;i++){
 const start=Math.max(0,lines[i].s-(i?Math.max(0,Math.min(.12,(lines[i].s-lines[i-1].e)/2)):.12)),limit=Math.min(duration,start+n*1.22)
 let best=-Infinity,endIndex=i
 for(let k=i;k<lines.length;k++){
 if(lines[k].e>limit&&k>i)break
 if(k>i&&(lines[k].s-lines[k-1].e>4||filler.test(lines[k].t)))break
 let quality=-Math.abs((lines[k].e-start)/n-1)+(/[.?!。]$/.test(lines[k].t)?.27:/[,;]$/.test(lines[k].t)?.13:0)
 if(quality>best){best=quality;endIndex=k}
 }
 let end=Math.min(duration,lines[endIndex].e+(lines[endIndex+1]?Math.max(0,Math.min(.18,(lines[endIndex+1].s-lines[endIndex].e)/2)):.18))
 if(end-start<.1||end-start<Math.min(duration*.4,n*.46)&&i>0)continue
 spans.push({start,end,lines:lines.slice(i,endIndex+1)})
 }
 return spans
}
function phrases(c){
 const words=c.lines.map(x=>x.t).join(' ').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]
 return words.slice(2).map((w,i)=>words[i]+' '+words[i+1]+' '+w)
}
function nearCopy(a,b){
 const x=new Set(phrases(a)),y=new Set(phrases(b))
 if(Math.min(x.size,y.size)<5)return false
 let matches=0;for(const w of x)if(y.has(w))matches++
 return matches/Math.min(x.size,y.size)>.60
}
async function rank(lines,duration,stats,opt,j,cache){
 const target=+opt.seconds||30,focus=String(opt.focus||'').trim().slice(0,200)
 const spans=windows(lines,duration,target,stats),scores=[]
 const motion=Math.max(15,q90(stats.map(x=>x[0]))),volume=Math.max(.012,q90(stats.map(x=>x[1])))
 let vectors=[],topic,protos=[]
 if(lines.length){
 j.status='E5 · Đọc ngữ nghĩa lời thoại'
 const encode=await encoder()
 for(const [,s] of themes)protos.push(await encode('query: '+s))
 if(focus)topic=await encode('query: '+focus)
 let bytes=cache&&fs.existsSync(cache)?fs.readFileSync(cache):null
 if(bytes?.length!==lines.length*384*4)bytes=null
 for(let i=0;i<lines.length;i++){
 check(j);j.status='E5 · Phân tích câu '+(i+1)+' / '+lines.length
 vectors.push(bytes?new Float32Array(bytes.buffer,bytes.byteOffset+i*384*4,384):await encode('passage: '+lines[i].t))
 lines[i].pos=i
 }
 if(cache&&!bytes)fs.writeFileSync(cache,Buffer.concat(vectors.map(x=>Buffer.from(x.buffer))))
 }
 for(const c of spans){
 check(j)
 const frames=stats.slice(Math.floor(2*c.start),Math.ceil(2*c.end)),n=frames.length||1
 let changes=0,mv=0,en=0,bright=0,peak=0
 for(let [v,a,l] of frames){
 changes+=v>24?1:0;mv+=cap(v/motion);en+=cap(a/volume);bright+=l>9&&l<246?1:0;peak=Math.max(peak,a)
 }
 let visual=cap(.5*mv/n+.3*cap(changes/Math.max(1,n/10))+.2*bright/n)
 let sound=cap(.65*en/n+.35*cap(peak/volume))
 let story=null,points={},why=[],title='',vec
 const first=c.lines[0]?.t||'',text=c.lines.map(x=>x.t).join(' '),d=c.end-c.start
 if(text){
 let rows=c.lines.map(x=>vectors[x.pos])
 vec=unit(rows.reduce((s,r)=>s.map((x,k)=>x+r[k]),new Float32Array(rows[0].length)))
 const sim=protos.map(v=>.62*dot(vec,v)+.38*dot(rows[0],v))
 let top=sim.slice(0,-1).indexOf(Math.max(...sim.slice(0,-1)))
 let relevance=cap(.45+(sim[top]-sim.at(-1))*4)
 let onTopic=topic?cap((Math.max(...rows.map(x=>dot(x,topic)))*.6+dot(vec,topic)*.4-.76)*6):0
 const intro=filler.test(first),hasHook=hook.test(first),concrete=/\d|phần trăm|triệu|tỷ đồng|percent/i.test(text)
 const complete=/[.?!。]$/.test(text)||filler.test(lines[c.lines.at(-1).pos+1]?.t||"")
 points['Ngữ nghĩa']=Math.round((topic?17:35)*relevance)
 if(topic)points['Chủ đề']=Math.round(18*onTopic)
 points['Mở đầu']=Math.round(20*cap(.24+.57*hasHook+.19*concrete+.15*(sim[0]>sim.at(-1))-.5*intro))
 points['Mạch ý']=Math.round(20*(.3*complete+.35*result.test(text)+.35*cap(1-Math.abs(d/target-1))))
 story=require('./story.cjs').story(c,rows,protos,stats,volume)
 points['Mở đầu']=Math.round(points['Mở đầu']*.45+story.lead*11)
 points['Mạch ý']=Math.round(points['Mạch ý']*.60)
 points['Cao trào']=Math.round(story.payoff*8)
 if(story.peak)why.push('Điểm nhấn ở giây '+Math.round(story.peak.s-c.start))
 points['Nhịp hình']=Math.round(12*visual);points['Âm thanh']=Math.round(13*sound)
 if(sim[top]>sim.at(-1))why.push(themes[top][0])
 if(hasHook)why.push('Mở bằng điểm gây tò mò')
 if(result.test(text))why.push('Có kết quả hoặc bài học')
 if(concrete)why.push('Có số liệu')
 if(topic&&onTopic>.58)why.push('Gần chủ đề yêu cầu')
 if(intro)why.push('Có lời chào')
 title=text.split(/(?<=[.!?。])\s/)[0].slice(0,85)
 if(text.startsWith(title)&&text.length>title.length&&title.length===85)title=title.replace(/\s+\S*$/,'')+'…'
 }else{
 points['Nhịp hình']=Math.round(45*visual);points['Âm thanh']=Math.round(20*sound)
 points['Độ sáng']=Math.round(10*bright/n)
 why.push('Không có lời rõ',changes+' lần hình thay đổi mạnh')
 title='Khoảnh khắc ở giây '+Math.round(c.start)
 }
 if(text&&c.lines.length>1&&filler.test(c.lines.at(-1).t))points['Lời chào cuối']=-8
 if(text&&hook.test(first)&&result.test(text))points['Mạch ý']=Math.min(12,points['Mạch ý']+3)
 if(text&&c.lines[0].pos&&!hook.test(first)&&!/[.!?,;]$/.test(lines[c.lines[0].pos-1].t))points['Giữa câu']=-8
 if(visual>.58)why.push('Hình thay đổi nhanh')
 if(sound>.67)why.push('Âm thanh nổi bật')
 if(!why.length)why.push('Có lời thoại liên tục')
 const score=Math.max(0,Math.min(100,Object.values(points).reduce((a,b)=>a+b,0)))
 scores.push({...c,lines:c.lines.map(({s,e,t,times})=>({s,e,t,times})),vec,title,points,score,why,story})
 }
 const chosen=[]
 for(const item of scores.sort((a,b)=>b.score-a.score)){
 const grams=phrases(item)
 if(grams.length>9&&new Set(grams).size<grams.length*.64)continue
 if(chosen.some(x=>nearCopy(x,item)||Math.min(item.end,x.end)-Math.max(item.start,x.start)>.04||item.vec&&x.vec&&dot(item.vec,x.vec)>.986))continue
 chosen.push(item);if(chosen.length>=opt.count)break
 }
 return chosen.map(({vec,...x})=>x)
}
async function analyze(clips,opt,dir,j,{speech,probe,media,ff}){
 const items=[],warnings=[]
 opt.seconds=Math.max(5,Math.min(180,+opt.seconds||30));opt.count=Math.max(1,Math.min(30,+opt.count||5))
 const ids=[...new Set(clips.map(c=>c.id))]
 for(let i=0;i<ids.length;i++){
 check(j);let id=ids[i]
 j.batch=(i+1)+' / '+ids.length
 try{
 const file=media(id),m=await probe(file)
 if(!m.video)throw Error('Tệp không có hình')
 j.status='Whisper Base · Nhận diện lời thoại'
 const raw=await speech(id,opt.lang,dir,j)
 let lines=raw.filter(x=>x.s<m.len&&x.e>x.s&&!/^\s*[\[(].*[\])]\s*$/.test(x.t))
 j.status='Đo biến đổi khung hình và âm lượng'
 const stats=await signals(file,m,dir,j,ff)
 if(m.a&&stats.length){
 const limit=Math.min(.002,Math.max(.0001,q90(stats.map(x=>x[1]))*.035))
 lines=lines.filter(x=>{
 const span=stats.slice(Math.floor(x.s*2),Math.ceil(x.e*2))
 return span.length&&span.filter(z=>z[1]>=limit).length>=span.length*.38
 })
 }
 for(const c of await rank(lines,m.len,stats,opt,j,file+"."+require("node:crypto").createHash("sha256").update(JSON.stringify(lines)).digest("hex").slice(0,16)+".e5"))items.push({...c,id})
 }catch(e){check(j);warnings.push('Video '+(i+1)+' • '+e.message)}
 }
 if(!items.length)throw Error(warnings.join(' / ')||'Không tìm được đoạn phù hợp.')
 return {items:items.sort((a,b)=>b.score-a.score),warnings}
}
module.exports={analyze,rank}

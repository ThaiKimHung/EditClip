'use strict'
const {affectSignals}=require('./context.cjs')
const cap=n=>Math.max(0,Math.min(1,n))
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0)
const turns=/hóa ra|bất ngờ|sự thật|nhưng|kết quả|cuối cùng|thực ra|sai lầm|vấn đề|điều quan trọng|bí quyết|thay vì|gấp |tăng |giảm |actually|turns out|unexpected|instead|finally|until|the result/i
const openings=/\?|tại sao|vì sao|làm sao|bạn có biết|đừng |why|how to|what if|never |did you know/i
const outro=/^(cảm ơn|đăng ký|xin chào|hẹn gặp|thank you|subscribe|welcome|so let.s (just )?get|cùng bắt đầu)/i
function story(c,rows,protos,stats,volume,events=[]){
 const phrases=[]
 let start=0
 for(let k=0;k<c.lines.length;k++){
 const line=c.lines[k],next=c.lines[k+1]
 if(next&&!/[.?!…]$/.test(line.t)&&next.s-line.e<.7&&line.e-c.lines[start].s<5&&k-start<3)continue
 const seg=c.lines.slice(start,k+1),text=seg.map(x=>x.t).join(' '),s=seg[0].s,e=line.e
 const means=protos.map(v=>rows.slice(start,k+1).reduce((sum,r)=>sum+dot(r,v),0)/seg.length)
 const frames=stats.slice(Math.floor(s*2),Math.ceil(e*2))
 const accent=frames.reduce((a,x)=>a+cap(x[1]/volume),0)/Math.max(1,frames.length)
 const novel=start?cap((.96-dot(rows[start],rows[start-1]))*6):0
 const question=cap(.48+5*(means[0]-means[5]))
 const payoff=cap(.43+6*(Math.max(means[1],means[2],means[3],means[4])-means[5]))
 const hook=cap(.42*question+.38*openings.test(text)+.20*turns.test(text)+.12*/\d/.test(text)-.44*outro.test(text))
 const emotion=affectSignals(text,events,s,next?.s??c.end).length
 const motion=frames.some(([delta])=>delta>24)
 const strength=cap(.33*payoff+.24*turns.test(text)+.14*accent+.09*novel+.08*(k/Math.max(1,rows.length-1))+.16*emotion+.06*motion-.6*outro.test(text))
 phrases.push({s,e,text,hook,strength})
 start=k+1
 }
 const first=phrases[0]
 const peak=phrases.slice(1).sort((a,b)=>b.strength-a.strength)[0]
 return {opening:{s:first.s,e:first.e,text:first.text},peak:peak?.strength>=.34?{s:peak.s,e:peak.e,text:peak.text}:null,lead:first.hook,payoff:peak?.strength||0}
}
const topics=[
 [/video|clip|quay phim/i,'Video'],[/lượt xem|views?/i,'TangLuotXem'],[/nội dung|content/i,'SangTaoNoiDung'],[/podcast/i,'Podcast'],[/kinh doanh|business/i,'KinhDoanh'],[/bán hàng|sales/i,'BanHang'],[/công nghệ|technology/i,'CongNghe'],[/trí tuệ nhân tạo|\bAI\b/i,'AI'],[/tiếng anh|english/i,'TiengAnh'],[/du lịch|travel/i,'DuLich'],[/học tập|học cách|study/i,'HocTap'],[/tình yêu|love/i,'TinhYeu'],[/thể thao|sports/i,'TheThao'],[/sức khỏe|health/i,'SucKhoe'],[/sai lầm|mistake/i,'BaiHoc'],[/ăn uống|nấu ăn|recipe/i,'AmThuc'],[/tiktok/i,'TikTok'],[/youtube/i,'YouTube']
]
const clean=s=>s.replace(/[^\p{L}\p{N}\s]/gu,' ').trim().split(/\s+/).filter(Boolean)
function social(c,opt){
 const text=c.lines.map(x=>x.t).join(' '),en=opt.lang==='en'
 const compact=s=>s.length>190?s.slice(0,186).replace(/\s+\S*$/,'')+'…':s
 const source=(c.story?.peak?.text||c.story?.opening?.text||text).split(/,\s+(?:tôi|mình|chúng tôi|I)\s+/)[0]
 let description=compact(source).replace(/[,;]+$/,'').trim()
 if(description)description=description.charAt(0).toUpperCase()+description.slice(1)
 else description=c.title
 if(!/[.!?…]$/.test(description))description+='.'
 if(!text)description=en?'Watch the moment in this short clip.':'Xem lại khoảnh khắc được chọn từ video gốc.'
 const tags=[]
 if(opt.focus&&text){
 const q=clean(opt.focus).slice(0,5)
 if(q.length&&q.every(w=>text.toLowerCase().includes(w.toLowerCase())))tags.push(q.map(w=>w.charAt(0).toUpperCase()+w.slice(1)).join('').normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/g,'d').replace(/Đ/g,'D'))
 }
 for(const [re,t] of topics)if(re.test(text))tags.push(t)
 if(!tags.length&&text){
 const words=clean(c.title).filter(w=>w.length>=4&&!/^(những|chúng|không|trong|this|that|with|tại|chuyện|người)$/i.test(w))
 if(words.length)tags.push(words.slice(0,2).map(w=>w[0].toUpperCase()+w.slice(1)).join(''))
 }
 tags.push('Shorts','Reels')
 return {description,hashtags:[...new Set(tags)].slice(0,5).map(t=>'#'+t).join(' ')}
}
module.exports={story,social}

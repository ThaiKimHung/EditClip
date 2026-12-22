'use strict'
const Words=require('../shared/words.js')
const dot=(a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0)
const cap=n=>Math.max(0,Math.min(1,n))
const endMark=/[.!?。！？]["”’)]?$/
const dependent=/^(?:nhưng|bởi vì|vì vậy|thế nên|thế là|rồi|và|điều đó|như vậy|tuy nhiên|sau đó|cho nên|and|but|therefore|then|which|so that)(?:\s|,|$)/i
const greeting=/^(xin chào|chào mừng|cảm ơn (các bạn|mọi người)|hẹn gặp|đăng ký kênh|welcome back|thanks for watching|please subscribe)/i
const hook=/[?？]|tại sao|vì sao|bạn có biết|đừng |bí mật|sai lầm|bất ngờ|thật ra|hóa ra|không ngờ|làm sao|thử đoán|\b(why|how to|secret|never|mistake|what if|did you know)\b/i
const result=/kết quả|hóa ra|cuối cùng|thế nên|thành công|giải pháp|bài học|tăng |giảm |gấp |thay vì|finally|instead|result|that's why/i
const emotions=[
 ['Dấu hiệu tiếng cười',/cười|(?:ha[ ,!]+){1,}ha|haha|laughter|laughing/i],
 ['Tranh luận',/không đồng ý|phản đối|tranh luận|bạn sai|ngược lại|bất đồng|disagree|you.re wrong|on the contrary/i],
 ['Bất ngờ',/bất ngờ|không ngờ|ngạc nhiên|hóa ra|thật sao|wow|surpris|unexpected|turns out/i],
 ['Cảm xúc',/xúc động|tức giận|hạnh phúc|vui mừng|hối hận|sợ hãi|tuyệt vời|khóc|phấn khích|buồn|angry|crying|amazing|excited|scared/i]
]
function affectSignals(text,events,start,end){
 const cues=events.filter(e=>e.s<end&&e.e>start).map(e=>e.t).join(' ')
 return emotions.filter(([,pattern])=>pattern.test(text+' '+cues)).map(([name])=>name)
}
function centroid(rows){
 const v=new Float32Array(rows[0].length)
 for(const row of rows)for(let k=0;k<v.length;k++)v[k]+=row[k]
 const norm=Math.sqrt(dot(v,v))||1
 return v.map(x=>x/norm)
}
// Compare nearby groups, then retain separated peaks relative to this video's own baseline.
function chapters(lines,vec,duration){
 if(!lines.length)return []
 const changes=[]
 for(let i=1;i<lines.length;i++){
  const gap=lines[i].s-lines[i-1].e
  const similarity=dot(centroid(vec.slice(Math.max(0,i-3),i)),centroid(vec.slice(i,i+3)))
  changes.push({i,gap,drop:1-similarity})
 }
 const sorted=changes.map(x=>x.drop).sort((a,b)=>a-b)
 const threshold=Math.max(.075,(sorted[Math.floor(sorted.length*.5)]||0)*1.25)
 const bounds=[0]
 for(const [k,{i,gap,drop}] of changes.entries()){
  if(gap>=4||gap>=1.5&&drop>.075||drop>=threshold&&drop>(changes[k-1]?.drop||0)&&drop>=(changes[k+1]?.drop||0)&&i-bounds.at(-1)>=2&&lines.length-i>=2)bounds.push(i)
 }
 bounds.push(lines.length)
 const map=[]
 for(let k=1;k<bounds.length;k++){
  const a=bounds[k-1],b=bounds[k],center=centroid(vec.slice(a,b))
  let rep=a,best=-Infinity
  for(let i=a;i<b;i++){
   const score=dot(center,vec[i])-.08*greeting.test(lines[i].t)-.025*dependent.test(lines[i].t)-.05*(lines[i].t.length<10)
   if(score>best){best=score;rep=i}
  }
  let first=rep,last=rep
  while(first>a&&!endMark.test(lines[first-1].t)&&lines[first].s-lines[first-1].e<.7)first--
  while(last+1<b&&!endMark.test(lines[last].t)&&lines[last+1].s-lines[last].e<.7)last++
  const text=lines.slice(first,last+1).map(l=>l.t).join(' ')
  const chapter={topic:text.length>74?text.slice(0,72).replace(/\s+\S*$/,'')+'…':text,
   topicStart:a?(lines[a].s+lines[a-1].e)/2:0,topicEnd:b<lines.length?(lines[b].s+lines[b-1].e)/2:duration}
  for(let i=a;i<b;i++)map.push(chapter)
 }
 return map
}
function excerpt(c){
 const limit=Math.min(c.end,c.start+3)
 const words=c.lines.filter(l=>l.s<limit).flatMap(Words.split).filter(w=>w.s<limit)
 const end=words.findIndex(w=>endMark.test(w.word))
 const first=end>=0?words.slice(0,end+1):words
 return {s:first[0]?.s??c.start,e:Math.min(limit,first.at(-1)?.e??limit),text:first.map(w=>w.word).join(' ')}
}
function suggest(c,opening){
 if(hook.test(opening.text))return []
 const lines=c.lines
 const i=lines.findIndex((l,k)=>k>0&&k<lines.length-1&&l.s>=c.start+3&&
  /[?？]$/.test(l.t)&&!dependent.test(l.t)&&!greeting.test(l.t)&&
  endMark.test(lines[k-1].t)&&l.s>=lines[k-1].e&&l.e<=lines[k+1].s&&l.e-l.s<=8)
 if(i<1)return []
 const before=(lines[i-1].e+lines[i].s)/2,after=(lines[i].e+lines[i+1].s)/2
 const text=xs=>xs.map(x=>x.t).join(' ')
 return [{s:before,e:after,text:lines[i].t},{s:c.start,e:before,text:text(lines.slice(0,i))},{s:after,e:c.end,text:text(lines.slice(i+1))}]
}
const rubric=['Câu mở đầu','Khả năng giữ chân người xem','Cảm xúc và cao trào','Giá trị nội dung','Tính hoàn chỉnh của câu chuyện','Hình ảnh và âm thanh','Khả năng tạo tương tác']
function points(...factors){
 return Object.fromEntries([25,20,15,15,10,10,5].map((n,i)=>[rubric[i],Math.round(n*cap(factors[i]))]))
}
function evaluate(c,ctx){
 const {lines,chapter,visual,sound,frames,volume,motion,fit,story,semantics,events}=ctx
 const text=c.lines.map(l=>l.t).join(' '),why=[]
 const signals=affectSignals(text,events,c.start,c.end)
 const intensity=signals.length
 if(visual>.58)signals.push('Hình thay đổi nhanh')
 if(sound>.67)signals.push('Âm thanh nổi bật')
 const strength=([v,a])=>.62*cap(v/motion)+.38*cap(a/volume)
 const attack=Math.max(0,...frames.slice(0,6).map(strength))
 const av=.58*visual+.42*sound
 if(!text){
  const index=frames.reduce((best,f,i)=>strength(f)>strength(frames[best])?i:best,0)
  const t=Math.max(c.start,Math.floor(c.start*2)/2+index/2)
  const peak=frames.length?strength(frames[index]):0
  const mark=(s,e,text)=>({s,e,text})
  return {topic:'Hình ảnh và âm thanh',topicStart:c.start,topicEnd:c.end,standalone:false,signals,reorder:[],
   why:['Không có lời rõ',...signals,frames.filter(f=>f[0]>24).length+' lần hình thay đổi mạnh'],
   story:{opening:mark(c.start,Math.min(c.start+3,c.end),'Khung hình mở đầu'),peak:peak>.2?mark(t,Math.min(t+.5,c.end),'Điểm nhấn hình hoặc tiếng'):null,
    ending:mark(Math.max(c.start,c.end-1),c.end,'Khung hình kết thúc'),lead:attack,payoff:peak},
   points:points(attack,.55*visual+.45*sound,.7*peak+.15*signals.length,0,.4*fit,av,0)}
 }
 const {relevance,onTopic,theme}=semantics
 const first=c.lines[0],last=c.lines.at(-1),previous=lines[first.pos-1],next=lines[last.pos+1]
 const startOk=!dependent.test(first.t)&&(!previous||endMark.test(previous.t)||first.s-previous.e>.65)
 const complete=endMark.test(last.t)||!!next&&next.s-last.e>.8&&!/[,;:]$/.test(last.t)
 const standalone=startOk&&complete&&!greeting.test(first.t)&&!greeting.test(last.t)
 const opening=excerpt(c)
 const question=hook.test(opening.text),concrete=/\d|phần trăm|triệu|tỷ đồng|percent/i.test(text)
 const value=result.test(text),intro=greeting.test(first.t)
 const lead=cap(.18+.46*question+.12*/\d/.test(opening.text)+.12*attack+.12*startOk-.45*intro)
 story.opening=opening;story.lead=lead
 let tail=c.lines.length-1
 while(tail>0&&!endMark.test(c.lines[tail-1].t)&&c.lines[tail].s-c.lines[tail-1].e<.7)tail--
 story.ending={s:c.lines[tail].s,e:Math.min(c.end,last.e),text:c.lines.slice(tail).map(l=>l.t).join(' ')}
 const appeal=onTopic===null?relevance:.36*relevance+.64*onTopic
 const quality=points(lead,.28*fit+.26*appeal+.22*av+.24*standalone-.2*intro,
  .62*story.payoff+.32*intensity+.12*sound,.52*appeal+.26*value+.22*concrete,
  .3*startOk+.4*complete+.3*standalone,.58*visual+.42*sound,.5*question+.25*concrete+.25*(intensity>0))
 if(question)why.push('Mở đầu thu hút trong 3 giây')
 if(value)why.push('Có kết quả hoặc bài học')
 if(onTopic>.58)why.push('Gần chủ đề yêu cầu')
 if(theme)why.push(theme)
 if(story.peak)why.push('Điểm nhấn ở giây '+Math.round(story.peak.s-c.start))
 why.push(standalone?'Đoạn có thể đứng độc lập':'Cần kiểm tra ngữ cảnh')
 return {...chapter,standalone,signals,story,points:quality,why:[...new Set([...why,...signals])],reorder:suggest(c,opening)}
}
module.exports={chapters,centroid,evaluate,greeting,endMark,affectSignals}

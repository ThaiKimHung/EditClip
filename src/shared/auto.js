'use strict'
;(()=>{
const words=typeof module!=='undefined'?require('./words.js'):window.Words
const Ramp=typeof module!=='undefined'?require('./ramp.js'):window.Ramp
const clamp=(x,min,max)=>Math.min(max,Math.max(min,+x||0))
const norm=t=>String(t||'').toLowerCase().normalize('NFC').replace(/[^\p{L}\d]+/gu,' ').trim()
// How many cuts of its own a clip can hold.
const MAX=500
// The parts the user removed (c.removed), in source seconds: sorted, merged and limited. Project data is not trusted.
function ranges(list,max=MAX){
 const out=[]
 if(!Array.isArray(list))return out
 const valid=list.filter(r=>Array.isArray(r)&&Number.isFinite(r[0])&&Number.isFinite(r[1])&&r[1]>Math.max(0,r[0]))
 for(const [a,b] of valid.map(r=>[Math.max(0,r[0]),r[1]]).sort((x,y)=>x[0]-y[0])){
  const last=out.at(-1)
  if(last&&a<=last[1]+.001)last[1]=Math.max(last[1],b)
  else out.push([a,b])
 }
 return out.slice(0,max)
}
// Whether a word lasting from s to e is inside sorted ranges. Its start decides: a word's time runs on into the
// pause after it, which may be cut without the word.
function gone(list,s,e){
 const t=s+Math.min(.12,(e-s)/2)
 let lo=0,hi=list.length
 while(lo<hi){const m=(lo+hi)>>1;if(list[m][0]<=t)lo=m+1;else hi=m}
 return lo>0&&t<list[lo-1][1]
}
// A part of a clip keeps only the cuts inside it.
function within(c){
 if(!c.removed)return c
 const {removed,...rest}=c
 const own=ranges(removed).map(([a,b])=>[Math.max(a,c.start),Math.min(b,c.end)]).filter(([a,b])=>b-a>.001)
 return own.length?{...rest,removed:own}:rest
}
function plan(c,opt,index=0){
 const start=Number(c.start),duration=c.end-start,n=Math.max(1,Math.round(duration*30))
 // Gaps are source frames. Every time returned below is output time, after the clip speed. A speed curve
 // replaces the constant speed.
 const ramp=Ramp.clean(c.ramp),speed=clamp(Number(c.speed)||1,.25,4)
 const lines=c.lines?.length?c.lines:c.transcript||[],proposals=[]
 function add(s,e,label){
 const a=clamp(Math.ceil((s-start)*30),0,n),b=clamp(Math.floor((e-start)*30),0,n)
 if(b-a<2||b-a>=n-3)return
 const id=a+'-'+b+'-'+label
 proposals.push({a,b,label,id,skip:!!c.keep?.includes(id)})
 }
 if(opt.silence)for(let [s,e] of c.quiet||[]){
 const min=clamp(opt.pauseSec||.7,.25,4)
 if(e-s>=min)add(s+.10,e-.12,'Im lặng')
 }
 const fillers=new Set(String(opt.fillerList??'ừm, ờ, ờm, à ừ, um, uh, uhm, erm').split(',').map(norm).filter(Boolean))
 const omit=new Set()
 if(opt.fillers)for(const l of lines){
 const tokens=words.split(l)
 if(!l.times||l.times.length!==tokens.length)continue
 for(let i=0;i<tokens.length;i++){
 for(let size=Math.min(4,tokens.length-i);size>=1;size--){
 const chunk=tokens.slice(i,i+size),t=norm(chunk.map(w=>w.word).join(' '))
 if(!fillers.has(t))continue
 const a=chunk[0].s,b=chunk.at(-1).e
 if(b-a<.11||b-a>1.8)continue
 const before=proposals.length;add(a,b,'Từ đệm · '+t)
 if(before!==proposals.length&&!proposals.at(-1).skip)for(let w of chunk)omit.add(w.s)
 i+=size-1;break
 }
 }}
 // The user's own cuts apply whatever the options say, may be as short as two frames and may reach either end.
 const cuts=[],own=[]
 for(const [s,e] of ranges(c.removed)){
 // A cut that reaches an end of the clip takes the last frame with it, however the length was rounded.
 const a=s<=start+.001?0:clamp(Math.ceil((s-start)*30-1e-6),0,n),b=e>=c.end-.001?n:clamp(Math.floor((e-start)*30+1e-6),0,n)
 if(b-a>=2){cuts.push({a,b});own.push([s,e])}
 }
 const merge=list=>{
 const out=[]
 for(const p of list.sort((x,y)=>x.a-y.a)){
 const prev=out.at(-1)
 if(prev&&p.a<=prev.b)prev.b=Math.max(p.b,prev.b)
 else out.push({a:p.a,b:p.b})
 }
 return out
 }
 const nothing=list=>n-list.reduce((s,g)=>s+g.b-g.a,0)<Math.min(n,8)
 let gaps=merge([...proposals.filter(x=>!x.skip),...cuts]),refused
 // Automatic cuts give way. The user's cuts are never dropped silently: the plan says that it cannot be used.
 if(nothing(gaps)){
 omit.clear();proposals.forEach(x=>x.skip=true);gaps=merge(cuts)
 if(cuts.length&&nothing(gaps))refused='Một đoạn đã bị cắt hết. Khôi phục bớt trong mục Lời thoại hoặc xóa đoạn đó.'
 }
 // Seconds of kept source before time t.
 const before=[0]
 for(const g of gaps)before.push(before.at(-1)+g.b-g.a)
 const kept=t=>{
 const u=clamp((t-start)*30,0,n)
 let lo=0,hi=gaps.length
 while(lo<hi){const m=(lo+hi)>>1;if(gaps[m].a<u)lo=m+1;else hi=m}
 if(!lo)return u/30
 const g=gaps[lo-1]
 return (u-(before[lo-1]+Math.min(u-g.a,g.b-g.a)))/30
 }
 const whole=kept(c.end)
 const curve=ramp&&Ramp.curve(ramp,whole)
 const length=curve?curve.length:speed===1?whole:Math.max(1,Math.round(whole*30/speed+1e-6))/30
 const map=curve?t=>Math.min(length,curve.out(kept(t))):t=>Math.min(length,kept(t)/speed)
 const clean=[]
 for(const line of lines){
 const tokens=words.split(line).filter(w=>!omit.has(w.s)&&kept(w.e)-kept(w.s)>.01&&!(own.length&&gone(own,w.s,w.e)))
 if(!tokens.length)continue
 clean.push({s:map(tokens[0].s),e:map(tokens.at(-1).e),times:tokens.map(w=>map(w.s)),t:tokens.map(w=>w.word).join(' ')})
 }
 const peak=clamp(map(c.story?.peak?.s>=start&&c.story?.peak?.s<c.end?c.story.peak.s:start+duration*.65),.1,Math.max(.1,length-.18))
 const rolls=[]
 const pool=(opt.rolls||[]).filter(m=>m.id!==c.id&&m.len>.3)
 if(opt.roll&&pool.length&&length>=2){
 const count=Math.min(8,Math.max(1,Math.floor(length/10)))
 const frames=new Map()
 for(const row of c.visualRolls||[]){
 if(!frames.has(row.id))frames.set(row.id,[])
 frames.get(row.id).push(row)
 }
 const span=length/count
 for(let i=0;i<count;i++){
 const want=span*(i+.4),near=clean.filter(x=>x.e>=i*span&&x.s<(i+1)*span)
 const tokenScore=(m,t)=>new Set(norm(m.tags||m.name?.replace(/\.[^.]+$/,'')).split(' ').filter(w=>w.length>=2&&(' '+norm(t)+' ').includes(' '+w+' '))).size
 const choices=pool.map((m,k)=>{
 let score=0,time=want,visual='',frame=0
 for(const l of near){
 const text=' '+norm(l.t)+' ',tags=tokenScore(m,l.t)
 let best=0,reason='',offset=0
 for(const row of frames.get(m.id)||[])for(const label of row.labels){
 for(const term of label.terms){
 const word=norm(term)
 if(word.length<2||!text.includes(' '+word+' '))continue
 const points=2+label.confidence+Math.min(.75,word.length*.04)
 if(points>best){best=points;reason=label.text;offset=row.offset}
 }
 }
 const s=tags+best
 if(s>score){score=s;time=l.s;visual=reason;frame=offset}
 }
 return {m,score,time,visual,frame,order:(k+pool.length-((index+i)%pool.length))%pool.length}
 }).sort((a,b)=>b.score-a.score||a.order-b.order)
 const {m,time,score,visual,frame}=choices[0]
 const d=Math.min(clamp(opt.rollSec||2,.5,6),span*.42,m.len)
 const s=clamp(time,i*span+span*.16,(i+1)*span-d-.12)
 rolls.push({id:m.id,name:m.name,s,e:s+d,matched:score>0,...(visual?{visual,offset:clamp(frame-d/2,0,m.len-d)}:{})})
 }}
 const zoom=opt.zoom&&length>1?clamp(opt.zoomPct||12,4,30)/100:0
 const zoomAt=rolls.some(r=>r.s<=peak&&r.e>=peak)?Math.min(.75,length*.12):peak
 const sounds=[]
 if(opt.sfx&&length>1){
 for(const at of [peak,...rolls.map(r=>r.s)].sort((a,b)=>a-b))if(!sounds.length||at-sounds.at(-1)>.55)sounds.push(at)
 }
 // With a curve, speed is only the average: whatever depends on the moment asks ramp. kept and whole give the
 // place of a source time on the curve.
 return {proposals,gaps,speed:curve?whole/length:speed,length,clean,rolls,zoom,zoomAt,sounds,map,...(curve&&{ramp:{...curve,kept,whole}}),...(cuts.length&&{manual:true,frames:n}),...(refused&&{refused})}
}
function clip(c,opt,name){
 return {...c,source:name,caption:c.title,transcript:c.lines,volume:1,fx:'',title:opt.headline?c.title:'',headlineSeconds:3,karaoke:opt.karaoke,lines:opt.subs?c.lines:[],auto:{...opt,rolls:opt.rolls||[]}}
}
const api={plan,clip,ranges,gone,within,MAX}
if(typeof module!=='undefined')module.exports=api;else window.Auto=api
})()

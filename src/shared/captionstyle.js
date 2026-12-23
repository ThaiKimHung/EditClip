'use strict'
// Look and timing of the captions and headline burnt into the main track. The renderer and every preview use
// these functions, so all of them show the same words at the same place and time.
;(()=>{
const node=typeof module!=='undefined'
const TextStyle=node?require('./textstyle.js'):window.TextStyle
const Words=node?require('./words.js'):window.Words
const Track=node?require('./track.js'):window.Track
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
const num=(v,min,max,base)=>v!==null&&v!==''&&Number.isFinite(+v)?clamp(+v,min,max):base
const hex=(v,base)=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v.toLowerCase():base
const bool=(v,base)=>typeof v==='boolean'?v:base
const key=(map,v,base)=>typeof v==='string'&&Object.hasOwn(map,v)?v:base
const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v)

const positions={top:'Trên',middle:'Giữa',bottom:'Dưới'}
const effects={'':'Không',highlight:'Tô màu từ đang nói',word:'Từng từ một',pop:'Nảy vào'}
// size is the font size as a share of the shorter side of the frame, offset a share of its height (down is positive).
const base={font:'arial',bold:true,size:.068,color:'#ffffff',hot:'#ffe135',stroke:{w:.7,color:'#000000'},box:{color:'#000000',opacity:0,pad:.3,radius:.2},shade:.5,position:'bottom',offset:-.08,words:0,upper:false,effect:''}
const outline=(w,color='#000000')=>({w,color}),plate=(color,opacity,radius=.2)=>({color,opacity,pad:.3,radius})
const preset_=(id,name,look)=>({id,name,look})
// Only fonts with every Vietnamese letter are used here.
const presets=[
 preset_('outline','Viền đậm',{size:.072,stroke:outline(.8)}),
 preset_('punch','Nhấn từng từ',{size:.08,upper:true,words:3,effect:'highlight',stroke:outline(.9),offset:-.12}),
 preset_('karaoke','Karaoke xanh',{font:'tahoma',size:.064,words:5,effect:'highlight',hot:'#25f4ee'}),
 preset_('pop','Nảy chữ',{font:'verdana',size:.07,color:'#fff36b',words:3,effect:'pop',stroke:outline(.9,'#2a0a3a'),offset:-.12}),
 preset_('oneword','Một từ lớn',{size:.11,upper:true,effect:'word',stroke:outline(1),position:'middle',offset:.14}),
 preset_('blackbox','Hộp đen',{size:.056,bold:false,stroke:outline(0),box:plate('#000000',.68),shade:0}),
 preset_('whitebox','Hộp trắng',{size:.062,color:'#111111',hot:'#d90429',words:4,effect:'highlight',stroke:outline(0),box:plate('#ffffff',1),shade:0}),
 preset_('news','Nhãn đỏ',{font:'tahoma',size:.062,upper:true,words:4,stroke:outline(0),box:plate('#d90429',1,0),shade:0})
]
const ids=presets.map(p=>p.id)
// A complete, safe style; project values are untrusted.
function style(raw){
 const found=presets.find(p=>p.id===raw?.preset),from={...base,...found?.look}
 return {
  preset:found?.id||'',font:key(TextStyle.families,raw?.font,from.font),bold:bool(raw?.bold,from.bold),size:num(raw?.size,.03,.14,from.size),
  color:hex(raw?.color,from.color),hot:hex(raw?.hot,from.hot),
  stroke:{w:num(raw?.stroke?.w,0,1,from.stroke.w),color:hex(raw?.stroke?.color,from.stroke.color)},
  box:{color:hex(raw?.box?.color,from.box.color),opacity:num(raw?.box?.opacity,0,1,from.box.opacity),pad:num(raw?.box?.pad,0,1,from.box.pad),radius:num(raw?.box?.radius,0,1,from.box.radius)},
  shade:num(raw?.shade,0,1,from.shade),position:key(positions,raw?.position,from.position),offset:num(raw?.offset,-.3,.3,from.offset),
  words:Math.round(num(raw?.words,0,8,from.words)),upper:bool(raw?.upper,from.upper),effect:key(effects,raw?.effect,from.effect)
 }
}
const preset=id=>ids.includes(id)?style({preset:id}):null
// The style the captions are drawn with, or null for the original look. captionStyle is the choice made in AI Clips.
const from=opt=>plain(opt?.captions)?style(opt.captions):preset(opt?.captionStyle)
// What AI Clips passes on to the editor together with the clips. Captions already styled there stay as they are:
// the style belongs to the whole timeline, and the clips on it were made with it.
function handover(opt,project){
 if(project?.clips?.length&&plain(project.opt?.captions))return {}
 const look=opt.subs!==false&&preset(opt.captionStyle)
 return look?{captions:look}:{}
}
// Headline style, or null for the original look. seconds 0 keeps the time set on each clip.
function titles(raw){
 if(!plain(raw))return null
 return {font:key(TextStyle.families,raw.font,'arial'),color:hex(raw.color,'#ffffff'),background:hex(raw.background,''),
  size:num(raw.size,.03,.14,.068),position:key(positions,raw.position,'top'),seconds:num(raw.seconds,0,600,0)}
}

// The chosen font unless it lacks letters that the words need; one answer for a whole clip, so it never flips.
function font(chosen,texts){
 return TextStyle.partial.includes(chosen)&&texts.some(t=>TextStyle.vietnamese.test(String(t).normalize('NFC')))?'arial':chosen
}
const usable=lines=>(lines||[]).filter(x=>x.e>x.s&&typeof x.t==='string'&&x.t.trim()).sort((a,b)=>a.s-b.s)
// The words of one line, without emoji, which the renderer cannot draw.
const spoken=line=>Words.split(line).map(w=>({...w,word:TextStyle.content({text:w.word},{})[0]})).filter(w=>w.word)
// One line cut into what is shown together. s and e of every word come from the same split as karaoke uses.
function cues(line,look){
 const words=spoken(line),size=look.effect==='word'?1:look.words||words.length
 const count=words.length?Math.ceil(words.length/size):0
 return Array.from({length:count},(_,i)=>{
  const a=Math.floor(i*words.length/count),b=Math.floor((i+1)*words.length/count)
  return {s:i?words[a].s:line.s,e:b<words.length?words[b].s:line.e,words:words.slice(a,b)}
 })
}
const popping=[[0,.6],[.04,.85],[.08,1.12],[.12,1.06],[.16,1]]
// The pictures of one cue in time order. hot is the index of the coloured word, scale the size of the pop.
function states(cue,look){
 const words=cue.words.map(w=>w.word),state=(s,e,hot=-1,scale=1)=>({s,e,hot,scale,words})
 let list
 if(look.effect==='highlight')list=cue.words.map((w,i)=>state(i?w.s:cue.s,cue.words[i+1]?.s??cue.e,i))
 else if(look.effect==='pop')list=popping.map(([t,k],i)=>state(cue.s+t,Math.min(cue.e,cue.s+(popping[i+1]?.[0]??Infinity)),-1,k))
 else list=[state(cue.s,cue.e)]
 return list.filter(x=>x.e>x.s)
}
const lineStates=(line,look,limit)=>cues(line,look).flatMap(c=>states(c,look)).map(x=>({...x,e:Math.min(x.e,limit)})).filter(x=>x.e-x.s>.001)
// Every picture of a clip. A line ends where the next one starts, so two never cover each other.
function sequence(lines,look){
 const rows=usable(lines)
 return rows.flatMap((line,i)=>lineStates(line,look,rows[i+1]?.s??Infinity))
}
// What is on screen at time t, or null.
function at(lines,look,t){
 const rows=usable(lines),i=rows.findLastIndex(x=>x.s<=t)
 return i<0?null:lineStates(rows[i],look,rows[i+1]?.s??Infinity).find(x=>x.s<=t&&t<x.e)||null
}

// Where the words go in a w x h frame: x, y are the centre of the block, em the font size in pixels.
function scene(words,hot,look,w,h){
 const em=look.size*Math.min(w,h),shown=look.upper?words.map(x=>x.toLocaleUpperCase('vi')):words
 const laid=TextStyle.layout({kind:'subtitle',text:shown.join(' '),font:look.font,bold:look.bold,color:look.color,hot:look.hot,
  stroke:look.stroke,box:look.box,shade:look.shade,leading:1.2,wrap:.9,scale:em/h},w/h)
 const half=(laid.height/2+(look.box.opacity?look.box.pad*.4:0))*em,margin=.08*h
 const anchor=look.position==='top'?margin+half:look.position==='middle'?h/2:h-margin-half
 const y=half*2<h?clamp(anchor+look.offset*h,half,h-half):h/2
 // A word too wide for a line is cut in two, so the coloured word is found by counting letters.
 const first=hot<0?0:shown.slice(0,hot).join('').length,last=hot<0?0:first+shown[hot].length
 let seen=0
 const items=laid.lines.map(line=>({x:line.x,y:line.y,runs:line.text.split(/( +)/).filter(Boolean).map(text=>{
  const space=!text.trim(),on=!space&&seen>=first&&seen<last
  if(!space)seen+=text.length
  return {text,hot:on,hidden:false}
 })}))
 return {look:laid,items,em,x:w/2,y}
}
function titleScene(text,title,w,h){
 const words=TextStyle.content({text:String(text).replace(/\s+/g,' ')},{})[0].split(' ').filter(Boolean)
 return words.length?scene(words,-1,{font:font(title.font,[text]),bold:true,size:title.size,color:title.color,hot:title.color,
  stroke:outline(title.background?0:.5),box:title.background?plate(title.background,1):plate('#000000',0),shade:title.background?0:.5,
  position:title.position,offset:0,upper:false},w,h):null
}
// skipped is what a shortened clip lost at its start.
const headlineEnd=(c,title)=>(title?.seconds||c.headlineSeconds||Infinity)-(c.skipped||0)

// ---- Export ----
const stamp=x=>{const n=Math.round(x*100);return Math.floor(n/360000)+':'+String(Math.floor(n/6000)%60).padStart(2,'0')+':'+String(Math.floor(n/100)%60).padStart(2,'0')+'.'+String(n%100).padStart(2,'0')}
// ASS styles and events for the parts of one clip that have their own look; faces lists the font files they need.
function ass(c,w,h,look,title){
 const styles=new Map(),faces=new Map(),events=[],length=c.end-c.start
 function add(name,a,b,drawn,scale=1){
  if(!(b>a)||!drawn)return
  const {look:laid,items,em,x,y}=drawn
  faces.set(laid.font+laid.bold,{font:laid.font,bold:laid.bold})
  styles.set(name,'Style: '+name+','+laid.family+',40,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,'+(laid.bold?-1:0)+',0,0,0,100,100,0,0,1,0,0,4,0,0,0,1\n')
  // A canvas of twice the centre makes TextStyle draw around that point. \q2: the lines are already broken.
  for(const [layer,body] of TextStyle.events(laid,items,em*scale,2*x,2*y))events.push('Dialogue: '+layer+','+stamp(a)+','+stamp(b)+','+name+',,0,0,0,,{\\q2}'+body+'\n')
 }
 if(title&&c.title)add('Head',0,Math.min(length,headlineEnd(c,title)),titleScene(c.title,title,w,h))
 if(look){
  const drawn={...look,font:font(look.font,(c.lines||[]).map(x=>x.t))}
  for(const x of sequence(c.lines,look))add('Cap',Math.max(0,x.s-c.start),Math.min(c.end,x.e)-c.start,scene(x.words,x.hot,drawn,w,h),x.scale)
 }
 return {styles:[...styles.values()].join(''),events:events.join(''),faces:[...faces.values()]}
}

const api={presets,ids,positions,effects,style,preset,from,handover,titles,font,cues,states,sequence,at,scene,titleScene,headlineEnd,ass}
if(node){module.exports=api;return}

// ---- Preview ----
const element=()=>{
 const root=document.createElementNS('http://www.w3.org/2000/svg','svg')
 root.setAttribute('aria-hidden','true')
 return root
}
// Draws a scene over a node that covers the frame. Percentages keep it right at any preview size.
function paint(host,drawn,w,h,scale=1){
 host.classList.add('cap-live')
 delete host.dataset.key
 if(!drawn){host.replaceChildren();return}
 const {look:laid,items,x,y}=drawn,em=drawn.em*scale
 const state=JSON.stringify([items,laid.style,laid.family,laid.bold,y,em,w,h])
 let root=host.firstElementChild
 if(root?.captionState===state)return
 if(root?.tagName!=='svg'){root=element();host.replaceChildren(root)}
 root.captionState=state
 TextStyle.picture(root,laid,items)
 const U=100,width=Math.max(.01,laid.width),height=Math.max(.01,laid.height),pct=v=>v*100+'%'
 root.setAttribute('viewBox',[-width/2*U,-height/2*U,width*U,height*U].join(' '))
 Object.assign(root.style,{left:pct((x-width*em/2)/w),top:pct((y-height*em/2)/h),width:pct(width*em/w),height:pct(height*em/h)})
}
function unpaint(host){
 if(!host.classList.contains('cap-live'))return
 host.classList.remove('cap-live');host.replaceChildren()
}
// The captions and headline of clip c at time t. Without their own style both look as they always did.
function preview(captions,headline,c,lines,t,opt){
 const look=from(opt),title=titles(opt.titles),[w,h]=Track.size(opt.ratio,720)
 if(headline){
  if(title)paint(headline,c.title&&t<headlineEnd(c,title)?titleScene(c.title,title,w,h):null,w,h)
  else{unpaint(headline);headline.textContent=t<(c.headlineSeconds||Infinity)?c.title||'':''}
 }
 if(!look){unpaint(captions);return Words.preview(captions,lines,t,c.karaoke)}
 const x=at(lines,look,t)
 paint(captions,x&&scene(x.words,x.hot,{...look,font:font(look.font,lines.map(l=>l.t))},w,h),w,h,x?.scale)
}
// A few words in a style, for the buttons of the ready-made looks. Without a style, the original look.
function sample(host,look){
 const drawn=scene(look?.effect==='word'?['Việt']:['Tiếng','Việt'],look?.effect==='highlight'?1:-1,
  {...(look||style({stroke:{w:.15},shade:.8})),size:.08,position:'middle',offset:0},1280,720)
 const root=element(),U=100,width=drawn.look.width+.9,height=drawn.look.height+.5
 TextStyle.picture(root,drawn.look,drawn.items)
 root.setAttribute('viewBox',[-width/2*U,-height/2*U,width*U,height*U].join(' '))
 host.replaceChildren(root)
}
window.CaptionStyle={...api,preview,sample}
})()

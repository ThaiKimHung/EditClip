'use strict'
// Project templates: what a project looks like, without what was filmed or said. The server turns a project into
// a template and a template plus videos into a new project; the page only needs order() to show what goes where.
;(()=>{
const node=typeof module!=='undefined'
// The other modules are only needed on the server, so they are looked up when used.
const uses=()=>({Auto:require('./auto.js'),Track:require('./track.js'),CaptionStyle:require('./captionstyle.js'),Edits:require('./edits.js'),Words:require('./words.js'),Ramp:require('./ramp.js'),Tone:require('./tone.js'),Follow:require('./follow.js'),Compound:require('./compound.js')})
const MEDIA=/^[a-f0-9-]{36}\.(mp4|mov|webm|mkv|mp3|wav|m4a|ogg|png|jpg|jpeg|webp|cube)$/i
const SLOTS=200,LAYERS=500,ASSETS=300,VIDEOS=200,LONGEST=36000
const PLACEHOLDER='Nhập chữ'
const kinds=['video','image','audio','text','subtitle','adjust']
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v)
const num=(v,min,max,base)=>v!==null&&v!==''&&Number.isFinite(+v)?Math.min(max,Math.max(min,+v)):base
const str=(v,max)=>typeof v==='string'?v.slice(0,max):''
const list=(v,max)=>Array.isArray(v)?v.slice(0,max).filter(object):[]
const media=v=>typeof v==='string'&&MEDIA.test(v)
const invalid=()=>Error('Mẫu không hợp lệ')

// A bounded copy of plain JSON, without keys that reach a prototype.
function plain(v,budget,depth=0){
 if(--budget.left<0)throw Error('Các lớp có quá nhiều chi tiết để làm mẫu. Hãy bỏ bớt nét cọ của mặt nạ hoặc keyframe.')
 if(depth>8)throw invalid()
 if(typeof v==='string')return v.slice(0,5000)
 if(typeof v==='number')return Number.isFinite(v)?v:0
 if(typeof v==='boolean'||v===null)return v
 if(Array.isArray(v))return v.slice(0,20000).map(x=>plain(x,budget,depth+1))
 if(!object(v))return null
 return Object.fromEntries(Object.entries(v).filter(([k])=>!['__proto__','constructor','prototype'].includes(k)).map(([k,x])=>[k,plain(x,budget,depth+1)]))
}
// Which video goes into which slot. More videos than slots repeat the slots. With fewer, 'repeat' fills every
// slot by using the videos again and 'drop' leaves the remaining slots out.
function order(slots,videos,mode){
 if(!slots||!videos)return []
 const count=videos>=slots?videos:mode==='repeat'?slots:videos
 return Array.from({length:count},(_,i)=>({slot:i%slots,video:i%videos}))
}

// One main clip without its footage. Only values that differ from the default are kept.
function slot(raw,{Track,Words,Ramp,Tone}){
 const out={length:num(raw.length,.04,LONGEST,1),volume:num(raw.volume,0,2,1),title:str(raw.title,150),fx:Track.look(raw.fx)}
 if(Track.speed(raw)!==1)out.speed=Track.speed(raw)
 const ramp=Ramp.clean(raw.ramp)
 if(ramp)out.ramp=ramp
 if(raw.smooth===true)out.smooth=true
 const adj=object(raw.adj)&&Track.adj(raw)
 if(adj)out.adj=adj
 const tone=Tone.clean(raw.tone)
 if(tone)out.tone=tone
 if(Tone.strength(raw.skin))out.skin=Tone.strength(raw.skin)
 if(Track.rotate(raw))out.rotate=Track.rotate(raw)
 if(raw.flip)out.flip=true
 if(Track.zoom(raw)!==1)out.zoom=Track.zoom(raw)
 for(const [key,value] of [['cx',Track.cx(raw)],['cy',Track.cy(raw)]])if(value!==.5)out[key]=value
 const trans=Track.trans(raw)
 if(trans)out.trans=trans
 if(raw.splitScreen===true)out.splitScreen=true
 if(num(raw.headlineSeconds,0,600,0))out.headlineSeconds=num(raw.headlineSeconds,0,600,0)
 if(Object.hasOwn(Words.palette,raw.karaoke||''))out.karaoke=raw.karaoke
 const e=raw.effects
 if(object(e)&&(e.zoom||e.sfx))out.effects={zoom:!!e.zoom,zoomPct:num(e.zoomPct,4,30,12),sfx:!!e.sfx,sfxLevel:num(e.sfxLevel,0,35,12),tone:e.tone==='pop'?'pop':'chime'}
 return out
}
function layer(raw,known,budget,depth=0){
 if(!kinds.includes(raw.kind))return null
 // The layers inside a compound clip are checked like all others.
 const {inside,...rest}=raw,l=plain(rest,budget),text=l.kind==='text'||l.kind==='subtitle',adjust=l.kind==='adjust'
 if(!text&&!adjust&&!(media(l.id)&&known.has(l.id)))return null
 delete l.uid
 if(text||adjust)delete l.id
 if(text)l.text=str(l.text,5000)
 if(l.lut&&!(media(l.lut)&&known.has(l.lut)))delete l.lut
 l.at=num(l.at,0,LONGEST,0)
 l.duration=num(l.duration,.01,LONGEST,1)
 l.offset=num(l.offset,0,LONGEST,0)
 l.speed=num(l.speed,.25,4,1)
 if(l.ramp!==undefined){const ramp=['video','audio'].includes(l.kind)&&uses().Ramp.clean(l.ramp);if(ramp)l.ramp=ramp;else delete l.ramp}
 for(const key of ['keys','volKeys'])if(l[key]!==undefined)l[key]=list(l[key],2000).filter(k=>Number.isFinite(k.t))
 if(l.beats!==undefined)l.beats=Array.isArray(l.beats)?l.beats.filter(Number.isFinite):[]
 if(l.kind==='video'&&object(inside)&&depth<uses().Compound.MAX)l.inside={layers:list(inside.layers,LAYERS).map(x=>layer(x,known,budget,depth+1)).filter(Boolean),duration:num(inside.duration,.01,LONGEST,1)}
 return l
}
function asset(m){
 if(!media(m.id))return null
 const out={id:m.id,name:str(m.name,200)||'Tư liệu'}
 for(const key of ['video','image','alpha','lut','a'])if(typeof m[key]==='boolean')out[key]=m[key]
 for(const key of ['len','w','h'])if(Number.isFinite(m[key]))out[key]=num(m[key],0,1e6,0)
 if(typeof m.sticker==='string'&&/^[\w-]{1,40}#[0-9a-f]{6}$/i.test(m.sticker))out.sticker=m.sticker
 if(typeof m.codec==='string')out.codec=m.codec.slice(0,20)
 return out
}
function settings(raw,known,{Track,CaptionStyle}){
 const o=object(raw)?raw:{}
 const out={ratio:Object.hasOwn(Track.ratios,o.ratio)?o.ratio:'16:9',fill:Track.fill(o.fill),level:num(o.level,0,1,.18),music:media(o.music)&&known.has(o.music)?o.music:'',lang:['vi','en','zh','ja','ko','auto'].includes(o.lang)?o.lang:'vi'}
 if(o.bg!==undefined)out.bg=Track.bg(o.bg)
 for(const key of ['face','speaker'])if(typeof o[key]==='boolean')out[key]=o[key]
 if(object(o.captions))out.captions=CaptionStyle.style(o.captions)
 if(object(o.titles))out.titles=CaptionStyle.titles(o.titles)
 if(CaptionStyle.ids.includes(o.captionStyle))out.captionStyle=o.captionStyle
 if(o.musicFade!==undefined)out.musicFade=num(o.musicFade,0,10,0)
 if(o.duck!==undefined)out.duck=num(o.duck,0,1,0)
 if([-14,-16,-23].includes(+o.loudness))out.loudness=+o.loudness
 return out
}
// A layer that follows an object rests where it is in the middle of its path.
function parked(l){
 if(!l.follow||!Array.isArray(l.keys)||!l.keys.length)return l
 const rest={...l}
 uses().Follow.stop(rest)
 return rest
}
// A safe copy of a template; a stored file is not trusted.
function clean(raw){
 const use=uses(),budget={left:200000}
 if(!object(raw)||raw.v!==1)throw invalid()
 const slots=list(raw.slots,SLOTS).map(x=>slot(x,use))
 if(!slots.length)throw invalid()
 const assets=list(raw.assets,ASSETS).map(asset).filter(Boolean),known=new Set(assets.map(m=>m.id))
 const out={v:1,slots,layers:list(raw.layers,LAYERS).map(l=>layer(l,known,budget)).filter(Boolean),assets,opt:settings(raw.opt,known,use),markers:use.Edits.cleanMarkers(list(raw.markers,500))}
 if(object(raw.output))out.output=use.Track.output(raw.output)
 return out
}
// text keeps the titles of the clips and the words of the text layers; spoken keeps subtitle layers
// and recorded voice-overs, which are the audio layers that lower the music. The captions
// of the clips, their transcripts and cuts always stay behind: they belong to the footage. So does the path of a
// layer that follows something in it.
function fromProject(data,{text=true,spoken=false}={}){
 const {Auto,Compound}=uses()
 if(!data.clips?.length)throw Error('Thêm video vào timeline trước khi lưu làm mẫu.')
 if(data.clips.length>SLOTS)throw Error('Mẫu chứa tối đa '+SLOTS+' đoạn.')
 const slots=data.clips.map((c,i)=>({...c,length:Auto.plan(c,c.auto||data.opt,i).length,title:text?c.title:'',effects:c.auto}))
 const said=l=>!spoken&&(l.kind==='subtitle'||l.kind==='audio'&&l.lowersMusic===true)
 // A compound shows all of this in its picture, so one that has any of it is taken apart first.
 const layers=Compound.unpack(data.layers||[],l=>said(l)||!text&&l.kind==='text'||!!l.follow).filter(l=>!said(l)).map(l=>l.kind==='text'&&!text?{...l,text:PLACEHOLDER}:l).map(parked)
 const used=Compound.used(layers).add(data.opt?.music)
 return clean({v:1,slots,layers,assets:(data.assets||[]).filter(m=>used.has(m.id)),opt:data.opt,output:data.output,
  markers:(data.markers||[]).map(m=>text?m:{...m,label:''})})
}
// Seconds of footage a slot needs: its length on the timeline, before the speed or the speed curve.
function source(slot){
 const {Ramp}=uses()
 return slot.ramp?slot.length*1000/Ramp.length(slot.ramp,1000):slot.length*(slot.speed||1)
}
// videos: [{id,name,len,...}] as probed from the files. Every slot starts at the beginning of its video. A video
// that is too short shortens its slot. Layers keep their times and end with the new video.
function build(template,videos,{mode='drop',name,newId}){
 const use=uses(),t=clean(template)
 if(!videos.length)throw Error('Chọn ít nhất một video.')
 if(videos.length>VIDEOS)throw Error('Chọn tối đa '+VIDEOS+' video.')
 let shortened=0,total=0
 const clips=order(t.slots.length,videos.length,mode).map((pair,i)=>{
  const {length,effects,title,volume,fx,...look}=t.slots[pair.slot],video=videos[pair.video]
  const wanted=+source(t.slots[pair.slot]).toFixed(4)
  if(wanted-video.len>.05)shortened++
  const c={id:video.id,start:0,end:Math.min(wanted,video.len),title,volume,fx,lines:[],...structuredClone(look)}
  if(effects)c.auto={...effects,silence:false,fillers:false,roll:false,rolls:[]}
  total+=use.Auto.plan(c,c.auto||t.opt,i).length
  return c
 })
 let cut=0
 const layers=t.layers.flatMap(l=>{
  if(l.at+l.duration>total+.01)cut++
  const made=use.Edits.fit({...l,uid:newId()},total)
  return made?[made]:[]
 })
 const assets=new Map(t.assets.map(m=>[m.id,{...m,enabled:false}]))
 for(const video of videos)assets.set(video.id,video)
 const data={name,assets:[...assets.values()],clips,layers,markers:t.markers.filter(m=>m.t<=total),opt:t.opt,studio:{items:[],opt:{}}}
 if(t.output)data.output=t.output
 return {data,shortened,cut}
}
const api={order,clean,source,fromProject,build,MEDIA,VIDEOS,PLACEHOLDER}
if(node)module.exports=api;else window.Template=api
})()

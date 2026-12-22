'use strict'
const fs=require('node:fs'),p=require('node:path'),{randomUUID}=require('node:crypto')
const {write,aside}=require('./store.cjs')
const CaptionStyle=require('../shared/captionstyle.js')
// Conservative editable defaults in seconds, not the platforms' official maximums. A channel's maxSeconds replaces them.
const LIMITS={tiktok:180,reels:90,shorts:60}
const NAMES={tiktok:'TikTok',reels:'Reels',shorts:'Shorts'}
const TYPES=['podcast','tutorial','lowtalk','general']
const TYPE_NAMES={podcast:'trò chuyện nhiều người',tutorial:'hướng dẫn',lowtalk:'ít lời',general:'chung'}

const oneOf=(...list)=>v=>{
 if(!list.includes(v))throw Error('Giá trị không hợp lệ')
 return v
}
const numberIn=(min,max,whole)=>v=>{
 const n=typeof v==='number'||typeof v==='string'&&v.trim()?Number(v):NaN
 if(!(n>=min&&n<=max)||whole&&!Number.isInteger(n))throw Error('Cần số từ '+min+' đến '+max)
 return n
}
const textUpTo=max=>v=>{
 if(typeof v!=='string'||v.length>max)throw Error('Cần chữ tối đa '+max+' ký tự')
 return v
}
const bool=oneOf(true,false),check=oneOf(true,false,'','1')
// Only options that rank.cjs, engine.cjs, highlights.cjs, auto.js, effects.cjs or queue.cjs read. ratio is fixed by variant().
const RULES={
 lang:oneOf('auto','vi','en','zh','ja','ko'),seconds:numberIn(5,180),focus:textUpTo(200),count:numberIn(1,30,true),min:numberIn(0,100),
 hd:check,resolution:v=>oneOf(720,1080,2160)(Number(v)),fps:v=>oneOf(30,60)(Number(v)),fill:oneOf(true,false,'','1','blur'),fade:bool,face:bool,speaker:bool,
 headline:bool,subs:bool,karaoke:oneOf('gold','mint','pink',''),captionStyle:oneOf('',...CaptionStyle.ids),silence:bool,pauseSec:numberIn(.25,4),fillers:bool,fillerList:textUpTo(300),
 zoom:bool,zoomPct:numberIn(4,30),roll:bool,rollSec:numberIn(.5,6),sfx:bool,sfxLevel:numberIn(0,35),tone:oneOf('chime','pop')
}

function plain(v){
 if(!v||typeof v!=='object')return false
 const proto=Object.getPrototypeOf(v)
 return proto===Object.prototype||proto===null
}
function presetId(v){
 if(v===null||v==='')return null
 if(typeof v!=='string'||v.length>100||['__proto__','constructor','prototype'].includes(v))throw Error('Mã preset không hợp lệ')
 return v
}
function cleanPresets(v){
 if(!plain(v))throw Error('Danh sách preset không hợp lệ')
 const out={}
 for(const type of Object.keys(v)){
  if(!TYPES.includes(type))throw Error('Loại nội dung không hợp lệ: '+type)
  const id=presetId(v[type])
  if(id)out[type]=id
 }
 return out
}
function cleanOverrides(v){
 if(!plain(v))throw Error('Tùy chọn ghi đè không hợp lệ')
 const out={}
 for(const key of Object.keys(v)){
  if(!Object.hasOwn(RULES,key))throw Error('Không hỗ trợ ghi đè tùy chọn: '+key)
  try{out[key]=RULES[key](v[key])}catch(e){throw Error('Tùy chọn '+key+': '+e.message)}
 }
 return out
}
function cleanName(v){
 const name=typeof v==='string'?v.normalize('NFC').trim():''
 if(!name||name.length>60||/\p{Cc}/u.test(name))throw Error('Tên kênh cần từ 1 đến 60 ký tự')
 return name
}
function cleanChannel(row,others){
 const name=cleanName(row.name)
 if(others.some(x=>x.name.toLowerCase()===name.toLowerCase()))throw Error('Tên kênh đã tồn tại')
 if(!Object.hasOwn(LIMITS,row.platform))throw Error('Nền tảng không hợp lệ')
 return {
  id:row.id,name,platform:row.platform,
  defaultPreset:presetId(row.defaultPreset??null),
  presets:cleanPresets(row.presets??{}),
  overrides:cleanOverrides(row.overrides??{}),
  maxSeconds:row.maxSeconds==null||row.maxSeconds===''?null:numberIn(10,600)(row.maxSeconds)
 }
}

const norm=t=>' '+String(t).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim()+' '
const STRONG=[/(?<= )bước (?:\d+|một|hai|ba|bốn|năm|đầu tiên|tiếp theo|cuối cùng)(?= )/g,/(?<= )step (?:\d+|one|two|three|four|five)(?= )/g,
 /(?<= )hướng dẫn(?= )/g,/(?<= )cách làm(?= )/g,/(?<= )công thức(?= )/g,/(?<= )nguyên liệu(?= )/g,/(?<= )how to(?= )/g,/(?<= )tutorial(?= )/g]
const WEAK=[/(?<= )đầu tiên(?= )/g,/(?<= )tiếp theo(?= )/g,/(?<= )sau đó(?= )/g,/(?<= )cuối cùng(?= )/g,/(?<= )(?:bấm|nhấn) vào(?= )/g,
 /(?<= )cài đặt(?= )/g,/(?<= )first(?= )/g,/(?<= )next(?= )/g,/(?<= )then(?= )/g,/(?<= )finally(?= )/g,/(?<= )(?:click|press|select|install)(?= )/g]

// features (one source video): {duration: seconds covered by lines, lines: transcript [{s,e,t}] (omit if never transcribed),
// tracks: the `track` objects of analysis items [{offsets,rate,split,multi,evidence,switches}]}.
// A heuristic: confidence ranks evidence strength, it is not a measured probability.
function classify(features){
 const general=(...reasons)=>({type:'general',confidence:0,reasons})
 if(!Array.isArray(features?.lines))return general('Chưa có bản chép lời')
 const duration=Number(features.duration)>0?Number(features.duration):0
 const lines=features.lines.filter(x=>x&&typeof x.t==='string'&&Number(x.e)>Number(x.s)&&!/^\s*[[(].*[\])]\s*$/.test(x.t)).sort((a,b)=>a.s-b.s)
 const text=norm(lines.map(x=>x.t).join(' ')),words=text.trim()?text.trim().split(' ').length:0
 let spoken=0,end=0
 for(const x of lines){
  spoken+=Math.max(0,x.e-Math.max(end,x.s));end=Math.max(end,x.e)
 }
 const coverage=duration?Math.min(1,spoken/duration):null
 const found=[]

 if(duration>=10&&coverage<.2&&words/duration*60<40)found.push({type:'lowtalk',confidence:words?.7:.8,reasons:[
  words?'Ít lời: khoảng '+Math.round(coverage*100)+'% thời lượng có tiếng nói':'Bản chép lời trống']})

 let frames=0,seconds=0,twoShot=0,multi=0,evidence=0,switches=0
 for(const t of Array.isArray(features.tracks)?features.tracks:[]){
  const n=t?.offsets?.length
  if(!n||!(t.rate>0))continue
  frames+=n;seconds+=n/t.rate
  if(t.split)twoShot+=n
  multi+=Number(t.multi)||0;evidence+=Number(t.evidence)||0;switches+=Number(t.switches)||0
 }
 if(seconds>=10&&words>=30&&(coverage===null||coverage>=.3)){
  const pair=twoShot/frames>=.5,turns=multi/frames>=.5&&evidence/frames>=.1&&switches>=2
  if(pair||turns)found.push({type:'podcast',confidence:pair&&turns?.85:pair?.7:.65,reasons:[
   ...(pair?['Hai người cùng khung hình trong phần lớn thời gian']:[]),
   ...(turns?['Nhiều khuôn mặt và người nói thay đổi '+switches+' lần']:[])]})
 }

 const count=list=>list.map(re=>(text.match(re)||[]).length)
 const strong=count(STRONG),weak=count(WEAK),sum=list=>list.reduce((a,b)=>a+b,0)
 const kinds=[...strong,...weak].filter(Boolean).length,hits=sum(strong)+sum(weak)
 if(words>=40&&sum(strong)>=2&&kinds>=3&&hits/words>=.01)found.push({type:'tutorial',confidence:kinds>=5?.8:.65,reasons:[
  'Lời thoại có '+hits+' dấu hiệu hướng dẫn từng bước']})

 if(found.length>1)return general('Dấu hiệu lẫn lộn: '+found.map(x=>TYPE_NAMES[x.type]).join(', '),...found.flatMap(x=>x.reasons))
 return found[0]||general('Chưa đủ dấu hiệu để xác định loại nội dung')
}

function label(channel){
 let base=String(channel.name||'').normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/g,'d').replace(/Đ/g,'D')
  .replace(/[^A-Za-z0-9]+/g,'-').replace(/^-+/,'').slice(0,40).replace(/-+$/,'')||'Kenh'
 if(/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base))base='Kenh-'+base
 // The id part keeps names such as "Bếp" and "Bep" from writing to the same output.
 const id=String(channel.id||'').replace(/[^A-Za-z0-9]/g,'').slice(0,8)
 return [base,NAMES[channel.platform],id].filter(Boolean).join('-')
}

function variant(options,channel){
 if(!Object.hasOwn(LIMITS,channel?.platform))throw Error('Nền tảng không hợp lệ')
 const out={}
 for(const key of Object.keys(options||{}))if(!['__proto__','constructor','prototype'].includes(key))out[key]=structuredClone(options[key])
 const overrides=cleanOverrides(channel.overrides??{})
 // engine.cjs prefers resolution over hd, so an inherited resolution would hide the channel's hd.
 if(Object.hasOwn(overrides,'hd')&&!Object.hasOwn(overrides,'resolution'))delete out.resolution
 Object.assign(out,overrides)
 const maxSeconds=channel.maxSeconds?numberIn(10,600)(channel.maxSeconds):LIMITS[channel.platform]
 // rank.cjs may stretch a clip to target*1.22 plus .18 s of tail, so the target stays below the limit by that much.
 out.seconds=Math.max(5,Math.min(Number(out.seconds)||30,Math.floor((maxSeconds-.18)/1.22)))
 return Object.assign(out,{ratio:'9:16',maxSeconds,channelId:channel.id,platform:channel.platform,label:label(channel)})
}

module.exports=function({home}){
 fs.mkdirSync(home,{recursive:true})
 const file=p.join(home,'Channels.json'),warnings=[]
 let channels=[],locked=false
 function load(){
  locked=false;warnings.length=0
  let raw
  try{raw=fs.readFileSync(file,'utf8')}
  catch(e){
   // Unreadable is not corrupt: leave the file alone, refuse to write over it and read it again when next needed.
   if(e.code!=='ENOENT'){locked=true;warnings.push('Không đọc được Channels.json, sẽ tự thử lại. Hãy đóng chương trình đang mở tệp này.')}
   return
  }
  try{
   const data=JSON.parse(raw.replace(/^\uFEFF/,''))
   const rows=[]
   for(const row of data.channels){
    if(typeof row.id!=='string'||!row.id||rows.some(x=>x.id===row.id))throw Error('Mã kênh không hợp lệ')
    rows.push(cleanChannel(row,rows))
   }
   channels=rows
  }catch{
   try{
    warnings.push('Channels.json bị hỏng, đã giữ lại tại '+p.basename(aside(file))+'. Danh sách kênh đang trống.')
   }catch{
    locked=true
    warnings.push('Channels.json bị hỏng và không đổi tên được. Hãy đóng chương trình đang mở tệp này.')
   }
  }
 }
 load()
 // A missing channel and an unreadable list are different things, so never answer from a list that was not read.
 function ready(){
  if(locked)load()
  if(locked)throw Object.assign(Error(warnings[0]),{code:'EBUSY',wait:true})
 }
 function find(id){
  ready()
  const row=channels.find(x=>x.id===id)
  if(!row)throw Error('Không tìm thấy kênh')
  return row
 }
 function list(){
  if(locked)load()
  return structuredClone({channels,warnings})
 }
 const get=id=>structuredClone(find(id))
 function save(next){
  try{write(file,{channels:next})}
  catch(e){throw Error('Không lưu được danh sách kênh ('+(e.code||'lỗi ghi tệp')+')')}
  channels=next
 }
 function change(request){
  const {action,id}=request||{}
  ready()
  if(action==='create')save([...channels,cleanChannel({...request,id:randomUUID()},channels)])
  else if(action==='update'){
   const old=find(id),row={...old}
   for(const key of ['name','platform','defaultPreset','presets','overrides','maxSeconds'])if(request[key]!==undefined)row[key]=request[key]
   const next=cleanChannel(row,channels.filter(x=>x!==old))
   save(channels.map(x=>x===old?next:x))
  }else if(action==='remove'){
   const old=find(id)
   save(channels.filter(x=>x!==old))
  }else throw Error('Thao tác không hợp lệ')
  return list()
 }
 function resolve({channelId,features,presets,manualPreset}){
  const channel=find(channelId),{type}=classify(features),notes=[...warnings]
  const choices=[
   [manualPreset,'Preset chọn thủ công'],
   [channel.presets[type],'Preset của kênh cho loại '+TYPE_NAMES[type]],
   [channel.defaultPreset,'Preset mặc định của kênh']
  ]
  let preset=null,reason='Kênh chưa có preset phù hợp'
  for(const [id,why] of choices){
   if(!id)continue
   const found=Array.isArray(presets)?presets.find(x=>x.id===id):null
   if(!found){notes.push(why+' không còn tồn tại');continue}
   preset=structuredClone(found);reason=why
   break
  }
  return {preset,options:variant(preset?.options,channel),type,reason,warnings:notes}
 }
 return {list,change,get,resolve,ready,locked:()=>locked}
}
module.exports.classify=classify
module.exports.variant=variant

'use strict'
// The fonts installed on this computer, read from their own tables. Font files are untrusted, and an id from a
// project is only ever looked up in the scanned list: it never becomes a path.
const fs=require('node:fs'),p=require('node:path'),os=require('node:os')
const TextStyle=require('../shared/textstyle.js')

function folders(){
 const home=os.homedir()
 // shortcut: fonts registered from other folders are not listed; read the registry or ask fontconfig when one is missed
 if(process.platform==='win32')return [p.join(process.env.WINDIR||'C:/Windows','Fonts'),p.join(process.env.LOCALAPPDATA||p.join(home,'AppData','Local'),'Microsoft','Windows','Fonts')]
 if(process.platform==='darwin')return ['/System/Library/Fonts','/Library/Fonts',p.join(home,'Library/Fonts')]
 return ['/usr/share/fonts',p.join(home,'.local/share/fonts'),p.join(home,'.fonts')]
}

// Letters whose width the preview and the export may need: Latin with Vietnamese, punctuation and money signs.
const letters=[[0xa0,0x24f],[0x1e00,0x1ef9],[0x2010,0x2027],[0x2030,0x205e],[0x20a0,0x20bf],[0x2100,0x2122]]
 .flatMap(([a,b])=>Array.from({length:b-a+1},(_,i)=>String.fromCharCode(a+i)))

// The glyph of a code point, or 0. Format 12 covers everything, format 4 the basic plane.
function mapping(cmap){
 let best
 for(let i=0;i<cmap.readUInt16BE(2);i++){
  const platform=cmap.readUInt16BE(4+8*i),encoding=cmap.readUInt16BE(6+8*i),at=cmap.readUInt32BE(8+8*i)
  if(platform!==0&&!(platform===3&&(encoding===1||encoding===10)))continue
  const format=cmap.readUInt16BE(at)
  if((format===4||format===12)&&(!best||format>best.format))best={format,at}
 }
 if(!best)throw Error('cmap')
 const {at}=best
 if(best.format===12){
  const count=cmap.readUInt32BE(at+12)
  if(count>(cmap.length-at-16)/12)throw Error('cmap')
  return code=>{
   for(let a=0,b=count-1;a<=b;){
    const m=a+b>>1,row=at+16+12*m,start=cmap.readUInt32BE(row)
    if(code<start)b=m-1
    else if(code>cmap.readUInt32BE(row+4))a=m+1
    else return cmap.readUInt32BE(row+8)+code-start
   }
   return 0
  }
 }
 const n=cmap.readUInt16BE(at+6)>>1,ends=at+14,starts=ends+2*n+2,deltas=starts+2*n,offsets=deltas+2*n
 if(offsets+2*n>cmap.length)throw Error('cmap')
 return code=>{
  let a=0,b=n
  while(a<b){const m=a+b>>1;if(cmap.readUInt16BE(ends+2*m)<code)a=m+1;else b=m}
  if(a===n)return 0
  const start=cmap.readUInt16BE(starts+2*a),delta=cmap.readUInt16BE(deltas+2*a),range=cmap.readUInt16BE(offsets+2*a)
  if(code<start)return 0
  if(!range)return code+delta&0xffff
  const where=offsets+2*a+range+2*(code-start),glyph=where+2<=cmap.length?cmap.readUInt16BE(where):0
  return glyph&&glyph+delta&0xffff
 }
}

// Family (id 1) and typographic family (id 16), from the English Windows record when there is one.
function names(table){
 const found={},strings=table.readUInt16BE(4)
 for(let i=0;i<table.readUInt16BE(2);i++){
  const at=6+12*i,platform=table.readUInt16BE(at),encoding=table.readUInt16BE(at+2),language=table.readUInt16BE(at+4),id=table.readUInt16BE(at+6)
  if(id!==1&&id!==16)continue
  const score=platform===3&&(encoding===1||encoding===10)?language===0x409?3:2:platform===0?2:platform===1&&!encoding&&!language?1:0
  if(!score||found[id]?.score>=score)continue
  const from=strings+table.readUInt16BE(at+10),raw=Buffer.from(table.subarray(from,from+table.readUInt16BE(at+8)))
  const text=(platform===1?raw.toString('latin1'):raw.subarray(0,raw.length&~1).swap16().toString('utf16le')).trim()
  if(text)found[id]={score,text}
 }
 return [found[1]?.text,found[16]?.text]
}

// The width table in the form textstyle.js keeps its own: 2048 units per em, three base-36 digits each.
function widths(glyph,advance){
 const digits=w=>Math.min(46655,Math.max(0,Math.round(w))).toString(36).padStart(3,'0'),known=new Map(),groups=new Map()
 let ascii=''
 for(let code=32;code<127;code++){
  const g=glyph(code),w=g?Math.round(advance(g)):1126
  known.set(String.fromCharCode(code),w);ascii+=digits(w)
 }
 for(const c of letters){
  const g=glyph(c.charCodeAt(0))
  if(!g)continue
  // Only letters that differ from what textstyle.js would take from the letter they are built on.
  const w=Math.round(advance(g)),base=c.normalize('NFD').replace(/[\u0300-\u031a\u031c-\u036f]/g,'').normalize('NFC')
  if(w===(known.get(base)??known.get(base.normalize('NFD')[0])))continue
  known.set(c,w);groups.set(w,(groups.get(w)||'')+c)
 }
 return [ascii,[...groups].map(([w,chars])=>digits(w)+chars).join(' ')]
}

function face(read,start){
 const head12=read(start,12),version=head12.readUInt32BE(0)
 // TrueType, OpenType with PostScript outlines, and Apple's TrueType.
 if(version!==0x10000&&version!==0x4f54544f&&version!==0x74727565)throw Error('sfnt')
 const count=head12.readUInt16BE(4),rows=read(start+12,16*count),tables=new Map()
 for(let i=0;i<16*count;i+=16)tables.set(rows.toString('latin1',i,i+4),[rows.readUInt32BE(i+8),rows.readUInt32BE(i+12)])
 const table=(tag,most=1<<24)=>{const [at,length]=tables.get(tag);return read(at,Math.min(length,most))}
 // Bitmap-only fonts (colour emoji) have nothing libass could draw.
 if(!['glyf','CFF ','CFF2'].some(tag=>tables.has(tag)))throw Error('outlines')
 const [plain,typographic]=names(table('name')),family=typographic||plain,name=plain||family
 // Hidden fonts, and names that would break an ASS style line or an override tag, are left out.
 // 'System Font' is the one macOS keeps to itself: no page can ask for it by name.
 if(!family||family==='System Font'||[family,name].some(x=>/^[.@]|[,{}\\\p{Cc}\u2028\u2029]/u.test(x))||family.length>76)throw Error('name')
 const head=table('head',54),hhea=table('hhea',36),os2=tables.has('OS/2')?table('OS/2',96):Buffer.alloc(0)
 const upm=head.readUInt16BE(18),style=head.readUInt16BE(44),full=os2.length>=78
 if(upm<16||upm>16384)throw Error('head')
 // The same line box that libass takes: win metrics, then hhea, then the box around all glyphs.
 let asc=full?os2.readInt16BE(74):0,desc=full?os2.readInt16BE(76):0
 if(!(asc+desc)){asc=hhea.readInt16BE(4);desc=-hhea.readInt16BE(6)}
 if(!(asc+desc)){asc=head.readInt16BE(42);desc=-head.readInt16BE(38)}
 if(!(asc+desc>0&&asc+desc<upm*8))throw Error('metrics')
 const glyph=mapping(table('cmap'))
 // Symbol fonts have no Latin letters.
 if(![...'AZaz'].every(c=>glyph(c.charCodeAt(0))))throw Error('latin')
 const long=hhea.readUInt16BE(34),hmtx=table('hmtx',4*long),scale=2048/upm
 if(!long)throw Error('hmtx')
 return {
  family,name,weight:full?Math.min(1000,Math.max(1,os2.readUInt16BE(4))):style&1?700:400,width:full?os2.readUInt16BE(6):5,
  italic:!!(style&2||full&&os2.readUInt16BE(62)&1),asc:Math.round(asc*scale),desc:Math.round(desc*scale),
  vietnamese:[...'ếộữạđƯ'].every(c=>glyph(c.charCodeAt(0))),
  widths:widths(glyph,g=>hmtx.readUInt16BE(4*Math.min(g,long-1))*scale)
 }
}

// Every usable face of one file; [] for anything that is not a sound font. Only the needed bytes are read.
function parse(file){
 let fd
 try{
  fd=fs.openSync(file,'r')
  const size=fs.fstatSync(fd).size
  const read=(at,length)=>{
   if(!(at>=0&&length>=0&&length<=1<<24&&at+length<=size))throw Error('range')
   const data=Buffer.alloc(length)
   if(fs.readSync(fd,data,0,length,at)!==length)throw Error('short')
   return data
  }
  let starts=[0]
  if(read(0,4).toString('latin1')==='ttcf'){
   const count=read(8,4).readUInt32BE(0)
   if(count>256)return []
   const list=read(12,4*count)
   starts=Array.from({length:count},(_,i)=>list.readUInt32BE(4*i))
  }
  return starts.flatMap(start=>{try{return [face(read,start)]}catch{return []}})
 }catch{return []}
 finally{if(fd!==undefined)fs.closeSync(fd)}
}

// Font files below dir. The depth and number limits also end symlink loops.
function walk(dir,out,depth=0){
 let entries
 try{entries=fs.readdirSync(dir)}catch{return}
 for(const entry of entries){
  if(out.length>=5000)return
  const file=p.join(dir,entry)
  let stat
  try{stat=fs.statSync(file)}catch{continue}
  if(stat.isDirectory()){if(depth<4)walk(file,out,depth+1)}
  else if(stat.isFile()&&stat.size<=2e8&&/\.(ttf|otf|ttc|otc)$/i.test(entry))out.push([file,stat.mtimeMs+':'+stat.size])
 }
}

// The regular face of a family and, when it has one, its bold face. The preview asks for exactly these weights.
function pick(faces){
 const upright=faces.filter(x=>!x.italic),list=upright.length?upright:faces
 const rank=(x,score)=>Math.abs(x.width-5)*1e4+score(x.weight)
 const best=(rows,score)=>rows.reduce((a,b)=>rank(b,score)<rank(a,score)?b:a)
 const regular=best(list,w=>w===400?0:w>400&&w<=500?w-400:w<400?500-w:w)
 const heavy=list.filter(x=>x.width===regular.width&&x.weight>=600)
 return regular.weight<600&&heavy.length?[regular,best(heavy,w=>w>=700?w-700:1700-w)]:[regular]
}

// shortcut: scanning blocks the server (the first time about a second on a full font folder); move it to a
// worker if that is felt
const cache=new Map()
let fonts=new Map(),last=0
function scan(dirs){
 if(!dirs&&Date.now()-last<3000)return fonts
 const files=[],families=new Map()
 for(const dir of dirs||folders())walk(dir,files)
 for(const [file,key] of files){
  if(cache.get(file)?.key!==key)cache.set(file,{key,faces:parse(file)})
  for(const x of cache.get(file).faces){
   if(!families.has(x.family))families.set(x.family,[])
   families.get(x.family).push({...x,file})
  }
 }
 fonts=new Map([...families].sort(([a],[b])=>a.localeCompare(b,'vi')).map(([family,faces])=>['sys:'+family,pick(faces)]))
 last=dirs?0:Date.now()
 return fonts
}
// What textstyle.js needs of each family; no paths.
const list=dirs=>[...scan(dirs).values()].map(faces=>({
 family:faces[0].family,names:faces.map(x=>x.name),weights:faces.map(x=>x.weight),bold:faces.length>1,
 vietnamese:faces.every(x=>x.vietnamese),asc:faces[0].asc,desc:faces[0].desc,faces:faces.map(x=>x.widths)
}))
// The file that holds a face of an installed font, or ''.
const file=(id,bold)=>{const faces=typeof id==='string'&&id.startsWith('sys:')&&scan().get(id);return faces?(faces[bold?1:0]||faces[0]).file:''}
// Before the server lays out text in one of these fonts.
function need(...ids){
 if(ids.some(id=>typeof id==='string'&&id.startsWith('sys:')))TextStyle.install(list())
}
module.exports={folders,parse,scan,list,file,need}

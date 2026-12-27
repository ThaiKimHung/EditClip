'use strict'
// Fonts installed on this computer. Tests that need a particular one are skipped where it is not installed.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {execFileSync,spawn}=require('node:child_process'),{randomUUID}=require('node:crypto')
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'luma-fonts-'))
const home=process.env.LUMACUT_TEST_HOME=path.join(tmp,'home')
const fonts=require('../src/server/fonts.cjs'),TextStyle=require('../src/shared/textstyle.js'),CaptionStyle=require('../src/shared/captionstyle.js')
const text=require('../src/server/layers/text.cjs'),visual=require('../src/server/layers/visual.cjs'),platform=require('../src/server/platform.cjs')
const {captions,task,media,ff,probe}=require('../src/server/engine.cjs'),{tool}=platform
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3}))
const installed=fonts.list(),has=name=>installed.find(x=>x.family===name)
const needs=(...names)=>({skip:!names.every(has)&&'needs '+names.join(' and ')})
const layer=extra=>({kind:'text',text:'Chữ',at:0,duration:1,x:.5,y:.5,scale:.2,...extra})

test('a real font gives the metrics and widths the built-in table has',()=>{
 const [arial]=fonts.parse(platform.font('arial',false))
 assert.deepEqual([arial.family,arial.weight,arial.italic,arial.asc,arial.desc,arial.vietnamese],['Arial',400,false,1854,434,true])
 const words=layer({text:'AVATAR office 123 đường Ưu tiên — “nhỏ” ế ộ ữ ạ'}),own=TextStyle.layout({...words,font:'arial',bold:false},16/9)
 TextStyle.install([{family:'Arial',names:['Arial'],weights:[400],vietnamese:true,asc:arial.asc,desc:arial.desc,faces:[arial.widths]}])
 const read=TextStyle.layout({...words,font:'sys:Arial',bold:false},16/9)
 assert.equal(read.width,own.width)
 assert.deepEqual(read.lines,own.lines)
})

test('a collection gives a regular and a bold face, and the list holds no paths',needs('Avenir Next'),()=>{
 const faces=fonts.scan().get('sys:Avenir Next')
 assert.deepEqual(faces.map(x=>[x.weight,x.italic]),[[400,false],[700,false]])
 assert.match(fonts.file('sys:Avenir Next',true),/\.ttc$/)
 assert.equal(fonts.file('sys:../../etc/passwd'),'')
 assert.equal(fonts.file('arial'),'')
 assert.doesNotMatch(JSON.stringify(installed),/[\\/](Library|System|Windows|usr)[\\/]|\.tt[fc]"/)
 assert.deepEqual(installed.map(x=>x.family),installed.map(x=>x.family).sort((a,b)=>a.localeCompare(b,'vi')))
})

test('damaged files, loops and unsafe names are left out without an error',()=>{
 const good=fs.readFileSync(platform.font('arial',false)),dir=path.join(tmp,'bad')
 fs.mkdirSync(path.join(dir,'sub'),{recursive:true})
 const put=(name,data)=>fs.writeFileSync(path.join(dir,name),data)
 const changed=(edit,from=good)=>{const d=Buffer.from(from);edit(d);return d}
 const row=(d,tag)=>{for(let i=12;i<12+16*d.readUInt16BE(4);i+=16)if(d.toString('latin1',i,i+4)===tag)return i}
 for(const n of [0,3,11,40,400,5000,good.length>>1])put('cut'+n+'.ttf',good.subarray(0,n))
 put('notables.ttf',changed(d=>d.writeUInt16BE(0,4)))
 put('manytables.ttf',changed(d=>d.writeUInt16BE(65535,4)))
 for(const tag of ['name','head','hhea','hmtx','cmap','OS/2']){
  put(tag[0]+tag[1]+'far.ttf',changed(d=>d.writeUInt32BE(0xfffffff0,row(d,tag)+8)))
  put(tag[0]+tag[1]+'long.ttf',changed(d=>d.writeUInt32BE(0xffffffff,row(d,tag)+12)))
  if(tag!=='OS/2')put(tag[0]+tag[1]+'zero.ttf',changed(d=>d.writeUInt32BE(0,row(d,tag)+12)))
 }
 // Counts and offsets inside the tables that point past their end.
 for(const [tag,at] of [['name',2],['name',4],['cmap',2],['hhea',34]])put('inner'+tag+at+'.ttf',changed(d=>d.writeUInt16BE(65535,d.readUInt32BE(row(d,tag)+8)+at)))
 put('zeros.otf',Buffer.alloc(100000))
 const huge=Buffer.alloc(16);huge.write('ttcf');huge.writeUInt32BE(0xffffffff,8);put('huge.ttc',huge)
 const away=Buffer.alloc(16);away.write('ttcf');away.writeUInt32BE(1,8);away.writeUInt32BE(0xfffffff0,12);put('away.ttc',away)
 for(const name of fs.readdirSync(dir))if(name!=='sub'){
  const found=fonts.parse(path.join(dir,name))
  assert.ok(found.every(x=>x.family==='Arial'&&x.asc>0&&Number.isFinite(x.desc)),name)
 }
 assert.deepEqual(fonts.parse(path.join(dir,'nothere.ttf')),[])
 assert.deepEqual(fonts.parse(dir),[])
 // A name with a comma would end a field of the ASS style line.
 const renamed=changed(d=>{
  const from=Buffer.from('Arial','utf16le').swap16(),to=Buffer.from('Ar,al','utf16le').swap16()
  for(let i;(i=d.indexOf(from))>=0;)to.copy(d,i)
  for(let i;(i=d.indexOf('Arial','latin1'))>=0;)d.write('Ar,al',i,'latin1')
 })
 fs.rmSync(dir,{recursive:true});fs.mkdirSync(path.join(dir,'sub'),{recursive:true})
 put('comma.ttf',renamed);put('note.txt',good);put('cut.ttf',good.subarray(0,500))
 fs.symlinkSync(dir,path.join(dir,'sub','loop'),'junction')
 assert.deepEqual(fonts.list([dir,path.join(dir,'none')]),[])
 put('sub/fine.ttf',good)
 assert.deepEqual(fonts.list([dir]).map(x=>[x.family,x.bold]),[['Arial',false]])
})

test('only a plain font name is accepted as an installed font',()=>{
 TextStyle.install([])
 for(const font of ['sys:A,B','sys:A{\\b0}','sys:A\\N','sys:A\nDialogue: 0','sys:A\tB','sys:@Vertical','sys:.Hidden','sys:','sys:'+'x'.repeat(77),['sys:Arial'],['arial'],'constructor','../x']){
  assert.equal(TextStyle.style(layer({font})).font,'arial',String(font))
  assert.equal(CaptionStyle.style({font}).font,'arial',String(font))
  assert.equal(CaptionStyle.titles({font}).font,'arial',String(font))
 }
 // A font of another computer stays chosen and Arial is drawn.
 const l=layer({font:'sys:Phông Của Ai Đó'})
 assert.equal(TextStyle.style(l).font,l.font)
 assert.equal(TextStyle.clean(l).font,l.font)
 assert.equal(CaptionStyle.style({font:l.font}).font,l.font)
 assert.equal(TextStyle.missing(l.font),true)
 assert.equal(TextStyle.used(l),'arial')
 const size={w:320,h:180,fps:30,d:1}
 assert.equal(TextStyle.ass(l,size).script,TextStyle.ass({...l,font:'arial'},size).script)
})

const W=640,H=360,fps=30
const run=async(args,cwd)=>execFileSync(tool('ffmpeg'),['-v','error','-y',...args],{cwd})
// One text layer on black; returns the white pixels as rows and columns, and the fonts folder that was made.
async function render(l){
 const dir=fs.mkdtempSync(path.join(tmp,'r-')),graph=[]
 visual.place({l,i:0,...await text({l,i:0,d:1,w:W,h:H,fps,dir,ff:run}),video:'[0:v]',at:0,d:1,w:W,h:H,fps,graph})
 graph.push("[mix0]select='eq(n,0)',format=gray[out]")
 fs.writeFileSync(path.join(dir,'graph.txt'),graph.join(';\n'))
 const raw=execFileSync(tool('ffmpeg'),['-v','error','-f','lavfi','-i','color=black:s='+W+'x'+H+':r='+fps+':d=1','-/filter_complex','graph.txt','-map','[out]','-fps_mode','passthrough','-f','rawvideo','pipe:1'],{cwd:dir,maxBuffer:1<<26})
 const rows=new Set();let n=0,left=W,right=-1
 for(let i=0;i<W*H;i++)if(raw[i]>128){n++;rows.add(Math.floor(i/W));left=Math.min(left,i%W);right=Math.max(right,i%W)}
 const top=Math.min(...rows),bottom=Math.max(...rows)
 // Runs of rows with ink: one for each line of capitals.
 const lines=[...rows].sort((a,b)=>a-b).reduce((all,y)=>{const last=all.at(-1);if(last&&y===last[1]+1)last[1]=y;else all.push([y,y]);return all},[])
 return {n,left,right,top,bottom,lines,pixels:raw,folder:fs.readdirSync(dir).find(x=>x.startsWith('face-'))}
}

test('the export draws an installed font at the size the layout expects',needs('Trebuchet MS'),async()=>{
 const l=layer({text:'HHIH\nHHIH',color:'#ffffff',shade:0,leading:1.5,bold:false})
 const own=await render({...l,font:'sys:Trebuchet MS'}),arial=await render({...l,font:'arial'})
 assert.equal(own.folder,'face-sys0')
 assert.ok(!own.pixels.equals(arial.pixels))
 const look=TextStyle.layout({...l,font:'sys:Trebuchet MS'},W/H),em=.2*H
 // The capitals of Trebuchet MS are 1466 of 2048 units high.
 const cap=1466/2048*em
 assert.equal(own.lines.length,2)
 assert.ok(Math.abs(own.lines[0][1]-own.lines[0][0]+1-cap)<=2,'cap height '+own.lines[0]+' '+cap)
 assert.ok(Math.abs(own.lines[1][0]-own.lines[0][0]-1.5*em)<=2,'line distance '+own.lines)
 // Ink stops short of the advance widths by the side bearings only.
 const wide=own.right-own.left+1
 assert.ok(wide<=look.width*em+1&&wide>look.width*em-.25*em,wide+' '+look.width*em)
 const bold=await render({...l,font:'sys:Trebuchet MS',bold:true})
 assert.ok(bold.n>own.n*1.15,own.n+' '+bold.n)
})

test('a family without a bold face is drawn the same either way, and a missing font as Arial',needs('Brush Script MT'),async()=>{
 const l=layer({text:'Đà Lạt',color:'#ffffff',font:'sys:Brush Script MT'})
 const plain=await render({...l,bold:false}),bold=await render(l),arial=await render({...l,font:'arial'})
 assert.equal(TextStyle.layout(l,W/H).bold,false)
 assert.ok(plain.n>100&&plain.pixels.equals(bold.pixels)&&!plain.pixels.equals(arial.pixels))
 const gone=await render({...l,font:'sys:Không Có Phông Này'})
 assert.equal(gone.folder,'face-arial-bold')
 assert.ok(gone.pixels.equals(arial.pixels))
})

test('captions and a headline in installed fonts are exported',needs('Trebuchet MS','Avenir Next'),async()=>{
 const id=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','color=0x101010:s=320x180:r=30','-f','lavfi','-i','sine=frequency=300','-t','1','-c:v','libx264','-c:a','aac',media(id)])
 const clip={id,start:0,end:1,volume:1,title:'HEADLINE',lines:[{s:0,e:1,t:'hello world',times:[0,.5]}]}
 const opt={ratio:'16:9',resolution:480,captions:{font:'sys:Trebuchet MS',preset:'outline'},titles:{font:'sys:Avenir Next',color:'#ffe135'}}
 TextStyle.install([])
 const faces=[],script=captions(clip,854,480,opt,faces)
 assert.match(script,/Style: Head,Avenir Next,[^\n]*,-1,0,0,0/)
 assert.match(script,/Style: Cap,Trebuchet MS,/)
 assert.deepEqual(faces.map(x=>x.font).sort(),['sys:Avenir Next','sys:Trebuchet MS'])
 const file=path.join(home,'Renders',(await task({mode:'merge',clips:[structuredClone(clip)],opt},{gpu:false}))[0])
 await ff(['-ss','0.3','-i',file,'-frames:v','1','-pix_fmt','gray','-f','rawvideo','frame.raw'],home)
 const raw=fs.readFileSync(path.join(home,'frame.raw')),{w,h}=await probe(file),third=w*Math.floor(h/3)
 assert.ok(raw.subarray(0,third).filter(v=>v>150).length>200&&raw.subarray(2*third).filter(v=>v>150).length>200)
})

test('the server lists the fonts',async()=>{
 const server=spawn(process.execPath,[path.join(__dirname,'../src/server/server.cjs'),'--test'],{env:{...process.env,LUMACUT_TEST_HOME:path.join(tmp,'served')}})
 try{
  const url=await new Promise((ok,no)=>{
   server.stdout.on('data',x=>{const found=String(x).match(/http:\/\/\S+/);if(found)ok(found[0])})
   server.on('exit',()=>no(Error('the server stopped')))
  })
  const rows=await (await fetch(url+'fonts')).json()
  assert.deepEqual(rows.map(x=>x.family),installed.map(x=>x.family))
 }finally{server.kill()}
})

test('a text mask in an installed font is right in a server that has not used that font yet',needs('Trebuchet MS'),()=>{
 const code=`const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),v=require('./src/server/layers/visual.cjs'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'cold-'))
 try{v.shape('[0]',0,require('./src/shared/look.js').spec({mask:{type:'text',text:'Ai',font:'sys:Trebuchet MS',size:.5}}),200,[],undefined,[200,100],dir);console.log(fs.readFileSync(path.join(dir,fs.readdirSync(dir).find(f=>f.endsWith('.ass'))),'utf8'))}finally{fs.rmSync(dir,{recursive:true,force:true})}`
 const r=execFileSync(process.execPath,['-e',code],{cwd:path.join(__dirname,'..'),encoding:'utf8'})
 assert.match(r,/Style: [^\n]*Trebuchet MS/)
})

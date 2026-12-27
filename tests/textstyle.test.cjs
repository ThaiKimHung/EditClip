'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {execFileSync}=require('node:child_process'),{randomUUID}=require('node:crypto')
const TextStyle=require('../src/shared/textstyle.js'),text=require('../src/server/layers/text.cjs'),visual=require('../src/server/layers/visual.cjs')
const platform=require('../src/server/platform.cjs'),{tool}=platform
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'luma-text-'))
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3}))
const layer=extra=>({kind:'text',text:'Chữ',at:0,duration:2,x:.5,y:.5,scale:.2,...extra})
const W=320,H=180,fps=30,blue=[0,0,128]
// Draws one text layer over navy the way composite.cjs does and returns the frame at each time.
const ff=async(args,cwd)=>execFileSync(tool('ffmpeg'),['-v','error','-y',...args],{cwd})
async function render(l,times,d=2){
 const dir=fs.mkdtempSync(path.join(tmp,'r-')),graph=[]
 visual.place({l,i:0,...await text({l,i:0,d,w:W,h:H,fps,dir,ff}),video:'[0:v]',at:0,d,w:W,h:H,fps,graph})
 const pick=times.map(t=>'eq(n,'+Math.round(t*fps)+')').join('+')
 graph.push("[mix0]select='"+pick+"',format=rgb24[out]")
 fs.writeFileSync(path.join(dir,'graph.txt'),graph.join(';\n'))
 const raw=execFileSync(tool('ffmpeg'),['-v','error','-f','lavfi','-i','color=0x000080:s='+W+'x'+H+':r='+fps+':d='+d,'-/filter_complex','graph.txt','-map','[out]','-fps_mode','passthrough','-f','rawvideo','pipe:1'],{cwd:dir,maxBuffer:1<<26})
 assert.equal(raw.length,times.length*W*H*3)
 return times.map((_,i)=>raw.subarray(i*W*H*3,(i+1)*W*H*3))
}
const at=(f,x,y)=>[...f.subarray((y*W+x)*3,(y*W+x)*3+3)]
// Pixels that match, with their bounding box.
function find(f,match){
 const out={n:0,x0:W,x1:-1,y0:H,y1:-1}
 for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(match(...at(f,x,y))){
  out.n++;out.x0=Math.min(out.x0,x);out.x1=Math.max(out.x1,x);out.y0=Math.min(out.y0,y);out.y1=Math.max(out.y1,y)
 }
 return out
}
const ink=f=>find(f,(r,g,b)=>Math.abs(r-blue[0])+Math.abs(g-blue[1])+Math.abs(b-blue[2])>40)
const white=(r,g,b)=>r>220&&g>220&&b>220,red=(r,g,b)=>r>180&&g<70&&b<70,green=(r,g,b)=>g>180&&r<90&&b<90
const near=(actual,expected,slack=6)=>assert.ok(actual.every((v,i)=>Math.abs(v-expected[i])<=slack),actual+' is not near '+expected)

test('a layer without style fields keeps the drawtext chain of earlier versions',async()=>{
 const dir=fs.mkdtempSync(path.join(tmp,'old-'))
 const {src:chain,scale}=await text({l:{kind:'subtitle',text:'Cũ',scale:.05},i:3,d:2,w:1280,h:720,fps:30,dir})
 assert.equal(chain,"color=black@0:s=1280x90:r=30:d=2,format=rgba,drawtext=fontfile=font3.ttf:textfile=label3.txt:expansion=none:fontcolor=white:shadowcolor=black:shadowx=2:shadowy=2:fontsize='(0.05)*720':x=(w-text_w)/2:y=(h-text_h)/2:box=1:boxcolor=black@0.72:boxborderw=6")
 assert.equal(scale,undefined)
 assert.equal(TextStyle.styled({kind:'text',text:'a',x:.2,scale:.1,keys:[]}),false)
})

// drawtext draws the box of a missing letter for emoji and, in FFmpeg 8.0, for the end of every line.
test('plain text shows no boxes, and empty lines do not make it disappear',async()=>{
 const dir=fs.mkdtempSync(path.join(tmp,'lines-')),label=async words=>{await text({l:{kind:'text',text:words,scale:.05},i:0,d:1,w:W,h:H,fps,dir});return fs.readFileSync(path.join(dir,'label0.txt'),'utf8')}
 assert.deepEqual([await label('a\r\nb'),await label('\na\n\nb\n'),await label(''),await label(undefined)],['a\nb',' \na\n \nb',' ',' '])
 // The first glyph of the copied font, the box, has no outline and no width. The others are as they were.
 const [own,copy]=[platform.font('arial'),path.join(dir,'font0.ttf')].map(f=>fs.readFileSync(f)),row=(f,name)=>f.readUInt32BE(f.indexOf(name,12,'latin1')+8)
 const long=own.readUInt16BE(row(own,'head')+50),outline=(f,n)=>long?f.readUInt32BE(row(f,'loca')+4*n):2*f.readUInt16BE(row(f,'loca')+2*n)
 assert.ok(outline(own,1)>outline(own,0)&&own.readUInt16BE(row(own,'hmtx'))>0)
 assert.equal(outline(copy,0),outline(copy,1));assert.equal(copy.readUInt16BE(row(copy,'hmtx')),0)
 assert.equal(own.length,copy.length);assert.ok(own.reduce((n,x,i)=>n+(x!==copy[i]),0)<=6)
 // As much text as there is, in the middle: a box would add to the width of its line and push the others aside.
 const seen=async words=>find((await render({kind:'text',text:words,at:0,duration:1,x:.5,y:.5,scale:.15},[0],1))[0],white),one=await seen('HIH')
 assert.ok(one.n>100)
 for(const [words,lines] of [['\nHIH',1],['HIH\n',1],['HIH\n\n',1],['HIH🎉',1],['🎉HIH\r\n',1],['HIH\nHIH',2],['HIH\r\n\r\nHIH',2]]){
  const {n,x0,x1}=await seen(words);assert.deepEqual([x0,x1],[one.x0,one.x1],JSON.stringify(words));assert.ok(Math.abs(n/one.n-lines)<.2*lines,JSON.stringify(words)+' '+n+' '+one.n)
 }
})

test('project values are clamped and nothing unsafe reaches the script',()=>{
 const bad={color:"#fff';[x]",font:'../../etc',align:'middle',effect:'constructor',stroke:{w:99,color:'red'},box:{opacity:-3,pad:'x',radius:7},shade:'9',spacing:1e9,leading:null,wrap:-1,effectSpeed:0,gradient:'blue',glow:{},hot:12,bold:'no',upper:'yes'}
 const s=TextStyle.style(layer(bad))
 assert.deepEqual(s,{font:'arial',bold:true,color:'#ffffff',stroke:{w:1,color:'#000000'},box:{color:'#000000',opacity:0,pad:.18,radius:1},shade:1,align:'center',spacing:.5,leading:1.15,upper:false,gradient:'',glow:'',wrap:.2,effect:'',effectSpeed:.25,hot:'#ffd633'})
 const {script}=TextStyle.ass(layer({...bad,scale:'huge',keys:[{t:'a',scale:'b'}]}),{w:W,h:H,fps,d:1})
 assert.doesNotMatch(script,/etc|NaN|undefined|Infinity|\[x\]|constructor/)
 assert.deepEqual(TextStyle.clean({color:'#AABBCC',nope:1,stroke:{w:2}}),{color:'#aabbcc',stroke:{w:1,color:'#000000'}})
 const row={text:'giữ',at:1,scale:.1,font:'tahoma',effect:'wave'}
 TextStyle.apply(row,{color:'#ff0000'})
 assert.deepEqual(row,{text:'giữ',at:1,scale:.1,color:'#ff0000'})
})

test('wrapping depends only on the layer and the frame shape, and keeps every word',()=>{
 const words='Người Việt Nam yêu những đoạn phụ đề ngắn gọn dễ đọc trên màn hình điện thoại'
 const l=layer({text:words,scale:.06,wrap:.8})
 const lines=r=>TextStyle.layout(l,r).lines.map(x=>x.text)
 const tall=lines(720/1280)
 assert.ok(tall.length>2)
 assert.equal(tall.join(' '),words)
 // The preview box is measured in whole pixels, so its ratio is slightly off.
 assert.deepEqual(lines(361/640),tall)
 assert.deepEqual(lines(299/532),tall)
 assert.ok(lines(16/9).length<tall.length)
 const max=.8*(9/16)/.06
 assert.ok(TextStyle.layout(l,9/16).lines.every(x=>x.w<=max))
 // The largest keyframe decides, so the lines do not jump while the text grows.
 assert.deepEqual(TextStyle.layout({...l,scale:.01,keys:[{t:0,scale:.02},{t:1,scale:.06}]},9/16).lines.map(x=>x.text),tall)
 const long=TextStyle.layout(layer({text:'A'.repeat(60),scale:.2,wrap:.5}),9/16).lines
 assert.ok(long.length>1&&long.map(x=>x.text).join('')==='A'.repeat(60))
 assert.deepEqual(TextStyle.layout(layer({text:'đỗ thị ớt\nươn ẩm',upper:true}),1).lines.map(x=>x.text),['ĐỖ THỊ ỚT','ƯƠN ẨM'])
 // Decomposed input measures the same as composed input.
 assert.equal(TextStyle.layout(layer({text:'Tiếng Việt'.normalize('NFD')}),1).width,TextStyle.layout(layer({text:'Tiếng Việt'}),1).width)
})

test('emoji are left out, commands stay text and thin fonts fall back for Vietnamese',async()=>{
 const l=layer({text:'Vui 😀❤️👨‍👩‍👧 quá © ♥ 100% "a" \\N {\\b0}',color:'#ffffff'})
 assert.equal(TextStyle.hasEmoji(l.text),true);assert.equal(TextStyle.hasEmoji('© ♥ 100%'),false)
 assert.equal(TextStyle.layout(l,16/9).lines[0].text,'Vui  quá © ♥ 100% "a" \\N {\\b0}')
 const {script}=TextStyle.ass(l,{w:W,h:H,fps,d:1})
 assert.ok(script.includes('\\\u2060N \\{\\\u2060b0\\}'))
 assert.equal(TextStyle.used(layer({font:'impact',text:'HELLO café'})),'impact')
 assert.equal(TextStyle.used(layer({font:'impact',text:'Chào bạn nhé, ở lại'})),'arial')
 assert.equal(TextStyle.used(layer({font:'tahoma',text:'ở lại'})),'tahoma')
 // Braces and backslashes are drawn instead of being swallowed as commands.
 const [plain]=await render(layer({text:'ab',color:'#ffffff',scale:.12}),[0]),[braces]=await render(layer({text:'a{\\b0}b',color:'#ffffff',scale:.12}),[0])
 assert.ok(find(braces,white).x1-find(braces,white).x0>find(plain,white).x1-find(plain,white).x0+30)
})

test('colour, outline, see-through box and gradient reach the picture',async()=>{
 const [color]=await render(layer({text:'MÀU',color:'#ff0000',shade:0}),[.5])
 assert.ok(find(color,red).n>300&&find(color,white).n===0)
 const [plain]=await render(layer({text:'IIII',color:'#ffffff',shade:0}),[.5]),[stroked]=await render(layer({text:'IIII',stroke:{w:1,color:'#00ff00'},shade:0}),[.5])
 assert.equal(find(plain,green).n,0)
 assert.ok(find(stroked,green).n>200&&find(stroked,white).n>.8*find(plain,white).n)
 // Half black over navy gives half navy, whatever the FFmpeg version does with alpha.
 const [boxed]=await render(layer({text:'a   a',box:{color:'#000000',opacity:.5,pad:.4},shade:0}),[.5])
 near(at(boxed,W/2,H/2),[0,0,64])
 near(at(boxed,4,4),blue,4)
 const [grad]=await render(layer({text:'HHHH',color:'#ff0000',gradient:'#00ff00',scale:.3,shade:0}),[.5])
 const hot=find(grad,(r,g)=>r>150&&g<100),cold=find(grad,(r,g)=>g>150&&r<100)
 assert.ok(hot.n>50&&cold.n>50&&hot.y0<cold.y0&&hot.y1<cold.y1)
 const [glow]=await render(layer({text:'O',glow:'#00ff00',scale:.3,shade:0}),[.5])
 assert.ok(ink(glow).x1-ink(glow).x0>find(glow,white).x1-find(glow,white).x0+10)
})

test('lines wrap and align in the export',async()=>{
 const l=layer({text:'một hai ba bốn năm sáu bảy tám chín mười',scale:.12,color:'#ffffff'})
 const [one]=await render(l,[0]),[many]=await render({...l,wrap:.6},[0])
 assert.ok(find(many,white).y1-find(many,white).y0>3*(find(one,white).y1-find(one,white).y0))
 assert.ok(find(many,white).x0>=W*.2-4&&find(many,white).x1<=W*.8+4)
 const rows=async align=>{
  const [f]=await render(layer({text:'I\nMMMMMM',align,scale:.2,shade:0}),[0])
  return find(f.subarray(0,W*H/2*3),white)
 }
 assert.ok((await rows('left')).x0<(await rows('center')).x0-20&&(await rows('center')).x0<(await rows('right')).x0-20)
})

test('a still style is rendered once and stays for the whole layer',async()=>{
 const l=layer({text:'ĐỨNG',color:'#ff0000'})
 assert.equal(TextStyle.ass(l,{w:W,h:H,fps,d:2}).still,true)
 assert.equal(TextStyle.ass({...l,effect:'wave'},{w:W,h:H,fps,d:2}).still,false)
 const counts=(await render(l,[0,1,59/30])).map(f=>find(f,red).n)
 assert.ok(counts[0]>100&&counts.every(n=>n===counts[0]),counts)
})

test('effects change the picture over time',async()=>{
 const base=layer({text:'MM MM MM',color:'#ffffff',scale:.18})
 const typed=(await render({...base,effect:'typewriter',effectSpeed:.25},[0,.6,1.9])).map(f=>find(f,white).n)
 assert.ok(typed[0]>0&&typed[1]>typed[0]*1.5&&typed[2]>typed[1]*1.5,typed)
 const words=(await render({...base,effect:'words',effectSpeed:.5},[0,.8,1.9])).map(f=>find(f,white))
 assert.ok(words[1].x1>words[0].x1+30&&words[2].x1>words[1].x1+30)
 const spoken=(await render({...base,effect:'karaoke',hot:'#00ff00'},[.1,1,1.9])).map(f=>find(f,green))
 assert.ok(spoken.every(x=>x.n>50))
 assert.ok(spoken[0].x1<spoken[1].x0&&spoken[1].x1<spoken[2].x0)
 const [still]=await render(base,[0])
 const waved=(await render({...base,effect:'wave'},[.25,.6])).map(f=>find(f,white))
 assert.ok(waved.some(x=>x.y0<find(still,white).y0-2),JSON.stringify(waved))
 const [early,late]=(await render({...base,effect:'bounce'},[.02,1.9])).map(f=>find(f,white))
 assert.ok(early.y0<late.y0-8&&early.x1<late.x1-30)
 near([late.x0,late.x1,late.y0,late.y1],[find(still,white).x0,find(still,white).x1,find(still,white).y0,find(still,white).y1],2)
})

test('keyframed size grows the styled text, and rotation and fade still apply',async()=>{
 const l=layer({text:'TO',color:'#ffffff',keys:[{t:0,scale:.1},{t:2,scale:.3,ease:''}]})
 const sizes=(await render(l,[0,1,1.9])).map(f=>find(f,white)).map(x=>x.y1-x.y0)
 assert.ok(sizes[1]>sizes[0]*1.6&&sizes[2]>sizes[1]*1.2,sizes)
 const [turned]=(await render(layer({text:'IIIIIIII',color:'#ffffff',rotation:90}),[.5])),box=find(turned,white)
 assert.ok(box.y1-box.y0>3*(box.x1-box.x0))
 const faded=(await render(layer({color:'#ffffff',transition:'fade'}),[0,1])).map(f=>find(f,white).n)
 assert.ok(faded[0]===0&&faded[1]>100)
})

test('a long wave is drawn once and repeated, with a size that changes over time',async()=>{
 const l=layer({text:'MM MM',color:'#ffffff',effect:'wave',scale:.15,duration:9})
 const [a,b,c]=await render(l,[.25,3.25,8.25],9),box=f=>{const x=find(f,white);return [x.x0,x.x1,x.y0,x.y1]}
 assert.deepEqual([box(b),box(c)],[box(a),box(a)])
 assert.notDeepEqual(box((await render(l,[8.6],9))[0]),box(a))
 const grown=await render({...l,keys:[{t:0,scale:.05},{t:8,scale:.15}]},[1,8.25],9),width=f=>box(f)[1]-box(f)[0]
 near([width(grown[1])],[width(a)],2)
 near([width(grown[0])/width(a)],[.0625/.15],.05)
 for(const [effect,speed] of [['wave',1],['wave',.37],['karaoke',1],['typewriter',.25],['words',4],['bounce',1],['bounce',.25]]){
  const started=performance.now(),out=TextStyle.ass({...l,text:Array(100).fill('chữ').join(' '),duration:1800,effect,effectSpeed:speed,gradient:'#ff0000',glow:'#00ff00'},{w:1280,h:720,fps:60,d:1800})
  const time=performance.now()-started
  assert.ok(out.script.length<1e8&&time<15000,effect+' '+speed+': '+Math.round(time)+' ms, '+out.script.length)
  if(process.env.LUMA_TEST_VERBOSE)console.log(effect,speed,Math.round(time)+' ms',(out.script.length/1e6).toFixed(1)+' MB',out.cycle)
 }
})

test('every ready-made style exports through the real render task',async()=>{
 const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(tmp,'home-'))
 const {media,ff,task,probe}=require('../src/server/engine.cjs')
 const id=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','color=0x000080:s=320x180:r=30','-t','1','-c:v','libx264',media(id)])
 assert.equal(TextStyle.presets.length,24)
 const layers=TextStyle.presets.map((p,i)=>layer({kind:i%2?'subtitle':'text',text:'Đặng 100% "ổn"\n{a} \\b',duration:1,scale:.06,y:.1+i%14*.06,...p.look}))
 layers.push(layer({text:'😀',font:'comic',duration:1}),layer({text:'',effect:'karaoke',duration:1}),layer({text:'x'.repeat(3000),effect:'wave',duration:1}))
 const names=await task({mode:'merge',clips:[{id,start:0,end:1,volume:1}],opt:{multitrack:true,layers,resolution:720,fps:30}},{gpu:false})
 const file=path.join(home,'Renders',names[0]),info=await probe(file)
 assert.equal(info.w,1280);assert.ok(Math.abs(info.len-1)<.1)
 await ff(['-ss','0.5','-i',file,'-frames:v','1','-pix_fmt','gray','-f','rawvideo','frame.raw'],home)
 assert.ok(fs.readFileSync(path.join(home,'frame.raw')).filter(v=>v>200).length>3000)
})

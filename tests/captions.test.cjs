'use strict'
// Styled captions and headline, subtitle files and line editing. The render test uses real FFmpeg.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto')
const CaptionStyle=require('../src/shared/captionstyle.js'),CaptionLines=require('../src/shared/caplines.js')
const Auto=require('../src/shared/auto.js'),channels=require('../src/server/channels.cjs')
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'luma-captions-'))
const home=process.env.LUMACUT_TEST_HOME=path.join(tmp,'home')
const {captions,task,media,ff,probe}=require('../src/server/engine.cjs')
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true,maxRetries:3}))
const near=(a,b,limit=.02)=>assert.ok(Math.abs(a-b)<=limit,a+' khác '+b)

test('a project without its own style writes the same script as before',()=>{
 const clip={start:0,end:4,title:'Tiêu đề {x}\\n',headlineSeconds:2,lines:[{s:.5,e:1.5,t:'Xin chào các bạn nhé hôm nay',times:[.5,.7,.9,1,1.1,1.2,1.3]},{s:2,e:5,t:'đường {dài}'}]}
 // Written by the code from before styles existed.
 const before=[
  "[Script Info]\nScriptType: v4.00+\nPlayResX: 720\nPlayResY: 1280\nWrapStyle: 0\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Sub,Arial,37,&H00FFFFFF,&H00FFFFFF,&H00141414,&H80000000,-1,0,0,0,100,100,0,0,1,2,1,2,28,28,102,1\nStyle: Title,Arial,48,&H00FFFFFF,&H00FFFFFF,&H00141414,&H80000000,-1,0,0,0,100,100,0,0,1,2,1,8,28,28,102,1\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:00.00,0:00:02.00,Title,,0,0,0,,Tiêu đề  x  n\nDialogue: 0,0:00:00.50,0:00:01.50,Sub,,0,0,0,,Xin chào các bạn nhé hôm nay\nDialogue: 0,0:00:02.00,0:00:04.00,Sub,,0,0,0,,đường  dài \n",
  "[Script Info]\nScriptType: v4.00+\nPlayResX: 720\nPlayResY: 1280\nWrapStyle: 0\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Sub,Arial,37,&H00FFFFFF,&H00FFFFFF,&H00141414,&H80000000,-1,0,0,0,100,100,0,0,1,2,1,2,28,28,102,1\nStyle: Title,Arial,48,&H00FFFFFF,&H00FFFFFF,&H00141414,&H80000000,-1,0,0,0,100,100,0,0,1,2,1,8,28,28,102,1\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:00.00,0:00:02.00,Title,,0,0,0,,Tiêu đề  x  n\nDialogue: 0,0:00:00.50,0:00:00.70,Sub,,0,0,0,,{\\1c&H39DAFF&}Xin{\\1c&HFFFFFF&} chào các bạn nhé\nDialogue: 0,0:00:00.70,0:00:00.90,Sub,,0,0,0,,Xin {\\1c&H39DAFF&}chào{\\1c&HFFFFFF&} các bạn nhé\nDialogue: 0,0:00:00.90,0:00:01.00,Sub,,0,0,0,,Xin chào {\\1c&H39DAFF&}các{\\1c&HFFFFFF&} bạn nhé\nDialogue: 0,0:00:01.00,0:00:01.10,Sub,,0,0,0,,Xin chào các {\\1c&H39DAFF&}bạn{\\1c&HFFFFFF&} nhé\nDialogue: 0,0:00:01.10,0:00:01.20,Sub,,0,0,0,,Xin chào các bạn {\\1c&H39DAFF&}nhé{\\1c&HFFFFFF&}\nDialogue: 0,0:00:01.20,0:00:01.30,Sub,,0,0,0,,{\\1c&H39DAFF&}hôm{\\1c&HFFFFFF&} nay\nDialogue: 0,0:00:01.30,0:00:01.50,Sub,,0,0,0,,hôm {\\1c&H39DAFF&}nay{\\1c&HFFFFFF&}\nDialogue: 0,0:00:02.00,0:00:03.50,Sub,,0,0,0,,{\\1c&H39DAFF&}đường{\\1c&HFFFFFF&} dài\nDialogue: 0,0:00:03.50,0:00:04.00,Sub,,0,0,0,,đường {\\1c&H39DAFF&}dài{\\1c&HFFFFFF&}\n"
 ]
 for(const [i,karaoke] of [undefined,'gold'].entries())for(const opt of [undefined,{},{subs:true,captionStyle:''},{captions:null,titles:null}]){
  const fonts=[]
  // The matrix keeps the colours of the script as they are in FFmpeg 8.0; others take no notice of it.
  assert.equal(captions({...clip,karaoke},720,1280,opt,fonts).replace('YCbCr Matrix: None\n',''),before[i])
  assert.deepEqual(fonts,[])
 }
})

test('project values are clamped and nothing unknown reaches the script',()=>{
 const bad={preset:'x',font:'../../etc',size:99,color:'red;drop',hot:5,stroke:{w:-3,color:'#zzzzzz'},box:{opacity:'7',color:'x'},position:'left',offset:9,words:40,effect:'constructor',upper:'yes'}
 const s=CaptionStyle.style(bad)
 assert.deepEqual([s.font,s.size,s.color,s.stroke.w,s.stroke.color,s.box.opacity,s.position,s.offset,s.words,s.effect,s.upper],['arial',.14,'#ffffff',0,'#000000',1,'bottom',.3,8,'',false])
 assert.equal(CaptionStyle.from({captionStyle:'nope'}),null)
 assert.equal(CaptionStyle.from({captionStyle:'punch'}).words,3)
 assert.equal(CaptionStyle.titles({color:'}{\\p1',background:'url(x)',seconds:-4}).color,'#ffffff')
 assert.deepEqual(CaptionStyle.handover({subs:true,captionStyle:''}),{})
 assert.deepEqual(CaptionStyle.handover({subs:false,captionStyle:'news'}),{})
 assert.equal(CaptionStyle.handover({subs:true,captionStyle:'news'}).captions.box.color,'#d90429')
 const news={subs:true,captionStyle:'news'}
 assert.deepEqual(CaptionStyle.handover(news,{clips:[{}],opt:{captions:{font:'georgia'}}}),{},'the timeline keeps its own style')
 assert.ok(CaptionStyle.handover(news,{clips:[],opt:{captions:{font:'georgia'}}}).captions)
 assert.ok(CaptionStyle.handover(news,{clips:[{}],opt:{}}).captions)
 assert.equal(channels.variant({},{platform:'tiktok',overrides:{captionStyle:'punch'}}).captionStyle,'punch')
 assert.throws(()=>channels.variant({},{platform:'tiktok',overrides:{captionStyle:'x'}}),/captionStyle/)
 for(const p of CaptionStyle.presets)assert.equal(CaptionStyle.font(p.look.font||'arial',['Đường ở Đà Lạt ẩm ướt']),p.look.font||'arial')
 assert.equal(CaptionStyle.font('impact',['Hello','Đường ướt']),'arial')
 assert.equal(CaptionStyle.font('impact',['Hello']),'impact')
})

test('cues keep the lines or cut them into short groups timed by their words',()=>{
 const lines=[{s:0,e:3.5,t:'một hai ba bốn năm sáu bảy',times:[0,.5,1,1.5,2,2.5,3]},{s:3,e:5,t:'😀 tám chín'}]
 const look=CaptionStyle.style({words:3})
 assert.deepEqual(CaptionStyle.cues(lines[0],look).map(c=>[c.s,c.e,c.words.map(w=>w.word).join(' ')]),[[0,1,'một hai'],[1,2,'ba bốn'],[2,3.5,'năm sáu bảy']])
 const shown=CaptionStyle.sequence(lines,look)
 // The next line takes over where it starts, and emoji are not words.
 assert.deepEqual(shown.map(x=>[x.s,x.e,x.words.join(' ')]).slice(2),[[2,3,'năm sáu bảy'],[shown[3].s,5,'tám chín']])
 assert.equal(CaptionStyle.sequence(lines,CaptionStyle.style({})).length,2)
 const hot=CaptionStyle.sequence(lines.slice(0,1),CaptionStyle.style({effect:'highlight'}))
 assert.deepEqual(hot.map(x=>[x.s,x.hot]),[[0,0],[.5,1],[1,2],[1.5,3],[2,4],[2.5,5],[3,6]])
 assert.deepEqual(CaptionStyle.sequence(lines.slice(0,1),CaptionStyle.style({effect:'word',words:5})).map(x=>x.words.join()),['một','hai','ba','bốn','năm','sáu','bảy'])
 const pop=CaptionStyle.style({effect:'pop'})
 assert.deepEqual(CaptionStyle.sequence(lines.slice(0,1),pop).map(x=>x.scale),[.6,.85,1.12,1.06,1])
 assert.equal(CaptionStyle.at(lines,pop,.05).scale,.85)
 assert.equal(CaptionStyle.at(lines,look,1.2).words.join(' '),'ba bốn')
 assert.equal(CaptionStyle.at(lines,look,5),null)
 // at() and sequence() are the same picture at every moment.
 for(const style of [look,pop,CaptionStyle.style({effect:'highlight',words:2})]){
  const all=CaptionStyle.sequence(lines,style)
  for(let t=0;t<5.2;t+=.013)assert.deepEqual(CaptionStyle.at(lines,style,t),all.find(x=>x.s<=t&&t<x.e)||null,'t='+t)
 }
})

test('the block stays inside the frame in every shape, also with tall Vietnamese letters',()=>{
 const text='Ẩm ướt, Ổn định và Ửng đỏ suốt cả buổi chiều ở ngoại ô thành phố Đà Nẵng'.split(' ')
 for(const [w,h] of [[720,1280],[1280,720],[720,720],[1680,720]])for(const preset of CaptionStyle.ids)for(const position of ['top','middle','bottom'])for(const offset of [-.3,.3]){
  const look={...CaptionStyle.preset(preset),position,offset,size:.14},x=CaptionStyle.scene(text,-1,look,w,h)
  const half=x.look.height/2*x.em
  assert.ok(x.look.width*x.em<=w*.9+1,'width '+preset)
  if(half*2<h)assert.ok(x.y-half>=-1&&x.y+half<=h+1,'height '+preset+' '+position+' '+w+'x'+h)
 }
 const cut=CaptionStyle.scene(['nghiêng','a'.repeat(80),'cuối'],1,CaptionStyle.style({size:.14}),720,1280)
 // A word cut across lines stays coloured as a whole.
 assert.equal(cut.items.flatMap(i=>i.runs).filter(r=>r.hot).map(r=>r.text).join(''),'a'.repeat(80))
})

test('SRT and VTT files are read whatever their encoding and layout',()=>{
 const text='1\r\n00:00:04,000 --> 00:00:05,500\r\n<i>Đường</i> {\\an8}dài\r\nquá &amp; xa\r\n\r\n2\r\n00:00:01,000 --> 00:00:04,500\r\nTrước\r\n3\r\n00:00:06,000 --> 00:00:06,000\r\nrỗng\r\n\r\n4\r\n00:00:0x --> 00:00:09,000\r\nhỏng\r\n'
 const expected=[{s:1,e:4,t:'Trước'},{s:4,e:5.5,t:'Đường dài quá & xa'}]
 const utf16=Buffer.from('\uFEFF'+text,'utf16le')
 for(const bytes of [Buffer.from(text),Buffer.from('\uFEFF'+text),utf16,Buffer.from(utf16).swap16()]){
  const read=CaptionLines.parse(CaptionLines.decode(bytes))
  assert.deepEqual(read,{cues:expected,skipped:2})
 }
 const vtt='WEBVTT - tiêu đề\n\nNOTE ghi chú\n\nSTYLE\n::cue{}\n\nc1\n00:01.5 --> 00:02.000 align:start position:0%\n<v Lan><00:01.600><c.a>xin</c> chào\n\n01:00:00.000 --> 01:00:01.000\nmột\n\n01:00:00.000 --> 01:00:02.000\nhai\n'
 assert.deepEqual(CaptionLines.parse(vtt),{cues:[{s:1.5,e:2,t:'xin chào'},{s:3600,e:3602,t:'một hai'}],skipped:0})
 assert.throws(()=>CaptionLines.decode(Buffer.from([0x78,0xf0,0x20,0xe1])),/UTF-8/)
 const rows=[{s:1.5,e:3661.25,t:'a < b & c'}]
 assert.equal(CaptionLines.write(rows,'srt'),'\uFEFF1\r\n00:00:01,500 --> 01:01:01,250\r\na < b & c\r\n')
 assert.equal(CaptionLines.write(rows,'vtt'),'WEBVTT\r\n\r\n1\r\n00:00:01.500 --> 01:01:01.250\r\na &lt; b &amp; c\r\n')
 assert.equal(CaptionLines.write(rows,'txt'),'\uFEFFa < b & c\r\n')
 assert.deepEqual(CaptionLines.parse(CaptionLines.write(rows,'vtt')).cues,rows)
})

test('a damaged subtitle file is read in reasonable time',()=>{
 const started=Date.now()
 for(const bad of ['{\\','<b','&','<'])CaptionLines.parse('1\n00:00:01,000 --> 00:00:02,000\n'+bad.repeat(1e6)+'\n')
 assert.ok(Date.now()-started<5000,Date.now()-started+' ms')
 assert.equal(CaptionLines.parse('1\n00:00:01,000 --> 00:00:02,000\n{\\an8\\pos(1,2)}Chào {bạn} <i>nhé</i>\n').cues[0].t,'Chào {bạn} nhé')
})
test('imported times come back to the right source moments through speed, removed gaps and clip order',()=>{
 // The second source part comes first; one clip is twice as fast and has a removed silence.
 const clips=[{start:20,end:26,speed:2,auto:{silence:true,pauseSec:.5},quiet:[[22,24]],lines:[]},{start:3,end:8,lines:[]}]
 const plans=clips.map((c,i)=>Auto.plan(c,c.auto||{},i))
 assert.equal(plans[0].gaps.length,1)
 const first=plans[0].length
 const cues=[{s:.2,e:1.6,t:'một hai ba bốn năm sáu'},{s:first-.5,e:first+.5,t:'trước cắt sau cắt'},{s:first+1,e:first+2,t:'đoạn hai'},{s:first+9,e:first+10,t:'ngoài video'}]
 const out=CaptionLines.toClips(cues,clips,plans)
 assert.deepEqual([out.used,out.skipped],[3,1])
 assert.deepEqual(out.lines.map(l=>l.map(x=>x.t)),[['một hai ba bốn năm sáu','trước cắt'],['sau cắt','đoạn hai']])
 // Forward again through the plan the renderer uses.
 const back=CaptionLines.rows(clips.map((c,i)=>Auto.plan({...c,lines:out.lines[i]},c.auto||{},i)))
 assert.deepEqual(back.map(x=>x.t),['một hai ba bốn năm sáu','trước cắt','sau cắt','đoạn hai'])
 for(const [row,s,e] of [[back[0],.2,1.6],[back[1],first-.5,first],[back[2],first,first+.5],[back[3],first+1,first+2]]){near(row.s,s,.05);near(row.e,e,.05)}
 // The line across the silence names its words' times, so none of them falls into the removed part.
 assert.equal(out.lines[0][0].times.length,6)
 assert.ok(out.lines[0][0].times.every(t=>t<=22.11||t>=23.86),out.lines[0][0].times.join())
 assert.equal(out.lines[1][1].s,4)
})

test('edits of a line keep its word times consistent',()=>{
 const line={s:1,e:3,t:'một hai ba',times:[1,1.5,2.5]}
 const same={...line,times:[...line.times]};CaptionLines.retext(same,'Một hai bốn');assert.deepEqual(same.times,[1,1.5,2.5])
 CaptionLines.retext(same,'một hai');assert.equal(same.times,undefined)
 assert.deepEqual(CaptionLines.split(line,8),[{s:1,e:2.5,t:'một hai',times:[1,1.5]},{s:2.5,e:3,t:'ba',times:[2.5]}])
 assert.equal(CaptionLines.split(line,0),null)
 assert.equal(CaptionLines.split({s:0,e:1,t:'một'},1),null)
 const [a,b]=CaptionLines.split(line,4)
 assert.deepEqual(CaptionLines.merge(a,b),line)
 assert.deepEqual(CaptionLines.merge({s:0,e:1,t:'a'},{s:1,e:2,t:'b'}),{s:0,e:2,t:'a b'})
 const moved={...line,times:[1,1.5,2.5]};CaptionLines.retime(moved,1.2,3);assert.deepEqual(moved.times,[1.2,1.5,2.5])
 CaptionLines.retime(moved,1.2,2);assert.equal(moved.times,undefined)
 const found=CaptionLines.replace([line,{s:4,e:5,t:'Ba (mươi)'},{s:6,e:7,t:'ba'}],'BA','bốn năm')
 assert.equal(found.total,3)
 assert.deepEqual(found.lines.map(x=>[x.t,x.times]),[['một hai bốn năm',undefined],['bốn năm (mươi)',undefined],['bốn năm',undefined]])
 assert.equal(line.t,'một hai ba')
 assert.deepEqual(CaptionLines.replace([line],'ba','').lines.map(x=>x.t),['một hai'])
 assert.equal(CaptionLines.replace([{s:0,e:1,t:'(a)'}],'(a)','$&').lines[0].t,'$&')
})

test('the export draws the chosen captions and headline',async()=>{
 const id=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','color=0x101010:s=320x180:r=30','-f','lavfi','-i','sine=frequency=300','-t','2','-c:v','libx264','-c:a','aac',media(id)])
 const clip={id,start:0,end:2,volume:1,title:'Đà Lạt',lines:[{s:.2,e:1.2,t:'đường lên Đà Lạt',times:[.2,.4,.6,.8]}]}
 const render=async(opt,clips=[clip])=>path.join(home,'Renders',(await task({mode:'merge',clips:structuredClone(clips),opt:{ratio:'16:9',resolution:480,...opt}},{gpu:false}))[0])
 // Rows and columns of the pixels near a colour, as shares of the frame.
 async function find(file,t,[r,g,b]){
  await ff(['-ss',String(t),'-i',file,'-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','frame.raw'],home)
  const raw=fs.readFileSync(path.join(home,'frame.raw')),{w,h}=await probe(file),xs=[],ys=[]
  for(let i=0;i<w*h;i++)if(Math.abs(raw[3*i]-r)+Math.abs(raw[3*i+1]-g)+Math.abs(raw[3*i+2]-b)<90){xs.push(i%w/w);ys.push(Math.floor(i/w)/h)}
  return {n:xs.length,left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...ys),bottom:Math.max(...ys)}
 }
 const red=[217,4,41],yellow=[255,225,53],green=[0,160,64]
 // News label at the bottom, a headline on green at the top for one second.
 const news=await render({captions:{preset:'news'},titles:{background:'#00a040',seconds:1}})
 const box=await find(news,.5,red)
 assert.ok(box.n>1500&&box.top>.7&&box.bottom<.93,JSON.stringify(box))
 near((box.left+box.right)/2,.5)
 assert.equal((await find(news,1.6,red)).n,0)
 const head=await find(news,.5,green)
 assert.ok(head.n>500&&head.bottom<.25,JSON.stringify(head))
 assert.equal((await find(news,1.5,green)).n,0)
 // The coloured word moves along the line, and only one word is coloured at a time.
 const hot=await render({captionStyle:'punch'},[{...clip,title:''}])
 const first=await find(hot,.3,yellow),third=await find(hot,.7,yellow)
 assert.ok(first.n>100&&third.n>100&&third.left>first.left+.05,JSON.stringify([first,third]))
 // One word at a time is much narrower than the whole line.
 const white=[255,255,255]
 const line=await find(await render({captions:{preset:'outline'}},[{...clip,title:''}]),.5,white)
 const word=await find(await render({captions:{preset:'outline',effect:'word'}},[{...clip,title:''}]),.5,white)
 assert.ok(word.right-word.left<(line.right-line.left)/2,JSON.stringify([word,line]))
 // Every clip of a joined video gets its captions, also next to a transition and in the top position.
 const two=[{...clip,title:'',trans:{type:'fade',duration:.4}},{...clip,title:''}]
 const joined=await render({captions:{preset:'news',position:'top',offset:0}},two)
 for(const t of [.5,2.8]){const x=await find(joined,t,red);assert.ok(x.n>1500&&x.bottom<.3,t+' '+JSON.stringify(x))}
 // A font without Vietnamese letters is replaced by Arial for the whole clip.
 const fonts=[]
 assert.match(captions({...clip,title:''},854,480,{captions:{font:'impact'}},fonts),/Style: Cap,Arial,/)
 assert.ok(fonts.every(f=>f.font==='arial'))
})

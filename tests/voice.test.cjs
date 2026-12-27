'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),p=require('node:path')
// Voices made on this computer do not count here.
const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(p.join(os.tmpdir(),'luma-voices-'))
test.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))
const Voice=require('../src/server/voice.cjs'),Clone=require('../src/server/voice-clone.cjs')
const {synthesize,voices,known,example}=require('../src/server/voice.cjs'),Text=require('../src/server/voice-text.cjs'),{pick}=require('../src/server/voice-model.cjs')
const {quiet,bursts,wav,folder}=require('../src/server/voice-worker.cjs'),needs=require('./needs.cjs')
const reader=Text.reader(folder)

test('skip empty text or cancelled speech before starting',async()=>{
 await assert.rejects(synthesize('   '),/nội dung/)
 await assert.rejects(synthesize('Đọc câu này.',null,null,{cancel:true}),/hủy/)
})
test('25 voices from three regions, each with an example, and unknown names give the first',()=>{
 assert.equal(voices().length,25)
 assert.equal(new Set(voices().map(v=>v.id)).size,25)
 for(const region of ['Bắc','Trung','Nam'])for(const gender of ['male','female'])assert.ok(voices().some(v=>v.region===region&&v.gender===gender),region+gender)
 for(const v of voices()){assert.ok(fs.statSync(example(v.id)).size>9000);assert.equal('speaker' in v,false)}
 for(const bad of ['../voices','toString',undefined,7]){assert.equal(known(bad),voices()[0].id);assert.equal(example(bad),undefined)}
})
// What sea-g2p 0.13.0 and vieneu 3.9.1 give for the same text.
test('numbers, dates, money, names and English words become the same words and phonemes as in the original',async()=>{
 const r=await reader
 const words=(text,...want)=>assert.deepEqual(Text.pieces(text,r).map(x=>x.text),want)
 words('Giá SP500 hôm nay là 4.200,5 điểm, tăng 3,5% so với ngày 12/11/2026.','giá ét pê năm trăm hôm nay là bốn nghìn hai trăm phẩy năm điểm, tăng ba phẩy năm phần trăm so với ngày mười hai tháng mười một năm hai nghìn không trăm hai mươi sáu.')
 words('Mình vừa mua iPhone 17 Pro Max giá 34.990.000đ, giảm 10% so với tuần trước!','mình vừa mua i phone mười bảy pro max giá ba mươi bốn triệu chín trăm chín mươi nghìn đồng, giảm mười phần trăm so với tuần trước!')
 words('UBND TP.HCM và Bộ GD&ĐT họp ngày 1/5; WHO cảnh báo về COVID-19 (đợt 3)...','uỷ ban nhân dân thành phố hồ chí minh và bộ giáo dục đào tạo họp ngày một tháng năm, vê kép hát ô cảnh báo về covid mười chín, đợt ba.')
 assert.equal(r.phonemes('còn chần chừ gì nữa mà không đặt hàng ngay?'),'kˌɔ2n tʃˈə2n tʃˈy2 zˈi2 nˈyə5 mˌaː2 xˌoŋ ɗˈa6t̪ hˈaː2ŋ ŋˈaj?')
 assert.equal(r.phonemes('chọn video.'),'tʃˈɔ6n vˈɪdɪoʊ.')
 assert.equal(r.phonemes('a\0b'),r.phonemes('ab'))
 // Letters without end neither stop the voice nor lose the rest.
 const start=Date.now(),long=r.phonemes('a'.repeat(5000)+' nhé.')
 assert.ok(Date.now()-start<3000,'took '+(Date.now()-start));assert.ok(long.endsWith(r.phonemes('nhé.')))
})
test('text is cut at sentences, not inside quotes or numbers, with a longer pause between paragraphs',async()=>{
 const r=await reader,pieces=s=>Text.pieces(s,r)
 assert.deepEqual(Text.sentences('Anh hỏi: "Rồi sao? Đến bao giờ?", đúng không? Giá 3.5 triệu. Hết'),['Anh hỏi: "Rồi sao? Đến bao giờ?", đúng không?','Giá 3.5 triệu.','Hết'])
 assert.deepEqual(Text.sentences('Ngoặc (chưa đóng. Vẫn cắt. Đúng.'),['Ngoặc (chưa đóng.','Vẫn cắt.','Đúng.'])
 // One or two words alone are read together with their neighbour.
 assert.deepEqual(pieces('Bước 1: mở app.\nBước 2: chọn video.\n\nBước 3: bấm nút Export để xuất file MP4 1080p, 60fps.').map(x=>[x.text.slice(0,24),x.pause]),[['bước một, mở app. bước h',.7],['bước ba, bấm nút export ',0]])
 const long=pieces('Đây là một câu rất dài không có dấu ngắt nào cả để thử xem bộ cắt câu có biết tìm chỗ nghỉ hợp lý hay không khi mà người viết cứ viết mãi viết mãi mà quên mất rằng người đọc cũng cần phải thở và người nghe cũng cần thời gian để hiểu cho nên chúng ta phải cắt nó ra thành nhiều phần nhỏ hơn vào năm hai nghìn không trăm ba mươi mốt nhé các bạn của tôi ơi.')
 assert.equal(long.length,2);assert.ok(long[1].text.startsWith('và người nghe'))
 // No words are lost, whatever the length.
 const many=Array.from({length:400},(_,i)=>['mưa','nắng','gió','và','hai','ba mươi'][i*7%6]).join(' ')
 const cut=Text.pack([many]);assert.equal(cut.join(' '),many);assert.ok(cut.every(s=>s.length<=271))
 for(const s of ['','\n \n','...'])assert.ok(pieces(s).every(x=>typeof x.text==='string'))
 assert.deepEqual([Text.longest('ɗˌyə6c.'),Text.syllables('ɹˈeɪdɪˌoʊ'),Text.syllables('kwˈaːɜ')],[13,3,1])
})
test('letters without a space and pages without a full stop are cut before they cost the voice memory',async()=>{
 const r=await reader,end=' và đây là câu cuối cùng.',last=r.phonemes('câu cuối cùng.')
 for(const x of ['a','a-','a.','ha-',"a'",'a’','nghngh','1.','a@','http://a.b/','ạ','😀','中'])for(const text of [x.repeat(3000)+end,(x+' ').repeat(1500)+end]){
  const began=Date.now(),list=Text.pieces(text,r),spoken=list.map(p=>r.phonemes(p.text))
  assert.ok(Date.now()-began<40000,x+' took '+(Date.now()-began));assert.ok(list.every(p=>[...p.text].length<=271),x)
  assert.ok(spoken.at(-1).endsWith(last),x+' ends with '+spoken.at(-1).slice(-60))
 }
 // Ordinary long words stay whole, and nothing is left out where a page is cut.
 for(const s of ['xem tại https://github.com/pnnbao97/VieNeu-TTS/blob/main/README.md?tab=readme-ov-file nhé.','#'+'videohay'.repeat(12)+' nhé.'])assert.equal(Text.pieces(s,r).map(p=>p.text).join(' '),r.close(r.normalize(s)))
 const words=Array.from({length:3000},(_,i)=>['mưa','nắng','gió','đường','biển'][i*7%5]);assert.equal(Text.pieces(words.join(' '),r).map(p=>p.text).join(' ').replace(/[.,]/g,''),words.join(' '))
})
test('codes are drawn from the likely ones, and what was just heard is less likely',()=>{
 const logits=()=>Float32Array.from([1,5,4.9,-3])
 assert.equal(pick(logits(),[],{temperature:0}),1);assert.equal(pick(logits(),[1],{temperature:0}),2)
 assert.equal(pick(logits(),[],{random:()=>0}),1);assert.equal(pick(logits(),[],{random:()=>1-1e-9,share:1}),3)
 assert.equal(pick(logits(),[],{random:()=>.9999,top:2}),2)
})
test('silence at the ends, separate sounds, and the WAV file',()=>{
 const wave=new Float32Array(48000)
 for(const [a,b] of [[9600,19200],[28800,38400]])for(let i=a;i<b;i++)wave[i]=Math.sin(i/20)*.5
 assert.deepEqual(quiet(wave),[9600,9600]);assert.equal(bursts(wave),2);assert.deepEqual(quiet(new Float32Array(960)),[960,960])
 const b=wav([Float32Array.from([0,2,-2]),Float32Array.from([.5])])
 assert.equal(b.length,52);assert.deepEqual([44,46,48,50].map(i=>b.readInt16LE(i)),[0,32767,-32767,16384]);assert.equal(b.readUInt32LE(40),8)
})
test('offline Vietnamese speech creates audible 48 kHz mono PCM, and can be cancelled',{skip:needs(...needs.voice)},async t=>{
 const dir=fs.mkdtempSync(p.join(os.tmpdir(),'voice-test-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}))
 const file=p.join(dir,'read aloud.wav'),seconds=async(text,voice)=>{
  const j={status:'Đọc'}
  await synthesize(text,file,dir,j,voice)
  assert.deepEqual([j.child,j.status],[null,'Đọc'])
  const data=fs.readFileSync(file)
  assert.equal(data.toString('ascii',0,4)+data.toString('ascii',8,12),'RIFFWAVE')
  assert.deepEqual([data.readUInt16LE(22),data.readUInt32LE(24),data.readUInt16LE(34),data.readUInt32LE(40)+44],[1,48000,16,data.length])
  let peak=0
  for(let i=44;i<data.length;i+=2)peak=Math.max(peak,Math.abs(data.readInt16LE(i)))
  assert.ok(peak>2000,'peak '+peak)
  return (data.length-44)/96000
 }
 const time=await seconds('Xin chào, tôi tên là Minh.\nHôm nay là thứ hai.','minh-triet')
 assert.ok(time>2&&time<8,time+' s')
 // One word does not become a sentence.
 const word=await seconds('Được.');assert.ok(word<1.5,word+' s')
 await assert.rejects(synthesize('!!! 😀',file,dir,{}),/nội dung/)
 const j={},work=synthesize('Câu này rất dài và sẽ không được đọc hết. '.repeat(20),file,dir,j)
 setTimeout(()=>{j.cancel=true;j.child.kill()},1500)
 await assert.rejects(work,/Đã hủy/)
 // A new process takes over at once.
 assert.ok(await seconds('Đọc lại từ đầu nhé.')>.5)
})

test('a voice that was made here is listed after the others, can be renamed and removed, and nothing is left of one that failed',t=>{
 const sound=()=>{const file=p.join(home,'example.m4a');fs.writeFileSync(file,'x');return file}
 const data={speaker:[1],codes:[[2]]},dir=p.join(home,'Voices'),id=Voice.add('  Giọng\n của  An ',data,sound())
 assert.deepEqual(voices().slice(25).map(({created,...v})=>v),[{id,name:'Giọng của An',own:true}])
 assert.equal(fs.readFileSync(example(id),'utf8'),'x');assert.equal(known(id),id);assert.equal(known(),'mai-anh')
 for(const name of ['',' ','a'.repeat(61),null])assert.throws(()=>Voice.add(name,data,sound()),/tên giọng/)
 assert.throws(()=>Voice.add('Hỏng',data,p.join(home,'none')),/ENOENT/)
 // A file that another program holds, as on Windows: neither a new voice nor one that is deleted leaves its data behind.
 const rename=fs.renameSync,held=t.mock.method(fs,'renameSync',(a,b)=>{if(b.endsWith('.json'))throw Object.assign(Error('held'),{code:'EPERM'});rename(a,b)})
 assert.throws(()=>Voice.add('Hỏng',data,sound()),/held/);assert.deepEqual(fs.readdirSync(dir).sort(),[id+'.json',id+'.m4a'])
 assert.throws(()=>Voice.change({action:'rename',id,name:'Bình'}),/held/);held.mock.restore();assert.ok(fs.existsSync(p.join(dir,id+'.json.new')))
 fs.writeFileSync(p.join(dir,id.replace(/^./,x=>x==='0'?'1':'0')+'.json'),'{')
 assert.equal(voices().length,26)
 Voice.change({action:'rename',id,name:'Bình'});assert.equal(voices()[25].name,'Bình')
 assert.deepEqual(JSON.parse(fs.readFileSync(p.join(dir,id+'.json'))).codes,data.codes)
 fs.writeFileSync(p.join(home,'keep.json'),'{"name":"x"}')
 for(const bad of ['mai-anh','../keep','__proto__',undefined])assert.throws(()=>Voice.change({action:'remove',id:bad}),/Không tìm thấy/)
 assert.throws(()=>Voice.change({action:'x',id}),/không hợp lệ/)
 assert.equal(Voice.change({action:'remove',id}).length,25);assert.equal(known(id),'mai-anh');assert.equal(example(id),undefined)
 assert.ok(fs.existsSync(p.join(home,'keep.json')));assert.deepEqual(fs.readdirSync(dir).filter(f=>f.startsWith(id)),[])
})
test('the transform, the bands of loudness, and the part of a sample with speech',()=>{
 const N=30,f=Clone.fourier(N),x=Float64Array.from({length:N},(_,i)=>Math.sin(i*i)),zero=new Float64Array(N),[re,im]=f(x,zero)
 for(let k=0;k<N;k++){let a=0,b=0;for(let i=0;i<N;i++){a+=x[i]*Math.cos(2*Math.PI*i*k/N);b-=x[i]*Math.sin(2*Math.PI*i*k/N)};assert.ok(Math.hypot(a-re[k],b-im[k])<1e-9)}
 f(re,im,1)[0].forEach((v,i)=>assert.ok(Math.abs(v/N-x[i])<1e-9))
 // The second half is a higher tone: around the mean, low bands fall and high bands rise.
 const rows=Clone.bands(Float32Array.from({length:16000},(_,i)=>Math.sin(2*Math.PI*i*(i<8000?300:3000)/16000)*.3)),at=(t,b)=>rows[t*80+b]
 assert.equal(rows.length,98*80);assert.ok(at(10,10)>3&&at(90,10)<-3&&at(10,57)<-3&&at(90,57)>3)
 const R=Clone.RATE,tone=(s,on)=>Float32Array.from({length:s*R},(_,i)=>on(i/R)?Math.sin(i/20)*.4:0),seconds=w=>w.length/R
 assert.equal(seconds(Clone.speech(tone(6,t=>t>=1&&t<5))),4)
 // A long sample ends in the pause at 6.5 s.
 const cut=seconds(Clone.speech(tone(14,t=>t>=1&&t<7.4||t>=7.6)));assert.ok(cut>6.35&&cut<6.65,cut+' s')
 // Noise that never pauses and a few words far apart are not speech.
 assert.deepEqual([()=>true,t=>t<.7||t>5.3,t=>t%.5<.4].map(on=>Clone.spoken(tone(6,on))),[false,false,true])
 assert.equal(Clone.speech(new Float32Array(R)).length,0);assert.equal(Clone.speech(new Float32Array(0)).length,0)
})
test('noise removal gives back a wave that the model leaves as it is, with what the model takes away gone',async()=>{
 class Tensor{constructor(type,data,dims){Object.assign(this,{data,dims})}}
 const wave=Float32Array.from({length:44100},(_,i)=>Math.sin(i/9)*.3+Math.sin(i/2)*.1),net=gain=>({outputNames:['mag','cos','sin'],run:async x=>({...x,mag:{data:x.mag.data.map((v,i)=>v*gain(Math.floor(i/x.mag.dims[2])))}})})
 const same=await Clone.clean(wave,net(()=>1),{Tensor}),low=await Clone.clean(wave,net(k=>k<80?1:0),{Tensor})
 for(let i=1000;i<41000;i++){assert.ok(Math.abs(same[i]-wave[i])<1e-5);assert.ok(Math.abs(low[i]-Math.sin(i/9)*.3)<2e-3,i+' '+low[i])}
})
test('a voice is made from a recording of a person who agreed, sounds like that person and reads aloud',{skip:needs(...needs.clone)},async()=>{
 const {task,media,ff}=require('../src/server/engine.cjs'),id=n=>'00000000-0000-4000-8000-00000000000'+n+'.wav',options={mode:'studio',action:'clone',name:'An',consent:true}
 await ff(['-i',p.join(folder,'samples/minh-triet.m4a'),'-af','adelay=2000','-ac','2',media(id(1))]);await ff(['-f','lavfi','-i','anullsrc','-t','5',media(id(2))])
 await ff(['-f','lavfi','-i','anoisesrc=c=pink:a=0.3:d=6:seed=1',media(id(3))]);await ff(['-i',p.join(folder,'samples/mai-anh.m4a'),'-af',"aselect='lt(t,0.6)',asetpts=N/SR/TB,apad=pad_dur=4.4,aloop=1:size=220500",media(id(4))])
 await assert.rejects(task({...options,id:id(1),consent:'yes'},{}),/xác nhận/)
 await assert.rejects(task({...options,id:id(1),start:99},{}),/ngoài tệp/)
 await assert.rejects(task({...options,id:id(1),start:4},{}),/ít nhất 3 giây/)
 for(const n of [2,3,4])await assert.rejects(task({...options,id:id(n)},{}),/ít nhất 3 giây/)
 const j={},stopped=task({...options,id:id(1)},j);j.cancel=true;await assert.rejects(stopped,/hủy/)
 assert.equal(voices().length,25)
 const made=(await task({...options,id:id(1)},{})).id,data=JSON.parse(fs.readFileSync(p.join(home,'Voices',made+'.json')))
 // As many rows as 3840 samples fit into the speech, and not one more.
 const pcm=p.join(home,'pcm.raw');await ff(['-i',media(id(1)),'-ac','1','-ar',String(Clone.RATE),'-f','f32le',pcm]);const b=fs.readFileSync(pcm)
 assert.equal(data.codes.length,Math.ceil(Clone.speech(new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))).length/Clone.RATE*12.5))
 assert.equal(data.speaker.length,192);assert.ok(data.codes.every(r=>r.length===16&&r.every(c=>Number.isInteger(c)&&c>=0&&c<1024)))
 const like=v=>v.speaker.reduce((n,x,i)=>n+x*data.speaker[i],0)/Math.hypot(...v.speaker)/Math.hypot(...data.speaker)
 const near=JSON.parse(fs.readFileSync(p.join(folder,'voices.json'))).sort((a,b)=>like(b)-like(a));assert.equal(near[0].id,'minh-triet');assert.ok(like(near[0])>.6)
 assert.ok(fs.statSync(example(made)).size>9000)
 const read=await task({mode:'studio',action:'read',text:'Hẹn gặp lại các bạn.',voice:made},{})
 assert.equal(read.voice,made);assert.ok(read.len>.6&&read.len<4,read.len+' s')
})

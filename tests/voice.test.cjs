'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),p=require('node:path')
const {synthesize,voices,known,example}=require('../src/server/voice.cjs'),Text=require('../src/server/voice-text.cjs'),{pick}=require('../src/server/voice-model.cjs')
const {quiet,bursts,wav,folder}=require('../src/server/voice-worker.cjs'),needs=require('./needs.cjs')
const reader=Text.reader(folder)

test('skip empty text or cancelled speech before starting',async()=>{
 await assert.rejects(synthesize('   '),/nội dung/)
 await assert.rejects(synthesize('Đọc câu này.',null,null,{cancel:true}),/hủy/)
})
test('eight voices from three regions, each with an example, and unknown names give the first',()=>{
 assert.equal(voices().length,8)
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

'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),p=require('node:path'),fs=require('node:fs'),os=require('node:os')
const {randomUUID}=require('node:crypto'),Subs=require('../src/shared/subtitles.js'),needs=require('./needs.cjs')
test('bilingual SRT is reversible with milliseconds and CJK',()=>{
 const rows=[{s:0,e:1.125,t:'こんにちは。',vi:'Xin chào.'},{s:1.5,e:4,t:'서울',vi:'Seoul'}]
 assert.deepEqual(Subs.decode(Subs.encode(rows),true),rows)
 assert.throws(()=>Subs.validate(rows.toReversed()),/mốc/i)
 assert.equal(Subs.sentences([{s:0,e:1,t:'This is'},{s:1,e:2,t:'Paris.'}])[0].t,'This is Paris.')
})
test('Vietnamese speech, local summary, selective regeneration, timed audio and bilingual MP4',{skip:needs(...needs.voice,...needs.meaning,'whisper-cli','bin/ggml-base.bin')},async t=>{
 const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(p.join(os.tmpdir(),'luma-dub-'))
 t.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:4}))
 const {task,media,probe,ff,out}=require('../src/server/engine.cjs')
 const id=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','color=c=black:s=640x360:r=30','-f','lavfi','-i','sine=frequency=440','-t','7','-c:v','libx264','-c:a','aac',media(id)])
 const call=(action,options)=>task({mode:'studio',id,action,...options},{})
 const rows=[{s:.5,e:3,t:'Hello, Anna.',vi:'Xin chào bạn An.'},{s:4,e:6.5,t:'Thank you.',vi:'Cảm ơn bạn rất nhiều.'}]
 const script=await call('summary',{rows})
 assert.ok(script.some(x=>x.s===.5&&x.t===rows[0].vi))
 const dubbed=await call('dub',{rows})
 for(const r of dubbed)assert.ok(Math.abs(r.audio.len-(r.e-r.s))<.01)
 const first=dubbed[0].audio.id
 dubbed[0].vi='Xin chào tất cả các bạn.'
 const result=await call('export',{rows:dubbed,dub:true,level:0,subs:'both'})
 assert.notEqual(first,result.rows[0].audio.id)
 assert.equal(result.rows[1].audio.id,dubbed[1].audio.id)
 const file=p.join(out,result.name),m=await probe(file)
 assert.ok(m.video&&m.a&&Math.abs(m.len-7)<.08)
 const again=randomUUID()+'.mp4'
 fs.copyFileSync(file,media(again))
 const recognized=await call('recognize',{id:again,lang:'vi'})
 assert.ok(recognized.length&&recognized.every(r=>r.vi===r.t&&r.s>=0&&r.e<=m.len))
 await ff(['-i',file,'-vn','-ac','1','-ar','8000','-f','s16le','audio.raw'],home)
 const audio=fs.readFileSync(p.join(home,'audio.raw'))
 const rms=(a,b)=>{
  let sum=0
  for(let i=a*8000;i<b*8000;i++)sum+=audio.readInt16LE(2*i)**2
  return Math.sqrt(sum/((b-a)*8000))
 }
 for(const [s,e] of [[0,.4],[3.1,3.9],[6.6,6.9]])assert.ok(rms(s,e)<20)
 for(const [s,e] of [[.5,3],[4,6.5]])assert.ok(rms(s,e)>250)
 for(const [sec,hasText] of [[1,true],[3.5,false],[5,true]]){
  await ff(['-ss',String(sec),'-i',file,'-vf','crop=640:160:0:200','-frames:v','1','-pix_fmt','gray','-f','rawvideo','sub.raw'],home)
  assert.equal(fs.readFileSync(p.join(home,'sub.raw')).some(n=>n>180),hasText)
 }
 if(process.env.LUMA_LISTEN)await ff(['-i',file,'-vn','-ar','24000','-ac','1',process.env.LUMA_LISTEN])
})

test('a line that cannot be read is named, and cancelling is not an error of a line',async t=>{
 const Voice=require('../src/server/voice.cjs'),{processStudio}=require('../src/server/dubbing.cjs'),real=Voice.synthesize
 t.after(()=>Voice.synthesize=real)
 const rows=[{s:0,e:1,t:'a',vi:'Một.',audio:{id:'x',voice:Voice.known(),text:'Một.',duration:1}},{s:1,e:2,t:'b',vi:'你好'}]
 const tools={probe:async()=>({len:3,video:true,a:true}),media:()=>__filename,ff:async()=>{},out:''},dub=j=>processStudio({action:'dub',id:'v',rows:structuredClone(rows)},__dirname,j,tools)
 Voice.synthesize=async()=>{throw Error('Không có chữ nào đọc được trong nội dung này.')}
 await assert.rejects(dub({}),/^Error: Câu 2: Không có chữ/)
 const j={};Voice.synthesize=async()=>{j.cancel=true;throw Error('Đã hủy')}
 await assert.rejects(dub(j),/^Error: Đã hủy$/)
})

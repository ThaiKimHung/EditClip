'use strict'
// Choosing a voice in AI Studio in a real browser against the real service: the list, the example, reading a text,
// and reading a line again with another voice. LUMA_TEST_SHOTS=<folder> also writes screenshots there.
const {tool}=require('../src/server/platform.cjs')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'luma-voice-ui-'))
const shots=process.env.LUMA_TEST_SHOTS,gone=require('./needs.cjs')(...require('./needs.cjs').voice)

async function test(){
 const child=spawn(process.execPath,['src/server/server.cjs','--test'],{cwd:root,env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
 let browser
 try{
  const url=await new Promise((ok,no)=>{child.stdout.once('data',d=>ok(String(d).trim()));child.once('exit',()=>no(Error('Server stopped')))})
  const origin=new URL(url).origin,file=name=>path.join(home,name)
  execFileSync(tool('ffmpeg'),['-v','error','-y','-f','lavfi','-i','color=c=0x304050:s=640x360:r=30:d=6','-f','lavfi','-i','sine=300:d=6','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',file('video.mp4')],{windowsHide:true})
  const post=(route,body)=>fetch(url+route,{method:'POST',headers:{origin},body}),state=async()=>(await fetch(url+'state')).json()
  const video={...await (await post('import/mp4',fs.readFileSync(file('video.mp4')))).json(),name:'video.mp4',enabled:false},data=await state()
  data.assets=[video];data.clips=[{id:video.id,start:0,end:6,title:'',volume:1,fx:'',lines:[]}];data.layers=[]
  data.dubbing={text:'Xin chào các bạn.',lastSource:video.id,sources:[{id:video.id,lang:'vi',rows:[{s:.5,e:3,t:'Xin chào.',vi:'Xin chào.'},{s:3.2,e:5.8,t:'Hẹn gặp lại.',vi:'Hẹn gặp lại các bạn.'}],script:[],level:12,dub:false,mix:'original',subs:'vi'}]}
  assert.ok((await post('save',JSON.stringify(data))).ok)
  assert.equal((await fetch(url+'voices/..%2fvoices')).status,404)
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true,args:['--autoplay-policy=no-user-gesture-required']})
  const page=await browser.newPage({viewport:{width:1366,height:768}}),errors=[]
  page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message))
  const shot=async name=>{if(shots)await page.screenshot({path:path.join(shots,name+'.png')})}
  await page.goto(url);await page.waitForFunction(()=>document.querySelector('#projectSaved').textContent==='Đã lưu')
  const slow=/\/voices(\?|$)/
  // The window is closed and opened again while the list of voices is on its way.
  await page.route(slow,async r=>{await new Promise(ok=>setTimeout(ok,1200));await r.continue()})
  for(let i=0;i<2;i++){await page.click('#openStudio');if(!i)await page.click('#duClose')}
  const list=page.locator('#duSpeaker')
  await page.waitForFunction(()=>document.querySelector('#duSpeaker').options.length===25)
  await page.waitForTimeout(400);assert.equal(await list.locator('option').count(),25)
  await page.unrouteAll({behavior:'wait'})
  assert.deepEqual(await list.locator('optgroup').evaluateAll(x=>x.map(g=>g.label)),['Miền Bắc','Miền Trung','Miền Nam'])
  assert.equal(await list.inputValue(),'mai-anh')
  const saved=()=>page.waitForFunction(()=>document.querySelector('#duSaved').textContent==='Đã lưu')
  await list.selectOption('minh-triet');await saved();assert.equal((await state()).dubbing.speaker,'minh-triet')
  await page.click('#duSample')
  await page.waitForFunction(()=>{const a=document.querySelector('#duAudio');return a.src.endsWith('/voices/minh-triet')&&a.duration>2&&a.currentTime>.2})
  assert.equal(await page.textContent('#duMessage').then(s=>/lỗi/i.test(s)),false)
  // Pressed again and again, or while something else begins to play, it is no error.
  await page.evaluate(id=>{project.dubbing.voice={id,name:'x'};document.querySelector('#duReplay').disabled=false;for(const b of ['duReplay','duSample','duSample','duReplay','duSample'])document.querySelector('#'+b).click();delete project.dubbing.voice},video.id)
  await page.waitForFunction(()=>{const a=document.querySelector('#duAudio');return a.src.endsWith('/voices/minh-triet')&&a.currentTime>.1})
  assert.doesNotMatch(await page.textContent('#duMessage'),/chưa cho phát|lỗi/i)
  await shot('voice-lines')
  await page.click('#duTabScript');assert.equal(await page.locator('#duVoices').isVisible(),false)
  await page.click('#duTabVoice');assert.ok(await page.locator('#duVoices').isVisible());await shot('voice-text')
  if(gone)console.log('Not read aloud: '+gone)
  else{
   const done=()=>page.waitForFunction(()=>/Đã xong/.test(document.querySelector('#duMessage').textContent)||/lỗi|Thiếu|Không/.test(document.querySelector('#duMessage').textContent),null,{timeout:120000})
   const run=async button=>{await page.evaluate(()=>document.querySelector('#duMessage').textContent='');await page.click(button);await done();assert.match(await page.textContent('#duMessage'),/Đã xong/);return (await state()).dubbing}
   let d=await run('#duRead');assert.equal(d.voice.voice,'minh-triet');assert.ok(d.voice.len>.6&&d.voice.len<4,'length '+d.voice.len)
   await page.click('#duTabLines')
   d=await run('#duGenerate');const first=d.sources[0].rows.map(r=>r.audio)
   assert.ok(first.every(a=>a.voice==='minh-triet'))
   // Another voice: one line alone, which an export keeps, then all of them.
   await list.selectOption('mai-anh');await saved()
   d=await run('.du-cue:nth-child(2) button:text("Đọc lại")')
   assert.deepEqual(d.sources[0].rows.map(r=>r.audio.voice),['minh-triet','mai-anh'])
   await page.check('#duDub');await page.click('#duExport')
   await page.waitForSelector('#duExportDialog[open]',{timeout:120000});await page.click('#duExportDialog button')
   assert.deepEqual((await state()).dubbing.sources[0].rows.map(r=>r.audio.voice),['minh-triet','mai-anh'])
   d=await run('#duGenerate');assert.deepEqual(d.sources[0].rows.map(r=>r.audio.voice),['mai-anh','mai-anh'])
   await page.reload();await page.click('#openStudio');await page.waitForFunction(()=>document.querySelector('#duSpeaker').value==='mai-anh')
   const lacks=require('./needs.cjs')(...require('./needs.cjs').clone)
   if(lacks)console.log('No voice made: '+lacks)
   else{
    // A voice from a recording: what is missing is said, the voice is chosen, reads, keeps its name in English, and goes.
    const says=text=>page.waitForFunction(t=>document.querySelector('#duMakerState').textContent.includes(t),text),kept=page.locator('#duRename')
    assert.equal(await kept.isVisible(),false)
    await page.click('#duTabVoice');await page.click('#duClone');assert.equal(await page.locator('#duFrom option').first().textContent(),'video.mp4')
    await page.setInputFiles('#duFromInput',path.join(root,'ai/voice/vieneu/samples/minh-triet.m4a'))
    await page.waitForFunction(()=>document.querySelector('#duFrom').selectedOptions[0].text==='minh-triet.m4a'&&document.querySelector('#duFromAudio').duration>2)
    await page.click('#duMake');await says('đặt tên');await page.fill('#duNewName','Giọng đọc')
    await page.click('#duMake');await says('xác nhận');await shot('voice-clone');await page.check('#duConsent')
    d=await run('#duMake');const mine=d.speaker;assert.match(mine,/^[0-9a-f-]{36}$/);assert.equal(await list.inputValue(),mine)
    assert.equal(await list.locator('option').count(),26);assert.equal(await list.locator('optgroup').first().getAttribute('label'),'Của bạn')
    await page.click('#duSample');await page.waitForFunction(id=>{const a=document.querySelector('#duAudio');return a.src.endsWith(id)&&a.currentTime>.2},mine);await shot('voice-own')
    d=await run('#duRead');assert.equal(d.voice.voice,mine)
    // The tick is about one sample, and a video that was brought in is in the lists at once.
    await page.click('#duClone');await page.check('#duConsent');await page.setInputFiles('#duFromInput',{name:'talk.mp4',mimeType:'video/mp4',buffer:fs.readFileSync(file('video.mp4'))})
    await page.waitForFunction(()=>document.querySelector('#duFrom').selectedOptions[0].text==='talk.mp4');assert.equal(await page.isChecked('#duConsent'),false)
    assert.deepEqual([await page.locator('#duSource option').count(),await page.locator('#sources .source').count()],[2,2]);assert.equal(await page.inputValue('#duSource'),video.id)
    await page.click('#duMakerClose')
    // A sample without speech makes no voice, and what was filled in is still there.
    await page.click('#duClone');await page.selectOption('#duFrom',{label:'minh-triet.m4a'});await page.fill('#duFromStart','2.5');await page.fill('#duNewName','Ngắn');await page.check('#duConsent');await page.click('#duMake')
    await page.waitForFunction(()=>/ít nhất 3 giây/.test(document.querySelector('#duMessage').textContent)&&!document.querySelector('#duBody').inert)
    await page.click('#duClone');assert.equal(await page.inputValue('#duNewName'),'Ngắn');assert.equal(await page.inputValue('#duFromStart'),'2.5');await page.keyboard.press('Escape')
    assert.ok(await page.locator('#dubDialog').isVisible())
    await page.evaluate(()=>localStorage.setItem('lumacut.lang','en'));await page.reload();await page.click('#openStudio');await page.waitForFunction(id=>document.querySelector('#duSpeaker').value===id,mine)
    assert.equal(await list.locator('option:checked').textContent(),'Giọng đọc');assert.equal(await list.locator('optgroup').first().getAttribute('label'),'Yours');assert.equal(await kept.textContent(),'Rename')
    await page.click('#duClone');await shot('voice-clone-en');await page.click('#duMakerClose')
    await page.evaluate(()=>localStorage.removeItem('lumacut.lang'));await page.reload();await page.click('#openStudio');await page.waitForFunction(id=>document.querySelector('#duSpeaker').value===id,mine)
    page.once('dialog',x=>x.accept('Bình'));await kept.click();await page.waitForFunction(()=>document.querySelector('#duSpeaker').selectedOptions[0]?.text==='Bình'&&!document.querySelector('#duBody').inert)
    page.once('dialog',x=>x.dismiss());await page.click('#duForget');assert.equal(await list.locator('option').count(),26)
    page.once('dialog',x=>x.accept());await page.click('#duForget');await page.waitForFunction(()=>document.querySelector('#duSpeaker').value==='mai-anh'&&!document.querySelector('#duBody').inert)
    assert.equal(await list.locator('option').count(),25);assert.deepEqual(fs.readdirSync(file('Voices')),[]);assert.equal(await kept.isVisible(),false)
    assert.equal((await fetch(url+'voices/'+mine)).status,404)
    await list.selectOption('minh-triet');await saved()
   }
  }
  // Reading before the list is there, or without it, uses the voice of the project.
  await page.route(slow,r=>r.abort());await page.route(/\/run(\?|$)/,r=>{asked=r.request().postDataJSON();return r.fulfill({status:500,body:'{}'})})
  let asked
  await page.reload();await page.click('#openStudio')
  const kept=(await state()).dubbing.speaker
  await page.click('#duTabVoice');await page.fill('#duText','Xin chào.');await page.click('#duRead')
  for(let i=0;i<50&&!asked;i++)await page.waitForTimeout(100)
  assert.equal(asked?.voice,kept,await page.textContent('#duMessage'));assert.ok(kept)
  assert.deepEqual(errors,[])
  console.log('OK: voices')
 }finally{await browser?.close();child.kill();await new Promise(ok=>child.once('exit',ok));fs.rmSync(home,{recursive:true,force:true,maxRetries:4})}
}
test().catch(e=>{console.error(e);process.exitCode=1})

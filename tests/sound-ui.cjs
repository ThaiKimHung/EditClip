'use strict'
// Browser check of the sound panel, the music options and the voice recorder.
// Set LUMA_TEST_SHOT to a folder to keep screenshots.
const {tool}=require('../src/server/platform.cjs')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'luma-sound-ui-'))
const shots=process.env.LUMA_TEST_SHOT
const generate=(...args)=>execFileSync(tool('ffmpeg'),['-v','error','-y',...args],{windowsHide:true})
async function test(){
 const child=spawn(process.execPath,['src/server/server.cjs','--test'],{cwd:root,env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
 let browser
 try{
  const url=await new Promise((ok,no)=>{child.stdout.once('data',d=>ok(String(d).trim()));child.once('exit',()=>no(Error('Server stopped')))})
  const sample=path.join(home,'sample.mp4'),song=path.join(home,'song.wav')
  generate('-f','lavfi','-i','testsrc2=size=320x180:rate=25','-f','lavfi','-i','sine=frequency=300','-t','4','-c:v','libx264','-c:a','aac',sample)
  generate('-f','lavfi','-i','aevalsrc=0.6*sin(2*PI*900*t)*exp(-90*mod(t\\,0.5)):s=44100:d=6',song)
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']})
  const ctx=await browser.newContext({viewport:{width:1366,height:768},permissions:['microphone']})
  const page=await ctx.newPage(),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.setDefaultTimeout(10000)
  const click=s=>page.locator(s).click()
  const shot=async name=>{if(shots)await page.screenshot({path:path.join(shots,name+'.png')})}
  const ready=()=>page.waitForFunction(()=>document.querySelector('#projectSaved').textContent==='Đã lưu')
  const state=async()=>(await fetch(url+'state?pid=default')).json()
  // Saving is asynchronous; wait until the stored project matches.
  async function saved(check,label){
   for(let i=0;i<60;i++){
    const value=await state()
    if(check(value))return value
    await page.waitForTimeout(100)
   }
   assert.fail(label+': '+JSON.stringify(await state()))
  }
  await page.goto(url+'editor?pid=default');await ready()
  await page.setInputFiles('#files',sample)
  await page.waitForSelector('#track .clip')
  assert.ok(await page.isDisabled('#mxFade')&&await page.isDisabled('#mxDuck'),'music options need music')
  await page.setInputFiles('#files',song)
  await page.waitForFunction(()=>!document.querySelector('#mxFade').disabled)

  // Music options: saved, undone and redrawn after a reload.
  await page.fill('#mxFade','1');await page.press('#mxFade','Tab')
  await page.fill('#mxDuck','0.6')
  await page.selectOption('#mxLoudness','-14')
  await saved(d=>d.opt.musicFade===1&&d.opt.duck===.6&&d.opt.loudness===-14,'music options')
  await click('#undo')
  assert.equal(await page.inputValue('#mxLoudness'),'')
  await page.selectOption('#mxLoudness','-16')
  await saved(d=>d.opt.loudness===-16,'loudness')
  await page.reload();await ready()
  await page.waitForFunction(()=>document.querySelector('#mxLoudness').value==='-16')
  assert.equal(await page.inputValue('#mxFade'),'1')
  assert.equal(await page.inputValue('#mxDuck'),'0.6')
  assert.equal(await page.textContent('#mxDuckValue'),'60%')
  await page.locator('#mxLoudness').scrollIntoViewIfNeeded()
  await shot('music')
  // The preview fades the music in.
  await page.waitForFunction(()=>document.querySelector('#v').readyState>=2)
  await click('#play')
  await page.waitForFunction(()=>!bg.paused&&v.currentTime>.1&&v.currentTime<.7)
  const early=await page.evaluate(()=>({volume:bg.volume,time:v.currentTime}))
  assert.ok(Math.abs(early.volume-.18*early.time)<.05,'fading in: '+JSON.stringify(early))
  await page.waitForFunction(()=>v.currentTime>1.3)
  assert.ok(Math.abs(await page.evaluate(()=>bg.volume)-.18)<.005,'full after the fade')
  await click('#play')

  // Layer sound panel.
  await click('#multi')
  const songId=(await state()).assets.find(a=>!a.video).id
  await page.selectOption('#mlAsset',songId)
  await click('#mlAdd')
  const panel=page.locator('#mlInspector')
  const field=label=>panel.getByLabel(label)
  const slider=name=>panel.getByRole('slider',{name})
  const row=d=>d.layers?.[0]
  await saved(d=>row(d)?.kind==='audio','audio layer')
  const seek=t=>page.locator('#mlSeek').evaluate((node,t)=>{node.value=t;node.dispatchEvent(new Event('input'))},t)
  const mark=panel.getByRole('button',{name:/điểm$/})
  await seek(0);await mark.click()
  await saved(d=>row(d).volKeys?.length===1,'first point')
  await seek(2)
  await page.waitForFunction(()=>[...document.querySelectorAll('#mlInspector button')].some(b=>b.textContent==='◇ Thêm điểm'))
  await slider('Âm lượng (%)').fill('40')
  let d=await saved(d=>row(d).volKeys?.length===2,'second point')
  assert.deepEqual(row(d).volKeys,[{t:0,v:1},{t:2,v:.4}])
  // The slider and the preview follow the playhead.
  await seek(1)
  await page.waitForFunction(()=>document.querySelector('#mlInspector input[type=range]').value==='70')
  assert.ok(Math.abs(await page.evaluate(()=>document.querySelector('#mlOverlay audio').volume)-.7)<.01,'preview gain')
  await panel.getByRole('button',{name:'Điểm âm lượng sau'}).click()
  await page.waitForFunction(()=>[...document.querySelectorAll('#mlInspector button')].some(b=>b.textContent==='◆ Xóa điểm'))
  await mark.click()
  await saved(d=>row(d).volKeys?.length===1,'point removed')
  await field('Mờ dần vào (giây)').fill('1');await field('Mờ dần vào (giây)').press('Enter')
  await field('Nhỏ dần ra (giây)').fill('9');await field('Nhỏ dần ra (giây)').press('Enter')
  d=await saved(d=>row(d).fadeOut>0,'fades')
  assert.ok(row(d).fadeIn+row(d).fadeOut<=row(d).duration+1e-9,'fades never overlap')
  await seek(.5)
  assert.ok(Math.abs(await page.evaluate(()=>document.querySelector('#mlOverlay audio').volume)-.5)<.02,'preview fade')
  const voice=field('Đổi giọng')
  await voice.focus();await voice.selectOption('hall')
  await saved(d=>row(d).voice==='hall','voice')
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.sound),'voice','focus kept')
  await slider(/Cân bằng/).fill('-50')
  await slider(/Khử tiếng ồn/).fill('30')
  await slider(/Tự nhỏ khi/).fill('80')
  await field('Làm rõ giọng nói').check()
  await field('Giữ cao độ giọng khi đổi tốc độ').uncheck()
  await saved(d=>row(d).pan===-.5&&row(d).denoise===.3&&row(d).duck===.8&&row(d).enhance===true&&row(d).keepPitch===false,'other fields')
  await panel.getByRole('button',{name:'Tìm nhịp'}).click()
  d=await saved(d=>row(d).beats?.length,'beats')
  assert.ok(row(d).beats.length>=11&&row(d).beats.every(t=>Math.abs(t*2-Math.round(t*2))<.06),'beats '+row(d).beats)
  assert.match(await panel.locator('small[role=status]').textContent(),/nhịp · khoảng 120 BPM/)
  await panel.getByRole('button',{name:'Tìm nhịp'}).scrollIntoViewIfNeeded()
  await shot('panel-bottom')
  await panel.getByRole('button',{name:'Xóa mọi điểm âm lượng'}).scrollIntoViewIfNeeded()
  await panel.evaluate(node=>node.scrollTop=node.querySelector('h4').offsetTop-60)
  await shot('panel-top')
  await click('#mlPreview')
  await page.waitForFunction(()=>document.querySelector('#mlResult').open||!document.querySelector('.ml-main').inert,null,{timeout:90000})
  assert.ok(await page.locator('#mlResult').isVisible(),await page.textContent('#mlStatus'))
  await click('#mlResult button')

  // Voice recorder.
  await page.evaluate(()=>{
   window.streams=[]
   const media=navigator.mediaDevices,real=media.getUserMedia.bind(media)
   window.useReal=()=>media.getUserMedia=async options=>{const s=await real(options);streams.push(s);return s}
   window.useReal()
   window.record=()=>VoiceRecorder.open({
    start:()=>{window.started=true;return ()=>window.stopped=true},
    upload:async f=>({...await api('import/wav',f),name:f.name}),
    done:asset=>window.recorded=asset
   })
  })
  const dialog=page.locator('dialog.vr')
  const open=()=>page.evaluate(()=>record())
  const said=text=>page.waitForFunction(text=>document.querySelector('.vr-state')?.textContent.startsWith(text),text)
  const released=async label=>{
   await page.waitForFunction(()=>streams.every(s=>s.getTracks().every(t=>t.readyState==='ended')),null,{timeout:5000}).catch(()=>assert.fail('microphone still open: '+label))
  }
  await open();await said('Sẵn sàng')
  assert.ok(await dialog.locator('option').count()>=1)
  await page.waitForFunction(()=>document.querySelector('.vr meter').value>0)
  await shot('recorder-ready')
  await dialog.getByRole('button',{name:'● Ghi'}).click()
  await said('Bắt đầu sau 3')
  await said('Đang ghi')
  assert.equal(await page.evaluate(()=>window.started),true)
  await page.waitForTimeout(1500)
  await dialog.getByRole('button',{name:'■ Dừng'}).click()
  await said('Nghe lại')
  await released('after stopping')
  assert.equal(await page.evaluate(()=>window.stopped),true)
  await page.waitForFunction(()=>document.querySelector('.vr audio').duration>1)
  await shot('recorder-review')
  await dialog.getByRole('button',{name:'Ghi lại'}).click()
  await said('Sẵn sàng')
  await dialog.getByRole('button',{name:'● Ghi'}).click()
  await said('Đang ghi')
  await page.waitForTimeout(1200)
  await dialog.getByRole('button',{name:'■ Dừng'}).click()
  await said('Nghe lại')
  await dialog.getByRole('button',{name:'Dùng bản này'}).click()
  await page.waitForFunction(()=>window.recorded&&!document.querySelector('dialog.vr'))
  await released('after use')
  const asset=await page.evaluate(()=>recorded)
  assert.match(asset.name,/^Ghi âm \d\d\.\d\d\.\d\d\.wav$/)
  const wav=fs.readFileSync(path.join(home,'Media',asset.id))
  assert.equal(wav.toString('latin1',0,4),'RIFF')
  assert.deepEqual([wav.readUInt16LE(20),wav.readUInt16LE(22),wav.readUInt32LE(24),wav.readUInt16LE(34)],[1,1,48000,16])
  const seconds=(wav.length-44)/96000
  assert.ok(seconds>.9&&seconds<2.5,'length '+seconds)
  let loud=0
  for(let i=44;i<wav.length;i+=2)loud=Math.max(loud,Math.abs(wav.readInt16LE(i)))
  assert.ok(loud>1000,'the fake microphone beeps: '+loud)
  // Every other way out.
  for(const [label,leave] of [
   ['close button while ready',async()=>dialog.getByRole('button',{name:'Đóng'}).click()],
   ['Escape during the countdown',async()=>{await dialog.getByRole('button',{name:'● Ghi'}).click();await said('Bắt đầu');await page.keyboard.press('Escape')}],
   ['cancelled countdown',async()=>{await dialog.getByRole('button',{name:'● Ghi'}).click();await dialog.getByRole('button',{name:'Hủy'}).click();await said('Sẵn sàng');await page.keyboard.press('Escape')}],
   ['close while recording',async()=>{await dialog.getByRole('button',{name:'● Ghi'}).click();await said('Đang ghi');await dialog.getByRole('button',{name:'Đóng'}).click()}]
  ]){
   await page.evaluate(()=>{window.stopped=window.recorded=null})
   await open();await said('Sẵn sàng')
   await leave()
   await page.waitForFunction(()=>!document.querySelector('dialog.vr'))
   await released(label)
   if(label==='close while recording')assert.equal(await page.evaluate(()=>window.stopped),true)
  }
  // Closed before the browser handed out the microphone.
  await page.evaluate(()=>{
   const media=navigator.mediaDevices,next=media.getUserMedia
   media.getUserMedia=async options=>{await new Promise(ok=>setTimeout(ok,500));return next(options)}
   window.before=streams.length
   record()
  })
  await page.keyboard.press('Escape')
  await page.waitForFunction(()=>streams.length>before)
  await released('closed while waiting for permission')
  // Refused and missing microphones are explained.
  for(const [name,text] of [['NotAllowedError',/chưa được phép dùng micro/],['NotFoundError',/Không tìm thấy micro/]]){
   await page.evaluate(name=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('x',name)}},name)
   await open()
   await page.waitForFunction(()=>document.querySelector('.vr-error')?.textContent)
   assert.match(await dialog.getByRole('alert').textContent(),text)
   await shot('recorder-'+name)
   await page.evaluate(()=>useReal())
   await dialog.getByRole('button',{name:'Thử lại'}).click()
   await said('Sẵn sàng')
   await page.keyboard.press('Escape')
   await released(name)
  }
  assert.deepEqual(errors,[])
  console.log('OK: music options, fade preview, volume points, fades, effects, beats, MP4 preview, recorder')
 }finally{
  await browser?.close()
  if(child.exitCode===null){child.kill();await require('node:events').once(child,'exit')}
 }
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))

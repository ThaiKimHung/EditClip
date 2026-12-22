'use strict'
const {tool}=require('../src/server/platform.cjs')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'luma-ui-'))
const sample=path.join(home,'sample.mp4')
async function test(){
 const child=spawn(process.execPath,['src/server/server.cjs','--test'],{cwd:root,env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
 let browser
 try{
 const url=await new Promise((ok,no)=>{child.stdout.once('data',d=>ok(String(d).trim()));child.once('exit',()=>no(Error('Server stopped')))})
 execFileSync(tool('ffmpeg'),['-loglevel','error','-f','lavfi','-i','testsrc2=size=320x180:rate=25','-f','lavfi','-i','sine=frequency=500','-t','8','-c:v','libx264','-c:a','aac',sample],{windowsHide:true})
 browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true})
 const ctx=await browser.newContext({viewport:{width:1366,height:768}})
 const errors=[]
 if(process.argv.includes('--review')||process.argv.includes('--studio'))await ctx.route('**/*',route=>{
  const target=new URL(route.request().url())
  if(target.origin===new URL(url).origin||['data:','blob:'].includes(target.protocol))return route.continue()
  errors.push(target.origin)
  return route.abort()
 })
 ctx.on('page',p=>p.on('pageerror',e=>{errors.push(e.message);console.error(e)}))
 const page=await ctx.newPage()
 page.setDefaultTimeout(7000)
 const click=s=>page.locator(s).click()
 const ready=()=>page.waitForFunction(()=>document.querySelector('#projectSaved').textContent==='Đã lưu')
 const state=async id=>(await fetch(url+'state?pid='+id)).json()
 await page.goto(url);await ready()
 await click('#openProjects')
 await page.waitForSelector('#projectPanel article')
 await page.fill('#projectPanel form input','Test A')
 await click('#projectPanel form button')
 await page.waitForURL(u=>u.searchParams.has('pid')&&u.searchParams.get('pid')!=='default')
 await ready()
 const id=new URL(page.url()).searchParams.get('pid')
 await page.setInputFiles('#files',sample)
 await page.waitForSelector('#sources .source')
 await ready()
 const source=(await state(id)).assets[0].id
 if(process.argv.includes('--studio')){
  const job=async selector=>{
   await click(selector)
   await page.waitForFunction(()=>!document.querySelector('#duBody').inert,null,{timeout:90000})
   assert.match(await page.textContent('#duMessage'),/Đã xong|Đã lưu/)
  }
  await click('#openStudio')
  await page.setInputFiles('#duSrt',{name:'short.srt',mimeType:'text/plain',buffer:Buffer.from('1\n00:00:00,500 --> 00:00:04,000\nAnna bought 3 books in Paris.\n\n2\n00:00:04,500 --> 00:00:07,500\nThank you very much.')})
  await page.waitForSelector('.du-cue')
  await job('#duTranslate')
  assert.match(await page.inputValue('[aria-label="Tiếng Việt 1"]'),/Paris/)
  await page.fill('[aria-label="Tiếng Việt 2"]','Cảm ơn bạn rất nhiều.')
  await job('#duGenerate')
  const original=(await state(id)).dubbing.sources[0].rows
  await page.fill('[aria-label="Tiếng Việt 1"]','Anna đã mua ba cuốn sách ở Paris.')
  await job('.du-cue:first-child button:text("Đọc lại")')
  const saved=(await state(id)).dubbing.sources[0].rows
  assert.notEqual(original[0].audio.id,saved[0].audio.id)
  assert.equal(original[1].audio.id,saved[1].audio.id)
  await click('#duTabScript');await job('#duSummary')
  await click('#duChapters button:first-of-type >> nth=0')
  await click('#duToVoice');await job('#duRead')
  await job('#duSeparate')
  assert.equal(await page.inputValue('#duMix'),'bed')
  await job('#duExport')
  await page.waitForFunction(()=>document.querySelector('#duExportDialog video').readyState>=2)
  await click('#duExportDialog button')
  await page.reload();await ready();await click('#openStudio')
  assert.equal(await page.inputValue('[aria-label="Tiếng Việt 2"]'),'Cảm ơn bạn rất nhiều.')
  const download=page.waitForEvent('download')
  await click('#duDownload')
  const srt=fs.readFileSync(await (await download).path(),'utf8')
  assert.match(srt,/Anna bought/);assert.match(srt,/Cảm ơn bạn/)
  assert.deepEqual(errors,[])
  console.log('OK: offline translation, dubbing, edit one cue, summary, narration, separation, MP4, reload and SRT')
  return
 }
 if(process.argv.includes('--review')){
  await page.selectOption('#seconds','10')
  await click('#go')
  await page.waitForSelector('#contextInfo strong',{timeout:60000})
  await ready()
  const current=await state(id)
  const scene=current.studio.items[0]
  assert.ok(scene.story.opening&&scene.story.ending&&scene.why.length)
  assert.equal(Object.keys(scene.points).length,7)
  await click('#podcastSplit')
  await page.waitForSelector('#splitPreview')
  await click('#makeCover')
  await page.waitForSelector('#coverChoices img')
  await page.fill('#coverTitle','Bìa thử nghiệm')
  await page.locator('#coverZoom').press('ArrowRight')
  const download=page.waitForEvent('download')
  await click('#coverDownload')
  const file=await (await download).path()
  assert.ok(fs.statSync(file).size>10000)
  assert.equal(fs.readFileSync(file).readUInt16BE(0),0xffd8)
  await click('#coverSave')
  await page.waitForSelector('#poster',{state:'hidden'})
  await page.reload();await ready()
  await click('#makeCover')
  assert.equal(await page.inputValue('#coverTitle'),'Bìa thử nghiệm')
  assert.equal(await page.inputValue('#coverZoom'),'101')
  await click('#coverClose')
  const saved=await state(id)
  assert.equal(saved.studio.items[0].splitScreen,true)
  const c=saved.studio.items[0]
  c.start=0;c.end=8
  c.lines=[{s:0,e:4,t:'Tôi đã thử nhiều cách.'},{s:4,e:6,t:'Cách nào tốt nhất?'},{s:6,e:8,t:'Đây là kết quả.'}]
  c.reorder=[1,0,2].map(i=>({...c.lines[i],text:c.lines[i].t}))
  const r=await fetch(url+'save?pid='+id,{method:'POST',headers:{origin:new URL(url).origin},body:JSON.stringify(saved)})
  assert.ok(r.ok)
  await page.reload();await ready()
  await click('#sequence summary')
  assert.equal((await state(id)).clips.length,0)
  page.once('dialog',dialog=>dialog.accept())
  await click('#sequence .outline')
  await page.waitForURL('**/editor?pid='+id);await ready()
  const changed=await state(id)
  assert.deepEqual(changed.clips.map(c=>c.start),[4,0,6])
  assert.equal(changed.studio.items[0].start,0)
  assert.deepEqual(errors,[])
  console.log('OK: local-only 8s analysis, split, JPG, saved cover, manual reorder and editor')
  return
 }
 await click('#editor');await page.waitForURL('**/editor?pid='+id);await ready()
 const second=await ctx.newPage()
 await second.goto(page.url());await second.waitForFunction(()=>document.querySelector('#project').value==='Test A')
 await page.fill('#project','Test B');await page.locator('#project').blur();await ready()
 assert.equal((await state(id)).name,'Test B')
 await second.fill('#project','Conflict');await second.locator('#project').blur()
 await second.waitForFunction(()=>document.querySelector('#saved').textContent.startsWith('Chưa lưu'))
 await second.close()
 assert.equal((await state(id)).name,'Test B')
 assert.equal((await state('default')).assets.length,0)
 await click('.ws-back');await page.waitForURL(url+'?pid='+id);await ready()
 await click('#openProjects')
 await click('#projectPanel .isCurrent button:text("Nhân bản")')
 await page.waitForURL(u=>u.searchParams.get('pid')!==id);await ready()
 const copy=new URL(page.url()).searchParams.get('pid')
 assert.equal((await state(copy)).assets[0].id,source)
 await page.goto('about:blank')
 fs.renameSync(path.join(home,'Media',source),path.join(home,'old.mp4'))
 await page.goto(url);await ready()
 await page.setViewportSize({width:1920,height:1080})
 const chooser=page.waitForEvent('filechooser')
 await click('#projectPanel .isCurrent div button')
 await (await chooser).setFiles(sample)
 await page.waitForEvent('load');await ready()
 assert.notEqual((await state(copy)).assets[0].id,source)
 assert.equal((await state(id)).assets[0].id,source)
 await click('#editor')
 await page.waitForURL('**/editor?pid='+copy)
 await ready()
 const imported={...await state(copy),name:'JSON import'}
 await page.setInputFiles('#load',{name:'test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(imported))})
 await page.waitForURL(u=>u.searchParams.get('pid')!==copy)
 await ready()
 assert.equal(await page.inputValue('#project'),'JSON import')
 assert.notEqual((await state(copy)).name,'JSON import')
 if(process.argv.includes('--layers')){
  const projectId=new URL(page.url()).searchParams.get('pid')
  const music=path.join(home,'music.wav'),image=path.join(home,'badge.png')
  const generate=args=>execFileSync(tool('ffmpeg'),['-v','error','-f','lavfi','-i',...args],{windowsHide:true})
  generate(['sine=frequency=880:duration=8',music])
  generate(['color=c=red:size=100x100','-frames:v','1',image])
  await page.setViewportSize({width:1366,height:768})
  await click('#library .asset')
  await click('#multi')
  await click('#mlAdd')
  await page.waitForSelector('.lt-wave')
  await page.waitForFunction(()=>document.querySelector('.lt-thumb')?.naturalWidth>0)
  const addFile=async f=>{
   const chooser=page.waitForEvent('filechooser')
   await click('#mlImport')
   await (await chooser).setFiles(f)
   await page.waitForFunction(()=>!document.querySelector('.ml-main').inert)
  }
  await addFile(image)
  await page.waitForSelector('#mlOverlay img')
  // The background model is a separate download.
  const cutout=fs.existsSync(path.join(root,'ai','u2netp.onnx'))
  if(cutout){
   await click('#mlCut')
   await page.waitForFunction(()=>document.querySelector('#mlOverlay img')?.src.includes('.png')&&!document.querySelector('.ml-main').inert)
  }
  await addFile(music)
  await page.waitForSelector('#mlOverlay audio',{state:'attached'})
  await click('#mlText')
  await page.fill('#mlInspector textarea','Tiêu đề thử')
  await page.locator('#mlInspector textarea').blur()
  await click('#mlSub')
  await click('#mlUndo')
  await ready()
  const rows=(await state(projectId)).layers
  assert.deepEqual(rows.map(r=>r.kind),['video','image','audio','text'])
  assert.equal(rows[3].text,'Tiêu đề thử')
  if(cutout)assert.equal(rows[1].alpha,true)
  await page.reload();await ready();await click('#multi')
  assert.equal(await page.locator('#mlOverlay>*').count(),4)
  await click('#mlPlay');await page.waitForFunction(()=>document.querySelector('#mlBase').currentTime>.3)
  await click('#mlPlay')
  if(process.env.LUMA_TEST_SHOT)await page.screenshot({path:process.env.LUMA_TEST_SHOT})
  await click('#mlPreview')
  await page.waitForFunction(()=>document.querySelector('#mlResult').open||!document.querySelector('.ml-main').inert,null,{timeout:60000})
  assert.ok(await page.locator('#mlResult').isVisible(),await page.textContent('#mlStatus'))
  await page.waitForFunction(()=>document.querySelector('#mlResult video').readyState>=2)
  await click('#mlResult button')
  await click('#mlClose')
  console.log('OK: media, waveform, timed thumbnail'+(cutout?', cutout':'')+', music, text, undo, reload, playback, preview')
 }
 assert.deepEqual(errors,[])
 console.log('OK: create, import, editor, conflict, duplicate, reopen, relink')
 if(process.argv.includes('--render')){
  const start=Date.now()
  const call=async(path,data)=>{
   const r=await fetch(url+path+'?pid='+copy,data?{method:'POST',headers:{origin:new URL(url).origin},body:JSON.stringify(data)}:{})
   if(!r.ok)throw Error(await r.text())
   return r.json()
  }
  const input=(await state(copy)).assets[0]
  const opt={seconds:6,lang:'vi',min:0,count:1,ratio:'16:9',rolls:[]}
  async function run(mode,clips){
   await call('run',{mode,clips,opt})
   for(;;){
    await new Promise(resolve=>setTimeout(resolve,400))
    const r=await call('status')
    if(r.error)throw Error(r.error)
    if(!r.busy)return r.result
   }
  }
  const result=await run('viral',[input])
  console.log('Analysis',result.items.length,result.warnings)
  await run('preview',[require('../src/shared/auto.js').clip(result.items[0],opt,input.name)])
  assert.ok(fs.statSync(path.join(home,'Projects',copy+'.mp4')).size>0)
  await call('queue',{action:'add',inputs:[input],opt})
  for(;;){
   await new Promise(resolve=>setTimeout(resolve,500))
   const job=(await call('queue')).items[0]
   if(['queued','running'].includes(job.state))continue
   assert.equal(job.state,'done',job.info)
   const mp4=path.join(home,'Renders',job.result.names[0])
   const codecs=execFileSync(tool('ffprobe'),['-v','error','-show_entries','stream=codec_name','-of','csv=p=0',mp4],{windowsHide:true}).toString()
   assert.match(codecs,/h264/);assert.match(codecs,/aac/)
   console.log('Preview + queue OK',codecs,Date.now()-start,'ms')
   break
  }
 }
 }finally{
 await browser?.close()
 if(child.exitCode===null){child.kill();await require('node:events').once(child,'exit')}
 }
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))

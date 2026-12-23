'use strict'
// Browser check of stabilising, smooth motion, music under voice-overs, lazy layer elements and error messages:
// node tests/harden-ui.cjs (needs Playwright and Chrome). Set LUMA_TEST_SHOTS to a folder to keep screenshots.
const {tool}=require('../src/server/platform.cjs')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'luma-harden-ui-'))
const shots=process.env.LUMA_TEST_SHOTS
const generate=(...args)=>execFileSync(tool('ffmpeg'),['-v','error','-y',...args],{windowsHide:true})
async function test(){
 const child=spawn(process.execPath,['src/server/server.cjs','--test'],{cwd:root,env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
 let browser
 try{
  const url=await new Promise((ok,no)=>{child.stdout.once('data',d=>ok(String(d).trim()));child.once('exit',()=>no(Error('Server stopped')))})
  const sample=path.join(home,'sample.mp4'),song=path.join(home,'song.wav')
  generate('-f','lavfi','-i','testsrc2=size=400x260:rate=30','-f','lavfi','-i','sine=frequency=300','-vf','crop=320:180:40+14*sin(n*2.3):40+10*cos(n*3.1)','-t','4','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',sample)
  generate('-f','lavfi','-i','sine=frequency=900','-t','6',song)
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true,args:['--autoplay-policy=no-user-gesture-required']})
  const ctx=await browser.newContext({viewport:{width:1366,height:768}}),errors=[]
  const page=await ctx.newPage()
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(30000)
  const click=s=>page.locator(s).click()
  const shot=async name=>{if(shots)await page.screenshot({path:path.join(shots,name+'.png')})}
  const ready=()=>page.waitForFunction(()=>document.querySelector('#projectSaved').textContent==='Đã lưu'&&!document.querySelector('main').inert)
  const state=async()=>(await fetch(url+'state?pid=default')).json()
  async function saved(check,label){
   for(let i=0;i<60;i++){
    const value=await state()
    if(check(value))return value
    await page.waitForTimeout(100)
   }
   assert.fail(label+': '+JSON.stringify(await state()))
  }
  const status=(selector,text)=>page.waitForFunction(([s,t])=>document.querySelector(s).textContent.includes(t),[selector,text])
  await page.goto(url+'editor?pid=default');await ready()
  await page.setInputFiles('#files',sample)
  await page.waitForSelector('#track .clip');await ready()
  await page.setInputFiles('#files',song)
  await page.waitForFunction(()=>document.querySelector('#music').value);await ready()
  const original=(await state()).clips[0].id

  // Smooth motion is offered for slowed clips only.
  assert.ok(await page.isDisabled('#smooth'))
  await page.fill('#speed','0.5');await page.press('#speed','Tab')
  await page.check('#smooth')
  await saved(d=>d.clips[0].smooth===true&&d.clips[0].speed===.5,'smooth')

  // Stabilising swaps the clip for a new file of the same length; undo and "use the original" bring it back.
  await click('summary >> text=Chống rung')
  assert.ok(await page.isHidden('#steadyOff'))
  await page.selectOption('#steadyLevel','strong')
  await click('#steady')
  await status('#status','Đã chống rung')
  const after=await saved(d=>d.clips[0].id!==original,'steady')
  const made=after.assets.find(m=>m.id===after.clips[0].id)
  assert.deepEqual(made.stable,{id:original,strength:'strong'})
  assert.equal(made.name,'Chống rung · sample.mp4')
  assert.ok(Math.abs(made.len-4)<1/30&&after.clips[0].end===4&&after.clips[0].speed===.5)
  await page.waitForFunction(id=>v.getAttribute('src')==='file/'+id&&v.readyState>=2,made.id)
  await page.locator('#steadyOff').scrollIntoViewIfNeeded()
  await shot('editor-steady')
  await click('#undo')
  await saved(d=>d.clips[0].id===original&&!d.assets.some(m=>m.stable),'undo')
  await click('#redo')
  await saved(d=>d.clips[0].id===made.id,'redo')
  await click('#steadyOff')
  await saved(d=>d.clips[0].id===original,'original')
  // The copy made before is used again without another job.
  await click('#steady')
  await saved(d=>d.clips[0].id===made.id&&d.assets.filter(m=>m.stable).length===1,'reuse')
  await click('#steadyOff')
  await saved(d=>d.clips[0].id===original,'original again')
  await page.fill('#speed','1');await page.press('#speed','Tab')
  // A reload during the job finds it again, and its video is ready for the same button.
  await ready()
  await page.selectOption('#steadyLevel','light')
  await click('#steady')
  await page.waitForFunction(()=>!document.querySelector('#cancel').hidden)
  await page.waitForFunction(()=>fetch(new URL('status?pid=default',location.origin+location.pathname.replace(/[^/]*$/,''))).then(r=>r.json()).then(r=>r.busy&&r.mode==='stabilize'))
  // A second tab leaves the job to the one that started it, so neither is told of a conflict.
  const other=await ctx.newPage()
  await other.goto(url+'editor?pid=default')
  await other.waitForFunction(()=>!document.querySelector('main').inert)
  await page.reload()
  await status('#status','Đã chống rung xong')
  await saved(d=>d.clips[0].id===original&&d.assets.some(m=>m.stable?.strength==='light'),'resumed')
  assert.ok(await page.isHidden('#cancel'))
  assert.equal(await page.inputValue('#steadyLevel'),'light')
  assert.equal(await other.evaluate(()=>d.assets.some(m=>m.stable?.strength==='light')),false)
  await other.close()
  // A job that ends before the page is back is found too.
  let runs=0
  page.on('request',r=>{if(/\/run\?/.test(r.url()))runs++})
  await page.locator('#steadyLevel').evaluate(x=>{x.closest('details').open=true})
  await page.selectOption('#steadyLevel','medium')
  await click('#steady')
  const job=()=>page.evaluate(()=>api('status'))
  for(let i=0;!runs||!(await job()).busy;i++){assert.ok(i<200,'the job did not start');await page.waitForTimeout(20)}
  await page.route('**/status*',async route=>{
   for(;;){
    const reply=await route.fetch()
    if(!(await reply.json()).busy)return route.fulfill({response:reply})
    await new Promise(ok=>setTimeout(ok,100))
   }
  })
  await page.reload()
  await status('#status','Đã chống rung xong')
  await page.unroute('**/status*')
  const medium=(await saved(d=>d.assets.some(m=>m.stable?.strength==='medium'),'ended meanwhile')).assets.find(m=>m.stable?.strength==='medium')
  await page.locator('#steadyLevel').evaluate(x=>{x.closest('details').open=true})
  await click('#steady')
  await saved(d=>d.clips[0].id===medium.id,'used')
  assert.equal(runs,1,'the message leads to the finished video')
  await click('#steadyOff')
  await saved(d=>d.clips[0].id===original,'original after all')
  // A duplicated tab starts with a copy of the session, and still leaves the job to the tab that waits for it.
  await page.evaluate(()=>{d.assets=d.assets.filter(m=>m.stable?.strength!=='light');refresh()})
  await saved(d=>!d.assets.some(m=>m.stable?.strength==='light'),'light removed')
  await page.locator('#steadyLevel').evaluate(x=>{x.closest('details').open=true})
  await page.selectOption('#steadyLevel','light')
  await click('#steady')
  await page.waitForFunction(()=>Object.keys(sessionStorage).some(k=>k.startsWith('lumacut.steady.')))
  const session=await page.evaluate(()=>Object.entries(sessionStorage))
  const copy=await ctx.newPage()
  await copy.addInitScript(list=>{for(const [k,v] of list)sessionStorage.setItem(k,v)},session)
  await copy.goto(url+'editor?pid=default')
  const light=(await saved(d=>d.clips[0].id!==original,'the first tab finishes')).clips[0].id
  await copy.waitForTimeout(2500)
  assert.doesNotMatch(await copy.textContent('#status'),/chống rung/i)
  assert.equal(await copy.textContent('#projectSaved'),'Đã lưu','no conflict in the copy either')
  assert.equal(await copy.evaluate(()=>d.assets.some(m=>m.stable?.strength==='light')),false)
  await click('#steadyOff')
  await saved(d=>d.clips[0].id===original&&d.assets.some(m=>m.id===light),'no conflict')
  await copy.close()
  await page.locator('#steadyLevel').evaluate(x=>{x.closest('details').open=true})

  // Twenty video layers, two seconds apart and three seconds long, over a long main track.
  await page.evaluate(()=>{
   const id=d.clips[0].id
   d.clips=Array.from({length:12},()=>structuredClone(d.clips[0]))
   d.layers=Array.from({length:20},(_,i)=>({uid:'layer-'+i,kind:'video',id,at:i*2+1,duration:3,offset:0,speed:1,reverse:false,volume:1,muted:true,x:.3+(i%2)*.4,y:.5,scale:.3,rotation:0,opacity:1,keys:[]}))
   refresh()
  })
  await ready()
  await click('#multi')
  await page.waitForSelector('.lt-block')
  const elements=()=>page.locator('#mlOverlay video').count()
  const seek=t=>page.locator('#mlSeek').evaluate((node,t)=>{node.value=t;node.dispatchEvent(new Event('input'))},t)
  // The layer window selects the top layer, which therefore keeps its element.
  assert.ok(await elements()<=8,'elements at the start: '+await elements())
  await seek(20)
  await page.waitForFunction(()=>document.querySelectorAll('#mlOverlay video').length<=8)
  // The next layer is loaded and holds its first frame before it starts.
  const next=()=>page.evaluate(()=>[...document.querySelectorAll('#mlOverlay video')].filter(x=>x.hidden&&x.readyState>=2&&x.currentTime===0).length)
  await page.waitForFunction(()=>[...document.querySelectorAll('#mlOverlay video')].some(x=>x.hidden&&x.readyState>=2))
  assert.ok(await next()>=1)
  await click('#mlPlay')
  // From the first frame a layer is on screen it has a picture.
  const blank=await page.evaluate(()=>new Promise(done=>{
   let missing=0,frames=0
   const step=()=>{
    for(const node of document.querySelectorAll('#mlOverlay video:not([hidden])'))if(node.readyState<2)missing++
    if(++frames<150)requestAnimationFrame(step);else done(missing)
   }
   requestAnimationFrame(step)
  }))
  await click('#mlPlay')
  assert.equal(blank,0,'frames without a picture')
  assert.ok(await elements()<=8)

  // Picture effects still follow their layer, and the handles on the picture appear.
  await click('#mlClose')
  await page.evaluate(()=>{d.layers=d.layers.slice(0,3)})
  await click('#multi')
  await seek(3.5)
  await click('.lt-block[data-uid="layer-1"]')
  await page.waitForSelector('.st-box')
  await click('#mlInspector summary >> text=Viền và bóng')
  await page.locator('#mlInspector input[aria-label="Bo góc (%)"]').evaluate(node=>{node.value=30;node.dispatchEvent(new Event('input'));node.dispatchEvent(new Event('change'))})
  await page.waitForSelector('#mlOverlay canvas.li-fx:not([hidden])')
  await seek(30)
  await seek(3.5)
  await page.waitForSelector('#mlOverlay canvas.li-fx:not([hidden])')

  // Stabilising a layer from its panel.
  await click('#mlInspector summary >> text=Chống rung')
  await page.locator('#mlInspector select').filter({hasText:'Mạnh'}).selectOption('strong')
  await click('#mlInspector button >> text=Chống rung lớp này')
  await status('#mlStatus','Đã chống rung')
  await saved(d=>d.layers[1].id===made.id&&d.layers[0].id===original,'layer steady')
  await page.locator('#mlInspector button >> text=Dùng lại bản gốc').scrollIntoViewIfNeeded()
  await shot('layers-steady')
  await click('#mlInspector button >> text=Dùng lại bản gốc')
  await saved(d=>d.layers[1].id===original,'layer original')

  // A voice-over lowers the music, in the preview too.
  await page.evaluate(()=>{
   const id=d.assets.find(m=>!m.video).id
   d.layers=[{uid:'voice',kind:'audio',id,at:4,duration:3,offset:0,speed:1,reverse:false,volume:1,muted:false,x:.5,y:.5,scale:.4,rotation:0,opacity:1,keys:[]}]
  })
  await click('#mlClose');await click('#multi');await page.waitForSelector('.lt-block[data-uid="voice"]')
  await click('.lt-block[data-uid="voice"]')
  const box=page.getByLabel('Giảm nhạc nền khi lớp này phát')
  assert.equal(await box.isChecked(),false)
  await box.check()
  await saved(d=>d.layers[0].lowersMusic===true,'lowers')
  // The music element is not part of the page, so the calls that set it are watched.
  const level=async t=>{await seek(t);return page.evaluate(()=>Sound.musicGain(d.opt,+document.querySelector('#mlSeek').value,48,d.layers))}
  assert.ok(await level(5)<.06&&await level(10)>.17)
  await box.evaluate(x=>x.scrollIntoView())
  await shot('layers-voice')

  // A lost connection is explained in Vietnamese.
  await click('#mlClose')
  child.kill()
  await click('#steady')
  await status('#status','Mất kết nối')
  assert.ok(!/fetch|Error/i.test(await page.textContent('#status')))
  assert.deepEqual(errors,[])
  console.log('harden UI OK')
 }finally{
  await browser?.close();child.kill();fs.rmSync(home,{recursive:true,force:true,maxRetries:3})
 }
}
test().catch(e=>{console.error(e);process.exit(1)})

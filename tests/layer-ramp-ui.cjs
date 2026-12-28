'use strict'
// Browser checks of speed curves on layers: node tests/layer-ramp-ui.cjs (needs Playwright and Chrome).
const {tool}=require('../src/server/platform.cjs')
const Ramp=require('../src/shared/ramp.js')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'luma-layer-ramp-ui-'))
const shots=process.env.LUMA_TEST_SHOTS
const ffmpeg=args=>execFileSync(tool('ffmpeg'),['-v','error','-y',...args],{windowsHide:true,maxBuffer:1<<28})
const close=(a,b,tol,label)=>assert.ok(Math.abs(a-b)<=tol,label+': '+a+' khác '+b)
async function test(){
 const main=path.join(home,'main.mp4'),film=path.join(home,'film.mp4')
 ffmpeg(['-f','lavfi','-i','color=navy:s=640x360:r=30','-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','20','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',main])
 ffmpeg(['-f','lavfi','-i','testsrc2=s=640x360:r=30','-f','lavfi','-i','sine=frequency=500','-t','8','-g','15','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',film])
 const child=spawn(process.execPath,['src/server/server.cjs','--test'],{cwd:root,env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
 let browser
 try{
  const url=await new Promise((ok,no)=>{child.stdout.once('data',d=>ok(String(d).trim()));child.once('exit',()=>no(Error('Server stopped')))})
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true,args:['--autoplay-policy=no-user-gesture-required']})
  const page=await (await browser.newContext({viewport:{width:1366,height:900}})).newPage(),errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e)})
  page.setDefaultTimeout(20000)
  const click=s=>page.locator(s).click({delay:60})
  const inspector=page.locator('#mlInspector'),button=name=>inspector.getByRole('button',{name,exact:true}).click({delay:60})
  const ready=()=>page.waitForFunction(()=>document.querySelector('#projectSaved').textContent==='Đã lưu'&&!document.querySelector('main').inert)
  const saved=()=>page.waitForFunction(()=>/^Đã (lưu|hoàn tác|làm lại)/.test(mlStatus.textContent))
  const layer=(i=0)=>page.evaluate(i=>structuredClone(d.layers[i]),i)
  const set=(selector,value)=>page.locator(selector).evaluate((node,value)=>{node.value=value;node.dispatchEvent(new Event('input'));node.dispatchEvent(new Event('change'))},String(value))
  const shot=async name=>{if(shots)await page.screenshot({path:path.join(shots,name)})}
  const points=inspector.locator('.ramp-point')
  const film0=()=>page.evaluate(()=>{const n=document.querySelector('.li-overlay>video');return {t:n.currentTime,rate:n.playbackRate,clock:+mlSeek.value,paused:n.paused}})
  const steps=()=>page.evaluate(()=>historyStack.length)

  await page.goto(url+'editor?pid=default');await ready()
  await page.setInputFiles('#files',main)
  await page.waitForFunction(()=>v.readyState>=2);await ready()
  await click('#multi')
  const choose=page.waitForEvent('filechooser')
  await click('#mlImport');await (await choose).setFiles(film)
  await page.waitForFunction(()=>d.layers?.length===1&&document.querySelector('.li-overlay>video')?.readyState>=2);await saved()

  // Constant speed as before; a curve starts flat at that speed and keeps the length.
  const number=inspector.getByLabel('Tốc độ (×)')
  await number.fill('2');await number.press('Tab');await saved()
  close((await layer()).duration,4,1e-6,'length at 2×')
  assert.equal(await inspector.getByRole('button',{name:'Tốc độ đều'}).getAttribute('aria-pressed'),'true')
  await button('Đường cong');await saved()
  assert.equal(await inspector.getByRole('button',{name:'Đường cong',exact:true}).getAttribute('aria-pressed'),'true')
  assert.equal(await number.count(),0)
  assert.equal(await points.count(),5)
  let l=await layer()
  assert.deepEqual(l.ramp,Ramp.flat(2));close(l.duration,4,1e-6,'same length')

  // A preset, in one step.
  let before=await steps()
  await button('Anh hùng');await saved()
  l=await layer()
  assert.deepEqual(l.ramp,Ramp.presets.hero.points);close(l.duration*l.speed,8,1e-6,'the same source')
  assert.equal(await steps(),before+1)
  assert.equal(await inspector.getByRole('button',{name:'Anh hùng'}).getAttribute('aria-pressed'),'true')
  await points.nth(2).scrollIntoViewIfNeeded();await shot('layer-ramp.png')

  // The preview shows the source time of the mapping wherever the playhead is, forwards and in reverse.
  const places=async label=>{
   l=await layer()
   for(const part of [.05,.3,.5,.72,.95]){
    const t=+(l.at+l.duration*part).toFixed(3)
    await set('#mlSeek',t)
    await page.waitForFunction(()=>!document.querySelector('.li-overlay>video').seeking)
    close((await film0()).t,Ramp.sourceTime(l,(await film0()).clock-l.at),.006,label+' at '+t)
   }
  }
  await places('source time')
  // While playing, the rate follows and the picture stays with the mapping.
  await set('#mlSeek',0);await click('#mlPlay')
  const seen=[]
  for(;;){
   const x=await film0()
   if(x.clock>l.duration-.2||seen.length>300)break
   seen.push(x);await page.waitForTimeout(80)
  }
  await click('#mlPlay')
  const settled=seen.filter(x=>x.clock>.5&&!x.paused)
  assert.ok(settled.length>20)
  assert.ok(settled.some(x=>x.rate>1.9)&&settled.some(x=>x.rate<.45),'the rate follows')
  for(const x of settled)close(x.rate,Ramp.paceAt(l,x.clock),.25,'rate at '+x.clock)
  const drift=settled.map(x=>Math.abs(x.t-Ramp.sourceTime(l,x.clock))).sort((a,b)=>a-b)
  assert.ok(drift[Math.floor(drift.length*.9)]<.2&&drift.at(-1)<.5,'drift '+drift.slice(-5))
  console.log('drift while playing, median and worst:',drift[drift.length>>1].toFixed(3),drift.at(-1).toFixed(3))

  // Keyboard: the point keeps the focus although the panel is built again, and quick presses are one step.
  await points.nth(2).focus();before=await steps()
  for(let i=0;i<3;i++)await page.keyboard.press('ArrowUp')
  await saved()
  assert.ok((await layer()).ramp[2].v>.4);assert.equal(await steps(),before+1)
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),await points.nth(2).getAttribute('aria-label'))
  await page.keyboard.press('Delete');await saved()
  assert.equal(await points.count(),5);assert.equal((await layer()).ramp.length,5)
  assert.ok(await page.evaluate(()=>document.activeElement.classList.contains('ramp-point')))
  assert.equal(await page.evaluate(()=>d.layers.length),1,'Delete removes the point, not the layer')
  await button('＋ Thêm điểm');await saved();assert.equal((await layer()).ramp.length,6)

  // One drag is one undo step, however long it takes; the preview follows before it ends.
  await button('Anh hùng');await saved()
  await points.nth(2).scrollIntoViewIfNeeded()
  const node=await points.nth(2).boundingBox(),x=node.x+node.width/2,y=node.y+node.height/2,old=await layer()
  before=await steps()
  await points.nth(2).click({delay:60});assert.deepEqual(await layer(),old)
  await page.mouse.move(x,y);await page.mouse.down()
  for(let i=1;i<=8;i++){await page.mouse.move(x+i*2,y-i*4);await page.waitForTimeout(i===5?1100:30)}
  assert.deepEqual(await layer(),old,'nothing is saved during the drag')
  // Escape takes the drag back and does nothing else; afterwards the point does not follow the mouse.
  const shown=()=>points.nth(2).getAttribute('aria-label'),still=await inspector.locator('.ramp-point').count()
  await page.keyboard.press('Escape');await page.mouse.move(x+30,y-50);await page.mouse.up()
  assert.equal(await points.count(),still,'the layer stays selected')
  await page.mouse.move(x,y);await page.mouse.move(x+25,y-40,{steps:4})
  const label=await shown()
  assert.deepEqual(await layer(),old);assert.equal(await steps(),before)
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.up();assert.equal(await shown(),label)
  await page.keyboard.press('ArrowRight');await saved();assert.equal((await layer()).ramp[2].v,old.ramp[2].v,'a key goes on from what is stored')
  await click('#mlUndo');await saved();assert.deepEqual((await layer()).ramp,old.ramp)
  before=await steps()
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+16,y-32,{steps:8})
  await page.mouse.up();await page.waitForFunction(n=>historyStack.length===n+1,before);await saved()
  const dragged=await layer()
  assert.ok(dragged.ramp[2].v>old.ramp[2].v&&dragged.ramp[2].p>old.ramp[2].p);close(dragged.duration*dragged.speed,8,1e-6,'source')
  await click('#mlUndo');await saved();assert.deepEqual((await layer()).ramp,old.ramp);close((await layer()).duration,old.duration,1e-9,'undone')
  await click('#mlRedo');await saved();assert.deepEqual((await layer()).ramp,dragged.ramp)

  // The layer is cut during a press: the release is still seen, and Escape works as ever.
  await page.mouse.move(x,y);await page.mouse.down();await page.keyboard.press('ControlOrMeta+x');await page.mouse.up()
  assert.equal(await page.evaluate(()=>d.layers.length),0);assert.equal(await page.locator('#layersWindow').isVisible(),true)
  await page.keyboard.press('Escape');await page.locator('#layersWindow').waitFor({state:'hidden'})
  await click('#multi');await click('#mlUndo');await saved()
  if(!await points.count())await page.locator('.lt-block').first().click({position:{x:30,y:20}})
  await points.first().waitFor()

  // In reverse the editor shows the curve as it plays: the preset "Vào nhanh" is fast at the start of the layer.
  await inspector.getByLabel('Đảo ngược').check();await saved()
  await button('Vào nhanh');await saved()
  l=await layer()
  assert.ok(l.reverse&&Ramp.paceAt(l,0)>3.5&&Ramp.paceAt(l,l.duration)<1.1,'fast first')
  assert.equal(await inspector.getByRole('button',{name:'Vào nhanh'}).getAttribute('aria-pressed'),'true')
  await places('reversed')
  await set('#mlSeek',l.at+.02)
  assert.ok(await page.evaluate(()=>+document.querySelector('#mlInspector .ramp-head').getAttribute('x1'))<5,'the playhead starts on the left')
  await inspector.getByLabel('Đảo ngược').uncheck();await saved()

  // Split and joined again; the timeline draws the pieces.
  l=await layer()
  await set('#mlSeek',l.duration/2);await page.getByRole('button',{name:'Tách lớp tại đầu phát'}).click();await saved()
  assert.equal(await page.evaluate(()=>d.layers.length),2)
  const [a,b]=[await layer(0),await layer(1)],cut=a.duration
  close(cut+b.duration,l.duration,1e-6,'length');close(Ramp.sourceTime(b,0),Ramp.sourceTime(l,cut),1e-6,'the second piece goes on')
  await page.locator('#mlTimeline').getByText('Nối',{exact:true}).click();await saved()
  assert.equal(await page.evaluate(()=>d.layers.length),1);close((await layer()).duration,l.duration,1e-6,'joined')

  // Back to a constant speed: the length stays, the curve is gone.
  await button('Tốc độ đều');await saved()
  assert.equal((await layer()).ramp,undefined);close((await layer()).duration,l.duration,1e-6,'length without the curve')
  await click('#mlUndo');await saved();assert.ok((await layer()).ramp)
  // Text has no speed.
  await click('#mlText');await saved()
  assert.equal(await points.count(),0);assert.equal(await inspector.getByRole('button',{name:'Đường cong',exact:true}).count(),0)
  assert.deepEqual(errors,[])
  console.log('OK: speed curves of layers')
 }finally{
  await browser?.close();child.kill()
  await new Promise(ok=>child.exitCode===null?child.once('exit',ok):ok())
  fs.rmSync(home,{recursive:true,force:true,maxRetries:3})
 }
}
test().catch(e=>{console.error(e);process.exitCode=1})

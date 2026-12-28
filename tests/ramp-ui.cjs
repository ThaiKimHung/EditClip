'use strict'
// Browser checks of the speed curve editor: node tests/ramp-ui.cjs (needs Playwright and Chrome).
const {tool}=require('../src/server/platform.cjs')
const Ramp=require('../src/shared/ramp.js')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'luma-ramp-ui-'))
const shots=process.env.LUMA_TEST_SHOTS
const ffmpeg=args=>execFileSync(tool('ffmpeg'),['-v','error','-y',...args],{windowsHide:true,maxBuffer:1<<28})
const close=(a,b,tol,label)=>assert.ok(Math.abs(a-b)<=tol,label+': '+a+' khác '+b)
async function test(){
 const sample=path.join(home,'sample.mp4')
 ffmpeg(['-f','lavfi','-i','testsrc2=s=640x360:r=30','-f','lavfi','-i','sine=frequency=500','-t','10','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',sample])
 const child=spawn(process.execPath,['src/server/server.cjs','--test'],{cwd:root,env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
 let browser
 try{
  const url=await new Promise((ok,no)=>{child.stdout.once('data',d=>ok(String(d).trim()));child.once('exit',()=>no(Error('Server stopped')))})
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true,args:['--autoplay-policy=no-user-gesture-required']})
  const ctx=await browser.newContext({viewport:{width:1366,height:768}}),errors=[]
  ctx.on('page',p=>p.on('pageerror',e=>{errors.push(e.message);console.error(e)}))
  const page=await ctx.newPage()
  page.setDefaultTimeout(20000)
  const click=s=>page.locator(s).click({delay:120})
  const button=name=>page.getByRole('button',{name,exact:true}).click({delay:120})
  const ready=()=>page.waitForFunction(()=>document.querySelector('#projectSaved').textContent==='Đã lưu'&&!document.querySelector('main').inert)
  const state=async()=>(await fetch(url+'state?pid=default')).json()
  const clip=async(i=0)=>(await ready(),(await state()).clips[i])
  const ramp=()=>page.evaluate(()=>structuredClone(cur().ramp))
  const set=(selector,value)=>page.locator(selector).evaluate((node,value)=>{node.value=value;node.dispatchEvent(new Event('input'));node.dispatchEvent(new Event('change'))},String(value))
  const shot=async name=>{if(shots)await page.screenshot({path:path.join(shots,name)})}
  const points=page.locator('.ramp-point')
  const seconds=text=>{const [m,s]=text.split(':');return 60*m+ +s}

  await page.goto(url+'editor?pid=default');await ready()
  await page.setInputFiles('#files',sample)
  await page.waitForFunction(()=>v.readyState>=2);await ready()

  // Constant speed stays as before; the curve starts flat at that speed.
  assert.equal(await page.getAttribute('#speedFlat','aria-pressed'),'true')
  assert.equal(await page.isVisible('#rampEditor'),false)
  await set('#speed',2);await ready()
  await click('#speedCurve')
  assert.equal(await page.getAttribute('#speedCurve','aria-pressed'),'true')
  assert.equal(await page.isVisible('#speed'),false)
  assert.equal(await points.count(),5)
  assert.deepEqual((await ramp()).map(x=>x.v),[2,2,2,2,2])
  assert.equal(await page.textContent('#duration'),'00:05.0')

  // Presets set the curve, the length and the labels.
  await button('Đạn bay')
  assert.deepEqual(await ramp(),Ramp.presets.bullet.points)
  assert.equal(await page.getByRole('button',{name:'Đạn bay',exact:true}).getAttribute('aria-pressed'),'true')
  const length=Ramp.length(Ramp.presets.bullet.points,10)
  close(seconds(await page.textContent('#duration')),length,.06,'length')
  assert.match(await page.textContent('#outlen'),/Đoạn này dài .* khi xuất/)
  assert.match(await page.textContent('.clip small'),/đường cong/)
  assert.equal(await page.locator('#smooth').isDisabled(),false)
  await ready();assert.deepEqual((await state()).clips[0].ramp,Ramp.presets.bullet.points)
  await page.locator('#speedTitle').evaluate(n=>n.scrollIntoView({block:'start'}))
  await shot('ramp-bullet.png')

  // Keyboard: labels, moving, snapping, removing and adding, and focus kept.
  assert.equal(await points.nth(1).getAttribute('aria-label'),'Điểm 2, 30%, 3 lần')
  await page.evaluate(()=>{v.currentTime=5});await page.waitForFunction(()=>!v.seeking)
  await points.nth(2).focus()
  await page.keyboard.press('ArrowUp')
  assert.ok((await ramp())[2].v>.25)
  await page.keyboard.press('ArrowLeft')
  close((await ramp())[2].p,.41,1e-9,'moved left')
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),await points.nth(2).getAttribute('aria-label'))
  for(let i=0;i<40;i++)await page.keyboard.press('ArrowRight')
  close((await ramp())[2].p,.57,1e-9,'stops at the next point')
  await page.keyboard.press('Delete')
  assert.equal(await points.count(),5)
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),await points.nth(1).getAttribute('aria-label'))
  await points.nth(0).focus();await page.keyboard.press('Delete')
  assert.equal(await points.count(),5,'the ends stay')
  await page.keyboard.press('ArrowRight');assert.equal((await ramp())[0].p,0)
  assert.equal(await page.evaluate(()=>v.currentTime),5,'the keys of a point leave the playhead alone')
  await button('＋ Thêm điểm')
  assert.equal(await points.count(),6)
  assert.ok(await page.evaluate(()=>document.activeElement.classList.contains('ramp-point')))
  for(let i=0;i<8;i++)if(await page.getByRole('button',{name:'＋ Thêm điểm'}).isEnabled())await button('＋ Thêm điểm')
  assert.equal(await points.count(),12)
  assert.ok(await page.getByRole('button',{name:'＋ Thêm điểm'}).isDisabled())

  // One drag is one undo step, a press without moving is none.
  await button('Anh hùng');await ready()
  const before=await ramp(),node=await points.nth(2).boundingBox()
  const x=node.x+node.width/2,y=node.y+node.height/2
  await points.nth(2).click({delay:120})
  assert.deepEqual(await ramp(),before)
  const steps=await page.evaluate(()=>historyStack.length)
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+20,y-30,{steps:5})
  assert.notDeepEqual(await ramp(),before);await page.keyboard.press('Escape');await page.mouse.move(x+40,y-40);await page.mouse.up()
  assert.deepEqual(await ramp(),before,'Escape takes the drag back');assert.equal(await page.evaluate(()=>historyStack.length),steps)
  await page.mouse.move(x,y);await page.mouse.down()
  for(let i=1;i<=10;i++){await page.mouse.move(x+i*3,y-i*4);await page.waitForTimeout(i===5?1100:30)}
  await page.mouse.up();await ready()
  const dragged=await ramp()
  assert.ok(dragged[2].p>before[2].p&&dragged[2].v>before[2].v,JSON.stringify(dragged[2]))
  assert.deepEqual((await clip()).ramp,dragged)
  await click('#undo');await ready()
  assert.deepEqual(await ramp(),before,'one step for the whole drag')
  await click('#redo');await ready()
  assert.deepEqual(await ramp(),dragged)

  // Preview: the rate follows the curve while playing, and the clock is output time.
  await button('Đạn bay');await ready()
  const curve=Ramp.curve(Ramp.presets.bullet.points,10)
  await set('#seek',0)
  const rates=[]
  await click('#play')
  const until=curve.out(5.6)
  for(;;){
   const at=await page.evaluate(()=>({t:v.currentTime,rate:v.playbackRate,clock:document.querySelector('#seek').value}))
   rates.push(at)
   if(+at.clock>=until||rates.length>400)break
   await page.waitForTimeout(100)
  }
  await click('#play')
  assert.ok(rates.some(x=>x.rate>2.8),'fast part');assert.ok(rates.some(x=>x.rate<.3),'slow part')
  for(const x of rates.slice(2))if(x.t>.3&&x.t<9.7)close(Math.log(x.rate/curve.speedAt(curve.out(x.t))),0,.35,'rate at '+x.t)
  for(const x of rates.slice(2))close(+x.clock,curve.out(x.t),.15,'clock at '+x.t)
  // Seeking goes through the mapping.
  await set('#seek',(curve.length/2).toFixed(2))
  await page.waitForFunction(()=>!v.seeking)
  close(await page.evaluate(()=>v.currentTime),curve.src(+(curve.length/2).toFixed(2)),.05,'seek')
  await page.locator('#speedTitle').evaluate(n=>n.scrollIntoView({block:'start'}))
  await points.nth(2).focus()
  await shot('ramp-playhead.png')

  // Splitting cuts the curve: every source moment keeps its speed.
  const speeds=(list,from,to)=>s=>Ramp.speedAt(list,(s-from)/(to-from))
  const original=speeds(Ramp.presets.bullet.points,0,10)
  await page.evaluate(()=>{v.currentTime=5})
  await page.waitForFunction(()=>!v.seeking)
  await click('#split');await ready()
  const parts=(await state()).clips
  assert.equal(parts.length,2)
  for(const part of parts)for(let s=part.start+.01;s<part.end;s+=.25)close(speeds(part.ramp,part.start,part.end)(s)/original(s),1,.09,'split at '+s)
  close(Ramp.length(parts[0].ramp,5)+Ramp.length(parts[1].ramp,5),length,2/30,'length kept')
  // Trimming and lengthening as well.
  await set('#start',6);await ready()
  const trimmed=await clip(1)
  for(let s=6.01;s<10;s+=.25)close(speeds(trimmed.ramp,6,10)(s)/original(s),1,.12,'trimmed at '+s)
  await set('#start',5);await ready()
  const longer=await clip(1)
  for(let s=6.01;s<10;s+=.25)close(speeds(longer.ramp,5,10)(s)/original(s),1,.16,'lengthened at '+s)
  // Duplicating copies the curve deeply.
  await click('#copy')
  await points.nth(0).focus();await page.keyboard.press('ArrowUp');await ready()
  const copies=(await state()).clips
  assert.notEqual(copies[2].ramp[0].v,copies[1].ramp[0].v)
  // "Chia đều" cuts the curve with the clip.
  await click('#del');await click('#del');await ready()
  await click('#aiTab');await set('#seconds',2);await click('#divide');await ready()
  const pieces=(await state()).clips
  assert.ok(pieces.length>=3)
  for(const part of pieces)for(let s=part.start+.05;s<part.end;s+=.3)close(speeds(part.ramp,part.start,part.end)(s)/speeds(parts[0].ramp,0,5)(s),1,.1,'divided at '+s)
  await click('#editTab')
  while(await page.evaluate(()=>d.clips.length>1))await click('#undo')
  await ready()

  // The layer window follows the curve too.
  await page.evaluate(()=>{delete d.clips[0].ramp;d.clips.length=1;d.clips[0].end=10;d.clips[0].start=0;d.clips[0].ramp=structuredClone(Ramp.presets.bullet.points);refresh()})
  await click('#multi')
  await page.waitForFunction(()=>mlBase.readyState>=2)
  await set('#mlSeek',curve.out(5).toFixed(2))
  await page.waitForFunction(()=>!mlBase.seeking)
  close(await page.evaluate(()=>mlBase.currentTime),5,.1,'layer window seek')
  await click('#mlPlay');await page.waitForTimeout(600)
  close(await page.evaluate(()=>mlBase.playbackRate),.25,.03,'layer window rate')
  await click('#mlPlay');await click('#mlClose')

  // Back to a constant speed: the curve is gone.
  await click('#speedFlat');await ready()
  assert.equal((await clip()).ramp,undefined)
  await click('#undo');await ready()
  assert.ok((await clip()).ramp)

  // The export is as long as the editor says.
  await button('Đạn bay');await ready()
  const said=seconds(await page.textContent('#duration'))
  await click('#export');await click('#merge')
  await page.waitForFunction(()=>/Đã xuất|lỗi|không/i.test(document.querySelector('#status').textContent),null,{timeout:120000})
  assert.match(await page.textContent('#status'),/Đã xuất/)
  const out=path.join(home,'Renders',fs.readdirSync(path.join(home,'Renders')).find(x=>x.endsWith('.mp4')))
  const info=JSON.parse(execFileSync(tool('ffprobe'),['-v','error','-show_entries','stream=codec_type,duration','-of','json',out])).streams
  close(+info.find(x=>x.codec_type==='video').duration,said,.06,'export length')
  // One exported frame against the preview at the same output time.
  const grey=(file,at)=>execFileSync(tool('ffmpeg'),['-v','error',...(at===undefined?[]:['-ss',String(at)]),'-i',file,'-frames:v','1','-vf','scale=64:36,format=gray','-f','rawvideo','-'])
  const at=curve.out(5)
  await set('#seek',at.toFixed(2));await page.waitForFunction(()=>!v.seeking)
  await page.evaluate(()=>{for(const id of ['subtitle','headline'])document.getElementById(id).textContent=''})
  await page.locator('#frame').screenshot({path:path.join(home,'preview.png')})
  // The same source frame: closer to the export at this time than a fifth of a second of source away.
  const own=grey(path.join(home,'preview.png'))
  const differ=t=>{const other=grey(out,t.toFixed(3));let off=0;for(let i=0;i<own.length;i++)off+=Math.abs(own[i]-other[i]);return off/own.length}
  const same=differ(at),early=differ(curve.out(4.8)),late=differ(curve.out(5.2))
  assert.ok(same<early&&same<late&&same<25,'preview and export frame: '+[early,same,late].map(x=>x.toFixed(1)))

  // The next clip begins to play during a drag: the drag ends there, and neither it nor a later Escape reaches that clip.
  for(const second of [undefined,[{p:0,v:.5},{p:1,v:.5}],[0,.25,.5,.75,1].map(p=>({p,v:3}))])for(const late of [false,true])for(const amid of [false,true]){
   await page.evaluate(second=>{
    const {ramp,...c}=structuredClone(d.clips[0])
    d.clips=[{...c,start:0,end:3,ramp:[0,.25,.5,.75,1].map(p=>({p,v:1}))},{...c,start:3,end:6,...(second?{ramp:second}:{})}]
    idx=0;historyStack.clear();refresh()
   },second)
   await points.nth(3).scrollIntoViewIfNeeded()
   const spot=await points.nth(3).boundingBox(),left=spot.x+spot.width/2,high=spot.y+spot.height/2
   await page.mouse.move(left,high);await page.mouse.down();await page.mouse.move(left+4,high-20,{steps:4})
   const made=await ramp();assert.ok(made[3].v>1)
   await page.keyboard.press('Delete');assert.deepEqual(await ramp(),made,'keys wait until the drag has ended')
   // Playback also moves on in the middle of a change, when the preview is drawn for it.
   if(amid)await page.evaluate(()=>new Promise(ok=>{v.addEventListener('seeked',()=>{Object.defineProperty(v,'paused',{get:()=>false,configurable:true});ok()},{once:true});v.currentTime=3}))
   else await page.evaluate(()=>select(1))
   await page.mouse.move(left+10,high-30);assert.equal(await page.evaluate(()=>{delete v.paused;return idx}),1)
   if(amid)made.splice(0,5,...await page.evaluate(()=>structuredClone(d.clips[0].ramp)))
   await page.mouse.move(left+14,high-40)
   if(late)await page.mouse.up()
   await page.keyboard.press('Escape');await page.mouse.up();await ready()
   const both=await page.evaluate(()=>d.clips.map(c=>c.ramp)),label=JSON.stringify([second,late,amid])
   assert.deepEqual(both[0],made,label);assert.deepEqual(both[1]||undefined,second,label)
   assert.deepEqual((await state()).clips.map(c=>c.ramp||undefined),[made,second],label);assert.equal(await page.evaluate(()=>historyStack.length),1,label)
  }

  // The studio page loads the shared mapping as well.
  await page.goto(url+'?pid=default')
  await page.waitForFunction(()=>window.Ramp&&window.Track)
  assert.deepEqual(errors,[])
  console.log('OK: speed curve editor')
 }finally{
  await browser?.close();child.kill()
  await new Promise(ok=>child.exitCode===null?child.once('exit',ok):ok())
  fs.rmSync(home,{recursive:true,force:true,maxRetries:3})
 }
}
test().catch(e=>{console.error(e);process.exitCode=1})

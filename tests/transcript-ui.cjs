'use strict'
// Browser checks of the transcript panel: node tests/transcript-ui.cjs (needs Playwright and Chrome).
const {tool}=require('../src/server/platform.cjs')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'luma-transcript-ui-'))
const shots=process.env.LUMA_TEST_SHOTS
const close=(a,b,limit,label)=>assert.ok(Math.abs(a-b)<=limit,(label||'')+' '+a+' ≠ '+b)
const lines=[
 {s:.5,e:2.5,t:'xin chào ừm các bạn',times:[.5,.9,1.3,1.7,2.1]},
 {s:4,e:6,t:'hôm nay chúng ta học',times:[4,4.4,4.8,5.2,5.6]},
 {s:6.5,e:7.5,t:'câu này đã sửa',times:[6.5,7]}]
async function test(){
 const sample=path.join(home,'sample.mp4')
 execFileSync(tool('ffmpeg'),['-v','error','-y','-f','lavfi','-i','testsrc2=s=640x360:r=30','-f','lavfi','-i','sine=frequency=500','-t','8','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',sample],{windowsHide:true})
 const child=spawn(process.execPath,['src/server/server.cjs','--test'],{cwd:root,env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
 let browser
 try{
  const url=await new Promise((ok,no)=>{child.stdout.once('data',d=>ok(String(d).trim()));child.once('exit',()=>no(Error('Server stopped')))})
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true,args:['--autoplay-policy=no-user-gesture-required']})
  const ctx=await browser.newContext({viewport:{width:1366,height:768}}),errors=[]
  ctx.on('page',p=>p.on('pageerror',e=>{errors.push(e.message);console.error(e)}))
  const page=await ctx.newPage()
  page.setDefaultTimeout(30000)
  const click=s=>page.locator(s).click()
  const ready=()=>page.waitForFunction(()=>document.querySelector('#projectSaved').textContent==='Đã lưu'&&!document.querySelector('main').inert)
  const state=async()=>(await fetch(url+'state?pid=default')).json()
  const store=async data=>{
   data._revision=(await state())._revision
   const r=await fetch(url+'save?pid=default',{method:'POST',headers:{origin:new URL(url).origin},body:JSON.stringify(data)})
   assert.ok(r.ok,await r.text())
  }
  const shot=async name=>{if(shots)await page.screenshot({path:path.join(shots,name)})}
  const word=(text,nth=0)=>page.locator('#trText .tr-u',{hasText:new RegExp('^'+text+'$')}).nth(nth)
  const struck=()=>page.locator('#trText .tr-cut').allTextContents()
  const picked=()=>page.locator('#trText .tr-sel').allTextContents()
  const removed=async(i=0)=>((await state()).clips[i].removed||[]).map(r=>r.map(x=>+x.toFixed(2)))
  const drag=async(a,b)=>{
   await a.scrollIntoViewIfNeeded()
   const from=await a.boundingBox(),to=await b.boundingBox()
   await page.mouse.move(from.x+from.width/2,from.y+from.height/2);await page.mouse.down()
   await page.mouse.move(to.x+to.width/2,to.y+to.height/2,{steps:6});await page.mouse.up()
  }
  // Samples the player while it plays for a while, from a source time.
  const played=(video,from,ms)=>page.evaluate(([video,from,ms])=>new Promise(ok=>{
   const node=document.querySelector(video),seen=[]
   const go=()=>{
    node.muted=true
    const start=performance.now()
    const watch=()=>{
     seen.push(node.currentTime)
     if(performance.now()-start<ms)requestAnimationFrame(watch)
     else ok(seen)
    }
    watch()
   }
   if(from===null)return go()
   node.currentTime=from
   node.addEventListener('seeked',()=>{node.play();go()},{once:true})
  }),[video,from,ms])

  await page.goto(url+'editor?pid=default');await ready()
  await click('#textTab')
  assert.match(await page.textContent('#transcript .tr-empty'),/Thêm video/)
  await page.setInputFiles('#files',sample)
  await page.waitForFunction(()=>v.readyState>=2);await ready()
  // No transcript yet: the panel says so and offers recognition.
  assert.match(await page.textContent('#transcript .tr-empty'),/Chưa có lời thoại/)
  assert.ok(await page.getByRole('button',{name:'Tạo phụ đề toàn bộ'}).filter({visible:true}).count())
  assert.ok(await page.locator('#trText').isHidden())
  await shot('transcript-empty.png')

  const project=await state()
  project.clips[0].lines=lines
  await store(project);await page.reload();await ready()
  await click('#textTab')
  await page.waitForFunction(()=>v.readyState>=2)
  assert.deepEqual(await page.locator('#trText .tr-u').allTextContents(),
   ['[0,5 s]','xin','chào','ừm','các','bạn','[1,5 s]','hôm','nay','chúng','ta','học','[0,5 s]','câu này đã sửa','[0,5 s]'])
  assert.equal(await page.getAttribute('#trText','role'),'listbox')
  assert.equal(await page.getAttribute('#trText','aria-multiselectable'),'true')
  assert.match(await page.textContent('#trText .tr-head'),/Đoạn 1 · sample\.mp4 · 0:00/)
  assert.ok(await page.isDisabled('#trCut'))

  // A click seeks and selects one word.
  await word('chào').click()
  await page.waitForFunction(()=>Math.abs(v.currentTime-.9)<.02)
  assert.deepEqual(await picked(),['chào'])
  await page.waitForFunction(()=>document.querySelector('#trText .tr-now')?.textContent==='chào')

  // Drag selects a range; the button cuts it; the text stays, struck through.
  await drag(word('ừm'),word('các'))
  assert.deepEqual(await picked(),['ừm','các'])
  await click('#trCut');await ready()
  assert.deepEqual(await struck(),['ừm','các'])
  // No pause inside the line: the cut starts and ends on the neighbouring words.
  assert.deepEqual(await removed(),[[1.3,2.1]])
  assert.match(await page.textContent('#trLive'),/Đã cắt 2 từ, ngắn đi 0,8 giây/)
  assert.equal(await page.textContent('#duration'),'00:07.2')
  assert.match(await word('ừm').getAttribute('aria-label'),/đã cắt/)
  // The playhead stays at the joint: the first picture after it.
  await page.waitForFunction(()=>Math.abs(v.currentTime-2.1)<.05)
  assert.ok(await page.isDisabled('#trCut'));assert.ok(await page.isEnabled('#trBack'))
  assert.equal(await page.evaluate(()=>document.activeElement.id),'trText','the disabled button hands focus to the text')
  await shot('transcript-cut.png')

  // Selecting struck text offers to restore it.
  await click('#trBack');await ready()
  assert.deepEqual(await struck(),[]);assert.deepEqual(await removed(),[])

  // Keyboard: arrows move by word and do not move the playhead, Shift extends, Delete cuts.
  await word('xin').click()
  await page.keyboard.press('ArrowRight')
  assert.deepEqual(await picked(),['chào'])
  assert.equal(await page.evaluate(()=>document.getElementById(document.getElementById('trText').getAttribute('aria-activedescendant')).textContent),'chào')
  close(await page.evaluate(()=>v.currentTime),.5,.05,'arrows must not seek')
  await page.keyboard.press('Shift+ArrowRight');await page.keyboard.press('Shift+ArrowRight')
  assert.deepEqual(await picked(),['chào','ừm','các'])
  await page.keyboard.press('Shift+ArrowLeft')
  assert.deepEqual(await picked(),['chào','ừm'])
  await page.keyboard.press('Delete');await ready()
  assert.deepEqual(await struck(),['chào','ừm'])
  assert.equal(await page.evaluate(()=>document.activeElement.id),'trText','focus stays on the list')
  await page.keyboard.press('ControlOrMeta+z');await ready()
  assert.deepEqual(await struck(),[])
  await page.keyboard.press('ControlOrMeta+Shift+z');await ready()
  assert.deepEqual(await struck(),['chào','ừm'])
  await click('#undo');await ready()
  assert.deepEqual(await removed(),[])
  await word('xin').click();await page.keyboard.press('End')
  assert.deepEqual(await picked(),['[0,5 s]'])
  await page.keyboard.press('Home');await page.keyboard.press('ArrowDown')
  assert.notDeepEqual(await picked(),['[0,5 s]'],'down goes to the next line')
  // Shift+click extends.
  await word('hôm').click();await word('ta').click({modifiers:['Shift']})
  assert.deepEqual(await picked(),['hôm','nay','chúng','ta'])

  // A long pause is cut like a word, and playback jumps over it.
  await word('\\[1,5 s\\]').click();await click('#trCut');await ready()
  assert.deepEqual(await removed(),[[2.58,3.92]])
  assert.match(await page.textContent('#trLive'),/1 khoảng lặng/)
  let seen=await played('#v',2.2,1200)
  assert.ok(seen.some(t=>t>4.1),'played past the cut: '+seen.at(-1))
  assert.ok(!seen.some(t=>t>2.7&&t<3.85),'the cut part was played')
  await page.evaluate(()=>v.pause())

  // Split: each half keeps its own ranges.
  await word('chúng').click();await drag(word('chúng'),word('chúng'));await click('#trCut');await ready()
  await page.evaluate(()=>v.currentTime=4.3)
  await page.waitForFunction(()=>!v.seeking)
  await click('#split');await ready()
  let clips=(await state()).clips
  assert.equal(clips.length,2)
  assert.deepEqual(await removed(0),[[2.58,3.92]]);assert.deepEqual(await removed(1),[[4.8,5.2]])
  assert.equal(await page.locator('#trText .tr-clip').count(),2)
  assert.deepEqual(await struck(),['[1,5 s]','chúng'])
  await click('#undo');await ready()
  assert.equal((await state()).clips.length,1)

  // Changing the out point so that only removed parts remain is refused.
  await click('#editTab')
  const before=await state()
  before.clips[0].removed=[[0,3]]
  await store(before);await page.reload();await ready()
  await page.fill('#end','2.5');await page.locator('#end').blur()
  assert.match(await page.textContent('#status'),/chỉ còn phần đã cắt/)
  assert.equal((await state()).clips[0].end,8)
  // A removed start: the player starts at the first kept picture.
  await page.waitForFunction(()=>v.readyState>=2&&Math.abs(v.currentTime-3)<.02)
  await click('#textTab')
  // Cutting everything is refused too.
  await word('xin').click();await page.keyboard.press('ControlOrMeta+a');await page.keyboard.press('Delete')
  assert.match(await page.textContent('#trLive'),/Không thể cắt hết/)
  assert.deepEqual(await removed(),[[0,3]])
  await word('xin').click();await click('#trBack');await ready()

  // A new clip from the selection goes after the current one.
  const reset=await state()
  delete reset.clips[0].removed
  await store(reset);await page.reload();await ready();await click('#textTab')
  await drag(word('hôm'),word('nay'))
  await click('#trClip');await ready()
  clips=(await state()).clips
  assert.equal(clips.length,2)
  close(clips[1].start,3.92,.01,'new start');close(clips[1].end,4.8,.01,'new end')
  assert.deepEqual(clips[1].lines.map(l=>l.t),[lines[1].t])
  assert.equal(await page.evaluate(()=>idx),1)
  await click('#undo');await ready()

  // Search without accents, next and previous.
  await page.fill('#trFind','chao')
  assert.equal(await page.textContent('#trFound'),'1/1');assert.deepEqual(await picked(),['chào'])
  await page.fill('#trFind','c')
  const total=+(await page.textContent('#trFound')).split('/')[1]
  assert.ok(total>=3)
  await click('#trNext');assert.equal(await page.textContent('#trFound'),'2/'+total)
  await click('#trPrev');await click('#trPrev');assert.equal(await page.textContent('#trFound'),total+'/'+total)
  await page.fill('#trFind','zzz');assert.equal(await page.textContent('#trFound'),'Không thấy')
  await page.fill('#trFind','')

  // Batch cuts tell what they save before they are applied.
  await click('#trBatch summary')
  await page.waitForFunction(()=>document.querySelector('#trFillers').textContent.includes('('))
  assert.match(await page.textContent('#trFillers'),/Cắt mọi từ đệm \(1 chỗ, ngắn đi 0,4 giây\)/)
  assert.match(await page.textContent('#trPauses'),/dài hơn 1,0 giây \(1 chỗ, ngắn đi 1,3 giây\)/)
  await page.fill('#trMin','0.5')
  assert.match(await page.textContent('#trPauses'),/dài hơn 0,5 giây \(4 chỗ/)
  await shot('transcript-batch.png')
  await click('#trFillers');await ready()
  assert.deepEqual(await struck(),['ừm'])
  assert.ok(await page.isDisabled('#trFillers'))
  await click('#trPauses');await ready()
  assert.match(await page.textContent('#trLive'),/Đã cắt 4 chỗ/)
  assert.equal((await struck()).length,5)
  await click('#trBatch summary')

  // The layer window also jumps over a cut shorter than its usual drift allowance.
  const layered=await state()
  layered.clips[0].removed=[[1,1.1],[2,3]]
  await store(layered);await page.reload();await ready()
  await click('#multi')
  await page.waitForFunction(()=>document.querySelector('#mlBase').readyState>=2)
  await click('#mlPlay')
  seen=await played('#mlBase',null,2800)
  assert.ok(seen.at(-1)>3.3,'layer window played on: '+seen.at(-1))
  assert.ok(!seen.some(t=>t>2.1&&t<2.9),'the layer window played the cut part')
  const inside=seen.filter(t=>t>1.02&&t<1.08).length
  assert.ok(inside<=2,'the short cut was played: '+inside+' frames')
  const back=seen.filter((t,i)=>i&&t<seen[i-1]-.05).length
  assert.equal(back,0,'no jumping back and forth')
  await click('#mlPlay');await click('#mlClose')

  // A two hour transcript of about 20 000 words.
  const long=await state()
  long.assets[0].len=7200
  const words=['hôm','nay','chúng','ta','sẽ','nói','về','ừm']
  long.clips=[{...long.clips[0],start:0,end:7200,removed:undefined,lines:Array.from({length:2500},(_,i)=>({s:i*2.8,e:i*2.8+2.2,t:words.join(' '),times:words.map((w,k)=>+(i*2.8+k*.27).toFixed(3))}))}]
  await store(long);await page.reload();await ready()
  const times=await page.evaluate(async()=>{
   const paint=()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))
   const timed=async fn=>{const t=performance.now();fn();document.body.offsetHeight;await paint();return Math.round(performance.now()-t)}
   const out={}
   out.open=await timed(()=>document.getElementById('textTab').click())
   out.units=document.querySelectorAll('#trText .tr-u').length
   let t=performance.now()
   for(let i=0;i<2000;i++)Transcript.tick(0,i*3.3)
   out.tick=+((performance.now()-t)/2000).toFixed(3)
   const all=document.querySelectorAll('#trText .tr-u')
   const press=(type,node)=>node.dispatchEvent(new PointerEvent(type,{bubbles:true,button:0,buttons:1}))
   out.select=await timed(()=>{press('pointerdown',all[10000]);press('pointerup',all[10000])})
   out.cut=await timed(()=>document.getElementById('trCut').click())
   out.undo=await timed(()=>document.getElementById('undo').click())
   out.search=await timed(()=>{const f=document.getElementById('trFind');f.value='chung ta';f.dispatchEvent(new Event('input'))})
   out.batch=await timed(()=>document.querySelector('#trBatch summary').click())
   out.fillers=await timed(()=>document.getElementById('trFillers').click())
   out.ranges=d.clips[0].removed.length
   out.scroll=await timed(()=>document.getElementById('trText').scrollTop=1e7)
   out.plan=(()=>{const t=performance.now();Auto.plan(d.clips[0],d.opt);return Math.round(performance.now()-t)})()
   return out
  })
  console.log('20 000 words (ms):',JSON.stringify(times))
  assert.ok(times.units>=20000)
  assert.equal(times.ranges,500)
  assert.match(await page.textContent('#trLive'),/tối đa 500 chỗ cắt, còn 2000 chỗ/)
  assert.ok(times.tick<2,'per frame '+times.tick)
  assert.ok(times.select<500&&times.scroll<500,'selection and scrolling stay fluent')
  await shot('transcript-long.png')
  // While playing, the list follows the word being heard, except while the reader is moving it.
  const visible=()=>page.evaluate(()=>{
   const box=document.getElementById('trText').getBoundingClientRect(),now=document.querySelector('#trText .tr-now')?.getBoundingClientRect()
   return !!now&&now.top>=box.top-1&&now.bottom<=box.bottom+1
  })
  await page.evaluate(()=>{document.getElementById('trText').scrollTop=1e7;document.getElementById('trText').dispatchEvent(new Event('wheel'));v.muted=true;v.currentTime=.5;v.play()})
  await page.waitForTimeout(800)
  assert.ok(!await visible(),'the list must not move under the reader')
  await page.waitForTimeout(3700)
  await page.evaluate(()=>{v.currentTime=.5;v.play()})
  await page.waitForFunction(()=>document.getElementById('trText').scrollTop<2000)
  await page.waitForTimeout(200)
  assert.ok(await visible(),'the word being heard is scrolled into view')
  await page.evaluate(()=>v.pause())

  // AI Clips preview jumps over removed parts too, and hands them to the editor.
  const handed=await state(),source=handed.clips[0]
  handed.assets[0].len=8
  handed.clips=[]
  handed.studio={items:[{id:source.id,start:0,end:8,volume:1,title:'Cảnh',lines:[],removed:[[1,2]],selected:true,score:80,why:[],points:{},story:{}}],opt:{ratio:'16:9',face:false,headline:false,subs:false}}
  await store(handed)
  await page.goto(url+'?pid=default')
  await page.waitForFunction(()=>document.querySelector('#preview')?.readyState>=2)
  await page.locator('#preview').scrollIntoViewIfNeeded()
  seen=await played('#preview',.7,900)
  assert.ok(seen.at(-1)>2.1,'AI Clips played on: '+seen.at(-1))
  assert.ok(!seen.some(t=>t>1.1&&t<1.95),'AI Clips played the removed part')
  await page.evaluate(()=>document.querySelector('#preview').pause())
  await click('#send');await page.waitForURL(/editor/);await ready()
  assert.deepEqual((await state()).clips[0].removed,[[1,2]])
  assert.deepEqual(errors,[])
  console.log('OK: select, cut, restore, undo, keyboard, split, new clip, search, batch, playback in three places, long transcript')
 }finally{
  await browser?.close()
  if(child.exitCode===null){child.kill();await require('node:events').once(child,'exit')}
 }
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))

'use strict'
// Text style panel in real Chrome: presets, custom controls, saved styles, apply to all, undo, export agreement.
const {tool}=require('../src/server/platform.cjs')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(os.tmpdir(),'luma-text-ui-'))
const sample=path.join(home,'sample.mp4')
async function test(){
 const child=spawn(process.execPath,['src/server/server.cjs','--test'],{cwd:root,env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
 let browser
 try{
  const url=await new Promise((ok,no)=>{child.stdout.once('data',d=>ok(String(d).trim()));child.once('exit',()=>no(Error('Server stopped')))})
  execFileSync(tool('ffmpeg'),['-loglevel','error','-f','lavfi','-i','color=c=0x2f5fa0:size=640x360:rate=30','-f','lavfi','-i','sine=frequency=500','-t','3','-c:v','libx264','-c:a','aac',sample],{windowsHide:true})
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true})
  const page=await (await browser.newContext({viewport:{width:1366,height:768}})).newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(8000)
  const click=s=>page.locator(s).click()
  const ready=()=>page.waitForFunction(()=>document.querySelector('#projectSaved').textContent==='Đã lưu'&&document.querySelector('#mlStatus').textContent!=='')
  const shot=async name=>{if(process.env.LUMA_TEST_SHOTS)await page.screenshot({path:path.join(process.env.LUMA_TEST_SHOTS,name+'.png')})}
  await page.goto(url+'editor')
  await page.waitForFunction(()=>document.querySelector('#projectSaved').textContent==='Đã lưu')
  await page.setInputFiles('#files',sample)
  await page.waitForSelector('#library .asset')
  await click('#library .asset')
  await click('#multi')
  // Layers live in the page; read them through the timeline project that is saved to the server.
  const pid=new URL(page.url()).searchParams.get('pid')||'default'
  const layers=async()=>{
   await page.waitForTimeout(250)
   return (await (await fetch(url+'state?pid='+pid)).json()).layers
  }
  const panel=page.locator('#mlInspector')
  const preset=name=>panel.locator('.tx-grid button',{hasText:name})
  const styleOf=({font,bold,color,stroke,box,shade,upper,effect,hot})=>({font,bold,color,stroke,box,shade,upper,effect,hot})

  await click('#mlSub');await click('#mlSub');await click('#mlText')
  await panel.locator('textarea').fill('Đặng Thị Ngọc ơi 100%')
  await panel.locator('textarea').blur()
  await ready()
  let rows=await layers()
  assert.deepEqual(rows.map(r=>r.kind),['subtitle','subtitle','text'])
  assert.equal(await panel.locator('.tx-grid button').count(),14)
  assert.equal(await preset('Gốc').getAttribute('aria-pressed'),'true')
  assert.equal(await page.locator('#mlOverlay .li-text svg').count(),0)
  await shot('panel-presets')

  await preset('Vàng nổi').click()
  await ready()
  rows=await layers()
  assert.equal(rows[2].color,'#ffe135');assert.equal(rows[2].upper,true)
  assert.equal(rows[2].text,'Đặng Thị Ngọc ơi 100%')
  assert.equal(rows[2].scale,.08);assert.equal(rows[2].x,.5)
  assert.equal(await preset('Vàng nổi').getAttribute('aria-pressed'),'true')
  assert.equal(await page.locator('#mlOverlay .li-text svg text tspan').last().textContent(),'ĐẶNG THỊ NGỌC ƠI 100%')
  // Focus stays on the button that was used although the panel was rebuilt.
  assert.equal(await page.evaluate(()=>document.activeElement.textContent.includes('Vàng nổi')),true)

  // Custom controls, with the details staying open over redraws.
  await panel.locator('summary',{hasText:'Tùy chỉnh chữ'}).click()
  await panel.getByLabel('Phông chữ').selectOption('tahoma')
  await panel.getByLabel('Tự xuống dòng').check()
  await panel.getByRole('slider',{name:'Độ dày viền (%)'}).press('ArrowLeft')
  await panel.getByRole('button',{name:'Canh trái'}).click()
  await ready()
  rows=await layers()
  assert.equal(rows[2].font,'tahoma');assert.equal(rows[2].wrap,.8);assert.equal(rows[2].align,'left')
  assert.equal(rows[2].stroke.w,.74)
  assert.equal(await panel.locator('details',{hasText:'Tùy chỉnh chữ'}).getAttribute('open'),'')
  assert.equal(await panel.getByRole('button',{name:'Canh trái'}).getAttribute('aria-pressed'),'true')
  await panel.locator('summary',{hasText:'Tùy chỉnh chữ'}).evaluate(x=>x.scrollIntoView())
  await shot('panel-details')
  await panel.getByLabel('Kiểu hiệu ứng').selectOption('karaoke')
  await panel.getByLabel('Màu chữ đang đọc').fill('#ff0000')
  await ready()
  assert.equal((await layers())[2].hot,'#ff0000')
  await panel.locator('h4',{hasText:'Hiệu ứng chữ'}).scrollIntoViewIfNeeded()
  await shot('panel-custom')
  // A font without Vietnamese letters is replaced and the panel says so.
  await panel.getByLabel('Phông chữ').selectOption('impact')
  assert.equal(await panel.locator('.tx-note',{hasText:'Arial'}).count(),1)
  await panel.getByLabel('Phông chữ').selectOption('tahoma')

  // Saved styles: stored, reused, shown as plain text, deleted; broken storage is ignored.
  const name='<img src=x onerror=alert(1)>'
  await panel.getByLabel('Tên kiểu').fill(name)
  await panel.getByRole('button',{name:'Lưu kiểu của tôi'}).click()
  assert.equal(await panel.locator('.tx-mine img').count(),0)
  assert.equal(await panel.locator('.tx-mine .tx-card').getAttribute('title'),name)
  const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('lumacut.textstyles')))
  assert.equal(stored.length,1);assert.equal(stored[0].style.effect,'karaoke')
  await preset('Hộp trắng').click()
  await panel.locator('.tx-mine .tx-card').click()
  await ready()
  rows=await layers()
  assert.equal(rows[2].font,'tahoma');assert.equal(rows[2].effect,'karaoke');assert.equal(rows[2].wrap,.8)

  // Apply to all subtitles is one undo step and leaves locked layers and other kinds alone.
  await page.locator('#mlTimeline .lt-kind',{hasText:'Phụ đề'}).first().click()
  await preset('Tin nóng').click()
  await ready()
  const before=await layers()
  await panel.getByRole('button',{name:'Áp dụng cho mọi phụ đề'}).click()
  assert.match(await panel.locator('[role=status]').textContent(),/1 phụ đề/)
  await ready()
  rows=await layers()
  const subs=rows.filter(r=>r.kind==='subtitle')
  assert.deepEqual(styleOf(subs[1]),styleOf(subs[0]));assert.equal(subs[0].font,'tahoma')
  assert.deepEqual(rows[2],before[2])
  await click('#mlUndo');await ready()
  assert.deepEqual(await layers(),before)

  await panel.locator('.tx-remove').click()
  assert.equal(await panel.locator('.tx-mine').count(),0)
  await page.evaluate(()=>localStorage.setItem('lumacut.textstyles','{broken'))
  await page.locator('#mlTimeline .lt-kind',{hasText:'Chữ'}).click()
  assert.equal(await panel.locator('.tx-mine').count(),0)
  await page.evaluate(()=>localStorage.setItem('lumacut.textstyles',JSON.stringify([{name:1},null,{name:'Xấu',style:{color:"red';x",font:'../x',stroke:{w:99}}}])))
  await page.locator('#mlTimeline .lt-kind',{hasText:'Phụ đề'}).first().click()
  assert.equal(await panel.locator('.tx-mine .tx-card').count(),1)
  await panel.locator('.tx-mine .tx-card').click()
  await ready()
  rows=await layers()
  // The broken saved values arrive clamped or replaced by defaults, on the selected layer only.
  const loaded=rows.filter(r=>r.stroke?.w===1)
  assert.equal(loaded.length,1);assert.equal(loaded[0].color,'#ffffff');assert.equal(loaded[0].font,'arial')

  // The export button path renders every style used above.
  await click('#mlPreview')
  await page.waitForFunction(()=>document.querySelector('#mlResult').open||!document.querySelector('.ml-main').inert,null,{timeout:60000})
  assert.ok(await page.locator('#mlResult').isVisible(),await page.textContent('#mlStatus'))
  await click('#mlResult button')
  // The same frame in the preview and in the rendered file: compare where the yellow letters are.
  const png=path.join(home,'frame.png'),mp4=path.join(home,'preview.mp4')
  await page.locator('#mlFrame').screenshot({path:png})
  fs.writeFileSync(mp4,Buffer.from(await (await fetch(url+'preview.mp4?pid='+pid)).arrayBuffer()))
  const yellow=file=>{
   const raw=execFileSync(tool('ffmpeg'),['-v','error','-i',file,'-frames:v','1','-vf','scale=640:360,format=rgb24','-f','rawvideo','pipe:1'],{windowsHide:true,maxBuffer:1<<22})
   const box=[640,0,360,0]
   for(let i=0;i<raw.length;i+=3)if(raw[i]>200&&raw[i+1]>180&&raw[i+2]<110){
    const x=i/3%640,y=Math.floor(i/3/640)
    box[0]=Math.min(box[0],x);box[1]=Math.max(box[1],x);box[2]=Math.min(box[2],y);box[3]=Math.max(box[3],y)
   }
   return box
  }
  const shown=yellow(png),made=yellow(mp4)
  assert.ok(shown[1]-shown[0]>150,'yellow text in the preview '+shown)
  assert.ok(shown.every((v,i)=>Math.abs(v-made[i])<=4),'preview '+shown+' export '+made)
  console.log('Preview box',shown.join(' '),'export box',made.join(' '))
  await page.locator('#mlInspector').evaluate(x=>x.scrollTop=0)
  await shot('panel-final')
  assert.deepEqual(errors,[])
  console.log('OK: presets, custom controls, focus, saved styles, apply to all with undo, preview render')
 }finally{
  await browser?.close()
  if(child.exitCode===null){child.kill();await require('node:events').once(child,'exit')}
 }
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))

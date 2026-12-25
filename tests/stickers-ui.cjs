'use strict'
// Stickers in a real browser against the real service: the shelf, adding one, its colour, undo, and the export
// against the preview. LUMA_TEST_SHOTS=<folder> also writes screenshots there.
const {tool}=require('../src/server/platform.cjs')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'luma-stickers-ui-'))
const shots=process.env.LUMA_TEST_SHOTS

async function test(){
 const child=spawn(process.execPath,['src/server/server.cjs','--test'],{cwd:root,env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
 let browser
 try{
  const url=await new Promise((ok,no)=>{child.stdout.once('data',d=>ok(String(d).trim()));child.once('exit',()=>no(Error('Server stopped')))})
  const origin=new URL(url).origin,file=name=>path.join(home,name)
  const ffmpeg=args=>execFileSync(tool('ffmpeg'),['-v','error','-y',...args],{windowsHide:true})
  ffmpeg(['-f','lavfi','-i','color=c=0x506070:s=640x360:r=30:d=6','-c:v','libx264','-crf','12','-pix_fmt','yuv420p',file('video.mp4')])
  const post=(route,body)=>fetch(url+route,{method:'POST',headers:{origin},body})
  const video={...await (await post('import/mp4',fs.readFileSync(file('video.mp4')))).json(),name:'video.mp4',enabled:false}
  const data=await (await fetch(url+'state')).json()
  data.assets=[video];data.clips=[{id:video.id,start:0,end:6,title:'',volume:1,fx:'',lines:[]}];data.layers=[]
  assert.ok((await post('save',JSON.stringify(data))).ok)
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true})
  const page=await browser.newPage({viewport:{width:1366,height:768}})
  page.setDefaultTimeout(15000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const ready=()=>page.waitForFunction(()=>document.querySelector('#projectSaved').textContent==='Đã lưu')
  const state=async()=>{await ready();return (await fetch(url+'state')).json()}
  const click=target=>(typeof target==='string'?page.locator(target):target).click({delay:120})
  const shot=async name=>{if(shots)await page.screenshot({path:path.join(shots,name+'.png')})}
  // 320 x 180 pixels of a picture in RGB.
  const read=(name,args=[])=>{ffmpeg([...args,'-i',name,'-frames:v','1','-vf','scale=320:180','-pix_fmt','rgb24','-f','rawvideo',file('raw')]);return fs.readFileSync(file('raw'))}
  await page.goto(url+'editor');await ready();await click('#multi')
  const box=page.locator('.ml-stickers'),card=id=>box.locator('[data-sticker="'+id+'"]')

  // Every drawing shows. Words are found without marks, and a search without a hit says so.
  await click('#mlSticker');await box.waitFor()
  await page.waitForFunction(()=>[...document.querySelectorAll('.sk-card img')].every(x=>x.complete&&x.naturalWidth))
  assert.ok(await box.locator('.sk-card:visible').count()>=50)
  await shot('stickers-shelf')
  await box.locator('input[type=search]').fill('mui ten cong')
  assert.deepEqual(await box.locator('.sk-card:visible').allTextContents(),['Mũi tên cong'])
  await box.locator('input[type=search]').fill('xyz');assert.ok(await box.getByText('Không có nhãn dán nào khớp').isVisible())
  // Keys belong to the shelf: nothing plays or closes behind it, Escape closes only the shelf.
  await page.keyboard.press('Escape');if(await box.isVisible())await page.keyboard.press('Escape')
  await box.waitFor({state:'hidden'});assert.ok(await page.locator('#layersWindow').evaluate(x=>x.open))
  assert.equal((await state()).layers.length,0)

  // Added with its own colour, then the same one again: the project keeps one file.
  const add=async id=>{const n=(await state()).layers.length;await click('#mlSticker');await click(card(id));await page.waitForFunction(n=>d.layers.length===n+1&&!busy,n);return (await state()).layers.at(-1)}
  const first=await add('disc')
  assert.equal(await page.evaluate(()=>document.activeElement.id),'mlSticker','focus after adding')
  assert.deepEqual([first.kind,first.sticker,'animIn' in first],['image',{id:'disc',color:'#ff3b30'},false])
  await add('disc');let now=await state()
  assert.deepEqual([now.assets.length,now.layers[0].id===now.layers[1].id],[2,true])
  await click('#mlUndo');await page.waitForFunction(()=>d.layers.length===1)
  // Undone once more, the layer goes; redo brings it back.
  await click('#mlUndo');assert.equal((await state()).layers.length,0);await click('#mlRedo');assert.equal((await state()).layers.length,1)

  // Another colour in the panel: one step, a second file, the same place.
  await page.locator('.lt-block[data-uid="'+first.uid+'"]').click({position:{x:12,y:8},delay:80})
  const tint=page.locator('#mlInspector [data-key="sticker-color"]')
  assert.equal(await tint.inputValue(),'#ff3b30')
  await tint.evaluate(x=>{x.value='#00c853';x.dispatchEvent(new Event('change'))})
  await page.waitForFunction(()=>d.layers[0].sticker.color==='#00c853'&&!busy)
  now=await state()
  assert.ok(now.layers[0].id!==first.id&&now.layers[0].x===first.x&&now.layers[0].scale===first.scale)
  assert.equal(await tint.inputValue(),'#00c853')
  await click('#mlUndo');assert.equal((await state()).layers[0].id,first.id);await click('#mlRedo');assert.equal((await state()).layers[0].sticker.color,'#00c853')

  // The preview and the export show the same: green in the disc, the video in the corners of its square.
  await page.locator('#mlSeek').evaluate(el=>{el.value=2;el.dispatchEvent(new Event('input'))});await page.waitForTimeout(500)
  await click('#mlPreview')
  await page.waitForFunction(()=>document.querySelector('#mlResult').open||!document.querySelector('.ml-main').inert,null,{timeout:60000})
  assert.ok(await page.locator('#mlResult').isVisible(),await page.textContent('#mlStatus'));await click('#mlResult button')
  await page.evaluate(()=>document.querySelector('.st-layer').style.visibility='hidden')
  fs.writeFileSync(file('seen.png'),await page.screenshot({clip:await page.locator('#mlFrame').boundingBox()}))
  await page.evaluate(()=>document.querySelector('.st-layer').style.visibility='')
  const seen=read(file('seen.png')),made=read(path.join(home,'Projects','default.mp4'),['-ss','2'])
  const at=(img,x,y)=>[...img.subarray((y*320+x)*3,(y*320+x)*3+3)],r=.36*180/2
  const corner=Math.round(r*.9)
  for(const [x,y,want] of [[160,90,[0,200,83]],[160+corner,90+corner,[80,96,112]],[160-corner,90-corner,[80,96,112]],[20,20,[80,96,112]]])
   for(const [name,img] of [['preview',seen],['export',made]])assert.ok(at(img,x,y).every((v,i)=>Math.abs(v-want[i])<14),name+' at '+[x,y]+' '+at(img,x,y)+' want '+want)

  // A sign comes in with a bounce; the chosen colour is used for all until it is reset.
  await click('#mlSticker');await box.locator('input[type=color]').evaluate(x=>{x.value='#1e90ff';x.dispatchEvent(new Event('input'))})
  await click(card('star'));await page.waitForFunction(()=>d.layers.length===2&&!busy)
  now=await state();assert.deepEqual([now.layers[1].sticker,now.layers[1].animIn.type],[{id:'star',color:'#1e90ff'},'pop'])
  const s=await add('subscribe');assert.equal(s.sticker.color,'#1e90ff')
  await click('#mlSticker');await click(box.getByRole('button',{name:'Màu gốc'}));await click(card('laugh'));await page.waitForFunction(()=>d.layers.length===4&&!busy)
  assert.equal((await state()).layers[3].sticker.color,'#ffd23f')
  await page.locator('#mlSeek').evaluate(el=>{el.value=3;el.dispatchEvent(new Event('input'))});await page.waitForTimeout(500);await shot('stickers-added')
  assert.deepEqual(errors,[])
  console.log('OK: stickers')
 }catch(e){
  if(shots&&browser)await browser.contexts()[0]?.pages()[0]?.screenshot({path:path.join(shots,'stickers-failed.png')})
  throw e
 }finally{
  await browser?.close()
  child.kill();await new Promise(ok=>child.exitCode===null?child.once('exit',ok):ok())
  fs.rmSync(home,{recursive:true,force:true,maxRetries:5})
 }
}
test().catch(e=>{console.error(e);process.exitCode=1})

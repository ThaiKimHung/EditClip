'use strict'
// Stickers in a real browser against the real service: the shelf, adding one, its colour, undo, and the export
// against the preview, the same for moving stickers, and an animated WebP against what Chrome shows of it.
// LUMA_TEST_SHOTS=<folder> also writes screenshots there.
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

  // Moving stickers move on the shelf, and keep still when the system asks for less motion.
  const shelf=()=>page.evaluate(()=>[...document.querySelectorAll('.sk-card')].filter(x=>Stickers.get(x.dataset.sticker).period).map(x=>x.querySelector('img').src))
  const moved=async()=>{const before=await shelf();await page.waitForTimeout(330);return (await shelf()).filter((x,i)=>x!==before[i]).length}
  await click('#mlSticker');await box.waitFor()
  assert.equal((await shelf()).length,12)
  // All but the drawing that a whole number of loops has passed for.
  assert.ok(await moved()>=10)
  await box.locator('input[type=search]').fill('nhan dan dong');await shot('stickers-moving')
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.waitForTimeout(100);assert.equal(await moved(),0)
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.keyboard.press('Escape');if(await box.isVisible())await page.keyboard.press('Escape')
  await box.waitFor({state:'hidden'})
  // Every one of them can be packed as a file.
  const sizes=await page.evaluate(async()=>{
   const out=[]
   for(const [id,s] of Object.entries(Stickers.groups['Nhãn dán động'])){const f=await StickerShelf.file(id,s.color);out.push([id,f.name,f.size])}
   return out
  })
  assert.ok(sizes.every(([,name,size])=>name==='nhan-dan.webp'&&size>500&&size<8e6),JSON.stringify(sizes))

  // Added, it is a see-through video layer of 4 seconds whose file lasts 12 and more.
  while((await state()).layers.length)await click('#mlUndo')
  const seek=async s=>{await page.locator('#mlSeek').evaluate((el,s)=>{el.value=s;el.dispatchEvent(new Event('input'))},s);await page.waitForTimeout(600)}
  await seek(0)
  const long=async id=>{const n=(await state()).layers.length;await click('#mlSticker');await click(card(id));await page.waitForFunction(n=>d.layers.length===n+1&&!busy,n,{timeout:90000});return (await state()).layers.at(-1)}
  const bars=await long('bars')
  now=await state()
  const asset=now.assets.find(m=>m.id===bars.id)
  assert.deepEqual([bars.kind,bars.duration,bars.alpha,bars.at,bars.sticker],['video',4,true,0,{id:'bars',color:'#22c55e'}])
  assert.ok(asset.id.endsWith('.webm')&&asset.len>=12&&asset.len<13.3&&asset.sticker==='bars#22c55e',JSON.stringify(asset))
  // The same again takes the same file, and another colour another one.
  await seek(0);await long('bars');now=await state()
  assert.ok(now.layers[1].id===bars.id&&now.assets.filter(m=>m.sticker?.startsWith('bars')).length===1)
  await click('#mlUndo');await page.locator('.lt-block[data-uid="'+bars.uid+'"]').click({position:{x:12,y:8},delay:80})
  await tint.evaluate(x=>{x.value='#ff3b30';x.dispatchEvent(new Event('change'))})
  await page.waitForFunction(()=>d.layers[0].sticker.color==='#ff3b30'&&!busy,null,{timeout:90000})
  now=await state()
  assert.ok(now.layers[0].id!==bars.id&&now.layers[0].kind==='video'&&now.layers[0].duration===4)

  // Preview and export show the same frame at the same time, past the end of the first loop too. Drawn large, so
  // that the pixel by which a screenshot may be off does not count.
  await page.evaluate(()=>{d.layers[0].scale=.9;return save()})
  await click('#mlPreview')
  await page.waitForFunction(()=>document.querySelector('#mlResult').open||!document.querySelector('.ml-main').inert,null,{timeout:60000})
  assert.ok(await page.locator('#mlResult').isVisible(),await page.textContent('#mlStatus'));await click('#mlResult button')
  // Times where a frame of the 30 a second export starts together with one of the sticker's 25.
  const times=[2,2.4,2.8],pairs=[]
  for(const s of times){
   await seek(s+.01)
   await page.evaluate(()=>document.querySelector('.st-layer').style.visibility='hidden')
   fs.writeFileSync(file('seen.png'),await page.screenshot({clip:await page.locator('#mlFrame').boundingBox()}))
   await page.evaluate(()=>document.querySelector('.st-layer').style.visibility='')
   pairs.push([read(file('seen.png')),read(path.join(home,'Projects','default.mp4'),['-ss',String(s-.01)])])
  }
  // How much of the red shape is in one picture and not in the other. The background is left aside.
  const red=(img,i)=>img[i]>170&&img[i+1]<110&&img[i+2]<110
  const differ=(a,b)=>{let apart=0,any=0;for(let i=0;i<a.length;i+=3){const x=red(a,i),y=red(b,i);if(x!==y)apart++;if(x||y)any++}return apart/any}
  const table=pairs.map(([seen])=>pairs.map(([,made])=>+differ(seen,made).toFixed(2)))
  console.log('preview against export at',times.join(' '),JSON.stringify(table))
  table.forEach((row,i)=>assert.ok(row[i]<.15&&row.every((v,j)=>i===j||v>row[i]*2),JSON.stringify(table)))

  // An animated WebP with offsets, blending and disposal looks as Chrome shows it.
  const chrome=await page.evaluate(async()=>{
   const canvas=document.createElement('canvas'),g=canvas.getContext('2d')
   const still=async(w,h,paint)=>{canvas.width=w;canvas.height=h;paint();return new Uint8Array(await (await new Promise(ok=>canvas.toBlob(ok,'image/webp',1))).arrayBuffer())}
   const box=(w,h,color)=>still(w,h,()=>{g.fillStyle=color;g.fillRect(0,0,w,h)})
   const bytes=Stickers.animation(96,64,[
    {file:await still(96,64,()=>{g.fillStyle='rgba(200,40,40,.7)';g.fillRect(0,0,96,40)}),ms:80},
    {file:await box(40,40,'rgba(40,200,40,.5)'),x:20,y:10,w:40,h:40,ms:80,blend:true,dispose:true},
    {file:await box(30,20,'#2040e0'),x:50,y:30,w:30,h:20,ms:80,blend:true},
    {file:await box(24,24,'rgba(240,240,40,.4)'),x:4,y:4,w:24,h:24,ms:80}
   ])
   const made=await (await fetch(Projects.route('import/webp'),{method:'POST',body:bytes})).json()
   const decoder=new ImageDecoder({data:bytes,type:'image/webp'}),frames=[]
   await decoder.completed;await decoder.tracks.ready
   const out=document.createElement('canvas');out.width=96;out.height=64
   const o=out.getContext('2d',{willReadFrequently:true})
   for(let i=0;i<decoder.tracks.selectedTrack.frameCount;i++){const {image}=await decoder.decode({frameIndex:i});o.clearRect(0,0,96,64);o.drawImage(image,0,0);frames.push([...o.getImageData(0,0,96,64).data])}
   return {made,frames}
  })
  assert.equal(chrome.frames.length,4)
  assert.ok(chrome.made.alpha&&Math.abs(chrome.made.len-.32)<.01,JSON.stringify(chrome.made))
  ffmpeg(['-c:v','libvpx-vp9','-i',path.join(home,'Media',chrome.made.id),'-fps_mode','passthrough','-pix_fmt','rgba','-f','rawvideo',file('frames.raw')])
  const raw=fs.readFileSync(file('frames.raw')),step=raw.length/(96*64*4)/4
  // 80 ms a frame: one video frame for each.
  assert.equal(step,1)
  chrome.frames.forEach((want,i)=>{
   const got=raw.subarray(i*96*64*4,(i+1)*96*64*4)
   // Colour counts only where something shows. VP9 moves a few pixels at hard edges.
   let alpha=0,colour=0,n=0,far=0
   for(let at=0;at<want.length;at+=4){
    alpha=Math.max(alpha,Math.abs(got[at+3]-want[at+3]))
    if(want[at+3]<40)continue
    const d=Math.max(...[0,1,2].map(c=>Math.abs(got[at+c]-want[at+c])))
    colour+=d;n++;if(d>24)far++
   }
   console.log('frame',i,'largest alpha difference',alpha,'mean colour',(colour/n).toFixed(1),'far pixels',(far/n*100).toFixed(1)+'%')
   assert.ok(alpha<=16&&colour/n<8&&far/n<.04,'frame '+i+' against Chrome')
  })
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

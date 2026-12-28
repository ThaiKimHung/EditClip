'use strict'
// Real Chrome: the picture panel, the canvas preview and one frame of the export compared with it.
const {tool}=require('../src/server/platform.cjs')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'luma-look-'))
const shots=process.env.LUMA_TEST_SHOTS
async function test(){
 const child=spawn(process.execPath,['src/server/server.cjs','--test'],{cwd:root,env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
 let browser
 try{
  const url=await new Promise((ok,no)=>{child.stdout.once('data',d=>ok(String(d).trim()));child.once('exit',()=>no(Error('Server stopped')))})
  const ffmpeg=args=>execFileSync(tool('ffmpeg'),['-v','error','-y',...args],{windowsHide:true})
  const base=path.join(home,'base.mp4'),card=path.join(home,'card.png')
  ffmpeg(['-f','lavfi','-i','color=c=black:size=640x360:rate=30','-t','6','-c:v','libx264','-pix_fmt','yuv420p',base])
  // A green screen with a red and a white block, so that keying, crop and flip are all visible.
  ffmpeg(['-f','lavfi','-i','color=c=0x00ff00:size=400x400','-vf','drawbox=x=60:y=100:w=140:h=200:color=red:t=fill,drawbox=x=220:y=100:w=80:h=100:color=white:t=fill','-frames:v','1',card])
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true})
  const page=await (await browser.newContext({viewport:{width:1366,height:768}})).newPage()
  page.setDefaultTimeout(7000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const click=s=>page.locator(s).click()
  const ready=()=>page.waitForFunction(()=>document.querySelector('#projectSaved').textContent==='Đã lưu')
  await page.goto(url);await ready()
  await click('#openProjects')
  await page.waitForSelector('#projectPanel article')
  await page.fill('#projectPanel form input','Look')
  await click('#projectPanel form button')
  await page.waitForURL(u=>u.searchParams.has('pid')&&u.searchParams.get('pid')!=='default')
  await ready()
  const id=new URL(page.url()).searchParams.get('pid')
  const state=async()=>(await fetch(url+'state?pid='+id)).json()
  await page.setInputFiles('#files',base)
  await page.waitForSelector('#sources .source')
  await ready()
  await click('#editor');await page.waitForURL('**/editor?pid='+id);await ready()
  await click('#library .asset')
  await click('#multi')
  const chooser=page.waitForEvent('filechooser')
  await click('#mlImport')
  await (await chooser).setFiles(card)
  await page.waitForFunction(()=>!document.querySelector('.ml-main').inert&&document.querySelector('#mlOverlay img')?.naturalWidth>0)
  const panel=page.locator('#mlInspector')
  const layer=async()=>{await ready();return (await state()).layers[0]}
  const set=async(key,value)=>{
   await panel.locator('[data-key="'+key+'"]').evaluate((input,v)=>{
    input.focus()
    if(input.type==='checkbox')input.checked=v;else input.value=v
    input.dispatchEvent(new Event('input',{bubbles:true}))
    input.dispatchEvent(new Event('change',{bubbles:true}))
   },value)
   assert.equal(await page.evaluate(()=>document.activeElement.dataset.key),key,'focus stays on '+key)
  }
  const open=async title=>{
   await panel.locator('summary',{hasText:RegExp('^'+title+'$')}).click()
  }
  // Without new features the layer is previewed by the element itself.
  assert.equal(await page.locator('#mlOverlay canvas').count(),0)
  await set('anim-0','fade')
  await set('anim-time-0',1)
  await set('anim-1','left')
  let row=await layer()
  assert.deepEqual([row.animIn,row.animOut,row.transition],[{type:'fade',duration:1},{type:'left',duration:.5},''])
  await set('anim-time-0',3)
  row=await layer()
  assert.ok(row.animIn.duration+row.animOut.duration<=row.duration+.001)
  await set('anim-0','');await set('anim-1','')
  for(const title of ['Cắt và lật','Viền và bóng','Mặt nạ','Phông xanh','Hòa trộn'])await open(title)
  await set('chroma-on',true)
  await set('crop-l',10)
  await set('flipX',true)
  await set('radius',20)
  await set('border',4)
  await set('border-color','#ffff00')
  await set('shadow',60)
  await set('temperature',30)
  assert.equal(await panel.locator('details[open]').count(),6,'sections stay open after redraws')
  row=await layer()
  assert.deepEqual([row.crop.l,row.flipX,row.radius,row.border,row.shadow,row.temperature,row.chroma.color],[.1,true,.2,{w:.04,color:'#ffff00'},.6,.3,'#00ff00'])
  await page.waitForSelector('#mlOverlay canvas.li-fx')
  assert.equal(await page.locator('#mlOverlay img').evaluate(x=>x.style.opacity),'0')
  if(shots){
   await panel.evaluate(x=>x.scrollTop=x.querySelector('[data-key="anim-0"]').offsetTop-90)
   await page.screenshot({path:path.join(shots,'panel.png')})
   await panel.evaluate(x=>x.scrollTop=x.scrollHeight)
   await page.screenshot({path:path.join(shots,'panel-end.png')})
  }
  // Play-head at 1 s, then compare the preview with the same moment of the export.
  await page.locator('#mlSeek').evaluate(x=>{x.value=1;x.dispatchEvent(new Event('input'))})
  await page.waitForTimeout(300)
  // The selection box hugs the cropped picture. It is not part of the picture, so the screenshots leave it out.
  const seen=await page.evaluate(()=>{const size=s=>{const b=document.querySelector(s).getBoundingClientRect();return [b.width,b.height]};return {box:size('.st-box'),canvas:size('#mlOverlay canvas.li-fx')}})
  console.log('selection box',seen.box.map(Math.round).join('x'),'drawn picture',seen.canvas.map(Math.round).join('x'))
  assert.ok(Math.abs(seen.box[0]/seen.box[1]-(await page.evaluate(()=>{const n=document.querySelector('#mlOverlay img'),c=n.fx.args.s.crop;return n.naturalWidth*(1-c.l-c.r)/(n.naturalHeight*(1-c.t-c.b))})))<.02)
  await page.addStyleTag({content:'.st-layer{visibility:hidden}'})
  const frame=await page.locator('#mlFrame').screenshot()
  if(shots)fs.writeFileSync(path.join(shots,'preview.png'),frame)
  fs.writeFileSync(path.join(home,'preview.png'),frame)
  await click('#mlPreview')
  await page.waitForFunction(()=>document.querySelector('#mlResult').open||!document.querySelector('.ml-main').inert,null,{timeout:60000})
  assert.ok(await page.locator('#mlResult').isVisible(),await page.textContent('#mlStatus'))
  await click('#mlResult button')
  const read=(file,extra=[])=>{
   ffmpeg([...extra,'-i',file,'-vf','scale=320:180:flags=area','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo',path.join(home,'x.raw')])
   return fs.readFileSync(path.join(home,'x.raw'))
  }
  const movie=path.join(home,'Projects',id+'.mp4')
  const shown=read(path.join(home,'preview.png')),made=read(movie,['-ss','1'])
  if(shots)ffmpeg(['-ss','1','-i',movie,'-frames:v','1',path.join(shots,'export.png')])
  let sum=0,far=0
  for(let i=0;i<shown.length;i+=3){
   const d=Math.max(...[0,1,2].map(c=>Math.abs(shown[i+c]-made[i+c])))
   sum+=d;if(d>48)far++
  }
  const mean=sum/(shown.length/3),share=far/(shown.length/3)
  console.log('preview against export: mean difference',mean.toFixed(2),'pixels far off',(share*100).toFixed(2)+'%')
  // Drafts are 480 lines high: rounding to whole pixels moves every edge by up to one of them.
  assert.ok(mean<5&&share<.04)
  // Reset one section only, then a blend mode, which is shown by CSS.
  const reset=name=>panel.getByRole('button',{name:'Đặt lại '+name}).click()
  await reset('cắt và lật')
  row=await layer()
  assert.ok(!('crop' in row)&&!('flipX' in row)&&row.radius===.2)
  await reset('viền và bóng');await reset('phông xanh');await reset('màu sắc')
  await page.waitForSelector('#mlOverlay canvas',{state:'detached'})
  assert.equal(await page.locator('#mlOverlay img').evaluate(x=>x.style.opacity),'1')
  await set('blend','multiply')
  assert.equal(await page.locator('#mlOverlay img').evaluate(x=>getComputedStyle(x).mixBlendMode),'multiply')
  const pixel=async()=>{
   const png=path.join(home,'blend.png')
   fs.writeFileSync(png,await page.locator('#mlFrame').screenshot())
   const data=read(png)
   return [...data.subarray((90*320+160)*3,(90*320+160)*3+3)]
  }
  // Over black, multiplying leaves black where the layer is opaque.
  const mixed=await pixel()
  assert.ok(Math.max(...mixed)<20,'the layer is multiplied with the video below '+mixed)
  await set('blend','')
  await set('mask-type','circle')
  await set('mask-feather',30)
  await page.waitForSelector('#mlOverlay canvas.li-fx')
  if(shots)await page.screenshot({path:path.join(shots,'mask.png')})
  await click('#mlDelete')
  await page.waitForFunction(()=>!document.querySelector('#mlOverlay canvas'))
  // A video layer: the canvas follows playback and seeking, and hides outside the layer.
  const moving=path.join(home,'moving.mp4')
  ffmpeg(['-f','lavfi','-i','color=0x00ff00:s=320x320:r=30,drawbox=x=40:y=80:w=80:h=160:color=red:t=fill','-f','lavfi','-i','color=white:s=40x40:r=30','-filter_complex','[0][1]overlay=x=20+100*t:y=20','-t','3','-c:v','libx264','-pix_fmt','yuv420p',moving])
  const video=page.waitForEvent('filechooser')
  await click('#mlImport')
  await (await video).setFiles(moving)
  await page.waitForFunction(()=>!document.querySelector('.ml-main').inert&&document.querySelector('#mlOverlay video')?.readyState>=2)
  await set('chroma-on',true)
  await set('fx','cool')
  await set('vignette',60)
  await set('mask-type','rect')
  await set('mask-w',90)
  await set('mask-h',90)
  await set('mask-feather',20)
  await set('blur',8)
  await set('anim-0','zoom')
  const seek=async t=>{
   await page.locator('#mlSeek').evaluate((x,v)=>{x.value=v;x.dispatchEvent(new Event('input'))},t)
   await page.waitForTimeout(500)
  }
  const look=()=>page.locator('#mlOverlay canvas').evaluate(c=>({data:c.toDataURL(),width:c.getBoundingClientRect().width,hidden:c.hidden}))
  const start=(await layer()).at
  await seek(start+.1)
  const early=await look()
  await seek(start+1.5)
  const rest=await look()
  assert.ok(early.width<rest.width*.8,'zoom in the preview '+[early.width,rest.width])
  assert.notEqual(early.data,rest.data)
  const second=await page.locator('#mlFrame').screenshot()
  fs.writeFileSync(path.join(home,'second.png'),second)
  if(shots)fs.writeFileSync(path.join(shots,'preview-video.png'),second)
  await click('#mlPlay')
  await page.waitForTimeout(700)
  const playing=await look()
  await click('#mlPlay')
  assert.notEqual(playing.data,rest.data,'the canvas follows the video')
  await click('#mlPreview')
  await page.waitForFunction(()=>document.querySelector('#mlResult').open||!document.querySelector('.ml-main').inert,null,{timeout:60000})
  assert.ok(await page.locator('#mlResult').isVisible(),await page.textContent('#mlStatus'))
  await click('#mlResult button')
  const a2=read(path.join(home,'second.png')),b2=read(movie,['-ss',String(start+1.5)])
  if(shots)ffmpeg(['-ss',String(start+1.5),'-i',movie,'-frames:v','1',path.join(shots,'export-video.png')])
  let total=0
  for(let i=0;i<a2.length;i++)total+=Math.abs(a2[i]-b2[i])
  console.log('video preview against export: mean difference',(total/a2.length).toFixed(2))
  assert.ok(total/a2.length<6)
  await seek(5.9)
  assert.equal((await look()).hidden,true)
  assert.deepEqual(errors,[])
  console.log('OK: animations, sections, focus, canvas preview, export match, reset, blend, mask, delete')
 }finally{
  await browser?.close()
  if(child.exitCode===null){child.kill();await require('node:events').once(child,'exit')}
 }
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))

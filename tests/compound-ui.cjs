'use strict'
// A compound clip with a blend mode, a blur and moving effects in a real browser: the picture while it is open, the
// baked clip and the export. LUMA_TEST_SHOTS=<folder> also writes screenshots there.
const {tool}=require('../src/server/platform.cjs')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'luma-compound-ui-'))
const shots=process.env.LUMA_TEST_SHOTS

async function test(){
 const child=spawn(process.execPath,['src/server/server.cjs','--test'],{cwd:root,env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
 let browser
 try{
  const url=await new Promise((ok,no)=>{child.stdout.once('data',d=>ok(String(d).trim()));child.once('exit',()=>no(Error('Server stopped')))})
  const origin=new URL(url).origin,file=name=>path.join(home,name)
  const ffmpeg=args=>execFileSync(tool('ffmpeg'),['-v','error','-y',...args],{windowsHide:true})
  ffmpeg(['-f','lavfi','-i','color=c=0x506080:s=640x360:r=30:d=4','-c:v','libx264','-crf','12','-pix_fmt','yuv420p',file('video.mp4')])
  ffmpeg(['-f','lavfi','-i','color=c=0x905040:s=200x200','-frames:v','1',file('low.png')])
  ffmpeg(['-f','lavfi','-i','color=c=0x408060:s=200x200','-frames:v','1',file('high.png')])
  const post=(route,body)=>fetch(url+route,{method:'POST',headers:{origin},body}),assets=[]
  for(const name of ['video.mp4','low.png','high.png'])assets.push({...await (await post('import/'+name.split('.')[1],fs.readFileSync(file(name)))).json(),name,enabled:false})
  const base={at:0,duration:3,offset:0,speed:1,volume:1,locked:false,hidden:false,x:.5,y:.5,scale:.4,rotation:0,opacity:1,keys:[],fx:'',brightness:0,contrast:1,saturation:1}
  const data=await (await fetch(url+'state')).json()
  data.assets=assets;data.clips=[{id:assets[0].id,start:0,end:4,title:'',volume:1,fx:'',lines:[]}]
  data.layers=[{...base,uid:'low',kind:'image',id:assets[1].id,x:.4},{...base,uid:'high',kind:'image',id:assets[2].id,x:.6,blend:'screen'},
   {...base,uid:'blur',kind:'adjust',blur:.2},{...base,uid:'shake',kind:'adjust',act:{type:'shake',power:.5}},{...base,uid:'flash',kind:'adjust',act:{type:'flash',power:.5}}]
  assert.ok((await post('save',JSON.stringify(data))).ok)

  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true})
  const page=await browser.newPage({viewport:{width:1366,height:768}})
  page.setDefaultTimeout(15000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const ready=()=>page.waitForFunction(()=>document.querySelector('#projectSaved').textContent==='Đã lưu')
  const rows=async()=>{await ready();return (await (await fetch(url+'state')).json()).layers}
  const click=selector=>page.locator(selector).click({delay:120})
  const status=text=>page.waitForFunction(text=>document.querySelector('#mlStatus').textContent.includes(text),text,{timeout:60000})
  const seek=async t=>{await page.locator('#mlSeek').evaluate((el,t)=>{el.value=t;el.dispatchEvent(new Event('input'))},t);await page.waitForTimeout(700)}
  // The lower picture alone, both together, the upper one alone, and the video.
  const spots=[[.3,.5],[.5,.5],[.7,.5],[.05,.1]]
  const read=(name,args=[])=>{
   ffmpeg([...args,'-i',name,'-frames:v','1','-vf','scale=320:180','-pix_fmt','rgb24','-f','rawvideo',file('raw')])
   const all=fs.readFileSync(file('raw'))
   return spots.map(([x,y])=>{const i=3*(Math.round(y*180)*320+Math.round(x*320));return [...all.subarray(i,i+3)]})
  }
  const seen=async name=>{
   await page.evaluate(()=>document.querySelector('.st-layer').style.visibility='hidden')
   fs.writeFileSync(file('seen.png'),await page.screenshot({clip:await page.locator('#mlFrame').boundingBox()}))
   await page.evaluate(()=>document.querySelector('.st-layer').style.visibility='')
   if(shots)fs.copyFileSync(file('seen.png'),path.join(shots,'compound-'+name+'.png'))
   return read(file('seen.png'))
  }
  const near=(a,b,tolerance,name)=>assert.ok(a.every((v,i)=>Math.abs(v-b[i])<=tolerance),name+': '+a+' and '+b)
  await page.goto(url+'editor');await ready();await click('#multi');await page.waitForSelector('.lt-block[data-uid="low"]')

  // With the flash it is refused, and the layers stay as they were.
  await page.locator('#mlView').focus();await page.keyboard.press((process.platform==='darwin'?'Meta':'Control')+'+a')
  await click('#mlCompound');await status('Clip ghép chưa chứa được Chớp sáng')
  assert.equal((await rows()).length,5)
  await page.evaluate(()=>{d.layers.pop()})
  await page.keyboard.press('Escape');await seek(1)
  const open=await seen('open')
  await page.locator('#mlView').focus();await page.keyboard.press((process.platform==='darwin'?'Meta':'Control')+'+a')
  await click('#mlCompound');await status('Đã tạo clip ghép')
  assert.match(await page.textContent('#mlStatus'),/lớp hòa trộn chỉ hòa với các lớp bên dưới nó trong clip/)
  let list=await rows()
  assert.deepEqual([list.length,list[0].kind,list[0].alpha,list[0].inside.layers.length],[1,'video',true,4])
  await seek(1)
  const closed=await seen('closed')
  await click('#mlPreview')
  await page.waitForFunction(()=>document.querySelector('#mlResult').open||!document.querySelector('.ml-main').inert,null,{timeout:60000})
  assert.ok(await page.locator('#mlResult').isVisible(),await page.textContent('#mlStatus'))
  await click('#mlResult button')
  const made=read(path.join(home,'Projects','default.mp4'),['-ss','1'])
  console.log('open',open.join(' | '),'· closed',closed.join(' | '),'· export',made.join(' | '))
  // Not where only the video is: the browser and FFmpeg read the colour of an untagged one differently.
  for(const i of [0,1,2])near(closed[i],made[i],8,'the page and the export at '+spots[i])
  for(const i of [0,1,3])near(open[i],closed[i],12,'open and closed at '+spots[i])
  // Alone it is itself now, while open it blended with the video.
  near(closed[2],[0x40,0x80,0x60],10,'the blended picture where nothing is below it')
  assert.ok(open[2][0]>closed[2][0]+25,'open it blends with the video '+open[2])

  await click('#mlOpen');await status('Đã mở clip ghép')
  list=await rows()
  assert.deepEqual(list.map(l=>[l.kind,l.blend,l.blur,l.act?.type]),[['image',undefined,undefined,undefined],['image','screen',undefined,undefined],['adjust',undefined,.2,undefined],['adjust',undefined,undefined,'shake']])
  assert.deepEqual(errors,[])
  console.log('OK: a compound with a blend mode, a blur and a shake')
 }catch(e){
  if(shots&&browser)await browser.contexts()[0]?.pages()[0]?.screenshot({path:path.join(shots,'compound-failed.png')})
  throw e
 }finally{
  await browser?.close()
  child.kill();await new Promise(ok=>child.exitCode===null?child.once('exit',ok):ok())
  fs.rmSync(home,{recursive:true,force:true,maxRetries:5})
 }
}
test().catch(e=>{console.error(e);process.exitCode=1})

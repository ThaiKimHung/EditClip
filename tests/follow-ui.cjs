'use strict'
// Following an object in a real browser against the real service: choosing it with mouse and keys, the keys it makes,
// preview, undo, stopping and errors. LUMA_TEST_SHOTS=<folder> also writes screenshots there.
const {tool}=require('../src/server/platform.cjs')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'luma-follow-ui-'))
const shots=process.env.LUMA_TEST_SHOTS
const near=(a,b,tolerance,message='')=>assert.ok(Math.abs(a-b)<=tolerance,message+' expected '+b+', got '+a)

async function test(){
 const child=spawn(process.execPath,['src/server/server.cjs','--test'],{cwd:root,env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
 let browser
 try{
  const url=await new Promise((ok,no)=>{child.stdout.once('data',d=>ok(String(d).trim()));child.once('exit',()=>no(Error('Server stopped')))})
  const origin=new URL(url).origin,file=name=>path.join(home,name)
  const ffmpeg=args=>execFileSync(tool('ffmpeg'),['-v','error','-y',...args],{windowsHide:true})
  // A badge with detail that goes from left to right and back up and down, on a plain wall.
  ffmpeg(['-f','lavfi','-i',"nullsrc=s=9x9,geq=lum='mod(X*X*37+Y*Y*53+X*Y*91+X*17+Y*29,251)':cb=100:cr=170,scale=90:90:flags=bicubic",'-frames:v','1',file('badge.png')])
  ffmpeg(['-f','lavfi','-i','color=c=0x304050:s=640x360:r=30:d=8','-i',file('badge.png'),'-filter_complex',"[0][1]overlay=x='40+55*t':y='130+80*sin(t)'[v]",'-map','[v]','-c:v','libx264','-pix_fmt','yuv420p',file('video.mp4')])
  const place=t=>({x:(85+55*t)/640,y:(175+80*Math.sin(t))/360})
  const post=(route,body)=>fetch(url+route,{method:'POST',headers:{origin},body})
  const video={...await (await post('import/mp4',fs.readFileSync(file('video.mp4')))).json(),name:'video.mp4',enabled:false}
  const base={offset:0,speed:1,reverse:false,volume:1,muted:false,locked:false,hidden:false,rotation:0,opacity:1,keys:[],fx:'',transition:'',brightness:0,contrast:1,saturation:1}
  const data=await (await fetch(url+'state')).json()
  data.assets=[video]
  data.clips=[{id:video.id,start:0,end:8,title:'Tiêu đề gốc',volume:1,fx:'',lines:[]}]
  data.layers=[{...base,uid:'txt',kind:'text',text:'Tên vật',at:1,duration:5,x:.5,y:.42,scale:.07}]
  assert.ok((await post('save',JSON.stringify(data))).ok)

  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true})
  const page=await browser.newPage({viewport:{width:1366,height:768}})
  page.setDefaultTimeout(15000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const ready=()=>page.waitForFunction(()=>document.querySelector('#projectSaved').textContent==='Đã lưu')
  const layer=async()=>{await ready();return (await (await fetch(url+'state')).json()).layers[0]}
  const click=target=>(typeof target==='string'?page.locator(target):target).click({delay:120})
  const shot=async name=>{if(shots)await page.screenshot({path:path.join(shots,name+'.png')})}
  const seek=t=>page.locator('#mlSeek').evaluate((el,t)=>{el.value=t;el.dispatchEvent(new Event('input'))},t)
  const status=text=>page.waitForFunction(text=>document.querySelector('#mlStatus').textContent.includes(text),text,{timeout:60000})
  await page.goto(url+'editor');await ready()
  await click('#multi');await page.waitForSelector('.lt-block[data-uid="txt"]')
  await page.locator('.lt-block[data-uid="txt"]').click({position:{x:12,y:8},delay:80})
  const box=page.locator('#mlInspector details',{hasText:'Bám theo vật thể'}),target=page.locator('.st-target')
  await click(box.locator('summary'))
  const button=name=>box.getByRole('button',{name,exact:true})
  assert.equal(await button('Bỏ bám').count(),0)

  // Escape leaves everything as it was and does not close the window; nothing else can be used meanwhile.
  await seek(3)
  await click(button('Chọn vật thể…'));await target.waitFor()
  assert.ok(await page.locator('#mlInspector').evaluate(x=>x.inert)&&await page.locator('#mlTimeline').evaluate(x=>x.inert))
  await page.keyboard.press('Delete')
  await page.keyboard.press('Escape');await target.waitFor({state:'detached'})
  assert.ok(await page.locator('#layersWindow').evaluate(x=>x.open))
  assert.ok(!await page.locator('#mlInspector').evaluate(x=>x.inert))
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.key),'follow')
  assert.deepEqual((await layer()).keys,[])

  // Draw a box around the badge.
  await click(button('Chọn vật thể…'));await target.waitFor()
  const frame=await page.locator('#mlFrame').boundingBox(),p=place(3)
  const at=(x,y)=>[frame.x+x*frame.width,frame.y+y*frame.height]
  await page.mouse.move(...at(p.x-.07,p.y-.12));await page.mouse.down()
  await page.mouse.move(...at(p.x,p.y));await page.mouse.move(...at(p.x+.07,p.y+.12),{steps:4});await page.mouse.up()
  const drawn=await target.boundingBox()
  near((drawn.x+drawn.width/2-frame.x)/frame.width,p.x,.01,'box');near(drawn.width/frame.width,.14,.02,'box width')
  assert.equal(await page.locator('#mlOverlay').evaluate(x=>getComputedStyle(x).visibility),'hidden')
  await shot('follow-pick')
  await click(page.getByRole('button',{name:'Bám theo',exact:true}))
  await status('Đã bám theo vật thể')
  const made=await layer()
  assert.equal(made.follow,true)
  assert.ok(made.keys.length>3&&made.keys.length<80,'keys '+made.keys.length)
  // The text keeps its distance, on the project's clock and in what the preview shows.
  for(const t of [1.1,2,3,4.5,5.9]){
   const want=place(t),pose=await page.evaluate(t=>Motion.pose(d.layers[0],t-1),t)
   near(pose.x-want.x,.5-p.x,.008,'x at '+t);near(pose.y-want.y,.42-p.y,.012,'y at '+t)
   assert.equal(pose.scale,.07)
  }
  await seek(5);await shot('follow-made')
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.key),'follow')

  // One undo step, and stopping keeps the layer where it is.
  await click('#mlUndo');assert.deepEqual((await layer()).keys,[])
  await click('#mlRedo');assert.equal((await layer()).keys.length,made.keys.length)
  await page.locator('.lt-block[data-uid="txt"]').click({position:{x:12,y:8},delay:80})
  await seek(2)
  await click(button('Bỏ bám'))
  const parked=await layer()
  assert.deepEqual([parked.keys,'follow' in parked],[[],false])
  near(parked.x-place(2).x,.5-p.x,.008,'parked')

  // With the keys: the box starts at the layer; a plain wall is refused with a reason.
  await button('Chọn vật thể…').focus();await page.keyboard.press('Enter');await target.waitFor()
  const first=await target.boundingBox()
  await page.keyboard.press('ArrowRight');await page.keyboard.press('Shift+ArrowLeft')
  const second=await target.boundingBox()
  near(second.x+second.width/2-first.x-first.width/2,.01*frame.width,2,'moved');near(first.width-second.width,.02*frame.width,2,'smaller')
  for(let i=0;i<60;i++)await page.keyboard.press(i<30?'ArrowRight':'ArrowUp')
  await page.keyboard.press('Enter')
  await status('quá trơn')
  assert.deepEqual((await layer()).keys,[])
  assert.ok(await page.isHidden('#mlCancel'))
  assert.deepEqual(errors,[])
  console.log('OK: following an object')
 }catch(e){
  if(shots&&browser)await browser.contexts()[0]?.pages()[0]?.screenshot({path:path.join(shots,'follow-failed.png')})
  throw e
 }finally{
  await browser?.close()
  child.kill();await new Promise(ok=>child.exitCode===null?child.once('exit',ok):ok())
  fs.rmSync(home,{recursive:true,force:true,maxRetries:5})
 }
}
test().catch(e=>{console.error(e);process.exitCode=1})

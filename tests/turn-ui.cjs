'use strict'
// Turning with an object in a real browser against the real service: the choice in the panel, what the preview shows,
// the handle on the picture, and stopping. LUMA_TEST_SHOTS=<folder> also writes screenshots there.
const {tool}=require('../src/server/platform.cjs')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'luma-turn-ui-'))
const shots=process.env.LUMA_TEST_SHOTS
const near=(a,b,tolerance,message='')=>assert.ok(Math.abs(a-b)<=tolerance,message+' expected '+b+', got '+a)

async function test(){
 const child=spawn(process.execPath,['src/server/server.cjs','--test'],{cwd:root,env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
 let browser
 try{
  const url=await new Promise((ok,no)=>{child.stdout.once('data',d=>ok(String(d).trim()));child.once('exit',()=>no(Error('Server stopped')))})
  const origin=new URL(url).origin,file=name=>path.join(home,name)
  const ffmpeg=args=>execFileSync(tool('ffmpeg'),['-v','error','-y',...args],{windowsHide:true})
  // A badge that turns 120 degrees a second while it goes to the right.
  ffmpeg(['-f','lavfi','-i',"nullsrc=s=9x9,geq=lum='mod(X*X*37+Y*Y*53+X*Y*91+X*17+Y*29,251)':cb=100:cr=170,scale=90:90:flags=bicubic,format=rgba",'-frames:v','1',file('badge.png')])
  ffmpeg(['-f','lavfi','-i','color=c=0x304050:s=640x360:r=30:d=7','-loop','1','-r','30','-i',file('badge.png'),'-filter_complex',"[1]rotate='120*t*PI/180':ow=130:oh=130:c=black@0[b];[0][b]overlay=x='80+40*t':y=115:shortest=1[v]",'-map','[v]','-c:v','libx264','-pix_fmt','yuv420p',file('video.mp4')])
  const place=t=>({x:(145+40*t)/640,y:.5})
  const post=(route,body)=>fetch(url+route,{method:'POST',headers:{origin},body})
  const video={...await (await post('import/mp4',fs.readFileSync(file('video.mp4')))).json(),name:'video.mp4',enabled:false}
  const data=await (await fetch(url+'state')).json()
  data.assets=[video];data.clips=[{id:video.id,start:0,end:7,title:'',volume:1,fx:'',lines:[]}]
  // At 1 s, where the badge is chosen, the text is 70 of 640 pixels to its right.
  data.layers=[{uid:'txt',kind:'text',text:'Tên vật',at:1,duration:5,x:place(1).x+70/640,y:.5,scale:.06,offset:0,speed:1,volume:1,rotation:0,opacity:1,keys:[],fx:'',transition:'',brightness:0,contrast:1,saturation:1}]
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
  const seek=async t=>{await page.locator('#mlSeek').evaluate((el,t)=>{el.value=t;el.dispatchEvent(new Event('input'))},t);await page.waitForTimeout(300)}
  const pose=t=>page.evaluate(t=>Motion.pose(d.layers[0],t-1),t)
  await page.goto(url+'editor');await ready();await click('#multi')
  const block=page.locator('.lt-block[data-uid="txt"]'),pickLayer=()=>block.click({position:{x:12,y:8},delay:80})
  await pickLayer();await seek(1)
  const box=page.locator('#mlInspector details',{hasText:'Bám theo vật thể'}),turn=box.locator('[data-key="follow-turn"]')
  await click(box.locator('summary'))
  assert.equal(await turn.isChecked(),false)
  await turn.check()
  await click(box.getByRole('button',{name:'Chọn vật thể…'}));await page.locator('.st-target').waitFor()
  const frame=await page.locator('#mlFrame').boundingBox(),p=place(1),at=(x,y)=>[frame.x+x*frame.width,frame.y+y*frame.height]
  await page.mouse.move(...at(p.x-.06,p.y-.107));await page.mouse.down();await page.mouse.move(...at(p.x+.06,p.y+.107),{steps:5});await page.mouse.up()
  await click(page.getByRole('button',{name:'Bám theo',exact:true}))
  await page.waitForFunction(()=>/Đã bám|Chỉ bám|Không|lỗi/.test(document.querySelector('#mlStatus').textContent),null,{timeout:60000})
  assert.ok((await page.textContent('#mlStatus')).includes('Đã bám theo vật thể'),await page.textContent('#mlStatus'))
  const made=await layer()
  assert.equal(made.follow,'turn');assert.ok(made.keys.every(k=>'spin' in k))
  assert.equal(await turn.isChecked(),true)
  // The text goes around the badge like a hand of a clock, on the project's data and in the preview.
  for(const t of [1,1.75,2.5,4,5.8]){
   const now=await pose(t),a=120*(t-1),rad=a*Math.PI/180
   near(now.rotation,a,2,'angle at '+t)
   near(now.x,place(t).x+70/640*Math.cos(rad),.01,'x at '+t);near(now.y,.5+70/360*Math.sin(rad),.016,'y at '+t)
   await seek(t)
   const shown=await page.evaluate(()=>{const m=new DOMMatrix(getComputedStyle(document.querySelector('#mlOverlay>*')).transform);return Math.atan2(m.b,m.a)*180/Math.PI})
   near(((shown-a)%360+540)%360-180,0,2,'preview at '+t)
   if(t===1.75)await shot('turn-follow')
  }
  // The handle at a late time stays in the turn the layer is in, instead of spinning it back.
  await seek(5);const before=(await pose(5)).rotation
  assert.ok(before>470,'turned '+before)
  const handle=await page.locator('.st-handle[data-handle="turn"]').boundingBox(),b=await page.evaluate(()=>{const r=document.querySelector('.st-box').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})
  const from=[handle.x+handle.width/2,handle.y+handle.height/2],r=Math.hypot(from[0]-b[0],from[1]-b[1]),a=Math.atan2(from[1]-b[1],from[0]-b[0])+25*Math.PI/180
  await page.mouse.move(...from);await page.mouse.down();await page.mouse.move(b[0]+r*Math.cos(a),b[1]+r*Math.sin(a),{steps:6});await page.mouse.up()
  await ready();near((await pose(5)).rotation,before+25,4,'handle')
  await click('#mlUndo');near((await pose(5)).rotation,before,.01,'undone');await pickLayer();await seek(5)
  // The number in the panel shows and takes such an angle as well.
  const field=page.locator('#mlInspector label',{hasText:'Xoay (°)'}).locator('input')
  near(+await field.inputValue(),before,.1,'field')
  await field.fill(String(Math.round(before)+5));await page.keyboard.press('Tab');await ready()
  near((await pose(5)).rotation,Math.round(before)+5,.01,'typed');await click('#mlUndo');await pickLayer();await seek(5)
  // Stopping keeps the angle that is seen.
  await click(box.getByRole('button',{name:'Bỏ bám'}))
  const parked=await layer()
  assert.deepEqual([parked.keys,'follow' in parked,'spin' in parked],[[],false,false]);near(((parked.rotation-before)%360+540)%360-180,0,.01,'parked');assert.ok(Math.abs(parked.rotation)<=180,'whole turns are gone: '+parked.rotation)
  assert.deepEqual(errors,[])
  console.log('OK: turning with an object')
 }catch(e){
  if(shots&&browser)await browser.contexts()[0]?.pages()[0]?.screenshot({path:path.join(shots,'turn-failed.png')})
  throw e
 }finally{
  await browser?.close()
  child.kill();await new Promise(ok=>child.exitCode===null?child.once('exit',ok):ok())
  fs.rmSync(home,{recursive:true,force:true,maxRetries:5})
 }
}
test().catch(e=>{console.error(e);process.exitCode=1})

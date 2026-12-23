'use strict'
// Hiding a part of the picture in a real browser against the real service: the area on the picture, its panel, the
// preview against the export, and following an object. LUMA_TEST_SHOTS=<folder> also writes screenshots there.
const {tool}=require('../src/server/platform.cjs')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'luma-hide-ui-'))
const shots=process.env.LUMA_TEST_SHOTS
const near=(a,b,tolerance,message='')=>assert.ok(Math.abs(a-b)<=tolerance,message+' expected '+b+', got '+a)

async function test(){
 const child=spawn(process.execPath,['src/server/server.cjs','--test'],{cwd:root,env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
 let browser
 try{
  const url=await new Promise((ok,no)=>{child.stdout.once('data',d=>ok(String(d).trim()));child.once('exit',()=>no(Error('Server stopped')))})
  const origin=new URL(url).origin,file=name=>path.join(home,name)
  const ffmpeg=args=>execFileSync(tool('ffmpeg'),['-v','error','-y',...args],{windowsHide:true})
  // A badge with fine detail in light and dark on a plain wall.
  ffmpeg(['-f','lavfi','-i',"nullsrc=s=15x15,geq=lum='if(gt(mod(X*X*37+Y*Y*53+X*Y*91+X*17+Y*29,251),125),225,25)':cb=128:cr=128,scale=90:90:flags=neighbor",'-frames:v','1',file('badge.png')])
  ffmpeg(['-f','lavfi','-i','color=c=0x506070:s=640x360:r=30:d=8','-i',file('badge.png'),'-filter_complex',"[0][1]overlay=x='40+55*t':y='130+80*sin(t)'[v]",'-map','[v]','-c:v','libx264','-crf','12','-pix_fmt','yuv420p',file('video.mp4')])
  const place=t=>({x:(85+55*t)/640,y:(175+80*Math.sin(t))/360})
  const post=(route,body)=>fetch(url+route,{method:'POST',headers:{origin},body})
  const video={...await (await post('import/mp4',fs.readFileSync(file('video.mp4')))).json(),name:'video.mp4',enabled:false}
  const data=await (await fetch(url+'state')).json()
  data.assets=[video];data.clips=[{id:video.id,start:0,end:8,title:'',volume:1,fx:'',lines:[]}];data.layers=[]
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
  const seek=async t=>{await page.locator('#mlSeek').evaluate((el,t)=>{el.value=t;el.dispatchEvent(new Event('input'))},t);await page.waitForTimeout(450)}
  const status=text=>page.waitForFunction(text=>document.querySelector('#mlStatus').textContent.includes(text),text,{timeout:60000})
  // 320 x 180 grey values of a picture; `detail` is how much the badge around the point still shows.
  const read=(name,args=[])=>{ffmpeg([...args,'-i',name,'-frames:v','1','-vf','scale=320:180','-pix_fmt','gray','-f','rawvideo',file('raw')]);return fs.readFileSync(file('raw'))}
  const seen=async()=>{
   await page.evaluate(()=>document.querySelector('.st-layer').style.visibility='hidden')
   fs.writeFileSync(file('seen.png'),await page.screenshot({clip:await page.locator('#mlFrame').boundingBox()}))
   await page.evaluate(()=>document.querySelector('.st-layer').style.visibility='')
   return read(file('seen.png'))
  }
  const detail=(img,{x,y},r=18)=>{
   let sum=0,n=0
   for(let Y=Math.round(y*180)-r;Y<y*180+r;Y++)for(let X=Math.round(x*320)-r;X<x*320+r;X++)if(X>0&&Y>=0&&X<320&&Y<180){sum+=Math.abs(img[Y*320+X]-img[Y*320+X-1]);n++}
   return sum/n
  }
  const draft=async(...times)=>{
   await click('#mlPreview')
   await page.waitForFunction(()=>document.querySelector('#mlResult').open||!document.querySelector('.ml-main').inert,null,{timeout:60000})
   assert.ok(await page.locator('#mlResult').isVisible(),await page.textContent('#mlStatus'))
   await click('#mlResult button')
   return times.map(t=>read(path.join(home,'Projects','default.mp4'),['-ss',String(t)]))
  }
  await page.goto(url+'editor');await ready();await click('#multi')
  await seek(1)
  const open=detail(await seen(),place(1))
  assert.ok(open>12,'the badge shows '+open)

  // A new area is on the picture with handles, can be dragged and turned into a rectangle.
  await click('#mlHide')
  let l=await layer()
  assert.deepEqual([l.kind,l.at,l.mosaic,l.area.shape],['adjust',1,.4,'circle'])
  assert.equal(await page.locator('.st-box .st-handle').count(),5)
  const frame=await page.locator('#mlFrame').boundingBox(),at=(x,y)=>[frame.x+x*frame.width,frame.y+y*frame.height]
  const p=place(1)
  await page.mouse.move(...at(.5,.5));await page.mouse.down();await page.mouse.move(...at(.4,.5),{steps:4})
  await page.keyboard.down('Alt');await page.mouse.move(...at(p.x,p.y),{steps:6});await page.mouse.up();await page.keyboard.up('Alt')
  l=await layer();near(l.x,p.x,.01,'x');near(l.y,p.y,.015,'y')
  const panel=page.locator('#mlInspector')
  const set=async(key,value)=>{
   await panel.locator('[data-key="'+key+'"]').evaluate((input,v)=>{input.focus();input.value=v;input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}))},value)
   await ready();assert.equal(await page.evaluate(()=>document.activeElement.dataset.key),key)
  }
  await set('area-shape','rect');await set('area-tall',100);await page.waitForTimeout(200)
  l=await layer();assert.deepEqual(l.area,{shape:'rect',tall:1,feather:0})
  const labels=await panel.locator('label').allTextContents()
  for(const name of ['X (%)','Chiều rộng','Xoay','Cường độ','Cao so với rộng','Ô vuông'])assert.ok(labels.some(x=>x.startsWith(name)),name+' in '+labels)
  assert.ok(!labels.some(x=>x.startsWith('Tối bốn góc')))
  await shot('hide-area')
  const shown=await seen(),[made,later]=await draft(1.05,4)
  if(shots){fs.copyFileSync(file('seen.png'),path.join(shots,'hide-seen.png'));ffmpeg(['-ss','1.05','-i',path.join(home,'Projects','default.mp4'),'-frames:v','1',path.join(shots,'hide-export.png')])}
  console.log('detail of the badge: open',open.toFixed(1),'preview',detail(shown,p).toFixed(1),'export',detail(made,p).toFixed(1),'· export after it left',detail(later,place(4)).toFixed(1))
  assert.ok(detail(shown,p)<open/3&&detail(made,p)<open/3)
  assert.ok(detail(later,place(4))>open*.6,'it left the area')
  // Outside the area the preview is the untouched picture.
  const wall=[[.8,.2],[.6,.8],[.05,.9]].map(([x,y])=>shown[Math.round(y*180)*320+Math.round(x*320)])
  assert.ok(Math.max(...wall)-Math.min(...wall)<=2,'wall '+wall)

  // It follows the badge, in the preview and in the export.
  await panel.locator('label',{hasText:'Chiều rộng'}).locator('input').fill('20');await page.keyboard.press('Tab');await ready()
  await seek(1)
  await click(panel.locator('summary',{hasText:'Bám theo vật thể'}))
  await click(panel.getByRole('button',{name:'Chọn vật thể…'}));await page.locator('.st-target').waitFor()
  // The box to choose with is already where the area is.
  await click(page.getByRole('button',{name:'Bám theo',exact:true}));await status('Đã bám theo vật thể')
  assert.ok((await layer()).keys.length>3)
  const times=[1.5,2.5,3.5,4.6],frames=await draft(...times)
  for(const [i,t] of times.entries()){
   await seek(t)
   const now=detail(await seen(),place(t)),out=detail(frames[i],place(t))
   assert.ok(now<open/3&&out<open/3,'hidden at '+t+': preview '+now+', export '+out)
  }
  await shot('hide-follow')

  // All of the picture instead: no place, no handles; back again it is an area like before.
  await set('area-shape','');assert.equal((await layer()).area,undefined)
  assert.equal(await page.locator('.st-box').count(),0)
  assert.equal(await page.locator('#mlOverlay .li-adjust').evaluate(x=>x.offsetWidth===x.parentElement.clientWidth&&x.offsetHeight===x.parentElement.clientHeight&&!x.style.transform&&!x.style.borderRadius),true)
  await click('#mlUndo');assert.equal((await layer()).area.shape,'rect');assert.equal(await page.locator('.st-box').count(),1)
  // An adjustment of everything that becomes an area gets the size it shows, and says that it hides nothing yet.
  await click('#mlAdjust');await set('area-shape','circle')
  const last=await page.evaluate(()=>d.layers.at(-1))
  assert.deepEqual([last.x,last.y,last.scale,last.rotation,last.area],[.5,.5,.4,0,{shape:'circle',tall:1,feather:0}])
  assert.ok((await panel.textContent()).includes('Vùng này chưa che gì'))
  await set('mosaic',50);assert.ok(!(await panel.textContent()).includes('Vùng này chưa che gì'))
  assert.deepEqual(errors,[])
  console.log('OK: hiding an area')
 }catch(e){
  if(shots&&browser)await browser.contexts()[0]?.pages()[0]?.screenshot({path:path.join(shots,'hide-failed.png')})
  throw e
 }finally{
  await browser?.close()
  child.kill();await new Promise(ok=>child.exitCode===null?child.once('exit',ok):ok())
  fs.rmSync(home,{recursive:true,force:true,maxRetries:5})
 }
}
test().catch(e=>{console.error(e);process.exitCode=1})

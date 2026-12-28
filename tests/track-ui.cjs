'use strict'
// Browser checks of the main track controls: node tests/track-ui.cjs (needs Playwright and Chrome).
const {tool}=require('../src/server/platform.cjs')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'luma-track-ui-'))
const shots=process.env.LUMA_TEST_SHOTS
const ffmpeg=args=>execFileSync(tool('ffmpeg'),['-v','error','-y',...args],{windowsHide:true,maxBuffer:1<<28})
// RGB of one relative point of a picture or video frame.
function pixel(file,x,y,at){
 return [...ffmpeg([...(at===undefined?[]:['-ss',String(at)]),'-i',file,'-frames:v','1','-vf','crop=iw/40:ih/40:iw*'+x+':ih*'+y+',scale=1:1','-pix_fmt','rgb24','-f','rawvideo','-'])]
}
const near=(a,b,limit,label)=>assert.ok(a.every((v,i)=>Math.abs(v-b[i])<=limit),label+': '+a+' khác '+b)
async function test(){
 // Left half orange, right half blue-green, with a sound.
 const sample=path.join(home,'sample.mp4')
 ffmpeg(['-f','lavfi','-i','color=c=0xc06030:s=320x360:r=30','-f','lavfi','-i','color=c=0x208090:s=320x360:r=30','-f','lavfi','-i','sine=frequency=500','-filter_complex','[0][1]hstack','-t','4','-c:v','libx264','-pix_fmt','yuv420p','-colorspace','smpte170m','-color_primaries','bt709','-color_trc','iec61966-2-1','-c:a','aac',sample])
 const child=spawn(process.execPath,['src/server/server.cjs','--test'],{cwd:root,env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
 let browser
 try{
  const url=await new Promise((ok,no)=>{child.stdout.once('data',d=>ok(String(d).trim()));child.once('exit',()=>no(Error('Server stopped')))})
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true,args:['--autoplay-policy=no-user-gesture-required']})
  const ctx=await browser.newContext({viewport:{width:1366,height:768},acceptDownloads:true}),errors=[]
  ctx.on('page',p=>p.on('pageerror',e=>{errors.push(e.message);console.error(e)}))
  const page=await ctx.newPage()
  page.setDefaultTimeout(20000)
  const click=s=>page.locator(s).click()
  const ready=()=>page.waitForFunction(()=>document.querySelector('#projectSaved').textContent==='Đã lưu'&&!document.querySelector('main').inert)
  const state=async()=>(await fetch(url+'state?pid=default')).json()
  const set=(selector,value)=>page.locator(selector).evaluate((node,value)=>{node.value=value;node.dispatchEvent(new Event('input'));node.dispatchEvent(new Event('change'))},String(value))
  const shot=async name=>{if(shots)await page.screenshot({path:path.join(shots,name)})}
  const settle=()=>page.evaluate(()=>new Promise(ok=>{const done=()=>requestAnimationFrame(()=>requestAnimationFrame(ok));v.seeking?v.addEventListener('seeked',done,{once:true}):done()}))
  const look=async(x,y)=>{
   await settle()
   const file=path.join(home,'frame.png')
   await page.locator('#frame').screenshot({path:file})
   return pixel(file,x,y)
  }

  // The editor stays inert until the project has arrived.
  let release
  await page.route('**/state*',async route=>{await new Promise(ok=>release=ok);await route.continue()})
  await page.goto(url+'editor?pid=default')
  await page.waitForFunction(()=>document.querySelector('main').inert)
  assert.ok(await page.evaluate(()=>document.querySelector('header').inert&&document.querySelector('footer').inert))
  while(!release)await new Promise(ok=>setTimeout(ok,20))
  release();await ready()
  await page.unroute('**/state*')

  await page.setInputFiles('#files',sample)
  await page.waitForFunction(()=>v.readyState>=2);await ready()
  assert.equal(await page.locator('#ratio option').count(),8)

  // Speed: output length in the labels, playback rate in the player.
  await set('#speed',2);await ready()
  assert.equal(await page.textContent('#duration'),'00:02.0')
  assert.match(await page.textContent('#total'),/00:02\.0/)
  assert.equal(await page.evaluate(()=>v.playbackRate),2)
  await set('#speed',1);await ready()

  // Framing a wide picture for a tall frame.
  await page.selectOption('#ratio','9:16');await page.selectOption('#fill','1')
  await click('details.group summary >> text=Khung hình và xoay')
  await set('#cx',0);await ready()
  near(await look(.5,.5),[192,96,48],30,'left side')
  await set('#cx',1);near(await look(.5,.5),[32,128,144],30,'right side')
  await click('#flip');near(await look(.5,.5),[192,96,48],30,'mirrored right side')
  await click('#flip')
  await set('#cx',.5);await page.selectOption('#rotate','90');await ready()
  near(await look(.5,.2),[192,96,48],30,'turned: old left is on top')
  near(await look(.5,.8),[32,128,144],30,'turned: old right is below')
  await page.selectOption('#rotate','0')

  // Fit with coloured bars, then a blurred backdrop.
  await page.selectOption('#fill','');await set('#bg','#00ff00');await ready()
  near(await look(.5,.05),[0,255,0],6,'bar colour')
  await page.selectOption('#fill','blur');await ready()
  const behind=await look(.2,.08)
  assert.ok(behind[0]>80&&behind[1]<150,'blurred backdrop '+behind)

  // Colour sliders. Chrome shows video a little differently from any FFmpeg decode, so the screen is compared
  // with itself, and the canvas that applies the same filter is compared with the export.
  await click('details.group summary >> text=/^Chỉnh màu$/')
  for(const [id,value] of [['brightness',.08],['contrast',1.2],['saturation',.6],['temperature',.8]])await set('#'+id,value)
  await ready()
  await shot('editor.png')
  const graded=await look(.75,.5)
  await page.evaluate(()=>v.style.filter='none')
  const plain=await look(.75,.5)
  assert.ok(graded[0]-plain[0]>25&&graded[2]<plain[2],'warmer on screen: '+plain+' → '+graded)
  await click('#export')
  await page.selectOption('#hd','480');await ready()
  await click('#merge')
  await page.waitForFunction(()=>/Đã xuất/.test(document.querySelector('#status').textContent),null,{timeout:120000})
  const renders=path.join(home,'Renders'),first=path.join(renders,fs.readdirSync(renders)[0])

  // The still frame carries the same framing and colour as the export.
  const download=page.waitForEvent('download')
  await click('#still')
  const still=path.join(home,'still.jpg')
  await (await download).saveAs(still)
  for(const [i,x] of [.25,.75].entries())near(pixel(still,x,.5),pixel(first,x,.5,1),16,'still against export '+x)
  await click('#colorReset');await ready()
  assert.equal((await state()).clips[0].adj,undefined)

  // Volume up to 200% is stored; the player stays at its own maximum.
  await set('#volume',1.6);await ready()
  assert.equal((await state()).clips[0].volume,1.6)
  assert.equal(await page.textContent('#vol'),'160%')
  assert.equal(await page.evaluate(()=>v.volume),1)

  // Split keeps the transition on the half that ends at the old cut.
  await click('#copy');await ready()
  await click('#track .clip >> nth=0')
  await click('details.group summary >> text=Chuyển cảnh')
  await page.selectOption('#trans','slideleft');await set('#transTime',1);await ready()
  assert.deepEqual((await state()).clips[0].trans,{type:'slideleft',duration:1})
  await page.evaluate(()=>{v.currentTime=2});await settle()
  await click('#split');await ready()
  let clips=(await state()).clips
  assert.deepEqual(clips.map(c=>!!c.trans),[false,true,false])
  await click('#undo');await ready()

  // A quick look at the joint: a short draft of both clips in a dialog. One button gives every joint the same transition.
  await click('#track .clip >> nth=0')
  await click('#transTry')
  await page.waitForFunction(()=>document.querySelector('#mlResult').open&&document.querySelector('#mlResult video').readyState>=1,null,{timeout:60000})
  const seconds=await page.evaluate(()=>document.querySelector('#mlResult video').duration)
  assert.ok(seconds>2&&seconds<5,'length of the look '+seconds)
  assert.match(await page.evaluate(()=>document.querySelector('#mlResult video').src),/#t=[\d.]+$/)
  await shot('transition.png')
  await click('#mlResult button');await ready()
  await page.waitForFunction(()=>document.activeElement.id==='transTry')
  await click('#copy');await ready()
  await click('#track .clip >> nth=0')
  await page.selectOption('#trans','coverup');await set('#transTime',.4);await ready()
  const kept=(await state()).clips
  await click('#transAll');await ready()
  assert.deepEqual((await state()).clips.map(c=>c.trans),[{type:'coverup',duration:.4},{type:'coverup',duration:.4},undefined].map((x,i)=>i===2?(clips.at(-1).trans):x))
  await click('#undo');await ready();assert.deepEqual((await state()).clips,kept,'one step back')
  await click('#track .clip >> nth=2');assert.ok(await page.locator('#transAll').isDisabled(),'nothing to copy from the last clip')
  await click('#track .clip >> nth=0')
  await page.selectOption('#trans','');await ready();await click('#transAll');await ready()
  assert.ok((await state()).clips.slice(0,2).every(c=>!c.trans),'none for all')
  await click('#undo');await click('#undo');await click('#undo');await click('#undo');await click('#undo');await ready()
  assert.equal(await page.locator('#trans optgroup').count(),5)
  // The looks of layers for main clips, on screen as in the still that the page draws.
  const natural=await look(.25,.5)
  await page.selectOption('#fx','noir');await ready()
  const grey=await look(.25,.5);assert.ok(Math.max(...grey)-Math.min(...grey)<=6,'noir '+natural+' → '+grey)
  await page.selectOption('#fx','sunset');await ready()
  const sunset=await look(.25,.5);assert.ok(sunset[0]-sunset[2]>natural[0]-natural[2]+10,'sunset '+natural+' → '+sunset)
  await page.selectOption('#fx','');await ready();near(await look(.25,.5),natural,3,'no look')

  // Export fields, fade included, survive a reload, as do the keyword and seconds fields.
  await click('#export')
  await click('[data-preset=youtube]')
  await page.selectOption('#codec','hevc');await page.check('#fade');await page.selectOption('#fps','25')
  assert.match(await page.textContent('#exInfo'),/Dài 00:0\d\.\d • khoảng [\d.]+ MB/)
  assert.match(await page.textContent('#exNote'),/1080p, H\.265/)
  await shot('dialog.png')
  await click('#close')
  await click('#aiTab')
  await page.fill('#keyword','kinh nghiệm');await page.fill('#seconds','12');await page.locator('#seconds').blur();await ready()
  await page.reload();await ready()
  assert.equal(await page.inputValue('#keyword'),'kinh nghiệm')
  assert.equal(await page.inputValue('#seconds'),'12')
  assert.deepEqual((await state()).output,{resolution:1080,fps:25,codec:'hevc',quality:'high',format:'mp4',fade:true})
  await click('#export')
  assert.equal(await page.inputValue('#codec'),'hevc')
  assert.ok(await page.isChecked('#fade'))
  await click('#close')
  await click('#editTab')

  // Removed gaps: the player jumps over them and shows cleaned captions in output time.
  const project=await state()
  project.clips=[{...project.clips[0],trans:undefined,speed:1,headlineSeconds:2,title:'Mở đầu',auto:{silence:true,pauseSec:.5},quiet:[[1,3]],lines:[{s:3.2,e:3.8,t:'sau khoảng lặng'}]}]
  const saved=await fetch(url+'save?pid=default',{method:'POST',headers:{origin:new URL(url).origin},body:JSON.stringify(project)})
  assert.ok(saved.ok,await saved.text())
  await page.reload();await ready();await page.waitForFunction(()=>v.readyState>=2)
  const length=await page.evaluate(()=>outlen(cur()))
  assert.ok(length<2.5&&length>2,'length without the gap '+length)
  assert.equal(await page.textContent('#duration'),'00:0'+length.toFixed(1))
  const seen=await page.evaluate(()=>new Promise(ok=>{
   const seen=[];v.muted=true;v.play()
   const watch=()=>{
    seen.push([v.currentTime,$('subtitle').textContent,$('headline').textContent])
    if(v.paused&&seen.length>10)ok(seen);else requestAnimationFrame(watch)
   }
   watch()
  }))
  assert.ok(!seen.some(([t])=>t>1.45&&t<2.6),'the gap was played')
  assert.ok(seen.some(([t,sub])=>t>3.3&&sub==='sau khoảng lặng'))
  // Source second 3.3 is output second 1.5 or so: the 2 s headline still shows there.
  assert.ok(seen.some(([t,,head])=>t>3&&t<3.5&&head==='Mở đầu'),'headline follows output time')

  // The layer window: transition and speed, draft preview at 480p, and the shared dialog with batch export.
  project.clips=[{...project.clips[0],auto:undefined,quiet:[],lines:[],speed:2,trans:{type:'fade',duration:.5}},{...project.clips[0],auto:undefined,quiet:[],lines:[],title:''}]
  project.layers=[{uid:'t',kind:'text',text:'Chữ',at:0,duration:2,x:.5,y:.3,scale:.08,opacity:1,rotation:0,keys:[]}]
  project._revision=(await state())._revision
  assert.ok((await fetch(url+'save?pid=default',{method:'POST',headers:{origin:new URL(url).origin},body:JSON.stringify(project)})).ok)
  await page.reload();await ready()
  await click('#multi')
  await page.waitForFunction(()=>document.querySelector('#mlBase').readyState>=2)
  assert.match(await page.textContent('#mlClock'),/\/ 00:06\.0/)
  assert.equal(await page.evaluate(()=>document.querySelector('#mlBase').playbackRate),2)
  await set('#mlSeek',2.25);await page.waitForFunction(()=>Math.abs(document.querySelector('#mlBase').currentTime-.25)<.05)
  assert.equal(await page.evaluate(()=>document.querySelector('#mlBase').parentElement.style.opacity),'0.5')
  await shot('layers.png')
  await click('#mlPreview')
  await page.waitForFunction(()=>document.querySelector('#mlResult video').videoWidth>0,null,{timeout:120000})
  assert.deepEqual(await page.evaluate(()=>{const p=document.querySelector('#mlResult video');return [p.videoWidth,p.videoHeight]}),[404,720])
  await click('#mlResult button')
  await click('#mlExport')
  assert.match(await page.textContent('#merge'),/gồm các lớp/)
  assert.match(await page.textContent('#exNote'),/không gồm lớp phủ/)
  await page.selectOption('#codec','h264');await page.selectOption('#hd','480')
  const before=fs.readdirSync(renders).length
  await click('#batch')
  await page.waitForFunction(()=>/Đã xuất 2 tệp/.test(document.querySelector('#mlStatus').textContent),null,{timeout:120000})
  assert.equal(fs.readdirSync(renders).length,before+2)
  await click('#mlClose')

  // With layers the header button opens the same dialog; GIF comes out as a GIF.
  await click('#export')
  await page.selectOption('#format','gif')
  assert.ok(await page.isDisabled('#codec'))
  await click('#merge')
  await page.waitForFunction(()=>/\.gif/.test(document.querySelector('#status').textContent),null,{timeout:120000})
  assert.ok(fs.readdirSync(renders).some(n=>n.endsWith('.gif')))

  // AI Clips: an old yes/no fill still loads, and the blurred background is shown and handed over.
  const handed=await state(),source=handed.clips[0]
  handed.studio={items:[{id:source.id,start:0,end:2,volume:1,title:'Cảnh',lines:[],selected:true,score:80,why:[],points:{},story:{}}],opt:{ratio:'9:16',fill:true,face:false,headline:false,subs:false}}
  assert.ok((await fetch(url+'save?pid=default',{method:'POST',headers:{origin:new URL(url).origin},body:JSON.stringify(handed)})).ok)
  await page.goto(url+'?pid=default')
  await page.waitForFunction(()=>document.querySelector('#preview')?.readyState>=2)
  assert.equal(await page.inputValue('#fill'),'1')
  assert.ok(await page.locator('#blurBack').isHidden())
  await page.selectOption('#fill','blur')
  await page.waitForFunction(()=>!document.querySelector('#blurBack').hidden)
  await page.locator('#preview').scrollIntoViewIfNeeded()
  await page.waitForFunction(()=>{const [r,g,b,a]=blurBack.getContext('2d').getImageData(8,8,1,1).data;return a===255&&Math.max(r,g,b)>60})
  await shot('studio-blur.png')
  const had=handed.clips.length
  await page.route('**/save*',route=>route.fulfill({status:500,body:'full disk'}))
  await click('#send');await page.waitForTimeout(500)
  await page.unroute('**/save*')
  await page.waitForFunction(()=>!document.querySelector('#send').disabled)
  await page.locator('#send').dblclick({noWaitAfter:true});await page.waitForURL(/editor/);await ready()
  const got=await state()
  assert.deepEqual([got.clips.length,got.opt.fill],[had+1,'blur'],'one failed click and one good double click add the clip once')
  // A slider dragged away and back ends without a change event; the next drag is still a step of its own.
  await page.evaluate(()=>{for(const id of ['brightness','rotate'])for(let x=document.getElementById(id);x;x=x.parentElement)if(x.tagName==='DETAILS')x.open=true})
  await page.locator('#brightness').scrollIntoViewIfNeeded()
  const bar=await page.locator('#brightness').boundingBox(),middle=[bar.x+bar.width/2,bar.y+bar.height/2]
  const drag=async(...stops)=>{await page.mouse.move(...middle);await page.mouse.down();for(const x of stops)await page.mouse.move(middle[0]+x,middle[1]);await page.mouse.up()}
  const light=()=>page.evaluate(()=>cur().adj?.brightness||0)
  await page.locator('#brightness').evaluate(x=>{x.value=0})
  await drag(30,0)
  await set('#rotate',90)
  await drag(40)
  assert.ok(await light()>0)
  await click('#undo')
  assert.deepEqual([await light(),await page.evaluate(()=>cur().rotate)],[0,90],'one undo takes back one drag')
  assert.deepEqual(errors,[])
  console.log('OK: inert until loaded, speed, framing, fill, colour (preview = export = still), transitions, gaps, export dialog, draft preview, batch, GIF')
 }finally{
  await browser?.close()
  if(child.exitCode===null){child.kill();await require('node:events').once(child,'exit')}
 }
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))

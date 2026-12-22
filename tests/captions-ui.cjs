'use strict'
// Browser checks of caption styles, the caption list, subtitle files and AI Clips: node tests/captions-ui.cjs
// (needs Playwright and Chrome). Preview frames are compared with exported frames.
const {tool}=require('../src/server/platform.cjs')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'luma-captions-ui-'))
process.env.LUMACUT_TEST_HOME=home
const {task}=require('../src/server/engine.cjs')
const shots=process.env.LUMA_TEST_SHOTS
const ffmpeg=args=>execFileSync(tool('ffmpeg'),['-v','error','-y',...args],{windowsHide:true,maxBuffer:1<<28})
// Where a picture differs from its plain background, as shares of the frame, between the rows top and bottom.
function box(file,top,bottom,at){
 const W=360,H=Math.round(W*aspect),raw=ffmpeg([...(at===undefined?[]:['-ss',String(at)]),'-i',file,'-frames:v','1','-vf','scale='+W+':'+H,'-pix_fmt','rgb24','-f','rawvideo','-'])
 const base=[raw[3*(W*4+4)],raw[3*(W*4+4)+1],raw[3*(W*4+4)+2]],xs=[],ys=[]
 // The outermost pixels are left out: a screenshot of the frame can catch a sliver of its border.
 for(let y=Math.max(3,Math.round(top*H));y<Math.min(H-3,Math.round(bottom*H));y++)for(let x=3;x<W-3;x++){
  const i=3*(y*W+x)
  if(Math.abs(raw[i]-base[0])+Math.abs(raw[i+1]-base[1])+Math.abs(raw[i+2]-base[2])>110){xs.push(x/W);ys.push(y/H)}
 }
 assert.ok(xs.length>20,'no text found in '+file)
 return [Math.min(...xs),Math.max(...xs),Math.min(...ys),Math.max(...ys)]
}
let aspect=1
async function test(){
 const sample=path.join(home,'sample.mp4')
 ffmpeg(['-f','lavfi','-i','color=c=0x204060:s=640x360:r=30','-f','lavfi','-i','sine=frequency=500','-t','6','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',sample])
 const child=spawn(process.execPath,['src/server/server.cjs','--test'],{cwd:root,env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
 let browser
 try{
  const url=await new Promise((ok,no)=>{child.stdout.once('data',d=>ok(String(d).trim()));child.once('exit',()=>no(Error('Server stopped')))})
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true,args:['--autoplay-policy=no-user-gesture-required']})
  const ctx=await browser.newContext({viewport:{width:1366,height:768},deviceScaleFactor:2,acceptDownloads:true}),errors=[]
  ctx.on('page',p=>p.on('pageerror',e=>{errors.push(e.message);console.error(e)}))
  const page=await ctx.newPage()
  page.setDefaultTimeout(20000)
  const click=s=>page.locator(s).click()
  const ready=()=>page.waitForFunction(()=>document.querySelector('#projectSaved').textContent==='Đã lưu'&&!document.querySelector('main').inert)
  const state=async()=>(await fetch(url+'state?pid=default')).json()
  const set=(selector,value)=>page.locator(selector).evaluate((node,value)=>{node.value=value;node.dispatchEvent(new Event('input',{bubbles:true}));node.dispatchEvent(new Event('change',{bubbles:true}))},String(value))
  const shot=async(name,target=page)=>{if(shots)await target.screenshot({path:path.join(shots,name),scale:'css'})}
  const seek=async t=>{
   await page.evaluate(t=>new Promise(ok=>{v.addEventListener('seeked',ok,{once:true});v.currentTime=t}),t)
   await page.evaluate(()=>{tick();return new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))})
  }
  const status=()=>page.textContent('#status')

  await page.goto(url+'editor?pid=default')
  await ready()
  await page.setInputFiles('#files',sample)
  await page.waitForFunction(()=>v.readyState>=2);await ready()
  await page.evaluate(()=>{
   cur().title='Đặng Thị Ngọc Ẩm ở Đà Lạt'
   cur().lines=[{s:.2,e:2.4,t:'Ẩn ý của những chiều mưa ướt đẫm phố nhỏ',times:[.2,.4,.6,.9,1.3,1.5,1.7,1.9,2,2.2]},{s:2.5,e:5,t:'Bạn đã thử món này chưa'}]
   d.opt.fill='1';save();draw()
  })
  await page.waitForFunction(()=>v.readyState>=2)
  await click('#aiTab')

  // The original look stays until a style is chosen.
  await seek(1)
  assert.equal((await state()).opt.captions,undefined)
  assert.equal(await page.locator('#subtitle svg').count(),0)
  assert.equal(await page.locator('#capPresets button[aria-pressed=true] >> text=Gốc').count(),1)
  assert.equal(await page.locator('#capPresets button').count(),9)
  assert.ok(await page.locator('#capControls').isHidden())

  // Preview against export: the same words, in the same place and at the same size.
  await click('#headStyle summary')
  await page.check('#titleOwn');await ready()
  await page.check('#titleBack');await set('#titleBackColor','#b00040');await ready()
  await page.locator('#titleSeconds').fill('');await page.locator('#titleSeconds').pressSequentially('4.5');await page.locator('#titleSeconds').blur();await ready()
  assert.equal((await state()).opt.titles.seconds,4.5)
  for(const ratio of ['9:16','16:9'])for(const name of ['Nhấn từng từ','Hộp đen','Nhãn đỏ','Một từ lớn','Nảy chữ']){
   await page.selectOption('#ratio',ratio);await ready()
   await click('#capPresets button >> text='+name);await ready();await page.waitForFunction(()=>v.readyState>=2)
   await seek(1)
   const picture=path.join(home,'preview.png')
   await page.locator('#frame').screenshot({path:picture})
   const project=await state()
   const [file]=await task({mode:'merge',clips:project.clips,opt:{...project.opt,resolution:720}},{gpu:false})
   const made=path.join(home,'Renders',file)
   const [a,b]=ratio.split(':').map(Number)
   aspect=b/a
   for(const [part,top,bottom] of [['headline',0,.4],['captions',.4,1]]){
    const seen=box(picture,top,bottom),out=box(made,top,bottom,1)
    seen.forEach((v,i)=>assert.ok(Math.abs(v-out[i])<=.02,ratio+' '+name+' '+part+' preview '+seen.map(x=>x.toFixed(3))+' export '+out.map(x=>x.toFixed(3))))
    console.log(ratio,name,part,'sai lệch lớn nhất',Math.max(...seen.map((v,i)=>Math.abs(v-out[i]))).toFixed(4))
   }
   if(shots){
    const tag=(ratio==='9:16'?'doc-':'ngang-')+project.opt.captions.preset
    fs.copyFileSync(picture,path.join(shots,tag+'-xem.png'))
    ffmpeg(['-ss','1','-i',made,'-frames:v','1',path.join(shots,tag+'-xuat.png')])
   }
   fs.rmSync(made)
  }
  await page.selectOption('#ratio','9:16');await ready()

  // A drag of a slider is one undo step.
  await click('#capPresets button >> text=Nhấn từng từ');await ready()
  await page.locator('#capSize').evaluate(node=>{for(const value of [9,10,11]){node.value=value;node.dispatchEvent(new Event('input'))}node.dispatchEvent(new Event('change'))})
  await ready()
  assert.equal((await state()).opt.captions.size,.11)
  assert.equal(await page.locator('#capPresets button[aria-pressed=true]').count(),0)
  await click('#undo');await ready()
  assert.equal((await state()).opt.captions.size,.08)
  assert.equal(await page.inputValue('#capSize'),'8')
  await click('#redo');await ready()
  assert.equal((await state()).opt.captions.size,.11)
  await click('#undo');await ready()
  await page.selectOption('#capEffect','word');await ready()
  assert.ok(await page.locator('#capWords').isDisabled()&&await page.locator('#capHot').isDisabled())
  await page.selectOption('#capFont','impact');await ready()
  assert.ok(await page.locator('#capFontNote').isVisible())
  await page.selectOption('#capFont','arial');await page.selectOption('#capEffect','highlight');await ready()
  await shot('panel-caption.png')

  // The caption list.
  const lines=async()=>(await state()).clips[0].lines
  const text=n=>page.locator('#lines .cap-line').nth(n).locator('input[data-key=text]')
  await text(1).fill('Bạn đã thử món kia chưa');await text(1).blur();await ready()
  assert.equal((await lines())[1].t,'Bạn đã thử món kia chưa')
  await text(0).fill('Ẩn ý của những chiều mưa ướt đẫm phố');await text(0).blur();await ready()
  assert.equal((await lines())[0].times,undefined,'word times are dropped when the number of words changes')
  await text(1).evaluate(node=>{node.focus();node.setSelectionRange(10,10)})
  await page.keyboard.press(process.platform==='darwin'?'Meta+Enter':'Control+Enter');await ready()
  let now=await lines()
  assert.deepEqual(now.map(x=>x.t).slice(1),['Bạn đã thử','món kia chưa'])
  assert.ok(now[1].s===2.5&&now[1].e===now[2].s&&now[2].e===5)
  assert.equal(await page.evaluate(()=>document.activeElement.value),'món kia chưa','focus moves to the new line')
  await page.locator('#lines .cap-line').nth(1).locator('button[data-key=merge]').click();await ready()
  assert.deepEqual((await lines()).map(x=>x.t).slice(1),['Bạn đã thử món kia chưa'])
  await set('#lines .cap-line:nth-child(2) input[data-key=end]','4.5');await ready()
  assert.equal((await lines())[1].e,4.5)
  await set('#lines .cap-line:nth-child(2) input[data-key=end]','1');assert.match(await status(),/kết thúc sau khi bắt đầu/)
  await page.fill('#capFind','món KIA');await page.fill('#capReplace','quán đó');await click('#capReplaceAll');await ready()
  assert.equal((await lines())[1].t,'Bạn đã thử quán đó chưa')
  assert.match(await status(),/Đã thay 1 chỗ/)
  await page.locator('#lines .cap-line').nth(1).locator('button[data-key=del]').click();await ready()
  assert.equal((await lines()).length,1)
  await click('#undo');await ready()
  assert.equal((await lines()).length,2)

  // Subtitle files out of and into a sped-up clip with a removed silence.
  await page.evaluate(()=>{Object.assign(cur(),{speed:2,auto:{silence:true,pauseSec:.5},quiet:[[3,4]],lines:[{s:4.2,e:5,t:'sau khoảng lặng'}]});save();draw()});await ready()
  const read=async id=>{
   const download=page.waitForEvent('download')
   await click(id)
   const file=await download
   return {name:file.suggestedFilename(),text:fs.readFileSync(await file.path(),'utf8')}
  }
  const srt=await read('#srt'),vtt=await read('#vtt'),txt=await read('#txt')
  assert.ok(srt.name.endsWith('.srt')&&vtt.name.endsWith('.vtt')&&txt.name.endsWith('.txt'))
  const [,from,to]=srt.text.match(/00:00:(\d\d,\d{3}) --> 00:00:(\d\d,\d{3})/)
  // Source 4.2 s is 1.6 s of output: (4.2 - the 0.78 s gap) / 2.
  assert.ok(Math.abs(parseFloat(from.replace(',','.'))-1.7)<.15,from+' '+to)
  assert.ok(vtt.text.startsWith('WEBVTT')&&txt.text.includes('sau khoảng lặng'))
  const file=path.join(home,'nhap.vtt')
  fs.writeFileSync(file,'WEBVTT\n\n00:00.200 --> 00:01.000\nXin <b>chào</b>\n\n00:01.200 --> 00:02.000\nTạm biệt nhé\n\n00:09.000 --> 00:10.000\nquá dài\n\nxx\n00:0z --> 00:01\nhỏng\n')
  await page.setInputFiles('#capFile',file)
  await page.locator('#capImport').waitFor()
  assert.match(await page.textContent('#capImportInfo'),/Đọc được 3 câu, bỏ qua 1/)
  await shot('import.png')
  await click('#capUseReplace');await ready()
  assert.match(await status(),/Đã nhập 2 câu, bỏ qua 2\./)
  now=await lines()
  assert.deepEqual(now.map(x=>x.t),['Xin chào','Tạm biệt nhé'])
  assert.ok(Math.abs(now[0].s-.4)<.05&&Math.abs(now[0].e-2)<.05,JSON.stringify(now))
  await page.setInputFiles('#capFile',file);await click('#capUseLayers');await ready()
  let layers=(await state()).layers
  assert.deepEqual(layers.map(l=>[l.kind,l.text,l.at]),[['subtitle','Xin chào',.2],['subtitle','Tạm biệt nhé',1.2]])
  await click('#undo');await ready()
  assert.equal((await state()).layers?.length||0,0)
  const big=path.join(home,'to.srt')
  fs.writeFileSync(big,Buffer.alloc(5*1024*1024+1,32))
  await page.setInputFiles('#capFile',big)
  assert.match(await status(),/lớn hơn 5 MB/)

  // The layer window shows the same style.
  await click('#multi')
  await page.evaluate(()=>{$('mlSeek').value=.5;$('mlSeek').dispatchEvent(new Event('input'))})
  assert.equal(await page.locator('#mlCaption svg').count(),1)
  assert.equal(await page.locator('#mlTitle svg').count(),1)
  await click('#mlClose')
  await click('#capPresets button >> text=Gốc');await ready()
  assert.equal((await state()).opt.captions,undefined)
  assert.equal(await page.locator('#subtitle svg').count(),0)

  // AI Clips: choose a style, see it, and hand it over with the clips.
  const project=await state()
  project.clips=[];delete project.opt.captions;delete project.opt.titles
  const id=project.assets[0].id
  project.studio={opt:{ratio:'9:16',fill:'1',subs:true,headline:true,karaoke:'gold'},items:[{id,start:0,end:5,score:80,title:'Cảnh một',why:['Mở đầu rõ'],points:{},selected:true,lines:[{s:.2,e:2.4,t:'Ẩn ý của những chiều mưa',times:[.2,.4,.6,.9,1.3,1.5]}]}]}
  assert.ok((await fetch(url+'save?pid=default',{method:'POST',headers:{origin:new URL(url).origin},body:JSON.stringify(project)})).ok)
  await page.goto(url+'?pid=default')
  await page.waitForFunction(()=>!document.querySelector('#work').inert&&preview.readyState>=2&&!document.querySelector('#review').hidden)
  assert.equal(await page.locator('#captionStyle option').count(),9)
  await page.evaluate(()=>new Promise(ok=>{preview.addEventListener('seeked',ok,{once:true});preview.currentTime=1}))
  assert.equal(await page.locator('#subtitle svg').count(),0)
  await page.selectOption('#captionStyle','news')
  assert.ok(await page.locator('#karaoke').isDisabled())
  await page.locator('#subtitle svg').waitFor({state:'attached'})
  assert.match(await page.textContent('#subtitle'),/NHỮNG CHIỀU/)
  await page.waitForFunction(()=>document.querySelector('#projectSaved').textContent==='Đã lưu')
  assert.equal((await state()).studio.opt.captionStyle,'news')
  await page.locator('#screen').scrollIntoViewIfNeeded()
  await shot('ai-clips.png')
  await click('#send')
  await page.waitForURL(/editor/);await ready()
  const sent=await state()
  assert.equal(sent.opt.captions.preset,'news')
  assert.equal(sent.clips.length,1)
  assert.equal(await page.locator('#subtitle').count(),1)

  // Clips sent later do not change the captions the user has styled in the editor.
  const mine={...sent,opt:{...sent.opt,captions:{...sent.opt.captions,preset:'',font:'georgia'}}}
  assert.ok((await fetch(url+'save?pid=default',{method:'POST',headers:{origin:new URL(url).origin},body:JSON.stringify(mine)})).ok)
  await page.goto(url+'?pid=default')
  await page.waitForFunction(()=>!document.querySelector('#work').inert&&!document.querySelector('#review').hidden)
  assert.equal(await page.inputValue('#captionStyle'),'news')
  await click('#send')
  await page.waitForURL(/editor/);await ready()
  const again=await state()
  assert.deepEqual([again.clips.length,again.opt.captions.font],[2,'georgia'])
  assert.deepEqual(errors,[])
  console.log('captions-ui: OK')
 }finally{
  await browser?.close()
  child.kill()
  fs.rmSync(home,{recursive:true,force:true,maxRetries:3})
 }
}
test().catch(e=>{console.error(e);process.exit(1)})

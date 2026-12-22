'use strict'
// Layer groups and adjustment layers in a real browser against the real service, with presses of human length.
// LUMA_TEST_SHOTS=<folder> also writes screenshots there.
const {tool}=require('../src/server/platform.cjs')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'luma-groups-'))
const shots=process.env.LUMA_TEST_SHOTS
const mod=process.platform==='darwin'?'Meta':'Control'
const near=(a,b,tolerance=.02,message='')=>assert.ok(Math.abs(a-b)<=tolerance,message+' expected '+b+', got '+a)

async function test(){
 const child=spawn(process.execPath,['src/server/server.cjs','--test'],{cwd:root,env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
 let browser
 try{
  const url=await new Promise((ok,no)=>{child.stdout.once('data',d=>ok(String(d).trim()));child.once('exit',()=>no(Error('Server stopped')))})
  const origin=new URL(url).origin
  const ffmpeg=args=>execFileSync(tool('ffmpeg'),['-v','error','-y',...args],{windowsHide:true})
  const file=name=>path.join(home,name)
  // Muted colours: the browser and FFmpeg read the colour of an untagged video slightly differently, which strong
  // colours would turn into a large difference that has nothing to do with the layer.
  ffmpeg(['-f','lavfi','-i','color=c=0x506080:size=640x360:rate=30,drawbox=x=60:y=40:w=160:h=280:color=0x906050:t=fill,drawbox=x=300:y=40:w=120:h=160:color=0x60a070:t=fill,drawbox=x=480:y=120:w=130:h=200:color=0xd0d0c0:t=fill,drawbox=x=300:y=240:w=120:h=80:color=0x202020:t=fill','-f','lavfi','-i','sine=frequency=500','-t','8','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',file('video.mp4')])
  ffmpeg(['-f','lavfi','-i','color=c=0x803050:size=200x200','-frames:v','1',file('badge.png')])
  const post=(route,body)=>fetch(url+route,{method:'POST',headers:{origin},body})
  const imported={}
  for(const name of ['video.mp4','badge.png']){
   const reply=await post('import/'+name.split('.')[1],fs.readFileSync(file(name)))
   assert.ok(reply.ok,'import '+name)
   imported[name]={...await reply.json(),name,enabled:false}
  }
  const video=imported['video.mp4'],badge=imported['badge.png']
  const base={offset:0,speed:1,reverse:false,volume:1,muted:false,locked:false,hidden:false,x:.5,y:.5,scale:.4,rotation:0,opacity:1,keys:[],fx:'',transition:'',brightness:0,contrast:1,saturation:1}
  const layers=[
   {...base,uid:'img',kind:'image',id:badge.id,at:0,duration:6,x:.25,y:.4,scale:.2},
   {...base,uid:'txt',kind:'text',text:'Chữ nhóm',at:0,duration:6,scale:.1,x:.6,y:.7},
   {...base,uid:'late',kind:'image',id:badge.id,at:4,duration:2,x:.7,y:.3,scale:.1},
   {...base,uid:'free',kind:'text',text:'Riêng',at:6,duration:2,scale:.1,y:.2}
  ]
  const data=await (await fetch(url+'state')).json()
  data.assets=[video,badge]
  data.clips=[{id:video.id,start:0,end:8,title:'Tiêu đề gốc',volume:1,fx:'',lines:[]}]
  data.layers=layers
  const saved=await post('save',JSON.stringify(data))
  assert.ok(saved.ok,await saved.text())

  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true})
  const page=await browser.newPage({viewport:{width:1366,height:768}})
  page.setDefaultTimeout(7000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  // An adjustment layer has no media, so nothing may ever ask for one.
  page.on('request',r=>{if(/\/(file|thumb|peaks|cover)\/(undefined|null)?(\?|$)/.test(r.url()))errors.push('asked for '+r.url())})
  const ready=()=>page.waitForFunction(()=>document.querySelector('#projectSaved').textContent==='Đã lưu')
  const state=async()=>{await ready();return (await fetch(url+'state')).json()}
  const rows=async()=>(await state()).layers
  const layer=async uid=>(await rows()).find(l=>l.uid===uid)
  const press=key=>page.keyboard.press(key)
  const click=selector=>page.locator(selector).click({delay:120})
  const shot=async name=>{if(shots)await page.screenshot({path:path.join(shots,name+'.png')})}
  const frames=()=>page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))))
  await page.goto(url+'editor');await ready()
  // A project that never had a layer offers neither command.
  await click('#multi');await page.waitForSelector('.lt-block[data-uid="free"]')
  await page.evaluate(()=>{window.kept=d.layers;delete d.layers})
  await page.locator('#mlView').focus();await press('Escape');await click('#mlClose');await click('#multi')
  assert.ok(await page.locator('#mlGroup').isDisabled()&&await page.locator('#mlUngroup').isDisabled())
  await click('#mlClose')
  await page.evaluate(()=>{d.layers=window.kept})
  await click('#multi');await page.waitForSelector('.lt-block[data-uid="free"]')
  await page.evaluate(()=>{document.querySelector('#layersWindow').style.gridTemplateRows='56px minmax(240px,1fr) 320px';document.querySelector('.lt-host').style.height='320px'})
  await frames()
  const bar=uid=>page.locator('.lt-block[data-uid="'+uid+'"]')
  const chosen=()=>page.locator('.lt-block.lt-active').evaluateAll(all=>all.map(x=>x.dataset.uid).sort())
  const seek=t=>page.locator('#mlSeek').evaluate((el,t)=>{el.value=t;el.dispatchEvent(new Event('input'))},t)
  const clickBar=async(uid,modifiers=[],count=1)=>{
   await bar(uid).click({delay:120,modifiers,clickCount:count,position:{x:30,y:20}})
   await frames()
  }
  const drag=async(from,dx,dy=0,key)=>{
   if(key)await page.keyboard.down(key)
   await page.mouse.move(from[0],from[1]);await page.mouse.down()
   await page.mouse.move(from[0]+dx,from[1]+dy,{steps:5});await page.mouse.up()
   if(key)await page.keyboard.up(key)
   await frames()
  }
  const centre=async locator=>{const r=await locator.boundingBox();return [r.x+r.width/2,r.y+r.height/2]}

  // Making a group: the button needs two layers, the key does the same and a member selects all.
  await clickBar('img')
  assert.ok(await page.locator('#mlGroup').isDisabled()&&await page.locator('#mlUngroup').isDisabled())
  await clickBar('txt',['Shift']);await clickBar('late',['Shift'])
  await click('#mlGroup')
  let all=await rows()
  const id=all[0].group
  assert.match(id,/^[\w-]{1,40}$/)
  assert.deepEqual(all.map(l=>l.group),[id,id,id,undefined])
  assert.equal(await page.evaluate(()=>document.activeElement.id),'mlUngroup','focus is not lost')
  await press(mod+'+Shift+g')
  assert.deepEqual((await rows()).map(l=>l.group),[undefined,undefined,undefined,undefined])
  await press(mod+'+z')
  assert.deepEqual((await rows()).map(l=>l.group),[id,id,id,undefined])
  assert.match(await bar('txt').getAttribute('aria-label'),/thuộc nhóm 1/)
  assert.equal(await page.locator('.lt-row[data-uid="txt"] .lt-group').textContent(),'N1')
  await press('Escape')
  await clickBar('late');assert.deepEqual(await chosen(),['img','late','txt'])
  await clickBar('txt',['Alt']);assert.deepEqual(await chosen(),['txt'],'Alt picks one member')
  await clickBar('img');assert.deepEqual(await chosen(),['img','late','txt'])
  await clickBar('img',[],2);assert.deepEqual(await chosen(),['img'],'a double click picks one member')
  await press(mod+'+a');await press('Escape')
  await bar('txt').focus();await press('Alt+Enter');assert.deepEqual(await chosen(),['txt'])
  await press('Escape')
  await bar('txt').focus();await press('Enter');assert.deepEqual(await chosen(),['img','late','txt'])
  await shot('group-timeline')

  // Dragging a member that was not selected moves the whole group, as one undo step.
  await press('Escape')
  let before=await rows()
  await drag(await centre(bar('late')),40,0,'Alt')
  let after=await rows()
  const by=after[2].at-before[2].at
  assert.ok(by>.05,'moved '+by)
  for(const i of [0,1])near(after[i].at-before[i].at,by)
  near(after[3].at,6)
  await press(mod+'+z')
  assert.deepEqual((await rows()).map(l=>l.at),before.map(l=>l.at))
  // A single member moves alone and stays the only selected layer.
  await clickBar('late',['Alt'])
  await drag(await centre(bar('late')),-40,0,'Alt')
  after=await rows()
  assert.ok(after[2].at<before[2].at&&after[0].at===0,'only the member moved')
  assert.deepEqual(await chosen(),['late'])
  await press(mod+'+z')

  // On the picture: the group moves together, also the member that is not on screen.
  await seek(1);await press('Escape');await frames()
  const picture=()=>page.locator('#mlFrame').boundingBox()
  let f=await picture()
  before=await rows()
  await drag([f.x+f.width*.25,f.y+f.height*.4],f.width*.1,f.height*.1,'Alt')
  after=await rows()
  for(const i of [0,1,2]){near(after[i].x-before[i].x,.1,.01,after[i].uid);near(after[i].y-before[i].y,.1,.01)}
  assert.deepEqual([after[3].x,after[3].y],[before[3].x,before[3].y])
  assert.equal(await page.locator('.st-box').count(),2,'both visible members have a box')
  await press(mod+'+z')
  assert.deepEqual((await rows()).map(l=>[l.x,l.y]),before.map(l=>[l.x,l.y]))
  // The group keeps its shape at the edge of the picture.
  await drag([f.x+f.width*.25,f.y+f.height*.4],f.width*.7,0,'Alt')
  after=await rows()
  near(after[2].x,1,.001);near(after[2].x-after[0].x,before[2].x-before[0].x,.001)
  await press(mod+'+z')
  // Arrow keys on the picture move the group too.
  await page.locator('#mlView').focus();await press('Shift+ArrowRight')
  after=await rows()
  for(const i of [0,1,2])near(after[i].x-before[i].x,.02,.001)
  await press(mod+'+z')
  // A click picks the group, Alt and a double click one member, and then only that one moves.
  await press('Escape')
  await page.mouse.click(f.x+f.width*.25,f.y+f.height*.4,{delay:120});await frames()
  assert.deepEqual(await chosen(),['img','late','txt'])
  await page.keyboard.down('Alt');await page.mouse.click(f.x+f.width*.25,f.y+f.height*.4,{delay:120});await page.keyboard.up('Alt');await frames()
  assert.deepEqual(await chosen(),['img'])
  await drag([f.x+f.width*.25,f.y+f.height*.4],0,f.height*.1,'Alt')
  after=await rows()
  near(after[0].y-before[0].y,.1,.01);assert.equal(after[1].y,before[1].y)
  await press(mod+'+z')
  await press('Escape')
  await page.mouse.dblclick(f.x+f.width*.25,f.y+f.height*.4,{delay:120});await frames()
  assert.deepEqual(await chosen(),['img'])

  // Duplicate, paste, delete and split treat the group as one and give copies their own id.
  await clickBar('img');await press(mod+'+d')
  all=await rows()
  assert.equal(all.length,7)
  const copies=all.slice(4).map(l=>l.group)
  assert.ok(new Set(copies).size===1&&copies[0]&&copies[0]!==id,'copies '+copies)
  assert.equal((await chosen()).length,3)
  await press('Delete');assert.equal((await rows()).length,4)
  await clickBar('txt');await press(mod+'+c');await seek(2);await press(mod+'+v')
  all=await rows()
  assert.equal(all.length,7)
  assert.ok(new Set(all.slice(4).map(l=>l.group)).size===1&&all[4].group!==id)
  await press(mod+'+z')
  await clickBar('txt');await seek(5);await press(mod+'+b')
  all=await rows()
  const right=all.filter(l=>l.at>=4.999&&l.uid!=='free')
  assert.equal(right.length,3,'two right pieces; late ends where it was cut too')
  assert.ok(new Set(right.map(l=>l.group)).size===1&&right[0].group!==id,'right '+right.map(l=>l.group))
  assert.equal((await chosen()).length,3)
  await press(mod+'+z')
  // A locked member stays, and the message says so.
  await clickBar('late',['Alt'])
  await page.locator('.lt-row[data-uid="late"] [aria-label="Khóa"]').click({delay:120})
  await ready()
  await clickBar('txt')
  assert.deepEqual(await chosen(),['img','late','txt'])
  before=await rows()
  await page.locator('#mlView').focus();await press('Shift+ArrowRight')
  after=await rows()
  assert.equal(after[2].x,before[2].x);near(after[0].x-before[0].x,.02,.001)
  await press('Delete')
  all=await rows()
  assert.deepEqual(all.map(l=>[l.uid,l.group]),[['late',undefined],['free',undefined]])
  assert.match(await page.textContent('#mlStatus'),/đang khóa/)
  await press(mod+'+z');await press(mod+'+z');await press(mod+'+z')
  assert.deepEqual((await rows()).map(l=>[l.uid,l.group,l.locked]),[['img',id,false],['txt',id,false],['late',id,false],['free',undefined,false]])

  // The help list names the two commands.
  await press('Shift+Slash')
  assert.match(await page.locator('.ml-help').textContent(),/Nhóm các lớp đã chọn[\s\S]*Bỏ nhóm/)
  await press('Escape')

  // ---- Adjustment layer ----
  await press('Escape');await seek(1)
  const pixels=async name=>{
   const png=file(name+'.png')
   fs.writeFileSync(png,await page.locator('#mlFrame').screenshot({style:'.st-layer{visibility:hidden}'}))
   return read(png)
  }
  const read=(input,extra=[])=>{
   ffmpeg([...extra,'-i',input,'-vf','scale=320:180:flags=area','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo',file('x.raw')])
   return fs.readFileSync(file('x.raw'))
  }
  const mean=(a,b,keep=()=>true)=>{
   let sum=0,n=0
   for(let i=0;i<a.length;i+=3)if(keep((i/3)%320,Math.floor(i/3/320))){for(let c=0;c<3;c++)sum+=Math.abs(a[i+c]-b[i+c]);n+=3}
   return sum/n
  }
  await page.waitForTimeout(400)
  const plain=await pixels('plain')
  const movie=path.join(home,'Projects','default.mp4')
  const draft=async()=>{
   await click('#mlPreview')
   await page.waitForFunction(()=>document.querySelector('#mlResult').open||!document.querySelector('.ml-main').inert,null,{timeout:60000})
   assert.ok(await page.locator('#mlResult').isVisible(),await page.textContent('#mlStatus'))
   await page.locator('#mlResult button').click()
   return read(movie,['-ss','1'])
  }
  // How far the two engines are apart before there is any adjustment layer.
  const control=mean(plain,await draft())
  if(shots){fs.copyFileSync(file('plain.png'),path.join(shots,'plain.png'));ffmpeg(['-ss','1','-i',movie,'-frames:v','1',path.join(shots,'plain-export.png')])}
  await click('#mlAdjust')
  all=await rows()
  const adjust=all.at(-1)
  assert.deepEqual([adjust.kind,adjust.at,adjust.duration,adjust.id,adjust.opacity],['adjust',1,4,undefined,1])
  const panel=page.locator('#mlInspector'),block=bar(adjust.uid)
  assert.equal(await block.getAttribute('data-kind'),'adjust')
  assert.match(await block.getAttribute('aria-label'),/Điều chỉnh/)
  const labels=await panel.locator('label').allTextContents()
  assert.ok(labels.some(x=>x.startsWith('Cường độ')),labels.join())
  assert.ok(!labels.some(x=>/^(X |Y |Chiều rộng|Xoay|Tốc độ|Âm)/.test(x)),'only controls that work: '+labels)
  assert.equal(await panel.locator('summary',{hasText:/Cắt|Viền|Mặt nạ|Phông|Hòa/}).count(),0)
  assert.equal(await page.locator('.st-box').count(),0,'no handles on the picture')
  assert.ok(await page.locator('#mlReplace').isDisabled()&&await page.locator('#mlCut').isDisabled()&&await page.locator('#mlFreeze').isDisabled())
  // Neutral: nothing changes.
  assert.ok(mean(plain,await pixels('neutral'))<1)
  const set=async(key,value)=>{
   await panel.locator('[data-key="'+key+'"]').evaluate((input,v)=>{
    input.focus();input.value=v
    input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}))
   },value)
   await frames()
   assert.equal(await page.evaluate(()=>document.activeElement.dataset.key),key,'focus stays on '+key)
   await ready()
  }
  await set('brightness',10);await set('saturation',30);await set('temperature',60);await set('contrast',120);await set('vignette',80);await set('blur',10)
  assert.deepEqual(await layer(adjust.uid).then(l=>[l.brightness,l.saturation,l.temperature,l.contrast,l.vignette,l.blur]),[.1,.3,.6,1.2,.8,.1])
  await page.waitForTimeout(400)
  const shown=await pixels('adjusted')
  assert.ok(mean(plain,shown)>15,'the preview changes '+mean(plain,shown))
  await shot('adjust-panel')
  const made=await draft()
  if(shots){fs.copyFileSync(file('adjusted.png'),path.join(shots,'preview.png'));ffmpeg(['-ss','1','-i',movie,'-frames:v','1',path.join(shots,'export.png')])}
  console.log('adjust preview against export: mean difference',mean(shown,made).toFixed(2),'(same without the layer',control.toFixed(2)+', unadjusted preview against it',mean(plain,made).toFixed(2)+')')
  assert.ok(mean(shown,made)<control+6&&mean(shown,made)*3<mean(plain,made))
  // Outside its time the preview is the untouched picture.
  await seek(5.5);await page.waitForTimeout(400)
  const outside=await pixels('outside')
  await page.locator('.lt-row[data-uid="'+adjust.uid+'"] [aria-label="Ẩn lớp"]').click({delay:120});await ready();await page.waitForTimeout(300)
  assert.ok(mean(outside,await pixels('hidden'))<1)
  await press(mod+'+z');await seek(1);await page.waitForTimeout(300)

  // Strength over time and fades, in the preview.
  await set('anim-0','fade')
  await set('anim-time-0',1)
  assert.deepEqual((await layer(adjust.uid)).animIn,{type:'fade',duration:1})
  assert.deepEqual(await panel.locator('[data-key="anim-0"] option').allTextContents(),['Không','Mờ dần'])
  const strength=()=>page.locator('#mlOverlay .li-adjust').evaluate(x=>+x.style.opacity)
  await seek(1.5);await frames();near(await strength(),.5,.01)
  await set('anim-0','')
  await panel.getByRole('button',{name:'◇ Thêm keyframe'}).click({delay:120});await ready()
  await seek(3);await frames()
  await panel.locator('label',{hasText:'Cường độ'}).locator('input').fill('20');await press('Tab')
  await ready()
  await seek(2.25);await frames();near(await strength(),.6,.01)

  // Adjustment layers take part in the normal commands.
  await clickBar(adjust.uid);await seek(3);await press(mod+'+b')
  all=await rows()
  assert.equal(all.filter(l=>l.kind==='adjust').length,2)
  await click('.lt-toolbar [aria-label^="Nối"]')
  assert.equal((await rows()).filter(l=>l.kind==='adjust').length,1,'joined again')
  await clickBar(adjust.uid);await press(mod+'+c');await press(mod+'+d')
  assert.equal((await rows()).filter(l=>l.kind==='adjust').length,2)
  await press(mod+'+z')
  await click('#mlLower');assert.equal((await rows()).findIndex(l=>l.kind==='adjust'),3)
  await click('#mlRaise');assert.equal((await rows()).findIndex(l=>l.kind==='adjust'),4)
  await seek(5);await press(mod+'+v')
  const pasted=(await rows()).at(-1)
  assert.deepEqual([pasted.kind,pasted.brightness,pasted.at],['adjust',.1,5])
  await clickBar(pasted.uid);await set('brightness',-20)
  await press(mod+'+Alt+v');await ready()
  assert.equal((await layer(pasted.uid)).brightness,.1,'the look is pasted')
  await press('q');await press('w')
  await press('Delete');assert.equal((await rows()).filter(l=>l.kind==='adjust').length,1)

  // It changes only what is below: a layer above keeps its colour, in the preview as well.
  await clickBar('img',['Alt']);await seek(1)
  for(let i=0;i<4;i++)if(await page.locator('#mlRaise').isEnabled())await click('#mlRaise')
  await ready()
  assert.equal((await rows()).at(-1).uid,'img')
  await clickBar(adjust.uid)
  await set('brightness',-60);await set('vignette',0);await set('blur',0)
  await page.waitForTimeout(400)
  const layered=await pixels('layered')
  const at=(data,x,y)=>[...data.subarray((y*320+x)*3,(y*320+x)*3+3)]
  const badgeNow=at(layered,80,72),badgeWas=at(plain,80,72)
  assert.ok(badgeNow.every((v,i)=>Math.abs(v-badgeWas[i])<8),'the layer above is untouched '+badgeNow+' / '+badgeWas)

  await page.locator('#mlInspector').evaluate(x=>x.scrollTop=0)
  await page.evaluate(()=>{const s=document.querySelector('#layersWindow').style;s.gridTemplateRows='';document.querySelector('.lt-host').style.height=''})
  await frames();await shot('final')
  assert.deepEqual(errors,[])
  console.log('OK: groups by buttons, keys, timeline and picture; copies, split, locks; adjustment layer panel, preview, export and edits')
 }finally{
  await browser?.close()
  if(child.exitCode===null){child.kill();await require('node:events').once(child,'exit')}
 }
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))

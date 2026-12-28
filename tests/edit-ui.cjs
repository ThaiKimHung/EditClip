'use strict'
// Editing in both editors, driven in a real browser against the real service.
// LUMA_TEST_SHOT=<folder> also writes screenshots there.
const {tool}=require('../src/server/platform.cjs')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'luma-edit-'))
const shots=process.env.LUMA_TEST_SHOT
const mod=process.platform==='darwin'?'Meta':'Control'
const near=(a,b,tolerance=.02,message='')=>assert.ok(Math.abs(a-b)<=tolerance,message+' expected '+b+', got '+a)

async function test(){
 const child=spawn(process.execPath,['src/server/server.cjs','--test'],{cwd:root,env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
 let browser
 try{
  const url=await new Promise((ok,no)=>{child.stdout.once('data',d=>ok(String(d).trim()));child.once('exit',()=>no(Error('Server stopped')))})
  const origin=new URL(url).origin
  const ffmpeg=args=>execFileSync(tool('ffmpeg'),['-v','error',...args],{windowsHide:true})
  const file=name=>path.join(home,name)
  ffmpeg(['-f','lavfi','-i','testsrc2=size=320x180:rate=25','-f','lavfi','-i','sine=frequency=500','-t','8','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',file('video.mp4')])
  ffmpeg(['-f','lavfi','-i','color=c=blue:size=320x180:rate=25','-t','3','-c:v','libx264','-pix_fmt','yuv420p',file('short.mp4')])
  ffmpeg(['-f','lavfi','-i','sine=frequency=800:duration=8',file('music.wav')])
  ffmpeg(['-f','lavfi','-i','color=c=0x803050:size=100x100','-frames:v','1',file('badge.png')])
  const post=(route,body)=>fetch(url+route,{method:'POST',headers:{origin},body})
  const imported={}
  for(const name of ['video.mp4','short.mp4','music.wav','badge.png']){
   const reply=await post('import/'+name.split('.')[1],fs.readFileSync(file(name)))
   assert.ok(reply.ok,'import '+name)
   imported[name]={...await reply.json(),name,enabled:false}
  }
  const video=imported['video.mp4'],music=imported['music.wav'],badge=imported['badge.png'],short=imported['short.mp4']
  const base={offset:0,speed:1,reverse:false,volume:1,muted:false,locked:false,hidden:false,x:.5,y:.5,scale:.4,rotation:0,opacity:1,keys:[],fx:'',transition:'',brightness:0,contrast:1,saturation:1}
  const text=(uid,label,at,y)=>({...base,uid,kind:'text',text:label,at,duration:2,scale:.1,y})
  const layers=[
   {...base,uid:'vid',kind:'video',id:video.id,at:0,duration:4,x:.72,y:.7,scale:.4},
   {...base,uid:'img',kind:'image',id:badge.id,at:0,duration:6,x:.2,y:.25,scale:.2},
   {...base,uid:'aud',kind:'audio',id:music.id,at:0,duration:8,beats:[.5,1.5,2.5,3.5,4.5,5.5]},
   text('t1','Một',0,.15),text('t2','Hai',2,.5),text('t3','Ba',4,.85)
  ]
  const data=await (await fetch(url+'state')).json()
  data.assets=[video,short,music,badge]
  data.clips=[{id:video.id,start:0,end:8,title:'',volume:1,fx:'',lines:[]}]
  data.layers=layers
  const saved=await post('save',JSON.stringify(data))
  assert.ok(saved.ok,await saved.text())

  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})
  const page=await browser.newPage({viewport:{width:1366,height:768}})
  page.setDefaultTimeout(7000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const ready=()=>page.waitForFunction(()=>document.querySelector('#projectSaved').textContent==='Đã lưu')
  const state=async()=>{await ready();return (await fetch(url+'state')).json()}
  const rows=async()=>(await state()).layers
  const layer=async uid=>(await rows()).find(l=>l.uid===uid)
  const press=key=>page.keyboard.press(key)
  const click=selector=>page.locator(selector).click()
  const shot=async name=>{if(shots)await page.screenshot({path:path.join(shots,name+'.png')})}
  const frames=()=>page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))))
  await page.goto(url+'editor');await ready()

  // Simple editor: undo, redo, keys, and the saved revision keeps moving forward.
  const clips=async()=>(await state()).clips.length
  const revision=(await state())._revision
  assert.ok(await page.locator('#undo').isDisabled()&&await page.locator('#redo').isDisabled())
  await click('#copy');await click('#copy')
  assert.equal(await clips(),3)
  await click('#undo');assert.equal(await clips(),2)
  assert.ok(await page.locator('#redo').isEnabled())
  await press(mod+'+z');assert.equal(await clips(),1)
  await press(mod+'+Shift+z');assert.equal(await clips(),2)
  await press(mod+'+y');assert.equal(await clips(),3)
  await press(mod+'+z');await click('#del')
  assert.ok(await page.locator('#redo').isDisabled(),'a new change clears redo')
  await press(mod+'+z');await press(mod+'+z')
  assert.equal(await clips(),1)
  assert.ok((await state())._revision>revision)
  assert.equal(await page.locator('#saved').textContent(),'Đã lưu','undo causes no version conflict')

  await click('#multi');await page.waitForSelector('.lt-block[data-uid="t3"]')
  const bar=uid=>page.locator('.lt-block[data-uid="'+uid+'"]')
  const chosen=()=>page.locator('.lt-block.lt-active').evaluateAll(all=>all.map(x=>x.dataset.uid).sort())
  const tall=async()=>{await page.evaluate(()=>{document.querySelector('#layersWindow').style.gridTemplateRows='56px minmax(100px,1fr) 390px';document.querySelector('.lt-host').style.height='390px'});await frames()}
  // All seven rows in view for the pointer checks.
  await tall()
  const clickBar=async(uid,modifiers)=>{
   const r=await bar(uid).boundingBox()
   await page.mouse.move(r.x+r.width/2,r.y+8)
   for(const key of modifiers||[])await page.keyboard.down(key)
   await page.mouse.down();await page.mouse.up()
   for(const key of modifiers||[])await page.keyboard.up(key)
  }
  await press('Home')
  await frames();await shot('layers')

  // Selection.
  await clickBar('t1');assert.deepEqual(await chosen(),['t1'])
  await clickBar('t2',[mod]);assert.deepEqual(await chosen(),['t1','t2'])
  assert.match(await page.locator('#mlInspector textarea').inputValue(),/Hai/,'inspector shows the last clicked layer')
  await clickBar('t3',['Shift']);assert.deepEqual(await chosen(),['t1','t2','t3'])
  await clickBar('t2',['Shift']);assert.deepEqual(await chosen(),['t1','t3'])
  await press('Escape');assert.deepEqual(await chosen(),[])
  assert.ok(await page.locator('#layersWindow').isVisible(),'the first Escape only clears the selection')
  await press(mod+'+a');assert.equal((await chosen()).length,6)
  await press('Escape')
  // Marquee from empty space left of nothing: from the ruler area below the last text rows.
  const t3=await bar('t3').boundingBox(),t1=await bar('t1').boundingBox()
  await page.keyboard.down('Shift')
  await page.mouse.move(t3.x+t3.width+40,t3.y+10);await page.mouse.down()
  await page.mouse.move(t1.x+5,t1.y+10,{steps:6});await page.mouse.up()
  await page.keyboard.up('Shift')
  assert.deepEqual(await chosen(),['t1','t2','t3'])

  // Moving several layers is one step; locked layers never change.
  const before=await rows()
  const second=await bar('t2').boundingBox()
  await page.keyboard.down('Alt')
  await page.mouse.move(second.x+second.width/2,second.y+10);await page.mouse.down()
  await page.mouse.move(second.x+second.width/2+60,second.y+10,{steps:5});await page.mouse.up()
  await page.keyboard.up('Alt')
  let after=await rows()
  const moved=after.find(l=>l.uid==='t1').at
  assert.ok(moved>.1,'dragged '+moved)
  for(const uid of ['t2','t3'])near(after.find(l=>l.uid===uid).at-before.find(l=>l.uid===uid).at,moved)
  near(after.find(l=>l.uid==='vid').at,0)
  await press(mod+'+z')
  assert.deepEqual((await rows()).map(l=>l.at),before.map(l=>l.at))

  // Lock works on the selection, and locked layers stay through delete and move.
  await clickBar('t1');await clickBar('t2',[mod])
  await page.locator('.lt-row[data-uid="t2"] [aria-label="Khóa"]').click()
  assert.deepEqual((await rows()).filter(l=>l.locked).map(l=>l.uid),['t1','t2'])
  await press('Delete')
  assert.equal((await rows()).length,6,'locked layers are not deleted')
  await press(mod+'+z')
  assert.equal((await rows()).filter(l=>l.locked).length,0)

  // Keyboard reaches layers: focus, select, move by one frame, walk rows.
  await press('Escape')
  await bar('t2').focus();await press('Tab');await press('Shift+Tab')
  await bar('t2').focus();await press('Enter')
  assert.deepEqual(await chosen(),['t2'])
  await press('ArrowRight')
  near((await layer('t2')).at,2+1/30,.001)
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.uid),'t2','focus stays on the layer')
  await press('ArrowUp')
  assert.equal(await page.evaluate(()=>document.activeElement.dataset.uid),'t3')
  await press('Shift+Enter');assert.deepEqual(await chosen(),['t2','t3'])
  await press(mod+'+z')

  // Clipboard: relative times are kept at the playhead.
  const seek=t=>page.locator('#mlSeek').evaluate((el,t)=>{el.value=t;el.dispatchEvent(new Event('input'))},t)
  await clickBar('t1');await clickBar('t2',[mod]);await press(mod+'+c')
  await seek(3);await press(mod+'+v')
  after=await rows()
  assert.equal(after.length,8)
  assert.deepEqual(after.slice(-2).map(l=>[l.text,+l.at.toFixed(2)]),[['Một',3],['Hai',5]])
  assert.equal((await chosen()).length,2,'the pasted layers are selected')
  await press(mod+'+z');assert.equal((await rows()).length,6)
  // Past the end: the copy is cut off with the video.
  await seek(7);await press(mod+'+v')
  after=await rows();assert.equal(after.length,7);near(after.at(-1).at+after.at(-1).duration,8,.001)
  await press(mod+'+z')
  await clickBar('t3');await press(mod+'+d')
  assert.equal((await rows()).length,7)
  await press(mod+'+z')
  await clickBar('img');await press(mod+'+c');await clickBar('vid');await press(mod+'+Alt+v')
  let row=await layer('vid')
  assert.deepEqual([row.x,row.y,row.scale,row.id,row.at,row.duration],[.2,.25,.2,video.id,0,4])
  await press(mod+'+z')
  await clickBar('vid');await press(mod+'+x')
  assert.equal((await rows()).length,5)
  await press(mod+'+z')

  // Split, Q and W, with and without closing the gap.
  await press(mod+'+a');await press('Escape');await seek(1);await press(mod+'+b')
  assert.equal((await rows()).length,10,'every layer under the playhead is split')
  await press(mod+'+z')
  await clickBar('vid');await seek(1);await press('q')
  row=await layer('vid');assert.deepEqual([row.at,row.offset,row.duration],[1,1,3])
  await press(mod+'+z')
  await seek(1);await press('w')
  assert.equal((await layer('vid')).duration,1)
  await press(mod+'+z')
  await click('.lt-toolbar [aria-label^="Khép khoảng trống"]')
  await clickBar('t1');await press('Delete')
  after=await rows()
  assert.deepEqual(after.filter(l=>l.kind==='text').map(l=>l.at),[0,2])
  near(after.find(l=>l.uid==='img').at,0)
  await press(mod+'+z')
  // Trimming by dragging an edge closes the gap too.
  const one=await bar('t1').boundingBox()
  await page.keyboard.down('Alt')
  await page.mouse.move(one.x+one.width-3,one.y+20);await page.mouse.down()
  await page.mouse.move(one.x+one.width/2,one.y+20,{steps:5});await page.mouse.up()
  await page.keyboard.up('Alt')
  after=await rows()
  const length=after.find(l=>l.uid==='t1').duration
  assert.ok(length<1.5,'trimmed to '+length)
  near(after.find(l=>l.uid==='t2').at,length,.001,'the next text moves up')
  near(after.find(l=>l.uid==='t3').at,2+length,.001)
  await press(mod+'+z')
  assert.equal((await layer('t2')).at,2)
  await click('.lt-toolbar [aria-label^="Khép khoảng trống"]')

  // Keys stay quiet while typing and while a dialog is open.
  await clickBar('t3')
  await page.locator('#mlInspector textarea').click()
  await press('End');await page.keyboard.type(' qwm')
  await page.locator('#mlInspector textarea').blur()
  assert.equal((await layer('t3')).text,'Ba qwm')
  assert.equal(((await state()).markers||[]).length,0)
  await press(mod+'+z')
  await press('?')
  await page.waitForSelector('.ml-help[open]')
  await frames();await shot('help')
  const help=await page.locator('.ml-help').textContent()
  for(const wanted of ['Phím cách','Dán thuộc tính','Bỏ phần bên trái','Đến mốc tiếp theo','Dịch lớp sang trái'])assert.ok(help.includes(wanted),'help lists '+wanted)
  await press('Delete');await press('q')
  await press('Escape')
  assert.equal((await rows()).length,6)

  // Space presses a focused button only when the keyboard put focus there.
  await seek(0)
  await click('#mlGrid')
  await press('Space')
  await page.waitForFunction(()=>document.querySelector('#mlPlay').textContent==='Ⅱ')
  assert.equal(await page.getAttribute('#mlGrid','aria-pressed'),'true','the clicked button is not pressed again')
  await press('Space')
  assert.equal(await page.textContent('#mlPlay'),'▶')
  await page.locator('#mlGrid').focus();await press('Tab');await press('Shift+Tab');await press('Space')
  assert.equal(await page.getAttribute('#mlGrid','aria-pressed'),'false')
  assert.equal(await page.textContent('#mlPlay'),'▶','keyboard use of a button does not also play')

  // Playback and navigation keys.
  const now=()=>page.locator('#mlSeek').evaluate(el=>+el.value)
  await click('#mlTimeline .lt-hint')
  await press('End');near(await now(),8,.02)
  await press('Home');near(await now(),0)
  await press('ArrowRight');near(await now(),1/30,.006)
  await press('Shift+ArrowRight');near(await now(),1+1/30,.006)
  await press('l');await press('l')
  assert.equal(await page.textContent('#mlPlay'),'▶ 2×')
  await page.waitForFunction(()=>+document.querySelector('#mlSeek').value>1.6)
  await press('k');const stopped=await now();await frames();near(await now(),stopped)
  await press('j');await page.waitForFunction(t=>+document.querySelector('#mlSeek').value<t-.2,stopped)
  await press('k')
  const width=()=>page.locator('.lt-grid').evaluate(el=>el.offsetWidth)
  const wide=await width()
  await press('Equal');await press('Equal')
  assert.ok(await width()>wide*3)
  await press('Shift+Z');near(await width(),wide,2)
  const lane=await page.locator('.lt-scroll').boundingBox()
  await page.mouse.move(lane.x+600,lane.y+40)
  const under=()=>page.evaluate(x=>{const g=document.querySelector('.lt-grid');return (x-g.getBoundingClientRect().left-158)/(g.offsetWidth-158)},lane.x+600)
  const fraction=await under()
  await page.keyboard.down('Control');await page.mouse.wheel(0,-200);await page.keyboard.up('Control')
  await frames()
  assert.ok(await width()>wide*2,'Ctrl and wheel zooms')
  near(await under(),fraction,.01,'the time under the pointer stays')
  await press('Shift+Z')

  // Markers.
  await seek(3);await press('m')
  await seek(6);await press('m')
  assert.deepEqual((await state()).markers.map(m=>m.t),[3,6])
  await seek(0);await press('Shift+M');near(await now(),3)
  await press('Shift+M');near(await now(),6)
  const flag=page.locator('.lt-marker').first()
  await flag.dblclick()
  await page.fill('.lt-markerform input','Vào nhạc')
  await page.selectOption('.lt-markerform select','#ff6b6b')
  await click('.lt-markerform [aria-label="Lưu mốc"]')
  let marks=(await state()).markers
  assert.deepEqual([marks[0].label,marks[0].color],['Vào nhạc','#ff6b6b'])
  const at=await flag.boundingBox()
  await page.mouse.move(at.x+4,at.y+8);await page.mouse.down();await page.mouse.move(at.x-90,at.y+8,{steps:5});await page.mouse.up()
  marks=(await state()).markers
  assert.ok(marks[0].t<2.9,'dragged marker '+marks[0].t)
  await press(mod+'+z');near((await state()).markers[0].t,3)
  // Dragging a layer snaps to a marker.
  await seek(0)
  const hai=await bar('t2').boundingBox(),mark=await page.locator('.lt-marker').first().boundingBox()
  await page.mouse.move(hai.x+hai.width/2,hai.y+10);await page.mouse.down()
  await page.mouse.move(hai.x+hai.width/2+(mark.x+1-hai.x)+4,hai.y+10,{steps:6});await page.mouse.up()
  near((await layer('t2')).at,3,.0005,'snap to marker')
  await press(mod+'+z')
  await page.locator('.lt-marker').first().focus();await press('Delete')
  assert.equal((await state()).markers.length,1)
  assert.equal((await rows()).length,6,'Delete on a marker leaves layers alone')
  await press(mod+'+z')

  // Beats: ticks on the sound layer, and laying pictures out on beats.
  await frames()
  assert.equal(await bar('aud').locator('.lt-beats').getAttribute('data-count'),'6')
  await clickBar('vid');await clickBar('img',[mod])
  await page.evaluate(()=>document.querySelector('#mlMenu').showPopover())
  await shot('menu')
  await click('#mlMenu button:text("Cắt theo nhịp")')
  after=await rows()
  assert.deepEqual(['vid','img'].map(uid=>{const l=after.find(x=>x.uid===uid);return [l.at,+l.duration.toFixed(3)]}),[[.5,1],[1.5,1]])
  await press(mod+'+z')

  // Editing on the picture.
  await seek(1)
  const frame=await page.locator('#mlFrame').boundingBox()
  const point=(x,y)=>[frame.x+x*frame.width,frame.y+y*frame.height]
  const dragOn=async(from,to,modifier)=>{
   await page.mouse.move(...from);await page.mouse.down()
   if(modifier)await page.keyboard.down(modifier)
   await page.mouse.move(...to,{steps:6});await page.mouse.up()
   if(modifier)await page.keyboard.up(modifier)
  }
  await page.mouse.click(...point(.2,.25))
  assert.deepEqual(await chosen(),['img'])
  await page.mouse.move(...point(.2,.25));await page.mouse.down();await page.mouse.move(...point(.3,.35),{steps:4})
  const live=await page.locator('#mlOverlay img').evaluate(el=>parseFloat(el.style.left))
  near(live,30,1,'live picture during the drag')
  near((await layer('img')).x,.2,.001,'nothing is saved before release')
  await page.mouse.up()
  row=await layer('img');near(row.x,.3,.006);near(row.y,.35,.006)
  await press(mod+'+z');near((await layer('img')).x,.2,.001,'one drag is one step')

  // Escape takes a drag back: nothing is saved, and the same key does nothing else.
  const playhead=()=>page.locator('#mlSeek').evaluate(el=>+el.value)
  const escaped=async(what,from,to,modifier,during)=>{
   const seen=async()=>{const s=await state();return [s._revision,s.layers,s.markers,s.range,await chosen(),await playhead()]}
   const was=await seen()
   await page.mouse.move(...from)
   if(modifier)await page.keyboard.down(modifier)
   await page.mouse.down();await page.mouse.move(...to,{steps:5})
   await during?.()
   // Held on, the key repeats, which must not reach the shortcuts either.
   await page.keyboard.down('Escape');await page.keyboard.down('Escape');await page.keyboard.up('Escape')
   await page.mouse.move(to[0]+20,to[1]);await page.mouse.up()
   if(modifier)await page.keyboard.up(modifier)
   await frames()
   assert.deepEqual(await seen(),was,what)
   assert.ok(await page.locator('#layersWindow').isVisible(),what+': the window stays')
   assert.equal(await page.locator('.lt-ghost').count(),0,what)
  }
  const over=async locator=>{const r=await locator.boundingBox();return [r.x+r.width/2,r.y+Math.min(r.height/2,10)]}
  const by=([x,y],dx,dy=0)=>[x+dx,y+dy]
  await seek(1);await press(mod+'+a');await press('Escape');await page.mouse.click(...point(.2,.25))
  const left=()=>page.locator('#mlOverlay img').evaluate(el=>parseFloat(el.style.left))
  await escaped('picture move',point(.2,.25),point(.4,.5),undefined,async()=>assert.ok(await left()>30))
  near(await left(),20,.5,'the picture is back')
  await press('b')
  await escaped('picture scale with the blade',await over(page.locator('.st-se')),by(await over(page.locator('.st-se')),60,40))
  assert.ok(await page.locator('.lt-blade').count(),'the blade stays')
  await press('a')
  await clickBar('t1');await clickBar('t2',[mod])
  const second2=await over(bar('t2'))
  await escaped('layer move',second2,by(second2,80),undefined,async()=>assert.match(await page.textContent('#mlTimeline .lt-hint'),/·/))
  await escaped('copy drag',second2,by(second2,120),mod)
  const edge=await bar('t2').boundingBox()
  await escaped('trim',[edge.x+edge.width-3,edge.y+10],[edge.x+edge.width/2,edge.y+10])
  const flagAt=await over(page.locator('.lt-marker').first())
  await escaped('marker',flagAt,by(flagAt,-90))
  await seek(2);await press('i');await seek(5);await press('o');await seek(1)
  const knob=await over(page.locator('.lt-handle[data-side="to"]'))
  await escaped('range handle',knob,by(knob,-70))
  await press('Shift+X')
  const empty=await bar('t3').boundingBox(),first=await bar('t1').boundingBox()
  await escaped('marquee',[empty.x+empty.width+40,empty.y+10],[first.x+5,first.y+10],'Shift')
  assert.equal(await page.locator('.lt-swept').count(),0)
  const ruler=await page.locator('.lt-ruler').boundingBox()
  await escaped('playhead',[ruler.x+500,ruler.y+8],[ruler.x+700,ruler.y+8],undefined,async()=>assert.ok(await playhead()>2))
  // Without a drag the key is what it was.
  await press('Escape');assert.deepEqual(await chosen(),[])
  await seek(1)
  // The centre guide pulls the layer in.
  await dragOn(point(.2,.25),point(.495,.25))
  near((await layer('img')).x,.5,.0001,'snap to centre')
  await press(mod+'+z')
  await page.mouse.click(...point(.2,.25))
  await frames();await shot('stage')
  const corner=await page.locator('.st-se').boundingBox()
  const centre=point(.2,.25),from=[corner.x+6,corner.y+6]
  await dragOn(from,[centre[0]+(from[0]-centre[0])*1.5,centre[1]+(from[1]-centre[1])*1.5])
  near((await layer('img')).scale,.3,.01,'corner handle scales')
  const turn=await page.locator('.st-turn').boundingBox()
  // A quarter turn clockwise around the centre, wherever the handle had room to sit.
  await dragOn([turn.x+6,turn.y+6],[centre[0]-(turn.y+6-centre[1]),centre[1]+(turn.x+6-centre[0])],'Shift')
  near((await layer('img')).rotation,90,.001,'rotate handle')
  await press(mod+'+z');await press(mod+'+z')
  // Arrow keys nudge the layer once the picture has focus; a burst is one step.
  await page.mouse.click(...point(.2,.25))
  await press('ArrowRight');await press('ArrowRight');await press('Shift+ArrowDown')
  row=await layer('img');near(row.x,.204,.0001);near(row.y,.27,.0001)
  await press(mod+'+z')
  row=await layer('img');assert.deepEqual([row.x,row.y],[.2,.25])
  // Text is typed in place.
  await page.mouse.dblclick(...point(.5,.15))
  await page.fill('.st-editor','Xin chào')
  await press('Enter')
  assert.equal((await layer('t1')).text,'Xin chào')
  await press(mod+'+z');assert.equal((await layer('t1')).text,'Một')
  await page.mouse.dblclick(...point(.5,.15))
  await page.locator('.st-editor').dblclick()
  assert.equal(await page.locator('.st-editor').count(),1)
  await page.fill('.st-editor','Bỏ đi')
  await press('Escape')
  assert.ok(await page.locator('#layersWindow').isVisible())
  assert.equal((await layer('t1')).text,'Một','Escape discards the typed text')
  // With keyframes the change goes to the key at the playhead.
  await page.mouse.click(...point(.2,.25))
  await click('#mlInspector button:text("◇ Thêm keyframe")')
  await seek(2)
  await dragOn(point(.2,.25),point(.4,.25))
  row=await layer('img')
  assert.deepEqual(row.keys.map(k=>k.t),[1,2]);near(row.keys[1].x,.4,.006);near(row.keys[0].x,.2,.001);near(row.x,.2,.001)
  await press(mod+'+z');await press(mod+'+z')

  // The exported frame puts a moved and scaled layer where the picture showed it.
  await page.mouse.click(...point(.2,.25))
  await dragOn(point(.2,.25),point(.32,.6),'Alt')
  const handle=await page.locator('.st-se').boundingBox(),middle=point(.32,.6),grip=[handle.x+6,handle.y+6]
  await dragOn(grip,[middle[0]+(grip[0]-middle[0])*1.4,middle[1]+(grip[1]-middle[1])*1.4])
  await seek(1)
  const shown=await page.locator('.st-box').boundingBox(),area=await page.locator('#mlFrame').boundingBox()
  const expected=[(shown.x-area.x)/area.width,(shown.y-area.y)/area.height,shown.width/area.width,shown.height/area.height]
  await click('#mlPreview')
  await page.waitForFunction(()=>document.querySelector('#mlResult').open&&document.querySelector('#mlResult video').readyState>=2,null,{timeout:90000})
  const found=await page.evaluate(async()=>{
   const video=document.querySelector('#mlResult video')
   video.currentTime=1
   await new Promise(ok=>video.onseeked=ok)
   const canvas=document.createElement('canvas');canvas.width=video.videoWidth;canvas.height=video.videoHeight
   const g=canvas.getContext('2d');g.drawImage(video,0,0)
   const {data,width,height}=g.getImageData(0,0,canvas.width,canvas.height)
   const columns=new Array(width).fill(0),lines=new Array(height).fill(0)
   for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=4*(y*width+x)
    if(Math.abs(data[i]-128)<28&&Math.abs(data[i+1]-48)<28&&Math.abs(data[i+2]-80)<28){columns[x]++;lines[y]++}
   }
   // Lines that are mostly the badge colour; stray pixels of the test picture do not count.
   const range=(counts,whole)=>{const hit=counts.flatMap((n,i)=>n>whole*.05?[i]:[]);return [hit[0]/counts.length,(hit.at(-1)+1-hit[0])/counts.length]}
   const [x,w]=range(columns,height),[y,h]=range(lines,width)
   return [x,y,w,h]
  })
  found.forEach((value,i)=>near(value,expected[i],.012,'export against preview '+i+' of '+found+' / '+expected))
  await click('#mlResult button')
  await press(mod+'+z');await press(mod+'+z')
  assert.deepEqual([(await layer('img')).x,(await layer('img')).scale],[.2,.2])

  // Safe zones apply to vertical video; say so elsewhere.
  await page.selectOption('#mlGuide','tiktok')
  assert.match(await page.textContent('.st-note'),/9:16/)
  await page.selectOption('#mlGuide','')

  // Freeze frame and replacing the source.
  await clickBar('vid');await seek(2)
  await click('#mlFreeze')
  await page.waitForFunction(()=>document.querySelector('.lt-block[data-kind="image"][data-uid]:not([data-uid="img"])'))
  after=await rows()
  const pieces=after.filter(l=>['vid'].includes(l.uid)||l.kind==='video'||l.kind==='image'&&l.uid!=='img')
  assert.deepEqual(pieces.map(l=>[l.kind,l.at,l.duration,l.offset]),[['video',0,2,0],['image',2,2,0],['video',4,2,2]])
  assert.deepEqual([pieces[1].x,pieces[1].y,pieces[1].scale],[.72,.7,.4],'the still keeps place and size')
  const still=(await state()).assets.find(a=>a.id===pieces[1].id)
  assert.ok(still.image&&still.w/still.h===320/180,'still '+still.w+'x'+still.h)
  await press(mod+'+z')
  assert.equal((await rows()).length,6);assert.equal((await state()).assets.length,4,'undo also removes the still')
  await clickBar('vid')
  await click('#mlReplace')
  await page.selectOption('.ml-replace select',short.id)
  await click('.ml-replace button:text-is("Thay")')
  row=await layer('vid')
  assert.deepEqual([row.id,row.duration,row.x,row.scale],[short.id,3,.72,.4])
  await press(mod+'+z');assert.equal((await layer('vid')).id,video.id)

  // Importing a LUT and applying it is one step.
  const cube=file('look.cube')
  fs.writeFileSync(cube,'LUT_3D_SIZE 2\n'+Array.from({length:8},(_,i)=>(i&1)+' '+(i>>1&1)+' '+(i>>2&1)).join('\n')+'\n')
  await clickBar('vid')
  const chooser=page.waitForEvent('filechooser')
  await click('#mlInspector button:text("Chọn LUT .cube")')
  await (await chooser).setFiles(cube)
  await page.waitForFunction(()=>document.querySelector('#mlInspector').textContent.includes('Gỡ LUT'))
  assert.equal((await state()).assets.length,5)
  await press(mod+'+z')
  assert.equal((await state()).assets.length,4,'one undo removes the LUT and its use')
  assert.ok(!(await layer('vid')).lut)

  // Voice-over with the real recorder and Chrome's fake microphone.
  await clickBar('t1');await seek(1)
  await click('#mlRecord')
  const dialog=page.locator('dialog.vr')
  const said=text=>page.waitForFunction(text=>document.querySelector('.vr-state')?.textContent.startsWith(text),text)
  await said('Sẵn sàng');await dialog.getByRole('button',{name:'● Ghi'}).click()
  await said('Đang ghi');await page.waitForTimeout(700)
  await dialog.getByRole('button',{name:'■ Dừng'}).click()
  await dialog.getByRole('button',{name:'Dùng bản này'}).click()
  await page.waitForFunction(()=>document.querySelectorAll('.lt-block[data-kind="audio"]').length===2)
  row=(await rows()).at(-1)
  assert.equal(row.kind,'audio');assert.equal(row.at,1);assert.ok(row.duration>.4&&row.duration<4,'recorded '+row.duration)
  assert.equal(row.lowersMusic,true,'a new recording lowers the music')
  await press(mod+'+z')
  // A take of known length ends up at the playhead.
  await page.evaluate(take=>window.VoiceRecorder={open({start,done}){const stop=start();setTimeout(()=>{stop();done(take)},150)}},{...music,id:music.id,name:'Thu âm thử'})
  await clickBar('t1');await seek(2.5)
  await click('#mlRecord')
  await page.waitForFunction(()=>document.querySelectorAll('.lt-block[data-kind="audio"]').length===2)
  row=(await rows()).at(-1)
  assert.deepEqual([row.kind,row.at,row.duration],['audio',2.5,5.5])
  await press(mod+'+z')

  // Leaving a field for the next one redraws the panel, but the focus arrives, so Backspace edits the number.
  await clickBar('t1')
  const count=(await rows()).length,label=()=>page.evaluate(()=>document.activeElement.closest('label')?.firstChild.textContent||document.activeElement.tagName)
  const field=name=>page.locator('#mlInspector .li-grid').first().locator('label',{hasText:name}).locator('input')
  await field('X (%)').fill('20');await page.keyboard.press('Tab');await frames()
  assert.equal(await label(),'Y (%)')
  await page.keyboard.type('35');await page.keyboard.press('Backspace');await page.keyboard.press('Enter');await frames()
  assert.equal(await label(),'Y (%)')
  await page.keyboard.press('Backspace')
  await field('X (%)').click();await frames();assert.equal(await label(),'X (%)')
  await field('X (%)').fill('30');await field('Y (%)').click();await frames()
  assert.equal(await label(),'Y (%)')
  await page.keyboard.press('Backspace')
  assert.equal((await rows()).length,count,'no layer was deleted')
  // A click on a button right after typing still counts.
  await field('X (%)').fill('40');await click('#mlInspector button:text("Thêm keyframe")');await frames()
  assert.deepEqual([(await layer('t1')).keys.length,(await layer('t1')).keys[0].x],[1,.4])
  // The same with a press as long as a person's, on several kinds of controls.
  await press(mod+'+z');await press(mod+'+z')
  for(const wait of [60,200]){
   await field('X (%)').fill('4'+wait/20)
   await page.locator('#mlInspector button:text("Thêm keyframe")').click({delay:wait});await frames()
   assert.equal((await layer('t1')).keys.length,1,'click after '+wait+' ms')
   await press(mod+'+z');await press(mod+'+z')
   const group=page.locator('#mlInspector details').first(),open=await group.evaluate(x=>x.open)
   await field('X (%)').fill('30')
   await group.locator('summary').first().click({delay:wait});await frames()
   assert.equal(await page.locator('#mlInspector details').first().evaluate(x=>x.open),!open,'section after '+wait+' ms')
   await press(mod+'+z')
  }
  await field('X (%)').fill('40');await click('#mlInspector button:text("Thêm keyframe")');await frames()
  // A press whose end got lost does not leave old values in the panel.
  await field('X (%)').fill('50');await page.keyboard.press('Tab');await frames()
  await field('X (%)').evaluate(x=>x.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true})))
  await field('X (%)').fill('60');await field('X (%)').dispatchEvent('change')
  await page.evaluate(()=>document.activeElement.blur())
  await press(mod+'+z');await frames()
  assert.equal(+await field('X (%)').inputValue(),Math.round((await layer('t1')).keys[0].x*1000)/10,'the panel shows the layer')
  await press('Escape');for(let i=0;i<6;i++)await press(mod+'+z')

  // A join that is not possible says why.
  await clickBar('t1')
  assert.match(await page.getAttribute('.lt-toolbar [aria-label^="Không nối được"]','title'),/liền sát/)

  // Undo steps: more than a hundred in one go.
  await clickBar('t3')
  await page.evaluate(()=>{for(let i=0;i<110;i++)document.querySelector('.lt-row[data-uid="t3"] .lt-button[aria-label="Ẩn lớp"],.lt-row[data-uid="t3"] .lt-button[aria-label="Hiện lớp"]').click()})
  await press('Escape')
  for(let i=0;i<110;i++)await press(mod+'+z')
  assert.equal((await layer('t3')).hidden,false)

  // Reload: what was saved opens again, and the thumbnails ask for rounded times.
  const asked=[]
  page.on('request',r=>{const t=new URL(r.url()).searchParams.get('time');if(r.url().includes('/thumb/')&&t!==null)asked.push(+t)})
  await page.reload();await ready();await click('#multi');await page.waitForSelector('.lt-block[data-uid="t3"]')
  await page.waitForFunction(()=>document.querySelector('.lt-thumb')?.naturalWidth>0)
  assert.ok(asked.length&&asked.every(t=>Number.isInteger(t*8)),'thumbnail times on a grid: '+asked)
  await seek(1);await page.mouse.click(frame.x+frame.width*.72,frame.y+frame.height*.7)
  await frames();await shot('final')
  // The playhead stays in view while playing a zoomed timeline.
  for(let i=0;i<4;i++)await press('Equal')
  await press('Home')
  const view=()=>page.evaluate(()=>{const s=document.querySelector('.lt-scroll').getBoundingClientRect(),c=document.querySelector('.lt-cursor').getBoundingClientRect();return {inside:c.left>=s.left+157&&c.left<=s.right,scrolled:document.querySelector('.lt-scroll').scrollLeft}})
  await press('l');await press('l');await press('l')
  await page.waitForFunction(()=>+document.querySelector('#mlSeek').value>5)
  await press('k');await frames()
  const followed=await view()
  assert.ok(followed.inside&&followed.scrolled>0,JSON.stringify(followed))
  await press('Shift+Z')

  // Safe zones and the grid on a vertical picture.
  await click('#mlClose')
  await page.selectOption('#ratio','9:16');await ready()
  await click('#multi')
  for(const [app,count] of [['reels',3],['shorts',3],['tiktok',3]]){
   await page.selectOption('#mlGuide',app)
   assert.equal(await page.locator('.st-zone').count(),count,app)
  }
  assert.match(await page.textContent('.st-note'),/gần đúng/)
  await click('#mlGrid')
  assert.equal(await page.locator('.st-third-x,.st-third-y').count(),4)
  await frames();await shot('vertical')
  assert.deepEqual(errors,[])
  console.log('OK: undo/redo, selection, clipboard, trim and ripple, keys, markers, beats, picture editing, freeze, replace, LUT step, voice-over')
 }finally{
  await browser?.close()
  if(child.exitCode===null){child.kill();await require('node:events').once(child,'exit')}
 }
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))

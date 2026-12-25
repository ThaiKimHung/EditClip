'use strict'
// Moving effects in a real browser against the real service: the panel, every effect in the preview against the
// export, and what moves with the picture. LUMA_TEST_SHOTS=<folder> also writes screenshots there.
const {tool}=require('../src/server/platform.cjs')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'luma-moves-ui-'))
const shots=process.env.LUMA_TEST_SHOTS

async function test(){
 const child=spawn(process.execPath,['src/server/server.cjs','--test'],{cwd:root,env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
 let browser
 try{
  const url=await new Promise((ok,no)=>{child.stdout.once('data',d=>ok(String(d).trim()));child.once('exit',()=>no(Error('Server stopped')))})
  const origin=new URL(url).origin,file=name=>path.join(home,name)
  const ffmpeg=args=>execFileSync(tool('ffmpeg'),['-v','error','-y',...args],{windowsHide:true})
  ffmpeg(['-f','lavfi','-i','testsrc2=s=640x360:r=30:d=6,drawbox=x=0:y=0:w=640:h=360:c=0x506070:t=fill,drawbox=x=120:y=90:w=90:h=90:c=0xe0d0c0:t=fill,drawbox=x=400:y=200:w=120:h=60:c=0x202830:t=fill,drawbox=x=300:y=40:w=40:h=280:c=0xd05030:t=fill,scale=out_color_matrix=bt709:out_range=tv,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709','-c:v','libx264','-crf','12','-pix_fmt','yuv420p',file('video.mp4')])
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
  const rows=async()=>(await state()).layers,panel=page.locator('#mlInspector')
  const seek=async t=>{await page.locator('#mlSeek').evaluate((el,t)=>{el.value=t;el.dispatchEvent(new Event('input'))},t);await page.waitForTimeout(350)}
  const set=async(key,value)=>{
   await panel.locator('[data-key="'+key+'"]').evaluate((input,v)=>{input.focus();input.value=v;input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}))},value)
   await ready();assert.equal(await page.evaluate(()=>document.activeElement.dataset.key),key,'focus stays on '+key)
  }
  // How differently two pictures were changed, each against its own original: the browser and FFmpeg do not show
  // exactly the same colours. Rounding changes every pixel by a level or two, which says nothing about an effect.
  const off4=v=>Math.max(0,Math.abs(v)-4)
  const apart=(a,a0,b,b0)=>a.reduce((n,v,i)=>n+off4(v-a0[i]-b[i]+b0[i]),0)/a.length
  // Mean and spread of the colours in a part of a picture of 320 x 180.
  const patch=(a,x,y,w,h)=>{
   const v=[];for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)v.push(...a.subarray((j*320+i)*3,(j*320+i)*3+3))
   const m=v.reduce((x,y)=>x+y)/v.length;return [m,Math.sqrt(v.reduce((s,x)=>s+(x-m)**2,0)/v.length)]
  }
  const mean=(a,b)=>a.reduce((n,v,i)=>n+off4(v-b[i]),0)/a.length
  const pixels=async name=>{
   await page.evaluate(()=>document.querySelector('.st-layer').style.visibility='hidden')
   fs.writeFileSync(file(name+'.png'),await page.screenshot({clip:await page.locator('#mlFrame').boundingBox()}))
   await page.evaluate(()=>document.querySelector('.st-layer').style.visibility='')
   if(shots)fs.copyFileSync(file(name+'.png'),path.join(shots,'moves-'+name+'.png'))
   return read(file(name+'.png'))
  }
  await seek(1.5);const plain=await pixels('plain')
  await seek(1);await click('#mlAct');let l=(await rows()).at(-1)
  assert.deepEqual([l.kind,l.at,l.act],['adjust',1,{type:'shake',power:.5}])
  assert.ok((await page.locator('.lt-block[data-uid="'+l.uid+'"]').textContent()).includes('Rung máy'))
  assert.equal(await panel.locator('[data-key="act-type"]').inputValue(),'shake')
  await shot('moves-panel')

  // Each effect: the preview changes as the export does, and goes back outside its time.
  const times={shake:1.6,pulse:1.52,zoom:3.5,swing:1.5,flash:2.06,rgb:1.5,glitch:1.02,grain:1.5,vhs:1.5}
  for(const [type,t] of Object.entries(times)){
   await set('act-type',type);await set('act-power',100)
   // At a whole frame, which both engines show.
   const at=Math.round(t*30)/30
   await seek(at);const now=await pixels(type)
   await click('#mlPreview')
   await page.waitForFunction(()=>document.querySelector('#mlResult').open||!document.querySelector('.ml-main').inert,null,{timeout:60000})
   assert.ok(await page.locator('#mlResult').isVisible(),await page.textContent('#mlStatus'));await click('#mlResult button')
   const film=path.join(home,'Projects','default.mp4'),made=read(film,['-ss',String(at-.01)]),still=read(film,['-ss','5.5']),off=apart(now,plain,made,still),change=mean(still,made)
   if(shots)ffmpeg(['-ss',String(at-.01),'-i',path.join(home,'Projects','default.mp4'),'-frames:v','1',path.join(shots,'moves-'+type+'-export.png')])
   console.log(type,'preview against export',off.toFixed(2),'· what the effect changes',change.toFixed(2))
   assert.ok(change>1,type+' changes the picture '+change)
   // Grain is random, so only its amount can be alike. It must not make dark places lighter or light ones darker.
   if(type!=='grain')assert.ok(off<change*.6,type+' '+off+' of '+change)
   else for(const [name,...at] of [['dark',206,106,48,20],['light',64,49,36,36]]){
    const [was,flat]=patch(plain,...at),[mid,spread]=patch(now,...at),[before,even]=patch(still,...at),[after,real]=patch(made,...at)
    console.log(' ',name,'brighter by',(mid-was).toFixed(1),(after-before).toFixed(1),'spread',flat.toFixed(1),spread.toFixed(1),even.toFixed(1),real.toFixed(1))
    assert.ok(Math.abs(mid-was)<4&&Math.abs(after-before)<4,name)
    const added=[spread,real].map((x,i)=>Math.sqrt(x*x-[flat,even][i]**2));assert.ok(added[0]/added[1]>.7&&added[0]/added[1]<1.4,name+' grain '+added)
   }
   // Nothing strange along the edges: they are of one colour in this video.
   if(['rgb','glitch','shake'].includes(type))for(const x of [1,316])assert.ok(Math.abs(patch(now,x,150,3,20)[0]-patch(plain,30,150,20,20)[0])<4,type+' edge '+x)
  }
  await seek(5.5);assert.equal(await page.locator('#mlFrame .shot').evaluate(x=>x.style.transform),'')

  // Layers below move with the picture, their handles too; layers above stay.
  await set('act-type','zoom')
  await seek(1);await click('#mlText');await seek(4.5)
  const place=()=>page.evaluate(()=>{const f=document.querySelector('#mlFrame').getBoundingClientRect(),r=[...document.querySelectorAll('#mlOverlay .li-text')].at(-1).getBoundingClientRect();return [r.width/f.width,(r.x+r.width/2-f.x)/f.width]})
  await page.evaluate(()=>{d.layers.at(-1).x=.7});await seek(4.5)
  const above=await place();await click('#mlLower');await seek(4.5);const below=await place()
  assert.ok(Math.abs(below[0]/above[0]-(1+.6*3.5/4))<.03,'grows '+below[0]/above[0])
  assert.ok(Math.abs(below[1]-(.5+.2*(1+.6*3.5/4)))<.01,'moves out '+below[1])
  const box=await page.locator('.st-box').first().boundingBox(),frame=await page.locator('#mlFrame').boundingBox()
  assert.ok(Math.abs((box.x+box.width/2-frame.x)/frame.width-below[1])<.01,'handles')

  // On the enlarged picture a layer goes as far as the pointer, and arrow keys as far as without the effect.
  const centre=async()=>{const b=await page.locator('.st-box').first().boundingBox();return [b.x+b.width/2,b.y+b.height/2]}
  const from=await centre();await page.mouse.move(...from);await page.mouse.down();await page.mouse.move(from[0]-40,from[1]-30,{steps:4});await page.mouse.move(from[0]-90,from[1]-50,{steps:4});await page.mouse.up();await ready();await seek(4.5)
  const to=await centre();assert.ok(Math.abs(to[0]-from[0]+90)<2&&Math.abs(to[1]-from[1]+50)<2,'dragged '+[to[0]-from[0],to[1]-from[1]])

  // The main video moves at once when the window changes, and while the strength is dragged.
  const shown=()=>page.evaluate(()=>{const f=document.querySelector('#mlFrame').getBoundingClientRect(),r=document.querySelector('#mlFrame .shot').getBoundingClientRect();return [r.width/f.width,(r.x+r.width/2-f.x)/f.width,(r.y+r.height/2-f.y)/f.height]})
  await page.setViewportSize({width:1100,height:640});await page.waitForTimeout(300)
  let now=await shown();assert.ok(Math.abs(now[0]-1.525)<.02&&Math.abs(now[1]-.5)<.01&&Math.abs(now[2]-.5)<.01,'after the window changed '+now)
  await page.setViewportSize({width:1366,height:768});await page.waitForTimeout(300)
  await page.locator('.lt-block[data-uid="'+l.uid+'"]').click({position:{x:12,y:8},delay:80});await seek(4.5)
  const slide=v=>panel.locator('[data-key="act-power"]').evaluate((input,v)=>{input.value=v;input.dispatchEvent(new Event('input',{bubbles:true}))},v)
  await slide(20);now=await shown();assert.ok(Math.abs(now[0]-(1+.12*3.5/4))<.02,'while the strength is dragged '+now[0]);await slide(100)

  // Filters below a zoom are enlarged with the picture, as in the export.
  await page.evaluate(()=>{d.layers=d.layers.filter(x=>x.kind==='adjust')});await set('act-power',100)
  const film=async t=>{
   await click('#mlPreview');await page.waitForFunction(()=>document.querySelector('#mlResult').open||!document.querySelector('.ml-main').inert,null,{timeout:60000})
   assert.ok(await page.locator('#mlResult').isVisible(),await page.textContent('#mlStatus'));await click('#mlResult button')
   return read(path.join(home,'Projects','default.mp4'),['-ss',String(t-.01)])
  }
  const zoomed=[await pixels('zoom-alone'),await film(4.5)]
  // Squares have the same size, but the browser begins them at another corner.
  for(const [name,look,limit] of [['vignette',{vignette:1},.1],['blur',{blur:.4},.3],['squares',{mosaic:.5},.85],['area',{mosaic:.6,x:.35,y:.4,scale:.3,rotation:20,area:{shape:'rect',tall:1,feather:0}},.85],['vhs',{act:{type:'vhs',power:1}},.75]]){
   await page.evaluate(look=>{d.layers=[{uid:'filter',kind:'adjust',at:0,duration:6,opacity:1,keys:[],fx:'',brightness:0,contrast:1,saturation:1,...look},...d.layers.filter(x=>x.uid!=='filter')]},look)
   await seek(4.4);await seek(4.5);const page1=await pixels('zoom-'+name);await page.evaluate(()=>save());await ready();const made=await film(4.5)
   if(shots)ffmpeg(['-ss','4.49','-i',path.join(home,'Projects','default.mp4'),'-frames:v','1',path.join(shots,'moves-zoom-'+name+'-export.png')])
   const off=apart(page1,zoomed[0],made,zoomed[1]),change=mean(made,zoomed[1])
   console.log(name,'below a zoom: preview against export',off.toFixed(2),'· what it changes',change.toFixed(2));assert.ok(change>1&&off<change*limit,name+' '+off+' of '+change)
  }
  await page.evaluate(()=>{d.layers=d.layers.filter(x=>x.uid!=='filter');save()});await ready()

  // An area that is added over an effect goes below it, and an object is followed where it is in the video.
  await seek(2);await click('#mlHide')
  const all=await rows();assert.deepEqual(all.map(x=>!!x.area),[true,false]);assert.match(await page.textContent('#mlStatus'),/dưới hiệu ứng động/)
  await seek(4.5);await panel.locator('details',{hasText:'Bám theo vật thể'}).evaluate(x=>x.open=true);await panel.locator('[data-key="follow"]').click()
  // Around the bright square of the video as it is on the enlarged picture.
  const k=1.525,part={x:.5+(165/640-.5)*k,y:.5+(135/360-.5)*k,w:.15*k,h:.27*k},f2=await page.locator('#mlFrame').boundingBox()
  await page.mouse.move(f2.x+(part.x-part.w/2)*f2.width,f2.y+(part.y-part.h/2)*f2.height);await page.mouse.down()
  await page.mouse.move(f2.x+(part.x+part.w/2)*f2.width,f2.y+(part.y+part.h/2)*f2.height,{steps:5});await page.mouse.up()
  const [asked]=await Promise.all([page.waitForRequest(r=>/\/run(\?|$)/.test(r.url())),page.keyboard.press('Enter')]),box2=asked.postDataJSON().box
  assert.ok(Math.abs(box2.x-165/640)<.02&&Math.abs(box2.y-135/360)<.03&&Math.abs(box2.w-.15)<.02,'box '+JSON.stringify(box2))
  await page.waitForFunction(()=>!document.querySelector('.ml-main').inert,null,{timeout:60000});await ready()
  assert.match(await page.textContent('#mlStatus'),/Đã bám|bám được/)
  await click('#mlDelete');await ready()

  // Puts layers in place of all others, as they would be in a saved project, and selects one.
  const base={at:0,duration:6,opacity:1,keys:[],rotation:0,volume:1,offset:0,speed:1,fx:'',brightness:0,contrast:1,saturation:1}
  const zoom={...base,uid:'zoom',kind:'adjust',act:{type:'zoom',power:1}},pip={...base,uid:'pip',kind:'video',id:video.id,muted:true,x:.75,y:.3,scale:.3}
  const cover={...base,uid:'cover',kind:'adjust',mosaic:.5,x:.75,y:.3,scale:.2,area:{shape:'rect',tall:1,feather:0}},words={...base,uid:'words',kind:'text',text:'Chữ',x:.3,y:.4,scale:.1}
  const given=async(list,uid,t)=>{await page.evaluate(async list=>{d.layers=list;await save();document.querySelector('#layersWindow').close()},list);await ready();await click('#multi');await seek(t+.1);await seek(t);await page.locator('.lt-row[data-uid="'+uid+'"] .lt-kind').click();await page.waitForTimeout(150)}
  const order=async()=>(await rows()).map(x=>x.uid).join(' '),find=async uid=>(await rows()).find(x=>x.uid===uid)
  const drag=async(x,y)=>{const a=await centre();await page.mouse.move(...a);await page.mouse.down();await page.mouse.move(a[0]+x/2,a[1]+y/2,{steps:4});await page.mouse.move(a[0]+x,a[1]+y,{steps:4});await page.mouse.up();await ready()}
  const fr=await page.locator('#mlFrame').boundingBox(),away=async()=>{const b=await centre();return [(b[0]-fr.x)/fr.width,(b[1]-fr.y)/fr.height]}

  // An area over a video above the zoom stays over it when that is hidden and shown again. The panel and the export say
  // that it does not go with the picture, and the button puts it there without a jump at the playhead.
  await given([zoom,pip,cover],'cover',3)
  const eye=page.locator('.lt-row[data-uid="pip"]');await click(eye.getByLabel('Ẩn lớp'));assert.equal(await order(),'zoom pip cover');await click(eye.getByLabel('Hiện lớp'));assert.equal(await order(),'zoom pip cover')
  await page.locator('.lt-row[data-uid="cover"] .lt-kind').click();assert.match(await panel.textContent(),/nằm trên một hiệu ứng động/)
  await shot('moves-warning')
  await click('#mlExport');assert.match(await page.textContent('#exNote'),/Có vùng che/);await click('#close')
  const before=await away();await panel.locator('[data-key="under"]').click();await ready();assert.equal(await order(),'cover zoom pip');await seek(3)
  const after=await away();assert.ok(Math.hypot(before[0]-after[0],before[1]-after[1])<.006,'jumps from '+before+' to '+after)
  assert.doesNotMatch(await panel.textContent(),/nằm trên một hiệu ứng động/)
  await click('#mlExport');assert.doesNotMatch(await page.textContent('#exNote'),/Có vùng che/);await click('#close')

  // The same when the video is somewhere else for a while. The first of these edits is the first one after the project
  // was opened, which knows nothing yet about what the area lies on.
  await given([zoom,{...pip,duration:2},{...cover,duration:2}],'pip',1)
  const block=uid=>page.locator('.lt-block[data-uid="'+uid+'"]'),pickRow=uid=>page.locator('.lt-row[data-uid="'+uid+'"] .lt-kind').click()
  const later=async(uid,seconds)=>{const b=await block(uid).boundingBox(),l=await find(uid),px=b.width/l.duration*seconds,at=[b.x+b.width/2,b.y+b.height/2];await page.mouse.move(...at);await page.mouse.down();await page.mouse.move(at[0]+px/2,at[1],{steps:4});await page.mouse.move(at[0]+px,at[1],{steps:4});await page.mouse.up();await ready();return (await find(uid)).at}
  assert.ok(await later('pip',3)>2.2,'the video is somewhere else')
  await pickRow('zoom');await set('act-type','rgb');await set('act-type','zoom');assert.equal(await order(),'zoom pip cover');assert.match(await page.textContent('#mlStatus'),/nằm trên hiệu ứng động/)
  assert.ok(await later('pip',-4)<.2);assert.equal(await order(),'zoom pip cover');await pickRow('cover');assert.match(await panel.textContent(),/giữ nguyên, vì đưa xuống sẽ làm lộ/)
  // An area that lies on nothing but the main video still goes to it, although a photo or a video is there at another time.
  assert.ok(await later('pip',4.5)>3.99);await seek(0);await click('#mlHide');assert.equal((await order()).split(' ').slice(1).join(' '),'zoom pip cover');assert.match(await page.textContent('#mlStatus'),/Đã đặt lớp dưới/)
  // The mark is saved with the edit that puts it on the video, so a copy made right after that has it too.
  await seek(4.5);await click('#mlHide');assert.equal((await rows()).at(-1).over,true)

  // The video is cut, the part under the area is deleted, and another part takes its place.
  const modifier=process.platform==='darwin'?'Meta':'Control',names=async()=>{const all=await rows(),n=k=>all.map((l,i)=>k(l)?i:-1).filter(i=>i>=0);return {area:n(l=>l.area),video:n(l=>l.kind==='video'),zoom:n(l=>l.act)}}
  await given([zoom,{...pip,duration:4},{...cover,duration:2}],'pip',2.5)
  await page.locator('#mlView').focus();await page.keyboard.press(modifier+'+b');await ready();const halves=(await rows()).filter(l=>l.kind==='video');assert.equal(halves.length,2)
  await pickRow(halves.find(l=>l.at<1).uid);await page.keyboard.press('Delete');await ready();assert.equal((await rows()).length,3)
  const rest=halves.find(l=>l.at>1).uid;assert.ok(await later(rest,-3)<.1);let now3=await names();assert.ok(now3.area[0]>now3.video[0]&&now3.video[0]>now3.zoom[0],'after the cut '+JSON.stringify(now3))
  // Both are cut out and pasted while the video is somewhere else.
  await given([zoom,{...pip,duration:2},{...cover,duration:2}],'pip',1);await later('pip',3.5)
  await pickRow('pip');await page.locator('.lt-row[data-uid="cover"] .lt-kind').click({modifiers:['Shift']});await page.locator('#mlView').focus();await seek(0);await page.keyboard.press(modifier+'+x');await ready();assert.equal(await order(),'zoom')
  await page.keyboard.press(modifier+'+v');await ready();const copy=(await rows()).find(l=>l.kind==='video');assert.ok(copy.at>2);await pickRow(copy.uid);assert.ok(await later(copy.uid,-4)<.1);now3=await names();assert.ok(now3.area[0]>now3.video[0]&&now3.video[0]>now3.zoom[0],'after pasting '+JSON.stringify(now3))

  // An area below the effect can be raised to a video above it.
  await given([cover,zoom,{...pip,at:0}],'cover',3);await click('#mlRaise');await ready();assert.equal(await order(),'zoom pip cover')
  // Without one it belongs to the main video.
  await given([cover,zoom],'cover',3);await click('#mlRaise');await ready();assert.equal(await order(),'cover zoom');assert.match(await page.textContent('#mlStatus'),/đi cùng hình/)
  // Pieces of which only one lies on a video can be joined again.
  await given([{...pip,duration:1},{...cover,duration:4}],'cover',2);await page.locator('#mlView').focus();await page.keyboard.press(modifier+'+b');await ready();let parts=(await rows()).filter(l=>l.area);assert.equal(parts.length,2)
  await later('pip',.5);await pickRow(parts[0].uid);await page.locator('.lt-row[data-uid="'+parts[1].uid+'"] .lt-kind').click({modifiers:['Shift']});await page.locator('.lt-host').getByRole('button',{name:'Nối',exact:false}).first().click({delay:80});await ready();parts=(await rows()).filter(l=>l.area);assert.deepEqual(parts.map(l=>[l.duration,l.over]),[[4,true]])
  // With a video between them they are not: one of them would go below it.
  await given([{...cover,uid:'early',duration:2},zoom,{...pip,at:2,duration:2},{...cover,uid:'late',at:2,duration:2}],'early',1);const joining=page.locator('.lt-host button',{hasText:/^Nối$/});assert.ok(await joining.isDisabled());assert.match(await joining.getAttribute('title'),/có lớp khác nằm giữa hai đoạn/)
  // Copied before anything was edited, as after opening an older project: the copy knows as well that it lay on a video.
  await given([zoom,{...pip,duration:2},{...cover,duration:2}],'cover',3.5);await page.locator('#mlView').focus();await page.keyboard.press(modifier+'+c');await page.keyboard.press(modifier+'+v');await ready();const pasted=(await rows()).at(-1);assert.ok(pasted.area&&pasted.uid!=='cover'&&pasted.at>3)
  await pickRow('cover');await page.keyboard.press('Delete');await ready();await pickRow(pasted.uid);assert.ok(await later(pasted.uid,-5)<.1);now3=await names();assert.ok(now3.area.length===1&&now3.area[0]>now3.video[0]&&now3.video[0]>now3.zoom[0],'the copy '+JSON.stringify(now3))

  // Words above the zoom that begin to follow an object go below it and stay where they are seen.
  const chase=async uid=>{
   await panel.locator('details',{hasText:'Bám theo vật thể'}).evaluate(x=>x.open=true);await panel.locator('[data-key="follow"]').click()
   const [px,py]=[.5+(165/640-.5)*1.45,.5+(135/360-.5)*1.45];await page.mouse.move(fr.x+(px-.11)*fr.width,fr.y+(py-.19)*fr.height);await page.mouse.down();await page.mouse.move(fr.x+(px+.11)*fr.width,fr.y+(py+.19)*fr.height,{steps:5});await page.mouse.up();await page.keyboard.press('Enter')
   await page.waitForFunction(uid=>d.layers.find(x=>x.uid===uid).follow||/Không|lỗi/i.test(document.querySelector('#mlStatus').textContent),uid,{timeout:60000});await ready();await seek(4.5)
  }
  await given([zoom,words],'words',4.5);const was=await away();await chase('words')
  assert.equal(await order(),'words zoom');const now2=await away();assert.ok(Math.hypot(was[0]-now2[0],was[1]-now2[1])<.012,'words jump from '+was+' to '+now2)
  // So does a video with the cover on it, which stays where it is on the video at every time. A note says that it does not follow.
  const spot=async uid=>{await page.locator('.lt-row[data-uid="'+uid+'"] .lt-kind').click();await page.waitForTimeout(100);const b=await page.locator('.st-box').first().boundingBox();return [(b.x+b.width/2-fr.x)/fr.width,(b.y+b.height/2-fr.y)/fr.height,b.width/fr.width]}
  const resting=async()=>{const [c,p]=[await spot('cover'),await spot('pip')];return [(c[0]-p[0])/p[2],(c[1]-p[1])/p[2],c[2]/p[2]]}
  await given([zoom,pip,{...cover,x:.78,y:.25,scale:.1}],'pip',4.5);const [held,seen]=[await resting(),await spot('pip')];await chase('pip')
  const said=await page.textContent('#mlStatus');assert.match(said,/Có vùng che xếp trên lớp này mà không bám theo.*Đã đặt lớp dưới hiệu ứng động/);assert.equal(await order(),'pip cover zoom')
  const now4=await spot('pip');assert.ok(now4.every((v,i)=>Math.abs(v-seen[i])<.012),'the video jumps from '+seen+' to '+now4)
  for(const t of [.5,4.5,5.8]){await seek(t);const on=await resting();assert.ok(on.every((v,i)=>Math.abs(v-held[i])<.03),'at '+t+' the cover is at '+on+', not at '+held)}
  await shot('moves-followed-cover')
  // One that was above goes down when nothing holds it there any more. It had its place on the screen, so the status says to look.
  await given([zoom,pip,cover],'pip',3);await page.keyboard.press('Delete');await ready();assert.equal(await order(),'cover zoom');assert.match(await page.textContent('#mlStatus'),/có thể đã lệch/)

  // The place of rest sticks to the middle, not the place on the way in, with and without an effect above.
  for(const more of [[],[zoom]]){
   await given([{...words,x:.6,y:.3,animIn:{type:'left',duration:3}},...more],'words',more.length?1:1.2);const k=more.length?1+.6/6:1
   await drag((.503-.5-(.6-.5)*k)*fr.width,0);const x=(await find('words')).x;assert.ok(Math.abs(x-.5)<1e-9,'rests at '+x)
  }

  // A group on both sides of an effect keeps its shape on the picture and stops as a whole.
  await given([{...words,uid:'low',x:.3,y:.3,group:'g1'},zoom,{...words,uid:'high',x:.6,y:.7,group:'g1'}],'high',4)
  const spots=async()=>{const all=[];for(const b of await page.locator('.st-box').all()){const r=await b.boundingBox();all.push([await b.getAttribute('data-uid'),(r.x+r.width/2-fr.x)/fr.width,(r.y+r.height/2-fr.y)/fr.height])}return all.sort((a,b)=>a[0]<b[0]?1:-1)}
  const shape=([a,b])=>[b[1]-a[1],b[2]-a[2]],s0=await spots();assert.equal(s0.length,2)
  const grab=async(x,y)=>{const s=(await spots()).find(s=>s[0]==='high'),at=[fr.x+s[1]*fr.width,fr.y+s[2]*fr.height];await page.mouse.move(...at);await page.mouse.down();await page.mouse.move(at[0]+x/2,at[1]+y/2,{steps:4});await page.mouse.move(at[0]+x,at[1]+y,{steps:4});await page.mouse.up();await ready();await seek(4)}
  for(const [x,y] of [[.9,.1],[-.95,.05],[.1,-.9],[.05,.95]]){
   await grab(x*fr.width,y*fr.height);const s=await spots();if(s.length<2)continue
   const [a,b]=[shape(s0),shape(s)];assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1])<.012,'group '+a+' became '+b)
  }
  const edges=(await rows()).filter(x=>x.group).flatMap(x=>[x.x,x.y]);assert.ok(edges.every(v=>v>=0&&v<=1)&&edges.some(v=>v<.01||v>.99),'at the edge '+edges)

  // One of a group that touches the edge under a swing does not hold the others: they slide along it.
  const swing={...base,uid:'swing',kind:'adjust',act:{type:'swing',power:1,rate:.5}}
  for(const t of [.5,1.5])for(const y of [60,-60]){
   await given([{...words,uid:'low',x:1,y:.5,group:'g2'},swing,{...words,uid:'high',x:.5,y:.45,group:'g2'}],'high',t)
   const a=await spots(),at=a.find(s=>s[0]==='high'),from=[fr.x+at[1]*fr.width,fr.y+at[2]*fr.height]
   await page.mouse.move(...from);await page.mouse.down();await page.mouse.move(from[0],from[1]+y/2,{steps:4});await page.mouse.move(from[0],from[1]+y,{steps:4});await page.mouse.up();await ready();await seek(t)
   const b=await spots(),[p,q]=[shape(a),shape(b)],went=(b.find(s=>s[0]==='high')[2]-at[2])*fr.height
   assert.ok(Math.abs(went-y)<8&&Math.hypot(p[0]-q[0],p[1]-q[1])<.012,'at '+t+' went '+went+' of '+y+', shape '+p+' became '+q);assert.ok((await rows()).filter(x=>x.group).every(l=>l.x>=0&&l.x<=1))
  }

  // Two of them at opposite edges: a long way of the pointer does not bring them back.
  await given([{...words,uid:'low',x:.01,y:.5,scale:.04,group:'g3'},swing,{...words,uid:'high',x:.99,y:.5,scale:.04,group:'g3'}],'high',.5)
  {
   const at=(await spots()).find(s=>s[0]==='high'),from=[fr.x+at[1]*fr.width,fr.y+at[2]*fr.height],ways=[];await page.mouse.move(...from);await page.mouse.down()
   for(const part of [.05,.1,.2,.3,.4,.45,.48]){await page.mouse.move(from[0],from[1]-part*fr.height,{steps:2});await page.waitForTimeout(60);ways.push((at[2]-(await spots()).find(s=>s[0]==='high')[2]))}
   await page.mouse.up();await ready();ways.forEach((v,i)=>assert.ok(!i||v>=ways[i-1]-.004,'goes back '+ways.map(v=>v.toFixed(3))));assert.ok(ways.at(-1)>.1,'moves '+ways)
  }

  // Every flash keeps its strength while keys change that of the layer, also next to colours of the same layer.
  await given([{...base,uid:'one',kind:'adjust',brightness:.3,act:{type:'flash',power:1,rate:1},keys:Array.from({length:60},(_,i)=>({t:i/10,opacity:i%2?.1:.9,ease:'hold'}))}],'one',1)
  for(const t of [1,1.1,1.15,1.2,2.3]){
   await seek(t);const [seen,want]=await page.evaluate(()=>{const n=[...document.querySelectorAll('#mlOverlay>*')].find(x=>x.style.backgroundImage.includes('255')),t=+document.querySelector('#mlSeek').value,white=/rgba\(255, 255, 255, ([\d.]+)\)/.exec(n?.style.backgroundImage||'');return [(+n?.style.opacity||0)*(white?+white[1]:/rgb\(255, 255, 255\)/.test(n?.style.backgroundImage||'')?1:0),Moves.flashAt(d.layers[0],t-d.layers[0].at)]})
   assert.ok(want>.05&&Math.abs(seen-want)<.01,'flash at '+t+': '+seen+' want '+want)
  }

  // Numbers that are none do not stop the page.
  await given([{...zoom,uid:'a',opacity:'x'},{...zoom,uid:'b',at:'x'},{...zoom,uid:'c',keys:[{t:0,opacity:'2'},{t:1,opacity:1e300}]},{...swing,uid:'d',at:{}},words],'words',2)
  await page.locator('#mlView').focus();await page.keyboard.press('Space');await page.waitForFunction(()=>+document.querySelector('#mlSeek').value>2.6);await page.keyboard.press('Space')

  // One flash layer whose start was cut off is not told about another one.
  await given([{...base,uid:'one',kind:'adjust',act:{type:'flash',power:1,rate:3,from:.1,span:6}}],'one',1)
  assert.match(await panel.textContent(),/để không quá 3 lần mỗi giây/);assert.doesNotMatch(await panel.textContent(),/lớp chớp sáng khác/)
  await given([l],l.uid,1)

  // Two flash layers: the panel of the second one says that it waits.
  await seek(1.1);await click('#mlAct');await set('act-type','flash');const second=(await rows()).at(-1)
  await page.locator('.lt-block[data-uid="'+l.uid+'"]').click({position:{x:12,y:8},delay:80});await set('act-type','flash')
  await page.locator('.lt-block[data-uid="'+second.uid+'"]').click({position:{x:60,y:8},delay:80})
  assert.match(await panel.textContent(),/Lớp này (không|chỉ) chớp/);await click('#mlDelete');await ready()

  // No effect: an ordinary adjustment layer. Flashes come with a warning and no more than three a second.
  await page.locator('.lt-block[data-uid="'+l.uid+'"]').click({position:{x:12,y:8},delay:80})
  await set('act-type','flash');assert.ok((await panel.textContent()).includes('nhạy cảm với ánh sáng'))
  assert.equal(await panel.locator('[data-key="act-rate"]').getAttribute('max'),'3')
  await set('act-type','');l=(await rows()).find(x=>x.uid===l.uid);assert.equal('act' in l,false)
  assert.deepEqual(errors,[])
  console.log('OK: moving effects')
 }catch(e){
  if(shots&&browser)await browser.contexts()[0]?.pages()[0]?.screenshot({path:path.join(shots,'moves-failed.png')})
  throw e
 }finally{
  await browser?.close()
  child.kill();await new Promise(ok=>child.exitCode===null?child.once('exit',ok):ok())
  fs.rmSync(home,{recursive:true,force:true,maxRetries:5})
 }
}
test().catch(e=>{console.error(e);process.exitCode=1})

'use strict'
// LUT files in the preview of a real browser, compared with the draft that FFmpeg makes.
// LUMA_TEST_SHOTS=<folder> also writes the pictures there.
const {tool}=require('../src/server/platform.cjs')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'luma-lut-ui-'))
const shots=process.env.LUMA_TEST_SHOTS
const clamp=v=>Math.min(1,Math.max(0,v)),bend=v=>v*v*(3-2*v),light=c=>.2126*c[0]+.7152*c[1]+.0722*c[2]
const cube=look=>{
 let out='LUT_3D_SIZE 17\n'
 for(let b=0;b<17;b++)for(let g=0;g<17;g++)for(let r=0;r<17;r++)out+=look([r/16,g/16,b/16]).map(v=>v.toFixed(6)).join(' ')+'\n'
 return out
}
const looks={
 // Strong enough to see, and with a curve after mixing the channels.
 'teal.cube':cube(c=>{const l=bend(light(c)),o=c.map(v=>l+(bend(v)-l)*.6);return [o[0]+.25*(l-.4),o[1],o[2]-.25*(l-.4)].map(clamp)}),
 'grey.cube':cube(c=>Array(3).fill(bend(light(c)))),
 'red.cube':cube(c=>[1,c[1]*.2,c[2]*.2]),
 'marked.cube':'\uFEFF'+cube(c=>c.map(v=>1-v))
}
async function test(){
 const child=spawn(process.execPath,['src/server/server.cjs','--test'],{cwd:root,env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
 let browser
 try{
  const url=await new Promise((ok,no)=>{child.stdout.once('data',d=>ok(String(d).trim()));child.once('exit',()=>no(Error('Server stopped')))})
  const origin=new URL(url).origin,file=name=>path.join(home,name)
  const ffmpeg=args=>execFileSync(tool('ffmpeg'),['-v','error','-y',...args],{windowsHide:true})
  const blocks=[[40,30,0x906050],[180,30,0x60a070],[320,30,0xd0d0c0],[460,30,0x404a58],[40,190,0xb08040],[180,190,0x705080],[320,190,0x808080],[460,190,0xe0b090]]
  const picture='color=c=0x506080:size=640x360:rate=30,'+blocks.map(([x,y,c])=>'drawbox=x='+x+':y='+y+':w=130:h=140:color=0x'+c.toString(16).padStart(6,'0')+':t=fill').join(',')
  ffmpeg(['-f','lavfi','-i',picture,'-t','4','-c:v','libx264','-pix_fmt','yuv420p',file('video.mp4')])
  ffmpeg(['-f','lavfi','-i',picture,'-frames:v','1',file('card.png')])
  for(const [name,text] of Object.entries(looks))fs.writeFileSync(file(name),text)
  const post=(route,body)=>fetch(url+route,{method:'POST',headers:{origin},body}),assets={}
  for(const name of ['video.mp4','card.png','grey.cube']){
   const reply=await post('import/'+name.split('.')[1],fs.readFileSync(file(name)))
   assert.ok(reply.ok,'import '+name)
   assets[name]={...await reply.json(),name,enabled:false}
  }
  const base={offset:0,speed:1,reverse:false,volume:1,muted:false,locked:false,hidden:false,x:.5,y:.5,scale:1,rotation:0,opacity:1,keys:[],fx:'',transition:'',brightness:0,contrast:1,saturation:1}
  const data=await (await fetch(url+'state')).json()
  data.assets=Object.values(assets)
  data.clips=[{id:assets['video.mp4'].id,start:0,end:4,title:'',volume:1,fx:'',lines:[]}]
  // A picture covers the video: the browser and FFmpeg read the colour of an untagged video slightly differently.
  data.layers=[{...base,uid:'card',kind:'image',id:assets['card.png'].id,at:0,duration:2},{...base,uid:'all',kind:'adjust',at:0,duration:2}]
  const saved=await post('save',JSON.stringify(data));assert.ok(saved.ok,await saved.text())

  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true})
  const page=await browser.newPage({viewport:{width:1366,height:768}})
  page.setDefaultTimeout(7000)
  const errors=[],asked=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(r.url().endsWith('.cube'))asked.push(r.url())})
  const ready=()=>page.waitForFunction(()=>document.querySelector('#projectSaved').textContent==='Đã lưu')
  const click=selector=>page.locator(selector).click({delay:120})
  await page.goto(url+'editor');await ready()
  await click('#multi');await page.waitForSelector('.lt-block[data-uid="all"]')
  await page.locator('#mlSeek').evaluate(el=>{el.value=1;el.dispatchEvent(new Event('input'))})
  const choose=uid=>page.locator('.lt-block[data-uid="'+uid+'"]').click({delay:120,position:{x:30,y:20}})
  const read=(input,extra=[])=>{
   ffmpeg([...extra,'-i',input,'-vf','scale=320:180:flags=area','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo',file('x.raw')])
   return fs.readFileSync(file('x.raw'))
  }
  const keep=(name,from,extra=[])=>{if(shots)ffmpeg([...extra,'-i',from,'-frames:v','1',path.join(shots,'lut-'+name+'.png')])}
  const seen=async name=>{
   await page.waitForTimeout(400)
   fs.writeFileSync(file('seen.png'),await page.locator('#mlFrame').screenshot({style:'.st-layer{visibility:hidden}'}))
   keep(name,file('seen.png'));return read(file('seen.png'))
  }
  const movie=path.join(home,'Projects','default.mp4')
  const draft=async name=>{
   await click('#mlPreview')
   await page.waitForFunction(()=>document.querySelector('#mlResult').open||!document.querySelector('.ml-main').inert,null,{timeout:60000})
   assert.ok(await page.locator('#mlResult').isVisible(),await page.textContent('#mlStatus'))
   await page.locator('#mlResult button').click()
   keep(name+'-export',movie,['-ss','1']);return read(movie,['-ss','1'])
  }
  const mean=(a,b)=>{let s=0;for(let i=0;i<a.length;i++)s+=Math.abs(a[i]-b[i]);return s/a.length}
  const pick=async name=>{
   const chooser=page.waitForEvent('filechooser')
   await click('#mlInspector button:text("Chọn LUT .cube")')
   await (await chooser).setFiles(file(name))
   await page.waitForFunction(name=>document.querySelector('#mlInspector').textContent.includes(name),name);await ready()
  }
  const panel=()=>page.textContent('#mlInspector')
  const plain=await seen('plain'),control=mean(plain,await draft('plain'))
  const report=(what,shown,made)=>console.log(what+': preview against export '+mean(shown,made).toFixed(2)+', without a LUT '+control.toFixed(2)+', effect of the LUT '+mean(plain,made).toFixed(2))

  // An adjustment layer: the whole frame, close to the table.
  await choose('all');await pick('teal.cube')
  let shown=await seen('adjust'),made=await draft('adjust')
  assert.ok(control<3,'control '+control)
  report('adjustment layer',shown,made)
  assert.ok(mean(plain,made)>12&&mean(shown,made)<control+3)
  assert.match(await panel(),/LUT khi xem nhanh là gần đúng/)
  assert.equal(await page.locator('#mlInspector [data-lut="failed"]').isVisible(),false,'no warning for a good table')
  // Together with the other colours, before and after it.
  await page.evaluate(()=>{const l=d.layers.find(l=>l.uid==='all');Object.assign(l,{brightness:.1,contrast:1.1,temperature:.5})})
  await page.locator('#mlSeek').evaluate(el=>{el.value=1.02;el.dispatchEvent(new Event('input'))})
  shown=await seen('adjust-more');made=await draft('adjust-more')
  report('with brightness, contrast and temperature',shown,made)
  assert.ok(mean(shown,made)<control+4)
  // Taking it away brings back the picture.
  await page.evaluate(()=>{const l=d.layers.find(l=>l.uid==='all');Object.assign(l,{brightness:0,contrast:1,temperature:0})})
  await click('#mlInspector button:text("Gỡ LUT")');await ready()
  assert.ok(mean(plain,await seen('removed'))<.5)

  // A picture layer: the table itself, on a canvas.
  await choose('card');await pick('teal.cube')
  await page.waitForSelector('#mlOverlay canvas.li-fx:visible')
  shown=await seen('picture');made=await draft('picture')
  report('picture layer',shown,made)
  assert.ok(mean(plain,made)>12&&mean(shown,made)<control+2)
  assert.equal(new Set(asked).size,asked.length,'each table is read once')

  // On a canvas that is there already, while paused: every change of the table shows.
  const corner=()=>page.locator('#mlOverlay canvas.li-fx').evaluate(c=>[...c.getContext('2d').getImageData(4,4,1,1).data].slice(0,3))
  await page.evaluate(()=>{d.layers.find(l=>l.uid==='card').temperature=.5})
  await pick('red.cube');await page.waitForTimeout(200)
  const red=await corner();assert.ok(red[0]>240&&red[1]<40,'red '+red)
  await pick('marked.cube');await page.waitForTimeout(200)
  const inverted=await corner();assert.ok(inverted[0]>inverted[2]+30,'a file with a byte order mark is inverted '+inverted)
  await click('#mlInspector button:text("Gỡ LUT")');await ready();await page.waitForTimeout(200)
  const bare=await corner();assert.ok(bare[2]>bare[0]+10,'without '+bare)
  await page.evaluate(()=>{delete d.layers.find(l=>l.uid==='card').temperature})
  // Something else than a LUT is refused before it is copied.
  const files=(await (await fetch(url+'state')).json()).assets.length,other=page.waitForEvent('filechooser')
  await click('#mlInspector button:text("Chọn LUT .cube")');await (await other).setFiles(file('video.mp4'))
  await page.waitForFunction(()=>document.querySelector('#mlInspector').textContent.includes('đuôi .cube'))
  assert.equal((await (await fetch(url+'state')).json()).assets.length,files)
  assert.equal((await post('import/cube','LUT_3D_SIZE 2\n0 0 0\n')).ok,false,'a broken table is refused')
  // A request that fails is made again, and playing media do not jump when the table arrives. A number that is being
  // typed stays.
  let tries=0
  await page.route('**/file/*.cube',async route=>{if(++tries===1)return route.abort();await new Promise(ok=>setTimeout(ok,300));return route.fulfill({status:200,body:'LUT_3D_SIZE 2\n0 0 0\n'})})
  const bad=page.waitForEvent('filechooser')
  await click('#mlInspector button:text("Chọn LUT .cube")');await (await bad).setFiles(file('red.cube'))
  // The first request comes after the panel was built for the new table.
  for(let i=0;i<100&&!tries;i++)await page.waitForTimeout(20)
  await ready()
  const field=page.locator('#mlInspector input[type=number]').first();await field.focus();await field.evaluate(x=>{x.mark=true;x.value='7'})
  await page.waitForFunction(()=>document.querySelector('#mlInspector [data-lut="failed"]')?.checkVisibility())
  assert.equal(tries,2);assert.deepEqual(await field.evaluate(x=>[x.mark,x.value]),[true,'7'],'the field was not built again')
  await page.unroute('**/file/*.cube')
  await field.blur();await choose('card')

  // A table that is no table: the preview stays as it was and the panel says so.
  await page.route('**/file/*.cube',route=>route.fulfill({status:200,body:'LUT_3D_SIZE 2\n0 0 0\n'}))
  await pick('grey.cube')
  await page.waitForFunction(()=>document.querySelector('#mlInspector [data-lut="failed"]')?.checkVisibility())
  assert.equal(await page.locator('#mlOverlay canvas.li-fx').count(),0)
  await page.unroute('**/file/*.cube')
  // A project that is opened with a LUT shows it without a click.
  await page.reload();await ready()
  await click('#multi');await page.waitForSelector('#mlOverlay canvas.li-fx',{state:'attached'})
  const pixel=await page.locator('#mlOverlay canvas.li-fx').evaluate(c=>[...c.getContext('2d').getImageData(4,4,1,1).data])
  assert.ok(Math.max(...pixel.slice(0,3))-Math.min(...pixel.slice(0,3))<=2,'grey after opening '+pixel)
  // During playback a large table arrives while a sound plays: the sound is not set back.
  await page.evaluate(()=>{
   const card=d.layers.find(l=>l.uid==='card')
   d.layers.push({...card,uid:'clip',kind:'video',id:d.assets.find(m=>m.name==='video.mp4').id,lut:undefined,at:0,duration:4,scale:.3})
   Object.assign(card,{at:1,duration:1})
  })
  let big='LUT_3D_SIZE 100\n';for(let i=0;i<100**3;i++)big+='0.5 0.25 0.125\n'
  const huge=await (await post('import/cube',big)).json()
  await page.evaluate(id=>{
   d.layers.find(l=>l.uid==='card').lut=id;d.layers.find(l=>l.uid==='all').lut=id;d.layers.find(l=>l.uid==='all').at=1
   window.jumps=[];const own=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'currentTime')
   Object.defineProperty(HTMLMediaElement.prototype,'currentTime',{get(){return own.get.call(this)},set(v){if(!this.paused)window.jumps.push([this.dataset.kind,v-own.get.call(this)]);own.set.call(this,v)}})
  },huge.id)
  await page.locator('#mlSeek').evaluate(el=>{el.value=.2;el.dispatchEvent(new Event('input'))});await page.waitForTimeout(500)
  await click('#mlPlay');await page.waitForTimeout(2600);await click('#mlPlay')
  const back=(await page.evaluate(()=>window.jumps)).filter(([kind,by])=>kind==='video'&&by<0)
  assert.deepEqual(back,[],'jumps back')
  assert.deepEqual(errors,[])
 }finally{
  await browser?.close()
  if(child.exitCode===null){const gone=new Promise(ok=>child.once('exit',ok));child.kill();await gone}
  fs.rmSync(home,{recursive:true,force:true,maxRetries:10,retryDelay:200})
 }
}
test().then(()=>console.log('LUT UI test passed'),e=>{console.error(e);process.exitCode=1})

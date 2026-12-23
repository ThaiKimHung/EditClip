'use strict'
// Version history and project templates in a real browser against the real service, on both pages.
// LUMA_TEST_SHOTS=<folder> also writes screenshots there.
const {tool}=require('../src/server/platform.cjs')
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn,execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'luma-projects-'))
const shots=process.env.LUMA_TEST_SHOTS

async function test(){
 const child=spawn(process.execPath,['src/server/server.cjs','--test'],{cwd:root,env:{...process.env,LUMACUT_TEST_HOME:home},windowsHide:true,stdio:['ignore','pipe','inherit']})
 let browser
 try{
  const url=await new Promise((ok,no)=>{child.stdout.once('data',d=>ok(String(d).trim()));child.once('exit',()=>no(Error('Server stopped')))})
  const origin=new URL(url).origin
  const file=name=>path.join(home,name)
  const ffmpeg=args=>execFileSync(tool('ffmpeg'),['-v','error',...args],{windowsHide:true})
  for(const [name,colour,seconds] of [['bien.mp4','blue',4],['nui.mp4','green',4],['ngan.mp4','yellow',1]])
   ffmpeg(['-f','lavfi','-i','color=c='+colour+':size=320x180:rate=25','-f','lavfi','-i','sine=frequency=500','-t',String(seconds),'-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac',file(name)])
  ffmpeg(['-f','lavfi','-i','color=c=red:size=100x100','-frames:v','1',file('logo.png')])
  const post=(route,body)=>fetch(url+route,{method:'POST',headers:{origin},body})
  const imported={}
  for(const name of ['bien.mp4','nui.mp4','logo.png']){
   const reply=await post('import/'+name.split('.')[1],fs.readFileSync(file(name)))
   assert.ok(reply.ok,'import '+name)
   imported[name]={...await reply.json(),name}
  }
  const state=async(id='default')=>(await fetch(url+'state?pid='+id)).json()
  const {'bien.mp4':sea,'nui.mp4':hill,'logo.png':logo}=imported
  const data=await state()
  data.name='Du lịch hè'
  data.assets=[sea,hill,{...logo,enabled:false}]
  data.clips=[{id:sea.id,start:0,end:2,title:'Biển',volume:1,fx:'',lines:[]},{id:hill.id,start:0,end:2,title:'',volume:1,fx:'warm',lines:[]},{id:sea.id,start:2,end:3,title:'',volume:1,fx:'',lines:[]}]
  data.layers=[{uid:'l',kind:'image',id:logo.id,at:0,duration:5,x:.85,y:.2,scale:.2,offset:0,speed:1,keys:[]},{uid:'t',kind:'text',text:'Theo dõi nhé',at:1,duration:3,x:.5,y:.8,scale:.08,offset:0,speed:1,keys:[]}]
  assert.ok((await post('save?pid=default',JSON.stringify(data))).ok)

  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true})
  const page=await browser.newPage({viewport:{width:1366,height:768}})
  page.setDefaultTimeout(7000)
  const errors=[],confirms=[]
  page.on('pageerror',e=>errors.push(e.message))
  let answer=true,typed=''
  page.on('dialog',d=>{confirms.push(d.message());return d.type()==='prompt'?d.accept(typed):answer?d.accept():d.dismiss()})
  const ready=()=>page.waitForFunction(()=>document.querySelector('#projectSaved').textContent==='Đã lưu')
  const click=target=>(typeof target==='string'?page.locator(target):target).click({delay:120})
  const shot=async name=>{if(shots)await page.screenshot({path:path.join(shots,name+'.png')})}
  const current=()=>new URL(page.url()).searchParams.get('pid')
  const focused=()=>page.evaluate(()=>document.activeElement?.getAttribute('aria-label')||document.activeElement?.textContent)
  const row=()=>page.locator('#projectPanel article.isCurrent')
  const versions=page.locator('#versionSheet article')

  // ---- Versions, in the editor.
  await page.goto(url+'editor?pid=default');await ready()
  await click('#openProjects')
  await click(row().getByRole('button',{name:'Phiên bản'}))
  await page.waitForSelector('#versionSheet[open]')
  assert.match(await page.textContent('#versionSheet section'),/Chưa có phiên bản/)
  await page.fill('#versionSheet input','Bản đầu tiên')
  await click('#versionSheet form button')
  await versions.first().waitFor()
  assert.match(await versions.first().textContent(),/Bản đầu tiên.*3 đoạn · 2 lớp · \d+ KB/s)
  assert.match(await page.textContent('#versionSheet [role=status]'),/Đã lưu phiên bản/)
  assert.equal(await focused(),'Lưu phiên bản','focus stays after saving')
  await click('#versionSheet form button')
  await page.waitForFunction(()=>/giống hệt/.test(document.querySelector('#versionSheet [role=status]').textContent))
  assert.equal(await versions.count(),1)
  await click('#versionSheet [aria-label="Đóng"]')
  await page.waitForSelector('#versionSheet',{state:'detached'})
  assert.equal(await focused(),'Phiên bản','closing returns to the button that opened it')

  // Break the project, save a second version, then bring the first one back.
  await click('#projectPanel .projectTop button')
  await click('#del');await ready()
  assert.equal((await state()).clips.length,2)
  await click('#openProjects')
  await click(row().getByRole('button',{name:'Phiên bản'}))
  await page.fill('#versionSheet input','Đã xóa một đoạn')
  await page.press('#versionSheet input','Enter')
  await page.waitForFunction(()=>document.querySelectorAll('#versionSheet article').length===2)
  await shot('versions')
  answer=false
  await click(versions.first().getByRole('button',{name:/^Xóa/}))
  assert.equal(await versions.count(),2,'declined')
  answer=true
  await click(versions.first().getByRole('button',{name:/^Xóa/}))
  await page.waitForFunction(()=>document.querySelectorAll('#versionSheet article').length===1)
  assert.match(confirms.at(-1),/Xóa phiên bản lúc/)
  assert.match(await focused(),/Khôi phục thành bản sao/,'focus moves to the next row')
  await click(versions.first().getByRole('button',{name:/^Khôi phục/}))
  await page.waitForURL(u=>u.searchParams.get('pid')!=='default');await ready()
  const copy=current()
  assert.equal((await state(copy)).clips.length,3)
  assert.match((await state(copy)).name,/^Du lịch hè \(bản /)
  assert.equal((await state()).clips.length,2)
  assert.equal(await page.locator('#track .clip').count(),3)

  // ---- Templates: saved from the restored copy, on the AI Clips page.
  await page.goto(url+'?pid='+copy);await ready()
  await click('#openProjects')
  assert.match(await page.textContent('#projectPanel .templates summary'),/Mẫu dự án/)
  await click(row().getByRole('button',{name:'Lưu làm mẫu'}))
  await page.waitForSelector('#templateSave[open]')
  const box=name=>page.locator('#templateSave').getByRole('checkbox',{name})
  assert.equal(await box('Giữ tiêu đề và chữ').isChecked(),true)
  assert.equal(await box('Giữ cả lớp phụ đề và giọng thu âm').isChecked(),false)
  await page.fill('#templateSave input:not([type=checkbox])','Vlog ba cảnh')
  await shot('template-save')
  await click('#templateSave form button')
  await page.waitForSelector('#templateSave',{state:'detached'})
  const template=page.locator('#projectPanel .templates article')
  await template.waitFor()
  assert.equal(await focused(),'Lưu làm mẫu')
  assert.match(await template.textContent(),/Vlog ba cảnh.*16:9 · 3 chỗ trống · 2 lớp · 5,0 giây/s)
  typed='Mẫu vlog'
  await click(template.getByRole('button',{name:'Đổi tên'}))
  await page.waitForFunction(()=>document.querySelector('#projectPanel .templates strong').textContent==='Mẫu vlog')
  assert.equal(await focused(),'Đổi tên','focus stays after renaming')
  await shot('templates')

  await click(template.getByRole('button',{name:/^Dùng mẫu/}))
  await page.waitForSelector('#templateUse[open]')
  const tiles=page.locator('#templateUse .choices button')
  const create=page.locator('#templateUse form>button')
  assert.equal(await tiles.count(),2)
  assert.ok(await create.isDisabled())
  await click(tiles.filter({hasText:'nui.mp4'}))
  assert.equal(await tiles.filter({hasText:'nui.mp4'}).getAttribute('aria-pressed'),'true')
  const slots=page.locator('#templateUse ol li')
  assert.equal(await slots.count(),1)
  await page.getByRole('radio',{name:/Dùng lại video/}).check()
  assert.equal(await slots.count(),3)
  const chooser=page.waitForEvent('filechooser')
  await click(page.getByRole('button',{name:'＋ Nhập video mới…'}))
  await (await chooser).setFiles(file('ngan.mp4'))
  await page.waitForFunction(()=>document.querySelectorAll('#templateUse .choices button').length===3&&!document.querySelector('#templateUse').inert)
  assert.match(await slots.nth(1).textContent(),/Chỗ 2 \(2,0 giây\): ngan\.mp4 · video ngắn hơn nên đoạn còn 1,0 giây/)
  assert.match(await slots.nth(2).textContent(),/Chỗ 3 \(1,0 giây\): nui\.mp4/)
  await page.fill('#templateUse form label input','Chuyến mới')
  await shot('template-use')
  await click(create)
  await page.waitForURL(u=>u.pathname.endsWith('/editor')&&u.searchParams.get('pid')!==copy);await ready()
  const made=await state(current())
  assert.equal(made.name,'Chuyến mới')
  assert.deepEqual(made.clips.map(c=>[made.assets.find(a=>a.id===c.id).name,Math.round(c.end)]),[['nui.mp4',2],['ngan.mp4',1],['nui.mp4',1]])
  assert.deepEqual(made.clips.map(c=>c.title),['Biển','',''])
  assert.deepEqual(made.layers.map(l=>[l.kind,l.duration]),[['image',4],['text',3]])
  assert.equal(await page.locator('#track .clip').count(),3)
  await shot('template-result')

  // The new project saves normally from the editor, without a version conflict.
  await page.fill('#project','Chuyến mới đã sửa');await page.locator('#project').blur();await ready()
  assert.equal((await state(current())).name,'Chuyến mới đã sửa')

  await click('#openProjects')
  await page.locator('#projectPanel .templates summary').click()
  await click(template.getByRole('button',{name:/^Xóa mẫu/}))
  await page.waitForFunction(()=>!document.querySelector('#projectPanel .templates article'))
  assert.match(await page.textContent('#projectPanel .templates'),/Chưa có mẫu nào/)

  // A draft or a JSON copy opens as a project of its own from AI Clips too.
  await page.goto(url+'?pid=default');await ready()
  await Promise.all([page.waitForURL(u=>u.searchParams.get('pid')!=='default'),page.evaluate(()=>{Projects.importCopy({...project,name:'Bản nháp'})})])
  await ready()
  assert.deepEqual([(await state(current())).name,(await state(current())).assets.length],['Bản nháp',3])
  assert.deepEqual(errors,[])
  console.log('OK: versions (save, delete, restore) and templates (save, rename, use, delete) on both pages')
 }finally{
  await browser?.close()
  if(child.exitCode===null){child.kill();await require('node:events').once(child,'exit')}
 }
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))

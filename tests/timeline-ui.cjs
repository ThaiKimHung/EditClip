'use strict'
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
async function test(){
 const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome',headless:true})
 try{
 const page=await browser.newPage({viewport:{width:1100,height:600}})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',route=>route.fulfill({body:'<div id="timeline"></div>',contentType:'text/html'}))
 await page.route('**/peaks/*',route=>route.fulfill({json:[.1,.3,.2,.8,.4]}))
 await page.goto('http://localhost/')
 for(const path of ['src/web/app.css','src/web/timeline.css'])await page.addStyleTag({path})
 for(const path of ['src/shared/motion.js','src/shared/moves.js','src/shared/ramp.js','src/shared/timeline.js','src/shared/edits.js'])await page.addScriptTag({path})
 await page.evaluate(()=>{
  const l={uid:'video',kind:'video',id:'demo',at:1,duration:6,offset:0}
  const state=window.state={selected:l.uid,time:3,layers:[l],duration:10,assets:[{name:'demo',id:'demo',len:12,a:true}],clips:[{id:'demo',start:0,end:10}]}
  const tl=LayerTimeline(document.querySelector('#timeline'),{get:()=>state,select:id=>{state.selected=id;tl.draw()},change:fn=>{fn(state.layers);tl.draw()},seek:t=>{state.time=t;tl.tick()}})
 })
 page.setDefaultTimeout(2500)
 await page.waitForSelector('.lt-active canvas')
 await page.click('button:text("Tách")')
 assert.equal(await page.locator('.lt-block').count(),3)
 await page.click('button:text("Nối")')
 assert.equal(await page.locator('.lt-block').count(),2)
 const box=await page.locator('.lt-active').boundingBox()
 async function drag(x,dx){
  await page.mouse.move(x,box.y+12);await page.mouse.down()
  await page.mouse.move(x+dx,box.y+12,{steps:6});await page.mouse.up()
 }
 await drag(box.x+10,95)
 assert.ok(await page.evaluate(()=>state.layers[0].at>1.9))
 const active=await page.locator('.lt-active').boundingBox()
 await drag(active.x+2,95)
 assert.ok(await page.evaluate(()=>state.layers[0].offset>.9))
 await page.click('[aria-label="Tắt tiếng"]')
 await page.click('[aria-label="Ẩn lớp"]')
 await page.click('[aria-label="Khóa"]')
 assert.ok(await page.evaluate(()=>state.layers.every(l=>l.locked&&l.hidden&&l.muted)))
 assert.deepEqual(errors,[])
 console.log('OK timeline controls, waveform, trim, drag, split and join')
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})

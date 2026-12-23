'use strict'
// The report of Kiem-tra.cmd: failures are named with their reason, and folders of the user stay out of it.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {execFileSync,spawnSync}=require('node:child_process')
const {clean,results,run,page,tail}=require('../src/server/check.cjs')

test('the result of a test file is read from what Node really prints',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'luma-check-test-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const run=code=>{
  const file=path.join(dir,'x.test.cjs');fs.writeFileSync(file,code)
  const env={...process.env};delete env.NODE_TEST_CONTEXT
  return results(spawnSync(process.execPath,['--test','--test-reporter=tap',file],{encoding:'utf8',env}).stdout)
 }
 const head="const test=require('node:test'),assert=require('node:assert/strict');"
 assert.deepEqual(run(head+"test('a',()=>{});test('b',()=>{});test('c',{skip:true},()=>{});test('d',{skip:'thiếu a.onnx, b.json'},()=>{});test('e',{skip:'thiếu a.onnx'},()=>{})"),{passed:2,failed:[],skipped:1,waiting:2,missing:['a.onnx','b.json']})
 const mixed=run(head+"test('good',()=>{});test('short',()=>{throw Error('off by 3')});test('long',()=>assert.deepEqual([1],[2]))")
 assert.equal(mixed.passed,1)
 assert.deepEqual(mixed.failed.map(x=>x.name),['short','long'])
 assert.equal(mixed.failed[0].error,'off by 3');assert.match(mixed.failed[1].error,/^Expected values/)
 // Printed text that looks like a result, a test inside a test and one that is still to be done count once or not at all.
 const odd=run(head+"console.log('# pass 99\\nnot ok 7 - printed');test('outer',async t=>{await t.test('inner',()=>{throw Error('here\\nnot ok 5 - quoted')})});test('later',{todo:true},()=>{throw Error('x')})")
 assert.deepEqual([odd.passed,odd.failed.map(x=>x.name)],[0,['inner']])
 const broken=run("require('not-there')")
 assert.deepEqual([broken.passed,broken.failed.length,broken.failed[0].name],[0,1,'x.test.cjs'])
 assert.match(broken.failed[0].error,/Cannot find module 'not-there'/)
})

test('folders of the user do not get into the report',()=>{
 const places=[['C:\\Luma Cut','[ứng dụng]'],['C:\\Users\\Lan Anh\\AppData\\Local\\Temp','[tạm]'],['C:\\Users\\Lan Anh','[cá nhân]']]
 for(const [text,want] of [
  ['at C:\\Luma Cut\\src\\a.cjs:3','at [ứng dụng]\\src\\a.cjs:3'],
  ['"c:\\\\Users\\\\Lan Anh\\\\AppData\\\\Local\\\\Temp\\\\x"','"[tạm]\\\\x"'],
  ['C:/Users/Lan Anh/Videos/a.mp4','[cá nhân]/Videos/a.mp4'],
  ['D:\\Users\\LANANH~1\\x and /Users/lan/y','[cá nhân]\\x and [cá nhân]/y'],
  ['open \\\\srv\\Users\\LanAnh\\a.mp4','open [cá nhân]\\a.mp4'],
  ["C:\\Users\\O'BRIE~1\\x",'[cá nhân]\\x'],
  ['C:\\Luma Cutter\\x','C:\\Luma Cutter\\x'],
  ['12 đạt, 0 lỗi','12 đạt, 0 lỗi']])assert.equal(clean(text,places,'zz9'),want)
 // The folder of the program can have any name, and letters with marks can be written in two ways.
 for(const name of ['LumaCut (1)','Lan Anh v1.0','a+b [c','x{2}$^|']){
  const dir='D:\\'+name
  assert.equal(clean('in '+dir+'\\src\\a.cjs and '+dir.replace(/\\/g,'/')+'/b',[[dir,'[ứng dụng]']],'zz9'),'in [ứng dụng]\\src\\a.cjs and [ứng dụng]/b')
 }
 assert.equal(clean('E:\\Nguyễn'.normalize('NFD')+'\\x',[['E:\\Nguyễn','[ứng dụng]']],'zz9'),'[ứng dụng]\\x')
 assert.equal(clean('of lan.anh, not lan.anhx',[],'lan.anh'),'of [tên], not lan.anhx')
 for(let n=300;n<420;n++){const said=tail('C:\\Users\\Lan Anh\\'+'x'.repeat(n));assert.ok(!/Lan|Anh/.test(said),said.slice(0,40))}
 assert.ok(!clean(os.homedir()+'/x').includes(path.basename(os.homedir())))
})

test('a damaged program, a browser that goes away and one that never answers end with a reason',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'luma-check-test-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:5}))
 const bad=path.join(dir,'bad.exe');fs.writeFileSync(bad,Buffer.from([0,1,2,3,250]));fs.chmodSync(bad,0o755)
 const result=await run(bad,[])
 assert.equal(result.code,-1);assert.ok(result.out)
 assert.equal((await run(path.join(dir,'none'),[])).code,-1)
 const late=await run(process.execPath,['-e','setInterval(()=>{},1000)'],{seconds:.5});assert.equal(late.late,true)
 // Node knows none of the options of a browser and stops.
 await assert.rejects(page(process.execPath,dir,30),/tắt ngay/)
 if(process.platform!=='win32'){
  const quiet=path.join(dir,'quiet');fs.writeFileSync(quiet,'#!/bin/sh\nexec sleep 60\n');fs.chmodSync(quiet,0o755)
  const start=Date.now()
  await assert.rejects(page(quiet,dir,3),/quá 3 giây/);assert.ok(Date.now()-start<8000)
 }
})

test('the words of the report stay readable whatever the user is called, and stopping twice leaves nothing',{skip:process.platform==='win32'&&'signals differ'},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'luma-check-test-')),root=path.join(dir,'app'),temp=path.join(dir,'temp'),home=path.join(dir,'Đạt')
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:5}))
 for(const x of [temp,home,path.join(root,'tests')])fs.mkdirSync(x,{recursive:true})
 fs.cpSync(path.join(__dirname,'../src'),path.join(root,'src'),{recursive:true})
 // A test that never ends and starts a program of its own.
 fs.writeFileSync(path.join(root,'tests','a.test.cjs'),"require('node:test')('x',()=>{require('node:child_process').spawn(process.execPath,['-e','setInterval(()=>{},1000)','luma-left-over'],{stdio:'ignore'});return new Promise(()=>setInterval(()=>{},1000))})")
 const env={...process.env,HOME:home,TMPDIR:temp};delete env.NODE_TEST_CONTEXT
 const child=require('node:child_process').spawn(process.execPath,[path.join(root,'src/server/check.cjs')],{env,stdio:['ignore','pipe','inherit']})
 let said='';child.stdout.setEncoding('utf8').on('data',x=>said+=x)
 const gone=new Promise(ok=>child.once('exit',ok)),running=()=>spawnSync('pgrep',['-f','luma-left-over'],{encoding:'utf8'}).stdout.trim()
 // The checks before the test files take minutes on a slow or busy computer.
 for(let i=0;i<4000&&child.exitCode===null&&!(said.includes('a.test.cjs')&&running());i++)await new Promise(ok=>setTimeout(ok,100))
 assert.ok(running(),said)
 child.kill('SIGINT');setTimeout(()=>child.kill('SIGINT'),5)
 assert.equal(await gone,130)
 const report=fs.readFileSync(path.join(root,'Bao-cao-kiem-tra.txt'),'utf8')
 assert.ok(report.includes('[ĐẠT]')&&!report.includes('[tên]')&&report.includes('bạn đã dừng giữa chừng'),report)
 assert.deepEqual(fs.readdirSync(temp).filter(x=>x.startsWith('luma-check-')),[])
 await new Promise(ok=>setTimeout(ok,300));assert.equal(running(),'')
})

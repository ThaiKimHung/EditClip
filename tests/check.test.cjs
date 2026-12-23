'use strict'
// The report of Kiem-tra.cmd: failures are named with their reason, and folders of the user stay out of it.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {execFileSync,spawnSync}=require('node:child_process')
const {clean,results}=require('../src/server/check.cjs')

test('the result of a test file is read from what Node really prints',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'luma-check-test-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const run=code=>{
  const file=path.join(dir,'x.test.cjs');fs.writeFileSync(file,code)
  const env={...process.env};delete env.NODE_TEST_CONTEXT
  return results(spawnSync(process.execPath,['--test','--test-reporter=tap',file],{encoding:'utf8',env}).stdout)
 }
 const head="const test=require('node:test'),assert=require('node:assert/strict');"
 assert.deepEqual(run(head+"test('a',()=>{});test('b',()=>{});test('c',{skip:true},()=>{})"),{passed:2,failed:[],skipped:1})
 const mixed=run(head+"test('good',()=>{});test('short',()=>{throw Error('off by 3')});test('long',()=>assert.deepEqual([1],[2]))")
 assert.equal(mixed.passed,1)
 assert.deepEqual(mixed.failed.map(x=>x.name),['short','long'])
 assert.equal(mixed.failed[0].error,'off by 3');assert.match(mixed.failed[1].error,/^Expected values/)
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
  ['12 đạt, 0 lỗi','12 đạt, 0 lỗi']])assert.equal(clean(text,places),want)
 assert.ok(!clean(os.homedir()+'/x').includes(path.basename(os.homedir())))
})

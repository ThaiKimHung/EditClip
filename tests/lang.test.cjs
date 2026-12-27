'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const Lang=require('../src/web/lang.js'),strings=require('./lang-strings.cjs')
const web=path.join(__dirname,'../src/web'),files=fs.readdirSync(web).filter(f=>/^en-.*\.js$/.test(f))
const all={}
for(const f of files)Function('Lang',fs.readFileSync(path.join(web,f),'utf8'))({add:words=>Object.assign(all,words)})

test('every Vietnamese text of the interface has an English one',()=>{
 const missing=[...strings()].filter(([key])=>!Object.hasOwn(all,key))
 assert.deepEqual(missing.map(([key,file])=>file+': '+key),[],'add these to an en-*.js file')
 // A key that is not in the form that is looked up would never be found.
 for(const [key,english] of Object.entries(all)){
  if(!key.startsWith('⋯'))assert.equal(Lang.key(key),key)
  assert.ok(english.trim(),key)
  assert.ok(!Lang.vietnamese.test(english.replace(/“[^”]*”/g,'')),key+' → '+english)
 }
 assert.match(fs.readFileSync(path.join(web,'lang.js'),'utf8'),new RegExp("files=\\['"+['en-editor.js','en-layers.js','en-studio.js','en-server.js'].join("','")+"'\\]"))
 assert.deepEqual(files.sort(),['en-editor.js','en-layers.js','en-server.js','en-studio.js'])
})

test('texts put together from pieces, names and numbers are translated piece by piece',()=>{
 const t=Lang.translator({'lớp':'layers','Đã xóa':'Deleted','Đã xóa lớp':'Deleted the layer','Không':'None','Cao':'High','a.b':'x','Đã dùng “':'Used “','cho':'for','p và tiếng':'p and sound'})
 assert.equal(t('＋ Đã xóa lớp …'),'＋ Deleted the layer …')
 assert.equal(t('Đã xóa 3 lớp • phim.mp4'),'Deleted 3 layers • phim.mp4')
 assert.equal(t('Không'),'None')
 assert.equal(t('Khônga lớpb'),'Khônga lớpb','only whole words')
 assert.equal(t('Cao'),'High','a text without marks is translated as a whole')
 assert.equal(t('Cao Bang.mp4'),'Cao Bang.mp4')
 assert.equal(t('Không lớp.mp4',true),'Không lớp.mp4','names stay where names are shown')
 assert.equal(t('Không',true),'None')
 assert.equal(t('Đã xóa'.normalize('NFD')),'Deleted')
 assert.equal(t('Bỏ đã xóa'),'Bỏ deleted')
 assert.equal(t('Đã dùng “Mưa” cho 3 lớp.'),'Used “Mưa” for 3 layers.')
 assert.equal(t('Đã xóa 1 lớp, 11 lớp'),'Deleted 1 layer, 11 layers')
 assert.equal(t('Video 1080p và tiếng'),'Video 1080p and sound')
})

test('names of the person stay inside messages, and a name that is a text of the interface does not hide it',()=>{
 const t=Lang.translator({'Đang nhập':'Importing','Nhạc nền':'Background music','lớp':'layers','Dự án mới':'New project','Đã xóa kênh':'Deleted channel','đoạn':'clips'})
 assert.equal(t('Đang nhập Nhạc nền 2.mp4'),'Importing Background music 2.mp4')
 t.own(['Nhạc nền 2.mp4','Dự án mới','a',null,undefined,'Lớp học'.normalize('NFD')])
 assert.equal(t('Đang nhập Nhạc nền 2.mp4'),'Importing Nhạc nền 2.mp4')
 assert.equal(t('Đã xóa kênh Lớp học · 3 lớp'),'Deleted channel Lớp học · 3 layers')
 assert.equal(t('Dự án mới'),'New project')
 assert.equal(t('3 lớp'),'3 layers')
 t.own([])
 assert.equal(t('Đang nhập Nhạc nền 2.mp4'),'Importing Background music 2.mp4')
})

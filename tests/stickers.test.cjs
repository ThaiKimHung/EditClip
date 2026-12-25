'use strict'
// Stickers: every drawing is a sound SVG file of even size, data from a project is checked, and a layer made from one
// keeps or loses its mark when it is copied, saved in a template or given another source.
const test=require('node:test'),assert=require('node:assert/strict')
const Stickers=require('../src/shared/stickers.js'),Edits=require('../src/shared/edits.js'),Template=require('../src/shared/template.js')
const all=Object.values(Stickers.groups).flatMap(Object.entries)

test('every sticker has a name, a colour and a drawing that is closed and even in size',()=>{
 assert.ok(all.length>=50);assert.equal(new Set(all.map(([id])=>id)).size,all.length)
 assert.equal(new Set(all.map(([,s])=>s.name)).size,all.length)
 for(const [id,s] of all)for(const color of [undefined,'#000000','#FFFFFF']){
  const made=Stickers.svg(id,color)
  assert.ok(s.name&&/^#[0-9a-f]{6}$/.test(s.color),id)
  assert.ok(made.w%2===0&&made.h%2===0&&Math.max(made.w,made.h)===1000,id+' '+made.w+'x'+made.h)
  assert.ok(Math.abs(made.w/made.h/((s.w||100)/(s.h||100))-1)<.02,id)
  assert.ok(!/undefined|NaN|null|url\(|href|script/i.test(made.svg),id+' '+made.svg)
  const open=[]
  for(const [,end,name,self] of made.svg.matchAll(/<(\/?)([a-z]+)[^>]*?(\/?)>/g)){if(end)assert.equal(open.pop(),name,id);else if(!self)open.push(name)}
  assert.deepEqual(open,[],id)
 }
 assert.throws(()=>Stickers.svg('constructor'),/Không có/)
})

test('what a project says about a sticker is checked',()=>{
 assert.deepEqual(Stickers.clean({id:'arrow',color:'#ABCDEF'}),{id:'arrow',color:'#abcdef'})
 assert.equal(Stickers.clean({id:'arrow',color:'"/><script>'}).color,Stickers.get('arrow').color)
 for(const bad of [undefined,null,'arrow',{},{id:'toString'},{id:['arrow']}])assert.equal(Stickers.clean(bad),null)
})

test('a sticker stays one through copies and templates, not through a new source or a pasted look',()=>{
 const id='00000000-0000-4000-8000-000000000001.png',video='00000000-0000-4000-8000-000000000002.mp4'
 const l={uid:'a',kind:'image',id,at:0,duration:2,offset:0,x:.5,y:.5,scale:.2,rotation:0,opacity:1,keys:[],sticker:{id:'arrow',color:'#ff3b30'}}
 let n=0
 assert.deepEqual(Edits.duplicate([l],new Set(['a']),9,()=>'n'+n++).layers[1].sticker,l.sticker)
 assert.equal('sticker' in Edits.replaceSource(l,{id,image:true,len:5}),false)
 const photo={...l,uid:'b',id:'x.png',opacity:1};delete photo.sticker
 const [same,pasted]=Edits.pasteLook([l,photo],new Set(['b']),{...l,opacity:.4})
 assert.deepEqual([same.sticker,'sticker' in pasted,pasted.opacity],[l.sticker,false,.4])
 assert.deepEqual(Edits.pasteLook([l],new Set(['a']),{...photo,opacity:.3})[0].sticker,l.sticker)
 const made=Template.fromProject({clips:[{id:video,start:0,end:3,volume:1,lines:[]}],layers:[l],assets:[{id,name:'Mũi tên',image:true,video:true,len:5},{id:video,name:'v',len:3,video:true}],opt:{ratio:'16:9'}})
 assert.deepEqual(made.layers[0].sticker,l.sticker)
 // The file is known as that sticker, so using it again makes no second file. Other data is not trusted.
 const named=sticker=>Template.fromProject({clips:[{id:video,start:0,end:3,volume:1,lines:[]}],layers:[l],assets:[{id,name:'Mũi tên',image:true,video:true,len:5,sticker},{id:video,name:'v',len:3,video:true}],opt:{ratio:'16:9'}}).assets.find(m=>m.id===id).sticker
 assert.equal(named('arrow#ff3b30'),'arrow#ff3b30')
 for(const bad of ['arrow','<b>#ff3b30',7,'x'.repeat(60)+'#ff3b30'])assert.equal(named(bad),undefined)
})

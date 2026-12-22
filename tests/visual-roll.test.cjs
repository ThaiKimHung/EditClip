'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {randomUUID}=require('node:crypto'),Auto=require('../src/shared/auto.js'),{enrich}=require('../src/server/visual-roll.cjs')
test('offline frame analysis selects the matching source and in-point without filenames',async t=>{
 const home=process.env.LUMACUT_TEST_HOME=fs.mkdtempSync(path.join(os.tmpdir(),'luma-roll-'))
 t.after(()=>fs.rmSync(home,{recursive:true,force:true,maxRetries:3}))
 const {media,ff,task}=require('../src/server/engine.cjs')
 const rolls=['red','blue'].map(()=>({id:randomUUID()+'.mp4',name:'unknown.mp4',len:8}))
 for(const [i,color] of ['red','blue'].entries())await ff(['-f','lavfi','-i','color=c=black:size=320x180:rate=15:duration=8','-vf',"drawbox=color="+color+":t=fill:enable='gte(t,5)'",'-c:v','libx264',media(rolls[i].id)])
 const opt={rolls,roll:true,rollSec:2}
 const c={id:'main',start:0,end:10,lines:[{s:3,e:5,t:'Tôi thích màu xanh dương.'}]}
 await enrich([c],opt,home,{}, {media,ff})
 const r=Auto.plan(c,opt).rolls[0]
 assert.equal(r.id,rolls[1].id);assert.equal(r.visual,'màu xanh lam')
 assert.ok(r.offset>=5&&r.offset<=6)
 const clip=Auto.clip(c,opt,'A')
 assert.deepEqual(Auto.plan(clip,clip.auto).rolls,[r])
 const base=randomUUID()+'.mp4'
 await ff(['-f','lavfi','-i','color=c=white:size=320x180:duration=10','-c:v','libx264',media(base)])
 await task({mode:'preview',clips:[{...clip,id:base}],opt:{ratio:'16:9'}},{gpu:false})
 await ff(['-ss','4','-i','Preview.mp4','-vf','crop=8:8','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','sample.raw'],home)
 const [red,green,blue]=fs.readFileSync(path.join(home,'sample.raw'))
 assert.ok(red<50&&green<50&&blue>200)
 const next={...c,visualRolls:null}
 await enrich([next],opt,home,{}, {media,ff:()=>assert.fail('cache miss')})
 assert.deepEqual(next.visualRolls,c.visualRolls)
 await assert.rejects(enrich([c],opt,home,{cancel:true},{media,ff}),/Đã hủy/)
})
test('Vietnamese concept beats an unrelated filename, then falls back when disabled',()=>{
 const opt={roll:true,rolls:[{id:'a',name:'sáng.mp4',len:4},{id:'b',name:'2.mp4',len:4}]}
 const c={start:0,end:8,lines:[{s:0,e:4,t:'Sáng nay uống cà phê'}],visualRolls:[{id:'b',offset:2,labels:[{text:'cà phê',terms:['cà phê','coffee'],confidence:.54}]}]}
 assert.equal(Auto.plan(c,opt).rolls[0].id,'b')
 delete c.visualRolls
 assert.equal(Auto.plan(c,opt).rolls[0].id,'a')
 assert.deepEqual(Auto.plan(c,{...opt,roll:false}).rolls,[])
})

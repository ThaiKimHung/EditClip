'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const Edits=require('../src/shared/edits.js'),{compatible,join}=require('../src/shared/timeline.js')

const layer=(uid,at,duration,more)=>({uid,kind:'image',id:'a',at,duration,offset:0,locked:false,...more})
const counter=()=>{let n=0;return ()=>'new'+ ++n}
const teams=layers=>[...Edits.groups(layers).values()]
const of=(layers,uid)=>layers.find(l=>l.uid===uid)

test('a group needs two members and a valid id',()=>{
 const layers=[layer('a',0,1,{group:'g'}),layer('b',0,1,{group:'g'}),layer('c',0,1,{group:'alone'}),
  layer('d',0,1,{group:'bad id!'}),layer('e',0,1,{group:'bad id!'}),layer('f',0,1,{group:{}})]
 assert.deepEqual(teams(layers),[['a','b']])
 assert.deepEqual(Edits.members(layers,'a'),['a','b'])
 assert.deepEqual(Edits.members(layers,'c'),['c'])
 assert.deepEqual([...Edits.expand(layers,['b','c'])],['a','b','c'])
 assert.deepEqual(Edits.tidy(layers).map(l=>l.group),['g','g',undefined,undefined,undefined,undefined])
 assert.equal(layers[2].group,'alone','the input is left alone')
})

test('grouping and ungrouping skip locked layers and report when nothing changes',()=>{
 const layers=[layer('a',0,1),layer('b',0,1),layer('c',0,1,{locked:true})]
 const grouped=Edits.group(layers,new Set(['a','b','c']),counter())
 assert.deepEqual(teams(grouped),[['a','b']])
 assert.equal(Edits.group(grouped,new Set(['a','b','c']),counter()),grouped,'already a group')
 assert.equal(Edits.group(layers,new Set(['a','c']),counter()),layers,'one unlocked layer is no group')
 assert.deepEqual(teams(Edits.ungroup(grouped,new Set(['a']))),[],'one member left is no group')
 assert.equal(of(Edits.ungroup(grouped,new Set(['a'])),'b').group,undefined)
 assert.equal(Edits.ungroup(layers,new Set(['a'])),layers)
})

test('copies of a group form a new group and a lone copy none',()=>{
 const layers=[layer('a',0,1,{group:'g'}),layer('b',1,1,{group:'g'}),layer('c',2,1)]
 const pasted=Edits.paste(layers.slice(0,2),4,10,counter())
 assert.equal(pasted[0].group,pasted[1].group)
 assert.notEqual(pasted[0].group,'g')
 assert.equal(Edits.paste([layers[0]],4,10,counter())[0].group,undefined)
 const twice=Edits.duplicate(layers,new Set(['a','b']),10,counter())
 assert.equal(teams(twice.layers).length,2)
 assert.equal(Edits.duplicate(layers,new Set(['a']),10,counter()).layers.at(-1).group,undefined)
 // A member that no longer fits before the end leaves a lone copy.
 assert.equal(Edits.paste(layers.slice(0,2),9.5,10,counter())[0].group,undefined)
})

test('splitting a selected group gives the right pieces and the later members a new group',()=>{
 const layers=[layer('a',0,4,{group:'g'}),layer('b',1,4,{group:'g'}),layer('early',0,1,{group:'g'}),layer('late',3,1,{group:'g'}),
  layer('locked',0,4,{group:'g',locked:true})]
 const all=new Set(layers.map(l=>l.uid)),out=Edits.split(layers,all,2,counter())
 const right=out.layers.filter(l=>out.made.includes(l.uid))
 assert.equal(right.length,2)
 const fresh=right[0].group
 assert.notEqual(fresh,'g')
 assert.deepEqual(Edits.groups(out.layers).get(fresh).sort(),[...out.made,'late'].sort())
 assert.deepEqual(Edits.groups(out.layers).get('g'),['a','b','early','locked'])
 // With nothing selected every group under the playhead splits the same way.
 assert.equal(teams(Edits.split(layers,new Set(),2,counter()).layers).length,2)
})

test('splitting one selected member keeps both pieces in the group',()=>{
 const layers=[layer('a',0,4,{group:'g'}),layer('b',0,4,{group:'g'})]
 const out=Edits.split(layers,new Set(['a']),2,counter())
 assert.deepEqual(teams(out.layers),[['a',out.made[0],'b']])
})

test('deleting leaves locked members, and a single survivor is no group',()=>{
 const layers=[layer('a',0,1,{group:'g'}),layer('b',0,1,{group:'g',locked:true})]
 const rest=Edits.remove(layers,new Set(['a','b']))
 assert.deepEqual(rest.map(l=>[l.uid,l.group]),[['b',undefined]])
})

test('pasting a look never changes membership, and pieces of a split group can be joined',()=>{
 const layers=[layer('a',0,2,{group:'g',opacity:1}),layer('b',0,2,{group:'g'})]
 const styled=Edits.pasteLook(layers,new Set(['a']),layer('s',0,2,{group:'other',opacity:.3}))
 assert.deepEqual([styled[0].group,styled[0].opacity],['g',.3])
 const left=layer('l',0,1,{group:'g'}),right=layer('r',1,1,{group:'h'})
 assert.ok(compatible(left,right))
 assert.equal(join(left,right).group,'g')
})

test('adjustment layers are a family of their own and pass through every timeline edit',()=>{
 const adjust={uid:'x',kind:'adjust',at:0,duration:4,opacity:.5,brightness:.2,keys:[{t:0,opacity:0},{t:4,opacity:1}]}
 assert.equal(Edits.family(adjust),'adjust')
 const picture=layer('p',0,4,{brightness:0})
 assert.equal(Edits.pasteLook([picture],new Set(['p']),adjust)[0],picture)
 const two=Edits.split([adjust],new Set(['x']),2,counter()).layers
 assert.deepEqual(two.map(l=>[l.at,l.duration,l.offset]),[[0,2,undefined],[2,2,undefined]])
 assert.equal(two[1].keys[0].opacity,.5)
 assert.ok(compatible(two[0],two[1]))
 assert.equal(join(two[0],two[1]).duration,4)
 assert.equal(Edits.trim([adjust],new Set(),1,'left')[0].at,1)
 assert.equal(Edits.move([adjust],new Set(['x']),1,10)[0].at,1)
})

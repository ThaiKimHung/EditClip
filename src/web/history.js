'use strict'
// Undo and redo for both editors. A step keeps the project as text, and text that did not change is shared
// between steps, so large unchanged data is stored once.
;(()=>{
 // Not edits: undo and redo keep their current value. The server owns the underscored ones.
 // The other timelines of the project are not part of a step, see timelines.js.
 const kept=['name','output','_revision','_export','_save','timeline','timelines']
 const same=(a,b)=>{
  const keys=Object.keys(a)
  return keys.length===Object.keys(b).length&&keys.every(k=>{
   const x=a[k],y=b[k]
   return Array.isArray(x)?Array.isArray(y)&&x.length===y.length&&x.every((v,i)=>v===y[i]):x===y
  })
 }
 function EditHistory(limit=200){
  let past=[],future=[],dropped=[],pool=new Map(),group,stamp=0
  const listeners=[],notify=()=>listeners.forEach(fn=>fn())
  function take(data,index){
   const next=new Map()
   const text=value=>{
    const s=JSON.stringify(value),shared=pool.get(s)??s
    next.set(shared,shared)
    return shared
   }
   const values={}
   for(const [key,value] of Object.entries(data)){
    if(!kept.includes(key)&&value!==undefined)values[key]=Array.isArray(value)?value.map(text):text(value)
   }
   pool=next
   return {values,index}
  }
  function build(step,current){
   const data={}
   for(const [key,value] of Object.entries(step.values))data[key]=Array.isArray(value)?value.map(v=>JSON.parse(v)):JSON.parse(value)
   for(const key of kept)if(key in current)data[key]=current[key]
   return [data,step.index]
  }
  return {
   get length(){return past.length},
   get redoLength(){return future.length},
   listen(fn){listeners.push(fn)},
   // Forgets every step, when another timeline is opened: undo must not bring one into another.
   clear(){past=[];future=[];dropped=[];pool=new Map();group=undefined;notify()},
   // Call before a change. Calls with the same tag in quick succession make one step.
   push(data,index,tag){
    const now=Date.now()
    if(tag&&tag===group&&now-stamp<1000){stamp=now;return false}
    group=tag;stamp=now
    past.push(take(data,index))
    if(past.length>limit)past.shift()
    dropped=future;future=[]
    notify()
    return true
   },
   // Call after the change that followed a push: forgets the step when nothing changed.
   settle(data,index){
    if(!past.length||!same(past.at(-1).values,take(data,index).values))return true
    past.pop();future=dropped;group=undefined
    notify()
    return false
   },
   undo(data,index){
    const current=take(data,index)
    group=undefined
    while(past.length&&same(past.at(-1).values,current.values))past.pop()
    const step=past.pop()
    if(step)future.push(current)
    notify()
    return step?build(step,data):null
   },
   redo(data,index){
    const step=future.pop()
    group=undefined
    if(step)past.push(take(data,index))
    notify()
    return step?build(step,data):null
   }
  }
 }
 if(typeof module!=='undefined'){module.exports=EditHistory;return}
 window.EditHistory=EditHistory
 // The simple editor. The layer window handles its own keys.
 const undo=document.getElementById('undo')
 const redo=document.createElement('button')
 redo.id='redo';redo.type='button';redo.textContent='↷';redo.disabled=true
 undo.title='Hoàn tác (Ctrl/⌘ Z)';undo.setAttribute('aria-label','Hoàn tác')
 redo.title='Làm lại (Ctrl/⌘ Shift Z)';redo.setAttribute('aria-label','Làm lại')
 undo.after(redo)
 const mac=/Mac|iPhone|iPad/.test(navigator.platform)
 document.addEventListener('keydown',e=>{
  if(!(mac?e.metaKey:e.ctrlKey)||e.altKey||document.querySelector('dialog[open]'))return
  if(e.target.closest('textarea,select,[contenteditable],input:not([type=range]):not([type=checkbox])'))return
  const button=e.code==='KeyZ'?e.shiftKey?redo:undo:e.code==='KeyY'?redo:null
  if(!button)return
  e.preventDefault()
  button.click()
 })
})()

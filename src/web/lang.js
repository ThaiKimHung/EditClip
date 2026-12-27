'use strict'
// The interface in English. Texts are written in Vietnamese in the code and put together from pieces, names and numbers,
// so what a page shows is translated piece by piece, the longest known piece first (en-*.js). Names of files and projects
// and the words of the videos stay as they are.
;(()=>{
 const vietnamese=/[ăâđêôơưàáãèéìíòóõùúýĩũ\u1ea0-\u1ef9]/i
 // A piece without the signs and spaces around it.
 const key=s=>s.normalize('NFC').replace(/\s+/g,' ').replace(/^[^\p{L}\p{N}“"]+/u,'').replace(/[\s(:·•–|-]+$/u,'')
 const escape=s=>s.replace(/[.*+?^${}()|[\]\\\/]/g,'\\$&')
 function translator(words){
  const map=new Map(Object.entries(words)),known=new Map(),small=x=>x[0].toLowerCase()+x.slice(1)
  // Labels are also used inside sentences.
  for(const [k,v] of Object.entries(words))if(!map.has(small(k)))map.set(small(k),small(v))
  // Only whole words, but a piece may follow a number ("1080p, VP9") and one that ends in a quote is followed by a name.
  const pieces=new RegExp('(?<!\\p{L})(?:'+[...map.keys()].sort((a,b)=>b.length-a.length).map(k=>escape(k)+(/[\p{L}\p{N}]$/u.test(k)?'(?![\\p{L}\\p{N}])':'')).join('|')+')','gu')
  let names=null,signed=''
  // Files, projects and the like that messages name are left out. One that is also a text of the interface is not kept.
  const own=list=>{
   const kept=[...new Set(list.filter(x=>typeof x==='string').map(x=>x.normalize('NFC').trim()))].filter(x=>x.length>1&&vietnamese.test(x)&&!map.has(x)&&!map.has(key(x))).sort((a,b)=>b.length-a.length)
   if(signed===(signed=kept.join('\n')))return
   known.clear()
   names=kept.length?new RegExp('((?<![\\p{L}\\p{N}])(?:'+kept.map(escape).join('|')+')(?![\\p{L}\\p{N}]))','u'):null
  }
  // whole: only a text that is known as a whole, for places that also show names.
  const translate=(s,whole)=>{
   const id=(whole?'1':'0')+s
   // At the end, "1 clips" becomes "1 clip".
   if(!known.has(id)){
    if(known.size>5000)known.clear()
    const plain=s.normalize('NFC'),k=key(plain)
    known.set(id,map.has(plain)?map.get(plain):map.has(k)?plain.replace(/\s+/g,m=>m.includes('\n')?m:' ').replace(k,()=>map.get(k)):!whole&&names?.test(plain)?plain.split(names).map((x,i)=>i%2?x:translate(x)).join(''):whole||!vietnamese.test(plain)?s:plain.replace(pieces,m=>map.get(m)).replace(/(?<![\d.,:])1 ([a-z]+[^s\W])s\b/g,'1 $1'))
   }
   return known.get(id)
  }
  return Object.assign(translate,{own})
 }
 if(typeof module!=='undefined'){module.exports={vietnamese,key,translator};return}
 let english=false
 try{english=localStorage.getItem('lumacut.lang')==='en'}catch{}
 const api=window.Lang={english,t:s=>s,add(words){Object.assign(all,words)},
  // Scripts say which names of the person their texts may hold; a file is added while it is brought in.
  own(source){sources.push(source)},
  names:d=>[d.name,...[d.assets,d.timelines,[d.timeline]].flatMap(rows=>(rows||[]).map(x=>x?.name)),...(d.markers||[]).map(x=>x?.label),...(d.clips||[]).map(x=>x?.title),...(d.studio?.items||[]).flatMap(x=>[x?.title,x?.topic,...(x?.choices||[])])]},all={},sources=[]
 const files=['en-editor.js','en-layers.js','en-studio.js','en-server.js']
 // Words of the person who edits, and what is drawn into the video.
 const own='[translate=no],script,style,svg,#mlOverlay,#subtitle,#headline,#mlCaption,#mlTitle,.tr-u:not(.tr-pause),.moment>span,#cards strong,#contextInfo>strong,#duCaption'
 // Places that show names beside texts of the interface.
 const named='[data-names],.lt-block,#library,#music,#mlAsset,#projectName'
 const attributes=['title','aria-label','placeholder','alt','label','aria-valuetext']
 const done=new WeakMap()
 function write(node,name,value,set){
  const last=done.get(node)||{}
  if(!value||last[name]===value)return
  const element=node.nodeType===1?node:node.parentElement
  if(!element||element.closest(own))return
  // There a tooltip is a list of names and texts: "Ảnh: red.png, 0:00.00 đến 0:03.00".
  const next=!element.closest(named)?api.t(value):name?value.split(/(: |, | · | đến )/).map(x=>api.t(x,true)).join(''):api.t(value,true)
  last[name]=next;done.set(node,last)
  if(next!==value)set(next)
 }
 function translate(root){
  if(root.nodeType===3)return write(root,'',root.data,x=>root.data=x)
  if(root.nodeType!==1||root.matches(own))return
  for(const name of attributes)if(root.hasAttribute(name))write(root,name,root.getAttribute(name),x=>root.setAttribute(name,x))
  for(const child of root.childNodes)translate(child)
 }
 // The button is on every page. The page is loaded again, so what was edited has to be saved first.
 addEventListener('DOMContentLoaded',()=>{
  const button=document.getElementById('language')
  if(!button)return
  button.textContent=english?'Tiếng Việt':'English';button.lang=english?'vi':'en'
  button.onclick=async()=>{
   // Neither is a property of window, and a page may stop before it has them.
   if(typeof busy!=='undefined'&&busy)return alert('Chờ tác vụ hiện tại hoàn tất.')
   if(typeof Projects!=='undefined'&&!await Projects.flush())return alert('Chưa lưu được dự án.')
   try{localStorage.setItem('lumacut.lang',english?'vi':'en')}catch{return}
   location.reload()
  }
 })
 if(!english)return
 document.documentElement.lang='en'
 for(const file of files)document.write('<script src="'+file+'"><\/script>')
 addEventListener('DOMContentLoaded',()=>{
  const text=translator(all),names=()=>text.own(sources.flatMap(source=>source()))
  api.t=text
  for(const name of ['alert','confirm','prompt']){
   const ask=window[name].bind(window)
   window[name]=(x,...rest)=>{names();return ask(text(String(x??'')),...rest)}
  }
  names()
  document.title=api.t(document.title)
  translate(document.body)
  new MutationObserver(list=>{
   names()
   for(const m of list){
    if(m.type==='attributes')write(m.target,m.attributeName,m.target.getAttribute(m.attributeName),x=>m.target.setAttribute(m.attributeName,x))
    else if(m.type==='characterData')translate(m.target)
    else m.addedNodes.forEach(translate)
   }
  }).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:attributes})
 })
})()

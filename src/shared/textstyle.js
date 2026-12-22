'use strict'
// Appearance of text layers. paint() is the browser preview of src/server/layers/text.cjs.
;(()=>{
 function paint(node,l,t,p,box){
  if(node.textContent!==l.text)node.textContent=l.text||''
  node.style.fontSize=box.height*p.scale+'px'
 }
 const api={paint}
 if(typeof module!=='undefined')module.exports=api;else window.TextStyle=api
})()

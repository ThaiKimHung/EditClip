'use strict'
// Colour, shape and compositing of picture layers. paint() is the browser preview of what
// src/server/layers/visual.cjs renders; every option must be handled in both.
;(()=>{
 const presets={
  '':{label:'Gốc'},
  mono:{label:'Đen trắng',css:'grayscale(1)',ff:'hue=s=0'},
  warm:{label:'Nắng ấm',css:'sepia(.3) saturate(1.1)',ff:'colorbalance=rs=.12:bs=-.1'},
  bold:{label:'Rực rỡ',css:'saturate(1.35) contrast(1.1)',ff:'eq=saturation=1.35:contrast=1.1'}
 }
 const preset=id=>presets[Object.hasOwn(presets,id||'')?id||'':'']
 // p is the animated pose, box the preview size in pixels.
 function paint(node,l,t,p,box){
  const style=node.style
  style.width=p.scale*100+'%'
  style.filter=[preset(l.fx).css||'','brightness('+(1+(l.brightness||0))+')','contrast('+(l.contrast??1)+')','saturate('+(l.saturation??1)+')'].join(' ').trim()
 }
 const api={presets,preset,paint}
 if(typeof module!=='undefined')module.exports=api;else window.Look=api
})()

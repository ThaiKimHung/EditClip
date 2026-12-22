'use strict'
// Loudness of a sound over time. gain() is used by the preview; src/server/layers/sound.cjs renders it.
;(()=>{
 const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
 const gain=(l,t)=>clamp(l.volume??1,0,2)
 const api={gain}
 if(typeof module!=='undefined')module.exports=api;else window.Sound=api
})()

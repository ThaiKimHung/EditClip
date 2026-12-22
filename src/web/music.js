'use strict'
// Fade and ducking of the background music, and the loudness of the exported video.
;(()=>{
 const host=$('musicOptions')
 host.innerHTML=`<label>Mờ dần ở đầu và cuối video (giây)<input id="mxFade" type="number" min="0" max="10" step=".5"></label>
<label for="mxDuck">Nhỏ nhạc khi video có tiếng nói <output id="mxDuckValue"></output><input id="mxDuck" type="range" min="0" max="1" step=".05"></label>
<label>Độ to khi xuất<select id="mxLoudness"><option value="">Giữ nguyên</option><option value="-14">TikTok, YouTube (-14 LUFS)</option><option value="-16">Podcast (-16 LUFS)</option><option value="-23">Truyền hình (-23 LUFS)</option></select></label>
<small>Tự nhỏ nhạc và độ to chỉ nghe được trong bản dựng.</small>`
 const fade=$('mxFade'),duck=$('mxDuck'),loudness=$('mxLoudness')
 const percent=()=>$('mxDuckValue').value=duck.value>0?Math.round(duck.value*100)+'%':'Tắt'
 function show(){
  fade.value=Sound.value(d.opt.musicFade,0,10,0)
  duck.value=Sound.value(d.opt.duck,0,1,0)
  loudness.value=[-14,-16,-23].includes(+d.opt.loudness)?+d.opt.loudness:''
  fade.disabled=duck.disabled=!d.opt.music
  percent()
 }
 function set(key,value){remember();d.opt[key]=value;refresh()}
 fade.onchange=()=>set('musicFade',Sound.value(fade.value,0,10,0))
 duck.oninput=percent
 duck.onchange=()=>set('duck',+duck.value)
 loudness.onchange=()=>set('loudness',loudness.value?+loudness.value:'')
 // Every redraw of the editor refills the music list: after loading, undo and imports.
 new MutationObserver(show).observe($('music'),{childList:true})
 show()
})()

'use strict'
// Captions of the simple editor: the style of the burnt-in captions and headline, the caption list and
// subtitle files.
;(()=>{
 const all=()=>d.clips.flatMap(c=>c.lines)
 const note=(tag,text,cls)=>{const node=document.createElement(tag);node.textContent=text;if(cls)node.className=cls;return node}
 for(const select of ['capFont','titleFont'])TextStyle.menu($(select),'arial')
 addEventListener('fonts',()=>{if(loaded){sync.style();tick()}})
 // Says why Arial is drawn instead of the chosen font.
 function fontNote(id,font,texts,what){
  const gone=TextStyle.missing(font)
  $(id).hidden=!gone&&CaptionStyle.font(font,texts)===font
  $(id).textContent=gone?'Máy này không có phông “'+font.slice(4)+'” nên '+what+' dùng Arial.':'Phông này thiếu dấu tiếng Việt nên '+what+' dùng Arial.'
 }
 for(const [id,name] of Object.entries(CaptionStyle.effects))$('capEffect').add(new Option(name,id))
 for(const select of ['capPosition','titlePosition'])for(const [id,name] of Object.entries(CaptionStyle.positions))$(select).add(new Option(name,id))
 $('capWords').add(new Option('Cả câu','0'))
 for(let n=1;n<=8;n++)$('capWords').add(new Option(n+' từ',String(n)))

 // ---- Style ----
 function restyled(){sync.style();tick()}
 const cards=[{id:'',name:'Gốc'},...CaptionStyle.presets].map(({id,name})=>{
  const card=note('button','','cap-card'),picture=note('span','','cap-sample')
  card.type='button';picture.setAttribute('aria-hidden','true')
  CaptionStyle.sample(picture,CaptionStyle.preset(id))
  card.append(picture,note('span',name))
  card.onclick=()=>{
   remember()
   if(id)d.opt.captions=CaptionStyle.preset(id)
   else delete d.opt.captions
   restyled();save()
  }
  $('capPresets').append(card)
  return {id,card}
 })
 // One undo step for a whole drag of a slider or colour picker.
 function control(id,name,clean,change){
  const input=$(id)
  let moving=false
  const apply=()=>{
   if(!moving){remember();moving=true}
   const next=clean(d.opt[name])
   change(next,input.type==='checkbox'?input.checked:input.value)
   d.opt[name]=clean(next)
   restyled()
  }
  // A half-typed number reads as empty, so number boxes wait until the typing is done.
  if(input.type!=='number')input.oninput=apply
  // Dragging back to the starting value ends without a change event.
  input.onpointerdown=()=>{moving=false}
  input.onchange=()=>{if(!moving)apply();moving=false;save()}
 }
 const caption=(id,change)=>control(id,'captions',CaptionStyle.style,change)
 caption('capFont',(s,v)=>s.font=v)
 caption('capBold',(s,v)=>s.bold=v)
 caption('capUpper',(s,v)=>s.upper=v)
 caption('capSize',(s,v)=>s.size=v/100)
 caption('capColor',(s,v)=>s.color=v)
 caption('capHot',(s,v)=>s.hot=v)
 caption('capStroke',(s,v)=>s.stroke.w=v/100)
 caption('capStrokeColor',(s,v)=>s.stroke.color=v)
 caption('capBox',(s,v)=>s.box.opacity=v/100)
 caption('capBoxColor',(s,v)=>s.box.color=v)
 caption('capShade',(s,v)=>s.shade=v/100)
 caption('capPosition',(s,v)=>{s.position=v;s.offset=v==='bottom'?-.08:0})
 caption('capOffset',(s,v)=>s.offset=v/100)
 caption('capWords',(s,v)=>s.words=+v)
 caption('capEffect',(s,v)=>s.effect=v)
 const title=(id,change)=>control(id,'titles',CaptionStyle.titles,change)
 title('titleFont',(s,v)=>s.font=v)
 title('titleColor',(s,v)=>s.color=v)
 title('titleBack',(s,v)=>s.background=v?$('titleBackColor').value:'')
 title('titleBackColor',(s,v)=>s.background=v)
 title('titleSize',(s,v)=>s.size=v/100)
 title('titlePosition',(s,v)=>s.position=v)
 title('titleSeconds',(s,v)=>s.seconds=v)
 $('titleOwn').onchange=()=>{
  remember()
  if($('titleOwn').checked)d.opt.titles=CaptionStyle.titles({})
  else delete d.opt.titles
  restyled();save()
 }

 const sync={
  style(){
   const look=CaptionStyle.from(d.opt),shape=s=>JSON.stringify({...s,preset:''})
   for(const {id,card} of cards)card.setAttribute('aria-pressed',String(id?!!look&&shape(look)===shape(CaptionStyle.preset(id)):!look))
   $('capControls').hidden=!look
   if(look){
    TextStyle.choose($('capFont'),look.font)
    const values={capSize:look.size*100,capColor:look.color,capHot:look.hot,capStroke:look.stroke.w*100,capStrokeColor:look.stroke.color,
     capBox:look.box.opacity*100,capBoxColor:look.box.color,capShade:look.shade*100,capPosition:look.position,capOffset:look.offset*100,capWords:look.words,capEffect:look.effect}
    for(const [id,value] of Object.entries(values))$(id).value=value
    $('capBold').checked=look.bold;$('capUpper').checked=look.upper
    $('capHot').disabled=look.effect!=='highlight'
    $('capWords').disabled=look.effect==='word'
    fontNote('capFontNote',look.font,all().map(x=>x.t),'phụ đề')
   }
   const head=CaptionStyle.titles(d.opt.titles)
   $('titleOwn').checked=!!head
   $('titleControls').hidden=!head
   if(head){
    TextStyle.choose($('titleFont'),head.font)
    for(const [id,value] of Object.entries({titleColor:head.color,titleSize:head.size*100,titlePosition:head.position,titleSeconds:head.seconds}))$(id).value=value
    $('titleBack').checked=!!head.background
    $('titleBackColor').disabled=!head.background
    if(head.background)$('titleBackColor').value=head.background
    fontNote('titleFontNote',head.font,d.clips.map(c=>c.title),'tiêu đề')
   }
  }
 }

 // ---- List ----
 // Shows the change at once. The lines of the selected clip also decide which words are cut away.
 function changed(){save();timing();tick();window.Transcript?.draw()}
 function list(focus){
  const c=cur(),box=$('lines')
  box.replaceChildren()
  if(!c)return
  const shown=c.lines.filter(x=>x.e>c.start&&x.s<c.end)
  shown.forEach((line,n)=>{
   const row=note('div','','cap-line'),text=document.createElement('input'),bar=note('div','','cap-times'),name=' câu '+(n+1)
   const field=(input,key,label)=>{
    input.dataset.key=key;input.setAttribute('aria-label',label+name)
    if(focus?.line===line&&focus.key===key)focus.node=input
   }
   text.value=line.t;text.title=fmt(line.s)+' – '+fmt(line.e)
   field(text,'text','Lời')
   text.onfocus=()=>{v.currentTime=Math.max(c.start,line.s)}
   // A redraw removes the input, which can report a change for a line that no longer exists.
   const commit=()=>{
    if(text.value===line.t||!c.lines.includes(line))return
    remember();CaptionLines.retext(line,text.value);changed()
   }
   text.onchange=commit
   const cut=()=>{
    const caret=text.selectionStart
    commit()
    const parts=CaptionLines.split(line,caret)
    if(!parts)return status('Đặt con trỏ giữa hai từ rồi tách câu.')
    remember();c.lines.splice(c.lines.indexOf(line),1,...parts);changed()
    list({line:parts[1],key:'text'})
   }
   text.onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();cut()}}
   for(const [key,edge,label] of [['start','s','Bắt đầu (giây trong video gốc)'],['end','e','Kết thúc (giây trong video gốc)']]){
    const input=document.createElement('input')
    input.type='number';input.step='.05';input.min=0;input.value=+line[edge].toFixed(2);input.title=label
    field(input,key,label)
    input.onchange=()=>{
     const at={s:line.s,e:line.e,[edge]:+input.value}
     if(!c.lines.includes(line))return
     if(input.value===''||!(at.s>=0&&at.e<=asset(c.id).len+.001&&at.e-at.s>=.05)){
      input.value=+line[edge].toFixed(2)
      return status('Câu phải nằm trong video, kết thúc sau khi bắt đầu.')
     }
     remember();CaptionLines.retime(line,at.s,at.e)
     const before=c.lines.indexOf(line)
     c.lines.sort((a,b)=>a.s-b.s);changed()
     // Redrawing only when the order changes keeps the Tab key where it was going.
     if(c.lines.indexOf(line)!==before)list({line,key})
    }
    bar.append(input)
   }
   const button=(label,title,run,key)=>{
    const b=note('button',label)
    b.type='button';b.title=title;field(b,key,title);b.onclick=run
    bar.append(b)
    return b
   }
   button('Tách','Tách tại con trỏ',cut,'split')
   button('Gộp','Gộp với câu sau',()=>{
    const next=shown[n+1],merged=CaptionLines.merge(line,next)
    remember();c.lines.splice(c.lines.indexOf(next),1);c.lines.splice(c.lines.indexOf(line),1,merged);changed()
    list({line:merged,key:'text'})
   },'merge').disabled=n===shown.length-1
   button('✕','Xóa',()=>{
    remember();c.lines.splice(c.lines.indexOf(line),1);changed()
    list({line:shown[n+1]||shown[n-1],key:'text'})
   },'del')
   row.append(text,bar);box.append(row)
  })
  focus?.node?.focus()
 }
 function replaceAll(){
  const find=$('capFind').value,by=$('capReplace').value
  if(!find)return status('Nhập chữ cần tìm.')
  const results=d.clips.map(c=>CaptionLines.replace(c.lines,find,by)),total=results.reduce((n,r)=>n+r.total,0)
  if(!total)return status('Không tìm thấy “'+find+'” trong phụ đề.')
  remember();d.clips.forEach((c,i)=>c.lines=results[i].lines)
  if(cur()){changed();list()}else save()
  status('Đã thay '+total+' chỗ trong phụ đề.')
 }
 on('capReplaceAll',replaceAll)
 for(const id of ['capFind','capReplace'])$(id).onkeydown=e=>{if(e.key==='Enter')replaceAll()}

 // ---- Files ----
 let read
 on('capImportButton',()=>$('capFile').click())
 $('capFile').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file)return
  if(file.size>CaptionLines.limit)return status('Tệp lớn hơn 5 MB nên chưa nhập.')
  try{read=CaptionLines.parse(CaptionLines.decode(await file.arrayBuffer()))}
  catch(err){return status(Track.friendly(err))}
  if(!read.cues.length)return status('Không tìm thấy câu phụ đề nào trong tệp'+(read.skipped?', đã bỏ qua '+read.skipped+' mục lỗi.':'.'))
  $('capImportInfo').textContent='Đọc được '+read.cues.length+' câu'+(read.skipped?', bỏ qua '+read.skipped+' mục lỗi':'')+'. Mốc giờ được tính theo video đã ghép.'
  $('capImport').showModal()
 }
 on('capImportClose',()=>$('capImport').close())
 on('capUseReplace',()=>{
  $('capImport').close()
  const plans=d.clips.map(planOf),result=CaptionLines.toClips(read.cues,d.clips,plans)
  if(!result.used)return status('Không câu nào nằm trong độ dài video nên chưa thay phụ đề.')
  remember()
  d.clips.forEach((c,i)=>{c.lines=result.lines[i];delete c.transcript})
  const moved=d.clips.some((c,i)=>Math.abs(outlen(c)-plans[i].length)>.05)
  refresh()
  status('Đã nhập '+result.used+' câu, bỏ qua '+(read.skipped+result.skipped)+'.'+(moved?' Độ dài video đã đổi vì từ đệm không còn được cắt, hãy kiểm tra lại mốc.':''))
 })
 // Subtitle layers sit in finished-video time, so their number is kept small enough to render.
 const most=200
 on('capUseLayers',()=>{
  $('capImport').close()
  const total=d.clips.reduce((n,c)=>n+outlen(c),0),[a,b]=d.opt.ratio.split(':').map(Number)
  const fit=read.cues.filter(x=>total-x.s>=.1).slice(0,most),skipped=read.skipped+read.cues.length-fit.length
  if(!fit.length)return status('Không câu nào nằm trong độ dài video nên chưa thêm lớp.')
  remember()
  ;(d.layers??=[]).push(...fit.map(x=>({uid:crypto.randomUUID(),kind:'subtitle',text:x.t,at:x.s,duration:Math.min(total,x.e)-x.s,offset:0,speed:1,reverse:false,volume:1,muted:false,locked:false,hidden:false,
   x:.5,y:.84,scale:.05*Math.min(1,a/b),wrap:.9,rotation:0,opacity:1,keys:[],fx:'',transition:'',brightness:0,contrast:1,saturation:1})))
  save()
  status('Đã thêm '+fit.length+' lớp phụ đề, bỏ qua '+skipped+'. Xem và sửa trong Dựng nhiều lớp.')
 })
 for(const type of ['srt','vtt','txt'])on(type,()=>{
  const rows=CaptionLines.rows(d.clips.map(planOf))
  if(!rows.length)return status('Chưa có phụ đề.')
  saveFile(new Blob([CaptionLines.write(rows,type)],{type:'text/plain'}),d.name+'.'+type)
 })

 window.CaptionPanel={
  sync(){
   sync.style();list()
   for(const id of ['srt','vtt','txt','capImportButton','capReplaceAll'])$(id).disabled=!cur()
  }
 }
 if(loaded)draw()
})()

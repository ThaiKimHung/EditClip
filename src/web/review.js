'use strict'
const Review=(()=>{
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n))
 function layout(){
  const c=active()
  if(!c)return
  const vertical=state.opt.ratio==='9:16'
  $('podcastSplit').disabled=!vertical
  $('podcastSplit').setAttribute('aria-pressed',String(!!c.splitScreen&&vertical))
  $('podcastSplit').textContent=c.splitScreen&&vertical?'✓ Chia đôi':'Chia đôi'
  $('splitHint').textContent=!vertical?'Chia đôi dùng khung 9:16':c.track?.split?'Gợi ý hai người · '+Math.round(c.track.split.coverage*100)+'% mẫu':'Hai nửa trái và phải'
  if(vertical&&c.splitScreen)$('tracking').textContent='Chia đôi · Bên trái ở trên, bên phải ở dưới'
 }
 on('podcastSplit',()=>{
  const c=active()
  c.splitScreen=!c.splitScreen
  fit();save()
 })
 function split(c){
  const canvas=$('splitPreview')
  canvas.hidden=!c.splitScreen||state.opt.ratio!=='9:16'||v.readyState<2
  if(canvas.hidden)return
  const ctx=canvas.getContext('2d'),p=c.track?.split,w=v.videoWidth,h=v.videoHeight
  const l=p?.left??.25,r=p?.right??.75
  const width=Math.max(2,2*Math.floor(Math.min(h*9/8,w*clamp(r-l,.32,.6))/2)),height=Math.max(2,2*Math.floor(width*4/9))
  for(const [x,y,top] of [[l,p?.leftY,0],[r,p?.rightY,480]]){
   const a=2*Math.floor(clamp(x*w-width/2,0,w-width)/2),b=2*Math.floor(clamp((y??.42)*h-height*.42,0,h-height)/2)
   ctx.drawImage(v,a,b,width,height,0,top,540,480)
  }
 }
 v.addEventListener('loadeddata',()=>{if(active())split(active())})
 function describe(c){
  const box=$('contextInfo'),seq=$('sequence')
  box.replaceChildren();seq.replaceChildren()
  if(c.topic){
   box.append(el('strong',c.topic),el('small','Chủ đề · '+stamp(c.topicStart??c.start)+' – '+stamp(c.topicEnd??c.end)+' · '+(c.standalone?'Có thể xem riêng':'Nên xem thêm ngữ cảnh')))
  }
  if(c.signals?.length)box.append(el('small',c.signals.join(' · ')))
  if(!c.reorder?.length)return
  const sorted=[...c.reorder].sort((a,b)=>a.s-b.s)
  if(sorted.some((r,i)=>!(r.e-r.s>=.04)||Math.abs(r.s-(i?sorted[i-1].e:c.start))>.001)||Math.abs(sorted.at(-1).e-c.end)>.001)return
  const details=el('details',''),summary=el('summary','Gợi ý đổi thứ tự · Chờ bạn duyệt')
  details.append(summary,el('p','Thử đưa câu hỏi lên đầu. Nghe lại từng đoạn và kiểm tra ý nghĩa trước khi thêm vào trình dựng.'))
  for(const [i,r] of c.reorder.entries()){
   const b=el('button','','moment')
   const words=c.lines.filter(x=>x.s>=r.s-.001&&x.s<r.e-.001).map(x=>x.t).join(' ')
   b.append(el('small','▶ '+(i+1)+' · nguồn '+r.s.toFixed(2)+' – '+r.e.toFixed(2)+' s'),el('span',words||r.text))
   b.onclick=()=>{
    stopAt=r.e;v.currentTime=r.s;v.play().catch(e=>notice(Track.friendly(e)))
   }
   details.append(b)
  }
  const approve=el('button','Duyệt và thêm vào trình dựng','outline')
  approve.onclick=async()=>{
   if(!confirm('Thêm các đoạn theo thứ tự trên vào cuối timeline? Cảnh gốc và thứ tự xuất hàng loạt sẽ giữ nguyên.'))return
   v.pause();approve.disabled=true
   const parts=c.reorder.map(({s,e},i)=>{
    const lines=c.lines.filter(x=>x.s<e&&x.e>s).map(x=>({...x,s:Math.max(s,x.s),e:Math.min(e,x.e)}))
    const clip=Auto.clip({...c,lines,start:s,end:e},state.opt,asset(c.id).name)
    if(i)clip.title=''
    delete clip.reorder
    clip.auto={...clip.auto,silence:false,fillers:false}
    return clip
   })
   const {clips,opt}=project,look=CaptionStyle.handover(state.opt,project)
   project.clips=[...clips,...parts]
   project.opt={...opt,ratio:state.opt.ratio,fill:Track.fill(state.opt.fill),face:state.opt.face,speaker:state.opt.speaker,lang:state.opt.lang,...look}
   if(await save())Projects.navigate(Projects.route('editor'))
   else{project.clips=clips;project.opt=opt;approve.disabled=false}
  }
  details.append(approve)
  seq.append(details)
 }
 let stopAt=Infinity
 v.addEventListener('pause',()=>stopAt=Infinity)
 $('seek').addEventListener('input',()=>stopAt=Infinity)
 function limit(t){if(t>=stopAt){stopAt=Infinity;v.pause()}}
 const modal=el('dialog','')
 modal.id='poster'
 modal.innerHTML=`<div class="row"><h2>Ảnh bìa</h2><span class="spacer"></span><button id="coverClose">Đóng ✕</button></div>
 <div class="coverGrid"><div class="coverStage"><canvas id="coverCanvas"></canvas></div>
 <div><small id="coverStatus" role="status"></small><div id="coverChoices"></div>
 <label>Khung hình nguồn <output id="coverStamp"></output><input id="coverTime" type="range" step="0.01"></label>
 <label>Tiêu đề ảnh bìa<textarea maxlength="110" rows="3" id="coverTitle"></textarea></label>
 <div class="pair"><label>Vùng ngang<input id="coverX" type="range" min="0" max="100"></label><label>Vùng dọc<input id="coverY" type="range" min="0" max="100"></label></div>
 <div class="pair"><label>Thu phóng<input id="coverZoom" type="range" min="100" max="250"></label><label>Vị trí chữ<input id="coverText" type="range" min="10" max="90"></label></div>
 <div class="row"><button id="coverSave">Lưu bố cục</button><button class="primary" id="coverDownload">Tải JPG ↓</button></div></div></div>`
 document.body.append(modal)
 const canvas=$('coverCanvas'),ctx=canvas.getContext('2d'),note=$('coverStatus'),choice=$('coverChoices')
 let image,request=0,session=0,timer
 const load=async src=>{const img=new Image();img.src=src;await img.decode();return img}
 function quality(img){
  const c=document.createElement('canvas')
  c.width=96;c.height=54
  const g=c.getContext('2d')
  g.drawImage(img,0,0,96,54)
  const {data}=g.getImageData(0,0,96,54)
  let sum=0,edges=0,clipped=0,prev=0
  for(let i=0;i<data.length;i+=4){
   const value=.3*data[i]+.59*data[i+1]+.11*data[i+2]
   sum+=value;edges+=Math.abs(value-prev);prev=value
   if(value<14||value>242)clipped++
  }
  const size=96*54
  return edges/size-.09*Math.abs(sum/size-127)-25*clipped/size
 }
 const fields=['Time','Title','X','Y','Zoom','Text']
 const value=k=>+$('cover'+k).value
 function draw(){
  if(!image)return
  const w=canvas.width,h=canvas.height,ratio=Math.max(w/image.width,h/image.height)*value('Zoom')/100
  const sw=w/ratio,sh=h/ratio
  ctx.drawImage(image,(image.width-sw)*value('X')/100,(image.height-sh)*value('Y')/100,sw,sh,0,0,w,h)
  const title=$('coverTitle').value.trim()
  if(!title)return
  let size=Math.min(w,h)*.086,lines
  do{
   ctx.font='900 '+size+'px Arial'
   lines=['']
   for(const word of title.split(/\s+/)){
    const line=(lines.at(-1)+' '+word).trim()
    if(lines.at(-1)&&ctx.measureText(line).width>w*.86)lines.push(word)
    else lines[lines.length-1]=line
   }
   if(lines.length<=4)break
   size*=.92
  }while(size>18)
  const gap=size*1.15,block=lines.length*gap,center=clamp(h*value('Text')/100,block/2+h*.04,h*.96-block/2)
  const dim=ctx.createLinearGradient(0,center-block*.9,0,center+block*.9)
  dim.addColorStop(0,'#0000');dim.addColorStop(.5,'#0009');dim.addColorStop(1,'#0000')
  ctx.fillStyle=dim;ctx.fillRect(0,0,w,h)
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';ctx.strokeStyle='#050709db';ctx.lineWidth=size*.09
  lines.forEach((s,i)=>{
   const y=center+(i-(lines.length-1)/2)*gap
   ctx.fillStyle=i===lines.length-1?'#ffde57':'white'
   ctx.strokeText(s,w/2,y,w*.9);ctx.fillText(s,w/2,y,w*.9)
  })
 }
 function selectFrame(t,delay=0){
  const n=++request
  clearTimeout(timer)
  $('coverTime').value=t
  $('coverStamp').textContent=value('Time').toFixed(2)+' s'
  $('coverSave').disabled=$('coverDownload').disabled=true
  note.textContent='Đang lấy khung hình…'
  timer=setTimeout(async()=>{
   try{
    const img=await load('cover/'+active().id+'?time='+value('Time'))
    if(n!==request)return
    image=img;draw()
    note.textContent='Chọn khung khác hoặc kéo thanh thời gian.'
    $('coverSave').disabled=$('coverDownload').disabled=false
   }catch{if(n===request)note.textContent='Không đọc được hình ở mốc này. Hãy chọn mốc khác.'}
  },delay)
 }
 for(const key of fields)$('cover'+key).oninput=key==='Time'?()=>selectFrame(value('Time'),150):draw
 on('makeCover',async()=>{
  const c=active(),s=++session,initial=++request
  v.pause();image=null;choice.replaceChildren()
  const [a,b]=state.opt.ratio.split(':').map(Number)
  canvas.width=a>b?1920:1080;canvas.height=Math.round(canvas.width*b/a)
  const config={X:50,Y:50,Zoom:100,Text:72,Title:c.title,...c.cover}
  const hi=Math.max(c.start,c.end-.08)
  $('coverTime').min=c.start;$('coverTime').max=hi
  for(const key of fields)$('cover'+key).value=config[key]??c.start
  $('coverSave').disabled=$('coverDownload').disabled=true
  note.textContent='Đang so độ rõ và ánh sáng…'
  modal.showModal()
  const peak=c.story?.peak?.s
  const times=[.06,.28,.55,.82].map(x=>c.start+(hi-c.start)*x)
  if(peak!=null)times.push(clamp(peak+.12,c.start,hi))
  const options=await Promise.all(times.map(async t=>{
   try{
    const img=await load('thumb/'+c.id+'?time='+t.toFixed(3))
    return {t,img,score:quality(img)+(peak!=null&&Math.abs(t-peak)<.25?2:0)}
   }catch{return null}
  }))
  if(s!==session)return
  const ranked=options.filter(Boolean).sort((x,y)=>y.score-x.score)
  for(const {img,t} of ranked){
   const button=el('button','')
   img.alt='Khung '+t.toFixed(2)+' giây';button.title=img.alt
   button.append(img);button.onclick=()=>selectFrame(t)
   choice.append(button)
  }
  if(initial===request)selectFrame(c.cover?.Time??ranked[0]?.t??c.start)
 })
 on('coverClose',()=>modal.close())
 modal.onclose=()=>{request++;session++;clearTimeout(timer);image=null}
 function storeCover(){
  active().cover=Object.fromEntries(fields.map(k=>[k,k==='Title'?$('coverTitle').value:value(k)]))
  return save()
 }
 on('coverSave',async()=>{if(await storeCover())modal.close();else note.textContent='Không lưu được bố cục.'})
 on('coverDownload',()=>{
  storeCover()
  const a=el('a','')
  a.download='Bia-'+(current+1)+'-'+Math.round(value('Time')*100)+'.jpg'
  a.href=canvas.toDataURL('image/jpeg',.94);a.click()
 })
 return {describe,layout,split,limit}
})()

'use strict'
// Voice-over recording from the microphone into a 48 kHz mono 16-bit WAV file.
// VoiceRecorder.open({start,upload,done}): start() is optional and runs when recording begins; it may return
// a function that runs when recording ends. upload(file) resolves to an asset, which is passed to done(asset).
;(()=>{
 const rate=48000
 const failures={
  NotAllowedError:'Trình duyệt chưa được phép dùng micro. Bấm biểu tượng cạnh thanh địa chỉ, cho phép Micro rồi thử lại.',
  NotFoundError:'Không tìm thấy micro. Cắm micro hoặc tai nghe rồi thử lại.',
  OverconstrainedError:'Không tìm thấy micro đã chọn. Chọn micro khác rồi thử lại.',
  NotReadableError:'Không mở được micro. Đóng ứng dụng đang dùng micro, kiểm tra quyền micro của máy rồi thử lại.'
 }
 function wav(samples){
  const view=new DataView(new ArrayBuffer(44+2*samples.length))
  const text=(at,s)=>{for(let i=0;i<s.length;i++)view.setUint8(at+i,s.charCodeAt(i))}
  text(0,'RIFF');view.setUint32(4,36+2*samples.length,true);text(8,'WAVEfmt ')
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true)
  view.setUint32(24,rate,true);view.setUint32(28,2*rate,true);view.setUint16(32,2,true);view.setUint16(34,16,true)
  text(36,'data');view.setUint32(40,2*samples.length,true)
  samples.forEach((x,i)=>view.setInt16(44+2*i,Math.max(-1,Math.min(1,x))*32767,true))
  return view.buffer
 }
 async function convert(blob){
  const audio=await new OfflineAudioContext(1,1,rate).decodeAudioData(await blob.arrayBuffer())
  const mono=new Float32Array(audio.length)
  for(let c=0;c<audio.numberOfChannels;c++){
   const data=audio.getChannelData(c)
   for(let i=0;i<mono.length;i++)mono[i]+=data[i]/audio.numberOfChannels
  }
  const now=new Date(),stamp=[now.getHours(),now.getMinutes(),now.getSeconds()].map(x=>String(x).padStart(2,'0')).join('.')
  return new File([wav(mono)],'Ghi âm '+stamp+'.wav',{type:'audio/wav'})
 }
 let dialog
 function open({start,upload,done}){
  if(dialog)return
  const box=dialog=document.createElement('dialog')
  box.className='vr'
  box.setAttribute('aria-labelledby','vrTitle')
  box.innerHTML=`<div class="vr-head"><h2 id="vrTitle">Ghi âm lời đọc</h2><button type="button" data-act="close" aria-label="Đóng">×</button></div>
<label>Micro<select></select></label>
<meter min="0" max="1" value="0" aria-label="Mức âm của micro"></meter>
<p class="vr-state" role="status"></p>
<audio controls aria-label="Nghe lại bản ghi"></audio>
<p class="vr-error" role="alert"></p>
<div class="vr-actions"><button type="button" data-act="record" class="primary">● Ghi</button><button type="button" data-act="stop" class="primary">■ Dừng</button><button type="button" data-act="use" class="primary">Dùng bản này</button><button type="button" data-act="again">Ghi lại</button><button type="button" data-act="retry">Thử lại</button></div>`
  const part=s=>box.querySelector(s),button=act=>part('[data-act='+act+']')
  const select=part('select'),meter=part('meter'),line=part('.vr-state'),player=part('audio'),alert=part('.vr-error')
  let stream,context,frame,recorder,finish,timer,file,state,device='',turn=0,closed=false
  const views={
   wait:['Đang mở micro…',[]],ready:['Sẵn sàng ghi',['record']],countdown:['',['stop']],recording:['',['stop']],
   busy:['Đang xử lý bản ghi…',[]],review:['Nghe lại rồi chọn dùng hoặc ghi lại',['use','again']],failed:['',['retry']]
  }
  function show(next,text){
   state=next
   const [label,actions]=views[next]
   line.textContent=text??label
   for(const node of part('.vr-actions').children){node.hidden=!actions.includes(node.dataset.act);node.disabled=false}
   button('stop').textContent=next==='countdown'?'Hủy':'■ Dừng'
   select.disabled=!['ready','failed'].includes(next)
   player.hidden=next!=='review'
   meter.hidden=next==='review'
   if(actions.length)button(actions[0]).focus()
  }
  function release(){
   cancelAnimationFrame(frame)
   stream?.getTracks().forEach(t=>t.stop())
   context?.close()
   stream=context=null
   meter.value=0
  }
  function ended(){
   clearTimeout(timer);clearInterval(timer)
   finish?.();finish=null
  }
  function fail(message){
   release();show('failed');alert.textContent=message
  }
  async function devices(){
   const found=(await navigator.mediaDevices.enumerateDevices()).filter(x=>x.kind==='audioinput')
   if(closed)return
   const active=stream?.getAudioTracks()[0].getSettings().deviceId??device
   select.replaceChildren(...found.map((x,i)=>new Option(x.label||'Micro '+(i+1),x.deviceId,false,x.deviceId===active)))
  }
  function level(analyser){
   const data=new Float32Array(analyser.fftSize)
   ;(function draw(){
    analyser.getFloatTimeDomainData(data)
    let peak=0
    for(const x of data)peak=Math.max(peak,Math.abs(x))
    meter.value=Math.max(0,1+Math.log10(peak||1e-6)/3)
    frame=requestAnimationFrame(draw)
   })()
  }
  // Opens the microphone. A later call or closing the dialog makes an earlier one stop what it got.
  async function listen(){
   const mine=++turn
   release();alert.textContent='';show('wait')
   try{
    if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)return fail('Trình duyệt này không hỗ trợ ghi âm. Hãy dùng Chrome hoặc Edge.')
    const got=await navigator.mediaDevices.getUserMedia({audio:device?{deviceId:{exact:device}}:true})
    if(mine!==turn){got.getTracks().forEach(t=>t.stop());return}
    stream=got
    context=new AudioContext()
    context.resume()
    const analyser=context.createAnalyser()
    context.createMediaStreamSource(stream).connect(analyser)
    level(analyser)
    stream.getAudioTracks()[0].onended=()=>{
     if(state==='recording')return stop()
     if(state==='busy'||state==='review')return
     ended();++turn;fail('Micro đã ngắt kết nối.')
    }
    await devices()
    if(mine===turn)show('ready')
   }catch(e){
    if(mine!==turn)return
    fail(failures[e.name]||'Không mở được micro. Kiểm tra micro rồi thử lại.')
    devices().catch(()=>{})
   }
  }
  function record(){
   let left=3
   show('countdown','Bắt đầu sau '+left)
   const count=()=>{
    if(--left){line.textContent='Bắt đầu sau '+left;timer=setTimeout(count,1000);return}
    const chunks=[],since=performance.now()
    recorder=new MediaRecorder(stream)
    recorder.ondataavailable=e=>chunks.push(e.data)
    recorder.onstop=()=>review(new Blob(chunks,{type:recorder.mimeType}))
    recorder.start()
    const clock=()=>{
     const s=Math.floor((performance.now()-since)/1000)
     line.textContent='Đang ghi '+Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
    }
    show('recording','Đang ghi 0:00')
    timer=setInterval(clock,250)
    const after=start?.()
    finish=typeof after==='function'?after:null
   }
   timer=setTimeout(count,1000)
  }
  function stop(){
   ended()
   if(state==='countdown')return show('ready')
   show('busy')
   recorder.stop()
  }
  async function review(blob){
   release()
   try{file=await convert(blob)}
   catch{if(!closed)fail('Bản ghi trống hoặc không đọc được. Hãy ghi lại.');return}
   if(closed)return
   URL.revokeObjectURL(player.src)
   player.src=URL.createObjectURL(file)
   show('review')
  }
  async function use(){
   player.pause();alert.textContent=''
   button('use').disabled=button('again').disabled=true
   try{
    const asset=await upload(file)
    if(closed)return
    await done(asset)
    box.close()
   }catch{
    if(closed)return
    show('review');alert.textContent='Không lưu được bản ghi. Kiểm tra kết nối rồi thử lại.'
   }
  }
  button('record').onclick=record
  button('stop').onclick=stop
  button('use').onclick=use
  button('again').onclick=()=>{player.pause();listen()}
  button('retry').onclick=listen
  button('close').onclick=()=>box.close()
  select.onchange=()=>{device=select.value;listen()}
  const changed=()=>devices().catch(()=>{})
  navigator.mediaDevices?.addEventListener('devicechange',changed)
  // Every way out ends here: the close button, Escape and a used recording.
  box.onclose=()=>{
   closed=true;turn++
   ended()
   if(recorder){recorder.onstop=null;if(recorder.state!=='inactive')recorder.stop()}
   release()
   player.pause();URL.revokeObjectURL(player.src)
   navigator.mediaDevices?.removeEventListener('devicechange',changed)
   box.remove();dialog=null
  }
  // Keys pressed here must not reach the editor behind.
  box.onkeydown=e=>e.stopPropagation()
  document.body.append(box)
  box.showModal()
  listen()
 }
 window.VoiceRecorder={open}
})()

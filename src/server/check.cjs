'use strict'
// "Kiem-tra.cmd": looks at the machine, the bundled programs, the encoders and the page, runs the automatic tests and
// writes a report the user can send. Nothing is sent from here, and no project, video or name of the user is in it.
const fs=require('node:fs'),p=require('node:path'),os=require('node:os')
const {spawn,spawnSync}=require('node:child_process')
const {tool,font,opener,win}=require('./platform.cjs')
const root=p.resolve(__dirname,'../..'),report=p.join(root,'Bao-cao-kiem-tra.txt')
const sleep=ms=>new Promise(ok=>setTimeout(ok,ms))

// Folders in messages become short names: the home folder holds the name of the user. So does any folder of users,
// whatever its spelling; there the text up to the next separator goes. Only for texts from outside: the words of the
// report itself may be the same as a name, and hiding them would show it.
function clean(text,places=[[root,'[ứng dụng]'],[os.tmpdir(),'[tạm]'],[os.homedir(),'[cá nhân]']],user=p.basename(os.homedir())){
 const plain=x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
 text=text.normalize('NFC')
 for(const [dir,name] of places){
  const any=dir.normalize('NFC').split(/[\\/]+/).map(plain).join('[\\\\/]+')
  if(dir.length>3)text=text.replace(new RegExp(any+'(?![^\\\\/\\s"\'),:;])','gi'),()=>name)
 }
 text=text.replace(/(?:[a-z]:|[\\/]{2,4}[^\\/\s"']+)?[\\/]+(?:users|home|documents and settings)[\\/]+[^\\/\r\n"]+/gi,'[cá nhân]')
 return user.length>2?text.replace(new RegExp('(?<![\\p{L}\\p{N}])'+plain(user.normalize('NFC'))+'(?![\\p{L}\\p{N}])','giu'),'[tên]'):text
}
// Programs that were started here. They may hang or start others of their own.
const children=new Set()
function start(file,args,options){
 const child=spawn(file,args,{cwd:root,windowsHide:true,detached:!win,...options})
 children.add(child);child.once('close',()=>children.delete(child))
 return child
}
function stop(child){
 if(child.exitCode!==null||child.signalCode!==null)return
 if(win&&child.pid)spawnSync('taskkill',['/pid',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore',timeout:10000})
 // Elsewhere each program leads a group with those it started.
 try{if(win)child.kill('SIGKILL');else process.kill(-child.pid,'SIGKILL')}catch{}
}
function run(file,args,{seconds=60,env={}}={}){
 return new Promise(ok=>{
  let out='',late=false,child
  // A damaged program is refused at once instead of through an event.
  try{child=start(file,args,{env:{...process.env,...env},stdio:['ignore','pipe','pipe']})}catch(e){return ok({code:-1,out:e.message,late})}
  const timer=setTimeout(()=>{late=true;stop(child)},seconds*1000)
  // What went wrong is at the end.
  for(const stream of [child.stdout,child.stderr])stream.setEncoding('utf8').on('data',s=>{out=(out+s).slice(-4e6)})
  child.on('error',e=>{clearTimeout(timer);ok({code:-1,out:e.message,late})})
  child.on('close',code=>{clearTimeout(timer);ok({code,out,late})})
 })
}
// Names go before the text is cut: half a path would not be recognised.
const tail=(text,lines=3)=>clean(text.trim().split(/\r?\n/).slice(-lines).join(' | ')).slice(-400)

// The result of one test file from its TAP output: how many passed, and name and reason of each failure.
function results(tap){
 // The totals of Node come last; a test may print something alike before.
 const count=name=>Number([...tap.matchAll(new RegExp('^# '+name+' (\\d+)\\s*$','gm'))].at(-1)?.[1]||0),failed=[]
 const lines=tap.split(/\r?\n/)
 lines.forEach((line,i)=>{
  const name=line.match(/^\s*not ok \d+ - (.*)$/)?.[1]
  // A result has its details below it. Text in a message has not, and a test that is still to be done may fail.
  if(!name||!/^\s*---$/.test(lines[i+1]||'')||/# TODO\b/i.test(name))return
  const end=lines.findIndex((x,k)=>k>i&&/^\s*\.\.\.$/.test(x)),block=lines.slice(i+1,end<0?i+30:end)
  const at=block.findIndex(x=>/^\s*error:/.test(x)),first=block[at]?.replace(/^\s*error:\s*/,'')||''
  // A long message is a block of its own under "error: |-".
  const text=/^[|>]/.test(first)?block.slice(at+1).filter(x=>x.trim()).slice(0,4).map(x=>x.trim()).join(' '):first.replace(/^['"]|['"]$/g,'')
  // A file that cannot even start says why in the comments before.
  const why=text==='test failed'&&lines.slice(0,i).findLast(x=>/^# \w*Error\b/.test(x))?.slice(2)
  failed.push({name:name.replace(/^.*[\\/](?=[^\\/]+\.test\.cjs$)/,''),error:clean(why||text).slice(0,400)})
 })
 // Tests that need something this copy does not have say so, see tests/needs.cjs.
 const waiting=[...tap.matchAll(/^\s*ok \d+ - .* # SKIP thiếu (.+?)\s*$/gm)].map(x=>x[1].split(', '))
 // A test that only failed because of one inside it says nothing new.
 for(let i=failed.length-1;i>=0;i--)if(/^\d+ subtests? failed$/.test(failed[i].error))failed.splice(i,1)
 // A file that fails as a whole is listed again after its tests.
 return {passed:count('pass'),failed:failed.filter((x,i)=>!(failed.length>1&&/\.test\.cjs$/.test(x.name))),skipped:count('skipped')-waiting.length,waiting:waiting.length,missing:[...new Set(waiting.flat())]}
}

// Opens the pages in a hidden browser with a profile of its own and says what goes wrong there. The browser reaches
// nothing but this machine.
async function page(browser,home,seconds=90){
 const profile=p.join(home,'browser');let shown,socket,server,timer
 const limit=new Promise((_,no)=>{timer=setTimeout(()=>no(Error('quá '+seconds+' giây mà trình duyệt hoặc dịch vụ chưa trả lời')),seconds*1000)})
 async function look(){
  server=start(process.execPath,[p.join(__dirname,'server.cjs'),'--test'],{env:{...process.env,LUMACUT_TEST_HOME:home},stdio:['ignore','pipe','ignore']})
  const url=await new Promise((ok,no)=>{server.stdout.once('data',d=>ok(String(d).trim()));server.once('exit',()=>no(Error('Dịch vụ không khởi động được')));server.once('error',no)})
  shown=start(browser,['--headless=new','--remote-debugging-port=0','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-component-update','--disable-default-apps','--disable-domain-reliability','--disable-extensions','--disable-sync','--no-pings','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'})
  let lost
  shown.once('error',e=>lost=e);shown.once('exit',()=>lost??=Error('Trình duyệt tắt ngay sau khi mở'))
  let port
  for(let i=0;i<150&&!port;i++){
   if(lost)throw lost
   await sleep(200)
   try{port=fs.readFileSync(p.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0]}catch{}
  }
  if(!port)throw Error('Trình duyệt không mở được ở chế độ ẩn')
  const tab=await (await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json()
  socket=new WebSocket(tab.webSocketDebuggerUrl)
  const waiting=new Map(),errors=[];let n=0,closed
  const over=new Promise((_,no)=>closed=()=>no(Error('Trình duyệt tắt giữa chừng')))
  over.catch(()=>{})
  socket.onclose=socket.onerror=closed
  await Promise.race([over,new Promise(ok=>socket.onopen=ok)])
  socket.onmessage=e=>{
   const m=JSON.parse(e.data)
   if(m.id){waiting.get(m.id)?.(m.result);waiting.delete(m.id)}
   if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text)
  }
  const send=(method,params={})=>Promise.race([over,new Promise(ok=>{waiting.set(++n,ok);socket.send(JSON.stringify({id:n,method,params}))})])
  const value=async expression=>(await send('Runtime.evaluate',{expression}))?.result?.value
  const until=async(expression,what)=>{for(let i=0;i<100;i++){if(await value(expression))return;await sleep(200)}throw Error(what+(errors[0]?' · '+errors[0]:''))}
  await send('Runtime.enable')
  for(const [path,ready,name] of [['','document.readyState==="complete"&&document.querySelectorAll("button").length>3','trang chính'],['editor','document.querySelector("#projectSaved")?.textContent==="Đã lưu"','trình dựng']]){
   await send('Page.navigate',{url:url+path});await until(ready,'Không mở được '+name)
  }
  await sleep(500)
  if(errors.length)throw Error(errors[0])
  const version=(await send('Browser.getVersion'))?.product
  return 'mở được trang chính và trình dựng'+(version?' · '+version:'')
 }
 try{const work=look();work.catch(()=>{});return await Promise.race([work,limit])}
 finally{
  clearTimeout(timer);socket?.close()
  if(shown)stop(shown);if(server)stop(server)
  await sleep(500)
 }
}
const voice=require('./voice.cjs').files,clone=require('./voice-clone.cjs').files,title=[tool('llm/llama-cli'),'ai/title.gguf'],faces=['ai/face.onnx','ai/mesh.onnx'],split=['ai/separate/vocals.fp16.onnx','ai/separate/accompaniment.fp16.onnx']
const translation=['tokenizer.json','encoder_model_quantized.onnx','decoder_model_merged_quantized.onnx'].map(f=>'ai/translate/'+f)
const there=f=>{
 if(f[0]!=='@')return fs.existsSync(p.resolve(root,f))
 try{require.resolve(f);return true}catch{return false}
}
const words='@huggingface/tokenizers'
const missing=files=>files.filter(f=>!there(f)).map(f=>p.basename(f))

async function main(){
 const lines=[],began=Date.now()
 let bad=0
 const left=[]
 const save=()=>fs.writeFileSync(report,'\ufeff'+lines.join('\r\n')+'\r\n')
 const say=text=>{lines.push(text);console.log(text);save()}
 const row=(good,name,text='')=>{if(!good)bad++;say((good?'  [ĐẠT]  ':'  [LỖI]  ')+name+(text?' · '+text:''))}
 const note=(name,text)=>say('  [ghi chú] '+name+' · '+text)
 const home=fs.mkdtempSync(p.join(os.tmpdir(),'luma-check-'))
 const tidy=()=>{try{fs.rmSync(home,{recursive:true,force:true,maxRetries:10,retryDelay:300})}catch{}}
 // Ctrl+C or a closed window: nothing keeps running, nothing stays behind. Pressing it again does not stop that.
 let stopping=false
 for(const name of ['SIGINT','SIGTERM','SIGHUP','SIGBREAK'])try{process.on(name,()=>{
  if(stopping)return
  stopping=true
  try{say('');say('KẾT QUẢ: chưa xong, bạn đã dừng giữa chừng.')}catch{}
  for(const child of children)stop(child)
  tidy();process.exit(130)
 })}catch{}
 try{
  say('BÁO CÁO KIỂM TRA LUMACUT · '+new Date().toISOString().slice(0,16).replace('T',' ')+' UTC')
  say('Báo cáo chỉ nằm trên máy này. Bạn tự quyết định có gửi đi hay không.')
  say('');say('1. MÁY')
  const gb=n=>(n/2**30).toFixed(1)+' GB',cpus=os.cpus(),disk=fs.statfsSync(root)
  say('  '+clean(os.version())+' '+os.release()+' '+os.arch()+' · Node '+process.version)
  say('  '+clean(cpus[0]?.model.trim()||'CPU')+' × '+cpus.length+' · RAM '+gb(os.totalmem())+', còn trống '+gb(os.freemem()))
  row(disk.bavail*disk.bsize>10*2**30,'Dung lượng đĩa trống',gb(disk.bavail*disk.bsize))
  const smi=win?p.join(process.env.SystemRoot||'C:/Windows','System32','nvidia-smi.exe'):'nvidia-smi'
  const gpu=await run(smi,['--query-gpu=name,driver_version,memory.total','--format=csv,noheader'],{seconds:15})
  note('Card NVIDIA',gpu.code===0&&gpu.out.trim()?tail(gpu.out,2):'không thấy, ứng dụng thử card Intel, AMD rồi đến CPU')

  say('');say('2. CHƯƠNG TRÌNH VÀ MÔ HÌNH')
  for(const name of ['ffmpeg','ffprobe']){const r=await run(tool(name),['-version'],{seconds:20});row(r.code===0,name,r.code===0?clean(r.out.split(/\r?\n/)[0]).slice(0,90):tail(r.out,1))}
  try{font();row(true,'Phông chữ')}catch(e){row(false,'Phông chữ',clean(e.message))}
  const optional=[['Nhận dạng lời nói',tool('whisper-cli'),'bin/ggml-base.bin'],['Chọn cảnh theo nghĩa','ai/model.onnx','ai/tokenizer.json',words],['Tiêu đề AI',...title],['Bám mặt',...faces],['Xóa nền','ai/u2netp.onnx'],['Tìm cảnh chèn','ai/roll-mobilenet.onnx'],['Tách giọng',...split],['Dịch',...translation,words],['Giọng đọc',...voice,words],['Nhân bản giọng',...clone]]
  for(const [name,...files] of optional){
   const gone=missing(files)
   if(gone.length)note(name,'chưa dùng được, thiếu '+gone.join(', '));else row(true,name)
  }
  try{require('onnxruntime-node');row(true,'onnxruntime-node')}catch(e){row(false,'onnxruntime-node',clean(String(e.message).split('\n')[0]))}

  say('');say('3. BỘ MÃ HÓA (3 giây 1080p)')
  for(const [codec,needed] of [['libx264',true],['libx265',true],['h264_nvenc',false],['hevc_nvenc',false],['h264_qsv',false],['hevc_qsv',false],['h264_amf',false],['hevc_amf',false]]){
   const start=Date.now(),r=await run(tool('ffmpeg'),['-v','error','-y','-f','lavfi','-i','testsrc2=s=1920x1080:r=30:d=3','-c:v',codec,'-pix_fmt','yuv420p',p.join(home,codec+'.mp4')],{seconds:90})
   if(r.code===0)row(true,codec,((Date.now()-start)/1000).toFixed(1)+' giây');else if(needed)row(false,codec,tail(r.out,2));else note(codec,'không dùng được trên máy này, ứng dụng tự dùng bộ mã hóa khác hoặc CPU · '+tail(r.out,1))
  }

  say('');say('4. GIAO DIỆN TRONG TRÌNH DUYỆT')
  const browser=win?opener('',true)[0]:process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome'
  if(win?!/msedge\.exe$/i.test(browser):!fs.existsSync(browser)){note('Trình duyệt','không tìm thấy Microsoft Edge, bỏ qua mục này');left.push('trang web')}
  else try{row(true,'Trang',await page(browser,home))}catch(e){row(false,'Trang',clean(String(e.message).split('\n')[0]).slice(0,300))}

  say('');say('5. BÀI THỬ TỰ ĐỘNG')
  const tests=p.join(root,'tests')
  const names=fs.existsSync(tests)?fs.readdirSync(tests).filter(f=>f.endsWith('.test.cjs')).sort():[]
  if(!names.length){note('Bài thử','không có thư mục tests');left.push('bài thử tự động')}
  let passed=0,failed=0,waiting=0
  // What the tests write goes with the folder of this check, also when one is stopped.
  const space=p.join(home,'tests');fs.mkdirSync(space)
  const env={TMPDIR:space,TEMP:space,TMP:space};delete process.env.NODE_TEST_CONTEXT
  for(const [i,name] of names.entries()){
   process.stdout.write('  '+(i+1)+'/'+names.length+' '+name+' …\r')
   const start=Date.now(),r=await run(process.execPath,['--test','--test-reporter=tap',p.join(tests,name)],{seconds:900,env}),got=results(r.out),took=((Date.now()-start)/1000).toFixed(0)+' giây'
   if(r.late)got.failed.push({name,error:'quá 15 phút'})
   else if(r.code!==0&&!got.failed.length)got.failed.push({name,error:tail(r.out)})
   passed+=got.passed
   failed+=got.failed.length;waiting+=got.waiting
   row(!got.failed.length,name,got.passed+' đạt, '+got.failed.length+' lỗi'+(got.waiting?', '+got.waiting+' chưa thử được vì thiếu '+got.missing.join(', '):'')+(got.skipped?', '+got.skipped+' bỏ qua':'')+', '+took)
   for(const x of got.failed)say('           - '+x.name+': '+x.error)
  }
  if(waiting)left.push(waiting+' bài thử thiếu mô hình hoặc chương trình')
  say('');say('KẾT QUẢ: '+passed+' bài thử đạt, '+failed+' bài lỗi, '+(bad?bad+' mục cần xem':left.length?'các mục đã kiểm tra đều đạt':'mọi mục đều đạt')+(left.length?'. Chưa kiểm tra: '+left.join(', '):'')+' · '+((Date.now()-began)/60000).toFixed(1)+' phút')
  console.log('\nĐã ghi vào Bao-cao-kiem-tra.txt trong thư mục ứng dụng.')
 }catch(e){say('Dừng giữa chừng: '+clean(String(e.stack||e)));bad++}
 finally{tidy()}
 // Nothing that still waits may hold the window.
 process.exit(bad?1:0)
}
module.exports={clean,results,run,page,tail}
if(require.main===module)main()

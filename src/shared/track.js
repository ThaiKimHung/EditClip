'use strict'
// The main track: ratios, clip look, framing, transitions and export settings, shared by the renderer and both previews.
;(()=>{
const Ramp=typeof module!=='undefined'?require('./ramp.js'):window.Ramp
const clamp=(v,a,b,d)=>Number.isFinite(+v)&&v!==null&&v!==''?Math.max(a,Math.min(b,+v)):d
// Output size with a short side of 720.
const ratios={'16:9':[1280,720],'9:16':[720,1280],'1:1':[720,720],'4:5':[720,900],'3:4':[720,960],'4:3':[960,720],'21:9':[1680,720],'2:3':[720,1080]}
function size(ratio,resolution){
 const base=Object.hasOwn(ratios,ratio)?ratios[ratio]:ratios['16:9']
 return base.map(x=>2*Math.round(x*resolution/1440))
}
const fill=v=>v==='blur'?'blur':v?'1':''
const covers=v=>fill(v)==='1'
const bg=v=>/^#[0-9a-f]{6}$/i.test(v)?v.toLowerCase():'#000000'
const speed=c=>clamp(c.speed||1,.25,4,1)
// In-between frames are only worth computing for slowed clips.
const slowest=c=>{const ramp=Ramp.clean(c.ramp);return ramp?Ramp.slowest(ramp):speed(c)}
const smooth=c=>c.smooth===true&&slowest(c)<1
const rotate=c=>[90,180,270].includes(+c.rotate)?+c.rotate:0
const zoom=c=>clamp(c.zoom,1,4,1)
const cx=c=>clamp(c.cx,0,1,.5)
const cy=c=>clamp(c.cy,0,1,.5)
const manual=c=>zoom(c)>1||cx(c)!==.5||cy(c)!==.5
// Null when nothing changes, so untouched clips keep their old filter chain.
function adj(c){
 const a=c.adj||{}
 const r={brightness:clamp(a.brightness,-1,1,0),contrast:clamp(a.contrast,0,2,1),saturation:clamp(a.saturation,0,2,1),temperature:clamp(a.temperature,-1,1,0)}
 return r.brightness||r.contrast!==1||r.saturation!==1||r.temperature?r:null
}
// The visible part of a source (width sw, height sh, after turning) and where it lands in a frame fw by fh.
function view(c,sw,sh,fw,fh,cover,x=cx(c),y=cy(c),z=zoom(c)){
 let w=sw/z,h=sh/z
 if(cover){w=Math.min(sw,sh*fw/fh)/z;h=w*fh/fw}
 const k=Math.min(fw/w,fh/h),dw=cover?fw:w*k,dh=cover?fh:h*k
 return {x:(sw-w)*x,y:(sh-h)*y,w,h,dx:(fw-dw)/2,dy:(fh-dh)/2,dw,dh}
}
// Face tracking, not the manual sliders, places the crop when it has seen a face.
function follows(c,opt){
 return !!(opt.face&&covers(opt.fill)&&opt.ratio==='9:16'&&!rotate(c)&&!c.splitScreen)
}
function facePosition(c,opt,t){
 const track=c.track,pts=opt.speaker===false&&track?.neutral||track?.offsets
 if(!follows(c,opt)||!pts?.length||track.hits===0)return null
 const u=Math.min(pts.length-1,Math.max(0,(t-track.start)*track.rate)),k=Math.floor(u)
 return pts[k]+((pts[k+1]??pts[k])-pts[k])*(u-k)
}
// The names are those of the xfade filter of FFmpeg.
const transitionGroups={
 'Mờ và nhòe':{fade:'Mờ chồng',fadeblack:'Tối dần qua đen',fadewhite:'Lóe trắng',fadegrays:'Mờ qua đen trắng',dissolve:'Tan hạt',pixelize:'Vỡ điểm ảnh',hblur:'Nhòe ngang',zoomin:'Phóng to'},
 'Quét':{wipeleft:'Quét sang trái',wiperight:'Quét sang phải',wipeup:'Quét lên',wipedown:'Quét xuống',smoothleft:'Quét mềm sang trái',smoothright:'Quét mềm sang phải',smoothup:'Quét mềm lên',smoothdown:'Quét mềm xuống',diagtl:'Quét chéo lên',diagbr:'Quét chéo xuống',radial:'Quét vòng'},
 'Đẩy, phủ, kéo':{slideleft:'Đẩy sang trái',slideright:'Đẩy sang phải',slideup:'Đẩy lên',slidedown:'Đẩy xuống',coverleft:'Phủ sang trái',coverright:'Phủ sang phải',coverup:'Phủ lên',coverdown:'Phủ xuống',revealleft:'Kéo đi sang trái',revealright:'Kéo đi sang phải',revealup:'Kéo đi lên',revealdown:'Kéo đi xuống'},
 'Mở và khép':{circleopen:'Mở vòng tròn',circleclose:'Khép vòng tròn',circlecrop:'Thu rồi mở vòng tròn',rectcrop:'Thu rồi mở khung',vertopen:'Mở sang hai bên',vertclose:'Khép từ hai bên',horzopen:'Mở lên và xuống',horzclose:'Khép từ trên và dưới',squeezeh:'Ép dẹt',squeezev:'Ép hẹp'},
 'Lát cắt và gió':{hlslice:'Lát cắt sang trái',hrslice:'Lát cắt sang phải',vuslice:'Lát cắt lên',vdslice:'Lát cắt xuống',hlwind:'Gió cuốn sang trái',hrwind:'Gió cuốn sang phải',vuwind:'Gió cuốn lên',vdwind:'Gió cuốn xuống'}
}
const transitions=Object.assign({},...Object.values(transitionGroups))
// Colour looks of a main clip. The first three have their own filters here, the others are those of layers, see Look.
const looks=['warm','bold','mono','cinema','vintage','cool','faded','contrast','soft','noir','sunset','skin','food','nature','teal','film','pastel','moody','summer','mint','night','golden','rose','sepia','bleach','matte','forest','ocean','snow','coffee','retro','drama','clean']
const look=id=>looks.includes(id)?id:''
function trans(c){
 const t=c.trans
 return t&&Object.hasOwn(transitions,t.type)?{type:t.type,duration:clamp(t.duration,.1,2,.5)}:null
}
const resolutions=[480,720,1080,1440,2160],rates=[24,25,30,50,60]
const pick=(list,v,d)=>list.includes(v)?v:d
function output(o={}){
 return {resolution:pick(resolutions,+o.resolution,720),fps:pick(rates,+o.fps,30),codec:pick(['h264','hevc'],o.codec,'h264'),
  quality:pick(['small','standard','high'],o.quality,'standard'),format:pick(['mp4','mov','webm','mp3','wav','gif'],o.format,'mp4'),fade:o.fade===true}
}
const presets={social:{resolution:1080,fps:30,codec:'h264',quality:'standard',format:'mp4'},youtube:{resolution:1080,fps:30,codec:'h264',quality:'high',format:'mp4'},light:{resolution:720,fps:30,codec:'h264',quality:'small',format:'mp4'}}
const gifSeconds=15
// A rough figure for the dialog; real files depend heavily on the picture.
function estimate(o,ratio,seconds){
 if(o.format==='mp3')return seconds*192000/8
 if(o.format==='wav')return seconds*1536000/8
 const [w,h]=size(ratio,o.format==='gif'?480:o.resolution)
 if(o.format==='gif')return 480*(480*h/w)*12*Math.min(seconds,gifSeconds)*.25
 const bits={small:.035,standard:.08,high:.14}[o.quality]*(o.format==='webm'||o.codec==='hevc'?.65:1)
 return seconds*(w*h*o.fps*bits+160000)/8
}
// Source time shown at an output time of a planned clip.
function sourceAt(c,plan,t){
 let u=plan.ramp?plan.ramp.src(t):t*plan.speed
 for(const g of plan.gaps)if(u>=g.a/30-1e-9)u+=(g.b-g.a)/30
 return Math.min(c.end,c.start+u)
}
// Where playback has to jump to when source time t lies inside a removed gap.
function gapEnd(c,plan,t){
 const g=plan.gaps.find(g=>t>=c.start+g.a/30-.005&&t<c.start+g.b/30-.005)
 return g?c.start+g.b/30:null
}
// The linear equivalent of the export's colorchannelmixer and eq filters, for an SVG colour matrix.
function matrix(a){
 const luma=[.299,.587,.114],gain=[1+.25*a.temperature,1,1-.25*a.temperature]
 // Contrast moves brightness only, around mid grey; saturation moves colour only.
 const base=[0,1,2].map(r=>luma.map((l,k)=>((r===k?1:0)-l)*a.saturation+l*a.contrast))
 const offset=(1-a.contrast)*.51+a.brightness*1.164
 return base.map(row=>[...row.map((v,k)=>v*gain[k]),0,offset]).concat([[0,0,0,1,0]])
}
// Plain Vietnamese for technical errors, with what to do next. It lives here because every page and the server
// already load this file. The first pattern that matches wins.
const causes=[
 [/failed to fetch|fetch failed|networkerror|load failed|ECONNREFUSED|ECONNRESET/i,'Mất kết nối với LumaCut. Mở lại Mo-Web.cmd rồi thử lại.'],
 [/ENOSPC|no space left/i,'Ổ đĩa đã đầy. Giải phóng dung lượng rồi thử lại.'],
 [/ENOMEM|out of memory|cannot allocate|allocation failed/i,'Máy không đủ bộ nhớ. Đóng bớt ứng dụng hoặc giảm độ phân giải rồi thử lại.'],
 [/cannot find module|spawn \S+ ENOENT/i,'Thiếu một thành phần của LumaCut. Cài đặt lại rồi thử lại.'],
 [/ENOENT|no such file/i,'Không tìm thấy tệp cần dùng. Kiểm tra tư liệu trong dự án rồi thử lại.'],
 [/\bEIO\b|\bUNKNOWN:/,'Ổ đĩa không trả về dữ liệu. Kiểm tra ổ đĩa hoặc kết nối mạng rồi thử lại.'],
 [/EACCES|EPERM|EBUSY|permission denied/i,'Không truy cập được tệp. Đóng chương trình đang mở tệp đó rồi thử lại.'],
 [/invalid data found|moov atom/i,'Không đọc được tệp này. Tệp có thể bị hỏng, hãy thử tệp khác.'],
 [/play\(\) (failed|request)|user didn't interact/i,'Trình duyệt chưa cho phát. Bấm nút phát thêm một lần.'],
 [/no supported source|NotSupportedError/i,'Trình duyệt không phát được tệp này. Hãy thử tệp MP4 H.264.'],
 [/unexpected (token|end)|JSON/i,'Tệp hoặc dữ liệu không đúng định dạng. Hãy chọn lại tệp.'],
 [/ @ 0x|ffmpeg|ffprobe|filter|codec/i,'Không xử lý được video hoặc âm thanh này. Thử lại, hoặc đổi sang tệp MP4 H.264.']
]
// Signs of a raw dump inside an otherwise Vietnamese message.
const dump=/ @ 0x|Traceback|Error\b|\bCannot |\bundefined\b|\bfailed\b|no such file|[A-Za-z]:\\|\/(Users|home|var|private|tmp)\/|\b(E[A-Z]{2,}|UNKNOWN):/
function friendly(error,quiet){
 const raw=String(error?.message??error??'')
 // Quoted names and hidden paths say nothing about the language of the message.
 const text=raw.replace(/“[^”]*”/g,'“”').replace(/\[đường dẫn\]/g,'[path]')
 if(!raw||/[À-ỹĐđ]/.test(text)&&!/^ff(mpeg|probe) lỗi/.test(text)&&!dump.test(text))return raw
 if(!quiet)console.error(error)
 return causes.find(([pattern])=>pattern.test(text))?.[1]||'Chưa thực hiện được. Hãy thử lại, nếu vẫn lỗi thì tải lại trang.'
}
const api={friendly,ratios,size,fill,covers,bg,speed,slowest,smooth,rotate,zoom,cx,cy,manual,adj,view,follows,facePosition,transitions,trans,transitionGroups,looks,look,resolutions,rates,output,presets,gifSeconds,estimate,sourceAt,gapEnd,matrix}
if(typeof module!=='undefined'){module.exports=api;return}

const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
svg.setAttribute('width','0');svg.setAttribute('height','0');svg.setAttribute('aria-hidden','true')
svg.style.position='absolute'
document.body.append(svg)
const fx={mono:'grayscale(1)',warm:'sepia(.22)',bold:'saturate(1.35) contrast(1.1)'}
// The CSS filter for one clip. id names the SVG matrix, one per preview.
function css(c,id){
 const a=adj(c),own=Object.hasOwn(fx,c.fx)?fx[c.fx]:'',steps=!own&&look(c.fx)?window.Look.matrices({fx:c.fx}):[]
 // Skin smoothing of a main clip is only in the export.
 const tone=c.tone&&window.Tone.clean(c.tone)
 if(a)steps.push(matrix(a))
 if(!steps.length&&!tone)return own||'none'
 let filter=svg.querySelector('#'+id)
 if(!filter){
  filter=document.createElementNS(svg.namespaceURI,'filter')
  filter.id=id;filter.setAttribute('color-interpolation-filters','sRGB');svg.append(filter)
 }
 // The table of the professional grading is more than matrices, so such a filter is built again when it changes.
 const key=tone?JSON.stringify([steps,tone]):''
 if(key!==(filter.dataset.tone||'')){filter.replaceChildren();filter.dataset.tone=key;if(key)window.Look.chain(filter,[...steps,window.Tone.lut(tone)])}
 if(key)return (own+' url(#'+id+')').trim()
 while(filter.children.length>steps.length)filter.lastChild.remove()
 while(filter.children.length<steps.length)filter.append(document.createElementNS(svg.namespaceURI,'feColorMatrix'))
 steps.forEach((m,i)=>{
  const values=m.flat().join(' '),node=filter.children[i]
  if(node.getAttribute('values')!==values)node.setAttribute('values',values)
 })
 return (own+' url(#'+id+')').trim()
}
// Width and height of the picture after turning, and the clip values that really apply to it.
function framed(video,c,opt,m,t){
 const turn=rotate(c),face=facePosition(c,opt,t)
 const vw=video.videoWidth||m?.w||16,vh=video.videoHeight||m?.h||9,flip=!!c.flip
 const [fw,fh]=size(opt.ratio,720)
 const sw=turn%180?vh:vw,sh=turn%180?vw:vh
 const at=face===null?view(c,sw,sh,fw,fh,covers(opt.fill)):view(c,sw,sh,fw,fh,true,flip?1-face:face,.5,1)
 return {turn,vw,vh,sw,sh,fw,fh,flip,face,at}
}
function paintPicture(ctx,video,f,box,dx,dy,dw,dh){
 ctx.save()
 ctx.beginPath();ctx.rect(dx,dy,dw,dh);ctx.clip()
 ctx.translate(dx-box.x*dw/box.w,dy-box.y*dh/box.h);ctx.scale(dw/box.w,dh/box.h)
 ctx.translate(f.sw/2,f.sh/2)
 if(f.flip)ctx.scale(-1,1)
 ctx.rotate(f.turn*Math.PI/180)
 ctx.drawImage(video,-f.vw/2,-f.vh/2,f.vw,f.vh)
 ctx.restore()
}
// The blurred copy behind a fitted picture: drawn small, then enlarged.
function backdrop(canvas,video,f){
 const k=96/Math.min(f.fw,f.fh)
 canvas.width=Math.round(f.fw*k);canvas.height=Math.round(f.fh*k)
 const {at}=f,w=Math.min(at.w,at.h*f.fw/f.fh),h=w*f.fh/f.fw
 const ctx=canvas.getContext('2d')
 ctx.filter='blur(3px)'
 paintPicture(ctx,video,f,{x:at.x+(at.w-w)/2,y:at.y+(at.h-h)/2,w,h},-6,-6,canvas.width+12,canvas.height+12)
}
// The blurred copy behind an unedited clip in AI Clips.
function behind(canvas,video,opt){
 canvas.hidden=fill(opt.fill)!=='blur'||video.readyState<2
 if(!canvas.hidden)backdrop(canvas,video,framed(video,{},opt,null,0))
}
// Positions a preview <video> the way the export frames the clip. Percentages keep it right on resize.
function show(video,c,opt,m,t,id){
 let shot=video.parentElement
 if(!shot.classList.contains('shot')){
  const canvas=document.createElement('canvas')
  canvas.className='backdrop';canvas.hidden=true;canvas.setAttribute('aria-hidden','true')
  shot=document.createElement('div');shot.className='shot'
  video.before(canvas,shot);shot.append(video)
 }
 const canvas=shot.previousElementSibling,frame=shot.parentElement
 const f=framed(video,c,opt,m,t),{at}=f,pct=v=>v*100+'%'
 Object.assign(shot.style,{left:pct(at.dx/f.fw),top:pct(at.dy/f.fh),width:pct(at.dw/f.fw),height:pct(at.dh/f.fh)})
 Object.assign(video.style,{width:pct(f.vw/at.w),height:pct(f.vh/at.h),left:pct((f.sw/2-at.x)/at.w),top:pct((f.sh/2-at.y)/at.h),
  transform:'translate(-50%,-50%)'+(f.flip?' scaleX(-1)':'')+(f.turn?' rotate('+f.turn+'deg)':''),filter:css(c,id)})
 const blur=fill(opt.fill)==='blur'
 frame.style.background=fill(opt.fill)?'#000':bg(opt.bg)
 canvas.hidden=!blur||video.readyState<2
 canvas.style.filter=css(c,id)
 if(!canvas.hidden)backdrop(canvas,video,f)
}
// The current frame as the export frames and colours it, without captions or layers.
function still(video,c,opt,m,t,resolution,id){
 const f=framed(video,c,opt,m,t),[w,h]=size(opt.ratio,resolution),k=w/f.fw,{at}=f
 const canvas=document.createElement('canvas')
 canvas.width=w;canvas.height=h
 const ctx=canvas.getContext('2d')
 ctx.fillStyle=fill(opt.fill)?'#000':bg(opt.bg);ctx.fillRect(0,0,w,h)
 if(fill(opt.fill)==='blur'){
  const back=document.createElement('canvas')
  backdrop(back,video,f)
  ctx.filter=css(c,id)
  ctx.drawImage(back,0,0,w,h)
 }
 ctx.filter=css(c,id)
 paintPicture(ctx,video,f,at,at.dx*k,at.dy*k,at.dw*k,at.dh*k)
 return canvas
}
// A lost connection reaches every page through this error. The type stays, because callers check it.
const request=window.fetch.bind(window)
window.fetch=(...args)=>request(...args).catch(e=>{
 throw e.name==='TypeError'?new TypeError(friendly(e)):e
})
window.Track={...api,css,show,still,behind}
})()

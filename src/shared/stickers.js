'use strict'
// The sticker shelf: arrows, frames, signs and faces drawn here as SVG, so nothing has to be licensed or downloaded.
// A sticker becomes a PNG with transparency and is an ordinary picture layer from then on. A moving one is drawn as a
// loop of frames, packed here as an animated WebP, and imported as a see-through video.
;(()=>{
 const hex=v=>/^#[0-9a-f]{6}$/i.test(v)?v.toLowerCase():''
 const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16))
 // The colour moved towards black (part below 0) or white.
 const shade=(c,part)=>'#'+rgb(c).map(v=>Math.round(part<0?v*(1+part):v+(255-v)*part).toString(16).padStart(2,'0')).join('')
 // Black or white, whichever reads better on the colour.
 const ink=c=>{const [r,g,b]=rgb(c);return .299*r+.587*g+.114*b>150?'#161616':'#ffffff'}
 const line=(c,d,w=9,more='')=>'<path d="'+d+'" fill="none" stroke="'+c+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"'+more+'/>'
 const fill=(c,d,more='')=>'<path d="'+d+'" fill="'+c+'"'+more+'/>'
 const disc=(c,x,y,r,more='')=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"'+more+'/>'
 const point=(x,y,r,a)=>(x+r*Math.sin(a)).toFixed(2)+' '+(y-r*Math.cos(a)).toFixed(2)
 // A star with n points between two radii.
 const star=(x,y,n,outer,inner)=>'M'+Array.from({length:2*n},(_,i)=>point(x,y,i%2?inner:outer,i*Math.PI/n)).join('L')+'Z'
 const text=(c,s,x,y,size,more='')=>'<text x="'+x+'" y="'+y+'" fill="'+c+'" font-family="Arial,Helvetica,sans-serif" font-weight="bold" font-size="'+size+'" text-anchor="middle"'+more+'>'+s+'</text>'
 // A word on a plate; the width follows the word.
 const badge=(name,word,color,w,extra)=>({name,color,w,h:44,draw:c=>'<rect x="2" y="2" width="'+(w-4)+'" height="40" rx="'+(extra?.square?6:20)+'" fill="'+c+'"/>'+(extra?.icon?.(ink(c),c)||'')+text(ink(c),word,extra?.icon?w/2+13:w/2,30,22)})
 const face=(name,inside)=>({name,color:'#ffd23f',draw:c=>disc(c,50,50,46,' stroke="'+shade(c,-.25)+'" stroke-width="3"')+inside(shade(c,-.75),c)})
 const sparkle=(c,x,y,r,more='')=>fill(c,'M'+x+' '+(y-r)+'Q'+x+' '+y+' '+(x+r)+' '+y+'Q'+x+' '+y+' '+x+' '+(y+r)+'Q'+x+' '+y+' '+(x-r)+' '+y+'Q'+x+' '+y+' '+x+' '+(y-r)+'Z',more)
 const eyes=k=>'<ellipse cx="34" cy="42" rx="5.5" ry="8" fill="'+k+'"/><ellipse cx="66" cy="42" rx="5.5" ry="8" fill="'+k+'"/>'
 const heart='M50 90C20 66 6 50 6 31C6 17 17 8 29 8C38 8 46 13 50 21C54 13 62 8 71 8C83 8 94 17 94 31C94 50 80 66 50 90Z'
 const bubble='M20 8H100Q114 8 114 22V56Q114 70 100 70H52L30 90V70H20Q6 70 6 56V22Q6 8 20 8Z'
 // Moving stickers draw by the phase t of their loop, from 0 up to 1; the loop closes because t=1 draws as t=0.
 const TAU=2*Math.PI,num=v=>+v.toFixed(3),clip=v=>Math.max(0,Math.min(1,v))
 const ease=v=>{const k=clip(v);return k*k*(3-2*k)}
 // 1 at the middle, falling smoothly to 0 a width away.
 const bump=(t,middle,width)=>ease(1-Math.abs(t-middle)/width)
 const group=(more,inside)=>'<g '+more+'>'+inside+'</g>'
 const around=(x,y,sx,sy=sx)=>'transform="translate('+x+' '+y+') scale('+num(sx)+' '+num(sy)+') translate('+-x+' '+-y+')"'
 // period is the length of the loop in seconds; still is the phase shown when nothing may move.
 const moving=(name,color,period,draw,more)=>({name,color,period,draw,...more})
 const flamePath='M42 3C46 24 74 34 74 63C74 84 59 97 40 97C21 97 6 84 6 64C6 50 14 42 20 31C24 38 26 42 31 44C28 28 32 14 42 3Z'
 const flameCore='M42 45C45 56 58 60 58 75C58 87 50 93 40 93C30 93 22 86 22 75C22 67 27 62 30 56C32 61 34 63 37 64C36 57 38 50 42 45Z'
 const bellPath='M45 6C25 6 18 22 18 40C18 60 12 66 7 74H83C78 66 72 60 72 40C72 22 65 6 45 6Z'
 // w and h are the size of the drawing, 100 by 100 unless given. color is what it starts with; pop lets it come in with
 // a bounce, which suits a sign but not a frame.
 const groups={
  'Mũi tên và chỉ dẫn':{
   arrow:{name:'Mũi tên',color:'#ff3b30',w:120,h:80,draw:c=>fill(c,'M6 28H66V6L114 40L66 74V52H6Z')},
   arrowthin:{name:'Mũi tên mảnh',color:'#ff3b30',w:120,h:60,draw:c=>line(c,'M8 30H108M84 10L110 30L84 50')},
   arrowcurve:{name:'Mũi tên cong',color:'#ffd60a',w:120,h:90,draw:c=>line(c,'M10 78C14 30 54 8 100 26M78 6L104 27L76 44')},
   arrowloop:{name:'Mũi tên vẽ tay',color:'#ffd60a',w:140,h:90,draw:c=>line(c,'M8 66C34 78 66 66 70 42C73 24 52 20 51 38C50 62 90 66 126 34M102 28L129 31L122 58',7)},
   arrowboth:{name:'Mũi tên hai đầu',color:'#ffffff',w:140,h:60,draw:c=>line(c,'M12 30H128M32 10L10 30L32 50M108 10L130 30L108 50')},
   ringhand:{name:'Khoanh vẽ tay',color:'#ff3b30',w:140,h:90,draw:c=>line(c,'M96 12C50 -2 8 18 8 46C8 74 48 84 82 80C116 76 134 60 130 40C126 18 84 6 46 18',6)},
   underline:{name:'Gạch chân',color:'#ffd60a',w:160,h:34,draw:c=>line(c,'M8 14C50 6 110 6 152 11M30 27C64 20 104 20 134 24',6)},
   pointer:{name:'Con trỏ chuột',color:'#ffffff',w:70,h:100,pop:true,draw:c=>fill(c,'M8 6V80L26 64L38 92L51 86L39 59L63 58Z',' stroke="'+ink(c)+'" stroke-width="5" stroke-linejoin="round"')},
   target:{name:'Tâm ngắm',color:'#ff3b30',draw:c=>line(c,'M50 4V26M50 74V96M4 50H26M74 50H96',6)+'<circle cx="50" cy="50" r="32" fill="none" stroke="'+c+'" stroke-width="6"/>'+disc(c,50,50,6)}
  },
  'Khung và hình khối':{
   ring:{name:'Vòng tròn',color:'#ff3b30',draw:c=>'<circle cx="50" cy="50" r="45" fill="none" stroke="'+c+'" stroke-width="6"/>'},
   frame:{name:'Khung chữ nhật',color:'#ff3b30',w:160,h:100,draw:c=>'<rect x="4" y="4" width="152" height="92" rx="3" fill="none" stroke="'+c+'" stroke-width="6"/>'},
   frameround:{name:'Khung bo góc',color:'#ffd60a',w:160,h:100,draw:c=>'<rect x="4" y="4" width="152" height="92" rx="20" fill="none" stroke="'+c+'" stroke-width="6"/>'},
   framedash:{name:'Khung nét đứt',color:'#ffffff',w:160,h:100,draw:c=>'<rect x="5" y="5" width="150" height="90" rx="10" fill="none" stroke="'+c+'" stroke-width="6" stroke-dasharray="15 9.4"/>'},
   corners:{name:'Bốn góc',color:'#ffffff',w:160,h:100,draw:c=>line(c,'M6 30V6H30M130 6H154V30M154 70V94H130M30 94H6V70',7)},
   disc:{name:'Hình tròn đặc',color:'#ff3b30',draw:c=>disc(c,50,50,48)},
   plate:{name:'Hộp đặc',color:'#111111',w:160,h:60,draw:c=>'<rect x="1" y="1" width="158" height="58" rx="10" fill="'+c+'"/>'},
   bar:{name:'Đường kẻ',color:'#ffffff',w:200,h:12,draw:c=>'<rect width="200" height="12" rx="6" fill="'+c+'"/>'},
   triangle:{name:'Tam giác',color:'#ffd60a',draw:c=>fill(c,'M50 8L95 90H5Z',' stroke="'+c+'" stroke-width="6" stroke-linejoin="round"')},
   speech:{name:'Bong bóng thoại',color:'#ffffff',w:120,h:96,pop:true,draw:c=>fill(c,bubble,' stroke="'+shade(ink(c),.1)+'" stroke-width="4" stroke-linejoin="round"')},
   thought:{name:'Bong bóng nghĩ',color:'#ffffff',w:120,h:100,pop:true,draw:c=>{
    const k=' stroke="'+shade(ink(c),.1)+'" stroke-width="4"'
    return fill(c,'M32 68C14 70 4 58 9 46C1 34 12 20 26 22C32 6 56 2 66 13C80 3 101 11 101 27C117 33 117 54 102 58C98 70 80 74 70 66C60 76 40 76 32 68Z',k)+disc(c,30,83,7,k)+disc(c,15,93,4,k)
   }},
   ribbon:{name:'Dải ruy băng',color:'#ff3b30',w:180,h:60,draw:c=>fill(shade(c,-.35),'M2 18H40V56H2L15 37ZM178 18H140V56H178L165 37Z')+'<rect x="24" y="4" width="132" height="42" fill="'+c+'"/>'}
  },
  'Dấu hiệu nhấn mạnh':{
   check:{name:'Dấu đúng',color:'#22c55e',pop:true,draw:c=>disc(c,50,50,47)+line(ink(c),'M27 52L44 69L75 34',11)},
   cross:{name:'Dấu sai',color:'#ef4444',pop:true,draw:c=>disc(c,50,50,47)+line(ink(c),'M33 33L67 67M67 33L33 67',11)},
   warning:{name:'Cảnh báo',color:'#ffc400',pop:true,draw:c=>fill(c,'M50 10L94 88H6Z',' stroke="'+c+'" stroke-width="9" stroke-linejoin="round"')+line(ink(c),'M50 37V60',9)+disc(ink(c),50,76,5.5)},
   question:{name:'Dấu hỏi',color:'#3b82f6',pop:true,draw:c=>disc(c,50,50,47)+line(ink(c),'M35 39C35 20 66 21 66 40C66 53 50 52 50 64',9)+disc(ink(c),50,79,6)},
   exclaim:{name:'Chấm than',color:'#ff3b30',w:50,pop:true,draw:c=>fill(c,'M12 6H38L33 66H17Z',' stroke="'+c+'" stroke-width="5" stroke-linejoin="round"')+disc(c,25,85,10)},
   star:{name:'Ngôi sao',color:'#ffd60a',pop:true,draw:c=>fill(c,star(50,54,5,46,20),' stroke="'+shade(c,-.2)+'" stroke-width="4" stroke-linejoin="round"')},
   burst:{name:'Nổ sao',color:'#ff3b30',pop:true,draw:c=>fill(c,star(50,50,14,49,37))},
   boom:{name:'Vụ nổ',color:'#ffd60a',w:120,pop:true,draw:c=>fill('#ff3b30','M60 4L70 26L92 10L88 34L116 32L98 50L116 68L88 66L92 90L70 74L60 96L50 74L28 90L32 66L4 68L22 50L4 32L32 34L28 10L50 26Z')+fill(c,'M60 24L67 38L80 30L79 43L95 43L84 51L95 60L79 59L80 73L67 63L60 78L53 63L40 73L41 59L25 60L36 51L25 43L41 43L40 30L53 38Z')},
   spark:{name:'Lấp lánh',color:'#ffd60a',pop:true,draw:c=>[[42,56,40],[80,22,18],[82,82,13]].map(([x,y,r])=>sparkle(c,x,y,r)).join('')},
   bolt:{name:'Tia chớp',color:'#ffd60a',w:70,pop:true,draw:c=>fill(c,'M42 4L8 56H32L24 96L62 40H38Z',' stroke="'+shade(c,-.3)+'" stroke-width="4" stroke-linejoin="round"')},
   fire:{name:'Ngọn lửa',color:'#ff6b1a',w:80,pop:true,draw:c=>fill(c,flamePath)+fill('#ffd23f',flameCore)},
   bulb:{name:'Ý tưởng',color:'#ffd60a',w:80,pop:true,draw:c=>fill(c,'M40 5C20 5 7 20 7 38C7 52 17 58 23 70H57C63 58 73 52 73 38C73 20 60 5 40 5Z',' stroke="'+shade(c,-.3)+'" stroke-width="4"')+line('#6b7280','M27 79H53M31 90H49',7)}
  },
  'Cảm xúc':{
   heart:{name:'Trái tim',color:'#ff2d55',pop:true,draw:c=>fill(c,heart)+line(shade(c,.55),'M22 34C22 27 26 23 31 22',6)},
   like:{name:'Thích',color:'#2f7bff',pop:true,draw:c=>'<rect x="6" y="44" width="19" height="48" rx="5" fill="'+shade(c,-.25)+'"/>'+fill(c,'M31 48L49 12C59 9 65 18 62 28L58 40H84C92 40 96 47 94 54L86 84C84 90 80 92 74 92H44C38 92 31 88 31 84Z')},
   smile:face('Cười',k=>eyes(k)+line(k,'M28 62C38 78 62 78 72 62',6)),
   laugh:face('Cười to',k=>line(k,'M24 43C28 33 38 33 42 43M58 43C62 33 72 33 76 43',6)+fill(k,'M24 56H76C76 92 24 92 24 56Z')+fill('#ff5a6e','M36 78C42 70 58 70 64 78C56 85 44 85 36 78Z')),
   cry:face('Cười ra nước mắt',k=>line(k,'M24 43C28 33 38 33 42 43M58 43C62 33 72 33 76 43',6)+fill(k,'M26 56H74C74 88 26 88 26 56Z')+fill('#38bdf8','M20 48C10 58 6 68 13 72C21 76 25 64 20 48ZM80 48C90 58 94 68 87 72C79 76 75 64 80 48Z')),
   love:face('Yêu thích',k=>['translate(16 24) scale(.34)','translate(50 24) scale(.34)'].map(t=>'<path d="'+heart+'" transform="'+t+'" fill="#ff2d55"/>').join('')+line(k,'M30 66C40 80 60 80 70 66',6)),
   wow:face('Bất ngờ',k=>eyes(k)+'<ellipse cx="50" cy="71" rx="10" ry="14" fill="'+k+'"/>'+line(k,'M25 26C29 22 34 21 38 22M62 22C66 21 71 22 75 26',4)),
   sad:face('Buồn',k=>eyes(k)+line(k,'M32 74C40 62 60 62 68 74',6)),
   angry:face('Tức giận',k=>eyes(k)+line(k,'M24 27L42 35M76 27L58 35M34 73C42 64 58 64 66 73',6)),
   cool:face('Ngầu',k=>fill(k,'M14 34H86L82 48C78 58 60 58 56 44H44C40 58 22 58 18 48Z')+line(k,'M34 70C44 78 58 76 68 66',6))
  },
  'Nút và nhãn':{
   subscribe:badge('Đăng ký','ĐĂNG KÝ','#ff0033',156,{square:true,icon:k=>fill(k,'M17 13L34 22L17 31Z')}),
   follow:badge('Theo dõi','THEO DÕI','#ff2d55',166,{icon:k=>line(k,'M25 14V30M17 22H33',5)}),
   bell:{name:'Chuông',color:'#ffd60a',w:90,pop:true,draw:c=>fill(c,bellPath,' stroke="'+shade(c,-.3)+'" stroke-width="4" stroke-linejoin="round"')+disc(shade(c,-.3),45,86,9)},
   fresh:badge('Mới','MỚI','#22c55e',84),
   hot:badge('Hot','HOT','#ff3b30',84),
   sale:badge('Giảm giá','GIẢM GIÁ','#ff3b30',142,{square:true}),
   free:badge('Miễn phí','MIỄN PHÍ','#2f7bff',142),
   link:badge('Link bên dưới','LINK BÊN DƯỚI','#111111',236,{icon:k=>line(k,'M24 11V31M16 24L24 32L32 24',5)}),
   more:badge('Xem tiếp','XEM TIẾP','#ffd60a',164,{icon:k=>line(k,'M16 13L24 22L16 31M27 13L35 22L27 31',5)}),
   tip:badge('Mẹo hay','MẸO HAY','#7c3aed',134)
  },
  'Nhãn dán động':{
   beat:moving('Tim đập','#ff2d55',1.2,(c,t)=>group(around(50,50,.84*(1+.15*bump(t,.15,.14)+.1*bump(t,.38,.14))),fill(c,heart)+line(shade(c,.55),'M22 34C22 27 26 23 31 22',6))),
   blink:moving('Mũi tên nhấp nháy','#ff3b30',1,(c,t)=>group('opacity="'+(t*2%1<.6?1:.2)+'" transform="translate('+num(4*Math.sin(TAU*t*2))+' 0)"',fill(c,'M8 28H66V6L114 40L66 74V52H8Z')),{w:120,h:80}),
   // It rings for the first part of the loop and then rests.
   ringing:moving('Chuông rung','#ffd60a',1.6,(c,t)=>{
    const loud=clip(1-t/.7),dark=shade(c,-.3)
    return group('transform="rotate('+num(18*loud*Math.sin(TAU*t*5/.7))+' 60 14)"',group('transform="translate(15 3)"',fill(c,bellPath,' stroke="'+dark+'" stroke-width="4" stroke-linejoin="round"')+disc(dark,45,86,9)))+(loud?line(c,'M14 30Q7 42 9 56M106 30Q113 42 111 56',5,' opacity="'+num(loud)+'"'):'')
   },{w:120,still:.04}),
   confetti:moving('Pháo giấy','#ff3b30',1.6,(c,t)=>Array.from({length:18},(_,i)=>{
    const a=i*TAU/18+(i%2?.12:0),far=(28+i*7%15)*(1-(1-t)**3),x=num(50+far*Math.sin(a)),y=num(46-far*Math.cos(a)+9*t*t)
    return '<rect x="'+num(x-2.5)+'" y="'+num(y-4)+'" width="5" height="8" rx="1" fill="'+[c,shade(c,.55),shade(c,-.3),'#ffffff'][i%4]+'" opacity="'+num(clip((1-t)/.35))+'" transform="rotate('+num(i*40+(i%2?360:-360)*t)+' '+x+' '+y+')"/>'
   }).join(''),{still:.4}),
   twinkle:moving('Lấp lánh xoay','#ffd60a',1.6,(c,t)=>[[40,56,36],[78,22,18],[80,80,14]].map(([x,y,r],i)=>sparkle(c,x,y,num(r*(.65+.35*Math.cos(TAU*(t+i/3)))),' transform="rotate('+num(18*Math.sin(TAU*(t+i/3)))+' '+x+' '+y+')"')).join('')),
   flame:moving('Lửa cháy','#ff6b1a',1,(c,t)=>group(around(40,97,1+.05*Math.sin(TAU*2*t+1),.95+.05*Math.sin(TAU*3*t)),group('transform="translate(40 97) skewX('+num(4*Math.sin(TAU*t))+') translate(-40 -97)"',fill(c,flamePath)))+group(around(40,93,1+.08*Math.sin(TAU*3*t+2),.92+.08*Math.sin(TAU*2*t+4)),fill('#ffd23f',flameCore)),{w:80}),
   bars:moving('Sóng âm','#22c55e',1.2,(c,t)=>[1,2,3,1,3,2,1].map((k,i)=>{
    const h=num(14+52*(.5+.5*Math.sin(TAU*k*t+i*1.9)))
    return '<rect x="'+(7+i*16)+'" y="'+num(40-h/2)+'" width="10" height="'+h+'" rx="5" fill="'+c+'"/>'
   }).join(''),{w:120,h:80,still:.1}),
   loading:moving('Vòng tải','#ffffff',1,(c,t)=>'<circle cx="50" cy="50" r="40" fill="none" stroke="'+c+'" stroke-width="10" opacity="0.25"/><circle cx="50" cy="50" r="40" fill="none" stroke="'+c+'" stroke-width="10" stroke-linecap="round" stroke-dasharray="75 176.33" transform="rotate('+num(360*t)+' 50 50)"/>'),
   // The pointer comes, presses the button, which then says it is done, and goes back.
   press:moving('Bấm nút đăng ký','#ff0033',2,(c,t)=>{
    const near=ease(t/.3)*(1-ease((t-.65)/.3)),done=t>=.38&&t<.85,plate=done?'#5f6368':c
    const x=num(143-41*near),y=num(63-25*near)
    return group(around(86,34,1-.08*bump(t,.37,.08)),'<rect x="8" y="8" width="156" height="52" rx="10" fill="'+plate+'"/>'+text(ink(plate),done?'ĐÃ ĐĂNG KÝ':'ĐĂNG KÝ',86,41,done?18:22))+fill('#ffffff','M'+x+' '+y+'v30l7-7l5 11l7-3l-5-11h10Z',' stroke="#161616" stroke-width="3" stroke-linejoin="round"')
   },{w:170,h:100,still:.1}),
   tap:moving('Ngón tay chạm','#ffffff',1.2,(c,t)=>{
    const away=1-ease((t-.1)/.25)*(1-ease((t-.55)/.3)),wave=clip((t-.35)/.45)
    return (wave>0&&wave<1?'<circle cx="40" cy="32" r="'+num(6+23*wave)+'" fill="none" stroke="'+c+'" stroke-width="5" opacity="'+num(1-wave)+'"/>':'')+group('transform="translate(0 '+num(9*away)+')"',fill(c,'M32 38C32 27 48 27 48 38V64C50 56 62 57 62 66C64 59 76 61 76 70C78 65 88 66 88 76V92C88 108 76 116 64 116H54C43 116 37 110 31 101L17 80C13 71 24 67 30 75L32 78Z',' stroke="'+ink(c)+'" stroke-width="4" stroke-linejoin="round"'))
   },{h:130,still:.5}),
   typing:moving('Đang gõ','#ffffff',1.2,(c,t)=>fill(c,bubble,' stroke="'+shade(ink(c),.1)+'" stroke-width="4" stroke-linejoin="round"')+[0,1,2].map(i=>{
    const up=Math.max(0,Math.sin(TAU*(t-i*.15)))
    return disc(ink(c),38+i*22,num(42-9*up),7.5,' opacity="'+num(.4+.6*up)+'"')
   }).join(''),{w:120,h:96,still:.4}),
   drawcheck:moving('Vẽ dấu đúng','#22c55e',1.6,(c,t)=>{
    const ring=ease(t/.35),tick=ease((t-.35)/.25),stroke=' fill="none" stroke="'+c+'" stroke-linecap="round" stroke-linejoin="round"'
    return group('opacity="'+num(clip((1-t)/.12))+'"',(ring?'<circle cx="50" cy="50" r="43" stroke-width="8" stroke-dasharray="'+num(270.18*ring)+' 300" transform="rotate(-90 50 50)"'+stroke+'/>':'')+(tick?'<path d="M28 52L43 67L73 36" stroke-width="10" stroke-dasharray="'+num(64.4*tick)+' 90"'+stroke+'/>':''))
   },{still:.75})
  }
 }
 // Frames of a moving sticker in a second: the frame time is a whole number of milliseconds, as WebP wants it.
 const FPS=25
 for(const id of ['subscribe','follow','fresh','hot','sale','free','link','more','tip'])groups['Nút và nhãn'][id].pop=true
 for(const x of Object.values(groups['Cảm xúc']))x.pop=true
 const all=Object.assign({},...Object.values(groups))
 const get=id=>typeof id==='string'&&Object.hasOwn(all,id)?all[id]:null
 // What a layer says about its sticker, or null. Project files are not trusted.
 const clean=raw=>{const s=get(raw?.id);return s?{id:raw.id,color:hex(raw.color)||s.color}:null}
 // The drawing as a whole SVG file. long is the length of its longer side in pixels; both sides are even numbers.
 // phase is where in its loop a moving sticker is drawn.
 function svg(id,color,long=1000,phase){
  const s=get(id)
  if(!s)throw Error('Không có nhãn dán này.')
  const {w=100,h=100}=s,k=long/Math.max(w,h),even=x=>Math.max(2,2*Math.round(x*k/2)),W=even(w),H=even(h)
  return {w:W,h:H,svg:'<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" viewBox="0 0 '+w+' '+h+'">'+s.draw(hex(color)||s.color,phase??s.still??0)+'</svg>'}
 }
 const bytes=s=>Uint8Array.from(s,x=>x.charCodeAt(0))
 const little=(v,n)=>Uint8Array.from({length:n},(_,i)=>v>>>8*i&255)
 const join=parts=>{const out=new Uint8Array(parts.reduce((n,x)=>n+x.length,0));let at=0;for(const x of parts){out.set(x,at);at+=x.length}return out}
 const chunk=(type,...parts)=>{const data=join(parts);return join([bytes(type),little(data.length,4),data,new Uint8Array(data.length&1)])}
 // The picture of a still WebP file, without the chunks around it.
 function picture(file){
  const out=[]
  for(let i=12;i+8<=file.length;){
   const size=file[i+4]+256*file[i+5]+65536*file[i+6]+16777216*file[i+7],type=String.fromCharCode(...file.subarray(i,i+4)),next=i+8+size+(size&1)
   if(['ALPH','VP8 ','VP8L'].includes(type))out.push(chunk(type,file.subarray(i+8,i+8+size)))
   i=next
  }
  return join(out)
 }
 // Still WebP files as one animated WebP on a see-through canvas. A frame is {file,ms} and, if it does not fill the
 // canvas and replace what is there, also x, y, w, h (x and y even), blend and dispose.
 function animation(width,height,frames){
  const body=join([bytes('WEBP'),chunk('VP8X',Uint8Array.of(0x12,0,0,0),little(width-1,3),little(height-1,3)),chunk('ANIM',new Uint8Array(6)),
   ...frames.map(f=>chunk('ANMF',little((f.x||0)/2,3),little((f.y||0)/2,3),little((f.w||width)-1,3),little((f.h||height)-1,3),little(f.ms,3),Uint8Array.of((f.blend?0:2)|(f.dispose?1:0)),picture(f.file)))])
  return join([bytes('RIFF'),little(body.length,4),body])
 }
 const api={groups,get,clean,svg,animation,FPS}
 if(typeof module!=='undefined')module.exports=api;else window.Stickers=api
})()

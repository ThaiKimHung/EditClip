'use strict'
// The sticker shelf: arrows, frames, signs and faces drawn here as SVG, so nothing has to be licensed or downloaded.
// A sticker becomes a PNG with transparency and is an ordinary picture layer from then on.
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
 const eyes=k=>'<ellipse cx="34" cy="42" rx="5.5" ry="8" fill="'+k+'"/><ellipse cx="66" cy="42" rx="5.5" ry="8" fill="'+k+'"/>'
 const heart='M50 90C20 66 6 50 6 31C6 17 17 8 29 8C38 8 46 13 50 21C54 13 62 8 71 8C83 8 94 17 94 31C94 50 80 66 50 90Z'
 const bubble='M20 8H100Q114 8 114 22V56Q114 70 100 70H52L30 90V70H20Q6 70 6 56V22Q6 8 20 8Z'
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
   spark:{name:'Lấp lánh',color:'#ffd60a',pop:true,draw:c=>[[42,56,40],[80,22,18],[82,82,13]].map(([x,y,r])=>fill(c,'M'+x+' '+(y-r)+'Q'+x+' '+y+' '+(x+r)+' '+y+'Q'+x+' '+y+' '+x+' '+(y+r)+'Q'+x+' '+y+' '+(x-r)+' '+y+'Q'+x+' '+y+' '+x+' '+(y-r)+'Z')).join('')},
   bolt:{name:'Tia chớp',color:'#ffd60a',w:70,pop:true,draw:c=>fill(c,'M42 4L8 56H32L24 96L62 40H38Z',' stroke="'+shade(c,-.3)+'" stroke-width="4" stroke-linejoin="round"')},
   fire:{name:'Ngọn lửa',color:'#ff6b1a',w:80,pop:true,draw:c=>fill(c,'M42 3C46 24 74 34 74 63C74 84 59 97 40 97C21 97 6 84 6 64C6 50 14 42 20 31C24 38 26 42 31 44C28 28 32 14 42 3Z')+fill('#ffd23f','M42 45C45 56 58 60 58 75C58 87 50 93 40 93C30 93 22 86 22 75C22 67 27 62 30 56C32 61 34 63 37 64C36 57 38 50 42 45Z')},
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
   bell:{name:'Chuông',color:'#ffd60a',w:90,pop:true,draw:c=>fill(c,'M45 6C25 6 18 22 18 40C18 60 12 66 7 74H83C78 66 72 60 72 40C72 22 65 6 45 6Z',' stroke="'+shade(c,-.3)+'" stroke-width="4" stroke-linejoin="round"')+disc(shade(c,-.3),45,86,9)},
   fresh:badge('Mới','MỚI','#22c55e',84),
   hot:badge('Hot','HOT','#ff3b30',84),
   sale:badge('Giảm giá','GIẢM GIÁ','#ff3b30',142,{square:true}),
   free:badge('Miễn phí','MIỄN PHÍ','#2f7bff',142),
   link:badge('Link bên dưới','LINK BÊN DƯỚI','#111111',236,{icon:k=>line(k,'M24 11V31M16 24L24 32L32 24',5)}),
   more:badge('Xem tiếp','XEM TIẾP','#ffd60a',164,{icon:k=>line(k,'M16 13L24 22L16 31M27 13L35 22L27 31',5)}),
   tip:badge('Mẹo hay','MẸO HAY','#7c3aed',134)
  }
 }
 for(const id of ['subscribe','follow','fresh','hot','sale','free','link','more','tip'])groups['Nút và nhãn'][id].pop=true
 for(const x of Object.values(groups['Cảm xúc']))x.pop=true
 const all=Object.assign({},...Object.values(groups))
 const get=id=>typeof id==='string'&&Object.hasOwn(all,id)?all[id]:null
 // What a layer says about its sticker, or null. Project files are not trusted.
 const clean=raw=>{const s=get(raw?.id);return s?{id:raw.id,color:hex(raw.color)||s.color}:null}
 // The drawing as a whole SVG file. long is the length of its longer side in pixels; both sides are even numbers.
 function svg(id,color,long=1000){
  const s=get(id)
  if(!s)throw Error('Không có nhãn dán này.')
  const {w=100,h=100}=s,k=long/Math.max(w,h),even=x=>Math.max(2,2*Math.round(x*k/2)),W=even(w),H=even(h)
  return {w:W,h:H,svg:'<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" viewBox="0 0 '+w+' '+h+'">'+s.draw(hex(color)||s.color)+'</svg>'}
 }
 const api={groups,get,clean,svg}
 if(typeof module!=='undefined')module.exports=api;else window.Stickers=api
})()

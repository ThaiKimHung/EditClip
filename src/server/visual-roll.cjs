'use strict'
const fs=require('node:fs'),p=require('node:path')
const ai=p.join(__dirname,'../../ai')
const cache=new Map()
let model
// ImageNet class ranges share local Vietnamese and English search phrases.
const groups=[
 ['0-6 389-397','cá|fish|đại dương'],['7-24 80-100 127-146','chim|bird|birds'],
 ['25-32','ếch|frog'],['33-37','rùa|turtle'],['52-68','rắn|snake'],
 ['147-148','cá voi|whale'],['151-268','chó|cún|thú cưng|dog|dogs|puppy|pet'],
 ['281-285','mèo|mèo con|thú cưng|cat|cats|kitten|pet'],['291','sư tử|lion'],['292','hổ|tiger'],
 ['294-297','gấu|bear'],['309-327','côn trùng|insect'],['330-332','thỏ|rabbit'],
 ['365-382','khỉ|monkey'],['385-386','voi|elephant'],
 ['402 546','đàn guitar|ghi ta|guitar|âm nhạc'],['403-405 895','máy bay|chuyến bay|airplane|flight'],
 ['407 823 845','y tế|bệnh viện|bác sĩ|sức khỏe|hospital|doctor'],
 ['409 530 531 892','đồng hồ|thời gian|clock|time'],['415 509 930-932 961','bánh|tiệm bánh|bakery|bread'],
 ['422 543 747','tập gym|thể hình|tập luyện|gym|workout'],
 ['429 430 560 574 768 805 852 890','thể thao|sport|sports'],
 ['805','bóng đá|soccer|football'],['440 441','bia|beer'],['444 671','xe đạp|đạp xe|bicycle|bike'],
 ['453 454 624 921','sách|đọc sách|thư viện|học tập|book|books|library'],
 ['466 705 820 829','tàu hỏa|tàu điện|đường sắt|train'],
 ['468 479 511 609 627 656 661 717 751 817','ô tô|xe hơi|lái xe|car|cars|driving'],
 ['472 484 510 625 628 780 814 871','tàu thuyền|thuyền|tàu biển|boat|ship'],
 ['483 497 538 663 668 698','kiến trúc|công trình|architecture'],
 ['487 528 707','điện thoại|di động|smartphone|phone'],
 ['504 505 550 967','cà phê|cafe|cà phê sữa|coffee|espresso'],
 ['508 527 620 664 673 681 782 916','máy tính|laptop|màn hình|công nghệ|lập trình|computer|technology|coding'],
 ['526 527 620 681','làm việc|văn phòng|office|work'],
 ['532 762 922 923','nhà hàng|ăn uống|ăn tối|restaurant|dinner'],
 ['541 579 687 776 881 889','âm nhạc|nhạc cụ|music'],
 ['567 651 827 909','nấu ăn|nhà bếp|vào bếp|cooking|kitchen'],
 ['582 790 791','mua sắm|siêu thị|shopping|supermarket'],
 ['598 851','tivi|ti vi|truyền hình|television'],
 ['622 732 759 872','máy ảnh|nhiếp ảnh|chụp ảnh|quay phim|camera|photography'],
 ['650','micro|microphone|podcast|ghi âm|thu âm'],['654 779 874','xe buýt|bus'],
 ['665 670','xe máy|mô tô|motorcycle'],['719 893','tiết kiệm|tiền bạc|tài chính|money|finance'],
 ['849','trà|ấm trà|tea'],['919 920','giao thông|đường phố|traffic|street'],
 ['924-935 959-965','món ăn|đồ ăn|ẩm thực|food'],['936-947','rau củ|rau xanh|vegetables'],
 ['948-957','trái cây|hoa quả|fruit'],['954','chuối|banana'],['963','pizza'],
 ['970 972 979 980','núi|leo núi|thiên nhiên|mountain|nature'],
 ['973 976 977 978','biển|bãi biển|đại dương|beach|sea|ocean'],
 ['975','hồ nước|bờ hồ|lake'],['984-986','hoa|bông hoa|flower|flowers']
]
function dictionary(){
 const names=fs.readFileSync(p.join(ai,'roll-labels.txt'),'utf8').trim().split(/\r?\n/).map(line=>line.slice(10).split(', ').slice(0,3))
 if(names.length!==1000)throw Error('Thiếu nhãn MobileNet')
 for(const [ids,words] of groups)for(const range of ids.split(' ')){
  const [a,b=a]=range.split('-').map(Number)
  for(let i=a;i<=b;i++)names[i].unshift(...words.split('|'))
 }
 return names
}
async function load(){
 if(!model)model=(async()=>{
  const ort=require('onnxruntime-node'),names=dictionary()
  const net=await ort.InferenceSession.create(p.join(ai,'roll-mobilenet.onnx'),{intraOpNumThreads:3,executionProviders:['cpu']})
  return async rgb=>{
   const n=224*224,values=new Float32Array(n*3)
   for(let c=0;c<3;c++){
    const mean=[.485,.456,.406][c],std=[.229,.224,.225][c]
    for(let j=0;j<n;j++)values[c*n+j]=(rgb[j*3+c]/255-mean)/std
   }
   const x=new ort.Tensor('float32',values,[1,3,224,224])
   const {output}=await net.run({input:x})
   const logits=Array.from(output.data)
   x.dispose();output.dispose()
   const peak=Math.max(...logits),weights=logits.map(v=>Math.exp(v-peak))
   const sum=weights.reduce((a,b)=>a+b,0)
   return weights.map((v,i)=>({text:names[i][0],terms:names[i],confidence:v/sum})).filter(l=>l.confidence>=.07)
    .sort((a,b)=>b.confidence-a.confidence).slice(0,3)
  }
 })().catch(()=>null)
 return model
}
function color(rgb){
 const colors=[['đỏ','red'],['cam','orange'],['vàng','yellow'],['xanh lá','green'],['xanh lam','blue'],['tím','purple']]
 const counts=colors.map(()=>0)
 for(let i=0;i<rgb.length;i+=12){
  const r=rgb[i],g=rgb[i+1],b=rgb[i+2],max=Math.max(r,g,b),d=max-Math.min(r,g,b)
  if(max<60||d<max*.38)continue
  const hue=((max===r?(g-b)/d:max===g?2+(b-r)/d:4+(r-g)/d)+6)%6*60
  counts[hue<16||hue>=338?0:hue<43?1:hue<70?2:hue<165?3:hue<260?4:5]++
 }
 const best=Math.max(...counts),confidence=best*12/rgb.length
 if(confidence<.36)return []
 const [vi,en]=colors[counts.indexOf(best)],text='màu '+vi
 return [{text,terms:[text,'color '+en,en+' color',...(en==='blue'?['màu xanh dương']:[])],confidence}]
}
async function enrich(items,opt,dir,j,{media,ff}){
 const rolls=opt.rolls||[]
 if(!items.length||!rolls.length)return
 const predict=await load(),rows=[]
 for(const [i,m] of rolls.entries()){
  if(j.cancel)throw Error('Đã hủy')
  j.status='Đọc hình B-roll · '+(i+1)+' / '+rolls.length
  try{
   const file=media(m.id),stat=fs.statSync(file),key=[file,stat.mtimeMs,stat.size].join(':')
   if(!cache.has(key)){
    const samples=[]
    const fractions=m.len>=6?[.15,.5,.85]:m.len>=2?[.25,.75]:[.4]
    for(const fraction of fractions){
     const time=m.len*fraction
     const dest=p.join(dir,'roll-'+i+'-'+fraction+'.raw')
     try{
      await ff(['-ss',String(time),'-i',file,'-vf','scale=224:224','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo',dest],dir,j)
      const rgb=fs.readFileSync(dest)
      if(rgb.length!==224*224*3)continue
      const labels=color(rgb)
      if(predict)labels.push(...await predict(rgb).catch(()=>[]))
      if(labels.length)samples.push({id:m.id,offset:time,labels})
     }finally{fs.rmSync(dest,{force:true})}
    }
    if(cache.size>=256)cache.delete(cache.keys().next().value)
    cache.set(key,samples)
   }
   rows.push(...cache.get(key))
  }catch(e){if(j.cancel)throw e}
 }
 // Store only relevant matches. A full library copied into every clip would
 // multiply the project size and the cost of every autosave.
 const norm=t=>' '+String(t).toLowerCase().normalize('NFC').replace(/[^\p{L}\d]+/gu,' ').trim()+' '
 for(const c of items){
  const spoken=norm((c.lines||[]).map(l=>l.t).join(' '))
  c.visualRolls=rows.flatMap(row=>{
   const labels=row.labels.filter(l=>l.terms.some(term=>spoken.includes(norm(term))))
   return labels.length?[{...row,labels}]:[]
  })
 }
}
module.exports={enrich}

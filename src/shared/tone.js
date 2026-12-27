'use strict'
// Professional colour grading: colour wheels, curves and HSL bands as one function of RGB, baked into one 3D table that
// the export gives to lut3d and the preview reads with Lut.apply. Skin smoothing is here too, so that both sides share
// its numbers.
;(()=>{
 const Lut=typeof module!=='undefined'?require('./lut.js'):window.Lut
 const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
 const soft=t=>t*t*(3-2*t)
 // The hue in degrees at the middle of each band.
 const bands={red:0,orange:30,yellow:60,green:120,aqua:180,blue:240,purple:275,magenta:315}
 const names=Object.keys(bands),channels=['m','r','g','b'],wheels=['shadows','midtones','highlights','offset']
 const own=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.hasOwn(v,k)?v[k]:undefined
 function numbers(v,length,min){
  if(!Array.isArray(v)||v.length!==length)return null
  const list=Array.from(v)
  return list.every(Number.isFinite)?list.map(x=>clamp(x,min,1)):null
 }
 const moved=v=>v&&v.some(x=>x)?v:null
 // 2 to 10 points whose x rise; null also for the straight line.
 function points(v){
  if(!Array.isArray(v)||v.length<2||v.length>10)return null
  const list=[]
  for(const p of v){
   const q=numbers(p,2,0)
   if(!q||list.length&&q[0]<=list.at(-1)[0])return null
   list.push(q)
  }
  return list[0][0]===0&&list.at(-1)[0]===1&&list.every(([x,y])=>x===y)?null:list
 }
 // The safe copy of the settings of a project, or null when they change nothing.
 function clean(raw){
  const out={}
  for(const [part,keys,read] of [['hsl',names,v=>moved(numbers(v,3,-1))],['curves',channels,points],['wheels',wheels,v=>moved(numbers(v,4,-1))]]){
   const group=own(raw,part),kept={}
   for(const key of keys){
    const value=read(own(group,key))
    if(value)kept[key]=value
   }
   if(Object.keys(kept).length)out[part]=kept
  }
  return Object.keys(out).length?out:null
 }
 // A monotone cubic through the points (Fritsch and Carlson), level before the first and after the last.
 function curve(list){
  const n=list.length,x=list.map(p=>p[0]),y=list.map(p=>p[1]),d=[],m=[]
  for(let i=0;i<n-1;i++)d.push((y[i+1]-y[i])/(x[i+1]-x[i]))
  m[0]=d[0];m[n-1]=d[n-2]
  for(let i=1;i<n-1;i++)m[i]=d[i-1]*d[i]<=0?0:(d[i-1]+d[i])/2
  for(let i=0;i<n-1;i++){
   if(!d[i]){m[i]=m[i+1]=0;continue}
   const a=m[i]/d[i],b=m[i+1]/d[i],h=Math.hypot(a,b)
   if(h>3){m[i]=3*a*d[i]/h;m[i+1]=3*b*d[i]/h}
  }
  return v=>{
   if(v<=x[0])return y[0]
   if(v>=x[n-1])return y[n-1]
   let i=0
   while(v>x[i+1])i++
   const h=x[i+1]-x[i],t=(v-x[i])/h
   return clamp(y[i]*(1+2*t)*(1-t)**2+h*m[i]*t*(1-t)**2+y[i+1]*t*t*(3-2*t)+h*m[i+1]*t*t*(t-1),0,1)
  }
 }
 // The two bands around a hue and the part of the second one; together they are always one whole.
 function around(hue){
  let i=names.length-1
  while(hue<bands[names[i]])i--
  const from=bands[names[i]],to=i+1<names.length?bands[names[i+1]]:360
  return [names[i],names[(i+1)%names.length],soft((hue-from)/(to-from))]
 }
 function hueOf(r,g,b){
  const max=Math.max(r,g,b),chroma=max-Math.min(r,g,b)
  if(!chroma)return 0
  return 60*(max===r?((g-b)/chroma+6)%6:max===g?(b-r)/chroma+2:(r-g)/chroma+4)
 }
 // The band the eyedropper picks; null for a colour too grey to have one.
 function band(r,g,b){
  if(Math.max(r,g,b)-Math.min(r,g,b)<12)return null
  const [first,second,part]=around(hueOf(r,g,b))
  return part<.5?first:second
 }
 // The settings, already clean, as one function; everything from 0 to 1.
 function compile(tone){
  const {hsl,curves,wheels:W}=tone||{}
  const tint=W&&[0,1,2].map(c=>wheels.map(k=>W[k]?.25*(W[k][c]+W[k][3]):0))
  const lines=curves&&Object.fromEntries(Object.entries(curves).map(([k,v])=>[k,curve(v)]))
  return (r,g,b)=>{
   if(tint){
    // Shadows, midtones and highlights by the brightness: the three weights add up to one.
    const Y=.2126*r+.7152*g+.0722*b,low=(1-Y)**2,high=Y*Y,mid=1-low-high
    const add=(v,[s,m,h,o])=>clamp(v+low*s+mid*m+high*h+o,0,1)
    r=add(r,tint[0]);g=add(g,tint[1]);b=add(b,tint[2])
   }
   if(lines){
    if(lines.m){r=lines.m(r);g=lines.m(g);b=lines.m(b)}
    if(lines.r)r=lines.r(r)
    if(lines.g)g=lines.g(g)
    if(lines.b)b=lines.b(b)
   }
   if(hsl){
    const max=Math.max(r,g,b),min=Math.min(r,g,b),chroma=max-min
    if(chroma>0){
     const hue=hueOf(r,g,b),[first,second,part]=around(hue),weight=soft(Math.min(1,chroma/.25))
     // Greys have no chroma and stay as they are, nearly grey ones move only a little.
     const [turn,colour,light]=[0,1,2].map(c=>weight*((hsl[first]?.[c]||0)*(1-part)+(hsl[second]?.[c]||0)*part))
     if(turn||colour||light){
      let L=(max+min)/2
      const S=clamp(chroma/(1-Math.abs(2*L-1))*(1+colour),0,1),H=(hue+30*turn+360)%360
      L+=light*.5*(light>0?1-L:L)
      const a=S*Math.min(L,1-L),channel=n=>{const k=(n+H/30)%12;return clamp(L-a*Math.max(-1,Math.min(k-3,9-k,1)),0,1)}
      r=channel(0);g=channel(8);b=channel(4)
     }
    }
   }
   return [r,g,b]
  }
 }
 const at=(tone,r,g,b)=>compile(tone)(r,g,b)
 const SIZE=33
 function bake(f){
  const data=new Float32Array(SIZE**3*3),last=SIZE-1
  for(let b=0,n=0;b<SIZE;b++)for(let g=0;g<SIZE;g++)for(let r=0;r<SIZE;r++)for(const v of f(r/last,g/last,b/last))data[n++]=v
  return {size:SIZE,data,scale:[1,1,1]}
 }
 const tables=new Map()
 // The same table twice must be the same object: the preview keeps what it derived from it.
 function cached(key,make){
  let table=tables.get(key)
  if(!table){
   table=make()
   tables.set(key,table)
   if(tables.size>8)tables.delete(tables.keys().next().value)
  }
  return table
 }
 const lut=tone=>{
  const safe=clean(tone)
  return cached(JSON.stringify(safe),()=>bake(compile(safe)))
 }
 // A table as the text of a .cube file. FFmpeg reads exactly what Lut.apply reads.
 function text(table){
  const lines=['LUT_3D_SIZE '+table.size]
  for(let i=0;i<table.data.length;i+=3)lines.push(table.data[i].toFixed(6)+' '+table.data[i+1].toFixed(6)+' '+table.data[i+2].toFixed(6))
  return lines.join('\n')+'\n'
 }
 const cube=tone=>text(lut(tone))

 // ---- Skin smoothing ----
 const strength=v=>typeof v==='number'&&Number.isFinite(v)?Math.round(clamp(v,0,1)*100)/100:0
 const ramp=(v,a,b)=>clamp((v-a)/(b-a),0,1)
 // Skin of every shade lies in one corner of the two colour differences; the ramps keep the edge of the mask soft.
 function skinAt(r,g,b){
  const Y=.299*r+.587*g+.114*b,u=128-.168736*r-.331264*g+.5*b,v=128+.5*r-.418688*g-.081312*b
  return ramp(v,134,142)*ramp(v,180,170)*ramp(u,75,85)*ramp(u,130,122)*ramp(Y,40,80)
 }
 // Where the smoothed picture shows, as a grey table.
 const skin=amount=>cached('skin'+amount,()=>bake((r,g,b)=>{const c=amount*skinAt(255*r,255*g,255*b);return [c,c,c]}))
 // The radius and strength of yaepblur for a picture this wide.
 const radius=width=>Math.max(1,Math.round(width*.006))
 const SIGMA=400
 // yaepblur and maskedmerge in whole numbers, as FFmpeg computes them, on RGBA data in place: the mean of the square
 // around a pixel, pulled back to the pixel where the square varies much, shows where the colour is skin.
 function smooth(data,w,h,amount){
  const table=skin(amount),R=radius(w),mask=new Uint8Array(w*h),point=[0,0,0]
  for(let p=0;p<w*h;p++){
   point[0]=data[4*p];point[1]=data[4*p+1];point[2]=data[4*p+2]
   Lut.apply(table,point)
   mask[p]=point[0]
  }
  const W=w+1,sum=new Float64Array(W*(h+1)),squares=new Float64Array(W*(h+1))
  for(let c=0;c<3;c++){
   for(let y=0;y<h;y++){
    let row=0,square=0
    for(let x=0;x<w;x++){
     const v=data[4*(y*w+x)+c],i=(y+1)*W+x+1
     row+=v;square+=v*v
     sum[i]=sum[i-W]+row;squares[i]=squares[i-W]+square
    }
   }
   for(let y=0,p=0;y<h;y++){
    const top=Math.max(0,y-R)*W,bottom=Math.min(h,y+R+1)*W,high=(bottom-top)/W
    for(let x=0;x<w;x++,p++){
     if(!mask[p])continue
     const left=Math.max(0,x-R),right=Math.min(w,x+R+1),count=(right-left)*high
     const total=sum[bottom+right]-sum[bottom+left]-sum[top+right]+sum[top+left]
     const square=squares[bottom+right]-squares[bottom+left]-squares[top+right]+squares[top+left]
     const mean=Math.floor(total/count),spread=Math.floor((square-Math.floor(total*total/count))/count),v=data[4*p+c]
     const even=Math.floor((SIGMA*mean+spread*v)/(SIGMA+spread))
     data[4*p+c]=v+((mask[p]*(even-v)+128)>>8)
    }
   }
  }
 }
 const api={bands,clean,curve,band,at,lut,cube,text,strength,skin,radius,SIGMA,smooth}
 if(typeof module!=='undefined')module.exports=api;else window.Tone=api
})()

'use strict'
// Reading and applying .cube files for the preview, with the arithmetic of the lut3d filter of FFmpeg.
;(()=>{
 const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
 // Follows the reader of FFmpeg, also where it leaves the format: what stands before LUT_3D_SIZE does not count
 // and DOMAIN_MIN only widens the range. Returns null when it would refuse the file or could not draw with it.
 function parse(text){
  const lines=text.split(/\r?\n/),from=lines.findIndex(x=>x.startsWith('LUT_3D_SIZE'))
  const size=from<0?0:parseInt(lines[from].slice(12),10)
  if(!(size>=2&&size<=128))return null
  const data=new Float32Array(size**3*3),domain={MIN:[0,0,0],MAX:[1,1,1]}
  let n=0
  for(let i=from+1;i<lines.length&&n<data.length;i++){
   const raw=lines[i],line=raw.trim()
   if(!line||line[0]==='#'||raw.startsWith('TITLE'))continue
   const range=raw[0]==='D'&&raw.match(/^DOMAIN_(MIN|MAX) (.*)/),words=(range?range[2]:line).trim().split(/\s+/)
   // Only behind the last number may be something else. A table keeps numbers of single precision.
   const values=[Number(words[0]),Number(words[1]),parseFloat(words[2])].map(Math.fround)
   if(!values.every(Number.isFinite))return null
   if(range)domain[range[1]]=values
   else for(const v of values)data[n++]=v
  }
  if(n<data.length)return null
  return {size,data,scale:[0,1,2].map(c=>{const s=1/(domain.MAX[c]-domain.MIN[c]);return Number.isFinite(s)?clamp(s,0,1):1})}
 }
 // An imported file in the form that FFmpeg reads: no mark at the start, no indentation, no comments (it takes long
 // ones for several lines), and no line of other programs that only says that the range is the usual one.
 const tidy=text=>text.replace(/^\uFEFF/,'').replace(/\u00a0/g,' ').replace(/^[ \t]+/gm,'').replace(/^(?:#|TITLE).*\r?\n/gm,'').replace(/^LUT_3D_INPUT_RANGE\s+0(?:\.0*)?\s+1(?:\.0*)?[ \t]*\r?\n/gm,'')
 // Changes `out`, three numbers from 0 to 255, by looking them up between the four nearest points of the table.
 function apply(lut,out){
  const {size,data,scale}=lut,top=size-1
  const r=out[0]/255*scale[0]*top,g=out[1]/255*scale[1]*top,b=out[2]/255*scale[2]*top
  const r0=Math.floor(r),g0=Math.floor(g),b0=Math.floor(b),x=r-r0,y=g-g0,z=b-b0
  const R=r0<top?3:0,G=g0<top?3*size:0,B=b0<top?3*size*size:0,i=3*(r0+size*(g0+size*b0)),end=i+R+G+B
  // From the darkest to the brightest corner of the cell along the axes, the largest step first.
  let p,q,a,m,l
  if(x>y){if(y>z){p=R;q=G;a=x;m=y;l=z}else if(x>z){p=R;q=B;a=x;m=z;l=y}else{p=B;q=R;a=z;m=x;l=y}}
  else if(z>y){p=B;q=G;a=z;m=y;l=x}
  else if(z>x){p=G;q=B;a=y;m=z;l=x}
  else{p=G;q=R;a=y;m=x;l=z}
  for(let c=0;c<3;c++)out[c]=clamp(((1-a)*data[i+c]+(a-m)*data[i+p+c]+(m-l)*data[i+p+q+c]+l*data[end+c])*255,0,255)
 }
 // The same table for a filter that knows only curves of one channel, sums and curves of the sum:
 // out[c] = table[c]( terms[0][c](red) + terms[1][c](green) + terms[2][c](blue) ), everything from 0 to 1.
 // It is fitted where most colours of a picture are, near the greys, and is only close elsewhere.
 const POINTS=17,LINK=65,STEPS=129
 function curves(lut){
  const N=POINTS**3,last=POINTS-1,weight=new Float64Array(N),want=[0,1,2].map(()=>new Float64Array(N)),axis=[0,1,2].map(()=>new Uint8Array(N))
  for(let i=0;i<N;i++){
   const at=[i%POINTS,Math.floor(i/POINTS)%POINTS,Math.floor(i/POINTS**2)],out=at.map(v=>v/last*255)
   const spread=(Math.max(...at)-Math.min(...at))/last
   weight[i]=Math.exp(-((spread/.35)**2))+.02
   apply(lut,out)
   for(let c=0;c<3;c++){want[c][i]=out[c]/255;axis[c][i]=at[c]}
  }
  // The three curves whose sum is nearest to `goal`, improved in turn.
  function split(terms,goal,w,rounds){
   for(let n=0;n<rounds;n++)for(let k=0;k<3;k++){
    const sum=new Float64Array(POINTS),all=new Float64Array(POINTS),a=axis[k],b=axis[(k+1)%3],c=axis[(k+2)%3],B=terms[(k+1)%3],C=terms[(k+2)%3]
    for(let i=0;i<N;i++){sum[a[i]]+=w[i]*(goal[i]-B[b[i]]-C[c[i]]);all[a[i]]+=w[i]}
    terms[k]=sum.map((s,j)=>s/all[j])
   }
   return terms
  }
  const total=(terms,i)=>terms[0][axis[0][i]]+terms[1][axis[1][i]]+terms[2][axis[2][i]]
  const thirds=()=>[0,1,2].map(()=>Float64Array.from({length:POINTS},(_,j)=>j/last/3))
  const terms=[[],[],[]],tables=[]
  for(let c=0;c<3;c++){
   const goal=want[c],found=[]
   const add=(parts,value)=>{let error=0;for(let i=0;i<N;i++)error+=weight[i]*(clamp(value(total(parts,i)),0,1)-goal[i])**2;found.push({parts,value,error})}
   add(split(thirds(),goal,weight,20),s=>s)
   // Many tables bend the brightness after mixing the channels. The greys show that curve; a rising one can be undone.
   const link=Array.from({length:LINK},(_,k)=>{const o=Array(3).fill(k/(LINK-1)*255);apply(lut,o);return o[c]/255})
   if(link[LINK-1]-link[0]>.1){
    for(let k=1;k<LINK;k++)link[k]=Math.max(link[k],link[k-1]+1e-4)
    const cell=s=>Math.min(LINK-2,Math.floor(clamp(s,0,1)*(LINK-1)))
    const value=s=>{const k=cell(s);return link[k]+(clamp(s,0,1)*(LINK-1)-k)*(link[k+1]-link[k])}
    const parts=thirds(),near=new Float64Array(N),w=new Float64Array(N)
    for(let round=0;round<8;round++){
     for(let i=0;i<N;i++){
      const s=total(parts,i),k=cell(s),slope=Math.max(.05,(link[k+1]-link[k])*(LINK-1))
      near[i]=s+clamp((goal[i]-value(s))/slope,-.3,.3);w[i]=weight[i]*slope*slope
     }
     split(parts,near,w,4)
    }
    add(parts,value)
   }
   const {parts,value}=found.sort((a,b)=>a.error-b.error)[0]
   // Colours between two filters have to stay from 0 to 1: every curve starts at 0 and all together end at 1.
   const low=parts.map(p=>Math.min(...p)),reach=parts.reduce((s,p,k)=>s+Math.max(...p)-low[k],0)||1,base=low[0]+low[1]+low[2]
   for(let k=0;k<3;k++)terms[k][c]=Array.from(parts[k],v=>(v-low[k])/reach)
   tables[c]=Array.from({length:STEPS},(_,k)=>clamp(value(base+reach*k/(STEPS-1)),0,1))
  }
  return {terms,tables}
 }
 const api={parse,tidy,apply,curves}
 if(typeof module!=='undefined')module.exports=api;else window.Lut=api
})()

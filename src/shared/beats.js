'use strict'
// Beat times of a piece of music: spectral flux onsets, tempo by autocorrelation, then dynamic programming
// that keeps a steady pulse on the strongest onsets.
;(()=>{
 const limit=2000
 // In-place radix-2 FFT; the length must be a power of two.
 function fft(re,im){
  const n=re.length
  for(let i=1,j=0;i<n;i++){
   let bit=n>>1
   for(;j&bit;bit>>=1)j^=bit
   j|=bit
   if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]]}
  }
  for(let size=2;size<=n;size*=2){
   const half=size/2,angle=-2*Math.PI/size,sr=Math.cos(angle),si=Math.sin(angle)
   for(let start=0;start<n;start+=size){
    let wr=1,wi=0
    for(let i=start;i<start+half;i++){
     const k=i+half,tr=re[k]*wr-im[k]*wi,ti=re[k]*wi+im[k]*wr
     re[k]=re[i]-tr;im[k]=im[i]-ti;re[i]+=tr;im[i]+=ti
     const next=wr*sr-wi*si
     wi=wr*si+wi*sr;wr=next
    }
   }
  }
 }
 // How much new energy appears in each frame. Frame n is centred on sample n*hop.
 function onsets(samples,hop,size,peak){
  const count=Math.ceil(samples.length/hop),flux=new Float64Array(count)
  const window=Float64Array.from({length:size},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/size))
  const re=new Float64Array(size),im=new Float64Array(size)
  let last=new Float64Array(size/2),now=new Float64Array(size/2)
  for(let n=0;n<count;n++){
   const first=n*hop-size/2
   for(let i=0;i<size;i++){re[i]=(samples[first+i]||0)/peak*window[i];im[i]=0}
   fft(re,im)
   for(let k=0;k<size/2;k++){
    now[k]=Math.log1p(400*Math.hypot(re[k],im[k])/size)
    if(n)flux[n]+=Math.max(0,now[k]-last[k])
   }
   ;[last,now]=[now,last]
  }
  return flux
 }
 // Removes the local average and scales to unit deviation.
 function sharpen(flux,radius){
  const sums=new Float64Array(flux.length+1)
  flux.forEach((x,i)=>sums[i+1]=sums[i]+x)
  const out=flux.map((x,i)=>{
   const a=Math.max(0,i-radius),b=Math.min(flux.length,i+radius+1)
   return Math.max(0,x-(sums[b]-sums[a])/(b-a))
  })
  const smooth=out.map((x,i)=>.25*(out[i-1]||0)+.5*x+.25*(out[i+1]||0))
  const mean=smooth.reduce((s,x)=>s+x,0)/smooth.length
  const deviation=Math.sqrt(smooth.reduce((s,x)=>s+(x-mean)**2,0)/smooth.length)
  return {curve:smooth.map(x=>x/(deviation||1)),mean:mean/(deviation||1)}
 }
 // The beat length in frames, or 0 when nothing repeats.
 function period({curve,mean},frame){
  const low=Math.floor(60/200/frame),high=Math.min(Math.ceil(60/50/frame),curve.length-2)
  const repeat=lag=>{
   let s=0
   for(let i=lag;i<curve.length;i++)s+=(curve[i]-mean)*(curve[i-lag]-mean)
   return s/(curve.length-lag)
  }
  let best=0,score=0
  for(let lag=low;lag<=high;lag++){
   // Prefer tempos near 120 BPM, so that half and double tempo do not win by accident.
   const value=repeat(lag)*Math.exp(-.5*(Math.log2(60/(lag*frame)/120)/.9)**2)
   if(value>score){score=value;best=lag}
  }
  // Noise also has a best lag. It repeats less, the longer the sound.
  if(!best||repeat(best)<Math.max(.12,4.5/Math.sqrt(curve.length))*repeat(0))return 0
  const a=repeat(best-1),b=repeat(best),c=repeat(best+1),bend=a-2*b+c
  return best+(bend<0?Math.max(-.5,Math.min(.5,(a-c)/2/bend)):0)
 }
 function track(curve,length){
  const total=new Float64Array(curve.length),from=new Int32Array(curve.length).fill(-1)
  for(let n=0;n<curve.length;n++){
   let best=0
   for(let m=Math.max(0,n-Math.round(2*length));m<=n-Math.round(length/2);m++){
    const value=total[m]-400*Math.log((n-m)/length)**2
    if(value>best){best=value;from[n]=m}
   }
   total[n]=curve[n]+best
  }
  let n=curve.length-1
  for(let i=Math.max(0,n-Math.round(length));i<curve.length;i++)if(total[i]>total[n])n=i
  const beats=[]
  for(;n>=0;n=from[n])beats.push(n)
  beats.reverse()
  // No beats in a silent beginning or ending.
  const strength=n=>Math.max(curve[n-2]||0,curve[n-1]||0,curve[n],curve[n+1]||0,curve[n+2]||0)
  const typical=beats.map(strength).sort((a,b)=>a-b)[beats.length>>1]
  const clear=n=>strength(n)>.25*typical
  return beats.slice(beats.findIndex(clear),beats.findLastIndex(clear)+1)
 }
 // Moves a beat to the sharpest rise of energy near it.
 function attack(samples,rate,t){
  const block=Math.round(rate*.005),step=Math.max(1,Math.round(rate*.001))
  const energy=a=>{
   let s=0
   for(let i=Math.max(0,a);i<a+block&&i<samples.length;i++)s+=samples[i]*samples[i]
   return s
  }
  const rises=[]
  for(let at=Math.round((t-.06)*rate);at<=(t+.06)*rate;at+=step){
   const before=energy(at-block),after=energy(at)
   if(after>2*before)rises.push({at,rise:after-before})
  }
  const top=Math.max(0,...rises.map(x=>x.rise))
  return top>0?Math.max(0,rises.findLast(x=>x.rise>=.9*top).at/rate):t
 }
 function find(samples,rate){
  const hop=Math.max(1,Math.round(rate*.0116)),size=2**Math.round(Math.log2(rate*.093))
  let peak=0
  for(const x of samples)peak=Math.max(peak,Math.abs(x))
  if(peak<.001||samples.length<rate)return []
  const frame=hop/rate,flux=sharpen(onsets(samples,hop,size,peak),Math.round(.25/frame))
  const length=period(flux,frame)
  if(!length)return []
  const out=[]
  for(const n of track(flux.curve,length)){
   const t=Math.round(attack(samples,rate,n*frame)*1000)/1000
   if(!out.length||t-out.at(-1)>.1)out.push(t)
   if(out.length===limit)break
  }
  return out
 }
 async function analyze(url){
  const response=await fetch(url)
  if(!response.ok)throw Error('Không đọc được tệp')
  const audio=await new OfflineAudioContext(1,1,11025).decodeAudioData(await response.arrayBuffer())
  const mono=new Float32Array(audio.length)
  for(let c=0;c<audio.numberOfChannels;c++){
   const data=audio.getChannelData(c)
   for(let i=0;i<mono.length;i++)mono[i]+=data[i]/audio.numberOfChannels
  }
  return find(mono,audio.sampleRate)
 }
 const api={find,analyze,limit}
 if(typeof module!=='undefined')module.exports=api;else window.Beats=api
})()

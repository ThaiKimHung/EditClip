'use strict'
const fs=require('node:fs'),path=require('node:path')
// Loaded only after the models are found, so that their absence is what gets reported.
let ort
const {ff}=require('./engine.cjs'),{clock}=require('./clock.cjs')
const rate=44100,N=4096,H=1024,F=1024,T=512,context=32,block=T-context*2
const cosine=Float64Array.from({length:N},(_,k)=>Math.cos(2*Math.PI*k/N))
const sine=Float64Array.from({length:N},(_,k)=>Math.sin(2*Math.PI*k/N))
const window=cosine.map(x=>(1-x)/2)
const bitReverse=Uint16Array.from({length:N},(_,i)=>{
 let j=0
 for(let n=N;n>1;n>>=1){j=(j<<1)|(i&1);i>>=1}
 return j
})
// In-place radix-2 FFT. Inverse scaling is folded into overlap-add below.
function fft(re,im,inverse=false){
 for(let i=0;i<N;i++){
  const j=bitReverse[i]
  if(i>=j)continue
  const r=re[i],v=im[i]
  re[i]=re[j];im[i]=im[j];re[j]=r;im[j]=v
 }
 for(let step=2;step<=N;step*=2){
  const size=step/2,delta=N/step
  for(let start=0;start<N;start+=step){
   for(let i=start,k=0;i<start+size;i++,k+=delta){
    const j=i+size,a=cosine[k],b=inverse?sine[k]:-sine[k]
    const r=a*re[j]-b*im[j],v=b*re[j]+a*im[j]
    re[j]=re[i]-r;im[j]=im[i]-v;re[i]+=r;im[i]+=v
   }
  }
 }
}
function check(j){if(j.cancel)throw Error('Đã hủy')}
async function predict(net,x){
 const {y}=await net.run({x})
 try{return y.data.slice()}finally{y.dispose()}
}
async function processBlock(pcm,offset,length,nets,j){
 const re=new Float64Array(N),im=new Float64Array(N)
 const mag=new Float32Array(2*T*F),real=new Float32Array(mag.length),imag=new Float32Array(mag.length)
 for(let c=0;c<2;c++)for(let t=0;t<T;t++){
  const start=(t-context)*H-N/2+offset
  if(start>=pcm.length/2||start+N<=0)continue
  for(let k=0;k<N;k++)re[k]=(pcm[2*(start+k)+c]||0)*window[k]
  im.fill(0);fft(re,im)
  const index=(c*T+t)*F
  for(let k=0;k<F;k++){
   real[index+k]=re[k];imag[index+k]=im[k]
   mag[index+k]=Math.sqrt(re[k]*re[k]+im[k]*im[k])
  }
 }
 const x=new ort.Tensor('float32',mag,[2,1,T,F])
 let v,b
 try{
  v=await predict(nets[0],x);check(j)
  b=await predict(nets[1],x);check(j)
 }finally{x.dispose()}
 const voice=new Float32Array(length*2),bed=new Float32Array(length*2)
 for(let c=0;c<2;c++)for(let t=context-1;t<T-context+2;t++){
  const start=(t-context)*H-N/2
  if(start>=length)break
  re.fill(0);im.fill(0)
  for(let k=0;k<F;k++){
   const i=(c*T+t)*F+k,vs=v[i]*v[i],bs=b[i]*b[i],gain=vs/(vs+bs+1e-10)
   re[k]=real[i]*gain;im[k]=imag[i]*gain
   if(k){re[N-k]=re[k];im[N-k]=-im[k]}
  }
  fft(re,im,true)
  // Four overlapping periodic Hann windows have a squared sum of 1.5.
  for(let k=Math.max(0,-start);k<Math.min(N,length-start);k++)
   voice[2*(start+k)+c]+=re[k]*window[k]/(1.5*N)
 }
 for(let i=0;i<bed.length;i++)bed[i]=pcm[2*offset+i]-voice[i]
 return {voice,bed}
}
// keep: both parts stay at the level of the source, so that together they are the source again.
async function separate(input,start,duration,dir,j={},{keep}={}){
 check(j)
 if(!Number.isFinite(start)||start<0||!Number.isFinite(duration)||duration<=0)throw Error('Mốc tách âm thanh không hợp lệ')
 const paths=['vocals','accompaniment'].map(name=>path.resolve(__dirname,'../../ai/separate',name+'.fp16.onnx'))
 if(paths.some(file=>!fs.existsSync(file)))throw Error('Thiếu mô hình tách giọng. Xem ai/separate/README.md.')
 ort=require('onnxruntime-node')
 const file=name=>path.resolve(dir,'stems-'+name),nets=[]
 const pcm=file('input.raw'),v=file('voice.raw'),b=file('bed.raw')
 const voice=file('voice.wav'),bed=file('bed.wav')
 let fd
 try{
  j.status='Đọc âm thanh nguồn'
  await ff(['-ss',String(start),'-i',input,'-t',String(duration),'-map','0:a:0','-af',clock(rate),'-ar',String(rate),'-ac','2','-f','f32le',pcm],dir,j)
  const samples=Math.floor(fs.statSync(pcm).size/8)
  if(!samples)throw Error('Đoạn này không có âm thanh')
  j.status='Nạp mô hình Spleeter'
  for(const model of paths){
   check(j)
   nets.push(await ort.InferenceSession.create(model,{intraOpNumThreads:4,executionProviders:['cpu']}))
  }
  fd=fs.openSync(pcm,'r')
  const stride=block*H,total=Math.ceil(samples/stride)
  for(let i=0;i<total;i++){
   check(j)
   j.status='Tách giọng và nhạc · '+(i+1)+' / '+total
   const start=i*stride,length=Math.min(samples-start,stride)
   const margin=context*H+N/2,from=Math.max(0,start-margin),to=Math.min(samples,start+length+margin)
   const data=new Float32Array((to-from)*2)
   if(fs.readSync(fd,data,0,data.byteLength,from*8)!==data.byteLength)throw Error('Đọc âm thanh chưa đủ')
   const part=await processBlock(data,start-from,length,nets,j)
   fs.writeFileSync(v,part.voice,{flag:i?'a':'w'})
   fs.writeFileSync(b,part.bed,{flag:i?'a':'w'})
  }
  j.status=keep?'Ghi hai phần tiếng':'Khử nhiễu và cân bằng âm lượng'
  for(const [source,dest,fx] of [[v,voice,'highpass=f=65,afftdn=nr=7:nf=-45,'],[b,bed,'']]){
   await ff(['-f','f32le','-ar',String(rate),'-ac','2','-i',source,'-af',(keep?'':fx+'loudnorm=I=-18:TP=-2:LRA=9,')+'aresample=48000,apad,atrim=duration='+duration,'-c:a',keep?'pcm_f32le':'pcm_s16le',dest],dir,j)
  }
  return {voice,bed}
 }finally{
  if(fd!==undefined)fs.closeSync(fd)
  for(const net of nets)await net.release()
  for(const raw of [pcm,v,b])fs.rmSync(raw,{force:true})
 }
}
module.exports={separate}

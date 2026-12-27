'use strict'
// What VieNeu-TTS needs to know of a voice to read with it: 192 numbers that describe the speaker and up to eight
// seconds of codes, as its own engine makes them (onnx_runtime_lite.py, onnx_denoiser.py and speaker/, Apache-2.0).
const fs=require('node:fs'),os=require('node:os'),p=require('node:path')
const folder=p.join(__dirname,'../../ai/voice/vieneu')
const files=['speaker_encoder.onnx','denoiser.onnx','moss_audio_tokenizer_encode.onnx','moss_audio_tokenizer_encode.data'].map(name=>'ai/voice/vieneu/'+name)
const RATE=44100,LONGEST=8,SHORTEST=3,FRAME=3840

// A Fourier transform of any length with small prime factors, 1680 here.
function fourier(N){
 const cos=Float64Array.from({length:N},(_,k)=>Math.cos(2*Math.PI*k/N)),sin=Float64Array.from({length:N},(_,k)=>Math.sin(2*Math.PI*k/N))
 function step(re,im,from,stride,outR,outI,to,n,sign){
  if(n===1){outR[to]=re[from];outI[to]=im[from];return}
  let q=2
  while(n%q)q++
  const m=n/q,r=new Float64Array(q),v=new Float64Array(q),turn=N/n
  for(let i=0;i<q;i++)step(re,im,from+i*stride,stride*q,outR,outI,to+i*m,m,sign)
  for(let k=0;k<m;k++){
   for(let i=0;i<q;i++){r[i]=outR[to+i*m+k];v[i]=outI[to+i*m+k]}
   for(let j=0;j<q;j++){
    let a=0,b=0
    for(let i=0;i<q;i++){const w=i*(k+j*m)%n*turn,c=cos[w],s=sign*sin[w];a+=r[i]*c-v[i]*s;b+=r[i]*s+v[i]*c}
    outR[to+j*m+k]=a;outI[to+j*m+k]=b
   }
  }
 }
 // sign -1 forward, 1 back, which is not divided by N.
 return (re,im,sign=-1)=>{const a=new Float64Array(N),b=new Float64Array(N);step(re,im,0,1,a,b,0,N,sign);return [a,b]}
}
const levels=(wave,hop)=>Array.from({length:Math.floor(wave.length/hop)},(_,i)=>{let sum=0;for(let k=i*hop;k<(i+1)*hop;k++)sum+=wave[k]**2;return Math.sqrt(sum/hop)})
// Whether someone speaks for most of a clip without noise. Words far apart are too little, and noise that was left never
// pauses. Three seconds of ordinary speech have 2.4 s of sound or more; 1.8 s is what is asked for.
function spoken(wave){
 const level=levels(wave,RATE/100),loud=level.reduce((a,v)=>Math.max(a,v),0),count=level.filter(v=>v>loud*10**-1.5).length
 return loud>.003&&count>=180&&count<level.length*.98
}
// The part with speech: silence at the ends goes, and a longer clip ends in its quietest moment, not inside a word.
function speech(wave,rate=RATE){
 const hop=rate/100,level=levels(wave,hop)
 const loud=level.reduce((a,v)=>Math.max(a,v),0)
 if(!(loud>.003))return new Float32Array(0)
 const a=level.findIndex(v=>v>loud*10**-1.5)
 let b=level.findLastIndex(v=>v>loud*10**-1.5)+1
 if(b-a>LONGEST*100){
  const smooth=i=>level.slice(i-3,i+4).reduce((n,v)=>n+v,0)
  let best=a+LONGEST*100-4
  for(let i=best;i>a+(LONGEST-3)*100;i--)if(smooth(i)<smooth(best))best=i
  b=best
 }
 return wave.slice(a*hop,b*hop)
}
// Without noise: the speaker is recognised, and the voice stops where it should, only from a clean clip.
async function clean(wave,net,ort){
 const N=1680,H=420,F=N/2+1,length=wave.length,peak=wave.reduce((n,x)=>Math.max(n,Math.abs(x)),1e-7),transform=fourier(N)
 const x=new Float32Array(length+441)
 wave.forEach((v,i)=>x[i]=v/peak)
 const hann=Float64Array.from({length:N},(_,k)=>.5-.5*Math.cos(2*Math.PI*k/N)),at=i=>x[i<0?-i:i>=x.length?2*x.length-2-i:i]
 const T=Math.floor(x.length/H),mag=new Float32Array(F*T),cos=new Float32Array(F*T),sin=new Float32Array(F*T),none=new Float64Array(N),part=new Float64Array(N)
 for(let t=0;t<T;t++){
  // The server answers in between.
  if(t%40===0)await new Promise(setImmediate)
  for(let k=0;k<N;k++)part[k]=at(t*H-N/2+k)*hann[k]
  const [re,im]=transform(part,none)
  for(let k=0;k<F;k++){const i=k*T+t,m=Math.hypot(re[k],im[k]);mag[i]=m;cos[i]=m?re[k]/m:1;sin[i]=m?im[k]/m:0}
 }
 const tensor=data=>new ort.Tensor('float32',data,[1,F,T]),out=await net.run({mag:tensor(mag),cos:tensor(cos),sin:tensor(sin)})
 const [m,c,s]=net.outputNames.map(name=>out[name].data),sum=new Float64Array(x.length+2*N),weight=new Float64Array(sum.length),re=new Float64Array(N),im=new Float64Array(N)
 // The last frame counts twice, as in the original.
 for(let t=0;t<=T;t++){
  if(t%40===0)await new Promise(setImmediate)
  for(let k=0;k<F;k++){
   const i=k*T+Math.min(t,T-1)
   re[k]=m[i]*c[i];im[k]=m[i]*s[i]
   if(k&&k<N/2){re[N-k]=re[k];im[N-k]=-im[k]}
  }
  im[0]=im[N/2]=0
  const [back]=transform(re,im,1)
  for(let k=0;k<N;k++){sum[t*H+k]+=back[k]/N*hann[k];weight[t*H+k]+=hann[k]**2}
 }
 return Float32Array.from({length},(_,i)=>sum[N/2+i]/Math.max(weight[N/2+i],1e-11)*peak)
}
// 80 bands of loudness every 10 ms at 16 kHz, as Kaldi computes them, around their mean.
function bands(wave){
 const N=512,SIZE=400,HOP=160,BINS=80,count=Math.floor((wave.length-SIZE)/HOP)+1,transform=fourier(N),out=new Float32Array(count*BINS)
 const mel=f=>1127*Math.log(1+f/700),low=mel(20),step=(mel(8000)-low)/(BINS+1),place=Float64Array.from({length:N/2},(_,k)=>(mel(k*16000/N)-low)/step)
 const povey=Float64Array.from({length:SIZE},(_,k)=>(.5-.5*Math.cos(2*Math.PI*k/(SIZE-1)))**.85),part=new Float64Array(N),none=new Float64Array(N)
 for(let t=0;t<count;t++){
  let mean=0
  for(let k=0;k<SIZE;k++)mean+=wave[t*HOP+k]/SIZE
  for(let k=0;k<SIZE;k++)part[k]=(wave[t*HOP+k]-mean-.97*(wave[t*HOP+Math.max(0,k-1)]-mean))*povey[k]
  const [re,im]=transform(part,none),sums=new Float64Array(BINS)
  for(let k=1;k<N/2;k++){
   const power=re[k]**2+im[k]**2,b=Math.floor(place[k]),up=place[k]-b
   if(b>=0&&b<BINS)sums[b]+=power*up
   if(b>0&&b<=BINS)sums[b-1]+=power*(1-up)
  }
  for(let b=0;b<BINS;b++)out[t*BINS+b]=Math.log(Math.max(sums[b],1.1920929e-7))
 }
 for(let b=0;b<BINS;b++){
  let mean=0
  for(let t=0;t<count;t++)mean+=out[t*BINS+b]/count
  for(let t=0;t<count;t++)out[t*BINS+b]-=mean
 }
 return out
}
// wave: speech in 44.1 kHz. resample(wave,rate) gives it in another rate. Returns {speaker,codes}.
async function enroll(wave,resample,j={}){
 const gone=files.filter(name=>!fs.existsSync(p.join(__dirname,'../..',name)))
 if(gone.length)throw Error('Thiếu tệp nhân bản giọng: '+gone.map(f=>p.basename(f)).join(', ')+'. Xem ai/voice/README.md.')
 const ort=require('onnxruntime-node'),check=()=>{if(j.cancel)throw Error('Đã hủy')}
 async function using(name,run){
  check()
  const net=await ort.InferenceSession.create(p.join(folder,name),{intraOpNumThreads:Math.min(8,Math.max(1,os.cpus().length>>1)),interOpNumThreads:1,executionProviders:['cpu']})
  try{const out=await run(net);check();return out}finally{await net.release()}
 }
 let voice=speech(wave)
 const short=()=>Error('Đoạn mẫu cần ít nhất '+SHORTEST+' giây có tiếng nói rõ. Hãy chọn đoạn khác.')
 if(voice.length<SHORTEST*RATE)throw short()
 j.status='Lọc ồn giọng mẫu'
 voice=await using('denoiser.onnx',net=>clean(voice,net,ort))
 // The voices it learned from are about as loud as this.
 let power=0,peak=0
 for(const v of voice){power+=v*v/voice.length;peak=Math.max(peak,Math.abs(v))}
 if(!spoken(voice))throw short()
 const gain=Math.min(.1/Math.sqrt(power),.95/peak)
 voice=voice.map(v=>v*gain)
 j.status='Học giọng mẫu'
 const small=bands(await resample(voice,16000))
 const speaker=await using('speaker_encoder.onnx',async net=>[...(await net.run({[net.inputNames[0]]:new ort.Tensor('float32',small,[1,small.length/80,80])}))[net.outputNames[0]].data])
 const wide=await resample(voice,48000),rows=Math.ceil(wide.length/FRAME),both=new Float32Array(2*rows*FRAME)
 both.set(wide);both.set(wide,rows*FRAME)
 const codes=await using('moss_audio_tokenizer_encode.onnx',async net=>{
  const {audio_codes:{data,dims}}=await net.run({waveform:new ort.Tensor('float32',both,[1,2,rows*FRAME]),input_lengths:new ort.Tensor('int32',[rows*FRAME],[1])}),Q=dims[2]
  // It gives one row more than there is sound for.
  return Array.from({length:rows},(_,r)=>Array.from(data.slice(r*Q,(r+1)*Q),Number))
 })
 return {speaker,codes}
}
module.exports={enroll,speech,spoken,clean,bands,fourier,files,RATE}

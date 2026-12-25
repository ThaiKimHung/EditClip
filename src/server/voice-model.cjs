'use strict'
// VieNeu-TTS v3 Turbo in ONNX Runtime: phonemes to 48 kHz speech, in the steps of its own CPU engine
// (onnx_runtime_lite.py, Apache-2.0). A transformer hears the voice and the text and gives one state for every 80 ms;
// a small second one turns that into 16 codes, one after another; the codec makes sound of them.
const fs=require('node:fs'),os=require('node:os'),p=require('node:path')
const RATE=48000,WINDOW=25,RECENT=64

// The arrays of a NumPy .npz file, which is a zip file without compression.
function arrays(file){
 const b=fs.readFileSync(file),out={}
 let end=b.length-22
 while(end>=0&&b.readUInt32LE(end)!==0x06054b50)end--
 let at=b.readUInt32LE(end+16)
 for(let n=b.readUInt16LE(end+10);n--;){
  const name=b.readUInt16LE(at+28),local=b.readUInt32LE(at+42),start=local+30+b.readUInt16LE(local+26)+b.readUInt16LE(local+28)
  const head=start+10+b.readUInt16LE(start+8),info=b.toString('latin1',start+10,head)
  if(b.readUInt16LE(at+10)||!info.includes("'<f4'")||info.includes("'fortran_order': True"))throw Error('Tệp giọng đọc không đúng.')
  const size=(/\(([\d, ]*)\)/.exec(info)[1].match(/\d+/g)||[]).reduce((a,x)=>a*x,1)
  out[b.toString('latin1',at+46,at+46+name).replace('.npy','')]=new Float32Array(b.buffer.slice(b.byteOffset+head,b.byteOffset+head+size*4))
  at+=46+name+b.readUInt16LE(at+30)+b.readUInt16LE(at+32)
 }
 return out
}
// One of the codes, by chance. Those of the last seconds are less likely, or the voice would hang on one sound.
function pick(logits,recent,{temperature=.8,top=25,share=.95,penalty=1.2,random=Math.random}){
 for(const code of new Set(recent))logits[code]=logits[code]<0?logits[code]*penalty:logits[code]/penalty
 let best=0
 for(let i=1;i<logits.length;i++)if(logits[i]>logits[best])best=i
 if(!temperature)return best
 const list=Array.from(logits,(v,i)=>[v,i]).sort((a,b)=>b[0]-a[0]).slice(0,top).map(([v,i])=>[Math.exp((v-logits[best])/temperature),i])
 const sum=list.reduce((n,[v])=>n+v,0)
 let kept=0,n=0
 while(n<list.length&&kept<share*sum)kept+=list[n++][0]
 let at=random()*kept
 for(let i=0;i<n;i++)if((at-=list[i][0])<0)return list[i][1]
 return list[n-1][1]
}
async function model(folder,{threads=Math.min(8,Math.max(1,os.cpus().length>>1))}={}){
 const ort=require('onnxruntime-node'),{Tokenizer}=require('@huggingface/tokenizers')
 const json=name=>JSON.parse(fs.readFileSync(p.join(folder,name),'utf8'))
 const c=json('config.json'),codec=json('codec_browser_onnx_meta.json').streaming_decode,tokenizer=new Tokenizer(json('tokenizer.json'),{})
 const w=arrays(p.join(folder,'vieneu_v3_heads.npz')),H=c.hidden_size,Q=c.n_vq,CODES=c.audio_vocab_size,LAYERS=c.num_hidden_layers
 const open=name=>ort.InferenceSession.create(p.join(folder,name+'.onnx'),{intraOpNumThreads:threads,interOpNumThreads:1,executionProviders:['cpu']})
 const [prefill,step,acoustic,decoder]=await Promise.all(['vieneu_prefill','vieneu_decode_step','vieneu_acoustic_cached','moss_audio_tokenizer_decode_step'].map(open))
 const floats=(data,dims)=>new ort.Tensor('float32',data,dims),long=list=>new ort.Tensor('int64',BigInt64Array.from(list,BigInt),[1,list.length])
 const add=(into,from,at,to=0)=>{for(let i=0;i<H;i++)into[to+i]+=from[at+i]}
 // How well a state fits each row of a table.
 function fit(state,from,table,first,count){
  const out=new Float32Array(count)
  for(let r=0;r<count;r++){
   let a=0,b=0,c=0,d=0
   for(let i=0,k=(first+r)*H;i<H;i+=4,k+=4){a+=state[from+i]*table[k];b+=state[from+i+1]*table[k+1];c+=state[from+i+2]*table[k+2];d+=state[from+i+3]*table[k+3]}
   out[r]=a+b+c+d
  }
  return out
 }
 // The voice as one state that is added everywhere.
 function anchor(speaker){
  const v=new Float32Array(H)
  for(let i=0;i<H;i++){let sum=w.xvec_b[i];for(let k=0;k<speaker.length;k++)sum+=speaker[k]*w.xvec_w[i*speaker.length+k];v[i]=sum}
  const mean=v.reduce((a,x)=>a+x,0)/H,spread=Math.sqrt(v.reduce((a,x)=>a+(x-mean)**2,0)/H+w.xvec_ln_eps[0])
  return v.map((x,i)=>(x-mean)/spread*w.xvec_ln_w[i]+w.xvec_ln_b[i])
 }
 const embed=(into,to,token,codes,voice)=>{
  add(into,w.text_emb,token*H,to);add(into,voice,0,to)
  codes?.forEach((code,q)=>add(into,w.audio_emb,(q*CODES+code)*H,to))
 }
 // The outputs of one step that are inputs of the next. Tensors that are not needed any more are let go at once.
 function keep(out,feeds,names){
  for(const [from,to] of names){feeds[to]?.dispose();feeds[to]=out[from]}
 }
 const past=n=>Array.from({length:n},(_,i)=>[['present_k_'+i,'past_k_'+i],['present_v_'+i,'past_v_'+i]]).flat()
 const LONG=past(LAYERS),SHORT=past(c.local_num_hidden_layers),heads=c.local_num_attention_heads
 const clear=feeds=>{for(const t of Object.values(feeds))t.dispose()}
 async function frame(state,history,options){
  const start=new Float32Array(2*H),feeds={},codes=[]
  start.set(state);add(start,w.text_emb,c.speech_generation_start_token_id*H,H)
  for(const [,name] of SHORT)feeds[name]=floats(new Float32Array(0),[1,heads,0,H/heads])
  let over=false
  try{
   for(let q=0;q<Q;q++){
    const input=q?floats(w.audio_emb.slice(((q-1)*CODES+codes[q-1])*H,((q-1)*CODES+codes[q-1]+1)*H),[1,1,H]):floats(start,[1,2,H])
    const out=await acoustic.run({...feeds,token_emb:input,position_ids:long(q?[q+1]:[0,1])}),hidden=out.hidden.data
    if(!q){
     const words=fit(hidden,0,w.text_emb,0,c.text_vocab_size)
     over=words.every(v=>v<=words[c.speech_generation_end_token_id])
    }
    codes.push(pick(fit(hidden,q?0:H,w.audio_emb,q*CODES,CODES),history.slice(-RECENT).map(row=>row[q]),options))
    out.hidden.dispose();keep(out,feeds,SHORT)
   }
  }finally{clear(feeds)}
  return {codes,over}
 }
 // Rows of 16 codes for the phonemes, at most `most` of them.
 async function speak(phonemes,voice,most,options={}){
  const own=anchor(voice.speaker),ids=[c.default_style_token_id,c.text_prompt_start_token_id,...tokenizer.encode(phonemes,{add_special_tokens:false}).ids,c.text_prompt_end_token_id]
  const T=ids.length+voice.codes.length,prompt=new Float32Array(T*H),rows=[],feeds={}
  ids.forEach((id,i)=>embed(prompt,i*H,id,null,own))
  voice.codes.forEach((codes,i)=>embed(prompt,(ids.length+i)*H,c.audio_ref_slot_token_id,codes,own))
  try{
   let out=await prefill.run({inputs_embeds:floats(prompt,[1,T,H])}),state=out.hidden.data.slice((T-1)*H)
   for(;;){
    out.hidden.dispose();keep(out,feeds,LONG)
    const {codes,over}=await frame(state,rows,options)
    rows.push(codes)
    if(over||rows.length>=most)return rows
    const next=new Float32Array(H)
    embed(next,0,c.speech_generation_start_token_id,codes,own)
    out=await step.run({...feeds,inputs_embeds:floats(next,[1,1,H]),position_ids:long([T+rows.length-1])})
    state=out.hidden.data.slice()
   }
  }finally{clear(feeds)}
 }
 async function sound(rows){
  const feeds={},names=[],parts=[],ints=(n,dims,v)=>new ort.Tensor('int32',new Int32Array(n).fill(v),dims),count=dims=>dims.reduce((a,b)=>a*b,1)
  for(const t of codec.transformer_offsets){feeds[t.input_name]=ints(count(t.shape),t.shape,0);names.push([t.output_name,t.input_name])}
  for(const a of codec.attention_caches){
   feeds[a.offset_input_name]=ints(count(a.offset_shape),a.offset_shape,0)
   for(const name of [a.cached_keys_input_name,a.cached_values_input_name])feeds[name]=floats(new Float32Array(count(a.cache_shape)),a.cache_shape)
   feeds[a.cached_positions_input_name]=ints(count(a.positions_shape),a.positions_shape,-1)
   names.push([a.offset_output_name,a.offset_input_name],[a.cached_keys_output_name,a.cached_keys_input_name],[a.cached_values_output_name,a.cached_values_input_name],[a.cached_positions_output_name,a.cached_positions_input_name])
  }
  try{
   for(let i=0;i<rows.length;i+=WINDOW){
    const some=rows.slice(i,i+WINDOW),out=await decoder.run({...feeds,audio_codes:new ort.Tensor('int32',Int32Array.from(some.flat()),[1,some.length,Q]),audio_code_lengths:ints(1,[1],some.length)})
    const both=out.audio.data,[,sides,length]=out.audio.dims,used=out.audio_lengths.data[0]
    // Both sides are the same voice.
    parts.push(Float32Array.from({length:used},(_,k)=>{let sum=0;for(let s=0;s<sides;s++)sum+=both[s*length+k];return sum/sides}))
    out.audio.dispose();out.audio_lengths.dispose();keep(out,feeds,names)
   }
  }finally{clear(feeds)}
  const all=new Float32Array(parts.reduce((n,x)=>n+x.length,0))
  let at=0
  for(const x of parts){all.set(x,at);at+=x.length}
  return all
 }
 return {speak,sound,anchor,tokens:s=>tokenizer.encode(s,{add_special_tokens:false}).ids}
}
module.exports={model,pick,arrays,RATE}

'use strict'
const path=require('node:path'),fs=require('node:fs')
const ort=require('onnxruntime-node'),{Tokenizer}=require('@huggingface/tokenizers')
const folder=path.join(__dirname,'../../ai/translate')
let loading
async function load(){
 const read=name=>JSON.parse(fs.readFileSync(path.join(folder,name),'utf8'))
 const data=read('tokenizer.json'),langId=lang=>data.added_tokens.find(x=>x.content==='__'+lang+'__').id
 const tokenizer=new Tokenizer(data,read('tokenizer_config.json'))
 const create=name=>ort.InferenceSession.create(path.join(folder,name+'_quantized.onnx'),{intraOpNumThreads:4,executionProviders:['cpu']})
 const encoder=await create('encoder_model')
 try{return {tokenizer,langId,encoder,decoder:await create('decoder_model_merged')}}
 catch(e){await encoder.release();throw e}
}
function check(j){if(j.cancel)throw Error('Đã hủy')}
const ids=arr=>new ort.Tensor('int64',BigInt64Array.from(arr,BigInt),[1,arr.length])
async function infer(input,model,j,warnings){
 const {encoder,decoder,langId,tokenizer}=model
 const langIdStart=langId('af')
 const mask=ids(input.map(()=>1)),source=ids(input)
 const cache=decoder.inputNames.filter(k=>k.startsWith('past_key_values.'))
 const tokens=[]
 const feeds={encoder_attention_mask:mask}
 try{
  feeds.encoder_hidden_states=(await encoder.run({input_ids:source,attention_mask:mask})).last_hidden_state
  // First step seeds both sides of the attention cache. Subsequent runs
  // return empty encoder entries, so retain the original cross-attention.
  for(const k of cache)feeds[k]=new ort.Tensor('float32',new Float32Array(0),[1,16,0,64])
  const max=Math.min(512,input.length*3+24)
  for(let i=0;i<max;i++){
   check(j)
   feeds.input_ids=ids(i?[tokens.at(-1)]:[2,langId('vi')])
   feeds.use_cache_branch=new ort.Tensor('bool',Uint8Array.of(i?1:0),[1])
   const output=await decoder.run(feeds)
   feeds.input_ids.dispose();feeds.use_cache_branch.dispose()
   delete feeds.input_ids;delete feeds.use_cache_branch
   for(const k of cache){
    const next=output[k.replace('past_key_values.','present.')]
    if(i&&k.includes('.encoder.'))next.dispose()
    else{feeds[k].dispose();feeds[k]=next}
   }
   const {data,dims}=output.logits
   const logits=data.subarray(-dims.at(-1))
   let best=2
   // Skip special tokens and the language IDs after the lexical vocabulary.
   for(let k=4;k<langIdStart;k++)if(logits[k]>logits[best])best=k
   output.logits.dispose()
   if(best===2)break
   tokens.push(best)
   if(tokens.length===max)warnings.push('Câu dài, cần kiểm tra phần cuối.')
  }
  return tokenizer.decode(tokens,{skip_special_tokens:true}).trim()
 }finally{
  source.dispose()
  for(const t of Object.values(feeds))t.dispose()
 }
}
async function translate(rows,lang,dir,j={}){
 if(!['en','zh','ja','ko'].includes(lang))throw Error('Chọn tiếng Anh, Trung, Nhật hoặc Hàn.')
 check(j)
 if(!rows.length)return []
 j.status='Nạp bộ dịch M2M100'
 const model=await (loading??=load().catch(e=>{loading=null;throw Error('Không nạp được bộ dịch. Kiểm tra ai/translate. '+e.message)}))
 const result=[]
 for(const [i,row] of rows.entries()){
  check(j)
  j.status='Dịch sang tiếng Việt · '+(i+1)+' / '+rows.length
  const t=String(row.t??'').trim(),warnings=[]
  const tokens=model.tokenizer.encode(t,{add_special_tokens:false}).ids
  const parts=[]
  for(let n=0;n<tokens.length;n+=160){
   parts.push(await infer([model.langId(lang),...tokens.slice(n,n+160),2],model,j,warnings))
  }
  const vi=parts.join(' ').trim()
  if(!vi)warnings.push('Chưa dịch được câu này.')
  if(parts.length>1)warnings.push('Đã chia câu dài. Kiểm tra chỗ nối.')
  const numbers=text=>(text.normalize('NFKC').match(/\d+/g)||[]).sort().join(',')
  if(numbers(t)!==numbers(vi))warnings.push('Số liệu khác bản gốc.')
  const names=t.match(/\b[A-Z][a-z]{2,}\b/g)||[]
  const missing=names.filter(word=>!vi.toLowerCase().includes(word.toLowerCase())&&!/^(The|This|That|These|How|What|Why|When|Where|And|But|You|She|They|There|Our|Your)$/.test(word))
  if(missing.length)warnings.push('Kiểm tra cách dịch '+[...new Set(missing)].join(', ')+'.')
  if(/[\p{Script=Han}\p{Script=Hangul}\p{Script=Katakana}\p{Script=Hiragana}]/u.test(vi)||vi===t)warnings.push('Kiểm tra từ chưa dịch.')
  result.push({s:row.s,e:row.e,t:row.t,vi,warnings})
 }
 return result
}
module.exports={translate}

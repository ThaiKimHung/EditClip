'use strict'
// Programs, models and packages that not every copy has. Gives the reason to skip a test here, or false when all are
// there. Kiem-tra.cmd reads the reason, so a test that can run without them must not ask for them.
const fs=require('node:fs'),path=require('node:path')
const {tool}=require('../src/server/platform.cjs')
const root=path.resolve(__dirname,'..')
const there=name=>{
 if(name.includes('/')&&name[0]!=='@')return fs.existsSync(path.join(root,name))
 if(name==='whisper-cli')return fs.existsSync(tool(name))
 try{require.resolve(name);return true}catch{return false}
}
const needs=(...names)=>{
 const gone=names.filter(x=>!there(x)).map(x=>path.basename(x))
 return gone.length?'thiếu '+gone.join(', '):false
}
needs.voice=['onnxruntime-node','@huggingface/tokenizers',...require('../src/server/voice.cjs').files]
needs.clone=[...needs.voice,...require('../src/server/voice-clone.cjs').files]
needs.meaning=['onnxruntime-node','@huggingface/tokenizers','ai/model.onnx','ai/tokenizer.json']
module.exports=needs

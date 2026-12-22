'use strict'
const fs=require('node:fs')
// Replaces a JSON file in one step. Antivirus and backup tools on Windows hold files for a moment, so wait briefly before giving up.
module.exports.write=function(file,data){
 const text=JSON.stringify(data)
 for(let wait=20;;wait*=2)try{
  fs.writeFileSync(file+'.new',text)
  return fs.renameSync(file+'.new',file)
 }catch(e){
  if(wait>160||!['EBUSY','EPERM','EACCES'].includes(e.code))throw e
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,wait)
 }
}
// Moves a corrupt file out of the way without replacing an earlier one.
module.exports.aside=function(file){
 let bad=file+'.bad'
 for(let i=2;fs.existsSync(bad);i++)bad=file+'.bad.'+i
 fs.renameSync(file,bad)
 return bad
}

'use strict'
// "Kiểm tra bản mới": asks GitHub for the latest release, only when the button is pressed. Nothing is downloaded.
const version='0.9-preview'
const home='https://github.com/ThaiKimHung/EditClip/'
const latest='https://api.github.com/repos/ThaiKimHung/EditClip/releases/latest'
const parts=tag=>/^v?(\d+(?:\.\d+){0,3})(-[\w.-]+)?$/i.exec(tag)
// A release without a suffix comes after the preview with the same numbers.
function newer(tag,than){
 const a=parts(tag),b=parts(than)
 if(!a||!b)return false
 const x=a[1].split('.').map(Number),y=b[1].split('.').map(Number)
 for(let i=0;i<4;i++)if((x[i]||0)!==(y[i]||0))return (x[i]||0)>(y[i]||0)
 return !a[2]&&!!b[2]
}
// Only a page of this project is ever shown as a link.
function page(url){
 try{const {href}=new URL(url);return href.startsWith(home)?href:null}catch{return null}
}
async function check(get=fetch){
 const answer=(state,more)=>({state,current:version,...more})
 try{
  const r=await get(latest,{headers:{'User-Agent':'LumaCut'},signal:AbortSignal.timeout(8000)})
  if(r.status===404)return answer('none')
  if(!r.ok)return answer('offline')
  const data=await r.json(),tag=String(data?.tag_name||''),url=page(data?.html_url)
  if(!parts(tag)||!url)return answer('none')
  return newer(tag,version)?answer('newer',{latest:tag,url}):answer('latest')
 }catch{return answer('offline')}
}
module.exports={version,check,newer}

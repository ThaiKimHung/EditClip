'use strict'
// Several timelines in one project. The open one stays at the top level of the project, where the editors, the server
// and the export read it; d.timeline={id,name,at} names it and gives its place among the tabs. The others wait in
// d.timelines. A project with one timeline that was never renamed has neither.
;(()=>{
 const node=typeof module!=='undefined'
 const uses=()=>node?{Track:require('./track.js'),Compound:require('./compound.js')}:window
 // What belongs to one timeline; media, presets and the name belong to the project.
 const FIELDS=['clips','layers','markers','compounds','range','opt','output'],MAX=20
 const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v)
 const fine=id=>typeof id==='string'&&/^[\w-]{1,60}$/.test(id)
 const title=(name,other)=>(typeof name==='string'?name.trim().slice(0,60):'')||other
 // A stored timeline is not trusted: what the editors count on gets the right shape.
 function clean(row,d){
  const {Track}=uses(),out={id:row.id,name:title(row.name,'Timeline')}
  out.clips=Array.isArray(row.clips)?row.clips.filter(object):[]
  for(const key of ['layers','markers'])if(Array.isArray(row[key]))out[key]=row[key].filter(object)
  for(const key of ['compounds','range'])if(object(row[key]))out[key]=row[key]
  out.opt=object(row.opt)&&Object.hasOwn(Track.ratios,row.opt.ratio)?row.opt:{...d.opt}
  if(object(row.output))out.output=row.output
  return out
 }
 // Every timeline in tab order, and which of them is open.
 function split(d){
  const head=object(d.timeline)?d.timeline:{}
  const open={id:fine(head.id)?head.id:'main',name:title(head.name,'Timeline 1')}
  for(const key of FIELDS)if(d[key]!==undefined)open[key]=d[key]
  const seen=new Set([open.id])
  const all=(Array.isArray(d.timelines)?d.timelines:[]).filter(r=>object(r)&&fine(r.id)&&!seen.has(r.id)&&!!seen.add(r.id)).slice(0,MAX-1).map(r=>clean(r,d))
  const at=Math.max(0,Math.min(all.length,Math.trunc(head.at)||0))
  all.splice(at,0,open)
  return {all,at}
 }
 // The project with timeline `at` of `all` open.
 function join(d,all,at){
  const out={...d}
  for(const key of [...FIELDS,'timeline','timelines'])delete out[key]
  const {id,name,...fields}=all[at]
  Object.assign(out,fields)
  if(all.length>1||id!=='main'||name!=='Timeline 1'){out.timeline={id,name,at};out.timelines=all.filter((_,i)=>i!==at)}
  return out
 }
 // Each command returns a new project, or `d` itself when there is nothing to do.
 const list=d=>{const {all,at}=split(d);return all.map(({id,name},i)=>({id,name,active:i===at}))}
 function open(d,id){
  const {all,at}=split(d),to=all.findIndex(t=>t.id===id)
  return to<0||to===at?d:join(d,all,to)
 }
 // Empty, with the picture and export settings of the open one.
 function add(d,newId){
  const {all}=split(d)
  if(all.length>=MAX)return d
  const names=new Set(all.map(t=>t.name))
  let n=all.length+1
  while(names.has('Timeline '+n))n++
  const {ratio,fill,bg,lang}=d.opt
  all.push({id:newId(),name:'Timeline '+n,clips:[],opt:{ratio,fill,...(bg===undefined?{}:{bg}),lang,music:'',level:.18},...(d.output?{output:{...d.output}}:{})})
  return join(d,all,all.length-1)
 }
 function copy(d,id,newId){
  const {all}=split(d),from=all.findIndex(t=>t.id===id)
  if(from<0||all.length>=MAX)return d
  all.splice(from+1,0,{...structuredClone(all[from]),id:newId(),name:(all[from].name.slice(0,50)+' (bản sao)')})
  return join(d,all,from+1)
 }
 function rename(d,id,name){
  const {all,at}=split(d),t=all.find(x=>x.id===id),next=title(name,t?.name)
  if(!t||next===t.name)return d
  t.name=next
  return join(d,all,at)
 }
 // The last timeline stays. Removing the open one opens its neighbour.
 function remove(d,id){
  const {all,at}=split(d),i=all.findIndex(t=>t.id===id)
  if(i<0||all.length<2)return d
  all.splice(i,1)
  return join(d,all,i<at?at-1:Math.min(at,all.length-1))
 }
 // The media that any timeline needs.
 function used(d){
  const {Compound}=uses(),out=new Set()
  for(const t of split(d).all){
   Compound.used(t.layers,out)
   for(const c of t.clips||[])out.add(c.id)
   if(t.opt?.music)out.add(t.opt.music)
   for(const entry of Object.values(t.compounds||{}))if(entry?.layer?.lut)out.add(entry.layer.lut)
  }
  return out
 }
 const api={MAX,FIELDS,list,open,add,copy,rename,remove,used}
 if(node)module.exports=api;else window.Timelines=api
})()

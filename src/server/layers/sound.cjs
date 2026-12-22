'use strict'
const {num}=require('../../shared/motion.js')
function tempo(speed){
 return speed<.5?'atempo=0.5,atempo='+speed*2:speed>2?'atempo=2,atempo='+speed/2:'atempo='+speed
}
// Filters for the sound of one layer, placed at its position on the 48 kHz output timeline.
function layer({l,at,d,speed}){
 return 'asetpts=PTS-STARTPTS,'+(l.reverse?'areverse,':'')+tempo(speed)+',aresample=48000,atrim=duration='+d+',volume='+num(l.volume,0,2,1)+',adelay='+Math.round(at*48000)+'S:all=1'
}
// Joins the original sound '[0:a]' with the layers ([{l,label}]) into [outa]. Returns graph lines.
function mix(tracks){
 const labels=['[0:a]',...tracks.map(x=>x.label)]
 return [labels.join('')+(tracks.length?'amix=inputs='+labels.length+':duration=first:normalize=0,alimiter=limit=.97:latency=1':'anull')+'[outa]']
}
module.exports={layer,mix,tempo}

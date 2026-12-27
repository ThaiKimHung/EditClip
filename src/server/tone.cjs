'use strict'
// The tables of the colour tools and of skin smoothing as files in the job folder, and the filters that read them. A name
// says what is inside, so that clips and layers never clash and a filter string can be made before its file.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto')
const Tone=require('../shared/tone.js')
const name=(kind,value)=>kind+'-'+createHash('sha1').update(JSON.stringify(value)).digest('hex').slice(0,12)+'.cube'
// tone as Tone.clean gives it.
const grade=tone=>'lut3d=file='+name('tone',tone)
// Continues a chain; tag keeps the labels of the layers of one graph apart. maskedmerge leaves the alpha alone.
function smooth(amount,width,tag='',format='gbrp'){
 const [keep,even,mask]=['a','b','c'].map(x=>'[skin'+tag+x+']')
 return ',format='+format+',split=3'+keep+even+mask+';'+even+'yaepblur=r='+Tone.radius(width)+':p=7:s='+Tone.SIGMA+'[skin'+tag+'soft];'+mask+'lut3d=file='+name('skin',amount)+'[skin'+tag+'at];'+keep+'[skin'+tag+'soft][skin'+tag+'at]maskedmerge=planes=7'
}
// Writes what a layer or a main clip needs into the job folder.
function write(dir,{tone,skin}){
 const safe=Tone.clean(tone),amount=Tone.strength(skin)
 if(safe)fs.writeFileSync(path.join(dir,name('tone',safe)),Tone.cube(safe))
 if(amount)fs.writeFileSync(path.join(dir,name('skin',amount)),Tone.text(Tone.skin(amount)))
}
module.exports={grade,smooth,write}

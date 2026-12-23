'use strict'
// The preview of LUT files against the lut3d filter of FFmpeg.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {execFileSync,spawnSync}=require('node:child_process')
const {tool}=require('../src/server/platform.cjs')
const Lut=require('../src/shared/lut.js'),Look=require('../src/shared/look.js')
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'luma-lut-'))
test.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:3}))
let seed=7
const random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
const clamp=v=>Math.min(1,Math.max(0,v)),bend=v=>v*v*(3-2*v),light=c=>.2126*c[0]+.7152*c[1]+.0722*c[2]
const cube=(size,look,head='')=>{
 const rows=[]
 for(let b=0;b<size;b++)for(let g=0;g<size;g++)for(let r=0;r<size;r++)rows.push(look([r,g,b].map(v=>v/(size-1))).map(v=>v.toFixed(6)).join(' '))
 return head.replace('SIZE','LUT_3D_SIZE '+size)+(head?'':'LUT_3D_SIZE '+size+'\n')+rows.join('\n')+'\n'
}
const colours=Buffer.from(Array.from({length:64*64*3},()=>Math.floor(random()*256)))
function ffmpeg(text){
 fs.writeFileSync(path.join(dir,'a.cube'),text)
 const r=spawnSync(tool('ffmpeg'),['-v','error','-f','rawvideo','-pix_fmt','rgb24','-s','64x64','-i','-','-vf','lut3d=file=a.cube','-f','rawvideo','-pix_fmt','rgb24','-'],{cwd:dir,input:colours,windowsHide:true})
 return r.status===0&&r.stdout.length===colours.length?r.stdout:null
}

test('a table is read and applied as FFmpeg does it',()=>{
 const wild=()=>[random()*1.4-.2,random()*1.4-.2,random()*1.4-.2]
 const looks={
  'noise of size 5':cube(5,wild),
  'noise of size 2':cube(2,wild),
  'size 33':cube(33,c=>[bend(c[0]),c[1]*.9+.05,Math.sqrt(c[2])]),
  'title, comments, empty lines and Windows line ends':cube(3,wild,'# made by hand\nTITLE "a"\nSIZE\n\n# more\n').replace(/\n/g,'\r\n'),
  'a wider range':cube(4,wild,'SIZE\nDOMAIN_MIN 0 0 0\nDOMAIN_MAX 2 1.5 1\n'),
  'a range before the size, which FFmpeg passes over':cube(4,wild,'DOMAIN_MAX 2 2 2\nSIZE\n'),
  'a range from below zero':cube(4,wild,'SIZE\nDOMAIN_MIN -1 0 -.5\nDOMAIN_MAX 1 1 1\n')
 }
 for(const [name,text] of Object.entries(looks)){
  const want=ffmpeg(text),lut=Lut.parse(text)
  assert.ok(want&&lut,name)
  let worst=0
  for(let i=0;i<colours.length;i+=3){
   const out=[...colours.subarray(i,i+3)]
   Lut.apply(lut,out)
   // FFmpeg drops what is behind the comma.
   for(let c=0;c<3;c++)worst=Math.max(worst,Math.abs(Math.floor(out[c]+1e-3)-want[i+c]))
  }
  assert.ok(worst<=1,name+' is off by '+worst)
 }
 // Odd files: the preview takes exactly what FFmpeg takes.
 const two=cube(2,c=>c)
 for(const [name,text] of Object.entries({
  mark:'\uFEFF'+two,indented:two.replace('LUT_','  LUT_'),'indented rows':two.replace(/\n(?=\d)/g,'\n\t '),'indented title':two.replace('\n','\n TITLE "x"\n'),
  tabs:two.replace(/ /g,(s,i)=>i<12?s:'\t'),exponents:two.replace('1.000000','1e0'),'text behind':two.replace(/\n$/,' # end\n'),'text between':two.replace('0.000000 ','0.000000abc '),
  'long comment':'# '+'1 2 3 '.repeat(200)+'\n'+two,'fixed spaces':two.replace(/ (?=1)/g,'\u00a0'),'commas between':two.replace('0.000000 0.000000 ','0.0, 0.0, '),
  'input range':two.replace('\n','\nLUT_3D_INPUT_RANGE 0.0 1.0\n'),'unknown domain':two.replace('\n','\nDOMAIN_MID 0 0 0\n')
 })){
  if(!/^(long|fixed)/.test(name))assert.equal(!!Lut.parse(text),!!ffmpeg(text),name)
  // What was imported can be used, unless it is really broken.
  if(!/between|unknown/.test(name)){assert.ok(ffmpeg(Lut.tidy(text)),name+' after import');assert.deepEqual(Lut.parse(Lut.tidy(text)).data,Lut.parse(two).data,name)}
 }
 assert.equal(Lut.parse(two.replace('1.000000','1e39')),null)
 for(const [name,text] of Object.entries({short:'LUT_3D_SIZE 2\n0 0 0\n',words:cube(2,c=>c).replace('1.000000','x'),empty:'',big:'LUT_3D_SIZE 999\n'}))assert.equal(Lut.parse(text),null,name)
 assert.equal(ffmpeg('LUT_3D_SIZE 2\n0 0 0\n'),null)
})

test('the curves for the preview of a whole frame are close to the table',()=>{
 // Colours as most pictures have them: any brightness, little to medium strength.
 const usual=Array.from({length:1500},()=>{const l=random();return [0,1,2].map(()=>clamp(l+(random()-.5)*.45*random())*255)})
 const at=(table,x)=>{const p=clamp(x)*(table.length-1),i=Math.min(table.length-2,Math.floor(p));return table[i]+(p-i)*(table[i+1]-table[i])}
 const looks={
  nothing:[c=>c,1],
  inverted:[c=>c.map(v=>1-v),1],
  'orange and teal':[c=>{const l=bend(light(c))-.4;return [c[0]+.12*l,c[1],c[2]-.15*l].map(clamp)},2],
  'film, less colour':[c=>{const o=c.map(bend),l=light(o);return o.map(v=>l+(v-l)*.75)},2],
  'black and white with contrast':[c=>Array(3).fill(bend(light(c))),2],
  'bleach bypass':[c=>{const l=light(c);return c.map(v=>clamp(.4*v+.6*(l<.5?2*l*v:1-2*(1-l)*(1-v))))},5]
 }
 for(const [name,[look,limit]] of Object.entries(looks)){
  const lut=Lut.parse(cube(17,look)),{terms,tables}=Lut.curves(lut)
  for(const row of [...terms.flat(),...tables])assert.ok(row.every(v=>v>=0&&v<=1.0001),name)
  let sum=0
  for(const colour of usual){
   const want=[...colour];Lut.apply(lut,want)
   const got=[0,1,2].map(c=>255*at(tables[c],terms.reduce((s,t,k)=>s+at(t[c],colour[k]/255),0)))
   sum+=Math.max(...got.map((v,c)=>Math.abs(v-want[c])))
  }
  assert.ok(sum/usual.length<limit,name+': '+(sum/usual.length).toFixed(2))
 }
 // A table of one colour must not divide by nothing.
 assert.ok(Lut.curves(Lut.parse(cube(2,()=>[.5,0,1]))).tables[0].every(v=>Math.abs(v-.5)<.01))
})

test('a LUT comes after the brightness and before the temperature',()=>{
 const lut=Lut.parse(cube(2,c=>c.map(v=>1-v))),l={brightness:.2,temperature:.5,fx:''},data=Uint8ClampedArray.from([100,100,100,255])
 assert.equal(Look.matrices(l,lut).indexOf(lut),1)
 assert.equal(Look.matrices(l).length,2)
 Look.grade(data,Look.spec(l),l,lut)
 fs.writeFileSync(path.join(dir,'a.cube'),cube(2,c=>c.map(v=>1-v)))
 const want=execFileSync(tool('ffmpeg'),['-v','error','-f','lavfi','-i','color=0x646464:s=16x16,format=rgb24','-vf','eq=brightness=.2,lut3d=file=a.cube,colorchannelmixer=rr=1.125:bb=.875','-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-'],{cwd:dir})
 for(let c=0;c<3;c++)assert.ok(Math.abs(data[c]-want[c])<=3,[...data]+' / '+[...want.subarray(0,3)])
})

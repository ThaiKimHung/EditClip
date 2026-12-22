'use strict'
// Every operating system difference lives here. Windows uses the programs bundled in bin/;
// macOS and Linux use bin/ when present and the installed ffmpeg, ffprobe or whisper-cli otherwise.
const fs=require('node:fs'),p=require('node:path')
const root=p.resolve(__dirname,'../..'),win=process.platform==='win32',mac=process.platform==='darwin'
const found=new Map()
function tool(name){
 if(win)return p.join(root,'bin',name+'.exe')
 if(!found.has(name)){
  const dirs=[p.join(root,'bin'),...String(process.env.PATH||'').split(p.delimiter).filter(Boolean),'/opt/homebrew/bin','/usr/local/bin','/usr/bin']
  const file=dirs.map(dir=>p.join(dir,name)).find(f=>fs.existsSync(f))
  if(!file)return p.join(root,'bin',name)
  found.set(name,file)
 }
 return found.get(name)
}
// [Windows file, macOS file] for the regular and bold faces of fonts both systems include.
const fonts={
 arial:{name:'Arial',regular:['arial.ttf','Arial.ttf'],bold:['arialbd.ttf','Arial Bold.ttf']},
 'arial-black':{name:'Arial Black',regular:['ariblk.ttf','Arial Black.ttf'],bold:['ariblk.ttf','Arial Black.ttf']},
 impact:{name:'Impact',regular:['impact.ttf','Impact.ttf'],bold:['impact.ttf','Impact.ttf']},
 tahoma:{name:'Tahoma',regular:['tahoma.ttf','Tahoma.ttf'],bold:['tahomabd.ttf','Tahoma Bold.ttf']},
 verdana:{name:'Verdana',regular:['verdana.ttf','Verdana.ttf'],bold:['verdanab.ttf','Verdana Bold.ttf']},
 georgia:{name:'Georgia',regular:['georgia.ttf','Georgia.ttf'],bold:['georgiab.ttf','Georgia Bold.ttf']},
 times:{name:'Times New Roman',regular:['times.ttf','Times New Roman.ttf'],bold:['timesbd.ttf','Times New Roman Bold.ttf']},
 courier:{name:'Courier New',regular:['cour.ttf','Courier New.ttf'],bold:['courbd.ttf','Courier New Bold.ttf']},
 comic:{name:'Comic Sans MS',regular:['comic.ttf','Comic Sans MS.ttf'],bold:['comicbd.ttf','Comic Sans MS Bold.ttf']}
}
const spare=['/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf','/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf']
// Unknown or missing fonts fall back to Arial Bold, the face every earlier project was rendered with.
function font(id='arial',bold=true){
 const dir=win?p.join(process.env.WINDIR||'C:/Windows','Fonts'):'/System/Library/Fonts/Supplemental',column=win?0:1
 const face=f=>p.join(dir,f[bold?'bold':'regular'][column])
 const chosen=Object.hasOwn(fonts,id)?face(fonts[id]):''
 const file=[chosen,face(fonts.arial),p.join(dir,fonts.arial.bold[column]),...spare].find(f=>f&&fs.existsSync(f))
 if(!file)throw Error('Không tìm thấy phông chữ Arial trên máy.')
 return file
}
const tar=()=>win?p.join(process.env.SystemRoot||'C:/Windows','System32','tar.exe'):'tar'
// The command that opens a folder or address for the user.
function opener(target,browser=false){
 if(mac)return ['open',[target]]
 if(!win)return ['xdg-open',[target]]
 const edge=browser&&['ProgramFiles(x86)','ProgramFiles','LOCALAPPDATA'].map(k=>p.join(process.env[k]||'','Microsoft','Edge','Application','msedge.exe')).find(x=>fs.existsSync(x))
 return edge?[edge,['--new-window',target]]:['explorer.exe',[target]]
}
module.exports={tool,font,fonts,tar,opener,win}

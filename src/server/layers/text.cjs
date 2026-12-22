'use strict'
const fs=require('node:fs'),path=require('node:path')
const Motion=require('../../shared/motion.js'),{font}=require('../platform.cjs')
// Returns a filter chain that generates one text layer on a transparent strip as wide as the frame.
module.exports=function text({l,i,d,w,h,fps,dir}){
 const content=String(l.text??''),file='font'+i+'.ttf'
 fs.writeFileSync(path.join(dir,'label'+i+'.txt'),content)
 fs.copyFileSync(font('arial'),path.join(dir,file))
 const lines=content.split(/\r?\n/).length
 const largest=Math.min(.3,Math.max(l.scale||.07,...(l.keys||[]).map(k=>Number(k.scale)||0)))
 const height=Math.min(h*2,Math.ceil(h*largest*lines*1.8/2)*2+24)
 const box=l.kind==='subtitle'?':box=1:boxcolor=black@0.72:boxborderw=6':''
 return 'color=black@0:s='+w+'x'+height+':r='+fps+':d='+d+',format=rgba,drawtext=fontfile='+file+':textfile=label'+i+'.txt:expansion=none:fontcolor=white:shadowcolor=black:shadowx=2:shadowy=2:fontsize=\'('+Motion.expression(l,'scale',.01,.3,.07)+')*'+h+'\':x=(w-text_w)/2:y=(h-text_h)/2'+box
}

'use strict'
// Sound on the clock of its file: sound that starts after the picture gets the missing silence, and sound from before
// it is dropped. Raw samples carry no times and would otherwise start too early, in what is heard and in what is
// measured alike.
exports.clock=rate=>'aresample='+rate+':async=1:first_pts=0'
// Results measured before that are wrong for files whose streams start apart, so those are kept under a new name.
exports.cacheName=(name,m)=>m.apart?name.replace(/(words|silence|focus|features)(-v)?(\d)/,(_,a,b='',n)=>a+b+(+n+1)):name

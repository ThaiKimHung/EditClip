'use strict'
// Appearance of text layers. Everything that decides where a letter goes lives here, so that the browser
// preview (paint) and src/server/layers/text.cjs (ass) use the same numbers on both sides.
;(()=>{
 const Motion=typeof module!=='undefined'?require('./motion.js'):window.Motion
 // Line box (OS/2 win metrics) and advance widths per 2048 units, copied from the font files. a: ASCII 32..126,
 // three base-36 digits each. x: "width+characters" groups that differ from the letter they are built on.
 // Faces are [regular, bold], or one when both use the same file. Wrapping reads only this table, never
 // the installed font, which is why both sides break lines at the same places.
 const metrics={
 arial:{asc:1854,desc:434,faces:[
  ['0ft0ft0k70vn0vn1el11y0av0iy0iy0m50x80ft0iy0ft0ft0vn0vn0vn0vn0vn0vn0vn0vn0vn0vn0ft0ft0x80x80x80vn1lr11y11y15315311y0yr1891530ft0sg11y0vn1be15318911y18915311y0yr15311y1hp11y11y0yr0ft0ft0ft0qp0vn0iy0vn0vn0sg0vn0vn0ft0vn0vn0cn0cn0sg0cn1be0vn0vn0vn0vn0iy0sg0ft0vn0sg1530sg0sg0sg0j00es0j00x8',
   '0cnłſ‘’‚‛ 0es¦ 0ftìíîïĩīĭıŧ 0glľ 0iy¡¨­²³´·¸¹“”„‟ 0j0ŀ 0jx• 0ksº 0l2ª 0lcť 0mr° 0ni‖ 0p9ĳ 0sgĸ 0t7₫ 0uk¶ 0v8±÷ 0vf¯‗ 0vn¢£¤¥§«»ðþđħĿŁŋ‒–†‡€ 0wsµ 0x8¬× 0ydŉ 0yr¿ßøŦ 0yzď 11bơ 11yÞ 123ư 153ÐĐĦ 155Ŋ 15tĲ 15x©® 189Ø 1bg¼½¾ 1clƯ 1csƠ 1elæ 1hpœ 1kwÆŒ—―…™'],
  ['0ft0iy0qz0vn0vn1el1530dj0iy0iy0m50x80ft0iy0ft0ft0vn0vn0vn0vn0vn0vn0vn0vn0vn0vn0iy0iy0x80x80x80yr1jh15315315315311y0yr1891530ft0vn1530yr1be15318911y18915311y0yr15311y1hp11y11y0yr0iy0ft0iy0x80vn0iy0vn0yr0vn0yr0vn0iy0yr0yr0ft0ft0vn0ft1el0yr0yr0yr0yr0m50vn0iy0yr0vn1890vn0vn0sg0m50fx0m50x8',
   '0ftıłſ‘’‚‛ 0fx¦ 0iy¡¨­²³´·¸¹ŧ 0jx• 0ksº 0l2ª 0lxľ 0mr° 0r9ŀť 0sb‖ 0sg“”„‟ 0t7₫ 0v8±÷ 0vf¯‗ 0vn¢£¤¥§«¶»ĳĸ‒–†‡€ 0wsµ 0x8¬× 0yr¿ßðøþđħĿŁŋŦ 11yÞ 14bŉ 14gơ 14wď 153ÐĐĦ 155Ŋ 157ư 15x©® 189Ø 18nĲ 1b7Ư 1bg¼½¾ 1cjƠ 1elæ 1hpœ 1kwÆŒ—―…™']]},
 'arial-black':{asc:2254,desc:634,faces:[
  ['0iz0iy0sg11k11y1kw1el0ft0m50m50vn11k0iy0iy0iy0ft11y11y11y11y11y11y11y11y11y11y0iy0iy11k11k11k0yr16418918918918915311y1be1be0m511y1be11y1hp1be1be1531be1891531531be1891kw1891891530m50ft0m511k0sg0iy11y11y11y11y11y0m511y11y0iy0iy11y0iy1kw11y11y11y11y0p90yr0p911y0yr1hp11y0yr0vn0m50ft0m511k',
   '0ft¦‘’‚‛ 0iy¡¨­´¸ıł 0iz· 0m7ſ 0mrª°²³¹º 0p9ŧ 0sg¯ľ–‗“”„• 0ueŀ 0yr¿ 0zkť 11k¤¬±×÷ 11y¢£¥§«µ»ßðøþđħĸĿŁ†‡€ 120ĳ 12rŋ 153ÞŦ 16o― 189ÐĐ 19i©® 1abŊ 1beØĦ 1c0ď 1cd¶ 1ctŉ 1i2™ 1kw¼½¾ÆæŒœ—… 1mhĲ']]},
 impact:{asc:2066,desc:432,faces:[
  ['0a10fd0l10zn0v513f0ws0aj0hu0hu0fz0uc09k0gr0ai0mi0ui0lo0sk0u60sf0uj0ut0ma0uf0ut0bi0bi0uc0uc0uc0tv1830sw0vf0vi0vg0nn0mn0vd0vl0ge0iu0uj0ln14s0ut0v30sk0v30un0tf0q80v40ts1ac0rg0qx0ml0g20mi0g20ri0vf0iz0so0tk0s50tk0t30gg0ti0tt0fl0fx0r70fl17v0tr0t30tj0th0kd0qs0hc0tq0ov1230oo0pi0jz0l10ff0l10tv',
   '09k‘’‚‛ 0dx¹ 0fd¡ 0ff¦ 0flı 0g9ł 0geſ 0gr­ 0hbŧ 0i3² 0ihª 0ik³ 0irº 0iz¨´·¸ 0jm“”„ 0jr° 0js• 0l4«» 0ltŁ 0nmĘ 0o8Ŀŀ 0ofľ 0olĽ 0q8ťŦ 0qtµ 0qx¥ 0rj§ 0sg– 0skÞ 0t3ðø 0tf¢ĸ 0tjþ 0tkđ 0tpų 0trŋ 0ttħ 0tv¿ 0u7€ 0uc¬±×÷ 0ug£ 0uw† 0ux‡ 0v3Ø 0v7¤ 0vbß 0ve‗ 0vf¯ 0vhĳŊ… 0vlĦ 0vsÐĐ 0ws¶ 0zh¼ 0zmĲ 10p½ 119ŉ 11kď 136Œ 13c¾ 14lÆ 16væ 17jœ 18j™ 18l©® 1kw—―']]},
 tahoma:{asc:2049,desc:423,faces:[
  ['0hs0iw0mu15e0v21jk12c0c00ls0ls0v215e0h80ko0h80lr0v20v20v20v20v20v20v20v20v20v20k40k415e15e15e0qy1fq0y40xj0y612l0vx0to11z12f0l80np0xg0sb17u11z1490vd1490zb0vp0x811b0xy1fb0x10ws0vt0ls0lr0ls15e0v20v20tv0vg0q90vg0ty0i40vg0vq0d00g10sc0d01bs0vq0uw0vg0vg0ki0pe0j10vq0sc1680s60sc0pa0rc0lr0rc15e',
   '0c0‘’‚‛ 0d0ı 0egſ 0fmł 0iw¡ 0jbŧ 0k4· 0kjľ 0ko­ 0lr¦‖ 0mm„ 0mu“”‟ 0pcŀ 0pv• 0qnť 0qs° 0qy¿ 0s2ª²³¹º 0sbĿ 0scĸ 0tcĳ 0tgŁ 0uwø 0v2¢£¤¥§¨¯´¶¸ð‒–‗†‡€ 0v7ß 0vgþ 0vqŋ 0w0ơ 0w6Þ 0wbµ 0wm«»đ₫ 0wwħ 0x8Ŧ 0yiư 11zŊ 133ď 13eŉ 13qÐĐ 149Ø 14pĦ 14xƯ 15e¬±×÷ 15lĲ 16rƠ 1ai… 1du™ 1e2æ 1fpœ 1fq—― 1fyÆ 1gu©® 1jkŒ 1kw¼½¾'],
  ['0go0ji0ru1ak1081w718g0fo0pu0pu1081ak0hs0oj0hs0wu1081081081081081081081081081080ko0ko1ak1ak1ak0w81gc12y13111z1730z00x216e17h0ri0sh13m0wk1et17u17t11e17t15b1010yu16112e1mh12y1250zf0pu0wu0pu1ak1080v20y20zy0u00zt0xs0lr0zt10f0h60kn0ya0h61i910f0z40zt0zt0oo0ta0nn10f0wx1em0ye0wr0tx0zg1080zg1ak',
   '0fo‘’‚‛ 0h6ı 0icſ 0j2ł 0ji¡ 0ko· 0nnŧ 0oj­ 0rqŀ 0ru“”„‟ 0rvľ 0swª 0tk° 0uo²³¹º 0v2¨´¸ 0w8¿ 0wkĿ 0xiŁ 0yaĸ 0yuŦ 0z4ø 0z8ť 0z9ð 0zkđ₫ 0zoơ 0ztþ 105ħ 108¢£¤¥¦§¯¶‒–‖‗†‡•€ 10fŋ 10qß 10vĳ 111µ 11iÞ 140«» 14lư 168ŉ 17tØ 17uŊ 181ÐĐ 18hĦ 18tƯ 1aiď 1ak¬±×÷ 1bvƠ 1cz™ 1fq—― 1gu©® 1hbæ 1hhĲ 1k2œ 1k9Æ 1kw… 1mzŒ 1s6¼½¾']]},
 verdana:{asc:2059,desc:430,faces:[
  ['0k00me0q41ak1061p815c0fa0pu0pu1061ak0kp0pu0kp0pu1061061061061061061061061061060pu0pu1ak1ak1ak0v11kw12w13013q17u0zz0wp18416r0ny0pv13f0vo1by16k18s0yb18s13k12w0z215n12w1k912z0z012z0pu0pu0pu1ak1061060y60zg0tn0zg0xw0k00zg1000fm0jl0xo0fm1jc1000yj0zg0zg0oa0tn0mf1000xo1ak0xo0xo0tw1040pu1041ak',
   '0fa‘’‚‛ 0fmı 0g6ł 0guľ 0h3ſ 0kp· 0me¡ 0mfŧ 0pu¦­ 0q3ŀ 0q4“”„‟ 0uu°²³¹ 0v1ªº¿• 0voĿ 0vyŁ 0xoĸ 0ygÞ 0yjøơ 0ytð 0yxĳ 0z2Ŧ 0zaß 0zgþđ₫ 0zvŭų 100ħŋ 106¢£¤¥§¨¯´¶¸‒–‗†‡€ 10iµ 10o«» 10uď 11jư 15kŉ 16kŊ 16rĦ 171Ư 184ÐĐ 18sØ 19wƠ 1ak¬±×÷… 1djĲ 1icæ 1jk™ 1juœ 1k0Æ 1kw©®¼½¾—― 1ovŒ'],
  ['0jg0mw0xf1dc14g20d1d20iw0ux0ux14g1dc0kk0rb0kk13814g14g14g14g14g14g14g14g14g14g0mw0mw1dc1dc1dc0z31iu18617c1561b812v1101a51bn0v20vl17v1091hx1c61cd15p1cd18i14f12s1a717g1s717g15x13d0ux1380ux1dc14g14g12013s0xh13s11s0o113s14j0jg0mx1260jg1o714j13213s13s0sa0xr0px14j10z1jq1221110xy14g0ux14g1dc',
   '0iw‘’‚‛ 0jgı 0jmſ 0k0ł 0kk· 0mw¡ 0pxŧ 0qhť 0rb­ 0tqľ 0ux¦ 0voŀ 0xf°“”„‟ 0y0ª²³¹º 0z3¿ 109Ŀ 10jŁ 126ĸ 12nð 12sŦ 132øơ 13sþđ₫ 14g¢£¤¥§¨¯´¶¸‒–‗†‡•€ 14jħŋ 14kß 151µ 15eĳ 15tÞ 167ư 1ayŉ 1b8ÐĐ 1bnĦ 1c5Ư 1c6Ŋ 1cc«» 1cdØ 1dc¬±×÷ 1e2ď 1fzƠ 1iu©®™ 1kw—― 1lbĲ 1lxæ 1no… 1orœ 1q8Æ 1slŒ 1v8¼½¾']]},
 georgia:{asc:1878,desc:449,faces:[
  ['0dq0iu0nf10l0yp1ai14f0c90lc0lc0qv10l0fc0la0fc0qo0yx0og0vs0ve0w50u20w70sl0xx0w70hs0hs10l10l10l0r81gu12611710j16m1160y31591ad0m60tg13i0yc1gr17n16c0yp16c13x0vx0z717111x1ji14f0z00y80lc0qo0lc10l10l0sg0so0vv0pu0wo0ri0ii0sz0x40go0gm0uh0ga1e40xm0uo0wi0vu0nb0ol0jn0wq0s915y0sq0s00p90oh0lc0oh10l',
   '0b4‛ 0cw‘’‚ 0fw· 0gał 0goı 0h1ſ 0iu¡ 0jnŧ 0la­ 0lc¦ 0lfľ 0mc• 0nc“”„ 0nv° 0nxŀ 0qv†‡ 0r8¿ 0sg§¨ª¯²³´¶¸¹º 0u9ð 0uoø 0uzĸ 0v7ß 0vl¢ 0vtþ 0w0ọỏốồổỗộ 0wi¤ 0wkĳ 0wođ₫ 0wxŋ 0wyµ 0x2«» 0x4ħ 0ycĿŁ 0yyÞ 0yz¥ 0z7Ŧ 0ze£ 10iơư 10j€ 10l¬±×÷–‗ 10oŉ 11uď 15xæ 16cØ 16mÐĐ 17nŊ 19x… 1adĦ 1agœ 1amƠ 1cr—― 1cxƯ 1eiĲ 1hl©® 1hm™ 1j8Æ 1ksŒ 1nq¼½¾'],
  ['0eg0lf0t014010g1e119h0fb0pf0pf0rf1400io0lk0io0qu13w0rv0zn0zj10y0y310v0vj12h10v0kw0kw1401401400v71j017517314p1bg15112719x1fy0pd0xv1ah1301m81br1an13w1an19d10x12x1bf17d1s31a015n1380pf0qu0pf1401400sg0xw10q0u811q0wj0md0wt12o0k40jp0zy0jl1ls13910611f10w0tl0t60mm12i0w91d40xg0vz0tw0sg0m20sg140',
   '0fa‘’‚‛ 0j8· 0jlł 0k3ſ 0k4ı 0lf¡ 0lk­ 0m2¦ 0mmŧ 0nw° 0ow• 0rf†‡ 0sg¨´¸ 0svľ 0tj“”„ 0uiŀ 0v7¿ 0v8¶ 0veª²³¹º 0w2§ 0yg¢ 0yq«» 106ø 10að 10kĸ 10pþ 11fß 11qđ₫ 120µ 12iĳ 12oħ 12qŋ 12xŦ 130ĿŁ 139£ 140¤¬¯±×÷–‗ 14aÞ 14p€ 15o¥ 192ơ 19wư 1anØ 1azď 1b2ŉ 1bgÐĐ 1brŊ 1csæ 1fyĦ 1gs—― 1hdœ 1hl©®… 1hw™ 1k3Ơ 1kcƯ 1koĲ 1ovÆ 1oy¼½¾ 1qmŒ']]},
 times:{asc:1825,desc:443,faces:[
  ['0e80iy0n80sg0sg1be1890a90iy0iy0sg0w30e80iy0e80ft0sg0sg0sg0sg0sg0sg0sg0sg0sg0sg0ft0ft0w30w30w30p91ge15311y11y1530yr0vn1531530iy0m51530yr1el1531530vn15311y0vn0yr1531531hp1531530yr0iy0ft0iy0qp0sg0iy0p90sg0p90sg0p90iy0sg0sg0ft0ft0sg0ft1890sg0sg0sg0sg0iy0m50ft0sg0sg1530sg0sg0p90rb0be0rb0us',
   '0be¦ 0fpª 0ftıłŧſ 0fz‖ 0h2²³¹ 0hnº 0iy¡¨­´·¸‘’‚‛ 0jkŀ 0jx• 0mr° 0n4ľ 0obť 0p9¿“”„‟ 0ps¶ 0s5ŋ 0sg¢£¤¥§«¯»ßðøþđħĸ‒–‗†‡€ 0t6₫ 0u3ơ 0uuư 0v8±÷ 0vfĳ 0vnÞ 0w3¬× 0wsµ 0ydŉ 0yrĿŁŦ 10sď 11yæ 13xŊ 14bĲ 153ÐØĐĦœƠ 16o¼½¾ 178©® 185Ư 1elÆŒ 1jr™ 1kw—―…'],
  ['0e80iy0vl0sg0sg1kw1be0ft0iy0iy0sg0wf0e80iy0e80ft0sg0sg0sg0sg0sg0sg0sg0sg0sg0sg0iy0iy0wf0wf0wf0sg1gx15311y15315311y0yr1891890m50sg18911y1hp1531890yr1891530vn11y1531531kw15315311y0iy0ft0iy0x20sg0iy0sg0vn0p90vn0p90iy0sg0vn0ft0iy0vn0ft1be0vn0sg0vn0vn0p90m50iy0vn0sg1530sg0sg0p90mf0cj0mf0tl',
   '0cj¦ 0ftıłſ 0h2ª²³¹ 0ig‖ 0isº 0iy¡¨­´¸ŧ‘’‚‛ 0iz· 0jx• 0miŀ 0mr° 0qoľ 0sg¢£¤¥§«¯»¿ðø‒–‗“”„‟†‡€ 0t6₫ 0tnť 0uq¶ 0v8±÷ 0vfĳ 0viơ 0vnßþđħĸŋ 0wf¬× 0wsµ 0y5ư 0yrÞ 11yĿŁŦ 153ÐæĐœ 15hŉ 15qď 16i©® 16o¼½¾ 17rŊ 189ØĦƠ 19aƯ 1atĲ 1kwÆŒ—―…™']]},
 courier:{asc:1705,desc:615,faces:[
  ['0y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y50y5',
   '0y5¡¢£¤¥¦§¨©ª«¬­®¯°±²³´µ¶·¸¹º»¼½¾¿ÆÐ×ØÞßæð÷øþĐđĦħıĲĳĸĿŀŁłŉŊŋŒœŦŧſơƠưƯ‒–—―‗‘’‚‛“”„‟†‡•…₫€™']]},
 comic:{asc:2257,desc:597,faces:[
  ['0h00dj0o51by13g1ao1180m30ku0ku0u50rc0fr0np0e60t40yq0pm0yq0yq0yq0yq0yq0yq0yq0yq0h00h00lp0t10lp0tt1gz15m0zv0ya1520zj0yj12o17p0v311u0yr0vc1e819c19f0tm1dv0zr13g12o15x10z1n515610513g0lf0va0lf0x20zo0vn0t40xr0t80xf0v60sx0u70wv0fy0my0uq0fl1870ts0tx0uf0tl0rc0rp0qt0tl0ro12x0xl0tm0um0ku0nz0ku0y0',
   '0a9‘’‛ 0cxł 0dj¡ 0e6· 0fyı 0h0‚ 0m1• 0me“” 0mhŀ 0myš 0n0¦ 0na° 0nf„ 0np­ 0ojÿ 0p4– 0p8ß 0pkº 0qfľ 0qtŧ 0rc¬±×÷ 0sxſ 0syð 0tlµ 0tmÞ 0tsŋ 0tt¿ 0txø 0tzª 0u6ĳ 0ufþ 0uqĸ 0vcĿŁ 0vn¨´¸ 0wv«»ħ 0xy†‡ 0yačđ 0yq€ 0yt¤ 0zcŉ 0zg¢ 0zo¯‗ 104§ 106¥ 10dť 111²³¹¼½¾ 12f… 12oŦ 13h¶ 152ÐĐ 17pĦ 195£ 199©® 19cŊ 19fØ 1b6ď 1e8—―™ 1f1œ 1fvæ 1puÆ 1s3Ĳ 1vxŒ'],
  ['0oo0dj0ow1by13g1ao1180oo0ku0ku0u50yq0oo0yq0oo0t40yq0yq0yq0yq0yq0yq0yq0yq0yq0yq0oo0oo0yq0yq0yq0w71gz15m0zv0z71520zj0yj12o17p0v311u0yr0vc1e81a919f0ub1dv10f13g13l15x12e1n515610513g0lf0va0lf0yq0zo0vn0vm0xr0t80xf0vt0sx0u70wv0fy0my0uq0fl1870ts0tx0uf0tl0rc0rp0qt0tl0ro12x0xl0vg0um0ku0nz0ku0yq',
   '0cv‘’‛ 0dj¡ 0fyı 0k6ł 0nkŀ 0nz¦ 0og„ 0oo‚“” 0p4– 0q7ľ 0qtŧ 0svš 0sxſ 0syð 0tmÞ 0tsŋ 0ucø 0udß 0ufþ 0uqĸ 0vcĿ 0vn¨´¸ 0vuĳ 0w7¿ 0wvħ 0xfđ 0xy‡ 0yq¢¤¥ª¬­°±²³µ·¹º¼½¾×÷†• 0z7€ 0zo¯‗ 0zrŁ 104§ 10c«» 10dť 10gŉ 12f… 13lŦ 152ÐĐ 17a¶ 17hď 195£ 199©® 19fØ 1a9Ŋ 1dqĦ 1e8—―™ 1f1œ 1fvæ 1puÆ 1uvĲ 1vxŒ']]}
 }
 const families={arial:'Arial','arial-black':'Arial Black',impact:'Impact',tahoma:'Tahoma',verdana:'Verdana',georgia:'Georgia',times:'Times New Roman',courier:'Courier New',comic:'Comic Sans MS'}
 // These three have no Vietnamese letters on every system; such text is drawn in Arial on both sides.
 const partial=['arial-black','impact','comic'],vietnamese=/[ơƠưƯ\u1ea0-\u1ef9]/
 // Fonts installed on this computer, ids 'sys:<family>', as src/server/fonts.cjs read them from their files.
 const installed=new Map()
 let revision=0
 const systemId=v=>typeof v==='string'&&v.length<=80&&/^sys:(?![.@])[^,{}\\\p{Cc}\u2028\u2029]+$/u.test(v)
 const isFont=v=>typeof v==='string'&&Object.hasOwn(families,v)||systemId(v)
 function install(list){
  installed.clear();tables.clear();revision++
  for(const f of list)if(systemId('sys:'+f.family))installed.set('sys:'+f.family,f)
 }
 // A font of another computer: it stays chosen, and both sides draw Arial.
 const missing=v=>revision>0&&systemId(v)&&!installed.has(v)
 // Whether the chosen font lacks letters of the text, so that Arial draws it.
 const lacks=(font,text)=>installed.has(font)?!installed.get(font).vietnamese&&/[đĐăĂơƠưƯ\u1ea0-\u1ef9]/.test(text):partial.includes(font)&&vietnamese.test(text)
 const effects={'':'Không',typewriter:'Đánh máy',words:'Hiện từng chữ',karaoke:'Karaoke đổi màu',wave:'Lượn sóng',bounce:'Nảy vào'}
 const keys=['font','bold','color','stroke','box','shade','align','spacing','leading','upper','gradient','glow','wrap','effect','effectSpeed','hot']
 const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
 const num=(v,min,max,base)=>v!==null&&v!==''&&Number.isFinite(+v)?clamp(+v,min,max):base
 const hex=(v,base)=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v.toLowerCase():base
 const styled=l=>keys.some(k=>l[k]!==undefined)
 // The box subtitles had before styles existed: drawtext's black@0.72 comes out 52% opaque on a clear strip.
 const boxDefault=kind=>({color:'#000000',opacity:kind==='subtitle'?.52:0,pad:.18,radius:0})
 // A complete, safe style for a layer; project values are untrusted.
 function style(l){
  const box=boxDefault(l.kind)
  return {
   font:isFont(l.font)?l.font:'arial',bold:l.bold!==false,color:hex(l.color,'#ffffff'),
   stroke:{w:num(l.stroke?.w,0,1,0),color:hex(l.stroke?.color,'#000000')},
   box:{color:hex(l.box?.color,box.color),opacity:num(l.box?.opacity,0,1,box.opacity),pad:num(l.box?.pad,0,1,box.pad),radius:num(l.box?.radius,0,1,box.radius)},
   shade:num(l.shade,0,1,.5),align:['left','right'].includes(l.align)?l.align:'center',
   spacing:num(l.spacing,-.05,.5,0),leading:num(l.leading,.8,2,1.15),upper:l.upper===true,
   gradient:hex(l.gradient,''),glow:hex(l.glow,''),wrap:l.wrap?num(l.wrap,.2,1,0):0,
   effect:Object.hasOwn(effects,l.effect)?l.effect:'',effectSpeed:num(l.effectSpeed,.25,4,1),hot:hex(l.hot,'#ffd633')
  }
 }
 // Only the valid style fields of an untrusted object, for saved styles and for copying a look.
 function clean(source){
  const all=style({...source,kind:'text'}),result={}
  for(const k of keys)if(source?.[k]!==undefined){
   if(k==='box')result.box=style({kind:'subtitle',box:source.box}).box
   else if(k==='wrap'){if(all.wrap)result.wrap=all.wrap}
   else result[k]=all[k]
  }
  return result
 }
 // Replaces the look of `row`; words, timing, position and size are never style fields.
 function apply(row,look){
  for(const k of keys)delete row[k]
  Object.assign(row,structuredClone(look))
 }
 const tables=new Map()
 function face(font,bold){
  const m=metrics[font]||installed.get(font),index=bold&&m.faces.length>1?1:0,id=font+index
  if(!tables.has(id)){
   const [ascii,extra]=m.faces[index],widths=new Map()
   for(let i=0;i<95;i++)widths.set(String.fromCharCode(32+i),parseInt(ascii.substr(i*3,3),36))
   for(const group of extra.split(' '))for(const c of group.slice(3))widths.set(c,parseInt(group.slice(0,3),36))
   tables.set(id,{widths,asc:m.asc/2048,desc:m.desc/2048})
  }
  return tables.get(id)
 }
 function advance(f,c){
  const known=f.widths.get(c)
  if(known!==undefined)return known/2048
  const base=c.normalize('NFD').replace(/[\u0300-\u031a\u031c-\u036f]/g,'').normalize('NFC')
  const width=f.widths.get(base)??f.widths.get(base.normalize('NFD')[0])
  return width!==undefined?width/2048:c.codePointAt(0)>=0x2e80?1:.55
 }
 const measure=(f,text,spacing)=>{
  let width=0,count=0
  for(const c of text){width+=advance(f,c);count++}
  return width+Math.max(0,count-1)*spacing
 }
 const segmenter=new Intl.Segmenter('vi')
 const graphemes=text=>Array.from(segmenter.segment(text),x=>x.segment)
 // Colour emoji cannot be drawn by the renderer, so neither side shows them.
 const emoji=/\p{Extended_Pictographic}\ufe0f|\p{Emoji_Presentation}|[\u{1f1e6}-\u{1f1ff}\u{1f3fb}-\u{1f3ff}\u200d\ufe0f\u20e3\u{e0020}-\u{e007f}]/gu
 const hasEmoji=text=>new RegExp(emoji.source,'u').test(String(text??''))
 function content(l,s){
  const text=String(l.text??'').slice(0,2000).normalize('NFC').replace(emoji,'').replace(/\t/g,' ').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'')
  return (s.upper?text.toLocaleUpperCase('vi'):text).split(/\r\n|\r|\n/).map(x=>x.trim())
 }
 // The font that is really used: the chosen one unless the words need letters it lacks.
 function used(l,s=style(l)){
  return !metrics[s.font]&&!installed.has(s.font)||lacks(s.font,content(l,s).join(' '))?'arial':s.font
 }
 const size=v=>num(v,.01,.3,.07)
 // The layer with safe key values, so that the size over time can be sampled the same way everywhere.
 function safe(l){
  return {...l,scale:size(l.scale),duration:num(l.duration,.001,1e6,1),keys:(Array.isArray(l.keys)?l.keys:[]).map(k=>({...k,t:num(k?.t,0,1e6,0),scale:size(k?.scale??l.scale)}))}
 }
 const largest=l=>{const x=safe(l);return x.keys.length?Math.max(...x.keys.map(k=>k.scale)):x.scale}
 // Lines of one paragraph no wider than max. A word wider than a whole line is cut between letters.
 function wrap(f,text,spacing,max){
  if(measure(f,text,spacing)<=max)return [text]
  const lines=[]
  let line=''
  for(const [,gap,word] of text.matchAll(/( *)([^ ]+)/g)){
   if(line&&measure(f,line+gap+word,spacing)<=max){line+=gap+word;continue}
   if(line){lines.push(line);line=''}
   for(const letter of graphemes(word)){
    if(line&&measure(f,line+letter,spacing)>max){lines.push(line);line=''}
    line+=letter
   }
  }
  lines.push(line)
  return lines
 }
 const shapes=Object.values((typeof module!=='undefined'?require('./track.js'):window.Track).ratios).map(([w,h])=>w/h)
 const quoted=name=>"'"+name.replace(/'/g,"\\'")+"'"
 // All positions in units of the font size (em), from the centre of the text block. ratio is frame width / height.
 function layout(l,ratio){
  const s=style(l),font=used(l,s),own=installed.get(font),bold=s.bold&&(own||metrics[font]).faces.length>1,f=face(font,bold)
  // Every output is one of these shapes; the preview box is rounded to whole pixels, so snap it.
  ratio=shapes.reduce((a,b)=>Math.abs(b-ratio)<Math.abs(a-ratio)?b:a)
  const max=s.wrap?s.wrap*ratio/largest(l):Infinity
  const texts=content(l,s).flatMap(x=>wrap(f,x,s.spacing,max))
  const widths=texts.map(x=>measure(f,x,s.spacing)),width=Math.max(0,...widths),height=texts.length*s.leading
  const lines=texts.map((text,i)=>{
   const w=widths[i],x=s.align==='left'?-width/2:s.align==='right'?width/2-w:-w/2
   const y=(i-(texts.length-1)/2)*s.leading+(f.asc-f.desc)/2
   const words=Array.from(text.matchAll(/[^ ]+/g),m=>{
    const before=text.slice(0,m.index)
    return {text:m[0],x:x+(before?measure(f,before,s.spacing)+s.spacing:0)}
   })
   return {text,x,y,w,words}
  })
  const look={style:s,font,bold,family:families[font],asc:f.asc,desc:f.desc,width,height,lines}
  if(!own)return look
  // libass is given the name inside the chosen file, the preview the exact weight of that face.
  const name=own.names[+bold],css=[...new Set([own.family,name])].map(quoted).join()+',Arial,sans-serif'
  return Object.assign(look,{family:name,weight:own.weights[+bold],css})
 }
 function bounce(u){
  const n=7.5625
  if(u<1/2.75)return n*u*u
  if(u<2/2.75)return n*(u-=1.5/2.75)*u+.75
  if(u<2.5/2.75)return n*(u-=2.25/2.75)*u+.9375
  return n*(u-=2.625/2.75)*u+.984375
 }
 const round=x=>Math.round(x*1000)/1000
 // How many letters or words have appeared.
 const revealed=({style:s},t)=>Math.floor(t*(s.effect==='words'?3:15)*s.effectSpeed+1e-6)+1
 // Which word is being said. Longer words take longer; all of them are spread over the life of the layer.
 function spoken(look,t,duration){
  const weights=look.weights??=look.lines.flatMap(line=>line.words).map(w=>Math.sqrt(w.text.length))
  let left=clamp(t*look.style.effectSpeed/duration,0,.999999)*weights.reduce((a,b)=>a+b,0)
  return weights.findIndex(w=>(left-=w)<0)
 }
 // Changes whenever frame() does, but is quick to work out for the many frames that repeat the one before.
 function phase(look,t,duration){
  const {effect,effectSpeed:speed}=look.style,words=look.lines.reduce((n,line)=>n+line.words.length,0)
  if(effect==='typewriter')return Math.min(revealed(look,t),look.lines.reduce((n,line)=>n+line.text.length,0))
  if(effect==='words')return Math.min(revealed(look,t),words)
  if(effect==='karaoke')return spoken(look,t,duration)
  if(effect==='bounce')return Math.min(t,(words*.15+.45)/speed)
  return effect==='wave'?t:0
 }
 // The wave repeats, so only this many frames of it are drawn: whole waves in close to whole frames.
 function waveFrames(speed,fps){
  let best=[Infinity]
  for(let n=1;n/speed<=4+1e-9&&best[0]>1e-6;n++){
   const exact=n*fps/speed,off=Math.abs(exact-Math.round(exact))
   if(off<best[0])best=[off,Math.round(exact)]
  }
  return best[1]
 }
 // What is on screen t seconds after the layer starts: pieces of text with their left end and baseline.
 function frame(look,t,duration){
  const {effect,effectSpeed:speed}=look.style
  const item=(x,y,runs)=>({x,y,runs}),run=(text,hot=false,hidden=false)=>({text,hot,hidden})
  const words=look.lines.flatMap(line=>line.words)
  if(effect==='wave'||effect==='bounce'){
   let n=0
   return look.lines.flatMap(line=>line.words.map(word=>{
    const k=n++
    if(effect==='wave')return item(word.x,round(line.y-.18*Math.max(0,Math.sin(2*Math.PI*(t*speed-k*.12)))),[run(word.text)])
    const u=(t-k*.15/speed)/(.45/speed)
    return item(word.x,round(line.y-.7*(1-bounce(clamp(u,0,1)))),[run(word.text,false,u<0)])
   }))
  }
  let shown=Infinity,hot=-1
  if(effect==='typewriter'||effect==='words')shown=revealed(look,t)
  if(effect==='karaoke')hot=spoken(look,t,duration)
  let n=0
  return look.lines.map(line=>{
   const runs=[]
   if(effect==='typewriter'){
    const letters=graphemes(line.text),count=clamp(shown,0,letters.length)
    shown-=letters.length
    runs.push(run(letters.slice(0,count).join('')),run(letters.slice(count).join(''),false,true))
   }else if(effect){
    for(const [i,part] of line.text.split(/( +)/).entries()){
     if(!part)continue
     if(i%2){runs.push(run(part));continue}
     const k=n++
     runs.push(run(part,k===hot,effect==='words'&&k>=shown))
    }
   }else runs.push(run(line.text))
   return item(line.x,line.y,runs.filter(r=>r.text))
  })
 }
 // Sizes shared by both renderers, in em.
 function metricsOf(s){
  return {stroke:s.stroke.w*.15,shadow:s.shade*.07,shadowAlpha:Math.min(1,s.shade*2),glow:.1,blur:.12,padX:s.box.pad,padY:s.box.pad*.4,radius:s.box.radius}
 }
 const mix=(a,b,u)=>'#'+[1,3,5].map(i=>Math.round(parseInt(a.substr(i,2),16)*(1-u)+parseInt(b.substr(i,2),16)*u).toString(16).padStart(2,'0')).join('')
 // The gradient runs from about the top of a capital letter to just under the baseline.
 const gradientTop=.75,gradientBottom=.05,bands=14
 // ---- Export: libass ----
 const colour=c=>'&H'+c.slice(5,7)+c.slice(3,5)+c.slice(1,3)+'&'
 const alpha=opacity=>'&H'+Math.round((1-opacity)*255).toString(16).padStart(2,'0').toUpperCase()+'&'
 // A backslash is followed by an invisible joiner so that it cannot start a command.
 const escape=text=>text.replace(/\\/g,'\\\u2060').replace(/\{/g,'\\{').replace(/\}/g,'\\}')
 const fix=x=>+x.toFixed(2)
 function rounded(x0,y0,x1,y1,r){
  r=Math.min(r,(x1-x0)/2,(y1-y0)/2)
  const c=r*.45,p=(...v)=>v.map(fix).join(' ')
  return 'm '+p(x0+r,y0)+' l '+p(x1-r,y0)+' b '+p(x1-c,y0,x1,y0+c,x1,y0+r)+' l '+p(x1,y1-r)+' b '+p(x1,y1-c,x1-c,y1,x1-r,y1)+' l '+p(x0+r,y1)+' b '+p(x0+c,y1,x0,y1-c,x0,y1-r)+' l '+p(x0,y0+r)+' b '+p(x0,y0+c,x0+c,y0,x0+r,y0)
 }
 // The events of one picture: [layer, text] pairs for a W x H canvas whose centre is the centre of the block.
 // cache, an array kept between pictures of the same size, saves working out the pieces that did not move.
 function events(look,items,em,W,H,cache=[]){
  const s=look.style,m=metricsOf(s),out=[],cx=W/2,cy=H/2
  if(!look.lines.some(line=>line.text))return out
  if(s.box.opacity){
   const x=cx-(look.width/2+m.padX)*em,y=cy-(look.height/2+m.padY)*em
   cache.box??=[0,'{\\an7\\pos(0,0)\\bord0\\shad0\\1c'+colour(s.box.color)+'\\1a'+alpha(s.box.opacity)+'\\p1}'+rounded(x,y,W-x,H-y,m.radius*em)]
   out.push(cache.box)
  }
  // libass measures a font by its line box, not by its em square.
  // libass joins letters into ligatures unless they are spaced; the preview does not.
  const base='\\fs'+fix(em*(look.asc+look.desc))+'\\fsp'+(fix(s.spacing*em)||(look.css?.02:0))
  for(const [n,item] of items.entries()){
   const mark=item.x+' '+item.y+item.runs.map(r=>' '+r.hot+r.hidden+r.text).join('')
   if(cache[n]?.mark===mark){out.push(...cache[n].pieces);continue}
   const first=out.length
   const x=fix(cx+item.x*em),y=fix(cy+(item.y-(look.asc-look.desc)/2)*em)
   const head='{\\an4\\pos('+x+','+y+')'+base
   const body=paint=>item.runs.map(r=>'{\\alpha'+(r.hidden?'&HFF&':'&H00&')+(paint?paint(r):'')+'}'+escape(r.text)).join('')
   const visible=item.runs.some(r=>!r.hidden&&r.text.trim())
   if(!visible){cache[n]={mark,pieces:[]};continue}
   const solid=r=>'\\1c'+colour(r.hot?s.hot:s.color)
   if(s.glow)out.push([1,head+'\\bord'+fix(m.glow*em)+'\\blur'+fix(m.blur*em)+'\\shad0\\3c'+colour(s.glow)+'}'+body(r=>'\\1c'+colour(s.glow))])
   out.push([2,head+'\\bord'+fix(m.stroke*em)+'\\3c'+colour(s.stroke.color)+'\\xshad'+fix(m.shadow*em)+'\\yshad'+fix(m.shadow*em)+'\\4c&H000000&}'+item.runs.map(r=>'{'+(r.hidden?'\\alpha&HFF&':'\\alpha&H00&\\4a'+alpha(m.shadowAlpha))+solid(r)+'}'+escape(r.text)).join('')])
   if(s.gradient){
    const top=cy+(item.y-gradientTop)*em,step=(gradientTop+gradientBottom)*em/bands
    for(let i=0;i<bands;i++){
     const from=i?fix(top+i*step):0,to=i===bands-1?H:fix(top+(i+1)*step),tone=mix(s.color,s.gradient,(i+.5)/bands)
     out.push([3,head+'\\bord0\\shad0\\clip('+[0,Math.max(0,from),W,Math.max(0,to)].join(',')+')}'+body(r=>'\\1c'+colour(r.hot?s.hot:tone))])
    }
   }
   cache[n]={mark,pieces:out.slice(first)}
  }
  return out
 }
 const stamp=cs=>Math.floor(cs/360000)+':'+String(Math.floor(cs/6000)%60).padStart(2,'0')+':'+String(Math.floor(cs/100)%60).padStart(2,'0')+'.'+String(cs%100).padStart(2,'0')
 // The script and canvas size for one layer of a w x h video, d seconds at fps. The text is drawn at its largest
 // size; when resized is set, the renderer shrinks each frame. cycle is the number of frames before the picture
 // repeats. Both keep the script short however long the layer is.
 function ass(l,{w,h,fps,d}){
  const look=layout(l,w/h),s=look.style,m=metricsOf(s),moving=safe(l),frames=Math.max(1,Math.ceil(d*fps))
  let small=Infinity,big=0
  for(let i=0;i<frames;i++){
   const em=size(Motion.animated(moving,i/fps).scale)*h
   small=Math.min(small,em);big=Math.max(big,em)
  }
  const cycle=s.effect==='wave'?Math.min(frames,waveFrames(s.effectSpeed,fps)):frames,duration=l.duration>0?+l.duration:d
  // Room around the block for padding, outline, shadow, glow, letters taller than the line and moving words.
  const edge=Math.max(s.box.opacity?m.padX:0,m.stroke,s.glow?m.glow+m.blur*2:0)+m.shadow+.4
  const rise=s.effect==='bounce'?.7:s.effect==='wave'?.2:0
  const W=Math.min(w*4,Math.ceil((look.width+2*edge)*big/2)*2),H=Math.min(h*3,Math.ceil((look.height+2*(edge+rise))*big/2)*2)
  const lines=[],time=i=>stamp(Math.max(0,Math.round((i-.5)/fps*100)))
  const cache=[]
  let last=null,open=new Map(),changes=0
  // Pieces that did not move come from the cache as the same objects, and keep one event.
  const show=(i,pieces)=>{
   const next=new Map()
   for(const piece of pieces)next.set(piece,open.get(piece)??lines.push({layer:piece[0],body:piece[1],from:time(i)})-1)
   for(const [piece,at] of open)if(!next.has(piece))lines[at].to=time(i)
   open=next
  }
  for(let i=0;i<cycle;i++){
   const now=phase(look,i/fps,duration)
   if(now===last)continue
   if(i)changes++
   last=now
   show(i,events(look,frame(look,i/fps,duration),big,W,H,cache))
  }
  show(cycle+1,[])
  // Without the matrix FFmpeg 8.0 takes the colours for those of television: white came out grey, black as dark grey.
  const script='[Script Info]\nScriptType: v4.00+\nYCbCr Matrix: None\nPlayResX: '+W+'\nPlayResY: '+H+'\nWrapStyle: 2\nScaledBorderAndShadow: yes\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: S,'+look.family+',40,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,'+(look.bold?-1:0)+',0,0,0,100,100,0,0,1,0,0,4,0,0,0,1\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n'
  // still: every frame is the same picture, so one rendered frame is enough.
  return {script:script+lines.map(x=>'Dialogue: '+x.layer+','+x.from+','+x.to+',S,,0,0,0,,'+x.body).join('\n')+'\n',W,H,font:look.font,bold:look.bold,still:!changes,frames,cycle,big:big/h,resized:big-small>.01}
 }
 // ---- Preview: SVG ----
 const svg=(tag,attrs={},parent)=>{
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag)
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v)
  parent?.append(node)
  return node
 }
 let serial=0
 // Draws one frame into an <svg>, 100 units to the em, origin at the centre of the block.
 function picture(root,look,items){
  const s=look.style,m=metricsOf(s),U=100
  root.replaceChildren()
  if(!look.lines.some(line=>line.text))return
  if(s.box.opacity)svg('rect',{x:-(look.width/2+m.padX)*U,y:-(look.height/2+m.padY)*U,width:(look.width+2*m.padX)*U,height:(look.height+2*m.padY)*U,rx:Math.min(m.radius,look.width/2+m.padX,look.height/2+m.padY)*U,fill:s.box.color,'fill-opacity':s.box.opacity},root)
  const weight=look.weight??(look.font==='arial-black'?900:look.bold?700:400)
  const group=(extra,x=0,y=0)=>svg('g',{'font-family':look.css??"'"+look.family+"',Arial,sans-serif",'font-size':U,'font-weight':weight,'letter-spacing':s.spacing*U,'stroke-linejoin':'round','paint-order':'stroke',transform:'translate('+x*U+' '+y*U+')',...extra},root)
  const write=(parent,item,paint)=>{
   const text=svg('text',{x:item.x*U,y:item.y*U,'xml:space':'preserve',style:'white-space:pre'},parent)
   for(const r of item.runs){
    const span=svg('tspan',r.hidden?{visibility:'hidden'}:paint(r),text)
    span.textContent=r.text
   }
  }
  const glow=s.glow?group({'stroke-width':2*m.glow*U}):null
  if(glow)glow.style.filter='blur('+m.blur*.85+'em)'
  const shadow=s.shade?group({'stroke-width':2*m.stroke*U,opacity:m.shadowAlpha},m.shadow,m.shadow):null
  const main=group({'stroke-width':2*m.stroke*U,...(m.stroke?{stroke:s.stroke.color}:{})})
  let gradient
  if(s.gradient)gradient=svg('defs',{},root)
  for(const item of items){
   if(glow)write(glow,item,()=>({fill:s.glow,stroke:s.glow}))
   if(shadow)write(shadow,item,()=>({fill:'#000',stroke:m.stroke?'#000':'none'}))
   let fill=s.color
   if(gradient){
    const id='textfill'+(++serial),g=svg('linearGradient',{id,gradientUnits:'userSpaceOnUse',x1:0,x2:0,y1:(item.y-gradientTop)*U,y2:(item.y+gradientBottom)*U},gradient)
    svg('stop',{offset:0,'stop-color':s.color},g);svg('stop',{offset:1,'stop-color':s.gradient},g)
    fill='url(#'+id+')'
   }
   write(main,item,r=>({fill:r.hot?s.hot:fill}))
  }
 }
 // The <svg> of a layer at font size em pixels, t seconds after it starts.
 function show(node,l,t,em,ratio){
  const id=JSON.stringify([l.kind,l.text,keys.map(k=>l[k]),ratio.toFixed(2),largest(l),revision])
  if(node.textStyleId!==id){
   node.textStyleId=id;node.textState=null
   node.textLook=layout(l,ratio)
   node.replaceChildren(svg('svg',{overflow:'visible','aria-hidden':'true'}))
   node.setAttribute('aria-label',node.textLook.lines.map(x=>x.text).join(' '))
  }
  const look=node.textLook,root=node.firstChild
  const items=frame(look,t,l.duration||1),state=JSON.stringify(items)
  if(node.textState!==state){node.textState=state;picture(root,look,items)}
  const U=100,width=Math.max(.01,look.width),height=Math.max(.01,look.height)
  root.setAttribute('viewBox',[-width/2*U,-height/2*U,width*U,height*U].join(' '))
  root.setAttribute('width',width*em);root.setAttribute('height',height*em)
  node.style.width=width*em+'px';node.style.height=height*em+'px'
 }
 function paint(node,l,t,p,box){
  if(styled(l)){
   node.classList.add('li-styled')
   show(node,l,t,p.scale*box.height,box.width/box.height)
   return
  }
  // No style fields: the export uses the original drawtext look, which left-aligns the lines of a block.
  if(node.textStyleId){
   delete node.textStyleId;node.replaceChildren();node.classList.remove('li-styled')
   node.removeAttribute('aria-label');node.style.width=node.style.height=''
  }
  if(node.textContent!==l.text)node.textContent=l.text||''
  node.style.textAlign='left'
  node.style.fontSize=box.height*p.scale+'px'
 }
 const preset=(name,look)=>({name,look})
 const outline=(w,color='#000000')=>({w,color}),plate=(color,opacity,pad=.25,radius=.15)=>({color,opacity,pad,radius})
 const none=plate('#000000',0,.18,0)
 const presets=[
  preset('Gốc',{}),
  preset('Tiêu đề đậm',{font:'arial',upper:true,stroke:outline(.55),box:none,shade:1,leading:1.1}),
  preset('Vàng nổi',{color:'#ffe135',stroke:outline(.75),box:none,shade:.9,upper:true}),
  preset('Viền đen',{stroke:outline(.8),box:none,shade:0}),
  preset('Hộp trắng',{color:'#111111',box:plate('#ffffff',1),shade:0}),
  preset('Hộp đen',{box:plate('#000000',.65),shade:0}),
  preset('Neon',{stroke:outline(.25,'#ff2bd6'),glow:'#ff2bd6',box:none,shade:0}),
  preset('Tin nóng',{font:'tahoma',upper:true,box:plate('#d90429',1,.3,0),shade:0}),
  preset('Tối giản',{bold:false,box:none,shade:.25,spacing:.03}),
  preset('Phụ đề TikTok',{font:'tahoma',stroke:outline(.7),box:none,shade:.6,effect:'karaoke',hot:'#25f4ee'}),
  preset('Chuyển màu',{color:'#fff36b',gradient:'#ff4f7b',stroke:outline(.6,'#3b0a2a'),box:none,shade:.7}),
  preset('Đánh máy',{font:'courier',box:plate('#000000',.6,.3,.1),shade:0,effect:'typewriter'}),
  preset('Điện ảnh',{font:'georgia',bold:false,color:'#f6e7c1',upper:true,spacing:.14,box:none,shade:.7}),
  preset('Kẹo ngọt',{font:'verdana',color:'#ff4f9a',stroke:outline(.85,'#ffffff'),box:none,shade:.5,effect:'bounce'}),
  preset('Hộp vàng',{color:'#111111',upper:true,box:plate('#ffd400',1,.3,.1),shade:0}),
  preset('Viên thuốc',{color:'#ffffff',box:plate('#2563eb',1,.35,1),shade:0}),
  preset('Băng xanh',{color:'#ffffff',box:plate('#0f9d58',.9,.3,0),shade:0,align:'left'}),
  preset('Neon xanh',{color:'#eaffff',stroke:outline(.25,'#00c2ff'),glow:'#00c2ff',box:none,shade:0}),
  preset('Lửa',{color:'#ffe14d',gradient:'#ff3d00',stroke:outline(.65,'#3a0a00'),glow:'#ff6a00',box:none,shade:0,upper:true}),
  preset('Băng giá',{color:'#ffffff',gradient:'#7fd4ff',stroke:outline(.6,'#0b3a66'),box:none,shade:.5}),
  preset('Hài hước',{font:'tahoma',color:'#ffffff',stroke:outline(1,'#7c3aed'),box:none,shade:.6,effect:'wave'}),
  preset('Trích dẫn',{font:'georgia',bold:false,box:plate('#000000',.45,.5,.2),shade:0,leading:1.35}),
  preset('Hiện từng từ',{font:'tahoma',stroke:outline(.7),box:none,shade:.5,effect:'words'}),
  preset('Karaoke vàng',{stroke:outline(.75),box:none,shade:.6,effect:'karaoke',hot:'#ffd400'})
 ]
 const api={paint,show,ass,layout,frame,style,styled,clean,apply,used,hasEmoji,largest,presets,effects,families,keys,events,picture,content,partial,vietnamese,installed,install,isFont,missing,lacks}
 if(typeof module!=='undefined'){module.exports=api;return}
 // ---- Font menus of a page ----
 let fetched='',first
 // Two groups: the built-in fonts and those of this computer. A chosen font that is not among them stays listed.
 function fill(select,value){
  const group=(label,rows)=>{
   const node=document.createElement('optgroup');node.label=label
   for(const [id,name,css] of rows){const option=new Option(name,id);option.style.fontFamily=css;node.append(option)}
   return node
  }
  const builtin=Object.values(families),own=[...installed].filter(([,f])=>!builtin.includes(f.family))
  const rows=own.map(([id,f])=>[id,f.family+(f.vietnamese?'':' (thiếu dấu)'),quoted(f.family)])
  if(systemId(value)&&!own.some(([id])=>id===value))rows.unshift([value,value.slice(4)+(missing(value)?' (không có trên máy)':''),''])
  select.replaceChildren(group('LumaCut',Object.entries(families).map(([id,name])=>[id,name,quoted(name)])),group('Trên máy tính',rows))
  select.value=value
 }
 // Read again whenever a menu is opened, so that a font installed meanwhile shows up.
 async function load(){
  try{
   const text=await (await fetch('fonts')).text()
   if(text===fetched)return
   install(JSON.parse(text));fetched=text
  }catch{return}
  for(const select of document.querySelectorAll('select[data-fonts]'))fill(select,select.value)
  window.dispatchEvent(new Event('fonts'))
 }
 api.menu=(select,value)=>{
  select.dataset.fonts='';fill(select,value);select.addEventListener('focus',load)
  first??=load()
 }
 api.choose=(select,value)=>{
  select.value=value
  if(select.value!==value)fill(select,value)
 }
 window.TextStyle=api
})()

'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {translate}=require('../src/server/translate.cjs')
const samples={
 en:'Anna bought 3 books in Paris.',
 zh:'安娜在巴黎买了3本书。',
 ja:'アンナはパリで本を3冊買いました。',
 ko:'안나는 파리에서 책 3권을 샀습니다.'
}
for(const [lang,t] of Object.entries(samples)){
 test(lang+' to vi preserves person, place, number, meaning and timestamps',async()=>{
  const input={s:1.2,e:3.7,t}
  const [row]=await translate([input],lang,null,{})
  assert.deepEqual({s:row.s,e:row.e,t:row.t},input)
  assert.match(row.vi,/Anna.*mua.*3.*sách.*Paris/iu)
  assert.deepEqual(row.warnings,[])
 })
}
test('cancel before loading or translating',async()=>{
 await assert.rejects(translate([{t:'hello'}],'en',null,{cancel:true}),/Đã hủy/)
})

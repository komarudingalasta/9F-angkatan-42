const {test}=require('node:test');
const assert=require('node:assert/strict');
const {compare}=require('../academic-publishing.js');
test('same scores require no update',()=>assert.equal(compare({math:80},{math:80}).dirty,false));
test('merge preserves omitted scores and accepts zero',()=>assert.deepEqual(compare({math:80,science:90},{math:0}).scores,{math:0,science:90}));
test('replace removes omitted scores',()=>assert.deepEqual(compare({math:80,science:90},{math:85},'replace').scores,{math:85}));
test('invalid values rejected',()=>assert.throws(()=>compare({}, {math:101})));
test('new score identified',()=>assert.equal(compare({}, {math:90}).changes[0].type,'added'));

test('36 synthetic students: identical reimport is a no-op',()=>{
 const rows=Array.from({length:36},(_,i)=>({math:60+i,science:80}));
 assert.equal(rows.filter(scores=>compare(scores,{...scores}).dirty).length,0);
});
test('36 synthetic students: revision changes only selected scores',()=>{
 const rows=Array.from({length:36},(_,i)=>({math:60+i,science:80}));
 const diffs=rows.map((scores,i)=>compare(scores,{math:scores.math+(i%6===0?1:0),science:80}));
 assert.equal(diffs.filter(d=>d.dirty).length,6);
 assert.equal(diffs.flatMap(d=>d.changes).filter(c=>c.type==='changed').length,6);
});
test('replacement reports removal without changing original',()=>{
 const old={math:85,science:90};const result=compare(old,{math:85},'replace');
 assert.deepEqual(old,{math:85,science:90});
 assert.equal(result.changes.find(c=>c.key==='science').type,'removed');
});

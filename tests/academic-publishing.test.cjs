const {test}=require('node:test');
const assert=require('node:assert/strict');
const {compare}=require('../academic-publishing.js');
test('same scores require no update',()=>assert.equal(compare({math:80},{math:80}).dirty,false));
test('merge preserves omitted scores and accepts zero',()=>assert.deepEqual(compare({math:80,science:90},{math:0}).scores,{math:0,science:90}));
test('replace removes omitted scores',()=>assert.deepEqual(compare({math:80,science:90},{math:85},'replace').scores,{math:85}));
test('invalid values rejected',()=>assert.throws(()=>compare({}, {math:101})));
test('new score identified',()=>assert.equal(compare({}, {math:90}).changes[0].type,'added'));

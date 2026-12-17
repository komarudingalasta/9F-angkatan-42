const test=require('node:test'),assert=require('node:assert/strict'),s=require('node:fs').readFileSync('app.js','utf8');
const source=s.slice(s.indexOf('function buildAcademicSummaries(rows)'),s.indexOf('async function refreshAcademicHistory'));
const roster=[{nis:'1',kelas:'9F'},{nis:'2',kelas:'9F'}];
const build=new Function('activeRoster','latestRecord','rowAvg','slug',source+';return buildAcademicSummaries')(()=>roster,rs=>rs.at(-1),r=>r.scores.mtk,String);
const a={nis:'1',kelas:'9F',semester:5,scores:{mtk:80}},b={nis:'2',kelas:'9F',semester:5,scores:{mtk:90}};
test('partial publication hides rank, full publication restores rank',()=>{const partial=build([a]);assert.equal(partial.get('1_5').rank,null);assert.equal(partial.has('2_5'),false);const full=build([a,b]);assert.equal(full.get('1_5').rank,2);assert.equal(full.get('2_5').rank,1)});
test('selection and profile constrain publication scope',()=>{assert.match(s,/publishAcademicDrafts\(docs.filter\(d=>selected.has\(d.id\)\),cls,sem\)/);assert.match(s,/snap.docs.filter\(d=>String\(d.data\(\).nis\)===String\(nis\)&&String\(d.data\(\).semester\)===sem\)/);assert.match(s,/adminDraftRows=adminDraftRows.filter\(r=>!docs.some\(d=>d.id===r.id\)\)/);new Function(s)});

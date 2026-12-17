const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const s=fs.readFileSync('app.js','utf8'),a=fs.readFileSync('awards.js','utf8');
const project=new Function(s.slice(s.indexOf('function projectAcademicDrafts'),s.indexOf('let adminDraftRows'))+';return projectAcademicDrafts')();
test('draft replaces, adds, deletes and preserves official values',()=>{const official=[{id:'a',scores:{mtk:80}},{id:'b',scores:{mtk:90}}];assert.deepEqual(project(official,[{id:'a',scores:{mtk:95}},{id:'b',deleted:true},{id:'c',scores:{mtk:0}}]),[{id:'a',scores:{mtk:95}},{id:'c',scores:{mtk:0}}]);assert.equal(official[0].scores.mtk,80);assert.deepEqual(project(official,[]),official)});
test('role projection and document guards present',()=>{assert.match(s,/return isAdmin\(\)\?projectAcademicDrafts\(records,adminDraftRows\):records/);assert.match(s,/draftReport\|\|!adminDraftReady\|\|adminDraftRows.some/);assert.match(a,/academicKind&&ctx.state\(\).hasAcademicDrafts/);new Function(s);new Function(a)});

test('unknown draft status fails closed',()=>{assert.match(s,/const draftReport=!adminDraftReady/);assert.match(s,/hasAcademicDrafts:isAdmin\(\)&&\(!adminDraftReady\|\|adminDraftRows.length>0\)/);assert.match(s,/adminDraftReady=false;[\s\S]*?adminDraftReady=true;/)});

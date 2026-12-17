const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const app=fs.readFileSync('app.js','utf8'),html=fs.readFileSync('index.html','utf8'),rules=fs.readFileSync('firestore.rules','utf8'),bulk=fs.readFileSync('bulk-reports.js','utf8');
test('scripts parse and report center is wired',()=>{new Function(app);new Function(bulk);assert.match(html,/id="smartReportCenter"/);assert.match(html,/bulk-reports\.js/);assert.match(app,/srcGenerate/);assert.match(app,/generate\(\[r\]\)/);});
test('publication remains explicit and scoped',()=>{assert.match(app,/batch\.set\(db\.collection\('publishedReports'\)/);assert.match(app,/data\.nis\)\+'_sem_'/);assert.match(app,/Nilai berubah\. Generate ulang/);assert.match(rules,/resource\.data\.nis == myNis\(\) && resource\.data\.status == "published"/);assert.match(app,/fresh\.data\(\)\.status!=='published'/);});
test('bulk downloads require complete eligible roster and use PDF and ZIP engines',()=>{assert.match(app,/eligible\.every/);assert.match(bulk,/copyPages/);assert.match(bulk,/generateAsync/);assert.match(bulk,/if\(!allowed\(\)\)/);});

test('individual report has return navigation and responsive dates',()=>{assert.match(app,/id="backReport"/);assert.match(app,/id="backReportBottom"/);assert.match(app,/w\.close\(\)/);assert.match(app,/\.tools label:has\(input\[type=date\]\)/);});

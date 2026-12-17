const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const fs=require('node:fs');
const app=fs.readFileSync('app.js','utf8');
const positionHelper=app.slice(app.indexOf('function reportPositions('),app.indexOf('async function printReport('));
const handler=positionHelper+app.slice(app.indexOf("$('smartReportCenter').onclick="),app.lastIndexOf('\ninit();'));
for(const engine of [chromium,webkit])test('36 student report workflow '+engine.name(),async()=>{
 const browser=await engine.launch();
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true});
 await page.setContent('<button id="smartReportCenter">Reports</button><section id="adminReportsPage"><div id="reportCenterBody"></div></section>');
 await page.addStyleTag({content:fs.readFileSync('style.css','utf8')});
 await page.evaluate(code=>{
 let activePage="adminReports",navigationGeneration=1;const showPage=p=>{activePage=p;};const $=id=>document.getElementById(id),currentUser={uid:'admin'},isAdmin=()=>true,ensureAdminHistory=async()=>{},roster=Array.from({length:36},(_,i)=>({nis:String(100+i),name:'Student '+i,kelas:'9F'})),rows=roster.slice(0,33).flatMap(r=>[1,2,3,4,5].map(n=>({nis:r.nis,semester:'Semester '+n,scores:{Math:85}}))),activeRoster=()=>roster,adminAcademicRows=()=>rows,esc=s=>s,dialog=html=>{$('v23Detail').innerHTML=html;$('v23Dialog').showModal()},rowAvg=r=>r?Object.values(r.scores).reduce((a,b)=>a+b,0)/Object.keys(r.scores).length:null,semesterRank=s=>Number(String(s).match(/\d+/)?.[0]),today=()=> '2026-12-17',finalAttendanceRows=()=>[],attendanceForNis=()=>[],attendanceStats=()=>({hadir:0,sakit:0,izin:0,alpa:0,total:0}),dateID=s=>s,subjectLabel=s=>s,users=[],records=rows,adminDraftReady=true,adminDraftRows=[],refreshAcademicDrafts=async()=>{},PakKomIdentity={load:async()=>({}),snapshot:x=>x},PakKomPDF={report:async o=>{window.generated.push(o.nis);window.lastReport=o;if(window.fail===o.nis)throw Error('Simulated failure');return new Blob(['%PDF-test'],{type:'application/pdf'})}},printReport=()=>{},firebase={firestore:{FieldValue:{serverTimestamp:()=>0}}},db={batch:()=>({set:(ref,data)=>window.writes.push({ref,data}),commit:async()=>{}}),collection:()=>({doc:key=>key})};
 const adminAcademicRows=()=>[...records,...adminDraftRows.filter(d=>d.scores)];window.moveFifthToDraft=()=>{for(let i=records.length-1;i>=0;i--)if(records[i].semester==='Semester 5')adminDraftRows.push(records.splice(i,1)[0]);};window.addDraft=(semester,kelas,nis)=>adminDraftRows.push({semester,kelas,nis});window.clearDrafts=()=>adminDraftRows.splice(0);window.generated=[];window.writes=[];window.fail='100';window.PakKomBulkReports={build:async(kind,entries)=>{window.bulk={kind,count:entries.length};return new Blob(['test']);}};
 eval(code); window.leaveReports=()=>{navigationGeneration++;activePage='adminDashboard';$('reportCenterBody').replaceChildren();};
 },handler);
 await page.click('#smartReportCenter');
 assert.equal(await page.locator('#srcList .card').count(),36);
 assert.equal(await page.locator('#reportCenterBody').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
 await page.selectOption('#srcSemesterStart','5');await page.evaluate(()=>window.addDraft('Semester 4','9F','100'));await page.fill('#srcSearch','Student');assert.equal(await page.locator('#srcGenerate').isDisabled(),false);
 await page.evaluate(()=>window.addDraft('Semester 5','9F','100'));await page.fill('#srcSearch','');assert.equal(await page.locator('#srcGenerate').isDisabled(),false);assert.equal(await page.locator('#srcPublish').isDisabled(),true);
 await page.evaluate(()=>window.clearDrafts());await page.fill('#srcSearch','Student');assert.equal(await page.locator('#srcGenerate').isDisabled(),false);
 assert.equal(await page.locator('.src-settings').evaluate(el=>[...el.querySelectorAll('input[type=date]')].every(x=>x.getBoundingClientRect().right<=el.getBoundingClientRect().right+1)),true);
 await page.click('#srcGenerate');
 await page.waitForFunction(()=>document.querySelector('#srcProgress').textContent.includes('32 berhasil · 1 gagal'));
 assert.equal(await page.locator('#srcZip').isDisabled(),true);
 await page.evaluate(()=>window.fail=null);
 await page.locator('#srcList .card').first().getByText('Generate ulang').click();
 await page.waitForFunction(()=>!document.querySelector('#srcZip').disabled);
 assert.equal(await page.evaluate(()=>window.generated.length),34);
 assert.equal(await page.evaluate(()=>window.writes.length),0);assert.match(await page.locator('#srcBulkStatus').textContent(),/3 siswa tanpa nilai/);
 const pdf=page.waitForEvent('download');await page.click('#srcCombined');await pdf;assert.deepEqual(await page.evaluate(()=>window.bulk),{kind:'pdf',count:33});
 const download=page.waitForEvent('download');await page.click('#srcZip');await download;
 assert.deepEqual(await page.evaluate(()=>window.bulk),{kind:'zip',count:33});
 page.once('dialog',d=>d.accept());await page.click('#srcPublish');
 await page.waitForFunction(()=>window.writes.length===33);
 assert.equal(await page.evaluate(()=>window.writes.every(x=>x.ref.endsWith('_sem_5')&&x.data.status==='published')),true);
 await page.click('#srcVerifyDraft');await page.selectOption('#srcSemesterStart','1');await page.evaluate(()=>window.addDraft('Semester 2','9F','100'));await page.click('#srcGenerate');await page.waitForFunction(()=>!document.querySelector('#srcZip').disabled);assert.equal(await page.locator('#srcPublish').isDisabled(),true);await page.evaluate(()=>window.clearDrafts());await page.fill('#srcSearch','');await page.waitForFunction(()=>!document.querySelector('#srcPublish').disabled);page.once('dialog',d=>d.accept());await page.click('#srcPublish');await page.waitForFunction(()=>window.writes.length===66);assert.equal(await page.evaluate(()=>window.writes.slice(33).every(x=>x.ref.endsWith('_sem_1_5')&&x.data.rows.length===5&&x.data.positions.length===5&&x.data.positions.every(p=>p.rank===1&&p.classSize===33))),true);await page.click('#srcVerifyDraft');assert.equal(await page.locator('#srcZip').isDisabled(),true);
 await page.evaluate(()=>window.moveFifthToDraft());await page.click('#srcGenerate');await page.waitForFunction(()=>!document.querySelector('#srcZip').disabled);assert.equal(await page.evaluate(()=>window.lastReport.rows[4].scores.Math),undefined);await page.selectOption('#srcSource','preview');await page.click('#srcGenerate');await page.waitForFunction(()=>!document.querySelector('#srcZip').disabled);assert.equal(await page.evaluate(()=>window.lastReport.rows[4].scores.Math),85);assert.equal(await page.evaluate(()=>window.lastReport.academicPreview),true);assert.equal(await page.locator('#srcPublish').isDisabled(),true);assert.equal(await page.evaluate(()=>window.writes.length),66);await page.selectOption('#srcSemester','4');assert.equal(await page.locator('#srcZip').isDisabled(),true);
 await page.evaluate(()=>window.leaveReports());assert.equal(await page.locator('#srcList').count(),0);
 }finally{await browser.close();}
});

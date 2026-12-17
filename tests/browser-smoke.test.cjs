const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs');
test('academic publishing controls render at mobile and desktop widths',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
 for(const width of [390,1280]){
 const page=await browser.newPage({viewport:{width,height:844}});
 await page.setContent(fs.readFileSync('index.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''));
 await page.addStyleTag({content:fs.readFileSync('style.css','utf8')});
 for(const id of ['gradeFile','gradeImportMode','gradePreview','saveGradeImportBtn','academicDraftList','refreshAcademicDraftsBtn','academicHistoryList','refreshAcademicHistoryBtn'])assert.equal(await page.locator('#'+id).count(),1,id);
 assert.equal(await page.locator('#saveGradeImportBtn').isDisabled(),true);
 assert.deepEqual(await page.locator('#gradeImportMode option').evaluateAll(nodes=>nodes.map(n=>n.value)),['merge','replace','semester']);
 await page.locator('#academicUploadPanel').evaluate(el=>{for(let p=el;p;p=p.parentElement){p.classList.remove('hidden');p.style.display='block';}});
 assert.ok(await page.locator('#gradeFile').isVisible());
 assert.equal(await page.locator('#downloadGradeTemplateBtn').count(),1);
 assert.deepEqual(await page.locator('#gradeTemplateSemester option').evaluateAll(nodes=>nodes.map(n=>n.value)),['1','2','3','4','5','6']);
 await page.evaluate(()=>{const el=document.createElement('div');el.className='aw-card-head';el.innerHTML='<div><label>Tanggal dokumen <input type="date" data-aw-date="0"></label></div><input type="checkbox">';document.body.append(el);});
 const date=await page.locator('[data-aw-date]').boundingBox(),check=await page.locator('.aw-card-head input[type=checkbox]').boundingBox();
 assert.ok(date.width>=150&&date.height>=44);
 assert.ok(check.width<=26&&check.height<=26);
 await page.close();
 }
 }finally{await browser.close()}
});

test('five admin navigation items fit mobile and desktop',async()=>{
 const browser=await chromium.launch();
 try{
 const app=fs.readFileSync('app.js','utf8');
 const nav=app.match(/const NAV_ADMIN=(\[[^\n]+\]);/)[1];
 const build=app.slice(app.indexOf('function buildNavigation()'),app.indexOf('function setActiveNav('));
 for(const width of [320,390,430,1280]){
 const page=await browser.newPage({viewport:{width,height:844}});
 await page.setContent(fs.readFileSync('index.html','utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''));
 await page.addStyleTag({content:fs.readFileSync('style.css','utf8')});
 await page.evaluate(({nav,build})=>{const $=id=>document.getElementById(id),isAdmin=()=>true,icon=()=>'<svg width="20" height="20"></svg>';eval('const NAV_ADMIN='+nav+';'+build+';buildNavigation();');}, {nav,build});
 assert.deepEqual(await page.locator('#mobileNav button').evaluateAll(n=>n.map(b=>b.textContent)),['Beranda','Siswa','Kehadiran','Laporan','Lainnya']);
 assert.equal(await page.locator('#adminReportsPage #reportCenterBody').count(),1);
 await page.locator('#mobileNav').evaluate(el=>{for(let p=el;p;p=p.parentElement)p.classList.remove('hidden');el.style.display='grid';});
 assert.equal(await page.locator('#mobileNav').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
 await page.close();
 }
 }finally{await browser.close();}
});

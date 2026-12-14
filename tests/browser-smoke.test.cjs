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
 await page.close();
 }
 }finally{await browser.close()}
});

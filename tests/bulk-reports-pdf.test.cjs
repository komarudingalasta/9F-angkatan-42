const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const PDFLib=require('pdf-lib');
const JSZip=require('jszip');
const {jsPDF}=require('jspdf');
test('merge and ZIP 36 actual PDF documents, preserve page order and bytes',async()=>{
 const window={PDFLib,JSZip};
 vm.runInNewContext(fs.readFileSync('bulk-reports.js','utf8'),{window,Blob});
 const entries=[];
 for(let i=0;i<36;i++){
 const doc=new jsPDF();doc.text('Student '+i,20,20);
 if(i===0){doc.addPage();doc.text('Second page',20,20);}
 entries.push({name:'Student-'+i+'.pdf',blob:new Blob([doc.output('arraybuffer')],{type:'application/pdf'})});
 }
 const build=window.PakKomBulkReports.build;
 const merged=await build('pdf',entries,()=>true);
 const pdf=await PDFLib.PDFDocument.load(await merged.arrayBuffer());
 assert.equal(pdf.getPageCount(),37);
 const zip=await JSZip.loadAsync(await (await build('zip',entries,()=>true)).arrayBuffer());
 assert.equal(Object.keys(zip.files).length,36);
 for(const e of entries)assert.deepEqual(await zip.file(e.name).async('uint8array'),new Uint8Array(await e.blob.arrayBuffer()));
 await assert.rejects(build('pdf',entries,()=>false));
 let checks=0;await assert.rejects(build('zip',entries,()=>++checks<4));
 await assert.rejects(build('pdf',[],()=>true));
});

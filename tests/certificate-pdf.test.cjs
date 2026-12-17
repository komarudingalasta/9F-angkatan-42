const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {jsPDF}=require('jspdf');
const window={jspdf:{jsPDF}};
vm.runInNewContext(fs.readFileSync('pdf-engine.js','utf8'),{window,console});
const photo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
for(const position of [1,2,3,4,10])for(const withPhoto of [false,true])test('PDF rank '+position+' photo '+withPhoto,async()=>{
 const blob=await window.PakKomPDF.certificate({kind:position<=3?'top3':'top10',position,nis:'synthetic',name:'Nama Peserta Didik Pengujian',kelas:'9F',semester:6,period:'Semester 6',value:95.8,documentDate:'2026-12-14',status:'published',identity:{school:'SMP Pengujian Tangerang',teacher:'Wali Kelas',year:'2026/2027'},photo:withPhoto?photo:null,preview:true});
 const pdf=Buffer.from(await blob.arrayBuffer());assert.equal(pdf.subarray(0,5).toString(),'%PDF-');assert.ok(pdf.length>5000);assert.ok(pdf.toString().includes('POSISI AKADEMIK'));if(withPhoto)assert.ok(pdf.toString().includes('/Subtype /Image'));
});

for(const kind of ['top3','top10','academic','subject','perfect','improvement','subjectImprovement','attendanceImprovement','consistency','manual'])test('No draft label on '+kind,async()=>{const blob=await window.PakKomPDF.certificate({kind,position:kind==='top10'?8:1,nis:'synthetic',name:'Nama Pengujian',kelas:'9F',semester:5,period:'Semester 5',value:90,status:'draft',draft:true,identity:{teacher:'Wali Kelas'},preview:true});const pdf=Buffer.from(await blob.arrayBuffer()).toString();assert.doesNotMatch(pdf,/DRAF|DRAFT|BELUM TERBIT|BELUM DIPUBLIKASIKAN/i);});
(function(g){
'use strict';
const pending=new Map();
function load(key,url){
 if(g[key])return Promise.resolve(g[key]);
 if(pending.has(key))return pending.get(key);
 const promise=new Promise((resolve,reject)=>{
 const script=document.createElement('script');script.src=url;script.async=true;
 script.onload=()=>g[key]?resolve(g[key]):reject(Error('Pustaka tidak tersedia'));
 script.onerror=()=>{script.remove();reject(Error('Gagal memuat pustaka. Periksa koneksi.'));};
 document.head.append(script);
 }).catch(e=>{pending.delete(key);throw e;});
 pending.set(key,promise);return promise;
}
async function build(kind,entries,allowed){
 if(!entries.length||!allowed())throw Error('Tidak ada laporan atau akses berakhir.');
 if(kind==='zip'){
 const JSZip=await load('JSZip','https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js');
 const zip=new JSZip();
 for(const entry of entries){if(!allowed())throw Error('Akses berakhir');zip.file(entry.name,await entry.blob.arrayBuffer());}
 return zip.generateAsync({type:'blob',compression:'STORE'});
 }
 if(kind!=='pdf')throw Error('Format tidak valid');
 const lib=await load('PDFLib','https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js');
 const out=await lib.PDFDocument.create();
 for(const entry of entries){
 if(!allowed())throw Error('Akses berakhir');
 const source=await lib.PDFDocument.load(await entry.blob.arrayBuffer());
 const pages=await out.copyPages(source,source.getPageIndices());for(const page of pages)out.addPage(page);
 }
 return new Blob([await out.save()],{type:'application/pdf'});
}
g.PakKomBulkReports={build};
})(window);

/* Direct vector PDF, lazy dependency; no browser print. */
(function(g){let pending;function lib(){if(g.jspdf)return Promise.resolve(g.jspdf.jsPDF);if(!pending)pending=new Promise((ok,no)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js';s.onload=()=>g.jspdf?ok(g.jspdf.jsPDF):no(Error('PDF library unavailable'));s.onerror=()=>{pending=null;no(Error('Gagal memuat generator PDF. Periksa internet.'))};document.head.append(s)});return pending;}
const fmt=v=>v==null?'—':Number(v).toFixed(1).replace('.',',');const clean=v=>String(v??'').replace(/[–—]/g,'-');function text(d,v,x,y,w,size=10,max=2){d.setFontSize(size);const a=d.splitTextToSize(clean(v),w);if(a.length>max){a.length=max;a[max-1]=a[max-1].slice(0,-3)+'...'}d.text(a,x,y);}
function frame(d,W,H,c){d.setFillColor('#F8FAFC');d.rect(0,0,W,H,'F');d.setDrawColor('#EEF3F7');d.setLineWidth(.12);for(let x=8;x<W-7;x+=10)d.line(x,8,x,H-8);for(let y=8;y<H-7;y+=10)d.line(8,y,W-8,y);d.setDrawColor(c);d.setLineWidth(.4);d.rect(7,7,W-14,H-14);d.setTextColor(c);}
function image(d,data,x,y,w,h){if(!data)return;try{const p=d.getImageProperties(data),r=Math.min(w/p.width,h/p.height);d.addImage(data,p.fileType,x+(w-p.width*r)/2,y+(h-p.height*r)/2,p.width*r,p.height*r)}catch(e){console.warn('Gambar dokumen',e)}}
function line(d,v,x,y,w,size=9){text(d,v,x,y,w,size,1)}
function evalAtt(a,m){if(!m.total)return 'Belum ada rekap kehadiran.';const p=m.pct;return (p===100?'Sempurna':p>=95?'Sangat baik':p>=90?'Baik':p>=85?'Perlu perhatian':'Perlu pembinaan')+'. '+(a.alpa?`${a.alpa} hari alpa perlu ditinjau.`:'Tidak ada alpa tercatat.')+(a.expected>m.total?' Data belum lengkap.':'');}
const docDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')?new Date(v+'T12:00:00').toLocaleDateString('id-ID',{day:'numeric',month:'long',year:'numeric'}):'';
const navy='#234E70',green='#24634E',red='#B44C4C',muted='#52728D';
function bold(d,v,x,y,w,z=10){d.setFont('helvetica','bold');line(d,v,x,y,w,z);d.setFont('helvetica','normal');}
function section(d,v,y){d.setTextColor(navy);bold(d,v,12,y,186,10);d.setDrawColor('#B9CBD9');d.setLineWidth(.2);d.line(12,y+2,198,y+2);}
async function report(o){o={...o,rows:[...o.rows].sort((a,b)=>Number(String(a.semester).match(/\d+/)?.[0]||0)-Number(String(b.semester).match(/\d+/)?.[0]||0))};const first=o.semesterStart||Number(String(o.rows[0]?.semester||'').match(/\d+/)?.[0]),last=o.semesterEnd||Number(String(o.rows.at(-1)?.semester||'').match(/\d+/)?.[0]);const range=first&&last?'Semester '+first+(first===last?'':'–'+last):'-';const PDF=await lib(),d=new PDF({unit:'mm',format:'a4'}),m=g.PakKomProgress.model(o.rows,o.att,o.label),a=o.att,id=o.identity||{},c=navy; if(m.subjects.length>20||o.rows.length>6)throw Error('Maksimal 20 mapel dan 6 semester.');frame(d,210,297,c);d.setFillColor(c);d.rect(7,7,196,23,'F');d.setTextColor('#FFFFFF');image(d,id.logo,11,9,15,18);const hx=id.logo?30:12;bold(d,id.school||o.school||'PAKKOM STUDENT ANALYTICS',hx,14,198-hx,11);line(d,[id.address,id.npsn?'NPSN '+id.npsn:''].filter(Boolean).join(' | '),hx,19,198-hx,8);bold(d,'LAPORAN PERKEMBANGAN SISWA',hx,26,198-hx,15);d.setTextColor(c);bold(d,o.person?.name||o.nis,12,38,160,16);line(d,`NIS ${o.nis} | Kelas ${o.person?.kelas||'-'} | ${range}`,12,44,160,9);line(d,[o.period,id.year,o.academicPreview?'PREVIEW NILAI DRAFT - KHUSUS ADMIN':''].filter(Boolean).join(' | '),12,50,160,8);image(d,o.photo,178,32,18,22);
const delta=m.trend.length>1&&m.trend.at(-1)!=null&&m.trend.at(-2)!=null?m.trend.at(-1)-m.trend.at(-2):null;const expected=Math.max(m.total,Number(a.expected)||0);[['RATA-RATA',fmt(m.trend.at(-1)),delta==null?'Belum ada pembanding':(delta>0?'+':'')+fmt(delta)+' poin'],['KEHADIRAN',m.pct==null?'-':fmt(m.pct)+'%',a.hadir+' hari hadir'],['KELENGKAPAN',expected?fmt(100*m.total/expected)+'%':'-',m.total+'/'+expected+' hari rekap']].forEach(([l,v,t],i)=>{let x=12+i*63;d.setFillColor('#E5EDF4');d.rect(x,55,60,17,'F');line(d,l,x+3,59,55,7);bold(d,v,x+3,65,55,15);line(d,t,x+3,70,55,7)});
section(d,'01 / TREN AKADEMIK',79);const vals=m.trend.filter(v=>v!=null),lo=Math.max(0,Math.min(80,Math.floor(Math.min(...vals)/10)*10)),hi=100;for(let i=0;i<=2;i++){const y=86+i*8;d.setDrawColor('#D5E1EB');d.line(25,y,195,y);line(d,fmt(hi-(hi-lo)*i/2),12,y+1,12,7)}let prev=null;m.trend.forEach((v,i)=>{const x=34+i*151/Math.max(1,m.trend.length-1);line(d,String(o.rows[i].semester),x-8,108,27,7);if(v==null){prev=null;return}const y=102-(v-lo)/(hi-lo)*16;d.setDrawColor(c);d.setFillColor(c);if(prev){const color=v>prev[2]?'#23966F':v<prev[2]?'#DC4545':'#B78119';d.setDrawColor(color);d.setFillColor(color);d.line(prev[0],prev[1],x,y)}d.circle(x,y,.8,'F');line(d,fmt(v),x-4,y-2,15,8);prev=[x,y,v]});
if(Array.isArray(o.positions)&&o.positions.length){const pos=o.positions.slice().sort((a,b)=>a.semester-b.semester).map(p=>'S'+p.semester+': '+(p.rank==null?'-':p.rank+'/'+p.classSize)).join(' | ');line(d,'Posisi akademik: '+pos,12,112,186,7);}
section(d,'02 / PERKEMBANGAN PER MATA PELAJARAN',115);d.setFillColor(c);d.rect(12,119,186,6,'F');d.setTextColor('#FFFFFF');line(d,'Mata pelajaran',14,123,61,8);o.rows.forEach((r,i)=>line(d,'S'+(String(r.semester).match(/\d+/)?.[0]||i+1),75+i*13,123,12,8));line(d,'Selisih',155,123,20,8);line(d,'Tren',180,123,17,8);let y=125,step=Math.min(6.2,66/Math.max(1,m.subjects.length));for(const [i,t] of m.subjects.entries()){d.setFillColor(i%2?'#F8FAFC':'#EAF1F7');d.rect(12,y,186,step,'F');d.setTextColor(c);line(d,t.name,14,y+step*.72,60,Math.min(8,step*1.9));t.a.forEach((v,j)=>line(d,fmt(v),75+j*13,y+step*.72,12,Math.min(8,step*1.9)));const color=t.delta>0?green:t.delta<0?red:c;d.setTextColor(color);line(d,(t.delta>0?'+':'')+fmt(t.delta),155,y+step*.72,20,8);d.setDrawColor(color);d.setFillColor(color);let last=null;t.a.forEach((v,j)=>{if(v==null){last=null;return}const x=178+j*18/Math.max(1,t.a.length-1),z=y+step*.85-v/100*step*.7;if(last)d.line(...last,x,z);d.circle(x,z,.35,'F');last=[x,z]});y+=step;}d.setTextColor(c);line(d,'Selisih dua semester terakhir: hijau naik, merah turun, biru stabil; - data kosong.',12,y+4,186,7);y+=10;
section(d,'03 / EVALUASI KEHADIRAN',y);y+=6;const counts=[['Hadir',a.hadir,green],['Sakit',a.sakit,'#B18A45'],['Izin',a.izin,'#41789B'],['Alpa',a.alpa,red],['Belum tercatat',expected-m.total,'#94A3B8']];let bx=12;counts.forEach(([l,v,col],i)=>{d.setTextColor(col);bold(d,String(v),12+i*37,y+5,36,13);line(d,l,12+i*37,y+9,36,7);if(expected&&v){d.setFillColor(col);d.rect(bx,y+12,186*v/expected,3,'F');bx+=186*v/expected}});d.setTextColor(c);text(d,evalAtt(a,m)+(expected>m.total?' Evaluasi sementara.':''),12,y+20,186,8,2);const months=Object.entries(a.months||{}).sort().filter(([k,v])=>v.total>0);if(months.length){const bw=180/months.length;months.forEach(([k,v],i)=>{const pct=100*v.hadir/v.total,x=15+i*bw;d.setFillColor('#41789B');d.rect(x,y+39-pct*.12,Math.min(12,bw*.6),pct*.12,'F');line(d,fmt(pct)+'%',x,y+25,Math.max(12,bw),7);line(d,k.slice(5)+'/'+k.slice(2,4),x,y+43,bw,7)})}y+=48;
section(d,'04 / CATATAN PERKEMBANGAN',y);const top=(arr,sign)=>arr.slice().sort((a,b)=>sign*(b.delta-a.delta)).slice(0,2).map(t=>t.name+' ('+(t.delta>0?'+':'')+fmt(t.delta)+')').join(', ');text(d,`Naik ${m.up.length}, stabil ${m.subjects.filter(t=>t.delta===0).length}, turun ${m.down.length} mapel. `+(m.up.length?'Peningkatan: '+top(m.up,1)+'. ':'')+(m.down.length?'Perhatian: '+top(m.down,-1)+'.':''),12,y+6,186,8,3);if(o.recommendation)text(d,o.recommendation,12,y+16,186,8,2);d.setTextColor(c);d.setDrawColor(c);line(d,'Orang tua / wali',90,272,50,8);line(d,[id.city,docDate(o.documentDate)].filter(Boolean).join(', '),145,267,53,8);line(d,id.job||'Wali kelas',150,272,50,8);image(d,id.signature,145,273,48,9);d.line(85,283,135,283);d.line(145,283,198,283);line(d,id.teacher||o.teacher||'',145,287,53,8);line(d,id.nip?'NIP '+id.nip:'',145,291,53,7);line(d,'PakKom | Berdasarkan data tercatat',12,287,70,7);if(o.draft){d.setTextColor('#A33B32');bold(d,'DRAFT - BELUM DIPUBLIKASIKAN',12,295,186,8);}if(o.preview)return d.output('blob');d.save((o.draft?'DRAFT-':'')+'Laporan-'+o.nis+'.pdf');}
async function certificate(o){const PDF=await lib(),d=new PDF({orientation:'landscape',unit:'mm',format:'a4'}),id=o.identity||{},ink='#192D48';
const themes={
academic:['KEEP SHINING!','#ADC8F5','#D8E99D','#DCD3FC','Kerja kerasmu membuahkan hasil yang luar biasa.'],
subject:['OWN YOUR TALENT!','#A9D9D0','#F8CD76','#ADC8F5','Terus kembangkan bakat dan semangat belajarmu.'],
perfect:['SHOW UP.\nSTAND OUT.','#D8E99D','#ADC8F5','#F8CD76','Konsistensi kecil, pencapaian besar.'],
improvement:['BETTER EVERY DAY.','#DCD3FC','#F8CD76','#F6B9CF','Setiap perkembangan adalah sebuah kemenangan.'],
subjectImprovement:['LEVEL UP!','#F6B9CF','#DCD3FC','#A9D9D0','Terus bertumbuh dan percaya pada kemampuanmu.'],
attendanceImprovement:['KEEP SHOWING UP!','#A9D9D0','#D8E99D','#F6B9CF','Setiap langkah kecil berarti.'],
consistency:['STAY ON TRACK.','#FFD28B','#A9D9D0','#DCD3FC','Pertahankan konsistensi dan semangatmu.'],
manual:['YOU DID IT!','#F8CD76','#F6B9CF','#ADC8F5','Teruslah menjadi versi terbaik dirimu.']};
const [headline,main,metric,accent,motivation]=themes[o.kind]||themes.manual;
function block(x,y,w,h,c){d.setFillColor(c);d.roundedRect(x,y,w,h,4,4,'F')}
function fit(v,x,y,w,h,z,min,max=1,b=false,c=ink,center=false){d.setTextColor(c);d.setFont('helvetica',b?'bold':'normal');let lines,step;for(;z>=min;z--){d.setFontSize(z);lines=d.splitTextToSize(clean(v),w);step=z*25.4/72*1.12;if(lines.length<=max&&lines.length*step<=h)break}if(z<min){z=min;d.setFontSize(z);step=z*25.4/72*1.12;lines=d.splitTextToSize(clean(v),w);if(lines.length>max||lines.length*step>h)throw Error('Teks sertifikat terlalu panjang: '+String(v).slice(0,40));}d.text(lines,x,y+z*25.4/72*.82,{align:center?'center':'left',lineHeightFactor:1.12});}
const date=v=>String(v||'').replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g,(_,y,m,day)=>Number(day)+' '+['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'][Number(m)-1]+' '+y);
const period=date(o.period),semester=o.semester?'Semester '+o.semester:'';const subject=String(o.title||'').split(/\s+[—–-]\s+/).slice(1).join(' - ');
const rankAward=['top3','top10'].includes(o.kind),position=Number(o.position||String(o.description||'').match(/posisi akademik (\d+)/i)?.[1]);
if(rankAward&&Number.isInteger(position)&&position>=1&&position<=10){
 const [dark,metal,paper,edition]=position===1?['#541B36','#D9B66B','#FFFAF2','CHAMPION']:position<=3?['#183657','#B8C9DD','#F4F7FC','EXCELLENCE']:['#14554B','#B9D9C4','#F4FAF7','ACHIEVEMENT'];
 d.setFillColor(paper);d.rect(0,0,297,210,'F');
 d.setFillColor(dark);d.rect(205,0,92,210,'F');d.setFillColor(metal);d.rect(0,0,205,3,'F');d.rect(205,0,4,210,'F');
 // Original Tangerang-inspired ornament: Cisadane waves, dragon boat and ten gates.
 function heritage(x,y,w,h,c){d.setDrawColor(c);d.setFillColor(c);d.setLineWidth(.32);const X=t=>x+t*w,Y=t=>y+t*h;
 for(let j=0;j<3;j++)for(let i=0;i<12;i++){const u=i/12,v=(i+1)/12,base=.76+j*.09;d.line(X(u),Y(base),X((u+v)/2),Y(base-.045));d.line(X((u+v)/2),Y(base-.045),X(v),Y(base));}
 d.line(X(.05),Y(.48),X(.18),Y(.64));d.line(X(.18),Y(.64),X(.82),Y(.64));d.line(X(.82),Y(.64),X(.96),Y(.42));d.line(X(.05),Y(.48),X(.86),Y(.48));d.line(X(.86),Y(.48),X(.96),Y(.42));
 d.circle(X(.94),Y(.34),h*.075,'S');d.line(X(.94),Y(.27),X(.99),Y(.16));
 for(let i=0;i<7;i++){const u=.2+i*.09;d.circle(X(u),Y(.35),h*.045,'F');d.line(X(u),Y(.4),X(u+.045),Y(.57));}
 }
 function gates(x,y,w,h,c){d.setDrawColor(c);d.setLineWidth(.32);d.line(x,y,x+w,y);d.line(x,y+h*.8,x+w,y+h*.8);for(let i=0;i<=10;i++){const u=x+i*w/10;d.line(u,y,u,y+h*.8);if(i<10)d.line(u,y+h*.4,u+w/10,y+h*.4);}}
 heritage(153,8,43,21,metal);
 gates(15,84,177,3,metal);
 for(let i=0;i<3;i++)heritage(211+i*27,201,25,8,metal);
 d.setDrawColor(dark);d.setLineWidth(.25);
 for(let y=3;y<207;y+=5){d.line(205,y,209,y+2.5);d.line(209,y+2.5,205,y+5);}
 image(d,id.logo,14,13,16,16);const hx=id.logo?34:15;
 fit(id.school||o.school||'PAKKOM STUDENT ANALYTICS',hx,13,190-hx,14,15,10,2,true,dark);
 fit('STUDENT ACHIEVEMENT AWARDS',15,35,177,8,11,9,1,true,dark);
 fit('Sertifikat',15,48,177,18,39,28,1,true,dark);
 fit('Penghargaan',15,65,177,18,39,28,1,true,dark);
 d.setFillColor(metal);d.rect(15,88,32,2,'F');
 fit('Diberikan kepada',15,95,177,8,13,10);
 fit(o.name||o.nis,15,106,177,28,32,15,2,true,dark);
 fit('Posisi Akademik ke-'+position,15,137,177,12,23,15,1,true,dark);
 fit(['Kelas '+(o.kelas||'-'),period||semester,id.year||o.schoolYear].filter(Boolean).join(' | '),15,152,177,13,13,9,2);
 fit([id.city,docDate(o.documentDate||o.publishedDate)].filter(Boolean).join(', '),15,163,177,6,10,8);
 fit(id.job||'Wali Kelas',15,170,177,6,10,8);
 if(id.mode==='draw')image(d,id.signature,15,179,43,17);
 fit(id.teacher||o.teacher||'',15,195,177,6,13,9,1,true,dark);
 fit(id.nip?'NIP '+id.nip:'',15,202,177,5,9,8);
 fit(edition+' EDITION',251,12,76,10,14,9,1,true,metal,true);
 const portrait=position===1?58:position<=3?52:46;
 if(o.photo){const x=251-portrait/2,y=29;d.setFillColor(metal);d.roundedRect(x-1,y-1,portrait+2,portrait+2,4,4,'F');d.setFillColor('#FFFFFF');d.roundedRect(x,y,portrait,portrait,3,3,'F');image(d,o.photo,x+2,y+2,portrait-4,portrait-4);}
 else{d.setDrawColor(metal);d.setLineWidth(.6);d.circle(251,57,24,'S');fit('ACADEMIC',251,47,44,8,13,9,1,true,metal,true);fit('AWARD',251,57,44,8,13,9,1,true,metal,true);}
 fit('POSISI AKADEMIK',251,96,76,9,13,9,1,true,metal,true);
 fit(String(position).padStart(2,'0'),251,108,76,43,92,45,1,true,'#FFFFFF',true);
 d.setDrawColor(metal);d.setLineWidth(.5);d.line(222,157,280,157);
 fit('RATA-RATA NILAI',251,164,76,8,12,9,1,true,metal,true);
 fit(fmt(o.value),251,176,76,21,36,20,1,true,'#FFFFFF',true);
 if(o.preview)return d.output('blob');d.save('Sertifikat-'+o.nis+'.pdf');return;
}
d.setFillColor('#F4F2ED');d.rect(0,0,297,210,'F');block(7,7,283,29,ink);image(d,id.logo,12,11,20,20);const hx=id.logo?37:14;
fit(id.school||o.school||'PAKKOM STUDENT ANALYTICS',hx,10,283-hx,9,17,10,1,true,'#ADC8F5');fit('STUDENT ACHIEVEMENT AWARDS',hx,21,283-hx,12,22,14,1,true,'#FFFFFF');
block(7,40,181,115,main);block(192,40,98,66,metric);block(192,110,98,45,accent);block(7,159,166,44,'#FFFFFF');block(177,159,113,44,'#FFFFFF');
fit('SERTIFIKAT PENGHARGAAN',15,47,165,8,13,10,1,true);fit(headline,15,58,165,39,48,25,2,true);d.setDrawColor(ink);d.setLineWidth(.15);d.line(15,99,180,99);
fit('Apresiasi istimewa untuk',15,103,165,8,15,11);fit(o.name||o.nis,15,113,165,29,36,15,3,true);fit('Kelas '+(o.kelas||'-'),15,144,165,8,14,10,1,true);
fit('YOUR ACHIEVEMENT',241,46,84,8,12,9,1,true,ink,true);const value=o.kind==='manual'?'HEBAT!':o.value==null?'-':o.kind==='perfect'?fmt(o.value).replace(/,0$/,'')+'%':(String(o.kind).toLowerCase().includes('improvement')&&Number(o.value)>0?'+':'')+fmt(o.value);
fit(value,241,57,84,31,76,25,1,true,ink,true);fit(subject||({perfect:'Kehadiran',academic:'Rata-rata nilai',subject:'Nilai mapel',improvement:'Poin peningkatan',subjectImprovement:'Poin peningkatan',attendanceImprovement:'Poin persentase',consistency:'Nilai konsisten'})[o.kind]||'Apresiasi',241,89,84,15,16,10,2,true,ink,true);
fit('AWARD CATEGORY',199,116,84,7,11,9,1,true);fit(o.title||'Penghargaan',199,125,84,27,21,12,4,true);
fit(motivation,14,165,152,15,16,11,2,true);const details=[period||semester];if(semester&&!/^semester\s/i.test(period)&&period)details.push(semester);if(o.schoolYear||id.year)details.push(o.schoolYear||id.year);fit(details.filter(Boolean).join(' | '),14,183,152,17,13,9,3);
fit([id.city,docDate(o.documentDate||o.publishedDate)].filter(Boolean).join(', '),233.5,161,99,6,10,8,1,false,ink,true);fit(id.job||'Wali Kelas',233.5,167,99,6,11,9,1,false,ink,true);if(id.mode==='draw')image(d,id.signature,184,170,99,13);d.setDrawColor(ink);d.line(184,184,283,184);fit(id.teacher||o.teacher||'',233.5,186,99,9,14,9,2,true,ink,true);fit(id.nip?'NIP '+id.nip:'',233.5,196,99,6,10,8,1,true,ink,true);
if(o.preview)return d.output('blob');d.save('Sertifikat-'+o.nis+'.pdf');}g.PakKomPDF={report,certificate};})(window);

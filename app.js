(function(){
"use strict";
const $=id=>document.getElementById(id);
const APPS_SCRIPT_URL="https://script.google.com/macros/s/AKfycbxQWu2CkXHqdSilxwkxLTDN90o0gsFrR_jWE3NbXLHCZAe2Q4INlpO7oW8d1uB0-HyA/exec";
const STUDENT_DOMAIN="siswa.pakkom.local";

let app=null,auth=null,db=null,currentUser=null,profile=null;
let records=[],summaries=[],users=[],subjects=[],attendance=[],leaveRequests=[],classRoster=[];
let gradeImportRows=[],attendanceImportRows=[],preparedPhoto=null;
let charts={};
const pageCache=new Map(), chartKeys=new Map();
let activePage='', attendanceIndex=new WeakMap(), liveFrame=0;
function pageKey(page){page=page.split(':')[0];const d=today();return page==='adminDashboard'?[records,adminDraftRows,users,classRoster,attendance,leaveRequests,d,calendarReady,schoolDays.get(d)]:page==='adminAcademic'?[records,adminDraftRows,subjects,classRoster,users]:page==='adminAttendance'?[attendance,leaveRequests,classRoster,users,d]:page==='adminSettings'?[users,classRoster]:page==='studentAcademic'?[records,summaries,attendance,leaveRequests,helperRows,d,calendarReady,schoolDays.get(d)]:[attendance,leaveRequests,d,calendarReady,schoolDays.get(d)];}
function cachedRender(page,fn){const key=pageKey(page),old=pageCache.get(page);if(old&&key.every((v,i)=>v===old[i]))return;fn();pageCache.set(page,key);}
function activeTab(id){return $(id).querySelector('button.active')?.dataset.tab;}
function renderAttendanceTab(){const tab=activeTab('attendanceTabs');if(tab==='attendanceTodayPanel')renderAttendanceToday();if(tab==='attendanceRequestsPanel')renderLeaveRequestsAdmin();if(tab==='attendanceRecapPanel')renderRecap();const n=leaveRequests.filter(x=>x.status==='Menunggu').length;$('requestBadge').textContent=n;$('requestBadge').classList.toggle('hidden',!n);}
function scheduleLiveRender(){if(liveFrame)return;liveFrame=requestAnimationFrame(()=>{liveFrame=0;if(!profile||!currentUser)return;if(activePage==='adminDashboard')cachedRender(activePage,renderAdminDashboard);if(activePage==='adminAttendance'&&subPage){if(subPage==='holiday')renderHolidays();pageCache.delete(activePage);const tab=activeTab('attendanceTabs');if(tab!=='attendanceTodayPanel')renderAttendanceTab();else{const n=leaveRequests.filter(x=>x.status==='Menunggu').length;$('requestBadge').textContent=n;$('requestBadge').classList.toggle('hidden',!n);}}if(activePage==='studentHome')renderStudentHome();if(activePage==='studentAcademic')cachedRender(activePage,renderStudentAcademic);if(activePage==='studentAttendance')cachedRender(activePage,renderStudentAttendance);});}


function msg(id,text,type=""){const el=$(id);if(!el)return;el.textContent=text||"";el.className="message"+(type?" "+type:"")}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]))}
function slug(v){return String(v??"").toLowerCase().trim().replace(/[^a-z0-9]+/g,"_").replace(/^_+|_+$/g,"")}
function fmt(v){return Number.isFinite(Number(v))?Number(v).toFixed(1):"—"}
function today(){return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Jakarta",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).filter(x=>x.type!=="literal").map(x=>x.value).join("-")}
function studentEmail(nis){return `${String(nis).trim()}@${STUDENT_DOMAIN}`}
function isAdmin(){return profile?.role==="admin"}
function isStudent(){return profile?.role==="student"}
function validScore(v){return (typeof v==='number'||(typeof v==='string'&&v.trim()!==''))&&Number.isFinite(Number(v))}
function rowAvg(r){const vals=Object.values(r?.scores||{}).filter(validScore).map(Number);return vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null}
function semesterRank(v){const m=String(v??"").match(/\d+/);return m?Number(m[0]):0}
function semesterLabel(v,short=false){const m=String(v??'').trim().match(/^(?:semester\s*|sem\s*|s\s*)?([1-6])$/i);return m?(short?'Sem ':'Semester ')+m[1]:String(v??'')}
function latestRecord(rows){return [...rows].sort((a,b)=>semesterRank(a.semester)-semesterRank(b.semester)).at(-1)||null}
function unique(arr){return [...new Set(arr.filter(Boolean))]}
function subjectOrder(k){
 const key=String(k).toLowerCase().replace(/[^a-z0-9]/g,'');
 const groups=[['pai','pendidikanagama','pendidikanagamaislam','pendidikanagamaislamdanbudipekerti','agama'],['pp','ppkn','pkn','pendidikanpancasila','pendidikanpancasiladankewarganegaraan'],['bindo','bi','bahasaindonesia','bindonesia'],['mtk','matematika','math'],['ipa','ilmupengetahuanalam'],['ips','ilmupengetahuansosial'],['bing','bahasainggris','binggris'],['pjok','penjas','pendidikanjasmaniolahragadankesehatan'],['infor','informatika','tik'],['prakaryaseni','prakarya','seni','senibudaya','senirupa','senimusik','senitari','seniteater','prakaryadansenibudaya']];
 const i=groups.findIndex(g=>g.includes(key));return i<0?groups.length:i;
}
function compareSubjects(a,b){return subjectOrder(a)-subjectOrder(b)||String(a).localeCompare(String(b))}
function scoreKeys(rows){return unique(rows.flatMap(r=>Object.keys(r.scores||{}))).sort(compareSubjects)}
function subjectLabel(k){if(["ipa","ips","pjok"].includes(k.toLowerCase()))return k.toUpperCase();return k.replace(/_/g," ").replace(/\b\w/g,c=>c.toUpperCase())}
function normalizeStatus(v){const x=String(v??"").trim().toUpperCase();return ({H:"Hadir",HADIR:"Hadir",S:"Sakit",SAKIT:"Sakit",I:"Izin",IZIN:"Izin",A:"Alpa",ALPA:"Alpa"})[x]||null}
function attendanceId(nis,date){return `${slug(nis)}_${date}`.slice(0,220)}

function duplicateAttendanceDocs(nis,date,canonicalId){
  return attendance.filter(x=>
    String(x.nis)===String(nis) &&
    x.date===date &&
    x.id!==canonicalId
  );
}

function setBoot(text,ok=false){const el=$("bootStatus");if(el){el.textContent=text;el.style.color=ok?"#16803c":"#7b8798"}}
function hideBoot(){ $("bootScreen")?.classList.add("hidden"); }
function showLogin(){ $("app")?.classList.add("hidden"); $("loginScreen")?.classList.remove("hidden"); hideBoot(); }
function showApp(){ $("loginScreen")?.classList.add("hidden"); $("app")?.classList.remove("hidden"); hideBoot(); }

// Local Lucide outline paths; no external icon runtime required.
const ICONS={house:'<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 21v-8h6v8"/>',users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/><circle cx="9" cy="7" r="4"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-12 6 2 2 4-4"/>',menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',notebook:'<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6 2h14v20H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm2 5h8m-8 4h6"/>',logout:'<path d="M10 17l5-5-5-5m5 5H3m9-9h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/>',eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',x:'<path d="m18 6-12 12M6 6l12 12"/>',check:'<path d="m20 6-11 11-5-5"/>',alert:'<circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01"/>',book:'<path d="M12 7v14M3 3h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5v16h-5a4 4 0 0 0-4 2 4 4 0 0 0-4-2H3z"/>'};
function icon(name){return `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]||ICONS.menu}</svg>`}
document.querySelectorAll('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon));
function dateID(d=today()){return /^\d{4}-\d{2}-\d{2}$/.test(d)?new Intl.DateTimeFormat('id-ID',{dateStyle:'full',timeZone:'Asia/Jakarta'}).format(new Date(d+'T12:00:00+07:00')):String(d||'')}
const NAV_ADMIN=[['adminDashboard','house','Beranda','Beranda',''],['adminAcademic','users','Siswa','Siswa','Nilai dan profil siswa'],['adminAttendance','calendar','Kehadiran','Kehadiran','Absensi, pengajuan, dan rekap'],['adminReports','book','Laporan','Laporan','Smart Report Center'],['adminSettings','menu','Lainnya','Lainnya','Pengaturan dan pemeliharaan']];
const NAV_STUDENT=[['studentHome','house','Beranda','Beranda',''],['studentAcademic','book','Akademik','Akademik',''],['studentAttendance','calendar','Kehadiran','Kehadiran','']];
const THEMES={ocean:'Ocean Blue',gold:'Golden Scholar',emerald:'Emerald Star',purple:'Purple Rise',elite:'Midnight Elite'};
let studentAwards=null,studentAwardPending=null,studentPhoto=null;
let celebrationState=null;
const awardTheme=k=>['academic','subject','manual'].includes(k)?'gold':['perfect','consistency'].includes(k)?'emerald':['improvement','subjectImprovement','attendanceImprovement'].includes(k)?'purple':'ocean';
function earnedThemes(items){const t=[...new Set(items.map(x=>awardTheme(x.kind)).filter(x=>x!=='ocean'))];if(new Set(items.map(x=>x.kind).filter(Boolean)).size>=3)t.push('elite');return t;}
function achievementTheme(items){const t=earnedThemes(items);return t.includes(celebrationState?.theme)?celebrationState.theme:t.at(-1)||'ocean';}
const ACHIEVEMENT_TITLES={academic:['Golden Scholar','gold','🏆'],subject:['Subject Master','gold','🏅'],perfect:['Perfect Attendance','emerald','✓'],consistency:['Consistency Star','emerald','★'],improvement:['Rising Star','purple','↗'],subjectImprovement:['Level Up Champion','purple','✦'],attendanceImprovement:['Comeback Star','purple','✦'],manual:["Teacher’s Choice",'gold','♥'],elite:['Multi Achiever','elite','♛']};
function earnedTitles(items){const kinds=[...new Set(items.map(x=>x.kind).filter(k=>Object.hasOwn(ACHIEVEMENT_TITLES,k)&&k!=='elite'))];if(kinds.length>=3)kinds.push('elite');return kinds;}
function titlePreference(value){const key='pakkom-achievement-title:'+currentUser?.uid;try{if(value!==undefined)localStorage.setItem(key,value);return localStorage.getItem(key)||'';}catch{return '';}}
function activeTitle(items,t){const keys=earnedTitles(items).filter(k=>ACHIEVEMENT_TITLES[k][1]===t);const pref=titlePreference();return keys.includes(pref)?pref:keys.at(-1);}
function renderStudentTheme(){if(!isStudent())return;const items=studentAwards||[],t=achievementTheme(items),k=activeTitle(items,t),title=ACHIEVEMENT_TITLES[k];$('app').dataset.studentTheme=t;const heading=$('homeTheme');heading.textContent=title?title[2]+'  '+title[0]:'';heading.classList.toggle('achievement-title',!!title);$('homeAwards').textContent=studentAwards===null?'—':items.length;const el=$('earnedThemeList');el.replaceChildren();const options=earnedTitles(items);el.classList.toggle('hidden',options.length<=1);for(const id of options){const [name,color,icon]=ACHIEVEMENT_TITLES[id];const btn=document.createElement('button');btn.type='button';btn.className='theme-chip '+(id===k?'selected':'');btn.dataset.color=color;btn.textContent=icon+' '+name;btn.setAttribute('aria-pressed',String(id===k));btn.disabled=!celebrationState;btn.onclick=async()=>{if(!celebrationState)return;titlePreference(id);if(color===t){renderStudentTheme();return;}await saveCelebration(color,[]);};el.append(btn);}}
async function saveCelebration(theme,ids){const uid=currentUser?.uid;if(!uid||!celebrationState)return;const next={theme,seen:[...new Set([...celebrationState.seen,...ids])]};try{await db.collection('studentCelebrations').doc(uid).set(next);if(currentUser?.uid!==uid)return;celebrationState=next;renderStudentTheme();if(ids.length)$('celebrationDialog').close();}catch(e){if(currentUser?.uid===uid){$('celebrationStatus').textContent='Belum tersimpan. Coba lagi.';$('homeSync').textContent='Tema belum tersimpan. Coba lagi.';}}}
async function loadCelebration(uid,items){try{const snap=await db.collection('studentCelebrations').doc(uid).get({source:'server'});if(currentUser?.uid!==uid)return;const data=snap.data()||{};celebrationState={theme:data.theme||'',seen:Array.isArray(data.seen)?data.seen:[]};renderStudentTheme();const fresh=items.filter(x=>!celebrationState.seen.includes(x.id));if(!fresh.length)return;const dialog=$('celebrationDialog'),list=$('celebrationAwards'),choices=$('celebrationChoices');list.replaceChildren();choices.replaceChildren();$('celebrationStatus').textContent='';for(const x of fresh){const li=document.createElement('li');li.textContent=(ACHIEVEMENT_TITLES[x.kind]?.[0]||THEMES[awardTheme(x.kind)])+' · '+(x.title||x.category||x.kind||'Penghargaan');list.append(li);}const options=earnedThemes(items);for(const k of options.length?options:['ocean']){const btn=document.createElement('button');btn.className='btn primary';btn.textContent=options.length>1?'Gunakan '+THEMES[k]:'Lihat dashboard baru';btn.onclick=async()=>{for(const b of choices.querySelectorAll('button'))b.disabled=true;await saveCelebration(k,fresh.map(x=>x.id));for(const b of choices.querySelectorAll('button'))b.disabled=false;};choices.append(btn);}if(!dialog.open)dialog.showModal();}catch(e){if(currentUser?.uid===uid)$('homeSync').textContent='Pengaturan prestasi belum dapat dimuat.';}}
async function getStudentAwards(force=false){if(!isStudent())return [];if(studentAwardPending)return studentAwardPending;if(!force&&studentAwards!==null)return studentAwards;const uid=currentUser.uid;const pending=(async()=>{try{const q=await db.collection('awards').where('nis','==',String(profile.nis)).where('status','==','published').get({source:'server'});const rows=q.docs.map(d=>({...d.data(),id:d.id}));if(currentUser?.uid!==uid)throw Error('Sesi berubah');studentAwards=rows;$('homeSync').textContent='';renderStudentTheme();await loadCelebration(uid,rows);return rows;}catch(e){if(currentUser?.uid===uid)$('homeSync').textContent='Prestasi belum dapat dimuat. Silakan masuk kembali nanti.';throw e;}})();studentAwardPending=pending;try{return await pending}finally{if(studentAwardPending===pending)studentAwardPending=null;}}
function renderAvatar(){const name=profile?.name||'Siswa',initial=name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();for(const id of ['studentAvatar','profileAvatar']){const el=$(id);el.replaceChildren();if(typeof studentPhoto==='string'&&/^data:image\/(jpeg|png|webp);base64,/.test(studentPhoto)){const img=document.createElement('img');img.src=studentPhoto;img.alt='';el.append(img)}else el.textContent=initial;}$('profileName').textContent=name;$('profileMeta').textContent=`NIS ${profile?.nis||'—'} · Kelas ${profile?.kelas||'—'}`;}
async function loadStudentPhoto(){const uid=currentUser?.uid;try{const q=await db.collection('studentPhotos').doc(uid).get();if(currentUser?.uid===uid){studentPhoto=q.data()?.photo||null;renderAvatar()}}catch(e){console.warn('Foto profil',e)}}
function renderStudentHome(){if(!isStudent())return;const rows=[...records].sort((a,b)=>semesterRank(a.semester)-semesterRank(b.semester)),vals=rows.map(rowAvg).filter(Number.isFinite),last=vals.at(-1),prev=vals.at(-2);$('homeGreeting').textContent='Halo, '+(profile.name||'Siswa').split(' ')[0]+'!';$('homeMeta').textContent='Kelas '+(profile.kelas||'—');$('homeAvg').textContent=fmt(last);$('homeDelta').textContent=Number.isFinite(prev)&&Number.isFinite(last)?`${last>prev?'+':''}${fmt(last-prev)} poin dari nilai sebelumnya`:'';const st=attendanceStats(attendanceForNis(profile.nis));$('homeAttendance').textContent=st.total?st.percentage+'%':'—';const best=$('homeBest');best.classList.toggle('hidden',!(vals.length>1&&last>Math.max(...vals.slice(0,-1))));best.textContent='Personal Best! Rata-rata terbarumu melampaui rekor sebelumnya.';renderStudentTheme();renderHelperNotes();}

function buildNavigation(){const nav=isAdmin()?NAV_ADMIN:NAV_STUDENT;for(const id of ['desktopNav','mobileNav']){$(id).innerHTML=nav.map(([page,i,label])=>`<button class="nav-btn" data-page="${page}">${icon(i)}<span>${label}</span></button>`).join('')} $('mobileNav').className=`mobile-nav ${isAdmin()?'admin':'student'}`;}
function setActiveNav(page){
  document.querySelectorAll("[data-page]").forEach(b=>b.classList.toggle("active",b.dataset.page===(page==="studentDocuments"?"studentAcademic":page)));
}
let subPage='';
let subNavigationGeneration=0;
async function openSub(key){
 const generation=++subNavigationGeneration,uid=currentUser?.uid,page=activePage;
 if(isAdmin()&&['documents','maintenance','holiday','today','attupload'].includes(key)&&!adminHistoryReady){
  try{await ensureAdminHistory()}catch(e){if(currentUser?.uid===uid&&generation===subNavigationGeneration)alert("Riwayat belum dapat dimuat: "+e.message);return;}
  if(currentUser?.uid!==uid||activePage!==page||generation!==subNavigationGeneration)return;
 }
 const root=$(activePage+'Page');if(!root)return;
 const target=[...root.querySelectorAll('[data-subpanel]')].find(e=>e.dataset.subpanel===key);
 if(key&&!target)return;subPage=key;
 root.querySelectorAll('[data-subpanel]').forEach(e=>e.classList.toggle('hidden',e!==target));
 root.querySelectorAll('.clean-menu,.clean-home-summary').forEach(e=>e.classList.toggle('hidden',!!key));
 if(target){const panel=target.querySelector('.tab-panel');if(panel){const tab=document.querySelector(`[data-tab="${panel.id}"]`);if(tab){tab.parentElement.querySelectorAll('button').forEach(b=>b.classList.toggle('active',b===tab));}panel.classList.remove('hidden');}}
 window.scrollTo(0,0);
 if(key==='roster')cachedRender('adminAcademic:roster',renderV23Admin);
 if(key==='grades')cachedRender('adminAcademic:grades',renderAdminAcademic);
 if(key==='subjects')cachedRender('adminAcademic:subjects',renderSubjects);
 if(['today','requests','recap','attupload'].includes(key))renderAdminAttendance();
 if(key==='helpers')cachedRender('adminSettings:helpers',renderSettings);
 if(key==='holiday')renderHolidays();
 if(key==='trend')renderStudentChart();if(key==='mygrades')renderStudentGrades();
 if(['calendar','history','leaves'].includes(key))renderStudentAttendance();
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-sub],[data-subback]');if(b)openSub(b.dataset.sub||'');});
let navigationGeneration=0;
async function showPage(page){
  const generation=++navigationGeneration,uid=currentUser?.uid;
  const el=$(page+"Page"); if(!el||!profile)return;
  if((isAdmin()&&!page.startsWith("admin"))||(!isAdmin()&&!page.startsWith("student")))return;
  document.querySelectorAll(".page").forEach(p=>p.classList.toggle("hidden",p!==el));
  awardsUI.reset();
  if(activePage==="adminReports"&&page!=="adminReports")$("reportCenterBody").replaceChildren();
  activePage=page;subPage="";openSub("");window.scrollTo(0,0);
  el.classList.remove("hidden"); setActiveNav(page);
  const nav=(isAdmin()?NAV_ADMIN:NAV_STUDENT).find(x=>x[0]===page);
  if(page==="studentHelper"){$("pageTitle").textContent="Isi Kehadiran";$("pageSubtitle").textContent=""} if(nav){$("pageTitle").textContent=nav[3];$("pageSubtitle").textContent=nav[4]}
  if((isAdmin()&&!page.startsWith("admin"))||(!isAdmin()&&!page.startsWith("student"))){el.classList.add("hidden");return;}
  if(page==="adminDashboard")cachedRender(page,renderAdminDashboard);
  if(page==="adminReports")$('smartReportCenter').click();
  
  
  
  if(page==="studentHome")renderStudentHome();
  if(page==="studentSettings"){$("pageTitle").textContent="Profil Saya";$("pageSubtitle").textContent="";renderAvatar();}
  if(page==="studentDocuments"){$("pageTitle").textContent="Prestasi & Laporan";$("pageSubtitle").textContent="";}
  if(page==="studentAcademic")cachedRender(page,renderStudentAcademic);
  if(page==="studentAttendance")cachedRender(page,renderStudentAttendance);
  if(page==="studentHelper")renderHelperAttendance();
  if(page==="studentDocuments")loadDocuments();
  return true;
}
document.addEventListener("click",e=>{
  const b=e.target.closest("[data-page]");
  if(b){e.preventDefault();showPage(b.dataset.page)}
});

function setupTabs(containerId){
  $(containerId)?.addEventListener("click",e=>{
    const b=e.target.closest("[data-tab]"); if(!b)return;
    const root=$(containerId).parentElement;
    root.querySelectorAll(".tabs button").forEach(x=>x.classList.toggle("active",x===b));
    root.querySelectorAll(".tab-panel").forEach(p=>p.classList.toggle("hidden",p.id!==b.dataset.tab));
    if(containerId==="attendanceTabs")renderAttendanceTab();
    if(b.dataset.tab==="academicTablePanel")renderAcademicTable();
    if(b.dataset.tab==="academicSubjectsPanel")renderSubjects();
  });
}
setupTabs("academicTabs"); setupTabs("attendanceTabs");

async function init(){
  try{
    if(!window.firebase||!window.firebaseConfig)throw new Error("Library Firebase belum tersedia.");
    app=firebase.apps.length?firebase.app():firebase.initializeApp(firebaseConfig);
    auth=app.auth(); db=app.firestore();
    await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
    setBoot("Sistem login siap.",true);
    auth.onAuthStateChanged(handleAuthState);
  }catch(e){
    console.error(e);setBoot("Sistem gagal dimuat.");msg("loginMessage",e.message,"error");showLogin();
  }
}
async function handleAuthState(user){
  helperRosterCache=null;adminHistoryReady=false;adminHistoryPending=null;recapPending.clear();recapGeneration++;
  academicPreviewRead=null;academicPreviewGeneration++;academicImportPlan=null;adminDraftRows=[];adminDraftGeneration++;adminDraftReady=false;draftReadPending=null;
  awardsUI.reset();
  if(currentUser && currentUser.uid!==user?.uid){try{sessionStorage.removeItem('pakkom-att-v1:'+currentUser.uid)}catch{}}
  currentUser=user;profile=null;celebrationState=null;$("celebrationDialog").close();studentAwards=null;studentAwardPending=null;studentPhoto=null;delete $("app").dataset.studentTheme;$("studentAvatar").classList.add("hidden");$("studentAvatar").replaceChildren();$("profileAvatar").replaceChildren();$("studentLogoutDialog").close();
  stopLive();
  pageCache.clear();chartKeys.clear();attendanceIndex=new WeakMap();activePage="";if(liveFrame)cancelAnimationFrame(liveFrame);liveFrame=0;Object.values(charts).forEach(c=>c.destroy());charts={};
  records=[];summaries=[];users=[];attendance=[];leaveRequests=[];classRoster=[];subjects=[];
  $("app").inert=false;
  $("systemNotice").textContent="";
  if(!user){profile=null;showLogin();return}
  try{
    msg("loginMessage","Login berhasil. Memuat profil…");
    if(Date.now()<quotaPauseUntil)throw Error("Kuota Firestore terlampaui. Tunggu sebelum mencoba lagi.");
    const snap=await db.collection("users").doc(user.uid).get({source:'server'});
    if(!snap.exists)throw new Error("Profil akses belum tersedia di Firestore.");
    if(currentUser?.uid!==user.uid)return;
    profile={uid:user.uid,...snap.data()};
    document.querySelectorAll(".page").forEach(p=>p.classList.add("hidden"));
    $("sidebarUserName").textContent=profile.name||"Akun";
    $("sidebarRole").textContent=isAdmin()?"Administrator":"Siswa";
    buildNavigation(); $("pageTitle").textContent="Beranda"; $("pageSubtitle").textContent="";
    $("systemNotice").innerHTML='<div class="loading-shell"><div class="loading-mark">PakKom</div><b>Student Analytics</b><div class="loading-track"></div><small>Menyiapkan ruang kerja…</small></div>';
    $("app").inert=true; showApp();
    
    await loadRoleData(null,isAdmin());
    if(currentUser?.uid!==user.uid)return;
    if(isAdmin())try{await refreshAcademicDrafts()}catch(e){console.warn("Sinkronisasi draft",e);msg("gradeImportMessage","Draft belum tersinkronisasi: "+e.message,"error")}
    if(currentUser?.uid!==user.uid)return;
    await loadCalendar();
    if(currentUser?.uid!==user.uid)return;
    $("app").inert=false;
    $("systemNotice").textContent="";
    applyRole();
    startLive();
    showApp();
    msg("loginMessage","");
  }catch(e){
    if(currentUser?.uid!==user.uid)return;
    $("app").inert=false;
    if(e.code==="resource-exhausted")quotaPauseUntil=Date.now()+300000;
    console.error(e);msg("loginMessage","Gagal memuat akun: "+e.message,"error");
    try{await auth.signOut()}catch(_){}
  }
}
function applyRole(){
  $("sidebarUserName").textContent=profile?.name||profile?.email||"Akun";
  $("sidebarRole").textContent=isAdmin()?"Administrator":"Siswa";
  buildNavigation();
  if(isAdmin())showPage("adminDashboard");else {$("studentAvatar").classList.remove("hidden");renderAvatar();showPage("studentHome");getStudentAwards().catch(()=>{});loadStudentPhoto();}
}
async function logout(){if(!confirm("Keluar dari akun? Perubahan yang belum disimpan akan hilang."))return;try{await auth.signOut()}catch(e){alert("Gagal keluar: "+e.message)}}
$("desktopLogoutBtn").addEventListener("click",logout);
$("mobileLogoutBtn").addEventListener("click",()=>{$('logoutStatus').textContent='';$('studentLogoutDialog').showModal()});
$('cancelStudentLogout').onclick=()=>$('studentLogoutDialog').close();
$('confirmStudentLogout').onclick=async()=>{const b=$('confirmStudentLogout');b.disabled=true;try{await auth.signOut();$('studentLogoutDialog').close()}catch(e){$('logoutStatus').textContent='Gagal keluar: '+e.message}finally{b.disabled=false}};

$("loginForm").addEventListener("submit",async e=>{
  e.preventDefault();
  const id=$("loginId").value.trim(),pw=$("loginPassword").value;
  if(!id||!pw)return msg("loginMessage","Masukkan email/NIS dan password.","error");
  const email=id.includes("@")?id:studentEmail(id);
  msg("loginMessage","Memeriksa akun…");
  try{await auth.signInWithEmailAndPassword(email,pw)}
  catch(e){console.error(e);msg("loginMessage",friendlyAuthError(e),"error")}
});
$("togglePassword").addEventListener("click",()=>{$("loginPassword").type=$("loginPassword").type==="password"?"text":"password"});
$("forgotPasswordBtn").addEventListener("click",async()=>{
  const id=$("loginId").value.trim();
  if(!id.includes("@"))return msg("loginMessage","Reset password siswa dilakukan oleh admin.","error");
  try{await auth.sendPasswordResetEmail(id);msg("loginMessage","Email reset password sudah dikirim.","success")}
  catch(e){msg("loginMessage",friendlyAuthError(e),"error")}
});
function friendlyAuthError(e){
  const c=e?.code||"";
  if(c.includes("invalid-credential")||c.includes("wrong-password")||c.includes("user-not-found"))return"Email/NIS atau password salah.";
  if(c.includes("network-request-failed"))return"Koneksi ke Firebase bermasalah.";
  if(c.includes("too-many-requests"))return"Terlalu banyak percobaan. Coba lagi beberapa saat.";
  return e?.message||"Login gagal.";
}

let quotaPauseUntil=0;
async function fetchCollection(label, queryRef){
  if(Date.now()<quotaPauseUntil){const e=Error("Kuota Firestore terlampaui. Tunggu sebelum sinkronisasi ulang.");e.code="resource-exhausted";throw e;}
  try{
    const snap=await queryRef.get({source:"server"});
    return snap.docs.map(d=>{
      const data=d.data();
      return label==="users"
        ? {id:d.id,...data,uid:d.id}
        : {id:d.id,...data};
    });
  }catch(e){
    if(e.code==="resource-exhausted")quotaPauseUntil=Date.now()+300000;
    console.error("Firestore access failed:",label,e);
    const err=new Error(`Akses Firestore ditolak pada ${label}: ${e.message}`);
    err.code=e.code; throw err;
  }
}
// Cache only the student's own historical attendance, never admin or helper class data.
const ATT_CACHE_TTL=15*60*1000;
function readOwnAttendanceCache(uid,nis){try{const x=JSON.parse(sessionStorage.getItem('pakkom-att-v1:'+uid)||'null');return x&&x.nis===nis&&Date.now()-x.at<ATT_CACHE_TTL&&Array.isArray(x.rows)?x:null}catch{return null}}
function writeOwnAttendanceCache(uid,nis,rows,at=Date.now()){try{sessionStorage.setItem('pakkom-att-v1:'+uid,JSON.stringify({nis,at,rows}))}catch{}}
async function loadOwnAttendance(uid,nis,allowCache){const cached=allowCache?readOwnAttendanceCache(uid,nis):null;if(cached)return cached.rows;const rows=await fetchCollection('attendance',db.collection('attendance').where('nis','==',nis));if(currentUser?.uid===uid)writeOwnAttendanceCache(uid,nis,rows);return rows}
let adminHistoryReady=false,adminHistoryPending=null;
async function ensureAdminHistory(){
 if(!isAdmin()||adminHistoryReady)return;
 if(adminHistoryPending)return adminHistoryPending;
 const uid=currentUser.uid;
 const pending=loadRoleData(["attendance"]).then(()=>{if(currentUser?.uid!==uid)throw Error("Sesi berubah.");adminHistoryReady=true;pageCache.clear();});
 adminHistoryPending=pending;try{await pending}finally{if(adminHistoryPending===pending)adminHistoryPending=null;}
}
async function loadRoleData(only=null,recentOnly=false){
  const uid=currentUser?.uid, admin=isAdmin(), nis=String(profile?.nis||"");
  const permitted=admin?["records","studentSummaries","users","attendance","leaveRequests","classRoster","subjects"]:["records","studentSummaries","attendance","leaveRequests"];
  const names=only?permitted.filter(n=>only.includes(n)):permitted;
  const results=[];
  for(const name of names){
    if(currentUser?.uid!==uid)throw Error("Sesi akun berubah.");
    results.push(await (!admin&&name==="attendance"?loadOwnAttendance(uid,nis,!only):fetchCollection(name,admin?(recentOnly&&name==="attendance"?db.collection(name).where("date",">=",dateDaysAgo(29)):db.collection(name)):db.collection(name).where("nis","==",nis))));
  }
  if(currentUser?.uid!==uid)throw new Error("Sesi akun berubah.");
  const data=Object.fromEntries(names.map((name,i)=>[name,results[i]]));
  if(data.records)records=data.records;if(data.studentSummaries)summaries=data.studentSummaries;if(data.attendance){attendance=data.attendance;if(admin&&!recentOnly)adminHistoryReady=true;}if(data.leaveRequests)leaveRequests=data.leaveRequests;
  if(data.users)users=data.users;if(data.classRoster)classRoster=data.classRoster;if(data.subjects)subjects=data.subjects;
}
async function refreshAdminData(){await loadRoleData();renderAdminDashboard()}

/* ADMIN DASHBOARD */
function studentProfiles(){return users.filter(u=>u.role==="student")}
function renderAdminDashboard(){
  $("adminGreeting").textContent=(profile?.name||"Admin").split(" ")[0];
  $("dashboardDate").textContent=dateID();
  const students=studentProfiles();$("dashStudentCount").textContent=students.length;
  const latestByNis=new Map();
  adminAcademicRows().forEach(r=>{const n=String(r.nis);const old=latestByNis.get(n);if(!old||semesterRank(r.semester)>=semesterRank(old.semester))latestByNis.set(n,r)});
  const avgs=[...latestByNis.values()].map(rowAvg).filter(Number.isFinite);
  $("dashAverage").textContent=avgs.length?fmt(avgs.reduce((a,b)=>a+b,0)/avgs.length):"—";
  const todayRows=attendanceForDate(today());
  const todayStats=attendanceStats(todayRows);
  $("dashPresent").textContent=todayStats.hadir;
  $("dashAttendanceState").textContent=todayStats.total?`${todayStats.total} siswa tercatat`:"Belum diabsen";
  const pending=leaveRequests.filter(x=>x.status==="Menunggu").length;$("dashPending").textContent=pending;
  renderAttentionList(); renderTodayAttendanceSummary(todayRows); renderAdminTrend(); renderAdminNotes();
}

let attentionIssues=[];
let showAllAttention=false;

function dateDaysAgo(days){
  const d=new Date(today()+"T00:00:00Z");d.setUTCDate(d.getUTCDate()-days);
  return d.toISOString().slice(0,10);
}

function renderAttentionList(){
  const roster=activeRoster(),from=dateDaysAgo(29),to=today(),byNis=new Map();
  adminAcademicRows().forEach(r=>{
    const n=String(r.nis);
    if(!byNis.has(n))byNis.set(n,[]);
    byNis.get(n).push(r);
  });

  const issues=[];
  roster.forEach(s=>{
    const nis=String(s.nis);
    const att30=attendanceForNis(nis).filter(x=>x.date>=from&&x.date<=to);
    const stat=attendanceStats(att30);
    const rs=(byNis.get(nis)||[]).sort((a,b)=>semesterRank(a.semester)-semesterRank(b.semester));
    const last=rs.at(-1),prev=rs.at(-2),latestAvg=rowAvg(last),prevAvg=rowAvg(prev);
    const reasons=[];

    if(stat.alpa>=3)reasons.push({kind:"attendance",text:`Alpa ${stat.alpa}× dalam 30 hari`,weight:stat.alpa>=5?2:1});
    if(stat.total>=5&&stat.percentage<90)reasons.push({kind:"attendance",text:`Kehadiran 30 hari ${stat.percentage}%`,weight:1});
    if(stat.sakit+stat.izin>=5)reasons.push({kind:"attendance",text:`Izin/Sakit ${stat.sakit+stat.izin}× dalam 30 hari`,weight:1});
    if(Number.isFinite(latestAvg)&&latestAvg<70)reasons.push({kind:"academic",text:`Rata-rata terbaru ${fmt(latestAvg)}`,weight:1});
    if(Number.isFinite(latestAvg)&&Number.isFinite(prevAvg)&&latestAvg<=prevAvg-5)reasons.push({kind:"academic",text:`Rata-rata turun ${fmt(prevAvg-latestAvg)} poin`,weight:1});

    if(last&&prev){
      const drops=Object.keys(last.scores||{}).filter(k=>validScore(last.scores[k])&&validScore(prev.scores?.[k])&&Number(prev.scores[k])-Number(last.scores[k])>=10);
      if(drops.length)reasons.push({kind:"academic",text:`${drops.length} mapel turun ≥10 poin`,weight:1});
    }

    if(reasons.length){
      const high=stat.alpa>=5||reasons.length>=2;
      const priority=high?"Prioritas Tinggi":"Perlu Perhatian";
      issues.push({
        nis,name:s.name||s.nama||nis,priority,level:high?2:1,reasons,
        stat,latestAvg,prevAvg
      });
    }
  });

  attentionIssues=issues.sort((a,b)=>b.level-a.level||b.reasons.length-a.reasons.length||a.name.localeCompare(b.name));
  $("attentionCount").textContent=attentionIssues.length;
  const visible=showAllAttention?attentionIssues:attentionIssues.slice(0,6);
  $("attentionList").innerHTML=visible.map(x=>`<button class="attention-row attention-click" type="button" data-attention-nis="${esc(x.nis)}"><div><b>${esc(x.name)}</b><small>NIS ${esc(x.nis)} · <span class="priority-text ${x.level===2?"high":"watch"}">${x.priority}</span></small></div><span>${esc(x.reasons.map(r=>r.text).join(" · "))}</span></button>`).join("")||'<div class="empty-state">✓ Tidak ada indikator perhatian utama saat ini.</div>';
  $("showAllAttentionBtn").classList.toggle("hidden",attentionIssues.length<=6);
  $("showAllAttentionBtn").textContent=showAllAttention?"Tampilkan ringkas":"Lihat semua siswa";
}

$("showAllAttentionBtn").addEventListener("click",()=>{showAllAttention=!showAllAttention;renderAttentionList()});
$("attentionList").addEventListener("click",e=>{
  const row=e.target.closest("[data-attention-nis]");if(!row)return;
  const x=attentionIssues.find(v=>v.nis===row.dataset.attentionNis);if(!x)return;
  $("attentionDetailTitle").textContent=x.name;
  $("attentionPriorityBadge").innerHTML=`<span class="priority-badge ${x.level===2?"high":"watch"}">${x.priority}</span>`;
  $("attentionDetailMetrics").innerHTML=`
    <div><small>Kehadiran 30 hari</small><strong>${x.stat.percentage}%</strong></div>
    <div><small>Hadir</small><strong>${x.stat.hadir}</strong></div>
    <div><small>Sakit</small><strong>${x.stat.sakit}</strong></div>
    <div><small>Izin</small><strong>${x.stat.izin}</strong></div>
    <div><small>Alpa</small><strong>${x.stat.alpa}</strong></div>
    <div><small>Rata-rata terbaru</small><strong>${Number.isFinite(x.latestAvg)?fmt(x.latestAvg):"—"}</strong></div>`;
  $("attentionReasons").innerHTML=x.reasons.map(r=>`<div class="reason-item">${icon("alert")} ${esc(r.text)}</div>`).join("");
  $("attentionDetailModal").classList.remove("hidden");
});
$("closeAttentionDetailBtn").addEventListener("click",()=>$("attentionDetailModal").classList.add("hidden"));
function renderTodayAttendanceSummary(rows){
  const s=attendanceStats(rows);
  const state=helperDayState(); $("todayOpen").classList.toggle("hidden",!state.allowed&&!s.total);
  if(!state.allowed&&!s.total){$("todayAttendanceTitle").textContent=calendarReady?"Hari libur sekolah":"Kalender belum terverifikasi";$("todayAttendanceSummary").innerHTML=`<div class="daily-empty">${esc(state.reason)}</div>`;return;}
  $("todayAttendanceTitle").textContent=s.total?"Kehadiran sudah tercatat":"Kehadiran belum diisi";
  $("todayAttendanceSummary").innerHTML=s.total?`<div><strong>${s.hadir}</strong><small>Hadir</small></div><div><strong>${s.sakit}</strong><small>Sakit</small></div><div><strong>${s.izin}</strong><small>Izin</small></div><div><strong>${s.alpa}</strong><small>Alpa</small></div>`:`<div class="empty-state wide-empty">Belum ada data kehadiran hari ini.</div>`;
}

function renderAdminTrend(){
  const view=adminAcademicRows();const semesters=unique(view.map(r=>r.semester)).sort((a,b)=>semesterRank(a)-semesterRank(b));
  const vals=semesters.map(s=>{const rs=view.filter(r=>String(r.semester)===String(s));const a=rs.map(rowAvg).filter(Number.isFinite);return a.length?a.reduce((x,y)=>x+y,0)/a.length:null});
  const key=JSON.stringify([semesters,vals]);if(charts.admin&&chartKeys.get("admin")===key)return;chartKeys.set("admin",key);
  charts.admin?.destroy();const ctx=$("adminTrendChart");if(!ctx)return;
  charts.admin=new Chart(ctx,{type:"line",data:{labels:semesters.map(s=>semesterLabel(s,true)),datasets:[{label:"Rata-rata kelas",data:vals,tension:.25}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{y:{suggestedMin:0,suggestedMax:100}}}});
}

/* ADMIN ACADEMIC */
function renderAdminAcademic(){
  const view=adminAcademicRows();$("academicSyncStatus").textContent=!adminDraftReady?"Status draft belum terverifikasi":adminDraftRows.length?adminDraftRows.length+" perubahan draft · analisis admin belum resmi":"Nilai terpublikasi";const classes=unique(view.map(r=>r.kelas)).sort(),sems=unique(view.map(r=>r.semester)).sort((a,b)=>semesterRank(a)-semesterRank(b));
  fillSelect("academicClassFilter",classes,"Semua kelas");fillSelect("academicSemesterFilter",sems,"Semua semester",semesterLabel);
  if(activeTab("academicTabs")==="academicTablePanel")renderAcademicTable();if(activeTab("academicTabs")==="academicSubjectsPanel")renderSubjects();
}
function fillSelect(id,vals,first,label=v=>v){
  const el=$(id);if(!el)return;const old=el.value;
  el.innerHTML=`<option value="">${esc(first)}</option>`+vals.map(v=>`<option value="${esc(v)}">${esc(label(v))}</option>`).join("");
  if(vals.some(v=>String(v)===old))el.value=old;
}
function filteredAcademicRows(view){
 const cls=$("academicClassFilter").value,sem=$("academicSemesterFilter").value,q=$("academicSearch").value.trim().toLowerCase();
 return view.filter(r=>(!cls||r.kelas===cls)&&(!sem||String(r.semester)===sem)&&(!q||`${r.nama} ${r.nis}`.toLowerCase().includes(q)));
}
$("academicExportBtn").onclick=async()=>{
 if(!isAdmin())return;const uid=currentUser.uid;
 try{await ensureExcel();if(!isAdmin()||currentUser?.uid!==uid)return;
 const view=adminAcademicRows(),rows=filteredAcademicRows(view),keys=scoreKeys(rows),positions=buildAcademicSummaries(view),draft=!adminDraftReady||adminDraftRows.length>0;
 const data=[["NIS","Nama","Kelas","Semester",...keys,"Rata-rata","Posisi","Status"],...rows.map(r=>[String(r.nis),r.nama,r.kelas,r.semester,...keys.map(k=>r.scores?.[k]??null),rowAvg(r),positions.get(slug(r.nis)+"_"+slug(r.semester))?.rank??null,draft?"PREVIEW DRAFT":"TERPUBLIKASI"])];
 const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(data),"Leger");XLSX.writeFile(wb,draft?"Leger-DRAFT.xlsx":"Leger-Resmi.xlsx");
 }catch(e){alert(e.message)}
};
function renderAcademicTable(){
  const cls=$("academicClassFilter").value,sem=$("academicSemesterFilter").value,q=$("academicSearch").value.trim().toLowerCase();
  const view=adminAcademicRows(),positions=buildAcademicSummaries(view);
  const rows=filteredAcademicRows(view)
    .sort((a,b)=>(a.kelas||"").localeCompare(b.kelas||"")||(a.nama||"").localeCompare(b.nama||""));
  $("academicTableBody").innerHTML=rows.map(r=>`<tr><td>${esc(r.nis)}</td><td>${esc(r.nama)}</td><td>${esc(r.kelas)}</td><td>${esc(semesterLabel(r.semester))}</td><td>${fmt(rowAvg(r))}<small style="display:block">Posisi ${esc(positions.get(slug(r.nis)+"_"+slug(r.semester))?.rank??"—")} / ${esc(positions.get(slug(r.nis)+"_"+slug(r.semester))?.classSize??"—")}</small>${(!adminDraftReady||adminDraftRows.some(d=>String(d.semester)===String(r.semester)))?'<small style="display:block">PREVIEW DRAFT</small>':""}</td><td><div class="row-actions"><button class="btn ghost compact" type="button" data-grade-edit="${esc(r.id)}">Edit</button><button class="btn danger compact" type="button" data-grade-delete="${esc(r.id)}">Hapus</button></div></td></tr>`).join("")||'<tr><td colspan="6">Belum ada data.</td></tr>';
}
["academicClassFilter","academicSemesterFilter","academicSearch"].forEach(id=>$(id).addEventListener(id==="academicSearch"?"input":"change",renderAcademicTable));
function renderSubjects(){
  const keys=scoreKeys(adminAcademicRows());$("subjectList").innerHTML=keys.map(k=>`<span class="chip">${esc(subjectLabel(k))}</span>`).join("")||'<span class="muted">Belum ada mata pelajaran.</span>';
}
let excelPromise=null;
function ensureExcel(){
  if(window.XLSX)return Promise.resolve();
  if(!excelPromise)excelPromise=new Promise((resolve,reject)=>{
    const script=document.createElement("script");script.src="https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
    script.onload=()=>window.XLSX?resolve():reject(new Error("Library Excel tidak tersedia."));
    script.onerror=()=>{script.remove();reject(new Error("Gagal memuat library Excel. Periksa koneksi dan coba lagi."));};document.head.appendChild(script);
  }).catch(e=>{excelPromise=null;throw e;});
  return excelPromise;
}
async function parseWorkbook(file){
  await ensureExcel();
  return new Promise((resolve,reject)=>{
    const rd=new FileReader();rd.onerror=reject;rd.onload=()=>{
      try{const wb=XLSX.read(rd.result,{type:"array"});const ws=wb.Sheets[wb.SheetNames[0]];resolve(XLSX.utils.sheet_to_json(ws,{defval:""}))}
      catch(e){reject(e)}
    };rd.readAsArrayBuffer(file);
  });
}
function keyMap(row){const m={};Object.keys(row).forEach(k=>m[String(k).trim().toLowerCase()]=row[k]);return m}
function normalizeScoreKey(k){return String(k).trim().toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_|_$/g,"")}
let academicImportPlan=null,academicPreviewGeneration=0,academicImportBusy=false;
let academicPreviewRead=null;
async function readAcademicPreview(rows){
 const uid=currentUser?.uid, semesters=[...new Set(rows.map(r=>r.semester))].sort();
 const key=JSON.stringify(semesters);
 if(Date.now()<quotaPauseUntil)throw Error('Kuota Firestore terlampaui. Tunggu reset kuota sebelum mencoba lagi.');
 if(academicPreviewRead?.uid===uid&&academicPreviewRead.rows===rows&&academicPreviewRead.key===key&&Date.now()-academicPreviewRead.at<60000)return academicPreviewRead.promise;
 const entry={uid,rows,key,at:Date.now()};
 entry.promise=(async()=>{
   const result=[];
   for(const name of ['records','academicDrafts']){
     const docs=[];
     for(let i=0;i<semesters.length;i+=10){
       if(currentUser?.uid!==uid)throw Error('Sesi akun berubah.');
       const snap=await db.collection(name).where('semester','in',semesters.slice(i,i+10).flatMap(v=>/^\d+$/.test(v)?[v,Number(v)]:[v])).get({source:'server'});
       docs.push(...snap.docs);
     }
     result.push({docs});
   }
   return result;
 })().catch(e=>{if(academicPreviewRead===entry)academicPreviewRead=null;if(e.code==='resource-exhausted')quotaPauseUntil=Date.now()+300000;throw e;});
 academicPreviewRead=entry;return entry.promise;
}
async function previewAcademicImport(){
  const generation=++academicPreviewGeneration;
  academicImportPlan=null;$("saveGradeImportBtn").disabled=true;
  if(!isAdmin()||!gradeImportRows.length)return;
  const rows=gradeImportRows, mode=$("gradeImportMode").value;
  if(rows.some(r=>!r.valid))throw Error("Perbaiki semua baris tidak valid.");
  const seen=new Set(),plan=[],details=[];let same=0,changed=0,added=0,removed=0;
  const [pub,drafts]=await readAcademicPreview(rows);
  if(!isAdmin()||generation!==academicPreviewGeneration)return;
  const published=pub.docs.map(d=>({id:d.id,...d.data()})),pending=new Map(drafts.docs.map(d=>[d.id,d.data()]));
  for(const r of rows){
    const id=slug(r.nis)+"_"+slug(r.semester);
    if(seen.has(id))throw Error("NIS/semester duplikat: "+r.nis);
    seen.add(id);
    const matches=published.filter(x=>String(x.nis)===r.nis&&String(x.semester)===r.semester);
    if(matches.length>1||matches.some(x=>x.id!==id||x.kelas!==r.kelas))throw Error("Identitas data lama perlu diperiksa: "+r.nis);
    const base=pending.get(id)||matches[0];
    if(base&&base.kelas!==r.kelas)throw Error("Kelas draft berbeda: "+r.nis);
    const diff=PakKomAcademic.compare(base?.deleted?{}:base?.scores,r.scores,mode==="semester"?"replace":mode);
    for(const c of diff.changes){if(c.type==="same"){same++;continue;}if(c.type==="changed")changed++;if(c.type==="added")added++;if(c.type==="removed")removed++;details.push(r.nis+" · "+c.key+" : "+(c.old??"—")+" → "+(c.value??"—"));}
    if(diff.dirty||base?.deleted)plan.push({id,nis:r.nis,nama:r.nama,kelas:r.kelas,semester:r.semester,scores:diff.scores});
  }
  if(mode==="semester"){
    const cls=rows[0].kelas,sem=rows[0].semester;
    if(rows.some(r=>r.kelas!==cls||r.semester!==sem))throw Error("Replace Semester membutuhkan satu kelas dan satu semester.");
    const all=new Map(published.map(r=>[r.id,r]));
    for(const [id,row] of pending)all.set(id,{...row,id});
    for(const [id,row] of all){
      if(row.kelas!==cls||String(row.semester)!==sem||seen.has(id)||row.deleted)continue;
      plan.push({id,nis:row.nis,nama:row.nama,kelas:cls,semester:sem,scores:{},deleted:true});
      removed+=Object.keys(row.scores||{}).length;
      details.push(row.nis+" · seluruh baris dihapus dari draft");
    }
  }
  if(generation!==academicPreviewGeneration)return;
  academicImportPlan={rows:plan,expected:new Map(drafts.docs.map(d=>[d.id,academicSnapshotKey(d)])),published:new Map(pub.docs.map(d=>[d.id,academicSnapshotKey(d)]))};
  $("gradePreview").textContent=same+" sama · "+changed+" berbeda · "+added+" baru · "+removed+" dihapus dari draft\n"+details.join("\n");
  $("saveGradeImportBtn").disabled=!plan.length;
}
$("downloadGradeTemplateBtn").onclick=async()=>{
 if(!isAdmin())return;
 const uid=currentUser.uid,btn=$("downloadGradeTemplateBtn");btn.disabled=true;
 try{
 const semester=$("gradeTemplateSemester").value;
 const roster=activeRoster().filter(x=>x.nis&&x.name&&x.kelas);
 if(!roster.length)throw Error("Daftar siswa belum tersedia.");
 const keys=scoreKeys(adminAcademicRows());
 if(!keys.length)throw Error("Belum ada mata pelajaran pada data nilai.");
 await ensureExcel();
 if(!isAdmin()||currentUser.uid!==uid)return;
 const data=[["NIS","Nama","Kelas","Semester",...keys],...roster.map(x=>[String(x.nis),x.name,x.kelas,semester,...keys.map(()=>null)])];
 const sheet=XLSX.utils.aoa_to_sheet(data);sheet["!cols"]=[{wch:18},{wch:36},{wch:12},{wch:12},...keys.map(k=>({wch:Math.max(15,k.length+2)}))];
 const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,sheet,"Nilai");XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([["Petunjuk"],["Isi nilai 0–100. Kosongkan nilai yang belum tersedia."],["Gunakan Update & Merge untuk mempertahankan nilai lama."],["Hapus baris siswa yang tidak ingin diimpor. Jangan ubah NIS."]]),"Petunjuk");
 XLSX.writeFile(wb,"Template_Nilai_Semester_"+semester+".xlsx");
 }catch(e){msg("gradeImportMessage",e.message,"error")}finally{btn.disabled=false}
};
$("gradeFile").addEventListener("change",async()=>{
  const generation=++academicPreviewGeneration;gradeImportRows=[];academicImportPlan=null;$("saveGradeImportBtn").disabled=true;
  const f=$("gradeFile").files[0];if(!f)return;
  try{
    const arr=await parseWorkbook(f);
    if(generation!==academicPreviewGeneration)return;
    gradeImportRows=arr.map(row=>{
      const m=keyMap(row),nis=String(m.nis||m.nisn||"").trim(),nama=String(m.nama||m.name||"").trim(),kelas=String(m.kelas||m.class||"").trim(),semester=String(m.semester||m.sem||"").trim();
      const scores={};let invalid=false;
      for(const k of Object.keys(row)){
        if(["nis","nisn","nama","name","kelas","class","semester","sem"].includes(k.trim().toLowerCase()))continue;
        const v=row[k];if(v===null||String(v).trim()==="")continue;
        const key=normalizeScoreKey(k),n=Number(v);
        if(!key||Object.hasOwn(scores,key)||!validScore(v)||n<0||n>100){invalid=true;continue;}
        scores[key]=n;
      }
      return {nis,nama,kelas,semester,scores,valid:!invalid&&!!(nis&&nama&&kelas&&semester&&Object.keys(scores).length)};
    });
    await previewAcademicImport();
  }catch(e){msg("gradeImportMessage",e.message,"error")}
});
$("gradeImportMode").addEventListener("change",()=>previewAcademicImport().catch(e=>msg("gradeImportMessage",e.message,"error")));
$("saveGradeImportBtn").addEventListener("click",async()=>{
  if(!isAdmin()||academicImportBusy||!academicImportPlan?.rows.length)return;
  const actor=currentUser.uid,snapshot=academicImportPlan,plan=snapshot.rows;
  if(plan.length>499)return msg("gradeImportMessage","Maksimum 499 baris per impor.","error");
  if(!confirm("Simpan "+plan.length+" perubahan sebagai draft? "+plan.filter(r=>r.deleted).length+" baris ditandai hapus. Nilai siswa tidak berubah."))return;
  $("saveGradeImportBtn").disabled=true;
  try{
    academicImportBusy=true;
    await db.runTransaction(async tx=>{
      const states=await Promise.all(plan.map(async row=>({row,draft:await tx.get(db.collection("academicDrafts").doc(row.id)),official:await tx.get(db.collection("records").doc(row.id))})));
      for(const x of states){
        if(academicSnapshotKey(x.draft)!==(snapshot.expected.get(x.row.id)??null)||academicSnapshotKey(x.official)!==(snapshot.published.get(x.row.id)??null))throw Error("Data berubah sejak preview. Muat ulang file.");
      }
      for(const {id,...row} of plan)tx.set(db.collection("academicDrafts").doc(id),{...row,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
    });academicImportPlan=null;academicPreviewRead=null;
    if(currentUser?.uid!==actor||!isAdmin())return;
    msg("gradeImportMessage",plan.length+" draft tersimpan. Belum dipublikasikan.","success");
    draftReadPending=null;try{await refreshAcademicDrafts()}catch(e){msg("gradeImportMessage","Draft tersimpan, sinkronisasi tampilan belum berhasil: "+e.message,"error")}
  }catch(e){academicPreviewRead=null;msg("gradeImportMessage",e.message,"error");academicImportPlan=null;$("saveGradeImportBtn").disabled=true}finally{academicImportBusy=false}
});

// Admin-only projection; official records remain the publication source.
function projectAcademicDrafts(official,drafts){
 const rows=new Map(official.map(r=>[r.id,r]));
 for(const d of drafts){
   if(d.deleted)rows.delete(d.id);
   else {const {deleted,updatedAt,...row}=d;rows.set(d.id,row);}
 }
 return [...rows.values()];
}
let adminDraftRows=[],adminDraftGeneration=0,adminDraftReady=false;
function adminAcademicRows(){return isAdmin()?projectAcademicDrafts(records,adminDraftRows):records;}
let academicPublishingBusy=false;
let draftReadPending=null;
function readDraftSnapshot(uid){
 if(draftReadPending?.uid===uid)return draftReadPending.promise;
 const entry={uid,promise:null};
 entry.promise=db.collection("academicDrafts").get({source:"server"}).finally(()=>{if(draftReadPending===entry)draftReadPending=null});
 draftReadPending=entry;return entry.promise;
}
async function refreshAcademicDrafts(){
 if(!isAdmin())return;
 const uid=currentUser.uid,generation=++adminDraftGeneration;adminDraftReady=false;
 if($('academicSyncStatus'))$('academicSyncStatus').textContent='Memverifikasi status draft…';
 if(Date.now()<quotaPauseUntil){if($('academicSyncStatus'))$('academicSyncStatus').textContent='Status draft belum terverifikasi — kuota Firestore';throw Error("Kuota Firestore terlampaui. Tunggu reset.");}
 let snap;try{snap=await readDraftSnapshot(uid);}catch(e){if(e.code==="resource-exhausted")quotaPauseUntil=Date.now()+300000;if(currentUser?.uid===uid&&generation===adminDraftGeneration&&$("academicSyncStatus"))$("academicSyncStatus").textContent="Status draft belum terverifikasi";throw e;}
 if(currentUser?.uid!==uid||!isAdmin()||generation!==adminDraftGeneration)return;
 adminDraftRows=snap.docs.map(d=>({...d.data(),id:d.id}));adminDraftReady=true;
 pageCache.clear();renderAdminAcademic();if(activePage==='adminDashboard')renderAdminDashboard();
 const groups=new Map();
 for(const d of snap.docs){const r=d.data(),key=JSON.stringify([r.kelas,r.semester]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(d);}
 $("academicDraftList").replaceChildren();
 for(const [key,docs] of groups){
   const [cls,sem]=JSON.parse(key),p=document.createElement("div");
   p.className="academic-version-card";
   const heading=document.createElement("strong");heading.textContent=cls+" · Semester "+sem;
   const meta=document.createElement("p");const roster=activeRoster().filter(r=>r.kelas===cls),official=records.filter(r=>r.kelas===cls&&String(r.semester)===String(sem)),pending=new Set(docs.map(d=>String(d.data().nis))),published=new Set(official.map(r=>String(r.nis)));meta.textContent="Terbit tanpa perubahan: "+roster.filter(r=>published.has(String(r.nis))&&!pending.has(String(r.nis))).length+" / "+roster.length+" · Draft: "+pending.size+" · Penghapusan: "+docs.filter(d=>d.data().deleted).length;
   const actions=document.createElement("div");actions.className="academic-version-actions";p.append(heading,meta,actions);
   const detail=document.createElement("details"),summary=document.createElement("summary");summary.textContent="Pilih siswa untuk publikasi";detail.append(summary);detail.open=true;
   const selected=new Set(),boxes=[];
   const allLabel=document.createElement("label"),allBox=document.createElement("input");allBox.type="checkbox";allLabel.append(allBox,document.createTextNode(" Pilih semua draft"));detail.append(allLabel);
   const selectedButton=document.createElement("button");selectedButton.type="button";selectedButton.className="btn primary compact";
   function syncSelection(){selectedButton.disabled=!selected.size;selectedButton.textContent="Publikasikan "+selected.size+" siswa terpilih";allBox.checked=selected.size===docs.length;allBox.indeterminate=selected.size>0&&selected.size<docs.length;}
   for(const d of docs){const row=d.data(),line=document.createElement("label"),box=document.createElement("input");line.style.cssText="display:flex;align-items:center;gap:8px;padding:8px 0";box.type="checkbox";boxes.push([box,d]);box.onchange=()=>{if(box.checked)selected.add(d.id);else selected.delete(d.id);syncSelection()};line.append(box,document.createTextNode(row.nis+" · "+row.nama+" · "+(row.deleted?"Hapus nilai":Object.keys(row.scores||{}).length+" mata pelajaran")));detail.append(line);}
   allBox.onchange=()=>{for(const [box,d] of boxes){box.checked=allBox.checked;if(box.checked)selected.add(d.id);else selected.delete(d.id);}syncSelection();};p.append(detail);
   async function execute(action){if(academicPublishingBusy)return;academicPublishingBusy=true;try{await action();draftReadPending=null;await refreshAcademicDrafts()}catch(e){msg("gradeImportMessage",e.message,"error")}finally{academicPublishingBusy=false;syncSelection()}}
   selectedButton.onclick=()=>execute(()=>publishAcademicDrafts(docs.filter(d=>selected.has(d.id)),cls,sem));actions.append(selectedButton);syncSelection();
   for(const [label,action] of [["Publikasikan seluruh draft",()=>publishAcademicDrafts(docs,cls,sem)],["Batalkan seluruh draft",()=>discardAcademicDrafts(docs)]]){
     const button=document.createElement("button");button.type="button";button.className="btn ghost compact";button.textContent=label;button.onclick=()=>execute(action);actions.append(button);
   }
   $("academicDraftList").append(p);
 }
 if(!groups.size)$("academicDraftList").textContent="Belum ada draft.";
}
function renderIndividualPublish(nis){
 const host=$("individualPublishRows");if(!host||!isAdmin())return;host.replaceChildren();
 if(!adminDraftReady){host.textContent="Status draft belum terverifikasi. Muat ulang data akademik.";return;}
 const official=records.filter(r=>String(r.nis)===String(nis)),drafts=adminDraftRows.filter(r=>String(r.nis)===String(nis));
 const semesters=[...new Set([...official,...drafts].map(r=>String(r.semester)))].sort((a,b)=>semesterRank(a)-semesterRank(b));
 for(const sem of semesters){const row=document.createElement("div"),draft=drafts.filter(r=>String(r.semester)===sem),hasOfficial=official.some(r=>String(r.semester)===sem);row.className="academic-version-card";const label=document.createElement("p");label.textContent=semesterLabel(sem)+" · "+(draft.length?(hasOfficial?"Perubahan belum terbit":"Draft"):"Terbit");row.append(label);
 if(draft.length){const button=document.createElement("button");button.type="button";button.className="btn primary compact";button.textContent="Publikasikan "+semesterLabel(sem);button.onclick=async()=>{if(academicPublishingBusy||!isAdmin())return;academicPublishingBusy=true;button.disabled=true;const uid=currentUser.uid;try{const snap=await readDraftSnapshot(uid);if(currentUser?.uid!==uid||!isAdmin())return;const docs=snap.docs.filter(d=>String(d.data().nis)===String(nis)&&String(d.data().semester)===sem);if(!docs.length)throw Error("Draft tidak tersedia. Muat ulang.");const cls=docs[0].data().kelas;await publishAcademicDrafts(docs,cls,sem);draftReadPending=null;await refreshAcademicDrafts();if(currentUser?.uid===uid)renderIndividualPublish(nis);}catch(e){alert(e.message)}finally{academicPublishingBusy=false;button.disabled=false}};row.append(button);}host.append(row);}
 if(!semesters.length)host.textContent="Belum ada nilai.";
}
function academicSnapshotKey(snap){
 function canonical(value){
   if(value===null||typeof value!=="object")return value;
   if(typeof value.toJSON==="function")return canonical(value.toJSON());
   if(Array.isArray(value))return value.map(canonical);
   return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
 }
 return snap.exists?JSON.stringify(canonical(snap.data())):null;
}
async function discardAcademicDrafts(docs){
 if(!isAdmin()||!confirm("Batalkan "+docs.length+" draft? Nilai resmi tidak berubah."))return;
 if(docs.length>500)throw Error("Terlalu banyak draft.");
 await db.runTransaction(async tx=>{
   const fresh=await Promise.all(docs.map(d=>tx.get(d.ref)));
   if(fresh.some((d,i)=>academicSnapshotKey(d)!==academicSnapshotKey(docs[i])))throw Error("Draft berubah. Muat ulang daftar.");
   fresh.forEach(d=>tx.delete(d.ref));
 });
 academicPreviewRead=null;
}
async function publishAcademicDrafts(docs,cls,sem){
 if(!isAdmin()||!docs.length||!confirm("Publikasikan "+docs.length+" perubahan untuk "+cls+" semester "+sem+"?\n"+docs.map(d=>String(d.data().nama||d.data().nis)).join(", ")))return;
 const actor=currentUser.uid;
 const guard=db.collection("academicControl").doc("publication");
 const guardBefore=await guard.get({source:"server"});
 const [recordSnap,summarySnap]=await Promise.all([db.collection("records").get({source:"server"}),db.collection("studentSummaries").get({source:"server"})]);
 const before=new Map(recordSnap.docs.map(d=>[d.id,{id:d.id,...d.data()}])),after=new Map(before);
 for(const d of docs){
   const row=d.data(),old=before.get(d.id);
   if(row.kelas!==cls||String(row.semester)!==String(sem)||old&&(old.kelas!==cls||String(old.semester)!==String(sem)||String(old.nis)!==String(row.nis)))throw Error("Identitas draft tidak cocok.");
   if(row.deleted)after.delete(d.id);else{const {deleted,updatedAt,...data}=row;after.set(d.id,{...data,id:d.id});}
 }
 const summariesAfterPublication=buildAcademicSummaries([...after.values()]);
 const oldSummaries=new Map(summarySnap.docs.map(d=>[d.id,d]));
 const changes=[];
 for(const [id,row] of summariesAfterPublication){const old=oldSummaries.get(id)?.data();if(!old||Object.keys(row).some(k=>row[k]!==old[k]))changes.push({id,row});}
 for(const [id] of oldSummaries)if(!summariesAfterPublication.has(id))changes.push({id,row:null});
 if(docs.length*3+changes.length+2>500)throw Error("Publikasi melebihi batas transaksi atomik. Tidak ada data diubah.");
 const version=db.collection("academicVersions").doc();
 await db.runTransaction(async tx=>{
   if(currentUser?.uid!==actor||!isAdmin())throw Error("Sesi akun berubah.");
   const guardNow=await tx.get(guard);
   if(academicSnapshotKey(guardNow)!==academicSnapshotKey(guardBefore))throw Error("Publikasi lain telah berlangsung. Muat ulang.");
   const refs=[...recordSnap.docs.map(d=>d.ref),...summarySnap.docs.map(d=>d.ref),...docs.map(d=>d.ref),...docs.filter(d=>!before.has(d.id)).map(d=>db.collection("records").doc(d.id)),...changes.filter(c=>!oldSummaries.has(c.id)).map(c=>db.collection("studentSummaries").doc(c.id))];
   const expected=[...recordSnap.docs,...summarySnap.docs,...docs];
   const fresh=await Promise.all(refs.map(ref=>tx.get(ref)));
   if(fresh.some((d,i)=>academicSnapshotKey(d)!==(i<expected.length?academicSnapshotKey(expected[i]):null)))throw Error("Data berubah. Muat ulang sebelum publikasi.");
   const stamp=firebase.firestore.FieldValue.serverTimestamp();
   for(const d of docs){
     const ref=db.collection("records").doc(d.id),old=before.get(d.id),next=after.get(d.id);
     tx.set(version.collection("rows").doc(d.id),{before:old||null,after:next||null});
     if(next){const {id,...row}=next;tx.set(ref,{...row,updatedAt:stamp});}else tx.delete(ref);
     tx.delete(d.ref);
   }
   for(const c of changes){const ref=db.collection("studentSummaries").doc(c.id);if(c.row)tx.set(ref,{...c.row,updatedAt:stamp});else tx.delete(ref);}
   tx.set(version,{kelas:cls,semester:sem,count:docs.length,actor,publishedAt:stamp});
   tx.set(guard,{version:version.id,updatedAt:stamp});
 });
 if(currentUser?.uid!==actor)return;
 academicPreviewRead=null;
 msg("gradeImportMessage","Nilai dan ringkasan berhasil dipublikasikan.","success");
 adminDraftRows=adminDraftRows.filter(r=>!docs.some(d=>d.id===r.id));
 records=[...after.values()];
 summaries=[...summariesAfterPublication].map(([id,row])=>({id,...row}));
 pageCache.clear();renderAdminAcademic();renderAdminDashboard();
}
function buildAcademicSummaries(rows){
 const byNis=new Map(),out=new Map();
 for(const r of rows){const n=String(r.nis);if(!byNis.has(n))byNis.set(n,[]);byNis.get(n).push(r);}
 const classes=new Map();for(const [n,rs] of byNis)classes.set(n,latestRecord(rs)?.kelas);
 for(const [nis,rs] of byNis){const cls=classes.get(nis);for(const r of rs){
 const cohort=[...byNis].filter(([n])=>classes.get(n)===cls).map(([,list])=>list.find(x=>String(x.semester)===String(r.semester))).filter(Boolean);
 const ranked=cohort.map(x=>({nis:String(x.nis),a:rowAvg(x)||0})).sort((a,b)=>b.a-a.a);
 const expected=activeRoster().filter(x=>x.kelas===cls).map(x=>String(x.nis));const complete=expected.length>0&&expected.every(n=>ranked.some(x=>x.nis===n));
 out.set(slug(nis)+"_"+slug(r.semester),{nis,nama:r.nama||"",kelas:cls,semester:r.semester,studentAverage:rowAvg(r),rank:complete?(ranked.findIndex(x=>x.nis===nis)+1||null):null,classSize:ranked.length,cohortMode:"current_class"});
 }}
 return out;
}
async function refreshAcademicHistory(){
 if(!isAdmin())return;
 const snap=await db.collection("academicVersions").orderBy("publishedAt","desc").limit(30).get({source:"server"});
 const el=$("academicHistoryList");el.replaceChildren();
 for(const d of snap.docs){
   const v=d.data(),p=document.createElement("div"),b=document.createElement("button");
   p.className="academic-version-card";p.textContent=v.kelas+" · Semester "+v.semester+" · "+v.count+" perubahan · "+(v.publishedAt?.toDate().toLocaleString("id-ID")||"");
   b.type="button";b.className="btn ghost compact";b.textContent="Lihat perubahan";
   b.onclick=async()=>{try{
     const rows=await d.ref.collection("rows").get({source:"server"});
     const lines=[];
     for(const row of rows.docs){const {before,after}=row.data();const a=before?.scores||{},z=after?.scores||{};for(const k of new Set([...Object.keys(a),...Object.keys(z)])){if(a[k]!==z[k])lines.push((after?.nis||before?.nis||row.id)+" · "+k+" : "+(a[k]??"—")+" → "+(z[k]??"—"));}}
     const pre=document.createElement("pre");pre.style.whiteSpace="pre-wrap";pre.textContent=lines.join("\n")||"Tidak ada perubahan nilai.";p.append(pre);b.disabled=true;
   }catch(e){msg("gradeImportMessage",e.message,"error")}};
   const rollback=document.createElement("button");rollback.type="button";rollback.className="btn ghost compact";rollback.textContent="Siapkan pemulihan";
   rollback.onclick=async()=>{if(academicPublishingBusy)return;academicPublishingBusy=true;rollback.disabled=true;try{
     if(!confirm("Siapkan draft pemulihan versi ini? Nilai resmi tidak langsung berubah."))return;
     const rows=await d.ref.collection("rows").get({source:"server"});
     if(rows.empty||rows.size>499)throw Error("Jumlah backup tidak didukung.");
     await db.runTransaction(async tx=>{
       const refs=rows.docs.map(row=>({row,official:db.collection("records").doc(row.id),draft:db.collection("academicDrafts").doc(row.id)}));
       const states=await Promise.all(refs.map(async x=>({ ...x,current:await tx.get(x.official),pending:await tx.get(x.draft)})));
       for(const x of states){
         const {before,after}=x.row.data(),current=x.current.exists?x.current.data():null;
         const canonical=r=>r?JSON.stringify([String(r.nis),r.nama,r.kelas,String(r.semester),Object.entries(r.scores||{}).sort(([a],[b])=>a.localeCompare(b))]):null;
         if(x.pending.exists||canonical(current)!==canonical(after))throw Error("Nilai telah berubah atau memiliki draft: "+x.row.id);
         const base=before||after;if(!base||base.kelas!==v.kelas||String(base.semester)!==String(v.semester))throw Error("Identitas backup tidak cocok.");
         tx.set(x.draft,{nis:base.nis,nama:base.nama,kelas:base.kelas,semester:base.semester,scores:before?.scores||{},deleted:!before,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
       }
     });
     msg("gradeImportMessage","Draft pemulihan siap diperiksa dan dipublikasikan.","success");draftReadPending=null;await refreshAcademicDrafts();
   }catch(e){msg("gradeImportMessage",e.message,"error")}finally{academicPublishingBusy=false;rollback.disabled=false}};
   p.append(b,rollback);el.append(p);
 }
 if(snap.empty)el.textContent="Belum ada riwayat publikasi.";
}
$("refreshAcademicHistoryBtn").onclick=()=>refreshAcademicHistory().catch(e=>msg("gradeImportMessage",e.message,"error"));
$("refreshAcademicDraftsBtn").onclick=()=>refreshAcademicDrafts().catch(e=>msg("gradeImportMessage",e.message,"error"));

let editingGradeId=null,editingGradeBase=null,editingGradeDraftKey=null;

$("academicTableBody").addEventListener("click",async e=>{
  const edit=e.target.closest("[data-grade-edit]");
  const del=e.target.closest("[data-grade-delete]");
  if(edit){
    const r=adminAcademicRows().find(x=>x.id===edit.dataset.gradeEdit);
    if(!r)return;
    if(!isAdmin())return;
    const draft=await db.collection("academicDrafts").doc(r.id).get({source:"server"}).catch(err=>{alert(err.message);return null});
    if(!draft)return;
    if(draft.exists&&draft.data().deleted)return alert("Baris ditandai hapus. Batalkan draft terlebih dahulu.");
    editingGradeId=r.id;editingGradeBase=draft.exists?draft.data():r;editingGradeDraftKey=academicSnapshotKey(draft);
    $("gradeEditTitle").textContent=`Edit Nilai · ${r.nama||r.nis}`;
    $("gradeEditMeta").textContent=`NIS ${r.nis} · ${r.kelas} · Semester ${r.semester}`;
    const keys=Object.keys(editingGradeBase.scores||{}).sort(compareSubjects);
    $("gradeEditFields").innerHTML=keys.map(k=>`<label>${esc(subjectLabel(k))}<input type="number" min="0" max="100" step="0.01" data-grade-key="${esc(k)}" value="${esc(editingGradeBase.scores[k])}"></label>`).join("")||'<div class="muted">Tidak ada nilai mapel.</div>';
    $("gradeEditMessage").textContent="";
    $("gradeEditModal").classList.remove("hidden");
    return;
  }
  if(del){
    const r=adminAcademicRows().find(x=>x.id===del.dataset.gradeDelete);
    if(!r)return;
    if(!confirm(`Hapus nilai ${r.nama||r.nis} untuk Semester ${r.semester}?\\n\\nAkun siswa dan semester lainnya tidak akan dihapus.`))return;
    try{
      if(!isAdmin())return;
      const ref=db.collection("academicDrafts").doc(r.id);
      await db.runTransaction(async tx=>{const d=await tx.get(ref);const base=d.exists?d.data():r;tx.set(ref,{nis:base.nis,nama:base.nama,kelas:base.kelas,semester:base.semester,scores:{},deleted:true,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});});
      academicPreviewRead=null;
      alert("Penghapusan disimpan sebagai draft. Nilai resmi belum berubah.");
      draftReadPending=null;try{await refreshAcademicDrafts()}catch(e){alert("Draft tersimpan, sinkronisasi belum berhasil: "+e.message)}
    }catch(err){alert("Gagal menghapus nilai: "+err.message)}
  }
});

$("closeGradeEditBtn").addEventListener("click",()=>$("gradeEditModal").classList.add("hidden"));
$("saveGradeEditBtn").addEventListener("click",async()=>{
  const r=adminAcademicRows().find(x=>x.id===editingGradeId);if(!r)return;
  if(!isAdmin()||!editingGradeBase)return;
  const scores={...editingGradeBase.scores};let invalid=false;
  $("gradeEditFields").querySelectorAll("[data-grade-key]").forEach(inp=>{
    const n=Number(inp.value);if(!inp.value.trim()||!Number.isFinite(n)||n<0||n>100){invalid=true;return;}scores[inp.dataset.gradeKey]=n;
  });
  if(invalid)return msg("gradeEditMessage","Nilai wajib 0–100.","error");
  if(!PakKomAcademic.compare(editingGradeBase.scores,scores).dirty)return msg("gradeEditMessage","Tidak ada perubahan.");
  $("saveGradeEditBtn").disabled=true;
  try{
    const ref=db.collection("academicDrafts").doc(r.id),base=editingGradeBase;
    await db.runTransaction(async tx=>{const d=await tx.get(ref);if(academicSnapshotKey(d)!==editingGradeDraftKey)throw Error("Draft berubah. Buka ulang editor.");tx.set(ref,{nis:base.nis,nama:base.nama,kelas:base.kelas,semester:base.semester,scores,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});});
    academicPreviewRead=null;
    alert("Revisi tersimpan sebagai draft. Nilai resmi belum berubah.");
    $("gradeEditModal").classList.add("hidden");
    draftReadPending=null;try{await refreshAcademicDrafts()}catch(e){alert("Draft tersimpan, sinkronisasi belum berhasil: "+e.message)}
  }catch(err){msg("gradeEditMessage","Gagal menyimpan: "+err.message,"error")}
  finally{$("saveGradeEditBtn").disabled=false}
});

async function rebuildSummaries(){
  if(!isAdmin())return;
  const byNis=new Map();records.forEach(r=>{const n=String(r.nis);if(!byNis.has(n))byNis.set(n,[]);byNis.get(n).push(r)});
  const currentClass=new Map();byNis.forEach((rs,n)=>{const l=latestRecord(rs);if(l?.kelas)currentClass.set(n,l.kelas)});
  const existing=await db.collection("studentSummaries").get();let del=db.batch();existing.docs.forEach(d=>del.delete(d.ref));if(existing.docs.length)await del.commit();
  let batch=db.batch(),count=0;
  for(const [nis,rs] of byNis){
    const cls=currentClass.get(nis);const peers=[...currentClass.entries()].filter(([,c])=>c===cls).map(([n])=>n);
    for(const r of rs){
      const cohort=peers.map(p=>(byNis.get(p)||[]).find(x=>String(x.semester)===String(r.semester))).filter(Boolean);
      const ranked=cohort.map(x=>({nis:String(x.nis),a:rowAvg(x)||0})).sort((a,b)=>b.a-a.a);
      const rank=ranked.findIndex(x=>x.nis===String(nis))+1;
      const id=`${slug(nis)}_${slug(r.semester)}`;
      batch.set(db.collection("studentSummaries").doc(id),{nis,nama:r.nama||"",kelas:cls,semester:r.semester,studentAverage:rowAvg(r),rank:rank||null,classSize:ranked.length,cohortMode:"current_class",updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});
      count++;if(count>=400){await batch.commit();batch=db.batch();count=0}
    }
  }
  if(count)await batch.commit();
}

/* ATTENDANCE SHARED */
function activeRoster(){
  if(classRoster.length)return [...classRoster].sort((a,b)=>(a.name||"").localeCompare(b.name||""));
  return studentProfiles().map(u=>({nis:String(u.nis||""),name:u.name||"",kelas:u.kelas||""})).filter(x=>x.nis).sort((a,b)=>a.name.localeCompare(b.name));
}

function attendancePriority(r){
  if(r?.source==="Pengajuan") return 30;
  if(r?.source==="Manual") return 20;
  if(r?.source==="Petugas Siswa") return 15;
  if(r?.source==="Upload") return 10;
  return 1;
}

function indexAttendance(rows=attendance){
  const cached=attendanceIndex.get(rows);if(cached)return cached;
  const map=new Map();
  rows.forEach(r=>{
    if(!r?.nis || !r?.date) return;
    const key=`${String(r.nis)}__${String(r.date)}`;
    const old=map.get(key);
    if(!old || attendancePriority(r)>attendancePriority(old) || (attendancePriority(r)===attendancePriority(old) && (stamp(r)>stamp(old) || (stamp(r)===stamp(old) && String(r.id)>String(old.id))))){
      map.set(key,r);
    }
  });
  const final=[...map.values()],byNis=new Map(),byDate=new Map();
  for(const row of final){for(const [index,key] of [[byNis,String(row.nis)],[byDate,row.date]]){if(!index.has(key))index.set(key,[]);index.get(key).push(row);}}
  const result={final,byNis,byDate,map};attendanceIndex.set(rows,result);return result;
}
function finalAttendanceRows(rows=attendance){return indexAttendance(rows).final;}
function attendanceForNis(nis,rows=attendance){return indexAttendance(rows).byNis.get(String(nis))||[];}
function attendanceForDate(date,rows=attendance){return indexAttendance(rows).byDate.get(date)||[];}
function attendanceLookup(nis,date,rows=attendance){return indexAttendance(rows).map.get(`${String(nis)}__${String(date)}`);}

function attendanceStats(rows){
  const finalRows=finalAttendanceRows(rows);
  const hadir=finalRows.filter(x=>x.status==="Hadir").length;
  const sakit=finalRows.filter(x=>x.status==="Sakit").length;
  const izin=finalRows.filter(x=>x.status==="Izin").length;
  const alpa=finalRows.filter(x=>x.status==="Alpa").length;
  const total=hadir+sakit+izin+alpa;
  const percentage=total?Math.round((hadir/total)*100):0;
  return {rows:finalRows,hadir,sakit,izin,alpa,total,percentage};
}

function attendanceRowsForMonth(rows,month){
  return finalAttendanceRows(rows).filter(x=>String(x.date||"").startsWith(month));
}

function monthLabel(month){
  if(!month)return "";
  const [y,m]=month.split("-").map(Number);
  if(!y||!m)return month;
  return new Intl.DateTimeFormat("id-ID",{month:"long",year:"numeric"}).format(new Date(y,m-1,1));
}

function recordForAttendance(nis,date){return attendanceLookup(nis,date)}
function attendanceRowHtml(s,date,helper=false){
  const old=helper?attendanceLookup(s.nis,date,helperRows):recordForAttendance(s.nis,date);

  // For student attendance helper:
  // only approved Izin/Sakit is allowed to prefill.
  // Everything else starts fresh as Hadir for today's entry.
  const approvedLeave=helper
    && old?.source==="Pengajuan"
    && (old?.status==="Izin" || old?.status==="Sakit");

  const locked=approvedLeave||(helper&&old?.source==="Manual");
  const rawStatus=helper&&!locked&&!["Hadir","Alpa"].includes(old?.status)?"Hadir":(old?.status||"Hadir");
  const status=rawStatus;

  const choices=helper?["Hadir","Alpa"]:["Hadir","Sakit","Izin","Alpa"];
  const label=x=>helper&&x==="Alpa"?"Tidak Hadir":x;

  const helperNote=approvedLeave
    ? ` · ${rawStatus} sudah disetujui admin · status terkunci`
    : helper
      ? " · belum diisi hari ini · default Hadir"
      : "";

  if(helper)return `<div class="att-row ${locked?"approved-lock":""}" data-nis="${esc(s.nis)}" data-status="${esc(status)}" data-locked="${locked?1:0}"><div><b>${esc(s.name||s.nis)}</b><small>${locked?"Status dari admin · terkunci":"NIS "+esc(s.nis)}</small></div><span class="status-pill">${esc(status)}</span>${locked?'<span aria-label="Terkunci">🔒</span>':`<input class="absent-check" type="checkbox" aria-label="Tidak hadir ${esc(s.name||s.nis)}" ${status==="Alpa"?"checked":""}>`}</div>`;
  const shownStatus=approvedLeave
    ? `${rawStatus} · Disetujui Admin`
    : (helper?label(status):status);

  return `<div class="att-row ${locked?"locked approved-lock":""}"
      data-nis="${esc(s.nis)}"
      data-status="${esc(status)}"
      data-locked="${locked?"1":"0"}">
    <div>
      <b>${esc(s.name||s.nama||"-")}</b>
      <small>NIS ${esc(s.nis)}${esc(helperNote)}</small>
      <div class="status-picker">
        ${choices.map(x=>`<button type="button" data-status-pick="${x}" data-status-label="${label(x)}">${x[0]}</button>`).join("")}
      </div>
    </div>
    <span class="status-pill">${esc(shownStatus)}</span>${old?`<input type="checkbox" data-delete-select aria-label="Pilih hapus ${esc(s.name||s.nis)}" value="${esc(s.nis)}">`:""}
  </div>`;
}
function bindAttendanceList(id,onChange){
  $(id).onclick=e=>{
    if($(id).classList.contains("delete-mode")||e.target.closest("label")||e.target.matches("[data-delete-select]"))return;const row=e.target.closest(".att-row");if(!row||row.dataset.locked==="1")return;
    const pick=e.target.closest("[data-status-pick]");
    if(pick){e.stopPropagation();row.dataset.status=pick.dataset.statusPick;row.querySelector(".status-pill").textContent=pick.dataset.statusLabel||pick.dataset.statusPick;onChange?.();return}
    
  };
}
bindAttendanceList("attendanceList",updateAttendanceCounts);
$("helperAttendanceList").addEventListener("change",e=>{if(!e.target.matches(".absent-check"))return;const row=e.target.closest(".att-row");row.dataset.status=e.target.checked?"Alpa":"Hadir";row.querySelector(".status-pill").textContent=row.dataset.status;});

function updateAttendanceCounts(){
  const vals=[...$("attendanceList").querySelectorAll(".att-row")].map(r=>r.dataset.status);
  $("countH").textContent=vals.filter(x=>x==="Hadir").length;$("countS").textContent=vals.filter(x=>x==="Sakit").length;$("countI").textContent=vals.filter(x=>x==="Izin").length;$("countA").textContent=vals.filter(x=>x==="Alpa").length;
}
async function refreshAttendanceViews(messageId="",successText="",dates=null,refreshLeaves=true){
  // Keep historical rows; refresh only affected dates when known.
  if(dates&&dates.length){const uid=currentUser.uid;const unique=[...new Set(dates)];const parts=await Promise.all(unique.map(d=>fetchCollection("attendance",db.collection("attendance").where("date","==",d))));if(currentUser?.uid!==uid)throw Error("Sesi berubah");attendance=attendance.filter(r=>!unique.includes(r.date)).concat(parts.flat());if(refreshLeaves)await loadRoleData(["leaveRequests"]);}else await loadRoleData(refreshLeaves?["attendance","leaveRequests"]:["attendance"]);
  pageCache.clear();
  renderAttendanceToday();
  renderLeaveRequestsAdmin();
  renderRecap();
  renderAdminDashboard();
  if(messageId && successText)msg(messageId,successText,"success");
}

function renderAdminAttendance(){
  if(!$("attendanceDate").value)$("attendanceDate").value=today();
  if(!$("recapMonth").value)$("recapMonth").value=today().slice(0,7);
  renderAttendanceTab();
}
$("attendanceDate").addEventListener("change",renderAttendanceToday);

let attendanceDeleting=false;
function leaveCovers(r,d){return r.startDate<=d&&(r.endDate||r.startDate)>=d&&!(r.excludedDates||[]).includes(d);}
async function removeAttendance({dates=[],nis=null,requestId=null,holiday=null}){
 if(!isAdmin()||attendanceDeleting)return false;
 attendanceDeleting=true; const uid=currentUser.uid;
 try{
  const reqRef=requestId?db.collection('leaveRequests').doc(requestId):null;
  const [a,l]=await Promise.all([requestId?db.collection('attendance').where('leaveRequestId','==',requestId).get({source:'server'}):Promise.all([...new Set(dates)].map(d=>db.collection('attendance').where('date','==',d).get({source:'server'}))).then(q=>({docs:q.flatMap(x=>x.docs)})),requestId?reqRef.get({source:'server'}).then(d=>({docs:d.exists?[d]:[]})):db.collection('leaveRequests').where('startDate','<=',[...dates].sort().pop()).get({source:'server'})]);
  const requests=l.docs.map(x=>({id:x.id,...x.data()}));
  const req=requestId?requests.find(x=>x.id===requestId):null;
  if(requestId&&!req)throw Error('Pengajuan sudah tidak tersedia');
  const selected=new Set(dates), students=nis?new Set(nis.map(String)):null;
  const matches=r=>!students||students.has(String(r.nis));
  const rows=a.docs.filter(x=>{const r=x.data();return req?r.source==='Pengajuan'&&r.leaveRequestId===req.id:selected.has(r.date)&&matches(r);});
  const changes=[];
  for(const r of requests){
   if(req){if(r.id===req.id)changes.push({r,remove:true});continue;}
   if(!matches(r)||!['Menunggu','Disetujui'].includes(r.status))continue;
   const cut=dates.filter(d=>leaveCovers(r,d));if(!cut.length)continue;
   const excluded=[...new Set([...(r.excludedDates||[]),...cut])].sort();
   const remaining=dateRange(r.startDate,r.endDate).some(d=>!excluded.includes(d));
   changes.push({r,remove:!remaining,excluded});
  }
  if(!rows.length&&!changes.length&&!holiday){alert('Tidak ada data tersimpan untuk pilihan ini.');return false;}
  if(!confirm(`${req?'Hapus pengajuan ini':'Hapus kehadiran '+dates.join(', ')}?\n${rows.length} dokumen kehadiran dan ${changes.length} pengajuan terdampak. Tanggal lain tetap dipertahankan. Penghapusan tidak dapat dibatalkan.`))return false;
  if(!isAdmin()||currentUser.uid!==uid)throw Error('Sesi berubah');
  if(rows.length+changes.length+(holiday?dates.length:0)+1>500)throw Error('Terlalu banyak data. Pilih rentang lebih pendek.');
  const batch=db.batch();
  rows.forEach(x=>batch.delete(x.ref));
  changes.forEach(({r,remove,excluded})=>{const ref=db.collection('leaveRequests').doc(r.id);if(remove)batch.delete(ref);else batch.update(ref,{excludedDates:excluded,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});});
  if(holiday)dates.forEach(d=>batch.set(db.collection('schoolDays').doc(d),holiday));
  batch.set(db.collection('auditLog').doc(),{actor:uid,action:'Hapus kehadiran/pengajuan',date:dates.join(', ')||req.startDate,nis:students?[...students].join(', '):req?String(req.nis):'Semua',before:`${rows.length} kehadiran, ${changes.length} pengajuan`,after:'Dihapus/dikoreksi',at:firebase.firestore.FieldValue.serverTimestamp()});
  await batch.commit();
  try{if(holiday)await loadCalendar();await refreshAttendanceViews('attendanceSaveMessage','Penghapusan berhasil. Rekap diperbarui.',req?dateRange(req.startDate,req.endDate):dates);}catch(e){alert('Penghapusan berhasil, tetapi refresh gagal. Muat ulang aplikasi.');}
  return true;
 }catch(e){alert('Gagal menghapus: '+e.message);return false;}finally{attendanceDeleting=false;}
}
$('deleteDayBtn').onclick=()=>removeAttendance({dates:[$('attendanceDate').value||today()]});
$('deleteSelectedBtn').onclick=()=>{const nis=[...$('attendanceList').querySelectorAll('[data-delete-select]:checked')].map(x=>x.value);if(!nis.length)return alert('Centang siswa terlebih dahulu.');return removeAttendance({dates:[$('attendanceDate').value||today()],nis});};
$('attendanceList').addEventListener('click',e=>{if(e.target.matches('[data-delete-select]'))e.stopPropagation();},true);

function setAttDeleteMode(on){$('attendanceList').classList.toggle('delete-mode',on);$('attDeleteActions').classList.toggle('hidden',!on);$('saveAttendanceBtn').disabled=on;$('attDeleteMode').textContent=on?'Batal hapus':'Mode hapus';if(!on)$('attendanceList').querySelectorAll('[data-delete-select]').forEach(x=>x.checked=false);}
$('attDeleteMode').onclick=()=>setAttDeleteMode(!$('attendanceList').classList.contains('delete-mode'));
function renderAttendanceToday(){
  const d=$("attendanceDate").value||today(),list=activeRoster();
  $("attendanceSavedBanner").classList.toggle("hidden",attendanceForDate(d).length===0);
  $("attendanceActual").textContent=`${attendanceForDate(d).length} data tersimpan · ${calendarStatus(d).kind==="active"?"Hari masuk":"Libur"}. Ringkasan H/S/I/A adalah isian, bukan jumlah tersimpan.`;
  $("attendanceList").innerHTML=list.map(s=>attendanceRowHtml(s,d,false)).join("")||'<div class="muted">Belum ada daftar siswa.</div>';setAttDeleteMode(false);$("attDeleteMode").disabled=!attendanceForDate(d).length;updateAttendanceCounts();
}
$("saveAttendanceBtn").addEventListener("click",async()=>{
  if(!isAdmin()||attendanceDeleting||$("attendanceList").classList.contains("delete-mode"))return;
  if(!calendarReady||calendarStatus($("attendanceDate").value||today()).kind!=="active")return alert("Tanggal libur atau kalender belum terverifikasi. Atur tanggal masuk terlebih dahulu.");
  const d=$("attendanceDate").value||today();
  const rows=[...$("attendanceList").querySelectorAll(".att-row")];
  const roster=activeRoster();
  msg("attendanceSaveMessage","Menyimpan koreksi dan menyelaraskan rekap…");
  const button=$("saveAttendanceBtn"),uid=currentUser.uid;if(button.disabled)return;button.disabled=true;
  let committed=false;
  try{
    if(Date.now()<quotaPauseUntil)throw Error("Kuota Firestore terlampaui. Tunggu reset.");
    const fresh=await fetchCollection("attendance",db.collection("attendance").where("date","==",d));
    if(currentUser?.uid!==uid||!isAdmin()||$("attendanceDate").value!==d)throw Error("Sesi atau tanggal berubah.");
    attendance=attendance.filter(x=>x.date!==d).concat(fresh);
    let batch=db.batch(),count=0;
    rows.forEach(row=>{
      const nis=row.dataset.nis;
      const s=roster.find(x=>String(x.nis)===nis);
      const canonicalId=attendanceId(nis,d);
      const old=recordForAttendance(nis,d);

      const duplicates=duplicateAttendanceDocs(nis,d,canonicalId);
      if(old?.id===canonicalId&&old.source==="Manual"&&old.status===(row.dataset.status||"Hadir")&&old.name===(s?.name||"")&&old.kelas===(s?.kelas||"")&&!duplicates.length)return;
      duplicates.forEach(x=>batch.delete(db.collection("attendance").doc(x.id)));

      batch.set(db.collection("attendance").doc(canonicalId),{
        nis,
        name:s?.name||"",
        kelas:s?.kelas||"",
        date:d,
        status:row.dataset.status||"Hadir",
        note:old?.note||"",
        source:"Manual",
        correctedBy:currentUser.uid,
        updatedAt:firebase.firestore.FieldValue.serverTimestamp()
      });
      if(old?.status!==row.dataset.status) batch.set(db.collection("auditLog").doc(),{actor:currentUser.uid,action:"Koreksi kehadiran",nis,date:d,before:old?.status||"Belum tercatat",after:row.dataset.status,at:firebase.firestore.FieldValue.serverTimestamp()});
      count++;
    });
    if(!count){msg("attendanceSaveMessage","Tidak ada perubahan. Tidak ada penulisan Firestore.","success");return;}
    await batch.commit();committed=true;
    await refreshAttendanceViews("attendanceSaveMessage",`${count} siswa disimpan. Input, rekap, dan data siswa sudah diselaraskan.`,[d],false);
  }catch(e){
    if(currentUser?.uid===uid)msg("attendanceSaveMessage",committed?"Kehadiran tersimpan, refresh gagal: "+e.message:"Gagal menyimpan: "+e.message,"error");
  }finally{button.disabled=false}
});
function renderLeaveRequestsAdmin(){
  const rows=[...leaveRequests].sort((a,b)=>String(b.createdAt||"").localeCompare(String(a.createdAt||"")));
  const pending=rows.filter(x=>x.status==="Menunggu").length;$("requestBadge").textContent=pending;$("requestBadge").classList.toggle("hidden",!pending);
  $("leaveRequestList").innerHTML=rows.map(x=>`<div class="request-row"><div><b>${esc(x.name||x.nis)} · ${esc(x.type)}</b><small>${esc(x.startDate)}${x.endDate&&x.endDate!==x.startDate?" s.d. "+esc(x.endDate):""} · ${esc(x.note||"Tanpa keterangan")}</small>${x.attachmentUrl?`<a class="evidence-link" href="${esc(x.attachmentUrl)}" target="_blank" rel="noopener">📎 Lihat Bukti</a>`:""}</div><div class="request-actions">${x.status==="Menunggu"?`<button class="btn primary compact" data-approve="${x.id}">Setujui</button><button class="btn ghost compact" data-reject="${x.id}">Tolak</button>`:`<span class="chip">${esc(x.status)}</span>`}<button class="btn ghost compact" data-remove-request="${esc(x.id)}">Hapus</button>${x.excludedDates?.length?`<small>Dikecualikan: ${esc(x.excludedDates.join(", "))}</small>`:""}</div></div>`).join("")||'<div class="muted">Belum ada pengajuan.</div>';
}
$("leaveRequestList").addEventListener("click",async e=>{
  const remove=e.target.closest("[data-remove-request]");if(remove)return removeAttendance({requestId:remove.dataset.removeRequest});
  if(!isAdmin()||attendanceDeleting)return;
  const approve=e.target.closest("[data-approve]"),reject=e.target.closest("[data-reject]");if(!approve&&!reject)return;
  const id=(approve||reject).dataset.approve||(approve||reject).dataset.reject;const req=leaveRequests.find(x=>x.id===id);if(!req)return;
  try{
    if(approve){await approveLeave(req)}else await db.collection("leaveRequests").doc(id).update({status:"Ditolak",updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
    await refreshAttendanceViews();
  }catch(err){alert("Gagal memproses pengajuan: "+err.message)}
});
function dateRange(start,end){const arr=[],a=new Date(start+"T00:00:00Z"),b=new Date((end||start)+"T00:00:00Z");for(let d=new Date(a);d<=b;d.setUTCDate(d.getUTCDate()+1))arr.push(d.toISOString().slice(0,10));return arr}
async function approveLeave(req){
  const batch=db.batch();

  if(!calendarReady)throw Error("Kalender belum terverifikasi");
  const days=dateRange(req.startDate,req.endDate).filter(d=>leaveCovers(req,d)&&calendarStatus(d).kind==="active");
  if(!days.length)throw Error("Tidak ada hari masuk dalam pengajuan");
  for(const d of days){
    const canonicalId=attendanceId(req.nis,d);

    // Bersihkan dokumen duplikat lama pada siswa + tanggal yang sama.
    attendance
      .filter(x=>String(x.nis)===String(req.nis) && x.date===d && x.id!==canonicalId)
      .forEach(x=>batch.delete(db.collection("attendance").doc(x.id)));

    // Status dari pengajuan menjadi status final untuk tanggal tersebut.
    batch.set(
      db.collection("attendance").doc(canonicalId),
      {
        nis:String(req.nis),
        name:req.name||"",
        kelas:req.kelas||"",
        date:d,
        status:req.type,
        // Private reason remains in leaveRequests (admin and owner only).
        note:"",
        source:"Pengajuan",
        leaveRequestId:req.id,
        updatedAt:firebase.firestore.FieldValue.serverTimestamp()
      },
      {merge:true}
    );
  }

  batch.update(
    db.collection("leaveRequests").doc(req.id),
    {
      status:"Disetujui",
      updatedAt:firebase.firestore.FieldValue.serverTimestamp()
    }
  );

  await batch.commit();
}
$("recapMonth").addEventListener("change",renderRecap);
$("recapMode").addEventListener("change",()=>{
  const custom=$("recapMode").value==="custom";
  $("recapMonth").classList.toggle("hidden",custom);
  $("recapCustomRange").classList.toggle("hidden",!custom);
  if(custom){
    if(!$("recapEndDate").value)$("recapEndDate").value=today();
    if(!$("recapStartDate").value){
      const d=new Date();d.setDate(d.getDate()-29);
      $("recapStartDate").value=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
    }
  }
  renderRecap();
});
$("recapStartDate").addEventListener("change",renderRecap);
$("recapEndDate").addEventListener("change",renderRecap);
function recapPeriod(){
  const mode=$("recapMode").value||"month";
  if(mode==="custom"){
    const start=$("recapStartDate").value;
    const end=$("recapEndDate").value;
    return {mode,start,end,valid:Boolean(start&&end&&start<=end)};
  }
  const month=$("recapMonth").value||today().slice(0,7);
  return {mode,month,valid:true};
}

let recapGeneration=0;
let recapPending=new Map();
async function ensureRecapPeriod(p){
 if(adminHistoryReady)return;
 const uid=currentUser.uid,start=p.mode==="custom"?p.start:p.month+"-01",end=p.mode==="custom"?p.end:p.month+"-31";
 const key=JSON.stringify([uid,start,end]);
 if(recapPending.has(key))return recapPending.get(key);
 const pending=(async()=>{
  const rows=await fetchCollection("attendance",db.collection("attendance").where("date",">=",start).where("date","<=",end));
  if(currentUser?.uid!==uid||!isAdmin())throw Error("Sesi berubah.");
  if(!adminHistoryReady)attendance=attendance.filter(r=>r.date<start||r.date>end).concat(rows);
 })();
 recapPending.set(key,pending);
 try{await pending}finally{if(recapPending.get(key)===pending)recapPending.delete(key);}
}
async function renderRecap(){
  const period=recapPeriod(),roster=activeRoster(),generation=++recapGeneration,uid=currentUser?.uid;

  if(period.mode==="custom"&&!period.valid){
    $("recapPeriodLabel").textContent="Pilih tanggal mulai dan tanggal akhir yang valid.";
    $("recapBody").innerHTML='<tr><td colspan="8">Periode belum lengkap.</td></tr>';
    return;
  }

  if(!adminHistoryReady){
    if(activePage!=="adminAttendance"||subPage!=="recap")return;
    $("recapBody").innerHTML='<tr><td colspan="8">Memuat periode…</td></tr>';
    try{await ensureRecapPeriod(period)}catch(e){if(generation===recapGeneration&&currentUser?.uid===uid)$("recapBody").textContent="Gagal memuat rekap: "+e.message;return;}
    if(generation!==recapGeneration||currentUser?.uid!==uid||activePage!=="adminAttendance"||subPage!=="recap")return;
  }
  $("recapPeriodLabel").textContent=period.mode==="custom"
    ? `Periode ${period.start} s.d. ${period.end}`
    : `Bulan ${monthLabel(period.month)}`;

  $("recapBody").innerHTML=roster.map(s=>{
    const studentRows=attendanceForNis(s.nis);
    const selected=period.mode==="custom"
      ? studentRows.filter(x=>x.date>=period.start&&x.date<=period.end)
      : attendanceRowsForMonth(studentRows,period.month);
    const stat=attendanceStats(selected);
    return `<tr>
      <td>${esc(s.nis)}</td><td>${esc(s.name)}</td>
      <td>${stat.hadir}</td><td>${stat.sakit}</td><td>${stat.izin}</td><td>${stat.alpa}</td>
      <td>${stat.total}</td><td>${stat.percentage}%</td>
    </tr>`;
  }).join("")||'<tr><td colspan="8">Belum ada data.</td></tr>';
}

/* ATTENDANCE IMPORT */
$("attendanceFile").addEventListener("change",async()=>{
  attendanceImportRows=[];const f=$("attendanceFile").files[0],month=$("attendanceUploadMonth").value;
  if(!f||!month)return msg("attendanceImportMessage","Pilih bulan dan file terlebih dahulu.","error");
  try{
    const arr=await parseWorkbook(f),[year,mon]=month.split("-").map(Number),max=new Date(year,mon,0).getDate(),roster=new Map(activeRoster().map(x=>[String(x.nis),x]));
    arr.forEach((row,ri)=>{const m=keyMap(row),nis=String(m.nis||m.nisn||"").trim(),student=roster.get(nis);for(let day=1;day<=max;day++){const raw=m[String(day)];if(raw===undefined||String(raw).trim()==="")continue;const status=normalizeStatus(raw);if(status&&student)attendanceImportRows.push({nis,date:`${year}-${String(mon).padStart(2,"0")}-${String(day).padStart(2,"0")}`,status,student})}});
    $("attendancePreview").textContent=`${attendanceImportRows.length} catatan kehadiran siap disimpan.`;$("saveAttendanceImportBtn").disabled=!attendanceImportRows.length;
  }catch(e){msg("attendanceImportMessage","Gagal membaca: "+e.message,"error")}
});
$("saveAttendanceImportBtn").addEventListener("click",async()=>{
  if(!attendanceImportRows.length)return;msg("attendanceImportMessage","Menyimpan…");$("saveAttendanceImportBtn").disabled=true;
  try{let batch=db.batch(),n=0;for(const x of attendanceImportRows){batch.set(db.collection("attendance").doc(attendanceId(x.nis,x.date)),{nis:x.nis,name:x.student.name||"",kelas:x.student.kelas||"",date:x.date,status:x.status,note:"",source:"Upload",updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});n++;if(n%400===0){await batch.commit();batch=db.batch()}}if(n%400)await batch.commit();await refreshAttendanceViews("","",[...new Set(attendanceImportRows.map(x=>x.date))]);msg("attendanceImportMessage",`${n} catatan disimpan dan rekap diperbarui.`,"success")}
  catch(e){msg("attendanceImportMessage","Gagal menyimpan: "+e.message,"error")}finally{$("saveAttendanceImportBtn").disabled=false}
});


/* MANUAL STUDENT */
function randomStudentPassword(){
  const chars="ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  let out="";
  for(let i=0;i<8;i++)out+=chars[Math.floor(Math.random()*chars.length)];
  return out;
}

$("generateStudentPasswordBtn")?.addEventListener("click",()=>{
  $("manualStudentPassword").value=randomStudentPassword();
});

$("manualStudentForm")?.addEventListener("submit",async e=>{
  e.preventDefault();
  if(!isAdmin())return;

  const nis=String($("manualStudentNis").value||"").trim();
  const name=String($("manualStudentName").value||"").trim();
  const kelas=String($("manualStudentClass").value||"").trim();
  const password=String($("manualStudentPassword").value||"");

  if(!nis||!name||!kelas||!password){
    return msg("manualStudentMessage","Lengkapi seluruh data siswa.","error");
  }
  if(password.length<6){
    return msg("manualStudentMessage","Password minimal 6 karakter.","error");
  }
  const duplicate=users.find(u=>String(u.nis||"").trim()===nis);
  if(duplicate){
    return msg("manualStudentMessage",`NIS ${nis} sudah digunakan oleh ${duplicate.name||"siswa lain"}.`,"error");
  }

  const email=studentEmail(nis);
  const btn=$("saveManualStudentBtn");
  btn.disabled=true;
  msg("manualStudentMessage","Membuat akun siswa…");

  let secondaryApp=null;
  try{
    const secondaryName="student-create-"+Date.now();
    secondaryApp=firebase.initializeApp(firebaseConfig,secondaryName);
    const secondaryAuth=secondaryApp.auth();

    const cred=await secondaryAuth.createUserWithEmailAndPassword(email,password);
    const uid=cred.user.uid;

    const batch=db.batch();
    batch.set(db.collection("users").doc(uid),{
      nis,name,kelas,email,role:"student",
      defaultPassword:true,
      attendanceHelper:false,
      attendanceHelperClass:"",
      updatedAt:firebase.firestore.FieldValue.serverTimestamp()
    },{merge:true});

    batch.set(db.collection("classRoster").doc(slug(nis)),{
      nis,name,kelas,
      updatedAt:firebase.firestore.FieldValue.serverTimestamp()
    },{merge:true});

    await batch.commit();
    await secondaryAuth.signOut();

    await loadRoleData(["users","classRoster"]);
    renderSettings();
    renderAdminDashboard();

    $("manualStudentForm").reset();
    $("manualStudentClass").value="9F";
    $("manualStudentPassword").value="123456";

    msg("manualStudentMessage",`${name} berhasil ditambahkan. Login siswa menggunakan NIS ${nis}.`,"success");
  }catch(err){
    console.error("Manual student create error:",err);
    let text=err?.message||String(err);
    const code=err?.code||"";
    if(code.includes("email-already-in-use"))text=`NIS ${nis} sudah memiliki akun Authentication.`;
    else if(code.includes("weak-password"))text="Password terlalu lemah. Gunakan minimal 6 karakter.";
    else if(code.includes("operation-not-allowed"))text="Login Email/Password belum diaktifkan di Firebase Authentication.";
    else if(code.includes("permission-denied"))text="Firestore menolak pembuatan profil siswa. Pastikan akun yang login adalah admin.";
    msg("manualStudentMessage","Gagal menambah siswa: "+text,"error");
  }finally{
    try{ if(secondaryApp) await secondaryApp.delete(); }catch(_){}
    btn.disabled=false;
  }
});


/* SETTINGS / HELPERS */
async function syncRoster(){
  if(!isAdmin())return 0;
  const students=studentProfiles();let batch=db.batch(),n=0;
  for(const u of students){
    const nis=String(u.nis||"").trim(),kelas=String(u.kelas||latestRecord(records.filter(r=>String(r.nis)===nis))?.kelas||"").trim();
    if(!nis||!kelas)continue;
    batch.set(db.collection("classRoster").doc(slug(nis)),{nis,name:u.name||"",kelas,updatedAt:firebase.firestore.FieldValue.serverTimestamp()},{merge:true});n++;
    if(n%400===0){await batch.commit();batch=db.batch()}
  }
  if(n%400)await batch.commit();return n;
}
function renderSettings(){
  $("rosterStatus").textContent=`${classRoster.length} siswa tersinkron`;
  const students=studentProfiles().sort((a,b)=>(a.name||"").localeCompare(b.name||""));
  $("helperList").innerHTML=students.map(u=>`<div class="helper-row"><div><b>${esc(u.name||u.nis)}</b><small>NIS ${esc(u.nis)} · ${esc(u.kelas||"-")}</small></div><label><input type="checkbox" data-helper-uid="${u.uid||u.id}" ${u.attendanceHelper===true?"checked":""}></label></div>`).join("")||'<div class="muted">Belum ada akun siswa.</div>';
}
$("syncRosterBtn").addEventListener("click",async()=>{
  msg("helperMessage","Menyinkronkan…");try{const n=await syncRoster();await loadRoleData(["users","classRoster"]);renderSettings();msg("helperMessage",`${n} siswa berhasil disinkronkan.`,"success")}catch(e){msg("helperMessage","Sinkronisasi gagal: "+e.message,"error")}
});
$("helperList").addEventListener("change",async e=>{
  const input=e.target.closest("[data-helper-uid]");if(!input)return;const u=users.find(x=>(x.uid||x.id)===input.dataset.helperUid);if(!u)return;
  input.disabled=true;try{
    const cls=String(u.kelas||latestRecord(records.filter(r=>String(r.nis)===String(u.nis)))?.kelas||"").trim();
    if(input.checked&&!cls)throw new Error("Kelas siswa belum tersedia.");
    const userDocId=u.uid||u.id;
    if(!userDocId)throw new Error("UID siswa tidak ditemukan.");
    await db.collection("users").doc(userDocId).update({attendanceHelper:input.checked,attendanceHelperClass:input.checked?cls:"",updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
    await loadRoleData(["users","classRoster"]);renderSettings();msg("helperMessage",input.checked?`${u.name||u.nis} menjadi Petugas Kehadiran kelas ${cls}.`:`Akses petugas ${u.name||u.nis} dicabut.`,"success");
  }catch(err){input.checked=!input.checked;msg("helperMessage","Gagal mengubah petugas: "+err.message,"error")}finally{input.disabled=false}
});

/* STUDENT ACADEMIC */
function renderStudentAcademic(){
  const ordered=[...records].sort((a,b)=>semesterRank(a.semester)-semesterRank(b.semester)),latest=ordered.at(-1),avgs=ordered.map(rowAvg).filter(Number.isFinite),combined=avgs.length?avgs.reduce((a,b)=>a+b,0)/avgs.length:null;
  $("studentLatestAvg").textContent=fmt(rowAvg(latest));$("studentCombinedAvg").textContent=fmt(combined);
  const latestSummary=[...summaries].sort((a,b)=>semesterRank(a.semester)-semesterRank(b.semester)).at(-1);$("studentPosition").textContent=latestSummary?.rank?`${latestSummary.rank} / ${latestSummary.classSize||"—"} · berdasarkan nilai terbit`:latestSummary?"Menunggu publikasi kelas":"—";
  const keys=scoreKeys(ordered),metric=$("studentMetricSelect"),old=metric.value;metric.innerHTML='<option value="average">Rata-rata</option>'+keys.map(k=>`<option value="${esc(k)}">${esc(subjectLabel(k))}</option>`).join("");if([...metric.options].some(o=>o.value===old))metric.value=old;
  const sem=$("studentSemesterSelect"),oldSem=sem.value,sems=ordered.map(r=>r.semester);sem.innerHTML=sems.map(s=>`<option value="${esc(s)}">${esc(s)}</option>`).join("");if(sems.includes(oldSem))sem.value=oldSem;else if(sems.length)sem.value=sems.at(-1);
  if(subPage==='trend')renderStudentChart();if(subPage==='mygrades')renderStudentGrades();
}
$("studentMetricSelect").addEventListener("change",renderStudentChart);$("studentSemesterSelect").addEventListener("change",renderStudentGrades);
function journeyValue(v){return v!=null&&String(v).trim()!==''&&Number.isFinite(Number(v))&&Number(v)>=0&&Number(v)<=100?Number(v):null}
function journeySeries(rows,metric){return rows.map(r=>{if(metric!=="average")return journeyValue(r.scores?.[metric]);const a=Object.values(r.scores||{}).map(journeyValue).filter(v=>v!==null);return a.length?a.reduce((x,y)=>x+y,0)/a.length:null}).map(v=>v===null?null:Math.round(v*100)/100)}
const journeyFmt=v=>v==null?'—':v.toLocaleString('id-ID',{maximumFractionDigits:2});
const journeyDelta=v=>v==null?'—':(v>0?'+':'')+journeyFmt(v);
const journeyColor=v=>v>0?'#23966F':v<0?'#DC4545':'#B78119';
function journeyModel(rows,metric){const vals=journeySeries(rows,metric),valid=vals.map((v,i)=>({v,i})).filter(x=>x.v!==null),last=valid.at(-1),first=valid[0],prev=valid.at(-2),delta=prev?Math.round((last.v-prev.v)*100)/100:null,changes=valid.slice(1).map((x,i)=>x.v-valid[i].v);return {vals,last,first,prev,delta,best:valid.length?Math.max(...valid.map(x=>x.v)):null,fluctuating:changes.some(v=>v>0)&&changes.some(v=>v<0),record:!!prev&&last.v>Math.max(...valid.slice(0,-1).map(x=>x.v))}}
function journeyMarkup(rows,metric){const m=journeyModel(rows,metric),name=metric==='average'?'Rata-rata nilai':subjectLabel(metric),tile=(label,value,sub='')=>`<div class="journey-tile"><small>${esc(label)}</small><strong>${esc(value)}</strong><small>${esc(sub)}</small></div>`;let summary='Belum ada nilai untuk ditampilkan.';if(m.last){summary=`${name} pada ${rows[m.last.i].semester}: ${journeyFmt(m.last.v)}.`;if(m.prev){summary+=` Dibanding ${rows[m.prev.i].semester}, ${m.delta>0?'naik':m.delta<0?'turun':'tetap'}${m.delta?' '+journeyFmt(Math.abs(m.delta))+' poin':''}.`;if(m.fluctuating)summary+=' Perkembangan sebelumnya bervariasi.';summary+=m.delta<0?' Jadikan hasil ini kesempatan untuk memperbaiki strategi belajar.':m.delta>0?' Pertahankan semangat belajarmu!':' Terus berlatih untuk mengembangkan kemampuanmu.'}else summary+=' Data pembanding belum tersedia.'}
let insights='';if(metric==='average'&&rows.length){const latest=rows.at(-1),previous=rows.at(-2),subjects=scoreKeys(rows).map(k=>({name:subjectLabel(k),v:journeyValue(latest.scores?.[k]),p:journeyValue(previous?.scores?.[k])})).filter(x=>x.v!==null).sort((a,b)=>b.v-a.v),up=subjects.filter(x=>x.p!==null&&x.v>x.p).sort((a,b)=>(b.v-b.p)-(a.v-a.p))[0];if(subjects.length){const best=subjects[0],focus=subjects.at(-1);insights=`<h4>Academic Insights · ${esc(latest.semester)}</h4><div class="journey-grid insights">${tile('Mata pelajaran terbaik',best.name,journeyFmt(best.v))}${tile('Peningkatan tertinggi',up?.name||'—',up?journeyDelta(Math.round((up.v-up.p)*100)/100)+' poin':'Belum ada peningkatan terukur')}${tile('Learning Focus',focus.name,journeyFmt(focus.v)+' · nilai terendah relatif')}${tile('Rata-rata semester',journeyFmt(journeySeries(rows,'average').at(-1)))}</div>`}}
return {m,html:`<div class="journey-grid">${tile('Nilai terakhir',journeyFmt(m.last?.v),m.last?rows[m.last.i].semester:'')}${tile('Nilai tertinggi',journeyFmt(m.best))}${tile('Perubahan terakhir',journeyDelta(m.delta),m.prev?rows[m.prev.i].semester+' → '+rows[m.last.i].semester:'')}</div><div class="journey-summary"><b>Ringkasan perkembangan</b><p>${esc(summary)}</p></div>${m.record?`<div class="journey-best"><b>★ New Personal Best!</b><p>Rekor pribadi baru: ${journeyFmt(m.last.v)}. Terus berkembang dengan caramu sendiri!</p></div>`:''}${insights}`}}
function journeyGraph(canvas,rows,metric){const vals=journeySeries(rows,metric);return new Chart(canvas,{type:'line',data:{labels:rows.map(r=>semesterLabel(r.semester,true)),datasets:[{data:vals,tension:0,spanGaps:false,borderColor:'#234E70',borderWidth:3,pointRadius:4,pointBackgroundColor:vals.map((v,i)=>i&&v!==null&&vals[i-1]!==null?journeyColor(v-vals[i-1]):'#234E70'),segment:{borderColor:c=>journeyColor(c.p1.parsed.y-c.p0.parsed.y)}}]},options:{responsive:true,maintainAspectRatio:false,layout:{padding:{top:24,right:18,left:12}},plugins:{legend:{display:false}},scales:{y:{min:0,max:100,ticks:{stepSize:20}},x:{ticks:{maxRotation:0}}}},plugins:[{id:'journeyLabels',afterDatasetsDraw(chart){const ctx=chart.ctx;ctx.save();ctx.font='bold 12px sans-serif';ctx.textAlign='center';ctx.fillStyle='#172334';chart.getDatasetMeta(0).data.forEach((p,i)=>{if(vals[i]!==null&&!p.skip)ctx.fillText(journeyFmt(vals[i]),p.x,p.y-10)});ctx.restore()}}]})}
function renderStudentChart(){const rows=[...records].sort((a,b)=>semesterRank(a.semester)-semesterRank(b.semester)),metric=$('studentMetricSelect').value;const result=journeyMarkup(rows,metric);$('studentJourneyInsights').innerHTML=result.html;charts.student?.destroy();charts.student=journeyGraph($('studentTrendChart'),rows,metric)}
function renderStudentGrades(){
  const sem=$("studentSemesterSelect").value,r=records.find(x=>String(x.semester)===String(sem));$("studentGradeGrid").innerHTML=r?Object.entries(r.scores||{}).sort(([a],[b])=>compareSubjects(a,b)).map(([k,v])=>`<div class="grade-card"><b>${esc(subjectLabel(k))}</b><strong>${fmt(v)}</strong></div>`).join(""):'<div class="muted">Belum ada nilai.</div>';
}

/* STUDENT ATTENDANCE */
function renderStudentAttendance(){
  renderV23Student();
  const helperAssigned=profile?.attendanceHelper===true;
  const helperState=helperDayState();
  $("helperAccessCard").classList.toggle("hidden",!helperAssigned);
  if(helperAssigned){
    $("openHelperBtn").disabled=!helperState.allowed;
    $("helperAccessStatus").textContent=helperState.allowed
      ?"Aktif hari ini · hanya dapat mengisi kehadiran hari ini."
      :helperState.reason;
    $("helperAccessStatus").classList.toggle("helper-off",!helperState.allowed);
  }

  if(!$("studentAttendanceMonth").value){
    $("studentAttendanceMonth").value=today().slice(0,7);
  }

  // Ringkasan menggunakan seluruh data kehadiran final siswa.
  const allRows=finalAttendanceRows(attendance).filter(x=>String(x.nis)===String(profile.nis));
  const stat=attendanceStats(allRows);

  $("stuH").textContent=stat.hadir;
  $("stuS").textContent=stat.sakit;
  $("stuI").textContent=stat.izin;
  $("stuA").textContent=stat.alpa;
  $("stuAttendancePercent").textContent=`${stat.percentage}%`;
  $("stuAttendancePercentMeta").textContent=`${stat.hadir} hadir dari ${stat.total} hari tercatat`;

  // Riwayat menampilkan data terbaru secara keseluruhan.
  if(subPage==='history')$("studentAttendanceHistory").innerHTML=[...allRows]
    .sort((x,y)=>String(y.date).localeCompare(String(x.date)))
    .map(x=>`<div class="history-row"><b>${esc(x.date)}</b> · ${esc(x.status)}${x.note?`<small> · ${esc(x.note)}</small>`:""}</div>`)
    .join("")||'<div class="muted">Belum ada data kehadiran.</div>';

  if(subPage==='leaves')$("studentLeaveHistory").innerHTML=[...leaveRequests]
    .sort((x,y)=>String(y.createdAt||"").localeCompare(String(x.createdAt||"")))
    .map(x=>`<div class="history-row"><b>${esc(x.type)} · ${esc(x.startDate)}</b><small>${esc(x.status||"Menunggu")}${x.note?` · ${esc(x.note)}`:""}</small></div>`)
    .join("")||'<div class="muted">Belum ada pengajuan.</div>';

  // Kalender tetap mengikuti bulan yang dipilih.
  if(subPage==='calendar')renderStudentAttendanceCalendar();
}
$("studentAttendanceMonth").addEventListener("change",renderStudentAttendanceCalendar);
function renderStudentAttendanceCalendar(){
  const month=$("studentAttendanceMonth").value||today().slice(0,7);
  const [y,m]=month.split("-").map(Number);
  const days=new Date(y,m,0).getDate();
  const first=new Date(y,m-1,1).getDay();
  const monthlyRows=attendanceRowsForMonth(attendance,month);
  const byDate=new Map(monthlyRows.map(x=>[x.date,x]));

  let html=["Min","Sen","Sel","Rab","Kam","Jum","Sab"]
    .map(x=>`<div class="cal-head">${x}</div>`)
    .join("");

  for(let i=0;i<first;i++)html+='<div class="cal-day blank"></div>';

  for(let d=1;d<=days;d++){
    const date=`${y}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
    const r=byDate.get(date);
    const code=r?.status?.[0]?.toLowerCase()||"";
    html+=`<div class="cal-day ${code?`cal-${code}`:""}">
      <b>${d}</b>
      ${r?`<small>${esc(r.status)}</small>`:`<small>${esc(calendarStatus(date).kind==='active'?'Belum tercatat':CAL_NAMES[calendarStatus(date).kind])}</small>`}
    </div>`;
  }

  $("studentAttendanceCalendar").innerHTML=html;
}

const INDONESIA_NATIONAL_HOLIDAYS_2026=new Set([
  "2026-01-01","2026-01-16","2026-02-17","2026-03-19","2026-03-21",
  "2026-04-03","2026-04-05","2026-05-01","2026-05-14","2026-05-27",
  "2026-05-31","2026-06-01","2026-06-16","2026-08-17","2026-08-25",
  "2026-12-25"
]);

const CAL_NAMES={active:'Masuk sekolah',national:'Libur nasional',leave:'Cuti bersama',holiday:'Libur sekolah',weekend:'Akhir pekan'};
const CAL_LEAVE=new Set(['2026-02-16','2026-03-18','2026-03-20','2026-03-23','2026-03-24','2026-05-15','2026-05-28','2026-12-24']);
function calendarStatus(date){const custom=schoolDays.get(date), settings=schoolDays.get('_settings')||{};if(custom)return {kind:Object.prototype.hasOwnProperty.call(CAL_NAMES,custom.kind)?custom.kind:'holiday',name:custom.name||''};if(INDONESIA_NATIONAL_HOLIDAYS_2026.has(date)||date==='2026-03-22')return {kind:'national'};if(settings.cuti!==false&&CAL_LEAVE.has(date))return {kind:'leave'};return {kind:(Array.isArray(settings.days)?settings.days:[1,2,3,4,5]).includes(new Date(date+'T00:00:00').getDay())?'active':'weekend'};}
function helperDayState(date=today()){
 if(!calendarReady)return {allowed:false,reason:'Kalender belum dapat diverifikasi. Hubungi admin.'};
 const s=calendarStatus(date);return {allowed:s.kind==='active',reason:s.kind==='active'?'Akses aktif hanya untuk kehadiran hari ini.':CAL_NAMES[s.kind]+(s.name?' · '+s.name:'')};
}

$("openHelperBtn").addEventListener("click",()=>{
  const state=helperDayState();
  if(!state.allowed)return alert(state.reason);
  showPage("studentHelper");
});$("backToStudentAttendanceBtn").addEventListener("click",()=>showPage("studentAttendance"));
let helperRosterCache=null;
async function loadHelperRoster(){
 if(profile?.attendanceHelper!==true)throw Error("Akses petugas tidak aktif.");
 const dayState=helperDayState();if(!dayState.allowed)throw Error(dayState.reason);
 const uid=currentUser.uid,cls=String(profile.attendanceHelperClass||profile.kelas||"").trim(),date=today();
 if(!cls)throw Error("Kelas petugas belum ditetapkan.");
 if(Date.now()<quotaPauseUntil)throw Error("Kuota Firestore terlampaui.");
 let entry=helperRosterCache;
 if(!entry||entry.uid!==uid||entry.cls!==cls||Date.now()-entry.at>=60000){
  entry={uid,cls,at:Date.now(),promise:fetchCollection("classRoster",db.collection("classRoster").where("kelas","==",cls))};
  helperRosterCache=entry;
 }
 let roster;
 try{roster=await entry.promise}catch(e){if(helperRosterCache===entry)helperRosterCache=null;throw e}
 if(currentUser?.uid!==uid||today()!==date)throw Error("Sesi atau tanggal berubah.");
 const rows=await fetchCollection("attendance",db.collection("attendance").where("date","==",date).where("kelas","==",cls));
 if(currentUser?.uid!==uid||today()!==date)throw Error("Sesi atau tanggal berubah.");
 classRoster=roster;helperRows=rows;return cls;
}
let helperLoadedDate="";
async function renderHelperAttendance(){
  helperLoadedDate=today();
  $("helperAttendanceList").innerHTML='<div class="muted">Memuat daftar siswa…</div>';
  $("helperApprovedInfo").classList.add("hidden");
  $("helperApprovedInfo").innerHTML="";
  try{
    const cls=await loadHelperRoster();
    $("helperTitle").textContent=`Isi Kehadiran ${cls}`;

    const approved=finalAttendanceRows(helperRows).filter(x=>
      x.date===today() &&
      x.kelas===cls &&
      x.source==="Pengajuan" &&
      (x.status==="Izin" || x.status==="Sakit")
    );

    if(approved.length){
      $("helperApprovedInfo").classList.remove("hidden");
      $("helperApprovedInfo").innerHTML=`
        <b>${approved.length} siswa sudah memiliki status dari admin</b>
        <span>${approved.map(x=>`${esc(x.name||x.nis)} · ${esc(x.status)}`).join(" · ")}</span>
        <small>Status tersebut otomatis terkunci dan tidak perlu diisi kembali.</small>`;
    }

    $("helperAttendanceList").innerHTML=classRoster
      .sort((a,b)=>(a.name||"").localeCompare(b.name||""))
      .map(s=>attendanceRowHtml(s,today(),true))
      .join("")||'<div class="muted">Daftar siswa kelas masih kosong. Hubungi admin untuk Sinkronkan Daftar Siswa.</div>';
  }catch(e){
    console.error("Helper attendance load error:",e);
    let text=e.message||String(e);
    if((e.code||"").includes("permission-denied"))text="Akses kehadiran kelas ditolak. Pastikan status Petugas Kehadiran aktif dan kelas petugas sesuai.";
    if((e.code||"").includes("failed-precondition"))text="Query kehadiran membutuhkan index Firestore untuk tanggal + kelas.";
    $("helperAttendanceList").innerHTML=`<div class="message error">${esc(text)}</div>`;
  }
}
$("saveHelperAttendanceBtn").addEventListener("click",async()=>{
  const dayState=helperDayState();
  if(!dayState.allowed)return msg("helperSaveMessage",dayState.reason,"error");

  const rows=[...$("helperAttendanceList").querySelectorAll(".att-row")];
  if(!rows.length)return msg("helperSaveMessage","Daftar belum tersedia.","error");
  const saveDate=today();
  if(helperLoadedDate!==saveDate)return msg("helperSaveMessage","Tanggal berubah. Buka ulang halaman.","error");
  const cls=String(profile.attendanceHelperClass||profile.kelas||"");
  msg("helperSaveMessage","Memeriksa status izin/sakit terbaru…");

  try{
    // Re-read today's class immediately before saving.
    // This protects an approval that happened after the helper opened the page.
    const latestSnap=await db.collection("attendance")
      .where("date","==",saveDate)
      .where("kelas","==",cls)
      .get();

    const latestRows=latestSnap.docs.map(d=>({id:d.id,...d.data()}));
    const lockedNis=new Set(
      finalAttendanceRows(latestRows)
        .filter(x=>x.source==="Pengajuan" && (x.status==="Izin" || x.status==="Sakit"))
        .map(x=>String(x.nis))
    );

    if(today()!==saveDate)throw new Error("Tanggal berubah. Buka ulang halaman.");
    let batch=db.batch(),n=0,lockedCount=0;

    rows.forEach(row=>{
      const nis=row.dataset.nis;

      // Never overwrite an approved Izin/Sakit, even if it was approved
      // after this page was loaded.
      if(row.dataset.locked==="1" || lockedNis.has(nis) || latestRows.some(x=>String(x.nis)===nis && x.source==="Manual")){
        lockedCount++;
        return;
      }

      const s=classRoster.find(x=>String(x.nis)===nis);
      const canonicalId=attendanceId(nis,saveDate);

      // Legacy duplicates are reviewed by admin, not deleted by helpers.

      batch.set(db.collection("attendance").doc(canonicalId),{
        nis,
        name:s?.name||"",
        kelas:cls,
        date:saveDate,
        status:row.dataset.status||"Hadir",
        note:"",
        source:"Petugas Siswa",
        helperUid:currentUser.uid,
        updatedAt:firebase.firestore.FieldValue.serverTimestamp()
      });
      n++;
    });

    if(n>0)await batch.commit();

    msg(
      "helperSaveMessage",
      `${n} siswa disimpan${lockedCount?` · ${lockedCount} status Izin/Sakit dari admin tetap terkunci`:""}.`,
      "success"
    );

    // Reload so newly approved statuses immediately appear in the helper UI.
    await renderHelperAttendance();
  }catch(e){
    msg("helperSaveMessage","Gagal menyimpan: "+e.message,"error");
  }
});

/* LEAVE REQUEST + DRIVE */
$("openLeaveBtn").addEventListener("click",()=>{
  preparedPhoto=null;
  $("leavePhoto").value="";
  $("leavePhotoPreview").innerHTML="";
  $("leavePhotoPreview").classList.add("hidden");
  $("leaveStart").value=today();
  $("leaveEnd").value=today();
  msg("leaveMessage","");
  $("leaveModal").classList.remove("hidden");
});
$("closeLeaveModalBtn").addEventListener("click",()=>$("leaveModal").classList.add("hidden"));
$("leavePhoto").addEventListener("change",async()=>{
  preparedPhoto=null;const f=$("leavePhoto").files[0];if(!f)return;
  try{preparedPhoto=await compressPhoto(f);$("leavePhotoPreview").innerHTML=`<img src="${preparedPhoto.preview}"><div>Foto siap dilampirkan.</div>`;$("leavePhotoPreview").classList.remove("hidden")}
  catch(e){msg("leaveMessage",e.message,"error")}
});
function fileDataUrl(file){return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(file)})}
async function compressPhoto(file){
  if(file.size>8*1024*1024)throw new Error("Foto maksimal 8 MB.");const src=await fileDataUrl(file),img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=src});
  let w=img.width,h=img.height,max=1280;if(Math.max(w,h)>max){const s=max/Math.max(w,h);w=Math.round(w*s);h=Math.round(h*s)}const c=document.createElement("canvas");c.width=w;c.height=h;c.getContext("2d").drawImage(img,0,0,w,h);const out=c.toDataURL("image/jpeg",.78);return{mimeType:"image/jpeg",base64:out.split(",")[1],preview:out}
}
async function uploadEvidence(photo,meta){
  const r=await fetch(APPS_SCRIPT_URL,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({...meta,mimeType:photo.mimeType,fileBase64:photo.base64})});const t=await r.text();let data;try{data=JSON.parse(t)}catch(_){throw new Error("Respons upload foto tidak dapat dibaca.")}if(!data.success)throw new Error(data.message||"Upload foto gagal.");return data;
}
$("submitLeaveBtn").addEventListener("click",async()=>{
  const type=$("leaveType").value,startDate=$("leaveStart").value,endDate=$("leaveEnd").value||startDate,note=$("leaveNote").value.trim();
  if(endDate<startDate)return msg("leaveMessage","Rentang tanggal tidak valid.","error");
  if(!startDate)return msg("leaveMessage","Tanggal wajib diisi.","error");
  if(!preparedPhoto)return msg("leaveMessage","Foto bukti wajib dilampirkan untuk pengajuan Izin/Sakit.","error");
  $("submitLeaveBtn").disabled=true;msg("leaveMessage","Mengunggah foto bukti…");
  try{
    const attachment=await uploadEvidence(preparedPhoto,{nis:String(profile.nis),nama:profile.name||"",tanggal:startDate,jenis:type});
    if(!attachment?.fileUrl && !attachment?.fileId)throw new Error("Foto bukti belum berhasil tersimpan.");
    await db.collection("leaveRequests").add({nis:String(profile.nis),name:profile.name||"",kelas:profile.kelas||"",type,startDate,endDate,note,status:"Menunggu",attachmentUrl:attachment?.fileUrl||"",attachmentName:attachment?.fileName||"",driveFileId:attachment?.fileId||"",createdAt:new Date().toISOString()});
    $("leaveModal").classList.add("hidden");preparedPhoto=null;$("leavePhoto").value="";$("leavePhotoPreview").classList.add("hidden");await loadRoleData(["leaveRequests"]);renderStudentAttendance();msg("leaveMessage","");
  }catch(e){msg("leaveMessage","Pengajuan gagal: "+e.message,"error")}finally{$("submitLeaveBtn").disabled=false}
});

const schoolDays=new Map();let liveStops=[],helperRows=[],calendarReady=false,calendarErrorText="";
function stamp(r){return r.updatedAt?.toMillis?.()||Date.parse(r.updatedAt||'')||0}
let liveDate='',liveGeneration=0,liveDayTimer=null;
function stopLive(){liveGeneration++;clearInterval(liveDayTimer);liveDayTimer=null;liveDate='';liveStops.forEach(f=>f());liveStops=[];schoolDays.clear();helperRows=[];calendarReady=false;calendarErrorText=""}
async function loadCalendar(){const uid=currentUser?.uid;calendarReady=false;calendarErrorText="";renderHolidays();try{if(Date.now()<quotaPauseUntil){const e=Error('Kuota Firestore terlampaui.');e.code='resource-exhausted';throw e;}const q=await db.collection('schoolDays').get({source:'server'});if(currentUser?.uid!==uid)return false;schoolDays.clear();q.forEach(d=>schoolDays.set(d.id,d.data()));calendarReady=true;}catch(e){if(currentUser?.uid!==uid)return false;if(e.code==='resource-exhausted')quotaPauseUntil=Date.now()+300000;calendarReady=false;calendarErrorText=(e.code||'Firebase')+': '+e.message;console.error('Calendar read',e);}renderHolidays();return calendarReady;}
function renderHolidays(){try{if(typeof renderSmartCalendar==='function')renderSmartCalendar();}catch(e){console.error('Calendar rendering',e);const el=$('smartCalendar');if(el){el.textContent='Kesalahan tampilan kalender: '+e.message;const b=document.createElement('button');b.textContent='Coba lagi';b.onclick=renderHolidays;el.appendChild(b);}}}
function renderAdminNotes(){const d=today(),rows=leaveRequests.filter(x=>leaveCovers(x,d)&&['Disetujui','Menunggu'].includes(x.status));$('adminNotesDate').textContent=dateID(d);$('adminNotesBody').innerHTML=rows.length?['Disetujui','Menunggu'].map(st=>{const rr=rows.filter(x=>x.status===st);return rr.length?`<h4>${st} (${rr.length})</h4>${rr.map(x=>`<div class="note-row"><b>${esc(x.name||x.nis)} — ${esc(x.type)}</b><small>${esc(x.note||'Tanpa keterangan')} · ${esc(dateID(x.startDate))}${x.endDate&&x.endDate!==x.startDate?' – '+esc(dateID(x.endDate)):''}</small></div>`).join('')}`:''}).join(''):'<p class="note-empty">Tidak ada pengajuan izin atau sakit hari ini.</p>';$('notesManage').classList.toggle('hidden',!rows.length);}
function renderHelperNotes(){const el=$('helperDailyNotes');el.classList.toggle('hidden',!profile?.attendanceHelper);if(!profile?.attendanceHelper)return;const rr=finalAttendanceRows(helperRows).filter(x=>x.date===today()&&x.source==='Pengajuan'&&['Izin','Sakit'].includes(x.status));$('helperNotesBody').innerHTML=rr.map(x=>`<div class="note-row"><b>${esc(x.name||x.nis)}</b><span>${esc(x.status)} · Terkunci</span></div>`).join('')||'<p class="note-empty">Belum ada status izin/sakit yang disetujui.</p>';$('helperNotesDate').textContent=dateID();const state=helperDayState();$('helperDashboardOpen').disabled=!state.allowed;$('helperDashboardOpen').textContent=state.allowed?'Isi Kehadiran Kelas':state.reason;}
$('helperDashboardOpen').onclick=()=>{if(helperDayState().allowed)showPage('studentHelper')};
$('notesManage').onclick=async()=>{if(await showPage('adminAttendance'))openSub("requests")};
function refreshLiveDay(){if(!currentUser||!profile||!liveDate||liveDate===today())return;startLive();helperRows=[];scheduleLiveRender();if(profile.attendanceHelper===true&&!isAdmin()){renderHelperNotes();if(!$('studentHelperPage').classList.contains('hidden'))renderHelperAttendance();}}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshLiveDay()});
function pauseQuotaListeners(e){if(e?.code!=='resource-exhausted')return;quotaPauseUntil=Date.now()+300000;liveGeneration++;clearInterval(liveDayTimer);liveDayTimer=null;liveStops.forEach(f=>f());liveStops=[];liveDate='';$('systemNotice').textContent='Kuota Firestore terlampaui. Sinkronisasi dijeda. Data yang sudah dimuat tetap tersedia; muat ulang setelah kuota pulih.';}
function startLive(){if(Date.now()<quotaPauseUntil||!currentUser||!profile)return;liveStops.forEach(f=>f());liveStops=[];clearInterval(liveDayTimer);const generation=++liveGeneration;liveDate=today();liveDayTimer=setInterval(refreshLiveDay,60000);const uid=currentUser.uid;for(const name of ['attendance','leaveRequests']){let firstServer=true;let q=db.collection(name);const scopedDate=name==='attendance'?liveDate:null;if(scopedDate)q=q.where('date','==',scopedDate);if(!isAdmin())q=q.where('nis','==',String(profile.nis));liveStops.push(q.onSnapshot({includeMetadataChanges:true},snap=>{if(generation!==liveGeneration||currentUser?.uid!==uid)return;const previous=name==='attendance'?attendance:leaveRequests;if(snap.metadata.fromCache)return;const changes=snap.docChanges();const map=new Map(previous.map(x=>[x.id,x]));let changed=false;if(!snap.metadata.fromCache){const ids=new Set(snap.docs.map(d=>d.id));for(const id of map.keys())if(!ids.has(id)&&(!scopedDate||map.get(id)?.date===scopedDate)){map.delete(id);changed=true;}}const incoming=firstServer?snap.docs.map(doc=>({type:"modified",doc})):changes;firstServer=false;for(const c of incoming){const id=c.doc.id;if(c.type==='removed'){changed=map.delete(id)||changed;continue;}const row={id,...c.doc.data()};const old=map.get(id);if(!old||JSON.stringify(old)!==JSON.stringify(row)){map.set(id,row);changed=true;}}if(!changed)return;const rows=[...map.values()];if(name==='attendance'){attendance=rows;if(!isAdmin()){const cached=readOwnAttendanceCache(uid,String(profile.nis));if(cached)writeOwnAttendanceCache(uid,String(profile.nis),rows,cached.at)}}else leaveRequests=rows;scheduleLiveRender();},e=>{if(generation!==liveGeneration||currentUser?.uid!==uid)return;console.error('Sinkronisasi',e);pauseQuotaListeners(e)}))}if(profile.attendanceHelper===true&&!isAdmin()){const cls=String(profile.attendanceHelperClass||profile.kelas||'');if(cls)liveStops.push(db.collection('attendance').where('kelas','==',cls).where('date','==',liveDate).onSnapshot(q=>{if(generation!==liveGeneration||currentUser?.uid!==uid)return;helperRows=q.docs.map(d=>({id:d.id,...d.data()}));renderHelperNotes();if(!$('studentHelperPage').classList.contains('hidden')){for(const row of $('helperAttendanceList').querySelectorAll('.att-row')){const r=attendanceLookup(row.dataset.nis,today(),helperRows);if(r&&['Pengajuan','Manual'].includes(r.source)){row.dataset.locked='1';row.dataset.status=r.status;row.querySelector('.status-pill').textContent=r.status+' · Terkunci';row.querySelector('input')?.remove();row.classList.add('approved-lock')}}}},e=>{if(generation!==liveGeneration||currentUser?.uid!==uid)return;$('helperNotesBody').textContent='Gagal memuat catatan kelas: '+e.message;pauseQuotaListeners(e)}));}if(!isAdmin())liveStops.push(db.collection('schoolDays').onSnapshot({includeMetadataChanges:true},q=>{if(generation!==liveGeneration||currentUser?.uid!==uid||q.metadata.fromCache||q.metadata.hasPendingWrites)return;calendarErrorText='';schoolDays.clear();q.forEach(d=>schoolDays.set(d.id,d.data()));calendarReady=true;renderHolidays();if(isAdmin()&&!$("adminDashboardPage").classList.contains("hidden"))renderTodayAttendanceSummary(attendanceForDate(today()));if(isStudent()){renderHelperNotes();if(!$("studentAttendancePage").classList.contains("hidden"))renderStudentAttendance()}},e=>{if(generation!==liveGeneration||currentUser?.uid!==uid)return;calendarReady=false;calendarErrorText=(e.code||'Firebase')+': '+e.message;renderHolidays();console.error(e);pauseQuotaListeners(e)}))}
function renderRoster(){const q=$('rosterSearch').value.toLowerCase();$('rosterList').innerHTML=activeRoster().filter(x=>`${x.name} ${x.nis}`.toLowerCase().includes(q)).map(x=>`<button class="roster-row" data-roster="${esc(x.nis)}"><span>${esc(x.name)}</span><small>${esc(x.kelas)} · ${esc(x.nis)}</small></button>`).join('')||'Tidak ada siswa.';}
$('rosterSearch').oninput=renderRoster;
$('rosterList').onclick=e=>{const b=e.target.closest('[data-roster]');if(!b)return;$('v23StudentSelect').value=b.dataset.roster;$('v23OpenProfile').click();};
async function decodeProfilePhoto(f){
 const load=src=>new Promise((ok,no)=>{const i=new Image();const timer=setTimeout(()=>{i.onload=i.onerror=null;no(Error('Waktu pembacaan foto habis.'));},12000);i.onload=()=>{clearTimeout(timer);ok(i)};i.onerror=()=>{clearTimeout(timer);no(Error('Gambar belum dapat dibaca.'))};i.src=src;});
 for(let attempt=0;attempt<2;attempt++){
  if(typeof createImageBitmap==='function'){try{const bitmap=await createImageBitmap(f);return {img:bitmap,bitmap}}catch(e){}}
  let url;try{url=URL.createObjectURL(f);const img=await load(url);return {img,url}}catch(e){if(url)URL.revokeObjectURL(url);}
  if(attempt===0)await new Promise(ok=>setTimeout(ok,250));
 }
 try{const data=await new Promise((ok,no)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=()=>no(reader.error);reader.onabort=()=>no(Error('Pembacaan dibatalkan.'));reader.readAsDataURL(f)});return {img:await load(data)}}catch(e){throw Error('Foto belum dapat dibaca setelah beberapa percobaan. Coba pilih ulang foto JPG atau PNG.');}
}
async function encodeProfilePhoto(f){
 if(!f.size)throw Error('File foto kosong. Pilih ulang foto.');
 if(f.size>25*1024*1024)throw Error('Foto maksimal 25 MB.');
 let url,bitmap;try{
  const decoded=await decodeProfilePhoto(f);const img=decoded.img;url=decoded.url;bitmap=decoded.bitmap;
  const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
  if(!w||!h)throw Error('Gambar tidak valid.');
  const c=document.createElement('canvas');c.width=240;c.height=320;
  const ctx=c.getContext('2d');if(!ctx)throw Error('Pemrosesan gambar tidak tersedia.');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,240,320);
  const scale=Math.max(240/w,320/h);ctx.drawImage(img,(240-w*scale)/2,(320-h*scale)/2,w*scale,h*scale);
  let photo;for(const quality of [.75,.6,.45,.3]){photo=c.toDataURL('image/jpeg',quality);if(photo.length<=120000)break;}
  if(!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photo)||photo.length>120000)throw Error('Foto gagal dikompresi. Pilih gambar lain.');

 return photo;
 }finally{if(url)URL.revokeObjectURL(url);bitmap?.close();}
}
async function bindAdminPhoto(nis){
 const panel=$('adminPhotoPanel'),actor=currentUser?.uid;
 const matches=users.filter(u=>u.role==='student'&&String(u.nis)===String(nis)&&u.uid);
 if(matches.length!==1){panel.textContent='Akun siswa belum tersedia atau NIS tidak unik.';return;}
 const ref=db.collection('studentPhotos').doc(matches[0].uid);
 const status=$('adminPhotoStatus'),input=$('adminPhotoInput'),remove=$('adminPhotoRemove'),preview=$('adminPhotoPreview');
 const active=()=>isAdmin()&&currentUser?.uid===actor&&panel.isConnected;
 function show(photo){preview.replaceChildren();if(typeof photo==='string'&&photo.startsWith('data:image/jpeg;base64,')){const img=document.createElement('img');img.src=photo;img.alt='Foto siswa';img.style.cssText='width:90px;height:120px;object-fit:cover;border-radius:8px';preview.append(img);}else preview.textContent='Belum ada foto.';}
 async function run(action){if(!active())return;input.disabled=remove.disabled=true;try{await action();}catch(e){if(active())status.textContent=e?.message||'Gagal memproses foto.';}finally{if(active())input.disabled=remove.disabled=false;}}
 input.onchange=()=>{const f=input.files[0];input.value='';if(!f)return;run(async()=>{status.textContent='Memproses foto...';const photo=await encodeProfilePhoto(f);if(!active())return;await ref.set({photo});if(active()){show(photo);status.textContent='Foto tersimpan.';}});};
 remove.onclick=()=>{if(!confirm('Hapus foto profil siswa ini?'))return;run(async()=>{await ref.delete();if(active()){show(null);status.textContent='Foto dihapus.';}});};
 await run(async()=>{const snap=await ref.get({source:'server'});if(active())show(snap.data()?.photo);});
}
$('myPhoto').onchange=async()=>{
 const input=$('myPhoto'),uid=currentUser?.uid,f=input.files[0],status=$('photoStatus');
 if(!f||!isStudent())return;
 input.value='';
 if(f.size>25*1024*1024){status.textContent='Foto maksimal 25 MB.';return;}
 input.disabled=true;status.textContent='Memproses foto...';
 try{
  const photo=await encodeProfilePhoto(f);
  if(currentUser?.uid!==uid||!isStudent())return;
  status.textContent='Menyimpan foto...';
  await db.collection('studentPhotos').doc(uid).set({photo});
  if(currentUser?.uid===uid){studentPhoto=photo;renderAvatar();status.textContent='Foto tersimpan.';}
 }catch(e){if(currentUser?.uid===uid)status.textContent='Gagal menyimpan foto: '+(e?.code==='permission-denied'?'Akses penyimpanan ditolak. Hubungi wali kelas.':e?.message||'Gambar tidak dapat diproses. Coba JPG atau PNG.');}
 finally{input.disabled=false;}
};
$('removePhoto').onclick=async()=>{if(!isStudent())return;try{const uid=currentUser.uid;await db.collection('studentPhotos').doc(uid).delete();if(currentUser?.uid===uid){studentPhoto=null;renderAvatar();$('photoStatus').textContent='Foto dihapus.';}}catch(e){$('photoStatus').textContent=e.message;}};
function renderV23Admin(){renderRoster();const st=attendanceStats(attendanceForDate(today()));$('v23AdminNotice').textContent=`Hadir ${st.hadir} · Sakit ${st.sakit} · Izin ${st.izin} · Alpa ${st.alpa} · Belum tercatat ${Math.max(0,activeRoster().length-st.total)} · ${leaveRequests.filter(x=>x.status==='Menunggu').length} pengajuan menunggu`;const el=$('v23StudentSelect'),old=el.value;el.innerHTML=activeRoster().map(x=>`<option value="${esc(x.nis)}">${esc(x.name)}</option>`).join('');if([...el.options].some(x=>x.value===old))el.value=old}
function renderV23Student(){const st=attendanceStats(attendanceForNis(profile?.nis));$('v23StudentNotice').textContent=`Kehadiran ${st.percentage}% (${st.hadir}/${st.total} hari) · ${leaveRequests.filter(x=>x.status==='Disetujui').length} pengajuan disetujui · ${leaveRequests.filter(x=>x.status==='Menunggu').length} menunggu`}
function report(nis){const st=attendanceStats(attendanceForNis(nis));const view=adminAcademicRows(),rr=view.filter(x=>String(x.nis)===String(nis)).sort((a,b)=>semesterRank(a.semester)-semesterRank(b.semester));const positions=isAdmin()?buildAcademicSummaries(view):new Map();const person=isAdmin()?activeRoster().find(x=>String(x.nis)===String(nis)):profile;return `<h2>Laporan individual</h2><p>${esc(person?.name)} · NIS ${esc(nis)} · ${esc(person?.kelas)}</p><p>Hadir ${st.hadir} | Sakit ${st.sakit} | Izin ${st.izin} | Alpa ${st.alpa} | ${st.percentage}%</p><h3>Akademik</h3>${rr.map(x=>`<h4>${esc(semesterLabel(x.semester))} · ${fmt(rowAvg(x))}${isAdmin()?` · Posisi ${esc(positions.get(slug(nis)+"_"+slug(x.semester))?.rank??"—")} / ${esc(positions.get(slug(nis)+"_"+slug(x.semester))?.classSize??"—")}`:""}</h4><p>${Object.entries(x.scores||{}).sort(([a],[b])=>compareSubjects(a,b)).map(([k,v])=>`${esc(subjectLabel(k))}: ${esc(v)}`).join(' · ')}</p>`).join('')}`}
function reportPositions(nis,rows,roster,source=records){return rows.map(r=>{const peers=roster.map(peer=>({nis:String(peer.nis),row:source.find(x=>String(x.nis)===String(peer.nis)&&semesterRank(x.semester)===semesterRank(r.semester))})).map(peer=>({nis:peer.nis,avg:rowAvg(peer.row)})).filter(peer=>Number.isFinite(peer.avg));const own=peers.find(peer=>peer.nis===nis);return {semester:semesterRank(r.semester),rank:own?1+peers.filter(peer=>peer.avg>own.avg).length:null,classSize:peers.length};});}
async function printReport(nis,selectedSemester,firstSemester){
 if(!isAdmin()){showPage("studentDocuments");return;}
 if(!profile||(!isAdmin()&&String(profile.nis)!==String(nis)))return;
 const person=isAdmin()?activeRoster().find(x=>String(x.nis)===String(nis)):profile;
 const rows=records.filter(x=>String(x.nis)===String(nis)).sort((a,b)=>semesterRank(a.semester)-semesterRank(b.semester));
 const draftInRange=(lo,hi)=>!adminDraftReady||adminDraftRows.some(r=>String(r.nis)===String(nis)&&(!semesterRank(r.semester)||(semesterRank(r.semester)>=lo&&semesterRank(r.semester)<=hi)));
 const all=attendanceForNis(nis), dates=all.map(x=>x.date).sort();
 const reportAtt=(start,end)=>{const a=all.filter(x=>x.date>=start&&x.date<=end), st=attendanceStats(a), expected=new Set(finalAttendanceRows().filter(x=>x.kelas===person?.kelas&&x.date>=start&&x.date<=end).map(x=>x.date));const months={};for(const x of a){const k=x.date.slice(0,7);const m=months[k]|| (months[k]={total:0,hadir:0});m.total++;if(x.status==='Hadir')m.hadir++;}return {...st,expected:Math.max(expected.size,st.total||0),months};};
 const w=window.open('','_blank');if(!w)return alert('Izinkan pop-up untuk mencetak.');
 w.document.write('<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Laporan PakKom</title><style>'+PakKomProgress.css+' .tools{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:16px;background:white;border-radius:12px;margin:12px}.tools label{display:flex;flex-direction:column;gap:6px;min-width:0}.tools input,.tools button{box-sizing:border-box;width:100%;min-width:0;padding:12px;border-radius:8px;border:1px solid #cbd5e1;font:inherit}.tools button{background:#234e70;color:white;font-weight:600}.tools button:disabled{background:#e5e7eb;color:#64748b}.tools #rec,.tools #publishReport,.tools #backReportBottom,.tools label:has(input[type=date]){grid-column:1/-1}.tools input[type=date]{display:block;appearance:none;-webkit-appearance:none;max-width:100%;min-width:0;text-align:left}.tools input[type=date]::-webkit-date-and-time-value{text-align:left;min-width:0}.report-nav{padding:12px;display:flex;align-items:center;gap:12px}.report-nav button{padding:12px;border:1px solid #cbd5e1;border-radius:8px;background:white;color:#234e70;font:inherit}#preview{padding:16px;text-align:center}#preview a{display:inline-block;padding:12px;color:#234e70;background:white;border-radius:8px} </style><body><header class="report-nav"><button id="backReport" type="button">← Kembali</button><strong>Laporan Siswa</strong></header><div class="tools"><label>Semester awal <input id="s1" type="number" min="1" max="6" value="1"></label><label>Semester akhir <input id="s2" type="number" min="1" max="6" value="6"></label><label>Mulai <input id="from" type="date"></label><label>Selesai <input id="to" type="date"></label><label>Tanggal dokumen <input id="docDate" type="date" required></label><input id="rec" maxlength="240" placeholder="Rekomendasi (opsional)"><button id="print">Unduh PDF</button><button id="openPreview">Buka Preview PDF</button><button id="publishReport">Publikasikan laporan</button><button id="backReportBottom" type="button">← Kembali</button></div><main id="preview"></main></body></html>');w.document.close();
 const backReport=()=>{try{window.focus();w.close();}catch(e){}if(!w.closed)w.location.replace(window.location.href);};w.document.getElementById('backReport').onclick=backReport;w.document.getElementById('backReportBottom').onclick=backReport;
 const uidIdentity=currentUser.uid;let identity;try{identity=await PakKomIdentity.load(db,uidIdentity)}catch(e){w.close();return alert(e.message)}if(currentUser?.uid!==uidIdentity||!isAdmin()){w.close();return;}
 const d=w.document, get=id=>d.getElementById(id);get('s2').value=Math.max(1,...rows.map(r=>semesterRank(r.semester)).filter(n=>n>=1&&n<=6));if(Number.isInteger(selectedSemester)&&selectedSemester>=1&&selectedSemester<=6){get('s1').value=Number.isInteger(firstSemester)&&firstSemester>=1&&firstSemester<=selectedSemester?firstSemester:selectedSemester;get('s2').value=selectedSemester;}get('docDate').value=today();get('from').value=dates[0]||today();get('to').value=dates.at(-1)||today();
 const updateDraftStatus=()=>{const blocked=draftInRange(+get('s1').value,+get('s2').value);get('publishReport').disabled=blocked;get('publishReport').textContent=blocked?'Draft — publikasi dikunci':'Publikasikan laporan';d.title=blocked?'DRAFT — Preview laporan':'Laporan PakKom';};get('s1').oninput=get('s2').oninput=updateDraftStatus;updateDraftStatus();
 let previewSeq=0,previewUrl=null;let previewPhoto=null;const ownerPhoto=users.find(u=>String(u.nis)===String(nis))?.uid;if(ownerPhoto)try{previewPhoto=(await db.collection('studentPhotos').doc(ownerPhoto).get()).data()?.photo||null}catch(e){};if(currentUser?.uid!==uidIdentity){w.close();return;}
 function reportOptions(){const start=get('from').value,end=get('to').value,s1=+get('s1').value,s2=+get('s2').value;if(!start||!end||start>end||!Number.isInteger(s1)||!Number.isInteger(s2)||s1<1||s2>6||s1>s2)throw Error('Periode tidak valid.');const chosen=rows.filter(r=>semesterRank(r.semester)>=s1&&semesterRank(r.semester)<=s2);return {person,nis,semesterStart:s1,semesterEnd:s2,positions:reportPositions(String(nis),chosen,activeRoster().filter(r=>r.kelas===person?.kelas)),rows:chosen,att:reportAtt(start,end),label:subjectLabel,documentDate:get('docDate').value||today(),period:dateID(start)+' – '+dateID(end),identity:PakKomIdentity.snapshot(identity,true),recommendation:get('rec').value,photo:previewPhoto,preview:true};}
 async function makePdf(download){if(!isAdmin()||currentUser?.uid!==uidIdentity)return;const seq=++previewSeq;get('print').disabled=get('openPreview').disabled=true;try{const blob=await PakKomPDF.report(reportOptions());if(seq!==previewSeq||w.closed||currentUser?.uid!==uidIdentity||!isAdmin())return;if(previewUrl)URL.revokeObjectURL(previewUrl);get('preview').textContent='PDF siap.';previewUrl=URL.createObjectURL(blob);const link=d.createElement('a');link.href=previewUrl;link.download='Laporan-'+String(person?.name||nis).replace(/[^a-zA-Z0-9 _-]/g,'').trim().replace(/ +/g,'-')+'-'+nis+'.pdf';if(download){d.body.append(link);link.click();link.remove();}else{link.removeAttribute('download');link.target='_blank';link.rel='noopener';link.textContent='Buka PDF di penampil perangkat';get('preview').replaceChildren(link);}}catch(e){w.alert(e.message)}finally{if(!w.closed){get('print').disabled=get('openPreview').disabled=false;}}}
 w.addEventListener('pagehide',()=>{if(previewUrl)URL.revokeObjectURL(previewUrl)});
 get('publishReport').onclick=async()=>{try{if(!isAdmin()||currentUser?.uid!==uidIdentity||draftInRange(+get('s1').value,+get('s2').value))return;const start=get('from').value,end=get('to').value,s1=+get('s1').value,s2=+get('s2').value;if(!start||!end||start>end||s1<1||s2>6||s1>s2)throw Error('Rentang tidak valid');if(!w.confirm('Publikasikan salinan laporan untuk siswa ini?'))return;const uid=currentUser.uid;const owner=users.find(u=>String(u.nis)===String(nis))?.uid;let photo=null;if(owner)try{photo=(await db.collection('studentPhotos').doc(owner).get()).data()?.photo||null}catch(e){};if(currentUser?.uid!==uid||!isAdmin()||draftInRange(s1,s2))return;const data={nis:String(nis),semesterStart:s1,semesterEnd:s2,positions:reportPositions(String(nis),records.filter(r=>String(r.nis)===String(nis)&&semesterRank(r.semester)>=s1&&semesterRank(r.semester)<=s2),activeRoster().filter(r=>r.kelas===person?.kelas)),person:{name:String(person?.name||nis),kelas:String(person?.kelas||'')},rows:records.filter(r=>String(r.nis)===String(nis)&&semesterRank(r.semester)>=s1&&semesterRank(r.semester)<=s2).map(r=>({semester:r.semester,scores:r.scores||{}})),att:reportAtt(start,end),documentDate:get('docDate').value||today(),period:dateID(start)+' – '+dateID(end),school:identity.school||'',teacher:identity.teacher||'',recommendation:get('rec').value,photo,identity:PakKomIdentity.snapshot(identity,true),status:'published',publishedAt:firebase.firestore.FieldValue.serverTimestamp()};await db.collection('publishedReports').doc(encodeURIComponent(String(nis))+'_sem_'+(s1===s2?s2:s1+'_'+s2)).set(data);w.alert('Laporan dipublikasikan.');}catch(e){w.alert(e.message)}};
 d.querySelectorAll('input').forEach(el=>el.addEventListener('input',()=>{previewSeq++;if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=null;}get('preview').textContent='Pengaturan berubah. Buat PDF kembali.';}));get('print').onclick=()=>makePdf(true);get('openPreview').onclick=()=>makePdf(false);get('preview').textContent='Atur periode lalu unduh atau buka preview PDF.';
}
$('documentIdentityBtn').onclick=async()=>{if(!isAdmin())return;const uid=currentUser.uid;try{await PakKomIdentity.open({db,uid,dialog,$,esc,allowed:()=>isAdmin()&&currentUser?.uid===uid})}catch(e){alert(e.message)}};
function dialog(html){$('v23Detail').innerHTML=html;$('v23Dialog').showModal()}
$('v23Close').onclick=()=>$('v23Dialog').close();
$('v23OpenProfile').onclick=async()=>{if(!isAdmin())return;const nis=$('v23StudentSelect').value;if(!nis)return;const uid=currentUser.uid;try{await ensureAdminHistory();if(currentUser?.uid!==uid||!isAdmin())return;const q=await db.collection('coaching').where('nis','==',nis).get();if(currentUser?.uid!==uid||!isAdmin())return;dialog(report(nis)+`<section id="adminPhotoPanel"><h3>Kelola foto siswa</h3><div id="adminPhotoPreview"></div><label>Unggah / ganti foto<input id="adminPhotoInput" type="file" accept="image/*"></label><button id="adminPhotoRemove" type="button" class="btn ghost">Hapus foto</button><p id="adminPhotoStatus" role="status"></p></section><section id="individualPublishPanel"><h3>Publikasi nilai semester</h3><div id="individualPublishRows"></div></section><button id="v23Print" class="btn ghost">Cetak / Simpan PDF</button><h3>Catatan privat wali kelas</h3>${q.docs.map(d=>`<p>${esc(d.data().date)} · ${esc(d.data().state)} — ${esc(d.data().note)}</p>`).join('')}<textarea id="v23Note" placeholder="Catatan pembinaan"></textarea><select id="v23State"><option>Perlu tindak lanjut</option><option>Dalam pemantauan</option><option>Selesai</option></select><button id="v23SaveNote" class="btn primary">Simpan catatan</button>`);bindAdminPhoto(nis).catch(e=>console.warn('Foto siswa',e));renderIndividualPublish(nis);$('v23Print').onclick=()=>printReport(nis);$('v23SaveNote').onclick=async()=>{const note=$('v23Note').value.trim();if(!note)return;try{await db.collection('coaching').add({nis,note,state:$('v23State').value,date:today(),actor:currentUser.uid});$('v23Dialog').close();$('v23OpenProfile').click()}catch(e){alert(e.message)}}}catch(e){alert(e.message)}};
$('v23Audit').onclick=async()=>{if(!isAdmin())return;try{const q=await db.collection('auditLog').orderBy('at','desc').limit(100).get();dialog('<h3>100 koreksi terbaru</h3>'+q.docs.map(d=>{const x=d.data();return `<p>${esc(x.date)} · ${esc(x.nis)} · ${esc(x.before)} → ${esc(x.after)} · ${esc(x.actor)}</p>`}).join(''))}catch(e){alert(e.message)}};
$('v23Integrity').onclick=()=>{const seen=new Set(),dup=[],bad=[];for(const x of attendance){const k=x.nis+'|'+x.date;if(seen.has(k))dup.push(k);seen.add(k);if(!x.nis||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)||!normalizeStatus(x.status))bad.push(x.id)}$('v23IntegrityResult').textContent=`Duplikat: ${dup.length}; data tidak valid: ${bad.length}. ${dup.slice(0,10).join(', ')}. Tidak ada data dihapus.`};
$('v23Refresh').onclick=async()=>{const b=$('v23Refresh');if(b.disabled)return;b.disabled=true;try{await loadRoleData();if(isAdmin())await refreshAcademicDrafts();const ok=await loadCalendar();if(ok&&!liveStops.length&&Date.now()>=quotaPauseUntil){$('systemNotice').textContent='';startLive();}pageCache.clear();renderAdminDashboard();renderRecap();alert(ok?'Sinkronisasi selesai.':'Data dimuat, kalender belum terverifikasi.');}catch(e){alert(e.code==='resource-exhausted'?'Kuota Firestore habis. Tunggu reset harian sebelum mencoba lagi.':e.message)}finally{b.disabled=false}};

$('v23Export').onclick=async()=>{if(!isAdmin())return;const uid=currentUser.uid;try{await ensureExcel()}catch(e){alert(e.message);return}if(currentUser?.uid!==uid||!isAdmin())return;const p=recapPeriod();if(!p.valid)return alert('Periode tidak valid.');try{await ensureRecapPeriod(p)}catch(e){alert(e.message);return}if(currentUser?.uid!==uid||!isAdmin())return;const data=activeRoster().map(x=>{const a=attendanceStats(attendance.filter(r=>String(r.nis)===String(x.nis)&&(p.mode==='custom'?r.date>=p.start&&r.date<=p.end:r.date.startsWith(p.month))));return {NIS:String(x.nis),Nama:x.name,Hadir:a.hadir,Sakit:a.sakit,Izin:a.izin,Alpa:a.alpa,'Hari tercatat':a.total,'Persentase hadir':a.percentage}});const w=XLSX.utils.book_new();XLSX.utils.book_append_sheet(w,XLSX.utils.json_to_sheet(data),'Rekap');XLSX.writeFile(w,`Rekap-${p.month||p.start+'-'+p.end}.xlsx`)};

function reportRangeLabel(data){const ranks=(data.rows||[]).map(r=>semesterRank(r.semester)).filter(n=>Number.isInteger(n)&&n>=1&&n<=6);const lo=data.semesterStart||Math.min(...ranks),hi=data.semesterEnd||Math.max(...ranks);return Number.isFinite(lo)&&Number.isFinite(hi)?'Semester '+lo+(lo===hi?'':'–'+hi):'Perkembangan';}
async function loadDocuments(){
 const uid=currentUser?.uid,nis=String(profile?.nis||''),el=$('studentDocsBody'),card=$('publishedReportCard'),status=$('studentDocsStatus');
 const allowed=()=>isStudent()&&currentUser?.uid===uid&&String(profile?.nis||'')===nis;
 card.classList.remove('hidden');el.replaceChildren();status.textContent='Memuat laporan…';
 if(!allowed())return;
 try{
 const q=await db.collection('publishedReports').where('nis','==',nis).where('status','==','published').get({source:'server'});
 if(!allowed())return;
 status.textContent=q.empty?'Belum ada laporan yang dipublikasikan wali kelas.':'';
 const docs=q.docs.slice().sort((a,b)=>Math.max(0,...(b.data().rows||[]).map(r=>semesterRank(r.semester)))-Math.max(0,...(a.data().rows||[]).map(r=>semesterRank(r.semester))));
 for(const doc of docs){
 const data=doc.data(),item=document.createElement('div');item.className='card';
 const title=document.createElement('strong');title.textContent='Laporan '+reportRangeLabel(data);
 const meta=document.createElement('p');meta.className='muted';meta.textContent=data.documentDate||'';
 item.append(title,meta);
 for(const preview of [true,false]){
 const b=document.createElement('button');b.type='button';b.className=preview?'btn ghost':'btn primary';b.textContent=preview?'Lihat PDF':'Unduh PDF';item.append(b);
 b.onclick=async()=>{
 if(!allowed())return;b.disabled=true;
 let tab=null;if(preview){tab=window.open('','_blank');if(!tab){b.disabled=false;return alert('Izinkan pop-up untuk preview.');}tab.opener=null;tab.document.body.textContent='Memuat PDF…';}
 try{
 const fresh=await doc.ref.get({source:'server'});
 if(!allowed()||!fresh.exists||fresh.data().status!=='published'||String(fresh.data().nis)!==nis)throw Error('Laporan tidak tersedia.');
 const blob=await PakKomPDF.report({...fresh.data(),label:subjectLabel,preview:true});
 if(!allowed())throw Error('Sesi berakhir.');
 const url=URL.createObjectURL(blob);
 if(preview){if(!tab.closed)tab.location.href=url;}else{const link=document.createElement('a');link.href=url;link.download='Laporan-'+nis+'-'+reportRangeLabel(fresh.data()).replace(/\s+/g,'-').replace('–','-')+'.pdf';document.body.append(link);link.click();link.remove();}
 setTimeout(()=>URL.revokeObjectURL(url),60000);
 }catch(e){if(tab&&!tab.closed)tab.close();if(allowed())alert(e.message);}
 finally{b.disabled=false;}
 };
 }
 el.append(item);
 }
 }catch(e){if(allowed())status.textContent='Gagal memuat laporan: '+e.message;}
}
$('publicationControl').onclick=async()=>{if(!isAdmin())return;const uid=currentUser.uid;try{const q=await db.collection('publishedReports').get();if(currentUser?.uid!==uid)return;dialog('<h3>Publikasi laporan</h3>'+ (q.docs.map((d,i)=>'<p>'+esc(d.data().person?.name||d.id)+' · '+esc(reportRangeLabel(d.data()))+' · '+esc(d.data().status)+' <button class="btn ghost" data-pub="'+i+'">'+(d.data().status==='published'?'Tarik':'Publikasikan ulang')+'</button></p>').join('')||'<p>Belum ada laporan. Buka profil siswa untuk menerbitkan.</p>'));$('v23Detail').querySelectorAll('[data-pub]').forEach(b=>b.onclick=async()=>{if(currentUser?.uid!==uid||!isAdmin())return;const d=q.docs[+b.dataset.pub];try{await d.ref.update({status:d.data().status==='published'?'withdrawn':'published'});$('v23Dialog').close();$('publicationControl').click()}catch(e){alert(e.message)}})}catch(e){alert(e.message)}};
const awardsUI=window.installPakKomAwards({$,esc,semesterRank,subjectLabel,today,isAdmin,activeRoster,finalAttendanceRows,getStudentAwards,state:()=>({profile,currentUser,db,records,previewRecords:adminAcademicRows(),hasAcademicDrafts:isAdmin()&&(!adminDraftReady||adminDraftRows.length>0),users})});

// Kalender sekolah: shared private application scope.
const SC_TYPES={active:'Masuk sekolah',holiday:'Libur',leave:'Cuti bersama'};
function scKind(k){return k==='active'||k==='leave'?k:'holiday';}
let calMonth=today().slice(0,7),calSelected=new Set(),calMulti=false;
function renderSmartCalendar(){const el=$('smartCalendar');if(!el||!isAdmin())return;const [y,m]=calMonth.split('-').map(Number),n=new Date(y,m,0).getDate(),offset=(new Date(y,m-1,1).getDay()+6)%7,dates=Array.from({length:n},(_,i)=>`${calMonth}-${String(i+1).padStart(2,'0')}`),roster=new Set(activeRoster().map(r=>String(r.nis))),total=roster.size,settings=schoolDays.get('_settings')||{};const selected=[...calSelected].sort();el.innerHTML=`${calendarReady?'':`<p role="status" class="sc-help">Kalender belum terverifikasi. ${esc(calendarErrorText||'Memuat pengaturan server…')} Status sementara; penyimpanan dikunci.</p><button data-action="retry" class="btn">Coba lagi</button>`}<div class="sc-nav"><button data-step="-1">‹</button><strong>${new Date(y,m-1,1).toLocaleDateString('id-ID',{month:'long',year:'numeric'})}</strong><button data-step="1">›</button></div><p>${dates.filter(d=>calendarStatus(d).kind==='active').length} hari masuk · ${dates.filter(d=>calendarStatus(d).kind!=='active').length} hari libur</p><label><input type="checkbox" id="scMulti" ${calMulti?'checked':''}> Pilih banyak tanggal</label><div class="sc-grid">${['Sen','Sel','Rab','Kam','Jum','Sab','Min'].map(d=>`<small>${d}</small>`).join('')}${'<span></span>'.repeat(offset)}${dates.map((d,i)=>{const st=calendarStatus(d),r=new Set(attendanceForDate(d).filter(x=>roster.has(String(x.nis))).map(x=>String(x.nis))).size;return `<button class="sc-day sc-${scKind(st.kind)} ${calSelected.has(d)?'sc-selected':''}" data-date="${d}" title="${esc(CAL_NAMES[st.kind]+(st.name?' · '+st.name:''))}">${i+1}${(r||st.kind==='active'&&d<=today())&&total?`<small class="sc-mark ${r===total?'complete':r?'partial':'missing'}">${r}/${total}</small>`:''}</button>`}).join('')}</div><div class="sc-legend">${Object.entries(SC_TYPES).map(([k,v])=>`<span class="sc-${k}">${v}</span>`).join('')}</div><p class="sc-help">Rekap: hijau lengkap · kuning sebagian · merah belum. Tahun selain 2026 belum memiliki daftar libur bawaan.</p><h4>${selected.length?esc(selected.length===1?selected[0]:`${selected.length} tanggal dipilih · ${selected[0]} s.d. ${selected[selected.length-1]}`):'Pilih tanggal pada kalender'}</h4><label>Status<select id="scKind">${Object.entries(SC_TYPES).map(([k,v])=>`<option value="${k}" ${selected.length===1&&scKind(calendarStatus(selected[0]).kind)===k?'selected':''}>${v}</option>`).join('')}</select></label><label>Keterangan<input id="scNote" value="${esc(selected.length===1?calendarStatus(selected[0]).name||(scKind(calendarStatus(selected[0]).kind)!==calendarStatus(selected[0]).kind?CAL_NAMES[calendarStatus(selected[0]).kind]:''):'')}"></label><div class="sc-actions"><button class="btn primary" data-action="save" ${selected.length&&calendarReady?'':'disabled'}>Simpan status</button><button class="btn" data-action="reset" ${selected.length&&calendarReady?'':'disabled'}>Reset bawaan</button>${selected.length===1?'<button class="btn" data-action="attendance">Buka rekap tanggal</button>':''}</div><details><summary>Atur rentang tanggal</summary><label>Mulai<input type="date" id="scStart" value="${selected[0]||calMonth+'-01'}"></label><label>Selesai<input type="date" id="scEnd" value="${selected[selected.length-1]||calMonth+'-01'}"></label><button class="btn" data-action="range">Pilih rentang</button></details><details><summary>Pengaturan hari sekolah</summary><div class="sc-week">${['Min','Sen','Sel','Rab','Kam','Jum','Sab'].map((d,i)=>`<label><input type="checkbox" data-week="${i}" ${(Array.isArray(settings.days)?settings.days:[1,2,3,4,5]).includes(i)?'checked':''}>${d}</label>`).join('')}</div><label><input type="checkbox" id="scCuti" ${settings.cuti!==false?'checked':''}> Cuti bersama otomatis</label><button class="btn" data-action="settings" ${calendarReady?'':'disabled'}>Simpan pola</button></details><details><summary>Daftar libur bulan ini</summary>${dates.filter(d=>calendarStatus(d).kind!=='active'&&calendarStatus(d).kind!=='weekend').map(d=>`<p>${d} · ${esc(calendarStatus(d).name||CAL_NAMES[calendarStatus(d).kind])}</p>`).join('')||'<p>Tidak ada libur khusus.</p>'}</details>`;}
$('smartCalendar').addEventListener('change',e=>{if(e.target.id==='scMulti'){calMulti=e.target.checked;if(!calMulti&&calSelected.size>1){calSelected=new Set([[...calSelected].sort()[0]]);renderSmartCalendar();}}});
$('smartCalendar').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b||!isAdmin())return;if(b.dataset.step){const [y,m]=calMonth.split('-').map(Number),d=new Date(y,m-1+Number(b.dataset.step),1);calMonth=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;calSelected.clear();renderSmartCalendar();return;}if(b.dataset.date){const d=b.dataset.date;if(!calMulti)calSelected.clear();if(calMulti&&calSelected.has(d))calSelected.delete(d);else calSelected.add(d);renderSmartCalendar();return;}const action=b.dataset.action;if(!action)return;if(action==='retry'){await loadCalendar();return;}if(action==='range'){const a=$('scStart').value,z=$('scEnd').value;if(!a||!z||a>z)return alert('Rentang tidak valid');const list=[];for(let d=new Date(a+'T00:00:00Z');d.toISOString().slice(0,10)<=z;d.setUTCDate(d.getUTCDate()+1)){list.push(d.toISOString().slice(0,10));if(list.length>366)return alert('Maksimal 366 hari');}calSelected=new Set(list);calMulti=true;renderSmartCalendar();return;}if(action==='attendance'){const d=[...calSelected][0];openSub('today');$('attendanceDate').value=d;renderAttendanceToday();return;}if(!calendarReady)return alert('Kalender belum terverifikasi');const kind=$('scKind').value,note=$('scNote').value.trim(),dates=[...calSelected];if(action!=='settings'&&!dates.length)return;if(action==='save'&&kind!=='active'&&confirm('Hapus juga kehadiran dan pengajuan pada tanggal pilihan? Pilih Batal untuk mempertahankan data.')){await removeAttendance({dates,holiday:{kind,name:note||SC_TYPES[kind]}});return;}if(action!=='settings'&&dates.some(d=>attendanceForDate(d).length)&&!confirm('Tanggal memiliki data kehadiran. Data tetap disimpan. Lanjutkan?'))return;b.disabled=true;try{const batch=db.batch();if(action==='settings'){const days=[...document.querySelectorAll('[data-week]:checked')].map(x=>Number(x.dataset.week));if(!days.length)throw Error('Pilih minimal satu hari');batch.set(db.collection('schoolDays').doc('_settings'),{days,cuti:$('scCuti').checked});}else for(const d of dates){const ref=db.collection('schoolDays').doc(d);if(action==='reset')batch.delete(ref);else {if(!Object.prototype.hasOwnProperty.call(SC_TYPES,kind))throw Error('Status tidak valid');batch.set(ref,{kind,name:note||SC_TYPES[kind]});}}await batch.commit();if(!await loadCalendar())alert("Perubahan dikirim, tetapi pembacaan ulang gagal. Coba lagi.");}catch(err){alert(err.message)}finally{b.disabled=false;}});


$('smartReportCenter').onclick=async()=>{
 if(!isAdmin())return;
 if(activePage!=='adminReports'){showPage('adminReports');return;}
 const uid=currentUser.uid, generation=navigationGeneration, allowed=()=>isAdmin()&&currentUser?.uid===uid;
 const currentPage=()=>allowed()&&activePage==='adminReports'&&navigationGeneration===generation;
 $('reportCenterBody').textContent='Memuat laporan...';
 try{
 await ensureAdminHistory();
 if(!currentPage())return;
 if(!adminDraftReady)try{await refreshAcademicDrafts();}catch(e){console.warn('Report draft verification',e);}
 if(!currentPage())return;
 const roster=activeRoster(), rows=records;
 const classes=[...new Set(roster.map(r=>String(r.kelas||'')).filter(Boolean))].sort();
 $('reportCenterBody').innerHTML=('<h3>Smart Report Center</h3><p class="muted">PDF A4 · Pengaturan kelas</p><div class="src-settings"><label>Kelas<select id="srcClass">'+classes.map(c=>'<option>'+esc(c)+'</option>').join('')+'</select></label><label>Semester awal<select id="srcSemesterStart">'+[1,2,3,4,5,6].map(n=>'<option value="'+n+'">Sem '+n+'</option>').join('')+'</select></label><label>Semester akhir<select id="srcSemester">'+[1,2,3,4,5,6].map(n=>'<option value="'+n+'">Sem '+n+'</option>').join('')+'</select></label><label>Kehadiran mulai<input id="srcFrom" type="date"></label><label>Kehadiran sampai<input id="srcTo" type="date"></label><label>Tanggal dokumen<input id="srcDate" type="date"></label></div><label>Sumber nilai<select id="srcSource"><option value="official">Nilai resmi saja</option><option value="preview">Nilai resmi + draft terbaru (khusus admin)</option></select></label><p id="srcCoverage" role="status"></p><p id="srcRangeStatus" class="muted"></p><p id="srcDraftStatus" role="status"></p><button class="btn ghost" id="srcVerifyDraft">Periksa status nilai</button><button class="btn primary" id="srcGenerate">Generate laporan kelas</button><p id="srcProgress" role="status"></p><div class="src-actions"><button class="btn ghost" id="srcCombined" disabled>Unduh PDF gabungan</button><button class="btn ghost" id="srcZip" disabled>Unduh ZIP per siswa</button></div><p id="srcBulkStatus" role="status"></p><button class="btn primary" id="srcPublish" disabled>Publikasikan laporan kelas</button><label>Cari siswa<input id="srcSearch" type="search" placeholder="Nama atau NIS"></label><p id="srcCount" role="status"></p><div id="srcList" class="history-list"></div>');
 const root=$('srcList'), live=()=>currentPage()&&root.isConnected&&$('srcList')===root;
 const settings=['srcClass','srcSemesterStart','srcSemester','srcSource','srcFrom','srcTo','srcDate'];
 const results=new Map();let busy=false;
 $('srcSemester').value=String(Math.max(1,...rows.map(r=>semesterRank(r.semester)).filter(n=>n>=1&&n<=6)));
 $('srcSemesterStart').value='1';
 $('srcSource').value=adminDraftReady&&adminDraftRows.length?'preview':'official';
 const dates=finalAttendanceRows().map(x=>x.date).filter(Boolean).sort();
 $('srcFrom').value=dates[0]||today();$('srcTo').value=dates.at(-1)||today();$('srcDate').value=today();
 const classRoster=()=>roster.filter(r=>String(r.kelas)===$('srcClass').value);
 const lo=()=>Number($('srcSemesterStart').value),hi=()=>Number($('srcSemester').value),inRange=n=>n>=lo()&&n<=hi(),rangeName=()=>lo()===hi()?String(hi()):lo()+'-'+hi();
 const draftBlocked=()=>!adminDraftReady||adminDraftRows.some(d=>(!semesterRank(d.semester)||inRange(semesterRank(d.semester)))&&(String(d.kelas||'')===$('srcClass').value||classRoster().some(r=>String(r.nis)===String(d.nis))||!d.kelas));
 const preview=()=>$('srcSource').value==='preview'; const sourceRows=()=>preview()&&adminDraftReady?adminAcademicRows():records; const selectedRows=r=>sourceRows().filter(x=>String(x.nis)===String(r.nis)&&inRange(semesterRank(x.semester))); const reportRows=r=>Array.from({length:hi()-lo()+1},(_,i)=>selectedRows(r).find(x=>semesterRank(x.semester)===lo()+i)||{semester:'Semester '+(lo()+i),scores:{}});
 const safeName=v=>String(v||'').replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,80);
 const fileName=r=>'Laporan-'+safeName(r.name)+'-'+safeName(r.nis)+'-Sem-'+rangeName()+'.pdf';
 function saveBlob(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
 function render(){
 if(!live())return;
 $('srcCoverage').textContent=Array.from({length:hi()-lo()+1},(_,i)=>{const n=lo()+i;return 'S'+n+': '+classRoster().filter(r=>selectedRows(r).some(x=>semesterRank(x.semester)===n)).length+'/'+classRoster().length;}).join(' · ');
 $('srcRangeStatus').textContent='Perkembangan akademik · Semester '+rangeName();
 $('srcDraftStatus').textContent=!adminDraftReady?'Status draft belum terverifikasi. PDF nilai resmi dapat dibuat; publikasi dikunci.':draftBlocked()?'Ada draft pada rentang ini. pilih sumber nilai; publikasi dikunci.':'Nilai semester terpilih terverifikasi.';
 $('srcGenerate').disabled=busy||(preview()&&!adminDraftReady)||!classRoster().some(r=>selectedRows(r).length);$('srcVerifyDraft').disabled=busy;
 const eligible=classRoster().filter(r=>selectedRows(r).length), readyCount=eligible.filter(r=>results.get(String(r.nis))?.blob).length, skipped=classRoster().length-eligible.length;
 const complete=eligible.length>0&&eligible.every(r=>results.get(String(r.nis))?.blob);
 $('srcCombined').disabled=$('srcZip').disabled=busy||!complete;$('srcPublish').disabled=busy||!complete||preview()||draftBlocked();
 $('srcBulkStatus').textContent=(complete?readyCount+' PDF siap diunduh.':readyCount+'/'+eligible.length+' PDF siap. Selesaikan generate siswa yang memiliki nilai.')+(skipped?' '+skipped+' siswa tanpa nilai tidak disertakan.':'');
 const q=$('srcSearch').value.trim().toLowerCase(),list=classRoster().filter(r=>[r.name,r.nis].some(v=>String(v||'').toLowerCase().includes(q)));
 $('srcCount').textContent=list.length+' siswa';root.replaceChildren();
 for(const r of list){
 const item=document.createElement('div');item.className='card';
 const title=document.createElement('strong');title.textContent=r.name||r.nis;
 const status=document.createElement('p');status.className='muted';
 const ready=selectedRows(r).length>0, result=results.get(String(r.nis));
 item.dataset.ready=String(!!result?.blob);status.textContent=result?.blob?'PDF siap':result?.error?'Gagal: '+result.error:ready?'Nilai tersedia':'Nilai belum tersedia';
 const b=document.createElement('button');b.type='button';b.className='btn primary';b.textContent=result?.blob?'Unduh PDF':'Buka laporan';b.disabled=busy||!ready;
 b.onclick=()=>{if(!live())return;if(!result?.blob){generate([r]);return;}saveBlob(result.blob,fileName(r));};
 item.append(title,status,b);
 if(result?.blob){
 const preview=document.createElement('button');preview.type='button';preview.className='btn ghost';preview.textContent='Lihat PDF';preview.disabled=busy;
 preview.onclick=()=>{if(!live())return;const url=URL.createObjectURL(result.blob);const link=document.createElement('a');link.href=url;link.target='_blank';link.rel='noopener noreferrer';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);};item.append(preview);
 }
 if(ready){const retry=document.createElement('button');retry.type='button';retry.className='btn ghost';retry.textContent=result?'Generate ulang':'Generate PDF';retry.disabled=busy;retry.onclick=()=>generate([r]);item.append(retry);}
 root.append(item);
 }
 }
 for(const id of settings)$(id).onchange=()=>{if(lo()>hi()){if(id==='srcSemesterStart')$('srcSemester').value=String(lo());else $('srcSemesterStart').value=String(hi());}results.clear();$('srcProgress').textContent='Pengaturan berubah. Generate kembali.';render();};
 $('srcSearch').oninput=render;

 async function generate(targets){
 if(busy||!live()||(preview()&&!adminDraftReady))return;
 const start=$('srcFrom').value,end=$('srcTo').value,documentDate=$('srcDate').value;
 if(!start||!end||start>end||!documentDate)return alert('Periode tidak valid.');
 const list=(targets||classRoster()).filter(r=>selectedRows(r).length);
 if(!list.length)return alert('Tidak ada nilai untuk semester ini.');
 
 busy=true;if(!targets)results.clear();else for(const r of list)results.delete(String(r.nis));for(const id of [...settings,'srcGenerate'])$(id).disabled=true;render();
 let done=0,failed=0;
 try{
 const identity=PakKomIdentity.snapshot(await PakKomIdentity.load(db,uid),true);
 for(const person of list){
 if(!live())break;
 const nis=String(person.nis);
 try{
 const all=attendanceForNis(nis).filter(x=>x.date>=start&&x.date<=end),st=attendanceStats(all),months={};
 for(const x of all){const k=x.date.slice(0,7),m=months[k]||(months[k]={total:0,hadir:0});m.total++;if(x.status==='Hadir')m.hadir++;}
 const expected=new Set(finalAttendanceRows().filter(x=>x.kelas===person.kelas&&x.date>=start&&x.date<=end).map(x=>x.date)).size;
 let photo=null;const owner=users.find(u=>String(u.nis)===nis)?.uid;
 if(owner)try{photo=(await db.collection('studentPhotos').doc(owner).get()).data()?.photo||null;}catch(e){}
 if(!live())break;
 if(!selectedRows(person).length)throw Error('Nilai tidak tersedia');const freshRows=reportRows(person);
 const positions=reportPositions(nis,freshRows,classRoster(),sourceRows());
 const snapshot={nis,positions,person:{name:String(person.name||nis),kelas:String(person.kelas||'')},rows:freshRows.map(r=>({semester:r.semester,scores:r.scores||{}})),att:{...st,expected:Math.max(expected,st.total||0),months},documentDate,period:dateID(start)+' – '+dateID(end),identity,photo,semesterNumber:hi(),semesterStart:lo(),semesterEnd:hi()};
 const blob=await PakKomPDF.report({...snapshot,label:subjectLabel,preview:true,academicPreview:preview()});
 if(!live())break;
 results.set(nis,{blob,snapshot});done++;
 }catch(e){if(!live())break;results.set(nis,{error:e.message||'PDF gagal'});failed++;}
 $('srcProgress').textContent=done+' berhasil · '+failed+' gagal · '+(done+failed)+'/'+list.length;render();
 }
 }catch(e){if(live())$('srcProgress').textContent=e.message;}
 finally{busy=false;if(live()){for(const id of [...settings,'srcGenerate'])$(id).disabled=false;render();}}
 }
 async function bulk(kind){
 if(busy||!live())return;
 const list=classRoster().filter(r=>selectedRows(r).length);if(!list.length||!list.every(r=>results.get(String(r.nis))?.blob))return;
 
 busy=true;for(const id of [...settings,'srcGenerate'])$(id).disabled=true;render();
 try{
 const prefix='Laporan-'+safeName($('srcClass').value)+'-Sem-'+rangeName();
 const entries=list.map(r=>({name:fileName(r),blob:results.get(String(r.nis)).blob}));
 const blob=await window.PakKomBulkReports.build(kind,entries,live);
 if(live())saveBlob(blob,prefix+(kind==='zip'?'.zip':'.pdf'));
 }catch(e){if(live())alert(e.message);}
 finally{busy=false;if(live()){for(const id of [...settings,'srcGenerate'])$(id).disabled=false;render();}}
 }
 $('srcPublish').onclick=async()=>{
 if(busy||!live()||preview()||draftBlocked())return;
 const list=classRoster().filter(r=>selectedRows(r).length);if(!list.length||list.length>500||!list.every(r=>results.get(String(r.nis))?.snapshot))return;
 if(!confirm('Publikasikan '+list.length+' laporan rentang semester '+rangeName()+' kepada siswa? Laporan rentang yang sama akan diperbarui.'))return;
 busy=true;for(const id of [...settings,'srcGenerate'])$(id).disabled=true;render();
 try{
 const batch=db.batch();
 for(const r of list){
 const data=results.get(String(r.nis)).snapshot;
 const current=reportRows(r).map(x=>({semester:x.semester,scores:x.scores||{}}));
 if(JSON.stringify(current)!==JSON.stringify(data.rows))throw Error('Nilai berubah. Generate ulang sebelum publikasi.');
 const key=encodeURIComponent(data.nis)+'_sem_'+(data.semesterStart===data.semesterEnd?data.semesterEnd:data.semesterStart+'_'+data.semesterEnd);
 batch.set(db.collection('publishedReports').doc(key),{...data,status:'published',publishedAt:firebase.firestore.FieldValue.serverTimestamp()});
 }
 if(!live()||draftBlocked())return;
 await batch.commit();if(live())$('srcProgress').textContent=list.length+' laporan dipublikasikan.';
 }catch(e){if(live())alert(e.message);}
 finally{busy=false;if(live()){for(const id of [...settings,'srcGenerate'])$(id).disabled=false;render();}}
 };
 $('srcCombined').onclick=()=>bulk('pdf');
 $('srcZip').onclick=()=>bulk('zip');
 $('srcVerifyDraft').onclick=async()=>{if(busy||!live())return;busy=true;results.clear();$('srcProgress').textContent='Status nilai diperiksa ulang. Generate kembali.';render();try{await refreshAcademicDrafts();}catch(e){if(live())alert('Verifikasi nilai gagal: '+e.message);}finally{busy=false;if(live())render();}};
 $('srcGenerate').onclick=()=>generate();
 render();
 }catch(e){if(currentPage())$('reportCenterBody').textContent='Laporan belum dapat dimuat. Buka kembali menu Laporan. '+e.message;}
};

init();
})();

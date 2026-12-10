import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../../../', import.meta.url);
const output = new URL('../public/', import.meta.url);
await mkdir(output, { recursive: true });
for (const file of ['style.css', 'calendar.css', 'manifest.webmanifest', 'icon.svg', 'identity.js',
  'pdf-engine.js', 'progress-report.js', 'awards.js', 'template-upload-pakkom-student-analytics.xlsx']) {
  await cp(new URL(file, root), new URL(file, output));
}
for (const file of ['adapter.js', 'cache.js', 'reset.html', 'reset.js', 'verify-email.html', 'verify-email.js', 'v25.css', 'settings.js']) {
  await cp(new URL(file, import.meta.url), new URL(file, output));
}

const libraries = new Map([
  ['chart.umd.js', 'chart.js/dist/chart.umd.js'],
  ['xlsx.full.min.js', 'xlsx/dist/xlsx.full.min.js'],
  ['jspdf.umd.min.js', 'jspdf/dist/jspdf.umd.min.js']
]);
for (const [file, path] of libraries) {
  await cp(new URL('../node_modules/' + path, import.meta.url), new URL(file, output));
}
const pdf = await readFile(new URL('pdf-engine.js', root), 'utf8');
await writeFile(new URL('pdf-engine.js', output), pdf.replace(
  'https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js', '/jspdf.umd.min.js'
));

let html = await readFile(new URL('index.html', root), 'utf8');
html = html.replace(' oncancel="event.preventDefault()"', '').replace(/^<script src="[^"]*firebase[^"]*"><\/script>\r?\n/gm, '')
  .replace('</head>', '<link rel="stylesheet" href="/v25.css">\n</head>')
  .replace('https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js', '/chart.umd.js')
  .replace('<script src="app.js?v=23.10"></script>',
    '<script src="cache.js?v=25"></script>\n<script src="adapter.js?v=25"></script>\n<script src="app.js?v=25"></script>\n<script src="settings.js?v=25"></script>')
  .replace('Email admin atau NIS', 'Email atau NIS')
  .replace(/(<button class="link-btn" id="forgotPasswordBtn" type="button">)Lupa password admin\?<\/button>/,
    '$1Lupa password?</button>\n<a class="link-btn" href="/verify-email.html">Verifikasi Email</a>')
  .replace('Tambahkan satu siswa tanpa upload Excel. Akun login, profil siswa, dan roster kehadiran dibuat otomatis.',
    'Simpan data siswa menggunakan ID kelas. Akun masuk disiapkan melalui Neon Auth.')
  .replace(/<label>Password Awal[\s\S]*?<\/label>/, '')
  .replace('>Tambah Siswa</button>', '>Simpan data siswa</button>');
await writeFile(new URL('index.html', output), html);

let app = await readFile(new URL('app.js', root), 'utf8');
function replace(source, replacement) {
  if (!app.includes(source)) throw Error('Source V23.10 berubah: ' + source);
  app = app.replace(source, replacement);
}
function section(first, last, replacement) {
  const start = app.indexOf(first);
  const end = app.indexOf(last, start);
  if (start < 0 || end < 0) throw Error('Source V23.10 berubah: ' + first);
  app = app.slice(0, start) + replacement + '\n' + app.slice(end);
}
section('const APPS_SCRIPT_URL=', 'let records=', `let auth = PakKomV25.session, db = PakKomV25.data;
let currentUser = null, profile = null;`);
section('function studentEmail(', 'function isAdmin(', '');
section('async function init()', 'async function handleAuthState', `async function init() {
  $('celebrationDialog').addEventListener('cancel', event => event.preventDefault());
  setBoot('Memulihkan sesi…');
  await auth.onAuthStateChanged(handleAuthState);
}`);
replace('    try{await auth.signOut()}catch(_){}',
  '    showLogin();');
replace('Profil akses belum tersedia di Firestore.', 'Profil akses belum tersedia.');
replace('try{await auth.signInWithEmailAndPassword(email,pw)}',
  'try{await auth.signInWithEmailAndPassword(email,pw); $("loginPassword").value="";}');
replace('const email=id.includes("@")?id:studentEmail(id);', 'const email=id;');

replace('Reset password siswa dilakukan oleh admin.', 'Masukkan email akun Anda.');
replace('Email reset password sudah dikirim.', 'Jika email terdaftar, tautan reset akan dikirim.');
replace('const vals=Object.values(r?.scores||{}).map(Number).filter(Number.isFinite);',
  'const vals=Object.values(r?.scores||{}).filter(value => value !== null && value !== undefined && String(value).trim() !== "").map(Number).filter(Number.isFinite);');
replace('const n=Number(row[k]);if(Number.isFinite(n))scores[normalizeScoreKey(k)]=n',
  'const raw=row[k], key=normalizeScoreKey(k);if(raw==null || String(raw).trim()==="" || !key)return;const n=typeof raw==="number"||typeof raw==="string"?Number(raw):NaN;if(!Number.isFinite(n)||n<0||n>100)throw Error("Nilai di luar rentang 0–100 pada "+k);if(Object.hasOwn(scores,key))throw Error("Kolom mata pelajaran duplikat: "+k);scores[key]=n');
replace('const m={};Object.keys(row)', 'const m=Object.create(null);Object.keys(row)');
replace('const scores={};Object.keys(row)', 'const scores=Object.create(null);Object.keys(row)');
section('function dateDaysAgo(days)', 'function renderAttentionList()', `
function dateDaysAgo(days) {
  const day = new Date(today() + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() - days);
  return day.toISOString().slice(0, 10);
}
`);
replace('const drops=Object.keys(last.scores||{}).filter(k=>Number.isFinite(Number(last.scores[k]))&&Number.isFinite(Number(prev.scores?.[k]))&&Number(prev.scores[k])-Number(last.scores[k])>=10);',
  'const score = value => value == null || String(value).trim() === "" ? NaN : Number(value);const drops=Object.keys(last.scores||{}).filter(k=>score(prev.scores?.[k])-score(last.scores[k])>=10);');
section('function titlePreference(value)', 'function activeTitle',
  'function titlePreference() { return celebrationState?.title || ""; }');
replace('titlePreference(id);if(color===t){renderStudentTheme();return;}await saveCelebration(color,[]);',
  'await saveCelebration(color,[],id);');
replace('async function saveCelebration(theme,ids)', 'async function saveCelebration(theme,ids,title=titlePreference())');
replace('const next={theme,seen:', 'const next={theme,title,seen:');
replace("celebrationState={theme:data.theme||'',seen:", 'celebrationState={theme:data.theme||"",title:data.title||"",seen:');
section('let quotaPauseUntil=', 'async function loadRoleData(', `async function fetchCollection(label, queryRef) {
  const snap = await queryRef.get();
  return snap.docs.map(doc => ({ id: doc.id, ...doc.data(), ...(label === 'users' ? { uid: doc.id } : {}) }));
}
async function loadOwnAttendance(_uid, nis) {
  return fetchCollection('attendance', db.collection('attendance').where('nis', '==', nis));
}`);
replace("  if(currentUser && currentUser.uid!==user?.uid){try{sessionStorage.removeItem('pakkom-att-v1:'+currentUser.uid)}catch{}}", '');
replace('function attendanceId(nis,date){return `${slug(nis)}_${date}`.slice(0,220)}',
  'function attendanceId(nis,date){return date + ":" + nis;}');
replace('const locked=approvedLeave||(helper&&old?.source==="Manual");',
  'const locked=old?.source==="Pengajuan" || (helper && (old?.locked || old?.source==="Manual"));');
replace('rows.forEach(row=>{\n      const nis=row.dataset.nis;',
  'rows.forEach(row=>{\n      if(row.dataset.locked==="1" || !row.dataset.status) return;\n      const nis=row.dataset.nis;');
section('async function rebuildSummaries()', '/* ATTENDANCE SHARED */',
  `async function rebuildSummaries() { await loadRoleData(['studentSummaries']); }`);
section('function randomStudentPassword()', '/* SETTINGS / HELPERS */', `
$("manualStudentForm").addEventListener('submit', async event => {
  event.preventDefault();
  if (!isAdmin()) return;
  const button = $('saveManualStudentBtn');
  button.disabled = true;
  try {
    await PakKomV25.request('students', { method: 'POST', input: {
      id: $('manualStudentNis').value.trim(),
      name: $('manualStudentName').value.trim(),
      classId: $('manualStudentClass').value.trim()
    } });
    await loadRoleData(['classRoster', 'studentSummaries']);
    renderRoster();
    msg('manualStudentMessage', 'Data siswa tersimpan.', 'success');
  } catch (error) { msg('manualStudentMessage', error.message, 'error'); }
  finally { button.disabled = false; }
});
`);
section('async function syncRoster()', 'function renderSettings()', `
async function syncRoster() {
  if (!isAdmin()) return 0;
  await loadRoleData(['classRoster']);
  return classRoster.length;
}
`);
section('async function removeAttendance(', "$('deleteDayBtn').onclick=", `
async function removeAttendance({ dates = [], nis = null, holiday = null }) {
  if (!isAdmin() || attendanceDeleting || !dates.length) return false;
  if (!confirm('Hapus kehadiran dan kecualikan pengajuan untuk tanggal serta siswa yang dipilih?')) return false;
  attendanceDeleting = true;
  try {
    await PakKomV25.request('attendance', { method: 'PATCH', input: {
      dates, studentIds: nis, holiday: holiday ? { kind: holiday.kind, note: holiday.name || '' } : null
    } });
    if (holiday) await loadCalendar();
    await refreshAttendanceViews('attendanceSaveMessage', 'Koreksi tersimpan.', dates);
    return true;
  } catch (error) {
    alert('Koreksi gagal: ' + error.message);
    return false;
  } finally { attendanceDeleting = false; }
}
`);
replace('const remove=e.target.closest("[data-remove-request]");if(remove)return removeAttendance({requestId:remove.dataset.removeRequest});', `
  const evidence = e.target.closest('[data-evidence]');
  if (evidence && isAdmin()) {
    try {
      const result = await PakKomV25.request('leave', { query: { evidence: evidence.dataset.evidence } });
      const image = document.createElement('img');
      image.alt = 'Bukti pengajuan';
      image.style.maxWidth = '100%';
      image.src = result.photo;
      dialog('<h3>Bukti pengajuan</h3>');
      $('v23Detail').append(image);
    } catch (error) { alert(error.message); }
    return;
  }
  const remove = e.target.closest('[data-remove-request]');
  if (remove && isAdmin()) {
    if (!confirm('Hapus pengajuan dan kehadiran yang terkait?')) return;
    try {
      await PakKomV25.request('leave', { method: 'DELETE', input: { id: remove.dataset.removeRequest } });
      await refreshAttendanceViews();
    } catch (error) { alert(error.message); }
    return;
  }`);
const oldEvidence = app.match(/\$\{x\.attachmentUrl\?[^\n]+?:\"\"\}/)?.[0];
if (!oldEvidence) throw Error('Markup bukti pengajuan V23.10 berubah');
replace(oldEvidence, '<button class="btn ghost compact" data-evidence="${esc(x.id)}">Lihat bukti</button>');
replace('data-helper-uid="${u.uid||u.id}" ${u.attendanceHelper===true?"checked":""}></label>',
  'data-helper-uid="${u.uid||u.id}" ${u.attendanceHelper===true?"checked":""} ${u.active?"":"disabled"}></label><button class="btn ghost compact" data-activation="${esc(u.uid)}">${u.active?"Nonaktifkan":"Aktifkan"}</button>');
replace('$("helperList").addEventListener("change",async e=>{', `
$("helperList").addEventListener('click', async event => {
  const button = event.target.closest('[data-activation]');
  const user = users.find(item => item.uid === button?.dataset.activation);
  if (!user || !isAdmin()) return;
  if (!confirm(user.active ? 'Nonaktifkan akun dan cabut akses aplikasi?' : 'Aktifkan akun siswa?')) return;
  button.disabled = true;
  try {
    await PakKomV25.request('accounts', { method: 'PATCH', input: { uid: user.uid, active: !user.active } });
    await loadRoleData(['users']);
    renderSettings();
  } catch (error) { msg('helperMessage', error.message, 'error'); }
  finally { button.disabled = false; }
});
$("helperList").addEventListener("change",async e=>{`);
section('async function approveLeave(req)', '$("recapMonth")', `async function approveLeave(req) {
  return PakKomV25.request('leave', { method: 'PATCH', input: { id: req.id, status: 'Disetujui' } });
}`);
section('async function uploadEvidence(', '$("submitLeaveBtn").addEventListener', '');
section('    const attachment=await uploadEvidence(', '    $("leaveModal").classList.add', `
    await PakKomV25.request('leave', { method: 'POST', input: {
      requestId: preparedPhoto.requestId ||= crypto.randomUUID(),
      startDate, endDate, type, note, photo: preparedPhoto.preview
    } });
`);
section('function startLive()', 'function renderRoster()', `function startLive() {
  const uid = currentUser.uid;
  const initialDay = today();
  const nextMidnight = Date.parse(initialDay + 'T17:00:00Z');
  let refresh = null;
  const clearPublications = () => {
    if (!isStudent()) return;
    awardsUI.reset();
    documentLoad++;
    $('celebrationDialog').close();
    $('publishedReportCard').classList.add('hidden');
    $('studentDocsBody').replaceChildren();
    studentAwards = null;
    renderStudentTheme();
  };
  const update = () => {
    if (document.hidden || currentUser?.uid !== uid || refresh) return;
    if (today() !== initialDay) { location.reload(); return; }
    const resources = ['attendance', 'leaveRequests'];
    if (!isAdmin() || ['adminDashboard', 'adminAcademic'].includes(activePage)) {
      resources.push('records', 'studentSummaries');
    }
    refresh = Promise.all([
      loadRoleData(resources), loadCalendar(),
      isStudent() && activePage === 'studentDocuments' ? loadDocuments() : null,
      isStudent() ? getStudentAwards(true) : null
    ]).then(() => {
      if (currentUser?.uid !== uid) return;
      pageCache.clear();
      if (activePage === 'adminAcademic' && subPage === 'grades') renderAdminAcademic();
      if (activePage === 'studentAcademic' && subPage === 'trend') renderStudentChart();
      if (activePage === 'studentAcademic' && subPage === 'mygrades') renderStudentGrades();
      if (activePage === 'studentAttendance' && subPage === 'history') renderStudentAttendance();
      scheduleLiveRender();
    }).catch(error => {
      console.warn('Sinkronisasi V25:', error.message);
    }).finally(() => { refresh = null; });
  };
  const visibility = () => {
    if (document.hidden) clearPublications();
    else update();
  };
  const restored = event => { if (event.persisted) update(); };
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('online', update);
  window.addEventListener('offline', clearPublications);
  window.addEventListener('pageshow', restored);
  const midnight = setTimeout(update, Math.max(1, nextMidnight - Date.now() + 100));
  liveStops.push(() => {
    clearTimeout(midnight);
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('online', update);
    window.removeEventListener('offline', clearPublications);
    window.removeEventListener('pageshow', restored);
  });
  if (profile.attendanceHelper) loadHelperRoster().then(renderHelperNotes).catch(() => {});
}`);
replace("const uid=currentUser?.uid,nis=String(profile?.nis||''),el=$('studentDocsBody');card=",
  "const uid=currentUser?.uid,nis=String(profile?.nis||''),el=$('studentDocsBody'),card=");
replace('async function loadDocuments(){const uid=', 'let documentLoad = 0;\nasync function loadDocuments(){const sequence=++documentLoad;const uid=');
replace("if(currentUser?.uid!==uid)return;el.replaceChildren();status.textContent='';if(q.empty)return;",
  "if(currentUser?.uid!==uid||sequence!==documentLoad)return;el.replaceChildren();status.textContent='';if(q.empty)return;");
replace("if(currentUser?.uid===uid)status.textContent='Gagal memuat dokumen: '+e.message;",
  "if(currentUser?.uid===uid&&sequence===documentLoad)status.textContent='Gagal memuat dokumen: '+e.message;");
const awardsSource = await readFile(new URL('awards.js', root), 'utf8');
const awardsFresh = awardsSource.replace('await ctx.getStudentAwards()', 'await ctx.getStudentAwards(true)');
if (awardsSource === awardsFresh) throw Error('Award source V23.10 changed');
await writeFile(new URL('awards.js', output), awardsFresh);
replace('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js', '/xlsx.full.min.js');
app = app.replaceAll('firebase.firestore.FieldValue.serverTimestamp()', 'new Date().toISOString()')
  .replaceAll('Firestore', 'API V25').replaceAll('Firebase', 'Neon Auth');
if (/\bfirebase\b|APPS_SCRIPT_URL|studentEmail\(/i.test(app)) throw Error('Dependensi produksi terdeteksi');
await writeFile(new URL('app.js', output), app);

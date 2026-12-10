import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../../../', import.meta.url);
const output = new URL('../public/', import.meta.url);
await mkdir(output, { recursive: true });
for (const file of ['style.css', 'calendar.css', 'manifest.webmanifest', 'icon.svg', 'identity.js',
  'pdf-engine.js', 'progress-report.js', 'awards.js', 'template-upload-pakkom-student-analytics.xlsx']) {
  await cp(new URL(file, root), new URL(file, output));
}
for (const file of ['adapter.js', 'cache.js', 'reset.html', 'reset.js']) {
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
html = html.replace(/^<script src="[^"]*firebase[^"]*"><\/script>\r?\n/gm, '')
  .replace('https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js', '/chart.umd.js')
  .replace('<script src="app.js?v=23.10"></script>',
    '<script src="cache.js?v=25"></script>\n<script src="adapter.js?v=25"></script>\n<script src="app.js?v=25"></script>')
  .replace('Email admin atau NIS', 'Email atau NIS').replace('Lupa password admin?', 'Lupa password?');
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
  setBoot('Memulihkan sesi…');
  await auth.onAuthStateChanged(handleAuthState);
}`);
replace('Profil akses belum tersedia di Firestore.', 'Profil akses belum tersedia.');
replace('try{await auth.signInWithEmailAndPassword(email,pw)}',
  'try{await auth.signInWithEmailAndPassword(email,pw); $("loginPassword").value="";}');
replace('const email=id.includes("@")?id:studentEmail(id);', 'const email=id;');

replace('Reset password siswa dilakukan oleh admin.', 'Masukkan email akun Anda.');
replace('Email reset password sudah dikirim.', 'Jika email terdaftar, tautan reset akan dikirim.');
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
section('$("manualStudentForm")?.addEventListener', '/* SETTINGS / HELPERS */', `
$("manualStudentForm")?.addEventListener('submit', event => {
  event.preventDefault();
  msg('manualStudentMessage', 'Gunakan proses penyediaan akun Neon Auth V25.', 'error');
});
`);
section('async function syncRoster()', 'function renderSettings()', `
async function syncRoster() {
  if (!isAdmin()) return 0;
  await loadRoleData(['classRoster']);
  return classRoster.length;
}
`);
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
  const update = async () => {
    if (document.hidden || currentUser?.uid !== uid) return;
    try {
      await loadRoleData(['attendance', 'leaveRequests']);
      if (currentUser?.uid === uid) scheduleLiveRender();
    } catch (error) {
      console.warn('Sinkronisasi V25:', error.message);
    }
  };
  document.addEventListener('visibilitychange', update);
  liveStops.push(() => document.removeEventListener('visibilitychange', update));
  if (profile.attendanceHelper) loadHelperRoster().then(renderHelperNotes).catch(() => {});
}`);
replace("const uid=currentUser?.uid,nis=String(profile?.nis||''),el=$('studentDocsBody');card=",
  "const uid=currentUser?.uid,nis=String(profile?.nis||''),el=$('studentDocsBody'),card=");
replace('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js', '/xlsx.full.min.js');
app = app.replaceAll('firebase.firestore.FieldValue.serverTimestamp()', 'new Date().toISOString()')
  .replaceAll('Firestore', 'API V25').replaceAll('Firebase', 'Neon Auth');
if (/\bfirebase\b|APPS_SCRIPT_URL|studentEmail\(/i.test(app)) throw Error('Dependensi produksi terdeteksi');
await writeFile(new URL('app.js', output), app);

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { validJpeg } from '../lib/uploads.mjs';
import { chromium, firefox, webkit } from 'playwright-core';

const require = createRequire(import.meta.url);
const xlsx = require('xlsx');
const config = require('../vercel.json');
const staticHeaders = Object.fromEntries(config.headers[0].headers.map(({ key, value }) => [key, value]));
const browsers = { chromium, firefox, webkit };
const engine = process.env.PAKKOM_BROWSER || 'chromium';
const browserType = browsers[engine];
assert.ok(browserType, 'Unexpected PAKKOM_BROWSER');
const executablePath = engine === 'chromium'
  ? process.env.CHROMIUM_PATH || '/usr/bin/chromium' : browserType.executablePath();
const student = {
  uid: '00000000-0000-4000-8000-000000000001',
  nis: '01', name: 'Siswa Sintetis', kelas: '9A', role: 'student'
};
const another = {
  uid: '00000000-0000-4000-8000-000000000002',
  nis: '02', name: 'Siswa Kedua', kelas: '9B', role: 'student'
};
const admin = {
  uid: '00000000-0000-4000-8000-000000000003', name: 'Admin Sintetis', role: 'admin'
};
const publication = { id: '01', nis: '01', status: 'published' };
const contentTypes = {
  js: 'text/javascript', css: 'text/css', html: 'text/html',
  svg: 'image/svg+xml', webmanifest: 'application/manifest+json'
};

test(engine + ' synthetic regression for login, refresh, private cache, and mobile navigation',
  { skip: !existsSync(executablePath), timeout: 45000 }, async t => {
    execFileSync(process.execPath, ['frontend/build.mjs']);
    const browser = await browserType.launch(engine === 'chromium' ? { executablePath, args: ['--disable-dev-shm-usage'] } : {});
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    let score = 80;
    let revisedAttendance = false;
    let visibleReport = true;
    let attendanceVersion = 11;
    let attendanceReads = 0;
    let imported;
    const errors = [];
    const accounts = { '01': student, '02': another, 'admin@example.com': admin };
    async function installRoutes(target) {
      let session = null;
      target.on('pageerror', error => errors.push(error.message));
      await target.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'https://pakkom.test') return route.abort();
      if (!url.pathname.startsWith('/api/')) {
        const path = url.pathname === '/' ? '/index.html' : url.pathname;
        const extension = path.split('.').at(-1);
        try {
          const body = await readFile(new URL('../public' + path, import.meta.url));
          return route.fulfill({ body, headers: staticHeaders, contentType: contentTypes[extension] || 'application/octet-stream' });
        } catch {
          return route.fulfill({ status: 404 });
        }
      }
      const name = url.pathname.split('/').at(-1);
      if (name === 'session') {
        const method = route.request().method();
        if (method === 'POST') {
          const { identifier, action, otp } = route.request().postDataJSON();
          if (action === 'send-email-verification') return route.fulfill({ status: 202, json: { accepted: true } });
          if (action === 'verify-email') {
            return otp === '123456' ? route.fulfill({ json: { verified: true } })
              : route.fulfill({ status: 400, json: { error: 'Kode salah atau kedaluwarsa' } });
          }
          session = accounts[identifier];
          return route.fulfill({ json: { signedIn: true } });
        }
        if (method === 'DELETE') {
          session = null;
          return route.fulfill({ json: { signedOut: true } });
        }
        return session ? route.fulfill({ json: { account: session } })
          : route.fulfill({ status: 401, json: { error: 'Authentication required' } });
      }
      if (!session) return route.fulfill({ status: 401, json: { error: 'Authentication required' } });
      const headers = { 'X-Pakkom-Account': session.uid };
      const day = '2026-10-01';
      const rows = {
        records: [
          { id: 'record1', nis: session.nis, semester: 1, scores: { ipa: 65, ips: 75 } },
          { id: 'record2', nis: session.nis, semester: 2, scores: { ipa: session.nis === '01' ? score : 80, ips: 100 } }
        ],
        attendance: [{ id: day + ':' + session.nis, nis: session.nis, date: day, status: 'Hadir' },
          ...(session.nis === '01' && revisedAttendance ? [{ id: 'historic:01', nis: '01', date: '2026-09-30', status: 'Izin' }] : [])],
        reports: session.uid === student.uid && visibleReport ? [publication] : []
      };
      if (name === 'attendance') attendanceReads++;
      if (name === 'records' && route.request().method() === 'POST') {
        imported = route.request().postDataJSON();
        if (session.role === 'admin' && imported.rows[0]?.scores?.ipa === 90) score = 90;
        return route.fulfill({ headers, json: { updated: true } });
      }
      if (session.role === 'admin' && name === 'attendance' && route.request().method() === 'POST') {
        revisedAttendance = true;
        attendanceVersion++;
        return route.fulfill({ headers, json: { updated: true } });
      }
      if (session.role === 'admin' && name === 'reports' && route.request().method() === 'DELETE') {
        visibleReport = false;
        return route.fulfill({ headers, json: { saved: true } });
      }
      const json = name === 'sync' ? { versions: { attendance: String(attendanceVersion) } }
        : ['profiles', 'preferences', 'identity'].includes(name) ? { item: null }
          : { items: rows[name] || [], next: null };
      return route.fulfill({ headers, json });
      });
    }
    await installRoutes(page);

    const studentPage = page;
    async function login(identifier, page = studentPage) {
      await page.locator('#loginScreen:not(.hidden)').waitFor();
      await page.locator('#loginId').fill(identifier);
      await page.locator('#loginPassword').fill('synthetic-only');
      await page.locator('#loginForm button[type=submit]').click();
    }
    async function logout() {
      await page.evaluate(() => PakKomV25.session.signOut());
      await page.locator('#loginScreen:not(.hidden)').waitFor();
    }
    async function cacheRows() {
      return page.evaluate(async () => {
        const request = indexedDB.open('pakkom-v25', 1);
        const db = await new Promise(resolve => { request.onsuccess = () => resolve(request.result); });
        const read = db.transaction('attendance').objectStore('attendance').getAll();
        return new Promise(resolve => { read.onsuccess = () => { db.close(); resolve(read.result); }; });
      });
    }

    await page.goto('https://pakkom.test/');
    await page.getByRole('link', { name: 'Verifikasi Email' }).click();
    await page.getByLabel('Email akun').fill('synthetic@example.com');
    await page.getByRole('button', { name: 'Kirim kode OTP' }).click();
    await page.getByText('Jika akun terdaftar, periksa inbox untuk kode terbaru.').waitFor();
    assert.equal(await page.locator('#resend').isDisabled(), true);
    await page.reload();
    assert.equal(await page.locator('#resend').isDisabled(), true);
    await page.getByLabel('Email akun').fill('synthetic@example.com');
    await page.getByLabel('Kode dari Neon Auth').fill('123456');
    await page.getByRole('button', { name: 'Verifikasi', exact: true }).click();
    await page.getByText('Email terverifikasi. Kembali ke halaman masuk untuk login.').waitFor();
    await page.getByRole('link', { name: 'Kembali ke halaman masuk' }).click();
    await login('01');
    await page.locator('#studentHomePage:not(.hidden)').waitFor();
    assert.match(await page.locator('#homeGreeting').textContent(), /Siswa/);
    assert.equal(await page.locator('#homeAvg').textContent(), '90.0');
    assert.equal(await page.locator('#homeAttendance').textContent(), '100%');
    assert.equal(await page.locator('#homeBest').isVisible(), true);
    assert.equal(await page.locator('#mobileNav').isVisible(), true);
    assert.equal((await cacheRows())[0][0].nis, '01');
    const firstReads = attendanceReads;
    await page.reload();
    await page.locator('#studentHomePage:not(.hidden)').waitFor();
    assert.equal(attendanceReads, firstReads);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));

    // Independent browser storage and sessions share only the mock server state.
    const teacher = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    await installRoutes(teacher);
    await teacher.goto('https://pakkom.test/');
    await login('admin@example.com', teacher);
    await teacher.locator('#adminDashboardPage:not(.hidden)').waitFor();
    await page.locator('#studentHomePage [data-page=studentDocuments]').click();
    await page.getByRole('button', { name: 'Unduh laporan PDF' }).waitFor();
    await teacher.evaluate(async () => {
      await PakKomV25.request('records', { method: 'POST', input: { rows: [{ nis: '01', semester: 2, scores: { ipa: 90 } }] } });
      await PakKomV25.request('attendance', { method: 'POST', input: { rows: [{ nis: '01', date: '2026-09-30', status: 'Izin' }] } });
      await PakKomV25.request('reports', { method: 'DELETE', input: { nis: '01' } });
    });
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await page.locator('#publishedReportCard').waitFor({ state: 'hidden' });
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForFunction(() => document.querySelector('#studentDocsStatus').textContent === '');
    await page.locator('#mobileNav [data-page=studentHome]').click();
    await page.waitForFunction(() => document.querySelector('#homeAvg').textContent === '95.0'
      && document.querySelector('#homeAttendance').textContent === '50%');
    assert.equal((await cacheRows())[0].length, 2);
    await page.locator('#studentHomePage [data-page=studentDocuments]').click();
    await page.waitForFunction(() => document.querySelector('#studentDocsStatus').textContent === '');
    assert.equal(await page.getByRole('button', { name: 'Unduh laporan PDF' }).count(), 0);
    await teacher.close();

    await logout();
    assert.deepEqual(await cacheRows(), []);
    await login('02');
    await page.locator('#studentHomePage:not(.hidden)').waitFor();
    assert.equal((await cacheRows())[0][0].nis, '02');
    assert.ok(attendanceReads > firstReads);
    await logout();

    await page.setViewportSize({ width: 1366, height: 900 });
    await login('admin@example.com');
    await page.locator('#adminDashboardPage:not(.hidden)').waitFor();
    assert.equal(await page.locator('#desktopNav').isVisible(), true);
    assert.deepEqual(await cacheRows(), []);
    for (const width of [320, 360, 393, 430, 768, 1024, 1366, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const layout = await page.evaluate(() => ({
        width: innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        overflow: [...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > innerWidth + 1)
          .slice(0, 8).map(el => el.id || String(el.className))
      }));
      assert.ok(layout.documentWidth <= layout.width + 1, JSON.stringify(layout));
    }
    await page.locator('#desktopNav [data-page=adminAcademic]').click();
    await page.locator("#adminAcademicPage [data-sub=grades]").click();
    await page.locator('#adminAcademicPage [data-sub=upload]').click();
    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, xlsx.utils.json_to_sheet([
      { NIS: '01', Nama: 'Sintetis', Kelas: '9A', Semester: '2', IPA: 0, IPS: 90, Matematika: '' }
    ]), 'Leger');
    await page.locator('#gradeFile').setInputFiles({
      name: 'sintetis.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: xlsx.write(workbook, { bookType: 'xlsx', type: 'buffer' })
    });
    await page.getByText(/1 baris dibaca.*1 valid/).waitFor();
    await page.locator('#saveGradeImportBtn').click();
    await page.getByText(/1 data berhasil disimpan/).waitFor();
    assert.deepEqual(imported.rows, [{ nis: '01', semester: 2, scores: { ipa: 0, ips: 90 } }]);
    const documents = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 50;
      canvas.height = 60;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#234e70';
      ctx.fillRect(0, 0, 50, 60);
      const photo = canvas.toDataURL('image/jpeg');
      const identity = { school: 'Sekolah Sintetis', teacher: 'Wali Sintetis', mode: 'draw',
        signature: canvas.toDataURL('image/png'), logo: photo };
      const props = { preview: true, nis: '01', photo, identity, documentDate: '2026-08-14',
        rows: [{ semester: 1, scores: { ipa: 0 } }, { semester: 2, scores: { ipa: 90 } }],
        att: { hadir: 1, sakit: 0, izin: 0, alpa: 0, expected: 2 },
        person: { name: 'Siswa Sintetis', kelas: '9A' }, label: subject => subject.toUpperCase() };
      const pdf = async output => Array.from(new Uint8Array(await (await output).arrayBuffer()));
      const result = { photo, report: await pdf(PakKomPDF.report(props)), certificates: [] };
      for (const kind of ['academic', 'improvement', 'subject', 'subjectImprovement',
        'consistency', 'perfect', 'attendanceImprovement', 'manual']) {
        result.certificates.push(await pdf(PakKomPDF.certificate({
          ...props, kind, name: 'Siswa Sintetis', title: 'Penghargaan sintetis', value: 90, status: 'published'
        })));
      }
      return result;
    });
    assert.equal(validJpeg(documents.photo, 120000), true);
    assert.equal(validJpeg(documents.photo.replace(/.{10}$/, ''), 120000), false);
    for (const bytes of [documents.report, ...documents.certificates]) {
      const buffer = Buffer.from(bytes);
      assert.match(buffer.subarray(0, 8).toString(), /^%PDF-/);
      assert.match(buffer.toString('latin1'), /\/MediaBox \[0 0 (?:595\.\d+ 841\.\d+|841\.\d+ 595\.\d+)\]/);
      if (existsSync('/usr/bin/pdftotext')) {
        const rendered = execFileSync('/usr/bin/pdftotext', ['-bbox', '-', '-'], { input: buffer }).toString();
        assert.match(rendered, /Siswa/);
        assert.match(rendered, /Sintetis/);
        assert.match(rendered, /Wali/);
        for (const box of rendered.matchAll(/xMin="([\d.-]+)" yMin="([\d.-]+)" xMax="([\d.-]+)" yMax="([\d.-]+)"/g)) {
          const [xMin, yMin, xMax, yMax] = box.slice(1).map(Number);
          const landscape = bytes !== documents.report;
          assert.ok(xMin >= 0 && yMin >= 0 && xMax <= (landscape ? 842 : 596) && yMax <= (landscape ? 596 : 842));
        }
      }
    }
    assert.deepEqual(errors, []);
  });

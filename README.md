# PakKom Student Analytics V23.8.7.1 — Calendar Integration Fix

Gunakan file di root repository. Cadangkan commit lama, unggah semua file ZIP, lalu hapus hanya file lama dalam daftar berikut. Jangan hapus .git, .github, .firebaserc atau konfigurasi tambahan yang tidak ada dalam ZIP asal. Rules tidak berubah. Kalender mempertahankan format lama national/weekend pada pembacaan, tetapi pilihan baru hanya active/holiday/leave. Libur bawaan masih 2026 dan belum diverifikasi ulang.

## File lama yang dapat dihapus setelah upload
- `app-v237.js`
- `app-v238.js`
- `app-v2381.js`
- `app-v2382.js`
- `app-v2383.js`
- `app-v2384.js`
- `app-v2385.js`
- `app-v2386.js`
- `app-v23861.js`
- `awards-v237.js`
- `awards-v238.js`
- `awards-v2381.js`
- `awards-v2382.js`
- `awards-v2383.js`
- `awards-v2384.js`
- `awards-v2385.js`
- `calendar-v2386.css`
- `calendar-v2386.js`
- `calendar-v23861.js`
- `identity-v2384.js`
- `pdf-engine-v237.js`
- `pdf-engine-v238.js`
- `pdf-engine-v2381.js`
- `pdf-engine-v2382.js`
- `pdf-engine-v2383.js`
- `pdf-engine-v2384.js`
- `pdf-engine-v2385.js`
- `progress-report-v237.js`
- `progress-report-v238.js`
- `progress-report-v2381.js`
- `progress-report-v2382.js`
- `progress-report-v2383.js`
- `progress-report-v2384.js`
- `style-v2381.css`
- `style-v2382.css`

## Dokumentasi historis
# PakKom Student Analytics — V20 Clean Rebuild

Versi ini adalah rebuild bersih. Tidak membawa struktur halaman/CSS lama dari V15–V18.

## Struktur
- Login otomatis mengenali email admin atau NIS siswa.
- Admin: Ringkasan, Akademik, Kehadiran, Pengaturan.
- Siswa: Akademik, Kehadiran.
- Petugas kehadiran ditentukan langsung dari web admin.
- Petugas tetap ber-role student dan hanya dapat mengisi kelas yang ditetapkan.
- Pengajuan Izin/Sakit yang disetujui admin otomatis menulis ke attendance dan rekap.
- Lampiran foto menggunakan Google Apps Script/Drive yang sudah dikonfigurasi.
- Mobile memakai satu bottom navigation; desktop memakai satu sidebar. Tidak ada menu ganda.

## Setelah deploy
1. Upload seluruh isi repository ke root GitHub.
2. Publish `firestore.rules`.
3. Login admin.
4. Pengaturan → Sinkronkan Daftar Siswa.
5. Pilih petugas kehadiran dari web.
6. Logout dan uji akun siswa petugas.

## Catatan
Collection yang digunakan: users, records, studentSummaries, subjects, classRoster, attendance, leaveRequests.


## V21 UI & Insight
Dashboard command center, status absensi harian, panel Perlu Perhatian, kalender kehadiran siswa, dan indikator absensi tersimpan. Firestore Rules tidak berubah dari V20.


## V21.1 Permissions Fix
- Firestore Rules diselaraskan dengan query V21.
- `get` dan `list` dibuat eksplisit.
- Helper functions Rules aman jika profil belum ada.
- Loader data sekarang menunjukkan collection yang ditolak jika terjadi permission error.
- Firestore Rules BERUBAH dan wajib dipublish.


## V21.2 Helper Attendance Query Fix
- Query attendance petugas difilter berdasarkan tanggal dan kelas tugas.
- Query diselaraskan dengan Firestore Rules.
- Pesan error untuk permission/index dibuat lebih spesifik.
- Firestore Rules tidak berubah dari V21.1.


## V21.3 Helper Identity Fix
- Fixed critical user UID mapping bug that could assign helper access to the wrong student (e.g. first/undefined UID user).
- Users loaded from Firestore now always carry uid=documentId.
- Helper checkbox uses uid||id defensively.
- classRoster helper query is restricted to the assigned class.
- classRoster Rules are restricted to helperClass and therefore changed.
- Firestore Rules MUST be republished.


## V21.4 Simple Helper Attendance + No Login Flicker
- Petugas siswa hanya memilih Hadir atau Tidak Hadir.
- Tidak Hadir disimpan sebagai Alpa.
- Sakit/Izin hanya dapat ditetapkan admin atau berasal dari pengajuan yang disetujui.
- Rules membatasi write petugas hanya status Hadir/Alpa.
- Startup screen menunggu Firebase memulihkan sesi sehingga login tidak berkedip saat refresh.
- Firestore Rules BERUBAH dan wajib dipublish.


## V21.5 — Tambah Siswa Manual
- Admin dapat menambah siswa satu per satu dari Pengaturan.
- Form: NIS, nama, kelas, password awal.
- Secondary Firebase Auth mencegah sesi admin berubah menjadi akun siswa baru.
- users/{uid} dan classRoster dibuat otomatis.
- NIS duplikat dicek.
- Lampiran izin tetap dapat memilih galeri/file/kamera.
- Firestore Rules disertakan dan selaras dengan V21.4/V21.5.


## V21.6 — Attendance Final Status Fix
- Satu siswa dan satu tanggal hanya dihitung satu status final.
- Alpa yang kemudian disetujui sebagai Izin/Sakit tidak lagi ikut terhitung.
- Pengajuan yang disetujui memiliki prioritas tertinggi pada rekap, dashboard, kalender, dan ringkasan siswa.
- Saat persetujuan, duplikat lama pada NIS + tanggal yang sama dibersihkan.
- Firestore Rules tidak berubah dari V21.5.


## V21.7 — Kelola Nilai Admin
- NIS + semester menjadi kunci nilai; upload terbaru menimpa data semester lama.
- Jika file upload mengandung NIS + semester berulang, baris terakhir yang dipakai.
- Admin dapat Edit dan Hapus nilai per siswa/semester.
- Hapus hanya menghapus nilai semester terkait, bukan akun siswa.
- Ringkasan, posisi akademik, grafik, dan dashboard dihitung ulang setelah perubahan.
- Siswa tetap read-only; Firestore Rules tidak berubah dari V21.6.


## V21.8 — Foto Bukti Wajib
- Pengajuan Izin dan Sakit wajib melampirkan foto bukti.
- Submit ditolak bila foto belum dipilih.
- Pengajuan baru disimpan setelah upload foto berhasil.
- Preview/foto lama direset setiap membuka form pengajuan.
- Firestore Rules tidak berubah dari V21.7.


## V21.9 — Rekap Kehadiran Sinkron Langsung
- Setelah admin menyimpan/perbaiki kehadiran, data attendance dimuat ulang dari Firestore sebelum rekap dirender.
- Rekap, daftar harian, pengajuan, dan dashboard diperbarui dalam satu fungsi refresh terpusat.
- Persetujuan/penolakan izin-sakit juga langsung memicu refresh data terbaru.
- Import kehadiran menggunakan refresh yang sama.
- Firestore Rules tidak berubah.


## V22 — Selaras Data Kehadiran
- Hadir, Sakit, Izin, Alpa, rekap admin, dashboard, kalender, dan siswa memakai satu sumber status final per NIS + tanggal.
- Persentase kehadiran siswa = Hadir / (Hadir + Sakit + Izin + Alpa) × 100.
- Tampilan siswa menampilkan persentase dan jumlah hari hadir dari total hari tercatat.
- Istilah diseragamkan menjadi 'Alpa'.
- Firestore Rules tidak berubah.


## V22.1 — Kehadiran Konsisten per Bulan
- Input harian tetap berdasarkan tanggal yang dipilih.
- Rekap admin dan tampilan siswa memakai fungsi statistik yang sama.
- Ringkasan H/S/I/A, persentase, kalender, dan riwayat siswa semuanya mengikuti bulan yang dipilih.
- Rekap admin menampilkan Hari Tercatat.
- Hari tanpa record tidak dihitung sebagai Hadir/Alpa dan ditampilkan sebagai Belum tercatat.
- Persentase = Hadir / Hari Tercatat × 100.
- Firestore Rules tidak berubah.


## V22.2 — Canonical Attendance + Helper Schedule
- Koreksi admin menghapus record legacy/duplikat NIS+tanggal dan menulis satu dokumen canonical.
- Koreksi admin selalu menjadi source Manual dan langsung menyelaraskan input, rekap, dashboard, dan data siswa.
- Petugas siswa hanya dapat membuka/mengisi kehadiran untuk tanggal hari ini.
- Akses petugas otomatis off Sabtu, Minggu, dan daftar hari libur nasional Indonesia 2026.
- Admin tetap dapat memperbaiki tanggal lampau.
- Firestore Rules tidak berubah; pembatasan kalender petugas dilakukan di aplikasi.


## V22.3 — Ringkasan Kehadiran Keseluruhan
- Kalender kehadiran tetap per bulan.
- Ringkasan Hadir/Sakit/Izin/Alpa menghitung seluruh data kehadiran final siswa.
- Persentase kehadiran menghitung seluruh hari tercatat.
- Riwayat kehadiran dan pengajuan tampil secara keseluruhan.
- Mengganti bulan hanya memperbarui kalender, tidak mengubah ringkasan.
- Firestore Rules tidak berubah.


## V22.4 — Early Warning Siswa
- Kehadiran dianalisis berdasarkan 30 hari terakhir, bukan reset awal bulan.
- Indikator: Alpa ≥3, kehadiran <90% (min. 5 hari tercatat), Izin+Sakit ≥5, rata-rata terbaru <70, rata-rata turun ≥5, mapel turun ≥10.
- Prioritas Tinggi bila ≥2 indikator atau Alpa ≥5.
- Dashboard dapat menampilkan seluruh siswa, tidak lagi berhenti pada 6 siswa.
- Klik siswa membuka alasan dan ringkasan akademik/kehadiran.
- Firestore Rules tidak berubah.


## V22.5 — Izin/Sakit Terlihat & Terkunci untuk Petugas
- Izin/Sakit yang disetujui admin langsung menjadi status attendance final.
- Petugas siswa melihat label Izin/Sakit · Disetujui Admin.
- Status pengajuan disetujui tidak dapat diklik atau diubah petugas.
- Halaman petugas menampilkan ringkasan siswa yang sudah Izin/Sakit.
- Sebelum menyimpan, aplikasi membaca ulang attendance hari ini untuk mencegah race condition jika admin baru saja menyetujui pengajuan.
- Setelah simpan, daftar dimuat ulang sehingga status persetujuan terbaru langsung terlihat.
- Firestore Rules tidak berubah; Rules yang ada sudah melarang petugas menimpa source Pengajuan.


## V22.6 — Reset Harian Petugas Kehadiran
- Setiap hari tampilan petugas siswa dimulai ulang dengan default Hadir.
- Data Hadir/Alpa petugas dari hari lain tidak pernah terbawa.
- Bahkan jika record hari ini sudah ada dari sumber non-Pengajuan, tampilan awal petugas tetap kembali ke default Hadir sebelum pengisian.
- Hanya Izin/Sakit dari Pengajuan yang sudah disetujui admin yang otomatis tampil dan terkunci.
- Admin tetap melihat status final sebenarnya pada halaman admin.
- Firestore Rules tidak berubah.


## V22.7 — Rekap Kehadiran Periode Custom
- Rekap dapat dipilih Per Bulan atau Periode Custom.
- Periode custom memakai tanggal mulai dan tanggal akhir inklusif.
- H/S/I/A, Hari Tercatat, dan % Hadir dihitung dari status final pada rentang yang dipilih.
- Validasi mencegah tanggal akhir lebih kecil dari tanggal mulai.
- Firestore Rules tidak berubah.

## V23.0 — kandidat rilis
Deploy firestore.rules terlebih dahulu, kemudian seluruh file web. Tidak perlu migrasi atau hapus data. Koleksi baru schoolDays, coaching, auditLog dibuat saat digunakan. Audit hanya koreksi manual status kehadiran; bukan audit semua operasi. PDF melalui dialog cetak browser. Notifikasi berupa ringkasan dalam aplikasi. Listener kehadiran dan pengajuan aktif selama login; penggunaan kuota bergantung aktivitas. Kalender custom menutup akses petugas; aturan hari ini dan akhir pekan masih sebagian di sisi klien. Uji dengan akun admin, siswa, petugas pada proyek uji sebelum produksi. Integrasi Firebase dan Apps Script belum diuji langsung.


## V23.1
Daily Notes, Ocean Blue, checkbox petugas, isolasi data kelas dari data pribadi, kalender gagal tidak memblokir login. Publish firestore.rules. Catatan: akses helper ke dokumen attendance lama masih mencakup field note; UI tidak menampilkan alasan. Rules belum diuji emulator. Listener kelas memakai tanggal saat login; buka ulang aplikasi setelah pergantian hari.

## V23.2 — Clean & Compact UI
Update dari V23.1: navigasi admin Beranda/Siswa/Kehadiran/Lainnya, siswa tiga menu, logout di Lainnya, notes adaptif, tanggal dashboard Indonesia, ikon SVG lokal bergaya Lucide, warna status dan manifest Ocean Blue. Profil siswa dipindahkan ke Siswa; pemeliharaan ke Lainnya. Rules dan konfigurasi Firebase tidak berubah. Manifest tidak menambahkan service worker atau mode offline. Browser/PWA lama mungkin perlu dibuka ulang atau dipasang ulang untuk memperbarui warna. Pemeriksaan statis: node --check, ID HTML unik, referensi ID (empat ID dialog dinamis), perbandingan rules. Belum diuji pada Firebase live atau perangkat fisik. Pembatasan akses petugas dan privasi pada rules V23.1 tetap merupakan keterbatasan versi dasar.


## V23.3 Performance
- Parallel role-scoped Firestore reads and calendar load; data committed together.
- App shell visible during loading; actions disabled until initial data is ready.
- Excel library loaded only for import/export.
- Identical attendance/leave snapshots skip redundant rendering.
- No persistent student-data cache, no schema or rules changes. Full history and initial listener reads remain; live Firebase and browser regression tests pending.


## V23.4 Fast Navigation Engine
- Indeks kehadiran dalam memori berdasarkan NIS, tanggal dan pasangan NIS/tanggal; cache berdasarkan identitas array.
- Cache render halaman utama selama sesi, invalidasi berdasarkan data dan tanggal. Tab admin dirender saat aktif. Halaman petugas tetap membaca data saat dibuka dan sebelum menyimpan.
- Listener kehadiran/pengajuan menggunakan perubahan dokumen dan penggabungan render per frame. Listener kelas dan kalender tetap aktif. Grafik tidak dibuat ulang bila seri sama.
- Rules, konfigurasi Firebase, CSS dan manifest tidak berubah. Tidak ada migrasi.
- Uji Node: sintaks, kesetaraan statistik 36 siswa/14.184 dokumen, prioritas pengajuan dan indeks tanggal. Belum diuji browser, Firebase langsung, seluruh regresi, atau waktu navigasi HP.
- Cache hanya dalam memori; tidak ada cache persisten. Tabel belum memakai virtualisasi.

## V23.5
Laporan A4 per siswa, grafik semester, rentang tanggal kehadiran, identitas dan rekomendasi diisi saat preview. Cetak melalui browser. Rules tidak berubah.

## V23.6 Student Awards (tahap 1)
Publish firestore.rules sebelum memakai menu Student Awards. Admin membuka menu Siswa, siswa membuka Lainnya. Kandidat dipilih manual sebelum batch penerbitan. Kehadiran dibandingkan terhadap tanggal tercatat kelas, bukan kalender resmi; verifikasi hari yang belum diinput. Kategori karakter dan teladan semester menggunakan kategori manual. Cetak satu sertifikat melalui browser. Tidak ada listener baru. Foto dan redesign laporan belum termasuk tahap ini.

## V23.6.2
Awards: dependency injection from private app scope, separate responsive workspace, indexed candidate calculations, contextual fields, session reset. Firestore rules unchanged.

## V23.7 (candidate)
Upload all changed files together, publish firestore.rules for studentPhotos. Versioned JS filenames are intentional. PDF uses lazy jsPDF CDN; internet needed on first use. Existing HTML preview is not pixel-identical to direct PDF. Awards uses explicit context and full-screen section. Photo is compressed JPEG in a separate UID document, readable by owner and admin only. Existing attendance rules are retained. No migration or deletion. Live Firebase and mobile regression remain to be verified.

## V23.8 candidate
Admin: profil siswa > cetak > Publikasikan laporan. Lainnya > Publikasi Dokumen untuk menarik atau membuka ulang snapshot terbaru per siswa. Siswa: Dokumen. Awards baru disimpan sebagai draf; publish/tarik dari riwayat. Awards lama tanpa status tertutup untuk siswa sampai admin publish. Rules wajib diperbarui. Belum ada publikasi global/massal, jadwal, histori revisi, bobot penghargaan, notifikasi atau PDF massal. Belum diuji Firebase langsung maupun visual PDF.


## V23.8.1
18 isolated submenu panels; local navigation; rules unchanged. Static checks only; live Firebase and browser regression pending.

## V23.8.2 partial release candidate
Navigation regrouping, award attendance scope, responsive dates and vector certificate. Existing rules unchanged. Full runtime regression not verified.


## V23.8.4
Identitas dokumen pada profil admin (users/{uid}.documentIdentity). Logo dan tanda tangan gambar langsung/manual. Preview laporan memakai PDF blob. Rules tidak berubah. Uji browser/Firebase masih diperlukan.

## V23.8.7.1
Calendar logic integrated into app.js before init(). Remove obsolete calendar.js after deployment. Firestore rules unchanged.

## V23.8.8
Admin: hapus per siswa (centang satu), beberapa siswa, satu tanggal, atau pengajuan. Kalender dapat menyimpan libur dan menghapus data dalam satu batch. Pengajuan lintas tanggal memakai excludedDates. Maksimal 500 operasi per batch. Rules tidak berubah.

## V23.8.9 Bento Achievement
Tabs awards, responsive cards, transaction-based draft deletion, Bento vector PDF. Uses built-in Helvetica pending custom font integration. Rules unchanged.

## V23.9.0 Smart Sync
Admin attendance listener limited to today; historical data retained in session. Use Pemeliharaan data > Sinkronkan for changes to past dates from other devices. Attendance corrections reload affected dates where known; grade and account changes reload relevant collections. Award tabs reuse current list; delete transaction retained. Calendar admin uses explicit refresh. No persistent storage of student data added. Rules unchanged.

## V23.9.1 — Bento Typography
Eight category palettes, larger adaptive typography, centered metric, single signature line, no duplicate semester. Helvetica remains the embedded PDF standard-font fallback; custom fonts not bundled. No database changes.

## V23.9.2
Compact attendance, explicit delete mode, document identity and selectable document dates. Existing published snapshots remain unchanged.

## V23.9.3 Academic Insights
Grafik siswa berlabel nilai, warna per segmen, ringkasan lokal, Personal Best dan Learning Focus. Nilai kosong tidak dianggap nol. Grafik PDF menggunakan warna per segmen. Tidak ada perubahan Rules atau akses Firebase.

## V23.9.4 — Minimalist & Achievement Edition
Student navigation: Beranda, Akademik, Kehadiran; profile via header avatar. Automatic theme from own published awards, fetched once per login and refreshed on explicit request. Same-day publication ties use document ID because existing publishedDate has day precision. Manual awards use Golden Scholar; attendance improvement uses Purple Rise. Three distinct published kinds override to Midnight Elite. No theme writes or rules changes. Profile photo fetched once per login. Existing awards dialog reuses session data. Live award changes on another device require refresh or new login. Browser and production Firebase testing still required.

## V23.9.5 Clean Dashboard
Remove manual award refresh and unpublished report shortcut for all students. Helper daily notes on Home only; attendance summary on Attendance. Published report card shown only for published own reports. Rules unchanged.

## V23.9.6
Deploy updated Firestore rules before updating web files. Celebration state is private per UID; existing published awards are celebrated on first login. Awards sync at login, not push.

## V23.9.7 — Achievement Identity Edition
Persistent earned title above student greeting; nine titles mapped to existing theme palettes. Multiple titles selectable; same-color title preference stored locally per account. Firebase rules unchanged. Existing Purple Rise mapping for attendance improvement retained.


### V23.10 — Low Read (phase 1)
Student attendance listener scoped to today; own attendance cached per tab for 15 minutes, cleared on account switch. Imports refresh affected dates only. Historical changes on other devices may require cache expiry and reload. No rules changes. Full version-marker sync not implemented.

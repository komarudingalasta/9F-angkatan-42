# PakKom Student Analytics V25

## Checkpoint

- Branch `v25-full-neon`. Mulai dari `04505c3`, keturunan checkpoint `d3b6344`. Implementasi awal tercatat di commit `8ec39ca`, dengan checkpoint pengujian dan migrasi di `5ab6a4f` serta koreksi rentang pada commit terbaru.
- Backend berada di `v25/api/api/` dan `v25/api/lib/`. API inti mencakup health, readiness, session, me, students, classes, dan accounts. Resource lain mencakup kalender, kehadiran, penugasan, pengajuan, nilai, ringkasan, publikasi, profil, catatan pembinaan, dan audit.
- Autentikasi memakai SDK resmi `@neon/auth` 0.8.2. API memeriksa sesi dengan Neon Auth, memetakan UUID ke akun aplikasi, menegakkan status akun, dan mendukung login email atau NIS yang dipetakan ke email terverifikasi. Reset meminta email pemilik akun. Aktivasi dan penonaktifan memengaruhi akses aplikasi, dengan cutoff sesi untuk penonaktifan.
- Build frontend di `v25/api/frontend/` memakai kembali desain, navigasi, kalkulasi, laporan, dan sertifikat V23.10. Adapter memakai API V25. Cache IndexedDB hanya menyimpan kehadiran pribadi siswa dan diperiksa dengan versi server. Sinkronisasi dipicu oleh penggunaan aplikasi dan visibilitas halaman.
- Konfigurasi instalasi, build, region Vercel, dan environment ada di `v25/api/`. Instruksi migrasi, autentikasi, pengujian live, deployment, dan rollback ada di [OPERATIONS.md](OPERATIONS.md).

## Database

| File | Perubahan |
| --- | --- |
| `001-identity.sql`, `002-runtime.sql` | Baseline yang sudah tersedia |
| `003-domains.sql` | Tabel domain, constraint, indeks, dan ruang lingkup baca |
| `004-restricted-operations.sql` | Login NIS terverifikasi, batas sesi, kalender, kehadiran, pembatasan permintaan, dan audit |
| `005-workflows.sql` | Pengajuan dan keputusan, kalender, impor nilai, serta ringkasan peringkat |
| `006-documents.sql` | Profil, preferensi, dokumen, penghargaan, publikasi, dan pembinaan |
| `007-operations.sql` | Penugasan harian, bukti pengajuan, penghapusan pengajuan, dan roster |
| `008-attendance-corrections.sql` | Koreksi kehadiran dan pengecualian tanggal pengajuan dalam satu transaksi |

Migrasi `003`–`007` diterapkan dalam satu transaksi dan `008` diterapkan sesudah pengujian koreksi rentang pada `br-hidden-frog-bi6hdj7t` (`v25-development`). Katalog Neon mengonfirmasi PostgreSQL 18.7 dan 21 tabel pada schema V25. Role runtime memiliki SELECT akun dan EXECUTE fungsi operasi terbatas. UPDATE akun, INSERT kehadiran secara langsung, dan EXECUTE fungsi internal rebuild ringkasan ditolak untuk role runtime. Percobaan koneksi sebagai role runtime melalui konektor mengembalikan `INVALID_ARGUMENT`; verifikasi ACL memakai katalog. Skema produksi dan data siswa asli tidak disentuh.

## Pengujian dan batasan

- Hasil final lokal 18 lulus, 0 gagal, 0 dilewati. Rinciannya 8 unit/mock API, 9 integrasi PostgreSQL WASM, dan 1 regresi Chromium. Build berhasil dan audit dependensi produksi melaporkan 0 kerentanan.
- Pengujian viewport awal menemukan overflow pada grafik admin. Build V25 membatasi ukuran kanvas, dan pengujian ulang termasuk impor XLSX lulus.

- Tes frontend Chromium memakai layar 360, 393, 768, dan 1366 piksel dengan respons API sintetis. Browser perangkat fisik belum diuji.
- Endpoint Neon Auth langsung `GET /get-session` menghasilkan HTTP 200 dan `null` tanpa sesi. Login aktual, SMTP, koneksi pool dari Vercel, serta smoke test URL deployment masih memerlukan proyek V25 dengan origin dan secret yang benar.
- Pembuatan identitas awal dan verifikasi alamat email tetap dikelola melalui layanan Neon Auth. Koreksi massal menyimpan pengecualian tanggal pengajuan, menghapus baris kehadiran yang dipilih, memperbarui versi sinkronisasi, dan mencatat audit dalam satu transaksi.
- Konektor Vercel tidak menemukan proyek yang terhubung dengan repository tersebut dalam akun yang diperiksa. Konfigurasi repo siap digunakan pada proyek V25 terpisah.

## Environment dan tindakan eksternal

- `DATABASE_URL` untuk role `pakkom_v25_runtime` melalui pooler Neon.
- `NEON_AUTH_BASE_URL` untuk branch V25.
- `NEON_AUTH_COOKIE_SECRET` dari pengaturan secret Vercel.
- `APP_ORIGIN` untuk domain HTTPS V25 yang didaftarkan sebagai trusted domain Neon Auth.

Checkpoint berikutnya adalah verifikasi live di proyek V25. Siapkan kredensial runtime melalui pengelola secret, origin HTTPS, dan akun sintetis dengan inbox yang dapat menerima reset. Setelah deployment, uji health/readiness, matriks akun, pencabutan sesi, dan alur publikasi sebelum memakai data sekolah.

## V25.0 RC1 — local rehearsal verified, live gates blocked

This checkpoint supersedes the previous test totals and status above. Synthetic migration and runtime catalog ACL verification are complete. Automated QA passed 28 of 28 tests. The readiness decision is NO-GO with 8 of 28 mandatory gates marked PASS. See [release notes](RELEASE_NOTES.md), [test report](TEST_REPORT.md), and the authoritative [migration readiness decision](MIGRATION_READINESS.md). Live Vercel deployment, actual Neon Auth login/recovery, school-managed identities, physical-device UAT, and authorized source/backup rehearsal remain open. No production migration or cutover ran.

## V25.0 RC2 — live infrastructure verified, managed identity pending

The development project is deployed in Singapore at [pakkom-student-analytics-v25.vercel.app](https://pakkom-student-analytics-v25.vercel.app). Transport smoke passed through HTTPS with the pooled runtime role and the exact dev origin. No signed-in fixture was available. New evidence includes dual-context Chromium synchronization, publication lifecycle for eight award categories, and native PostgreSQL backup/restore. The gate remains [NO-GO](MIGRATION_READINESS.md). See [external handoff](EXTERNAL_ACTIONS.md) and [physical UAT](UAT.md).

RC2 evidence totals are 33 default tests and two additional browser-engine passes. Current status is 12 PASS, 1 FAIL, 6 BLOCKED and 9 NOT VERIFIED. The owner will supply managed operator access and synthetic inboxes. The dev-pinned fixture seeder and smoke options for password changes and email reset are documented in the external handoff.

## RC2 live authentication continuation

The managed operator password reset was completed by the inbox owner and independently confirmed by the presence of the managed credential in the development catalog. The owner confirmed receipt of the verification code. Inventory found the existing walas identity and no student aliases at the time of the read. The development branch gained a code verification page, a branch-pinned managed operator CLI, and mandatory provider identity validation for the live seeder. Successful managed admin login and signed-in application fixture smoke require the verified operator session and subsequent fixture provisioning.

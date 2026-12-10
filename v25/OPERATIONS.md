# Operasional PakKom V25

## Deployment Vercel

1. Buat proyek Vercel terpisah untuk PakKom V25 pada paket yang diizinkan. Gunakan branch `v25-full-neon` sebagai branch proyek tersebut. Pilih root directory `v25/api` dan aktifkan **Include source files outside of the Root Directory** agar build dapat membaca aset V23.10 dari root repository.
2. Gunakan Node.js 24 dan framework **Other**. Build menjalankan `npm run build`, menghasilkan direktori `public`, dan memuat Vercel Functions dari `api/`. Konfigurasi mengarahkan fungsi ke Singapore (`sin1`). Periksa region aktual dalam deployment.
3. Tambahkan variabel berikut ke environment proyek V25. Gunakan Vercel Secrets atau pengaturan environment variables. Setiap deployment yang melayani login memerlukan origin HTTPS yang cocok dengan domain aksesnya.

| Variabel | Nilai atau sumber |
| --- | --- |
| `DATABASE_URL` | URL **pooled** `pakkom_analytics` pada branch Neon `v25-development`, dengan login `pakkom_v25_runtime`. Driver memverifikasi sertifikat dan hostname melalui TLS. |
| `NEON_AUTH_BASE_URL` | Salin URL autentikasi penuh dari Neon Auth untuk branch yang sama, termasuk `/pakkom_analytics/auth`. |
| `NEON_AUTH_COOKIE_SECRET` | Secret acak minimal 32 karakter. Simpan hanya di pengaturan Vercel. |
| `APP_ORIGIN` | Origin HTTPS V25, tanpa path dan garis miring penutup. |

4. Daftarkan origin V25 pada **Neon Auth → Domains** di branch pengembangan. Pertahankan penonaktifan pendaftaran publik dan localhost, serta pencabutan sesi setelah reset.
5. Deploy V25 ke URL pengembangan. Periksa `GET /api/health` dan `GET /api/ready`. Health memeriksa proses. Readiness membaca skema dan hak akses runtime serta memvalidasi konfigurasi lokal. Jalankan skenario login di bawah untuk memeriksa Neon Auth dan SMTP.
6. Verifikasi bahwa `GET /api/v1/me` tanpa cookie mengembalikan `401` dan `POST /api/v1/session` dari origin lain mengembalikan `403`. Response API menggunakan `Cache-Control: no-store`.

## Migrasi PostgreSQL

- Target saat ini adalah project `sweet-feather-34263959`, branch `br-hidden-frog-bi6hdj7t` (`v25-development`), database `pakkom_analytics`, schema `pakkom_v25`.
- `001-identity.sql` dan `002-runtime.sql` adalah baseline yang sudah tersedia. `003-domains.sql` sampai `007-operations.sql` sudah diterapkan bersama dalam satu transaksi pada target pengembangan. `008-attendance-corrections.sql` diterapkan sesudahnya pada target yang sama. Gunakan katalog untuk memeriksa versi skema sebelum menerapkan file pada lingkungan lain.
- Pada database uji kosong yang khusus V25, jalankan file berurutan dari 001. Pada baseline lain yang sudah berada di 002, mulai dari 003. Jalankan setiap file melalui koneksi migrasi dan aktifkan penghentian saat SQL gagal, misalnya `psql -X -v ON_ERROR_STOP=1 -f v25/db/003-domains.sql` dengan layanan koneksi PostgreSQL yang dipilih untuk target uji. File baru menggunakan DDL satu kali.
- Operasi permintaan memakai role runtime. Fungsi mutasi membatasi peran dan cakupan, mengaudit perubahan, dan menyelesaikan rangkaian perubahan terkait dalam transaksi. Role runtime memiliki akses baca yang dibutuhkan API serta izin `EXECUTE` untuk fungsi yang ditetapkan.
- Pantau pertumbuhan `pakkom_v25.rate_limits`. Operator dapat membersihkan baris lama saat pemeliharaan dengan kondisi `window_start < now() - interval '1 day'`; role aplikasi tidak diberi izin penghapusan ad hoc.
- Gunakan API atau fungsi mutasi untuk perubahan kehadiran agar versi cache ikut berubah. Versi per siswa hanya berlaku untuk absensi siswa itu sendiri. Absensi kelas petugas tidak disimpan di IndexedDB.

## Neon Auth dan akun

Buat akun di layanan Neon Auth terkelola pada branch V25. Fitur pembuatan user melalui API manajemen Neon membuat identitas tanpa password. Siapkan mekanisme onboarding dan reset berbasis alamat email sungguhan yang dikendalikan pemilik akun. Verifikasi email, pengiriman tautan, dan status user melalui Neon Auth. Gunakan layanan email yang disetujui bila konfigurasi bersama tidak memenuhi kebutuhan pengiriman.

Dari koneksi operator V25, kaitkan UUID user Neon Auth dengan baris `pakkom_v25.accounts`. Admin memakai `role='admin'` dan `nis=NULL`. Akun siswa memakai `role='student'` dan NIS yang sudah ada pada roster. Akun baru dapat tetap nonaktif sampai siap digunakan. Untuk login NIS, buat baris `pakkom_v25.login_identities` dengan NIS, alamat email terverifikasi yang sama dengan Neon Auth, dan waktu verifikasi. Pemetaan itu dilindungi di database dan alamatnya tidak dikembalikan oleh API publik. Login email dapat dipakai sebelum pemetaan NIS dibuat. Reset selalu diminta memakai email.

Panel admin V25 dapat mengaktifkan atau menonaktifkan akun siswa dan menetapkan penugasan kehadiran untuk hari ini. Penugasan pada tanggal lain dapat disiapkan dengan `PATCH /api/v1/accounts` menggunakan `uid`, `day`, dan `helperClass`. Isi `helperClass` dengan `null` untuk mencabut penugasan tanggal tersebut. Penonaktifan segera menghentikan akses aplikasi, dan cutoff sesi memblokir penggunaan sesi lama ketika akun diaktifkan kembali. Penghapusan identitas atau pencabutan sesi di seluruh layanan Neon Auth dikelola melalui Neon Auth.

## Pengujian

Dari root checkout, jalankan:

```sh
cd v25/api
npm ci
npm run build
npm test
npm audit --omit=dev --audit-level=high
```

Suite browser memakai Chromium lokal di `/usr/bin/chromium` atau path dari `CHROMIUM_PATH`. Suite melewati tes browser ketika executable tersebut tidak tersedia. Unit/mock memeriksa kontrak SDK dan otorisasi HTTP. Integrasi lokal menjalankan SQL dengan role runtime pada PostgreSQL WASM. Regresi Chromium memakai endpoint tiruan dan spreadsheet sintetis.

Untuk pengujian live, siapkan data sintetis di proyek V25 dengan satu admin, dua siswa, dan satu petugas. Uji login email/NIS, refresh, logout, pencabutan sesi lain, reset email, akses lintas akun, kelas/tanggal petugas, penguncian data admin atau pengajuan, upload leger, publikasi dan penarikan laporan/sertifikat. Uji di browser perangkat sebenarnya untuk Safari iOS dan Android sebelum penggunaan sekolah.

## Rollback V25

- Alihkan alias V25 ke deployment V25 yang terakhir lolos smoke test atau cabut akses preview bila belum ada deployment stabil. Jangan alihkan domain produksi V23.10.
- Pertahankan migrasi tambahan jika versi aplikasi yang dipulihkan kompatibel. Jika terjadi inkonsistensi pada database pengembangan, hentikan penulisan V25 dan gunakan restore atau snapshot Neon sesuai retensi yang tersedia. Verifikasi branch, database, waktu pemulihan, jumlah record uji, dan ACL sebelum menghubungkan kembali aplikasi.
- Rollback aplikasi dan rollback database adalah keputusan terpisah. Cadangkan perubahan pengembangan yang perlu dipertahankan sebelum pemulihan database.

[Neon Auth Quickstart](https://neon.com/docs/auth/quick-start/react.md) · [Neon Auth Trusted Domains](https://neon.com/docs/auth/guides/configure-domains.md) · [Vercel project configuration](https://vercel.com/docs/project-configuration)

## RC1 pre-migration workflow

Use [MIGRATION_READINESS.md](MIGRATION_READINESS.md) for the current decision. Review the [source mapping](MIGRATION_MAPPING.md) and [synthetic rehearsal](MIGRATION_DRY_RUN_REPORT.md) before handling approved exports. Use the CLI in `migration/` only with disposable local databases. The import library can be integrated with an authorized transaction adapter for a future separately reviewed destination.

The Vercel project requires the four variables listed above. The live smoke script uses additional, local-only `PAKKOM_DEV_ORIGIN`, `PAKKOM_CONFIRMED_DEV_ORIGIN`, `PAKKOM_PRODUCTION_ORIGIN`, and `PAKKOM_SMOKE_{ADMIN,STUDENT}_{ID,PASSWORD}`; these are synthetic test settings, not Vercel runtime secrets. Configure the production exclusion origin and supply credentials securely to the local process. See [EXTERNAL_ACTIONS.md](EXTERNAL_ACTIONS.md).

## RC2 isolated dev deployment

Vercel project `pakkom-student-analytics-v25` is deployed from development branch `v25-full-neon`, with the GitHub commit pinned per deployment. The Vercel Production target in this project serves the stable **development alias**; it is separate from the V23.10 production environment and hybrid project. Runtime and cookie variables are sensitive variables on that isolated target. Neon Auth allows the exact alias, and public signup and localhost remain disabled.

For a real-format PostgreSQL rehearsal, install matching native PostgreSQL 18 server/client binaries and run `node v25/migration/native-rehearsal.mjs` with `PAKKOM_PG_SERVER_BIN` and `PAKKOM_PG_CLIENT_BIN`. It creates a temporary cluster with an owner-private Unix socket and no TCP listener, imports synthetic fixtures, restores custom-format dump to a fresh database, verifies checksums and ACL, and destroys the disposable cluster. For authorized read-only Firebase inventory, see the [handoff](EXTERNAL_ACTIONS.md).

# RC2 external handoff

Development target [pakkom-student-analytics-v25.vercel.app](https://pakkom-student-analytics-v25.vercel.app). Vercel project `prj_Pm5ZYil8l3290pAAAQC7G68PAABF` in workspace `komarudingalasta`, approved by the owner for Hobby. Development database `pakkom_analytics` on Neon project `sweet-feather-34263959`, branch `v25-development` (`br-hidden-frog-bi6hdj7t`).

## A. Codex

| Action | Where / procedure | Verification and gates |
| --- | --- | --- |
| Transport and build smoke | From the checkout, run `node --use-env-proxy v25/api/scripts/live-smoke.mjs` with `PAKKOM_SMOKE_TRANSPORT_ONLY=1`, `PAKKOM_DEV_ORIGIN`, `PAKKOM_CONFIRMED_DEV_ORIGIN`, and `PAKKOM_PRODUCTION_ORIGIN` as an exclusion | Expect frontend/health/ready HTTP 200, unauthenticated me 401, and foreign origin 403. Gates 3, 19, 20 |
| QA and rehearsal | `npm test` in `v25/api`; `node v25/migration/native-rehearsal.mjs` with official local Postgres binary directories in `PAKKOM_PG_SERVER_BIN` and `PAKKOM_PG_CLIENT_BIN` | Compare publication, sync, PostgreSQL backup/restore and ACL evidence. Gates 8–17, 22–26 |
| Authorized aggregate inventory | `PAKKOM_CONFIRMED_FIREBASE_READ_PROJECT` plus injected `PAKKOM_FIRESTORE_READ_TOKEN`, then `node v25/migration/inventory.mjs <project> <read-time>` | Verify collection shape/counts, orphan indicators and attachment counts without printing document IDs or values. Gate 21 |

## B. ChatGPT melalui GitHub, Neon dan Vercel

| Action | Where / procedure | Verification and gates |
| --- | --- | --- |
| Deploy an updated dev commit | Project `pakkom-student-analytics-v25` only. Use Git source `v25-full-neon` pinned to its SHA, `v25/api`, Node.js 24, install `npm ci`, build `npm run build`, output `public`, source outside root enabled, `sin1` | Wait for READY, check build/runtime errors and run transport smoke. Gates 3, 19, 20 |
| Verify runtime config | Vercel **Settings → Environment Variables**, isolated project's stable dev alias target. Check names `DATABASE_URL`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET`, `APP_ORIGIN` without displaying values. In Neon Auth **Domains**, check stable dev alias. | Runtime password installed after authorized reset of the dev runtime role. `/api/ready` 200 confirms runtime role and database. Public sign-up and localhost disabled. Gate 3 |
| Seed app fixtures when managed identities are ready | Neon V25 schema only. Seed two synthetic classes, four synthetic students, one dated duty, and one inactive account. Match approved synthetic managed UUIDs to unique NIS and verified school mailbox. Keep accounts inactive until mapping has been reviewed. | Confirm exact ownership and role per UUID, then run signed-in smoke with accounts supplied via secrets. Gates 4–9, 12–16 |

## C. Pemilik akun

1. **Approve school identity/recovery and establish managed access.** Choose a monitored school-managed mailbox per pupil, or authorize a supervised institutional recovery workflow after proving the managed provider's capabilities. Confirm ownership by school roster and NIS, keep Vercel runtime and managed admin roles separate, deliver unique initial credentials via an approved private channel, and require a password change after supervised issue. The Neon management create-user endpoint does not set a password. The installed managed SDK exposes `admin.createUser`, `admin.setUserPassword`, `admin.revokeUserSessions`, and `changePassword`; its managed admin contract still needs a successful live test. The managed configuration exposes no supported username-only/NIS authentication plugin. V25 NIS login uses the verified school identity; it does not require a personal email. Gates 4–7.
2. **Supply a managed dev administrator and approved synthetic inboxes.** Use V25-only synthetic identities. Supply access via a secure secret-injection mechanism. Never paste passwords, cookies, or access tokens in chat. Operator CLI `node v25/api/scripts/managed-operator.mjs` reads the authorized managed admin cookie and controlled school identity from stdin. Set `PAKKOM_APPROVED_SCHOOL_DOMAIN` and `PAKKOM_CONFIRMED_DEV_ORIGIN`. Confirm role, matching UUID and school email before reset. Keep app access inactive during administrative reset. Verify delivery, reject the old password/session, and reactivate the mapped account. Gates 4–9.
3. **Run live identity smoke using approved fixtures.** Inject `PAKKOM_SMOKE_{ADMIN,STUDENT,INACTIVE}_{ID,PASSWORD}` and `PAKKOM_SMOKE_UNKNOWN_NIS`; use NIS for the student. Run `node --use-env-proxy v25/api/scripts/live-smoke.mjs` with the three origin variables and transport-only mode disabled. It verifies valid/invalid login, restoration, the inactive fixture, authorization, revocation and logout. Live expiry, password changes, emailed reset and reset recovery require supervised fixture exercises. Gates 4–9.
4. **Complete physical UAT and backup authorization.** Use [device checklist](UAT.md) against the V25 URL. Approve read-only Firebase/Auth/attachment inventory and provide an approved operator export in an encrypted workspace. Validate owner backup/attachment restore separately from the PostgreSQL synthetic rehearsal, then return to [readiness](MIGRATION_READINESS.md). Gates 1–2, 8–9, 12–16, 18, 21, 26–28.

[Managed Neon Auth](https://neon.com/docs/auth/overview.md) · [Neon Auth trusted domains](https://neon.com/docs/auth/guides/configure-domains.md) · [Backup and restore procedures](ROLLBACK_PLAN.md)

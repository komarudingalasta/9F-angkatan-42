# V25.0 RC1 QA

Final automated run passed **28/28** with zero failures and zero skipped tests. Production build passed. Production dependency audit reported zero vulnerabilities.

| Test type | Environment and scope |
| --- | --- |
| Unit/mock API | Node.js 24, synthetic cookies and managed SDK transport. Configuration, health/readiness mocks, authorization, origin checks, validation, parameter bindings and managed password change contract |
| Database integration | Disposable PostgreSQL WASM using migrations 001–008. Actual constraints, least privilege, correction atomicity, protected approvals and publication ownership |
| Browser | Chromium with synthetic API. Admin/student, navigation, cache isolation and refresh, Excel with blank plus zero, 320/360/393/430/768/1024/1366/1920 px. PDF report and all eight certificate categories. Poppler text extraction checked bounding boxes inside representative A4 pages |
| Migration | Clean and invalid datasets, interruption/resume, unchanged re-import, transaction rollback, content tamper and mocked Firestore export discovery |
| Business regression | Same V23.10/RC1 source fixtures for attendance precedence, Jakarta month/year rollover, academic zero and blank correction, and all eight award rankings |
| Performance | [Local benchmark](PERFORMANCE_REPORT.md), no cloud load |
| Live catalog | Existing Neon branch PostgreSQL 18.7, 21 tables, effective ACL confirmed. No Vercel deployment or actual managed user login verified |
| Physical devices | BLOCKED pending iOS, Android and desktop print UAT |

Run `npm test`, `npm run build`, and `npm audit --omit=dev --audit-level=high` from `v25/api`. Chromium is supplied by `CHROMIUM_PATH` or `/usr/bin/chromium`; optional Poppler text bounds execute when `/usr/bin/pdftotext` is present.

## RC2 results

**33 default tests passed, 0 failed, 0 skipped**. Additional executions of the browser scenario passed in Firefox 159.0 and WebKit 27.2 (two independent browser runs). Production build and dependency audit passed with zero reported production npm vulnerabilities. Chromium exercised two independent browser contexts with shared synthetic server state, offline invalidation, grade refresh, versioned historical attendance, and withdrawn reports. PostgreSQL WASM tests exercised the protected publication lifecycle of all eight awards. The native PostgreSQL 18.7 rehearsal separately proved real-format dump/restore for 411 source records and 485 matched destination rows. Firefox and WebKit ran headless on Debian with the same synthetic scenario. Physical Android/iPhone and desktop print UAT still need owner verification.

Development Vercel transport smoke returned frontend/health/readiness 200, unauthenticated `/api/v1/me` 401, foreign-origin mutation 403, and 401 for both an unknown synthetic NIS and an unknown synthetic email. Managed sign-in, activation, password change, emailed reset, and session revocation require approved live fixture credentials.

### Live authentication continuation

The updated automated suite passed 37 tests, zero failures and zero skipped. Production build and npm dependency audit passed. Live V25 dev transport smoke returned frontend/health/readiness and the verification page HTTP 200, no-cookie profile HTTP 401, foreign-origin mutation HTTP 403, invalid synthetic verification code HTTP 400, and anonymous managed admin list HTTP 401. The owner received the official code and completed the password reset; the resulting credential was confirmed through a scoped read-only Neon catalog query. These checks do not exercise a successful managed admin session or an authenticated student login.

### Login verification entry point

The current suite passed 38 tests with zero failures or skips. The Chromium scenario now opens email verification from login, confirms resend is disabled across a refresh, verifies a six-digit fixture code, and returns to login. API tests cover uniform resend responses across managed provider statuses and the per-email server limit. PostgreSQL fixtures verify that application-admin mapping rejects unverified identities, rejects a managed operator, and is idempotent for an eligible application admin. Production build and npm dependency audit passed.

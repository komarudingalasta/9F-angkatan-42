# Feature parity V23.10 → V25.0 RC1

VERIFIED means the specific behavior and scope named here was exercised. Browser evidence uses synthetic HTTP responses. Database evidence uses disposable PostgreSQL WASM unless marked live. Approval of the full school workflow depends on the [readiness gate](MIGRATION_READINESS.md).

| Area | Feature and business rule | Status and evidence |
| --- | --- | --- |
| Admin | Dashboard and mobile/desktop navigation | VERIFIED — Chromium admin fixture, eight viewports |
| Admin | Daily Notes, pending requests and approved leave | IMPLEMENTED — NOT VERIFIED as an admin workflow |
| Admin | Student list, details, roster creation and edit | IMPLEMENTED — NOT VERIFIED end to end |
| Admin | Account activation/deactivation and cutoff | VERIFIED — SQL and authorization tests |
| Admin | Account creation, admin password reset, first password and recovery | BLOCKED — managed operator onboarding and school identity policy pending |
| Admin | Classes and subjects | IMPLEMENTED — NOT VERIFIED — added settings forms backed by admin API |
| Admin | Attendance duty | VERIFIED — assignment and denied class/date at SQL/API layer |
| Admin | Settings, data maintenance, integrity display, audit history | PARTIAL — database audit/maintenance available. Legacy integrity and cross-version history UI lack end-to-end evidence |
| Attendance | Daily input, Jakarta date, unrecorded vs Alpa | VERIFIED — SQL lock/scope and matching V23.10/RC1 calculations on historical fixtures, Jakarta month/year transition checked. Overnight browser UAT pending |
| Attendance | School days, effective weekdays, holidays, national calendar, company leave | PARTIAL — manual settings/overrides plus built-in 2026 holidays. Supply national/cuti calendars for future school years |
| Attendance | Student leave, evidence, approval and rejection | VERIFIED — synthetic approval, idempotency, private evidence and expiry of access. Full browser submission workflow pending |
| Attendance | Locking approved leave and admin rows, correction, deletion, partial exclusion | VERIFIED — SQL tests including rollback and sync |
| Attendance | Custom period and attendance percentages | PARTIAL — retained V23.10 views, aggregate smoke verified; full custom/date boundary cases pending |
| Attendance | Daily Notes and internal coaching | IMPLEMENTED — NOT VERIFIED end to end, coaching authorization audited |
| Attendance | Historical edits across devices and audit history | PARTIAL — server version updates tested. Multi-device deployment test pending |
| Academic | Excel import, headers, empty vs zero and multi-semester | VERIFIED — Chromium file upload and SQL fixtures; blank cells skipped, numeric zero retained |
| Academic | Score edits/removal, repeat import, atomic ranks and averages | VERIFIED — PostgreSQL WASM workflow; class tie-break uses NIS |
| Academic | Per-subject scores, charts, semester comparison, progression | PARTIAL — reused rendering and synthetic score tests. Complete fixture-by-fixture browser scenarios pending |
| Academic | Personal Best | VERIFIED — student Chromium and unit-level averages |
| Academic | Academic Insights, Early Warning System | IMPLEMENTED — NOT VERIFIED across thresholds |
| Academic | Individual progress reports | VERIFIED — A4 PDF generation and representative synthetic report text bounds |
| Awards | Eight V23.10 categories including subject/attendance improvement and manual | PARTIAL — all render a PDF and match V23.10 rankings on the synthetic academic/attendance dataset. Publication interaction and additional edge cases remain |
| Awards | Perfect attendance requires all recorded days and 100% attendance | VERIFIED — comparative fixture excludes a pupil with an incomplete attendance record |
| Awards | Celebration and seen state, themes and titles | PARTIAL — adapter reads/writes persisted values. Repeated celebration and cross-device selection lack live verification |
| Documents | Photo, school, teacher, signature and dates | VERIFIED — JPEG validator and browser PDF fixture includes photo, logo, signature, date and teacher. Actual printed output pending |
| Documents | Report drafts, publish/unpublish and owner gating | VERIFIED — SQL and scoped route; live UI still pending |
| Documents | Award drafts, publish/unpublish, draft deletion and immutable content snapshot | PARTIAL — restricted SQL functions and generated PDFs, full award publication scenario pending |
| Documents | Publication history | PARTIAL — audit records available to admins. Dedicated historical publication view remains unverified |
| Student | Dashboard, profile, charts, personal attendance | VERIFIED — dashboard/average/attendance in Chromium; profile and charts beyond fixture remain unverified |
| Student | Leave, achievements, published documents, themes and titles | PARTIAL — protected resources and persistence available; local UI and live journeys incomplete |
| Student | NIS login, email/password, logout/session restoration | BLOCKED for live verification. Mock transport and browser reload/logout passed |
| Student | Self-service reset and password change | IMPLEMENTED — NOT VERIFIED against managed Auth. Reset requires email or a school-approved managed recovery process |
| Cross-role | Browser Back, physical mobile PDF, real cross-device sync | IMPLEMENTED — NOT VERIFIED; device/UAT and live services pending |

The compatibility scan covered legacy `app.js`, `index.html`, `style.css`, `awards.js`, `identity.js`, `progress-report.js`, `pdf-engine.js`, Firebase configuration/Rules, and the hybrid API. The V25 build consumes the relevant UI assets. The hybrid API and production source are outside the V25 request path.

## RC2 evidence

- **VERIFIED, local**: Custom attendance recap spans a year boundary, excludes unrecorded dates, and rejects backwards ranges. EWS fixture covers Alpa thresholds, absence reasons, average and subject drops, and excludes blank grades. The full Academic Insights UI and overnight physical browser behavior remain to be checked.
- **VERIFIED, local**: Eight award kinds and published reports passed scope checks, snapshot immutability after grades/identity edits, withdrawal and draft deletion. The title and seen award IDs persisted after withdrawal and republication. Live login is still required to exercise signed-in publication.
- **VERIFIED, local browser contexts**: Reconnect revalidated a student's scores, edited historical attendance version and withdrawn report. Withdrawal clears document controls when offline or hidden and opening awards fetches the latest scope. Physical devices and live-session synchronization are still pending.

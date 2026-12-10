# V25.0 RC2 — Live infrastructure verified, authentication pending

**NO-GO. Verified mandatory gates 12/28 (42.9%).** This is the ratio of PASS rows below. Local evidence and live service evidence are recorded separately. Production migration and cutover remain prohibited at this checkpoint.

| Readiness tier | Result |
| --- | --- |
| SOURCE READY | RC2 exists. Mandatory feature parity still needs verification and fixes |
| LOCAL TEST READY | PASS for the exercised automated matrix and synthetic migration |
| DEPLOYMENT READY | PASS. Isolated Vercel Hobby build, pooled V25 runtime credentials, and trusted origin configured |
| LIVE VERIFIED | Partial. Development transport and database smoke passed. Signed-in journeys and devices remain unverified |
| MIGRATION READY | NO-GO |

| # | Mandatory gate | Status | Evidence or unblock condition |
| --- | --- | --- | --- |
| 1 | Mandatory V23.10 parity | NOT VERIFIED | [Feature matrix](FEATURE_PARITY.md) |
| 2 | No critical regressions in release workflow | NOT VERIFIED | Complete missing workflow/UAT scenarios |
| 3 | Full Neon backend operating | PASS | Vercel Singapore `/api/ready` 200 using the pooled `pakkom_v25_runtime` with TLS verification enabled. Signed-in data workflows tracked separately |
| 4 | Managed Neon Auth functioning | BLOCKED | Trusted dev origin, reset email receipt, and operator password activation verified. Successful live managed admin login is still required |
| 5 | Actual admin and student/NIS login | BLOCKED | Live identity fixtures and login smoke |
| 6 | School activation and recovery | BLOCKED | Operator password activation proved; school-issued identity approach and supervised student recovery UAT remain open |
| 7 | Live session management | BLOCKED | Test expiry, revocation, reset and account transition |
| 8 | Admin/student/duty authorization | NOT VERIFIED | Local API/SQL tests complete for representative cases; actual deployed matrix pending |
| 9 | No unresolved Critical/High security gates | NOT VERIFIED | Local/cat checks complete; live review pending |
| 10 | Database integrity | PASS | Schema catalog, constraints and rollback exercises |
| 11 | Runtime least privilege | PASS | Actual Neon effective ACL catalog and local runtime tests |
| 12 | Complete attendance accuracy | NOT VERIFIED | Custom period and Jakarta month/year cases verified locally. Overnight browser and device UAT pending |
| 13 | Complete academic accuracy | NOT VERIFIED | Absolute grades, imports, averages and ranks tested; EWS representative thresholds verified; full Academic Insights workflow pending |
| 14 | PDF and documents render | PASS | Representative report and eight A4 award categories in Chromium |
| 15 | Publication safely scoped | PASS | Eight award categories and report tested with real SQL and scoped API handlers in local PostgreSQL WASM, including draft, publish, withdrawal, delete, and immutable snapshots. Auth transport was mocked |
| 16 | Cache and multi-device synchronization | NOT VERIFIED | Two Chromium contexts refresh grades, historical attendance version and withdrawn reports after reconnect against synthetic API. Live devices pending |
| 17 | Browser automation passes | PASS | Eight widths with Chromium, Firefox and WebKit synthetic scenarios |
| 18 | Required physical devices | BLOCKED | iOS Safari, Android and desktop print UAT |
| 19 | Isolated Vercel development deployment works | PASS | `pakkom-student-analytics-v25` reached READY in `sin1`, frontend HTTP 200. Only development project was deployed |
| 20 | Actual health/readiness | PASS | Frontend 200, health 200, readiness 200, no-cookie me 401, foreign-origin mutation 403. Unknown NIS and unknown email each returned 401 |
| 21 | Complete migration mapping | NOT VERIFIED | Code/rules discovery and fixture mapping complete; owner-approved source inventory and attachments pending |
| 22 | Migration toolkit available | PASS | Export, validation, import adapter, rehearsal and reconciliation present |
| 23 | Synthetic migration dry run | PASS | PostgreSQL WASM plus native PostgreSQL 18.7 with 36 synthetic students and 485 reconciled rows |
| 24 | Idempotency and resume | PASS | Same manifest re-import, interrupted run and rollback tests |
| 25 | Reconciliation succeeds | PASS | Synthetic row and content checksums agree; deliberate drift detected |
| 26 | Backup/restore and rollback validated | NOT VERIFIED | Native PostgreSQL 18.7 custom pg_dump and pg_restore verified. Authorized Firebase/attachment backup restore rehearsal pending |
| 27 | No critical blocker | FAIL | Live managed identity, school recovery, device UAT and authorized source verification incomplete |
| 28 | External actions completed | BLOCKED | [External handoff](EXTERNAL_ACTIONS.md) |

The decision changes only after each required gate has current evidence. Approval to schedule production migration is separate and remains with the owner.

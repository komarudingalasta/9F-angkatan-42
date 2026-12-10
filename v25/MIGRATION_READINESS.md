# V25.0 RC1 — Pre-Migration Edition

**NO-GO. Verified mandatory gates 8/28 (28.6%).** This is the ratio of PASS rows below. Local evidence and live service evidence are recorded separately. Production migration and cutover remain prohibited at this checkpoint.

| Readiness tier | Result |
| --- | --- |
| SOURCE READY | RC1 exists. Mandatory feature parity still needs verification and fixes |
| LOCAL TEST READY | PASS for the exercised automated matrix and synthetic migration |
| DEPLOYMENT READY | BLOCKED by isolated Vercel project, runtime secret and managed origin |
| LIVE VERIFIED | BLOCKED. Neon catalog verified, application deployment and identity journeys pending |
| MIGRATION READY | NO-GO |

| # | Mandatory gate | Status | Evidence or unblock condition |
| --- | --- | --- | --- |
| 1 | Mandatory V23.10 parity | NOT VERIFIED | [Feature matrix](FEATURE_PARITY.md) |
| 2 | No critical regressions in release workflow | NOT VERIFIED | Complete missing workflow/UAT scenarios |
| 3 | Full Neon backend operating | BLOCKED | Development HTTPS deployment with runtime pool |
| 4 | Managed Neon Auth functioning | BLOCKED | Trusted app origin and synthetic identities |
| 5 | Actual admin and student/NIS login | BLOCKED | Live identity fixtures and login smoke |
| 6 | School activation and recovery | BLOCKED | Owner-approved managed identity approach and recovery UAT |
| 7 | Live session management | BLOCKED | Test expiry, revocation, reset and account transition |
| 8 | Admin/student/duty authorization | NOT VERIFIED | Local API/SQL tests complete for representative cases; actual deployed matrix pending |
| 9 | No unresolved Critical/High security gates | NOT VERIFIED | Local/cat checks complete; live review pending |
| 10 | Database integrity | PASS | Schema catalog, constraints and rollback exercises |
| 11 | Runtime least privilege | PASS | Actual Neon effective ACL catalog and local runtime tests |
| 12 | Complete attendance accuracy | NOT VERIFIED | Custom and overnight workflows need full QA |
| 13 | Complete academic accuracy | NOT VERIFIED | Absolute grades, imports, averages and ranks tested; insights/award threshold matrix incomplete |
| 14 | PDF and documents render | PASS | Representative report and eight A4 award categories in Chromium |
| 15 | Publication safely scoped | NOT VERIFIED | Report lifecycle verified locally; award publication matrix incomplete |
| 16 | Cache and multi-device synchronization | NOT VERIFIED | Browser isolation and local version update passed; multi-device live behavior pending |
| 17 | Browser automation passes | PASS | Eight widths, Chromium fixture |
| 18 | Required physical devices | BLOCKED | iOS Safari, Android and desktop print UAT |
| 19 | Isolated Vercel development deployment works | BLOCKED | Configure and verify development project |
| 20 | Actual health/readiness | BLOCKED | Run live smoke |
| 21 | Complete migration mapping | NOT VERIFIED | Code/rules discovery and fixture mapping complete; owner-approved source inventory and attachments pending |
| 22 | Migration toolkit available | PASS | Export, validation, import adapter, rehearsal and reconciliation present |
| 23 | Synthetic migration dry run | PASS | PostgreSQL WASM with 36 synthetic students |
| 24 | Idempotency and resume | PASS | Same manifest re-import, interrupted run and rollback tests |
| 25 | Reconciliation succeeds | PASS | Synthetic row and content checksums agree; deliberate drift detected |
| 26 | Backup/restore and rollback validated | NOT VERIFIED | SQL abort tested. Restore real-format backups into disposable environment |
| 27 | No critical blocker | FAIL | Managed Auth, deployment, school recovery and source verification incomplete |
| 28 | External actions completed | BLOCKED | [External handoff](EXTERNAL_ACTIONS.md) |

The decision changes only after each required gate has current evidence. Approval to schedule production migration is separate and remains with the owner.

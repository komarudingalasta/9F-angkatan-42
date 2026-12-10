# Inventory and migration mapping

The list combines production source references, Firestore Rules and automatic collection discovery in `migration/export.mjs`. The checked-in source references `studentCelebrations`, which has no dedicated allow rule and falls under default deny. `subjects` appears explicitly in Rules and as an indirect resource. Production inventory and data distribution remain unverified.

| Source | Destination and reconciliation |
| --- | --- |
| `classRoster`; student portions of `users` | `classes`, `students`; canonical NIS and class. Conflicting identities/classes require review |
| `users` and Firebase Auth UID | `accounts.legacy_firebase_uid` linked by a separately approved Neon Auth UUID manifest. Initially inactive, including old active users. Verified monitored school mailbox may populate `login_identities` |
| `users.documentIdentity` | `document_identity.details`, keeping logos/signatures as original snapshot fields |
| `subjects` | `subjects`; infer a subject code for valid score cells with no metadata |
| `records` | `academic_records` by NIS, semester and subject. Skip missing score values, keep zero, reject values outside 0–100 |
| `studentSummaries` | `student_summaries` by NIS/semester. Migrate source positions and class-size snapshots; compare against recomputed rankings during UAT |
| `attendance` | `attendance` by NIS/calendar day, with original class when present, locked status and FK to leave where applicable |
| `schoolDays`, `schoolDays/_settings` | `school_days` overrides and `application_settings.school_calendar` |
| `leaveRequests` and Drive/photo evidence | `leave_requests`; retained exclusions and state. Separate evidence manifest keyed by source ID. Approved attendance must match the approved request's NIS/date/type |
| `coaching`, `studentPhotos` | `coaching_notes`, `student_profiles`; require valid references and JPEG for photos |
| `awards`, `publishedReports` | `awards`, `published_reports` with full JSON snapshot, state-derived publication timestamp and deterministic award ID |
| `studentCelebrations` | `achievement_preferences`; map seen award IDs and any server-side title. Browser-only legacy titles need a separate user choice |
| `auditLog`, unknown collections, subcollections and metadata | Private migration ledger retains the original document, ID, creation/update metadata and checksum. Legacy audit events remain archived because the V25 runtime log cannot express their full before/after payload. Future duty grants require deliberate dated assignment |

Export uses an explicit Firestore `readTime`, paginated document listing and subcollection discovery against the supplied project. Firebase Auth export is separate. Obtain only UID, account status and identity metadata required to match accounts. Never put Auth hashes, tokens or passwords in an application export. Legacy attachments require an approved offline download and normalization step.

Destination reconciliation compares normalized fields, target keys, per-record checksums, source ordinals and table counts, not counts alone. Conflicting duplicate targets, missing records, invalid grades/dates and missing identity/evidence block normal import. The CLI imports into disposable local PostgreSQL WASM; the import module supports a transaction/query adapter for a future approved isolated destination. A live Neon migration session and real export remain outside this rehearsal.

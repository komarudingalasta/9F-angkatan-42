# Synthetic migration rehearsal

Disposable PostgreSQL WASM applied migrations 001–008 then loaded a synthetic export with one administrator, two classes, 36 students, three semesters, leaves, linked historical attendance, snapshots, photos and preferences.

- **411 source records** accounted for. **410 mapped** and **1 archived legacy audit event**. **485 rows** verified across 16 destination tables, with zero checksum or count discrepancies. Core results include 36 students, 37 inactive accounts, 180 scores, 108 attendance entries, 108 summaries and two report snapshots. See `migration/synthetic.mjs` and `api/test/migration.test.mjs`.
- Separate invalid fixture surfaced six blocked records involving duplicate destination keys, invalid dates or grades, missing roster identity, missing auth identity and missing evidence. The normal importer refused that bundle.
- The test interrupted after 100 committed ledger receipts and resumed automatically. Another run produced an identical reconciliation report. A forced FK failure rolled back both destination rows and ledger receipts from a batch.
- A post-import change to the status of an attendance row caused a checksum mismatch with the same row count. Changing a manifest under an existing source label was rejected.
- The local rollback was exercised by aborting a failing transaction and destroying disposable databases. A real backup restore rehearsal and production-authorized inventory remain prerequisites.

Run the tests with `cd v25/api && npm test`. To stage real exports for an authorized future rehearsal, keep all input and output under an encrypted directory outside Git. The supported CLI forms are `node v25/migration/run.mjs plan export.json report.json identities.json attachments.json` and the equivalent `rehearse`. The planning output contains counts/digests. Neither command contacts Neon.

## RC2 native PostgreSQL 18.7

A separate process used a private Unix socket and no TCP listener. Native import resumed after 100 committed receipts; repeat import, a custom `pg_dump`, and single-transaction `pg_restore` to a second database all reconciled **411 source records** and **485 rows** without discrepancies. The restore also preserved the runtime's denial of direct student updates and permission to execute the designated attendance function. Temporary clusters were deleted after the run. Firebase backup/attachment restore with an approved export remains pending.

The final timed synthetic backup was 135,227 bytes, SHA-256 `2227dbcdda9ce0bfcbe618e1ba34d61f1111e47274f0c06803a54f700a708232`. Import/resume/reconciliation and repeat import took 1,278 ms, dump 141 ms and restore 490 ms while other local QA ran.

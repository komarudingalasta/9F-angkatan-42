# Local performance characterization

Measured with Node.js 24, a single disposable PostgreSQL WASM engine, real V25 handlers and SQL, mocked managed Auth, and concurrent in-process requests. The login scenario uses one shared NAT IP. Dashboard workload is independently preauthenticated and requests six resources per student. It is a SQL/handler benchmark, not HTTP, cold-start or cloud capacity testing.

| Cohort | Concurrent login p50 / p95; errors | Dashboard p50 / p95; errors | DB statements login / read | 36-row admin write |
| --- | --- | --- | --- | --- |
| 36 | 41 / 47 ms; 0 | 301 / 344 ms; 0 | 108 / 648 | 13 ms; 3 statements |
| 100 | 78 / 87 ms; 0 | 774 / 891 ms; 0 | 300 / 1,800 | 11 ms; 3 statements |
| 300 | 98 / 170 ms; 180 expected HTTP 429 | 2,124 / 2,448 ms; 0 | 540 / 5,400 | 12 ms; 3 statements |

The 120/minute IP bucket limits simultaneous logins through a shared internet connection. Existing clients also use identity and account limits. The dashboard generated 27,612, 76,700 and 230,100 response bytes across the three scenarios before transport. RSS, physical pool utilization, Vercel cold starts, and Neon compute usage were not measured. PostgreSQL configuration allows two pooled client connections per warm function process. Aggregate concurrency depends on the number of processes.

A six-resource dashboard for 36 students implies approximately 216 Vercel invocations and 648 top-level database statements. This estimate excludes auth, pagination, lazy requests and revalidation. Request deduplication and per-account version checks avoid redundant reads in one app instance. Visibility changes trigger a refresh; there is no periodic background polling. Historical edits can become visible after focus returns or a manual refresh. Jakarta rollover triggers a one-time reload for an open visible app. Reproduce with `node v25/migration/benchmark.mjs`. Do not run the load profile against the free-tier deployment.

## RC2 repeat

The local benchmark was rerun alongside QA on the same Cloud worker, so compare HTTP outcomes and request counts before comparing timing. Dashboard p95 was **432 / 2,027 / 2,853 ms** (36 / 100 / 300 users), with no dashboard errors. Login p95 was **52 / 287 / 295 ms**; the first two cohorts had no failures and the 300-user NAT burst returned 180 expected 429s. Top-level DB query counts were unchanged. Chromium separately proved that the same student with an unchanged attendance version reuses cached data and reloads it after correction. No cloud load test was run. Vercel cold-start and pool concurrency under load remain unmeasured.

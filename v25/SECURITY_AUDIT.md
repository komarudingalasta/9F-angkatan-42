# Security audit V25.0 RC1

## Verified evidence

- Neon project `sweet-feather-34263959`, branch `br-hidden-frog-bi6hdj7t`, PostgreSQL 18.7. Catalog query found **0** writable application tables or columns for `pakkom_v25_runtime`, **0** inherited memberships, and no CREATE on the application schema or database. All V25 SECURITY DEFINER functions had `search_path = pg_catalog, pg_temp`; **0** were executable by PUBLIC. Internal functions are reached through audited workflows. Static SQL uses parameter binding and fixed resource/table allowlists.
- API resolves principal from an uncached managed Auth session and uses its UUID in SQL. Student NIS and duty scopes are derived server-side. Tests reject unauthenticated and expired/revoked sessions, previous activation epochs, cross-account filters, invalid targets, role escalation and forged origin mutations. Auth integration uses secure, HttpOnly, Strict cookies and no-store responses. The configured database client verifies certificates and requires the pooled V25 runtime URL.
- Production build uses bundled Chart.js, SheetJS and jsPDF with self-only script CSP, no cross-origin API access, and frame/object restrictions. JPEG validation now checks canonical data URL, markers, dimensions and size on both leave evidence and profile photo endpoints. Browser cache uses account-scoped IndexedDB and clears on logout/account change. Production npm audit reported no known vulnerabilities.
- No open Critical or High issue was confirmed by the checks above. Full live enforcement, dependency advisory coverage outside npm, and browser/device UAT remain open gates.

## Findings and remaining mitigations

| Level | Finding | Mitigation / status |
| --- | --- | --- |
| High operational | School account lifecycle and actual origin/TLS/session enforcement remain unverified | Keep launch blocked. Complete [external actions](EXTERNAL_ACTIONS.md) and exercise account recovery/revocation with synthetic accounts |
| Medium | Trusted runtime can read cross-student rows and invoke explicitly granted procedures with actor UUID | API derives actor from managed Auth, credentials restricted to Vercel and rotated through operator. A compromised runtime credential remains a trust boundary. Run live privilege checks before activation |
| Medium | Legacy uploads may contain unsupported images or Google Drive URLs | Archive source, collect binary evidence using owner-authorized read access, validate and transcode to bounded JPEG before migration. Missing evidence blocks its source record |
| Medium | Rate limits apply by origin IP and user/identifier. School NAT with more than 120 logins in one minute sees throttling | Limit 120/min per source IP, 8/min per login identifier and 3/min per recovery identifier. 300-user burst characterization in performance report; stagger large onboarding and verify actual Vercel forwarded IP |
| Medium | Long-lived IndexedDB may retain private attendance until logout, identity change or browser storage removal | Use authenticated device policy and test shared-device logout. No teacher or classroom data in that cache |
| Low | Legacy document snapshots are trusted admin inputs and may carry long/reformatted text | Browser CSP and size caps apply. Exercise length, attachment, and actual device print cases in UAT |
| Low | Live Auth SDK service settings can change independently of repo | Recheck trusted domains, disabled signup, password reset revocation, and patch status at release sign-off |

## RC2 live evidence

- The owner authorized the password reset of `pakkom_v25_runtime` on Neon development only. The Vercel project received sensitive environment values through the connector, and no password value is part of the repository. Pool TLS verification remained enabled. The runtime connected as `pakkom_v25_runtime` to `pakkom_analytics` on PostgreSQL 18.7.
- Live RC2 transport smoke passed positive frontend/health/readiness checks and denied no-cookie access, a malformed managed cookie, cross-origin mutation, unknown email, and unknown NIS. The managed public OpenAPI is reachable and exposes the expected administrative password and revocation endpoints, plus self-service change and reset. No username sign-in endpoint was advertised.
- Neon signup and localhost remain disabled; session revocation after email reset remains enabled. The branch had zero application accounts when inspected. Signed-in privilege isolation and reset/session-revocation effectiveness on live fixtures are still pending. Local award ownership and snapshots were exercised for all eight categories.

### Live authentication follow-up

The dev email verification action checks origin, code format, and IP/address limits. It discards managed provider response bodies and cookies and never creates an application session. The managed operator CLI compares the pinned development service, authenticated UUID, role, email verification and exact managed admin list result. Its interactive mode suppresses secret echo; session cookies remain in the local process. Fixture seeding requires provider-verified identity data and keeps managed and application administrator roles separate. Live anonymous managed admin listing returned HTTP 401. Successful live admin authorization, case-specific provider recovery, and signed-in student/four-pupil tests remain open.

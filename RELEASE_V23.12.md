# V23.12 Academic Publishing Edition

Verified checkpoint: ba8d246bec4f585cdc4cc1678e6d93c61a82a2a7. Actions run 49249626059: static, firestore-rules and browser-smoke passed. Browser smoke checks markup only; authenticated end-to-end validation remains outstanding.

## Production gate

- Review PR #2 against current main and resolve conflicts before merge.
- Verify existing Firebase project f-angkatan-42-f0c53; save the currently deployed Firestore rules securely before changing them.
- Validate authenticated admin and student workflows in a safe test environment using synthetic records. Never use actual student grades for destructive testing.
- Coordinate production rules deployment from the reviewed firestore.rules with frontend deployment. Do not deploy to another project or enable billing. Prevent concurrent grade edits during the transition.
- Confirm draft is inaccessible to students, publish updates official grades and summaries, and rollback creates draft only.
- Merge only after release gates are satisfied; verify production asset version and normal login, attendance, reports, and grade visibility.
- If release fails, restore the previous compatible frontend and rules together. Do not delete records, drafts or backups as part of frontend rollback.

No production credentials are stored in this repository. Production rules deployment and authenticated browser validation have not yet been verified.

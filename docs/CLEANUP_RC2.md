# RC2 physical cleanup

The root previously included four application trees, two recovery folders, validation evidence, a release ZIP, an installation log, a comment-only SQL pointer and scattered Markdown. The active root now contains admin/, frontend/, backend/, docs/, .git/, .gitignore, README.md, AGENTS.md and package.json.

- Renamed new-updated/ to frontend/. Updated the root dev:frontend command and the backend validation harness paths. The harness accepts BLUECODE_VALIDATION_OUTPUT for isolated test output.
- Moved the 13 root project documents into docs/ and moved validation-evidence/ into docs/validation/evidence/. Original evidence files matched RC1 byte for byte.
- Archived old-frontend/ under legacy/20261210-203801-120/, and founder-migration/ and founder-validation/ under recovery/20261210-203801-120/. Archived founder-install.log and the root schema.sql under the same timestamped legacy directory. No application code was permanently deleted.
- The external archive is C:\Users\navee\Downloads\BlueCode-OS-final\BlueCode-Archive. The verified RC1 ZIP moved to releases/. Its SHA-256 remains 3425781998827a9cbdb985eb7cb1f9c01ea86962d399cc73934c73c26a9adc97.
- Reused the verified 32,184-file backup in the sibling BlueCode-private-backup-20261210-155452-226 folder and verified 69 newer or changed files in backups/20261210-203801-120/source-delta.zip. The interrupted full-backup attempt is marked .partial outside the project.
- Backend tests passed 30/30 with no skips after a disposable API startup retry. Admin tests passed 38/38. All four Founder scripts passed. Founder and Admin production builds passed with bundle-size warnings. OpenAPI validation passed for 67 paths. The entire backend/supabase tree matched RC1.
- The clean release is releases/BlueCode_OS_Standardized_RC2.zip. Its SHA-256 sidecar is beside it. The package uses the RC1 source distribution list mapped to the standardized paths, plus this report. It excludes runtime secrets, installed dependencies, generated builds, Git metadata, archived projects and temporary files.

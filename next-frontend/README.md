# BlueCode Next.js
NX-01 passive foundation. Extract to a new empty directory, run Initialize.ps1 using PowerShell 7. No server startup is configured. See docs/MIGRATION.md. If initialization fails, preserve output and do not commit manually.

## Port standard

Next.js development: `npm run dev` on 127.0.0.1:5172. Official Founder frontend: 5173, only one implementation at a time. Canonical backend: http://127.0.0.1:4000/api (live access disabled). Isolated mock backend: 4199; use NX15P external mock launcher. Stop conflicting listeners; no automatic fallback. Do not run bare next dev. Port correction does not authorize live API access.

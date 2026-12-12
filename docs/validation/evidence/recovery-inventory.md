# Recovery evidence inventory

No alternative application source or corrected migration was found in founder-validation. Fresh regression evidence is under validation-evidence. The historical test5 run reported 21 passes, five failures and one skip, including loopback EACCES.

- __pycache__ — Generated Python cache
- baseline.log — Historical command output
- build3.log — Frontend build output
- build4.log — Frontend build output
- build5.log — Frontend build output
- check3.log — Historical command output
- check4.log — Historical command output
- check5.log — Historical command output
- founder-baseline.log — Historical command output
- init.log — Historical command output
- inprocess.mjs — Loopback HTTP test adapter
- inprocess5.log — Historical command output
- localpg.py — Single-user SQL runner
- pg — PostgreSQL cluster with runtime metadata
- pg.log — Historical command output
- standalone — Single-user disposable PostgreSQL cluster
- suite1.log — Historical command output
- test3.log — Historical command output
- test4.log — Historical command output
- test5.log — Historical command output

The recovered SQL fixtures founder-profile.sql and founder-reads.sql reside in founder-migration/backend/tests. The official backend/tests directory also contains the final isolation and usage fixture. The root-only BlueCode_Codex_Implementation_Plan.md was preserved.

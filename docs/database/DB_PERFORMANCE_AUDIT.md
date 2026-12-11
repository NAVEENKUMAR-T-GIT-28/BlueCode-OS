# Query performance
The [two measured plans](evidence/founder-query-plans.txt) used 2,000 synthetic prospects in one tenant. A priority list ordered by score and ID returned 25 of 392 matching rows with a 28 kB top-N sort in 0.851 ms. The count RPC took 6.396 ms. All reported buffers were hits. This fixture had no representative contact fanout or competing tenants.

| Query | Next measurement before adding an index |
|---|---|
| Founder ordered lists | Sample skewed tenant sizes and populated contacts; compare index order with normalized priority, score and UUID tie-breaker. Measure deep offsets and payload size. |
| Legacy workspace | Select-star joins up to 1,000 rows and can load document bodies. Compare targeted list/detail byte counts before retiring compatibility. |
| Subscription and usage | Compare tenant plus timestamp range, stable order on ties and write amplification at representative event volume. |
| Worker claims | Exercise SKIP LOCKED under competing workers. Check due-time partial indexes, retry filters and starvation. |
| Admin overview | Row limits can truncate platform totals. Compare database aggregates against independently computed fixtures beyond API row limits. |
| JSON and FKs | Index only an observed predicate. A constraint-owned unique index may already cover an FK prefix. Measure parent deletion/update and child lookup plans before adding or dropping indexes. |

No new index is justified by the small baseline alone.

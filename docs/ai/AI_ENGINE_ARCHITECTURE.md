# AI Engine architecture

## Integration plan

The baseline is an Express 4 ESM service with Zod, scoped Supabase operations, independent React applications and an existing usage ledger. Use the existing authenticated outreach action, preserve its response envelope and editable status guard, and introduce one provider-independent workflow. Treat generation as a draft-only operation. Use an additive accounting upgrade, then verify mock, real local, unavailable and retry paths before running regression tests.

| Feature | Existing input and endpoint | Existing result and dependencies | Decision and compatibility risk |
| --- | --- | --- | --- |
| Draft generation | POST /api/outreach/ai/generate/:id, owned editable outreach ID | Fixed sample written to outreach and returned as outreach | Invoke outreach.generate with a scoped prospect and startup. Avoid overwriting concurrent edits and block mock delivery. |
| ICP editing | PUT /api/icp, profile fields | Stored ICP and explicit approval | Keep deterministic. Automatic changes could invalidate approval. |
| Research and scoring | POST /api/discover, domain or ICP filters | Hunter rows, deterministic scoring and hunter_save | Preserve provider operations, suppression and quota semantics. |
| Contact selection | POST /api/contacts/find, domain | Hunter contact and allowance charge | Keep the domain and role filters deterministic. |
| Reply intent | POST /api/outreach/messages/:id/sync, thread | Gmail observations and keyword classification | Preserve suppression, thread and stop rules. |
| Follow-ups | PATCH /api/follow-ups/:id, approved text | Sequence state, reservations and worker | No generated content sent by a worker. |
| Recommendations and reports | GET /api/next-best-action and /api/reports | Persisted counts, eligibility and rule-based guidance | Keep calculations and access controls deterministic. |
| Admin | GET /api/admin/ai-usage and system/status | Ledger directory and readiness | Use the existing Admin HTTP transport. Keep detailed provider checks restricted to Admin. |

```mermaid
flowchart TD
  Founder --> Auth[Existing Founder auth and subscription]
  Auth --> Draft[Owned editable draft and scoped context]
  Draft --> Registry[Workflow and versioned prompt]
  Registry --> Reserve[Workspace reservation]
  Reserve --> Gateway{Provider}
  Gateway --> Mock[Development mock]
  Gateway --> Ollama[Ollama chat]
  Mock --> Validate[Validate subject and body]
  Ollama --> Validate
  Validate --> Ledger[Settle usage and guarded draft save]
  Ledger --> Trace[Optional metadata trace]
  Ledger --> Editor[Existing editor]
```

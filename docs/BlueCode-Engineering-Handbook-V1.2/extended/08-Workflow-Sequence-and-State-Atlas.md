# Workflow sequence and state atlas

These diagrams describe business transitions, not exhaustive SQL enum definitions. Inspect the named service and canonical constraints for exact allowed states.

## Identity and onboarding (BC01)
```mermaid
sequenceDiagram
 participant F as Founder
 participant A as Auth API
 participant D as Database
 F->>A: Register with legal consents
 A->>D: Create user and workspace
 F->>A: Login
 A->>D: Create session
 A-->>F: HttpOnly cookies
 F->>A: Activate trial explicitly
 A->>D: Entitlement transition
 F->>A: Save startup and approve ICP
 A->>D: Persist approved revision
```
Failure handling: rejected consent or invalid session must not create a usable unauthorized workspace. Refresh is bounded; logout revokes session. Never reuse another tenant's IDs.

## Discovery and qualification (BC02/03)
```mermaid
sequenceDiagram
 participant F as Founder
 participant A as Discovery API
 participant D as Database
 participant W as Worker
 participant H as Hunter
 participant I as AI runtime
 F->>A: Approved ICP and request key
 A->>D: Register bounded job
 W->>D: Claim eligible work
 W->>H: Authorized provider request
 W->>D: Persist observations
 W->>I: Server-owned evaluation snapshot
 I->>D: Reserve and persist validated receipt
 I->>D: Apply evaluation once
 A-->>F: Scoped evaluation projection
```
Missing facts remain insufficient_data. Corrected evidence does not overwrite original observations. A fit-only pass is provisional, not a production qualification. DM retrieval is a separate authorized operation, never an automatic consequence of browsing.

## AI accounting (BC03/07)
```mermaid
stateDiagram-v2
 [*] --> Intent
 Intent --> Reserved
 Reserved --> Dispatched
 Dispatched --> ValidatedReceipt
 Dispatched --> Uncertain
 Reserved --> Released: definitive non-consumption
 ValidatedReceipt --> Applied
 Uncertain --> ValidatedReceipt: verified recovery
 Uncertain --> Released: definitive non-consumption
 Applied --> Applied: replay stored effect
```
No transition from uncertainty to fresh provider dispatch without explicit safe recovery policy. Preserve period and fingerprint.

## Outreach (BC04)
```mermaid
sequenceDiagram
 participant F as Founder
 participant A as Outreach API
 participant D as Database
 participant I as AI runtime
 participant G as Gmail
 F->>A: Generate draft
 A->>I: Managed generation
 I->>D: Persist draft revision and receipt
 F->>A: Edit and approve exact revision
 A->>D: Record approval
 F->>A: Explicit send confirmation
 A->>D: Reserve and claim
 A->>G: Submit approved content
 G-->>A: Acceptance receipt
 A->>D: Persist mail and settle allowance
```
A new revision invalidates prior send approval. Gmail acceptance and actual inbox delivery are different observations. An uncertain submission must not be resent blindly.

## Follow-up and reply race (BC05)
```mermaid
sequenceDiagram
 participant W as Worker
 participant D as Database
 participant G as Gmail
 W->>D: Claim eligible follow-up
 W->>G: Inspect thread
 alt Reply observed before dispatch
 W->>D: Record reply and stop sequence
 else Authorized dispatch already in flight
 G-->>W: Reply or acceptance evidence
 W->>D: Stop future work and settle actual receipt once
 end
```
Reply suppression must survive duplicate sync and late settlement. A reply does not consume an outgoing email allowance. No automatic reopening after late acceptance.

## Analytics and subscription (BC06/07)
```mermaid
flowchart LR
 A[Durable observations] --> B[Owner scoped projections]
 C[Current evaluation eligibility] --> B
 D[Subscription period and ledger] --> B
 B --> E[Dashboard and pipeline]
 B --> F[Next Best Action]
 B --> G[Eligible report export]
```
Reports do not create meetings or infer human intent from clicks. Trial and paid cancellation differ. Paid activation and production payment processing remain deferred.

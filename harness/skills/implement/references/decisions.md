# Material decisions

Inspect repository evidence before classifying a choice. Follow established conventions for routine details without another call. Investigate unknown facts; never invent evidence. A material choice has multiple plausible outcomes affecting behavior, contracts, data, compatibility, security, architecture, or operational consequences. Main records it before affected edits; workers escalate and wait. Continue independent ready work.

Use `execution_checkpoint` with the existing `scope` (including an affected task's exact nodeId). For `action.event: "record_decision"`, provide `decision`:

```json
{
  "id": "retry-storage",
  "question": "Which existing internal retry store satisfies AC-003?",
  "category": "technical",
  "affectedTasks": ["T1.1"],
  "options": [
    {"id": "existing-queue", "description": "Use the configured durable queue"},
    {"id": "existing-table", "description": "Use the existing transactional store"}
  ],
  "recommendation": "existing-queue",
  "evidence": "Both are already approved; inspected retry and recovery contracts",
  "sources": [{"path": "path/to/inspected/source", "sha256": "EXACT_SHA256"}]
}
```

Categories are `technical`, `product`, `external`, and `factual`. Public contracts, destructive data changes, security/privacy policy, new production dependencies/services, spending, and scope changes are never delegated technical choices. A new requirement needs revise rather than merely a decision resolution. Source paths are repository-relative; hashes must match inspected bytes. Never manufacture an option or source to satisfy the schema.

Under `ask`, present the question, meaningful options, recommendation and consequence using the host's clarification mechanism. Wait for the answer before dependent edits. Under explicit `technical-autopilot`, main may choose only an evidenced internal technical option preserving approved behavior, stack, design and constraints. If evidence is insufficient, investigate or ask. Approval mode and confidence do not delegate decisions.

Resolve using `action: {event: "resolve_decision", decisionId, expectedDecisionDigest, resolution: {optionId, authority, rationale, authorization, verification}}`. Copy the digest from the returned decision. `authority` is `human` or `delegated`; authorization describes the actual answer or persisted delegation, never a fabricated human approval. Verification describes the evidence supporting the choice, not future tests falsely claimed as passed.

If evidence/question changes before resolution, record the revised pending decision with the same ID and `expectedDecisionDigest`. Preserve category and affected tasks; previous bytes remain in decisionHistory. Never clear a pending choice by changing its category. A resolved choice cannot be rewritten: record a new decision, or use revision if the approved baseline changes. Exact retries are idempotent; conflicting resolutions fail.

Pending decisions gate task starts, commits, groups, integration, verification and finish. Phases can start to enable unaffected siblings. No decision checkpoint is needed for a routine choice. Read recorded authority and decisions through context_read on resume; a fresh worker must receive their actual text. Historical decisions are evidence only. Final completion still requires human approval.

Pending decisions carry into successor executions. Before removing an affected task, obtain an exact human disposition (reassess its options to include cancellation when appropriate); revision approval alone does not answer the question. Context includes prior execution choices for review, but historical authority never grants new delegation. Changes to project workflow, stack, product or guidelines invalidate the execution baseline; recover through an approved quiescent revision and explicitly reassess the next execution policy. Metadata-only revisions with unchanged constraints retain the current baseline.

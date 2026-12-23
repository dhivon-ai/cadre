---
title: "Project state, journals and Git history"
navTitle: State And Artifacts
description: Explore the project layout, follow a track through its lifecycle and see how Cadre recovers from an interrupted operation.
lastModified: "2026-12-22"
section: Contribute
order: 160
---

# Project state, journals and Git history

An initialized repository keeps approved mutable Cadre state under `.cadre/`.
The installed plugin owns the runtime and immutable template catalog. Cadre keeps the client index and update cache in the user’s Cadre home, separate from this project layout.

## Project Layout

```text
.cadre/
├── .gitignore
├── project.json
├── product.md
├── guidelines.md
├── tech-stack.md
├── workflow.md
├── tracks.md
├── styleguides/
├── patterns/
│   └── index.md
├── operations/             # retained legacy journals, if any
├── receipts/               # immutable completed operation evidence
├── quick/                  # immutable outcomes awaiting consolidation
├── refreshes/
├── tracks/
│   └── <track-id>/
│       ├── state.json
│       ├── spec.md
│       ├── design.md             # only if required by the track
│       ├── plan.md
│       ├── learning.md
│       ├── dependency-context.json
│       ├── executions/
│       ├── bugs/
│       └── revisions/
├── archive/
│   ├── <track-id>/
│   └── .quick/             # consolidated immutable quick records
├── stage/                  # ignored candidates and pending recovery intent
│   └── operations/
├── .build-cache/cadre/     # explicitly ignored owned build cache
├── .worktrees/             # ignored execution worktrees
└── wisps/                  # optional ignored output in initialized projects
```

## Sources Of Truth

- `project.json` owns runtime/template versions, project identity, setup state,
  refresh history, and project history. It does not duplicate tracks.
- Track `state.json` owns identity, type, lifecycle status, dependencies,
  revision, checkpoints, commits, pending operation, last execution, review
  cycles, and history. Type may be `experiment`, and a
  successor may record `promotes` or `withdraws`.
- `spec.md` owns requirements, scope, acceptance, and dependency impact.
- `plan.md` owns the phase/task graph, completion markers, and commit
  provenance.
- `executions/execution-<id>.json` owns runtime node status, active and
  historical worker identity, worktree/branch data, verification, approval,
  commits, merges, and blockers.
- `learning.md` owns the marked Pattern Seed plus phase/task learning.
- `tracks.md` is a generated index derived from track-local state. Never edit
  it by hand. It adds a `Decision` column when the project has
  an experiment.

Track paths are derived from lifecycle status and track ID. Active tracks live
under `tracks/`; archived tracks live under `archive/`. The path itself is not
persisted in track state.

## Lifecycle States

```text
drafting-spec -> drafting-plan -> planned -> in_progress -> ready_for_review
                                      ^              |
                                      | approved bugs|
                                      +--------------+

ready_for_review -- review --> completed -- refresh --> archived
```

`revise` can move active work back to planning or implementation. Completed and
archived tracks remain immutable; changed intent creates a successor.

An experiment's disposition is derived from its successor:
a `feature` with `promotes` or a `bug` with `withdraws`. Nothing is written to
the experiment itself. A completed experiment stays in `tracks/` until that
successor is completed, then Refresh can archive it.

## Operation Journals

A plan may retain completed `Track-level User Manual Verification` phases from
earlier review or revision cycles. Preserve their titles, task IDs, checks, and
commit provenance. Each depends on the phases preceding it, as it did when it
was the final gate. Appended work must end with a new final verification phase;
an unfinished verification phase cannot become historical. Replacement
executions carry completed nodes forward and preserve the earlier journal.
Between approved promotion and replacement execution, `context_read` returns
handoffs from the retained completed execution as historical evidence, labeled
with their recorded revision and graph. Reassess them against the new plan;
they do not describe its execution state or grant approval.

Every multi-step promotion records intent before canonical writes. The pending
recovery journal contains the original receipt, exact proposed file contents,
source fingerprints and workflow-specific evidence. Execution journals separately
record node progress, verification, worker history and commits.

Recovery intent is temporary but essential until the receipt commit reconciles.
Do not delete or replace it to make a blocked workflow appear fresh. Successful
reconciliation removes it without changing tracked provenance.

## Derived State

`tracks_render` reads all track-local state, validates the exact deterministic
`tracks.md` content, and writes it atomically in one idempotent call.

Central validation checks both canonical state and whether derived state is
current. A valid track with stale `tracks.md` is still an unhealthy project
until the approved index repair is applied.

## Versioning

`runtimeVersion` identifies Cadre behavior. `templateSetVersion` identifies the
immutable artifact format bundle. Cadre 4.6.0 creates v11 projects with schema-2 state. Existing 3.9.x/schema-2/v5 projects need no migration. Older formats remain readable for diagnostics but require the approved 3.9.0 bridge before mutation in 4.6.0. Active resources use `cadre://templates/v11/...` URIs and include SHA-256 hashes. Artifact schemas are independent: execution journals and receipts still use schema 1.

Template v11 extends v10 with the experiments workflow section,
the `track/experiment-spec` template, the spec's Experiment dependencies
section, and the `experiment` state type. v5–v10 projects keep working; contract
checks compare template sets in order, so Autopilot, Quick, and design checks
apply to v9 and later. A project last approved by a newer Cadre (newer template
set or runtime label) fails mutation with `RUNTIME_UPGRADE_REQUIRED`.

## Candidate and historical evidence

Candidate inspection validates state/plan/journal relationships in one canonical overlay, including journal-only updates. Paths cannot start with `.cadre/` or alias the same artifact. Stage the final reconciliation state; generate the temporary digest-bound operation journal after approval, before mutation, without unresolved placeholders in promoted bytes.

New executions record `planSource`; its committed plan must match the approved revision and graph. Completed project-operation fingerprints address the original artifact commit, so later authorized edits do not corrupt old evidence. Clean-review cycles store proposal prose in `reviewEvidence` and the apply receipt in `approvalConfirmation` with the proposal digest, confirmation time, and explicit-apply method. Legacy approval prose remains readable as historical evidence.

Reverts preserve the exact pre-revert journal in an approved `reverts/revert-<id>-execution-before.json` snapshot before resetting task evidence. A shared product commit requires explicit whole-group approval and reconciliation of every affected task. Keep additive reversal commits and one receipt-based reconciliation commit. Historical SHA-based revert receipts retain their original meaning.

## Stable operation provenance

Schema-2 CommitRef values are existing SHAs or `op:<operationId>`. Immutable `.cadre/receipts/<operationId>.json` records the approval digest, base reference, and exact promoted artifact hashes. The agent's commit includes Cadre-Operation and Cadre-Receipt trailers. Resolution requires exactly one HEAD-reachable claim and verifies the committed receipt/artifacts and base ancestry; a trailer alone is insufficient.

A recovery journal under ignored `.cadre/stage/operations/` is persisted before canonical promotion. Until the expected commit verifies, status reports commit_pending and blocks dependent delivery, including interruption before the first canonical write. Reconciliation cleans temporary state only, eliminating self-referential SHA bookkeeping commits. Historical journals, findings, approvals and archived learning are preserved during an approved quiescent refresh. Existing executions retain their original contract; new executions may declare cohesive-v1 commit groups.

Operation receipts and recovery journals are generated by semantic mutations. Older follow-up SHA mutation tools have been removed; recovery for those operations belongs to the 3.9.0 bridge. Active dependency context records its approval in `state.commits.dependencyContext`; refresh rebases moved source paths under its combined approval while preserving archived learning.

## Quick records

`quick/<id>.json` owns intent, outcome, acceptance, affected product paths,
verification/review evidence, context fingerprints, optional lessons, and an
operation reference. Runtime-derived product evidence binds the Git baseline,
exact before/after bytes and modes, and verification-input fingerprint.
Completion requires the unique verified combined commit, not merely the presence
of a record. `commit_pending` and malformed records remain visible in status.

Unapproved checkpoints and candidate records live under `stage/quick-<id>/`.
Quick writes no track index, plan, scheduler, or dependency state. Historical
records remain immutable; corrections use new linked records. Refresh records
considered quick IDs, source hashes, and dispositions in a `cadre:quick-sources`
block. The approved refresh moves assessed records byte-for-byte to
`archive/.quick/<id>.json`, retaining their original receipts. Unassessed
outcomes remain visible as awaiting consolidation. The hidden subfolder keeps
quick history separate from archived tracks; `quick` remains a valid track name.
Routine track context and status rows omit archived records. Explicit ID lookup
or bounded relevance search can retrieve them when needed.

A staged checkpoint may carry unapproved progress notes (working, blocked, or
escalated), a summary, and next action. Its starting Git evidence stays intact;
blocked or escalated work cannot be prepared for completion.

---
title: "Project files and .cadre directory reference"
navTitle: Artifact Reference
description: Find the files that store approved specs, plans, checkpoints and receipts. Identify generated indexes, ignored paths and user preferences.
lastModified: "2026-12-23"
section: Reference
order: 190
---

# Project files and .cadre directory reference

Use the [directory tree](/state-and-artifacts#project-layout) to locate a
file. Before you approve a Git change, check what the file represents.

| What you see in `.cadre/` | What to do |
|---|---|
| [Project rules](#project-artifacts) and [track documents](#track-documents) | Review the approved changes with the project. Use [Refresh or Revise](/configuration) to change them. |
| `quick/`, `receipts/` and [execution journals](#execution-journal) | Preserve the recorded outcomes, approvals and verification evidence in Git. |
| `tracks.md` | Keep the generated index in Git. Cadre rebuilds it from track state. Avoid hand edits. |
| [Ignored paths](#ignored-runtime-paths) such as `stage/` | Leave these out of commits. They can hold unfinished work needed to [resume a session](/operations#interrupted-workflow). |

The [installer](/getting-started#update) separately maintains `~/.cadre/installs.json` for client installations and `~/.cadre/update-check.json` for the npm cache. Set `CADRE_HOME` to relocate these user files. They stay outside project history.

Unapproved artifact proposals live temporarily beneath
`<project-root>/.cadre/stage/<candidate-id>/`. They are visible filesystem
drafts, never canonical `.cadre/` state or Git history. Approval binds their
path/SHA-256 manifest; the matching stage is retained through the artifact
commit checkpoint and then removed.

## Project Artifacts

| Path | Ownership and content |
|---|---|
| `.cadre/project.json` | Runtime/template versions, project identity/context, setup checkpoint/operation/commit, last refresh, and project history. |
| `.cadre/product.md` | Product problem, users, behavior, scope, constraints, and success context. |
| `.cadre/guidelines.md` | Engineering principles, trust boundaries, non-goals, decision rules, and review expectations. |
| `.cadre/tech-stack.md` | Languages, frameworks, platforms, package/build tools, and verification commands. |
| `.cadre/workflow.md` | Lifecycle, approval, testing, review, commit, and delivery rules read by every stateful skill. |
| `.cadre/tracks.md` | Generated project-level index derived from track-local state. |
| `.cadre/patterns/index.md` | Durable, evidenced patterns and provenance. |
| `.cadre/styleguides/*.md` | Approved general and technology-specific conventions. |

`project.json` includes `schemaVersion`, `runtimeVersion`, and
`templateSetVersion`. Completed setup retains status, checkpoint, an operation reference and artifact
progress. New initialization recovery lives under `.cadre/stage/operations/`;
its receipt binds the approved digest and exact artifact path/hash entries.

## Track State

Each active track lives under `.cadre/tracks/<track-id>/`; each archived track
lives under `.cadre/archive/<track-id>/`.

Track `state.json` includes:

| Field | Meaning |
|---|---|
| `schemaVersion` | State schema version. |
| `trackId`, `title`, `type` | Stable identity. Supported types are `feature`, `bug`, and `experiment`. |
| `status` | Lifecycle state. |
| `checkpoint` | Durable workflow checkpoint. |
| `revision` | Track baseline revision. |
| `dependencies` | Prerequisite feature or bug track IDs. To depend on a promoted experiment, use its promotion track ID. |
| `promotes`, `withdraws` | Optional. The completed or archived experiment this `feature` promotes or this `bug` withdraws. |
| `commits.spec`, `commits.plan` | Approved artifact commit provenance. |
| `artifactProgress` | Completed writes in the pending operation. |
| `operation` | Current journaled mutation or `null`. |
| `lastExecution` | Last execution identity and review-bound evidence. |
| `reviewCycles` | Finding/clean-review history and accepted risks. |
| `history` | Lifecycle and operation history. |

Paths and active phase/task are derived; they are not duplicated in state.

## Track Documents

| Path | Meaning |
|---|---|
| `spec.md` | Goal, scope, functional/non-functional requirements, acceptance criteria, dependencies, additional information, and impact. Feature and bug specs also identify experiment dependencies. Experiment specs record the hypothesis, measures, and withdrawal plan. |
| `plan.md` | Revisioned phase/task DAG, manual barriers, completion markers, and commit SHAs. |
| `learning.md` | Marked Pattern Seed plus phase/task learning and provenance. |
| `bugs/` | Approved review finding artifacts. |
| `revisions/` | Approved semantic revision records. |
| `executions/` | Immutable/resumable execution journals. |

## v9 design and decisions

Available with the v9 project contract in Cadre 4.3.0.

| Artifact or field | Meaning |
|---|---|
| `state.design` | Assessment with `required`, `rationale`, and `revision` (0 when omitted; positive when required). |
| `design.md`, `commits.design` | Conditional approved approach and its provenance, promoted with spec/plan. |
| Execution `decisionAuthority` | Decision policy/version, originating authorization, execution identity, and approved baseline fingerprint. |
| Execution `decisions` | Structured questions, affected tasks, options, recommendation, evidence, status, digest, and resolution authority. |
| Dependency-context schema 2 | Source coverage includes required dependency designs; historical schema-1 contracts remain readable. |

Design participates in candidate manifests, receipts, revision and recovery
checks, context, dependencies, revert, and archival. It is not a second execution
journal. See [Decisions and design](/decisions-and-design) for assessment and
approval rules. Missing legacy policy remains `ask`; historical free-text
questions are not silently converted into blockers.

## Experiment tracks

New v11 projects include experiments. Existing projects adopt them through an
approved Refresh that adds the
`<!-- cadre:experiments:v1 -->` section to `.cadre/workflow.md`.

| Artifact or field | Meaning |
|---|---|
| `state.type: "experiment"` | Builds and measures an undecided idea. No track may list it in `dependencies`. |
| `state.promotes` | On a `feature` successor: the experiment it promotes. Proposed through Revise. |
| `state.withdraws` | On a `bug` successor: the experiment it withdraws. Proposed through Revert. |
| `track/experiment-spec` template | Experiment `spec.md`: hypothesis, measures and method, decision criteria, footprint, withdrawal plan, then the usual requirements and acceptance criteria. |
| Spec `Decides experiment` line | On feature and bug specs: none, or the experiment promoted or withdrawn. |
| Spec `Experiment dependencies` section | Each overlapping undecided experiment classified as hard, soft, or incidental, with the human's choice. |
| Dependency context | A promoting or withdrawing track pins the experiment's `spec.md`, `learning.md`, and (with schema-2 dependency context) any required `design.md`. The file format is unchanged. |

A track sets at most one of `promotes` and `withdraws`; its target must be a
completed or archived experiment, and each experiment has at most one deciding
track. Type and links cannot change through revision. Disposition (`undecided`,
`promotion pending in <track>`, `promoted by <track>`, `withdrawal pending in
<track>`, `withdrawn by <track>`) is derived and never stored. `tracks.md` adds a
`Decision` column only when the project has an experiment. See
[experiment tracks](/workflows#experiment-tracks).

## Execution Journal

`executions/execution-<id>.json` contains:

- execution and track identity;
- `status` and `checkpoint`;
- `requestedMode` and `effectiveMode` (`parallel` or `sequential`);
- `approvalPolicyVersion` (`2` for new authority; legacy Autonomous requires explicit refresh migration);
- `approvalMode` (`governed`, `phase`, `track`, or `autonomous`), defaulting to `track`
  for new executions; legacy journals without it retain governed behavior;
- `maxWorkers`, an approved delegated-worker bound from `1` through `32` (the
  generated workflow defaults to `3`, and host capacity may reduce it);
- plan revision, plan commit, and graph digest;
- base/head commits and start/completion timestamps;
- one entry per phase/task node.

Node entries record status, dependencies, the active worker and retained worker
history, worktree/branch identity, worker and merge commits, verification,
approval, and blockers. Phase-worker release and reassignment preserve that
history across clean execution-mode handoffs. Legal statuses
are `pending`, `running`, `awaiting_approval`, `committed`, `integrating`,
`conflicted`, `integrated`, `awaiting_manual_verification`, `completed`, and
`blocked`.

## Operation Journals

- `.cadre/stage/operations/<operationId>.json` records pending approved
  promotion, original inputs and recovery evidence. It is ignored by Git.
- `.cadre/receipts/<operationId>.json` records immutable approval/provenance
  and belongs in the operation's one commit.
- Track `state.json.operation` binds active implementation and retained workflow
  state; execution journals own task progress.

Resolve `op:<operationId>` through receipt reconciliation before Git range
commands. Preserve legacy `.cadre/operations/` refresh/archive journals as
historical evidence. Pending operations using removed legacy mutation paths
require recovery with Cadre 3.9.0 before returning to 4.6.0.

## Ignored Runtime Paths

`.cadre/.gitignore` excludes:

- `stage/` — candidate artifacts and approved temporary recovery journals;
- `.worktrees/` — temporary Cadre-managed execution worktrees;
- `wisps/` — disposable untracked exploration output;
- `.build-cache/cadre/` — the runtime-owned build cache.

These paths are excluded from commits. Pending recovery journals and worktrees
can contain essential unfinished work; being ignored does not make them safe to delete.


### Autonomous review state

Track `state.json` stores `autonomousReview` for policy-v2 Autonomous: originating
execution and authorization time, approved specification commit, initial cumulative
review baseline, checkpoint, and stable findings with distinct remediation execution
IDs. Checkpoints are `implementing`, `reviewing`, `remediating`, `awaiting_approval`,
`blocked`, and `completed`. Clean evidence includes the reviewed execution and HEAD;
a blocker explains why continuation needs human input or an external prerequisite.

Review stages `reviews/loop-<cycle>.json` alongside remediation artifacts. The exact
inspected snapshot becomes canonical loop state through the journaled promotion.
Its manifest digest is held by the review operation, separately from human approval.
Legacy Autonomous migration records `approvalModeMigration` with the old execution
ID, chosen Track/Autonomous mode, approval time, and approved `refreshPath`.
Completed execution journals remain historical; active journals and operations are
upgraded together to policy v2 under the same refresh envelope.

An explicitly approved blocked/stalled review retry adds optional
`autonomousReview.retryAuthorization`, containing the approving refresh operation
reference and each finding’s retained `attemptBaseline`. The refresh history entry
keeps the full prior loop, instruction record path and reason. Existing attempts
are never erased; the two-attempt limit counts new attempts beyond that approved
prefix. Automatic remediation, ordinary refresh and revert cannot replace it.

## User Telemetry Preferences

**Since 4.2.0.** `${CADRE_HOME:-~/.cadre}/telemetry.json` is user configuration,
not an approved project artifact. It accepts `enabled` (boolean), `dsn` (string),
and an internal `revision` string. Use `cadre-ai telemetry` commands to update it
atomically. Random IDs are stored alongside it in `telemetry-identities/`.

| Setting | Effect |
|---|---|
| `DO_NOT_TRACK=1` | Always disables telemetry. |
| `CADRE_TELEMETRY=0` or `1` | Overrides the saved enabled preference. |
| `CADRE_SENTRY_DSN` | Replaces the destination; empty/invalid disables sending. |
| `CI` | Defaults off unless explicitly enabled. |
| `CADRE_HOME` | Selects the user preference and identity directory. |
| `CADRE_BUILD_SENTRY_DSN` | Build-time default destination. Missing, empty, or invalid omits Sentry support. Release CI supplies it from the `CADRE_SENTRY_DSN` repository secret. |
| `CADRE_BUILD_TELEMETRY=none` | Build-time exclusion of Sentry and the default DSN. |
| `CADRE_TELEMETRY_ENVIRONMENT=telemetry-test` | Synthetic verification environment; otherwise production. |

See [optional telemetry](/configuration/#optional-telemetry) for precedence,
privacy exclusions, live disabling, delivery bounds, and inventory semantics.

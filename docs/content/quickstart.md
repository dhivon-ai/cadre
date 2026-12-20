---
title: Quickstart
description: Create project context, use Start for a bounded fix or a planned migration, and bring the learning together with Refresh.
section: Get started
order: 30
---

# Quickstart

This walkthrough assumes Cadre is installed and the client has been reloaded.
Cadre commands are agent skills, not `cadre-ai` shell subcommands.

Choose your client in the examples below. [Antigravity](/getting-started#antigravity) uses the same commands as Zed Agent starting in 4.5.0.

> To try an idea before committing to it, use an [experiment track](/workflows#experiment-tracks). New projects include the v11 contract. Existing projects adopt it through an approved Refresh.

## 1. Create Project Context

Open the target repository and run Create in your client.

```text
# Codex
$cadre:create

# Claude Code
/cadre:create

# Zed Agent
/cadre-create
```

Cadre inspects the repository, establishes its exact root and Git disposition,
and explicitly classifies the project as greenfield or brownfield. When the
evidence is ambiguous, it asks before drafting.

Review the proposed product, engineering guidelines, technology stack,
workflow, styleguides, patterns, project state, and Git disposition in one final
authorization envelope. Cadre identifies unchanged bundled defaults concisely
and asks separately only when a material choice is unresolved. After approval,
it creates `.cadre/`, validates it, and records one setup/receipt commit without more
approval prompts.

## Choose Your First Workflow

After Create, describe the change to Start. It inspects the work, then uses Quick
for a bounded outcome or Track for coordinated delivery. A matching checkpoint
resumes in place. Use direct Track whenever you explicitly want a plan.

| Example request to Start | What happens |
|---|---|
| Fix the broken installation link and verify it. | Quick mode checks the change locally. One approval covers the diff, outcome and receipt. |
| Plan a track to use the existing table layout on the reports page. | Simple Track records the approach in the spec and prepares the plan without a design file. |
| Migrate sign-in credentials and update all consumers. | Complex Track adds a design covering data flow, migration, failure handling and verification. |

### A Bounded Change With Quick

```text
# Codex
$cadre:start Fix the broken installation link in README and verify it

# Claude Code
/cadre:start Fix the broken installation link in README and verify it

# Zed Agent
/cadre-start Fix the broken installation link in README and verify it
```

Start selects Quick mode internally and records the starting state. Cadre implements the bounded change, verifies it, and presents the result and
outcome record for one final approval and one combined commit. Material scope
choices are clarified first. Quick does not create a track or require the track
review lifecycle. Later, [Refresh](#6-refresh-and-archive-completed-work) assesses
the outcome alongside project context and eligible completed tracks. For a
Quick-only project, invoke Refresh without a track ID.

## 2. Create A Feature Or Bug Track

```text
# Codex
$cadre:start Add passwordless login and migrate stored sign-in credentials

# Claude Code
/cadre:start Add passwordless login and migrate stored sign-in credentials

# Zed Agent
/cadre-start Add passwordless login and migrate stored sign-in credentials
```

The credential migration selects Track. Cadre proposes specification, plan, learning, dependency context and state together when the request is clear. One approval covers the validated graph, commit groups, inherited constraints, pattern seed, lifecycle transition, generated state and one receipt-bearing commit.
Ask for staged specification/plan review explicitly when desired.

A request such as "can we try passwordless login?" may get one
question first: is this an experiment or a decided feature? An experiment is
built and measured, then promoted or withdrawn by a later track.

**On projects with the conditional design contract (v9 and later),** planning also assesses whether `design.md` is needed. Architecture,
public interfaces, persisted data/migrations, and consequential reliability or
security changes require design; ordinary local changes can use a short spec
approach. Required design joins the same combined approval. Its verification
approach references acceptance criteria and describes design-specific evidence.

The plan is an acyclic dependency graph:

- each regular phase declares phase dependencies;
- each regular task declares same-phase task dependencies;
- every delivery phase ends with a derived `User Manual Verification` barrier;
- the final phase contains only track-level manual verification and depends on
  every delivery phase.

The track becomes `planned` only after the plan graph and pattern seed are
approved, validated, and committed.

## 3. Check Status

```text
$cadre:status
/cadre:status
/cadre-status
```

Status is read-only. It reports project and track checkpoints, pending
operations, dependencies, execution nodes, review/archive readiness, validation
errors, and managed worktrees.

## 4. Implement The Plan

```text
$cadre:implement passwordless-login
/cadre:implement passwordless-login
/cadre-implement passwordless-login
```

Parallel mode is the default. Request sequential execution explicitly:

```text
$cadre:implement passwordless-login sequentially
/cadre:implement passwordless-login sequentially
/cadre-implement passwordless-login sequentially
```

Track approval is the default: Cadre verifies phases automatically and pauses at
track verification, then ordinary review approval. Request `phase` for phase
verification gates, `governed` for task gates, or `autonomous` to implement, verify,
review, and fix in-scope findings until clean, with one final completion approval.
Parallel/Sequential scheduling remains independent. Phase, Track, and Autonomous
do not add a start-approval prompt.

**With v9,** implementation defaults to decision policy `ask`. Cadre investigates
unknown facts and follows established conventions for routine details. Unresolved
material choices are recorded before affected edits; those tasks and dependents
wait while independent work can continue.

For explicitly delegated internal technical choices, select **Autopilot**:

```text
$cadre:implement passwordless-login autopilot
/cadre:implement passwordless-login autopilot
/cadre-implement passwordless-login autopilot
```

Autopilot combines Autonomous execution with technical decision delegation.
Existing `autonomous` and `auto` do not grant that delegation. Product behavior,
public contracts, scope changes, and final completion still require human
authority. [Review the decision boundaries](/configuration#choose-decision-policy)
before selecting it; planning remains human-approved.

Cadre starts an execution journal under the requested approval mode, derives a global queue from ready
phases and phase-local tasks, and creates workers only when at least two safe
nodes can run. A phase can move between sequential execution and task fan-out
only at a clean checkpoint. Workers use isolated Git worktrees; main reviews
every diff and presents it according to the persisted approval mode.

The main agent alone records state, directs commits, integrates branches,
resolves conflicts, removes worktrees, and records manual verification. When
all nodes, learning, provenance, and cleanup are complete, an approved finish
transition moves the track to `ready_for_review`.

## 5. Review

```text
$cadre:review passwordless-login
/cadre:review passwordless-login
/cadre-review passwordless-login
```

Review inspects the recorded implementation range and relevant context. If it
finds actionable bugs, it presents the findings together with exact bug and
remediation-plan artifacts. Approved remediation returns the track to
implementation.

When evidence is clean, Cadre previews completion bound to the current
execution, plan revision, graph digest and reviewed HEAD. Outside Autonomous
mode, the human may explicitly reject findings and record accepted risks.
Autonomous requires all findings resolved. Every mode requires explicit approval
of the exact completion proposal; only `review` can mark the track `completed`.

## 6. Refresh And Archive Completed Work

```text
$cadre:refresh passwordless-login
/cadre:refresh passwordless-login
/cadre-refresh passwordless-login
```

Refresh updates project context and can process one or more completed tracks in a single approved,
resumable batch. It moves track history to the derived archive location,
distills durable learning into project patterns, reseeds relevant active
tracks, rebuilds `tracks.md`, and records Git provenance under one approval,
one receipt, and one commit. Omit track IDs to include all eligible completed
tracks; explicit IDs limit the batch. An explicit empty selection performs
context maintenance without track archival. Refresh also works when no tracks
are completed and when archival justifies no guidance changes.

For a bounded fix or documentation change, use `start` to enter Quick. One final approval covers the verified change and its outcome record. A
later Refresh assesses up to 20 quick outcomes alongside the selected tracks;
there is no separate track batch limit. See [Quick](workflows.md#quick).

## Supporting Commands

- Use `revise` when the approved desired behavior, scope, or plan changes.
- Use `refresh` when project product, workflow, stack, styleguides, or patterns
  drift from repository evidence or user intent.
- Use `revert` to prepare an additive Git-aware reversal.
- Use `wisp` for lightweight exploration that should not mutate Cadre state.

Continue with [How Cadre Works](how-cadre-works.md) or the complete
[Workflow Guide](workflows.md).

## Optional Telemetry

Telemetry-capable Cadre 4.2.0 builds default on outside CI and announce it before
installation and on MCP startup. Disable before installing with
`cadre-ai install --telemetry off`, or use
`cadre-ai telemetry disable` / `DO_NOT_TRACK=1`. Saved choices survive upgrades
and `--yes`. Timings, sanitized errors, versions, counts, and random IDs help
identify bottlenecks; prompts, files, names, paths, and raw MCP payloads are excluded.
Use `cadre-ai telemetry configure --dsn <DSN>` for your own Sentry destination.
See [configuration](https://cadre.dhivon.ai/configuration/#optional-telemetry)
for precedence, privacy, delivery limitations, and Sentry-free builds.

---
title: Workflow Guide
navTitle: Workflows
description: Use Start to choose between a bounded fix and a planned track, then implement, review and maintain the result.
section: Deliver and maintain
order: 60
---

# Workflow Guide

[Cadre 4.6.0](/release-notes#460---2026-12-22) has ten commands. Use
`$cadre:<skill>` in Codex, `/cadre:<skill>` in Claude Code, and
`/cadre-<skill>` in Zed or Antigravity. Start handles both delivery modes.

## create

Use `create` to initialize or resume Cadre in a project repository.

The workflow:

1. Resolves the exact repository root and Git disposition.
2. Classifies the project as greenfield or brownfield with evidence.
3. Drafts product, guidelines, technology, workflow, styleguide, pattern, and
   state artifacts from versioned templates.
4. Identifies bundled workflow/styleguide defaults concisely and asks only
   about unresolved material choices.
5. Presents one complete initialization authorization envelope.
6. Promotes initialization with journaled recovery after approval of its prepare digest.
7. Initializes Git when included in that envelope and no repository exists.
8. Validates, commits, and records provenance without follow-up approvals.

An existing `.cadre/project.json` is resumed, never overwritten.

## start

Use Start for new work. It reads project status and inspects the repository before
editing or opening a checkpoint. A matching checkpoint resumes at its recorded
step. Changes to an approved track's scope go through Revise. Cadre asks a
focused question only when the answer changes the route or the work.

| Request using the same command | Result |
|---|---|
| `/cadre:start Fix the README installation link and verify it` | Quick captures the baseline, fixes and checks the link, then asks for one completion approval. |
| `/cadre:start Plan a track to apply our existing table layout to the reports page` | Simple Track prepares a spec and plan. The spec explains the approach. No separate design file is needed. |
| `/cadre:start Migrate stored project IDs and update all consumers` | Complex Track includes `design.md` with the spec and phased plan for approval before implementation. |

Use Cadre: Start (`$cadre:start`) in Codex, `/cadre:start` in Claude Code, or
`/cadre-start` in Zed or Antigravity. The selected workflow continues in the same conversation.
Direct Track selects planning even for a small change.

When wording such as "can we try…", "is it possible to…",
or "let's try…" suggests an [experiment](#experiment-tracks) and the intent is
unclear, Start asks whether the work is an experiment or a decided feature.

### Quick mode

Start handles this mode internally. Use the same Start command to resume an
interrupted change. A bounded fix, refactor, documentation change, test, or
small feature qualifies when it is reversible and verifiable locally. A clear request authorizes reversible edits;
material choices or wider consequences get a scope discussion first. Quick
reads relevant project context, verifies and reviews the change, and asks for
one final approval. One local commit includes code, the immutable outcome
record, and its receipt. There is no track, phase graph, separate review commit,
or per-change archive step.

Interrupted work remains in ignored staging. Status shows quick outcomes
separately from tracks. An approved refresh batch assesses at most 20 outcomes,
merges durable findings into existing guidance or patterns, reassesses affected
active-track memory, and moves original records unchanged to
`.cadre/archive/.quick/`. Track context includes no quick history by default;
focused search and selected IDs retrieve relevant records, including archives. Quick does not run beside active
Cadre workers or absorb pre-existing edits. Migrations, coordinated work, and
changes to approved track requirements go through track or revise.

Existing v5/v6 projects need a one-time approved refresh adopting the current quick
contract. Installation alone does not rewrite project policy.

## track

Use `track` for a new feature or bug, or an
[experiment](#experiment-tracks). A clear track defaults to one combined
approval covering:

- Specification: scope, requirements, acceptance criteria, additional
  information, track dependencies, and dependent-track impact.
- Plan: phase/task dependency graph plus the relevant Pattern Seed in
  `learning.md`.

Cadre asks when the track type, scope, interfaces, compatibility,
acceptance, or dependencies remain materially ambiguous. A drafting track is
resumed rather than replaced. V5 specification, plan, learning, state and dependency context share one
approved commit and immutable operation receipt. The human can explicitly request staged spec/plan review.

## implement

Use `implement` for `planned` or `in_progress` tracks.

Parallel execution is the default, but workers are created only when at least
two safe nodes are ready. Main allocates one global worker bound across active
phases and their phase-local task waves; an individual phase can move between a
sequential worker and task fan-out only at a clean checkpoint. Explicit
sequential mode avoids worker worktrees. Declared track dependencies must
already be completed or archived after completion.

Approval mode is independent of parallel/sequential scheduling:

- `governed` presents each regular task and material integration transition;
- `phase` runs a phase autonomously until its final User Manual Verification task;
- `track` is the default and pauses at Track-level User Manual Verification and ordinary review approval;
- `autonomous` implements, verifies, reviews, and fixes in-scope findings until clean, then asks for one final completion approval.

The `implement` invocation authorizes execution start with the requested modes
or their defaults. `phase`, `track`, and `autonomous` do not add a separate start prompt.
All modes stop for material ambiguity, scope divergence, unsafe state, or a
required-check exception. Track-level verification requires the human in Governed,
Phase, and Track; Autonomous records actual verification under persisted authority.
Execution finish moves the track to `ready_for_review`, never directly to
`completed`. In Autonomous this is an internal handoff: after committing
implementation bookkeeping, the agent invokes review through MCP `nextStep`
and continues fixes → verification → cumulative review until clean.

## review

Use `review` for `ready_for_review` tracks or to recover a journaled Autonomous
review operation from `in_progress`.

The reviewer inspects the recorded implementation range, affected callers,
tests, error paths, security boundaries, compatibility, requirements, and
learning. Findings are presented before they enter state.

- Approved findings create exact bug/remediation artifacts and return the track
  to implementation.
- Changed desired behavior is routed to `revise`, not recorded as a defect.
- An approved clean review binds evidence to the current execution, plan
  revision, graph digest, and reviewed HEAD, then marks the track `completed`.

Autonomous continues through the same review and remediation procedure using its
persisted authority, retaining findings and reviewing the cumulative implementation.
It pauses when a finding survives two remediation attempts. Final clean completion
still requires explicit human approval. The final summary presents verification,
remediation history, and the exact completion proposal. The author can approve
that proposal without invoking review again, or report additional bugs to
continue remediation. Changed implementation or verification inputs require
renewed checks and review. Only `review` can complete a track.

## revise

Use `revise` when approved desired behavior, scope, requirements, acceptance,
dependencies, or plans change.

Behavior depends on lifecycle state:

| State | Revision behavior |
|---|---|
| `drafting-spec` | Continue the unapproved draft without a revision artifact. |
| `drafting-plan` | Revise an approved spec; continue an unapproved plan normally. |
| `planned` | Revise the approved baseline and remain planned. |
| `in_progress` | Reconcile workers at a safe boundary and preserve completed work. |
| `ready_for_review` | Invalidate readiness and append delivery/verification work. |
| `completed` or `archived` | Keep history immutable and propose a successor track. |

Revisions assess transitive dependent tracks and never erase completed commit
provenance. When partial-work disposition can be assessed in advance, it is
included with all cascading changes in one revision approval.

A revision cannot change a track's type or its
`promotes`/`withdraws` link; that is a new track. Revise proposes the successor
`feature` that promotes a completed experiment.

## refresh

Use `refresh` when project context no longer matches user intent, repository
changes, completed-track learning, or quick outcomes.

It can update product, guidelines, workflow, technology, general styleguide,
language/framework styleguides, patterns, and affected active-track seeds.
Execution-governing changes wait for a safe worker boundary. Cascading track
changes follow `revise` impact analysis but join the same refresh approval
instead of creating separate approval cycles.

Refresh selects all eligible completed tracks in dependency order by default. Explicit track IDs limit the batch; an explicit empty selection excludes track archival. Prepare freezes the selection and shows moves, derived state changes, context and pattern updates together. One approval covers one receipt and commit. No new lessons are required to archive; record a justified no-change assessment. Active dependency references relocate within the same operation, while completed history remains immutable.

Blocked-review retry remains focused and cannot archive tracks or consolidate quick outcomes. New archival on older supported projects requires adopting the v8 workflow contract in the same approved refresh diff. Existing archive journals retain their original recovery authority; unapplied archive proposals must be prepared again through Refresh.

Refresh never archives an undecided experiment. Default
selection skips it, and selecting it explicitly fails with
`EXPERIMENT_UNDECIDED`. The experiment becomes eligible once its promotion or
withdrawal track is completed.

```mermaid
flowchart TD
  I["completed tracks + quick outcomes<br/>context + patterns + repository"] --> P["prepare Refresh"]
  P --> D["freeze selection<br/>preview full diff + moves"]
  D --> A["one approval"]
  A --> R["one Refresh receipt"]
  R --> G["one commit"]
  G --> V["reconcile + validate"]
```

Preparation assesses up to 20 quick outcomes and has no track batch limit.
Approval binds the selected tracks,
source contents, destinations, and required context. Track moves, unchanged
quick-record moves, guidance updates, active dependency references, the refresh
record, and the final track index belong to this one operation. Recovery resumes
the approved operation without expanding its selection or repeating its commit.

## revert

Use `revert` to reverse a Cadre task, phase, or track while preserving history.

Cadre identifies exact task, merge, and phase commits; later overlaps; active
worktrees; learning impact; and dependent work. It proposes safe reverse order
and uses additive `git revert` by default. One clean-path approval also covers
tests, reconciliation, generated state, and provenance. A conflict asks again
only when its resolution introduces a material choice or changes the proposal.

Revert proposes the successor `bug` that withdraws a
completed experiment, following the experiment's withdrawal plan.

## status

Use `status` for a read-only health and progress report. It validates project
state, reads managed worktrees, and derives active execution status. It reports
checkpoints, operations, dependencies, blockers, review/archive readiness,
uncommitted Cadre state, and the next legal command without normalizing files.

Experiment rows add `decision=…`. A completed, undecided
experiment shows `next=decide`, and counts include `undecided_experiments`.

## wisp

Use `wisp` for a lightweight investigation, question, or spike that should not
enter Cadre lifecycle state. Disposable output may live under `.cadre/wisps/`
only when the initialized project already ignores it; otherwise it uses an OS
temporary directory and never creates `.cadre/`. Ordinary exploration has zero approvals. Persistent product
changes should use `start`; explicitly requested untracked edits
receive one exact scope approval and are not committed automatically.

Use the Wisp findings as context for a new Start request.

## Choosing The Right Workflow

| Situation | Use |
|---|---|
| New project context | `create` |
| Bounded fix, maintenance, or small feature | `start` → Quick |
| Feature or bug needing coordinated delivery | `start` → Track, or direct `track` |
| Build and measure an undecided idea | `start` → Track with type `experiment` |
| Keep or remove a completed experiment | `revise` to promote, `revert` to withdraw |
| Execute approved work | `implement` |
| Evaluate finished implementation | `review` |
| Change approved intent | `revise` |
| Update project-wide context | `refresh` |
| Reverse recorded work | `revert` |
| Preserve completed history and patterns | `refresh` |
| Inspect health or next actions | `status` |
| Explore without lifecycle state | `wisp` |

## Experiment tracks

Cadre 4.4.0 introduced experiment tracks. They require template set v11 and the experiments section of the
approved `workflow.md`. Existing projects adopt them through an approved
[Refresh](#refresh); version labels alone do not enable them. v5–v10 projects keep
working unchanged.

A track's type is `feature`, `bug`, or `experiment`. An experiment builds and
measures something whose future is undecided. Its specification states a
hypothesis, measures and method, decision criteria (promote, withdraw,
inconclusive), a footprint, and a withdrawal plan alongside the usual
requirements. A clean review means its evidence can be trusted, not that the idea
should be kept; learning records the result against the decision criteria.

For example, a team might try passwordless login behind a flag. Before building it,
they agree to compare sign-in completion with the existing flow for two weeks and
to keep the change only if completion improves by five percentage points without
increasing account recovery requests. Review records the results. If the team
chooses to keep it, Revise proposes a feature to roll it out. If the team chooses
to withdraw it, Revert proposes a bug track to remove the flagged flow.

No track may depend on an experiment, whatever its status. Work that needs the
outcome depends on the experiment's promotion track instead; drafting and planned
tracks may already name an unfinished promotion track. Other tracks treat an
undecided experiment's footprint as off limits, and review raises unexplained
coupling to it as a finding.

Deciding is a human product decision; Autopilot never makes it.

| Decision | Successor track | Proposed through |
|---|---|---|
| Promote | `feature` with `"promotes": "<experiment-id>"` | `revise` |
| Withdraw | `bug` with `"withdraws": "<experiment-id>"`, following the withdrawal plan | `revert` |

The target must be a completed or archived experiment, and each experiment has
at most one deciding track. Type and experiment links are fixed once approved;
changing them is a new track. The deciding track's dependency context pins the
experiment's `spec.md`, `learning.md`, and (with schema-2 dependency context) any required `design.md` as evidence.

Disposition is derived from the deciding track, never stored on the experiment:
`undecided`, `promotion pending in <track>`, `promoted by <track>`,
`withdrawal pending in <track>`, or `withdrawn by <track>`. Status and
`tracks.md` show it.

When Track plans new work, or Revise changes scope, Cadre compares it with every
undecided experiment. Each real overlap is classified in the spec's
**Experiment dependencies** section:

| Classification | Meaning |
|---|---|
| Hard | Not viable until the experiment is promoted. |
| Soft | Buildable at the cost of parallel code or rework. |
| Incidental | No real dependency. |

Hard and soft dependencies are presented to the human before approval. Cadre
recommends promotion when a completed experiment meets its own decision criteria.

Refresh never archives an undecided experiment. It archives one after its
deciding track completes and consolidates learning from withdrawn experiments so
the same question is not asked twice.

## Design and decision policy

Adopt the v9 project contract through an approved Refresh to use the new design and decision policies.

See [Decisions and design](/decisions-and-design) for worked examples,
Autopilot selection, adoption guidance, and token-cost limits.

Track planning assesses whether material architecture, public contracts, persisted data/migrations, or reliability/security changes need a separate `design.md`. Conventional local changes can use a short approach in the spec. Required design is approved together with spec and plan, with no additional mandatory approval round.

| Artifact | Purpose |
|---|---|
| Spec acceptance criteria | Observable behavior that must be true. |
| Design verification approach | Design-specific evidence needed to establish those criteria, referenced by ID. |
| Plan | Tasks, dependencies, and commands that implement and verify the work. |

For example, AC-003 can require retries to produce one observable effect. Design verification can propose concurrent requests and a crash before acknowledgement; the plan assigns those tests to a task. Do not repeat criteria or task commands in the design. If ordinary tests suffice, one sentence referencing the criteria is enough.

During implementation, inspect evidence before choosing. Routine details follow existing conventions; unknown facts require investigation. Material unresolved choices are recorded before affected edits. Workers escalate to main, which asks a focused question with options and a recommendation. Pending decisions gate affected work, integration and completion; unrelated work may continue. Harmless follow-up questions remain ordinary handoff notes.

Explicit **Autopilot** selects Autonomous execution plus `technical-autopilot` decision policy. It can select evidenced internal technical approaches within approved behavior, stack, design and constraints. It still asks about unspecified product behavior, public contracts, destructive data changes, security/privacy policy, new production dependencies/services, spending and scope changes. Confidence does not grant authority. Existing `auto` means Autonomous execution only, with decision policy `ask` unless separately delegated.

Decisions retain the selected option, rationale, evidence and actual authority in the execution journal. Delegated choices are never labelled human-approved. Approved design cannot be silently rewritten. Changed requirements/design go through revise and require reassessed delegation. Final human completion approval and existing verification/stall limits remain unchanged.

Autopilot requires the approved workflow policies introduced in v9 and included in v11. Do not rewrite historical tracks, old handoffs, receipts or template versions. Existing missing decision policy means `ask`. Policy changes occur through an explicitly authorized new execution at a quiescent revision boundary.

Keep ordinary designs short (roughly 300–800 tokens as guidance, never a truncation rule). Retained context suppresses repeated unchanged response bodies; fresh workers still need the design. Payload bytes are not billed tokens, and net savings have not been established.

Pending questions survive execution supersession; revision approval does not answer them. Removing an affected task requires an explicit disposition first. Historical decisions remain in review context. Workflow, stack, product and guideline changes invalidate existing decision authority; an approved quiescent revision permits reassessment. A metadata-only revision with unchanged constraints remains resumable. Temporary revert bindings retain the exact decision authority and journal history.

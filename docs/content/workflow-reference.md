---
title: Workflow Reference
description: Invocation, eligibility, mutations, and outcomes for the ten Cadre commands, including both Start modes.
section: Reference
order: 200
---

# Workflow Reference

Invoke a skill as `$cadre:<name>` in Codex, `/cadre:<name>` in Claude Code, or
`/cadre-<name>` in Zed Agent or [Antigravity](/getting-started#antigravity).

## create

- **Use for:** project onboarding and interrupted setup.
- **Requires:** exact root, greenfield/brownfield classification, approved
  project context, workflow, styleguides, and Git disposition.
- **Approval UX:** one final authorization envelope combines concise project
  context, bundled workflow/styleguide identities, amendments, generated
  path/hash manifest, Git disposition, digest, commits, and provenance. Full
  defaults remain available on request.
- **Primary MCP:** template bundle, styleguide resolution,
  adaptive `project_init_candidate`, receipt reconciliation through
  `candidate_apply`, validation, and derived tracks index.
- **Proposal transport:** rendered files live under `.cadre/stage/create/`;
  MCP receives only their paths and metadata. Base files are staged directly as
  `product.md`, `guidelines.md`, `tech-stack.md`, `workflow.md`, and
  `styleguides/general.md`; there is no `.cadre/init/` directory.
- **Writes:** initial `.cadre/` state and receipt in one initialization commit.
- **Stops when:** setup is complete; an initialized project routes to refresh
  or status.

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

When wording such as "can we try…" or "let's try…"
suggests an experiment and intent is unclear, Start asks whether the work is an
experiment or a decided feature.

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

- **Use for:** a new/resumed feature or bug, or an experiment.
- **Requires:** substantive scope, acceptance, dependencies, and plan evidence.
- **Primary MCP:** project status, template bundles,
  `candidate_stage_prepare`, `candidate_inspect`, `candidate_apply`, state validation, and
  atomic tracks index rendering.
- **Candidate recovery:** focused status distinguishes an unapproved staged
  candidate from canonical track state; resume its exact manifest and plan
  validation instead of restarting it.
- **Approvals:** one combined specification-and-plan decision by default;
  staged review only when explicitly requested.
- **Writes:** `state.json`, `spec.md`, `plan.md`, `learning.md`, dependency context and receipt in one combined commit.
- **Stops at:** `planned` with recorded spec/plan commits.

**With v9,** assess conditional `design.md` and record the rationale. Required
design joins the spec/plan approval and receipt. Resolve material planning
questions first; implementation Autopilot does not delegate planning.

**With the v11 experiments contract.** An experiment uses the
`track/experiment-spec` template: hypothesis, measures and method, decision
criteria, footprint, and withdrawal plan. No track may depend on an experiment.
Planning compares new work with every undecided experiment, records hard, soft,
or incidental overlaps in the spec's Experiment dependencies section, and
presents hard and soft dependencies before approval. See
[experiment tracks](/workflows#experiment-tracks).

## implement

- **Use for:** a `planned` or `in_progress` track whose dependencies are done;
  Autonomous can also resume `ready_for_review`, including a clean result awaiting approval.
- **Scheduling:** parallel by default with a global ready queue and clean
  phase-mode handoffs; sequential only when requested.
- **Approvals:** `track` by default for track verification and ordinary review approval; `phase` adds phase gates; `governed` adds task gates; `autonomous` continues through verification, review, and remediation until one final clean-completion approval.
- **Primary MCP:** execution start/node/status/finish, graph validation,
  worktree create/integrate/cleanup, project/worktree status, and derived index.
- **Writes:** execution journal, task commits, plan/learning provenance, and
  one product commit per cohesive change. After `execution_finish`, one final
  `cadre(implement): complete <track-id>` commit contains only the completed
  journal, plan markers, track state, derived index, and immutable receipt.
- **Implementation handoff:** `ready_for_review`; never `completed`. Autonomous
  automatically invokes review after bookkeeping and continues in-scope remediation.
  It returns to the author only after a clean review or a blocker.

**With v9,** material choices become structured decisions that gate affected
work. Decision policy defaults to `ask`, including existing Autonomous/`auto`.
Explicit **Autopilot** adds technical-only delegation to Autonomous execution;
product/external choices and final completion still need human authority.
See [the decision flow and policy options](/configuration#handle-implementation-decisions).

## review

- **Use for:** `ready_for_review`, or interrupted Autonomous review promotion
  journaled at `in_progress`.
- **Evidence:** recorded implementation range, relevant files/callers, tests,
  requirements, error/security/compatibility paths, and learning.
- **Finding path:** exact approved bug/remediation artifacts return the track to
  implementation.
- **Clean path:** adaptive `review_complete` binds approval to execution,
  plan revision, graph digest, reviewed HEAD, accepted risks, and the server-
  derived range through reviewed HEAD. Autonomous uses its original review
  baseline across revisions and remediation; other modes use the execution base.
  Autonomous cannot complete with accepted risks.
- **Final decision:** after a clean Autonomous review, summarize verification and
  remediation and present the exact completion proposal. The author can approve
  without invoking review again or report additional bugs. Changed product or
  verification inputs require renewed checks/review.
- **Stops at:** `completed` only after explicit approval of a clean cycle.

## revise

- **Use for:** changed desired scope, behavior, acceptance, dependency, or plan.
- **Requires:** lifecycle routing, worker quiescence, partial-work disposition,
  and transitive dependent-track impact.
- **Approvals:** one combined revision and cascading-impact decision when
  partial-work disposition can be assessed safely in advance.
- **Writes:** revision record and exact approved artifact/state changes with
  preserved commit provenance.
- **Candidate-only behavior:** resume the unapproved track proposal; do not
  create a revision.
- **Completed/archived behavior:** propose a linked successor; never reopen
  or move terminal history.
- **Experiments:** promote a completed experiment through a
  successor `feature` with `promotes`. Type and `promotes`/`withdraws` links
  cannot change through revision. Scope changes repeat the undecided-experiment
  overlap check.

## refresh

- **Use for:** drift in product, guidelines, workflow, technology,
  styleguides, patterns, or completed-track learning.
- **Evidence:** user input, repository changes since setup/last refresh,
  completed track/quick outcomes, and current code/manifests.
- **Writes:** approved project context, refresh record/journal, affected seeds,
  derived index and receipt in one commit.
- **Active work:** execution-governing changes wait for a safe boundary and
  affected tracks follow revision impact analysis inside the same refresh
  approval envelope.

Refresh selects all eligible completed tracks in dependency order by default. Explicit track IDs limit the batch; an explicit empty selection excludes track archival. Prepare freezes the selection and shows moves, derived state changes, context and pattern updates together. One approval covers one receipt and commit. No new lessons are required to archive; record a justified no-change assessment. Active dependency references relocate within the same operation, while completed history remains immutable.

Blocked-review retry remains focused and cannot archive tracks or consolidate quick outcomes. New archival on older supported projects requires adopting the v8 workflow contract in the same approved refresh diff. Existing archive journals retain their original recovery authority; unapplied archive proposals must be prepared again through Refresh.

Default selection skips an undecided experiment; explicit
selection fails with `EXPERIMENT_UNDECIDED`. An experiment is archived once its
promotion or withdrawal track is completed. Refresh also adopts the v11
experiments workflow contract.

## revert

- **Use for:** additive reversal of a Cadre task, phase, or track.
- **Requires:** exact commit/merge provenance, overlap analysis, dependent
  impact, and a clean approved reverse-order proposal.
- **Git behavior:** `git revert`; merge commits use the correct mainline parent.
- **Writes:** revert commits, reconciled plan/state/learning, derived index, and
  provenance.
- **Approvals:** one on the clean path; a corrected proposal only for material
  conflict-resolution changes.
- **Stops when:** conflicts or mixed/missing provenance require manual recovery.
- **Lifecycle routing:** staged and drafting tracks have no approved revert
  provenance. Completed/archived rollback intent becomes a linked successor
  bug track; the terminal source stays immutable.
- **Experiments:** withdraw a completed experiment through a
  successor `bug` with `withdraws`, following its withdrawal plan. Each
  experiment has at most one promotion or withdrawal.

## status

- **Use for:** progress, blockers, health, and next legal action.
- **Primary MCP:** one `project_status` call using the narrow project, track, or
  implementation view.
- **Writes:** nothing.
- **Reports:** setup/operation checkpoints, tracks, dependencies, execution
  nodes, worktrees, review/archive readiness, validation, and dirty Cadre state.
- **Experiments:** rows add `decision=…`; a completed,
  undecided experiment shows `next=decide`; counts add `undecided_experiments`.

## wisp

- **Use for:** questions, exploration, investigation, and disposable spikes.
- **MCP:** optional read-only project status; availability is not required.
- **Writes:** no Cadre lifecycle state. `.cadre/wisps/` is used only for an
  initialized project that already ignores it; otherwise disposable output
  uses an OS temporary directory and never creates `.cadre/`.
- **Promotion:** recommend `start` for new work before implementation.

## Lifecycle Ownership

| Transition | Owning workflow |
|---|---|
| uninitialized → initialized | `create` |
| drafting → planned | `track` |
| planned/in-progress → ready for review | `implement` |
| ready for review → in progress | `review` findings or `revise` |
| ready for review → completed | `review` only |
| completed → archived | `refresh` only |
| completed/archived → new intent | `revise` proposes successor |
| completed experiment → promoted | `revise` proposes a promoting `feature` |
| completed experiment → withdrawn | `revert` proposes a withdrawing `bug` |

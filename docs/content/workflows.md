---
title: "Choose a workflow for a fix, feature or migration"
navTitle: Workflows
description: Compare Quick mode and Track mode with worked examples. See how to approve a plan, implement a migration and verify that existing data still works.
lastModified: "2026-12-23"
section: Deliver and maintain
order: 60
---

# Choose a workflow for a fix, feature or migration

After [Create](#create), give **Start** the outcome and a way to check it.
Use `$cadre:start` in Codex, `/cadre:start` in Claude Code or `/cadre-start`
in Zed Agent and Antigravity. Start looks for a matching checkpoint first.

| What you want to change | Route | What you review |
|---|---|---|
| Fix a broken installation link | [Quick](#quick-mode) | The diff, a working link and the outcome record in one commit. |
| Reuse an existing table on a reports page | [Simple Track](#track) | A spec with a short approach and a plan for the UI and its tests. |
| Migrate stored project IDs and the code that reads them | [Complex Track](#migrate-project-ids) | A spec, a design covering compatibility and a phased plan. |
| Measure a feature before deciding to keep it | [Experiment track](#experiment-tracks) | A hypothesis, success criteria and a way to withdraw the change. |

[Try a Quick fix](/quickstart#a-bounded-change-with-quick) or look up the
[ten commands and their prerequisites](/workflow-reference).

## Migrate project IDs

Suppose projects have numeric IDs, saved reports store those IDs, and you want
to switch to UUIDs. The migration must keep old reports working, so put that
acceptance test in the request.

```text
# Codex
$cadre:start Migrate project IDs to UUIDs. Old report links must still open the same project.

# Claude Code
/cadre:start Migrate project IDs to UUIDs. Old report links must still open the same project.

# Zed Agent
/cadre-start Migrate project IDs to UUIDs. Old report links must still open the same project.
```

1. **Plan the change.** Check that the spec covers old links and new writes.
   Review how the design maps IDs and handles a partially completed migration.
   Approve the spec, design and plan together when those choices are clear.
2. **Implement in dependency order.** Use [Implement](#implement) with the
   approved track ID. For example, add compatibility reads before switching
   writers. Test the migration twice against a disposable fixture to check
   that a retry preserves each mapping.
3. **Verify the result.** Open the original link and the new link. Both must
   select the same project. Check that newly saved reports use UUIDs. If you
   pause here, [Status](#status) shows where to resume.
4. **Review the evidence.** Use [Review](#review) to compare the diff and
   test results with the acceptance criteria. If an old link fails, follow
   the remediation plan before approving completion.

If the scope changes after approval, use [Revise](#revise). For another
task, [choose the appropriate command](#choosing-the-right-workflow).

## create

In a new project, [run Create once](/quickstart#1-create-project-context).
Check the repository root, the proposed goals, coding rules and the Git
changes before you approve setup. If setup stopped midway, run Create again
in the same repository to resume it. Use [Refresh](#refresh) to change
approved project rules later.

## start

Describe the outcome and how you will check it. Start first looks for
unfinished work that matches your request. If the goal of an approved track
has changed, use [Revise](#revise). If you already know you want a plan,
ask for [Track](#track) directly.

### Quick mode

A broken README link is a good fit when you can check the target locally
and reverse the fix in one commit. Review the diff, the link check and the
outcome record together. After approval, one local commit includes the
change, record and receipt. [Try the fix in your client](/quickstart#a-bounded-change-with-quick).

Quick leaves pre-existing edits alone and cannot run alongside active Cadre
workers. If the fix turns into a migration, stop and plan the wider change.
For interrupted work, repeat your Start request to resume the checkpoint.
See [Quick prerequisites and history](/workflow-reference#quick-mode).

## track

For a reports page that reuses an existing table, check the acceptance
criteria and the short approach in the spec. Review the plan for both UI
work and tests. This is a simple track.

For the [project ID migration](#migrate-project-ids), review the mapping,
fallback and rollback strategy in `design.md` as well. By default you approve
the spec, required design and plan together. Ask for staged review if you
want to settle the spec first. [See when design is required](/decisions-and-design#when-designmd-is-required).

## implement

Use the ID from the approved plan. If your migration track is called
`project-ids`, run the following command in your agent.

```text
$cadre:implement project-ids
/cadre:implement project-ids
/cadre-implement project-ids
```

Keep the new writer behind its compatibility checks. Independent work can
run in [parallel worktrees](/parallel-execution) when the client supports
workers. For a shared test database, you can request sequential execution.

The default approval mode pauses for track verification, then review.
Check both the old report link and the new one before signing off. You can
[choose other approval points](/parallel-execution#approval-modes) independently
of how tasks are scheduled.

## review

When the track reaches `ready_for_review`, ask for Review with the same ID.
Autonomous mode starts review automatically.

- If an old link opens the wrong project, that's a defect. Check the proposed
  fix and rerun the old-link test after remediation.
- If you now want old links to expire, the goal has changed. Use [Revise](#revise).
- If the checks pass, inspect the evidence against the acceptance criteria.
  Only Review can mark the track complete, with your explicit approval.

See [review requirements and approval rules](/workflow-reference#review)
for the evidence Cadre records.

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

Run Refresh after a change to project rules or when you want to archive
completed work. For example, the migration may have established a rule for
testing old links. Review the proposed guidance, affected active tracks
and archive moves together. If the change taught nothing reusable, you
can still archive it.

Name the completed tracks to include or let Cadre select all eligible ones.
Undecided experiments stay active until their promotion or withdrawal track
finishes. See [selection and recovery rules](/workflow-reference#refresh).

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

After a break, [run Status](/operations#daily-status) in the same repository.
Check the track ID, last checkpoint and next command before resuming.
Status only reads state. If a commit or merge was interrupted, follow the
[recovery steps](/operations#interrupted-workflow) before starting new work.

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

New projects include the design and decision policies introduced in v9.
Older projects can adopt them through an approved [Refresh](#refresh).

For the project ID migration, separate what users need from how you
will prove the change works.

| Document | What to check |
|---|---|
| Spec | Opening an existing report still selects the same project. |
| Design | The mapping survives a partial migration. Retrying keeps the original UUID. |
| Plan | Add compatibility reads, test a retry and then switch new writes to UUIDs. |

If an old link points to a deleted project, should it show an error or
offer a replacement? That's a product decision. Cadre asks before changing
the affected behavior. Independent work can continue.

[Technical Autopilot](/decisions-and-design#selecting-technical-autopilot)
can handle internal choices within the approved design. You still decide
product behavior, changes to public interfaces and final completion.
See [what belongs in each document](/decisions-and-design#acceptance-criteria-and-verification-approach)
and [how decisions are recorded](/configuration-reference#v9-design-and-decisions).

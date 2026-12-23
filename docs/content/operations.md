---
title: "Check status and resume interrupted work"
navTitle: Operations
description: Recover a checkpoint, review a change, refresh project context, archive completed work or revert a recorded Git change.
lastModified: "2026-12-23"
section: Deliver and maintain
order: 110
---

# Check status and resume interrupted work

If your agent session closes during a change, reopen the same repository
and run Status. Match the checkpoint to the work you were doing before
you continue. Leave the files, branches and worktrees in place.

## Daily Status

```text
$cadre:status
/cadre:status
/cadre-status
```

Status reads project state, every active and archived track, managed worktrees,
and current executions. It reports:

- setup and refresh checkpoints;
- pending operation journals;
- track status, dependencies, revisions, and next legal commands;
- ready, running, awaiting-approval, blocked, conflicted, and integrated nodes;
- dirty or orphaned managed worktrees;
- review/archive readiness and validation errors;
- each experiment's derived `decision=…` and the
  `undecided_experiments` count.

Status never repairs or normalizes state.

## Interrupted Workflow

Suppose the agent stopped while implementing the
[project ID migration](/workflows#migrate-project-ids). The last test passed,
but you don't know whether the agent recorded the change.

1. Run [Status](#daily-status) and check the track ID, pending operation
   and next command. If the track is `in_progress` and Status recommends
   Implement, run it again with the same ID.
2. Cadre compares the [execution journal](/configuration-reference#execution-journal)
   with Git. If the commit is already present and matches the checkpoint,
   Cadre can reconcile it and continue from the first unfinished step.
3. If the track is already `ready_for_review`, follow the reported
   [review step](#review-and-remediation). If the journal and Git disagree,
   preserve both and [diagnose the mismatch](/troubleshooting#a-workflow-reports-a-journal-mismatch).

For an interrupted [Quick fix](/quickstart#a-bounded-change-with-quick),
repeat the same Start request. For an interrupted Refresh, rerun Refresh
to resume the original selection. Never reset a branch or delete a journal
to force a restart.

## Project Context Drift

Run `refresh` after material repository changes, new product direction,
workflow changes, stack migrations, styleguide changes, or completed-track
learning that should influence future work.

Refresh records its evidence range and exact approved diffs. It also assesses
active tracks and reaches a safe boundary before changing execution-governing
context.

## Review And Remediation

Governed, Phase and Track modes use `review` after implementation reaches
`ready_for_review`; approved findings return to implementation. Autonomous mode
continues into review and bounded in-scope remediation under its persisted
authority without another command. All modes require explicit approval of the
final clean completion. Autonomous cannot waive findings with accepted risks.

## Archival Within Refresh

Run Refresh with explicit track IDs or `all completed`. An omitted selection includes all
eligible completed tracks in dependency order. Review the complete selection
and consequences in one batch approval before mutation.

Refresh validates the entire selection before promotion. One ineligible track
rejects the batch. Default selection skips undecided
experiments, and selecting one fails with `EXPERIMENT_UNDECIDED`. Promotion uses journaled, resumable writes and moves; an
interruption may leave partial progress, which resumes under the original
approval before the single combined refresh commit and receipt reconciliation.

## Revert Recorded Work

Use `revert` rather than destructive history rewriting. The workflow traces
task, task-to-phase, and phase-to-main commits, detects later overlaps, proposes
safe reverse order, and journals each applied revert commit.

Mixed or missing provenance stops with a manual recovery plan.

## Update The Plugin

```bash
cadre-ai update
cadre-ai list
cadre-ai doctor
```

Update installs the newer npm release and refreshes the clients Cadre already
tracks. It doesn't add new ones. [Reload each client](/getting-started#reload-the-client)
afterward. Versions before 4.5.0 don't include this command, so
[upgrade through npm first](/getting-started#upgrading-from-440).

## Inspect Native Installation

```bash
codex plugin list --json
claude plugin list --json
```

Both clients should show `cadre@cadre` installed and enabled. For Zed Agent and
Antigravity, [check the skills and MCP server](/getting-started#reload-the-client).
There is no current `cadre-ai install --check` option.

## Optional Telemetry

Run `cadre-ai telemetry disable` to save an opt-out across upgrades.
Set `DO_NOT_TRACK=1` to disable collection for a session. See
[telemetry settings and data collection](/configuration#optional-telemetry)
for defaults, precedence and builds without telemetry.

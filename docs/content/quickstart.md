---
title: "Quickstart: verify your first Git change"
navTitle: Quickstart
description: Fix a README link with your coding agent, check the diff and approve one Git commit. Then see how a migration changes the plan.
lastModified: "2026-12-23"
section: Get started
order: 30
---

# Quickstart: verify your first Git change

[Install cadre-ai and reload your client](/getting-started) before you start.
Use a Git repository where you can approve a local commit. Enter the commands
below in your coding agent. Select the tab for your client in each example.
Antigravity uses the same `/cadre-` commands as Zed Agent.

For a small fix, complete step 1 and [try Quick mode](#a-bounded-change-with-quick).
You can stop after that commit. Steps 2–6 show a separate, planned migration.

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

Review the proposed project goals, technology stack, coding rules, workflow and
Git changes. Approving the setup creates and validates `.cadre/` and records the
setup and its receipt in a single commit. If the project already uses Cadre,
check [Status](#3-check-status) for existing work.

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

Suppose `README.md` points to `docs/install.md`, but the guide has moved
to `docs/setup.md`. Adapt the paths to your repository. Commit or set aside
your own edits to `README.md` first. Quick won't include a file that already
had uncommitted changes.

```text
# Codex
$cadre:start Fix the README link to docs/setup.md and verify the target exists.

# Claude Code
/cadre:start Fix the README link to docs/setup.md and verify the target exists.

# Zed Agent
/cadre-start Fix the README link to docs/setup.md and verify the target exists.
```

**Check the proposal.** Start can handle this local edit in Quick mode.
The product diff should contain just the link change.

```diff
-[Install](docs/install.md)
+[Install](docs/setup.md)
```

Look for evidence that the file exists and the relative link resolves from
the README. If the project has a documentation link checker, review its result.
Ask the agent to correct a broken target or unrelated edit before approving.

**Verify the commit.** After your approval the agent makes one local commit
with the README change, a record in `.cadre/quick/` and a receipt in
`.cadre/receipts/`. Inspect the result from the repository root.

```sh
git show --stat HEAD
git show HEAD -- README.md
```

That completes the fix. If the session ends before approval, repeat the Start
request to resume the checkpoint. Later, [Refresh](#6-refresh-and-archive-completed-work)
can consolidate completed Quick changes without a track ID.

## 2. Create A Feature Or Bug Track

```text
# Codex
$cadre:start Add passwordless login and migrate stored sign-in credentials

# Claude Code
/cadre:start Add passwordless login and migrate stored sign-in credentials

# Zed Agent
/cadre-start Add passwordless login and migrate stored sign-in credentials
```

Start chooses Track because this request changes stored credentials. Before you
approve, check three things:

- **Spec:** existing users can still sign in, and each acceptance criterion can be tested.
- **Design:** it explains how credentials move, what happens if the migration
  stops partway and how to roll back.
- **Plan:** compatibility work comes before the switch, and each phase ends with a check.

One approval covers all three and records them in a single commit. To approve
the spec before Cadre writes the plan, ask for a staged review.

A request such as "can we try passwordless login?" may get one
question first: is this an experiment or a decided feature? An experiment is
built and measured, then promoted or withdrawn by a later track.

In new projects, a track includes `design.md` when the change affects architecture,
public interfaces, stored data, or has material reliability or security risks.
Smaller tracks explain the approach in the spec. Projects created with templates
older than v9 [adopt this through Refresh](/decisions-and-design).

Once the plan is approved, validated and committed, look for the track ID
and `planned` status. The examples below use `passwordless-login`. Substitute
the ID Cadre gave you.

## 3. Check Status

```text
$cadre:status
/cadre:status
/cadre-status
```

Status is read-only. Confirm the track is ready and its dependencies are
complete. If you are returning after a break, check the last checkpoint
and [resume the interrupted workflow](/operations#interrupted-workflow).

## 4. Implement The Plan

```text
$cadre:implement passwordless-login
/cadre:implement passwordless-login
/cadre-implement passwordless-login
```

Cadre can schedule independent tasks in [parallel](/parallel-execution).
The default approval mode pauses at track verification. Try signing in as
an existing user and as a new user. Check the migration tests and confirm
that a retry leaves existing accounts usable.

If verification fails, report what happened before continuing. When
implementation finishes, look for `ready_for_review`. For different
approval points or technical delegation, see [execution settings](/configuration#choose-execution-mode)
and [Autopilot](/configuration#choose-decision-policy).

## 5. Review

```text
$cadre:review passwordless-login
/cadre:review passwordless-login
/cadre-review passwordless-login
```

Compare the reviewed changes and test results with the approved sign-in
requirements. If an existing account can no longer sign in, review the
proposed fix. Approving remediation returns the track to implementation.

When the checks pass, inspect the exact Git revision and approve completion.
Only [Review](/workflow-reference#review) can mark the track `completed`.

## 6. Refresh And Archive Completed Work

```text
$cadre:refresh passwordless-login
/cadre:refresh passwordless-login
/cadre-refresh passwordless-login
```

Check the archive destination and any proposed updates to project guidance.
One approval covers the moves, updated context and receipt in a single
commit. For the README fix alone, omit the track ID and check the proposed
selection. Refresh also selects eligible completed tracks by default.
[See what Refresh includes](/workflow-reference#refresh).

## Supporting Commands

- Use `revise` when the approved desired behavior, scope, or plan changes.
- Use `refresh` when project product, workflow, stack, styleguides, or patterns
  drift from repository evidence or user intent.
- Use `revert` to prepare an additive Git-aware reversal.
- Use `wisp` for lightweight exploration that should not mutate Cadre state.

Continue with [How Cadre Works](how-cadre-works.md) or the complete
[Workflow Guide](workflows.md).

## Optional Telemetry

Builds with telemetry enable it by default outside CI. To turn it off, run
`cadre-ai telemetry disable` or set `DO_NOT_TRACK=1`. See
[what it collects and how to configure it](/configuration#optional-telemetry).

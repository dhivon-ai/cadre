---
title: "Troubleshoot installation and workflow errors"
navTitle: Troubleshooting
description: Diagnose a missing cadre-ai command, MCP connection errors, interrupted operations, blocked plans and Git worktree problems.
lastModified: "2026-12-22"
section: Deliver and maintain
order: 130
---

# Troubleshoot installation and workflow errors

If your client cannot find Cadre, check the [CLI](#the-cadre-ai-command-is-missing)
and [client integration](#the-plugin-is-missing-or-stale). If a session ended
during a change, [check the last checkpoint](/operations#interrupted-workflow)
before retrying. Preserve the files, journals, branches and worktrees until
Cadre has reconciled them.

## The `cadre-ai` Command Is Missing

```bash
npm install -g cadre-ai
cadre-ai --version
cadre-ai doctor
```

The executable is `cadre-ai`, not `cadre`. `doctor` verifies the packaged CLI,
MCP runtime, manifests, skills, and templates.

## The Plugin Is Missing Or Stale

```bash
cadre-ai install
codex plugin list --json
claude plugin list --json
```

Then start a new Codex conversation or run `/reload-plugins` in Claude Code.
For Zed, run `workspace: reload` from the command palette, then open a new
Agent thread and inspect AI → Skills and AI → MCP Servers.
Select one client with `--target codex`, `--target claude`, `--target zed` or `--target antigravity`. Use `--target all` only when all four are available.

If another marketplace named `cadre` points elsewhere, review the path and rerun
with `--replace-marketplace` only when replacement is intended.

## Antigravity skills or MCP are missing

[Antigravity](/getting-started#antigravity) requires Cadre 4.5.0 or newer. If the CLI does not recognize the target, [upgrade Cadre](/getting-started#update). Install with `--target antigravity` and open a new session. Check `/skills` for the ten commands and `/mcp` for Cadre. In the CLI, run `agy mcp list`. The installer preserves conflicting skills and disabled or unrelated servers. Inspect the reported path before resolving a conflict.

## An update skipped a client

Run `cadre-ai list` with the same `CADRE_HOME` as the installation. Install an untracked client explicitly. A removed client stays removed until you install it again. Use Start to resume bounded work after upgrading.

- `cadre-ai update --check` is silent when the installed release is equal to or ahead of npm. A failed explicit check reports an error.
- If npm install scripts were disabled or a client was unavailable, restore the client and run `cadre-ai update --local`. Reload the client.
- For a same-version source build, rerun `node harness/dist/cadre-cli.mjs install --target <client>` from the checkout. A version check cannot distinguish two builds with the same release number.

## Claude Still Prompts Or Does Not Start Cadre MCP

Rerun `cadre-ai install --target claude`. The installer should preserve
unrelated JSONC settings while ensuring both:

- `cadre` is present in `enabledMcpjsonServers`;
- `mcp__cadre__*` is present in `permissions.allow`.

If `permissions.deny` blocks Cadre tools, installation stops rather than
overriding the deny rule. Remove or narrow the conflicting rule deliberately.

## Zed Skills Or MCP Are Missing

Rerun `cadre-ai install --target zed`. Cadre refuses to replace any existing
`~/.agents/skills/cadre-*` path that it does not own. Move or rename the
conflicting skill deliberately, then retry. In `~/.config/zed/settings.json`,
confirm `context_servers.cadre` points to the packaged `cadre-mcp.mjs`; the
installer preserves unrelated JSONC settings and refuses to replace a
different server already named `cadre`.

After an update, an already-open Zed workspace can show an empty skill list
while the links on disk are valid. Run `workspace: reload` to refresh discovery,
then confirm the ten `cadre-*` skills and the active server.

## Cadre MCP Is Unavailable

Confirm `cadre-ai doctor`, native plugin listings, and client reload first.
Stateful workflows require the installed MCP runtime and must stop rather than
reconstructing templates or state logic from memory. `wisp` is the only
workflow that can remain a stateless exploration without MCP.

## Zed staging and path aliases

Cadre 4.3.0 includes both fixes. If Start is missing, reinstall the integration and reload the client. In Zed, run `workspace: reload` and open a fresh Agent thread.

If Zed's indexed file tools cannot find an ignored candidate directory, inspect
the exact `stagePath` returned by `candidate_stage_prepare` using the terminal.
The updated Zed skills use safely quoted terminal writes for those expected
candidate files, then validate the proposal before approval. Preserve retained
files and recovery journals; do not change ignore rules or write canonical
artifacts to bypass staging.

An older cache may report `Build cache belongs to another project` when a client
opens a macOS temporary repository through `/private/var` instead of `/var`.
The updated runtime uses canonical identity and recognizes the equivalent
legacy temporary path. For an older arbitrary alias that cannot be inferred,
reopen through its original path once to update the ignored owner marker, then
use either spelling. Do not edit the marker or delete outputs to force adoption;
a genuinely different project's cache must remain rejected.

## Cadre Finds The Wrong Project

Run Git root discovery from the intended directory:

```bash
git rev-parse --show-toplevel
```

Cadre rejects filesystem roots and home directories. `create` never initializes
a nested repository when an enclosing worktree exists. If the repository
boundary is materially ambiguous, choose it explicitly before approval.

## Create Finds Existing State

If `.cadre/project.json` exists, `create` resumes its setup checkpoint. It does
not overwrite or reinitialize the project. Use `status` to inspect the current
operation, then continue `create` or use `refresh` after setup is complete.

## A Workflow Reports A Journal Mismatch

Inspect the reported files, Git status, HEAD, branches, commits, and worktrees.
Do not delete the journal or reset the repository.

Common legitimate recovery cases are:

- approved files are dirty and ready for their expected commit;
- the expected receipt commit exists and needs reconciliation;
- promoted artifacts and their receipt await the original operation's one commit;
- a worker commit or merge exists but its node transition is not recorded.

Anything else requires a deliberate reconciliation decision.

Cadre 4.1 preserves the reviewed product HEAD across bookkeeping commits and
recognizes already committed receipts. Upgrade the installed integration if
implementation/review keeps requesting another bookkeeping commit. Resume the
existing track and reconcile its original operation receipt; keep the verified
product HEAD and approval evidence. Replaying a committed operation should
return the original receipt with zero changes. Do not reset the repository or
create a new receipt merely to record the previous commit's SHA.

## Autonomous Stops After A Revision

A committed revision record and a reconciled receipt do not prove that the
approved manifest included the matching state and execution transition.
Compare the record's revision numbers, canonical state, spec/plan references,
Autonomous scope reference, and the original receipt manifest. Reconcile that
receipt once; repeated reconciliation cannot supply missing approved fields.
Preserve the journals and Git evidence and prepare an explicitly approved
revise/refresh repair. Do not clear the operation, rewrite the journal graph,
or change Autonomous authority by hand. Keep the old revision record immutable
and use a fresh repair artifact. If the active journal and canonical graph
differ, the repair must name the journal's original graph digest and reachable
plan commit under `Recovery evidence`; the runtime verifies that committed
baseline before proposing supersession.

Cadre requires the complete revision state and record before approval. At a safe
boundary it includes the old execution as superseded history and starts a new
execution for the revised graph, retaining modes and completed work. This
behavior fixes the active-revision gap in 3.9.1. Update both the global CLI and
installed integrations, then start a fresh client session. An already broken
track still requires the explicitly approved repair described above.

## Revise Or Refresh Stops After Worker Cleanup

Completed journals retain worker branch names and paths, including provenance
carried into later executions. Cadre checks registered worktrees, remaining
directories, and actual Git branches instead of treating those historical strings
as active workers. Finish supported cleanup of integrated workers before preparing
a revision or refresh; preserve the journal evidence. A remaining worker branch,
orphaned directory, or unsafe symlink still blocks promotion.

A receipt-based refresh that changes active scope must include one fresh revision record per
affected track, proposed state with the next track revision, a reassessed plan,
and synchronized learning/dependency context. Keep authored execution and
Autonomous authority fields unchanged; the runtime previews their resulting
transition within the same approval. Context-only refresh retains counters and
current scope authority. Complete legacy contract/policy migration first, then
prepare a separate scope proposal if needed. Unsupported formats use the 3.9.0
bridge first; compatible 3.9.x/v5 projects need no version-only refresh.

## Resume Reports OPERATION_INPUT_DRIFT

The pending operation's unchanged pattern, dependency or context inputs differ
from the exact approved fingerprints. Resume stops before further promotion and
keeps its original journal and approval. Preserve the changed files and inspect
the reported paths. Deliberately restore the approved inputs, or obtain an exact
repair approval; do not replace the journal, change its hashes, or repeat product
work. A committed operation still replays without changes after later guidance
updates. Recovery fingerprints live in temporary state; published receipts remain
unchanged. Older pending receipts check fingerprints retained in proposed artifacts.

## Refresh Rejects Authored Autonomous Authority

Context refresh retains the entire original loop: authorization, cumulative
review baseline, findings, recorded attempts and blockers. Keep these fields
unchanged in staged state. Use the review/revision procedures for their permitted
lifecycle changes, and the explicit legacy policy migration for an old execution's
first Autonomous authority. Changing context is not permission to shorten the
review range or remove a finding attempt.

## Revising An Imported Draft Specification

An imported track at `drafting-plan` can revise its already approved specification
without approving the unfinished plan. Include next track/spec/draft-plan counters,
a fresh revision record, and reassessed plan/learning/dependency context. Preserve
authored commit references and keep status `drafting-plan`; the runtime records the
old specification approval and leaves `commits.plan` null. The approved baseline
comes from the reachable specification commit, even when requested edits are
already present on disk. An initial draft that
has no plan uses previous plan revision 0. Resume track planning and obtain plan
approval before implementation. Draft-plan-only edits remain in the track flow.

## Plan Graph Validation Fails

Check that:

- every regular phase explicitly declares its phase dependencies;
- every regular task explicitly declares same-phase task dependencies;
- references exist and the graph is acyclic;
- each phase ends with exactly one derived `User Manual Verification` barrier;
- the final track-level verification phase contains only its manual task and
  depends on every delivery phase;
- completed tasks contain reachable commit provenance appropriate to state.

Update the proposal and rerun graph validation before seeking approval.

## Implementation Is Not Spawning Workers

Parallel mode creates workers only when at least two safe nodes are ready. One
ready node executes in main. Also inspect:

- incomplete declared track dependencies;
- phase/task dependencies;
- active or conflicted nodes;
- the workflow worker bound and host capacity;
- whether a phase has an active phase-worker lease that must reach a clean
  handoff before task-worker fan-out.

The generated workflow defaults to three delegated workers, while the runtime
accepts `maxWorkers` values from `1` through `32`. A higher value does not create
workers when the host exposes fewer child slots or the DAG has fewer safe ready
nodes. A retained worktree is not necessarily an active worker slot.

This is expected scheduling behavior, not necessarily a failure.

## Integration Or Cleanup Is Refused

Integration requires clean source and target worktrees and unchanged branch
evidence. Cleanup additionally requires that ancestry prove the branch is fully
integrated.

Resolve task conflicts in the phase worktree and phase conflicts in the
canonical worktree. Rerun combined verification and obtain approval before
recording the merge. Never force cleanup or branch deletion.

## Review Cannot Complete A Track

Review requires `ready_for_review`, a current completed execution, a matching
plan revision and graph digest, a reviewed HEAD, and clean centralized
validation. Approved actionable findings return the track to implementation.
Only explicit clean-completion approval can mark it completed. Non-Autonomous
modes can record explicitly accepted risks; Autonomous cannot waive findings.

## Archive Rejects A Batch

Every selected track must already be completed with a clean review bound to its
current execution and plan. One ineligible track rejects the whole batch. Fix
or remove that selection and prepare the complete batch again.

## Refresh Skips Or Rejects An Experiment

`EXPERIMENT_UNDECIDED` means the selected experiment has no
completed promotion or withdrawal. Refresh's default selection skips it silently;
explicit selection rejects the batch. Decide it first: Revise proposes a
`feature` that promotes it, Revert proposes a `bug` that withdraws it. Complete
that track, then run Refresh again. Status shows the current `decision=…`.

## A Track Cannot Depend On An Experiment

Validation reports `cannot depend on experiment <id>;
promote it and depend on the promotion track`. Remove the experiment from
`dependencies` and depend on its promotion track instead; a drafting or planned
track may name an unfinished promotion track. Related errors:

| Message | Fix |
|---|---|
| `experiment tracks require the v11 experiments workflow contract` | Adopt the experiments section of `workflow.md` through an approved Refresh. |
| `only a feature track can promote an experiment` / `only a bug track can withdraw an experiment` | Use the correct successor type. |
| `... before the experiment is completed` | Finish the experiment's review first. |
| `already has a decision in <track>` | An experiment has at most one promotion or withdrawal. |
| `Revision must preserve track type` (or `promotes`/`withdraws`) | Type and experiment links are fixed; propose a new track. |

## Runtime Upgrade Required

`RUNTIME_UPGRADE_REQUIRED` means a newer Cadre last
approved this project (a newer template set or runtime label). Project files are
unchanged. Follow the [upgrade steps](/getting-started#update), verify the
client with `cadre-ai list` and reload it. Do not
downgrade the project or edit version labels. Cadre 4.3.1 does not have this
check: on a v11 project it reports `PROJECT_UPGRADE_REQUIRED` with
`cadre-ai@3.9.0` bridge advice. Ignore that advice and update Cadre instead.

## Source Checkout Validation Fails

From the repository root:

```bash
pnpm install --frozen-lockfile
pnpm --filter cadre-ai check
pnpm --filter cadre-ai test
pnpm --filter cadre-ai validate
```

Edit TypeScript sources, workflow skill files, agents, templates, manifests,
and marketplace catalogs. Do not edit ignored `harness/dist/` bundles as source.

## Older Project Format Warning

`PROJECT_UPGRADE_REQUIRED` leaves project files unchanged. Use `npm install -g cadre-ai@3.9.0`, then `cadre-ai install --target all --scope user` and reload the client. Reconcile interrupted operations and perform the explicitly approved refresh to schema-2/v5 in 3.9.0. After that succeeds, install 4.6.0 once published, reinstall the client integration and reload again. Compatible 3.9.0/3.9.1/3.9.2 schema-2/v5 projects do not need this bridge or a version-only refresh. Never fix the warning by changing version labels or deleting pending approval evidence.

## Telemetry Configuration And Missing Events

**Since 4.2.0.** Run `cadre-ai telemetry status` or `cadre-ai doctor` to see
the effective destination and disable reason; neither sends a test event.
`DO_NOT_TRACK=1` wins over every enabled setting. An inherited
`CADRE_TELEMETRY=1` overrides a saved opt-out, so remove that environment setting
or use `DO_NOT_TRACK=1` to stop collection. Running MCP processes recheck saved
preferences before subsequent operations and sends.

Malformed preference JSON and empty/invalid DSNs disable delivery rather than
falling back to Dhivon. Correct the file reported by `telemetry status` if it is
malformed. Reinstalls do not erase preferences. Use the same `CADRE_HOME` as the
installed client. A Sentry-free build cannot be enabled with an environment
variable. Missing events can also reflect offline endpoints, bounded queues,
rate limits, abrupt exits, or Sentry quotas. Inventory can be missing or incomplete
until an existing state inspection observes it; a missing field is not zero.
See [optional telemetry](/configuration/#optional-telemetry).

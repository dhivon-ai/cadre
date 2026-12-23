# Dhivon Cadre (`cadre-ai`)

Dhivon Cadre (`cadre-ai`) is an open-source framework for spec-driven development
with OpenAI Codex, Claude Code, Zed Agent and Antigravity.
[Dhivon AI](https://dhivon.ai) publishes the CLI on npm.

```sh
npm install -g cadre-ai
cadre-ai install
```

Open the target repository in a fresh client session. Run **Create** to approve
the project context, then ask **Start** to fix a broken link. Review the verified
Git diff before approving the commit. For a migration, Cadre keeps the approved
plan and checkpoints in `.cadre/` so you can resume in a later session.

[Try a verified fix](https://cadre.dhivon.ai/quickstart/) · [Choose a workflow](https://cadre.dhivon.ai/workflows/) · [Compare client integrations](https://cadre.dhivon.ai/capabilities/)

[Install](#install) · [Quick start](#quick-start) · [Commands](#command-reference) · [Changelog](CHANGELOG.md) · [Documentation](https://cadre.dhivon.ai/)

> **[Cadre 4.6.0](CHANGELOG.md)** batches Git checks for long Quick histories
> and keeps other MCP requests moving during status checks. On large tracks,
> checkpoints process pending decisions faster. Upgrade directly from 4.5.0
> without migrating your project.

## How Start evaluates work

Start resumes matching checkpoints before creating new work. A request that
changes an approved track goes to Revise. For new work, describe the outcome
and how to verify it. Start considers scope, risk and coordination needs.

| Mode | Example | Artifacts and approval |
|---|---|---|
| Quick | Fix a README link and check it | No track or design. Review the verified diff, record and receipt in one final approval. |
| Simple Track | Plan a track to reuse the settings form on another page | A spec, short approach and phased plan. Record why a separate design is unnecessary. |
| Complex Track | Change a public API and migrate stored data | Include `design.md` with architecture, data flow, failure handling and verification in the same spec and plan approval. |

Request Track explicitly for a plan at any size. Changes involving public
contracts, cross-component architecture, persisted data, or material security
or reliability decisions require design under the conditional design contract.
Wisp covers disposable investigation. Use an experiment track for work that
will be built and measured before deciding whether to keep it.

## Quick changes

Run Start for bounded work, including interrupted changes begun in a previous
release. Start loads its own bounded-work procedure and preserves the original
checkpoint, intent, approval and Git baseline. A clear request permits reversible
edits. Cadre asks for completion approval after checking and reviewing the diff.
One commit contains the change, the record in `.cadre/quick/` and the receipt.

## Unified Refresh

Refresh updates project guidance and patterns, reassesses active tracks and
archives eligible completed tracks. It can consolidate up to 20 Quick outcomes
at a time, preserving each original record under `.cadre/archive/.quick/`.
Omit track IDs for all eligible completed tracks or name a subset.
One approval covers the complete proposed batch.

## Upcoming roadmap

Three optional capabilities are planned for future releases.

1. **Deeper GitHub / GitLab integration** for coordinating work across multiple
   people, including shared work status, ownership and review handoffs.
2. **A knowledge base built as work happens**, capturing decisions and learning
   during delivery and using relevant knowledge as context for subsequent work.
3. **Polyrepo support** for coordinating dependencies and delivery across
   multiple repositories while retaining per-repository history and approvals.

Each capability will be independently **opt-in and disabled by default**. The
core single-repository workflow will remain usable without enabling any of them.
These are roadmap items without committed delivery dates. See the [roadmap](https://cadre.dhivon.ai/team-and-polyrepo/).

## Capabilities

- Greenfield and brownfield project onboarding, with an explicit classification gate when the repository is ambiguous.
- Human approval of scope and approval policy, with explicit author approval for clean track completion.
- Resumable create, specification, planning, implementation, review, revision, refresh with archival, and revert flows.
- Parallel-by-default implementation of dependency DAGs, with an explicit sequential mode.
- Isolated phase and task workers in Cadre-managed Git worktrees, coordinated and integrated only by the main agent.
- Feature and bug tracks with functional requirements, non-functional requirements, acceptance criteria, dependencies, phased tasks, and manual-verification gates.
- Experiment tracks for undecided ideas, with a hypothesis, decision criteria, and withdrawal plan. Nothing may depend on an experiment; a successor feature promotes it (Revise) or a successor bug withdraws it (Revert). Requires template set v11 adopted through an approved Refresh.
- Dependency enforcement before implementation and cascading-impact analysis after specification, workflow, stack, styleguide, or pattern changes.
- Incremental learning in each track's `learning.md`; each phase reads its declared dependency learning and applicable constraints before work starts.
- Review → remediation → implementation cycles until the human accepts a clean review.
- Unified Refresh with context updates, track and quick learning consolidation, active-track reseeding, and completed-track archival.
- Git-aware task, phase, setup, review, revision, refresh, revert, and archive provenance using Conventional Commits.
- Read-before-edit enforcement: existing files and directly relevant context must be inspected before modification.
- Stateless exploration through `wisp`, without mutating Cadre lifecycle state.

Default idiomatic styleguides are included for Go, Java, Kotlin, Maven, Gradle, HTML/CSS, JavaScript, TypeScript, React, Dart, Flutter, Swift, SwiftUI, Python and Rust. During project creation, each applicable guide can be accepted, amended, or replaced.

## Approval modes and continuous Autonomous delivery

| Approval mode | Human decisions |
|---|---|
| Governed | Task, integration, phase/track verification, and review gates |
| Phase | Phase verification, track verification, and review |
| **Track — default** | Track verification and review |
| Autonomous | One final completion decision after implementation, verification, review, and remediation are clean |

Scheduling is separate: Parallel is the default; request Sequential with any
approval mode. To use the continuous loop, ask your client’s `implement` skill
to implement the track with Autonomous approval mode. Cadre invokes the review
skill through MCP next steps and repeats fixes, verification, and cumulative
review without another command.

`ready_for_review` is an internal handoff during that loop, not an approval
pause. Once clean, Cadre returns verification results, remediation history, and
the exact completion proposal. Approve it to mark the track completed without
running review again, or report additional bugs to continue remediation. Changed
implementation or verification inputs require renewed verification/review.
Autonomous pauses for scope decisions, unavailable checks, external blockers,
or the same unresolved finding after two remediation attempts.

## Requirements

- Node.js 18 or newer
- Git
- The CLI for each selected client. Cadre also detects the Antigravity App through existing user directories.

## Install

Install the CLI from npm. For a local build, see [source instructions](#antigravity-and-client-updates).

```sh
npm install -g cadre-ai
cadre-ai doctor
```

Install for every detected client:

```sh
cadre-ai install
```

Install for only one agent:

```sh
# Codex only
cadre-ai install --target codex

# Claude Code only
cadre-ai install --target claude

# Zed Agent only
cadre-ai install --target zed

# Antigravity only
cadre-ai install --target antigravity
```

The installer:

1. Packages the skills, MCP configuration, self-contained runtime, generated
   Zed and Antigravity adapters, and templates into a shared local payload.
2. Registers and installs `cadre@cadre` for Codex/Claude, or links global
   `cadre-*` skills and configures the stdio MCP server for Zed or Antigravity.
3. Verifies each selected client through its available native state.
4. Pre-approves only Cadre MCP tools so normal Cadre commands do not produce an
   extra permission prompt.

The marketplace is stored at `~/.cadre/marketplaces/cadre`. When it is updated, the prior generated payload is retained as a timestamped backup.

### Antigravity and client updates

For a checkout, run `pnpm install` and `pnpm --filter cadre-ai build` at the repository root.
Use `node harness/dist/cadre-cli.mjs` in place of `cadre-ai` for these commands.
Using `--target all` requires all four clients. Auto-detection selects only available clients.

```sh
cadre-ai install --target antigravity
cadre-ai list
cadre-ai list --json
cadre-ai update --check
```

Open a new Antigravity conversation, check `/skills` and `/mcp`, then use
`/cadre-start`. The installer links skills under `~/.gemini/config/skills/`
and registers the bundled server in `~/.gemini/config/mcp_config.json`.
Use `cadre-ai uninstall --target antigravity` to remove this integration.

The installer recognizes verified older integrations in the default marketplace.
Run `cadre-ai install --target <client>` for any installation still shown as
untracked. `cadre-ai list --json` reads the per-user index at
`${CADRE_HOME:-~/.cadre}/installs.json`. Use Cadre's uninstall command to
remove a client from future updates.

Installation, doctor, human-readable list and MCP startup check
npm for a stable release. The CLI and MCP share a 24-hour cache. Long-running
servers check daily. Automatic failures are silent for four hours. Equal or
higher installed versions produce no notice. A check never installs code.
Set `CADRE_UPDATE_CHECK=0` to disable automatic checks. `cadre-ai update`
installs the exact release globally through npm and refreshes older, active
integrations using their recorded marketplace paths and MCP prompt choices.
Direct global npm upgrades also refresh them when install scripts run.
Use `cadre-ai update --local` to retry with the installed package, including
when npm scripts were disabled. Run `cadre-ai install --target <client>` to
replace a same-version local build. Use the original `CADRE_HOME` when updating.
Reinstallation removes obsolete Cadre-owned adapter links and keeps custom skills.

### MCP permission behavior

By default, installation applies these narrowly scoped rules:

- Codex: `default_tools_approval_mode = "approve"` under `plugins."cadre@cadre".mcp_servers.cadre` in the user Codex configuration.
- Claude Code: `cadre` in `enabledMcpjsonServers` and `mcp__cadre__*` in the
  user permission allowlist.
- Zed Agent: one exact `mcp:cadre:<tool>` allow entry for each Cadre MCP tool
  under `agent.tool_permissions.tools`.
- Antigravity CLI uses exact `mcp(cadre/<tool>)` rules under `~/.gemini/antigravity-cli/settings.json`. The App may request approval separately.

Existing configuration, comments, and unrelated permission rules are preserved. A Claude deny rule is never removed or overridden. These rules suppress the host application's per-tool prompt; they do not bypass Cadre's requirement to present artifacts and lifecycle mutations to the human for approval.

Implementation may still need host permission for network access, dependency installation, container images, local listeners, or filesystem writes outside the workspace. Cadre preflights those operations before workers start, centralizes shared downloads, reuses existing narrow approvals, and asks only for an exact necessary command when no suitable permission exists. These host prompts are operational security gates, not lifecycle approvals.

To retain per-call MCP permission prompts:

```sh
cadre-ai install --target codex --prompt-mcp-tools
```

### Other installer options

| Option | Effect |
| --- | --- |
| `--target auto\|all\|codex\|claude\|zed\|antigravity` | Select the target client. The default is `auto`. |
| `--scope user` | Explicitly select the only supported installation scope. |
| `--replace-marketplace` | Replace another configured marketplace named `cadre` after the installer detects the path mismatch. |
| `--prompt-mcp-tools` | Do not add the Cadre MCP pre-approval rule. |
| `--prepare-only` | Build the marketplace without registering, installing, or changing permission configuration. |
| `--marketplace-root PATH` | Override the generated marketplace location; the path must end in `cadre`. |
| `--cachebuster TOKEN` | Supply an explicit package cachebuster instead of the generated timestamp. |
| `--dry-run` | Report the intended marketplace and client operations without applying them. |

Package-only example:

```sh
cadre-ai install \
  --target all \
  --prepare-only \
  --marketplace-root /tmp/cadre
```

### Update an existing installation

From 4.5.0, run `cadre-ai update`, check `cadre-ai list`, then reload your clients.

To upgrade from 4.4.0 or earlier, use the commands below.
The older CLI does not include `cadre-ai update`.

```sh
npm install -g cadre-ai@4.6.0
cadre-ai list
cadre-ai doctor
```

Check the list for untracked clients and install those you want to keep.
For subsequent releases use `cadre-ai update`. See [client updates](#antigravity-and-client-updates)
for opt-out and recovery instructions.

`--replace-marketplace` is needed only when a client already has a marketplace
named `cadre` pointing somewhere else.

After installation or update:

- Start a new Codex conversation so the new skills and MCP tools are loaded.
- In Claude Code, run `/reload-plugins` or start a new session.
- In Zed, run `workspace: reload` from the command palette, then open a new
  Agent thread. Confirm the ten commands under AI → Skills and the active Cadre
  server under AI → MCP Servers. Replacing the installed payload can leave
  an already-open workspace with stale skill discovery until it reloads.
- In Antigravity, start a new session and check `/skills` and `/mcp`. Use `agy mcp list` in the CLI.

Check native plugins with these commands.

```sh
codex plugin list --json
claude plugin list --json
```

## Quick start

Cadre commands are agent skills, not shell commands. Invoke them in a Codex,
Claude Code, Zed Agent or Antigravity conversation. Antigravity uses the same command spelling as Zed throughout these examples.

### 1. Initialize a project

From the project repository, invoke:

```text
Codex:      $cadre:create
Claude Code: /cadre:create
Zed Agent:   /cadre-create
```

Cadre will:

1. Inspect the repository and Git state.
2. Classify it as greenfield or brownfield, asking when the evidence is unclear.
3. Propose product, engineering, tech-stack, workflow, and applicable styleguide artifacts.
4. Present the default or amended workflow, styleguides, and exact `.cadre`
   file set in one final initialization approval envelope.
5. Apply only that digest-bound proposal.
6. Initialize Git when the approved project root is not already in a worktree.
7. Validate and commit the approved setup with resumable checkpoints.

For a small change, try `/cadre-start Fix the README link and check it` in
Zed or Antigravity. Start can complete the task in Quick mode without
creating a track. Use the remaining steps when Start selects Track mode.

### 2. Create a feature or bug track

```text
Codex:      $cadre:start Add passwordless login as a feature
Claude Code: /cadre:start Fix duplicate invoice creation as a bug
Zed Agent:   /cadre-start Add passwordless login as a feature
```

Review the following artifacts together before approving the plan.

- `spec.md`, containing functional requirements, non-functional requirements, acceptance criteria, dependencies, additional information, and dependent-track impact;
- `design.md` for complex tracks only, including the chosen approach and design-specific checks.
- `plan.md`, defining an acyclic phase/task dependency graph with derived manual-verification barriers;
- `learning.md`, whose marked Pattern Seed contains only patterns relevant to the approved track.

Every delivery phase ends with `User Manual Verification`. The final phase is always `Track-level User Manual Verification`.

### 3. Implement the approved plan

```text
Codex:      $cadre:implement passwordless-login
Claude Code: /cadre:implement passwordless-login
Zed Agent:   /cadre-implement passwordless-login
```

Parallel mode is the default. Request sequential execution explicitly when needed:

```text
Codex:      $cadre:implement passwordless-login sequentially
Claude Code: /cadre:implement passwordless-login sequentially
Zed Agent:   /cadre-implement passwordless-login sequentially
```

Implementation starts only after declared track dependencies are completed. Phase and task dependencies form a hierarchical DAG: phase dependencies activate phases, task dependencies expose phase-local work, and main allocates one global worker bound across every ready task. The generated workflow defaults to three delegated workers, the execution runtime accepts `maxWorkers` from 1 through 32, and effective concurrency is clamped by safe ready nodes and available host worker slots. Different phases can use direct execution, a sequential phase worker, or task-worker fan-out concurrently. Within one phase, execution can switch between sequential and fan-out modes only at a clean, journaled checkpoint. The main agent remains the only scheduler, operational owner of phase integration worktrees, state owner, merger, conflict resolver, worktree cleaner, and recorder of human approval.

Every delivery phase ends with a derived verification barrier over its tasks. The final track-level verification depends on every delivery phase and always runs in the main agent against the canonical worktree. Governed and Phase modes require human phase approval; Governed, Phase and Track require human track verification. Autonomous verifies under persisted authority and requires explicit final clean-completion approval. Cadre resumes from its execution journal, reads dependency-phase learning, verifies changes under the selected mode, records task and phase provenance, and advances the track to `ready_for_review` only after all barriers pass.

### 4. Review and complete the track

```text
Codex:      $cadre:review passwordless-login
Claude Code: /cadre:review passwordless-login
Zed Agent:   /cadre-review passwordless-login
```

Findings are presented before they become Cadre state. Approved bugs create a timestamped bug artifact and add remediation phases to the plan. A human-approved clean review marks the track `completed`.

### 5. Refresh and archive completed work

```text
Codex:      $cadre:refresh passwordless-login account-lockout
Claude Code: /cadre:refresh all completed
Zed Agent:   /cadre-refresh all completed
```

Refresh accepts one or more completed tracks in one resumable batch. It distills their durable learning into the project pattern catalog, updates relevant seeds for active tracks, preserves the full track history, and moves each selected track to its derived archive location.

## Command reference

| Command | Purpose |
| --- | --- |
| `create` | Initialize or resume Cadre, classify project context, initialize Git when needed, and establish approved project artifacts. |
| `start` | Resume work or select Quick mode for a bounded change and Track mode for planned delivery. |
| `track` | Plan a feature, bug or experiment with a specification, conditional design, phased plan and learning seed. |
| `implement` | Execute or resume the approved phase/task DAG in parallel by default or explicitly sequentially, with worktrees, tests, learning, approvals, and commit provenance. |
| `review` | Review a ready track, record approved findings, add remediation phases, or complete an approved clean cycle. |
| `revise` | Route a requested change by lifecycle state, revise an approved active baseline, or propose a successor for completed history. |
| `refresh` | Update context, consolidate track/quick learning, reseed active work, and archive completed tracks in one approval and commit. |
| `revert` | Prepare and execute a human-approved additive Git revert for a task, phase, or track. |
| `status` | Validate and summarize project, operation, track, dependency, review, and archive state without mutation. |
| `wisp` | Explore or investigate without creating or changing Cadre lifecycle state. |

## Lifecycle

```text
drafting-spec → drafting-plan → planned → in_progress → ready_for_review
                     │           │               ├─ revise → in_progress/planned
                     └─ revise ──┴───────────────┼─ approved bugs → in_progress
                                                 └─ approved clean review → completed ─ refresh → archived

completed/archived ── changed intent → successor track
```

Only `review` can mark a track completed. Only `refresh` can mark it archived. The `revise` command is callable in every state, but its behavior preserves approved history:

- `drafting-spec` changes continue the track draft without creating a revision.
- In `drafting-plan`, an approved-spec change is a revision while an unapproved-plan change remains drafting.
- `planned`, `in_progress`, and `ready_for_review` tracks can revise their approved baseline. Active work is reconciled first, completed commits are preserved, and changed scope at review time returns the track to implementation and manual verification.
- A revision that adds an incomplete dependency returns the track to `planned` so implementation remains blocked.
- `completed` and `archived` tracks remain immutable; Cadre proposes a successor feature or bug track referencing the original.
- A completed experiment stays undecided until a successor feature `promotes` it or a successor bug `withdraws` it. Refresh archives it only after that successor completes. Type and experiment links cannot change through revision.

Defects found against the already approved specification belong to `review`. Use `revise` when the desired behavior, scope, requirement, or acceptance criterion itself changes.

## Project state

An initialized project has this shape:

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
├── receipts/                    # tracked immutable operation evidence
├── operations/                  # retained historical journals, when present
├── quick/                       # immutable small-change outcome records
├── refreshes/
├── tracks/
│   └── <track-id>/
│       ├── state.json
│       ├── spec.md
│       ├── design.md             # only if required by the track
│       ├── plan.md
│       ├── learning.md
│       ├── executions/
│       ├── bugs/
│       └── revisions/
├── archive/
│   ├── <track-id>/
│   └── .quick/             # consolidated immutable quick records
├── stage/                       # ignored candidates and approved recovery journals
├── .worktrees/                  # ignored, temporary execution worktrees
└── wisps/                       # ignored, disposable exploration output
```

Important sources of truth:

- `spec.md` defines track scope and acceptance.
- `design.md` explains the approach, risks and verification for complex changes.
- `plan.md` defines the phase/task dependency DAG, task state, manual barriers, and commit provenance.
- `executions/execution-<id>.json` is the resumable runtime journal. Ready and active nodes are derived from it; track state does not duplicate an active phase or task.
- Track-local `state.json` defines identity, type, lifecycle status, track dependencies, revision, checkpoints, operation history, and the last completed execution reference.
- `project.json` contains project setup and refresh history; it does not duplicate track records.
- `.cadre/receipts/<operation-id>.json` preserves immutable operation evidence. Commit it with the promoted artifacts once; reconciliation verifies that commit without writing a follow-up SHA commit.
- `.cadre/stage/operations/<operation-id>.json` retains ignored approved recovery state until reconciliation. Preserve it across interruptions. Historical `.cadre/operations/` records remain supported evidence.
- `tracks.md` is generated from track-local state and is never hand-edited.
- Track directory paths are derived from status and ID. A path is never persisted in track state.

## MCP capabilities

The `cadre` stdio server exposes active immutable resources at `cadre://templates/v11/...` and 21 tools:

| Tool | Mutation | Purpose |
| --- | --- | --- |
| `workflow_elicit` | No | Return required workflow questions through native elicitation or a structured fallback. |
| `template_get_many` | No | Read an ordered template bundle in one call; immutable catalog contents are cached for the server lifetime. |
| `styleguide_resolve` | No | Resolve default styleguide descriptors and hashes for an approved technology list. |
| `context_read` | No | Read required track/node context with source hashes, freshness findings, and complete continuation pages. |
| `diagnostic_read` | No | Page through a full process-local diagnostic after a bounded error response. |
| `project_status` | No | Return complete validation plus scoped canonical, staged, shadowed, or implementation status. |
| `state_validate` | No | Validate project, track, plan, learning, dependency, review, and archive invariants. |
| `candidate_stage_prepare` | Atomic | Create/resume a stage and optionally prune files outside its exact `expectedFiles` set. |
| `candidate_inspect` | No | Return one exact manifest and validate every staged root or nested plan against its declared target status. |
| `candidate_apply` | Approval-aware | Prepare/apply approved candidates and resume/reconcile immutable operation receipts. |
| `execution_graph_validate` | No | Parse and validate phase/task dependencies, cycles, and derived manual-verification barriers. |
| `review_complete` | Adaptive | Derive the review range from the execution base or original Autonomous baseline, then prepare/apply clean completion. |
| `execution_start` | Atomic | Create the authorized execution journal and enter `in_progress` in one call. |
| `execution_checkpoint` | Atomic | Apply one strict `scope` + event-specific `action` with required evidence. |
| `execution_status` | No | Return a compact ready/active/blocked scheduler view, with optional focused node detail. |
| `execution_finish` | Atomic | Promote completed execution, plan markers, `ready_for_review` state, index and receipt with resumable per-file writes. |
| `worktree_create` | Atomic | Create/reconcile a worktree and record node start. |
| `integration` | Adaptive | Merge and record integration; require a second call only in governed mode. |
| `worktree_cleanup` | Atomic | Remove a verified integrated worktree and record completion. |
| `project_init_candidate` | Adaptive | Generate defaults around staged authored context and apply after approval. |
| `tracks_render` | Atomic | Validate and write deterministic `tracks.md` from current track state. |

Adaptive prepare/apply tools use a strict `request` union: prepare accepts only
its declared fields, while apply accepts only an unchanged `proposalToken`.
`candidate_apply` also supports explicit resume and reconcile requests. The MCP
selects one result representation: structured JSON and output schemas for recognized structured clients, compact text for other clients. Server-side output validation remains strict in both cases. Template bodies appear once. Cadre 4.6.0 allows 160 KiB for the 21 tool descriptions and their input and output schemas. The MCP
server cannot approve its own proposals or run arbitrary shell commands. Its
Git surface is limited to derived Cadre worktree creation, non-squash
integration, status, and verified cleanup. It never force-deletes a branch,
resolves a conflict, edits product files, or commits on behalf of a worker.
Multi-file state operations use atomic individual writes and converge from
matching partial state; mismatched bytes, hashes, journals, or Git HEAD remain
hard failures.

Review and refresh minimize approval fragmentation without weakening governance. A finding disposition and its exact remediation artifacts may share one approval. Outside Autonomous, explicit reject-and-complete records accepted risks; Autonomous completion requires no unresolved findings or accepted risks. Omitting refresh track IDs selects all eligible completed tracks in dependency order. Refresh prepare computes the post-move `tracks.md` before approval, including archived rows. Any changed content, selection, digest, or consequence requires a corrected proposal and renewed approval.

### Worktree layout and worker model

Phase and task worktrees are siblings because Git worktrees cannot be physically nested safely:

```text
.cadre/.worktrees/<track-id>/<execution-id>/
├── phases/P1
└── tasks/P1--t1-1
```

Task branches in one dependency wave start from the same clean phase HEAD and merge into the registered phase integration branch one at a time. The next wave starts from the updated phase HEAD. Direct canonical integration is reserved for an explicitly main-coordinated single-task phase; multi-task and phase-verified delivery uses a phase integration branch. Phase branches merge into the canonical branch. Cleanup prunes the worktree and branch only after ancestry proves the integration is present in the derived parent.

Codex uses implementation subagents when parallel nodes are available. Claude Code uses the packaged `cadre-phase-worker` and `cadre-task-worker` definitions. Both follow the same contract: workers stay in their assigned worktree, read before editing, modify product files only, run focused verification, never spawn nested workers, and stop uncommitted until the main agent reviews their work and provides the human approval or persisted-mode authorization required by the execution policy. A phase worker holds only a temporary execution lease: it checkpoints one regular task at a time, creates a distinct approved commit for each task, and must report a clean committed HEAD and remain inactive before task-worker fan-out. The journal retains worker history across later reassignment. Manual-verification evidence does not require an empty commit. Claude agent teams are intentionally not required.

## Resumability and safety

Multi-step state changes—including revisions, refreshes with archival, reverts, historical archive batches, and implementation executions—write an operation or execution journal before artifact or Git mutation. On the next invocation, Cadre reconciles that journal with files, worker identities, registered worktrees, branches, dirty state, commits, and merges:

- matching dirty work resumes at the first incomplete checkpoint;
- a clean tree with the expected commit records the commit instead of repeating work;
- completed artifact work with pending bookkeeping finishes only the state-record commit;
- refresh and revert resumes reuse the approved artifact set and never repeat a recorded Git commit;
- committed or integrated DAG nodes are not repeated, and newly ready nodes are scheduled immediately after durable transitions;
- any mismatch stops and is presented to the human rather than guessed, discarded, reset, or restarted.

Task conflicts are resolved and reverified in the owning phase worktree. Phase conflicts are resolved and reverified in the canonical worktree. The main agent reviews each resolution and records its verification and mode-appropriate authorization before its merge commit. A revision or refresh that changes execution-governing context first quiesces active workers and reconciles their work; a changed plan graph creates a new execution identity rather than rewriting the old journal.

Refresh archival accepts only tracks that centralized state validation already proves are `completed` with a clean review bound to the current execution, plan revision, graph digest, and reviewed head. It does not rerun implementation barriers or review logic.

Product work uses Conventional Commits. Cadre-only state commits use `cadre(<command>): <description>`. Reverts prefer additive `git revert` commits over destructive history rewriting.

## Development

Useful commands:

```sh
pnpm --filter cadre-ai check      # TypeScript type checking
pnpm --filter cadre-ai test       # Build and run integration tests
pnpm --filter cadre-ai validate   # Build and validate skills, templates, runtime, and manifests
pnpm --filter cadre-ai build      # Build dist/cadre-cli.mjs and dist/cadre-mcp.mjs
```

The test suite exercises state validation, interrupted operations, DAG invariants, execution gating, nested task-to-phase and phase-to-main worktree integration, safe cleanup, marketplace packaging, MCP discovery and initialization, multi-track archival, and permission configuration. Before publishing a change, run:

```sh
pnpm --filter cadre-ai check
pnpm --filter cadre-ai test
pnpm --filter cadre-ai validate
```

### Memory format upgrade

Cadre 4.6.0 packages template set v11 and supports existing 4.0.0, 4.1.0, 4.2.0, 4.3.0, 4.3.1, 4.4.0, and 4.5.0 projects. Existing 3.9.0/3.9.1/3.9.2 schema-2/v5 projects need no project migration or version-only refresh. Older formats must use Cadre 3.9.0 for an approved refresh to schema-2/v5 before installing 4.6.0. Published v1–v10 templates remain unchanged in source, and terminal learning remains historical evidence. Active Pattern Seeds record revisions and exact pattern fingerprints; changed guidance requires reassessment. Task handoffs preserve decisions, failed approaches, uncertainty, and next actions alongside existing checkpoints. Use all `context_read` pages before acting, and retain source inspection and approval gates. Routine `project_status` uses summaries; request `detail: "full"` for history/graph diagnostics. Filtered/paged listings never narrow validation coverage.

Release preparation includes regression tests, package inspection, and documentation checks. Publishing still requires native installer/discovery/activation checks for Codex, Claude Code, Zed and Antigravity. Local model tests and byte benchmarks do not establish universal token savings or semantic correctness of generated learning.


## License

Cadre is licensed under [Apache-2.0](https://cadre.dhivon.ai/LICENSE.txt). Copyright 2026 Dhivon AI. See the packaged `NOTICE` or the [licensing guide](https://cadre.dhivon.ai/licensing/).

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

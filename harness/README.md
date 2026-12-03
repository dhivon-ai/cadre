# Dhivon Cadre

Cadre is a product of [Dhivon AI](https://dhivon.ai).

**Cadre 4.3.1** adds a bundled Rust guide and lets Create include separate project-authored styleguides in the setup approval.

Cadre 4.3.0 introduced Start for new work. Describe the change once. Cadre
verifies a bounded fix through Quick or prepares a Track specification and plan for
a migration or coordinated change. Invoke Track directly when you want a plan,
even for a small fix. Direct Quick is deprecated in 4.3.0 and remains available in 4.3.1.

Install `cadre-ai@4.3.1`, run `cadre-ai install --target all`, and reload your
client to discover Start. Existing supported projects adopt template v10 through an
approved Refresh. Quick records, receipts, and interrupted work carry forward.

Cadre is a human-governed, Git-aware delivery harness for Codex, Claude Code,
and Zed Agent. All three integrations are stable as of Cadre 3.9.1.
Cadre turns project context into resumable feature and bug tracks,
carries learning forward between phases, and records implementation provenance
in Git.

Cadre is installed as a user integration. Codex and Claude use native plugins;
Zed uses global skills and a custom MCP server. The bundled TypeScript MCP
server provides deterministic state operations and immutable, versioned
templates. A project keeps only approved, mutable delivery state under
`.cadre/`; runtime code and template catalogs are not copied into the project.

**Documentation:** [cadre.dhivon.ai](https://cadre.dhivon.ai/) ·
[Quickstart](https://cadre.dhivon.ai/quickstart/) ·
[Release notes](https://cadre.dhivon.ai/release-notes/)

## What changes in 4.2.0

- **Understand bottlenecks:** operation and nested-phase timing, approval wait,
  sanitized error codes, inspection counters, and client/release/template versions.
- **Observe usage:** timestamped project, track, and Quick inventories with random
  IDs. Counts describe observed project installations; repeated snapshots are not totals.
- **Control collection:** disable with `cadre-ai telemetry disable`,
  `cadre-ai install --telemetry off`, or `DO_NOT_TRACK=1`. Saved preferences survive upgrades.
- **Choose the destination:** replace the default with your own DSN, or build with
  `CADRE_BUILD_TELEMETRY=none` to exclude Sentry and the default DSN.
  Builds without `CADRE_BUILD_SENTRY_DSN` also omit Sentry entirely; release builds
  receive it from the `CADRE_SENTRY_DSN` GitHub Actions secret.
- **Keep project state compatible:** existing 3.9.x, 4.0.0, and 4.1.0 schema-2
  projects remain supported. No migration is needed for telemetry.

See [telemetry configuration](https://cadre.dhivon.ai/configuration/#optional-telemetry)
for collected/excluded data, precedence, and best-effort delivery limits.

## What changes in 4.1.0

- **Quick changes:** deliver one bounded fix, refactor, documentation change,
  test, or small feature with one final approval, one durable outcome record,
  and one combined commit.
- **Unified Refresh:** assess repository changes, project context, existing
  patterns, selected track learning, and up to 20 quick outcomes together.
  Update guidance, reassess active-track seeds and dependencies, and archive
  completed work under one approval, one receipt, and one commit.
- **Ten workflows, 21 tools:** remove the standalone archive skill and
  `archive_batch_candidate`. New archival uses Refresh; approved historical
  archive journals remain recoverable through `candidate_apply`.
- **Compatible upgrades:** schema-2 projects from 3.9.0, 3.9.1, 3.9.2, and 4.0.0
  remain readable and usable. Adopt new workflow contracts through an approved
  Refresh that preserves custom policy, completed history, and recovery authority.
- **Template v8 and client cleanup:** retain immutable v1–v7 source history;
  safely remove obsolete Cadre-owned Zed archive links and exact tool permissions.

Quick and Refresh verification includes 660 dummy-project protocol cases across
Codex, Claude Code, and Zed identities, plus live Codex delivery and recovery.
Claude Code and Zed coverage is protocol/installer coverage, not native model
execution. See the [testing and release documentation](https://cadre.dhivon.ai/testing-and-release/).

## Unified Refresh

Refresh now combines context maintenance, learning consolidation and completed-track archival under one approval, receipt and commit. Cadre 4.3.1 ships ten primary commands, the temporary Quick alias, 21 MCP tools, and template v10. The standalone archive skill and MCP tool are removed. Existing approved archive journals remain recoverable through `candidate_apply`. Older supported projects adopt the new workflow contract in an approved Refresh.

```text
Create → Start ┬→ Quick → verified outcome ────────────┐
               └→ Track → Implement → Review ──────────┤
Project context, patterns, and repository changes ─────┤
                                                       ↓
                                                    Refresh
                                  one approval · one receipt · one commit
```

Omitting track IDs selects all eligible completed tracks in dependency order.
Explicit IDs limit the batch; an explicit empty selection skips track archival.
Refresh assesses up to 20 quick outcomes with the selected tracks, with no track
batch limit. It also works without completed tracks or new guidance to add.

## Quick changes

Start selects Quick for one bounded fix, refactor, documentation change, test, or small
feature. It reads relevant Cadre context, implements and verifies the change,
then asks for one final approval of the diff and outcome record. Material scope
choices are discussed before editing. One local commit contains the change and
its durable record. A later approved `refresh` batch consolidates useful lessons
and moves unchanged records to `.cadre/archive/.quick/`. Routine track context
loads no quick history; focused search retrieves relevant outcomes when needed.

Select **Cadre: Start** (`$cadre:start`) in Codex, `/cadre:start` in Claude Code, or
`/cadre-start` in Zed. Wisp remains available for stateless exploration.

## Upcoming roadmap

Three optional capabilities are planned beyond 4.3.0:

1. **Deeper GitHub / GitLab integration** for coordinating work across multiple
   people, including shared work status, ownership and review handoffs.
2. **A knowledge base built as work happens**, capturing decisions and learning
   during delivery and using relevant knowledge as context for subsequent work.
3. **Polyrepo support** for coordinating dependencies and delivery across
   multiple repositories while retaining per-repository history and approvals.

Each capability will be independently **opt-in and disabled by default**. The
core single-repository workflow will remain usable without enabling any of them.
These are upcoming roadmap items, not features included in 4.3.0; no delivery dates
are committed. See the [roadmap](https://cadre.dhivon.ai/team-and-polyrepo/).

## Capabilities

- Greenfield and brownfield project onboarding, with an explicit classification gate when the repository is ambiguous.
- Human approval of scope and approval policy, with explicit author approval for clean track completion.
- Resumable create, specification, planning, implementation, review, revision, refresh with archival, and revert flows.
- Parallel-by-default implementation of dependency DAGs, with an explicit sequential mode.
- Isolated phase and task workers in Cadre-managed Git worktrees, coordinated and integrated only by the main agent.
- Feature and bug tracks with functional requirements, non-functional requirements, acceptance criteria, dependencies, phased tasks, and manual-verification gates.
- Pending release: experiment tracks for undecided ideas, with a hypothesis, decision criteria, and withdrawal plan. Nothing may depend on an experiment; a successor feature promotes it (Revise) or a successor bug withdraws it (Revert). Requires template set v11 adopted through an approved Refresh.
- Dependency enforcement before implementation and cascading-impact analysis after specification, workflow, stack, styleguide, or pattern changes.
- Incremental learning in each track's `learning.md`; each phase reads its declared dependency learning and applicable constraints before work starts.
- Review → remediation → implementation cycles until the human accepts a clean review.
- Unified Refresh with context updates, track and quick learning consolidation, active-track reseeding, and completed-track archival.
- Git-aware task, phase, setup, review, revision, refresh, revert, and archive provenance using Conventional Commits.
- Read-before-edit enforcement: existing files and directly relevant context must be inspected before modification.
- Stateless exploration through `wisp`, without mutating Cadre lifecycle state.

Default idiomatic styleguides are included for Go, Java, Kotlin, Maven, Gradle, HTML/CSS, JavaScript, TypeScript, React, Dart, Flutter, Swift, SwiftUI, and Python. During project creation, each applicable guide can be accepted, amended, or replaced.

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
- The `codex`, `claude`, or `zed` CLI for each selected client

## Install

Install the published CLI:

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
```

The installer:

1. Packages the skills, MCP configuration, self-contained runtime, generated
   Zed adapters, and templates into a shared local payload.
2. Registers and installs `cadre@cadre` for Codex/Claude, or links global
   `cadre-*` skills and configures the custom MCP server for Zed.
3. Verifies each selected client through its available native state.
4. Pre-approves only Cadre MCP tools so normal Cadre commands do not produce an
   extra permission prompt.

The marketplace is stored at `~/.cadre/marketplaces/cadre`. When it is updated, the prior generated payload is retained as a timestamped backup.

### MCP permission behavior

By default, installation applies these narrowly scoped rules:

- Codex: `default_tools_approval_mode = "approve"` under `plugins."cadre@cadre".mcp_servers.cadre` in the user Codex configuration.
- Claude Code: `cadre` in `enabledMcpjsonServers` and `mcp__cadre__*` in the
  user permission allowlist.
- Zed Agent: one exact `mcp:cadre:<tool>` allow entry for each Cadre MCP tool
  under `agent.tool_permissions.tools`.

Existing configuration, comments, and unrelated permission rules are preserved. A Claude deny rule is never removed or overridden. These rules suppress the host application's per-tool prompt; they do not bypass Cadre's requirement to present artifacts and lifecycle mutations to the human for approval.

Implementation may still need host permission for network access, dependency installation, container images, local listeners, or filesystem writes outside the workspace. Cadre preflights those operations before workers start, centralizes shared downloads, reuses existing narrow approvals, and asks only for an exact necessary command when no suitable permission exists. These host prompts are operational security gates, not lifecycle approvals.

To retain per-call MCP permission prompts:

```sh
cadre-ai install --target codex --prompt-mcp-tools
```

### Other installer options

| Option | Effect |
| --- | --- |
| `--target auto\|all\|codex\|claude\|zed` | Select the target client; defaults to `auto`. |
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

Install the desired package version and rerun the installer. It produces a new
cache-busted marketplace payload and updates the installed plugin:

```sh
npm install -g cadre-ai@latest
cadre-ai doctor
cadre-ai install
```

`--replace-marketplace` is needed only when a client already has a marketplace
named `cadre` pointing somewhere else.

After installation or update:

- Start a new Codex conversation so the new skills and MCP tools are loaded.
- In Claude Code, run `/reload-plugins` or start a new session.
- In Zed, run `workspace: reload` from the command palette, then open a new
  Agent thread. Confirm the ten primary skills and Quick alias under AI → Skills and the active Cadre
  server under AI → MCP Servers. Replacing the installed payload can leave
  an already-open workspace with stale skill discovery until it reloads.

You can inspect installation state with:

```sh
codex plugin list --json
claude plugin list --json
```

## Quick start

Cadre commands are agent skills, not shell commands. Invoke them in a Codex,
Claude Code, or native Zed Agent conversation.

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

### 2. Create a feature or bug track

```text
Codex:      $cadre:start Add passwordless login as a feature
Claude Code: /cadre:start Fix duplicate invoice creation as a bug
Zed Agent:   /cadre-start Add passwordless login as a feature
```

Cadre proposes and approves together:

- `spec.md`, containing functional requirements, non-functional requirements, acceptance criteria, dependencies, additional information, and dependent-track impact;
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
| `start` | Start or resume work through Quick or Track. |
| `quick` (deprecated) | Deliver a bounded change with one final approval, one combined commit, and a durable outcome record. |
| `track` | Create or resume a feature/bug specification, phased plan, dependency set, and learning seed. |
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
- Pending release: a completed experiment stays undecided until a successor feature `promotes` it or a successor bug `withdraws` it. Refresh archives it only after that successor completes. Type and experiment links cannot change through revision.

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
- `plan.md` defines the phase/task dependency DAG, task state, manual barriers, and commit provenance.
- `executions/execution-<id>.json` is the resumable runtime journal. Ready and active nodes are derived from it; track state does not duplicate an active phase or task.
- Track-local `state.json` defines identity, type, lifecycle status, track dependencies, revision, checkpoints, operation history, and the last completed execution reference.
- `project.json` contains project setup and refresh history; it does not duplicate track records.
- `.cadre/receipts/<operation-id>.json` preserves immutable operation evidence. Commit it with the promoted artifacts once; reconciliation verifies that commit without writing a follow-up SHA commit.
- `.cadre/stage/operations/<operation-id>.json` retains ignored approved recovery state until reconciliation. Preserve it across interruptions. Historical `.cadre/operations/` records remain supported evidence.
- `tracks.md` is generated from track-local state and is never hand-edited.
- Track directory paths are derived from status and ID. A path is never persisted in track state.

## MCP capabilities

The `cadre` stdio server exposes active immutable resources at `cadre://templates/v10/...` and 21 tools:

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
selects one result representation: structured JSON and output schemas for recognized structured clients, compact text for other clients. Server-side output validation remains strict in both cases. Template bodies appear once. Cadre 4.3.1 caps the serialized tool catalog at 80 KiB. The pending release allows 160 KiB for the 21 tool descriptions and their input and output schemas. The MCP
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

Cadre 4.3.1 packages template set v10 and supports existing 4.0.0, 4.1.0, 4.2.0, and 4.3.0 projects. Existing 3.9.0/3.9.1/3.9.2 schema-2/v5 projects need no project migration or version-only refresh. Older formats must use Cadre 3.9.0 for an approved refresh to schema-2/v5 before installing 4.3.1. Published v1–v9 templates remain unchanged in source, and terminal learning remains historical evidence. Active Pattern Seeds record revisions and exact pattern fingerprints; changed guidance requires reassessment. Task handoffs preserve decisions, failed approaches, uncertainty, and next actions alongside existing checkpoints. Use all `context_read` pages before acting, and retain source inspection and approval gates. Routine `project_status` uses summaries; request `detail: "full"` for history/graph diagnostics. Filtered/paged listings never narrow validation coverage.

Release preparation includes regression tests, package inspection, and documentation checks. Publishing still requires native installer/discovery/activation checks for Codex, Claude Code, and Zed. Local model tests and byte benchmarks do not establish universal token savings or semantic correctness of generated learning.


### Implementation approval modes

Track is the default: phase checks run automatically, followed by track verification
and ordinary review approval. Phase retains phase verification gates; Governed retains
task and integration gates. Explicit Autonomous implements, verifies, reviews, and
remediates in-scope findings until clean, then asks for one final completion approval.
Parallel scheduling remains the default and Sequential is available independently.
Legacy Autonomous requires an explicit Track-or-Autonomous choice through approved
refresh. Policy v2 persists loop authority, cumulative review baseline, and stable
findings; a finding unresolved after two remediation attempts pauses for guidance.

## License

Cadre is licensed under [Apache-2.0](https://cadre.dhivon.ai/LICENSE.txt). Copyright 2026 Dhivon AI. See the packaged `NOTICE` or the [licensing guide](https://cadre.dhivon.ai/licensing/).

## Optional Telemetry

Telemetry-capable Cadre 4.2.0 builds default on outside CI and announce it before
installation and on MCP startup. Disable before installing with
`cadre-ai install --target all --telemetry off`, or use
`cadre-ai telemetry disable` / `DO_NOT_TRACK=1`. Saved choices survive upgrades
and `--yes`. Timings, sanitized errors, versions, counts, and random IDs help
identify bottlenecks; prompts, files, names, paths, and raw MCP payloads are excluded.
Use `cadre-ai telemetry configure --dsn <DSN>` for your own Sentry destination.
See [configuration](https://cadre.dhivon.ai/configuration/#optional-telemetry)
for precedence, privacy, delivery limitations, and Sentry-free builds.

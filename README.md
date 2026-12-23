<p align="center">
  <img src="docs/public/brand/dhivon.svg" alt="Dhivon AI" width="220">
</p>

# Dhivon Cadre (`cadre-ai`)

**Measure twice, code once.**

Dhivon Cadre (`cadre-ai`) is an open-source framework for spec-driven development
with OpenAI Codex, Claude Code, Zed Agent and Antigravity.
Dhivon AI publishes the [CLI on npm](https://www.npmjs.com/package/cadre-ai).

Ask **Start** to fix a broken link and review the verified diff before committing.
For a migration, approve the spec, design and plan first. Cadre keeps project
decisions and checkpoints in `.cadre/` so you can resume work in a new session.

[Documentation](https://cadre.dhivon.ai/) · [First workflow](https://cadre.dhivon.ai/quickstart/) · [Compare workflows](https://cadre.dhivon.ai/workflows/) · [Supported clients](https://cadre.dhivon.ai/capabilities/) · [Package guide](harness/README.md) · [Changelog](harness/CHANGELOG.md)

> **[Cadre 4.6.0](harness/CHANGELOG.md)** batches Git checks for long Quick histories
> and keeps other MCP requests moving during status checks. On large tracks,
> checkpoints process pending decisions faster. Upgrade directly from 4.5.0
> without migrating your project.

## Install

Use Node.js 18 or newer and Git. Install from npm or [try a local build](#try-a-local-build).

```sh
npm install -g cadre-ai@4.6.0
cadre-ai doctor
cadre-ai install
```

For a new installation, `cadre-ai install` detects supported clients at user
scope. To choose one, pass `--target codex`, `--target claude`, `--target zed`
or `--target antigravity`. Open a fresh conversation. In Claude Code use
`/reload-plugins`. In Zed run `workspace: reload` and open a new Agent thread.

**Upgrading from 4.5.0?** Run `cadre-ai update`, check `cadre-ai list`, then reload your clients.

**Upgrading from 4.4.0?** Run the npm command above, then `cadre-ai list`.
The npm install script refreshes recognized older installations. Install any
additional or untracked client explicitly, then reload the updated clients.

### Try a local build

Run these commands from the repository root to install only Antigravity.

```sh
pnpm install
pnpm --filter cadre-ai build
node harness/dist/cadre-cli.mjs install --target antigravity
node harness/dist/cadre-cli.mjs list
```

Open a new Antigravity conversation and check `/skills` and `/mcp`. The CLI
also supports `agy mcp list`. Use `--target all` only when all four clients
are available. Pass `--prompt-mcp-tools` to skip adding tool approvals.

## Use Cadre

Open the target repository in your agent. Run Create once to approve the
project context, then describe the outcome to Start.

| Client | Initialize | Request a change |
|---|---|---|
| Codex | `$cadre:create` | `$cadre:start Fix the broken README link and verify it` |
| Claude Code | `/cadre:create` | `/cadre:start Fix the broken README link and verify it` |
| Zed Agent | `/cadre-create` | `/cadre-start Fix the broken README link and verify it` |
| Antigravity | `/cadre-create` | `/cadre-start Fix the broken README link and verify it` |

### How Start chooses

| Request | Mode | What you approve |
|---|---|---|
| Fix a broken link and verify it | Quick | One reviewed diff, outcome and receipt in a single commit. No track or design file. |
| Plan a track to apply an existing layout to the reports page | Simple Track | A spec with the approach and a phased plan. No separate design file. |
| Migrate stored IDs and update consumers | Complex Track | The spec, plan and `design.md` together, including migration risks and verification. |

Start uses the change’s impact and verification needs. You can request Track
for any new change. Use Revise to change approved scope. Use Wisp to investigate
without keeping work, or an [experiment track](https://cadre.dhivon.ai/workflows/#experiment-tracks)
to build and measure an idea before deciding whether to keep it.

For planned work, run Implement on the approved track, then Review. Refresh
consolidates learning and archives eligible completed work. Status shows
the next step. Revert uses additive Git history for approved reversals.

The ten commands are `create`, `start`, `track`, `implement`, `review`,
`revise`, `refresh`, `revert`, `status`, and `wisp`. The client runs the
skills and bundled MCP server. Your repository keeps approved state in `.cadre/`.

## Client updates

Cadre checks npm daily during use and announces only newer stable releases.
A check never installs software. Set `CADRE_UPDATE_CHECK=0` to disable automatic checks.

| CLI | Purpose |
|---|---|
| `cadre-ai list` | See which clients are installed, uninstalled or untracked. Use `--json` for recorded entries. |
| `cadre-ai update --check` | Check npm immediately. Equal or newer local versions stay silent. |
| `cadre-ai update` | Install a newer global release and refresh the older integrations still installed. |
| `cadre-ai update --local` | Retry client refresh using the installed CLI without contacting npm for a version check. |
| `cadre-ai uninstall --target antigravity` | Remove one integration and exclude it from future refreshes. |

From a checkout, substitute `node harness/dist/cadre-cli.mjs` for `cadre-ai`.
An equal-version local build needs an explicit `install --target <client>`.
The index in `~/.cadre/installs.json` retains marketplace paths and MCP prompt
choices. See the [installation guide](harness/README.md#install) for migration and recovery.

## Quick changes

Use Start to continue bounded work, including work begun with an older
installation. One final approval covers the verified change and its durable
record. If scope expands, Cadre keeps the checkpoint and diff for planning.

## Unified Refresh

Refresh assesses project guidance, patterns, eligible completed tracks and up
to 20 Quick records together. One approval covers consolidation and archival.
Existing supported projects adopt new workflow contracts through an approved
Refresh. Installing new client code leaves project policy unchanged.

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

## What Cadre Provides

- **Human-governed delivery:** approved scope and approval policy govern execution;
  clean track completion always requires the author’s explicit approval.
- **Resumable state:** setup, track, execution, review, revision, refresh,
  revert, and archive checkpoints survive interrupted sessions.
- **Spec-first tracks:** feature and bug specifications lead to validated
  phase/task dependency graphs with derived manual-verification barriers.
- **Safe parallel execution:** bounded workers operate in isolated Git
  worktrees while the main agent alone schedules, integrates, resolves
  conflicts, updates Cadre state, and records approval.
- **Incremental learning:** phase learning and durable patterns flow forward
  through dependency-aware seeds and Refresh consolidation.
- **Typed runtime:** a bundled MCP server provides immutable templates,
  validation, digest-gated state transitions, and constrained worktree
  operations.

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

## Repository Layout

This is the Cadre harness/package repository, not an initialized target
project:

- [`harness/`](harness/) contains the TypeScript runtime, installer, workflow
  skills, worker definitions, versioned templates, plugin manifests, and tests.
- [`docs/`](docs/) contains the canonical Next.js/shadcn documentation site;
  Markdown source lives in [`docs/content/`](docs/content/).
- [`AGENTS.md`](AGENTS.md) and [`CLAUDE.md`](CLAUDE.md) define current harness
  development conventions.

The tracked plugin manifests and marketplace catalogs are source files.
`harness/dist/` and the installed marketplace under
`~/.cadre/marketplaces/cadre` are generated.

## Develop

From the repository root:

```bash
pnpm install
pnpm check
```

Focused harness validation:

```bash
pnpm --filter cadre-ai check
pnpm --filter cadre-ai test
pnpm --filter cadre-ai validate
```

Cadre is licensed under [Apache-2.0](LICENSE). Copyright 2026 Dhivon AI. See [NOTICE](NOTICE).

Release preparation includes regression tests, package inspection, and documentation checks. Publishing still requires native installer/discovery/activation checks for Codex, Claude Code, Zed and Antigravity. Local model tests and byte benchmarks do not establish universal token savings or semantic correctness of generated learning.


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

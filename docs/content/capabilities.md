---
title: "Supported coding agents and capabilities"
navTitle: Capabilities
description: Compare Codex, Claude Code, Zed Agent and Antigravity integrations, see which workflows they share and check the limits of single-repository delivery.
lastModified: "2026-12-23"
section: Understand Cadre
order: 40
---

# Supported coding agents and capabilities

Cadre runs in one local Git repository at a time. Your coding agent provides
the model and edits files. Cadre keeps the approved plan, verification results
and recovery checkpoints with the project.

## Supported clients

[Install the cadre-ai CLI](/getting-started), then choose the integration
for your client. After reloading, run Create once in the project and use
Start for each new request.

| Client | User installation | Create | Start |
|---|---|---|---|
| OpenAI Codex | Native `cadre@cadre` plugin | `$cadre:create` | `$cadre:start` |
| Claude Code | Native `cadre@cadre` plugin | `/cadre:create` | `/cadre:start` |
| Zed Agent | Global skills and stdio MCP | `/cadre-create` | `/cadre-start` |
| Antigravity App and CLI | Global skills and stdio MCP | `/cadre-create` | `/cadre-start` |

All four integrations use the same ten skills and local MCP server.
Available parallel workers depend on the client and which tasks can run safely.
[Multi-repository coordination](#not-in-the-current-release) is still planned.

| Task | What Cadre does |
|---|---|
| [Fix a README link](/quickstart#a-bounded-change-with-quick) | Records the verified diff and your approval in one local commit. |
| [Migrate project IDs](/workflows#migrate-project-ids) | Links a design and phased plan to testable acceptance criteria. |
| [Build a UI and API in parallel](/parallel-execution-walkthrough) | Isolates independent work in Git worktrees and integrates verified changes. |
| [Resume a session](/operations#interrupted-workflow) | Finds the checkpoint and reports the next step. |

## Supported Today

| Area | Capability |
|---|---|
| Updates | [List installed clients](getting-started.md#update), check npm daily and refresh older active integrations when you upgrade. |
| Project creation | Greenfield/brownfield classification, optional Git initialization, approved context, workflow, styleguides, and patterns. |
| Start | Inspect current work and choose Quick mode for bounded changes or Track mode for a plan. Complex tracks include design. |
| Tracks | Feature, bug, and experiment tracks with acceptance criteria, dependencies, phased plans, and learning seeds. Experiments also record what to measure and how to withdraw the change. |
| Planning | Validated acyclic phase/task graphs with derived phase and track manual-verification barriers. |
| Implementation | Parallel-by-default or explicitly sequential execution, with a global ready queue, phase-local task waves, clean mode handoffs, and resumable journals. |
| Isolation | Phase and task workers in Cadre-managed sibling Git worktrees. |
| Governance | Semantic authorization envelopes bind exact proposals to unchanged journals, indexes, commits, transitions, and provenance; implementation adds Governed, Phase, Track (default), or Autonomous boundaries. |
| Review | Evidence-backed findings and remediation cycles; explicit clean-completion approval in every mode. Accepted risks are available only outside Autonomous mode. |
| Change control | Lifecycle-aware revision, project-context refresh, and additive Git-aware revert. |
| Learning | Dependency-phase learning, pattern seeds, pattern distillation, and active-track reseeding. |
| Recovery | Setup, execution, revision, review, refresh, revert, and archive reconciliation after interruption. |
| Exploration | Stateless `wisp` investigations outside tracked delivery state. |

## Built-In Styleguides

Cadre bundles idiomatic defaults for:

- Go, Java, Kotlin, JavaScript, TypeScript, Dart, Python, and Swift;
- React, Flutter, SwiftUI, and HTML/CSS;
- Maven and Gradle;
- general repository engineering guidance.

During `create`, applicable guides are resolved from the approved technology
list. Each can be accepted, amended, or replaced before project initialization.

## Safety Boundaries

Cadre's MCP runtime is intentionally constrained:

- It exposes immutable versioned templates and typed state operations.
- Already-authorized deterministic mutations validate and apply in one call;
  multi-file promotions use journaled recovery and atomic per-file writes.
  Genuine decision boundaries return a digest-bound proposal token.
- Git support is limited to derived worktree creation, non-squash integration,
  status, and verified cleanup.
- It does not run arbitrary shell commands, edit product files for workers,
  approve its own proposals, resolve conflicts, or commit on a worker's behalf.
- It rejects broad project roots and validates managed paths and lifecycle
  invariants.

Agent skills still perform explicitly approved artifact writes and Git commits
where the MCP does not own that mutation. Multi-step changes are journaled
before the first artifact or Git mutation.

## Not In The Current Release

Cadre 4.6.0 excludes the following features.

- GitHub Copilot support or a separate Antigravity plugin package;
- project-scoped client installation;
- hosted provider evidence, ship/land/release workflows, or merge trains;
- project-owned executable skills;
- LSP/DAP orchestration or a general code-intelligence service;
- a generic `cadre_workflow` packet API;
- multi-repository orchestration.

Deeper GitHub/GitLab multi-person coordination, a knowledge base built during
delivery and reused as context, and polyrepo support are on the
[upcoming roadmap](team-and-polyrepo.md). Each will be independently opt-in and
disabled by default. Existing phase learning and archive patterns remain core capabilities.

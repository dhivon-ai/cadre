---
title: "Spec-driven development guides"
navTitle: Documentation home
description: Install cadre-ai, try a verified Git change, plan a feature or recover an interrupted coding session. Find the guides and command references for each step.
lastModified: "2026-12-23"
section: Get started
order: 10
---

# Spec-driven development guides

## Start Here

1. [Compare supported clients](/capabilities#supported-clients) to see how
   Codex, Claude Code, Zed Agent and Antigravity run Cadre.
2. [Install the `cadre-ai` npm package](/getting-started), reload your client
   and verify that it can reach the local MCP server.
3. [Try a README fix](/quickstart). Approve the project context in `.cadre/`,
   check the link and inspect the resulting Git commit.

Already using Cadre? [Resume interrupted work](/operations#interrupted-workflow)
or [update your installed clients](/getting-started#update).

## What Cadre Solves

| I want to… | Where to start |
|---|---|
| Decide how much planning a change needs | [Compare Quick and Track](/workflows) or [walk through a migration](/workflows#migrate-project-ids) |
| Understand how approvals survive a new session | [How Cadre works](/how-cadre-works) and [project files in Git](/configuration-reference) |
| Run independent tasks at the same time | [Parallel execution](/parallel-execution) and [a UI and API example](/parallel-execution-walkthrough) |
| Change when the agent asks for approval | [Project rules](/configuration) and [workflow tuning](/tuning) |
| Find a command or diagnose a failure | [Command reference](/workflow-reference) and [troubleshooting](/troubleshooting) |
| Check what's available today | [Current capabilities](/capabilities#supported-today) and [planned features](/team-and-polyrepo) |

## Lifecycle

Create establishes the project context. Start selects Quick mode for a bounded change or Track mode for planned work. Simple tracks use a spec and plan. Complex tracks include a design in the same approval. After delivery, Refresh consolidates the learning.

[Follow the first-workflow walkthrough](/quickstart) or consult the
[workflow reference](/workflow-reference) for lifecycle rules.

## Unified Refresh

Refresh updates context, consolidates learning, reassesses active-track seeds,
and archives completed work under one approval, one receipt, and one commit.
It remains valid without completed tracks or new guidance.

[Use Refresh](/workflows#refresh) · [Maintain and recover](/operations)

## Ten Workflow Skills

[Create](/workflow-reference#create), [Start](/workflow-reference#start), [Track](/workflow-reference#track),
[Implement](/workflow-reference#implement), [Review](/workflow-reference#review),
[Revise](/workflow-reference#revise),
[Refresh](/workflow-reference#refresh), [Revert](/workflow-reference#revert),
[Status](/workflow-reference#status), and [Wisp](/workflow-reference#wisp).

## Experiment tracks

An experiment track builds and measures an idea whose future
is undecided. Nothing may depend on it; a later track promotes or withdraws it.
[Read about experiment tracks](/workflows#experiment-tracks).

## Versions and upgrades

See [what changed in 4.6.1](/release-notes#461---2026-12-23) and
[how to upgrade](/getting-started#update). For older projects, check which
policies your team has adopted in `.cadre/workflow.md`.

### Cadre 4.3.0

The v9 workflow introduced [conditional design documents and technical
Autopilot](/decisions-and-design).

### Cadre 4.2.0

This release introduced optional telemetry. [See what it collects and how
to disable it](/configuration#optional-telemetry).

### Cadre 4.1.0

This release introduced Quick mode and unified Refresh. Existing projects
can [adopt updated workflow rules](/getting-started#project-compatibility)
through an approved Refresh.

## Reference

[Command reference](/workflow-reference) · [MCP tools](/mcp-reference) ·
[Project files](/configuration-reference) · [Release notes](/release-notes) ·
[Licensing](/licensing)

## Contribute

Begin with the [architecture](/architecture) and [development guide](/development).
Then explore [runtime and MCP](/runtime-and-mcp), the [workflow engine](/workflow-engine),
[state and artifacts](/state-and-artifacts), and [testing and release](/testing-and-release).

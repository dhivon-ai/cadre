---
title: Installation
description: Install, update, verify, and remove stable Codex, Claude Code, and Zed Agent integrations.
section: Get started
order: 20
---

# Installation

Cadre installs at user scope. The OpenAI Codex, Claude Code, and native Zed Agent integrations are
stable. Zed Agent support is stable as of Cadre 3.9.1. The published package
and executable are named `cadre-ai`.

## Requirements

- Node.js 18 or newer
- Git
- OpenAI Codex, Claude Code, or Zed

## Install The CLI And Client Integration

Choose your client, then run these commands in a terminal:

```bash
# Codex
npm install -g cadre-ai
cadre-ai install --target codex
cadre-ai doctor

# Claude Code
npm install -g cadre-ai
cadre-ai install --target claude
cadre-ai doctor

# Zed Agent
npm install -g cadre-ai
cadre-ai install --target zed
cadre-ai doctor
```

The npm command installs the latest stable release. Version **4.3.1** ships template v10, including Rust and support for project-authored styleguides during Create. Telemetry-capable builds default on outside CI;
use `cadre-ai install --telemetry off` to opt out before installing. See [release notes](/release-notes) for changes and
upgrade guidance.

Use `cadre-ai install` to auto-detect available clients or
`cadre-ai install --target all` to select every supported client.

The installer supports user scope only. It:

1. Packages the installed skills, generated Zed adapters, worker definitions,
   manifests, MCP runtime, and immutable templates into a shared local payload.
2. Registers and installs `cadre@cadre` for Codex/Claude, or links global
   `cadre-*` skills and configures Zed's custom Cadre MCP server.
3. Verifies each selected integration through the native state available from
   that client.
4. Adds narrow Cadre-only MCP approval settings unless
   `--prompt-mcp-tools` is supplied.

The generated marketplace lives at `~/.cadre/marketplaces/cadre`. Replacing an
existing owned marketplace retains its prior payload as a timestamped backup.
Zed skill links live under `~/.agents/skills/cadre-*`, and its MCP entry lives
in `~/.config/zed/settings.json`.

## Reload The Client

After installing or updating:

- Start a new Codex conversation.
- In Claude Code, run `/reload-plugins` or start a new session.
- In Zed, run `workspace: reload` from the command palette, then open a new
  Agent thread. Check skill discovery and server health as described below.
  An already-open workspace can retain stale skill discovery after an update.

Confirm installation with the native clients:

```bash
codex plugin list --json
claude plugin list --json
```

Codex and Claude should report `cadre@cadre` installed and enabled.
For Zed, open AI → Skills to confirm ten primary `cadre-*` skills plus `cadre-quick` and AI → MCP
Servers to confirm that `cadre` is active.

After Create, select **Cadre: Start** in Codex, enter `/cadre:start` in Claude Code,
or enter `/cadre-start` in Zed. [Try a bounded fix or migration](/quickstart#choose-your-first-workflow).

## MCP Permission Behavior

The default installer changes only Cadre-specific client settings:

- Codex receives `default_tools_approval_mode = "approve"` under
  `plugins."cadre@cadre".mcp_servers.cadre`.
- Claude receives `cadre` in `enabledMcpjsonServers` and `mcp__cadre__*` in
  `permissions.allow`.
- Zed receives one exact `mcp:cadre:<tool>` entry with `default: "allow"` for
  every Cadre MCP tool.

Existing comments and unrelated settings are preserved. The installer never
removes or overrides a Claude deny rule; a deny rule that blocks Cadre stops
installation with a corrective error.

These client settings suppress repetitive prompts for Cadre's own MCP calls.
They do not approve Cadre lifecycle proposals or unrelated shell, network,
filesystem, container, dependency, or server operations.

Cadre uses MCP form elicitation for concise clarifications and bound human
decisions when the client supports it. Claude Code displays these forms without
additional configuration. Codex displays them under an interactive approval
policy. Codex Full Access reports the non-interactive `never` policy, so Cadre
does not attempt a form there and asks the same short question once in chat.
Zed does not advertise MCP form elicitation, so it uses the same one-question
chat fallback. Other unsupported or policy-rejected form requests behave the
same way. Tool pre-approval and form elicitation policy are separate.

To retain per-call MCP prompts:

```bash
cadre-ai install --prompt-mcp-tools
```

## Installer Options

| Option | Effect |
|---|---|
| `--target auto\|all\|codex\|claude\|zed` | Select clients; install defaults to `auto`. |
| `--scope user` | Explicitly select the only supported scope. |
| `--replace-marketplace` | Replace a conflicting marketplace named `cadre`. |
| `--prompt-mcp-tools` | Skip Cadre MCP approval configuration. |
| `--prepare-only` | Package the marketplace without registering clients. |
| `--marketplace-root PATH` | Override the marketplace path; it must end in `cadre`. |
| `--cachebuster TOKEN` | Supply an installation cache-buster. |
| `--dry-run` | Report intended preparation and client installation. |

`--force` aliases `--replace-marketplace`; `--agent` aliases `--target` for
compatibility. There is no current installer `--check` mode.

## Update

```bash
npm install -g cadre-ai@latest
cadre-ai doctor
cadre-ai install
```

Use `--replace-marketplace` only when a marketplace already named `cadre`
points at a different location that you have reviewed and intend to replace.

Cadre 4.3.1 accepts existing 3.9.x and 4.x projects using supported schema-2 state and v5–v9 templates without a version-only refresh. Installing enables Start. Adopt the v9 project contract through an approved Refresh. Update the installed runtime and start a new client session. Interrupted work still requires receipt reconciliation; inconsistent approval state requires an explicitly approved repair.

For an older format, status reports `PROJECT_UPGRADE_REQUIRED`. Install `cadre-ai@3.9.0`, run `cadre-ai install --target all --scope user`, and reload the client. Reconcile interrupted operations and use Cadre refresh in 3.9.0 for an approved migration to schema-2/v5 at a quiescent boundary. Then install 4.3.1, reinstall the client integration and reload again. Never update version labels by hand. See [release notes](/release-notes) for the complete route.

## Uninstall

```bash
cadre-ai uninstall --target all
```

Uninstall removes the selected native plugin registrations or Zed-owned skill
links and matching context-server entry. With target `all`, it also removes
owned Cadre marketplace payloads and backups. A single-client uninstall retains
the shared marketplace for other clients. Client approval settings are
preserved rather than broadly rewriting user configuration.

## Install From A Source Checkout

From the repository root:

```bash
pnpm install
pnpm --filter cadre-ai build
node harness/dist/cadre-cli.mjs doctor
node harness/dist/cadre-cli.mjs install --target all
```

Use this path for harness development and release validation, not for normal
package upgrades.

Cadre 4.3.1 ships template v10. Existing v5/v6 projects continue
track workflows unchanged; use an approved refresh to adopt quick before its
first use. Do not edit version labels by hand. A source checkout may contain the
pending-release template v11 and experiment tracks; see the
[release notes](/release-notes).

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

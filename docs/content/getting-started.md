---
title: "Install cadre-ai for your coding agent"
navTitle: Installation
description: Install the cadre-ai npm package, connect Codex, Claude Code, Zed Agent or Antigravity, verify the MCP server and keep the integration up to date.
lastModified: "2026-12-23"
section: Get started
order: 20
---

# Install cadre-ai for your coding agent

Dhivon AI publishes [`cadre-ai` on npm](https://www.npmjs.com/package/cadre-ai).
The CLI installs Cadre at user scope. Choose a native plugin for Codex or Claude Code,
or global skills and a local MCP server for Zed Agent or Antigravity.
[Compare the four integrations](/capabilities#supported-clients). Zed Agent support is stable as of Cadre 3.9.1.

> **Upgrading an existing installation?** Follow the [upgrade steps](#update) to keep your current clients.

## Requirements

- Node.js 18 or newer
- Git
- OpenAI Codex, Claude Code, Zed, or Antigravity

## Install The CLI And Client Integration

Choose your client and run the commands in a terminal.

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

# Antigravity
npm install -g cadre-ai
cadre-ai install --target antigravity
cadre-ai doctor
```

The npm command installs the latest stable release. Antigravity and the update commands require 4.5.0 or newer. Cadre 4.6.1 retains template set v11, including experiment tracks. Telemetry-capable builds default on outside CI.
Use `cadre-ai install --telemetry off` to opt out before installing. See [release notes](/release-notes) for changes and
upgrade guidance.

Use `cadre-ai install` to auto-detect available clients. Use `cadre-ai install --target all` only when all four clients are available.

The installer works at user scope.

1. Packages the installed skills, generated client adapters, worker definitions,
   manifests, MCP runtime, and immutable templates into a shared local payload.
2. Registers and installs `cadre@cadre` for Codex/Claude, or links global
   `cadre-*` skills and configures the server for Zed or Antigravity.
3. Verifies each selected integration through the native state available from
   that client.
4. Adds narrow Cadre-only MCP approval settings unless
   `--prompt-mcp-tools` is supplied.

The generated marketplace lives at `~/.cadre/marketplaces/cadre`. Replacing an
existing owned marketplace retains its prior payload as a timestamped backup.
Zed skill links live under `~/.agents/skills/cadre-*`, and its MCP entry lives
in `~/.config/zed/settings.json`.

### Antigravity

One installation covers both the Antigravity App and CLI. To verify the CLI
connection, run `agy mcp list` and check that `cadre` is enabled.

## Reload The Client

After installing or updating:

- Start a new Codex conversation.
- In Claude Code, run `/reload-plugins` or start a new session.
- In Zed, run `workspace: reload` from the command palette, then open a new
  Agent thread. Check skill discovery and server health as described below.
  An already-open workspace can retain stale skill discovery after an update.
- In Antigravity, open a fresh conversation and confirm the skills and server with `/skills` and `/mcp`.

Confirm installation with the native clients:

```bash
codex plugin list --json
claude plugin list --json
```

Codex and Claude should report `cadre@cadre` installed and enabled.
For Zed, open AI → Skills to confirm the ten `cadre-*` skills and AI → MCP
Servers to confirm that `cadre` is active.

Once your agent can see Cadre, [run Create and verify a README fix](/quickstart).
For larger changes, [compare Quick and Track modes](/workflows) before you start.

## MCP Permission Behavior

The default installer changes only Cadre-specific client settings:

- Codex receives `default_tools_approval_mode = "approve"` under
  `plugins."cadre@cadre".mcp_servers.cadre`.
- Claude receives `cadre` in `enabledMcpjsonServers` and `mcp__cadre__*` in
  `permissions.allow`.
- Zed receives one exact `mcp:cadre:<tool>` entry with `default: "allow"` for
  every Cadre MCP tool.
- Antigravity CLI receives one exact `mcp(cadre/<tool>)` rule per tool.
  The App may ask you to approve tools separately.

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
| `--target auto\|all\|codex\|claude\|zed\|antigravity` | Select clients. Installation defaults to `auto`. |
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

### Upgrading from 4.6.0

Run `cadre-ai update`, check `cadre-ai list` and [reload your clients](#reload-the-client).
The documentation and package metadata changed. Your project files and
workflow settings need no migration or Refresh.

### Upgrading from 4.5.0

Run `cadre-ai update`, check `cadre-ai list` and [reload your clients](#reload-the-client). The upgrade preserves Quick history, checkpoints and approvals. Existing schema-2/v11 projects need no migration.

### Upgrading from 4.4.0

Upgrade through npm first. Older versions do not include `cadre-ai update`.
Run the following commands with the same user and
`CADRE_HOME` as your original installation.

```bash
npm install -g cadre-ai@4.6.1
cadre-ai list
cadre-ai doctor
```

Check the list before installing additional clients. The npm install script
refreshes older, recognized clients. If scripts are disabled, run
`cadre-ai update --local`. [Reload your clients](#reload-the-client).

Use Start for both small and planned changes after upgrading. Existing Quick checkpoints, receipts and archived outcomes remain usable. Reinstalling removes retired Cadre-owned links and preserves unrelated skills. For a same-version local build, run the installer explicitly for each desired target. The updater only refreshes older installations.

### Managing installed clients

Cadre records each successful client installation and removal in
`~/.cadre/installs.json`. Set `CADRE_HOME` to use another location. The index
records each client's last installed version, marketplace path, and MCP prompt
preference. It reflects changes made through Cadre. Before the first index
is saved, Cadre looks for existing enabled Cadre plugins and matching Zed
skill links and MCP settings under the default marketplace. It keeps existing
permissions without adding new approvals to these older installations.
For a client still shown as untracked, run `cadre-ai install --target <client>`
and include `--prompt-mcp-tools` if you use per-call prompts.

| Command | Effect |
|---|---|
| `cadre-ai list` | Show installed, uninstalled and untracked clients. |
| `cadre-ai list --json` | Print recorded entries for scripts. |
| `cadre-ai update --check` | Query npm immediately. Print a notice only for a newer stable release. |
| `cadre-ai update` | Install the newer global npm release and refresh older tracked integrations. |
| `cadre-ai update --local` | Refresh older integrations from this CLI without checking npm. |

Cadre checks `https://registry.npmjs.org/cadre-ai/latest` during installation,
diagnostics, human-readable listing and MCP startup. Running MCP servers
repeat the check daily. The CLI and MCP share a 24-hour cache in
`update-check.json` under the Cadre home. Failed requests are silent for
automatic checks and cached for four hours. The request contains no project
data or installation list. Set `CADRE_UPDATE_CHECK=0` or `NO_UPDATE_NOTIFIER=1`
in the client environment to disable automatic checks. CI skips them by
default. Checks alone never install software.

Direct global npm upgrades run the same client refresh when install scripts
are enabled. If scripts are disabled or a refresh failed, run
`cadre-ai update --local` after fixing the issue. Use the same user and
`CADRE_HOME` as the initial install. Updates preserve MCP prompt choices,
skip uninstalled and untracked clients, and leave newer installations alone.
Reload each updated client as described above.

### Project compatibility

Use `--replace-marketplace` only when a marketplace already named `cadre`
points at a different location that you have reviewed and intend to replace.

Cadre 4.6.1 accepts existing 3.9.x and 4.x projects using supported schema-2 state and v5–v11 templates without a version-only refresh. To adopt experiments, update each contributor’s runtime and client integration, start a new session, and use an approved Refresh to adopt v11. Interrupted work still requires receipt reconciliation; inconsistent approval state requires an explicitly approved repair.

For an older format, status reports `PROJECT_UPGRADE_REQUIRED`. Install `cadre-ai@3.9.0`, run `cadre-ai install --target all --scope user`, and reload the client. Reconcile interrupted operations and use Cadre refresh in 3.9.0 for an approved migration to schema-2/v5 at a quiescent boundary. Then install 4.6.1, reinstall the client integration and reload again. Never update version labels by hand. See [release notes](/release-notes) for the complete route.

## Uninstall

```bash
cadre-ai uninstall --target all
```

Uninstall removes the selected plugin registrations or Cadre-owned Zed and Antigravity skill links and matching server entries. With target `all`, it also removes
owned Cadre marketplace payloads and backups. A single-client uninstall retains
the shared marketplace for other clients. Cadre preserves client approval settings. Use `cadre-ai uninstall --target <client>` so future upgrades skip that integration.

## Install From A Source Checkout

From the repository root:

```bash
pnpm install
pnpm --filter cadre-ai build
node harness/dist/cadre-cli.mjs doctor
node harness/dist/cadre-cli.mjs install
```

Use this path for harness development and release validation, not for normal
package upgrades.

New projects include the v11 experiments workflow. For an existing project,
review the [upgrade and adoption instructions](/release-notes#440---2026-12-03).

## Optional Telemetry

Builds with telemetry enable it by default outside CI and announce it before
installation and on MCP startup. Disable it during installation with
`cadre-ai install --telemetry off`, or use
`cadre-ai telemetry disable` / `DO_NOT_TRACK=1`. Saved choices survive upgrades
and `--yes`. Timings, sanitized errors, versions, counts, and random IDs help
identify bottlenecks; prompts, files, names, paths, and raw MCP payloads are excluded.
Use `cadre-ai telemetry configure --dsn <DSN>` for your own Sentry destination.
See [configuration](/configuration#optional-telemetry)
for precedence, privacy, delivery limitations, and Sentry-free builds.

import { existsSync, lstatSync, readFileSync, readlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "../src/telemetry/process.js";
import { isVersion } from "../src/updates.js";
import { isRecord, parseJsoncSettings } from "./client-settings.js";
import type { InstallIndex } from "./install-index.js";
import { zedAdapterRoot, zedSettingsPath, zedSkillsRoot } from "./zed.js";

// Older releases had no index. Presence on PATH or a prepared marketplace alone
// is insufficient evidence that a client was actually installed.
function pluginVersion(client: "codex" | "claude", plugin: string): string | undefined {
  const args = client === "codex" ? ["plugin", "list", "--marketplace", "cadre", "--json"] : ["plugin", "list", "--json"];
  const result = spawnSync(client, args, { encoding: "utf8", timeout: 5000, stdio: "pipe" });
  if (result.status !== 0) return;
  const data: unknown = JSON.parse(result.stdout);
  const entries = client === "codex" && isRecord(data) ? data.installed : data;
  if (!Array.isArray(entries)) return;
  for (const item of entries) {
    if (!isRecord(item) || item.enabled !== true || !isVersion(item.version)) continue;
    const matches = client === "codex"
      ? item.pluginId === "cadre@cadre" && item.installed === true && isRecord(item.source) && item.source.path === plugin
      : item.id === "cadre@cadre" && item.scope === "user" && item.readFromFolder === plugin;
    if (matches) return item.version.split("+")[0];
  }
}

function zedVersion(root: string, plugin: string): string | undefined {
  const link = join(zedSkillsRoot(), "cadre-status");
  if (!lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()
    || resolve(dirname(link), readlinkSync(link)) !== join(zedAdapterRoot(root), "cadre-status")) return;
  const settings = parseJsoncSettings(zedSettingsPath(), "Zed settings").root;
  const server = isRecord(settings.context_servers) && settings.context_servers.cadre;
  if (!isRecord(server) || server.enabled === false || !Array.isArray(server.args)
    || server.args.length !== 1 || server.args[0] !== join(plugin, "dist/cadre-mcp.mjs")) return;
  const manifest: unknown = JSON.parse(readFileSync(join(plugin, ".codex-plugin/plugin.json"), "utf8"));
  if (isRecord(manifest) && manifest.name === "cadre" && isVersion(manifest.version)) return manifest.version.split("+")[0];
}

export function legacyInstalls(root: string): InstallIndex {
  const plugin = join(root, "plugins/cadre");
  if (!lstatSync(root, { throwIfNoEntry: false })?.isDirectory()
    || !existsSync(join(plugin, "dist/cadre-mcp.mjs")) || existsSync(join(plugin, "antigravity-skills"))) return {};
  const index: InstallIndex = {};
  for (const client of ["codex", "claude", "zed"] as const) {
    try {
      const version = client === "zed" ? zedVersion(root, plugin) : pluginVersion(client, plugin);
      // No older record of prompt preferences exists. Keep existing rules without adding approvals.
      if (version) index[client] = { installed: true, version, marketplaceRoot: root, promptMcpTools: true };
    } catch { /* An unverifiable integration requires explicit registration. */ }
  }
  return index;
}

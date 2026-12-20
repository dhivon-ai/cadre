import { existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { assertSafeTarget, clientPayload, selectedClients, defaultMarketplaceRoot, optionValue, parseClient, type ClientSelection } from "./cli-options.js";
import { uninstallAntigravity } from "./antigravity.js";
import { loadInstallIndex, recordUninstall } from "./install-index.js";
import { commandExists, runCommand, type ClientName } from "./native-clients.js";
import { removeZedCadreServer } from "./permissions.js";
import { removeZedSkillLinks, zedSettingsPath } from "./zed.js";

const marketplaceName = "cadre";
const pluginId = "cadre@cadre";

interface UninstallOptions {
  selection: ClientSelection;
  marketplaceRoot?: string;
  home?: string;
  dryRun: boolean;
}

function parseUninstallOptions(args: string[]): UninstallOptions {
  const options: UninstallOptions = {
    selection: "all",
    dryRun: false
  };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!;
    if (arg === "--agent" || arg === "--target") {
      options.selection = parseClient(optionValue(args, index, arg));
      index += 1;
    } else if (arg === "--marketplace-root") {
      options.marketplaceRoot = resolve(optionValue(args, index, arg));
      index += 1;
    } else if (arg === "--home") {
      options.home = resolve(optionValue(args, index, arg));
      index += 1;
    } else if (arg === "--scope") {
      if (optionValue(args, index, arg) !== "user") throw new Error("Cadre plugin uninstall supports only --scope user");
      index += 1;
    } else if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--yes" || arg === "-y") continue;
    else throw new Error(`Unknown uninstall option: ${arg}`);
  }
  return options;
}

function ownedMarketplace(root: string): boolean {
  if (!existsSync(root)) return false;
  const catalogs = [
    join(root, ".agents", "plugins", "marketplace.json"),
    join(root, ".claude-plugin", "marketplace.json")
  ];
  return catalogs.every((path) => {
    if (!existsSync(path)) return false;
    try {
      return JSON.parse(readFileSync(path, "utf8")).name === marketplaceName;
    } catch {
      return false;
    }
  });
}

function uninstallClient(client: ClientName, marketplaceRoot: string): void {
  if (client === "codex") {
    runCommand("codex", ["plugin", "remove", pluginId, "--json"]);
    runCommand("codex", ["plugin", "marketplace", "remove", marketplaceName]);
  } else if (client === "claude") {
    runCommand("claude", ["plugin", "uninstall", "--scope", "user", "--yes", pluginId]);
    runCommand("claude", ["plugin", "marketplace", "remove", "--scope", "user", marketplaceName]);
  } else if (client === "antigravity") {
    const { skills, mcp } = uninstallAntigravity(marketplaceRoot);
    if (skills.retained.length) process.stderr.write(`Retained non-Cadre Antigravity skill paths: ${skills.retained.join(", ")}\n`);
    if (mcp.retainedConflict) process.stderr.write("Retained Antigravity mcpServers.cadre because its path changed.\n");
  } else {
    const skills = removeZedSkillLinks(marketplaceRoot);
    const mcpPath = join(marketplaceRoot, "plugins", "cadre", "dist", "cadre-mcp.mjs");
    const settings = removeZedCadreServer(zedSettingsPath(), mcpPath);
    if (skills.retained.length) {
      process.stderr.write(`Retained non-Cadre Zed skill paths: ${skills.retained.join(", ")}\n`);
    }
    if (settings.retainedConflict) {
      process.stderr.write("Retained Zed context_servers.cadre because it no longer matches the Cadre installation.\n");
    }
  }
}

function removeOwnedMarketplaces(root: string): string[] {
  const removed: string[] = [];
  const candidates = [root];
  const parent = dirname(root);
  const prefix = `${basename(root)}.backup-`;
  if (existsSync(parent)) {
    for (const entry of readdirSync(parent)) {
      if (entry.startsWith(prefix)) candidates.push(join(parent, entry));
    }
  }
  for (const candidate of candidates) {
    if (!ownedMarketplace(candidate)) continue;
    rmSync(candidate, { recursive: true, force: true });
    removed.push(candidate);
  }
  return removed;
}

export function runUninstall(args: string[]): number {
  const options = parseUninstallOptions(args);
  if (options.home) process.env.CADRE_HOME = options.home;
  if (options.marketplaceRoot) assertSafeTarget(options.marketplaceRoot);
  const index = loadInstallIndex(!options.dryRun);
  const trackedOnly = options.selection === "all" && Object.keys(index).length > 0;
  const targets = selectedClients(options.selection).filter(client => !trackedOnly || index[client]).map(client => {
    const entry = index[client];
    const root = options.marketplaceRoot ?? entry?.marketplaceRoot ?? defaultMarketplaceRoot();
    if (entry?.installed && root !== entry.marketplaceRoot) {
      throw new Error(`The recorded ${client} marketplace is ${entry.marketplaceRoot}. Omit --marketplace-root to use it.`);
    }
    return { client, root, entry };
  });
  let failed = false;
  for (const { client, root, entry } of targets) {
    if (entry?.installed === false) continue;
    if (options.dryRun) {
      process.stdout.write(`Would uninstall ${clientPayload(client)} from ${client} at user scope\n`);
      continue;
    }
    if ((client === "codex" || client === "claude") && !commandExists(client)) {
      process.stderr.write(`${client} is not available; skipping native removal.\n`);
      if (entry?.installed) failed = true;
      continue;
    }
    try {
      uninstallClient(client, root);
      recordUninstall(client, root);
      process.stdout.write(`Uninstalled Cadre from ${client}.\n`);
    } catch (error) {
      failed = true;
      process.stderr.write(`${error instanceof Error ? error.message : String(error)}; continuing local cleanup.\n`);
    }
  }
  for (const root of new Set(targets.map(target => target.root))) {
    if (options.selection === "all" && !failed) {
      if (options.dryRun) process.stdout.write(`Would remove owned marketplace: ${root}\n`);
      else {
        const removed = removeOwnedMarketplaces(root);
        if (removed.length) process.stdout.write(`Removed ${removed.join(", ")}\n`);
        else process.stdout.write("No owned Cadre marketplace files found to remove.\n");
      }
    } else if (!options.dryRun && existsSync(root)) {
      process.stdout.write(`Retained shared marketplace at ${root} for other clients.\n`);
    }
  }
  return failed ? 1 : 0;
}

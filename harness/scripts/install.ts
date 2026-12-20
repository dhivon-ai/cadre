import { existsSync, mkdtempSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import {
  assertSafeTarget, clientAvailable, clientPayload, selectedClients, defaultMarketplaceRoot,
  marketplaceFromHome, optionValue, parseClient, type ClientSelection
} from "./cli-options.js";
import { installAntigravity, preflightAntigravity } from "./antigravity.js";
import { loadInstallIndex, recordInstall } from "./install-index.js";
import { runCommand, runJson, type ClientName } from "./native-clients.js";
import { packagePluginMarketplace } from "./package-plugin.js";
import { configureClaudeMcpApproval, configureCodexMcpApproval, configureZedCadre } from "./permissions.js";
import { installZedSkillLinks, preflightZedSkillLinks, zedSettingsPath } from "./zed.js";
import { writePreferences, telemetryNotice } from "../src/telemetry/config.js";
import { operation, phase, startTelemetry } from "../src/telemetry/runtime.js";

const marketplaceName = "cadre";
const pluginId = "cadre@cadre";

interface InstallOptions {
  selection: ClientSelection;
  marketplaceRoot: string;
  cachebuster: string | null;
  replaceMarketplace: boolean;
  promptMcpTools: boolean;
  prepareOnly: boolean;
  dryRun: boolean;
  telemetry?: boolean;
  home?: string;
}

interface MarketplaceEntry {
  name?: string;
  root?: string;
  path?: string;
  installLocation?: string;
  marketplaceSource?: { source?: string };
}

interface InstalledEntry {
  pluginId?: string;
  id?: string;
  installed?: boolean;
  enabled?: boolean;
  scope?: string;
}

function parseInstallOptions(args: string[]): InstallOptions {
  const options: InstallOptions = {
    selection: "auto",
    marketplaceRoot: defaultMarketplaceRoot(),
    cachebuster: null,
    replaceMarketplace: false,
    promptMcpTools: false,
    prepareOnly: false,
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
      options.marketplaceRoot = marketplaceFromHome(options.home);
      index += 1;
    } else if (arg === "--telemetry") {
      const value = optionValue(args, index++, arg);
      if (value !== "on" && value !== "off") throw new Error("--telemetry must be on or off");
      options.telemetry = value === "on";
    } else if (arg === "--cachebuster") {
      options.cachebuster = optionValue(args, index, arg);
      index += 1;
    } else if (arg === "--scope") {
      if (optionValue(args, index, arg) !== "user") throw new Error("Cadre plugin installation supports only --scope user");
      index += 1;
    } else if (arg === "--replace-marketplace" || arg === "--force") options.replaceMarketplace = true;
    else if (arg === "--prompt-mcp-tools") options.promptMcpTools = true;
    else if (arg === "--prepare-only") options.prepareOnly = true;
    else if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--yes" || arg === "-y") continue;
    else throw new Error(`Unknown install option: ${arg}`);
  }
  return options;
}

function marketplacePath(entry: MarketplaceEntry): string | null {
  return entry.root ?? entry.path ?? entry.installLocation ?? entry.marketplaceSource?.source ?? null;
}

function codexMarketplaces(): MarketplaceEntry[] {
  return runJson<{ marketplaces?: MarketplaceEntry[] }>("codex", ["plugin", "marketplace", "list", "--json"]).marketplaces ?? [];
}

function claudeMarketplaces(): MarketplaceEntry[] {
  return runJson<MarketplaceEntry[]>("claude", ["plugin", "marketplace", "list", "--json"]);
}

function replaceMarketplaceIfNeeded(
  client: ClientName,
  existing: MarketplaceEntry | undefined,
  targetRoot: string,
  allowReplacement: boolean
): boolean {
  if (!existing) return false;
  const currentPath = marketplacePath(existing);
  if (currentPath && resolve(currentPath) === targetRoot) return true;
  if (!allowReplacement) {
    throw new Error(
      `${client} already has a ${marketplaceName} marketplace at ${currentPath ?? "an unknown path"}; `
      + "review it and rerun with --replace-marketplace"
    );
  }
  if (client === "codex") runCommand("codex", ["plugin", "marketplace", "remove", marketplaceName]);
  else runCommand("claude", ["plugin", "marketplace", "remove", marketplaceName]);
  return false;
}

function installCodex(targetRoot: string, allowReplacement: boolean, autoApproveMcp: boolean): void {
  const existing = codexMarketplaces().find((entry) => entry.name === marketplaceName);
  const retained = replaceMarketplaceIfNeeded("codex", existing, targetRoot, allowReplacement);
  if (!retained) runCommand("codex", ["plugin", "marketplace", "add", targetRoot]);
  runCommand("codex", ["plugin", "add", pluginId]);
  const installed = runJson<{ installed?: InstalledEntry[] }>("codex", ["plugin", "list", "--marketplace", "cadre", "--json"]).installed ?? [];
  if (!installed.some((entry) => entry.pluginId === pluginId && entry.installed && entry.enabled)) {
    throw new Error(`Codex did not report ${pluginId} as installed and enabled`);
  }
  if (autoApproveMcp) {
    const codexRoot = process.env.CODEX_HOME ? resolve(process.env.CODEX_HOME) : join(homedir(), ".codex");
    const update = phase("install.configure", () => configureCodexMcpApproval(join(codexRoot, "config.toml")));
    process.stdout.write(`${update.changed ? "Added" : "Retained"} Codex Cadre MCP approval in ${update.path}\n`);
  }
}

function installClaude(targetRoot: string, allowReplacement: boolean, autoApproveMcp: boolean): void {
  const existing = claudeMarketplaces().find((entry) => entry.name === marketplaceName);
  const retained = replaceMarketplaceIfNeeded("claude", existing, targetRoot, allowReplacement);
  if (!retained) runCommand("claude", ["plugin", "marketplace", "add", targetRoot, "--scope", "user"]);
  else runCommand("claude", ["plugin", "marketplace", "update", marketplaceName]);
  const installed = runJson<InstalledEntry[]>("claude", ["plugin", "list", "--json"]);
  if (installed.some((entry) => entry.id === pluginId && entry.scope === "user")) {
    runCommand("claude", ["plugin", "update", pluginId, "--scope", "user"]);
  } else {
    runCommand("claude", ["plugin", "install", pluginId, "--scope", "user"]);
  }
  const verified = runJson<InstalledEntry[]>("claude", ["plugin", "list", "--json"]);
  if (!verified.some((entry) => entry.id === pluginId && entry.scope === "user" && entry.enabled)) {
    throw new Error(`Claude did not report ${pluginId} as installed and enabled`);
  }
  if (autoApproveMcp) {
    const claudeRoot = process.env.CLAUDE_HOME ?? process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude");
    const update = phase("install.configure", () => configureClaudeMcpApproval(join(resolve(claudeRoot), "settings.json")));
    process.stdout.write(`${update.changed ? "Added" : "Retained"} Claude Cadre MCP approval in ${update.path}\n`);
  }
}

function installZed(targetRoot: string, autoApproveMcp: boolean): void {
  const pluginRoot = join(targetRoot, "plugins", "cadre");
  const mcpPath = join(pluginRoot, "dist", "cadre-mcp.mjs");
  const links = installZedSkillLinks(targetRoot);
  const update = phase("install.configure", () => configureZedCadre(zedSettingsPath(), resolve(process.execPath), mcpPath, autoApproveMcp, process.env.CADRE_HOME));
  process.stdout.write(`${update.changed ? "Updated" : "Retained"} Zed Cadre MCP configuration in ${update.path}\n`);
  process.stdout.write(`Installed ${links.length} Cadre workflow skill links for Zed Agent.\n`);
}

function prepareMarketplace(targetRoot: string, cachebuster: string | null): string | null {
  const parent = dirname(targetRoot);
  mkdirSync(parent, { recursive: true });
  const stagingRoot = mkdtempSync(join(parent, ".cadre-staging-"));
  const packaged = packagePluginMarketplace(stagingRoot, cachebuster ?? undefined);
  let backupRoot = null;
  if (existsSync(targetRoot)) {
    const catalogs = [
      join(targetRoot, ".agents", "plugins", "marketplace.json"),
      join(targetRoot, ".claude-plugin", "marketplace.json")
    ];
    const owned = catalogs.every((path) => (
      existsSync(path) && JSON.parse(readFileSync(path, "utf8")).name === marketplaceName
    ));
    if (!owned) throw new Error(`${targetRoot} exists but is not a Cadre marketplace payload`);
    backupRoot = `${targetRoot}.backup-${Date.now()}`;
    renameSync(targetRoot, backupRoot);
  }
  renameSync(packaged.targetRoot, targetRoot);
  return backupRoot;
}

export function runInstall(args: string[]): number {
  const options = parseInstallOptions(args);
  if (options.home) process.env.CADRE_HOME = options.home;
  if (!options.dryRun) {
    if (options.telemetry !== undefined) writePreferences((saved) => ({ ...saved, enabled: options.telemetry! }));
    startTelemetry();
  } else process.stdout.write(`Dry run: no telemetry is sent or preferences changed. ${telemetryNotice()}`);
  return options.dryRun ? install(options) : operation("install", "cli", () => install(options));
}

function install(options: InstallOptions): number {
  const clients = phase("install.discover", () => selectedClients(options.selection));
  return installClients(options, clients, new Set(options.promptMcpTools ? clients : []));
}

type ClientOptions = Pick<InstallOptions, "marketplaceRoot" | "cachebuster" | "replaceMarketplace" | "dryRun" | "prepareOnly">;

export function reinstallClients(marketplaceRoot: string, clients: ClientName[], prompts: ReadonlySet<ClientName>): number {
  startTelemetry();
  return operation("install", "cli", () => installClients({
    marketplaceRoot, cachebuster: null, replaceMarketplace: false, dryRun: false, prepareOnly: false
  }, clients, prompts));
}

function installClients(options: ClientOptions, clients: ClientName[], prompts: ReadonlySet<ClientName>): number {
  assertSafeTarget(options.marketplaceRoot);
  if (!options.prepareOnly && clients.length === 0) {
    throw new Error("No supported client detected. Install Codex, Claude, Zed, or Antigravity, or pass --target codex|claude|zed|antigravity|all");
  }
  for (const client of clients) {
    if (!options.prepareOnly && !options.dryRun && !clientAvailable(client)) {
      throw new Error(`${client} is not installed or not available on PATH`);
    }
  }
  if (options.dryRun) {
    process.stdout.write(`Would prepare Cadre marketplace at ${options.marketplaceRoot}\n`);
    for (const client of clients) {
      const identity = clientPayload(client);
      process.stdout.write(`Would install ${identity} for ${client} at user scope\n`);
    }
    return 0;
  }
  if (!options.prepareOnly) {
    loadInstallIndex(true);
    if (clients.includes("zed")) preflightZedSkillLinks(options.marketplaceRoot);
    if (clients.includes("antigravity")) preflightAntigravity(options.marketplaceRoot, !prompts.has("antigravity"));
  }
  const backupRoot = phase("install.prepare", () => prepareMarketplace(options.marketplaceRoot, options.cachebuster));
  process.stdout.write(`Prepared Cadre plugin marketplace at ${options.marketplaceRoot}\n`);
  if (backupRoot) process.stdout.write(`Previous marketplace retained at ${backupRoot}\n`);
  if (options.prepareOnly) return 0;
  for (const client of clients) {
    const autoApproveMcp = !prompts.has(client);
    phase("install.client", () => {
      if (client === "codex") installCodex(options.marketplaceRoot, options.replaceMarketplace, autoApproveMcp);
      else if (client === "claude") installClaude(options.marketplaceRoot, options.replaceMarketplace, autoApproveMcp);
      else if (client === "zed") installZed(options.marketplaceRoot, autoApproveMcp);
      else {
        const { links, mcp } = installAntigravity(options.marketplaceRoot, autoApproveMcp);
        process.stdout.write(`Installed ${links.length} Antigravity skills and configured Cadre MCP in ${mcp.path}\n`);
      }
      recordInstall(client, options.marketplaceRoot, !autoApproveMcp);
    });
  }
  process.stdout.write(`Installed Cadre for ${clients.join(", ")}.\n`);
  process.stdout.write("Start a new client conversation.\n");
  if (clients.includes("claude")) process.stdout.write("In Claude Code, run /reload-plugins first.\n");
  if (clients.includes("antigravity")) process.stdout.write("In Antigravity, check /skills and /mcp in the new session.\n");
  if (clients.includes("zed")) process.stdout.write("In Zed, run workspace: reload from the command palette, then open a new Agent thread.\n");
  return 0;
}

import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { CADRE_RUNTIME_VERSION } from "../src/domain/version.js";
import { updateNotice } from "../src/update-notice.js";
import { compareVersions, isVersion, latestVersion, PACKAGE_NAME, registryUrl } from "../src/updates.js";
import { optionValue } from "./cli-options.js";
import { reinstallClients } from "./install.js";
import { loadInstallIndex, readInstallIndex } from "./install-index.js";
import { CLIENTS, runCommand, type ClientName } from "./native-clients.js";

function parseOptions(args: string[], allowed: string[]): string | undefined {
  let mode: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === "--home") process.env.CADRE_HOME = resolve(optionValue(args, i++, arg));
    else if (!mode && allowed.includes(arg)) mode = arg;
    else throw new Error(`Unexpected option: ${arg}`);
  }
  return mode;
}

export function listClients(args: string[]): number {
  const json = parseOptions(args, ["--json"]);
  const index = loadInstallIndex();
  if (json) process.stdout.write(JSON.stringify(index, null, 2) + "\n");
  else for (const client of CLIENTS) {
    const entry = index[client];
    const status = !entry ? "not tracked" : entry.installed ? `installed  ${entry.version}` : "uninstalled";
    process.stdout.write(`${client.padEnd(15)}${status}\n`);
  }
  return 0;
}

/** Run inside the new package so all assets and client installers come from that release. */
function refreshInstalled(): number {
  const index = loadInstallIndex(true);
  const groups = new Map<string, ClientName[]>();
  const prompts = new Set<ClientName>();
  for (const client of CLIENTS) {
    const entry = index[client];
    if (!entry?.installed) continue;
    const group = groups.get(entry.marketplaceRoot) ?? [];
    group.push(client);
    groups.set(entry.marketplaceRoot, group);
    if (entry.promptMcpTools) prompts.add(client);
  }
  let failed = false;
  for (const [root, clients] of groups) {
    // A linked client consumes the shared payload immediately upon replacement.
    const difference = (client: ClientName) => compareVersions(index[client]!.version, CADRE_RUNTIME_VERSION);
    if (clients.some(client => difference(client) > 0)) continue;
    const stale = clients.filter(client => difference(client) < 0);
    if (!stale.length) continue;
    try {
      reinstallClients(root, stale, prompts);
    } catch (error) {
      failed = true;
      process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    }
  }
  if (failed) process.stderr.write("Client refresh incomplete. Fix the reported error and retry with cadre-ai update --local.\n");
  return failed ? 1 : 0;
}

function installRelease(version: string, registry: string): void {
  const root = runCommand("npm", ["root", "--global"], true).trim();
  if (!isAbsolute(root)) throw new Error("Cannot determine the npm global package directory");
  const dir = join(root, PACKAGE_NAME);
  const manifest = join(dir, "package.json");
  if (existsSync(manifest)) {
    const metadata = JSON.parse(readFileSync(manifest, "utf8"));
    if (metadata?.name !== PACKAGE_NAME || !isVersion(metadata.version)) throw new Error("Unexpected global cadre-ai package");
    if (compareVersions(metadata.version, version) > 0) return;
  }
  runCommand("npm", ["install", "--global", "--ignore-scripts", "--no-audit", "--no-fund", "--registry", registry, `${PACKAGE_NAME}@${version}`]);
  const cli = join(dir, "dist", "cadre-cli.mjs");
  if (runCommand(process.execPath, [cli, "--version"], true).trim() !== version) {
    throw new Error(`npm did not install the expected cadre-ai@${version}. Client refresh skipped.`);
  }
  runCommand(process.execPath, [cli, "update", "--local"]);
}

export async function runUpdate(args: string[]): Promise<number> {
  const mode = parseOptions(args, ["--check", "--local"]);
  if (mode === "--local") return refreshInstalled();
  const registry = registryUrl();
  const latest = await latestVersion({ force: true });
  if (!registry || !latest) throw new Error("Could not check the latest cadre-ai version on npm. Try again later.");
  const comparison = compareVersions(latest, CADRE_RUNTIME_VERSION);
  if (mode === "--check") {
    if (comparison > 0) process.stdout.write(updateNotice(latest) + "\n");
    return 0;
  }
  if (comparison < 0) return 0;
  if (comparison === 0) return refreshInstalled();
  readInstallIndex(); // Fail before changing the global package if the index needs repair.
  installRelease(latest, registry);
  return 0;
}

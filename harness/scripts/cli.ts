import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { notifyIfNewer } from "../src/update-notice.js";
import { listClients, runUpdate } from "./update.js";
import { runInstall } from "./install.js";
import { runUninstall } from "./uninstall.js";
import { TEMPLATE_IDS, templateCatalog } from "../src/domain/templates.js";
import { CADRE_RUNTIME_VERSION } from "../src/domain/version.js";
import { runTelemetryCommand } from "./telemetry-cli.js";
import { telemetryNotice } from "../src/telemetry/config.js";
import { operation, startTelemetry, flushTelemetry, stopTelemetry } from "../src/telemetry/runtime.js";

function usage(): string {
  return [
    "Cadre CLI",
    "",
    "Usage:",
    "  cadre-ai install [--target auto|codex|claude|zed|antigravity|all] [--scope user] [--dry-run] [--replace-marketplace] [--telemetry on|off]",
    "  cadre-ai uninstall [--target codex|claude|zed|antigravity|all] [--scope user] [--dry-run]",
    "  cadre-ai list [--json] [--home PATH]",
    "  cadre-ai update [--check | --local] [--home PATH]",
    "  cadre-ai doctor",
    "  cadre-ai telemetry status|enable|disable",
    "  cadre-ai telemetry configure --dsn <DSN>|--default-dsn",
    "  cadre-ai --version",
    "  cadre-ai help",
    "",
    "Update checks run daily during use. Set CADRE_UPDATE_CHECK=0 to disable them.",
    "Use update --check to check npm or update --local to refresh older clients offline.",
    "Telemetry-capable builds default ON: timings, sanitized errors, versions, counts and random IDs.",
    "No source, prompts, file contents, names, paths or raw MCP data are sent.",
    "Disable: cadre-ai telemetry disable, CADRE_TELEMETRY=0, or DO_NOT_TRACK=1.",
    "Builds without CADRE_BUILD_SENTRY_DSN omit Sentry; runtime settings cannot enable it.",
    "Own Sentry: CADRE_SENTRY_DSN or telemetry configure --dsn <DSN>.",
    "Preferences: ${CADRE_HOME:-~/.cadre}/telemetry.json. CI defaults OFF.",
    "Details: https://cadre.dhivon.ai/configuration/#optional-telemetry"
  ].join("\n");
}

function packageRoot(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), "..");
}

function runDoctor(): number {
  const root = packageRoot();
  const required = [
    "dist/cadre-cli.mjs",
    "dist/cadre-mcp.mjs",
    ".codex-plugin/plugin.json",
    ".claude-plugin/plugin.json",
    "skills",
    "templates"
  ];
  const missing = required.filter((entry) => !existsSync(join(root, entry)));
  const packageJson = join(root, "package.json");
  let identity = `cadre-ai@${CADRE_RUNTIME_VERSION}`;
  if (existsSync(packageJson)) {
    const metadata = JSON.parse(readFileSync(packageJson, "utf8")) as { name?: string; version?: string };
    identity = `${metadata.name ?? "cadre-ai"}@${metadata.version ?? CADRE_RUNTIME_VERSION}`;
  }
  process.stdout.write(`${identity}\npackage root: ${root}\n`);
  if (missing.length) {
    process.stderr.write(`Missing packaged runtime assets: ${missing.join(", ")}\n`);
    return 1;
  }
  try {
    const templates = templateCatalog();
    process.stdout.write(`template catalog: ${templates.length}/${TEMPLATE_IDS.length} required templates\n`);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
  process.stdout.write("self-contained runtime: ok\n");
  process.stdout.write(telemetryNotice());
  return 0;
}

export async function runCli(args: string[]): Promise<number> {
  const command = args[0] ?? "help";
  if (command === "update") return runUpdate(args.slice(1));
  if (command === "list") return listClients(args.slice(1));
  if (command === "install") return runInstall(args.slice(1));
  if (command === "uninstall" || command === "remove") {
    if (args.includes("--dry-run")) return runUninstall(args.slice(1));
    startTelemetry();
    return operation("uninstall", "cli", () => runUninstall(args.slice(1)));
  }
  if (command === "telemetry") return runTelemetryCommand(args.slice(1));
  if (command === "doctor") return runDoctor();
  if (command === "--version" || command === "-v" || command === "version") {
    process.stdout.write(`${CADRE_RUNTIME_VERSION}\n`);
    return 0;
  }
  if (command === "help" || command === "--help" || command === "-h") {
    process.stdout.write(`${usage()}\n`);
    return 0;
  }
  process.stderr.write(`${usage()}\n`);
  return 1;
}

try {
  const args = process.argv.slice(2);
  process.exitCode = await runCli(args);
  if (process.exitCode === 0 && (args[0] === "doctor" || args[0] === "list" && !args.includes("--json")
    || args[0] === "install" && !args.includes("--dry-run") && !args.includes("--prepare-only"))) {
    await notifyIfNewer();
  }
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
await flushTelemetry();
stopTelemetry();

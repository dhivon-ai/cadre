import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync, cpSync, existsSync, lstatSync, symlinkSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { parse as parseJsonc } from "jsonc-parser/lib/esm/main.js";
import { TEMPLATE_IDS, TEMPLATE_SET_VERSION, templateCatalog } from "../src/domain/templates.js";
import { CADRE_MCP_TOOL_NAMES } from "../src/mcp/tool-names.js";
import { CADRE_RUNTIME_VERSION } from "../src/domain/version.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "dist", "cadre-cli.mjs");

function installFakeClient(bin: string, name: "codex" | "claude" | "zed" | "agy", log: string): void {
  const file = join(bin, name);
  const source = `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2).join(" ");
fs.appendFileSync(${JSON.stringify(log)}, ${JSON.stringify(name + " ")} + args + "\\n");
if (args === "plugin marketplace list --json") {
  process.stdout.write(${JSON.stringify(name === "codex" ? '{"marketplaces":[]}' : "[]")});
} else if (args === "plugin list --json" || args === "plugin list --marketplace cadre --json") {
  process.stdout.write(${JSON.stringify(name === "codex"
    ? '{"installed":[{"pluginId":"cadre@cadre","installed":true,"enabled":true}]}'
    : '[{"id":"cadre@cadre","scope":"user","enabled":true}]')});
}
`;
  writeFileSync(file, source);
  chmodSync(file, 0o755);
}

function cliEnv(home: string, bin: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    CADRE_HOME: join(home, ".cadre"),
    CODEX_HOME: join(home, ".codex"),
    CLAUDE_HOME: join(home, ".claude"),
    PATH: `${bin}:${process.env.PATH ?? ""}`
  };
}

function runCli(args: string[], env = process.env) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd: root,
    env,
    encoding: "utf8",
    timeout: 10_000
  });
}

test("global CLI exposes publish identity and self-contained runtime diagnostics", () => {
  const version = runCli(["--version"]);
  assert.equal(version.status, 0, version.stderr);
  assert.equal(version.stdout.trim(), CADRE_RUNTIME_VERSION);

  const doctor = runCli(["doctor"]);
  assert.equal(doctor.status, 0, doctor.stderr);
  assert.ok(doctor.stdout.includes(`cadre-ai@${CADRE_RUNTIME_VERSION}`));
  assert.match(doctor.stdout, new RegExp(`template catalog: ${TEMPLATE_IDS.length}/${TEMPLATE_IDS.length}`));
  assert.match(doctor.stdout, /self-contained runtime: ok/);

  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  assert.deepEqual(manifest.bin, { "cadre-ai": "dist/cadre-cli.mjs" });
  assert.equal(manifest.dependencies, undefined);
  assert.equal(manifest.license, "Apache-2.0");
  assert.equal(manifest.author.name, "Dhivon AI");
});

test("npm package carries every workflow and immutable template asset", () => {
  const packed = spawnSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
    cwd: root,
    encoding: "utf8",
    timeout: 10_000
  });
  assert.equal(packed.status, 0, packed.stderr || packed.stdout);
  const reports = JSON.parse(packed.stdout) as Array<{ files?: Array<{ path?: string }> }>;
  const files = new Set(reports[0]?.files?.map((entry) => entry.path) ?? []);

  for (const path of [
    "dist/cadre-cli.mjs", "dist/cadre-mcp.mjs", ".codex-plugin/plugin.json",
    ".claude-plugin/plugin.json", ".mcp.codex.json", ".mcp.json",
    "CHANGELOG.md", "LICENSE", "NOTICE", "skills/start/references/bounded-work.md",
    "agents/cadre-phase-worker.md", "agents/cadre-task-worker.md",
    `templates/${TEMPLATE_SET_VERSION}/init/wisps/.gitkeep`
  ]) {
    assert.ok(files.has(path), `npm package is missing ${path}`);
  }
  assert.equal([...files].some(path => path?.startsWith("skills/quick/")), false);
  for (const skill of [
    "create", "track", "implement", "review", "revise",
    "refresh", "revert", "status", "wisp", "start"
  ]) {
    assert.ok(files.has(`skills/${skill}/SKILL.md`), `npm package is missing the ${skill} workflow`);
  }
  assert.ok([...files].filter((path): path is string => typeof path === "string" && path.startsWith("templates/")).every(path => path.startsWith(`templates/${TEMPLATE_SET_VERSION}/`)), "historical template sets must not ship");
  for (const template of templateCatalog()) {
    const path = `templates/${TEMPLATE_SET_VERSION}/${template.relativePath}`;
    assert.ok(files.has(path), `npm package is missing template ${template.id} at ${path}`);
  }
});

test("doctor and installer reject an incomplete immutable template catalog", () => {
  const packageRoot = mkdtempSync(join(tmpdir(), "cadre-broken-package-"));
  for (const entry of ["dist", ".codex-plugin", ".claude-plugin", "skills", "templates"]) {
    cpSync(join(root, entry), join(packageRoot, entry), { recursive: true });
  }
  unlinkSync(join(packageRoot, "templates", TEMPLATE_SET_VERSION, "init", "gitignore.template"));

  const doctor = spawnSync(process.execPath, [join(packageRoot, "dist", "cadre-cli.mjs"), "doctor"], {
    cwd: packageRoot,
    encoding: "utf8",
    timeout: 10_000
  });
  assert.equal(doctor.status, 1, doctor.stderr || doctor.stdout);
  assert.match(doctor.stderr, /missing project\/gitignore/);

  const marketplace = join(packageRoot, "marketplaces", "cadre");
  const install = spawnSync(process.execPath, [
    join(packageRoot, "dist", "cadre-cli.mjs"), "install", "--target", "all", "--prepare-only",
    "--marketplace-root", marketplace
  ], {
    cwd: packageRoot,
    encoding: "utf8",
    timeout: 10_000
  });
  assert.equal(install.status, 1, install.stderr || install.stdout);
  assert.match(install.stderr, /missing project\/gitignore/);
  assert.equal(existsSync(marketplace), false);
});

test("global CLI installs and uninstalls Codex, Claude, Zed and Antigravity from packaged assets", () => {
  const home = mkdtempSync(join(tmpdir(), "cadre-global-cli-"));
  const bin = join(home, "bin");
  const log = join(home, "client-commands.log");
  mkdirSync(bin, { recursive: true });
  installFakeClient(bin, "codex", log);
  installFakeClient(bin, "claude", log);
  installFakeClient(bin, "zed", log);
  installFakeClient(bin, "agy", log);
  const environment = cliEnv(home, bin);
  const cadreHome = join(home, ".cadre");
  const marketplace = join(cadreHome, "marketplaces", "cadre");
  const zedSettings = join(home, ".config", "zed", "settings.json");
  mkdirSync(dirname(zedSettings), { recursive: true });
  const obsoleteTools = ["archive_batch_candidate", "archive_batch_record", "setup_record_commit", "setup_record_git_initialized"];
  const oldApprovals = Object.fromEntries(obsoleteTools.map(name => [`mcp:cadre:${name}`, {default: "allow"}]));
  writeFileSync(zedSettings, "// Preserve this comment\n" + JSON.stringify({
    theme: "One Dark", agent: {tool_permissions: {tools: oldApprovals}}
  }, null, 2));
  const obsolete = join(home, ".agents/skills/cadre-archive");
  mkdirSync(dirname(obsolete), {recursive: true});
  symlinkSync(join(marketplace, "plugins/cadre/zed-skills/cadre-archive"), obsolete, "dir");

  const oldQuick = join(home, ".agents/skills/cadre-quick");
  symlinkSync(join(marketplace, "plugins/cadre/zed-skills/cadre-quick"), oldQuick, "dir");
  const install = runCli([
    "install", "--target", "all", "--home", cadreHome, "--cachebuster", "global-test"
  ], environment);
  assert.equal(install.status, 0, install.stderr || install.stdout);
  const plugin = join(marketplace, "plugins", "cadre");
  const agyConfig = join(home, ".gemini/config/mcp_config.json");
  const agySkills = join(home, ".gemini/config/skills");
  assert.deepEqual(JSON.parse(readFileSync(agyConfig, "utf8")).mcpServers.cadre.args, [join(plugin, "dist/cadre-mcp.mjs")]);
  assert.ok(existsSync(join(agySkills, "cadre-start/SKILL.md")));
  const index = JSON.parse(runCli(["list", "--json"], environment).stdout);
  assert.deepEqual(Object.keys(index), ["codex", "claude", "zed", "antigravity"]);
  assert.equal(index.antigravity.installed, true);
  // All four clients consume this shared payload. Preserve legal notices byte-for-byte.
  for (const file of ["LICENSE", "NOTICE"]) {
    assert.deepEqual(readFileSync(join(plugin, file)), readFileSync(join(root, file)));
    assert.deepEqual(readFileSync(join(root, file)), readFileSync(join(root, "..", file)));
  }
  assert.deepEqual(
    readFileSync(join(plugin, "NOTICE"), "utf8").split("\n").filter(line => line.startsWith("Copyright")),
    ["Copyright 2026 Dhivon AI"]
  );
  const claudeManifest = JSON.parse(readFileSync(join(plugin, ".claude-plugin/plugin.json"), "utf8"));
  const codexManifest = JSON.parse(readFileSync(join(plugin, ".codex-plugin/plugin.json"), "utf8"));
  assert.equal(claudeManifest.license, "Apache-2.0");
  assert.equal(claudeManifest.author.name, "Dhivon AI");
  assert.equal(codexManifest.interface.developerName, "Dhivon AI");
  assert.throws(() => lstatSync(obsolete), /ENOENT/);
  assert.equal(existsSync(join(plugin, "skills/archive")), false);
  assert.ok(existsSync(join(plugin, "dist", "cadre-mcp.mjs")));
  assert.equal(existsSync(join(plugin, "dist", "cadre-cli.mjs")), false);
  assert.ok(existsSync(join(plugin, "skills", "create", "SKILL.md")));
  assert.ok(existsSync(join(home, ".codex", "config.toml")));
  assert.ok(existsSync(join(home, ".claude", "settings.json")));
  for (const workflow of [
    "create", "track", "implement", "review", "revise",
    "refresh", "revert", "status", "wisp", "start"
  ]) {
    const adapter = join(plugin, "zed-skills", `cadre-${workflow}`, "SKILL.md");
    const link = join(home, ".agents", "skills", `cadre-${workflow}`);
    assert.match(readFileSync(adapter, "utf8"), new RegExp(`^name: cadre-${workflow}$`, "m"));
    assert.match(readFileSync(adapter, "utf8"), /contentMode: "text"/);
    assert.match(readFileSync(adapter, "utf8"), /use the terminal to inspect and author the exact expected files beneath the returned `stagePath`/);
    assert.match(readFileSync(adapter, "utf8"), /quoted heredoc or a structured file-writing script/);
    assert.match(readFileSync(adapter, "utf8"), /required combined approval before promotion/);
    assert.match(readFileSync(adapter, "utf8"), /does not authorize editing approved recovery journals or canonical state/);
    assert.ok(existsSync(join(link, "SKILL.md")));
    assert.equal(realpathSync(join(link, "SKILL.md")), realpathSync(adapter));
  }
  // Exercise the actual packaged paths, including Zed's global symlink layout.
  // Reference paths are relative to their owning SKILL.md, not the reference file.
  for (const skillsRoot of [
    join(plugin, "skills"), join(plugin, "zed-skills"), join(home, ".agents/skills"),
    join(plugin, "antigravity-skills"), agySkills
  ]) {
    const prefix = skillsRoot === join(plugin, "skills") ? "" : "cadre-";
    assert.throws(() => lstatSync(join(skillsRoot, `${prefix}quick`)), /ENOENT/);
    const start = join(skillsRoot, `${prefix}start`);
    const instructions = readFileSync(join(start, "SKILL.md"), "utf8");
    assert.match(instructions, /\(references\/bounded-work\.md\)/);
    assert.doesNotMatch(instructions, /Quick skill directory|cadre-quick|deprecation notice/i);
    assert.match(instructions, /simple track.*omit `design\.md`/i);
    assert.match(instructions, /complex track.*include `design\.md`/i);
    assert.match(readFileSync(join(start, "references/bounded-work.md"), "utf8"), /begin_quick/);
    for (const workflow of ["implement", "review"]) {
      const packaged = readFileSync(join(skillsRoot, `${prefix}${workflow}`, "SKILL.md"), "utf8");
      // Packaging retains the self-contained workflow; host adaptation only adds its compatibility header.
      const source = readFileSync(join(root, "skills", workflow, "SKILL.md"), "utf8");
      const content = source.slice(source.indexOf("# Cadre"));
      assert.ok(packaged.includes(content));
      assert.equal(existsSync(join(skillsRoot, `${prefix}${workflow}`, "references/autonomous-review.md")), false);
    }
  }
  const zedBody = readFileSync(zedSettings, "utf8");
  for (const key of Object.keys(oldApprovals)) assert.ok(!zedBody.includes(key));
  assert.match(zedBody, /\/\/ Preserve this comment/);
  assert.match(zedBody, /"theme": "One Dark"/);
  assert.match(zedBody, new RegExp(join(plugin, "dist", "cadre-mcp.mjs").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  for (const tool of CADRE_MCP_TOOL_NAMES) {
    assert.match(zedBody, new RegExp(`"mcp:cadre:${tool}"`));
  }

  // Uninstall also removes a retired owned link left by an older installation.
  symlinkSync(join(plugin, "zed-skills/cadre-archive"), obsolete, "dir");
  symlinkSync(join(plugin, "zed-skills/cadre-quick"), oldQuick, "dir");
  const oldSettings = parseJsonc(zedBody);
  oldSettings.agent.tool_permissions.tools["mcp:cadre:archive_batch_candidate"] = {default: "allow"};
  writeFileSync(zedSettings, JSON.stringify(oldSettings));
  const uninstall = runCli(["uninstall", "--target", "all", "--home", cadreHome], environment);
  assert.throws(() => lstatSync(obsolete), /ENOENT/);
  assert.equal(uninstall.status, 0, uninstall.stderr || uninstall.stdout);
  assert.equal(existsSync(marketplace), false);
  for (const name of ["cadre-create", "cadre-start", "cadre-quick"]) {
    assert.throws(() => lstatSync(join(home, ".agents", "skills", name)), /ENOENT/);
  }
  assert.equal(JSON.parse(readFileSync(agyConfig, "utf8")).mcpServers.cadre, undefined);
  assert.throws(() => lstatSync(join(agySkills, "cadre-start")), /ENOENT/);
  assert.equal(JSON.parse(runCli(["list", "--json"], environment).stdout).antigravity.installed, false);
  const retainedZedBody = readFileSync(zedSettings, "utf8");
  assert.doesNotMatch(retainedZedBody, /archive_batch_candidate/);
  const retainedZed = parseJsonc(retainedZedBody) as { context_servers?: { cadre?: unknown } };
  assert.equal(retainedZed.context_servers?.cadre, undefined);
  assert.match(retainedZedBody, /"mcp:cadre:project_status"/);

  const commands = readFileSync(log, "utf8");
  assert.match(commands, /codex plugin marketplace add/);
  assert.match(commands, /codex plugin add cadre@cadre/);
  assert.match(commands, /claude plugin marketplace add/);
  assert.match(commands, /codex plugin remove cadre@cadre --json/);
  assert.match(commands, /claude plugin uninstall --scope user --yes cadre@cadre/);
});

test("global CLI dry runs do not create marketplace state", () => {
  const home = mkdtempSync(join(tmpdir(), "cadre-global-dry-run-"));
  const bin = join(home, "bin");
  mkdirSync(bin, { recursive: true });
  installFakeClient(bin, "codex", join(home, "commands.log"));
  const cadreHome = join(home, ".cadre");

  const result = runCli(["install", "--dry-run", "--home", cadreHome], cliEnv(home, bin));
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Would prepare Cadre marketplace/);
  assert.equal(existsSync(cadreHome), false);
});

test("global CLI auto-detects Zed as a supported client", () => {
  const home = mkdtempSync(join(tmpdir(), "cadre-zed-auto-"));
  const bin = join(home, "bin");
  mkdirSync(bin, { recursive: true });
  installFakeClient(bin, "zed", join(home, "commands.log"));
  const cadreHome = join(home, ".cadre");

  const result = runCli(["install", "--dry-run", "--home", cadreHome], cliEnv(home, bin));
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Would install Cadre skills and MCP server for zed at user scope/);
  assert.equal(existsSync(cadreHome), false);
});

test("Zed-only uninstall retains the shared marketplace and removes only owned integration paths", () => {
  const home = mkdtempSync(join(tmpdir(), "cadre-zed-only-"));
  const bin = join(home, "bin");
  mkdirSync(bin, { recursive: true });
  installFakeClient(bin, "zed", join(home, "commands.log"));
  const environment = cliEnv(home, bin);
  const cadreHome = join(home, ".cadre");
  const marketplace = join(cadreHome, "marketplaces", "cadre");

  const install = runCli(["install", "--target", "zed", "--home", cadreHome], environment);
  assert.equal(install.status, 0, install.stderr || install.stdout);
  assert.ok(existsSync(join(home, ".agents", "skills", "cadre-status", "SKILL.md")));

  const uninstall = runCli(["uninstall", "--target", "zed", "--home", cadreHome], environment);
  assert.equal(uninstall.status, 0, uninstall.stderr || uninstall.stdout);
  assert.ok(existsSync(marketplace));
  assert.equal(existsSync(join(home, ".agents", "skills", "cadre-status")), false);
  const settings = parseJsonc(readFileSync(join(home, ".config", "zed", "settings.json"), "utf8")) as {
    context_servers?: { cadre?: unknown };
    agent?: { tool_permissions?: { tools?: Record<string, unknown> } };
  };
  assert.equal(settings.context_servers?.cadre, undefined);
  assert.ok(settings.agent?.tool_permissions?.tools?.["mcp:cadre:project_status"]);
});

test("Zed install fails before packaging when a skill destination is not Cadre-owned", () => {
  const home = mkdtempSync(join(tmpdir(), "cadre-zed-conflict-"));
  const bin = join(home, "bin");
  mkdirSync(bin, { recursive: true });
  installFakeClient(bin, "zed", join(home, "commands.log"));
  const conflictingSkill = join(home, ".agents", "skills", "cadre-create");
  mkdirSync(conflictingSkill, { recursive: true });
  writeFileSync(join(conflictingSkill, "SKILL.md"), "user owned\n");
  const cadreHome = join(home, ".cadre");

  const install = runCli(
    ["install", "--target", "zed", "--home", cadreHome],
    cliEnv(home, bin)
  );
  assert.equal(install.status, 1, install.stderr || install.stdout);
  assert.match(install.stderr, /is not owned by Cadre/);
  assert.equal(existsSync(cadreHome), false);
  assert.equal(readFileSync(join(conflictingSkill, "SKILL.md"), "utf8"), "user owned\n");
});

test("Zed refresh retirement retains user-owned archive skills and custom permissions", () => {
  const home = mkdtempSync(join(tmpdir(), "cadre-retired-owned-")), bin = join(home, "bin"), cadreHome = join(home, ".cadre");
  mkdirSync(bin, {recursive: true}); installFakeClient(bin, "zed", join(home, "commands.log"));
  const skill = join(home, ".agents/skills/cadre-archive/SKILL.md"), settings = join(home, ".config/zed/settings.json");
  mkdirSync(dirname(skill), {recursive: true}); writeFileSync(skill, "User-owned archive workflow\n");
  mkdirSync(dirname(settings), {recursive: true});
  const custom = {default: "allow", always_confirm: ["custom policy"]};
  writeFileSync(settings, JSON.stringify({theme: "Custom", agent: {tool_permissions: {tools: {"mcp:cadre:archive_batch_candidate": custom}}}}));
  const env = cliEnv(home, bin);
  const result = runCli(["install", "--target", "zed", "--home", cadreHome], env);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(readFileSync(skill, "utf8"), "User-owned archive workflow\n");
  assert.deepEqual(parseJsonc(readFileSync(settings, "utf8")).agent.tool_permissions.tools["mcp:cadre:archive_batch_candidate"], custom);
  const removed = runCli(["uninstall", "--target", "zed", "--home", cadreHome], env);
  assert.equal(removed.status, 0, removed.stderr || removed.stdout);
  assert.equal(readFileSync(skill, "utf8"), "User-owned archive workflow\n");
  assert.deepEqual(parseJsonc(readFileSync(settings, "utf8")).agent.tool_permissions.tools["mcp:cadre:archive_batch_candidate"], custom);
});

test("first update adopts only verified pre-index clients and honors later removals", (t) => {
  const home = mkdtempSync(join(tmpdir(), "cadre-migrate-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const bin = join(home, "bin"), state = join(home, ".cadre"), env = cliEnv(home, bin);
  const root = join(state, "marketplaces/cadre"), plugin = join(root, "plugins/cadre");
  mkdirSync(bin);
  const log = join(home, "commands.log");
  installFakeClient(bin, "zed", log);
  installFakeClient(bin, "agy", log);
  const setup = runCli(["install", "--target", "zed", "--prompt-mcp-tools"], env);
  assert.equal(setup.status, 0, setup.stderr);
  // Recreate a previous marketplace that had no index or Antigravity adapters.
  unlinkSync(join(state, "installs.json"));
  rmSync(join(plugin, "antigravity-skills"), { recursive: true });
  writeFileSync(join(plugin, ".codex-plugin/plugin.json"), JSON.stringify({ name: "cadre", version: "4.0.0+codex.local" }));
  const codex = { pluginId: "cadre@cadre", installed: true, enabled: true, version: "4.0.0+codex.local", source: { path: plugin } };
  const claude = { id: "cadre@cadre", scope: "user", enabled: true, version: "4.0.0+claude.local", readFromFolder: plugin };
  function report(client: string, output: unknown) {
    writeFileSync(join(bin, client), `#!/usr/bin/env node\nconsole.log(${JSON.stringify(JSON.stringify(output))});\n`, { mode: 0o755 });
  }
  report("codex", { installed: [{ ...codex, enabled: false }] });
  report("claude", [{ ...claude, readFromFolder: home }]);
  const list = () => JSON.parse(runCli(["list", "--json"], env).stdout);
  assert.deepEqual(Object.keys(list()), ["zed"]);
  report("codex", { installed: [codex] });
  report("claude", [claude]);
  const legacy = list();
  assert.deepEqual(Object.keys(legacy), ["codex", "claude", "zed"]);
  assert.equal(legacy.codex.version, "4.0.0");
  assert.equal(legacy.claude.promptMcpTools, true);
  assert.equal(existsSync(join(state, "installs.json")), false);
  const remove = runCli(["uninstall", "--target", "claude"], env);
  assert.equal(remove.status, 0, remove.stderr);
  assert.equal(list().claude.installed, false);
  installFakeClient(bin, "codex", log);
  const refresh = runCli(["update", "--local"], env);
  assert.equal(refresh.status, 0, refresh.stderr);
  assert.match(refresh.stdout, /Installed Cadre for codex, zed/);
  assert.equal(list().zed.version, CADRE_RUNTIME_VERSION);
  assert.equal(list().codex.version, CADRE_RUNTIME_VERSION);
  assert.equal(list().claude.installed, false);
  assert.equal(list().antigravity, undefined);
  assert.equal(existsSync(join(home, ".codex/config.toml")), false);
  assert.equal(existsSync(join(home, ".gemini/config/mcp_config.json")), false);
});

test("offline update keeps newer shared payloads and retries failed custom installations", (t) => {
  const home = mkdtempSync(join(tmpdir(), "cadre-retry-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const bin = join(home, "bin"), env = cliEnv(home, bin), state = join(home, "custom");
  mkdirSync(bin);
  const log = join(home, "commands.log");
  installFakeClient(bin, "agy", log);
  installFakeClient(bin, "zed", log);
  const custom = join(home, "payload/cadre");
  const install = runCli(["install", "--home", state, "--target", "antigravity", "--marketplace-root", custom], env);
  assert.equal(install.status, 0, install.stderr);
  const file = join(state, "installs.json"), index = JSON.parse(readFileSync(file, "utf8"));
  index.antigravity.version = "1.0.0";
  index.zed = { ...index.antigravity, version: "99.0.0" };
  writeFileSync(file, JSON.stringify(index));
  const refresh = () => runCli(["update", "--home", state, "--local"], env);
  assert.equal(refresh().stdout, "");
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), index);
  index.zed.installed = false;
  writeFileSync(file, JSON.stringify(index));
  const conflict = join(home, ".gemini/config/skills/cadre-start");
  unlinkSync(conflict);
  mkdirSync(conflict);
  const failed = refresh();
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /retry with cadre-ai update --local/);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), index);
  rmSync(conflict, { recursive: true });
  const retried = refresh();
  assert.equal(retried.status, 0, retried.stderr);
  assert.equal(JSON.parse(readFileSync(file, "utf8")).antigravity.version, CADRE_RUNTIME_VERSION);
  assert.ok(realpathSync(conflict).startsWith(realpathSync(custom)));
  assert.equal(existsSync(join(home, ".cadre")), false);
  installFakeClient(bin, "codex", log);
  installFakeClient(bin, "claude", log);
  const remove = runCli(["uninstall", "--target", "all", "--home", state], env);
  assert.equal(remove.status, 0, remove.stderr);
  assert.equal(existsSync(custom), false);
  assert.equal(existsSync(log), false, "untracked native plugins must remain untouched");
});

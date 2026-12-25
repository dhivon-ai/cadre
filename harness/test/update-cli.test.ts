import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { build } from "esbuild";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { CADRE_RUNTIME_VERSION } from "../src/domain/version.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const run = promisify(execFile);

// Build an older CLI in isolation, keeping the checked-in release and dist intact.
async function previousRelease(dir: string): Promise<string> {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  for (const path of pkg.files as string[]) {
    if (path !== "dist/") cpSync(join(root, path), join(dir, path), { recursive: true });
  }
  const outfile = join(dir, "dist/cadre-cli.mjs");
  await build({
    entryPoints: [join(root, "scripts/cli.ts")], platform: "node", format: "esm", bundle: true, outfile,
    banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
    plugins: [{ name: "previous-release", setup(builder) {
      builder.onResolve({ filter: /\/sentry\.js$/ }, () => ({ path: join(root, "src/telemetry/sentry-none.ts") }));
      builder.onLoad({ filter: /domain\/version\.ts$/ }, ({ path }) => ({
        contents: readFileSync(path, "utf8").replace(`"${CADRE_RUNTIME_VERSION}"`, '"1.0.0"'), loader: "ts"
      }));
    } }]
  });
  writeFileSync(join(dir, "dist/cadre-mcp.mjs"), "// previous runtime");
  writeFileSync(join(dir, "dist/THIRD_PARTY_NOTICES.txt"), "");
  writeFileSync(join(dir, "skills/start/SKILL.md"), "---\nname: start\n---\n# Previous skill\n");
  return outfile;
}

test("npm update installs the packed release and refreshes only active clients, preserving prompts", async (t) => {
  const home = mkdtempSync(join(tmpdir(), "cadre-update-cli-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const prefix = join(home, "prefix"), bin = join(home, "bin"), cadreHome = join(home, "user-state");
  mkdirSync(bin);
  for (const name of ["agy", "zed", "codex", "claude"]) {
    writeFileSync(join(bin, name), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  }
  const env = {
    HOME: home, USERPROFILE: home, PATH: `${bin}:${process.env.PATH}`, CADRE_HOME: cadreHome, CADRE_TELEMETRY: "0",
    npm_config_prefix: prefix, npm_config_cache: join(home, "npm-cache"), npm_config_update_notifier: "false",
    npm_config_fetch_retries: "0", CADRE_UPDATE_REGISTRY: ""
  };
  const opts = { cwd: home, env, timeout: 30_000 };
  const globalRoot = (await run("npm", ["root", "-g"], opts)).stdout.trim();
  assert.ok(globalRoot.startsWith(prefix + "/"), "refusing to use a real global npm prefix");
  const old = await previousRelease(join(home, "previous"));
  const cli = join(globalRoot, "cadre-ai/dist/cadre-cli.mjs");
  const execute = (path: string, ...args: string[]) => run(process.execPath, [path, ...args], opts);
  const version = CADRE_RUNTIME_VERSION;
  await run("npm", ["pack", "--ignore-scripts", "--pack-destination", home], { ...opts, cwd: root, env: { ...env, npm_config_cache: join(home, "pack-cache") } });
  const archive = readFileSync(join(home, `cadre-ai-${version}.tgz`));
  const integrity = "sha512-" + createHash("sha512").update(archive).digest("base64");
  let latest = version, checks = 0, downloads = 0;
  const registry = createServer((request, response) => {
    const release = { name: "cadre-ai", version, bin: { "cadre-ai": "dist/cadre-cli.mjs" },
      dist: { tarball: env.CADRE_UPDATE_REGISTRY + "/release.tgz", integrity } };
    if (request.url === "/release.tgz") {
      downloads++;
      response.end(archive);
      return;
    }
    response.setHeader("Content-Type", "application/json");
    if (request.url === "/cadre-ai/latest") {
      checks++;
      response.end(JSON.stringify({ name: "cadre-ai", version: latest }));
    } else if (request.url === "/cadre-ai") {
      response.end(JSON.stringify({ name: "cadre-ai", "dist-tags": { latest }, versions: { [version]: release } }));
    } else response.writeHead(404).end();
  });
  await new Promise<void>(done => registry.listen(0, "127.0.0.1", done));
  t.after(() => { registry.closeAllConnections(); registry.close(); });
  const address = registry.address();
  assert.ok(address && typeof address !== "string");
  env.CADRE_UPDATE_REGISTRY = `http://127.0.0.1:${address.port}`;
  const first = await execute(old, "install", "--target", "antigravity", "--prompt-mcp-tools");
  assert.match(first.stderr, /Cadre update available .*cadre-ai update/);
  await execute(old, "install", "--target", "zed");
  await execute(old, "uninstall", "--target", "zed");
  const activeSkill = join(home, ".gemini/config/skills/cadre-start/SKILL.md");
  assert.match(readFileSync(activeSkill, "utf8"), /Previous skill/);
  assert.equal(checks, 1);
  assert.equal(downloads, 0);
  const before = readdirSync(join(cadreHome, "marketplaces")).length;
  const updated = await execute(old, "update");
  assert.match(updated.stdout, /Installed Cadre for antigravity/);
  assert.equal(downloads, 1);
  assert.equal(readdirSync(join(cadreHome, "marketplaces")).length, before + 1);
  assert.equal((await execute(cli, "--version")).stdout.trim(), version);
  const index = JSON.parse((await execute(cli, "list", "--json")).stdout);
  assert.deepEqual(Object.keys(index).sort(), ["antigravity", "zed"]);
  assert.equal(index.antigravity.version, version);
  assert.equal(index.antigravity.promptMcpTools, true);
  assert.equal(index.zed.installed, false);
  assert.equal(index.zed.version, "1.0.0");
  assert.equal(existsSync(join(home, ".agents/skills/cadre-start")), false);
  assert.equal(existsSync(join(home, ".gemini/antigravity-cli/settings.json")), false);
  assert.doesNotMatch(readFileSync(activeSkill, "utf8"), /Previous skill/);
  const mcp = JSON.parse(readFileSync(join(home, ".gemini/config/mcp_config.json"), "utf8")).mcpServers.cadre;
  assert.deepEqual(readFileSync(mcp.args[0]), readFileSync(join(root, "dist/cadre-mcp.mjs")));
  for (latest of [version, "1.0.0"]) {
    assert.equal((await execute(cli, "update", "--check")).stdout, "");
    assert.equal((await execute(cli, "update")).stdout, "");
    assert.doesNotMatch((await execute(cli, "doctor")).stderr, /update available/);
    assert.equal(downloads, 1);
  }

  // A direct global npm upgrade also refreshes tracked clients without polling npm.
  await execute(old, "install", "--target", "antigravity", "--prompt-mcp-tools");
  assert.match(readFileSync(activeSkill, "utf8"), /Previous skill/);
  const checksBeforeInstall = checks;
  await run("npm", ["install", "--global", "--no-fund", "--no-audit", "--registry", env.CADRE_UPDATE_REGISTRY,
    join(home, `cadre-ai-${version}.tgz`)], opts);
  assert.equal(checks, checksBeforeInstall);
  assert.doesNotMatch(readFileSync(activeSkill, "utf8"), /Previous skill/);
  assert.deepEqual(JSON.parse((await execute(cli, "list", "--json")).stdout), index);

  latest = "99.0.0";
  assert.match((await execute(cli, "update", "--check")).stdout, /99\.0\.0/);
  const client = new Client({ name: "antigravity", version: "1.0.0" });
  const transport = new StdioClientTransport({ command: mcp.command, args: mcp.args, env, stderr: "pipe" });
  await client.connect(transport);
  try {
    assert.equal(client.getServerVersion()?.version, version);
    assert.equal((await client.listTools()).tools.length, 21);
    const projectRoot = join(home, "project");
    mkdirSync(projectRoot);
    const status = () => client.callTool({ name: "project_status", arguments: { projectRoot } });
    const result = await status();
    assert.equal(result.isError, undefined);
    assert.match(JSON.stringify(result.content), /Cadre update available/);
    assert.doesNotMatch(JSON.stringify((await status()).content), /Cadre update available/);
  } finally { await client.close(); }
});

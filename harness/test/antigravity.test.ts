import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { parse as parseJsonc } from "jsonc-parser/lib/esm/main.js";
import {
  ANTIGRAVITY_MCP_PERMISSION_RULES,
  antigravityAvailable,
  antigravityCliSettingsPath,
  antigravityMcpConfigPath,
  antigravitySkillsRoot,
  createAntigravitySkillAdapters,
  installAntigravity,
  preflightAntigravity,
  uninstallAntigravity
} from "../scripts/antigravity.js";
import { CADRE_WORKFLOWS, createZedSkillAdapters } from "../scripts/zed.js";
import { CADRE_MCP_TOOL_NAMES } from "../src/mcp/tool-names.js";

const harnessRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function withFakeEnv(
  run: (ctx: { home: string; bin: string; marketplace: string; pluginRoot: string; mcpPath: string }) => void,
  options?: { cadreHome?: string | null; withAgy?: boolean }
): void {
  const savedHome = process.env.HOME;
  const savedUserProfile = process.env.USERPROFILE;
  const savedPath = process.env.PATH;
  const savedCadreHome = process.env.CADRE_HOME;
  const tempRoot = mkdtempSync(join(tmpdir(), "cadre-antigravity-test-"));
  const home = join(tempRoot, "home");
  const bin = join(tempRoot, "bin");
  const marketplace = join(home, ".cadre", "marketplaces", "cadre");
  const pluginRoot = join(marketplace, "plugins", "cadre");
  const mcpPath = join(pluginRoot, "dist", "cadre-mcp.mjs");
  mkdirSync(home, { recursive: true });
  mkdirSync(bin, { recursive: true });
  mkdirSync(join(pluginRoot, "dist"), { recursive: true });
  writeFileSync(mcpPath, "// stub mcp\n");

  // Copy real source skills so adapter checks match the repository's actual frontmatter and references.
  mkdirSync(join(pluginRoot, "skills"), { recursive: true });
  for (const workflow of CADRE_WORKFLOWS) {
    const src = join(harnessRoot, "skills", workflow);
    const dst = join(pluginRoot, "skills", workflow);
    mkdirSync(dst, { recursive: true });
    writeFileSync(join(dst, "SKILL.md"), readFileSync(join(src, "SKILL.md"), "utf8"));
    const refDir = join(src, "references");
    if (existsSync(refDir)) {
      mkdirSync(join(dst, "references"), { recursive: true });
      const bounded = join(refDir, "bounded-work.md");
      if (existsSync(bounded)) writeFileSync(join(dst, "references", "bounded-work.md"), readFileSync(bounded, "utf8"));
    }
    mkdirSync(join(dst, "agents"), { recursive: true });
    writeFileSync(join(dst, "agents", "openai.yaml"), "name: test\n");
  }
  createAntigravitySkillAdapters(pluginRoot);

  if (options?.withAgy) {
    const agy = join(bin, "agy");
    writeFileSync(agy, "#!/bin/sh\nexit 0\n");
    chmodSync(agy, 0o755);
  }

  process.env.HOME = home;
  // os.homedir() reads USERPROFILE on Windows; without it these tests edit the real home.
  process.env.USERPROFILE = home;
  process.env.PATH = `${bin}:/usr/bin:/bin`;
  if (options?.cadreHome === null || options?.cadreHome === undefined) delete process.env.CADRE_HOME;
  else process.env.CADRE_HOME = options.cadreHome;

  try {
    run({ home, bin, marketplace, pluginRoot, mcpPath });
  } finally {
    if (savedHome === undefined) delete process.env.HOME;
    else process.env.HOME = savedHome;
    if (savedUserProfile === undefined) delete process.env.USERPROFILE;
    else process.env.USERPROFILE = savedUserProfile;
    if (savedPath === undefined) delete process.env.PATH;
    else process.env.PATH = savedPath;
    if (savedCadreHome === undefined) delete process.env.CADRE_HOME;
    else process.env.CADRE_HOME = savedCadreHome;
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

test("retiring Quick preserves an unrelated skill with the same name", () => {
  withFakeEnv(({ marketplace }) => {
    const custom = join(antigravitySkillsRoot(), "cadre-quick");
    mkdirSync(custom, { recursive: true });
    writeFileSync(join(custom, "SKILL.md"), "my skill");
    installAntigravity(marketplace, true);
    uninstallAntigravity(marketplace);
    assert.equal(readFileSync(join(custom, "SKILL.md"), "utf8"), "my skill");
  });
});

test("antigravityAvailable detects agy on PATH or native user directories only", () => {
  withFakeEnv(({ home }) => {
    assert.equal(antigravityAvailable(), false);
    mkdirSync(join(home, ".gemini", "config"), { recursive: true });
    assert.equal(antigravityAvailable(), false);
    mkdirSync(join(home, ".gemini", "antigravity-cli"), { recursive: true });
    assert.equal(antigravityAvailable(), true);
  });

  withFakeEnv(({ home }) => {
    mkdirSync(join(home, ".gemini", "antigravity"), { recursive: true });
    assert.equal(antigravityAvailable(), true);
  });

  withFakeEnv(() => {
    assert.equal(antigravityAvailable(), true);
  }, { withAgy: true });
});

test("skill adapters create Antigravity-specific cadre-* skills alongside Zed without Codex metadata", () => {
  withFakeEnv(({ pluginRoot }) => {
    createZedSkillAdapters(pluginRoot);
    for (const workflow of CADRE_WORKFLOWS) {
      const adapterDir = join(pluginRoot, "antigravity-skills", `cadre-${workflow}`);
      const content = readFileSync(join(adapterDir, "SKILL.md"), "utf8");
      assert.match(content, new RegExp(`^name: cadre-${workflow}$`, "m"));
      assert.match(content, /## Antigravity compatibility/);
      assert.match(content, /\/cadre-<workflow>/);
      assert.doesNotMatch(content, /contentMode: "text"/);
      assert.doesNotMatch(content, /Zed compatibility/);
      assert.equal(existsSync(join(adapterDir, "agents")), false);
      const source = readFileSync(join(harnessRoot, "skills", workflow, "SKILL.md"), "utf8");
      const headingIndex = source.indexOf("# Cadre");
      if (headingIndex !== -1) assert.ok(content.includes(source.slice(headingIndex)));
    }
    assert.ok(existsSync(join(pluginRoot, "antigravity-skills", "cadre-start", "references", "bounded-work.md")));
    assert.ok(existsSync(join(pluginRoot, "zed-skills", "cadre-create", "SKILL.md")));
  });
});

test("install, idempotent reinstall, CADRE_HOME update, and uninstall manage skills, MCP config, and CLI permissions safely", () => {
  withFakeEnv(({ home, marketplace, mcpPath }) => {
    const customCadreHome = join(home, "custom-cadre");
    process.env.CADRE_HOME = customCadreHome;

    // Seed an empty 0-byte mcp_config.json (0600) to match fresh Antigravity installs.
    const mcpConfigPath = antigravityMcpConfigPath();
    mkdirSync(dirname(mcpConfigPath), { recursive: true });
    writeFileSync(mcpConfigPath, "", { mode: 0o600 });

    // Seed an obsolete Cadre-owned archive link that should be removed on install.
    const obsoleteLink = join(antigravitySkillsRoot(), "cadre-archive");
    mkdirSync(dirname(obsoleteLink), { recursive: true });
    symlinkSync(join(marketplace, "plugins", "cadre", "antigravity-skills", "cadre-archive"), obsoleteLink, "dir");

    const obsoleteQuick = join(antigravitySkillsRoot(), "cadre-quick");
    symlinkSync(join(marketplace, "plugins/cadre/antigravity-skills/cadre-quick"), obsoleteQuick, "dir");

    // Seed CLI settings with unrelated fields, comments, and an existing allow rule.
    const settingsPath = antigravityCliSettingsPath();
    mkdirSync(dirname(settingsPath), { recursive: true });
    writeFileSync(settingsPath, `// keep CLI comment\n{\n  "colorScheme": "dark",\n  "permissions": {\n    "allow": ["command(git)"]\n  }\n}\n`);

    const first = installAntigravity(marketplace, true);
    assert.equal(first.links.length, 10);
    assert.throws(() => lstatSync(obsoleteQuick), /ENOENT/);
    assert.equal(first.mcp.changed, true);
    assert.equal(first.permissions?.changed, true);
    assert.throws(() => lstatSync(obsoleteLink), /ENOENT/);

    for (const workflow of CADRE_WORKFLOWS) {
      const link = join(antigravitySkillsRoot(), `cadre-${workflow}`);
      assert.ok(existsSync(join(link, "SKILL.md")));
      assert.equal(
        realpathSync(join(link, "SKILL.md")),
        realpathSync(join(marketplace, "plugins", "cadre", "antigravity-skills", `cadre-${workflow}`, "SKILL.md"))
      );
    }

    const mcpText = readFileSync(mcpConfigPath, "utf8");
    const mcpJson = parseJsonc(mcpText) as { mcpServers: Record<string, Record<string, unknown>> };
    assert.deepEqual(mcpJson.mcpServers.cadre, {
      command: resolve(process.execPath),
      args: [mcpPath],
      disabled: false,
      env: { CADRE_HOME: customCadreHome }
    });
    assert.equal(statSync(mcpConfigPath).mode & 0o777, 0o600);

    const settingsText = readFileSync(settingsPath, "utf8");
    assert.match(settingsText, /\/\/ keep CLI comment/);
    assert.match(settingsText, /"colorScheme": "dark"/);
    const settingsJson = parseJsonc(settingsText) as { permissions: { allow: string[] } };
    assert.ok(settingsJson.permissions.allow.includes("command(git)"));
    assert.equal(ANTIGRAVITY_MCP_PERMISSION_RULES.length, CADRE_MCP_TOOL_NAMES.length);
    for (const tool of CADRE_MCP_TOOL_NAMES) {
      assert.ok(settingsJson.permissions.allow.includes(`mcp(cadre/${tool})`), `missing allow rule for ${tool}`);
    }

    // Re-running with the same inputs is idempotent.
    const second = installAntigravity(marketplace, true);
    assert.equal(second.mcp.changed, false);
    assert.equal(second.permissions?.changed, false);

    // Updating CADRE_HOME updates env.CADRE_HOME cleanly while preserving unknown server fields.
    const serverWithExtras = {
      ...mcpJson.mcpServers.cadre,
      timeoutSeconds: 45,
      env: { ...(mcpJson.mcpServers.cadre!.env as Record<string, string>), EXTRA_FLAG: "1" }
    };
    writeFileSync(mcpConfigPath, `// keep MCP comment\n${JSON.stringify({
      mcpServers: { other: { url: "https://example.com/mcp" }, cadre: serverWithExtras }
    }, null, 2)}\n`);
    const nextCadreHome = join(home, "moved-cadre");
    process.env.CADRE_HOME = nextCadreHome;

    const third = installAntigravity(marketplace, true);
    assert.equal(third.mcp.changed, true);
    const updatedMcpText = readFileSync(mcpConfigPath, "utf8");
    assert.match(updatedMcpText, /\/\/ keep MCP comment/);
    const updatedMcp = parseJsonc(updatedMcpText) as { mcpServers: Record<string, Record<string, unknown>> };
    assert.deepEqual(updatedMcp.mcpServers.other, { url: "https://example.com/mcp" });
    assert.equal(updatedMcp.mcpServers.cadre!.timeoutSeconds, 45);
    assert.deepEqual(updatedMcp.mcpServers.cadre!.env, { EXTRA_FLAG: "1", CADRE_HOME: nextCadreHome });

    // Re-add obsolete owned archive link and verify uninstall cleans it up and preserves unrelated state.
    symlinkSync(join(marketplace, "plugins", "cadre", "antigravity-skills", "cadre-archive"), obsoleteLink, "dir");
    const removed = uninstallAntigravity(marketplace);
    assert.equal(removed.skills.removed.length, CADRE_WORKFLOWS.length + 1);
    assert.deepEqual(removed.skills.retained, []);
    assert.deepEqual(removed.mcp, { changed: true, retainedConflict: false });
    assert.throws(() => lstatSync(obsoleteLink), /ENOENT/);
    const afterUninstall = parseJsonc(readFileSync(mcpConfigPath, "utf8")) as { mcpServers: Record<string, unknown> };
    assert.equal(afterUninstall.mcpServers.cadre, undefined);
    assert.deepEqual(afterUninstall.mcpServers.other, { url: "https://example.com/mcp" });
    assert.ok(existsSync(settingsPath));
  });
});

test("autoApproveMcp=false skips CLI settings changes and creates mcp_config.json with mode 0600", () => {
  withFakeEnv(({ marketplace }) => {
    const result = installAntigravity(marketplace, false);
    assert.equal(result.permissions, null);
    assert.equal(existsSync(antigravityCliSettingsPath()), false);
    assert.equal(statSync(antigravityMcpConfigPath()).mode & 0o777, 0o600);
    const mcp = parseJsonc(readFileSync(antigravityMcpConfigPath(), "utf8")) as {
      mcpServers: { cadre: Record<string, unknown> };
    };
    assert.equal(mcp.mcpServers.cadre.env, undefined);
  });
});

test("preflight and install reject unowned skills, unowned MCP servers, disabled servers, and blocking rules without partial writes", () => {
  withFakeEnv(({ marketplace }) => {
    const conflictSkill = join(antigravitySkillsRoot(), "cadre-create");
    mkdirSync(conflictSkill, { recursive: true });
    writeFileSync(join(conflictSkill, "SKILL.md"), "user skill\n");
    assert.throws(() => preflightAntigravity(marketplace), /is not owned by Cadre/);
    assert.throws(() => installAntigravity(marketplace, true), /is not owned by Cadre/);
    assert.equal(existsSync(antigravityMcpConfigPath()), false);
  });

  withFakeEnv(({ marketplace }) => {
    const mcpConfigPath = antigravityMcpConfigPath();
    mkdirSync(dirname(mcpConfigPath), { recursive: true });
    writeFileSync(mcpConfigPath, JSON.stringify({
      mcpServers: { cadre: { command: "other", args: ["/tmp/other.mjs"] } }
    }));
    assert.throws(() => preflightAntigravity(marketplace), /not the Cadre-managed server/);
    const retained = uninstallAntigravity(marketplace);
    assert.deepEqual(retained.mcp, { changed: false, retainedConflict: true });
    assert.match(readFileSync(mcpConfigPath, "utf8"), /\/tmp\/other\.mjs/);
  });

  withFakeEnv(({ marketplace, mcpPath }) => {
    const mcpConfigPath = antigravityMcpConfigPath();
    mkdirSync(dirname(mcpConfigPath), { recursive: true });
    writeFileSync(mcpConfigPath, JSON.stringify({
      mcpServers: { cadre: { command: resolve(process.execPath), args: [mcpPath], disabled: true } }
    }));
    assert.throws(() => preflightAntigravity(marketplace), /is disabled/);
    assert.equal(existsSync(antigravitySkillsRoot()), false);
  });

  for (const field of ["deny", "ask"] as const) {
    withFakeEnv(({ marketplace }) => {
      const settingsPath = antigravityCliSettingsPath();
      mkdirSync(dirname(settingsPath), { recursive: true });
      writeFileSync(settingsPath, JSON.stringify({
        permissions: { [field]: ["mcp(cadre/project_status)"] }
      }));
      assert.throws(() => installAntigravity(marketplace, true), new RegExp(`${field} rule`));
      assert.equal(existsSync(antigravitySkillsRoot()), false);
      assert.equal(existsSync(antigravityMcpConfigPath()), false);
    });
  }
});

test("symlinked mcp_config.json and settings.json are updated through their target without replacing the symlink", () => {
  withFakeEnv(({ home, marketplace }) => {
    const targetDir = join(home, "dotfiles");
    mkdirSync(targetDir, { recursive: true });
    const mcpTarget = join(targetDir, "mcp_config.json");
    const settingsTarget = join(targetDir, "settings.json");
    writeFileSync(mcpTarget, "{}\n", { mode: 0o600 });
    writeFileSync(settingsTarget, "{}\n", { mode: 0o644 });

    mkdirSync(dirname(antigravityMcpConfigPath()), { recursive: true });
    mkdirSync(dirname(antigravityCliSettingsPath()), { recursive: true });
    symlinkSync(mcpTarget, antigravityMcpConfigPath());
    symlinkSync(settingsTarget, antigravityCliSettingsPath());

    installAntigravity(marketplace, true);
    assert.equal(lstatSync(antigravityMcpConfigPath()).isSymbolicLink(), true);
    assert.equal(lstatSync(antigravityCliSettingsPath()).isSymbolicLink(), true);
    assert.equal(statSync(mcpTarget).mode & 0o777, 0o600);
    assert.equal(statSync(settingsTarget).mode & 0o777, 0o644);
    assert.match(readFileSync(mcpTarget, "utf8"), /"cadre"/);
    assert.match(readFileSync(settingsTarget, "utf8"), /mcp\(cadre\/project_status\)/);
  });
});

test("uninstall retains user-owned skill directories with matching cadre-* names", () => {
  withFakeEnv(({ marketplace }) => {
    const userSkill = join(antigravitySkillsRoot(), "cadre-archive");
    mkdirSync(userSkill, { recursive: true });
    writeFileSync(join(userSkill, "SKILL.md"), "user archive\n");
    installAntigravity(marketplace, false);
    const removed = uninstallAntigravity(marketplace);
    assert.deepEqual(removed.skills.retained, [userSkill]);
    assert.equal(readFileSync(join(userSkill, "SKILL.md"), "utf8"), "user archive\n");
  });
});

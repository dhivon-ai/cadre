import assert from "node:assert/strict";
import {
  existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { readInstallIndex, recordInstall, recordUninstall } from "../scripts/install-index.js";
import { CLIENTS } from "../scripts/native-clients.js";
import { CADRE_RUNTIME_VERSION } from "../src/domain/version.js";

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "cadre-install-index-"));
  const home = join(root, "custom-home");
  const saved = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE, CADRE_HOME: process.env.CADRE_HOME };
  Object.assign(process.env, { HOME: root, USERPROFILE: root, CADRE_HOME: home });
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(root, { recursive: true, force: true });
  });
  return { root, home, file: join(home, "installs.json"), marketplaceRoot: join(root, "custom", "cadre") };
}

test("installation index reads are side-effect free and respect the active Cadre home", (t) => {
  const { root, home, marketplaceRoot } = fixture(t);
  assert.deepEqual(readInstallIndex(), {});
  assert.equal(existsSync(home), false);
  delete process.env.CADRE_HOME;
  recordUninstall("zed", marketplaceRoot);
  assert.deepEqual(JSON.parse(readFileSync(join(root, ".cadre", "installs.json"), "utf8")), {
    zed: { installed: false, version: CADRE_RUNTIME_VERSION, marketplaceRoot, promptMcpTools: false }
  });
  process.env.CADRE_HOME = home;
  assert.deepEqual(readInstallIndex(), {});
});

test("install, uninstall and reinstall preserve other clients and remember update preferences", (t) => {
  const { root, file, marketplaceRoot } = fixture(t);
  for (const client of CLIENTS) recordInstall(client, marketplaceRoot, client === "codex");
  const installed = readInstallIndex();
  for (const client of CLIENTS) {
    assert.deepEqual(installed[client], {
      installed: true, version: CADRE_RUNTIME_VERSION, marketplaceRoot, promptMcpTools: client === "codex"
    });
  }
  installed.codex!.version = "3.9.0";
  writeFileSync(file, JSON.stringify(installed));
  recordUninstall("codex", marketplaceRoot);
  assert.deepEqual(readInstallIndex(), { ...installed, codex: { ...installed.codex, installed: false } });
  const replacement = join(root, "new", "cadre");
  recordInstall("codex", replacement, false);
  assert.deepEqual(readInstallIndex(), {
    ...installed, codex: { installed: true, version: CADRE_RUNTIME_VERSION, marketplaceRoot: replacement, promptMcpTools: false }
  });
});

test("installation index replaces a private file atomically without leaving staging files", (t) => {
  const { root, home, file, marketplaceRoot } = fixture(t);
  recordInstall("claude", marketplaceRoot, true);
  const previous = join(root, "previous.json");
  linkSync(file, previous);
  recordUninstall("claude", marketplaceRoot);
  assert.equal(JSON.parse(readFileSync(previous, "utf8")).claude.installed, true);
  assert.equal(readInstallIndex().claude?.installed, false);
  assert.deepEqual(readdirSync(home), ["installs.json"]);
  if (process.platform !== "win32") {
    assert.equal(lstatSync(home).mode & 0o077, 0);
    assert.equal(lstatSync(file).mode & 0o077, 0);
  }
});

test("invalid installation records block reads and writes without losing existing bytes", (t) => {
  const { home, file, marketplaceRoot } = fixture(t);
  mkdirSync(home);
  const valid = { installed: true, version: CADRE_RUNTIME_VERSION, marketplaceRoot, promptMcpTools: true };
  const invalid = [
    null, [], { unsupported: valid }, { codex: null }, { codex: { ...valid, installed: 1 } },
    { codex: { ...valid, promptMcpTools: "false" } }, { codex: { ...valid, version: "latest" } },
    { codex: { ...valid, version: "04.2.1" } },
    { codex: { ...valid, extra: true } }, { codex: { ...valid, marketplaceRoot: "relative/cadre" } },
    { codex: { ...valid, marketplaceRoot: marketplaceRoot + "/../cadre" } },
    { codex: { ...valid, marketplaceRoot: home } }
  ];
  for (const data of ["{", " ".repeat(65537), ...invalid.map((value) => JSON.stringify(value))]) {
    writeFileSync(file, data);
    assert.throws(readInstallIndex, /installation index/);
    assert.throws(() => recordInstall("zed", marketplaceRoot, false), /installation index/);
    assert.equal(readFileSync(file, "utf8"), data);
  }
});

test("unsafe marketplace roots are rejected before replacing a valid index", (t) => {
  const { file, marketplaceRoot } = fixture(t);
  recordInstall("claude", marketplaceRoot, true);
  const before = readFileSync(file, "utf8");
  assert.throws(() => recordInstall("zed", "../cadre", false), /Invalid Cadre installation index/);
  assert.throws(() => recordUninstall("claude", marketplaceRoot + "\0/cadre"), /Invalid Cadre installation index/);
  assert.equal(readFileSync(file, "utf8"), before);
});

test("a linked Cadre home or index cannot redirect reads or writes", (t) => {
  const { root, home, file, marketplaceRoot } = fixture(t);
  const target = join(root, "target");
  mkdirSync(target);
  symlinkSync(target, home, "dir");
  assert.throws(readInstallIndex, /Unsafe/);
  assert.throws(() => recordInstall("codex", marketplaceRoot, false), /Unsafe/);
  assert.deepEqual(readdirSync(target), []);
  rmSync(home);
  mkdirSync(home);
  const other = join(target, "other.json");
  writeFileSync(other, "{}");
  symlinkSync(other, file);
  assert.throws(readInstallIndex, /Unsafe/);
  assert.throws(() => recordUninstall("claude", marketplaceRoot), /Unsafe/);
  assert.equal(readFileSync(other, "utf8"), "{}");
  assert.ok(lstatSync(file).isSymbolicLink());
});

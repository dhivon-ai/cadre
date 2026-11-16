import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { executionBuildCache } from "../src/domain/build-cache.js";
import { contentHash } from "../src/domain/memory.js";

const marker = ".cadre/.build-cache/cadre/owner.json";
const owner = (root: string) => JSON.stringify({ schemaVersion: 1, owner: "cadre", project: contentHash(root) });
function fixture(t: { after: (callback: () => void) => void }) {
  const parent = mkdtempSync(join(tmpdir(), "cadre-cache-alias-")), root = join(parent, "project"), alias = join(parent, "alias");
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  mkdirSync(join(root, ".cadre/.build-cache/cadre"), { recursive: true });
  writeFileSync(join(root, ".cadre/.gitignore"), "/.build-cache/cadre/\n");
  symlinkSync(root, alias, "dir");
  return { root, alias, parent };
}

test("owned build cache shares canonical identity across project path aliases", (t) => {
  const { root, alias } = fixture(t);
  const first = executionBuildCache(alias, "sample", "first");
  writeFileSync(join(first, "output.txt"), "keep output");
  executionBuildCache(realpathSync(root), "sample", "second");
  executionBuildCache(alias, "sample", "third");
  assert.equal(readFileSync(join(root, marker), "utf8"), owner(realpathSync(root)));
  assert.equal(readFileSync(join(first, "output.txt"), "utf8"), "keep output");
});

test("legacy lexical cache identity upgrades through its original alias without losing output", (t) => {
  const { root, alias } = fixture(t);
  writeFileSync(join(root, marker), owner(resolve(alias)));
  writeFileSync(join(root, ".cadre/.build-cache/cadre/retained.txt"), "legacy output");
  executionBuildCache(alias, "sample", "legacy");
  executionBuildCache(realpathSync(root), "sample", "canonical");
  assert.equal(readFileSync(join(root, marker), "utf8"), owner(realpathSync(root)));
  assert.equal(readFileSync(join(root, ".cadre/.build-cache/cadre/retained.txt"), "utf8"), "legacy output");
});

test("legacy temporary-directory cache remains usable from its canonical path", (t) => {
  const { root } = fixture(t);
  // macOS tmpdir uses /var while Zed opens the same project through /private/var.
  writeFileSync(join(root, marker), owner(resolve(root)));
  executionBuildCache(realpathSync(root), "sample", "zed");
  assert.equal(readFileSync(join(root, marker), "utf8"), owner(realpathSync(root)));
});

test("cache aliases do not adopt foreign ownership or symlinked descendants", (t) => {
  const { root, alias, parent } = fixture(t), foreign = owner(join(parent, "different-project"));
  writeFileSync(join(root, marker), foreign);
  assert.throws(() => executionBuildCache(alias, "sample", "foreign"), /belongs to another project/);
  assert.equal(readFileSync(join(root, marker), "utf8"), foreign);
  assert.equal(existsSync(join(root, ".cadre/.build-cache/cadre/sample")), false);
  rmSync(join(root, marker));
  symlinkSync(join(root, ".cadre/.gitignore"), join(root, marker));
  assert.throws(() => executionBuildCache(alias, "sample", "linked-owner"), /symbolic link/);
  rmSync(join(root, marker));
  executionBuildCache(root, "sample", "safe");
  symlinkSync(parent, join(root, ".cadre/.build-cache/cadre/escape"));
  assert.throws(() => executionBuildCache(alias, "escape", "unsafe"), /symbolic link/);
});

test("cache root aliases cannot bypass the broad-root guard", (t) => {
  const { parent } = fixture(t), alias = join(parent, "home-alias");
  symlinkSync(homedir(), alias, "dir");
  assert.throws(() => executionBuildCache(alias, "sample", "broad"), /broad project root/);
});

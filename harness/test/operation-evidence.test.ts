import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { chmodSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GitObjects } from "../src/domain/git-objects.js";
import { inspectionMetrics, inspectOnce } from "../src/domain/inspection.js";
import { committedReceiptForDigest, prefetchOperations, receiptHash, resolveOperation } from "../src/domain/operation-receipts.js";
import { git, json, write } from "./helpers/revision-fixture.js";

type Cleanup = {after(fn: () => void): void};
const sha = (body: string | Buffer) => createHash("sha256").update(body).digest("hex");
const counted = (read: () => void) => { const metrics = inspectionMetrics(); inspectOnce(read, metrics); return metrics.gitProcesses; };
function repository(t: Cleanup) {
  const root = mkdtempSync(join(tmpdir(), "cadre-evidence-"));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  git(root, "init", "-b", "main"); git(root, "config", "user.name", "Fixture"); git(root, "config", "user.email", "fixture@example.test"); git(root, "config", "commit.gpgsign", "false");
  write(root, "app.txt", "initial\n"); save(root, "initial");
  return root;
}
const head = (root: string) => git(root, "rev-parse", "HEAD");
function save(root: string, ...messages: string[]) { git(root, "add", "-A"); git(root, "commit", "--allow-empty", ...messages.flatMap((message) => ["-m", message])); return head(root); }
function operation(root: string, id: string, options: {base?: string; body?: string; approval?: string; trailer?: string} = {}) {
  const path = `.cadre/notes/${id}.md`, body = `# ${id}\n`;
  const receipt = json({schemaVersion: 1, operationId: id, kind: "refresh", status: "completed", approvalDigest: options.approval ?? sha(id),
    baseCommit: options.base ?? head(root), artifacts: [{path, sha256: sha(body)}, {path: `.cadre/notes/removed-${id}.md`, sha256: null}]});
  write(root, path, options.body ?? body); write(root, `.cadre/receipts/${id}.json`, receipt);
  return save(root, id, options.trailer ?? `Cadre-Operation: ${id}\nCadre-Receipt: ${receiptHash(receipt)}`);
}

test("operation batches use the same Git process count for any history size", (t) => {
  const root = repository(t), start = head(root), ids = Array.from({length: 9}, (_, index) => `refresh-batch-${index}`);
  const commits = ids.map((id) => { const commit = operation(root, id, {base: start}); write(root, "app.txt", id); save(root, "product"); return commit; });
  write(root, "HEAD", "local file\n");
  const resolveAll = (selected: string[]) => counted(() => {
    prefetchOperations(root, selected.map((id) => `op:${id}`));
    selected.forEach((id) => assert.equal(resolveOperation(root, `op:${id}`), commits[ids.indexOf(id)]));
  });
  // The first operation follows its base directly; later ones share one ancestry walk.
  assert.equal(resolveAll(ids.slice(0, 3)), resolveAll(ids));
  assert.ok(resolveAll(ids) <= 6);
  assert.equal(resolveOperation(root, `op:${ids[4]}`), commits[4]);
});

test("batched operations keep each failure with its owner", (t) => {
  const root = repository(t);
  git(root, "checkout", "-b", "side"); write(root, "side.txt", "side\n"); const unrelated = save(root, "side"); git(root, "checkout", "main");
  const healthy = operation(root, "refresh-healthy");
  operation(root, "refresh-tampered", {body: "changed\n"});
  operation(root, "refresh-elsewhere", {base: unrelated}); operation(root, "refresh-elsewhere-2", {base: unrelated});
  operation(root, "refresh-forged", {trailer: `Cadre-Operation: refresh-forged\nCadre-Receipt: ${sha("other")}`});
  save(root, "missing receipt", "Cadre-Operation: refresh-missing");
  save(root, "one", "Cadre-Operation: refresh-ambiguous"); save(root, "two", "Cadre-Operation: refresh-ambiguous");
  const expected: Array<[string, RegExp]> = [["refresh-tampered", /artifact differs/], ["refresh-elsewhere", /not an ancestor/], ["refresh-elsewhere-2", /not an ancestor/],
    ["refresh-forged", /trailer does not match/], ["refresh-missing", /no receipt/], ["refresh-ambiguous", /Multiple reachable/], ["refresh-absent", /commit_pending/]];
  inspectOnce(() => {
    prefetchOperations(root, ["op:refresh-healthy", "op:../unsafe", "0123456", ...expected.map(([id]) => `op:${id}`)]);
    for (const [id, error] of expected) assert.throws(() => resolveOperation(root, `op:${id}`), error);
    assert.equal(resolveOperation(root, "op:refresh-healthy"), healthy);
  });
  for (const [id, error] of expected) assert.throws(() => resolveOperation(root, `op:${id}`), error);
});

test("path aliases share evidence, while each new inspection observes current history and receipts", (t) => {
  const root = repository(t), alias = `${root}-alias`; symlinkSync(root, alias); t.after(() => rmSync(alias));
  const commit = operation(root, "refresh-aliased");
  const direct = counted(() => resolveOperation(root, "op:refresh-aliased"));
  assert.equal(counted(() => { assert.equal(resolveOperation(root, "op:refresh-aliased"), commit); assert.equal(resolveOperation(alias, "op:refresh-aliased"), commit); }), direct);
  assert.throws(() => resolveOperation(root, "op:refresh-later"), /commit_pending/);
  assert.equal(operation(root, "refresh-later"), resolveOperation(root, "op:refresh-later"));
  write(root, ".cadre/receipts/refresh-aliased.json", "{}\n");
  assert.throws(() => resolveOperation(root, "op:refresh-aliased"), /receipt was modified/);
});

test("digest replay still validates every local receipt", (t) => {
  const root = repository(t), approval = sha("approved"), commit = operation(root, "refresh-replayed", {approval});
  operation(root, "refresh-other");
  assert.equal(committedReceiptForDigest(root, "refresh", approval)?.commit, commit);
  assert.equal(committedReceiptForDigest(root, "review", approval), null);
  write(root, ".cadre/receipts/refresh-renamed.json", git(root, "show", "HEAD:.cadre/receipts/refresh-other.json") + "\n");
  assert.throws(() => committedReceiptForDigest(root, "refresh", approval), /filename does not match/);
});

test("raw changes keep exact modes, unusual names and unsupported entries", (t) => {
  const root = repository(t), objects = new GitObjects(root);
  write(root, "app.txt", "initial\n"); chmodSync(join(root, "app.txt"), 0o755); const mode = save(root, "mode");
  const names = [" leading", ":(glob)*", "tab\tname", "ünï.txt", "-dash"];
  for (const name of names) write(root, name, name);
  symlinkSync("app.txt", join(root, "link")); git(root, "add", "-A"); git(root, "update-index", "--add", "--cacheinfo", `160000,${mode},module`);
  git(root, "commit", "-m", "names"); const added = head(root); git(root, "commit", "--allow-empty", "-m", "empty"); const empty = head(root);
  objects.loadChanges([mode, empty, added]);
  const changed = objects.changesIn(mode).get("app.txt")!;
  assert.deepEqual([changed.before!.mode, changed.after!.mode, changed.before!.oid], ["100644", "100755", changed.after!.oid]);
  assert.deepEqual([...objects.changesIn(added).keys()].sort(), [...names, "link", "module"].sort());
  assert.equal(objects.changesIn(added).get("link")!.after!.mode, "120000"); assert.equal(objects.changesIn(added).get("module")!.after!.mode, "160000");
  for (const name of names) assert.equal(objects.content("byteHash", objects.changesIn(added).get(name)!.after!.oid), sha(name));
  assert.equal(objects.changesIn(empty).size, 0);
  assert.throws(() => objects.changesIn("HEAD"), /invalid Git commit/);
});

test("bounded blob groups preserve bytes and isolate missing objects", (t) => {
  const root = repository(t), size = 17 * 1024 * 1024;
  const bodies = [Buffer.alloc(size, 1), Buffer.alloc(size, 255), Buffer.from([0, 255, 10, 0]), Buffer.alloc(0)];
  const oids = bodies.map((body, index) => { const path = join(root, `blob-${index}`); writeFileSync(path, body); return git(root, "hash-object", "-w", "--", path); });
  const absent = "f".repeat(40), tree = git(root, "rev-parse", "HEAD^{tree}"), objects = new GitObjects(root);
  // One size query, then two groups because both large blobs cannot share one.
  assert.equal(counted(() => objects.load("byteHash", [...oids, absent, tree])), 3);
  bodies.forEach((body, index) => assert.equal(objects.content("byteHash", oids[index]!), sha(body)));
  assert.throws(() => objects.content("byteHash", absent), /unavailable/);
  assert.throws(() => objects.content("byteHash", tree), /not a file/);
  assert.equal(objects.object(`${head(root)}:absent.txt`), null);
  assert.throws(() => objects.object(`${head(root)}:line\nbreak`), /invalid Git object/);
});

test("a corrupt object fails alone within its batch", (t) => {
  const root = repository(t), oids = ["first", "second", "third"].map((name) => { write(root, name, `${name}\n`.repeat(50)); return git(root, "hash-object", "-w", "--", name); });
  const path = join(root, ".git/objects", oids[1]!.slice(0, 2), oids[1]!.slice(2)); chmodSync(path, 0o644); writeFileSync(path, "damaged");
  const objects = new GitObjects(root); objects.load("byteHash", oids);
  assert.equal(objects.content("byteHash", oids[0]!), sha("first\n".repeat(50))); assert.equal(objects.content("byteHash", oids[2]!), sha("third\n".repeat(50)));
  assert.throws(() => objects.content("byteHash", oids[1]!));
});

test("only an empty or uninitialized history counts as pending when log cannot read HEAD", (t) => {
  const root = mkdtempSync(join(tmpdir(), "cadre-history-"));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const resolve = () => resolveOperation(root, "op:refresh-history");
  assert.throws(resolve, /commit_pending/);
  git(root, "init", "-b", "main");
  assert.throws(resolve, /commit_pending/);

  const damaged = repository(t), parent = head(damaged);
  const commit = operation(damaged, "refresh-history");
  write(damaged, "HEAD", "A file named HEAD must not make the revision ambiguous.\n");
  assert.equal(resolveOperation(damaged, "op:refresh-history"), commit);
  rmSync(join(damaged, ".git/objects", parent.slice(0, 2), parent.slice(2)));
  assert.throws(() => resolveOperation(damaged, "op:refresh-history"), /Cannot read Git operation history/);
  const external = mkdtempSync(join(tmpdir(), "cadre-external-"));
  t.after(() => rmSync(external, {recursive: true, force: true}));
  const previous = process.env.GIT_DIR;
  try {
    process.env.GIT_DIR = join(damaged, ".git");
    assert.throws(() => resolveOperation(external, "op:refresh-history"), /Cannot read Git operation history/);
  } finally {
    if (previous === undefined) delete process.env.GIT_DIR;
    else process.env.GIT_DIR = previous;
  }
});

test("a Git launch failure does not fan out into one retry per object", t => {
  const root = repository(t), objects = new GitObjects(root);
  const ids = Array.from({length: 256}, (_, i) => i.toString(16).padStart(40, "0"));
  const original = process.env.PATH;
  try {
    process.env.PATH = root;
    assert.equal(counted(() => objects.locate(ids)), 1);
    for (const id of ids) assert.throws(() => objects.object(id), /Cannot inspect committed Git evidence/);
  } finally {
    if (original === undefined) delete process.env.PATH;
    else process.env.PATH = original;
  }
});

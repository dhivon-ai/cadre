import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { validateExecutionJournal } from "../src/domain/execution.js";
import { committedReceiptForDigest, pendingOperationErrors } from "../src/domain/operation-receipts.js";

function directory(t: TestContext): string {
  const path = realpathSync(mkdtempSync(join(tmpdir(), "cadre-paths-")));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
}

test("an execution journal inside its track is not reported as escaping, whatever the path separator", (t) => {
  const trackRoot = join(directory(t), ".cadre", "tracks", "sample");
  mkdirSync(trackRoot, { recursive: true });
  const journal = "executions/execution-sample-run.json", errors: string[] = [];
  const state = { trackId: "sample", status: "in_progress", operation: { action: "implement", executionId: "sample-run", journal } };
  validateExecutionJournal(trackRoot, state as unknown as Parameters<typeof validateExecutionJournal>[1], null, errors);
  assert.deepEqual(errors, [`sample: missing execution journal ${journal}`]);
});

test("operation files behind a symbolic-link parent directory are refused", (t) => {
  const root = directory(t), outside = directory(t);
  mkdirSync(join(outside, "operations"));
  mkdirSync(join(root, ".cadre"));
  // A junction needs no elevated rights on Windows; other systems ignore the type.
  symlinkSync(outside, join(root, ".cadre", "stage"), "junction");
  assert.throws(() => pendingOperationErrors(root), /Unsafe symbolic link/);
  rmSync(join(root, ".cadre"), { recursive: true });
  symlinkSync(outside, join(root, ".cadre"), "junction");
  assert.throws(() => committedReceiptForDigest(root, "track", "0".repeat(64)), /Unsafe symbolic link/);
});

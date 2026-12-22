import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyCandidate, previewCandidateApply } from "../src/domain/candidate-apply.js";
import { previewProjectInitCandidate } from "../src/domain/init.js";
import { inspectOnce, inspectionMetrics } from "../src/domain/inspection.js";
import { requireProjectOverlay } from "../src/domain/project-overlay.js";
import { requireRefreshArchives } from "../src/domain/refresh-archive.js";
import { captureRepositoryBasis } from "../src/domain/repository-basis.js";
import { managedWorktreeStatus } from "../src/domain/worktrees.js";
import { requireRevertGitProof } from "../src/domain/revert-git.js";
import { withRevertProofScope } from "../src/domain/revert-proof-scope.js";
import { prepareCandidateStage } from "../src/domain/staging.js";
import { revertFixture } from "./helpers/revert-fixture.js";
import { commit, git, json, write } from "./helpers/revision-fixture.js";

function withGitSpy(fn: (calls: () => string[]) => void, legacyGit = false): void {
  const binDir = mkdtempSync(join(tmpdir(), "cadre-git-spy-"));
  const wrapper = join(binDir, "git");
  const priorPath = process.env.PATH;
  try {
    writeFileSync(wrapper, [
      "#!/bin/sh",
      'printf "%s\\n" "$*" >> "$0.log"',
      legacyGit ? 'if test "$*" = "worktree list --porcelain -z"; then exit 129; fi' : "",
      'PATH="${PATH#*:}" exec git "$@"',
      ""
    ].join("\n"), { mode: 0o755 });
    process.env.PATH = `${binDir}:${priorPath ?? ""}`;
    fn(() => readFileSync(wrapper + ".log", "utf8").split("\n").filter(Boolean));
  } finally {
    if (priorPath === undefined) delete process.env.PATH;
    else process.env.PATH = priorPath;
    rmSync(binDir, { recursive: true, force: true });
  }
}

test("applyCandidate reuses isolated reverse proof within one apply and never across applies", {skip: process.platform === "win32"}, async (t) => {
  const f = await revertFixture(t, "codex", "sequential");
  const input = f.stage();
  const preview = previewCandidateApply(input);

  const countInitBare = (calls: string[]) => calls.filter((line) => line.includes("init --bare")).length;

  withGitSpy((calls) => {
    const result = applyCandidate(input, preview.digest);
    const firstApplyInits = countInitBare(calls());
    assert.equal(firstApplyInits, 1, `expected 1 isolated reverse computation during apply, saw ${firstApplyInits}`);
    commit(f.root, result);
  });

  // Standalone proof outside the scope computes fresh every time.
  const f2 = await revertFixture(t, "codex", "sequential");
  const op = { ...f2.operation, commits: f2.operation.commits, revertCommits: f2.operation.revertCommits };
  const delivery = { trackId: "sample", nodes: JSON.parse(f2.files[f2.operation.originalExecutionPath]!).nodes };
  withGitSpy((calls) => {
    requireRevertGitProof(f2.root, op, delivery);
    requireRevertGitProof(f2.root, op, delivery);
    assert.equal(countInitBare(calls()), 2, "calls outside withRevertProofScope must not reuse cached proofs");
  });

  // Inside a single scope, immutable proof is reused, but adding a replace ref bypasses the cache.
  withGitSpy((calls) => {
    withRevertProofScope(() => {
      const firstSelected = requireRevertGitProof(f2.root, op, delivery);
      firstSelected.clear();
      const afterFirst = countInitBare(calls());
      assert.equal(afterFirst, 1);
      const secondSelected = requireRevertGitProof(f2.root, op, delivery);
      assert.ok(secondSelected.size > 0);
      assert.equal(countInitBare(calls()), 1, "expected cache hit inside scope without replace refs");
      const target = f2.operation.commits[0]!;
      const replacement = git(f2.root, "commit-tree", `${target}^{tree}`, "-p", git(f2.root, "rev-parse", `${target}^`), "-m", "replacement");
      git(f2.root, "replace", target, replacement);
      requireRevertGitProof(f2.root, op, delivery);
      assert.equal(countInitBare(calls()), 2, "replace refs must bypass isolated reverse cache");
      git(f2.root, "replace", "-d", target);
      const prior = process.env.GIT_REPLACE_REF_BASE;
      try {
        process.env.GIT_REPLACE_REF_BASE = "refs/custom-replacements/";
        requireRevertGitProof(f2.root, op, delivery);
        assert.equal(countInitBare(calls()), 3, "custom replacement namespaces must bypass cached results");
      } finally {
        if (prior === undefined) delete process.env.GIT_REPLACE_REF_BASE;
        else process.env.GIT_REPLACE_REF_BASE = prior;
      }
    });
  });
});

test("revert apply still rejects working-tree drift between preview and promotion", async (t) => {
  const f = await revertFixture(t, "codex", "parallel");
  const input = f.stage();
  const preview = previewCandidateApply(input);
  write(f.root, "drift.txt", "unapproved drift\n");
  assert.throws(() => applyCandidate(input, preview.digest), /Product content changed|changed after approval/);
});

test("captureRepositoryBasis streams large files, rejects symlink parents and fails fast on requireGit", (t) => {
  const root = mkdtempSync(join(tmpdir(), "cadre-basis-perf-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  write(root, "deep/a/b/c/file1.txt", "one\n");
  write(root, "deep/a/b/c/file2.txt", "two\n");
  const large = Buffer.alloc(3 * 64 * 1024 + 17, 0x61);
  large[1024] = 0x00;
  large[large.length - 1] = 0xff;
  writeFileSync(join(root, "deep/a/b/c/large.bin"), large);
  const expectedLargeHash = createHash("sha256").update(large).digest("hex");

  assert.throws(
    () => captureRepositoryBasis(root, false, undefined, { requireGit: true }),
    /not a git repository/i
  );

  git(root, "init", "-b", "main");
  git(root, "config", "user.name", "Basis Fixture");
  git(root, "config", "user.email", "basis@example.test");
  git(root, "add", ".");
  git(root, "commit", "-m", "init");

  const basis = captureRepositoryBasis(root, false, undefined, { requireGit: true });
  const largeEntry = basis.files.find((entry) => entry.path === "deep/a/b/c/large.bin");
  assert.equal(largeEntry?.kind, "file");
  assert.equal(largeEntry?.sha256, expectedLargeHash);

  const outside = mkdtempSync(join(tmpdir(), "cadre-basis-outside-"));
  t.after(() => rmSync(outside, { recursive: true, force: true }));
  write(outside, "secret.txt", "nope\n");
  symlinkSync(outside, join(root, "linked"));
  write(root, "linked-file.txt", "ok\n");
  rmSync(join(root, "deep/a/b/c"), { recursive: true, force: true });
  symlinkSync(outside, join(root, "deep/a/b/c"));
  assert.throws(() => captureRepositoryBasis(root), /Unsafe repository input symlink parent/);
});

test("previewProjectInitCandidate skips redundant rev-parse --show-toplevel probe", {skip: process.platform === "win32"}, (t) => {
  const root = mkdtempSync(join(tmpdir(), "cadre-init-probe-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  git(root, "init", "-b", "main");
  git(root, "config", "user.name", "Init Fixture");
  git(root, "config", "user.email", "init@example.test");
  write(root, "app.js", "export const ok = true;\n");
  git(root, "add", ".");
  git(root, "commit", "-m", "initial");

  const stagedFiles = ["product.md", "guidelines.md", "tech-stack.md"];
  prepareCandidateStage(root, "create", stagedFiles);
  for (const file of stagedFiles) write(root, `.cadre/stage/create/${file}`, `# ${file}\nSmall test app.\n`);
  const input = {
    projectRoot: root,
    projectName: "InitProbe",
    context: "brownfield" as const,
    gitDisposition: "existing" as const,
    baseCommit: git(root, "rev-parse", "HEAD"),
    approvedAt: "2026-12-22T00:00:00.000Z",
    stagedFiles,
    styleguideIds: ["project/styleguides/general"]
  };

  withGitSpy((calls) => {
    const proposal = previewProjectInitCandidate(input);
    assert.ok(proposal.digest);
    const toplevelCalls = calls().filter((line) => line.includes("rev-parse --show-toplevel")).length;
    assert.equal(toplevelCalls, 1, `expected 1 rev-parse --show-toplevel call, saw ${toplevelCalls}`);
  });
});

test("requireRefreshArchives indexes large multi-track moves and preserves mismatch errors", (t) => {
  const root = mkdtempSync(join(tmpdir(), "cadre-archive-index-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  write(root, ".cadre/workflow.md", "<!-- cadre:refresh-archival:v1 -->\n");

  const selected = Array.from({ length: 12 }, (_, i) => `track-${i}`);
  const files: Array<{ path: string; content: string | null; before?: string | null }> = [
    {
      path: ".cadre/project.json",
      content: json({ history: [{ action: "refresh", commit: "op:refresh-batch", selectedTracks: selected }] })
    }
  ];
  for (const id of selected) {
    const state = json({ trackId: id, title: id, type: "feature", status: "completed", revision: 1, operation: null, history: [] });
    const archived = json({ trackId: id, title: id, type: "feature", status: "archived", checkpoint: "archived", revision: 1, operation: null, history: [{ action: "archive", commit: "op:refresh-batch" }] });
    files.push({ path: `.cadre/tracks/${id}/state.json`, content: null, before: createHash("sha256").update(state).digest("hex") });
    files.push({ path: `.cadre/archive/${id}/state.json`, content: archived, before: null });
    write(root, `.cadre/tracks/${id}/state.json`, state);
    for (let j = 0; j < 10; j++) {
      const body = `artifact ${id}-${j}\n`;
      write(root, `.cadre/tracks/${id}/note-${j}.md`, body);
      files.push({ path: `.cadre/tracks/${id}/note-${j}.md`, content: null, before: createHash("sha256").update(body).digest("hex") });
      files.push({ path: `.cadre/archive/${id}/note-${j}.md`, content: body, before: null });
    }
  }
  const result = requireRefreshArchives(root, files);
  assert.equal(result.paths.size, selected.length * 11 * 2);

  const missingAddition = files.filter((file) => file.path !== ".cadre/archive/track-5/note-3.md");
  assert.throws(() => requireRefreshArchives(root, missingAddition), /complete archive move for track-5/);
  const extraUnselected = [...files, { path: ".cadre/archive/other/state.json", content: "{}\n", before: null }];
  assert.throws(() => requireRefreshArchives(root, extraUnselected), /cannot delete or archive an unselected artifact/);
});

test("requireProjectOverlay reads project.json once when absent from overlay", (t) => {
  const root = mkdtempSync(join(tmpdir(), "cadre-overlay-reads-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  write(root, ".cadre/project.json", json({
    schemaVersion: 2,
    runtimeVersion: "4.5.0",
    templateSetVersion: "v11",
    project: { name: "Overlay", context: "greenfield" },
    setup: { status: "completed", checkpoint: "completed", commit: "a".repeat(40), artifactProgress: [] }
  }));
  write(root, ".cadre/.gitignore", "/.worktrees/\n/wisps/\n/stage/\n/.build-cache/cadre/\n");
  write(root, ".cadre/workflow.md", "# Workflow\n");
  const metrics = inspectionMetrics();
  inspectOnce(() => requireProjectOverlay(root, []), metrics);
  assert.equal(metrics.reusedReads, 0);
  assert.equal(metrics.fileReads, 3);
});

test("worktree listing falls back when Git does not support NUL output", {skip: process.platform === "win32"}, t => {
  const root = mkdtempSync(join(tmpdir(), "cadre older git "));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  git(root, "init", "-b", "main");
  git(root, "-c", "user.name=Fixture", "-c", "user.email=f@example.test", "commit", "--no-gpg-sign", "--allow-empty", "-m", "first");
  const expected = managedWorktreeStatus(root);
  assert.equal(expected.worktrees[0]?.branch, "main");
  withGitSpy(calls => {
    assert.deepEqual(managedWorktreeStatus(root), expected);
    assert.equal(calls().filter(line => line.includes("worktree list")).length, 2);
  }, true);
});

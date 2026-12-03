import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fixture, commit, read, write, git, json, revisedFiles } from "./helpers/revision-fixture.js";
import { prepareCandidateStage } from "../src/domain/staging.js";
import { previewCandidateApply, applyCandidate, type CandidateApplyInput } from "../src/domain/candidate-apply.js";
import { TEMPLATE_SET_VERSION } from "../src/domain/version.js";
import { readTrackDesign } from "../src/domain/design.js";
import { validateProject, type TrackState } from "../src/domain/state.js";

function prepare(root: string, workflow: CandidateApplyInput["workflow"], files: Record<string, string>) {
  const input = { projectRoot: root, candidateId: `${workflow}-legacy`, workflow, files: Object.keys(files) };
  prepareCandidateStage(root, input.candidateId, input.files);
  for (const [path, body] of Object.entries(files)) write(root, `.cadre/stage/${input.candidateId}/${path}`, body);
  return input;
}

function refreshFiles(root: string, id = "contract"): Record<string, string> {
  return { "project.json": read(root, ".cadre/project.json"),
    "workflow.md": readFileSync(new URL(`../templates/${TEMPLATE_SET_VERSION}/init/workflow.md`, import.meta.url), "utf8"),
    [`refreshes/refresh-${id}.md`]: "# Refresh\nAdopt the current contract; preserve unchanged historical tracks.\n" };
}

async function legacyFixture(t: Parameters<typeof fixture>[0]) {
  const f = await fixture(t);
  const project = JSON.parse(read(f.root, ".cadre/project.json"));
  write(f.root, ".cadre/project.json", json({ ...project, templateSetVersion: "v8" }));
  write(f.root, ".cadre/workflow.md", readFileSync(new URL("../templates/v8/init/workflow.md", import.meta.url), "utf8"));
  git(f.root, "add", ".cadre"); git(f.root, "commit", "-m", "fixture: v8 project contract");
  const files = Object.fromEntries(["spec.md", "plan.md", "learning.md", "dependency-context.json"].map(
    (file) => [file, read(f.root, `.cadre/tracks/sample/${file}`)]));
  const state: TrackState = { ...f.load(), trackId: "legacy", title: "Legacy", commits: {}, history: [] };
  delete state.design;
  files["state.json"] = json(state);
  files["dependency-context.json"] = json({ ...JSON.parse(files["dependency-context.json"]!), schemaVersion: 1 });
  const input = prepare(f.root, "track", files);
  commit(f.root, applyCandidate(input, previewCandidateApply(input).digest));
  return { ...f, loadLegacy: () => JSON.parse(read(f.root, ".cadre/tracks/legacy/state.json")) as TrackState };
}

function legacyRevision(root: string, state: TrackState): Record<string, string> {
  const files = revisedFiles(root, state as unknown as Record<string, unknown>);
  files["dependency-context.json"] = json({ ...JSON.parse(files["dependency-context.json"]), schemaVersion: 1 });
  return files;
}

for (const alreadyAdopted of [false, true]) test(`Refresh revision enforces design and dependency coverage ${alreadyAdopted ? "after v9 adoption" : "during v8 adoption"}`, async (t) => {
  const f = await legacyFixture(t);
  if (alreadyAdopted) {
    const adoption = prepare(f.root, "refresh", refreshFiles(f.root));
    commit(f.root, applyCandidate(adoption, previewCandidateApply(adoption).digest));
  }
  const files = { ...refreshFiles(f.root, "revision"), ...Object.fromEntries(Object.entries(legacyRevision(f.root, f.loadLegacy()))
    .map(([path, body]) => [`tracks/legacy/${path}`, body])) };
  const before = read(f.root, ".cadre/tracks/legacy/state.json"), head = git(f.root, "rev-parse", "HEAD");
  let input = prepare(f.root, "refresh", files);
  assert.throws(() => previewCandidateApply(input), /explicit design assessment/);
  const state = JSON.parse(files["tracks/legacy/state.json"]!);
  state.design = { required: !alreadyAdopted, rationale: alreadyAdopted ? "Established local pattern" : "Cross-component architecture", revision: alreadyAdopted ? 0 : 1 };
  files["tracks/legacy/state.json"] = json(state);
  if (!alreadyAdopted) {
    assert.throws(() => previewCandidateApply(prepare(f.root, "refresh", files)), /Required design.md is missing/);
    files["tracks/legacy/design.md"] = "# Design\n- Design revision: 1\n## Approach\nUse the established queue for FR-001.\n## Interfaces and data flow\nQueue to handler.\n## Failure handling\nRetry safely.\n## Alternatives and decisions\nKeep the approved queue over a new service.\n## Verification approach\nAC-001: inject a crash before acknowledgement.\n";
  }
  input = prepare(f.root, "refresh", files);
  assert.throws(() => previewCandidateApply(input), /dependency-context schemaVersion 2/);
  assert.equal(read(f.root, ".cadre/tracks/legacy/state.json"), before);
  assert.equal(git(f.root, "rev-parse", "HEAD"), head);
  files["tracks/legacy/dependency-context.json"] = json({ ...JSON.parse(files["tracks/legacy/dependency-context.json"]!), schemaVersion: 2 });
  input = prepare(f.root, "refresh", files);
  commit(f.root, applyCandidate(input, previewCandidateApply(input).digest));
  assert.equal(JSON.parse(read(f.root, ".cadre/project.json")).templateSetVersion, TEMPLATE_SET_VERSION);
  assert.equal(f.loadLegacy().revision, 2);
  assert.deepEqual(f.loadLegacy().design, state.design);
  assert.equal(JSON.parse(read(f.root, ".cadre/tracks/legacy/dependency-context.json")).schemaVersion, 2);
  assert.equal(readTrackDesign(f.root, ".cadre/tracks/legacy", f.loadLegacy()), files["tracks/legacy/design.md"] ?? null);
  assert.deepEqual(validateProject(f.root).errors, []);
});

test("context-only Refresh preserves legacy tracks during adoption and subsequent v9 maintenance", async (t) => {
  const f = await legacyFixture(t), before = f.loadLegacy();
  assert.ok(Array.isArray(before.history));
  const artifacts = Object.fromEntries(["spec.md", "plan.md", "learning.md", "dependency-context.json"].map(
    (file) => [file, read(f.root, `.cadre/tracks/legacy/${file}`)]));
  for (const pass of [1, 2]) {
    const files = refreshFiles(f.root, `maintenance-${pass}`);
    const input = prepare(f.root, "refresh", files);
    commit(f.root, applyCandidate(input, previewCandidateApply(input).digest));
    const after = f.loadLegacy();
    assert.ok(Array.isArray(after.history));
    assert.deepEqual(after, { ...before, history: after.history });
    assert.deepEqual(after.history.slice(0, before.history.length), before.history);
    assert.equal(after.history.length, before.history.length + pass);
    assert.equal(Object.hasOwn(after, "design"), false);
    for (const [file, body] of Object.entries(artifacts)) assert.equal(read(f.root, `.cadre/tracks/legacy/${file}`), body);
    assert.deepEqual(validateProject(f.root).errors, []);
  }
});

test("legacy revise retains its existing contract until approved Refresh adoption", async (t) => {
  const f = await legacyFixture(t);
  const input = prepare(f.root, "revise", legacyRevision(f.root, f.loadLegacy()));
  commit(f.root, applyCandidate(input, previewCandidateApply(input).digest));
  assert.equal(JSON.parse(read(f.root, ".cadre/project.json")).templateSetVersion, "v8");
  assert.equal(f.loadLegacy().revision, 2);
  assert.equal(Object.hasOwn(f.loadLegacy(), "design"), false);
  assert.equal(JSON.parse(read(f.root, ".cadre/tracks/legacy/dependency-context.json")).schemaVersion, 1);
  assert.deepEqual(validateProject(f.root).errors, []);
});

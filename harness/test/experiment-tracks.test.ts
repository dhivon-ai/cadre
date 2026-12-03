import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { applyCandidate, previewCandidateApply, type CandidateApplyInput } from "../src/domain/candidate-apply.js";
import { prepareCandidateStage } from "../src/domain/staging.js";
import { dependencySources } from "../src/domain/dependency-context.js";
import { CadreError } from "../src/domain/errors.js";
import { describeDecision, experimentDecisions, experimentsAdopted, EXPERIMENTS_CONTRACT, validateExperimentLinks, type LinkedTrack } from "../src/domain/experiment-links.js";
import { requireSupportedProjectFormat } from "../src/domain/project-format.js";
import { buildTracks } from "../src/domain/tracks-index.js";
import { formatStatus, validateProject } from "../src/domain/state.js";
import { isNewerThanRuntime, hasTemplateContract, CADRE_RUNTIME_VERSION } from "../src/domain/version.js";
import { deriveNextStep } from "../src/domain/next-step.js";
import { fixture, finishCurrent, commit, stage, read, write, git, json, revisedFiles } from "./helpers/revision-fixture.js";

const experiment = (status = "completed"): LinkedTrack => ({ trackId: "exp", type: "experiment", status, dependencies: [] });
const rules = (tracks: LinkedTrack[], adopted = true) => { const errors: string[] = []; validateExperimentLinks(tracks, adopted, errors); return errors; };

test("experiment link rules forbid dependencies and keep one decision per experiment", () => {
  assert.deepEqual(rules([experiment(), { trackId: "adopt", type: "feature", status: "planned", promotes: "exp", dependencies: [] }]), []);
  assert.deepEqual(rules([experiment(), { trackId: "drop", type: "bug", status: "planned", withdraws: "exp", dependencies: [] }]), []);
  assert.match(rules([experiment("in_progress"), { trackId: "next", type: "feature", status: "drafting-spec", dependencies: ["exp"] }]).join(), /cannot depend on experiment exp/);
  assert.match(rules([experiment("archived"), { trackId: "next", type: "feature", status: "planned", dependencies: ["exp"] }]).join(), /cannot depend on experiment exp/);
  assert.match(rules([experiment("in_progress"), { trackId: "adopt", type: "feature", status: "planned", promotes: "exp" }]).join(), /before the experiment is completed/);
  assert.match(rules([experiment(), { trackId: "adopt", type: "bug", status: "planned", promotes: "exp" }]).join(), /only a feature track can promote/);
  assert.match(rules([experiment(), { trackId: "drop", type: "feature", status: "planned", withdraws: "exp" }]).join(), /only a bug track can withdraw/);
  assert.match(rules([experiment(), { trackId: "other", type: "experiment", status: "planned", promotes: "exp" }]).join(), /experiment cannot promote/);
  assert.match(rules([experiment(), { trackId: "both", type: "feature", status: "planned", promotes: "exp", withdraws: "exp" }]).join(), /both promote and withdraw/);
  assert.match(rules([{ trackId: "plain", type: "feature", status: "completed" }, { trackId: "adopt", type: "feature", status: "planned", promotes: "plain" }]).join(), /not an experiment/);
  assert.match(rules([{ trackId: "adopt", type: "feature", status: "planned", promotes: "missing" }]).join(), /unknown track missing/);
  assert.match(rules([{ trackId: "adopt", type: "feature", status: "planned", promotes: "../exp" }]).join(), /must be a track ID/);
  assert.match(rules([experiment(), { trackId: "a", type: "feature", status: "planned", promotes: "exp" }, { trackId: "b", type: "bug", status: "planned", withdraws: "exp" }]).join(),
    /exp: experiment has more than one deciding track \(a, b\)/);
});

test("experiments and their links require the adopted v11 contract", () => {
  assert.match(rules([experiment()], false).join(), /require the v11 experiments workflow contract/);
  assert.match(rules([{ trackId: "adopt", type: "feature", status: "planned", promotes: "exp" }], false).join(), /promotes requires the v11/);
  assert.deepEqual(rules([{ trackId: "plain", type: "feature", status: "planned", dependencies: [] }], false), []);
  assert.equal(experimentsAdopted("v11", `# Workflow\n${EXPERIMENTS_CONTRACT}\n`), true);
  assert.equal(experimentsAdopted("v11", "# Workflow\n"), false);
  assert.equal(experimentsAdopted("v10", EXPERIMENTS_CONTRACT), false);
});

test("disposition is derived from the deciding track", () => {
  const decide = (status: string, field: "promotes" | "withdraws") => describeDecision(experimentDecisions([experiment(),
    { trackId: "next", type: field === "promotes" ? "feature" : "bug", status, [field]: "exp" }]).get("exp"));
  assert.equal(describeDecision(experimentDecisions([experiment()]).get("exp")), "undecided");
  assert.equal(decide("planned", "promotes"), "promotion pending in next");
  assert.equal(decide("archived", "promotes"), "promoted by next");
  assert.equal(decide("completed", "withdraws"), "withdrawn by next");
  assert.equal(experimentDecisions([experiment(), { trackId: "next", type: "feature", status: "completed", promotes: "exp" }]).get("exp")?.settled, true);
});

test("tracks.md gains a Decision column only when the project has an experiment", () => {
  const plain = [{ id: "a", title: "A", type: "feature", status: "planned", revision: 1 }];
  assert.equal(buildTracks(plain), "# Tracks\n\nGenerated from track-local `state.json` files by the Cadre MCP server.\n\n| Track | Type | Status | Revision |\n| --- | --- | --- | ---: |\n| `a` A | feature | planned | 1 |\n");
  const index = buildTracks([...plain, { id: "exp", title: "Exp", type: "experiment", status: "completed" }, { id: "keep", title: "Keep", type: "feature", status: "planned", promotes: "exp" }]);
  assert.match(index, /\| Track \| Type \| Status \| Revision \| Decision \|/);
  assert.match(index, /\| `a` A \| feature \| planned \| 1 \| — \|/);
  assert.match(index, /\| `exp` Exp \| experiment \| completed \| 1 \| promotion pending in keep \|/);
  assert.match(index, /\| `keep` Keep \| feature \| planned \| 1 \| promotes `exp` \|/);
});

test("version checks are ordered and newer projects ask for a newer runtime", () => {
  assert.equal(hasTemplateContract("v11", "v9"), true);
  assert.equal(hasTemplateContract("v9", "v9"), true);
  assert.equal(hasTemplateContract("v8", "v9"), false);
  assert.equal(hasTemplateContract("v1x", "v3"), false);
  assert.equal(hasTemplateContract(undefined, "v3"), false);
  assert.equal(isNewerThanRuntime({ runtimeVersion: CADRE_RUNTIME_VERSION, templateSetVersion: "v12" }), true);
  assert.equal(isNewerThanRuntime({ runtimeVersion: "99.0.0", templateSetVersion: "v11" }), true);
  assert.equal(isNewerThanRuntime({ runtimeVersion: "3.9.0", templateSetVersion: "v10" }), false);
  assert.throws(() => requireSupportedProjectFormat({ schemaVersion: 2, runtimeVersion: CADRE_RUNTIME_VERSION, templateSetVersion: "v12" }),
    (error: unknown) => error instanceof CadreError && error.code === "RUNTIME_UPGRADE_REQUIRED" && !/3\.9\.0/.test(error.message));
  assert.throws(() => requireSupportedProjectFormat({ schemaVersion: 2, runtimeVersion: "3.8.0", templateSetVersion: "v4" }),
    (error: unknown) => error instanceof CadreError && error.code === "PROJECT_UPGRADE_REQUIRED");
});

test("v11 templates carry the experiments contract and leave v10 frozen", () => {
  const v11 = (path: string) => readFileSync(new URL(`../templates/v11/${path}`, import.meta.url), "utf8");
  const v10 = (path: string) => readFileSync(new URL(`../templates/v10/${path}`, import.meta.url), "utf8");
  assert.ok(v11("init/workflow.md").includes(EXPERIMENTS_CONTRACT));
  assert.ok(!v10("init/workflow.md").includes(EXPERIMENTS_CONTRACT));
  assert.match(v11("track/state.json"), /feature\|bug\|experiment/);
  assert.match(v10("track/state.json"), /"\{\{feature\|bug\}\}"/);
  const spec = v11("track/experiment-spec.md");
  for (const heading of ["Hypothesis", "Measures and method", "Decision criteria", "Footprint", "Withdrawal plan", "Functional Requirements",
    "Non-Functional Requirements", "Acceptance Criteria", "Dependencies", "Additional Information", "Dependent-track impact"]) assert.match(spec, new RegExp(`^## ${heading}$`, "m"));
});

type Fixture = Awaited<ReturnType<typeof fixture>>;
async function complete(f: Fixture, id = "sample") {
  const {root, call} = f;
  if (id !== "sample") { write(root, "second.txt", `${id} baseline\n`); git(root, "add", "second.txt"); git(root, "commit", "-m", `fixture: ${id} baseline`); }
  await call("execution_start", {projectRoot: root, trackId: id, approvalMode: "track", requestedMode: "sequential"});
  await finishCurrent(root, call, JSON.parse(read(root, `.cadre/tracks/${id}/state.json`)).operation.executionId, id);
  const review = await call("review_complete", {request: {mode: "prepare", projectRoot: root, trackId: id, approval: "Explicit fixture approval of clean review"}});
  commit(root, (await call("review_complete", {request: {mode: "apply", proposalToken: review.proposalToken}})).receipt);
}
function trackCandidate(root: string, id: string, state: Record<string, unknown>, context: Record<string, unknown>, design?: string): CandidateApplyInput {
  const base = JSON.parse(read(root, ".cadre/tracks/sample/state.json"));
  const files: Record<string, string> = {
    ...(design === undefined ? {} : { "design.md": design }),
    "spec.md": read(root, ".cadre/tracks/sample/spec.md"),
    "plan.md": read(root, ".cadre/tracks/sample/plan.md").replaceAll(/\[x\]/g, "[ ]").replaceAll(/ <!-- commit: [^>]+ -->/g, "").replaceAll(/- Phase completion commit: .+/g, "- Phase completion commit: pending"),
    "learning.md": read(root, ".cadre/tracks/sample/learning.md"),
    "state.json": json({...base, trackId: id, title: id, status: "planned", checkpoint: "ready", commits: {}, dependencies: [], lastExecution: null, reviewCycles: [], history: [], type: "feature", ...state}),
    "dependency-context.json": json({schemaVersion: 2, specRevision: 1, planRevision: 1, dependencies: [], ...context})
  };
  const input = {projectRoot: root, candidateId: `track-${id}`, workflow: "track" as const, files: Object.keys(files)};
  prepareCandidateStage(root, input.candidateId, input.files);
  for (const [path, body] of Object.entries(files)) write(root, `.cadre/stage/${input.candidateId}/${path}`, body);
  return input;
}
function selection(input: CandidateApplyInput) { const preview = previewCandidateApply(input); assert.ok("selectedTracks" in preview); return preview.selectedTracks; }
const refresh = (root: string) => stage(root, "refresh", {"project.json": read(root, ".cadre/project.json"),
  "refreshes/refresh-maintenance.md": "# Maintenance\nAssessed completed work; no new reusable lessons.\n"});

test("an experiment completes, stays out of the archive until decided, and is promoted by a successor feature", async (t) => {
  const f = await fixture(t, "codex", "experiment"), {root} = f;
  await complete(f);
  assert.deepEqual(validateProject(root).errors, []);
  assert.deepEqual(validateProject(root).warnings, []);
  assert.match(read(root, ".cadre/tracks.md"), /\| `sample` Sample \| experiment \| completed \| 1 \| undecided \|/);
  const status = formatStatus(root).text;
  assert.match(status, /sample \[experiment\] completed;.*next=decide; decision=undecided/);
  assert.match(status, /undecided_experiments=1/);
  assert.equal(deriveNextStep(root, validateProject(root).states.get("sample"), { experiment: experimentDecisions([{ trackId: "sample", type: "experiment", status: "completed" }]).get("sample") })?.action, "await_decision");

  assert.deepEqual(selection(refresh(root)), []);
  assert.throws(() => previewCandidateApply({...refresh(root), selectedTracks: ["sample"]}),
    (error: unknown) => error instanceof CadreError && error.code === "EXPERIMENT_UNDECIDED");

  const dependent = trackCandidate(root, "dependent", {dependencies: ["sample"]}, {dependencies: ["sample"], ...dependencySources(root, ["sample"], undefined, 2), constraints: [
    {id: "source", text: "Builds on the experiment", sources: dependencySources(root, ["sample"], undefined, 2).sources.map((source) => source.path)}]});
  assert.throws(() => previewCandidateApply(dependent), /cannot depend on experiment sample/);

  const evidence = dependencySources(root, [], undefined, 2, "sample");
  assert.deepEqual(evidence.sources.map((source) => source.path), [".cadre/tracks/sample/learning.md", ".cadre/tracks/sample/spec.md"]);
  assert.equal(evidence.graphHash, dependencySources(root, [], undefined, 2).graphHash);
  const stale = trackCandidate(root, "adopt", {promotes: "sample"}, {...dependencySources(root, [], undefined, 2), constraints: []});
  assert.throws(() => previewCandidateApply(stale), /Dependency source coverage is missing or stale/);
  const adopt = trackCandidate(root, "adopt", {promotes: "sample"}, {...evidence,
    constraints: [{id: "measured", text: "Keep only the behaviour the experiment measured", sources: evidence.sources.map((source) => source.path)}]});
  commit(root, applyCandidate(adopt, previewCandidateApply(adopt).digest));
  assert.deepEqual(validateProject(root).errors, []);
  assert.match(formatStatus(root).text, /decision=promotion pending in adopt/);
  assert.match(read(root, ".cadre/tracks.md"), /\| `adopt` adopt \| feature \| planned \| 1 \| promotes `sample` \|/);

  const parents = ["adopt"];
  const sources = dependencySources(root, parents, undefined, 2);
  const consumer = trackCandidate(root, "consumer", {dependencies: parents}, {dependencies: parents, ...sources,
    constraints: [{id: "promotion", text: "Use the promoted feature", sources: sources.sources.map(source => source.path)}]});
  commit(root, applyCandidate(consumer, previewCandidateApply(consumer).digest));
  const startConsumer = () => f.call("execution_start", {projectRoot: root, trackId: "consumer", approvalMode: "track"});
  const consumerState = ".cadre/tracks/consumer/state.json";
  const beforeStart = read(root, consumerState);
  await assert.rejects(startConsumer, /incomplete dependency adopt/);
  assert.equal(read(root, consumerState), beforeStart);
  assert.equal(existsSync(join(root, ".cadre/tracks/consumer/executions")), false);

  const second = trackCandidate(root, "withdraw", {type: "bug", withdraws: "sample"}, {...evidence,
    constraints: [{id: "measured", text: "Remove the experiment", sources: evidence.sources.map((source) => source.path)}]});
  assert.throws(() => previewCandidateApply(second), /more than one deciding track \(adopt, withdraw\)/);

  assert.deepEqual(selection(refresh(root)), []);
  await complete(f, "adopt");
  const input = refresh(root), selected = selection(input);
  assert.ok(selected.includes("sample") && selected.includes("adopt"));
  commit(root, applyCandidate(input, previewCandidateApply(input).digest));
  assert.deepEqual(validateProject(root).errors, []);
  assert.match(read(root, ".cadre/tracks.md"), /\| `sample` Sample \| experiment \| archived \| 1 \| promoted by adopt \|/);
  await startConsumer();
  assert.equal(JSON.parse(read(root, consumerState)).status, "in_progress");
  assert.deepEqual(validateProject(root).errors, []);
});

test("revisions and planning cannot change a track's type", async (t) => {
  const f = await fixture(t), {root} = f;
  const input = stage(root, "revise", revisedFiles(root, {...f.load(), type: "bug"}));
  assert.throws(() => previewCandidateApply(input), /preserve track type/);
});

test("withdrawal fallback returns the experiment's approved design and blocks on missing or drifted design", async (t) => {
  const f = await fixture(t), {root, call} = f;
  const design = ["# Design", "- Design revision: 1", ...["Approach", "Interfaces and data flow", "Failure handling",
    "Alternatives and decisions", "Verification approach"].map(heading => `## ${heading}\nUse the approved retry contract.`)].join("\n");
  const experiment = trackCandidate(root, "trial", {type: "experiment",
    design: {required: true, rationale: "Changes the retry contract", revision: 1}}, {...dependencySources(root, [], undefined, 2), constraints: []}, design);
  commit(root, applyCandidate(experiment, previewCandidateApply(experiment).digest));
  await complete(f, "trial");
  const evidence = dependencySources(root, [], undefined, 2, "trial");
  const withdrawal = trackCandidate(root, "withdraw", {type: "bug", withdraws: "trial"}, {...evidence,
    constraints: [{id: "rollback", text: "Restore the original retry contract", sources: evidence.sources.map(source => source.path)}]});
  commit(root, applyCandidate(withdrawal, previewCandidateApply(withdrawal).digest));

  const context = () => call("context_read", {projectRoot: root, trackId: "withdraw", maxBytes: 65536});
  assert.equal((await context()).dependencyContext.mode, "approved");
  unlinkSync(join(root, ".cadre/tracks/withdraw/dependency-context.json"));
  const recovered = await context();
  assert.equal(recovered.dependencyContext.mode, "full-source-fallback");
  assert.equal(recovered.contextReady, true);
  const designPath = ".cadre/tracks/trial/design.md";
  assert.ok(recovered.excerpts.some((excerpt: {path: string; content: string}) => excerpt.path === designPath && excerpt.content === design));
  write(root, designPath, design + "\nUnapproved constraint.");
  const drifted = await context();
  assert.equal(drifted.contextReady, false);
  assert.match(drifted.errors.join("\n"), /Approved design changed/);
  unlinkSync(join(root, designPath));
  const missing = await context();
  assert.equal(missing.contextReady, false);
  assert.match(missing.errors.join("\n"), /Required design.md is missing/);
});

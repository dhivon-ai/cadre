import assert from "node:assert/strict";
import test from "node:test";
import { rmSync } from "node:fs";
import { fixture, stage, commit, read, write, git, json, originalPlan, finishCurrent } from "./helpers/revision-fixture.js";
import { previewCandidateApply, applyCandidate } from "../src/domain/candidate-apply.js";
import { prepareCandidateStage } from "../src/domain/staging.js";
import { readContext } from "../src/domain/context.js";
import { contentHash } from "../src/domain/memory.js";
import { decisionDigest, type DecisionInput, type DecisionResolution } from "../src/domain/decisions.js";
import { previewExecutionCheckpoint, applyExecutionCheckpoint, previewExecutionNodesUpdate, previewExecutionFinish, readExecution, executionSchedulerView,
  type ExecutionCheckpointInput, applyExecutionStart, previewExecutionStart, requireTrackExecutionAuthority } from "../src/domain/execution.js";
import { previewWorktreeCreate, applyWorktreeCreate, previewWorktreeIntegration } from "../src/domain/worktrees.js";
import { validateDesign, readTrackDesign } from "../src/domain/design.js";
import { dependencySources, inspectDependencyContext } from "../src/domain/dependency-context.js";
import { validateProject } from "../src/domain/state.js";
import { getTemplate } from "../src/domain/templates.js";
import { inspectOnce, inspectionMetrics } from "../src/domain/inspection.js";

const design = `# Design: Subject
- Design revision: 1
## Approach
Use the existing internal queue to satisfy FR-001.
## Interfaces and data flow
Retain public interfaces. The existing queue delivers to the local handler.
## Failure handling
Preserve retry semantics and transactional acknowledgement.
## Alternatives and decisions
Use the queue instead of the existing table: established ownership. Human-approved baseline.
## Verification approach
Reference AC-001: inject a crash before acknowledgement and verify one observable effect.
`;
const handoff = { decisions: [], failedApproaches: [], openQuestions: [], nextAction: "Continue", sources: [] };
const evidence = { verification: "Fixture behavior verified", authorization: "Explicit fixture authority" };
const resolution: DecisionResolution = { optionId: "queue", authority: "human", rationale: "Use existing ownership", authorization: "Fixture user selected queue for this exact question", verification: "Inspected existing queue contract" };

async function subject(t: Parameters<typeof fixture>[0], options: { design?: boolean; siblings?: boolean; client?: string } = {}) {
  const f = await fixture(t, options.client);
  const files: Record<string, string> = Object.fromEntries(["spec.md", "plan.md", "state.json", "learning.md", "dependency-context.json"].map((file) => [file, read(f.root, `.cadre/tracks/sample/${file}`)]));
  const state = JSON.parse(files["state.json"]!);
  files["state.json"] = json({ ...state, trackId: "subject", title: "Subject", commits: {}, history: [], design: { required: !!options.design, rationale: options.design ? "Cross-component retry ownership" : "Conventional local change", revision: options.design ? 1 : 0 } });
  if (options.design) files["design.md"] = design;
  if (options.siblings) files["plan.md"] = originalPlan.replace("- [ ] T1.2 User Manual Verification", "- [ ] T1.2 Independent\n  - Task dependencies: none\n  - Commit group: independent\n- [ ] T1.3 Dependent\n  - Task dependencies: T1.1\n  - Commit group: dependent\n- [ ] T1.4 User Manual Verification");
  const candidate = { projectRoot: f.root, candidateId: "track-subject", workflow: "track" as const, files: Object.keys(files) };
  prepareCandidateStage(f.root, candidate.candidateId, candidate.files);
  for (const [path, body] of Object.entries(files)) write(f.root, `.cadre/stage/${candidate.candidateId}/${path}`, body);
  commit(f.root, applyCandidate(candidate, previewCandidateApply(candidate).digest));
  const start = async (decisionPolicy?: "ask" | "technical-autopilot", approvalMode = "track") => {
    const result = await f.call("execution_start", { projectRoot: f.root, trackId: "subject", approvalMode, ...(decisionPolicy ? { decisionPolicy } : {}) });
    const scope = { projectRoot: f.root, trackId: "subject", executionId: result.execution.executionId as string };
    const checkpoint = (nodeId: string, action: Record<string, unknown>) => f.call("execution_checkpoint", { scope: { ...scope, nodeId }, action });
    return { scope, checkpoint, journal: () => readExecution(f.root, "subject", scope.executionId) };
  };
  const decision = (): DecisionInput => ({ id: "retry-store", question: "Which existing retry store satisfies AC-001?", category: "technical", affectedTasks: ["T1.1"], options: [{ id: "queue", description: "Existing queue" }, { id: "table", description: "Existing table" }], recommendation: "queue", evidence: "Inspected approved constraints", sources: [{ path: ".cadre/tracks/subject/spec.md", sha256: contentHash(files["spec.md"]!) }] });
  return { ...f, files, candidate, start, decision };
}

test("pending decisions gate direct and delegated paths while independent work stays ready", async (t) => {
  const f = await subject(t, { siblings: true }), e = await f.start(), value = f.decision();
  const worktreeInput = { ...e.scope, nodeId: "T1.1" };
  const worktree = previewWorktreeCreate(worktreeInput);
  await e.checkpoint("T1.1", { event: "record_decision", decision: value });
  assert.throws(() => applyWorktreeCreate(worktreeInput, worktree.digest, worktree), /pending material decision/);
  await e.checkpoint("P1", { event: "start" });
  const scheduler = executionSchedulerView(e.journal());
  assert.deepEqual(scheduler.readyTasks, ["T1.2"]);
  assert.ok(scheduler.blocked.includes("T1.3"));
  const checkpoint = (event: ExecutionCheckpointInput["event"], nodeId = "T1.1", extra = {}) => previewExecutionCheckpoint({ ...e.scope, nodeId, event, ...extra });
  assert.throws(() => checkpoint("start"), /pending material decision/);
  assert.throws(() => previewWorktreeCreate({ ...e.scope, nodeId: "T1.1" }), /pending material decision/);
  assert.throws(() => previewWorktreeIntegration({ ...e.scope, nodeId: "T1.1" }), /pending material decision/);
  const head = git(f.root, "rev-parse", "HEAD");
  assert.throws(() => checkpoint("complete_group", "T1.1", { commit: head, tasks: [{ nodeId: "T1.1", ...evidence, handoff }] }), /pending material decision/);
  assert.throws(() => checkpoint("record_verification", "T1.4", { ...evidence, commit: head }), /pending material decision/);
  assert.throws(() => checkpoint("complete", "P1", { ...evidence, commit: head }), /pending material decision/);
  assert.throws(() => previewExecutionNodesUpdate({ ...e.scope, updates: [{ nodeId: "T1.1", status: "running" }] }), /pending material decision/);
  assert.throws(() => previewExecutionFinish({ ...e.scope, headCommit: head, completedAt: new Date().toISOString() }), /pending material decision/);
  await e.checkpoint("T1.2", { event: "start" });
  await e.checkpoint("T1.1", { event: "resolve_decision", decisionId: value.id, expectedDecisionDigest: decisionDigest(value), resolution });
  assert.ok(executionSchedulerView(e.journal()).readyTasks.includes("T1.1"));
});

test("stale evidence requires reassessment; exact retries preserve resolutions", async (t) => {
  const f = await subject(t), e = await f.start(), value = f.decision();
  await e.checkpoint("P1", { event: "start" }); await e.checkpoint("T1.1", { event: "start" });
  write(f.root, "evidence.txt", "original"); value.sources = [{ path: "evidence.txt", sha256: contentHash("original") }];
  const record = { event: "record_decision", decision: value };
  await e.checkpoint("T1.1", record); await e.checkpoint("T1.1", record);
  assert.equal(e.journal().decisions?.length, 1);
  const scope = { ...e.scope, nodeId: "T1.1" };
  assert.throws(() => previewExecutionCheckpoint({ ...scope, event: "record_commit", ...evidence, commit: git(f.root, "rev-parse", "HEAD") }), /pending material decision/);
  const input: ExecutionCheckpointInput = { ...scope, event: "resolve_decision", decisionId: value.id, expectedDecisionDigest: decisionDigest(value), resolution };
  const prepared = previewExecutionCheckpoint(input);
  write(f.root, "evidence.txt", "changed");
  assert.throws(() => applyExecutionCheckpoint(input, prepared.digest, prepared), /evidence is stale/);
  const revised = { ...value, question: "Which store fits the updated evidence?", sources: [{ path: "evidence.txt", sha256: contentHash("changed") }] };
  await e.checkpoint("T1.1", { event: "record_decision", decision: revised, expectedDecisionDigest: decisionDigest(value) });
  assert.equal(e.journal().decisionHistory?.length, 1);
  assert.throws(() => previewExecutionCheckpoint(input), /current decision digest/);
  const action = { event: "resolve_decision", decisionId: value.id, expectedDecisionDigest: decisionDigest(revised), resolution };
  await e.checkpoint("T1.1", action); await e.checkpoint("T1.1", action);
  assert.throws(() => previewExecutionCheckpoint({ ...scope, ...action, event: "resolve_decision", resolution: { ...resolution, optionId: "table" } }), /Conflicting/);
});

for (const client of ["codex", "claude-code", "zed"]) test(`${client} transport enforces technical-only delegation`, async (t) => {
  const f = await subject(t, { client }), e = await f.start("technical-autopilot", "autonomous");
  assert.equal(e.journal().decisionAuthority?.policy, "technical-autopilot");
  for (const category of ["technical", "product", "external", "factual"] as const) {
    const value = { ...f.decision(), id: category, category };
    await e.checkpoint("T1.1", { event: "record_decision", decision: value });
    const input: ExecutionCheckpointInput = { ...e.scope, nodeId: "T1.1", event: "resolve_decision", decisionId: value.id, expectedDecisionDigest: decisionDigest(value), resolution: { ...resolution, authority: "delegated", authorization: "Persisted technical delegation" } };
    if (category === "technical") { const preview = previewExecutionCheckpoint(input); applyExecutionCheckpoint(input, preview.digest); }
    else assert.throws(() => previewExecutionCheckpoint(input), /Delegated resolution requires/);
  }
  assert.ok(readContext({ ...e.scope, nodeId: "T1.1" }).excerpts.some((item) => item.content.includes('"authority":"delegated"')));
  assert.equal((await f.call("project_status", { projectRoot: f.root, trackId: "subject", view: "implementation" })).valid, true);
});

test("ordinary Autonomous never grants decision delegation", async (t) => {
  const f = await subject(t), e = await f.start(undefined, "autonomous"), value = f.decision();
  assert.equal(e.journal().decisionAuthority?.policy, "ask");
  await e.checkpoint("T1.1", { event: "record_decision", decision: value });
  assert.throws(() => previewExecutionCheckpoint({ ...e.scope, nodeId: "T1.1", event: "resolve_decision", decisionId: value.id, expectedDecisionDigest: decisionDigest(value), resolution: { ...resolution, authority: "delegated" } }), /Delegated resolution requires/);
});

test("required design is approved, retrieved, reused and protected against silent edits", async (t) => {
  const f = await subject(t, { design: true });
  assert.deepEqual(validateProject(f.root).errors, []);
  const input = { projectRoot: f.root, trackId: "subject" };
  const first = readContext(input), warm = readContext({ ...input, retainedContextToken: first.retainedContextToken! });
  assert.equal(first.excerpts.find((item) => item.path.endsWith("/design.md"))?.content, design);
  assert.equal(warm.excerpts.find((item) => item.path.endsWith("/design.md"))?.content, "");
  assert.ok(warm.excerpts.find((item) => item.path.endsWith("/design.md"))?.reused);
  const e = await f.start("technical-autopilot");
  write(f.root, ".cadre/tracks/subject/design.md", design + "\nChanged constraint\n");
  assert.ok(readContext(input).errors.some((error) => error.includes("Approved design changed")));
  assert.throws(() => previewExecutionCheckpoint({ ...e.scope, nodeId: "P1", event: "start" }), /Approved design changed/);
});

test("execution verifies one plan and design receipt per inspection and rechecks on apply", async (t) => {
  const f = await subject(t, { design: true });
  const scope = { projectRoot: f.root, trackId: "subject", executionId: "perf-1" };
  const input = { ...scope, baseCommit: git(f.root, "rev-parse", "HEAD"), approvedAt: new Date().toISOString(),
    effectiveMode: "parallel" as const, requestedMode: "parallel" as const, maxWorkers: 2 };
  const start = inspectionMetrics(), create = inspectionMetrics(), integrate = inspectionMetrics();
  const preview = inspectOnce(() => previewExecutionStart(input), start);
  assert.equal(preview.journal.planCommit, input.baseCommit);
  assert.ok(start.gitProcesses <= 6, json(start));
  const designPath = ".cadre/tracks/subject/design.md";
  write(f.root, designPath, design + "\nChanged during approval\n");
  assert.throws(() => applyExecutionStart(input, preview.digest, preview), /Approved design changed/);
  write(f.root, designPath, design);
  applyExecutionStart(input, preview.digest, preview);
  const worker = { ...scope, nodeId: "T1.1" };
  const checkpoint = (event: ExecutionCheckpointInput["event"], nodeId: string, extra = {}) => {
    const request = { ...scope, nodeId, event, ...extra };
    applyExecutionCheckpoint(request, previewExecutionCheckpoint(request).digest);
  };
  checkpoint("start", "P1");
  const proposal = inspectOnce(() => {
    requireTrackExecutionAuthority(f.root, scope.trackId, scope.executionId);
    return previewWorktreeCreate(worker);
  }, create);
  assert.ok(create.gitProcesses <= 9, json(create));
  const tree = applyWorktreeCreate(worker, proposal.digest);
  checkpoint("start", worker.nodeId, {worktreePath: tree.path, branch: tree.branch});
  write(tree.path, "feature.txt", "new\n");
  git(tree.path, "add", "feature.txt");
  git(tree.path, "commit", "-m", "feat: worker");
  checkpoint("record_commit", worker.nodeId, {...evidence, commit: git(tree.path, "rev-parse", "HEAD")});
  const integration = inspectOnce(() => previewWorktreeIntegration(worker), integrate);
  assert.deepEqual(integration.changedFiles, ["feature.txt"]);
  assert.ok(integrate.gitProcesses <= 12, json(integrate));
  t.diagnostic(JSON.stringify({start: start.gitProcesses, create: create.gitProcesses, integrate: integrate.gitProcesses}));
  write(f.root, "changed -> .cadre/tracks/subject/state.json", "unrelated work");
  assert.throws(() => previewWorktreeIntegration(worker), /worktree is not clean/);
});

test("escaped Unicode context pages reconstruct exactly and retained bytes stay scoped to the section", async (t) => {
  const f = await subject(t);
  const body = '🧭"\n\t\u0003\\'.repeat(1500), path = ".cadre/product.md";
  write(f.root, path, body);
  const input = {projectRoot: f.root, scope: "project" as const, maxBytes: 4096};
  let page = readContext(input), assembled = "";
  for (;;) {
    assert.ok(Buffer.byteLength(JSON.stringify(page)) <= input.maxBytes);
    for (const excerpt of page.excerpts.filter((item) => item.path === path)) {
      assert.equal(excerpt.offset, assembled.length);
      assert.doesNotMatch(excerpt.content, /[\uD800-\uDBFF]$/);
      assembled += excerpt.content;
    }
    if (page.complete) break;
    page = readContext({...input, cursor: page.nextCursor!});
  }
  assert.equal(assembled, body);
  assert.ok(page.retainedContextToken);
  const warm = readContext({...input, retainedContextToken: page.retainedContextToken});
  assert.equal(warm.excerpts.find((item) => item.path === path)?.reused, true);
});

test("design omission is explicit and Verification approach needs content beyond comments", () => {
  assert.throws(() => validateDesign({}, null, true), /explicit design assessment/);
  validateDesign({}, null);
  validateDesign({ design: { required: false, rationale: "Established local pattern", revision: 0 } }, null, true);
  const state = { design: { required: true, rationale: "Retry ownership", revision: 1 } };
  assert.throws(() => validateDesign(state, null), /missing/);
  assert.throws(() => validateDesign(state, design.replace("## Verification approach", "## Verification")), /Verification approach/);
  assert.throws(() => validateDesign(state, design.replace(/Reference AC-001:.+/, "<!-- explain checks -->")), /Verification approach/);
  validateDesign(state, design.replace(/Reference AC-001:.+/, "Ordinary unit tests cover AC-001; no additional design-specific checks are necessary."));
  assert.match(getTemplate("track/design").content, /Do not restate acceptance criteria/);
});

test("dependency coverage v2 includes design while historical v1 remains readable", async (t) => {
  const f = await subject(t, { design: true });
  const current = dependencySources(f.root, ["subject"], undefined, 2), old = dependencySources(f.root, ["subject"]);
  assert.ok(current.sources.some((source) => source.path.endsWith("design.md")));
  assert.equal(old.sources.some((source) => source.path.endsWith("design.md")), false);
  for (const [schemaVersion, coverage] of [[1, old], [2, current]] as const) {
    const body = json({ schemaVersion, specRevision: 1, planRevision: 1, dependencies: ["subject"], ...coverage, constraints: [{ id: "contract", text: "Preserve inherited contracts", sources: coverage.sources.map((source) => source.path) }] });
    assert.doesNotThrow(() => inspectDependencyContext(f.root, body, ["subject"], 1, 1));
  }
});

test("design-only revision requires reassessment and resets delegated authority", async (t) => {
  const f = await subject(t, { design: true }), e = await f.start("technical-autopilot");
  const parent = ".cadre/tracks/subject/", state = JSON.parse(read(f.root, parent + "state.json"));
  const files = {
    "state.json": json({ ...state, revision: 2, design: { ...state.design, revision: 2 } }),
    "design.md": design.replace("Design revision: 1", "Design revision: 2").replace("existing internal queue", "existing internal durable queue"),
    "plan.md": read(f.root, parent + "plan.md").replace("Plan revision: 1", "Plan revision: 2"),
    "learning.md": read(f.root, parent + "learning.md").replace('"planRevision":1', '"planRevision":2'),
    "dependency-context.json": json({ ...JSON.parse(read(f.root, parent + "dependency-context.json")), planRevision: 2 }),
    "revisions/revision-design.md": "# Design revision\n- Previous track revision: 1\n- New track revision: 2\n- Previous spec revision: 1\n- New spec revision: 1\n- Previous plan revision: 1\n- New plan revision: 2\nExplicit fixture approval.\n"
  };
  const input = { projectRoot: f.root, candidateId: "revise-subject", workflow: "revise" as const, files: Object.keys(files) };
  prepareCandidateStage(f.root, input.candidateId, input.files);
  for (const [path, body] of Object.entries(files)) write(f.root, `.cadre/stage/${input.candidateId}/${path}`, body);
  commit(f.root, applyCandidate(input, previewCandidateApply(input).digest));
  assert.equal(e.journal().status, "superseded");
  assert.equal(e.journal().decisionAuthority?.policy, "technical-autopilot");
  const next = await f.start(); assert.equal(next.journal().decisionAuthority?.policy, "ask");
  assert.deepEqual(validateProject(f.root).errors, []);
});

test("design survives approved archive with its original provenance", async (t) => {
  const f = await subject(t, { design: true }), e = await f.start();
  await finishCurrent(f.root, f.call, e.scope.executionId, "subject");
  const review = await f.call("review_complete", { request: { mode: "prepare", projectRoot: f.root, trackId: "subject", approval: "Explicit fixture clean review" } });
  commit(f.root, (await f.call("review_complete", { request: { mode: "apply", proposalToken: review.proposalToken } })).receipt);
  const refresh = stage(f.root, "refresh", { "project.json": read(f.root, ".cadre/project.json"), "refreshes/refresh-design.md": "# Refresh\nPreserve design; no new patterns.\n" });
  const input = { ...refresh, selectedTracks: ["subject"] };
  commit(f.root, applyCandidate(input, previewCandidateApply(input).digest));
  const state = JSON.parse(read(f.root, ".cadre/archive/subject/state.json"));
  assert.equal(readTrackDesign(f.root, ".cadre/archive/subject", state), design);
  assert.deepEqual(validateProject(f.root).errors, []);
});

for (const hasDesign of [false, true]) test(`${hasDesign ? "design" : "simple"} retrieval measures repeated cold/warm payload bytes separately from model tokens`, async (t) => {
  const f = await subject(t, { design: hasDesign }), input = { projectRoot: f.root, trackId: "subject" };
  const runs = Array.from({ length: 3 }, () => {
    const cold = readContext(input), warm = readContext({ ...input, retainedContextToken: cold.retainedContextToken! });
    return { cold, warm };
  });
  const { cold, warm } = runs[0]!;
  const workers = Array.from({ length: 4 }, () => readContext(input));
  const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
  for (const worker of workers) assert.equal(worker.excerpts.find((item) => item.path.endsWith("design.md"))?.content, hasDesign ? design : undefined);
  assert.ok(bytes(warm) < bytes(cold));
  for (const run of runs) assert.ok(bytes(run.warm) < bytes(run.cold));
  t.diagnostic(json({ repeatedRuns: runs.map((run) => ({ calls: 2, coldBytes: bytes(run.cold), warmBytes: bytes(run.warm) })), fixture: hasDesign ? "compact-design-four-fresh-workers" : "simple-four-fresh-workers", designBytes: hasDesign ? Buffer.byteLength(design) : 0, coldBytes: bytes(cold), warmBytes: bytes(warm), workerBytes: workers.reduce((sum, worker) => sum + bytes(worker), 0), actualClientTokens: null }));
});

function revisionNote(before = 1, after = 2) {
  return `# Revision\n- Previous track revision: ${before}\n- New track revision: ${after}\n- Previous spec revision: 1\n- New spec revision: 1\n- Previous plan revision: 1\n- New plan revision: 1\nApproved rationale and authority reassessment.\n`;
}

test("pending obligations survive revisions and remain visible through subsequent executions", async (t) => {
  const f = await subject(t), e = await f.start(), value = f.decision();
  await e.checkpoint("T1.1", {event: "record_decision", decision: value});
  const parent = ".cadre/tracks/subject/", state = JSON.parse(read(f.root, parent + "state.json"));
  const files = {
    "state.json": json({...state, revision: 2}),
    "plan.md": read(f.root, parent + "plan.md").replace("Plan revision: 1", "Plan revision: 2"),
    "learning.md": read(f.root, parent + "learning.md").replace('"planRevision":1', '"planRevision":2'),
    "dependency-context.json": json({...JSON.parse(read(f.root, parent + "dependency-context.json")), planRevision: 2}),
    "revisions/revision-plan.md": revisionNote().replace("New plan revision: 1", "New plan revision: 2")
  };
  const candidate = {projectRoot: f.root, candidateId: "revise-subject", workflow: "revise" as const, files: Object.keys(files)};
  prepareCandidateStage(f.root, candidate.candidateId, candidate.files);
  for (const [path, body] of Object.entries(files)) write(f.root, `.cadre/stage/${candidate.candidateId}/${path}`, body);
  commit(f.root, applyCandidate(candidate, previewCandidateApply(candidate).digest));
  const next = await f.start();
  assert.deepEqual(next.journal().decisions, e.journal().decisions);
  assert.equal(next.journal().previousExecutionId, e.scope.executionId);
  await next.checkpoint("P1", {event: "start"});
  assert.throws(() => previewExecutionCheckpoint({...next.scope, nodeId: "T1.1", event: "start"}), /pending material decision/);
  const context = readContext({...next.scope});
  assert.ok(context.excerpts.some((item) => item.path.includes(e.scope.executionId) && item.content.includes(value.question)));
  await next.checkpoint("T1.1", {event: "resolve_decision", decisionId: value.id, expectedDecisionDigest: decisionDigest(value), resolution});
  await next.checkpoint("T1.1", {event: "start"});
});

test("metadata-only revision keeps the active execution and delegation resumable", async (t) => {
  const f = await fixture(t);
  const started = await f.call("execution_start", {projectRoot: f.root, trackId: "sample", decisionPolicy: "technical-autopilot"});
  const state = f.load(), before = readExecution(f.root, "sample", started.execution.executionId);
  const candidate = stage(f.root, "revise", {"state.json": json({...state, revision: 2}),
    "learning.md": read(f.root, ".cadre/tracks/sample/learning.md") + "\nAdditional implementation rationale.\n",
    "revisions/revision-note.md": revisionNote()});
  commit(f.root, applyCandidate(candidate, previewCandidateApply(candidate).digest));
  assert.equal(f.load().operation.executionId, before.executionId);
  await f.call("execution_checkpoint", {scope: {projectRoot: f.root, trackId: "sample", executionId: before.executionId, nodeId: "P1"}, action: {event: "start"}});
  assert.deepEqual(readExecution(f.root, "sample", before.executionId).decisionAuthority, before.decisionAuthority);
});

test("approved project constraint changes revoke delegation and revision recovers at a quiescent boundary", async (t) => {
  const f = await fixture(t);
  const started = await f.call("execution_start", {projectRoot: f.root, trackId: "sample", decisionPolicy: "technical-autopilot"});
  const scope = {projectRoot: f.root, trackId: "sample", executionId: started.execution.executionId, nodeId: "T1.1"};
  const value: DecisionInput = {id: "adapter", question: "Which approved internal adapter?", category: "technical", affectedTasks: ["T1.1"],
    options: [{id: "first", description: "First adapter"}, {id: "second", description: "Second adapter"}], recommendation: "first", evidence: "Inspected adapters", sources: []};
  await f.call("execution_checkpoint", {scope, action: {event: "record_decision", decision: value}});
  const candidate = stage(f.root, "refresh", {"project.json": read(f.root, ".cadre/project.json"),
    "workflow.md": read(f.root, ".cadre/workflow.md").replace("<!-- cadre:decisions:v1 -->", "") + "\nMaterial choices require human selection.\n",
    "tech-stack.md": read(f.root, ".cadre/tech-stack.md") + "\nNew stack constraints.\n",
    "refreshes/refresh-policy.md": "# Refresh\nApprove changed workflow and stack constraints.\n"});
  commit(f.root, applyCandidate(candidate, previewCandidateApply(candidate).digest));
  assert.throws(() => previewExecutionCheckpoint({...scope, event: "resolve_decision", decisionId: value.id,
    expectedDecisionDigest: decisionDigest(value), resolution: {...resolution, optionId: "first", authority: "delegated"}}), /baseline changed/);
  const revise = stage(f.root, "revise", {"state.json": json({...f.load(), revision: 2}), "revisions/revision-policy.md": revisionNote()});
  commit(f.root, applyCandidate(revise, previewCandidateApply(revise).digest));
  assert.equal(readExecution(f.root, "sample", scope.executionId).status, "superseded");
  assert.ok(readContext({projectRoot: f.root, trackId: "sample"}).excerpts.some((item) => item.section === "decision authority and choices" && item.content.includes('"historical":true')));
  const next = await f.call("execution_start", {projectRoot: f.root, trackId: "sample"});
  const journal = readExecution(f.root, "sample", next.execution.executionId);
  assert.equal(journal.decisionAuthority?.policy, "ask");
  assert.equal(journal.decisions?.[0]?.status, "pending");
});

test("each governing project document is bound to the active decision authority", async (t) => {
  const f = await fixture(t);
  const started = await f.call("execution_start", {projectRoot: f.root, trackId: "sample", decisionPolicy: "technical-autopilot"});
  const input: ExecutionCheckpointInput = {projectRoot: f.root, trackId: "sample", executionId: started.execution.executionId, nodeId: "P1", event: "start"};
  for (const file of ["workflow.md", "tech-stack.md", "product.md", "guidelines.md"]) {
    const path = `.cadre/${file}`, original = read(f.root, path);
    write(f.root, path, original + "\nChanged approved constraint.\n");
    assert.throws(() => previewExecutionCheckpoint(input), /baseline changed/, file);
    write(f.root, path, original);
  }
  assert.doesNotThrow(() => previewExecutionCheckpoint(input));
});

test("combined Refresh binds staged project constraints and supersedes stale authority in the same approval", async (t) => {
  const f = await fixture(t);
  const started = await f.call("execution_start", {projectRoot: f.root, trackId: "sample", decisionPolicy: "technical-autopilot"});
  const candidate = stage(f.root, "refresh", {"project.json": read(f.root, ".cadre/project.json"),
    "guidelines.md": read(f.root, ".cadre/guidelines.md") + "\nReassess the approved reliability constraint.\n",
    "tracks/sample/state.json": json({...f.load(), revision: 2}),
    "tracks/sample/revisions/revision-policy.md": revisionNote(),
    "refreshes/refresh-policy.md": "# Refresh\nApprove changed governing constraints and reassess active authority together.\n"});
  commit(f.root, applyCandidate(candidate, previewCandidateApply(candidate).digest));
  assert.equal(f.load().operation, null);
  assert.equal(readExecution(f.root, "sample", started.execution.executionId).status, "superseded");
  const next = await f.call("execution_start", {projectRoot: f.root, trackId: "sample"});
  assert.equal(readExecution(f.root, "sample", next.execution.executionId).decisionAuthority?.policy, "ask");
});

test("phase and task creation resolve the checkout when Git stores metadata separately", async t => {
  const f = await subject(t), {scope} = await f.start();
  const metadata = f.root + "-metadata";
  t.after(() => rmSync(metadata, {recursive: true, force: true}));
  git(f.root, "init", "--separate-git-dir", metadata);
  const input = {...scope, nodeId: "P1"};
  const preview = previewWorktreeCreate(input);
  assert.equal(preview.baseCommit, git(f.root, "rev-parse", "HEAD"));
  const created = applyWorktreeCreate(input, preview.digest);
  assert.equal(created.existing, true);
  const task = {...scope, nodeId: "T1.1"};
  assert.equal(previewWorktreeCreate(task).baseCommit, preview.baseCommit);
  rmSync(created.path, {recursive: true, force: true});
  assert.throws(() => previewWorktreeCreate(task), /phase worktree is missing/);
});

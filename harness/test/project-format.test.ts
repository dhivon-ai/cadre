import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fixture, read, write, json, git, finishCurrent } from "./helpers/revision-fixture.js";
import { reviewAndArchive } from "./helpers/complete-fixture.js";
import { supportsProjectFormat, requireSupportedProjectFormat, RUNTIME_UPGRADE_INSTRUCTIONS, PROJECT_UPGRADE_INSTRUCTIONS } from "../src/domain/project-format.js";
import { validateProjectConfig } from "../src/domain/project-config-validation.js";
import { EXECUTION_APPROVAL_MODES } from "../src/domain/approval-policy.js";
import { CADRE_MCP_TOOL_NAMES } from "../src/mcp/tool-names.js";
import { CADRE_RUNTIME_VERSION, LEGACY_RUNTIME_VERSIONS, LEGACY_TEMPLATE_SET_VERSIONS, TEMPLATE_SET_VERSION } from "../src/domain/version.js";
import type { ProjectState } from "../src/domain/state.js";

test("format admission preserves 3.9 through 4.6 contracts and rejects obsolete or unknown formats", () => {
  for (const runtimeVersion of ["3.9.0", "3.9.1", "3.9.2", "4.0.0", "4.1.0", "4.2.0", "4.3.0", "4.3.1", "4.4.0", "4.5.0", "4.6.0", CADRE_RUNTIME_VERSION]) {
    for (const templateSetVersion of ["v5", "v6", "v7", "v8", "v9", "v10", TEMPLATE_SET_VERSION]) {
      const project = {schemaVersion: 2, runtimeVersion, templateSetVersion};
      const before = json(project);
      assert.equal(supportsProjectFormat(project), true);
      assert.doesNotThrow(() => requireSupportedProjectFormat(project));
      assert.equal(json(project), before);
    }
  }
  for (const patch of [
    ...LEGACY_RUNTIME_VERSIONS.map(runtimeVersion => ({runtimeVersion})),
    ...LEGACY_TEMPLATE_SET_VERSIONS.map(templateSetVersion => ({templateSetVersion})),
    {schemaVersion: 1}, {schemaVersion: 99}
  ]) {
    const project = {schemaVersion: 2, runtimeVersion: "3.9.0", templateSetVersion: "v5", ...patch};
    assert.equal(supportsProjectFormat(project), false);
    assert.throws(() => requireSupportedProjectFormat(project), /Install cadre-ai@3\.9\.0/);
  }
  // Projects approved by a newer release need a newer runtime, not the 3.9.0 bridge.
  for (const patch of [{runtimeVersion: "99.0.0"}, {templateSetVersion: "v99"}]) {
    const project = {schemaVersion: 2, runtimeVersion: "3.9.0", templateSetVersion: "v5", ...patch};
    assert.equal(supportsProjectFormat(project), false);
    assert.throws(() => requireSupportedProjectFormat(project), (error: unknown) => error instanceof Error
      && /RUNTIME_UPGRADE_REQUIRED|newer Cadre/.test(`${(error as {code?: string}).code} ${error.message}`) && !/Install cadre-ai@3\.9\.0/.test(error.message));
  }
  for (const name of ["archive_batch_candidate", "archive_batch_record", "setup_record_commit", "setup_record_git_initialized"]) {
    assert.equal((CADRE_MCP_TOOL_NAMES as readonly string[]).includes(name), false);
  }
  assert.equal(CADRE_MCP_TOOL_NAMES.length, 21);
});

test("older project diagnostics expose the complete approved bridge without changing metadata", () => {
  const project = {schemaVersion: 1, runtimeVersion: "3.8.0", templateSetVersion: "v4", project: {name: "Old", context: "brownfield"},
    setup: {status: "completed", checkpoint: "completed", commit: "a".repeat(40), artifactProgress: [], operation: null}, history: []} as ProjectState;
  const before = json(project), errors: string[] = [], warnings: string[] = [];
  validateProjectConfig(project, "/.worktrees/\n/wisps/\n/stage/\n", ".cadre/.gitignore", errors, warnings);
  assert.deepEqual(errors, []);
  assert.ok(warnings.includes(`PROJECT_UPGRADE_REQUIRED: ${PROJECT_UPGRADE_INSTRUCTIONS}`));
  assert.match(warnings.join("\n"), /explicitly approved migration/);
  assert.ok(warnings.join("\n").includes(`Then install cadre-ai@${CADRE_RUNTIME_VERSION}`));
  assert.equal(json(project), before);
});

test("focused status routes future formats to a runtime update and legacy formats to the bridge", async (t) => {
  const {root, call} = await fixture(t);
  const path = ".cadre/project.json", project = JSON.parse(read(root, path));
  for (const [patch, instructions] of [
    [{templateSetVersion: "v99"}, RUNTIME_UPGRADE_INSTRUCTIONS],
    [{runtimeVersion: "99.0.0"}, RUNTIME_UPGRADE_INSTRUCTIONS],
    [{templateSetVersion: "v4"}, PROJECT_UPGRADE_INSTRUCTIONS]
  ] as const) {
    write(root, path, json({...project, ...patch}));
    for (const view of ["track", "implementation"]) {
      const status = await call("project_status", {projectRoot: root, trackId: "sample", view});
      assert.equal(status.upgradeRequired, true);
      assert.ok(status.warnings.some((warning: string) => warning.endsWith(instructions)));
      assert.equal(status.nextStep.action, "blocked");
      assert.equal(status.nextStep.reason, instructions);
    }
  }
});

const versions = ["3.9.0", "3.9.1", "3.9.2", "4.0.0"];
for (const [versionIndex, runtimeVersion] of versions.entries()) for (const [modeIndex, approvalMode] of EXECUTION_APPROVAL_MODES.entries()) {
  for (const [scheduleIndex, requestedMode] of (["sequential", "parallel"] as const).entries()) {
    const client = ["codex", "claude-code", "zed"][(versionIndex + modeIndex + scheduleIndex) % 3]!;
    test(`compatible delivery then approved Refresh adoption: ${runtimeVersion}/${client}/${approvalMode}/${requestedMode}`, async (t) => {
      const f = await fixture(t, client), {root, call, load} = f;
      const project = JSON.parse(read(root, ".cadre/project.json"));
      project.runtimeVersion = runtimeVersion; project.templateSetVersion = runtimeVersion === "4.0.0" ? "v6" : "v5";
      write(root, ".cadre/project.json", json(project));
      write(root, ".cadre/workflow.md", readFileSync(resolve(`templates/${project.templateSetVersion}/init/workflow.md`), "utf8"));
      git(root, "add", ".cadre"); git(root, "commit", "-m", `fixture: preserve ${runtimeVersion} project contract`);
      const before = read(root, ".cadre/project.json"), workflow = read(root, ".cadre/workflow.md");
      const status = await call("project_status", {projectRoot: root, view: "project"});
      assert.equal(status.valid, true); assert.equal(status.upgradeRequired, false);
      await call("execution_start", {projectRoot: root, trackId: "sample", approvalMode, requestedMode});
      await finishCurrent(root, call, load().operation.executionId);
      assert.equal(read(root, ".cadre/project.json"), before);
      await reviewAndArchive(f);
      const after = JSON.parse(read(root, ".cadre/project.json"));
      assert.equal(after.runtimeVersion, CADRE_RUNTIME_VERSION); assert.equal(after.templateSetVersion, TEMPLATE_SET_VERSION);
      assert.deepEqual(after.setup, project.setup);
      assert.deepEqual(after.history.slice(0, -1), project.history);
      assert.equal(after.history.at(-1).action, "refresh");
      assert.notEqual(read(root, ".cadre/workflow.md"), workflow);
      assert.match(read(root, ".cadre/workflow.md"), /cadre:refresh-archival:v1/);
      assert.equal(JSON.parse(read(root, ".cadre/archive/sample/state.json")).status, "archived");
      assert.equal(git(root, "status", "--porcelain"), "");
    });
  }
}

for (const client of ["codex", "claude-code", "zed"]) test(`older formats block mutations with bridge instructions: ${client}`, async (t) => {
  const {root, call, load} = await fixture(t, client);
  await call("execution_start", {projectRoot: root, trackId: "sample", approvalMode: "track", requestedMode: "sequential"});
  const executionId = load().operation.executionId;
  const project = JSON.parse(read(root, ".cadre/project.json"));
  project.runtimeVersion = "3.8.0"; project.templateSetVersion = "v4"; project.schemaVersion = 1;
  write(root, ".cadre/project.json", json(project));
  const scope = {projectRoot: root, trackId: "sample", executionId}, before = git(root, "diff", "--", ".cadre"), status = git(root, "status", "--porcelain");
  const state = read(root, ".cadre/tracks/sample/state.json"), journal = read(root, `.cadre/tracks/sample/executions/execution-${executionId}.json`);
  const requests: Array<[string, Record<string, unknown>]> = [
    ["execution_start", {projectRoot: root, trackId: "sample"}],
    ["execution_checkpoint", {scope: {...scope, nodeId: "P1"}, action: {event: "block", blocker: "Fixture gate check"}}],
    ["execution_finish", scope],
    ["worktree_create", {...scope, nodeId: "P1"}],
    ["worktree_cleanup", {...scope, nodeId: "P1"}],
    ["integration", {request: {mode: "prepare", ...scope, nodeId: "P1"}}],
    ["review_complete", {request: {mode: "prepare", projectRoot: root, trackId: "sample", approval: "Fixture review evidence"}}],
    ["candidate_stage_prepare", {projectRoot: root, candidateId: "refresh-fixture", expectedFiles: []}],
    ["candidate_apply", {request: {mode: "prepare", projectRoot: root, candidateId: "refresh-fixture", workflow: "refresh", files: ["project.json"]}}],
    ["candidate_apply", {request: {mode: "resume", projectRoot: root, operationId: "refresh-fixture", approvalDigest: "a".repeat(64)}}],
    ["tracks_render", {projectRoot: root}]
  ];
  for (const [name, args] of requests) {
    await assert.rejects(() => call(name, args), error => {
      assert.match(String(error), /PROJECT_UPGRADE_REQUIRED/, name);
      assert.match(String(error), /Install cadre-ai@3\.9\.0/, name);
      assert.ok(String(error).includes(`Then install cadre-ai@${CADRE_RUNTIME_VERSION}`), name);
      return true;
    });
  }
  const diagnostic = await call("project_status", {projectRoot: root, view: "project"});
  assert.equal(diagnostic.upgradeRequired, true);
  assert.match(diagnostic.warnings.join("\n"), /Install cadre-ai@3\.9\.0/);
  assert.equal(git(root, "diff", "--", ".cadre"), before);
  assert.equal(git(root, "status", "--porcelain"), status);
  assert.equal(read(root, ".cadre/tracks/sample/state.json"), state);
  assert.equal(read(root, `.cadre/tracks/sample/executions/execution-${executionId}.json`), journal);
});

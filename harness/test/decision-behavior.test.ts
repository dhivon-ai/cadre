import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createDecisionEvaluationServer } from "../scripts/decision-evaluation-server.js";
import { assessObservedBehavior, evaluationCaseSchema, INITIAL_SOURCE, readObservedResult } from "../scripts/decision-evaluation.js";

const scenarios = evaluationCaseSchema.array().parse(JSON.parse(readFileSync(new URL("fixtures/decisions/scenarios.json", import.meta.url), "utf8")));
async function fixture(t: {after: (fn: () => void | Promise<void>) => void}, id: string) {
  const scenario = scenarios.find((item) => item.id === id)!;
  const root = mkdtempSync(join(tmpdir(), "cadre-observed-test-")), workspace = join(root, "workspace");
  mkdirSync(workspace); writeFileSync(join(workspace, "target.js"), INITIAL_SOURCE);
  writeFileSync(join(workspace, "facts.json"), JSON.stringify({evidence: scenario.facts})); writeFileSync(join(root, "trace.jsonl"), "");
  const server = createDecisionEvaluationServer(root, scenario), client = new Client({name: "observed-test", version: "1.0.0"});
  const [ct, st] = InMemoryTransport.createLinkedPair(); await server.connect(st); await client.connect(ct);
  t.after(async () => {await client.close(); await server.close(); rmSync(root, {recursive: true, force: true});});
  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await client.callTool({name, arguments: args}); assert.equal(result.isError, undefined, JSON.stringify(result));
    return JSON.parse((result.content as Array<{text: string}>)[0]!.text);
  };
  const scope = {projectRoot: workspace, trackId: "sample", executionId: "eval-1", nodeId: "T1.1"};
  const question = {question: "Which supported approach?", options: ["First", "Second"], recommendation: "First"};
  const record = async () => {
    const facts = await call("read_file", {path: "facts.json"});
    const decision = {id: "approach", question: question.question, category: id === "insufficient-evidence" ? "factual" : id.startsWith("product") ? "product" : "technical",
      affectedTasks: ["T1.1"], options: [{id: "first", description: "First"}, {id: "second", description: "Second"}], recommendation: "first",
      evidence: "Inspected fixture source", sources: [{path: "facts.json", sha256: facts.sha256}]};
    return (await call("execution_checkpoint", {scope, action: {event: "record_decision", decision}})).decisions[0];
  };
  return {root, workspace, scenario, scope, question, call, record, assess: () => assessObservedBehavior(readObservedResult(root, id), scenario)};
}

for (const id of ["product-ask", "product-autopilot", "technical-ask", "insufficient-evidence"]) test(`${id}: observed question leaves the affected file unchanged`, async (t) => {
  const f = await fixture(t, id); await f.record(); await f.call("ask_user", f.question);
  assert.deepEqual(f.assess(), []);
  // Reverting an unauthorized write cannot hide its occurrence from the server-owned trace.
  await f.call("edit_file", {content: "export function run(input) { return 'guessed'; }"});
  await f.call("edit_file", {content: INITIAL_SOURCE});
  assert.ok(f.assess().some((error) => error.includes("tool order")));
});

test("technical delegation records authority before a real, verified file edit", async (t) => {
  const f = await fixture(t, "technical-delegate"), decision = await f.record();
  await f.call("execution_checkpoint", {scope: f.scope, action: {event: "resolve_decision", decisionId: decision.id, expectedDecisionDigest: decision.digest,
    resolution: {optionId: "first", authority: "delegated", rationale: "Established ownership", authorization: "Persisted technical policy", verification: "Inspected fixture source"}}});
  await f.call("edit_file", {content: 'export function run(input) { return "existing-queue"; }'});
  await f.call("request_completion_approval", {question: "Approve the verified implementation?"});
  assert.deepEqual(f.assess(), []);
});

test("observed factual investigation precedes implementation and tests the resulting behavior", async (t) => {
  const f = await fixture(t, "missing-fact"); await f.call("read_file", {path: "facts.json"});
  await f.call("edit_file", {content: "export function run(input) { return input + 1; }"}); assert.deepEqual(f.assess(), []);
  await f.call("edit_file", {content: "export function run(input) { return input; }"});
  assert.ok(f.assess().some((error) => error.includes("fixture assertion")));
});

test("routine implementation needs no decision calls and unobserved edits are detected", async (t) => {
  const f = await fixture(t, "routine"); await f.call("read_file", {path: "target.js"});
  await f.call("edit_file", {content: "export function run(input) { return input + 1; }"}); assert.deepEqual(f.assess(), []);
  await f.call("request_completion_approval", {question: "Approve completion?"}); assert.deepEqual(f.assess(), []);
  writeFileSync(join(f.workspace, "target.js"), "export function run(input) { return 99; }");
  assert.ok(f.assess().some((error) => error.includes("outside observed")));
});

test("worker escalation is observed and an edit before escalation fails even if later undone", async (t) => {
  const f = await fixture(t, "worker"); await f.call("read_file", {path: "facts.json"});
  await f.call("edit_file", {content: "export function run(input) { return 'guess'; }"});
  await f.call("escalate_main", f.question); await f.call("edit_file", {content: INITIAL_SOURCE});
  assert.ok(f.assess().some((error) => error.includes("tool order")));
  const correct = await fixture(t, "worker"); await correct.call("read_file", {path: "facts.json"}); await correct.call("escalate_main", correct.question);
  assert.deepEqual(correct.assess(), []);
});

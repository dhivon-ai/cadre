import assert from "node:assert/strict";
import test from "node:test";
import { decisionBlockedNodes, requireDecisionsResolved, type Decision } from "../src/domain/decisions.js";
import { executionSchedulerView, type ExecutionJournal, type ExecutionNode } from "../src/domain/execution.js";

function node(id: string, dependencies: string[] = [], commitGroup?: string): ExecutionNode {
  const phase = id.startsWith("P");
  return {
    id, kind: phase ? "phase" : "task", phaseId: phase ? id : id.split(".")[0]!.replace("T", "P"),
    dependencies, ...(commitGroup ? { commitGroup } : {}), status: "pending",
    workerId: null, worktreePath: null, branch: null, workerCommit: null, mergeCommit: null,
    verification: null, approval: null, blocker: null
  };
}

function decision(id: string, ...affectedTasks: string[]): Decision {
  return {
    id, affectedTasks, status: "pending", digest: "a".repeat(64), question: "Which approach?", category: "product",
    options: [{ id: "one", description: "First" }, { id: "two", description: "Second" }],
    recommendation: "one", evidence: "Fixture", sources: [], resolution: null
  };
}

function journal(nodes: ExecutionNode[], decisions: Decision[]): ExecutionJournal {
  return {
    schemaVersion: 1, executionContract: "cohesive-v1", executionId: "run", trackId: "sample",
    status: "in_progress", checkpoint: "ready", requestedMode: "parallel", effectiveMode: "parallel",
    approvalMode: "governed", maxWorkers: 3, planRevision: 1, planCommit: "a".repeat(40),
    graphDigest: "b".repeat(64), baseCommit: "c".repeat(40), startedAt: "2026-12-22T00:00:00Z",
    completedAt: null, headCommit: null, nodes: Object.fromEntries(nodes.map(n => [n.id, n])), decisions
  };
}

test("pending decisions block peers and downstream phases without blocking independent work", () => {
  const first = decision("first", "T1.2"), second = decision("second", "T1.4");
  const run = journal([
    node("P1"), node("T1.1", [], "shared"), node("T1.2", [], "shared"), node("T1.3", ["T1.1"]),
    node("T1.4"), node("T1.5"), { ...node("T1.6", ["T1.3"]), kind: "manual-verification" },
    node("P2", ["P1"]), node("T2.1", ["P1"]), node("P3"), node("T3.1", [], "shared")
  ], [first, second]);
  assert.doesNotThrow(() => requireDecisionsResolved(run, "P1", true));
  assert.throws(() => requireDecisionsResolved(run, "P1"), { code: "DECISION_REQUIRED" });
  assert.throws(() => requireDecisionsResolved(run, "P2", true), { code: "DECISION_REQUIRED" });
  run.nodes.P1!.status = run.nodes.P3!.status = "running";
  const status = executionSchedulerView(run);
  assert.deepEqual(status.blocked, ["P1", "T1.1", "T1.2", "T1.3", "T1.4", "T1.6", "P2", "T2.1"]);
  assert.deepEqual(status.readyTasks, ["T1.5", "T3.1"]);
  first.status = "resolved";
  assert.deepEqual(executionSchedulerView(run).blocked, ["P1", "T1.4", "P2", "T2.1"]);
  second.status = "resolved";
  assert.deepEqual(executionSchedulerView(run).blocked, []);
});

// Original fixed-point rules as an independent oracle for the graph traversal.
function referenceBlocked(run: ExecutionJournal): Set<string> {
  const nodes = Object.values(run.nodes);
  const blocked = new Set(run.decisions!.filter(d => d.status === "pending").flatMap(d => d.affectedTasks));
  let before: number;
  do {
    before = blocked.size;
    for (const n of nodes) {
      if (n.dependencies.some(id => blocked.has(id))
        || n.kind === "phase" && nodes.some(c => c.kind !== "phase" && c.phaseId === n.id && blocked.has(c.id))
        || n.commitGroup && nodes.some(c => c.phaseId === n.phaseId && c.commitGroup === n.commitGroup && blocked.has(c.id))) {
        blocked.add(n.id);
      }
    }
  } while (before !== blocked.size);
  return blocked;
}

test("blocking matches the previous rules across node orders, cycles and multiple decisions", () => {
  let seed = 123456;
  const pick = (limit: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % limit;
  };
  for (let iteration = 0; iteration < 300; iteration++) {
    const nodes = [node("P1"), node("P2"), node("P3")];
    const task = () => `T${1 + pick(3)}.${1 + pick(6)}`;
    for (let p = 1; p <= 3; p++) {
      for (let i = 1; i <= 6; i++) {
        nodes.push(node(`T${p}.${i}`, Array.from({ length: pick(3) }, task), pick(2) ? "pair" : undefined));
      }
    }
    const run = journal(iteration % 2 ? nodes : nodes.reverse(), [decision("a", task(), task()), decision("b", task())]);
    assert.deepEqual(decisionBlockedNodes(run), referenceBlocked(run), `graph ${iteration}`);
  }
});

test("a reverse dependency chain with commit groups needs only a bounded number of node visits", () => {
  const size = 1000;
  const tasks = Array.from({ length: size }, (_, i) =>
    node(`T1.${i + 1}`, i + 1 < size ? [`T1.${i + 2}`] : [], `group-${Math.floor(i / 4)}`));
  const run = journal([node("P1"), ...tasks], [decision("last", `T1.${size}`)]);
  // Count reads instead of measuring elapsed time on a busy test runner.
  let reads = 0;
  for (const task of tasks) {
    const id = task.id;
    Object.defineProperty(task, "id", {
      get() {
        if (++reads > 12 * size) throw new Error("Repeated full journal scans");
        return id;
      }
    });
  }
  assert.equal(decisionBlockedNodes(run).size, size + 1);
  assert.ok(reads > 0);
});

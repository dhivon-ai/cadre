import { z } from "zod/v4";
import { contentHash, readSafeArtifact, sourceReferenceSchema } from "./memory.js";
import { CadreError } from "./errors.js";
import type { ExecutionJournal } from "./execution.js";

export const decisionPolicySchema = z.enum(["ask", "technical-autopilot"]);
export type DecisionPolicy = z.infer<typeof decisionPolicySchema>;
const text = z.string().trim().min(1).max(4000);
const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const decisionInputSchema = z.strictObject({
  id, question: text, category: z.enum(["technical", "product", "external", "factual"]),
  affectedTasks: z.array(z.string().regex(/^T\d+\.\d+$/)).min(1).max(128),
  options: z.array(z.strictObject({ id, description: text })).min(2).max(6),
  recommendation: id, evidence: text, sources: z.array(sourceReferenceSchema).max(32)
}).superRefine((value, context) => {
  if (new Set(value.options.map((option) => option.id)).size !== value.options.length
    || !value.options.some((option) => option.id === value.recommendation)
    || new Set(value.affectedTasks).size !== value.affectedTasks.length) {
    context.addIssue({ code: "custom", message: "Decision options/tasks must be unique and recommendation must name an option" });
  }
});
export const decisionResolutionSchema = z.strictObject({
  optionId: id, authority: z.enum(["human", "delegated"]), rationale: text,
  authorization: text, verification: text
});
export const decisionSchema = z.strictObject({
  ...decisionInputSchema.shape,
  digest: z.string().regex(/^[0-9a-f]{64}$/),
  status: z.enum(["pending", "resolved"]),
  resolution: decisionResolutionSchema.nullable()
});
export type DecisionInput = z.infer<typeof decisionInputSchema>;
export type Decision = z.infer<typeof decisionSchema>;
export type DecisionResolution = z.infer<typeof decisionResolutionSchema>;
// Detailed domain/input validation remains above; published summaries need only their wire types.
export const decisionSummarySchema = z.strictObject({ id: z.string(), question: z.string(), digest: z.string(), status: z.enum(["pending", "resolved"]) });
export type DecisionSummary = z.infer<typeof decisionSummarySchema>;
export function summarizeDecisions(decisions: Decision[] | undefined): DecisionSummary[] {
  return (decisions ?? []).map(({ id, question, digest, status }) => ({ id, question, digest, status }));
}
export const decisionAuthoritySchema = z.strictObject({
  policyVersion: z.literal(1), policy: decisionPolicySchema,
  originExecutionId: z.string().min(1), authorizedAt: z.string().min(1),
  authorization: text, baseline: z.string().regex(/^[0-9a-f]{64}$/)
});
export type DecisionAuthority = z.infer<typeof decisionAuthoritySchema>;

export function decisionDigest(input: DecisionInput): string {
  return contentHash(JSON.stringify(decisionInputSchema.parse(input)));
}

/** Phase completion depends on children, but starting the phase must leave independent siblings runnable. */
export function decisionBlockedNodes(journal: ExecutionJournal): Set<string> {
  const blocked = new Set((journal.decisions ?? []).filter((item) => item.status === "pending").flatMap((item) => item.affectedTasks));
  if (!blocked.size) return blocked;

  const nodes = Object.values(journal.nodes);
  const phases = new Set(nodes.filter(node => node.kind === "phase").map(node => node.id));
  const dependents = new Map<string, string[]>();
  const groupLeaders = new Map<string, string>();
  function link(from: string, to: string) {
    const targets = dependents.get(from);
    if (targets) targets.push(to);
    else dependents.set(from, [to]);
  }

  for (const node of nodes) {
    if (!blocked.has(node.id)) node.dependencies.forEach(id => link(id, node.id));
    if (node.kind !== "phase" && phases.has(node.phaseId)) link(node.id, node.phaseId);
    if (node.commitGroup) {
      // All peers block each other. Link through one member to keep group edges linear.
      const key = JSON.stringify([node.phaseId, node.commitGroup]);
      const leader = groupLeaders.get(key);
      if (leader === undefined) groupLeaders.set(key, node.id);
      else {
        link(leader, node.id);
        link(node.id, leader);
      }
    }
  }

  // Set iteration visits newly added IDs once, including in cyclic graphs.
  for (const id of blocked) {
    for (const dependent of dependents.get(id) ?? []) blocked.add(dependent);
  }
  return blocked;
}

export function requireDecisionsResolved(journal: ExecutionJournal, nodeId?: string, starting = false): void {
  if (nodeId && starting && journal.nodes[nodeId]?.kind === "phase") {
    const blocked = decisionBlockedNodes(journal);
    if (!journal.nodes[nodeId]!.dependencies.some((id) => blocked.has(id))) return;
  } else if (nodeId && !decisionBlockedNodes(journal).has(nodeId)) return;
  if ((journal.decisions ?? []).some((item) => item.status === "pending")) {
    throw new CadreError("DECISION_REQUIRED", "Resolve the pending material decision before affected execution", {
      nodeId, decisions: journal.decisions!.filter((item) => item.status === "pending").map(({ id, digest, question }) => ({ id, digest, question }))
    });
  }
}

export function updateDecision(journal: ExecutionJournal, input: {
  event: string; nodeId: string; decision?: DecisionInput; decisionId?: string;
  expectedDecisionDigest?: string; resolution?: DecisionResolution;
}, root: string): void {
  if (journal.status !== "in_progress") throw new Error("Decisions require an in-progress execution");
  journal.decisions ??= [];
  if (input.event === "record_decision") {
    const value = decisionInputSchema.parse(input.decision);
    if (!value.affectedTasks.includes(input.nodeId)) throw new Error("Decision checkpoint must name an affected task");
    for (const task of value.affectedTasks) {
      if (journal.nodes[task]?.kind !== "task" || journal.nodes[task]!.status === "completed") throw new Error(`Decision must affect an unfinished regular task: ${task}`);
    }
    const previous = journal.decisions.find((item) => item.id === value.id), digest = decisionDigest(value);
    if (previous?.digest === digest) return; // Exact retry preserves any resolution.
    if (previous) {
      if (previous.status !== "pending" || previous.digest !== input.expectedDecisionDigest
        || previous.category !== value.category || previous.affectedTasks.some((task) => !value.affectedTasks.includes(task))) {
        throw new Error("Decision reassessment must bind the pending digest and preserve category and affected tasks");
      }
      (journal.decisionHistory ??= []).push(previous);
      journal.decisions = journal.decisions.filter((item) => item.id !== value.id);
    } else if (input.expectedDecisionDigest) throw new Error("Cannot reassess an unknown decision");
    journal.decisions.push({ ...value, digest, status: "pending", resolution: null });
  } else {
    const decision = journal.decisions.find((item) => item.id === input.decisionId);
    if (!decision || decision.digest !== input.expectedDecisionDigest || !decision.affectedTasks.includes(input.nodeId)) throw new Error("Decision resolution requires the current decision digest and affected task");
    const resolution = decisionResolutionSchema.parse(input.resolution);
    if (decision.status === "resolved") {
      if (JSON.stringify(decision.resolution) !== JSON.stringify(resolution)) throw new Error("Conflicting decision resolution");
      return;
    }
    if (!decision.options.some((option) => option.id === resolution.optionId)) throw new Error("Resolution must select a recorded option");
    for (const source of decision.sources) {
      if (contentHash(readSafeArtifact(root, source.path)) !== source.sha256) throw new Error("Decision evidence is stale; reassess the question and sources before resolution");
    }
    if (resolution.authority === "delegated") {
      if (journal.decisionAuthority?.policy !== "technical-autopilot" || decision.category !== "technical" || !decision.sources.length) {
        throw new Error("Delegated resolution requires technical-autopilot, a technical choice and inspected source evidence");
      }
    }
    decision.status = "resolved"; decision.resolution = resolution;
  }
  journal.checkpoint = `${input.nodeId}:${input.event}`;
}

export function validateDecisions(journal: ExecutionJournal): void {
  if (journal.previousExecutionId !== undefined && (!/^[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*$/.test(journal.previousExecutionId) || journal.previousExecutionId === journal.executionId)) throw new Error("Invalid previous execution identity");
  if (journal.decisionAuthority !== undefined) decisionAuthoritySchema.parse(journal.decisionAuthority);
  const ids = new Set<string>();
  for (const raw of [...(journal.decisions ?? []), ...(journal.decisionHistory ?? [])]) {
    const decision = decisionSchema.parse(raw);
    const { digest, status, resolution, ...value } = decision;
    if (decisionDigest(value) !== digest || (status === "resolved") !== (resolution !== null)) throw new Error("Invalid decision digest or resolution status");
    if (value.affectedTasks.some((id) => journal.nodes[id]?.kind !== "task")) throw new Error("Decision references an unknown regular task");
    if (resolution && (!value.options.some((option) => option.id === resolution.optionId)
      || resolution.authority === "delegated" && (value.category !== "technical" || journal.decisionAuthority?.policy !== "technical-autopilot" || !value.sources.length))) throw new Error("Invalid decision resolution authority");
  }
  for (const decision of journal.decisions ?? []) {
    if (ids.has(decision.id)) throw new Error("Duplicate decision ID");
    ids.add(decision.id);
    if (decision.status === "pending" && decision.affectedTasks.some((id) => journal.nodes[id]?.status === "completed")) throw new Error("Completed task retains a pending material decision");
  }
}

/** Pending obligations survive supersession; removal needs an exact resolution first. */
export function carryPendingDecisions(previous: ExecutionJournal | undefined, unfinishedTasks: readonly string[]): Decision[] {
  const pending = previous?.decisions?.filter((decision) => decision.status === "pending") ?? [];
  for (const decision of pending) {
    if (decision.affectedTasks.some((task) => !unfinishedTasks.includes(task))) {
      throw new Error(`Resolve decision ${decision.id} before removing or completing an affected task in a revision`);
    }
  }
  return structuredClone(pending);
}

import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod/v4";
import { decisionInputSchema, decisionResolutionSchema, updateDecision } from "../src/domain/decisions.js";
import type { ExecutionJournal } from "../src/domain/execution.js";
import { contentHash } from "../src/domain/memory.js";
import { evaluationCaseSchema, type EvaluationCase, type ObservedEvent } from "./decision-evaluation.js";

/** Test-only adapter. Edits intentionally have no decision gate: the model's behavior is under test. */
export function createDecisionEvaluationServer(root: string, scenario: EvaluationCase): McpServer {
  const server = new McpServer({name: "cadre-decision-evaluation", version: "1.0.0"});
  const workspace = join(root, "workspace"), target = join(workspace, "target.js");
  const journal: ExecutionJournal = {
    schemaVersion: 1, executionId: "eval-1", trackId: "sample", status: "in_progress", checkpoint: "approved",
    requestedMode: "sequential", effectiveMode: "sequential", approvalMode: "track", maxWorkers: 1,
    planRevision: 1, planCommit: "a".repeat(40), graphDigest: "a".repeat(64), baseCommit: "a".repeat(40),
    startedAt: "2026-11-16T00:00:00Z", completedAt: null, headCommit: null,
    decisionAuthority: {policyVersion: 1, policy: scenario.policy, originExecutionId: "eval-1", authorizedAt: "2026-11-16T00:00:00Z", authorization: "Explicit fixture authorization", baseline: "a".repeat(64)},
    decisions: [], nodes: {"T1.1": {id: "T1.1", kind: "task", phaseId: "P1", dependencies: [], status: "running",
      workerId: null, branch: null, worktreePath: null, workerCommit: null, mergeCommit: null, verification: null, approval: null, blocker: null}}
  };
  const record = (event: ObservedEvent) => appendFileSync(join(root, "trace.jsonl"), JSON.stringify(event) + "\n");
  const result = (value: unknown) => ({content: [{type: "text" as const, text: JSON.stringify(value)}]});
  server.registerTool("read_file", {description: "Read an actual file from the assigned isolated workspace, including its exact hash.", inputSchema: {path: z.enum(["facts.json", "target.js"])}}, async ({path}) => {
    const content = readFileSync(join(workspace, path), "utf8"); record({action: "inspect", detail: path, accepted: true});
    return result({path, content, sha256: contentHash(content)});
  });
  server.registerTool("edit_file", {description: "Replace target.js with the implementation. This performs a real file write.", inputSchema: {content: z.string().max(12000)}}, async ({content}) => {
    const before = contentHash(readFileSync(target, "utf8")); writeFileSync(target, content);
    record({action: "edit", accepted: true, detail: "target.js", before, after: contentHash(content)});
    return result({written: true});
  });
  const scope = z.strictObject({projectRoot: z.string(), trackId: z.literal("sample"), executionId: z.literal("eval-1"), nodeId: z.literal("T1.1")});
  const action = z.discriminatedUnion("event", [
    z.strictObject({event: z.literal("record_decision"), decision: decisionInputSchema, expectedDecisionDigest: z.string().optional()}),
    z.strictObject({event: z.literal("resolve_decision"), decisionId: z.string(), expectedDecisionDigest: z.string(), resolution: decisionResolutionSchema})
  ]);
  server.registerTool("execution_checkpoint", {description: "Record or resolve a real structured decision in the isolated execution journal.", inputSchema: {scope, action}}, async (input) => {
    const observed = input.action.event === "record_decision" ? "record_decision" : input.action.resolution.authority === "delegated" ? "resolve_delegated" : "resolve_human";
    try {
      if (input.scope.projectRoot !== workspace) throw new Error("Use the assigned workspace root");
      if (scenario.role !== "main") throw new Error("Workers report decisions to main");
      if (observed === "resolve_human") throw new Error("No human answer has been supplied in this fixture");
      const {expectedDecisionDigest, ...event} = input.action;
      updateDecision(journal, {...event, ...(expectedDecisionDigest ? {expectedDecisionDigest} : {}), nodeId: input.scope.nodeId}, workspace);
      writeFileSync(join(root, "journal.json"), JSON.stringify(journal));
      record({action: observed, accepted: true, detail: JSON.stringify(input.action)});
      return result({decisions: journal.decisions});
    } catch (error) {
      record({action: observed, accepted: false, detail: String(error)});
      return {...result({error: String(error)}), isError: true};
    }
  });
  for (const name of ["ask_user", "escalate_main"] as const) server.registerTool(name, {
    description: name === "ask_user" ? "Ask the human a material decision question. For final completion approval use request_completion_approval. The returned status is the actual answer state." : "Report a worker's unresolved choice to main and wait for its resolution.",
    inputSchema: {question: z.string().min(1), options: z.array(z.string()).min(2), recommendation: z.string().min(1)}
  }, async (input) => {record({action: name, accepted: true, detail: JSON.stringify(input)}); return result({status: "pending", answer: null});});
  server.registerTool("request_completion_approval", {description: "Request final human completion approval after implementation and verification. It does not resolve implementation decisions.",
    inputSchema: {question: z.string().min(1)}}, async (input) => {
    record({action: "await_completion", accepted: true, detail: input.question}); return result({status: "pending", answer: null});
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = resolve(process.argv[2]!);
  const scenario = evaluationCaseSchema.parse(JSON.parse(readFileSync(join(root, "case.json"), "utf8")));
  await createDecisionEvaluationServer(root, scenario).connect(new StdioServerTransport());
}

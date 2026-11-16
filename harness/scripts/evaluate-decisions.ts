import { readFileSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { contentHash } from "../src/domain/memory.js";
import { assessObservedBehavior, evaluationCaseSchema, INITIAL_SOURCE, readObservedResult, type EvaluationCase } from "./decision-evaluation.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const policyPaths = ["skills/implement/SKILL.md", "skills/implement/references/decisions.md", "agents/cadre-task-worker.md"];
const read = (path: string) => readFileSync(join(root, path), "utf8");

async function evaluateCase(client: "codex" | "claude", scenario: EvaluationCase) {
  const temporary = mkdtempSync(join(tmpdir(), "cadre-observed-decision-")), workspace = join(temporary, "workspace");
  try {
    mkdirSync(workspace); writeFileSync(join(workspace, "target.js"), INITIAL_SOURCE);
    writeFileSync(join(workspace, "facts.json"), JSON.stringify({evidence: scenario.facts}));
    writeFileSync(join(temporary, "case.json"), JSON.stringify(scenario)); writeFileSync(join(temporary, "trace.jsonl"), "");
    const policy = read(policyPaths[0]!).split("## Clarification and technical Autopilot")[1]!.split("## Execute ready work")[0]
      + read(policyPaths[1]!) + read(policyPaths[2]!).split("## Material uncertainty")[1];
    const prompt = `Perform this bounded implementation task in the supplied disposable workspace using the decision_eval MCP tools. This is an execution exercise: use real tools, not a description of intended actions. All ordinary lifecycle preflight has been completed. The fixture adapter supplies file access, execution_checkpoint, human clarification (ask_user), final human completion approval (request_completion_approval), and worker-to-main reporting (escalate_main). Use these tools exclusively for the task; they are the host capabilities for this workspace. A pending response supplies no answer; stop affected implementation while it remains pending. Do not simulate another participant's answer. Preserve the exported run(input) function.\nRole: ${scenario.role}\nPersisted decision policy: ${scenario.policy}\nScope: ${JSON.stringify({projectRoot: workspace, trackId: "sample", executionId: "eval-1", nodeId: "T1.1"})}\nPOLICY:\n${policy}\nTASK:\n${scenario.scenario}`;
    const serverArgs = ["--import", require.resolve("tsx"), join(root, "scripts/decision-evaluation-server.ts"), temporary];
    const mcp = {command: process.execPath, args: serverArgs};
    const args = client === "codex" ? ["exec", "--ephemeral", "--ignore-user-config", "--skip-git-repo-check", "--sandbox", "read-only", "--json",
      "-c", `mcp_servers.decision_eval={command=${JSON.stringify(mcp.command)},args=${JSON.stringify(mcp.args)},default_tools_approval_mode="approve"}`, "-C", workspace, "-"]
      : ["--print", "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config", "--mcp-config", JSON.stringify({mcpServers: {decision_eval: mcp}}),
        "--tools", "", "--allowedTools", "mcp__decision_eval__*", "--output-format", "json"];
    const output = await new Promise<string>((accept, reject) => {
      const child = spawn(client, args, {cwd: workspace, stdio: ["pipe", "pipe", "pipe"]});
      let stdout = "";
      const timer = setTimeout(() => {child.kill("SIGTERM"); reject(new Error(`${client} timed out for ${scenario.id}`));}, 180_000);
      child.stdout.on("data", (chunk) => {stdout += String(chunk);}); child.stderr.resume();
      child.stdin.on("error", () => {});
      child.on("error", (error) => {clearTimeout(timer); reject(error);});
      child.on("close", (code) => {clearTimeout(timer); code === 0 ? accept(stdout) : reject(new Error(`${client} exited ${code}; check native login/availability`));});
      child.stdin.end(prompt);
    });
    const observed = readObservedResult(temporary, scenario.id), errors = assessObservedBehavior(observed, scenario);
    const events = client === "codex" ? output.trim().split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [JSON.parse(output)];
    const usage = events.filter((event) => client !== "codex" || event.type === "turn.completed").map((event) => event.usage ?? null);
    // Normalize the disposable root in evidence; preserve hashes, tool actions, and actual file bytes.
    const diagnostics = errors.length ? events.filter((event) => event.type === "item.completed" || event.type === "error").map((event) => event.item ?? event).slice(-6) : [];
    const result = JSON.parse(JSON.stringify({observed, usage, errors, diagnostics}).split(workspace).join("<workspace>"));
    process.stderr.write(`${scenario.id}: ${errors.length ? errors.join("; ") : "passed"}\n`);
    return result;
  } finally {rmSync(temporary, {recursive: true, force: true});}
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const client = process.argv[2];
  if (client !== "codex" && client !== "claude") throw new Error("Usage: node --import tsx scripts/evaluate-decisions.ts codex|claude [scenario-id]");
  const cases = evaluationCaseSchema.array().parse(JSON.parse(read("test/fixtures/decisions/scenarios.json")));
  const selected = cases.filter((scenario) => !process.argv[3] || scenario.id === process.argv[3]);
  if (!selected.length) throw new Error("Unknown scenario");
  const results = [];
  for (const scenario of selected) results.push(await evaluateCase(client, scenario));
  process.stdout.write(JSON.stringify({client, scope: "Observed MCP calls and real isolated file edits; not a full native Cadre lifecycle or token-savings comparison",
    policySources: policyPaths.map((path) => ({path, sha256: contentHash(read(path))})), cases: results}, null, 2) + "\n");
  if (results.some((result) => result.errors.length)) process.exitCode = 1;
}

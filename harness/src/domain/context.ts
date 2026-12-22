import { hasTemplateContract } from "./version.js";
import { matchesApprovedArtifact, readTrackDesign } from "./design.js";
import { validateDecisions } from "./decisions.js";
import { phase } from "../telemetry/runtime.js";
import { quickSearchSchema, searchQuickRecords } from "./quick-search.js";
import { inspectQuickHistory } from "./quick-history.js";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod/v4";
import { CadreError } from "./errors.js";
import { decodeContextCursor, encodeContextCursor, issueContextToken, retainedSources } from "./context-retention.js";
import { inspectOnce, readInspectionJson } from "./inspection.js";
import { contentHash, handoffSchema, inspectMemory, readSafeArtifact, seedSection, sourceFreshness, type FreshnessFinding } from "./memory.js";
import { parsePlanContent, validatePlanGraph } from "./plan.js";
import { safeProjectRoot } from "./paths.js";
import type { ExecutionJournal } from "./execution.js";
import { markdownHeadings } from "./markdown-context.js";
import { inspectExecutionBindings } from "./execution-evidence.js";
import type { TrackState } from "./state.js";
import { inspectDependencyContext, locateTrack } from "./dependency-context.js";
import { linkedExperiment } from "./experiment-links.js";

const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const contextInputSchema = z.strictObject({
  projectRoot: z.string().min(1), trackId: id.optional(), scope: z.enum(["project", "track"]).optional(),
  quickIds: z.array(id).max(20).default([]), quickSearch: quickSearchSchema.optional(),
  patternIds: z.array(id).max(100).default([]),
  executionId: z.string().regex(/^[0-9A-Za-z]+(?:-[0-9A-Za-z]+)*$/).optional(),
  nodeId: z.string().regex(/^(?:P\d+|T\d+\.\d+)$/, "Use an exact graph node ID such as P1 or T1.1, not a track ID, phase slug, or commit-group name")
    .describe("Exact node ID from the plan graph or scheduler (P1 or T1.1); omit for full track context").optional(),
  maxBytes: z.number().int().min(4096).max(65536).default(49152),
  cursor: z.string().max(1024).optional(),
  retainedContextToken: z.string().regex(/^cadre_ctx1_[A-Za-z0-9_-]{32}$/).optional(),
  knownSources: z.array(z.strictObject({ path: z.string(), sha256: z.string().regex(/^[0-9a-f]{64}$/),
    section: z.string(), contentHash: z.string().regex(/^[0-9a-f]{64}$/) })).max(256).default([])
});
export type ContextInput = z.input<typeof contextInputSchema>;
interface Source { path: string; sha256: string; reason: string; section: string; format: "source" | "handoff"; content: string }
export interface ContextExcerpt extends Source { offset: number; endOffset: number; sourceComplete: boolean; contentHash: string; reused: boolean }
export interface ContextPage {
  dependencyContext?: { mode: "approved" | "full-source-fallback"; reason?: string };
  retainedContextToken?: string;
  snapshot: string; complete: boolean; contextReady: boolean; nextCursor: string | null;
  totalSources: number; excerpts: ContextExcerpt[]; staleMemory: FreshnessFinding[]; errors: string[];
}
const cursorSchema = z.strictObject({ snapshot: z.string().regex(/^[0-9a-f]{64}$/), source: z.number().int().nonnegative(), offset: z.number().int().nonnegative() });

/** Retain general instructions and only scope phase history when headings are unambiguous. */
function learningSections(body: string, phaseIds: Set<string> | null): Array<{ section: string; content: string }> {
  if (!phaseIds || !seedSection(body)) return [{ section: "full learning (conservative)", content: body }];
  const parsed = markdownHeadings(body), headings = parsed.headings.filter((heading) => heading.level === 2);
  const matches = headings.filter((heading) => /^Phase \d+: .+$/.test(heading.title));
  const phaseId = (heading: (typeof matches)[number]) => `P${/^Phase (\d+):/.exec(heading.title)![1]}`;
  const present = new Set(matches.map(phaseId));
  if (parsed.ambiguous || present.size !== matches.length || [...phaseIds].some((phase) => !present.has(phase))
    || headings.some((heading) => heading.title !== "Pattern Seed" && !/^Phase \d+: .+$/.test(heading.title))) {
    return [{ section: "full learning (ambiguous or missing phase context)", content: body }];
  }
  const selected = [{ section: "Pattern Seed and general instructions", content: body.slice(0, matches[0]?.offset ?? body.length) }];
  matches.forEach((match, index) => {
    if (phaseIds.has(phaseId(match))) selected.push({ section: phaseId(match), content: body.slice(match.offset, matches[index + 1]?.offset ?? body.length) });
  });
  return selected;
}

function collectContext(input: z.output<typeof contextInputSchema>) {
  const root = safeProjectRoot(input.projectRoot), sources: Source[] = [], errors: string[] = [], staleMemory: FreshnessFinding[] = [];
  const inputHashes = new Map<string, string>();
  const read = (path: string) => {
    const body = readSafeArtifact(root, path);
    if (!inputHashes.has(path)) inputHashes.set(path, contentHash(body));
    return body;
  };
  const add = (path: string, reason: string, section = "full"): string => {
    const content = read(path);
    sources.push({ path, sha256: inputHashes.get(path)!, reason, section, format: "source", content });
    return content;
  };
  for (const path of ["workflow.md", "product.md", "guidelines.md", "tech-stack.md", "patterns/index.md"]) {
    add(`.cadre/${path}`, "required project instructions and applicability catalog");
  }
  // Applicability is not guessed: all project styleguides are included.
  const guides = join(root, ".cadre/styleguides");
  if (existsSync(guides)) for (const file of readdirSync(guides).filter((file) => /^[a-z0-9-]+\.md$/.test(file)).sort()) {
    add(`.cadre/styleguides/${file}`, "project styleguide; retain until applicability is established");
  }
  const project = JSON.parse(read(".cadre/project.json")) as { templateSetVersion?: string };
  if (input.quickIds.length || input.quickSearch) {
    const quick = inspectQuickHistory(root);
    errors.push(...quick.errors);
    if (input.quickSearch) {
      const content = JSON.stringify(searchQuickRecords(quick.records, input.quickSearch));
      sources.push({path: ".cadre/quick", sha256: contentHash(content), section: "quick search",
        reason: "Optional historical evidence; load relevant quickIds. Do not exhaust search pages by default.", format: "source", content});
    }
    for (const selected of input.quickIds) {
      const entry = quick.records.find((entry) => entry.record.quickId === selected && entry.status === "completed");
      if (entry) add(entry.path, "Explicit historical outcome; never overrides approved requirements", "full quick outcome");
      else errors.push(`Unknown or unresolved quick record: ${selected}`);
    }
  }
  for (const pattern of input.patternIds) add(`.cadre/patterns/${pattern}.md`, "explicitly selected relevant guidance");
  if (input.scope === "project") {
    if (input.trackId || input.nodeId || input.executionId) throw new Error("Project context cannot select track execution fields");
    return {sources, errors, staleMemory, dependencyContext: undefined, snapshot: contentHash(JSON.stringify({sources, errors, inputs: [...inputHashes].sort()}))};
  }
  if (!input.trackId) throw new Error("Track context requires trackId; use scope: project for project context");
  const trackPath = locateTrack(root, input.trackId);
  const stateBody = read(`${trackPath}/state.json`);
  const state = JSON.parse(stateBody) as TrackState;
  errors.push(...inspectExecutionBindings(join(root, trackPath), state));
  add(`${trackPath}/spec.md`, "complete approved scope and acceptance criteria");
  try { if (readTrackDesign(root, trackPath, state) !== null) add(`${trackPath}/design.md`, "complete approved design and constraints"); } catch (error) { errors.push(String(error)); }
  const planBody = add(`${trackPath}/plan.md`, "complete plan, including task descriptions and verification requirements");
  const graph = parsePlanContent(planBody, `${trackPath}/plan.md`, errors);
  validatePlanGraph(`${trackPath}/plan.md`, graph, state.status, errors);
  let phases: Set<string> | null = null;
  if (input.nodeId) {
    const phase = graph.phases.find((phase) => phase.id === input.nodeId || phase.tasks.some((task) => task.id === input.nodeId));
    if (!phase) throw new Error(`unknown plan node ${input.nodeId}`);
    phases = new Set<string>();
    const visit = (phaseId: string) => {
      if (phases!.has(phaseId)) return;
      phases!.add(phaseId);
      const parent = graph.phases.find((phase) => phase.id === phaseId);
      if (!parent) throw new Error(`unknown dependency phase ${phaseId}`);
      parent.dependencies.forEach(visit);
    };
    visit(phase.id);
  }
  const patternPaths = new Set<string>();
  let uncertainPatterns = false;
  const addLearning = (path: string, trackId: string, historical: boolean, selected: Set<string> | null, plan: typeof graph) => {
    const body = read(path);
    const inspected = inspectMemory({ trackId, path, body, graph: plan, required: hasTemplateContract(project.templateSetVersion, "v3"),
      historical, readPattern: (path) => read(`.cadre/${path}`) });
    errors.push(...inspected.errors); staleMemory.push(...inspected.stale);
    if (!inspected.metadata) uncertainPatterns = true;
    if (!historical) for (const pattern of inspected.metadata?.patterns ?? []) patternPaths.add(pattern.path);
    for (const section of learningSections(body, selected)) sources.push({ path, sha256: inputHashes.get(path)!,
      reason: "declared dependency learning and current phase decisions", format: "source", ...section });
  };
  addLearning(`${trackPath}/learning.md`, input.trackId, ["completed", "archived"].includes(state.status), phases, graph);
  const visited = new Set([input.trackId]);
  const addDependencySources = (trackId: string, reason: string) => {
    const base = locateTrack(root, trackId);
    const dependency = JSON.parse(read(`${base}/state.json`)) as TrackState;
    add(`${base}/spec.md`, reason);
    try {
      if (readTrackDesign(root, base, dependency) !== null) add(`${base}/design.md`, "dependency design constraints");
    } catch (error) { errors.push(String(error)); }
    const plan = parsePlanContent(read(`${base}/plan.md`), `${base}/plan.md`);
    addLearning(`${base}/learning.md`, trackId, ["completed", "archived"].includes(dependency.status), null, plan);
    return dependency;
  };
  const visitDependency = (trackId: string) => {
    if (visited.has(trackId)) return;
    visited.add(trackId);
    const dependency = addDependencySources(trackId, "declared dependency contract");
    (dependency.dependencies ?? []).forEach(visitDependency);
  };
  let dependencyContext: ContextPage["dependencyContext"];
  const dependencyPath = `${trackPath}/dependency-context.json`;
  if (existsSync(join(root, dependencyPath))) {
    try {
      const body = read(dependencyPath);
      const approvedReference = state.commits?.dependencyContext ?? state.commits?.plan;
      if (!approvedReference || !matchesApprovedArtifact(root, approvedReference, dependencyPath, body)) throw new Error("Dependency context is not the committed approved artifact; reassess or reconcile its receipt");
      inspectDependencyContext(root, body, state.dependencies ?? [], graph.specRevision, graph.planRevision, read, linkedExperiment(state));
      add(dependencyPath, "approved dependency contracts and inherited constraints; source fingerprints verified");
      dependencyContext = { mode: "approved" };
    } catch (error) { dependencyContext = { mode: "full-source-fallback", reason: String(error) }; }
  } else if (state.dependencies?.length || linkedExperiment(state)) dependencyContext = { mode: "full-source-fallback", reason: "Approved dependency context is missing" };
  if (dependencyContext?.mode !== "approved") {
    (state.dependencies ?? []).forEach(visitDependency);
    const experiment = linkedExperiment(state);
    if (experiment && !visited.has(experiment)) {
      addDependencySources(experiment, "decided experiment hypothesis, criteria and withdrawal plan");
    }
  }
  if (uncertainPatterns) for (const path of readdirSync(join(root, ".cadre/patterns")).filter((path) => /^[a-z0-9-]+\.md$/.test(path) && path !== "index.md")) {
    patternPaths.add(`patterns/${path}`);
  }
  for (const path of [...patternPaths].sort()) {
    try { add(`.cadre/${path}`, uncertainPatterns ? "full pattern fallback: applicability metadata unavailable" : "explicit seed reference"); }
    catch (error) { errors.push(`${path}: ${error instanceof Error ? error.message : String(error)}`); }
  }
  const executionId = contextInputSchema.shape.executionId.parse(input.executionId ?? state.operation?.executionId ?? state.lastExecution?.executionId);
  if (executionId) {
    const path = `${trackPath}/executions/execution-${executionId}.json`;
    read(path);
    const journal = readInspectionJson<ExecutionJournal>(join(root, path)), sha256 = inputHashes.get(path)!;
    if (journal.trackId !== input.trackId || journal.executionId !== executionId) throw new Error("execution identity mismatch");
    const differentGraph = journal.graphDigest !== graph.digest || journal.planRevision !== graph.planRevision;
    const historical = ["planned", "in_progress"].includes(state.status)
      && state.operation?.executionId !== executionId
      && ["completed", "superseded"].includes(journal.status) && state.lastExecution?.executionId === executionId
      && state.lastExecution.journal === `executions/execution-${executionId}.json`
      && state.lastExecution.graphDigest === journal.graphDigest && state.lastExecution.planRevision === journal.planRevision
      && (state.lastExecution.headCommit ?? null) === journal.headCommit;
    if (differentGraph && !historical) errors.push("execution handoffs belong to a different plan graph; reconcile before use");
    validateDecisions(journal);
    if (journal.decisionAuthority || journal.decisions?.length) {
      const content = JSON.stringify({ authority: journal.decisionAuthority ?? null, historical,
        decisions: journal.decisions ?? [] });
      sources.push({ path, sha256, section: "decision authority and choices",
        reason: "Pending decisions gate affected work; resolutions retain their actual authority", format: "source", content });
    }
    // Remediation/revision keeps older choices available for cumulative review.
    const visited = new Set([journal.executionId]);
    let predecessor = journal.previousExecutionId;
    while (predecessor) {
      if (!/^[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*$/.test(predecessor) || visited.has(predecessor)) throw new Error("Invalid decision execution lineage");
      visited.add(predecessor);
      const priorPath = `${trackPath}/executions/execution-${predecessor}.json`;
      read(priorPath);
      const prior = readInspectionJson<ExecutionJournal>(join(root, priorPath));
      if (prior.executionId !== predecessor || prior.trackId !== journal.trackId || !["completed", "superseded"].includes(prior.status)) throw new Error("Invalid historical decision execution");
      validateDecisions(prior);
      if (prior.decisions?.length || prior.decisionHistory?.length) sources.push({ path: priorPath, sha256: inputHashes.get(priorPath)!,
        section: "historical decision authority and choices", reason: "Historical rationale; only current execution decisions govern pending work", format: "source",
        content: JSON.stringify({ authority: prior.decisionAuthority ?? null, historical: true, decisions: prior.decisions ?? [], decisionHistory: prior.decisionHistory ?? [] }) });
      predecessor = prior.previousExecutionId;
    }
    for (const node of Object.values(journal.nodes)) {
      if (phases && !phases.has(node.phaseId)) continue;
      const handoff = node.handoff === undefined ? null : handoffSchema.parse(node.handoff);
      if (!handoff && node.id !== input.nodeId) continue;
      const content = JSON.stringify({ nodeId: node.id, handoff,
        ...(historical ? { historical: true, planRevision: journal.planRevision, graphDigest: journal.graphDigest } : {}),
        note: (historical ? "Historical execution; reassess for the current plan. " : "") + (handoff ? "Persisted evidence, not authorization" : "not recorded"),
        sources: handoff?.sources.map((reference) => ({ ...reference, freshness: sourceFreshness(root, reference, read) })) ?? [] });
      sources.push({ path, sha256, section: node.id,
        reason: historical ? "historical handoff from retained execution; not current execution state" : "persisted handoff; reconcile journal/Git before resuming", format: "handoff", content });
    }
  }
  const identity = { projectRoot: root, trackId: input.trackId, executionId: executionId ?? null, nodeId: input.nodeId ?? null,
    stateHash: contentHash(stateBody), inputs: [...inputHashes].sort(), sources, errors, staleMemory, dependencyContext };
  return { sources, errors, staleMemory, dependencyContext, snapshot: contentHash(JSON.stringify(identity)) };
}

export function readContext(raw: ContextInput): ContextPage {
  return phase("context.read", () => {
  const input = contextInputSchema.parse(raw);
  return inspectOnce(() => {
    const scope = JSON.stringify([safeProjectRoot(input.projectRoot), input.scope ?? "track", input.trackId, input.quickIds, input.patternIds, input.quickSearch]);
    const knownSources = [...input.knownSources, ...retainedSources(input.retainedContextToken, scope)];
    const known = new Set(knownSources.map(({path, section, contentHash}) => JSON.stringify([path, section, contentHash])));
    const collected = collectContext(input), { errors, staleMemory } = collected;
    const sources = collected.sources.map((source) => {
      const hash = contentHash(source.content);
      const reused = known.has(JSON.stringify([source.path, source.section, hash]));
      return { ...source, contentHash: hash, reused, content: reused ? "" : source.content };
    });
    const snapshot = contentHash(JSON.stringify({ sources: collected.snapshot, knownSources }));
    const cursor = input.cursor ? cursorSchema.parse(decodeContextCursor(input.cursor)) : { snapshot, source: 0, offset: 0 };
    if (cursor.snapshot !== snapshot) throw new CadreError("CONTEXT_SNAPSHOT_CHANGED", "Required sources changed; restart context_read without a cursor.");
    if (cursor.source >= sources.length || cursor.offset > sources[cursor.source]!.content.length) throw new Error("invalid context cursor position");
    let source = cursor.source, offset = cursor.offset;
    const page: ContextPage = { snapshot, complete: false, contextReady: false, nextCursor: null, totalSources: sources.length, excerpts: [], errors, staleMemory };
    if (collected.dependencyContext) page.dependencyContext = collected.dependencyContext;
    // Only the next excerpt varies. Account for the empty array, commas and signed
    // cursor once, and bound each UTF-16 slice by the remaining serialized bytes.
    const size = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
    const cursorBound = encodeContextCursor({ snapshot, source: sources.length, offset: Number.MAX_SAFE_INTEGER });
    let available = input.maxBytes - 64 - size({ ...page, nextCursor: cursorBound });
    while (source < sources.length) {
      const item = sources[source]!;
      let low = 0, high = Math.min(item.content.length - offset, available), take = -1;
      const excerpt = (length: number): ContextExcerpt => ({ ...item, content: item.content.slice(offset, offset + length), offset,
        endOffset: offset + length, sourceComplete: offset + length === item.content.length });
      // Most short sources fit in full without a search.
      if (high >= 0 && size(excerpt(high)) <= available) take = high;
      else while (low <= high) {
        const mid = Math.floor((low + high) / 2);
        if (size(excerpt(mid)) <= available) { take = mid; low = mid + 1; } else high = mid - 1;
      }
      // Do not split a Unicode surrogate pair.
      if (take > 0 && /[\uD800-\uDBFF]/.test(item.content[offset + take - 1]!)) take--;
      if (take < 0 || !take && item.content.length > offset) break;
      const next = excerpt(take);
      page.excerpts.push(next); offset += take;
      available -= size(next) + 1;
      if (offset === item.content.length) { source++; offset = 0; } else break;
    }
    if (!page.excerpts.length) throw new CadreError("CONTEXT_PAGE_TOO_SMALL", "Context findings or metadata exceed the page budget; increase maxBytes and inspect diagnostics.");
    page.complete = source === sources.length;
    page.contextReady = page.complete && !errors.length && !staleMemory.length;
    page.nextCursor = page.complete ? null : encodeContextCursor({ snapshot, source, offset });
    if (page.contextReady) {
      const inventory = new Map(knownSources.map((source) => [JSON.stringify([source.path, source.section]), source]));
      for (const source of sources) inventory.set(JSON.stringify([source.path, source.section]), {
        path: source.path, sha256: source.sha256, section: source.section, contentHash: source.contentHash
      });
      page.retainedContextToken = issueContextToken(scope, [...inventory.values()].slice(-2048));
    }
    return page;
  });

  });
}

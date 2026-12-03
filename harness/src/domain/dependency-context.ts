import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod/v4";
import { contentHash, readSafeArtifact } from "./memory.js";
import { CadreError } from "./errors.js";

const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const dependencyContextSchema = z.strictObject({ schemaVersion: z.union([z.literal(1), z.literal(2)]), specRevision: z.number().int().positive(), planRevision: z.number().int().positive(),
  dependencies: z.array(id), graphHash: z.string().regex(/^[0-9a-f]{64}$/),
  sources: z.array(z.strictObject({ path: z.string(), sha256: z.string().regex(/^[0-9a-f]{64}$/) })),
  constraints: z.array(z.strictObject({ id, text: z.string().min(1), sources: z.array(z.string()).min(1) })) });
export type DependencyContext = z.infer<typeof dependencyContextSchema>;

export function locateTrack(root: string, trackId: string): string {
  id.parse(trackId);
  const active = `.cadre/tracks/${trackId}`, archived = `.cadre/archive/${trackId}`;
  if (!existsSync(join(root, active, "state.json"))) return archived;
  if (existsSync(join(root, archived, "state.json"))) throw new Error(`Duplicate dependency ${trackId}`);
  return active;
}

export function requireCompletedDependencies(root: string, trackId: string, dependencies: unknown = []): void {
  for (const dependency of z.array(id).parse(dependencies)) {
    const path = locateTrack(root, dependency);
    const state = JSON.parse(readSafeArtifact(root, `${path}/state.json`));
    if (state.trackId !== dependency) throw new Error(`Dependency identity mismatch at ${path}`);
    if (state.type === "experiment") throw new Error(`${trackId}: cannot depend on experiment ${dependency}`);
    const expected = path.startsWith(".cadre/archive/") ? "archived" : "completed";
    if (state.status !== expected) throw new Error(`${trackId}: incomplete dependency ${dependency} (${state.status})`);
  }
}

/** Sources for declared dependencies plus, for a promotion or withdrawal, the decided experiment's own evidence. */
export function dependencySources(root: string, dependencies: string[], read = (path: string) => readSafeArtifact(root, path), schemaVersion: 1 | 2 = 1,
  experiment: string | null = null) {
  const located = (trackId: string) => {
    const parent = locateTrack(root, trackId);
    return { parent, state: JSON.parse(read(`${parent}/state.json`)) as { dependencies?: unknown; design?: { required?: boolean } } };
  };
  const addSources = (parent: string, state: { design?: { required?: boolean } }) => {
    for (const file of ["spec.md", "learning.md", ...(schemaVersion === 2 && state.design?.required ? ["design.md"] : [])]) {
      const path = `${parent}/${file}`;
      if (!sources.some((source) => source.path === path)) sources.push({ path, sha256: contentHash(read(path)) });
    }
  };
  const visiting = new Set<string>();
  const visited = new Set<string>(), graph: Array<{ trackId: string; dependencies: string[] }> = [], sources: Array<{ path: string; sha256: string }> = [];
  const visit = (trackId: string) => {
    if (visiting.has(trackId)) throw new Error(`Dependency cycle at ${trackId}`);
    if (visited.has(trackId)) return;
    visiting.add(trackId);
    visited.add(trackId);
    const {parent, state} = located(trackId);
    const parents = z.array(id).parse(state.dependencies ?? []);
    graph.push({ trackId, dependencies: parents });
    addSources(parent, state);
    parents.forEach(visit);
    visiting.delete(trackId);
  };
  dependencies.forEach(visit);
  // The decided experiment is evidence, not a dependency: pin its sources without walking or hashing its graph.
  if (experiment !== null) { const {parent, state} = located(experiment); addSources(parent, state); }
  return { graphHash: contentHash(JSON.stringify(graph.sort((a, b) => a.trackId.localeCompare(b.trackId)))), sources: sources.sort((a, b) => a.path.localeCompare(b.path)) };
}

export function inspectDependencyContext(root: string, body: string, dependencies: string[], specRevision: number | null, planRevision: number | null,
  read = (path: string) => readSafeArtifact(root, path), experiment: string | null = null) {
  const context = dependencyContextSchema.parse(JSON.parse(body));
  if (context.specRevision !== specRevision || context.planRevision !== planRevision || JSON.stringify(context.dependencies) !== JSON.stringify(dependencies)) throw new Error("Dependency context does not match the approved specification/plan/dependencies");
  const expected = dependencySources(root, dependencies, read, context.schemaVersion, experiment);
  if (context.graphHash !== expected.graphHash || JSON.stringify([...context.sources].sort((a, b) => a.path.localeCompare(b.path))) !== JSON.stringify(expected.sources)) {
    throw new CadreError("DEPENDENCY_CONTEXT_STALE", "Dependency source coverage is missing or stale; reassess inherited constraints", {
      expectedGraphHash: expected.graphHash, expectedSources: expected.sources,
      instruction: "Read these exact sources completely, reassess source-linked constraints, and prepare the corrected candidate before approval."
    });
  }
  if (new Set(context.constraints.map((item) => item.id)).size !== context.constraints.length) throw new Error("Dependency constraint IDs must be unique");
  const paths = new Set(context.sources.map((source) => source.path));
  for (const constraint of context.constraints) if (constraint.sources.some((path) => !paths.has(path))) throw new Error(`Unknown source for constraint ${constraint.id}`);
  for (const path of paths) if (!context.constraints.some((constraint) => constraint.sources.includes(path))) throw new Error(`Dependency source has no approved constraint or explicit no-applicable-constraint assessment: ${path}`);
  return context;
}

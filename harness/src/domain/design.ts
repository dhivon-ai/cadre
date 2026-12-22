import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod/v4";
import { contentHash, readSafeArtifact } from "./memory.js";
import { gitRoot, readGitFileAtCommit } from "./git.js";
import { inspectShared } from "./inspection.js";
import { operationEvidence, isOperationPath } from "./operation-evidence.js";
import { resolveOperation } from "./operation-receipts.js";

export const designAssessmentSchema = z.strictObject({
  required: z.boolean(), rationale: z.string().trim().min(1), revision: z.number().int().nonnegative()
}).refine((value) => value.required ? value.revision > 0 : value.revision === 0,
  "Required design needs a positive revision; omitted design uses revision zero");
export type DesignAssessment = z.infer<typeof designAssessmentSchema>;
export interface DesignState { design?: DesignAssessment; commits?: { design?: string | null }; revision?: number; dependencies?: string[] }
const headings = ["Approach", "Interfaces and data flow", "Failure handling", "Alternatives and decisions", "Verification approach"];

export function validateDesign(state: DesignState, body: string | null, requiredAssessment = false): void {
  if (state.design === undefined) {
    if (requiredAssessment || body !== null) throw new Error("Track requires an explicit design assessment");
    return; // Legacy baseline.
  }
  const assessment = designAssessmentSchema.parse(state.design);
  if (!assessment.required) {
    if (body !== null) throw new Error("Design assessment omits design.md but the artifact exists");
    return;
  }
  if (!body?.trim() || !body.split(/\r?\n/).includes(`- Design revision: ${assessment.revision}`)) throw new Error("Required design.md is missing or has a mismatched revision");
  const visible = body.replace(/<!--[^]*?-->/g, "").replace(/\r\n/g, "\n");
  for (const heading of headings) {
    const section = visible.split(`## ${heading}\n`)[1]?.split(/\n## /)[0]?.trim();
    if (!section || /\{\{[^}]+\}\}/.test(section)) throw new Error(`Design requires a completed ${heading} section`);
  }
}

/** Verify the exact historical path, even when it wasn't in the operation manifest. */
export function matchesApprovedArtifact(root: string, reference: string, path: string, body: string): boolean {
  if (!reference.startsWith("op:")) return readGitFileAtCommit(root, reference, path) === body;
  if (!isOperationPath(path)) throw new Error("Invalid approved artifact path");
  return inspectShared(() => {
    const repository = gitRoot(root);
    const commit = resolveOperation(repository, reference);
    return operationEvidence(repository).textHash(commit, path) === contentHash(body);
  });
}

export function readTrackDesign(root: string, parent: string, state: DesignState, verify = true): string | null {
  const path = `${parent}/design.md`;
  const body = existsSync(join(root, path)) ? readSafeArtifact(root, path) : null;
  validateDesign(state, body);
  if (body !== null && verify) {
    const reference = state.commits?.design;
    if (!reference) throw new Error("Design lacks approved commit provenance");
    const original = path.replace(".cadre/archive/", ".cadre/tracks/");
    if (!matchesApprovedArtifact(root, reference, original, body)) throw new Error("Approved design changed; use revision");
  }
  return body;
}

/** Bind actual approved constraints, not bookkeeping revision counters. */
export function decisionBaseline(root: string, trackId: string, candidate?: { state: DesignState; read: (path: string) => string }): string {
  const parent = `.cadre/tracks/${trackId}`;
  const read = candidate?.read ?? ((path: string) => readSafeArtifact(root, path));
  const state = candidate?.state ?? JSON.parse(read(`${parent}/state.json`)) as DesignState;
  const design = candidate ? state.design?.required ? read(`${parent}/design.md`) : null : readTrackDesign(root, parent, state);
  return contentHash(JSON.stringify({ dependencies: state.dependencies ?? [], design: state.design,
    projectConstraints: ["workflow.md", "tech-stack.md", "product.md", "guidelines.md"].map((file) =>
      [file, contentHash(read(`.cadre/${file}`))]),
    spec: contentHash(read(`${parent}/spec.md`)), designHash: design === null ? null : contentHash(design) }));
}

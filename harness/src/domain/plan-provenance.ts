import { readGitBlobs, resolveGitCommit } from "./git.js";
import { parsePlanContent, type PlanGraph } from "./plan.js";

export interface PlanEvidence { owner: string; commit: string; path: string; planRevision: number; graphDigest: string }
export function validatePlanProvenance(root: string, evidence: PlanEvidence[]): string[] {
  const requests = evidence.map((entry) => `${entry.commit.startsWith("op:") ? resolveGitCommit(root, entry.commit) : entry.commit}:${entry.path}`);
  const files = readGitBlobs(root, [...new Set(requests)]);
  const parsed = new Map<string, Pick<PlanGraph, "planRevision" | "digest">>();
  return evidence.flatMap((entry, index) => {
    const body = files.get(requests[index]!);
    if (body == null) return [`${entry.owner}: plan commit ${entry.commit} does not contain ${entry.path}`];
    let graph = parsed.get(body);
    if (!graph) {
      const {planRevision, digest} = parsePlanContent(body, entry.path);
      graph = {planRevision, digest};
      parsed.set(body, graph);
    }
    return graph.planRevision === entry.planRevision && graph.digest === entry.graphDigest ? []
      : [`${entry.owner}: plan commit ${entry.commit} does not match approved plan revision/graph; record the revision artifact commit before delivery`];
  });
}

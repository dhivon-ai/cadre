import { spawnSync } from "../telemetry/process.js";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { z } from "zod/v4";
import { gitRoot, isGitAncestor, resolveGitCommit, requireReviewedProductUnchanged } from "./git.js";
import { countGitProcess, inspectShared } from "./inspection.js";
import type { OperationState } from "./state.js";
import { requireRevertScope, type RevertDelivery } from "./revert-scope.js";
import { isolatedReverseResult } from "./revert-result.js";
import { cachedIsolatedReverse } from "./revert-proof-scope.js";
import { requireRevertBaseline } from "./revert-baseline.js";
import type { RepositoryBasis } from "./repository-basis.js";

const sha = z.string().regex(/^[0-9a-f]{7,40}$/);
const choices = z.strictObject({
  commits: z.array(sha).min(1), revertCommits: z.array(sha).min(1), baseCommit: sha,
  mainlineParents: z.record(sha, z.number().int().positive()).optional(),
  conflictResolutionTrees: z.record(sha, z.string().regex(/^[0-9a-f]{40}$/)).optional()
});

function fileFingerprint(path: string): string | null {
  try {
    if (!lstatSync(path).isFile()) return "non-file";
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

/** Compute the approved reverse result without touching the user's index or objects. */
export function requireRevertGitProof(projectRoot: string, operation: OperationState,
  delivery: RevertDelivery, baseline?: RepositoryBasis): Set<string> {
  return inspectShared(() => inspectRevertProof(projectRoot, operation, delivery, baseline));
}

function inspectRevertProof(projectRoot: string, operation: OperationState,
  delivery: RevertDelivery, baseline?: RepositoryBasis): Set<string> {
  const proof = choices.parse({commits: operation.commits, revertCommits: operation.revertCommits, baseCommit: operation.baseCommit,
    ...(operation.mainlineParents !== undefined ? {mainlineParents: operation.mainlineParents} : {}),
    ...(operation.conflictResolutionTrees !== undefined ? {conflictResolutionTrees: operation.conflictResolutionTrees} : {})});
  if (proof.commits.length !== proof.revertCommits.length || new Set(proof.commits).size !== proof.commits.length
    || new Set(proof.revertCommits).size !== proof.revertCommits.length) throw new Error("Revert requires one distinct actual reversal per approved target, in order");
  if ([...Object.keys(proof.mainlineParents ?? {}), ...Object.keys(proof.conflictResolutionTrees ?? {})].some((key) => !proof.commits.includes(key))) {
    throw new Error("Revert Git choices must name approved target commits");
  }
  const root = gitRoot(projectRoot);
  const run = (args: string[], options: {env?: NodeJS.ProcessEnv; input?: Buffer} = {}) => {
    countGitProcess(); return spawnSync("git", args, {cwd: root, maxBuffer: 64 * 1024 * 1024, ...options});
  };
  const text = (args: string[]) => {const result = run(args); if (result.status !== 0) throw new Error("Cannot verify approved reversal Git evidence"); return result.stdout.toString("utf8").trim();};
  const resolvedBase = resolveGitCommit(root, proof.baseCommit);
  const commits = proof.commits.map((value) => resolveGitCommit(root, value));
  const reversals = proof.revertCommits.map((value) => resolveGitCommit(root, value));
  if (new Set(commits).size !== commits.length || new Set(reversals).size !== reversals.length) throw new Error("Revert cannot alias target or reversal commits");
  const selected = requireRevertScope(root, operation, delivery, commits);
  const [objectsRaw, graftsRaw] = text(["rev-parse", "--git-path", "objects", "--git-path", "info/grafts"]).split(/\r?\n/);
  const objects = resolve(root, objectsRaw!);
  const grafts = graftsRaw ? fileFingerprint(resolve(root, graftsRaw)) : null;
  const alternates = fileFingerprint(join(objects, "info", "alternates"));
  const replaceResult = run(["for-each-ref", "--format=%(refname)=%(objectname)", "refs/replace"]);
  const customObjects = ["GIT_REPLACE_REF_BASE", "GIT_NO_REPLACE_OBJECTS", "GIT_GRAFT_FILE",
    "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES"].some(key => process.env[key] !== undefined);
  const hasReplacements = customObjects || replaceResult.status !== 0 || replaceResult.stdout.toString("utf8").trim().length > 0 || grafts !== null;
  // Read parent lists and tree IDs together. Each first parent of a reversal
  // is also needed to prove that the reversal actually changed the tree.
  const metadata = new Map<string, { parents: string[]; tree: string }>();
  const load = (ids: string[]) => {
    const revisions = [...new Set(ids)].filter(id => !metadata.has(id));
    for (let start = 0; start < revisions.length; start += 256) {
      const rows = text(["log", "--no-walk=unsorted", "--no-show-signature", "--no-notes", "--format=%H %T %P", ...revisions.slice(start, start + 256), "--"]);
      for (const row of rows.split("\n")) {
        const [id, tree, ...parents] = row.trim().split(" ");
        if (!id || !tree) throw new Error("Cannot verify approved reversal Git evidence");
        metadata.set(id, { tree, parents });
      }
    }
  };
  const info = (id: string) => {
    const result = metadata.get(id);
    if (!result) throw new Error("Missing approved reversal Git evidence");
    return result;
  };
  load([resolvedBase, ...commits, ...reversals]);
  load(reversals.flatMap(id => info(id).parents.slice(0, 1)));
  for (let i = 0; i < commits.length; i++) {
    const target = commits[i]!, reversal = reversals[i]!, named = proof.commits[i]!;
    const parents = info(target).parents;
    const actualParents = info(reversal).parents;
    const mainline = proof.mainlineParents?.[named];
    if (!parents.length || parents.length > 1 && mainline === undefined || mainline !== undefined && (parents.length < 2 || mainline > parents.length)) {
      throw new Error("Revert merge targets require an explicitly approved valid mainline parent; root commits are not reversible here");
    }
    if (actualParents.length !== 1 || (target !== resolvedBase && !isGitAncestor(root, target, resolvedBase)) || !isGitAncestor(root, reversal)
      || (resolvedBase !== actualParents[0] && !isGitAncestor(root, resolvedBase, actualParents[0])) || target === reversal
      || i > 0 && !isGitAncestor(root, reversals[i - 1]!, actualParents[0])) {
      throw new Error("Revert requires reachable ordered additive reversals after the approved base");
    }
    const parent = parents[(mainline ?? 1) - 1]!;
    const cacheKey = hasReplacements || alternates === "non-file"
      ? null
      : JSON.stringify({ root, objects, alternates, target, parent, onto: actualParents[0]!, mainline: mainline ?? null });
    const computed = cachedIsolatedReverse(cacheKey, () => isolatedReverseResult(root, objects, target, parent, actualParents[0]!, mainline));
    let expected: string;
    if (computed.tree === null) {
      expected = proof.conflictResolutionTrees?.[named] ?? "";
      if (!expected || text(["cat-file", "-t", expected]) !== "tree") {
        throw new Error("Reverse patch conflicts; obtain exact approval for conflictResolutionTrees before reconciliation");
      }
      const names = (from: string, to: string) => {
        const result = run(["diff", "--name-only", "--no-renames", "-z", from, to, "--"]);
        if (result.status !== 0) throw new Error("Cannot verify approved conflict scope");
        return result.stdout.toString("utf8").split("\0").filter(Boolean);
      };
      if (names(actualParents[0]!, expected).some((path) => !computed.allowedPaths.has(path))) throw new Error("Approved conflict result cannot change paths outside the reversal target");
    } else {
      expected = computed.tree;
    }
    const actualTree = info(reversal).tree;
    if (actualTree !== expected || info(actualParents[0]!).tree === actualTree) {
      throw new Error("Actual reversal does not match the approved reverse patch/result");
    }
  }
  if (baseline) requireRevertBaseline(root, baseline, proof.baseCommit, reversals.at(-1)!, delivery.trackId, { root, baseCommit: resolvedBase });
  else requireReviewedProductUnchanged(root, reversals.at(-1)!, delivery.trackId);
  return selected;
}

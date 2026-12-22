import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { GitObjects, readGitEvidence, type GitChanges, type GitSide } from "./git-objects.js";
import { captureRepositoryBasis, type RepositoryBasis } from "./repository-basis.js";
import { productPathSchema, type QuickProduct } from "./quick-record.js";

const hash = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");
type FileEvidence = QuickProduct["changes"][number]["before"];
const PATHSPEC_BYTES = 16 * 1024; // Fits every supported platform's command line.
function regularFile(side: GitSide | null, path: string): GitSide | null {
  if (side && side.mode !== "100644" && side.mode !== "100755") throw new Error(`Quick supports regular product files only: ${path}`);
  return side;
}
function fileEvidence(git: GitObjects, side: GitSide | null, path: string): FileEvidence {
  const file = regularFile(side, path);
  return file && {mode: file.mode as "100644" | "100755", sha256: git.content("byteHash", file.oid)};
}

/** Uncommitted work has no commit to diff, so read its exact baseline entries together. */
function committedFiles(root: string, commit: string, paths: string[]): Map<string, FileEvidence> {
  const entries = new Map<string, GitSide>(), requested = new Set(paths);
  for (let index = 0; index < paths.length;) {
    const group: string[] = [];
    for (let bytes = 0; index < paths.length && (!group.length || bytes + Buffer.byteLength(paths[index]!) <= PATHSPEC_BYTES); index++) {
      group.push(paths[index]!); bytes += Buffer.byteLength(paths[index]!) + 3;
    }
    for (const line of readGitEvidence(root, ["ls-tree", "-z", commit, "--", ...group]).toString("utf8").split("\0").filter(Boolean)) {
      const match = /^(\d{6}) (?:blob|tree|commit) ([0-9a-f]{40})\t([^]+)$/.exec(line);
      if (!match || !requested.has(match[3]!)) throw new Error("Unexpected quick baseline evidence");
      entries.set(match[3]!, {mode: match[1]!, oid: match[2]!});
    }
  }
  // Asking for a directory and its child together makes Git omit the directory.
  for (const path of entries.keys()) for (let end = path.lastIndexOf("/"); end > 0; end = path.lastIndexOf("/", end - 1)) {
    const parent = path.slice(0, end);
    if (requested.has(parent)) throw new Error(`Quick supports regular product files only: ${parent}`);
  }
  const git = new GitObjects(root);
  git.load("byteHash", paths.flatMap((path) => { const side = regularFile(entries.get(path) ?? null, path); return side ? [side.oid] : []; }));
  return new Map(paths.map((path) => [path, fileEvidence(git, entries.get(path) ?? null, path)]));
}
function workingFile(root: string, path: string): FileEvidence {
  productPathSchema.parse(path);
  let absolute = root;
  for (const part of path.split("/")) {
    absolute = join(absolute, part);
    try { if (lstatSync(absolute).isSymbolicLink()) throw new Error(`Unsafe quick product symlink: ${path}`); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
  }
  const stat = lstatSync(absolute);
  if (!stat.isFile()) throw new Error(`Quick supports regular product files only: ${path}`);
  return {mode: stat.mode & 0o111 ? "100755" : "100644", sha256: hash(readFileSync(absolute))};
}
// Owned worktree bytes are approved separately. Staging those same files for
// the required combined commit must not invalidate resumable approval.
export const quickVerificationDigest = (basis: RepositoryBasis, productPaths: string[]) => {
  const owned = new Set(productPaths);
  return hash(JSON.stringify({...basis, index: basis.index.filter((entry) => !owned.has(entry.path))}));
};

/** New work cannot absorb or change edits that existed before this quick began. */
export function captureQuickProduct(root: string, baseline: RepositoryBasis, paths: string[]): QuickProduct {
  const current = captureRepositoryBasis(root, true);
  if (!baseline.head || current.head !== baseline.head) throw new Error("Quick Git baseline changed; preserve work and reassess");
  if (current.index.some((entry) => entry.stage !== "0")) throw new Error("Resolve Git conflicts before quick delivery");
  const preexisting = new Set(baseline.files.map((file) => file.path));
  if (paths.some((path) => preexisting.has(path))) throw new Error("Quick overlaps pre-existing edits; preserve them and separate the work");
  if (!isDeepStrictEqual(current.files.filter((file) => preexisting.has(file.path)), baseline.files)
    || !isDeepStrictEqual(current.index.filter((entry) => preexisting.has(entry.path)), baseline.index)) {
    throw new Error("Pre-existing edits changed during quick; preserve and reconcile them");
  }
  const changed = current.files.filter((file) => !preexisting.has(file.path)).map((file) => file.path).sort();
  if (!isDeepStrictEqual(changed, [...paths].sort())) throw new Error("Quick affectedPaths must cover exactly the new product changes");
  for (const path of paths) productPathSchema.parse(path);
  const committed = committedFiles(root, baseline.head, [...paths].sort());
  const changes = [...paths].sort().map((path) => {
    const before = committed.get(path)!, after = workingFile(root, path);
    if (isDeepStrictEqual(before, after)) throw new Error(`Quick product path has no net change: ${path}`);
    return {path, before, after};
  });
  return {baseCommit: baseline.head, verificationDigest: quickVerificationDigest(current, paths), changes};
}

export function requireQuickProductFreshness(root: string, expected: QuickProduct): void {
  const current = captureRepositoryBasis(root, true);
  if (current.head !== expected.baseCommit || current.index.some((entry) => entry.stage !== "0")
    || quickVerificationDigest(current, expected.changes.map((change) => change.path)) !== expected.verificationDigest
    || expected.changes.some((change) => !isDeepStrictEqual(workingFile(root, change.path), change.after))) {
    throw new Error("Quick product or verification inputs changed after approval; preserve work and reassess");
  }
}

export interface QuickCommit {commit: string; parents: string[]; product: QuickProduct; cadrePaths: string[]}

/** One direct child commit must contain exactly the approved product and Cadre artifacts. */
function approvedChanges(git: GitObjects, {commit, parents, product, cadrePaths}: QuickCommit): GitChanges {
  if (parents.length !== 1 || parents[0] !== product.baseCommit) throw new Error("Quick requires one combined commit directly on its approved baseline");
  const changes = git.changesIn(commit);
  const approved = [...cadrePaths, ...product.changes.map((file) => file.path)].sort();
  if (!isDeepStrictEqual([...changes.keys()].sort(), approved)) throw new Error("Quick commit contains missing or unapproved changes");
  return changes;
}
export function verifyQuickCommit(git: GitObjects, input: QuickCommit): void {
  const changes = approvedChanges(git, input);
  for (const change of input.product.changes) {
    // The sole parent is the approved baseline, so each raw entry holds both exact sides.
    const {before, after} = changes.get(change.path)!;
    if (!isDeepStrictEqual(fileEvidence(git, before, change.path), change.before)
      || !isDeepStrictEqual(fileEvidence(git, after, change.path), change.after)) throw new Error(`Quick committed product differs from approval: ${change.path}`);
  }
}

/** Load product evidence across Quicks together. Verification still reports each failure separately. */
export function prefetchQuickCommits(git: GitObjects, commits: QuickCommit[]): void {
  git.loadChanges(commits.filter(({parents, product}) => parents.length === 1 && parents[0] === product.baseCommit).map(({commit}) => commit));
  git.load("byteHash", commits.flatMap((input) => {
    try {
      const changes = approvedChanges(git, input);
      return input.product.changes.flatMap(({path}) => {
        const {before, after} = changes.get(path)!;
        return [regularFile(before, path), regularFile(after, path)].flatMap((side) => side ? [side.oid] : []);
      });
    } catch { return []; }
  }));
}

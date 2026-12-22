import { createHash } from "node:crypto";
import { existsSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { CadreError } from "./errors.js";
import { spawnSync } from "../telemetry/process.js";
import { readGitBlobs } from "./git.js";
import { GitObjects, readGitEvidence } from "./git-objects.js";
import { countGitProcess, inspectionValue } from "./inspection.js";
import { receiptPath, receiptSchema, type OperationReceipt } from "./operation-receipts.js";
import { safeProjectRoot } from "./paths.js";
import { prefetchQuickCommits, type QuickCommit } from "./quick-git.js";
import { quickRecordSchema } from "./quick-record.js";

const hash = (content: string) => createHash("sha256").update(content).digest("hex");
const OPERATION_ID = /^[a-z0-9][a-z0-9-]{7,95}$/;
export const isOperationPath = (path: string): boolean => path.startsWith(".cadre/") && !/[\\\0\r\n]/.test(path)
  && !path.split("/").some((part) => !part || part === "." || part === "..");

/** One commit whose trailing footer claims an operation. */
export interface OperationClaim {commit: string; parents: string[]; footer: string[]}

export function footerLines(message: string): string[] {
  const footer: string[] = [];
  // Git -m may put each returned trailer in its own paragraph. Accept that
  // footer spelling while still excluding claims embedded in the message body.
  for (const line of message.trimEnd().split(/\r?\n/).reverse()) {
    if (!line.trim()) continue;
    if (!/^[A-Za-z0-9-]+: .+$/.test(line)) break;
    footer.push(line);
  }
  return footer;
}

function readClaims(root: string): Map<string, OperationClaim[]> {
  const claims = new Map<string, OperationClaim[]>();
  countGitProcess();
  const history = spawnSync("git", ["log", "HEAD", "--no-show-signature", "--no-notes", "--format=%H%x00%P%x00%B%x00", "--fixed-strings", "--grep=Cadre-Operation: ", "--"],
    {cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024});
  if (history.error || history.status !== 0) {
    // Create can legitimately run before git init or the first commit. Other
    // failures must not let recovery assume a promotion is still uncommitted.
    if (!history.error && history.status === 128) {
      if (!process.env.GIT_DIR && !existsSync(join(root, ".git"))) return claims;
      countGitProcess();
      const head = spawnSync("git", ["rev-parse", "--verify", "--quiet", "HEAD"], { cwd: root });
      if (head.status === 1) return claims;
    }
    throw new CadreError("OPERATION_HISTORY_UNAVAILABLE", "Cannot read Git operation history. Check repository health before resuming.");
  }
  const fields = history.stdout.split("\0");
  if (fields.length % 3 !== 1 || fields.at(-1)!.trim()) throw new Error("Incomplete Git operation history");
  for (let index = 0; index + 2 < fields.length; index += 3) {
    const footer = footerLines(fields[index + 2]!);
    const claim = {commit: fields[index]!.trim(), parents: fields[index + 1]!.split(" ").filter(Boolean), footer};
    for (const line of new Set(footer)) if (line.startsWith("Cadre-Operation: ")) {
      const id = line.slice("Cadre-Operation: ".length);
      const prior = claims.get(id);
      if (prior) prior.push(claim);
      else claims.set(id, [claim]);
    }
  }
  return claims;
}

/**
 * Immutable commit evidence shared by one inspection or one command. It never
 * holds worktree bytes, approvals or verdicts; callers re-read those themselves.
 */
export class OperationEvidence {
  readonly git: GitObjects;
  readonly claims: Map<string, OperationClaim[]>;
  private readonly prepared = new Set<string>();
  private readonly ancestry = new Map<string, boolean>();
  constructor(readonly root: string) { this.git = new GitObjects(root); this.claims = readClaims(root); }

  private readonly named = new Map<string, string | null>();

  /** A local receipt only hints which files to request together. Re-read all
   * bytes from Git, including the receipt itself, before verifying anything. */
  prefetchSingle(id: string, claim: OperationClaim, local: string): void {
    if (this.prepared.has(id) || local.length > 1024 * 1024 || !claim.footer.includes(`Cadre-Receipt: ${hash(local)}`)) return;
    try {
      const receipt = receiptSchema.parse(JSON.parse(local));
      if (receipt.operationId !== id || receipt.kind === "quick" || receipt.artifacts.length > 128
        || !receipt.artifacts.every(({path}) => isOperationPath(path))) return;
      const names = [receiptPath(id), ...receipt.artifacts.map(({path}) => path)].map(path => `${claim.commit}:${path}`);
      const files = readGitBlobs(this.root, names);
      if (files.get(names[0]!) !== local) return;
      for (const [name, body] of files) this.named.set(name, body);
      this.prepared.add(id);
    } catch {
      // Missing, oversized or malformed batches use the size-checked reader.
    }
  }

  /** Exact committed text, or null when the commit has no such file. */
  text(commit: string, path: string): string | null {
    const body = this.named.get(`${commit}:${path}`);
    if (body !== undefined) return body;
    const object = this.git.object(`${commit}:${path}`);
    if (!object) return null;
    if (object.type !== "blob") throw new Error(`not a committed file: ${commit}:${path}`);
    return this.git.content("text", object.oid);
  }
  textHash(commit: string, path: string): string | null {
    const body = this.named.get(`${commit}:${path}`);
    if (body !== undefined) return body === null ? null : hash(body);
    const object = this.git.object(`${commit}:${path}`);
    if (!object) return null;
    if (object.type !== "blob") throw new Error(`not a committed file: ${commit}:${path}`);
    return this.git.content("textHash", object.oid);
  }

  isAncestor(base: string, claim: OperationClaim): boolean {
    if (base === claim.commit || claim.parents.includes(base)) return true;
    const key = `${base}:${claim.commit}`, known = this.ancestry.get(key);
    if (known !== undefined) return known;
    countGitProcess();
    const result = spawnSync("git", ["merge-base", "--is-ancestor", base, claim.commit], {cwd: this.root, encoding: "utf8"}).status === 0;
    this.ancestry.set(key, result);
    return result;
  }
  /** Indirect bases share one graph walk; a graph that cannot be read falls back to exact queries. */
  private loadAncestry(pairs: Array<{base: string; claim: OperationClaim}>): void {
    const pending = pairs.filter(({base, claim}) => base !== claim.commit && !claim.parents.includes(base) && !this.ancestry.has(`${base}:${claim.commit}`));
    if (pending.length < 2) return;
    const parents = new Map<string, string[]>();
    try {
      for (const line of readGitEvidence(this.root, ["rev-list", "--parents", "HEAD", "--"], undefined, 256 * 1024 * 1024).toString("latin1").split("\n")) {
        const [commit, ...rest] = line.split(" ");
        if (commit) parents.set(commit, rest);
      }
    } catch { return; }
    for (const {base, claim} of pending) {
      if (!parents.has(claim.commit)) continue; // HEAD moved; use an exact query.
      const seen = new Set([claim.commit]), queue = [claim.commit];
      for (let index = 0; index < queue.length && !seen.has(base); index++) {
        for (const parent of parents.get(queue[index]!) ?? []) if (!seen.has(parent)) { seen.add(parent); queue.push(parent); }
      }
      this.ancestry.set(`${base}:${claim.commit}`, seen.has(base));
    }
  }

  /**
   * Load evidence for many operations with a bounded number of Git processes.
   * Problems are left for resolution, which reports them against their owner.
   */
  prefetch(ids: Iterable<string>): void {
    const claims: Array<{id: string; claim: OperationClaim}> = [];
    for (const id of new Set(ids)) {
      if (this.prepared.has(id) || !OPERATION_ID.test(id)) continue;
      const found = this.claims.get(id);
      if (found?.length !== 1) continue;
      this.prepared.add(id); claims.push({id, claim: found[0]!});
    }
    if (!claims.length) return;
    this.loadText(claims.map(({id, claim}) => `${claim.commit}:${receiptPath(id)}`));
    const receipts = claims.flatMap(({id, claim}): Array<{id: string; claim: OperationClaim; receipt: OperationReceipt}> => {
      try {
        const receipt = receiptSchema.parse(JSON.parse(this.text(claim.commit, receiptPath(id))!));
        return receipt.operationId === id && receipt.artifacts.every((artifact) => isOperationPath(artifact.path)) ? [{id, claim, receipt}] : [];
      } catch { return []; }
    });
    const names = (quick: boolean) => receipts.filter(({receipt}) => (receipt.kind === "quick") === quick)
      .flatMap(({claim, receipt}) => receipt.artifacts.map((artifact) => `${claim.commit}:${artifact.path}`));
    const records = names(true), artifacts = names(false);
    this.git.locate([...records, ...artifacts]);
    this.loadText(records);
    this.git.load("textHash", this.blobs(artifacts));
    prefetchQuickCommits(this.git, receipts.flatMap(({id, claim, receipt}): QuickCommit[] => {
      if (receipt.kind !== "quick" || receipt.artifacts.length !== 1) return [];
      const artifact = receipt.artifacts[0]!;
      try {
        const body = this.text(claim.commit, artifact.path)!;
        const record = quickRecordSchema.parse(JSON.parse(body));
        return record.product && hash(body) === artifact.sha256
          ? [{commit: claim.commit, parents: claim.parents, product: record.product, cadrePaths: [artifact.path, receiptPath(id)]}] : [];
      } catch { return []; }
    }));
    this.loadAncestry(receipts.flatMap(({claim, receipt}) => receipt.baseCommit ? [{base: receipt.baseCommit, claim}] : []));
  }
  private blobs(names: string[]): string[] {
    return names.flatMap((name) => { const object = this.git.peek(name); return object?.type === "blob" ? [object.oid] : []; });
  }
  private loadText(names: string[]): void {
    this.git.locate(names);
    this.git.load("text", this.blobs(names));
  }
}

/** Path aliases of one repository share evidence; safety checks still use the caller's path. */
export const evidenceRoot = (root: string): string => realpathSync(safeProjectRoot(root));

/** Shared within an active inspection. Otherwise every call observes current history. */
export function operationEvidence(root: string): OperationEvidence {
  const key = evidenceRoot(root);
  return inspectionValue(`operation-evidence:${key}`, () => new OperationEvidence(key));
}

/** Batch later `resolveOperation` calls of the active inspection. Never reports or caches a verdict. */
export function prefetchOperations(root: string, refs: string[], evidence?: OperationEvidence): void {
  const ids = refs.filter((ref) => ref.startsWith("op:")).map((ref) => ref.slice(3));
  if (ids.length) (evidence ?? operationEvidence(root)).prefetch(ids);
}

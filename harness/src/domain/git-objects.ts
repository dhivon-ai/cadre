import { createHash } from "node:crypto";
import { spawnSync } from "../telemetry/process.js";
import { countGitProcess } from "./inspection.js";

const OUTPUT_LIMIT = 64 * 1024 * 1024;
const GROUP_BYTES = 32 * 1024 * 1024;
const LOCATE_BATCH = 8192, DIFF_BATCH = 256;
const HEADER_BYTES = 128;
const ABSENT_OID = "0".repeat(40);
const digest = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");

type Outcome<T> = {value: T} | {error: unknown};
function unwrap<T>(outcome: Outcome<T> | undefined, subject: string): T {
  if (!outcome) throw new Error(`Git evidence was not loaded: ${subject}`);
  if ("error" in outcome) throw outcome.error;
  return outcome.value;
}

class GitProcessError extends Error {}

/** Read committed evidence only; bytes stay bytes until a caller asks for text. */
export function readGitEvidence(root: string, args: string[], input?: string, maxBuffer = OUTPUT_LIMIT): Buffer {
  countGitProcess();
  const result = spawnSync("git", ["--literal-pathspecs", ...args], {cwd: root, maxBuffer,
    ...(input === undefined ? {} : {input}), env: {...process.env, GIT_OPTIONAL_LOCKS: "0"}});
  if (result.error || result.status !== 0) {
    const message = `Cannot inspect committed Git evidence: ${result.error?.message ?? result.stderr?.toString().trim()}`;
    // Splitting helps with an oversized batch or a single corrupt object.
    // It cannot fix a missing executable, process limit or killed process.
    if (result.signal || result.error && (result.error as NodeJS.ErrnoException).code !== "ENOBUFS") {
      throw new GitProcessError(message);
    }
    throw new Error(message);
  }
  return result.stdout;
}

/** One unreadable object must not hide or invalidate its healthy neighbours. */
function isolate<T>(items: T[], run: (items: T[]) => void, fail: (item: T, error: unknown) => void): void {
  if (!items.length) return;
  try { run(items); } catch (error) {
    if (error instanceof GitProcessError) {
      for (const item of items) fail(item, error);
      return;
    }
    if (items.length === 1) return fail(items[0]!, error);
    const middle = items.length >> 1;
    isolate(items.slice(0, middle), run, fail);
    isolate(items.slice(middle), run, fail);
  }
}
function* chunks<T>(items: T[], size: number): Generator<T[]> {
  for (let index = 0; index < items.length; index += size) yield items.slice(index, index + size);
}

export interface GitObject {oid: string; type: string; size: number}
export interface GitSide {mode: string; oid: string}
export type GitChanges = Map<string, {before: GitSide | null; after: GitSide | null}>;

const projections = {
  text: (bytes: Buffer) => bytes.toString("utf8"),
  // Receipts hash decoded artifact text; product evidence hashes exact bytes.
  textHash: (bytes: Buffer) => digest(bytes.toString("utf8")),
  byteHash: (bytes: Buffer) => digest(bytes)
};
export type GitProjection = keyof typeof projections;

/**
 * Batched immutable Git evidence. `cat-file` and `diff-tree` exit zero after
 * skipping missing input, so every reply is matched to its exact request.
 * Instances live no longer than one read-only inspection or one command.
 */
export class GitObjects {
  private readonly objects = new Map<string, Outcome<GitObject | null>>();
  private readonly contents: Record<GitProjection, Map<string, Outcome<string>>> = {text: new Map(), textHash: new Map(), byteHash: new Map()};
  private readonly changes = new Map<string, Outcome<GitChanges>>();
  constructor(readonly root: string) {}

  /** Names are full object IDs or `<full commit>:<path>`. */
  locate(names: Iterable<string>): void {
    const pending: string[] = [];
    for (const name of new Set(names)) {
      if (this.objects.has(name)) continue;
      if (/^[0-9a-f]{40}(?::[^\r\n\0]+)?$/.test(name)) pending.push(name);
      else this.objects.set(name, {error: new Error("invalid Git object request")});
    }
    for (const batch of chunks(pending, LOCATE_BATCH)) isolate(batch, (items) => this.locateBatch(items), (name, error) => this.objects.set(name, {error}));
  }
  private locateBatch(names: string[]): void {
    const output = readGitEvidence(this.root, ["cat-file", "--batch-check"], names.join("\n") + "\n");
    let offset = 0;
    const found = names.map((name): [string, GitObject | null] => {
      const end = output.indexOf(10, offset);
      if (end < 0) throw new Error("incomplete Git object response");
      const line = output.subarray(offset, end).toString("utf8"); offset = end + 1;
      if (line === `${name} missing`) return [name, null];
      const match = /^([0-9a-f]{40}) (?:(blob|tree|commit|tag) (\d+)|submodule)$/.exec(line);
      if (!match || !name.includes(":") && match[1] !== name) throw new Error("unexpected Git object response");
      return [name, {oid: match[1]!, type: match[2] ?? "commit", size: Number(match[3] ?? 0)}];
    });
    if (offset !== output.length) throw new Error("unexpected Git object response");
    for (const [name, value] of found) {
      this.objects.set(name, {value});
      if (value?.type === "blob") this.objects.set(value.oid, {value});
    }
  }
  object(name: string): GitObject | null {
    this.locate([name]);
    return unwrap(this.objects.get(name), name);
  }
  /** Object at a prefetched or fresh name, or null for absent/unreadable evidence. Never throws. */
  peek(name: string): GitObject | null {
    const outcome = this.objects.get(name);
    return outcome && "value" in outcome ? outcome.value : null;
  }

  /** Hash or decode blobs in groups bounded by their declared sizes. */
  load(kind: GitProjection, oids: Iterable<string>): void {
    const cache = this.contents[kind], pending = [...new Set(oids)].filter((oid) => !cache.has(oid));
    this.locate(pending);
    let group: GitObject[] = [], bytes = 0;
    const flush = () => {
      isolate(group, (items) => this.loadBatch(items, kind), (item, error) => cache.set(item.oid, {error}));
      group = []; bytes = 0;
    };
    for (const oid of pending) {
      let object: GitObject | null;
      try {
        object = this.object(oid);
        if (!object) throw new Error(`Git object is unavailable: ${oid}`);
        if (object.type !== "blob") throw new Error(`Git object is not a file: ${oid}`);
        if (object.size + HEADER_BYTES > OUTPUT_LIMIT) throw new Error(`Git file exceeds the inspection limit: ${oid}`);
      } catch (error) { cache.set(oid, {error}); continue; }
      if (group.length && bytes + object.size + HEADER_BYTES > GROUP_BYTES) flush();
      group.push(object); bytes += object.size + HEADER_BYTES;
    }
    flush();
  }
  private loadBatch(items: GitObject[], kind: GitProjection): void {
    const limit = items.reduce((total, item) => total + item.size + HEADER_BYTES, 0);
    const output = readGitEvidence(this.root, ["cat-file", "--batch"], items.map((item) => item.oid).join("\n") + "\n", limit);
    let offset = 0;
    const values = items.map((item): [string, string] => {
      const header = Buffer.from(`${item.oid} blob ${item.size}\n`), start = offset + header.length, end = start + item.size;
      if (!output.subarray(offset, start).equals(header) || output[end] !== 10) throw new Error("unexpected Git blob response");
      offset = end + 1;
      return [item.oid, projections[kind](output.subarray(start, end))];
    });
    if (offset !== output.length) throw new Error("unexpected Git blob response");
    for (const [oid, value] of values) this.contents[kind].set(oid, {value});
  }
  content(kind: GitProjection, oid: string): string {
    this.load(kind, [oid]);
    return unwrap(this.contents[kind].get(oid), oid);
  }

  /** Raw changes of single-parent commits against that parent, without rename guesses. */
  loadChanges(commits: Iterable<string>): void {
    const pending = [...new Set(commits)].filter((commit) => !this.changes.has(commit));
    for (const batch of chunks(pending, DIFF_BATCH)) isolate(batch, (items) => this.changesBatch(items), (commit, error) => this.changes.set(commit, {error}));
  }
  private changesBatch(commits: string[]): void {
    if (commits.some((commit) => !/^[0-9a-f]{40}$/.test(commit))) throw new Error("invalid Git commit request");
    const output = readGitEvidence(this.root, ["diff-tree", "--stdin", "--raw", "-r", "-z", "--no-renames", "--no-abbrev", "--ignore-submodules=none"], commits.join("\n") + "\n");
    const sections = new Map<string, GitChanges>(), decoder = new TextDecoder("utf-8", {fatal: true, ignoreBOM: true});
    let offset = 0, position = -1, section: GitChanges | undefined;
    const field = (): Buffer => {
      const end = output.indexOf(0, offset);
      if (end < 0) throw new Error("incomplete Git change response");
      const value = output.subarray(offset, end); offset = end + 1; return value;
    };
    while (offset < output.length) {
      const header = field().toString("latin1");
      if (!header.startsWith(":")) {
        const next = commits.indexOf(header, position + 1);
        if (next < 0) throw new Error("unexpected Git change response");
        position = next; section = new Map(); sections.set(header, section); continue;
      }
      const match = /^:(\d{6}) (\d{6}) ([0-9a-f]{40}) ([0-9a-f]{40}) [ADMT]$/.exec(header);
      const path = decoder.decode(field());
      if (!match || !section || !path || section.has(path)) throw new Error("unexpected Git change response");
      const side = (mode: string, oid: string): GitSide | null => {
        if ((mode === "000000") !== (oid === ABSENT_OID)) throw new Error("unexpected Git change response");
        return mode === "000000" ? null : {mode, oid};
      };
      section.set(path, {before: side(match[1]!, match[3]!), after: side(match[2]!, match[4]!)});
    }
    // Git prints nothing for an empty commit. Callers require specific changes,
    // so an omitted commit stays an empty set and can never pass verification.
    for (const commit of commits) this.changes.set(commit, {value: sections.get(commit) ?? new Map()});
  }
  changesIn(commit: string): GitChanges {
    this.loadChanges([commit]);
    return unwrap(this.changes.get(commit), commit);
  }
}

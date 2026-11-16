import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, realpathSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { contentHash, readSafeArtifact } from "./memory.js";
import { safeProjectRoot } from "./paths.js";

const owner = (root: string) => JSON.stringify({ schemaVersion: 1, owner: "cadre", project: contentHash(root) });

/** Recover the old lexical temp-root spelling only when it resolves to this directory. */
function legacyOwners(root: string, canonicalRoot: string): string[] {
  const roots = [root];
  const temporaryRoot = resolve(tmpdir()), suffix = relative(realpathSync(temporaryRoot), canonicalRoot);
  if (!isAbsolute(suffix) && suffix !== ".." && !suffix.startsWith(`..${sep}`)) {
    const alias = join(temporaryRoot, suffix);
    if (existsSync(alias) && realpathSync(alias) === canonicalRoot) roots.push(alias);
  }
  return roots.map(owner);
}

/** Only this owned subtree is ignored; unrelated .build-cache files remain visible. */
export function executionBuildCache(rootInput: string, trackId: string, executionId: string): string {
  const root = safeProjectRoot(rootInput), parent = ".cadre/.build-cache/cadre", marker = `${parent}/owner.json`;
  // Validate again after resolving aliases so links to home/filesystem roots stay forbidden.
  const canonicalRoot = safeProjectRoot(realpathSync(root));
  if (!/^[a-z0-9-]+$/.test(trackId) || !/^[a-zA-Z0-9-]+$/.test(executionId)) throw new Error("Invalid cache owner");
  const ignore = readSafeArtifact(root, ".cadre/.gitignore");
  if (!ignore.split(/\r?\n/).includes("/.build-cache/cadre/")) throw new Error("Owned build cache must be explicitly ignored by approved project setup/refresh");
  const content = owner(canonicalRoot);
  if (existsSync(join(root, marker))) {
    const previous = readSafeArtifact(root, marker);
    if (previous !== content) {
      if (!legacyOwners(root, canonicalRoot).includes(previous)) throw new Error("Build cache belongs to another project; for an older path alias, reopen using the original project path once");
      // Only ignored cache identity changes; preserve all build outputs and approved artifacts.
      const temporary = join(root, parent, `.owner-${randomUUID()}.tmp`);
      try {
        writeFileSync(temporary, content, { flag: "wx" });
        renameSync(temporary, join(root, marker));
      } finally {
        if (existsSync(temporary)) unlinkSync(temporary);
      }
    }
  } else {
    if (existsSync(join(root, parent)) && readdirSync(join(root, parent)).length) throw new Error("Refusing to adopt an unowned build cache");
    // Safe read checks every existing ancestor, including symlinks.
    try { readSafeArtifact(root, marker); } catch (error) { if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error; }
    mkdirSync(join(root, parent), { recursive: true }); writeFileSync(join(root, marker), content, { flag: "wx" });
  }
  const path = join(root, parent, trackId, executionId);
  try { readSafeArtifact(root, `${parent}/${trackId}/${executionId}/.ownership-check`); } catch (error) { if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") throw error; }
  mkdirSync(path, { recursive: true });
  return path;
}

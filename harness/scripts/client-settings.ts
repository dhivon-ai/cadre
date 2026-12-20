import { randomUUID } from "node:crypto";
import {
  chmodSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync
} from "node:fs";
import { dirname } from "node:path";
import { parse as parseJsonc, printParseErrorCode, type ParseError } from "jsonc-parser/lib/esm/main.js";

export interface PermissionUpdate {
  path: string;
  changed: boolean;
  rule: string;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function assertRecordField(owner: Record<string, unknown>, field: string, path: string): Record<string, unknown> {
  const value = owner[field];
  if (value === undefined) return {};
  if (!isRecord(value)) throw new Error(`${path}: ${field} must be an object`);
  return value;
}

export function assertStringArray(value: unknown, field: string, path: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string")) {
    throw new Error(`${path}: ${field} must be an array of strings`);
  }
  return value as string[];
}

/** Preserve links to existing dotfiles, refusing broken links and non-regular targets. */
function settingsFile(path: string) {
  const entry = lstatSync(path, { throwIfNoEntry: false });
  if (!entry) return;
  const target = entry.isSymbolicLink() ? realpathSync(path) : path;
  const stat = statSync(target);
  if (!stat.isFile()) throw new Error(`Unsafe settings file: ${path}`);
  return { target, mode: stat.mode & 0o777 };
}

export function atomicWrite(path: string, content: string): void {
  const file = settingsFile(path);
  const target = file?.target ?? path;
  mkdirSync(dirname(target), { recursive: true });
  const temporary = `${target}.cadre-${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, content, { flag: "wx", mode: 0o600 });
    if (file) chmodSync(temporary, file.mode);
    renameSync(temporary, target);
  } finally {
    try { unlinkSync(temporary); } catch { /* Already renamed or never created. */ }
  }
}

export function parseJsoncSettings(path: string, label: string, allowEmpty = false) {
  const file = settingsFile(path);
  const existing = file ? readFileSync(file.target, "utf8").replace(/^\uFEFF/, "") : "{}\n";
  if (allowEmpty && !existing.trim()) return { existing: "{}\n", root: {} as Record<string, unknown> };
  const errors: ParseError[] = [];
  const root: unknown = parseJsonc(existing, errors, { allowTrailingComma: true });
  if (errors.length) {
    const detail = errors.map((error) => `${printParseErrorCode(error.error)} at ${error.offset}`).join(", ");
    throw new Error(`Cannot update invalid ${label} ${path}: ${detail}`);
  }
  if (!isRecord(root)) throw new Error(`${path}: ${label} root must be an object`);
  return { existing, root };
}

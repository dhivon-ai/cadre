import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

/** Periodic, cached npm update check for the published `cadre-ai` package. */

export const PACKAGE_NAME = "cadre-ai";
export const DEFAULT_REGISTRY = "https://registry.npmjs.org";
export const CACHE_FILE = "update-check.json";
export const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const FAILURE_RETRY_MS = 4 * 60 * 60 * 1000;
export const REQUEST_TIMEOUT_MS = 1500;
export const MAX_BODY_BYTES = 1024 * 1024;
const MAX_CACHE_BYTES = 4096;
const MAX_VERSION_LENGTH = 256;
const NUMERIC = "(0|[1-9]\\d*)";
const PRERELEASE_ID = "(?:0|[1-9]\\d*|\\d*[A-Za-z-][0-9A-Za-z-]*)";
const VERSION_PATTERN = new RegExp(`^${NUMERIC}\\.${NUMERIC}\\.${NUMERIC}(?:-(${PRERELEASE_ID}(?:\\.${PRERELEASE_ID})*))?(?:\\+([0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*))?$`);
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

export interface UpdateCheckOptions { force?: boolean }
interface CacheRecord { registry: string; checkedAt: number; latest?: string }

interface ParsedVersion { core: [number, number, number]; prerelease: string[] }

function parseVersion(value: unknown): ParsedVersion | undefined {
  if (typeof value !== "string" || value.length > MAX_VERSION_LENGTH) return undefined;
  const match = VERSION_PATTERN.exec(value);
  if (!match) return undefined;
  const core = [Number(match[1]), Number(match[2]), Number(match[3])] as [number, number, number];
  if (!core.every(Number.isSafeInteger)) return undefined;
  return { core, prerelease: match[4] === undefined ? [] : match[4].split(".") };
}

/** True for a valid SemVer 2.0.0 version, including prerelease and build metadata. */
export function isVersion(value: unknown): value is string { return parseVersion(value) !== undefined; }

/** True only for a stable `MAJOR.MINOR.PATCH` version without prerelease or build metadata. */
export function isStableVersion(value: unknown): value is string {
  return isVersion(value) && !value.includes("-") && !value.includes("+");
}

/** SemVer precedence comparison returning -1, 0, or 1; build metadata is ignored. Throws on invalid input. */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a), right = parseVersion(b);
  if (!left || !right) throw new TypeError("compareVersions requires valid SemVer versions");
  for (let index = 0; index < 3; index += 1) {
    const difference = left.core[index]! - right.core[index]!;
    if (difference !== 0) return difference < 0 ? -1 : 1;
  }
  if (left.prerelease.length === 0 || right.prerelease.length === 0) {
    return left.prerelease.length === right.prerelease.length ? 0 : left.prerelease.length === 0 ? 1 : -1;
  }
  for (let index = 0; index < Math.max(left.prerelease.length, right.prerelease.length); index += 1) {
    const x = left.prerelease[index], y = right.prerelease[index];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (x === y) continue;
    const xNumeric = /^\d+$/.test(x), yNumeric = /^\d+$/.test(y);
    if (xNumeric && yNumeric) {
      const xNumber = BigInt(x), yNumber = BigInt(y);
      return xNumber < yNumber ? -1 : 1;
    }
    if (xNumeric !== yNumeric) return xNumeric ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

/** The registry Cadre checks: npm by default, or a validated loopback http mock; null when the override is unsafe. */
export function registryUrl(): string | null { return resolveRegistry() ?? null; }

/**
 * Returns the validated stable npm `latest` cadre-ai version, using the daily
 * cache unless forced; null when it cannot be determined. Never throws.
 */
export async function latestVersion(options: UpdateCheckOptions = {}): Promise<string | null> {
  try {
    const registry = resolveRegistry();
    if (registry === undefined) return null;
    const home = updateHome();
    if (!safeHome(home)) return null;
    const file = join(home, CACHE_FILE);
    const cached = readCache(file);
    if (cached === "unsafe") return null;
    if (!options.force && cached && cached.registry === registry && fresh(cached)) return cached.latest ?? null;
    let latest: string | undefined;
    try { latest = await fetchLatest(registry); } catch { latest = undefined; }
    writeCache(home, file, latest === undefined ? { registry, checkedAt: Date.now() } : { registry, checkedAt: Date.now(), latest });
    return latest ?? null;
  } catch {
    return null;
  }
}

/**
 * Returns the npm `latest` cadre-ai version when it is strictly newer than
 * `current`; otherwise null. Never throws and never runs more than one network
 * request per cache interval unless forced.
 */
export async function checkForUpdate(current: string, options: UpdateCheckOptions = {}): Promise<string | null> {
  try {
    if (!isVersion(current)) return null;
    const latest = await latestVersion(options);
    return latest !== null && isStableVersion(latest) && compareVersions(latest, current) > 0 ? latest : null;
  } catch {
    return null;
  }
}

function fresh(record: CacheRecord): boolean {
  const age = Date.now() - record.checkedAt;
  return age >= 0 && age < (record.latest === undefined ? FAILURE_RETRY_MS : CHECK_INTERVAL_MS);
}

function updateHome(): string { return resolve(process.env.CADRE_HOME || join(homedir(), ".cadre")); }

/** Default npm registry, or a loopback-only http override for local mocks. */
function resolveRegistry(): string | undefined {
  // Registry overrides exist only for local mocks; anything else disables checks rather than falling back.
  const override = process.env.CADRE_UPDATE_REGISTRY;
  if (override === undefined || override === "") return DEFAULT_REGISTRY;
  try {
    const url = new URL(override);
    if (url.protocol !== "http:" || !LOOPBACK_HOSTS.has(url.hostname) || url.username || url.password || url.search || url.hash) return undefined;
    if (/\s/.test(override)) return undefined;
    return url.toString().replace(/\/+$/, "");
  } catch { return undefined; }
}

function safeHome(home: string): boolean {
  if (!existsSync(home)) return true;
  const stat = lstatSync(home);
  return !stat.isSymbolicLink() && stat.isDirectory();
}

function readCache(file: string): CacheRecord | "unsafe" | undefined {
  if (!existsSync(file)) return undefined;
  const stat = lstatSync(file);
  if (stat.isSymbolicLink() || !stat.isFile()) return "unsafe";
  if (stat.size > MAX_CACHE_BYTES) return undefined;
  try {
    const value: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    const data = value as Record<string, unknown>;
    if (Object.keys(data).some((key) => !["registry", "checkedAt", "latest"].includes(key))) return undefined;
    if (typeof data.registry !== "string" || typeof data.checkedAt !== "number" || !Number.isFinite(data.checkedAt)) return undefined;
    if (data.latest !== undefined && !isStableVersion(data.latest)) return undefined;
    return data.latest === undefined
      ? { registry: data.registry, checkedAt: data.checkedAt }
      : { registry: data.registry, checkedAt: data.checkedAt, latest: data.latest };
  } catch { return undefined; }
}

function ensurePrivateDirectory(directory: string): void {
  if (existsSync(directory)) {
    const stat = lstatSync(directory);
    if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error("Unsafe Cadre home directory");
    return;
  }
  const parent = dirname(directory);
  if (parent !== directory) ensurePrivateDirectory(parent);
  mkdirSync(directory, { mode: 0o700 });
}

function writeCache(home: string, file: string, record: CacheRecord): void {
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    ensurePrivateDirectory(home);
    if (existsSync(file)) {
      const stat = lstatSync(file);
      if (stat.isSymbolicLink() || !stat.isFile()) return;
    }
    writeFileSync(temporary, `${JSON.stringify(record)}\n`, { flag: "wx", mode: 0o600 });
    renameSync(temporary, file);
  } catch {
    // The cache is advisory; a failed write only means the next run checks again.
  } finally {
    try { unlinkSync(temporary); } catch { /* Already renamed or never created. */ }
  }
}

function fetchLatest(registry: string): Promise<string | undefined> {
  const url = new URL(`${registry}/${PACKAGE_NAME}/latest`);
  const send = url.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise((resolvePromise) => {
    let settled = false;
    const finish = (value: string | undefined): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      request.destroy();
      resolvePromise(value);
    };
    const request = send(url, { method: "GET", headers: { accept: "application/json", "user-agent": "cadre-ai-update-check" } }, (response: IncomingMessage) => {
      const length = Number(response.headers["content-length"] ?? 0);
      if (response.statusCode !== 200 || (Number.isFinite(length) && length > MAX_BODY_BYTES)) { response.resume(); finish(undefined); return; }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) { finish(undefined); return; }
        chunks.push(chunk);
      });
      response.on("end", () => finish(parseLatest(Buffer.concat(chunks).toString("utf8"))));
      response.on("error", () => finish(undefined));
      response.on("aborted", () => finish(undefined));
    });
    const timer = setTimeout(() => finish(undefined), REQUEST_TIMEOUT_MS);
    timer.unref?.();
    request.on("error", () => finish(undefined));
    request.end();
  });
}

function parseLatest(body: string): string | undefined {
  try {
    const value: unknown = JSON.parse(body);
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    const data = value as Record<string, unknown>;
    return data.name === PACKAGE_NAME && isStableVersion(data.version) ? data.version : undefined;
  } catch { return undefined; }
}

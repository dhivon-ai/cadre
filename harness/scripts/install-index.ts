import { randomUUID } from "node:crypto";
import {
  closeSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { CADRE_RUNTIME_VERSION } from "../src/domain/version.js";
import { isVersion } from "../src/updates.js";
import { legacyInstalls } from "./legacy-installs.js";
import { defaultMarketplaceRoot } from "./cli-options.js";
import { CLIENTS, type ClientName } from "./native-clients.js";

interface InstallRecord {
  installed: boolean;
  version: string;
  marketplaceRoot: string;
  promptMcpTools: boolean;
}

export type InstallIndex = Partial<Record<ClientName, InstallRecord>>;
const maxIndexBytes = 64 * 1024;

function indexPath(): string {
  const home = resolve(process.env.CADRE_HOME || join(homedir(), ".cadre"));
  const stat = lstatSync(home, { throwIfNoEntry: false });
  if (home === dirname(home) || home === resolve(homedir()) || (stat && !stat.isDirectory())) {
    throw new Error(`Unsafe Cadre installation directory: ${home}`);
  }
  return join(home, "installs.json");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validEntry(value: unknown): value is InstallRecord {
  if (!isRecord(value) || Object.keys(value).length !== 4) return false;
  const { installed, version, marketplaceRoot, promptMcpTools } = value;
  return typeof installed === "boolean" && typeof promptMcpTools === "boolean"
    && isVersion(version)
    && typeof marketplaceRoot === "string" && !marketplaceRoot.includes("\0")
    && marketplaceRoot === resolve(marketplaceRoot) && marketplaceRoot !== resolve(homedir())
    && basename(marketplaceRoot) === "cadre";
}

function validateIndex(value: unknown, file: string): asserts value is InstallIndex {
  if (!isRecord(value) || Object.entries(value).some(([client, entry]) =>
    !CLIENTS.includes(client as ClientName) || !validEntry(entry))) {
    throw new Error(`Invalid Cadre installation index: ${file}`);
  }
}

export function readInstallIndex(): InstallIndex {
  const file = indexPath();
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return {};
  if (!stat.isFile() || stat.size > maxIndexBytes) throw new Error(`Unsafe Cadre installation index: ${file}`);
  const contents = readFileSync(file, "utf8");
  let index: unknown;
  try {
    index = JSON.parse(contents);
  } catch {
    throw new Error(`Invalid JSON in Cadre installation index: ${file}`);
  }
  validateIndex(index, file);
  return index;
}

export function loadInstallIndex(persistLegacy = false): InstallIndex {
  const file = indexPath();
  if (lstatSync(file, { throwIfNoEntry: false })) return readInstallIndex();
  const index = legacyInstalls(defaultMarketplaceRoot());
  if (persistLegacy && Object.keys(index).length) writeIndex(index);
  return index;
}

function writeIndex(index: InstallIndex): void {
  const file = indexPath();
  validateIndex(index, file);
  const contents = JSON.stringify(index, null, 2) + "\n";
  if (Buffer.byteLength(contents) > maxIndexBytes) throw new Error(`Oversized Cadre installation index: ${file}`);
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const temporary = `${file}.${randomUUID()}.tmp`;
  const fd = openSync(temporary, "wx", 0o600);
  try {
    try {
      writeFileSync(fd, contents);
    } finally {
      closeSync(fd);
    }
    renameSync(temporary, file);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

export function recordInstall(client: ClientName, marketplaceRoot: string, promptMcpTools: boolean): void {
  const record: InstallRecord = { installed: true, version: CADRE_RUNTIME_VERSION, marketplaceRoot, promptMcpTools };
  writeIndex({ ...readInstallIndex(), [client]: record });
}

export function recordUninstall(client: ClientName, marketplaceRoot: string): void {
  const index = readInstallIndex();
  const previous = index[client];
  const record: InstallRecord = {
    installed: false,
    version: previous?.version ?? CADRE_RUNTIME_VERSION,
    marketplaceRoot,
    promptMcpTools: previous?.promptMcpTools ?? false
  };
  writeIndex({ ...index, [client]: record });
}

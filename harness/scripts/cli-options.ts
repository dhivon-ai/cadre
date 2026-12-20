import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { antigravityAvailable } from "./antigravity.js";
import { CLIENTS, commandExists, type ClientName } from "./native-clients.js";

export type ClientSelection = ClientName | "all" | "auto";

export function clientAvailable(client: ClientName): boolean {
  return client === "antigravity" ? antigravityAvailable() : commandExists(client);
}

export function selectedClients(selection: ClientSelection): ClientName[] {
  if (selection === "all") return [...CLIENTS];
  return selection === "auto" ? CLIENTS.filter(clientAvailable) : [selection];
}

export function clientPayload(client: ClientName): string {
  return client === "codex" || client === "claude" ? "cadre@cadre" : "Cadre skills and MCP server";
}

export function parseClient(value: string | undefined): ClientSelection {
  if (value === "all" || value === "auto" || CLIENTS.includes(value as ClientName)) return value as ClientSelection;
  throw new Error("--target/--agent must be auto, all, codex, claude, zed, or antigravity");
}

export function assertSafeTarget(root: string): void {
  if (root === dirname(root) || root === resolve(homedir())) throw new Error(`refusing to use broad marketplace root ${root}`);
  if (basename(root) !== "cadre") throw new Error("marketplace root must end in a directory named cadre");
}

export function defaultMarketplaceRoot(): string {
  const cadreHome = process.env.CADRE_HOME ? resolve(process.env.CADRE_HOME) : join(homedir(), ".cadre");
  return join(cadreHome, "marketplaces", "cadre");
}

export function optionValue(args: string[], index: number, option: string): string {
  const value = args[index + 1];
  if (!value) throw new Error(`${option} requires a value`);
  return value;
}

export function marketplaceFromHome(home: string): string {
  return join(resolve(home), "marketplaces", "cadre");
}

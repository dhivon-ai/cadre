import {
  applyEdits,
  modify,
  parse as parseJsonc,
  type ParseError
} from "jsonc-parser/lib/esm/main.js";
import {
  assertRecordField, assertStringArray, atomicWrite, isRecord, parseJsoncSettings, type PermissionUpdate
} from "./client-settings.js";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { CADRE_MCP_TOOL_NAMES } from "../src/mcp/tool-names.js";
import { commandExists } from "./native-clients.js";
import {
  createSkillAdapters,
  installSkillLinks,
  preflightSkillLinks,
  removeSkillLinks
} from "./skill-links.js";

const FORMATTING_OPTIONS = { insertSpaces: true, tabSize: 2, eol: "\n" } as const;

const ANTIGRAVITY_COMPATIBILITY = `## Antigravity compatibility

When recommending another Cadre workflow, use its Antigravity command \`/cadre-<workflow>\` and never a dollar-prefixed or colon command. For MCP \`nextStep\` with plugin \`cadre\`, resolve skill \`review\` or \`implement\` to the installed \`cadre-review\` or \`cadre-implement\` skill and execute it in the same task; printing a command is not invocation.`;

export const ANTIGRAVITY_MCP_PERMISSION_RULES = Object.freeze(
  CADRE_MCP_TOOL_NAMES.map((name) => `mcp(cadre/${name})`)
);

export interface AntigravityInstallResult {
  links: string[];
  mcp: PermissionUpdate;
  permissions: PermissionUpdate | null;
}

export interface AntigravityUninstallResult {
  skills: { removed: string[]; retained: string[] };
  mcp: { changed: boolean; retainedConflict: boolean };
}

function serverTargetsMcp(server: unknown, mcpPath: string): boolean {
  return isRecord(server)
    && server.url === undefined
    && server.serverUrl === undefined
    && Array.isArray(server.args)
    && server.args.length === 1
    && server.args[0] === mcpPath;
}

function serverMatches(server: unknown, nodePath: string, mcpPath: string): boolean {
  return serverTargetsMcp(server, mcpPath)
    && isRecord(server)
    && server.command === nodePath
    && server.disabled !== true;
}

function matchesCadreMcpRule(rule: string): boolean {
  const match = rule.trim().match(/^mcp\((.*)\)$/);
  if (!match) return false;
  const target = match[1]!.trim();
  return target === "*" || target === "cadre" || target === "cadre/*" || target.startsWith("cadre/");
}

function inspectMcpConfig(configPath: string, mcpPath: string): {
  existing: string;
  currentServer: Record<string, unknown> | undefined;
} {
  const { existing, root } = parseJsoncSettings(configPath, "Antigravity MCP config", true);
  const servers = assertRecordField(root, "mcpServers", configPath);
  const current = servers.cadre;
  if (current !== undefined) {
    if (!serverTargetsMcp(current, mcpPath)) {
      throw new Error(
        `${configPath}: mcpServers.cadre is not the Cadre-managed server; remove or rename it before installation`
      );
    }
    const server = current as Record<string, unknown>;
    if (server.disabled === true) {
      throw new Error(`${configPath}: mcpServers.cadre is disabled; enable it before installation`);
    }
    if (server.env !== undefined && !isRecord(server.env)) {
      throw new Error(`${configPath}: mcpServers.cadre.env must be an object`);
    }
    return { existing, currentServer: server };
  }
  return { existing, currentServer: undefined };
}

function configureAntigravityMcp(
  configPath: string,
  nodePath: string,
  mcpPath: string,
  cadreHome?: string
): PermissionUpdate {
  const { existing, currentServer } = inspectMcpConfig(configPath, mcpPath);
  const previousEnv = currentServer && isRecord(currentServer.env) ? currentServer.env : {};
  const needsHomeUpdate = cadreHome !== undefined && previousEnv.CADRE_HOME !== cadreHome;
  const serverChanged = currentServer === undefined
    || !serverMatches(currentServer, nodePath, mcpPath)
    || currentServer.disabled !== false
    || needsHomeUpdate;

  if (!serverChanged) {
    return { path: configPath, changed: false, rule: "mcpServers.cadre" };
  }

  const nextEnv = cadreHome !== undefined
    ? { ...previousEnv, CADRE_HOME: cadreHome }
    : previousEnv;
  const nextServer: Record<string, unknown> = {
    ...(currentServer ?? {}),
    command: nodePath,
    args: [mcpPath],
    disabled: false,
    ...(Object.keys(nextEnv).length > 0 ? { env: nextEnv } : {})
  };

  const proposed = applyEdits(existing, modify(
    existing,
    ["mcpServers", "cadre"],
    nextServer,
    { formattingOptions: FORMATTING_OPTIONS }
  ));

  const verificationErrors: ParseError[] = [];
  const verified = parseJsonc(proposed, verificationErrors, { allowTrailingComma: true }) as unknown;
  const verifiedServers = isRecord(verified) && isRecord(verified.mcpServers) ? verified.mcpServers : {};
  const verifiedServer = verifiedServers.cadre;
  const verifiedEnv = isRecord(verifiedServer) && isRecord(verifiedServer.env) ? verifiedServer.env : {};
  if (
    verificationErrors.length
    || !serverMatches(verifiedServer, nodePath, mcpPath)
    || (cadreHome !== undefined && verifiedEnv.CADRE_HOME !== cadreHome)
  ) {
    throw new Error("Generated Antigravity MCP config did not contain the Cadre MCP server");
  }

  atomicWrite(configPath, proposed.endsWith("\n") ? proposed : `${proposed}\n`);
  return { path: configPath, changed: true, rule: "mcpServers.cadre" };
}

function removeAntigravityMcpServer(
  configPath: string,
  mcpPath: string
): { changed: boolean; retainedConflict: boolean } {
  const { existing, root } = parseJsoncSettings(configPath, "Antigravity MCP config", true);
  const servers = assertRecordField(root, "mcpServers", configPath);
  const currentServer = servers.cadre;
  if (currentServer === undefined) return { changed: false, retainedConflict: false };
  if (!serverTargetsMcp(currentServer, mcpPath)) {
    return { changed: false, retainedConflict: true };
  }

  const proposed = applyEdits(existing, modify(
    existing,
    ["mcpServers", "cadre"],
    undefined,
    { formattingOptions: FORMATTING_OPTIONS }
  ));
  if (proposed !== existing) {
    atomicWrite(configPath, proposed.endsWith("\n") ? proposed : `${proposed}\n`);
  }
  return { changed: proposed !== existing, retainedConflict: false };
}

function inspectCliPermissions(settingsPath: string): {
  existing: string;
  allow: string[];
} {
  const { existing, root } = parseJsoncSettings(settingsPath, "Antigravity CLI settings", true);
  const permissions = assertRecordField(root, "permissions", settingsPath);
  const deny = assertStringArray(permissions.deny, "permissions.deny", settingsPath);
  const denyConflict = deny.find(matchesCadreMcpRule);
  if (denyConflict) {
    throw new Error(
      `${settingsPath}: deny rule ${JSON.stringify(denyConflict)} blocks Cadre MCP tools; remove it or rerun with --prompt-mcp-tools`
    );
  }
  const ask = assertStringArray(permissions.ask, "permissions.ask", settingsPath);
  const askConflict = ask.find(matchesCadreMcpRule);
  if (askConflict) {
    throw new Error(
      `${settingsPath}: ask rule ${JSON.stringify(askConflict)} overrides Cadre MCP tool approval; remove it or rerun with --prompt-mcp-tools`
    );
  }
  const allow = assertStringArray(permissions.allow, "permissions.allow", settingsPath);
  return { existing, allow };
}

function configureAntigravityCliPermissions(settingsPath: string): PermissionUpdate {
  const { existing, allow } = inspectCliPermissions(settingsPath);
  const missing = ANTIGRAVITY_MCP_PERMISSION_RULES.filter((rule) => !allow.includes(rule));
  if (missing.length === 0) {
    return {
      path: settingsPath,
      changed: false,
      rule: `${ANTIGRAVITY_MCP_PERMISSION_RULES.length} exact Cadre MCP tools`
    };
  }

  const proposed = applyEdits(existing, modify(
    existing,
    ["permissions", "allow"],
    [...allow, ...missing],
    { formattingOptions: FORMATTING_OPTIONS }
  ));

  const verificationErrors: ParseError[] = [];
  const verified = parseJsonc(proposed, verificationErrors, { allowTrailingComma: true }) as unknown;
  const verifiedPermissions = isRecord(verified) && isRecord(verified.permissions) ? verified.permissions : {};
  const verifiedAllow = Array.isArray(verifiedPermissions.allow)
    ? verifiedPermissions.allow.filter((entry): entry is string => typeof entry === "string")
    : [];
  if (
    verificationErrors.length
    || ANTIGRAVITY_MCP_PERMISSION_RULES.some((rule) => !verifiedAllow.includes(rule))
  ) {
    throw new Error("Generated Antigravity CLI settings did not contain every exact Cadre MCP approval rule");
  }

  atomicWrite(settingsPath, proposed.endsWith("\n") ? proposed : `${proposed}\n`);
  return {
    path: settingsPath,
    changed: true,
    rule: `${ANTIGRAVITY_MCP_PERMISSION_RULES.length} exact Cadre MCP tools`
  };
}

function mcpServerPath(marketplaceRoot: string): string {
  return join(resolve(marketplaceRoot), "plugins", "cadre", "dist", "cadre-mcp.mjs");
}

export function antigravityConfigRoot(): string {
  return join(homedir(), ".gemini", "config");
}

export function antigravitySkillsRoot(): string {
  return join(antigravityConfigRoot(), "skills");
}

export function antigravityMcpConfigPath(): string {
  return join(antigravityConfigRoot(), "mcp_config.json");
}

export function antigravityCliSettingsPath(): string {
  return join(homedir(), ".gemini", "antigravity-cli", "settings.json");
}

export function antigravityAdapterRoot(marketplaceRoot: string): string {
  return join(resolve(marketplaceRoot), "plugins", "cadre", "antigravity-skills");
}

export function createAntigravitySkillAdapters(pluginRoot: string): void {
  createSkillAdapters(pluginRoot, "antigravity-skills", "Antigravity", ANTIGRAVITY_COMPATIBILITY);
}

export function antigravityAvailable(): boolean {
  return commandExists("agy") || commandExists("antigravity")
    || existsSync(join(homedir(), ".gemini", "antigravity-cli"))
    || existsSync(join(homedir(), ".gemini", "antigravity"));
}

export function preflightAntigravity(marketplaceRoot: string, autoApproveMcp = false): void {
  preflightSkillLinks(antigravitySkillsRoot(), antigravityAdapterRoot(marketplaceRoot), "Antigravity");
  inspectMcpConfig(antigravityMcpConfigPath(), mcpServerPath(marketplaceRoot));
  if (autoApproveMcp) inspectCliPermissions(antigravityCliSettingsPath());
}

export function installAntigravity(
  marketplaceRoot: string,
  autoApproveMcp: boolean
): AntigravityInstallResult {
  const mcpPath = mcpServerPath(marketplaceRoot);
  preflightAntigravity(marketplaceRoot, autoApproveMcp);

  const links = installSkillLinks(
    antigravitySkillsRoot(),
    antigravityAdapterRoot(marketplaceRoot),
    "Antigravity"
  );
  const cadreHome = process.env.CADRE_HOME ? resolve(process.env.CADRE_HOME) : undefined;
  const mcp = configureAntigravityMcp(
    antigravityMcpConfigPath(),
    resolve(process.execPath),
    mcpPath,
    cadreHome
  );
  const permissions = autoApproveMcp
    ? configureAntigravityCliPermissions(antigravityCliSettingsPath())
    : null;
  return { links, mcp, permissions };
}

export function uninstallAntigravity(marketplaceRoot: string): AntigravityUninstallResult {
  const skills = removeSkillLinks(antigravitySkillsRoot(), antigravityAdapterRoot(marketplaceRoot));
  const mcp = removeAntigravityMcpServer(antigravityMcpConfigPath(), mcpServerPath(marketplaceRoot));
  return { skills, mcp };
}

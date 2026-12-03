import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

export const CADRE_WORKFLOWS = [
  "create", "track", "implement", "review", "revise",
  "refresh", "revert", "status", "wisp", "start", "quick"
] as const;

const ZED_COMPATIBILITY = `## Zed compatibility

Zed Agent consumes Cadre templates through tools rather than MCP resource discovery. Whenever this workflow calls \`template_get_many\`, include \`contentMode: "text"\`. Use known template IDs and descriptor tools such as \`styleguide_resolve\`; do not attempt to list or read MCP resources directly. When recommending another Cadre workflow, use its Zed command \`/cadre-<workflow>\` and never a dollar-prefixed or colon command. For MCP \`nextStep\` with plugin \`cadre\`, resolve skill \`review\` or \`implement\` to the installed \`cadre-review\` or \`cadre-implement\` skill and execute it in the same task; printing a command is not invocation.

Cadre candidate staging is Git-ignored and may be absent from Zed's file index. After \`candidate_stage_prepare\`, use the terminal to inspect and author the exact expected files beneath the returned \`stagePath\`; do not depend on indexed file tools for this directory. Read retained files before editing, verify the returned directory exists, and reject symlinked staging paths. Use a quoted heredoc or a structured file-writing script so candidate text is never interpreted as shell commands. If an indexed file tool cannot find the stage, switch to the terminal instead of repeating create/list/edit calls. Do not change ignore rules, create a second candidate directory, or write canonical artifacts to bypass staging. Validate through \`candidate_inspect\` or the workflow's prepare operation, then obtain the required combined approval before promotion. This fallback does not authorize editing approved recovery journals or canonical state.`;

function pathExists(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

export function zedSettingsPath(): string {
  return join(homedir(), ".config", "zed", "settings.json");
}

export function zedSkillsRoot(): string {
  return join(homedir(), ".agents", "skills");
}

export function zedAdapterRoot(marketplaceRoot: string): string {
  return join(resolve(marketplaceRoot), "plugins", "cadre", "zed-skills");
}

export function createZedSkillAdapters(pluginRoot: string): void {
  const adapterRoot = join(pluginRoot, "zed-skills");
  if (existsSync(adapterRoot)) throw new Error(`Zed skill adapter output already exists: ${adapterRoot}`);
  mkdirSync(adapterRoot, { recursive: true });

  for (const workflow of CADRE_WORKFLOWS) {
    const source = join(pluginRoot, "skills", workflow);
    const target = join(adapterRoot, `cadre-${workflow}`);
    cpSync(source, target, { recursive: true });
    const codexMetadata = join(target, "agents");
    if (existsSync(codexMetadata)) rmSync(codexMetadata, { recursive: true });
    const skillPath = join(target, "SKILL.md");
    const body = readFileSync(skillPath, "utf8");
    const expectedName = `name: ${workflow}`;
    const namePattern = new RegExp(`^${expectedName}$`, "m");
    if (!namePattern.test(body)) throw new Error(`${skillPath}: expected ${expectedName}`);
    const renamed = body.replace(namePattern, `name: cadre-${workflow}`);
    const frontmatterEnd = renamed.indexOf("\n---\n", 4);
    if (frontmatterEnd === -1) throw new Error(`${skillPath}: invalid skill frontmatter`);
    const insertionPoint = frontmatterEnd + "\n---\n".length;
    const adapted = `${renamed.slice(0, insertionPoint)}\n${ZED_COMPATIBILITY}\n${renamed.slice(insertionPoint)}`;
    writeFileSync(skillPath, adapted);
  }
}

function expectedSkillLink(marketplaceRoot: string, workflow: typeof CADRE_WORKFLOWS[number] | "archive") {
  return {
    destination: join(zedSkillsRoot(), `cadre-${workflow}`),
    target: join(zedAdapterRoot(marketplaceRoot), `cadre-${workflow}`)
  };
}

function linkTarget(path: string): string | null {
  if (!pathExists(path) || !lstatSync(path).isSymbolicLink()) return null;
  return resolve(dirname(path), readlinkSync(path));
}

export function preflightZedSkillLinks(marketplaceRoot: string): void {
  for (const workflow of CADRE_WORKFLOWS) {
    const link = expectedSkillLink(marketplaceRoot, workflow);
    if (!pathExists(link.destination)) continue;
    if (linkTarget(link.destination) !== link.target) {
      throw new Error(
        `${link.destination} already exists and is not owned by Cadre; move it before installing Zed support`
      );
    }
  }
}

export function installZedSkillLinks(marketplaceRoot: string): string[] {
  preflightZedSkillLinks(marketplaceRoot);
  mkdirSync(zedSkillsRoot(), { recursive: true });
  const obsolete = expectedSkillLink(marketplaceRoot, "archive");
  if (linkTarget(obsolete.destination) === obsolete.target) unlinkSync(obsolete.destination);
  const installed: string[] = [];
  for (const workflow of CADRE_WORKFLOWS) {
    const link = expectedSkillLink(marketplaceRoot, workflow);
    if (!pathExists(link.destination)) {
      symlinkSync(link.target, link.destination, process.platform === "win32" ? "junction" : "dir");
    }
    installed.push(link.destination);
  }
  return installed;
}

export function removeZedSkillLinks(marketplaceRoot: string): { removed: string[]; retained: string[] } {
  const removed: string[] = [];
  const retained: string[] = [];
  for (const workflow of [...CADRE_WORKFLOWS, "archive"] as const) {
    const link = expectedSkillLink(marketplaceRoot, workflow);
    if (!pathExists(link.destination)) continue;
    if (linkTarget(link.destination) === link.target) {
      unlinkSync(link.destination);
      removed.push(link.destination);
    } else {
      retained.push(link.destination);
    }
  }
  return { removed, retained };
}

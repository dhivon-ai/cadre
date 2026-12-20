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
import { dirname, join, resolve } from "node:path";

export const CADRE_WORKFLOWS = [
  "create", "track", "implement", "review", "revise",
  "refresh", "revert", "status", "wisp", "start"
] as const;

export type CadreWorkflow = typeof CADRE_WORKFLOWS[number];

const OBSOLETE_WORKFLOWS = ["archive", "quick"] as const;

function pathExists(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

function linkTarget(path: string): string | null {
  if (!pathExists(path) || !lstatSync(path).isSymbolicLink()) return null;
  return resolve(dirname(path), readlinkSync(path));
}

function expectedSkillLink(
  skillsRoot: string,
  adapterRoot: string,
  workflow: CadreWorkflow | typeof OBSOLETE_WORKFLOWS[number]
): { destination: string; target: string } {
  return {
    destination: join(skillsRoot, `cadre-${workflow}`),
    target: join(adapterRoot, `cadre-${workflow}`)
  };
}

export function createSkillAdapters(
  pluginRoot: string,
  adapterDirName: string,
  clientLabel: string,
  compatibilityNote: string
): void {
  const adapterRoot = join(pluginRoot, adapterDirName);
  if (existsSync(adapterRoot)) {
    throw new Error(`${clientLabel} skill adapter output already exists: ${adapterRoot}`);
  }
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
    const adapted = `${renamed.slice(0, insertionPoint)}\n${compatibilityNote}\n${renamed.slice(insertionPoint)}`;
    writeFileSync(skillPath, adapted);
  }
}

export function preflightSkillLinks(
  skillsRoot: string,
  adapterRoot: string,
  clientLabel: string
): void {
  for (const workflow of CADRE_WORKFLOWS) {
    const link = expectedSkillLink(skillsRoot, adapterRoot, workflow);
    if (!pathExists(link.destination)) continue;
    if (linkTarget(link.destination) !== link.target) {
      throw new Error(
        `${link.destination} already exists and is not owned by Cadre; move it before installing ${clientLabel} support`
      );
    }
  }
}

export function installSkillLinks(
  skillsRoot: string,
  adapterRoot: string,
  clientLabel: string
): string[] {
  preflightSkillLinks(skillsRoot, adapterRoot, clientLabel);
  mkdirSync(skillsRoot, { recursive: true });
  for (const workflow of OBSOLETE_WORKFLOWS) {
    const obsolete = expectedSkillLink(skillsRoot, adapterRoot, workflow);
    if (linkTarget(obsolete.destination) === obsolete.target) unlinkSync(obsolete.destination);
  }
  const installed: string[] = [];
  for (const workflow of CADRE_WORKFLOWS) {
    const link = expectedSkillLink(skillsRoot, adapterRoot, workflow);
    if (!pathExists(link.destination)) {
      symlinkSync(link.target, link.destination, process.platform === "win32" ? "junction" : "dir");
    }
    installed.push(link.destination);
  }
  return installed;
}

export function removeSkillLinks(
  skillsRoot: string,
  adapterRoot: string
): { removed: string[]; retained: string[] } {
  const removed: string[] = [];
  const retained: string[] = [];
  for (const workflow of [...CADRE_WORKFLOWS, ...OBSOLETE_WORKFLOWS] as const) {
    const link = expectedSkillLink(skillsRoot, adapterRoot, workflow);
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

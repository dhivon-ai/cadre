import { homedir } from "node:os";
import { join, resolve } from "node:path";
import {
  CADRE_WORKFLOWS,
  createSkillAdapters,
  installSkillLinks,
  preflightSkillLinks,
  removeSkillLinks
} from "./skill-links.js";

export { CADRE_WORKFLOWS };

const ZED_COMPATIBILITY = `## Zed compatibility

Zed Agent consumes Cadre templates through tools rather than MCP resource discovery. Whenever this workflow calls \`template_get_many\`, include \`contentMode: "text"\`. Use known template IDs and descriptor tools such as \`styleguide_resolve\`; do not attempt to list or read MCP resources directly. When recommending another Cadre workflow, use its Zed command \`/cadre-<workflow>\` and never a dollar-prefixed or colon command. For MCP \`nextStep\` with plugin \`cadre\`, resolve skill \`review\` or \`implement\` to the installed \`cadre-review\` or \`cadre-implement\` skill and execute it in the same task; printing a command is not invocation.

Cadre candidate staging is Git-ignored and may be absent from Zed's file index. After \`candidate_stage_prepare\`, use the terminal to inspect and author the exact expected files beneath the returned \`stagePath\`; do not depend on indexed file tools for this directory. Read retained files before editing, verify the returned directory exists, and reject symlinked staging paths. Use a quoted heredoc or a structured file-writing script so candidate text is never interpreted as shell commands. If an indexed file tool cannot find the stage, switch to the terminal instead of repeating create/list/edit calls. Do not change ignore rules, create a second candidate directory, or write canonical artifacts to bypass staging. Validate through \`candidate_inspect\` or the workflow's prepare operation, then obtain the required combined approval before promotion. This fallback does not authorize editing approved recovery journals or canonical state.`;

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
  createSkillAdapters(pluginRoot, "zed-skills", "Zed", ZED_COMPATIBILITY);
}

export function preflightZedSkillLinks(marketplaceRoot: string): void {
  preflightSkillLinks(zedSkillsRoot(), zedAdapterRoot(marketplaceRoot), "Zed");
}

export function installZedSkillLinks(marketplaceRoot: string): string[] {
  return installSkillLinks(zedSkillsRoot(), zedAdapterRoot(marketplaceRoot), "Zed");
}

export function removeZedSkillLinks(marketplaceRoot: string): { removed: string[]; retained: string[] } {
  return removeSkillLinks(zedSkillsRoot(), zedAdapterRoot(marketplaceRoot));
}

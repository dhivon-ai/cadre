import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { safeProjectRoot } from "./paths.js";
import { describeDecision, experimentDecisions } from "./experiment-links.js";

export interface TracksIndexEntry {
  id: string;
  title?: string;
  type: string;
  status: string;
  revision?: number;
  promotes?: string;
  withdraws?: string;
}

export function buildTracks(tracks: TracksIndexEntry[]): string {
  // The Decision column appears only once a project has an experiment, so existing indexes stay byte-identical.
  const decisions = experimentDecisions(tracks.map((track) => ({ ...track, trackId: track.id })));
  if (decisions.size) return buildTracksWithDecisions(tracks, decisions);
  const lines = [
    "# Tracks",
    "",
    "Generated from track-local `state.json` files by the Cadre MCP server.",
    "",
    "| Track | Type | Status | Revision |",
    "| --- | --- | --- | ---: |"
  ];
  for (const track of tracks) {
    lines.push(`| \`${track.id}\` ${track.title ?? ""} | ${track.type} | ${track.status} | ${track.revision ?? 1} |`);
  }
  return `${lines.join("\n")}\n`;
}

function buildTracksWithDecisions(tracks: TracksIndexEntry[], decisions: ReturnType<typeof experimentDecisions>): string {
  const lines = [
    "# Tracks",
    "",
    "Generated from track-local `state.json` files by the Cadre MCP server.",
    "",
    "| Track | Type | Status | Revision | Decision |",
    "| --- | --- | --- | ---: | --- |"
  ];
  for (const track of tracks) {
    const decision = track.type === "experiment" ? describeDecision(decisions.get(track.id))
      : track.promotes ? `promotes \`${track.promotes}\`` : track.withdraws ? `withdraws \`${track.withdraws}\`` : "—";
    lines.push(`| \`${track.id}\` ${track.title ?? ""} | ${track.type} | ${track.status} | ${track.revision ?? 1} | ${decision} |`);
  }
  return `${lines.join("\n")}\n`;
}

/** Index fields read from untrusted track state. */
export function indexLinks(state: Record<string, unknown>): Pick<TracksIndexEntry, "promotes" | "withdraws"> {
  return {
    ...(typeof state.promotes === "string" ? { promotes: state.promotes } : {}),
    ...(typeof state.withdraws === "string" ? { withdraws: state.withdraws } : {})
  };
}

export function renderTracksWithState(
  projectRoot: string,
  statePath: string,
  proposedState: Record<string, unknown>
): { tracksPath: string; tracksBody: string; tracksContent: string } {
  const root = join(safeProjectRoot(projectRoot), ".cadre");
  const resolvedStatePath = resolve(statePath);
  const tracks: TracksIndexEntry[] = [];
  const ids = new Set<string>();
  let overrideFound = false;
  for (const directory of ["tracks", "archive"]) {
    const directoryRoot = join(root, directory);
    if (!existsSync(directoryRoot)) continue;
    for (const entry of readdirSync(directoryRoot, { withFileTypes: true })
      .filter((candidate) => candidate.isDirectory() && !(directory === "archive" && candidate.name === ".quick"))
      .sort((left, right) => left.name.localeCompare(right.name))) {
      const path = join(directoryRoot, entry.name, "state.json");
      let state: Record<string, unknown>;
      if (resolve(path) === resolvedStatePath) {
        overrideFound = true;
        state = proposedState;
      } else {
        state = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
      }
      const id = String(state.trackId ?? "");
      if (!id || id !== entry.name) throw new Error(`invalid track identity at ${path}`);
      if (ids.has(id)) throw new Error(`duplicate track state for ${id}`);
      ids.add(id);
      tracks.push({
        id,
        type: String(state.type ?? ""),
        status: String(state.status ?? ""),
        ...(typeof state.title === "string" ? { title: state.title } : {}),
        ...(typeof state.revision === "number" ? { revision: state.revision } : {}),
        ...indexLinks(state)
      });
    }
  }
  if (!overrideFound) throw new Error("execution track state is outside the active track index");
  tracks.sort((left, right) => left.id.localeCompare(right.id));
  const tracksPath = join(root, "tracks.md");
  return {
    tracksPath,
    tracksBody: readFileSync(tracksPath, "utf8"),
    tracksContent: buildTracks(tracks)
  };
}

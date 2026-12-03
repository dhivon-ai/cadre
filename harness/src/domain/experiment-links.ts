import { hasTemplateContract } from "./version.js";

/** Experiments are opt-in: a v11+ project whose approved workflow carries this marker. */
export const EXPERIMENTS_CONTRACT = "<!-- cadre:experiments:v1 -->";
export const TRACK_TYPES = ["feature", "bug", "experiment"] as const;
export type TrackType = (typeof TRACK_TYPES)[number];
export const EXPERIMENT_LINK_FIELDS = ["promotes", "withdraws"] as const;

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TERMINAL = ["completed", "archived"];

export interface LinkedTrack {
  trackId: string;
  type: string;
  status: string;
  promotes?: unknown;
  withdraws?: unknown;
  dependencies?: unknown;
}

export type ExperimentDisposition = "undecided" | "promoted" | "withdrawn";
export interface ExperimentDecision {
  disposition: ExperimentDisposition;
  /** The successor track that promotes or withdraws the experiment. */
  successor: string | null;
  /** True once that successor is completed or archived; only then may the experiment be archived. */
  settled: boolean;
}

export function isTrackType(type: unknown): type is TrackType {
  return typeof type === "string" && (TRACK_TYPES as readonly string[]).includes(type);
}

export function experimentsAdopted(templateSetVersion: unknown, workflow: string | null | undefined): boolean {
  return hasTemplateContract(templateSetVersion, "v11") && typeof workflow === "string" && workflow.includes(EXPERIMENTS_CONTRACT);
}

/** The experiment a track promotes or withdraws, if any. */
export function linkedExperiment(state: { promotes?: unknown; withdraws?: unknown }): string | null {
  const target = state.promotes ?? state.withdraws;
  return typeof target === "string" ? target : null;
}

/** Disposition is derived from which successor exists, never stored on the experiment. */
export function experimentDecisions(tracks: LinkedTrack[]): Map<string, ExperimentDecision> {
  const decisions = new Map<string, ExperimentDecision>();
  for (const track of tracks) if (track.type === "experiment") decisions.set(track.trackId, { disposition: "undecided", successor: null, settled: false });
  for (const track of tracks) {
    const target = linkedExperiment(track), decision = target ? decisions.get(target) : undefined;
    if (!decision || decision.successor) continue;
    decision.disposition = track.promotes !== undefined ? "promoted" : "withdrawn";
    decision.successor = track.trackId;
    decision.settled = TERMINAL.includes(track.status);
  }
  return decisions;
}

export function describeDecision(decision: ExperimentDecision | undefined): string {
  if (!decision || decision.disposition === "undecided") return "undecided";
  if (decision.settled) return `${decision.disposition} by ${decision.successor}`;
  return `${decision.disposition === "promoted" ? "promotion" : "withdrawal"} pending in ${decision.successor}`;
}

/** Cross-track experiment rules shared by status validation and every proposed overlay. */
export function validateExperimentLinks(tracks: LinkedTrack[], adopted: boolean, errors: string[]): void {
  const byId = new Map(tracks.map((track) => [track.trackId, track]));
  const deciders = new Map<string, string[]>();
  for (const track of tracks) {
    const id = track.trackId;
    if (track.type === "experiment" && !adopted) {
      errors.push(`${id}: experiment tracks require the v11 experiments workflow contract; adopt it through an approved Refresh`);
    }
    const links = EXPERIMENT_LINK_FIELDS.filter((field) => track[field] !== undefined);
    if (!links.length) continue;
    if (!adopted) { errors.push(`${id}: ${links.join(" and ")} requires the v11 experiments workflow contract`); continue; }
    if (links.length > 1) { errors.push(`${id}: a track cannot both promote and withdraw an experiment`); continue; }
    const field = links[0]!, target = track[field];
    if (typeof target !== "string" || !ID.test(target)) { errors.push(`${id}: ${field} must be a track ID`); continue; }
    if (track.type === "experiment") errors.push(`${id}: an experiment cannot ${field === "promotes" ? "promote" : "withdraw"} another experiment`);
    else if (field === "promotes" && track.type !== "feature") errors.push(`${id}: only a feature track can promote an experiment`);
    else if (field === "withdraws" && track.type !== "bug") errors.push(`${id}: only a bug track can withdraw an experiment`);
    const experiment = byId.get(target);
    if (target === id) errors.push(`${id}: a track cannot ${field === "promotes" ? "promote" : "withdraw"} itself`);
    else if (!experiment) errors.push(`${id}: ${field} unknown track ${target}`);
    else if (experiment.type !== "experiment") errors.push(`${id}: ${field} ${target}, which is not an experiment`);
    else if (!TERMINAL.includes(experiment.status)) errors.push(`${id}: ${field} ${target} before the experiment is completed`);
    deciders.set(target, [...(deciders.get(target) ?? []), id]);
  }
  for (const [target, ids] of deciders) if (ids.length > 1) {
    errors.push(`${target}: experiment has more than one deciding track (${ids.sort().join(", ")}); an experiment has at most one promotion or withdrawal`);
  }
  for (const track of tracks) {
    if (!Array.isArray(track.dependencies)) continue;
    for (const dependency of track.dependencies) {
      if (typeof dependency === "string" && byId.get(dependency)?.type === "experiment") {
        errors.push(`${track.trackId}: cannot depend on experiment ${dependency}; promote it and depend on the promotion track`);
      }
    }
  }
}

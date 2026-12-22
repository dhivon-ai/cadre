import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { safeProjectRoot } from "./paths.js";
import { inspectOnce } from "./inspection.js";
import { validateProject } from "./state.js";
import { contentHash } from "./memory.js";
import { requiredUpgrade, supportsProjectFormat } from "./project-format.js";
import { CADRE_RUNTIME_VERSION, TEMPLATE_SET_VERSION } from "./version.js";
import { experimentDecisionFor, experimentFields, fullProjectTracks, pageTracks, summarizeGraph, summarizeTrackState, trackSources } from "./status-views.js";
import { CadreError, serializeCadreError } from "./errors.js";
import { listCandidatePaths, readCandidateFiles } from "./staging.js";
import { quickStatus } from "./quick-history.js";
import { managedWorktreeStatus } from "./worktrees.js";
import { compactExecutionStatus, executionStatus } from "./execution.js";
import { deriveNextStep } from "./next-step.js";
import { parsePlan, validatePlanGraph } from "./plan.js";

export function serializableValidation(validation: ReturnType<typeof validateProject>) {
  return {
    valid: validation.errors.length === 0,
    derivedStateCurrent: validation.warnings.length === 0,
    project: validation.project,
    tracks: validation.tracks,
    staleMemory: validation.staleMemory,
    errors: validation.errors,
    warnings: validation.warnings
  };
}

function trackSummary(track: ReturnType<typeof validateProject>["tracks"][number]) {
  return {
    id: track.id,
    title: track.title,
    type: track.type,
    status: track.status,
    checkpoint: track.checkpoint ?? null,
    operation: track.operation?.action ?? null,
    dependencies: track.dependencies ?? [],
    revision: track.revision ?? 1,
    location: track.location
  };
}

function projectTrackSummary(track: ReturnType<typeof validateProject>["tracks"][number], tracks: ReturnType<typeof validateProject>["tracks"]) {
  const dependencies = track.dependencies ?? [];
  return {
    ...experimentFields(tracks, track),
    id: track.id,
    title: track.title,
    status: track.status,
    ...(track.checkpoint ? { checkpoint: track.checkpoint } : {}),
    ...(track.operation?.action ? { operation: track.operation.action } : {}),
    ...(dependencies.length ? { dependencies } : {})
  };
}

function projectStatusView(validation: ReturnType<typeof validateProject>) {
  const counts: Record<string, number> = Object.create(null);
  for (const {status} of validation.tracks) counts[status] = (counts[status] ?? 0) + 1;
  return {
    valid: validation.errors.length === 0,
    derivedStateCurrent: validation.warnings.length === 0,
    project: validation.project ? {
      name: validation.project.project?.name ?? null,
      context: validation.project.project?.context ?? null,
      runtimeVersion: validation.project.runtimeVersion ?? null,
      templateSetVersion: validation.project.templateSetVersion ?? null,
      setup: validation.project.setup ? {
        status: validation.project.setup.status ?? null,
        checkpoint: validation.project.setup.checkpoint ?? null
      } : null,
      lastRefresh: validation.project.lastRefresh ?? null
    } : null,
    upgradeRequired: validation.project
      ? !supportsProjectFormat(validation.project)
      : false,
    targetRuntimeVersion: CADRE_RUNTIME_VERSION,
    targetTemplateSetVersion: TEMPLATE_SET_VERSION,
    counts,
    errors: validation.errors,
    warnings: validation.warnings
  };
}

type ProjectValidation = ReturnType<typeof validateProject>;

function focusedValidationErrors(validation: ProjectValidation, root: string, trackIds: string[]): string[] {
  const markers = trackIds.flatMap((id) => [
    `${id}:`,
    join(root, ".cadre", "tracks", id),
    join(root, ".cadre", "archive", id),
    `/${id}/`
  ]);
  return validation.errors.filter((error) => markers.some((marker) => error.includes(marker)));
}

function stagedTrackCandidates(root: string, validation: ProjectValidation, only?: string) {
  const stageRoot = join(root, ".cadre", "stage");
  if (!existsSync(stageRoot)) return [];
  const byId = new Map(validation.tracks.map(track => [track.id, track]));
  return readdirSync(stageRoot, { withFileTypes: true })
    .filter((entry) => only ? entry.name === `track-${only}` : entry.name.startsWith("track-") && entry.name.length > "track-".length)
    .map((entry) => {
      const candidateId = entry.name;
      const trackId = candidateId.slice("track-".length);
      const canonical = byId.get(trackId);
      const canonicalState = canonical?.location.startsWith("archive/")
        ? "archived" as const
        : canonical
          ? "active" as const
          : [join(root, ".cadre", "tracks", trackId), join(root, ".cadre", "archive", trackId)]
              .some((path) => existsSync(path))
            ? "invalid" as const
            : "absent" as const;
      try {
        const paths = listCandidatePaths(root, candidateId);
        const files = readCandidateFiles(root, candidateId, paths)
          .map(({path, content}) => ({path, sha256: contentHash(content)}))
          .sort((left, right) => left.path.localeCompare(right.path));
        return {
          trackId,
          candidateId,
          canonicalState,
          valid: true,
          files,
          errors: [] as string[],
          nextAction: canonicalState === "absent"
            ? "Resume the unapproved proposal with the track workflow and candidate_inspect."
            : "Reconcile the matching canonical operation, then remove the stage only after approved hashes and provenance are recorded."
        };
      } catch (error) {
        return {
          trackId,
          candidateId,
          canonicalState,
          valid: false,
          files: [],
          errors: [serializeCadreError(error).message],
          nextAction: "Repair or remove the unsafe staged candidate before resuming it."
        };
      }
    })
    .sort((left, right) => left.trackId.localeCompare(right.trackId));
}

interface StatusRequest {
  projectRoot: string;
  view: "project" | "track" | "implementation";
  detail: "summary" | "full";
  statuses?: string[] | undefined;
  limit: number;
  cursor?: string | undefined;
  quickCursor?: string | undefined;
  trackId?: string | undefined;
  executionId?: string | null | undefined;
}

/** Project validation, listing and routing all refer to the same read snapshot. */
export function projectStatus(input: StatusRequest) {
  return inspectOnce(() => statusSnapshot(input));
}

function statusSnapshot({ projectRoot, view, trackId, executionId, detail, statuses, limit, cursor, quickCursor }: StatusRequest) {
  const root = safeProjectRoot(projectRoot);
  const validation = validateProject(root);
  if (view === "project") {
    const page = pageTracks(validation.tracks, { statuses, limit, cursor });
    let worktreeRuntime = null;
    try {
      worktreeRuntime = managedWorktreeStatus(root);
    } catch {
      worktreeRuntime = null;
    }
    return { ...projectStatusView(validation), detail,
        ...(detail === "full" ? { projectState: validation.project, trackDetails: fullProjectTracks(root, page.tracks, validation.states, validation.plans) } : {}),
        quick: quickStatus(root, limit, quickCursor), tracks: page.tracks.map((track) => projectTrackSummary(track, validation.tracks)), listing: page.listing, staleMemory: validation.staleMemory, stagedTrackCandidates: stagedTrackCandidates(root, validation), worktreeRuntime };
  }
  if (!trackId) throw new Error(`${view} project_status requires trackId`);
  const track = validation.tracks.find((candidate) => candidate.id === trackId);
  const stagedCandidate = stagedTrackCandidates(root, validation, trackId)[0];
  if (!track) {
    const canonicalPaths = [
      join(root, ".cadre", "tracks", trackId),
      join(root, ".cadre", "archive", trackId)
    ];
    if (canonicalPaths.some((path) => existsSync(path))) {
      throw new CadreError(
        "TRACK_STATE_INVALID",
        `Cadre track ${trackId} has a canonical directory but its state is invalid or unreadable.`,
        {
          trackId,
          errors: validation.errors.filter((error) => error.includes(trackId))
        }
      );
    }
    const candidateId = `track-${trackId}`;
    if (!stagedCandidate) throw new Error(`unknown Cadre track ${trackId}`);
    if (view === "implementation") {
      throw new CadreError(
        "TRACK_CANDIDATE_ONLY",
        `Cadre track ${trackId} has a staged candidate but no canonical state; resume it with track status and candidate_inspect before implementation.`,
        { trackId, candidateId }
      );
    }
    return {
      kind: "staged_track_candidate" as const,
      valid: validation.errors.length === 0 && stagedCandidate.valid,
      derivedStateCurrent: validation.warnings.length === 0,
      upgradeRequired: !supportsProjectFormat(validation.project),
      targetRuntimeVersion: CADRE_RUNTIME_VERSION,
      targetTemplateSetVersion: TEMPLATE_SET_VERSION,
      trackId,
      candidate: stagedCandidate,
      errors: [...validation.errors, ...stagedCandidate.errors],
      focusedErrors: [...focusedValidationErrors(validation, root, [trackId]), ...stagedCandidate.errors],
      warnings: validation.warnings,
      nextAction: "Resume the track proposal with candidate_inspect; do not create canonical state before approval."
    };
  }
  const dependencies = (track.dependencies ?? [])
    .map((id) => validation.tracks.find((candidate) => candidate.id === id))
    .filter((candidate): candidate is NonNullable<typeof candidate> => Boolean(candidate))
    .map((dependency) => trackSummary(dependency));
  const focused = {
    kind: "canonical_track" as const,
    valid: validation.errors.length === 0,
    derivedStateCurrent: validation.warnings.length === 0,
    upgradeRequired: !supportsProjectFormat(validation.project),
    targetRuntimeVersion: CADRE_RUNTIME_VERSION,
    targetTemplateSetVersion: TEMPLATE_SET_VERSION,
    track: trackSummary(track),
    state: detail === "full" ? validation.states.get(trackId) ?? null : summarizeTrackState(validation.states.get(trackId)),
    detail, sources: trackSources(root, track.location),
    staleMemory: validation.staleMemory.filter((finding) => [trackId, ...dependencies.map((dependency) => dependency.id)].includes(finding.trackId)),
    dependencies,
    errors: validation.errors,
    focusedErrors: focusedValidationErrors(validation, root, [trackId, ...dependencies.map((dependency) => dependency.id)]),
    ...(stagedCandidate ? { stagedCandidate } : {}),
    warnings: validation.warnings
  };
  const readiness = {
    errors: focused.errors, upgradeInstructions: requiredUpgrade(validation.project)?.instructions ?? null,
    staleMemory: focused.staleMemory.length > 0, experiment: experimentDecisionFor(validation.tracks, trackId)
  };
  if (view === "track") {
    return { ...focused, nextStep: deriveNextStep(root, validation.states.get(trackId), readiness) };
  }
  const planPath = join(root, ".cadre", track.location, "plan.md");
  const graphErrors: string[] = [];
  const graph = validation.plans.get(trackId) ?? parsePlan(planPath, graphErrors);
  validatePlanGraph(planPath, graph, track.status, graphErrors);
  const activeExecutionId = executionId
    ?? (typeof track.operation?.executionId === "string" ? track.operation.executionId : undefined)
    ?? track.lastExecution?.executionId;
  const executionJournal = activeExecutionId ? executionStatus(root, trackId, activeExecutionId).journal : null;
  const execution = executionJournal ? compactExecutionStatus(executionJournal) : null;
  const worktreeStatus = managedWorktreeStatus(root);
  const trackWorktreeSegment = `${join(".cadre", ".worktrees", trackId)}/`;
  return {
    ...focused,
    nextStep: deriveNextStep(root, validation.states.get(trackId), { ...readiness, errors: [...focused.errors, ...graphErrors] }),
    graph: { valid: graphErrors.length === 0, graph: detail === "full" ? graph : summarizeGraph(graph), errors: graphErrors },
    execution,
    ...(detail === "full" ? { executionJournal } : {}),
    worktrees: worktreeStatus.worktrees.filter((entry) => entry.path.includes(trackWorktreeSegment)),
    orphanedDirectories: worktreeStatus.orphanedDirectories.filter((path) => path.includes(trackWorktreeSegment))
  };
}

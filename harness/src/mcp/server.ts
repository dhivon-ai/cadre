import { summarizeDecisions, decisionPolicySchema, decisionInputSchema, decisionResolutionSchema } from "../domain/decisions.js";
import { bindProject, operation, phase, outcome, startTelemetry, flushTelemetry, stopTelemetry } from "../telemetry/runtime.js";
import { selectedTracksSchema } from "../domain/refresh-archive.js";
import { beginQuick, beginQuickInputSchema } from "../domain/quick.js";
import { quickStatus } from "../domain/quick-history.js";
import { requiredUpgrade, requireSupportedProjectFormat, supportsProjectFormat } from "../domain/project-format.js";
import { requireTrackExecutionAuthority } from "../domain/execution.js";
import { deriveNextStep } from "../domain/next-step.js";
import { contextInputSchema, readContext } from "../domain/context.js";
import { applyCandidate, previewCandidateApply, type CandidateApplyInput } from "../domain/candidate-apply.js";
import { requireCommittedOperations, reconcileOperation, resumeOperation } from "../domain/operation-receipts.js";
import { reviewRetrySchema } from "../domain/review-retry.js";
import { handoffSchema, readSafeArtifact, requireFreshTrackMemory } from "../domain/memory.js";
import { inspectStagedMemory } from "../domain/staged-memory.js";
import { validateStagedState } from "../domain/staged-state.js";
import { captureRepositoryBasis } from "../domain/repository-basis.js";
import { fullProjectTracks } from "../domain/status-views.js";
import { experimentDecisionFor, experimentFields, lifecycleSchema, pageTracks, summarizeGraph, summarizeTrackState, trackSources } from "../domain/status-views.js";
import { McpServer, type RegisteredTool, type ToolCallback } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod/v4";
import {
  applyProjectInitCandidate,
  previewProjectInitCandidate,
  safeProjectRoot,
  type ProjectInitCandidateInput
} from "../domain/init.js";
import {
  renderTracksPreview,
  validateProject,
  writeTracks
} from "../domain/state.js";
import {
  getTemplates,
  describeTemplate,
  resolveStyleguides,
  TEMPLATE_IDS,
  TEMPLATE_SET_VERSION,
  templateCatalog
} from "../domain/templates.js";
import { scheduleUpdateChecks } from "../update-notice.js";
import { CADRE_RUNTIME_VERSION } from "../domain/version.js";
import { parsePlan, parsePlanContent, validatePlanGraph } from "../domain/plan.js";
import {
  EXECUTION_APPROVAL_MODES,
  applyExecutionCheckpoint,
  applyExecutionFinish,
  applyExecutionStart,
  compactExecutionStatus,
  deriveExecutionFinishInput,
  deriveExecutionStartInput,
  executionSchedulerView,
  executionStatus,
  previewExecutionCheckpoint,
  previewExecutionFinish,
  previewExecutionStart,
  type ExecutionCheckpointInput,
  type ExecutionFinishRequest,
  type ExecutionStartRequest
} from "../domain/execution.js";
import {
  applyWorktreeCleanup,
  applyWorktreeCreate,
  applyWorktreeIntegration,
  integrationRequiresApproval,
  managedWorktreeStatus,
  previewWorktreeCleanup,
  previewWorktreeCreate,
  previewWorktreeIntegration,
  type WorktreeCreateInput,
  type WorktreeIntegrationInput
} from "../domain/worktrees.js";
import {
  applyReviewComplete,
  deriveReviewCompleteInput,
  previewReviewComplete,
  type ReviewCompleteInput,
  type ReviewCompleteRequest
} from "../domain/governance.js";
import {
  buildWorkflowElicitation,
  fallbackWorkflowElicitation,
  normalizeWorkflowElicitation,
  supportsFormElicitation,
  workflowElicitationInputSchema
} from "./elicitation.js";
import { CadreError, serializeCadreError, readDiagnostic } from "../domain/errors.js";
import { resolveGitCommit } from "../domain/git.js";
import { ProposalTokenStore, proposalTokenSchema } from "./proposals.js";
import {
  listCandidatePaths,
  normalizeCandidatePath,
  prepareCandidateStage,
  readCandidateFiles,
  type CandidateFile
} from "../domain/staging.js";
import { CADRE_MCP_TOOLS } from "./tool-names.js";
import { CADRE_MCP_OUTPUT_SCHEMAS } from "./output-schemas.js";
import { clientResultFormat, createResultFormatter } from "./results.js";

function sha256(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}

function artifact(path: string, content: string) {
  return { path, sha256: sha256(content) };
}

function candidateManifest(files: CandidateFile[]) {
  return files
    .map((file) => artifact(file.path, file.content))
    .sort((left, right) => left.path.localeCompare(right.path));
}

function jsonArtifact(path: string, value: unknown) {
  return artifact(path, `${JSON.stringify(value, null, 2)}\n`);
}

function requireCompatibleProject(projectRoot: string): string {
  const root = safeProjectRoot(projectRoot);
  const project = JSON.parse(readSafeArtifact(root, ".cadre/project.json"));
  bindProject(root, project);
  requireSupportedProjectFormat(project);
  return root;
}

function requireCurrentProject(projectRoot: string): string {
  const root = requireCompatibleProject(projectRoot);
  requireCommittedOperations(root);
  return root;
}

function adaptiveInputSchema(prepare: z.ZodRawShape) {
  return {
    request: z.discriminatedUnion("mode", [
      z.strictObject({ mode: z.literal("prepare"), ...prepare }),
      z.strictObject({ mode: z.literal("apply"), proposalToken: proposalTokenSchema })
    ])
  };
}

function normalizeAdaptiveInput(
  input: Record<string, unknown>,
  requiredPrepareFields: string[],
  command: string
): { mode: "apply"; proposalToken: string } | { mode: "prepare"; request: Record<string, unknown> } {
  const prepareFields = Object.keys(input).filter((key) => key !== "mode" && key !== "proposalToken");
  if (input.mode === "apply") {
    if (typeof input.proposalToken !== "string") throw new Error(`${command} apply mode requires proposalToken`);
    if (prepareFields.length) throw new Error(`${command} apply mode accepts only mode and proposalToken`);
    return { mode: "apply", proposalToken: input.proposalToken };
  }
  if (input.mode !== "prepare") throw new Error(`${command} mode must be prepare or apply`);
  if (input.proposalToken !== undefined) throw new Error(`${command} prepare mode cannot include proposalToken`);
  const missing = requiredPrepareFields.filter((key) => input[key] === undefined);
  if (missing.length) throw new Error(`${command} prepare mode requires ${missing.join(", ")}`);
  const { mode: _mode, proposalToken: _proposalToken, ...request } = input;
  return { mode: "prepare", request };
}

function serializableValidation(validation: ReturnType<typeof validateProject>) {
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
  const counts = Object.fromEntries(
    [...new Set(validation.tracks.map((track) => track.status))]
      .map((status) => [status, validation.tracks.filter((track) => track.status === status).length])
  );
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
    tracks: validation.tracks.map((track) => projectTrackSummary(track, validation.tracks)),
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

function stagedTrackCandidates(root: string, validation: ProjectValidation) {
  const stageRoot = join(root, ".cadre", "stage");
  if (!existsSync(stageRoot)) return [];
  return readdirSync(stageRoot, { withFileTypes: true })
    .filter((entry) => entry.name.startsWith("track-") && entry.name.length > "track-".length)
    .map((entry) => {
      const candidateId = entry.name;
      const trackId = candidateId.slice("track-".length);
      const canonical = validation.tracks.find((track) => track.id === trackId);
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
        const files = candidateManifest(readCandidateFiles(root, candidateId, paths));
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

const PLAN_VALIDATION_STATUSES = [
  "drafting-spec", "drafting-plan", "planned", "in_progress",
  "ready_for_review", "completed", "archived"
] as const;
const MAX_DRAFT_PLAN_CHARACTERS = 256 * 1024;

export function createCadreServer(takeNotice?: () => string | undefined): McpServer {
  const { result, failure, templateResult } = createResultFormatter(() => clientResultFormat(server.server.getClientVersion()));
  const proposalTokens = new ProposalTokenStore();
  function proposalResult<T extends object & { digest: string }>(kind: string, input: unknown, value: T) {
    return result({
      commandStatus: "approval_required" as const,
      ...value,
      proposalToken: proposalTokens.issue(kind, input, value.digest)
    });
  }
  function applyCheckpointNow(input: ExecutionCheckpointInput) {
    const preview = previewExecutionCheckpoint(input);
    const applied = applyExecutionCheckpoint(input, preview.digest, preview);
    return {
      transition: applied.transition,
      derivedStatus: executionSchedulerView(applied.journal, [input.nodeId])
    };
  }
  function recordIntegrationNow(input: WorktreeIntegrationInput, commit: string) {
    const journal = executionStatus(input.projectRoot, input.trackId, input.executionId).journal;
    const node = journal.nodes[input.nodeId];
    if (!node) throw new Error(`unknown execution node ${input.nodeId}`);
    if (["integrated", "completed"].includes(node.status)) {
      return { transition: null, derivedStatus: executionSchedulerView(journal, [input.nodeId]) };
    }
    return applyCheckpointNow({
      ...input,
      event: "record_integration",
      commit,
      verification: `Integrated ${input.nodeId} into its registered parent worktree.`
    });
  }

  const server = new McpServer(
    { name: "cadre", version: CADRE_RUNTIME_VERSION },
    {
      instructions: [
        "Cadre provides deterministic, versioned templates and narrow project-state operations.",
        "Read every existing artifact before proposing edits. Never infer file contents.",
        "For any mutation, present the complete proposed artifacts to the human and obtain approval first.",
        "Stage unapproved artifact bodies under the project-local .cadre/stage directory and use candidate manifest/command tools; do not transport those bodies through MCP when a candidate tool is available.",
        "Use workflow_elicit for concise approval or clarification forms when supported. When active task context reports a non-interactive approval policy such as Codex Full Access, skip the form and ask one short chat question.",
        "Use one adaptive command call when authorization already exists. A command returns approval_required with a proposal token only when a human decision is required; call that same command with the token only after approval.",
        "Cadre state is resumable: inspect project_status once at command entry and reserve state_validate for final mutation gates.",
        "Read structuredContent when present; otherwise parse the final JSON text block for next-step fields. Template bodies are included once in the selected representation.",
        "The plan is the implementation source of truth. Cadre MCP exposes only constrained, digest-gated Git worktree operations and never approves its own changes."
      ].join(" ")
    }
  );

  const registeredTools: RegisteredTool[] = [];
  const registerTool: typeof server.registerTool = (name, config, callback) => {
    const tool = server.registerTool(name, config, (async (input: Record<string, unknown>, extra: Parameters<ToolCallback<z.ZodRawShape>>[1]) => {
      const request = input.request && typeof input.request === "object" ? input.request as Record<string, unknown> : input;
      return operation(name, "mcp", async () => {
      const response = await (callback as ToolCallback<z.ZodRawShape>)(input, extra);
      if (response.isError) outcome("error");
      // Retain server-side variant validation even when no schema is advertised.
      if (!response.isError) {
        const payload = response.structuredContent
          ?? JSON.parse((response.content.at(-1) as { text: string }).text);
        phase("response.validate", () => CADRE_MCP_OUTPUT_SCHEMAS[name as keyof typeof CADRE_MCP_OUTPUT_SCHEMAS].parse(payload));
        if (name === CADRE_MCP_TOOLS.projectStatus) {
          const notice = takeNotice?.();
          if (notice) response.content.unshift({ type: "text", text: notice });
        }
      }
      return response;
      }, { projectRoot: typeof request.projectRoot === "string" ? request.projectRoot : undefined,
        client: server.server.getClientVersion(), action: request.action ?? request.event ?? request.mode });
    }) as typeof callback);
    registeredTools.push(tool);
    return tool;
  };
  server.server.oninitialized = () => {
    if (clientResultFormat(server.server.getClientVersion()) === "text") {
      // A published outputSchema requires structuredContent. Text clients get
      // the same payload without advertising a structured-output contract.
      for (const tool of registeredTools) delete tool.outputSchema;
    }
  };

  registerTool(CADRE_MCP_TOOLS.workflowElicit, {
    title: "Workflow decision",
    description: "Ask the user for approval or clarification through an MCP form. If the result is fallback_required, ask the same question once in chat.",
    inputSchema: workflowElicitationInputSchema,
    outputSchema: CADRE_MCP_OUTPUT_SCHEMAS[CADRE_MCP_TOOLS.workflowElicit],
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, async (input) => {
    let request;
    try {
      request = buildWorkflowElicitation(input);
    } catch (error) {
      return failure(error);
    }
    if (!supportsFormElicitation(server.server.getClientCapabilities())) {
      return result(fallbackWorkflowElicitation(input, "The MCP client does not support form elicitation"));
    }
    try {
      return result(normalizeWorkflowElicitation(input, await phase("approval.wait", () => server.server.elicitInput(request))));
    } catch {
      return result(fallbackWorkflowElicitation(input, "The MCP client or its active policy rejected form elicitation"));
    }
  });

  for (const template of templateCatalog()) {
    server.registerResource(
      `template-${template.id.replaceAll("/", "-")}`,
      template.uri,
      {
        title: `Cadre template: ${template.id}`,
        description: `Immutable ${TEMPLATE_SET_VERSION} Cadre template`,
        mimeType: template.mimeType
      },
      async () => operation("template.read", "resource", () => ({ contents: [{ uri: template.uri, mimeType: template.mimeType, text: template.content }] }), { client: server.server.getClientVersion() })
    );
  }

  registerTool(CADRE_MCP_TOOLS.templateGetMany, {
    title: "Read templates",
    description: "Fetch immutable templates by logical ID. Returns template contents, versioned URIs and SHA-256 digests. Choose text mode for clients that cannot display embedded resources.",
    inputSchema: {
      ids: z.array(z.enum(TEMPLATE_IDS)).min(1),
      contentMode: z.enum(["embedded_resource", "text"]).optional().default("embedded_resource")
    },
    outputSchema: CADRE_MCP_OUTPUT_SCHEMAS[CADRE_MCP_TOOLS.templateGetMany],
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, async ({ ids, contentMode }) => {
    try {
      return templateResult(getTemplates(ids).map(describeTemplate), contentMode);
    } catch (error) {
      return failure(error);
    }
  });

  registerTool(CADRE_MCP_TOOLS.styleguideResolve, {
    title: "Resolve styleguides",
    description: "Match the supplied technologies to the general guide and applicable bundled styleguides. Returns template IDs, URIs, artifact paths and hashes. Fetch guide text with template_get_many.",
    inputSchema: { technologies: z.array(z.string()).min(1) },
    outputSchema: CADRE_MCP_OUTPUT_SCHEMAS[CADRE_MCP_TOOLS.styleguideResolve],
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, async ({ technologies }) => {
    try {
      return result({
        templateSetVersion: TEMPLATE_SET_VERSION,
        templates: resolveStyleguides(technologies).map((template) => {
          const { content: _content, ...descriptor } = describeTemplate(template);
          return descriptor;
        })
      }, "Resolved the default Cadre styleguide set.");
    } catch (error) {
      return failure(error);
    }
  });

  registerTool(CADRE_MCP_TOOLS.contextRead, {
    title: "Read project or track context", description: "Read the approved scope, plan, styleguides, dependency evidence and available handoffs for a track. Follow nextCursor until complete and check contextReady before implementation. Quick history is optional context retrieved by search or ID.",
    inputSchema: contextInputSchema,
    outputSchema: CADRE_MCP_OUTPUT_SCHEMAS[CADRE_MCP_TOOLS.contextRead],
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, async (input) => { try { return result(readContext(input)); } catch (error) { return failure(error); } });

  registerTool(CADRE_MCP_TOOLS.diagnosticRead, {
    title: "Read diagnostics", description: "Read the full diagnostic identified by a diagnosticId from a truncated error. Pass nextOffset as the offset for the next page until nextOffset is null.",
    inputSchema: { diagnosticId: z.string().uuid(), offset: z.number().int().nonnegative().default(0), maxBytes: z.number().int().min(1024).max(65536).default(49152) },
    outputSchema: CADRE_MCP_OUTPUT_SCHEMAS[CADRE_MCP_TOOLS.diagnosticRead],
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, async ({ diagnosticId, offset, maxBytes }) => { try { return result(readDiagnostic(diagnosticId, offset, maxBytes)); } catch (error) { return failure(error); } });

  registerTool(CADRE_MCP_TOOLS.projectStatus, {
    title: "Project status",
    description: "List tracks, experiment decisions, validation findings and staged candidates. Choose track or implementation view with trackId for its checkpoint and next action. Implementation detail can also include the execution journal.",
    inputSchema: {
      projectRoot: z.string().min(1),
      view: z.enum(["project", "track", "implementation"]).optional().default("project"),
      detail: z.enum(["summary", "full"]).default("summary"),
      statuses: z.array(lifecycleSchema).optional(), limit: z.number().int().min(1).max(200).default(50),
      cursor: z.string().max(1024).optional(), quickCursor: z.string().max(1024).optional(),
      trackId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
      executionId: z.string().regex(/^[0-9A-Za-z]+(?:-[0-9A-Za-z]+)*$/).nullish()
        .describe("Use the execution ID recorded in the journal. Omit it or pass null for the current execution. A track ID identifies the track and cannot substitute for an execution ID.")
    },
    outputSchema: CADRE_MCP_OUTPUT_SCHEMAS[CADRE_MCP_TOOLS.projectStatus],
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, async ({ projectRoot, view, trackId, executionId, detail, statuses, limit, cursor, quickCursor }) => {
    try {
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
        return result(
          { ...projectStatusView(validation), detail,
            ...(detail === "full" ? { projectState: validation.project, trackDetails: fullProjectTracks(root, page.tracks, validation.states, validation.plans) } : {}),
            quick: quickStatus(root, limit, quickCursor), tracks: page.tracks.map((track) => projectTrackSummary(track, validation.tracks)), listing: page.listing, staleMemory: validation.staleMemory, stagedTrackCandidates: stagedTrackCandidates(root, validation), worktreeRuntime },
          `Cadre project ${validation.errors.length ? "has validation errors" : "is valid"}; ${validation.tracks.length} track${validation.tracks.length === 1 ? "" : "s"}.`
        );
      }
      if (!trackId) throw new Error(`${view} project_status requires trackId`);
      const track = validation.tracks.find((candidate) => candidate.id === trackId);
      const stagedCandidate = stagedTrackCandidates(root, validation).find((candidate) => candidate.trackId === trackId);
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
        return result({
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
        }, `${trackId}: staged track candidate awaiting inspection or approval.`);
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
        return result({ ...focused, nextStep: deriveNextStep(root, validation.states.get(trackId), readiness) }, `${trackId}: ${track.status}; checkpoint=${track.checkpoint ?? "none"}.`);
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
      return result({
        ...focused,
        nextStep: deriveNextStep(root, validation.states.get(trackId), { ...readiness, errors: [...focused.errors, ...graphErrors] }),
        graph: { valid: graphErrors.length === 0, graph: detail === "full" ? graph : summarizeGraph(graph), errors: graphErrors },
        execution,
        ...(detail === "full" ? { executionJournal } : {}),
        worktrees: worktreeStatus.worktrees.filter((entry) => entry.path.includes(trackWorktreeSegment)),
        orphanedDirectories: worktreeStatus.orphanedDirectories.filter((path) => path.includes(trackWorktreeSegment))
      }, `${trackId}: implementation status is ${track.status}.`);
    } catch (error) {
      return failure(error);
    }
  });

  registerTool(CADRE_MCP_TOOLS.stateValidate, {
    title: "Validate state",
    description: "Validate project configuration, track state, plans, dependencies and derived artifacts. Returns errors, warnings and stale learning findings for the project root.",
    inputSchema: { projectRoot: z.string().min(1) },
    outputSchema: CADRE_MCP_OUTPUT_SCHEMAS[CADRE_MCP_TOOLS.stateValidate],
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, async ({ projectRoot }) => {
    try {
      return result(serializableValidation(validateProject(safeProjectRoot(projectRoot))));
    } catch (error) {
      return failure(error);
    }
  });

  registerTool(CADRE_MCP_TOOLS.candidateStagePrepare, {
    title: "Prepare candidate stage",
    description: "Create or resume .cadre/stage/<candidateId>. Omit expectedFiles to preserve the staged tree. Supplying expectedFiles prunes staged files outside that list.",
    inputSchema: {
      projectRoot: z.string().min(1),
      candidateId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
      expectedFiles: z.array(z.string().min(1)).optional()
    },
    outputSchema: CADRE_MCP_OUTPUT_SCHEMAS[CADRE_MCP_TOOLS.candidateStagePrepare],
    annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false }
  }, async ({ projectRoot, candidateId, expectedFiles }) => {
    try {
      const root = safeProjectRoot(projectRoot), projectPath = join(root, ".cadre/project.json");
      if (existsSync(projectPath)) requireCompatibleProject(root);
      return result(
        {...prepareCandidateStage(projectRoot, candidateId, expectedFiles),
          ...(candidateId.startsWith("revert-") ? {revertBaseline: captureRepositoryBasis(projectRoot, true, candidateId.slice("revert-".length))} : {})},
        `Prepared Cadre candidate stage ${candidateId}.`
      );
    } catch (error) {
      return failure(error);
    }
  });

  registerTool(CADRE_MCP_TOOLS.candidateInspect, {
    title: "Inspect candidate",
    description: "Check the exact staged file list and return its path and hash manifest, digest and learning findings. Include one planValidations entry with the intended track status for every staged plan.md.",
    inputSchema: z.strictObject({
      projectRoot: z.string().min(1),
      candidateId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
      files: z.array(z.string().min(1)).min(1),
      planValidations: z.array(z.object({
        path: z.string().min(1),
        targetStatus: z.enum(PLAN_VALIDATION_STATUSES)
      })).optional().default([])
    }),
    outputSchema: CADRE_MCP_OUTPUT_SCHEMAS[CADRE_MCP_TOOLS.candidateInspect],
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, async ({ projectRoot, candidateId, files, planValidations }) => {
    try {
      const root = safeProjectRoot(projectRoot);
      const candidates = readCandidateFiles(root, candidateId, files);
      const manifest = candidateManifest(candidates);
      const actualPaths = listCandidatePaths(root, candidateId);
      const expectedPaths = manifest.map((file) => file.path);
      if (JSON.stringify(actualPaths) !== JSON.stringify(expectedPaths)) {
        throw new Error(
          `Candidate stage must contain exactly the declared files; expected ${expectedPaths.join(", ")}, found ${actualPaths.join(", ")}`
        );
      }
      const normalizedPlanValidations = planValidations
        .map((validation) => ({
          path: normalizeCandidatePath(validation.path),
          targetStatus: validation.targetStatus
        }))
        .sort((left, right) => left.path.localeCompare(right.path));
      const validationPaths = normalizedPlanValidations.map((validation) => validation.path);
      if (new Set(validationPaths).size !== validationPaths.length) {
        throw new Error("Candidate planValidations contains duplicate paths");
      }
      for (const path of validationPaths) {
        if (path.split("/").at(-1) !== "plan.md") {
          throw new Error(`Candidate plan validation path must name plan.md: ${path}`);
        }
        if (!expectedPaths.includes(path)) {
          throw new Error(`Candidate plan validation path is not a declared staged file: ${path}`);
        }
      }
      const candidatePlanPaths = candidates
        .map((candidate) => candidate.path)
        .filter((path) => path.split("/").at(-1) === "plan.md")
        .sort();
      if (JSON.stringify(candidatePlanPaths) !== JSON.stringify(validationPaths)) {
        throw new Error(
          `Candidate planValidations must exactly match staged plan files; expected ${candidatePlanPaths.join(", ") || "none"}, found ${validationPaths.join(", ") || "none"}`
        );
      }
      validateStagedState(root, candidateId, candidates, normalizedPlanValidations);
      const plans = normalizedPlanValidations.map((validation) => {
        const candidate = candidates.find((file) => file.path === validation.path)!;
        if (Buffer.byteLength(candidate.content, "utf8") > MAX_DRAFT_PLAN_CHARACTERS) {
          throw new Error(`Candidate plan exceeds ${MAX_DRAFT_PLAN_CHARACTERS} bytes: ${candidate.path}`);
        }
        const errors: string[] = [];
        const graph = parsePlanContent(candidate.content, candidate.path, errors);
        validatePlanGraph(candidate.path, graph, validation.targetStatus, errors);
        return { ...validation, valid: errors.length === 0, graph, errors };
      });
      const memory = inspectStagedMemory(root, candidateId, candidates);
      return result({
        candidateId,
        files: manifest,
        plans, learning: memory.learning, memoryInputs: memory.inputs, memoryPolicy: memory.policy,
        digest: sha256(JSON.stringify({
          projectRoot: root,
          candidateId,
          files: manifest,
          memoryInputs: memory.inputs, memoryPolicy: memory.policy,
          planValidations: normalizedPlanValidations
        }))
      }, `Inspected ${manifest.length} staged Cadre artifact${manifest.length === 1 ? "" : "s"}.`);
    } catch (error) {
      return failure(error);
    }
  });

  registerTool(CADRE_MCP_TOOLS.candidateApply, {
    title: "Apply candidate", description: "Prepare the final Cadre artifact manifest and digest, then apply the proposal token after approval. Commit the returned receipt with Git and reconcile by operation ID. Resume an interrupted promotion with its approval digest. Use begin_quick to stage a Quick checkpoint against the current Git baseline.",
    inputSchema: { request: z.discriminatedUnion("mode", [
      z.strictObject({ mode: z.literal("prepare"), projectRoot: z.string().min(1), candidateId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), workflow: z.enum(["track", "revise", "refresh", "review", "revert", "quick"]), files: z.array(z.string()).min(1), reviewRetry: reviewRetrySchema.optional(), selectedTracks: selectedTracksSchema.optional() }),
      z.strictObject({ mode: z.literal("apply"), proposalToken: proposalTokenSchema }),
      z.strictObject({ mode: z.literal("begin_quick"), ...beginQuickInputSchema.shape }),
      z.strictObject({ mode: z.literal("reconcile"), projectRoot: z.string(), operationId: z.string() }),
      z.strictObject({ mode: z.literal("resume"), projectRoot: z.string(), operationId: z.string(), approvalDigest: z.string().regex(/^[0-9a-f]{64}$/) })
    ]) },
    outputSchema: CADRE_MCP_OUTPUT_SCHEMAS[CADRE_MCP_TOOLS.candidateApply], annotations: { destructiveHint: false, openWorldHint: false }
  }, async ({ request }) => {
    try {
      if (request.mode === "begin_quick") { const {mode: _mode, ...input} = request; return result(beginQuick(input)); }
      if (request.mode === "reconcile") return result({ status: "committed" as const, operationId: request.operationId, commit: reconcileOperation(request.projectRoot, request.operationId) });
      if (request.mode === "resume") {
        const root = safeProjectRoot(request.projectRoot);
        if (existsSync(join(root, ".cadre/project.json"))) requireCompatibleProject(root);
        return result(resumeOperation(root, request.operationId, request.approvalDigest));
      }
      if (request.mode === "apply") {
        const approved = proposalTokens.resolve<CandidateApplyInput>("candidate_apply", request.proposalToken);
        return result(applyCandidate(approved.input, approved.digest));
      }
      const { mode: _mode, ...input } = request;
      requireCompatibleProject(input.projectRoot);
      const preview = previewCandidateApply(input);
      const archival = input.workflow === "refresh" && "selectedTracks" in preview
        ? {selectedTracks: preview.selectedTracks, moves: preview.moves} : undefined;
      const frozenInput = archival ? {...input, selectedTracks: archival.selectedTracks} : input;
      return proposalResult("candidate_apply", frozenInput, { ...archival, operationId: preview.operationId, files: preview.manifest,
        stateChanges: preview.stateChanges, digest: preview.digest, validation: preview.validation });
    } catch (error) { return failure(error); }
  });

  registerTool(CADRE_MCP_TOOLS.executionGraphValidate, {
    title: "Validate plan",
    description: "Parse the active track's canonical plan.md and validate phase and task dependencies against its lifecycle status. Returns the graph, validity and validation errors.",
    inputSchema: { projectRoot: z.string().min(1), trackId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) },
    outputSchema: CADRE_MCP_OUTPUT_SCHEMAS[CADRE_MCP_TOOLS.executionGraphValidate],
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, async ({ projectRoot, trackId }) => {
    try {
      const root = safeProjectRoot(projectRoot);
      const statePath = join(root, ".cadre", "tracks", trackId, "state.json");
      const planPath = join(root, ".cadre", "tracks", trackId, "plan.md");
      const state = JSON.parse(readFileSync(statePath, "utf8")) as { status?: string };
      const errors: string[] = [];
      const graph = parsePlan(planPath, errors);
      validatePlanGraph(planPath, graph, state.status ?? "planned", errors);
      return result({ valid: errors.length === 0, graph, errors });
    } catch (error) {
      return failure(error);
    }
  });

  const reviewCompleteSchema = {
    projectRoot: z.string().min(1),
    trackId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    approval: z.string().min(1),
    acceptedRisks: z.array(z.string().min(1)).optional()
  };

  registerTool(CADRE_MCP_TOOLS.reviewComplete, {
    title: "Complete review",
    description: "Prepare completion of a clean review using the track ID, explicit approval evidence and any accepted risks. Apply the approved proposal token to mark the track completed and obtain the operation receipt.",
    inputSchema: adaptiveInputSchema(reviewCompleteSchema),
    outputSchema: CADRE_MCP_OUTPUT_SCHEMAS[CADRE_MCP_TOOLS.reviewComplete],
    annotations: { destructiveHint: false, openWorldHint: false }
  }, async ({ request }) => {
    try {
      const adaptive = normalizeAdaptiveInput(
        request as Record<string, unknown>,
        ["projectRoot", "trackId", "approval"],
        "review_complete"
      );
      if (adaptive.mode === "apply") {
        const proposal = proposalTokens.resolve<ReviewCompleteInput>("review_complete", adaptive.proposalToken);
        requireCurrentProject(proposal.input.projectRoot);
        const applied = applyReviewComplete(proposal.input, proposal.digest);
        const committed = "receipt" in applied && applied.receipt.status === "committed";
        return result({
          commandStatus: "applied" as const,
          trackId: proposal.input.trackId,
          status: applied.state.status,
          checkpoint: applied.state.checkpoint,
          digest: proposal.digest,
          changedPaths: committed ? [] : [applied.statePath, applied.tracksPath],
          changedCount: committed ? 0 : 2,
          valid: applied.valid,
          derivedStateCurrent: applied.derivedStateCurrent
          ,...("receipt" in applied ? { receipt: applied.receipt } : {})
        });
      }
      requireCurrentProject(String(adaptive.request.projectRoot));
      const derived = deriveReviewCompleteInput(adaptive.request as unknown as ReviewCompleteRequest);
      const preview = previewReviewComplete(derived);
      return proposalResult("review_complete", derived, {
        digest: preview.digest,
        trackId: derived.trackId,
        reviewedHead: derived.reviewedHead,
        commitRange: derived.commitRange,
        targetStatus: preview.state.status,
        files: [
          jsonArtifact(preview.statePath, preview.state),
          artifact(preview.tracksPath, preview.tracksContent)
        ]
      });
    } catch (error) {
      return failure(error);
    }
  });

  const executionStartSchema = {
    decisionPolicy: decisionPolicySchema.optional(),
    projectRoot: z.string().min(1),
    trackId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    requestedMode: z.enum(["parallel", "sequential"]).optional(),
    approvalMode: z.enum(EXECUTION_APPROVAL_MODES).optional(),
    maxWorkers: z.number().int().min(1).max(32).optional()
  };

  registerTool(CADRE_MCP_TOOLS.executionStart, {
    title: "Start execution",
    description: "Start execution from the approved track plan. Record the execution ID, requested and effective scheduling modes, approval policy and worker limit in the journal. Use the returned ID for checkpoints.",
    inputSchema: executionStartSchema,
    outputSchema: CADRE_MCP_OUTPUT_SCHEMAS[CADRE_MCP_TOOLS.executionStart],
    annotations: { destructiveHint: false, openWorldHint: false }
  }, async (input) => {
    try {
      requireCurrentProject(input.projectRoot);
      requireFreshTrackMemory(input.projectRoot, input.trackId);
      const derived = deriveExecutionStartInput(input as ExecutionStartRequest);
      const preview = previewExecutionStart(derived);
      const applied = applyExecutionStart(derived, preview.digest, preview);
      return result({
        commandStatus: "applied" as const,
        journalPath: applied.journalPath,
        statePath: applied.statePath,
        ...(applied.buildCachePath ? { buildCachePath: applied.buildCachePath } : {}),
        execution: {
          executionId: applied.journal.executionId,
          trackId: applied.journal.trackId,
          checkpoint: applied.journal.checkpoint,
          requestedMode: applied.journal.requestedMode,
          effectiveMode: applied.journal.effectiveMode,
          decisionAuthority: applied.journal.decisionAuthority,
          approvalMode: applied.journal.approvalMode,
          approvalPolicyVersion: applied.journal.approvalPolicyVersion,
          maxWorkers: applied.journal.maxWorkers,
          nodeCount: Object.keys(applied.journal.nodes).length
        },
        derivedStatus: executionSchedulerView(applied.journal)
      });
    } catch (error) {
      return failure(error);
    }
  });

  const executionScopeSchema = {
    projectRoot: z.string().min(1),
    trackId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    executionId: z.string().regex(/^[0-9A-Za-z]+(?:-[0-9A-Za-z]+)*$/)
  };
  const checkpointScopeSchema = {
    ...executionScopeSchema,
    nodeId: z.string().regex(/^(?:P\d+|T\d+\.\d+)$/)
  };
  const commitSchema = z.string().regex(/^[0-9a-f]{7,40}$/);
  const evidenceSchema = z.string().min(1);
  const executionCheckpointActionSchema = z.discriminatedUnion("event", [
    z.strictObject({ event: z.literal("record_decision"), decision: decisionInputSchema, expectedDecisionDigest: z.string().regex(/^[0-9a-f]{64}$/).optional() }),
    z.strictObject({ event: z.literal("resolve_decision"), decisionId: z.string().min(1), expectedDecisionDigest: z.string().regex(/^[0-9a-f]{64}$/), resolution: decisionResolutionSchema }),
    z.strictObject({ event: z.literal("complete_group"), commit: commitSchema,
      tasks: z.array(z.strictObject({ nodeId: z.string().regex(/^T\d+\.\d+$/), verification: evidenceSchema, authorization: evidenceSchema, handoff: handoffSchema })).min(1).max(32) }),
    z.strictObject({
      event: z.literal("start"),
      workerId: z.string().min(1).nullable().optional(),
      worktreePath: z.string().min(1).nullable().optional(),
      branch: z.string().min(1).nullable().optional(),
      verification: evidenceSchema.optional()
    }),
    z.strictObject({
      event: z.literal("record_commit"),
      handoff: handoffSchema.optional(),
      commit: commitSchema,
      verification: evidenceSchema,
      authorization: evidenceSchema
    }),
    z.strictObject({
      event: z.literal("record_integration"),
      commit: commitSchema,
      verification: evidenceSchema
    }),
    z.strictObject({
      event: z.literal("record_verification"),
      commit: commitSchema,
      verification: evidenceSchema,
      authorization: evidenceSchema
    }),
    z.strictObject({
      event: z.literal("complete"),
      commit: commitSchema.optional(),
      verification: evidenceSchema.optional(),
      authorization: evidenceSchema.optional()
    }),
    z.strictObject({ event: z.literal("block"), blocker: evidenceSchema, handoff: handoffSchema.optional() }),
    z.strictObject({ event: z.literal("resume") })
  ]);

  registerTool(CADRE_MCP_TOOLS.executionCheckpoint, {
    title: "Checkpoint execution",
    description: "Apply one journal event to the identified execution and node, such as recording a commit, verification, integration, blocker or decision. Supply the evidence required by that event. The response identifies the transition and ready work.",
    inputSchema: {
      scope: z.strictObject(checkpointScopeSchema),
      action: executionCheckpointActionSchema
    },
    outputSchema: CADRE_MCP_OUTPUT_SCHEMAS[CADRE_MCP_TOOLS.executionCheckpoint],
    annotations: { destructiveHint: false, openWorldHint: false }
  }, async ({ scope, action }) => {
    try {
      requireCompatibleProject(scope.projectRoot);
      const recoveryNode = ["complete", "record_integration"].includes(action.event)
        ? executionStatus(scope.projectRoot, scope.trackId, scope.executionId).journal.nodes[scope.nodeId] : undefined;
      const recovery = action.event === "block" || action.event === "record_decision"
        || action.event === "complete" && ["committed", "integrated"].includes(recoveryNode?.status ?? "")
        || action.event === "record_integration" && recoveryNode?.status === "integrated";
      if (!recovery) requireCommittedOperations(scope.projectRoot);
      if (["start", "resume", "record_commit", "record_verification"].includes(action.event)) requireFreshTrackMemory(scope.projectRoot, scope.trackId);
      const checkpointInput = { ...scope, ...action } as ExecutionCheckpointInput;
      const preview = previewExecutionCheckpoint(checkpointInput);
      const applied = applyExecutionCheckpoint(checkpointInput, preview.digest, preview);
      return result({
        commandStatus: "applied" as const,
        path: applied.path,
        decisions: summarizeDecisions(applied.journal.decisions),
        transition: applied.transition,
        checkpoint: applied.journal.checkpoint,
        derivedStatus: executionSchedulerView(applied.journal, [checkpointInput.nodeId])
      });
    } catch (error) {
      return failure(error);
    }
  });

  registerTool(CADRE_MCP_TOOLS.executionStatus, {
    title: "Execution status",
    description: "Read the compact scheduler state for a persisted track and execution ID. Supply nodeId to inspect one phase or task, including its recorded evidence.",
    inputSchema: {
      projectRoot: z.string().min(1),
      trackId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
      executionId: z.string().regex(/^[0-9A-Za-z]+(?:-[0-9A-Za-z]+)*$/),
      nodeId: z.string().regex(/^(?:P\d+|T\d+\.\d+)$/).optional()
    },
    outputSchema: CADRE_MCP_OUTPUT_SCHEMAS[CADRE_MCP_TOOLS.executionStatus],
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, async (input) => {
    try {
      const status = executionStatus(input.projectRoot, input.trackId, input.executionId);
      return result(compactExecutionStatus(status.journal, input.nodeId));
    } catch (error) {
      return failure(error);
    }
  });

  const executionFinishSchema = {
    projectRoot: z.string().min(1),
    trackId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    executionId: z.string().regex(/^[0-9A-Za-z]+(?:-[0-9A-Za-z]+)*$/)
  };

  registerTool(CADRE_MCP_TOOLS.executionFinish, {
    title: "Finish execution",
    description: "Verify completed nodes, commits, final verification and worktree cleanup. Update the plan, execution journal and track state to ready_for_review. Commit the returned receipt and reconcile the operation.",
    inputSchema: executionFinishSchema,
    outputSchema: CADRE_MCP_OUTPUT_SCHEMAS[CADRE_MCP_TOOLS.executionFinish],
    annotations: { destructiveHint: false, openWorldHint: false }
  }, async (input) => {
    try {
      requireCurrentProject(input.projectRoot);
      requireFreshTrackMemory(input.projectRoot, input.trackId);
      const derived = deriveExecutionFinishInput(input as ExecutionFinishRequest);
      const preview = previewExecutionFinish(derived);
      const applied = applyExecutionFinish(derived, preview.digest, preview);
      const validation = validateProject(input.projectRoot);
      const committed = applied.receipt?.status === "committed";
      return result({
        commandStatus: "applied" as const,
        executionId: derived.executionId,
        status: applied.journal.status,
        checkpoint: applied.journal.checkpoint,
        headCommit: applied.journal.headCommit,
        ...(applied.receipt ? { receipt: applied.receipt } : {}),
        digest: preview.digest,
        changedPaths: committed ? [] : [applied.journalPath, applied.statePath, applied.planPath, applied.tracksPath],
        changedCount: committed ? 0 : 4,
        nextStep: deriveNextStep(safeProjectRoot(input.projectRoot), validation.states.get(input.trackId), {
          errors: validation.errors.filter((error) => !(applied.receipt?.status === "commit_pending"
            && error.endsWith(`commit_pending: no reachable commit contains operation ${applied.receipt.operationId}`))),
          staleMemory: validation.staleMemory.some((finding) => [input.trackId,
            ...(validation.states.get(input.trackId)?.dependencies ?? [])].includes(finding.trackId))
        })
      });
    } catch (error) {
      return failure(error);
    }
  });

  const worktreeSchema = {
    projectRoot: z.string().min(1),
    trackId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    executionId: z.string().regex(/^[0-9A-Za-z]+(?:-[0-9A-Za-z]+)*$/),
    nodeId: z.string().regex(/^(?:P\d+|T\d+\.\d+)$/)
  };

  registerTool(CADRE_MCP_TOOLS.worktreeCreate, {
    title: "Create worker worktree",
    description: "Create or recover the Git worktree and branch derived from the execution node. Record their path and branch on the node and return its scheduler state.",
    inputSchema: worktreeSchema,
    outputSchema: CADRE_MCP_OUTPUT_SCHEMAS[CADRE_MCP_TOOLS.worktreeCreate],
    annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false }
  }, async (input) => {
    try {
      requireCurrentProject(input.projectRoot);
      requireFreshTrackMemory(input.projectRoot, input.trackId);
      requireTrackExecutionAuthority(input.projectRoot, input.trackId, input.executionId);
      const preview = previewWorktreeCreate(input as WorktreeCreateInput);
      const applied = applyWorktreeCreate(input as WorktreeCreateInput, preview.digest, preview);
      const journal = executionStatus(input.projectRoot, input.trackId, input.executionId).journal;
      const node = journal.nodes[input.nodeId];
      if (!node) throw new Error(`unknown execution node ${input.nodeId}`);
      const checkpoint = node.status === "running"
        && node.worktreePath === applied.path
        && node.branch === applied.branch
        ? { transition: null, derivedStatus: executionSchedulerView(journal, [input.nodeId]) }
        : applyCheckpointNow({
            projectRoot: input.projectRoot,
            trackId: input.trackId,
            executionId: input.executionId,
            nodeId: input.nodeId,
            event: "start",
            worktreePath: applied.path,
            branch: applied.branch
          });
      return result({ commandStatus: "applied" as const, ...applied, ...checkpoint }, `Created worker worktree for ${input.nodeId}.`);
    } catch (error) {
      return failure(error);
    }
  });

  registerTool(CADRE_MCP_TOOLS.integration, {
    title: "Integrate worker",
    description: "Integrate the worker branch into its target by fast-forward or merge and record the result on the execution node. In Governed mode, prepare returns a proposal token to apply after approval.",
    inputSchema: adaptiveInputSchema(worktreeSchema),
    outputSchema: CADRE_MCP_OUTPUT_SCHEMAS[CADRE_MCP_TOOLS.integration],
    annotations: { destructiveHint: false, openWorldHint: false }
  }, async ({ request }) => {
    try {
      const adaptive = normalizeAdaptiveInput(
        request as Record<string, unknown>,
        ["projectRoot", "trackId", "executionId", "nodeId"],
        "integration"
      );
      if (adaptive.mode === "apply") {
        const proposal = proposalTokens.resolve<WorktreeIntegrationInput>("worktree_integrate", adaptive.proposalToken);
        requireCompatibleProject(proposal.input.projectRoot);
        const recoveryPreview = previewWorktreeIntegration(proposal.input);
        if (recoveryPreview.alreadyIntegrated) {
          const applied = applyWorktreeIntegration(proposal.input, recoveryPreview.digest, recoveryPreview);
          return result({ commandStatus: "applied" as const, ...applied, ...recordIntegrationNow(proposal.input, recoveryPreview.targetHead) });
        }
        requireCommittedOperations(proposal.input.projectRoot);
        requireFreshTrackMemory(proposal.input.projectRoot, proposal.input.trackId);
        requireTrackExecutionAuthority(proposal.input.projectRoot, proposal.input.trackId, proposal.input.executionId);
        const applied = applyWorktreeIntegration(proposal.input, proposal.digest);
        const checkpoint = applied.status === "integrated" && applied.mergeCommit
          ? recordIntegrationNow(proposal.input, applied.mergeCommit)
          : {};
        return result({ commandStatus: "applied" as const, ...applied, ...checkpoint }, `Integrated ${proposal.input.nodeId}.`);
      }
      const integrationInput = adaptive.request as unknown as WorktreeIntegrationInput;
      requireCompatibleProject(integrationInput.projectRoot);
      const preview = previewWorktreeIntegration(integrationInput);
      if (preview.alreadyIntegrated) {
        const applied = applyWorktreeIntegration(integrationInput, preview.digest, preview);
        return result({ commandStatus: "applied" as const, ...applied, ...recordIntegrationNow(integrationInput, preview.targetHead) });
      }
      requireCommittedOperations(integrationInput.projectRoot);
      requireFreshTrackMemory(integrationInput.projectRoot, integrationInput.trackId);
      requireTrackExecutionAuthority(integrationInput.projectRoot, integrationInput.trackId, integrationInput.executionId);
      if (integrationRequiresApproval(integrationInput)) {
        return proposalResult("worktree_integrate", integrationInput, preview);
      }
      const applied = applyWorktreeIntegration(integrationInput, preview.digest, preview);
      const checkpoint = applied.status === "integrated" && applied.mergeCommit
        ? recordIntegrationNow(integrationInput, applied.mergeCommit)
        : {};
      return result({
        commandStatus: "applied" as const,
        ...applied,
        ...checkpoint
      }, `Integrated ${integrationInput.nodeId}.`);
    } catch (error) {
      return failure(error);
    }
  });

  registerTool(CADRE_MCP_TOOLS.worktreeCleanup, {
    title: "Clean worker",
    description: "Remove the verified, integrated worker worktree and branch for the execution node, then record completion. A retry can finish the checkpoint if Git cleanup already succeeded.",
    inputSchema: worktreeSchema,
    outputSchema: CADRE_MCP_OUTPUT_SCHEMAS[CADRE_MCP_TOOLS.worktreeCleanup],
    annotations: { destructiveHint: true, openWorldHint: false }
  }, async (input) => {
    try {
      const cleanupInput = input as WorktreeIntegrationInput;
      requireCompatibleProject(input.projectRoot);
      const preview = previewWorktreeCleanup(cleanupInput);
      const applied = applyWorktreeCleanup(cleanupInput, preview.digest, preview);
      const journal = executionStatus(input.projectRoot, input.trackId, input.executionId).journal;
      const node = journal.nodes[input.nodeId];
      const checkpoint = node?.status === "completed"
        ? { transition: null, derivedStatus: executionSchedulerView(journal, [input.nodeId]) }
        : applyCheckpointNow({ ...cleanupInput, event: "complete" });
      return result({
        commandStatus: "applied" as const,
        ...applied,
        ...checkpoint
      }, `Cleaned worker worktree for ${input.nodeId}.`);
    } catch (error) {
      return failure(error);
    }
  });

  const initCandidateSchema = {
    projectRoot: z.string().min(1),
    projectName: z.string().min(1),
    context: z.enum(["greenfield", "brownfield"]),
    gitDisposition: z.enum(["existing", "initialize"]),
    baseCommit: z.string().regex(/^[0-9a-f]{7,40}$/).nullable(),
    approvedAt: z.string().min(1),
    stagedFiles: z.array(z.string().min(1)).min(3),
    styleguideIds: z.array(z.string().min(1)).min(1)
  };

  registerTool(CADRE_MCP_TOOLS.projectInitCandidate, {
    title: "Initialize project",
    description: "Prepare the initial .cadre artifacts from staged product, guidelines and tech-stack files, selected bundled guides and any staged overrides. Apply the approved proposal token, commit the resulting receipt and reconcile through candidate_apply.",
    inputSchema: adaptiveInputSchema(initCandidateSchema),
    outputSchema: CADRE_MCP_OUTPUT_SCHEMAS[CADRE_MCP_TOOLS.projectInitCandidate],
    annotations: { destructiveHint: false, openWorldHint: false }
  }, async ({ request }) => {
    try {
      const adaptive = normalizeAdaptiveInput(
        request as Record<string, unknown>,
        [
          "projectRoot", "projectName", "context", "gitDisposition", "baseCommit", "approvedAt", "stagedFiles",
          "styleguideIds"
        ],
        "project_init_candidate"
      );
      if (adaptive.mode === "apply") {
        const proposal = proposalTokens.resolve<ProjectInitCandidateInput>(
          "project_init_candidate",
          adaptive.proposalToken
        );
        const applied = applyProjectInitCandidate(proposal.input, proposal.digest);
        return result({
          commandStatus: "applied" as const,
          runtimeVersion: applied.runtimeVersion,
          templateSetVersion: applied.templateSetVersion,
          changedPaths: applied.files.map(({ path }) => path),
          changedCount: applied.files.length,
          digest: applied.digest
          ,...(applied.receipt ? { receipt: applied.receipt } : {})
        });
      }
      const initRequest = adaptive.request as unknown as ProjectInitCandidateInput;
      const preview = previewProjectInitCandidate(initRequest);
      return proposalResult("project_init_candidate", initRequest, {
        runtimeVersion: preview.runtimeVersion,
        templateSetVersion: preview.templateSetVersion,
        files: preview.files.map(({ path, sha256: digest }) => ({ path, sha256: digest })),
        digest: preview.digest
      });
    } catch (error) {
      return failure(error);
    }
  });

  registerTool(CADRE_MCP_TOOLS.tracksRender, {
    title: "Render tracks index",
    description: "Regenerate .cadre/tracks.md from validated track states. Return the index path, its SHA-256 digest and whether its contents changed.",
    inputSchema: { projectRoot: z.string().min(1) },
    outputSchema: CADRE_MCP_OUTPUT_SCHEMAS[CADRE_MCP_TOOLS.tracksRender],
    annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false }
  }, async ({ projectRoot }) => {
    try {
      const input = { projectRoot: requireCompatibleProject(projectRoot) };
      const preview = renderTracksPreview(input.projectRoot);
      const path = writeTracks(input.projectRoot, preview.digest, preview);
      return result({
        commandStatus: "applied" as const,
        path: preview.path,
        sha256: sha256(preview.content),
        changed: preview.changed,
        writtenPath: path
      });
    } catch (error) {
      return failure(error);
    }
  });

  return server;
}

export async function runCadreServer(): Promise<void> {
  startTelemetry();
  await operation("startup", "startup", async () => {
    let pendingNotice: string | undefined;
    const server = createCadreServer(() => {
      const notice = pendingNotice;
      pendingNotice = undefined;
      return notice;
    });
    const stopChecks = scheduleUpdateChecks(message => { pendingNotice = message; });
    const closeTelemetry = async () => { await flushTelemetry(); stopTelemetry(); };
    server.server.onclose = () => { stopChecks(); void closeTelemetry(); };
    for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143]] as const) {
      process.once(signal, () => { void closeTelemetry().finally(() => process.exit(code)); });
    }
    await server.connect(new StdioServerTransport());
  });
}

if (process.argv[1] && existsSync(process.argv[1])
  && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  runCadreServer().catch(async (error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
    await flushTelemetry(); stopTelemetry();
  });
}

import { Worker, parentPort, workerData, isMainThread } from "node:worker_threads";
import { realpathSync, statSync } from "node:fs";
import { previewCandidateApply } from "../domain/candidate-apply.js";
import { readContext } from "../domain/context.js";
import { CadreError } from "../domain/errors.js";
import { deriveReviewCompleteInput, previewReviewComplete, type ReviewCompleteRequest } from "../domain/governance.js";
import { previewProjectInitCandidate } from "../domain/init.js";
import { inspectOnce } from "../domain/inspection.js";
import { safeProjectRoot } from "../domain/paths.js";
import { projectStatus, serializableValidation } from "../domain/project-status.js";
import { validateProject } from "../domain/state.js";
import { collectInspection, inspectionRecord } from "../telemetry/runtime.js";
import type { OperationRecord } from "../telemetry/types.js";

// The stdio bundle loads itself in a worker. Keep this allowlist read-only.
// Proposals, diagnostics, formatting, approval and all mutations stay in the server.
const inspections = {
  status: projectStatus,
  validate: (root: string) => serializableValidation(validateProject(safeProjectRoot(root))),
  context: readContext,
  // Do not clone authored bodies, repository fingerprints or recovery inputs
  // across threads. Apply independently recomputes the full proposal.
  candidate: (input: Parameters<typeof previewCandidateApply>[0]) => {
    const preview = previewCandidateApply(input);
    const { operationId, manifest, stateChanges, digest, validation } = preview;
    const archival = input.workflow === "refresh" && "selectedTracks" in preview
      ? { selectedTracks: preview.selectedTracks, moves: preview.moves } : undefined;
    return { operationId, files: manifest, stateChanges, digest, validation, archival };
  },
  initialize: (input: Parameters<typeof previewProjectInitCandidate>[0]) => {
    const { runtimeVersion, templateSetVersion, digest, files } = previewProjectInitCandidate(input);
    return { runtimeVersion, templateSetVersion, digest, files: files.map(({path, sha256}) => ({path, sha256})) };
  },
  review: (request: ReviewCompleteRequest) => inspectOnce(() => {
    const derived = deriveReviewCompleteInput(request);
    return { derived, preview: previewReviewComplete(derived) };
  })
};
type Name = keyof typeof inspections;
type Input<K extends Name> = Parameters<typeof inspections[K]>[0];
type Output<K extends Name> = ReturnType<typeof inspections[K]>;
function inspect<K extends Name>(name: K, input: Input<K>): Output<K> {
  const run = inspections[name] as (input: Input<K>) => Output<K>;
  return run(input);
}
interface Job { name: Name; input: Input<Name>; record?: OperationRecord | undefined }
interface Reply {
  value?: unknown;
  record?: OperationRecord | undefined;
  error?: { message: string; code?: string; details?: Record<string, unknown> | undefined };
}
const marker = "cadre:inspection";
export const inspecting = !isMainThread && workerData === marker;
if (inspecting) {
  parentPort!.on("message", ({ name, input, record }: Job) => {
    try {
      const value = collectInspection(record, () => inspect(name, input));
      parentPort!.postMessage({ value, record });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      parentPort!.postMessage({ record, error: error instanceof CadreError
        ? { code: error.code, message, details: error.details } : { message } });
    }
  });
}

/** Status scans must not hold up context pages or approval previews. Keep
 * context tokens in a single worker and bound concurrency across projects. */
export class InspectionJobs {
  private readonly status: InspectionQueue;
  private readonly other: InspectionQueue;

  constructor(entry?: URL) {
    this.status = new InspectionQueue(entry);
    this.other = new InspectionQueue(entry);
  }

  changed(root: string) {
    this.status.changed(root);
    this.other.changed(root);
  }

  run<K extends Name>(name: K, input: Input<K>, signal: AbortSignal): Promise<Output<K>> {
    return (name === "status" ? this.status : this.other).run(name, input, signal);
  }

  close() {
    this.status.close();
    this.other.close();
  }
}

// Some case-insensitive volumes preserve the caller's spelling in realpath.
function rootIdentity(root: string): string {
  const { dev, ino } = statSync(root, { bigint: true });
  return ino ? `${dev}:${ino}` : realpathSync.native(root);
}

class InspectionQueue {
  private worker?: Worker | undefined;
  private queue = Promise.resolve();
  private active?: { root: string; changed: boolean } | undefined;
  private closed = false;

  constructor(private readonly entry?: URL) {}

  /** A concurrent write must never produce a successful mixed snapshot. */
  changed(root: string) {
    if (!this.active) return;
    try {
      if (this.active.root === rootIdentity(root)) this.active.changed = true;
    } catch {
      // A vanished root cannot support a reliable in-flight snapshot.
      this.active.changed = true;
    }
  }

  run<K extends Name>(name: K, input: Input<K>, signal: AbortSignal): Promise<Output<K>> {
    if (!this.entry) return Promise.resolve(inspect(name, input));
    const read = async () => {
      const path = safeProjectRoot(typeof input === "string" ? input : input.projectRoot);
      const root = rootIdentity(path);
      const snapshot = { root, changed: false };
      this.active = snapshot;
      try {
        signal.throwIfAborted();
        const cancel = () => { void this.worker?.terminate(); };
        // Only the dedicated status worker can be replaced without losing cursors.
        if (name === "status") signal.addEventListener("abort", cancel, { once: true });
        const reply = await this.dispatch({ name, input, record: inspectionRecord() })
          .finally(() => signal.removeEventListener("abort", cancel));
        signal.throwIfAborted();
        const record = inspectionRecord();
        if (record && reply.record) Object.assign(record, reply.record);
        if (snapshot.changed || rootIdentity(path) !== root) throw new CadreError("STATUS_SNAPSHOT_CHANGED", "Project changed during inspection. Retry the request.");
        if (reply.error) {
          const { code, message, details } = reply.error;
          throw code ? new CadreError(code, message, details) : new Error(message);
        }
        return reply.value as Output<K>;
      } finally { this.active = undefined; }
    };
    const next = this.queue.then(read);
    this.queue = next.then(() => {}, () => {});
    return next;
  }

  private async dispatch(job: Job): Promise<Reply> {
    if (this.closed) throw new Error("Cadre server closed");
    if (!this.worker) {
      const worker = this.worker = new Worker(this.entry!, {workerData: marker});
      worker.once("exit", () => { if (this.worker === worker) this.worker = undefined; });
      worker.unref();
    }
    const worker = this.worker;
    return new Promise((resolve, reject) => {
      const clear = () => {
        worker.off("message", success).off("error", failure).off("exit", exited);
        worker.unref();
      };
      const success = (reply: Reply) => { clear(); resolve(reply); };
      const failure = (error: Error) => { clear(); reject(error); };
      const exited = () => failure(new Error("Cadre inspection worker stopped"));
      worker.once("message", success).once("error", failure).once("exit", exited).ref();
      try { worker.postMessage(job); } catch (error) { clear(); reject(error); }
    });
  }

  close() {
    this.closed = true;
    void this.worker?.terminate();
  }
}

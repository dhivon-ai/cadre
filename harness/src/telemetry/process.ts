import { spawnSync as nativeSpawnSync } from "node:child_process";
import { counter, phase } from "./runtime.js";

// Set only inside a read-only inspection worker, which runs one job at a time.
// Keep mutations and installer commands outside these cancellation limits.
let cancellation: Int32Array | undefined;
export function withInspectionSignal<T>(flag: Int32Array, run: () => T): T {
  cancellation = flag;
  try { return run(); } finally { cancellation = undefined; }
}

function checkCancellation() {
  if (cancellation && Atomics.load(cancellation, 0)) throw new Error("Inspection cancelled");
}

/** Preserve every native overload; deliberately never record command arguments/output. */
export const spawnSync: typeof nativeSpawnSync = ((...args: Parameters<typeof nativeSpawnSync>) => {
  if (args[0] === "git") {
    checkCancellation();
    counter("git_processes");
    if (cancellation) args[2] = { timeout: 60_000, killSignal: "SIGKILL", ...args[2] };
  }
  const result = phase(args[0] === "git" ? "git" : "cli.command", () => nativeSpawnSync(...args));
  checkCancellation();
  if (cancellation && (result.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT") {
    Atomics.store(cancellation, 0, 2);
    throw new Error("Git inspection timed out");
  }
  return result;
}) as typeof nativeSpawnSync;

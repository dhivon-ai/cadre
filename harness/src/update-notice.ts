import { CADRE_RUNTIME_VERSION } from "./domain/version.js";
import { checkForUpdate, CHECK_INTERVAL_MS } from "./updates.js";

export function updateNotice(latest: string): string {
  return `Cadre update available (${CADRE_RUNTIME_VERSION} → ${latest}). Run cadre-ai update to refresh installed clients.`;
}

export async function notifyIfNewer(): Promise<string | undefined> {
  if (process.env.CADRE_UPDATE_CHECK === "0" || process.env.NO_UPDATE_NOTIFIER
    || ((process.env.CI || process.env.NODE_TEST_CONTEXT) && !process.env.CADRE_UPDATE_REGISTRY)) return;
  const latest = await checkForUpdate(CADRE_RUNTIME_VERSION);
  if (!latest) return;
  const notice = updateNotice(latest);
  process.stderr.write(`${notice}\n`);
  return notice;
}

/** Check in the background while the server starts. Never block MCP initialization or write raw text to stdout. */
export function scheduleUpdateChecks(onNotice: (message: string | undefined) => void): () => void {
  const check = () => { void notifyIfNewer().then(onNotice); };
  check();
  const timer = setInterval(check, CHECK_INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
}

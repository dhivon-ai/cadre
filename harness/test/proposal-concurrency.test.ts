import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { ProposalTokenStore } from "../src/mcp/proposals.js";

const sharedRoot = process.env.CADRE_TEST_PROPOSAL_ROOT;
if (sharedRoot) {
  const store = new ProposalTokenStore({ root: sharedRoot, maxRetainedProposals: 8 });
  for (let count = 0; count < 200; count++) store.issue("fixture", { count }, "a".repeat(64));
} else {
  test("sessions sharing one proposal store can evict the same records at the same time", async (t) => {
    const root = mkdtempSync(join(tmpdir(), "cadre-proposal-sessions-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const sessions = Array.from({ length: 4 }, () => new Promise<string>((resolve) => {
      const session = fork(fileURLToPath(import.meta.url), [], {
        execArgv: ["--import", "tsx"], env: { ...process.env, CADRE_TEST_PROPOSAL_ROOT: root }, stdio: ["ignore", "ignore", "pipe", "ipc"]
      });
      let output = "";
      session.stderr!.on("data", (chunk) => { output += chunk; });
      session.on("close", (code) => resolve(code === 0 ? "" : output || `exit ${code}`));
    }));
    assert.deepEqual(await Promise.all(sessions), ["", "", "", ""]);
  });
}

import assert from "node:assert/strict";
import test from "node:test";
import { chmodSync, existsSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fixture, git } from "./helpers/revision-fixture.js";
import { addMaintenanceTrack } from "./helpers/maintenance-fixture.js";
import { inspectionMetrics } from "../src/domain/inspection.js";
import { validateProject } from "../src/domain/state.js";

test("status batches track receipt reads and aliases share the same process budget", async t => {
  const f = await fixture(t);
  const root = realpathSync(f.root), alias = root + "-alias";
  symlinkSync(root, alias, "dir");
  t.after(() => rmSync(alias));
  const count = (path: string) => {
    const metrics = inspectionMetrics();
    assert.deepEqual(validateProject(path, metrics).errors, []);
    return metrics.gitProcesses;
  };
  const baseline = count(root);
  for (let n = 1; n <= 11; n++) addMaintenanceTrack(root, "extra-" + n, []);
  const multiple = count(root);
  assert.equal(count(alias), multiple);
  assert.ok(multiple <= 20 && multiple <= baseline + 2, JSON.stringify({baseline, multiple}));
});

test("packaged stdio serves reconcile while status is inside Git and invalidates overlapping writes", {
  skip: process.platform === "win32", timeout: 30000
}, async t => {
  const {root} = await fixture(t);
  const home = mkdtempSync(join(tmpdir(), "cadre-stdio-"));
  const operationId = git(root, "log", "-1", "--format=%s", "--", ".cadre/tracks/sample/state.json");
  // Stop exactly one Git process at the history walk. The second request must finish
  // before we release that process, independent of the host's normal Git latency.
  const shim = join(home, "git");
  writeFileSync(shim, `#!/bin/sh
case " $* " in
  *" log HEAD "*)
    if mv "$CADRE_HOME/armed" "$CADRE_HOME/entered" 2>/dev/null; then
      n=0
      while test -e "$CADRE_HOME/entered"; do
        sleep 0.02
        n=$((n+1))
        if test "$n" -gt 500; then touch "$CADRE_HOME/timeout"; exit 1; fi
      done
      touch "$CADRE_HOME/released"
    fi ;;
esac
PATH="$ORIGINAL_PATH" exec git "$@"
`);
  chmodSync(shim, 0o700);
  const client = new Client({name: "codex", version: "2.1.0"});
  const env = { CADRE_HOME: home, CADRE_TELEMETRY: "0", CADRE_UPDATE_CHECK: "0",
    PATH: home + ":" + process.env.PATH, ORIGINAL_PATH: process.env.PATH! };
  await client.connect(new StdioClientTransport({command: process.execPath, args: [resolve("dist/cadre-mcp.mjs")], env}));
  const entered = join(home, "entered");
  try {
    const alias = join(home, "project");
    symlinkSync(root, alias, "dir");
    const caseAlias = root.replace("cadre-revision-", "CADRE-REVISION-");
    for (const write of [null, root, alias, ...(existsSync(caseAlias) ? [caseAlias] : [])]) {
      writeFileSync(join(home, "armed"), "");
      let finished = false;
      const status = client.callTool({name: "project_status", arguments: {projectRoot: root, view: "track", trackId: "sample"}})
        .finally(() => { finished = true; });
      for (let tick = 0; !finished && !existsSync(entered) && tick < 500; tick++) await delay(10);
      assert.ok(existsSync(entered), "status did not start the history walk");
      const fast = await client.callTool(write
        ? {name: "candidate_stage_prepare", arguments: {projectRoot: write, candidateId: "track-second"}}
        : {name: "candidate_apply", arguments: {request: {mode: "reconcile", projectRoot: root, operationId}}});
      assert.equal(fast.isError, undefined, JSON.stringify(fast.content));
      if (!write) {
        const context = await client.callTool({name: "context_read", arguments: {projectRoot: root, trackId: "sample", maxBytes: 4096}});
        const cursor = (context.structuredContent as {nextCursor: string}).nextCursor;
        assert.ok(cursor);
        const next = await client.callTool({name: "context_read", arguments: {projectRoot: root, trackId: "sample", maxBytes: 4096, cursor}});
        assert.equal(next.isError, undefined, JSON.stringify(next.content));
      }
      assert.ok(!finished && !existsSync(join(home, "timeout")));
      rmSync(entered);
      const response = await status;
      if (write) assert.match(JSON.stringify(response.content), /STATUS_SNAPSHOT_CHANGED/);
      else assert.equal((response.structuredContent as {valid: boolean}).valid, true);
    }
    const page = {projectRoot: root, trackId: "sample", maxBytes: 4096};
    const first = await client.callTool({name: "context_read", arguments: page});
    const cursor = (first.structuredContent as {nextCursor: string}).nextCursor;
    assert.ok(cursor);
    for (const name of ["project_status", "state_validate"]) {
      const released = join(home, "released");
      rmSync(released, {force: true});
      writeFileSync(join(home, "armed"), "");
      const controller = new AbortController();
      const request = {name, arguments: {projectRoot: root}};
      const slow = client.callTool(request, undefined, {signal: controller.signal});
      for (let tick = 0; !existsSync(entered) && tick < 500; tick++) await delay(10);
      assert.ok(existsSync(entered));
      controller.abort();
      await assert.rejects(slow, /abort/i);
      // Retry before releasing the original Git process. Other request types
      // and the previous context cursor must still work.
      const retry = await client.callTool(request);
      assert.equal((retry.structuredContent as {valid: boolean}).valid, true);
      const next = await client.callTool({name: "context_read", arguments: {...page, cursor}});
      assert.equal(next.isError, undefined);
      assert.ok(!existsSync(join(home, "timeout")));
      rmSync(entered);
      for (let tick = 0; !existsSync(released) && tick < 500; tick++) await delay(10);
      assert.ok(existsSync(released));
    }
  } finally {
    rmSync(entered, {force: true});
    await client.close();
    rmSync(home, {recursive: true, force: true});
  }
});

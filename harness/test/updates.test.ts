import assert from "node:assert/strict";
import test from "node:test";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { CACHE_FILE, CHECK_INTERVAL_MS, DEFAULT_REGISTRY, FAILURE_RETRY_MS, MAX_BODY_BYTES, checkForUpdate, compareVersions, isStableVersion, isVersion, latestVersion, registryUrl } from "../src/updates.js";

type Handler = (request: IncomingMessage, response: ServerResponse) => void;
interface Mock { url: string; hits: () => number; close: () => Promise<void> }

async function mockRegistry(handler: Handler): Promise<Mock> {
  let count = 0;
  const server: Server = createServer((request, response) => { count += 1; handler(request, response); });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    hits: () => count,
    close: () => new Promise<void>((done) => { server.closeAllConnections(); server.close(() => done()); }),
  };
}

const json = (body: unknown, status = 200): Handler => (request, response) => {
  assert.equal(request.url, "/cadre-ai/latest");
  response.writeHead(status, { "content-type": "application/json" });
  response.end(typeof body === "string" ? body : JSON.stringify(body));
};

async function withEnv<T>(registry: string | undefined, run: (home: string) => Promise<T>): Promise<T> {
  const home = mkdtempSync(join(tmpdir(), "cadre-updates-"));
  const previous = { home: process.env.CADRE_HOME, registry: process.env.CADRE_UPDATE_REGISTRY };
  process.env.CADRE_HOME = join(home, "cadre-home");
  if (registry === undefined) delete process.env.CADRE_UPDATE_REGISTRY; else process.env.CADRE_UPDATE_REGISTRY = registry;
  try { return await run(process.env.CADRE_HOME); } finally {
    if (previous.home === undefined) delete process.env.CADRE_HOME; else process.env.CADRE_HOME = previous.home;
    if (previous.registry === undefined) delete process.env.CADRE_UPDATE_REGISTRY; else process.env.CADRE_UPDATE_REGISTRY = previous.registry;
    rmSync(home, { recursive: true, force: true });
  }
}

const readRecord = (home: string): Record<string, unknown> => JSON.parse(readFileSync(join(home, CACHE_FILE), "utf8")) as Record<string, unknown>;
const writeRecord = (home: string, record: unknown): void => {
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, CACHE_FILE), JSON.stringify(record));
};

test("isVersion accepts SemVer and isStableVersion only plain releases", () => {
  for (const value of ["0.0.0", "4.4.0", "10.20.30", "9007199254740991.0.0"]) {
    assert.equal(isVersion(value), true, value);
    assert.equal(isStableVersion(value), true, value);
  }
  for (const value of ["4.4.0-rc.1", "4.4.0+build.1", "4.4.0-alpha-1.0.x-y+exp.sha.5114f85", "1.0.0-0A.is.legal", "1.0.0--"]) {
    assert.equal(isVersion(value), true, value);
    assert.equal(isStableVersion(value), false, value);
  }
  for (const value of ["4.4", "4.4.0.1", "v4.4.0", "04.4.0", "4.04.0", "4.4.0-01", "4.4.0-", "4.4.0+", "4.4.0-rc..1", "4.4.0+a+b",
    " 4.4.0", "4.4.0\n", "", "9007199254740992.0.0", `1.1.1-${"a".repeat(300)}`, 440, null, undefined, {}]) {
    assert.equal(isVersion(value), false, String(value));
    assert.equal(isStableVersion(value), false, String(value));
  }
});

test("compareVersions follows SemVer precedence and rejects invalid input", () => {
  assert.equal(compareVersions("4.4.0", "4.4.0"), 0);
  assert.equal(compareVersions("4.10.0", "4.9.9"), 1);
  assert.equal(compareVersions("4.4.9", "4.4.10"), -1);
  assert.equal(compareVersions("5.0.0", "4.99.99"), 1);
  assert.equal(compareVersions("4.4.0+build.1", "4.4.0+build.2"), 0);
  const ordered = ["1.0.0-alpha", "1.0.0-alpha.1", "1.0.0-alpha.beta", "1.0.0-beta", "1.0.0-beta.2", "1.0.0-beta.11", "1.0.0-rc.1", "1.0.0"];
  for (let index = 0; index + 1 < ordered.length; index += 1) {
    assert.equal(compareVersions(ordered[index]!, ordered[index + 1]!), -1, `${ordered[index]} < ${ordered[index + 1]}`);
    assert.equal(compareVersions(ordered[index + 1]!, ordered[index]!), 1);
  }
  assert.equal(compareVersions("1.0.0-99999999999999999999", "1.0.0-100000000000000000000"), -1);
  assert.throws(() => compareVersions("4.4", "4.4.0"), TypeError);
  assert.throws(() => compareVersions("4.4.0", "latest"), TypeError);
});

test("prerelease and build current versions compare against stable latest", async () => {
  const mock = await mockRegistry(json({ name: "cadre-ai", version: "4.5.0" }));
  try {
    await withEnv(mock.url, async () => {
      assert.equal(await checkForUpdate("4.5.0-rc.1"), "4.5.0");
      assert.equal(await checkForUpdate("4.4.0+local"), "4.5.0");
      assert.equal(await checkForUpdate("4.5.0+local"), null);
      assert.equal(await checkForUpdate("4.6.0-rc.1"), null);
    });
    assert.equal(mock.hits(), 1);
  } finally { await mock.close(); }
});

test("latestVersion distinguishes an unknown latest from an up-to-date install", async () => {
  const mock = await mockRegistry(json({ name: "cadre-ai", version: "4.4.0" }));
  try {
    await withEnv(mock.url, async () => {
      assert.equal(await latestVersion(), "4.4.0");
      assert.equal(await checkForUpdate("4.4.0"), null);
      assert.equal(mock.hits(), 1);
      assert.equal(await latestVersion({ force: true }), "4.4.0");
      assert.equal(mock.hits(), 2);
    });
  } finally { await mock.close(); }
  await withEnv(mock.url, async () => assert.equal(await latestVersion({ force: true }), null));
});

test("registryUrl reports npm by default, loopback mocks, and null for unsafe overrides", async () => {
  await withEnv(undefined, async () => assert.equal(registryUrl(), DEFAULT_REGISTRY));
  await withEnv("", async () => assert.equal(registryUrl(), DEFAULT_REGISTRY));
  await withEnv("http://127.0.0.1:4873/", async () => assert.equal(registryUrl(), "http://127.0.0.1:4873"));
  await withEnv("http://localhost:4873/npm", async () => assert.equal(registryUrl(), "http://localhost:4873/npm"));
  await withEnv("https://evil.example", async () => assert.equal(registryUrl(), null));
});

test("returns a strictly newer latest version and caches it for a day", async () => {
  const mock = await mockRegistry(json({ name: "cadre-ai", version: "4.5.0" }));
  try {
    await withEnv(mock.url, async (home) => {
      assert.equal(await checkForUpdate("4.4.0"), "4.5.0");
      assert.equal(await checkForUpdate("4.4.0"), "4.5.0");
      assert.equal(await checkForUpdate("4.5.0"), null);
      assert.equal(await checkForUpdate("4.6.0"), null);
      assert.equal(mock.hits(), 1);
      const record = readRecord(home);
      assert.equal(record.latest, "4.5.0");
      assert.equal(record.registry, mock.url);
      assert.equal(statSync(join(home, CACHE_FILE)).mode & 0o777, 0o600);
      assert.equal(statSync(home).mode & 0o777, 0o700);
      assert.deepEqual(readdirSync(home), [CACHE_FILE]);
      assert.equal(await checkForUpdate("4.4.0", { force: true }), "4.5.0");
      assert.equal(mock.hits(), 2);
    });
  } finally { await mock.close(); }
});

test("equal, older, prerelease, build metadata, and foreign responses return null", async () => {
  const cases: Array<[unknown, string]> = [
    [{ name: "cadre-ai", version: "4.4.0" }, "equal"],
    [{ name: "cadre-ai", version: "4.3.9" }, "older"],
    [{ name: "cadre-ai", version: "4.5.0-rc.1" }, "prerelease"],
    [{ name: "cadre-ai", version: "4.5.0+build.7" }, "build metadata"],
    [{ name: "other-package", version: "9.9.9" }, "foreign package"],
    [{ version: "9.9.9" }, "missing name"],
    [["cadre-ai", "9.9.9"], "array"],
    ["not json", "malformed"],
  ];
  for (const [body, label] of cases) {
    const mock = await mockRegistry(json(body));
    try {
      await withEnv(mock.url, async () => assert.equal(await checkForUpdate("4.4.0"), null, label));
      assert.equal(mock.hits(), 1, label);
    } finally { await mock.close(); }
  }
});

test("invalid current versions never touch the network", async () => {
  const mock = await mockRegistry(json({ name: "cadre-ai", version: "9.0.0" }));
  try {
    await withEnv(mock.url, async () => {
      for (const current of ["", "4.4", "v4.4.0", "dev"]) assert.equal(await checkForUpdate(current), null);
    });
    assert.equal(mock.hits(), 0);
  } finally { await mock.close(); }
});

test("HTTP errors, redirects, and oversized bodies fail closed and throttle retries", async () => {
  const handlers: Array<[Handler, string]> = [
    [json({ error: "boom" }, 500), "server error"],
    [(_request, response) => { response.writeHead(302, { location: "https://registry.npmjs.org/cadre-ai/latest" }); response.end(); }, "redirect"],
    [(_request, response) => { response.writeHead(200, { "content-type": "application/json" }); response.end(`{"name":"cadre-ai","version":"9.0.0","pad":"${"x".repeat(MAX_BODY_BYTES)}"}`); }, "oversized"],
    [(_request, response) => {
      response.writeHead(200, { "content-type": "application/json" });
      response.write(`{"name":"cadre-ai","version":"9.0.0","pad":"`);
      const chunk = "x".repeat(64 * 1024);
      for (let index = 0; index < 20; index += 1) response.write(chunk);
      response.end(`"}`);
    }, "oversized streamed without length"],
  ];
  for (const [handler, label] of handlers) {
    const mock = await mockRegistry(handler);
    try {
      await withEnv(mock.url, async (home) => {
        assert.equal(await checkForUpdate("4.4.0"), null, label);
        assert.equal(await checkForUpdate("4.4.0"), null, label);
        assert.equal(mock.hits(), 1, label);
        const record = readRecord(home);
        assert.equal(record.latest, undefined, label);
        assert.equal(typeof record.checkedAt, "number", label);
      });
    } finally { await mock.close(); }
  }
});

test("an unreachable registry is recorded and retried only after the failure window", async () => {
  const mock = await mockRegistry(json({ name: "cadre-ai", version: "4.5.0" }));
  const url = mock.url;
  await mock.close();
  await withEnv(url, async (home) => {
    assert.equal(await checkForUpdate("4.4.0"), null);
    const record = readRecord(home);
    assert.equal(record.latest, undefined);
    const revived = await mockRegistry(json({ name: "cadre-ai", version: "4.5.0" }));
    try {
      process.env.CADRE_UPDATE_REGISTRY = revived.url;
      writeRecord(home, { registry: revived.url, checkedAt: Date.now() - FAILURE_RETRY_MS + 60_000 });
      assert.equal(await checkForUpdate("4.4.0"), null);
      assert.equal(revived.hits(), 0);
      writeRecord(home, { registry: revived.url, checkedAt: Date.now() - FAILURE_RETRY_MS - 1 });
      assert.equal(await checkForUpdate("4.4.0"), "4.5.0");
      assert.equal(revived.hits(), 1);
    } finally { await revived.close(); }
  });
});

test("a stalled registry times out", async () => {
  const mock = await mockRegistry(() => { /* Never respond. */ });
  try {
    await withEnv(mock.url, async () => {
      const started = Date.now();
      assert.equal(await checkForUpdate("4.4.0"), null);
      assert.ok(Date.now() - started < 10_000);
    });
  } finally { await mock.close(); }
});

test("stale, future, foreign-registry, and malformed caches trigger a fresh check", async () => {
  const mock = await mockRegistry(json({ name: "cadre-ai", version: "4.6.0" }));
  try {
    await withEnv(mock.url, async (home) => {
      const records: unknown[] = [
        { registry: mock.url, checkedAt: Date.now() - CHECK_INTERVAL_MS - 1, latest: "4.5.0" },
        { registry: mock.url, checkedAt: Date.now() + 60_000, latest: "4.5.0" },
        { registry: "https://registry.npmjs.org", checkedAt: Date.now(), latest: "4.5.0" },
        { registry: mock.url, checkedAt: Date.now(), latest: "4.5.0-rc.1" },
        { registry: mock.url, checkedAt: Date.now(), latest: "4.5.0", extra: true },
        [],
      ];
      for (const [index, record] of records.entries()) {
        writeRecord(home, record);
        assert.equal(await checkForUpdate("4.4.0"), "4.6.0", String(index));
        assert.equal(mock.hits(), index + 1);
      }
      writeRecord(home, { registry: mock.url, checkedAt: Date.now() - 1000, latest: "4.5.0" });
      assert.equal(await checkForUpdate("4.4.0"), "4.5.0");
      assert.equal(mock.hits(), records.length);
    });
  } finally { await mock.close(); }
});

test("registry overrides are limited to loopback http", async () => {
  const mock = await mockRegistry(json({ name: "cadre-ai", version: "4.5.0" }));
  try {
    const port = new URL(mock.url).port;
    for (const registry of [`https://127.0.0.1:${port}`, "http://example.com", "http://10.0.0.1", `http://user:pw@127.0.0.1:${port}`,
      `${mock.url}?x=1`, `${mock.url}#frag`, "not a url", "file:///tmp/registry"]) {
      await withEnv(registry, async (home) => {
        assert.equal(await checkForUpdate("4.4.0"), null, registry);
        assert.throws(() => statSync(join(home, CACHE_FILE)), registry);
      });
    }
    assert.equal(mock.hits(), 0);
    for (const registry of [`http://localhost:${port}`, `${mock.url}/`]) {
      await withEnv(registry, async () => assert.equal(await checkForUpdate("4.4.0"), "4.5.0", registry));
    }
    assert.equal(mock.hits(), 2);
  } finally { await mock.close(); }
});

test("symlinked cache files or homes are refused without network access", async () => {
  const mock = await mockRegistry(json({ name: "cadre-ai", version: "4.5.0" }));
  try {
    await withEnv(mock.url, async (home) => {
      mkdirSync(home, { recursive: true });
      const target = join(home, "..", "elsewhere.json");
      writeFileSync(target, JSON.stringify({ registry: mock.url, checkedAt: 0 }));
      symlinkSync(target, join(home, CACHE_FILE));
      assert.equal(await checkForUpdate("4.4.0"), null);
      assert.equal(await checkForUpdate("4.4.0", { force: true }), null);
      assert.equal(readFileSync(target, "utf8"), JSON.stringify({ registry: mock.url, checkedAt: 0 }));
    });
    await withEnv(mock.url, async (home) => {
      const real = `${home}-real`;
      mkdirSync(real, { recursive: true });
      symlinkSync(real, home);
      assert.equal(await checkForUpdate("4.4.0"), null);
      assert.deepEqual(readdirSync(real), []);
    });
    assert.equal(mock.hits(), 0);
  } finally { await mock.close(); }
});

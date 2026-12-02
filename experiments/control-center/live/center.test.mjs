import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { openStore } from "./store.mjs";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { normalizeQuota } from "./sources.mjs";
import { collectorExpiryMs, createReceiver, previewPolicy } from "./collector.mjs";

const window = { usedPercent: 7, windowDurationMins: 300, resetsAt: 1_900_000_000 };
const group = { limitId: "codex", primary: window, secondary: { ...window, windowDurationMins: 10_080 } };
const quota = { account: { key: "synthetic-account" }, observedAt: "2026-01-02T12:00:00Z",
  limits: { rateLimits: group, rateLimitsByLimitId: { codex: group, another: { ...group, limitId: "another", secondary: null } } } };

test("quota keeps explicit groups separate and does not double-count the fallback group", () => {
  const result = normalizeQuota(quota);
  assert.equal(result.windows.length, 3);
  assert.equal(new Set(result.windows.map(({ id }) => id)).size, 3);
  assert.throws(() => normalizeQuota({ ...quota, account: null }));
  const newer = { ...group, windows: [{ ...window, id: "hour" }, { ...window, id: "week" }] };
  assert.equal(normalizeQuota({ ...quota, limits: { rateLimits: newer } }).windows.length, 2);
});

async function listen(handler) {
  const server = createServer(handler);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server;
}

test("local sources, resource states, quota sampling and Progress import", { timeout: 30_000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), "xigua-farm-test-"));
  const listener = await listen();
  const port = listener.address().port;
  listener.close();
  let gatewayRequests = 0;
  let capabilityRequests = 0;
  let shadowInput;
  const candidate = { id: "llm-api/synthetic", name: "Fixture AI", provider: "Fixture", category: "llm-api",
    url: "https://example.test/plan", source: { id: "fixture", url: "https://example.test/terms" }, card_required: false,
    limits: "Synthetic limits", observedAt: "2026-12-02T10:00:00Z", freshness: "fresh", contentHash: "fixture" };
  const fixture = await listen((req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/api/codex/usage" && req.headers["x-progress-client"] === "usage-v1") {
      res.end(JSON.stringify({ ...quota, observedAt: new Date().toISOString() }));
    } else if (req.url === "/evaluate" && req.method === "POST") {
      const parts = [];
      req.on("data", (part) => parts.push(part));
      req.on("end", () => {
        shadowInput = JSON.parse(Buffer.concat(parts).toString("utf8"));
        res.end(JSON.stringify({ schemaVersion: 1, mode: "shadow", taskSource: "available", recommendations: [] }));
      });
    } else if (req.url === "/resources.json") {
      res.end(JSON.stringify({ version: 1, resources: [candidate, candidate] }));
    } else if (req.url === "/v1/chat/completions" && req.headers.authorization === "Bearer synthetic") {
      capabilityRequests++;
      let raw = "";
      req.on("data", (data) => { raw += data; });
      req.on("end", () => {
        const body = JSON.parse(raw);
        if (body.model !== "fake/model" || body.stream || body.max_tokens !== 16 ||
            body.messages.length !== 1 || body.messages[0].content !== "Reply with exactly the word PONG.") {
          res.statusCode = 422;
          return res.end("{}");
        }
        res.end(JSON.stringify({ choices: [{ message: { content: "PONG" } }] }));
      });
    } else if (req.url === "/v1/models" && req.headers.authorization === "Bearer synthetic") {
      gatewayRequests++;
      res.end(JSON.stringify({ data: [{ id: "fake/model" }, { id: "fake/model" }] }));
    } else if (req.url.startsWith("/api/v1/tasks?") && req.headers.authorization === "Bearer synthetic") {
      res.end(JSON.stringify([{ id: 1, due_date: new Date(Date.now() + 86_400_000).toISOString(), title: "合成项目任务" },
        { id: 2, due_date: "0001-01-01T00:00:00Z", title: "未安排" }]));
    } else { res.statusCode = 404; res.end("{}"); }
  });
  const fixturePort = String(fixture.address().port);
  const child = spawn(process.execPath, [fileURLToPath(new URL("./server.mjs", import.meta.url))], {
    env: { ...process.env, FARM_CENTER_DATA: directory, FARM_CENTER_PORT: String(port), PROGRESS_PORT: fixturePort,
      FARM_CODEX_DISABLED: "1", FARM_PASEO_CLI: "", FARM_GATEWAY_PORT: fixturePort, FARM_GATEWAY_TOKEN: "synthetic", FARM_GATEWAY_ZERO_COST_EVAL: "1",
      FARM_VIKUNJA_PORT: fixturePort, FARM_VIKUNJA_TOKEN: "synthetic", FARM_QUOTA_SHADOW_PORT: fixturePort, FARM_RADAR_URL: "http://127.0.0.1:" + fixturePort + "/resources.json" },
    windowsHide: true, stdio: "ignore",
  });
  const base = "http://127.0.0.1:" + port;

  async function api(path, input, origin = base) {
    const headers = { "X-XiGua-Farm": "v1", Origin: origin, "Content-Type": "application/json" };
    const response = await fetch(base + path, { headers, method: input === undefined ? "GET" : "POST",
      body: input === undefined ? undefined : JSON.stringify(input) });
    return { code: response.status, body: await response.json() };
  }

  try {
    for (let attempt = 0; ; attempt++) {
      try { if ((await fetch(base + "/health")).ok) break; }
      catch (error) { if (attempt === 50 || child.exitCode !== null) throw error; }
      await delay(100);
    }
    const rejected = await fetch(base + "/api/dashboard");
    assert.equal(rejected.status, 403);
    assert.equal((await fetch(base + "/api/quota-shadow")).status, 403);
    assert.equal((await api("/api/quota-shadow", { tasks: [{ authorized: true }] })).code, 404);
    assert.equal((await api("/api/quota-shadow")).body.mode, "shadow");
    assert.deepEqual(shadowInput, { dashboard: { windows: [], devices: [] }, userActivity: {}, agentActivity: {}, tasks: [] });
    const first = (await api("/api/dashboard")).body;
    assert.equal(first.windows.length, 3);
    assert.equal(first.windows[0].history.length, 1);
    assert.equal(first.events.filter((event) => event.source === "Vikunja").length, 1);
    assert.equal(first.account, undefined);
    const record = { name: "样例资源", kind: "api", provider: "openai", connection: "gateway", authorized: true, billing: "prepaid", authorizationScope: "测试网关合成资源" };
    assert.equal((await api("/api/resources", record, "https://other.example")).code, 403);
    const radar = (await api("/api/radar")).body;
    assert.equal(radar.items.length, 1);
    assert.equal(radar.items[0].terms.card, false);
    assert.equal(radar.items[0].limits, candidate.limits);
    assert.equal((await api("/api/dashboard")).body.resources.length, 0);
    assert.equal((await api("/api/radar/queue", { id: "unknown/item", state: "acquire" })).code, 404);
    assert.equal((await api("/api/radar/queue", { id: candidate.id, state: "acquire" })).body.state, "acquire");
    assert.equal((await api("/api/radar/queue", { id: candidate.id, state: "verify" })).body.state, "verify");
    assert.equal((await api("/api/radar")).body.queue.length, 1);
    assert.equal((await api("/api/dashboard")).body.resources.length, 0);
    assert.equal((await api("/api/resources", { ...record, radarId: candidate.id })).code, 422);
    const saved = await api("/api/resources", { ...record, radarId: candidate.id, acquired: true });
    assert.equal(saved.body.radarId, candidate.id);
    assert.equal(saved.body.origin.url, candidate.url);
    assert.equal(saved.code, 201);
    assert.equal((await api("/api/resources", record)).code, 409);
    const prefix = "/api/resources/" + saved.body.id;
    assert.equal((await api(prefix + "/activate", {})).code, 409);
    const result = await api(prefix + "/probe", {});
    assert.deepEqual(result.body.models, ["fake/model"]);
    assert.equal((await api(prefix + "/probe", {})).code, 429);
    assert.equal(gatewayRequests, 1);
    assert.equal((await api(prefix + "/activate", {})).body.status, "active");
    assert.equal((await api("/api/dashboard")).body.resources[0].callable, false);
    assert.equal((await api(prefix + "/capability", { model: "fake/model" })).code, 422);
    assert.equal((await api(prefix + "/capability", { model: "other", acknowledgeCost: true, requestLimit: 1, maxCostUsd: 0 })).code, 409);
    assert.equal((await api(prefix + "/capability", { model: "fake/model", acknowledgeCost: true,
      requestLimit: 2, maxCostUsd: 0 })).code, 422);
    assert.equal((await api(prefix + "/capability", { model: "fake/model", acknowledgeCost: true,
      requestLimit: 1, maxCostUsd: 1 })).code, 422);
    assert.equal(capabilityRequests, 0);
    const capability = await api(prefix + "/capability", { model: "fake/model", acknowledgeCost: true, requestLimit: 1, maxCostUsd: 0 });
    assert.equal(capability.body.capability.outcome, "pass");
    assert.equal((await api("/api/dashboard")).body.resources[0].callable, true);
    assert.equal((await api(prefix + "/capability", { model: "fake/model", acknowledgeCost: true, requestLimit: 1, maxCostUsd: 0 })).code, 429);
    assert.equal(capabilityRequests, 1);
    assert.equal((await api(prefix + "/pause", {})).body.status, "paused");
    assert.equal((await api("/api/dashboard")).body.resources[0].callable, false);
    assert.equal((await api(prefix + "/resume", {})).body.status, "pending");
    assert.equal((await api(prefix + "/retire", {})).body.status, "retired");
    assert.equal((await api(prefix + "/activate", {})).code, 409);
    assert.equal((await api(prefix + "/revalidate", { confirm: true, billing: "metered" })).body.status, "pending");
    assert.equal((await api("/api/dashboard")).body.resources[0].callable, false);

    if (process.env.FARM_PROGRESS_ENGINE) {
      const { newLifecycleItem } = await import(pathToFileURL(process.env.FARM_PROGRESS_ENGINE));
      const item = { ...newLifecycleItem("fixture-life"), name: "合成周期项", verification: "verified",
        recurrence: { mode: "months", interval: 1, windowDays: null } };
      item.dates.due = new Date(Date.now() + 86_400_000 * 2).toISOString().slice(0, 10);
      const payload = { format: "progress/lifecycle-items/v1", items: [item] };
      assert.equal((await api("/api/progress/import", payload)).body.count, 1);
      assert.equal((await api("/api/progress/import", payload)).body.count, 1);
      const imported = (await api("/api/dashboard")).body.events.filter((event) => event.source === "Progress 导出");
      assert.ok(imported.length >= 2 && imported.length <= 4);
      assert.equal(new Set(imported.map(({ id }) => id)).size, imported.length);
    }
  } finally {
    if (child.exitCode === null) {
      const ended = once(child, "exit");
      child.kill();
      await ended;
    }
    fixture.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("collector authorization, deduplication and measurement freshness", async () => {
  assert.throws(() => previewPolicy({ FARM_PREVIEW_ORIGIN: "https://preview.example:9454" }));
  const policy = previewPolicy({ FARM_PREVIEW_ORIGIN: "https://preview.example:9454", FARM_PREVIEW_USERS: "owner@example.test" });
  assert.equal(policy.allows("other@example.test"), false);
  assert.equal(policy.allows("OWNER@example.test"), true);
  const keys = await mkdtemp(join(tmpdir(), "xigua-collector-test-"));
  try {
    const windowsToken = "a".repeat(64);
    const macToken = "b".repeat(64);
    await writeFile(join(keys, "windows.token"), windowsToken);
    await writeFile(join(keys, "mac.token"), macToken);
    let writes = 0;
    const saved = new Map();
    const receiver = await createReceiver(keys, { recordQuota() { writes++; }, quotaHistory() { return []; },
      collectorSnapshot(device) { return saved.get(device); },
      saveCollectorSnapshot(device, value) { saved.set(device, value); } });
    assert.equal(receiver.identify("Bearer nope"), null);
    assert.equal(receiver.identify("Bearer " + macToken), "mac");
    assert.equal(receiver.identify("Bearer " + windowsToken), "windows");
    const at = new Date().toISOString();
    const report = { schemaVersion: 1, measuredAt: at, sessions: [{ id: "synthetic-session", status: "running" }],
      quota: [{ accountKey: "synthetic-account", measurement: at,
        windows: [{ id: "primary", group: "Codex", minutes: 300, used: 15, resetsAt: null }] }] };
    receiver.accept("windows", report);
    receiver.accept("windows", report);
    receiver.accept("mac", report);
    assert.equal(writes, 2);
    const dashboard = receiver.dashboard();
    assert.equal(dashboard.windows.length, 1);
    assert.equal(dashboard.shadowWindows.length, 2);
    assert.equal(dashboard.agentActivity.mac.state, "active");
    assert.equal(dashboard.sessions.length, 2);
    assert.ok(!JSON.stringify(dashboard).includes("synthetic-account"));
    assert.ok(!JSON.stringify(dashboard).includes("synthetic-session"));
    assert.throws(() => receiver.accept("mac", { ...report, measuredAt: "2020-01-01T00:00:00Z" }));
  } finally { await rm(keys, { recursive: true, force: true }); }
});

test("device freshness follows measurements through silence, partial reports and receiver restart", async () => {
  const directory = await mkdtemp(join(tmpdir(), "xigua-collector-freshness-"));
  const stamp = Date.now();
  let clock = stamp;
  let store = openStore(directory);
  const reading = (delayMs, used = 17) => ({
    schemaVersion: 1, measuredAt: new Date(stamp + delayMs).toISOString(), sessionsObservedAt: null,
    sessions: [], quota: [{ accountKey: "synthetic-device-account", measurement: new Date(stamp + delayMs).toISOString(),
      windows: [{ id: "week", group: "Codex", minutes: 10080, used, resetsAt: null }] }],
  });
  try {
    await writeFile(join(directory, "windows.token"), "a".repeat(64));
    await writeFile(join(directory, "mac.token"), "b".repeat(64));
    let receiver = await createReceiver(directory, store, () => clock);
    receiver.accept("windows", reading(0));
    receiver.accept("mac", reading(0, 22));
    clock = stamp + collectorExpiryMs - 1;
    assert.equal(receiver.dashboard().statuses.windows.status, "connected");
    clock++;
    receiver.accept("mac", reading(collectorExpiryMs, 24));
    receiver.accept("windows", { ...reading(collectorExpiryMs), quota: [] });
    let state = receiver.dashboard();
    assert.equal(state.statuses.windows.status, "stale");
    assert.equal(state.statuses.windows.observedAt, reading(0).measuredAt);
    assert.equal(state.statuses.mac.status, "connected");

    store.close();
    store = openStore(directory);
    receiver = await createReceiver(directory, store, () => clock);
    assert.equal(receiver.dashboard().statuses.windows.status, "stale");
    clock++;
    receiver.accept("windows", reading(collectorExpiryMs + 1, 20));
    state = receiver.dashboard();
    assert.equal(state.statuses.windows.status, "connected");
    assert.equal(state.statuses.windows.observedAt, reading(collectorExpiryMs + 1).measuredAt);
    assert.equal(state.windows[0].used, 20);
    assert.ok(state.windows[0].history.some(({ used }) => used === 17));
  } finally {
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
});

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createSources, gatewayModels, gatewayTextCheck, portValue, readJson } from "./sources.mjs";
import { openStore, RequestError } from "./store.mjs";
import { taskIdPattern } from "./backlog.mjs";
import { createWorkerApi, matchesWorker } from "./worker-api.mjs";
import { createTimeline } from "./timeline.mjs";
import { createRadar } from "./radar.mjs";
import { createReceiver, previewPolicy, startPublisher } from "./collector.mjs";

const env = process.env;
const port = portValue(env.FARM_CENTER_PORT, 18774);
const address = "127.0.0.1:" + port;
const shadowUrl = env.FARM_QUOTA_SHADOW_PORT
  ? "http://127.0.0.1:" + portValue(env.FARM_QUOTA_SHADOW_PORT) + "/evaluate" : null;
const preview = previewPolicy(env);
const origin = preview?.url.origin ?? "http://" + address;
const directory = env.FARM_CENTER_DATA ?? join(env.LOCALAPPDATA ?? join(homedir(), ".local", "share"), "XiGua", "ai-farm-center");
const store = openStore(directory);
const sources = createSources(env, store);
const radar = createRadar(env, store);
if (env.FARM_COLLECTOR_KEY_DIR && !preview) throw new Error("Collector receiver requires a private HTTPS preview");
const receiver = await createReceiver(env.FARM_COLLECTOR_KEY_DIR, store);
const timeline = await createTimeline(env.FARM_PROGRESS_ENGINE, store);
const workers = await createWorkerApi(env.FARM_WORKER_KEY_DIR, store, evaluateShadow);

async function evaluateShadow() {
  if (!shadowUrl) throw new RequestError(503, "影子策略服务尚未配置");
  const { shadowWindows, devices, userActivity, agentActivity } = receiver.dashboard();
  const binding = workers.status();
  if (binding && (binding.state === "active" || !agentActivity[binding.deviceId]))
    agentActivity[binding.deviceId] = binding;
  const tasks = store.backlog.policyTasks().map((task) => ({
    ...task, requireWorker: workers.enabled,
    workerVerified: matchesWorker(task, binding),
  }));
  return readJson(shadowUrl, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dashboard: { windows: shadowWindows, devices }, userActivity, agentActivity, tasks }),
  });
}
const assets = {
  "/": ["index.html", "text/html; charset=utf-8"], "/farm.css": ["farm.css", "text/css; charset=utf-8"],
  "/farm.js": ["farm.js", "text/javascript; charset=utf-8"],
  "/radar-ui.js": ["radar-ui.js", "text/javascript; charset=utf-8"],
  "/quota-shadow-ui.js": ["quota-shadow-ui.js", "text/javascript; charset=utf-8"],
  "/backlog-ui.js": ["backlog-ui.js", "text/javascript; charset=utf-8"],
};
const health = (result) => ({ status: result.status, observedAt: result.observedAt ?? null });
let probeStarted = 0;
let probing = false;
let capabilityStarted = 0;

function respond(res, code, body, type = "application/json; charset=utf-8") {
  res.writeHead(code, { "Content-Type": type, "Cache-Control": "private, no-store",
    "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "same-origin" });
  res.end(type.startsWith("application/json") ? JSON.stringify(body) : body);
}

async function readBody(req) {
  if (!req.headers["content-type"]?.startsWith("application/json"))
    throw new RequestError(415, "仅接受 JSON");
  const limit = 512_000;
  if (Number(req.headers["content-length"]) > limit) throw new RequestError(413, "文件太大");
  const buffers = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.byteLength;
    if (size > limit) throw new RequestError(413, "文件太大");
    buffers.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(buffers).toString("utf8")); }
  catch { throw new RequestError(422, "JSON 格式有误"); }
}

const evidenceTtl = 24 * 60 * 60 * 1000;
const expired = (resource) => Boolean(resource.expires && resource.expires < new Intl.DateTimeFormat("en-CA").format(new Date()));
const verified = (resource) => resource.health === "listed" && Date.now() - Date.parse(resource.checkedAt) <= evidenceTtl;
const resourceView = (resource) => {
  const api = resource.kind === "api";
  const isVerified = api && verified(resource);
  const callable = isVerified && resource.status === "active" && !expired(resource) &&
    resource.capability?.outcome === "pass" && resource.models.includes(resource.capability.model) &&
    Date.now() - Date.parse(resource.capability.at) <= evidenceTtl;
  return { ...resource, verified: isVerified, callable };
};

async function dashboard() {
  const [codex, paseo, progress, vikunja] = await Promise.all([
    sources.codex(), sources.paseo(), sources.progress(), sources.vikunja(),
  ]);
  const local = timeline.events(new Date());
  const resources = store.resources().map(resourceView);
  const remote = receiver.dashboard();
  const windows = [...(progress.data?.windows ?? []), ...remote.windows];
  const events = [
    ...windows.filter((window) => window.resetsAt).map((window) => ({
      id: window.id, title: window.group, kind: "AI 额度重置", at: window.resetsAt, source: window.device ? "Codex · " + window.device : "Codex · Progress",
      verification: (window.device ? !window.stale : progress.status === "connected") && Date.parse(window.resetsAt) > Date.now() ? null : "stale",
    })),
    ...local.events,
    ...(vikunja.data ?? []).map((event) => ({ ...event, verification: vikunja.status === "stale" ? "stale" : null })),
    ...resources.filter((resource) => resource.expires).map((resource) => ({
      id: resource.id, title: resource.name, kind: "资源到期", day: resource.expires, source: "数字能源",
      verification: "declared",
    })),
  ];
  return {
    sources: { codex: health(codex), paseo: health(paseo), progress: health(progress), vikunja: health(vikunja),
      lifecycle: { status: local.status }, ...remote.statuses },
    sessions: [...remote.sessions, ...(paseo.data ?? []), ...(codex.data ?? [])],
    devices: remote.devices, serverTime: Date.now(), windows, quotaObservedAt: progress.data?.measurement ?? null, events, resources,
    gatewayConfigured: Boolean(env.FARM_GATEWAY_PORT),
  };
}

async function probe(id) {
  const before = store.getResource(id);
  if (before.connection !== "gateway" || !env.FARM_GATEWAY_PORT)
    throw new RequestError(409, "资源未绑定本机网关");
  if (before.status === "paused") throw new RequestError(409, "请恢复资源后再检查");
  if (probing || Date.now() - probeStarted < 60_000)
    throw new RequestError(429, "同一网关每分钟可检查一次");
  probing = true;
  probeStarted = Date.now();
  try {
    const models = await gatewayModels(env);
    const current = store.getResource(id);
    return store.updateResource({ ...current, models, checkedAt: new Date().toISOString(), health: models.length ? "listed" : "empty" });
  } catch {
    const current = store.getResource(id);
    return store.updateResource({ ...current, checkedAt: new Date().toISOString(), health: "unavailable" });
  } finally { probing = false; }
}

async function testCapability(id, body) {
  const resource = store.getResource(id);
  if (body?.acknowledgeCost !== true) throw new RequestError(422, "请明确确认单次模型验证可能消耗额度");
  if (!env.FARM_GATEWAY_PORT || resource.status !== "active" || resource.connection !== "gateway" ||
      expired(resource) || !verified(resource) || !resource.models.includes(body.model))
    throw new RequestError(409, "请先检查网关模型、启用资源并选中已发现的模型");
  if (probing || Date.now() - capabilityStarted < 60_000) throw new RequestError(429, "请等待上一次检查或限制周期结束");
  probing = true;
  capabilityStarted = Date.now();
  try {
    const passed = await gatewayTextCheck(env, body.model).catch(() => false);
    return store.updateResource({ ...store.getResource(id), capability: {
      model: body.model, outcome: passed ? "pass" : "failed", at: new Date().toISOString(), type: "text-pong",
    } });
  } finally { probing = false; }
}

function changeResource(id, action) {
  const resource = store.getResource(id);
  if (action === "pause") return store.updateResource({ ...resource, status: "paused" });
  if (action === "resume") return store.updateResource({ ...resource, status: "pending" });
  if (expired(resource))
    throw new RequestError(409, "该资源已到期");
  if (resource.connection === "gateway" && !verified(resource))
    throw new RequestError(409, "请先完成近期模型列表检查");
  if (resource.status !== "pending") throw new RequestError(409, "请先将资源恢复为待确认");
  return store.updateResource({ ...resource, status: "active" });
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, origin);
    const path = url.pathname;
    if (path === "/health" && req.method === "GET" && req.headers.host === address)
      return respond(res, 200, { ok: true });
    if (req.headers.host !== (preview?.url.host ?? address) || req.headers["sec-fetch-site"] === "cross-site")
      throw new RequestError(403, "此预览仅接受同源请求");
    if (["/api/collector", "/api/collector/activity"].includes(path) && req.method === "POST" && preview) {
      const device = receiver.identify(req.headers.authorization);
      if (!device) throw new RequestError(401, "采集器未授权");
      const body = await readBody(req);
      if (path.endsWith("/activity")) receiver.acceptActivity(device, body);
      else receiver.accept(device, body);
      return respond(res, 200, { ok: true });
    }
    if (path.startsWith("/api/worker/") && req.method === "POST" && preview) {
      workers.authorize(req.headers.authorization);
      return respond(res, 200, await workers.handle(path.slice("/api/worker/".length), await readBody(req)));
    }
    if (preview && !preview.allows(req.headers["tailscale-user-login"]))
      throw new RequestError(403, "此预览仅向获准的 Tailnet 账号开放");
    if (req.method === "GET" && Object.hasOwn(assets, path)) {
      const [asset, type] = assets[path];
      return respond(res, 200, await readFile(new URL("./public/" + asset, import.meta.url)), type);
    }
    if (!path.startsWith("/api/")) throw new RequestError(404, "页面不存在");
    if (req.headers["x-xigua-farm"] !== "v1" || (req.method !== "GET" && req.headers.origin !== origin))
      throw new RequestError(403, "请求来源无效");

    const actor = preview ? req.headers["tailscale-user-login"] : "local-operator";
    if (path === "/api/backlog") {
      if (req.method === "GET") return respond(res, 200, {
        schemaVersion: 1, executionEnabled: workers.enabled, automaticExecutionEnabled: false,
        tasks: store.backlog.list({ includeArchived: url.searchParams.get("archived") === "1" }),
      });
      if (req.method === "POST") return respond(res, 201, store.backlog.create(await readBody(req), actor));
    }
    const backlogRoute = /^\/api\/backlog\/([^/]+)(?:\/([a-z]+))?$/.exec(path);
    if (backlogRoute && taskIdPattern.test(backlogRoute[1])) {
      const [, id, action] = backlogRoute;
      if (!action && req.method === "GET") return respond(res, 200, store.backlog.get(id));
      if (action && req.method === "POST") {
        if (action === "start" && !workers.enabled) throw new RequestError(409, "受控 Worker 尚未接入");
        return respond(res, 200, store.backlog.action(id, action, await readBody(req), actor));
      }
    }
    if (req.method === "GET" && path === "/api/dashboard") return respond(res, 200, await dashboard());
    if (req.method === "GET" && path === "/api/quota-shadow") return respond(res, 200, await evaluateShadow());
    if (req.method === "GET" && path === "/api/radar") return respond(res, 200, await radar.view());
    if (req.method === "POST" && path === "/api/radar/queue") return respond(res, 200, await radar.save(await readBody(req)));
    if (req.method === "GET" && path === "/api/catalog") {
      const supplier = url.searchParams.get("provider");
      const catalog = await sources.catalog();
      if (!catalog.data) throw new RequestError(503, "Models.dev 暂不可用");
      const provider = supplier && Object.hasOwn(catalog.data, supplier) ? catalog.data[supplier] : null;
      if (!provider) return respond(res, 200, { provider: null, models: [] });
      const models = Object.values(provider.models ?? {}).slice(0, 40).map((model) => ({
        id: model.id, name: model.name, tools: model.tool_call === true, input: model.modalities?.input ?? [],
      }));
      return respond(res, 200, { provider: provider.name, models, stale: catalog.status === "stale" });
    }
    if (req.method === "POST" && path === "/api/resources") return respond(res, 201, store.register(await readBody(req)));
    if (req.method === "POST" && path === "/api/progress/import") return respond(res, 200, timeline.import(await readBody(req)));
    const action = /^\/api\/resources\/([a-f0-9-]{36})\/(probe|activate|pause|resume|capability)$/.exec(path);
    if (req.method === "POST" && action)
      return respond(res, 200, action[2] === "probe" ? await probe(action[1]) :
        action[2] === "capability" ? await testCapability(action[1], await readBody(req)) : changeResource(action[1], action[2]));
    throw new RequestError(404, "接口不存在");
  } catch (error) {
    respond(res, error.status ?? 503, { error: error.status ? error.message : "数据暂不可用，请重试" });
  }
});

server.requestTimeout = 15_000;
server.listen(port, "127.0.0.1", () => console.log("AI Farm " + origin + "/"));
const sampling = setInterval(() => void sources.progress(), 120_000);
sampling.unref();
await startPublisher(env, async () => {
  const result = await dashboard();
  return { ...result, quota: sources.exportQuota(result.sources.progress) };
});

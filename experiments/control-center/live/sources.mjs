import { execFile } from "node:child_process";
import { basename, win32 } from "node:path";
import { promisify } from "node:util";
import { readCodex } from "../bridge.mjs";

const exec = promisify(execFile);
const iso = (value) => {
  const date = new Date(typeof value === "number" ? value * 1000 : value || NaN);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
};
const short = (value, fallback) => typeof value === "string" && value.trim() ? value.trim().slice(0, 120) : fallback;
const project = (path) => typeof path === "string" ? basename(win32.basename(path)) || "未识别" : "未识别";
const localUrl = (port, route) => new URL(route, "http://127.0.0.1:" + port);

export function portValue(value, fallback) {
  const port = Number(value ?? fallback);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Invalid local port");
  return port;
}

export async function readJson(url, options = {}, maximum = 2_000_000) {
  const response = await fetch(url, { ...options, redirect: "error", signal: AbortSignal.timeout(6500) });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error("HTTP " + response.status);
  }
  const reader = response.body.getReader();
  let size = 0;
  const buffers = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximum) throw new Error("Response size exceeded");
      buffers.push(value);
    }
  } finally {
    await reader.cancel();
  }
  return JSON.parse(Buffer.concat(buffers).toString("utf8"));
}

export function cache(read, ttl) {
  let pending, saved, expires = 0;
  return async () => {
    if (Date.now() < expires) return saved;
    pending ??= Promise.resolve().then(read)
      .then((data) => ({ status: "connected", observedAt: new Date().toISOString(), data }))
      .catch(() => ({ status: saved?.data ? "stale" : "unavailable", observedAt: saved?.observedAt ?? null, data: saved?.data ?? null }))
      .then((result) => {
        saved = result;
        expires = Date.now() + (result.status === "connected" ? ttl : 15_000);
        return result;
      })
      .finally(() => { pending = undefined; });
    return pending;
  };
}

export function normalizeQuota(payload) {
  const account = payload?.account?.key;
  const measurement = iso(payload?.observedAt);
  if (typeof account !== "string" || !account || !measurement) throw new Error("Quota source lacks identity or timestamp");
  const groups = Object.entries(payload.limits?.rateLimitsByLimitId ?? {}).slice(0, 64);
  const primary = payload.limits?.rateLimits;
  if (primary && !groups.some(([key, group]) => key === primary.limitId ||
    (group?.limitId != null && group.limitId === primary.limitId))) {
    if (!groups.length || primary.limitId) groups.unshift([primary.limitId ?? "default", primary]);
  }
  const seen = new Map();
  for (const [key, group] of groups) {
    const groupId = group?.limitId ?? key;
    const entries = group?.windows?.length
      ? group.windows.slice(0, 16).filter(Boolean).map((window, index) => [window.id ?? String(index), window])
      : [["primary", group?.primary], ["secondary", group?.secondary]];
    for (const [slot, window] of entries) {
      if (!Number.isFinite(window?.usedPercent) || window.usedPercent < 0 || window.usedPercent > 100) continue;
      const id = JSON.stringify([groupId, slot]);
      if (seen.has(id)) continue;
      seen.set(id, { id, group: short(group?.limitName, groupId), minutes: window.windowDurationMins ?? null,
        used: window.usedPercent, resetsAt: iso(window.resetsAt) });
    }
  }
  if (!seen.size) throw new Error("No quota windows");
  return { account, measurement, windows: [...seen.values()] };
}

export function createSources(env, store) {
  const progressPort = portValue(env.PROGRESS_PORT, 5180);
  const device = short(env.FARM_DEVICE_LABEL, "本机");
  let lastQuota;
  const progress = env.FARM_PREVIEW_ORIGIN && !env.PROGRESS_PORT ? async () => ({ status: "disabled", data: null }) : cache(async () => {
    const quota = normalizeQuota(await readJson(localUrl(progressPort, "/api/codex/usage"), {
      headers: { "X-Progress-Client": "usage-v1" },
    }));
    store.recordQuota(quota);
    lastQuota = quota;
    return { measurement: quota.measurement, windows: quota.windows.map((window) => ({
      ...window, history: store.quotaHistory(quota.account, window.id),
    })) };
  }, 60_000);
  const codex = env.FARM_CODEX_DISABLED === "1" ? async () => ({ status: "disabled", data: null }) : cache(async () => {
    const result = await readCodex();
    if (!Array.isArray(result?.data)) throw new Error("No thread list");
    return result.data.map((thread) => ({
      id: thread.id, name: short(thread.name, "未命名会话"), status: thread.status?.type ?? "unknown",
      project: project(thread.cwd), device, provider: "Codex", updatedAt: iso(thread.updatedAt), source: "Codex",
    }));
  }, 45_000);
  const paseo = env.FARM_PASEO_CLI ? cache(async () => {
    const port = portValue(env.FARM_PASEO_PORT, 6767);
    const { stdout } = await exec(process.execPath, [env.FARM_PASEO_CLI, "--host", "127.0.0.1:" + port, "ls", "-g", "--json"],
      { timeout: 7000, windowsHide: true, maxBuffer: 1_000_000 });
    const agents = JSON.parse(stdout);
    if (!Array.isArray(agents)) throw new Error("No Paseo agent list");
    return agents.slice(0, 80).map((agent) => ({
      id: agent.id, name: short(agent.name, "未命名会话"), status: agent.status ?? "unknown",
      project: project(agent.cwd), device, provider: short(agent.provider, "Agent"),
      updatedAt: iso(agent.updatedAt), source: "Paseo",
    }));
  }, 30_000) : async () => ({ status: "disabled", data: null });
  const vikunja = env.FARM_VIKUNJA_TOKEN ? cache(async () => {
    const port = portValue(env.FARM_VIKUNJA_PORT, 18773);
    const events = [];
    for (let page = 1; page <= 3; page++) {
      const data = await readJson(localUrl(port, "/api/v1/tasks?per_page=50&page=" + page), {
        headers: { Authorization: "Bearer " + env.FARM_VIKUNJA_TOKEN },
      });
      if (!Array.isArray(data)) throw new Error("No Vikunja tasks");
      for (const task of data) {
        const at = iso(task.due_date);
        if (!task.done && at && !at.startsWith("0001")) events.push({
          id: "vikunja-" + task.id, title: short(task.title, "未命名任务"), kind: "项目任务", at, source: "Vikunja",
        });
      }
      if (data.length < 50) break;
    }
    return events;
  }, 60_000) : async () => ({ status: "disabled", data: null });
  const catalog = cache(async () => {
    const data = await readJson("https://models.dev/api.json", {}, 16_000_000);
    if (typeof data?.openai?.models !== "object") throw new Error("Invalid Models.dev catalog");
    return data;
  }, 6 * 60 * 60 * 1000);
  function exportQuota(status) {
    if (status.status !== "connected" || !lastQuota) return [];
    const { account, measurement, windows } = lastQuota;
    return [{ accountKey: account, measurement, windows }];
  }
  return { progress, codex, paseo, vikunja, catalog, exportQuota };
}

async function gatewayRequest(env, route, body) {
  if (!env.FARM_GATEWAY_PORT) throw new Error("未配置本地网关");
  const port = portValue(env.FARM_GATEWAY_PORT);
  const headers = env.FARM_GATEWAY_TOKEN ? { Authorization: "Bearer " + env.FARM_GATEWAY_TOKEN } : {};
  return readJson(localUrl(port, route), body ? { method: "POST", headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(body) } : { headers });
}

export async function gatewayModels(env) {
  const result = await gatewayRequest(env, "/v1/models");
  if (!Array.isArray(result?.data)) throw new Error("网关未返回模型列表");
  return [...new Set(result.data.map((model) => short(model?.id, null)).filter(Boolean))].slice(0, 50);
}

export async function gatewayTextCheck(env, model) {
  const result = await gatewayRequest(env, "/v1/chat/completions", {
    model, messages: [{ role: "user", content: "Reply with exactly the word PONG." }], max_tokens: 16, stream: false,
  });
  return result?.choices?.[0]?.message?.content?.trim?.() === "PONG";
}

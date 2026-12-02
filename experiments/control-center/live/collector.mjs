import { createHash, timingSafeEqual } from "node:crypto";
import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { readJson } from "./sources.mjs";
import { RequestError } from "./store.mjs";
import { collectUserActivity } from "./report-user-activity.mjs";

const devices = { windows: "Windows", mac: "macOS" };
export const collectorIntervalMs = 60_000;
export const collectorExpiryMs = collectorIntervalMs * 3;
const text = (value, limit = 80) => typeof value === "string" ? value.trim().slice(0, limit) : "";
const iso = (value) => {
  if (typeof value !== "string") return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
};
const digest = (value) => createHash("sha256").update(value).digest();

export function previewPolicy(env) {
  if (!env.FARM_PREVIEW_ORIGIN) return null;
  const url = new URL(env.FARM_PREVIEW_ORIGIN);
  const allowed = (env.FARM_PREVIEW_USERS ?? "").split(",").map((user) => user.trim().toLowerCase()).filter(Boolean);
  if (url.protocol !== "https:" || url.origin !== env.FARM_PREVIEW_ORIGIN || url.username || url.password || !allowed.length)
    throw new Error("Private HTTPS preview requires an explicit origin and Tailnet user allowlist");
  return { url, allows: (user) => typeof user === "string" && allowed.includes(user.toLowerCase()) };
}

export async function createReceiver(keyDirectory, store, now = Date.now) {
  const tokens = new Map();
  const snapshots = new Map();
  if (keyDirectory) {
    for (const device of Object.keys(devices)) {
      const secret = (await readFile(join(keyDirectory, device + ".token"), "utf8")).trim();
      if (!/^[\da-f]{64}$/i.test(secret)) throw new Error("Invalid collector key file");
      tokens.set(device, digest("Bearer " + secret));
      const saved = store.collectorSnapshot(device);
      if (saved) snapshots.set(device, saved);
    }
  }

  return {
    identify(authorization) {
      if (!tokens.size || typeof authorization !== "string") return null;
      const auth = digest(authorization);
      for (const [device, token] of tokens) if (timingSafeEqual(auth, token)) return device;
      return null;
    },
    accept(device, body) {
      const receivedAt = now();
      const measuredAt = iso(body?.measuredAt);
      const measured = Date.parse(measuredAt);
      if (body?.schemaVersion !== 1 || !measuredAt || measured < receivedAt - collectorExpiryMs || measured > receivedAt + 30_000 ||
        !Array.isArray(body.sessions) || body.sessions.length > 100 || !Array.isArray(body.quota) || body.quota.length > 32)
        throw new RequestError(422, "采集快照无效或已过期");
      const previous = snapshots.get(device);
      if (previous?.measuredAt >= measuredAt) return;
      const data = [];
      for (const quota of body.quota) {
        const account = text(quota?.accountKey, 128);
        const measurement = iso(quota?.measurement);
        if (!account || !measurement || Date.parse(measurement) > measured + 30_000 ||
          !Array.isArray(quota.windows) || quota.windows.length > 100) continue;
        const windows = quota.windows.flatMap((entry) => {
          const id = text(entry?.id, 200);
          if (!id || !Number.isFinite(entry.used) || entry.used < 0 || entry.used > 100) return [];
          return [{
            id, group: text(entry.group) || "Codex", used: entry.used,
            minutes: Number.isFinite(entry.minutes) && entry.minutes > 0 ? entry.minutes : null, resetsAt: iso(entry.resetsAt),
            ...(entry.limitReached === true ? { limitReached: true } : {}),
            ...(entry.fractionReported === false ? { fractionReported: false } : {}),
          }];
        });
        if (!windows.length) continue;
        const key = digest(account).toString("hex");
        store.recordQuota({ account: key, measurement, windows });
        data.push({ key, measurement, windows });
      }
      const states = new Set(["active", "running", "idle", "notLoaded", "error", "loading", "closed", "systemError", "unknown"]);
      const sessions = body.sessions.filter((entry) => text(entry?.id)).map((entry) => ({
        id: device + ":" + digest(entry.id).toString("hex").slice(0, 18),
        name: text(entry.name, 120) || "Codex 会话", project: text(entry.project) || "未提供",
        device: devices[device], status: states.has(entry.status) ? entry.status : "unknown",
        source: entry.source === "Paseo" ? "Paseo" : "Codex", provider: "Codex", updatedAt: iso(entry.updatedAt),
      }));
      const sessionAt = iso(body.sessionsObservedAt ?? (body.sessionsObservedAt === undefined && sessions.length ? measuredAt : null));
      const acceptedSessions = sessionAt && Date.parse(sessionAt) <= measured + 30_000 && sessionAt > (previous?.sessionAt ?? "");
      const oldReports = new Map(previous?.data.map((report) => [report.key, report]));
      const reports = data.length ? data.map((report) => oldReports.get(report.key)?.measurement > report.measurement
        ? oldReports.get(report.key) : report) : previous?.data ?? [];
      const sampledAt = [previous?.sampledAt, acceptedSessions ? sessionAt : null, ...reports.map((report) => report.measurement)]
        .filter(Boolean).sort().at(-1) ?? null;
      const snapshot = { measuredAt, sampledAt, sessionAt: acceptedSessions ? sessionAt : previous?.sessionAt ?? null,
        sessions: acceptedSessions ? sessions : previous?.sessions ?? [], data: reports };
      store.saveCollectorSnapshot(device, snapshot);
      snapshots.set(device, snapshot);
    },
    acceptActivity(device, body) {
      const observedAt = iso(body?.observedAt);
      const lastActivityAt = iso(body?.lastActivityAt);
      const measured = Date.parse(observedAt);
      const current = now();
      if (body?.schemaVersion !== 1 || !observedAt || measured < current - collectorExpiryMs ||
          measured > current + 30_000 || !["activitywatch", "macos-hid", "windows-input"].includes(body.source) ||
          !["active", "idle", "unknown"].includes(body.state) ||
          (lastActivityAt && lastActivityAt > observedAt) || (body.state === "idle" && !lastActivityAt))
        throw new RequestError(422, "活动采样不完整或已过期");
      const key = "activity/" + device;
      const previous = store.collectorSnapshot(key);
      if (!previous || observedAt > previous.observedAt)
        store.saveCollectorSnapshot(key, { observedAt, lastActivityAt, source: body.source, state: body.state });
    },
    dashboard() {
      const current = now();
      const accounts = new Map();
      const statuses = {};
      const agentActivity = {};
      const userActivity = {};
      const shadowWindows = [];
      const sessions = [];
      const cards = [];
      for (const device of tokens.keys()) {
        const activity = store.collectorSnapshot("activity/" + device);
        if (activity) userActivity[device] = activity;
        const snapshot = snapshots.get(device);
        const sampledAt = snapshot?.sampledAt ?? null;
        const stale = sampledAt && current - Date.parse(sampledAt) >= collectorExpiryMs;
        const status = sampledAt ? stale ? "stale" : "connected" : "unavailable";
        statuses[device] = { status, observedAt: sampledAt };
        cards.push({ id: device, label: devices[device], status, sampledAt, staleAfterSeconds: collectorExpiryMs / 1000,
          intervalSeconds: collectorIntervalMs / 1000 });
        if (!snapshot) continue;
        const sessionsStale = !snapshot.sessionAt || current - Date.parse(snapshot.sessionAt) >= collectorExpiryMs;
        sessions.push(...snapshot.sessions.map((item) => sessionsStale ? { ...item, status: "unknown" } : item));
        // A reported running session is positive evidence. Recent-history coverage
        // does not establish that the device has no active agent.
        if (!sessionsStale && snapshot.sessions.some(({ status }) => status === "active" || status === "running"))
          agentActivity[device] = { state: "active", observedAt: snapshot.sessionAt, scope: "reported-session" };
        for (const report of snapshot.data) {
          const quotaStale = current - Date.parse(report.measurement) >= collectorExpiryMs;
          for (const window of report.windows) {
            shadowWindows.push({ ...window, id: report.key.slice(0, 14) + ":" + window.id, device,
              measurement: report.measurement, stale: quotaStale });
            const slot = JSON.stringify([report.key, window.id]);
            const existing = accounts.get(slot);
            if (!existing || (existing.stale && !quotaStale) || (existing.stale === quotaStale && report.measurement > existing.measurement))
              accounts.set(slot, { key: report.key, measurement: report.measurement, window, stale: quotaStale, device });
          }
        }
      }
      const windows = [...accounts.values()].map(({ key, window, device, stale, measurement }) => ({
        ...window, id: key.slice(0, 14) + ":" + window.id, device: devices[device], measurement, stale: Boolean(stale),
        history: store.quotaHistory(key, window.id),
      }));
      return { statuses, sessions, windows, devices: cards, agentActivity, userActivity, shadowWindows };
    },
  };
}

export async function startPublisher(env, readSample, { unref = true, once = false } = {}) {
  if (!env.FARM_COLLECTOR_TARGET) return;
  const url = new URL(env.FARM_COLLECTOR_TARGET);
  if (url.protocol !== "https:" || url.pathname !== "/api/collector" || url.username || url.password || url.search || url.hash)
    throw new Error("Invalid collector destination");
  const activityTarget = new URL(url);
  activityTarget.pathname += "/activity";
  const activityPort = env.FARM_ACTIVITYWATCH_PORT ? Number(env.FARM_ACTIVITYWATCH_PORT) : null;
  if (activityPort !== null && (!Number.isInteger(activityPort) || activityPort < 1024 || activityPort > 65535))
    throw new Error("Invalid local ActivityWatch port");
  const token = (await readFile(env.FARM_COLLECTOR_TOKEN_FILE, "utf8")).trim();
  if (!/^[\da-f]{64}$/i.test(token)) throw new Error("Invalid collector token");
  let pending = false;
  let lastResult;
  async function publish() {
    if (pending) return false;
    pending = true;
    try {
      if (env.FARM_COLLECTOR_PAUSE_FILE && await access(env.FARM_COLLECTOR_PAUSE_FILE).then(() => true, (error) => {
        if (error.code !== "ENOENT") throw error;
        return false;
      })) return false;
      const { sources, sessions, quota } = await readSample();
      const available = [sources.codex, sources.paseo, sources.progress].some((source) => source.status === "connected");
      if (!available) throw new Error("Local snapshot unavailable");
      const summary = {
        schemaVersion: 1, measuredAt: new Date().toISOString(), quota,
        sessionsObservedAt: [sources.codex, sources.paseo].filter((source) => source.status === "connected")
          .map((source) => source.observedAt).filter(Boolean).sort().at(-1) ?? null,
        sessions: sessions.filter(({ source }) => (source === "Paseo" ? sources.paseo : sources.codex).status === "connected").slice(0, 100).map(({ id, status, source, project, updatedAt }) => ({ id, status, source, project, updatedAt })),
      };
      await readJson(url, { method: "POST", headers: { "Content-Type": "application/json",
        Authorization: "Bearer " + token }, body: JSON.stringify(summary) });
      if (activityPort !== null) {
        const sample = await collectUserActivity(activityPort).catch(() => null);
        if (sample) {
          await readJson(activityTarget, { method: "POST", headers: { "Content-Type": "application/json",
            Authorization: "Bearer " + token }, body: JSON.stringify({ schemaVersion: 1, ...sample }) }).catch(() => {});
        }
      }
      if (lastResult !== true) console.log("Private NAS collector connected");
      lastResult = true;
      return true;
    } catch {
      if (lastResult !== false) console.warn("Private NAS collector unavailable");
      lastResult = false;
      return false;
    } finally { pending = false; }
  }
  if (once) return publish();
  void publish();
  const timer = setInterval(publish, collectorIntervalMs);
  if (unref) timer.unref();
}

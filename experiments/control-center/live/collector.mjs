import { createHash, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { readJson } from "./sources.mjs";
import { RequestError } from "./store.mjs";

const devices = { windows: "Windows", mac: "macOS" };
const expiryMs = 180_000;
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

export async function createReceiver(keyDirectory, store) {
  const tokens = new Map();
  const snapshots = new Map();
  if (keyDirectory) {
    for (const device of Object.keys(devices)) {
      const secret = (await readFile(join(keyDirectory, device + ".token"), "utf8")).trim();
      if (!/^[\da-f]{64}$/i.test(secret)) throw new Error("Invalid collector key file");
      tokens.set(device, digest("Bearer " + secret));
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
      const now = Date.now();
      const measuredAt = iso(body?.measuredAt);
      const measured = Date.parse(measuredAt);
      if (body?.schemaVersion !== 1 || !measuredAt || measured < now - expiryMs || measured > now + 30_000 ||
        !Array.isArray(body.sessions) || body.sessions.length > 100 || !Array.isArray(body.quota) || body.quota.length > 32)
        throw new RequestError(422, "采集快照无效或已过期");
      if (snapshots.get(device)?.measuredAt >= measuredAt) return;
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
      snapshots.set(device, { measuredAt, receivedAt: now, sessions, data });
    },
    dashboard() {
      const now = Date.now();
      const accounts = new Map();
      const statuses = {};
      const sessions = [];
      for (const device of tokens.keys()) {
        const snapshot = snapshots.get(device);
        const stale = snapshot && now - snapshot.receivedAt > expiryMs;
        statuses[device] = {
          status: snapshot ? stale ? "stale" : "connected" : "unavailable",
          observedAt: snapshot?.measuredAt ?? null,
        };
        if (!snapshot) continue;
        sessions.push(...snapshot.sessions.map((item) => stale ? { ...item, status: "unknown" } : item));
        for (const report of snapshot.data) {
          for (const window of report.windows) {
            const slot = JSON.stringify([report.key, window.id]);
            const existing = accounts.get(slot);
            if (!existing || (existing.stale && !stale) || (Boolean(existing.stale) === Boolean(stale) && report.measurement > existing.measurement))
              accounts.set(slot, { ...report, window, stale, device });
          }
        }
      }
      const windows = [...accounts.values()].map(({ key, window, device, stale, measurement }) => ({
        ...window, id: key.slice(0, 14) + ":" + window.id, device: devices[device], measurement, stale: Boolean(stale),
        history: store.quotaHistory(key, window.id),
      }));
      return { statuses, sessions, windows };
    },
  };
}

export async function startPublisher(env, readSample, { unref = true } = {}) {
  if (!env.FARM_COLLECTOR_TARGET) return;
  const url = new URL(env.FARM_COLLECTOR_TARGET);
  if (url.protocol !== "https:" || url.pathname !== "/api/collector" || url.username || url.password || url.search || url.hash)
    throw new Error("Invalid collector destination");
  const token = (await readFile(env.FARM_COLLECTOR_TOKEN_FILE, "utf8")).trim();
  if (!/^[\da-f]{64}$/i.test(token)) throw new Error("Invalid collector token");
  let pending = false;
  let lastResult;
  async function publish() {
    if (pending) return;
    pending = true;
    try {
      const { sources, sessions, quota } = await readSample();
      const available = [sources.codex, sources.paseo, sources.progress].some((source) => source.status === "connected");
      if (!available) throw new Error("Local snapshot unavailable");
      const summary = {
        schemaVersion: 1, measuredAt: new Date().toISOString(), quota,
        sessions: sessions.filter(({ source }) => (source === "Paseo" ? sources.paseo : sources.codex).status === "connected").slice(0, 100).map(({ id, status, source, project, updatedAt }) => ({ id, status, source, project, updatedAt })),
      };
      await readJson(url, { method: "POST", headers: { "Content-Type": "application/json",
        Authorization: "Bearer " + token }, body: JSON.stringify(summary) });
      if (lastResult !== true) console.log("Private NAS collector connected");
      lastResult = true;
    } catch {
      if (lastResult !== false) console.warn("Private NAS collector unavailable");
      lastResult = false;
    } finally { pending = false; }
  }
  void publish();
  const timer = setInterval(publish, 60_000);
  if (unref) timer.unref();
}

import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createBacklog } from "./backlog.mjs";

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const resourceKinds = new Set(["api", "subscription", "trial", "license", "compute"]);
const providerId = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export function openStore(directory) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(directory, "center.sqlite"));
  db.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;");
  db.exec([
    "CREATE TABLE IF NOT EXISTS quota (account TEXT, window TEXT, observed TEXT, reset TEXT, used REAL, PRIMARY KEY (account, window, observed))",
    "CREATE INDEX IF NOT EXISTS quota_time ON quota(observed)",
    "CREATE TABLE IF NOT EXISTS resource (id TEXT PRIMARY KEY, fingerprint TEXT UNIQUE NOT NULL, value TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS imports (id TEXT PRIMARY KEY, document TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS collector_snapshot (device TEXT PRIMARY KEY, document TEXT NOT NULL)",
    "CREATE TABLE IF NOT EXISTS radar_queue (id TEXT PRIMARY KEY, state TEXT NOT NULL, candidate TEXT NOT NULL, updated TEXT NOT NULL)",
    "CREATE UNIQUE INDEX IF NOT EXISTS resource_radar ON resource(json_extract(value, '$.radarId'))",
  ].join(";"));
  const sample = db.prepare("INSERT OR IGNORE INTO quota VALUES (?, ?, ?, ?, ?)");
  const history = db.prepare("SELECT observed AS at, reset AS resetsAt, used FROM quota WHERE account=? AND window=? ORDER BY observed DESC LIMIT 48");
  const prune = db.prepare("DELETE FROM quota WHERE observed < ?");
  const resources = db.prepare("SELECT value FROM resource ORDER BY rowid DESC");
  const boundGateway = db.prepare("SELECT id FROM resource WHERE json_extract(value, '$.connection') = 'gateway' LIMIT 1");
  const getResource = db.prepare("SELECT value FROM resource WHERE id=?");
  const insertResource = db.prepare("INSERT OR IGNORE INTO resource VALUES (?, ?, ?)");
  const updateResource = db.prepare("UPDATE resource SET value=? WHERE id=?");
  const saveImport = db.prepare("INSERT INTO imports VALUES ('progress', ?) ON CONFLICT(id) DO UPDATE SET document=excluded.document");
  const getImport = db.prepare("SELECT document FROM imports WHERE id='progress'");

  const saveSnapshot = db.prepare("INSERT INTO collector_snapshot VALUES (?, ?) ON CONFLICT(device) DO UPDATE SET document=excluded.document");
  const getSnapshot = db.prepare("SELECT document FROM collector_snapshot WHERE device=?");

  const radarQueue = db.prepare("SELECT id,state,candidate,updated FROM radar_queue ORDER BY updated DESC");
  const radarGet = db.prepare("SELECT id,state,candidate,updated FROM radar_queue WHERE id=?");
  const radarSave = db.prepare("INSERT INTO radar_queue VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state,candidate=excluded.candidate,updated=excluded.updated");
  const radarRemove = db.prepare("DELETE FROM radar_queue WHERE id=?");
  const radarDecode = (row) => row ? { ...row, candidate: JSON.parse(row.candidate) } : null;

  const metadata = (body, previous = {}) => {
    const protocol = body.protocol ?? previous.protocol ?? "auto";
    const billing = body.billing ?? previous.billing ?? "unknown";
    const authorizationScope = body.authorizationScope ?? previous.authorizationScope ?? "";
    const quotaNote = body.quotaNote ?? previous.quotaNote ?? "";
    if (!["auto", "chat", "responses", "messages"].includes(protocol) ||
        !["unknown", "prepaid", "metered"].includes(billing) ||
        typeof authorizationScope !== "string" || authorizationScope.length > 600 ||
        typeof quotaNote !== "string" || quotaNote.length > 600)
      throw new RequestError(422, "请核对协议、费用方式、授权范围及额度说明");
    return { protocol, billing, authorizationScope: authorizationScope.trim(), quotaNote: quotaNote.trim() };
  };
  return {
    backlog: createBacklog(db, RequestError),
    radarQueue() { return radarQueue.all().map(radarDecode); },
    getRadar(id) { return radarDecode(radarGet.get(id)); },
    saveRadar(candidate, state) {
      const updated = new Date().toISOString();
      radarSave.run(candidate.id, state, JSON.stringify(candidate), updated);
      return { id: candidate.id, state, candidate, updated };
    },
    removeRadar(id) { return { removed: Boolean(radarRemove.run(id).changes) }; },
    saveCollectorSnapshot(device, snapshot) { saveSnapshot.run(device, JSON.stringify(snapshot)); },
    collectorSnapshot(device) {
      const row = getSnapshot.get(device);
      return row ? JSON.parse(row.document) : null;
    },
    recordQuota({ account, measurement, windows }) {
      db.exec("BEGIN IMMEDIATE");
      try {
        for (const window of windows) sample.run(account, window.id, measurement, window.resetsAt, window.used);
        prune.run(new Date(Date.now() - 30 * 86_400_000).toISOString());
        db.exec("COMMIT");
      } catch (cause) {
        db.exec("ROLLBACK");
        throw cause;
      }
    },
    quotaHistory(account, window) { return history.all(account, window).reverse(); },
    resources() { return resources.all().map(({ value }) => JSON.parse(value)); },
    getResource(id) {
      const row = getResource.get(id);
      if (!row) throw new RequestError(404, "找不到资源");
      return JSON.parse(row.value);
    },
    register(body) {
      const name = typeof body?.name === "string" ? body.name.trim() : "";
      const provider = typeof body?.provider === "string" ? body.provider.trim().toLowerCase() : "";
      const kind = body?.kind;
      const expires = body?.expires || null;
      const connection = kind === "api" && body?.connection === "gateway" ? "gateway" : "record";
      if (!name || name.length > 100 || !providerId.test(provider) || !resourceKinds.has(kind) || body?.authorized !== true ||
        (expires !== null && !validDay(expires))) throw new RequestError(422, "请核对名称、供应商标识、日期及使用授权");
      const radar = typeof body.radarId === "string" ? radarDecode(radarGet.get(body.radarId)) : null;
      if (body.radarId != null && (!radar || body.acquired !== true))
        throw new RequestError(422, "请先加入待办，并确认已正式取得候选资源");
      const fingerprint = JSON.stringify([kind, provider, name.toLowerCase()]);
      if (connection === "gateway" && boundGateway.get()) throw new RequestError(409, "本机网关已绑定一项资源");
      const value = { id: randomUUID(), name, provider, kind, expires, connection, status: "pending",
        models: [], checkedAt: null, health: "unchecked", createdAt: new Date().toISOString(),
        ...metadata(body),
        ...(radar ? { radarId: radar.id, origin: { url: radar.candidate.url, name: radar.candidate.name } } : {}) };
      if (!insertResource.run(value.id, fingerprint, JSON.stringify(value)).changes)
        throw new RequestError(409, "该资源已登记");
      return value;
    },
    revalidateResource(id, body) {
      const row = getResource.get(id);
      if (!row) throw new RequestError(404, "找不到资源");
      const current = JSON.parse(row.value);
      const expires = body?.expires === "" ? null : (body?.expires ?? current.expires);
      if (body?.confirm !== true || (expires !== null && !validDay(expires)))
        throw new RequestError(422, "请确认重新验证的授权及有效期");
      const value = { ...current, ...metadata(body, current), expires, status: "pending",
        models: [], checkedAt: null, health: "unchecked", capability: null, validationStartedAt: new Date().toISOString() };
      updateResource.run(JSON.stringify(value), id);
      return value;
    },
    updateResource(value) {
      updateResource.run(JSON.stringify(value), value.id);
      return value;
    },
    saveProgress(document) { saveImport.run(JSON.stringify(document)); },
    progressImport() {
      const row = getImport.get();
      return row ? JSON.parse(row.document) : null;
    },
    close() { db.close(); },
  };
}

function validDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value + "T");
}

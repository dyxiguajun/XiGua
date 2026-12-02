import { cache, readJson } from "./sources.mjs";
import { RequestError } from "./store.mjs";

const text = (value, limit) => typeof value === "string" ? value.trim().slice(0, limit) : "";
export const radarId = (id) => typeof id === "string" && /^[a-z0-9][a-z0-9._-]{0,70}\/[a-z0-9][a-z0-9._-]{0,118}$/i.test(id);
const choices = (value) => [true, false, "conditional"].includes(value) ? value : null;
function https(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
function timestamp(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? value.slice(0, 40) : null;
}

export function normalizeRadar(data) {
  if (data?.version !== 1 || !Array.isArray(data.resources) || data.resources.length > 2_000)
    throw new Error("Unsupported Resource Radar feed");
  const seen = new Set();
  const items = [];
  for (const raw of data.resources) {
    if (!radarId(raw?.id) || seen.has(raw.id) || !text(raw.name, 100)) continue;
    seen.add(raw.id);
    items.push({
      id: raw.id, name: text(raw.name, 100), provider: text(raw.provider, 75),
      category: text(raw.category, 48), freeType: text(raw.free_type, 48),
      summary: text(raw.summary, 1400), limits: text(raw.limits, 2000), notes: text(raw.notes, 2200),
      terms: { card: choices(raw.card_required), phone: choices(raw.phone_required), commercial: choices(raw.commercial_ok) },
      expires: timestamp(raw.expires), noExpiry: raw.no_expiry === true,
      verifiedAt: timestamp(raw.verified_at), observedAt: timestamp(raw.observedAt), sourceUpdatedAt: timestamp(raw.sourceUpdatedAt),
      freshness: ["fresh", "stale", "expired", "unknown"].includes(raw.freshness) ? raw.freshness : "unknown",
      status: text(raw.status, 25), hash: text(raw.contentHash, 100),
      url: https(raw.url), sourceUrl: https(raw.source?.url), sourceName: text(raw.source?.id, 80),
    });
  }
  if (data.resources.length && !items.length) throw new Error("No recognized candidate IDs");
  return { generatedAt: timestamp(data.generatedAt), items };
}

export function createRadar(env, store) {
  const url = env.FARM_RADAR_URL ? new URL(env.FARM_RADAR_URL) : null;
  if (url) {
    const local = url.hostname === "127.0.0.1" || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+$/.test(url.hostname);
    if (url.username || url.password || url.search || url.hash || (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
      !["/resources.json", "/resource-radar/resources.json"].includes(url.pathname)) throw new Error("Invalid Radar feed URL");
  }
  const upstream = url ? cache(async () => normalizeRadar(await readJson(url)), 15 * 60_000) : null;
  return {
    async view() {
      const feed = upstream ? await upstream() : { status: "disabled", data: null };
      return { status: feed.status, generatedAt: feed.data?.generatedAt ?? null, items: feed.data?.items ?? [], queue: store.radarQueue() };
    },
    async save(body) {
      if (!radarId(body?.id) || !["acquire", "verify", "remove"].includes(body?.state))
        throw new RequestError(422, "候选资源或队列状态无效");
      if (body.state === "remove") return store.removeRadar(body.id);
      const feed = upstream ? await upstream() : null;
      const candidate = feed?.data?.items.find((item) => item.id === body.id) ?? store.getRadar(body.id)?.candidate;
      if (!candidate) throw new RequestError(404, "未找到该资源候选");
      return store.saveRadar(candidate, body.state);
    },
  };
}

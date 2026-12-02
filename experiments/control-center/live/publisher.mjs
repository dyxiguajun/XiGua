import { startPublisher } from "./collector.mjs";
import { normalizeQuota, portValue, readJson } from "./sources.mjs";

const env = process.env;
const centerPort = portValue(env.FARM_CENTER_PORT, 18774);
const progressPort = portValue(env.PROGRESS_PORT, 5180);
if (!env.FARM_COLLECTOR_TARGET) throw new Error("Collector destination required");

await startPublisher(env, async () => {
  const [dashboard, report] = await Promise.allSettled([
    readJson("http://127.0.0.1:" + centerPort + "/api/dashboard", { headers: { "X-XiGua-Farm": "v1" } }),
    readJson("http://127.0.0.1:" + progressPort + "/api/codex/usage", {
      headers: { "X-Progress-Client": "usage-v1" },
    }).then(normalizeQuota),
  ]);
  const local = dashboard.status === "fulfilled" ? dashboard.value : { sessions: [], sources: {} };
  const active = (key) => local.sources[key] ?? { status: "unavailable" };
  const quota = report.status === "fulfilled" ? [{
    accountKey: report.value.account, measurement: report.value.measurement, windows: report.value.windows,
  }] : [];
  return { sources: { codex: active("codex"), paseo: active("paseo"), progress: {
    status: quota.length ? "connected" : "unavailable",
  } }, sessions: local.sessions.filter((session) => session.source === "Codex" || session.source === "Paseo"), quota };
}, { unref: false });

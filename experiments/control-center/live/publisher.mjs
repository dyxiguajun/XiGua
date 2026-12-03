import { execFile } from "node:child_process";
import { access } from "node:fs/promises";
import { basename, delimiter, dirname, win32 } from "node:path";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import { readCodex } from "../bridge.mjs";
import { startPublisher } from "./collector.mjs";
import { normalizeQuota, portValue, readJson } from "./sources.mjs";

const env = process.env;
const centerPort = portValue(env.FARM_CENTER_PORT, 18774);
const progressPort = portValue(env.PROGRESS_PORT, 5180);
const once = process.argv.includes("--once");
if (!env.FARM_COLLECTOR_TARGET) throw new Error("Collector destination required");

async function readUsage() {
  try {
    return normalizeQuota(await readJson("http://127.0.0.1:" + progressPort + "/api/codex/usage", {
      headers: { "X-Progress-Client": "usage-v1" },
    }));
  } catch (cause) {
    if (!env.FARM_PROGRESS_AGENT_MODULE) throw cause;
    const { CodexAgent } = await import(pathToFileURL(env.FARM_PROGRESS_AGENT_MODULE));
    const agent = new CodexAgent();
    try { return normalizeQuota(await agent.usage()); }
    finally { agent.stop(); }
  }
}

async function readSessions() {
  try {
    const result = await readJson("http://127.0.0.1:" + centerPort + "/api/dashboard", {
      headers: { "X-XiGua-Farm": "v1" },
    });
    const appSources = [result.sources.codex, result.sources.paseo];
    if (appSources.some((source) => source?.status === "connected")) return result;
  } catch {
    // The standalone reader can run before the local preview starts.
  }
  const result = await readCodex();
  return { sources: { codex: { status: "connected", observedAt: new Date().toISOString() } },
    sessions: result.data.slice(0, 8).map((thread) => ({
      id: thread.id, source: "Codex", status: thread.status?.type ?? "unknown",
      project: typeof thread.cwd === "string" ? basename(win32.basename(thread.cwd)) : null,
      updatedAt: Number.isFinite(thread.updatedAt) ? new Date(thread.updatedAt * 1000).toISOString() : null,
    })) };
}

const exec = promisify(execFile);
async function locateWindowsCodex() {
  if (process.platform !== "win32") return;
  if (env.PROGRESS_CODEX_BIN && await access(env.PROGRESS_CODEX_BIN).then(() => true, () => false)) return;
  const script = "(Get-AppxPackage -Name OpenAI.Codex | Sort-Object Version -Descending | Select-Object -First 1).InstallLocation";
  const { stdout } = await exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script],
    { windowsHide: true, timeout: 6000 });
  const root = stdout.trim();
  if (!root) return;
  const binary = win32.join(root, "app", "resources", "codex.exe");
  await access(binary);
  env.PROGRESS_CODEX_BIN = binary;
  const folder = dirname(binary);
  if (!env.PATH?.split(delimiter).includes(folder)) env.PATH = folder + delimiter + (env.PATH ?? "");
}

const published = await startPublisher(env, async () => {
  await locateWindowsCodex().catch(() => {});
  const [dashboard, report] = await Promise.allSettled([readSessions(), readUsage()]);
  const local = dashboard.status === "fulfilled" ? dashboard.value : { sessions: [], sources: {} };
  const active = (key) => local.sources[key] ?? { status: "unavailable" };
  const quota = report.status === "fulfilled" ? [{
    accountKey: report.value.account, measurement: report.value.measurement, windows: report.value.windows,
  }] : [];
  return { sources: { codex: active("codex"), paseo: active("paseo"), progress: {
    status: quota.length ? "connected" : "unavailable",
  } }, sessions: local.sessions.filter((session) => session.source === "Codex" || session.source === "Paseo"), quota };
}, { unref: false, once });

if (once && !published) process.exitCode = 1;

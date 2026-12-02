import { execFile } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { readJson } from "./sources.mjs";

const exec = promisify(execFile);
const iso = (value) => new Date(value).toISOString();
const idleThresholdMs = 10 * 60_000;

export function fromActivityWatch(event, now) {
  const start = Date.parse(event?.timestamp);
  const end = start + event?.duration * 1000;
  if (!Number.isFinite(end) || !Number.isFinite(event?.duration) || event.duration < 0 ||
      end > now + 5000 || now - end > 45_000) return null;
  if (event.data?.status === "not-afk")
    return { state: "active", source: "activitywatch", observedAt: iso(Math.min(now, end)), lastActivityAt: null };
  if (event.data?.status === "afk" && now - start >= idleThresholdMs)
    return { state: "idle", source: "activitywatch", observedAt: iso(Math.min(now, end)), lastActivityAt: iso(start) };
  return null;
}

async function readActivityWatch(port) {
  const base = "http://127.0.0.1:" + port + "/api/0/buckets";
  const buckets = await readJson(base, {}, 512_000);
  const local = Object.keys(buckets).filter((id) => id.startsWith("aw-watcher-afk_") && !id.includes("-synced-from-"));
  if (local.length !== 1) return null;
  const events = await readJson(base + "/" + encodeURIComponent(local[0]) + "/events?limit=1", {}, 20_000);
  return fromActivityWatch(events[0], Date.now());
}

export async function collectUserActivity(port) {
  if (process.platform === "darwin") {
    try {
      const { stdout } = await exec("/usr/sbin/ioreg", ["-c", "IOHIDSystem", "-r", "-d", "1"],
        { timeout: 2500, maxBuffer: 500_000 });
      const ns = Number(stdout.match(/"HIDIdleTime"\s*=\s*(\d+)/)?.[1]);
      if (Number.isFinite(ns) && ns >= 0) {
        const now = Date.now();
        return { state: ns / 1e6 >= idleThresholdMs ? "idle" : "active", source: "macos-hid",
          observedAt: iso(now), lastActivityAt: iso(now - Math.min(86_400_000, Math.trunc(ns / 1e6))) };
      }
    } catch { /* ActivityWatch can still supply an AFK sample. */ }
  }
  return readActivityWatch(port ?? (process.platform === "darwin" ? 5658 : 5600)).catch(() => null);
}

async function main() {
  if (process.platform === "darwin" && await access(join(homedir(), "Library/Application Support/XiGua Presence/paused"))
    .then(() => true, () => false)) return;
  const config = JSON.parse(await readFile(process.argv[2], "utf8"));
  const target = new URL(config.endpoint);
  if (target.protocol !== "https:" || !target.hostname.endsWith(".ts.net") || target.pathname !== "/api/collector" ||
      target.username || target.password || target.search || target.hash || !/^[\da-f]{64}$/i.test(config.token))
    throw new Error("Invalid Activity collector configuration");
  target.pathname += "/activity";
  const sample = await collectUserActivity(config.activitywatchPort);
  if (!sample) return;
  await readJson(target, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + config.token },
    body: JSON.stringify({ schemaVersion: 1, ...sample }),
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(() => { console.error("AI Farm activity sample unavailable"); process.exitCode = 1; });

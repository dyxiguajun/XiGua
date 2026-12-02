import { spawn } from "node:child_process";
import { statfs } from "node:fs/promises";
import { createServer } from "node:http";
import { cpus, freemem, totalmem } from "node:os";
import { createInterface } from "node:readline";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const port = Number(process.env.FARM_BRIDGE_PORT ?? 18771);
const ttl = 60_000;
let codexCache;
let codexPending;

function cpuTimes() {
  return cpus().map(({ times }) => [times.idle, Object.values(times).reduce((a, b) => a + b, 0)])
    .reduce(([idle, total], [i, t]) => [idle + i, total + t], [0, 0]);
}

let previousCpu = cpuTimes();
function cpuUsed() {
  const [idle, total] = cpuTimes();
  const [oldIdle, oldTotal] = previousCpu;
  previousCpu = [idle, total];
  return total === oldTotal ? null : Math.round(100 * (1 - (idle - oldIdle) / (total - oldTotal)));
}

export function readCodex() {
  return new Promise((resolve, reject) => {
    const child = spawn("codex", ["app-server", "--listen", "stdio://"], {
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
    });
    let finished = false;
    const lines = createInterface({ input: child.stdout });
    const timer = setTimeout(() => finish(new Error("Codex 查询超时")), 9000);
    const send = (message) => child.stdin.write(JSON.stringify(message) + "\n");
    function finish(error, reply) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      lines.close();
      child.kill();
      if (error) reject(error);
      else resolve(reply);
    }
    child.once("error", () => finish(new Error("无法启动 Codex App Server")));
    child.once("exit", () => finish(new Error("Codex App Server 提前退出")));
    child.stdin.on("error", () => finish(new Error("Codex App Server 连接关闭")));
    lines.on("line", (line) => {
      let message;
      try { message = JSON.parse(line); } catch { return; }
      if (message.id === 1) {
        if (message.error) return finish(new Error("Codex App Server 初始化失败"));
        send({ method: "initialized" });
        send({ id: 2, method: "thread/list", params: { limit: 8 } });
      }
      if (message.id === 2) {
        if (message.error) return finish(new Error("Codex 会话列表不可用"));
        finish(null, message.result);
      }
    });
    send({ id: 1, method: "initialize", params: { clientInfo: { name: "xigua_lab", version: "0.1.0" } } });
  });
}

function summarizeCodex(reply) {
  const history = reply?.data;
  const sessions = Array.isArray(history) ? history.map(({ name, status, updatedAt }) => ({
    name: name || "未命名会话",
    status: status?.type ?? "unknown",
    updatedAt,
  })) : null;
  return { sessions, observedAt: new Date().toISOString() };
}

async function codexData() {
  if (codexCache && Date.now() - codexCache.at < ttl) return codexCache.data;
  codexPending ??= readCodex().then(summarizeCodex)
    .catch((error) => ({ sessions: null, error: error.message }))
    .then((data) => {
      codexCache = { at: Date.now(), data };
      return data;
    }).finally(() => { codexPending = undefined; });
  return codexPending;
}

async function hostData() {
  const disk = await statfs(process.cwd());
  return {
    online: true,
    cpuPercent: cpuUsed(),
    memoryPercent: Math.round(100 * (1 - freemem() / totalmem())),
    workspaceDiskPercent: disk.blocks ? Math.round(100 * (1 - disk.bavail / disk.blocks)) : null,
    observedAt: new Date().toISOString(),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) createServer(async (req, res) => {
  const host = req.headers.host;
  let code = 200;
  let data;
  try {
    if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(host)) {
      code = 403;
      data = { error: "Loopback host required" };
    } else if (req.method !== "GET") {
      code = 405;
      data = { error: "GET only" };
    } else if (req.url === "/host") data = await hostData();
    else if (req.url === "/codex") data = await codexData();
    else {
      code = 404;
      data = { error: "Unknown route" };
    }
  } catch {
    code = 503;
    data = { error: "Source unavailable" };
  }
  res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(data));
}).listen(port, "127.0.0.1", () => console.log(`Bridge: http://127.0.0.1:${port}`));

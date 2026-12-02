import { execFile, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { readFile, realpath, lstat } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { pilotArtifact, taskIdPattern } from "./backlog.mjs";
import { readJson } from "./sources.mjs";

const execute = promisify(execFile);
const digest = (text) => createHash("sha256").update(text).digest("hex");
const usageLimit = /(?:usage|rate) limit|insufficient.quota|too many requests|token.{0,16}(?:limit|exceeded)|额度已用尽/i;
const hex = /^[0-9a-f]{64}$/;

function writeJournal(path, value) {
  const staged = path + "." + process.pid;
  writeFileSync(staged, JSON.stringify(value), { mode: 0o600 });
  renameSync(staged, path);
}

function acquire(path) {
  try {
    writeFileSync(path, String(process.pid), { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const pid = Number(readFileSync(path, "utf8"));
    if (!Number.isSafeInteger(pid) || pid <= 1) throw new Error("Worker lock requires local inspection");
    try { process.kill(pid, 0); }
    catch (cause) {
      if (cause.code !== "ESRCH") throw cause;
      unlinkSync(path);
      return acquire(path);
    }
    throw new Error("A local pilot worker is already running");
  }
  return () => unlinkSync(path);
}

function readableJournal(path) {
  try { return JSON.parse(readFileSync(path, "utf8")); }
  catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

function hasRollout(home, sessionId) {
  if (!taskIdPattern.test(sessionId ?? "")) return false;
  const epoch = sessionId[14] === "7" ? Number.parseInt(sessionId.replaceAll("-", "").slice(0, 12), 16) : Date.now();
  for (const offset of [-86_400_000, 0, 86_400_000]) {
    const day = new Date(epoch + offset).toISOString().slice(0, 10).split("-");
    const directory = join(home, "sessions", ...day);
    try {
      const report = readdirSync(directory).find((name) => name.endsWith(sessionId + ".jsonl"));
      if (report && statSync(join(directory, report)).size > 0) return true;
    } catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  return false;
}

function scopedPath(root, name) {
  const path = resolve(root, name);
  if (!path.startsWith(root + sep)) throw new Error("Workspace outside approved root");
  return path;
}

async function verifiedPool(config) {
  const auth = JSON.parse(await readFile(join(config.codexHome, "auth.json"), "utf8"));
  if (auth.OPENAI_API_KEY || !auth.tokens || (auth.auth_mode && auth.auth_mode !== "chatgpt"))
    throw new Error("Pilot requires an existing ChatGPT subscription instance");
  const { CodexAgent } = await import(pathToFileURL(config.collectorModule).href);
  const agent = new CodexAgent({ home: config.codexHome, refreshToken: false });
  try {
    const usage = await agent.usage();
    if (!hex.test(usage?.account?.key ?? "")) throw new Error("Codex account binding unavailable");
    const groups = Object.values(usage.limits.rateLimitsByLimitId ?? { default: usage.limits.rateLimits });
    if (groups.some((group) => group?.credits?.hasCredits === true || group?.credits?.unlimited === true))
      throw new Error("Pilot excludes pools with separate paid credits");
    return digest(usage.account.key).slice(0, 14);
  } finally { agent.stop(); }
}

function childEnvironment(config) {
  return {
    HOME: process.env.HOME, TMPDIR: process.env.TMPDIR ?? "/tmp", LANG: "en_US.UTF-8",
    PATH: "/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin", CODEX_HOME: config.codexHome,
  };
}

function codexArguments(config, worktree) {
  const args = ["-a", "never", "-s", "workspace-write", "-C", worktree,
    "-c", "model_provider=\"openai\"", "-c", "sandbox_workspace_write.network_access=false",
    "-c", "shell_environment_policy.inherit=\"none\"", "--disable", "plugins", "--disable", "hooks"];
  for (const name of config.mcpServers) args.push("-c", "mcp_servers." + name + ".enabled=false");
  return args;
}

async function checkRuntime(config, repo) {
  const args = [...codexArguments(config, repo), "mcp", "list", "--json"];
  const { stdout } = await execute(config.codex, args, { cwd: repo, env: childEnvironment(config),
    timeout: 5000, maxBuffer: 100_000 });
  const servers = JSON.parse(stdout);
  if (!Array.isArray(servers) || servers.some((server) => server.enabled !== false))
    throw new Error("The isolated runtime still has an enabled MCP server");
}

async function runCodex(config, worktree, grant, journal, checkpoint, save) {
  const args = [...codexArguments(config, worktree), "exec"];
  if (grant.resumeSession) args.push("resume");
  args.push("--json");
  if (grant.resumeSession) args.push(grant.resumeSession);
  args.push("-");
  const child = spawn(config.codex, args, { cwd: worktree, env: childEnvironment(config),
    detached: true, stdio: ["pipe", "pipe", "pipe"] });
  let reason = null;
  let threadId = grant.resumeSession;
  let busy;
  let killTimer;
  const stop = (why) => {
    reason ??= why;
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
    try { process.kill(-child.pid, "SIGTERM"); } catch { /* already exited */ }
    killTimer ??= setTimeout(() => {
      try { process.kill(-child.pid, "SIGKILL"); } catch { /* already exited */ }
    }, 2500);
  };
  const interrupt = () => stop("operator_stop");
  process.on("SIGTERM", interrupt);
  process.on("SIGINT", interrupt);
  const persistThread = () => {
    if (threadId && !journal.sessionId && hasRollout(config.codexHome, threadId)) {
      journal.sessionId = threadId;
      save();
    }
  };
  const send = () => {
    try { persistThread(); } catch { stop("process_exit"); }
    busy ??= checkpoint(journal.sessionId).then((state) => {
      if (state.stop) stop("operator_stop");
    }).catch(() => stop("network")).finally(() => { busy = null; });
    return busy;
  };
  const heartbeat = setInterval(send, 7000);
  const deadline = setTimeout(() => stop("timeout"), Math.max(1, Date.parse(grant.lease.deadlineAt) - Date.now() - 1000));
  const diagnostics = [];
  const stderr = createInterface({ input: child.stderr });
  const diagnostic = (text) => {
    if (typeof text !== "string" || diagnostics.length >= 6) return;
    diagnostics.push(text.replace(/(?:Bearer [^\s]+|(?:sk|acs)[-_][A-Za-z0-9_-]{12,})/gi, "[redacted]").slice(0, 240));
  };
  stderr.on("line", (line) => { if (/error|failed|invalid|untrusted|denied|sandbox/i.test(line)) diagnostic(line); });
  const events = createInterface({ input: child.stdout });
  events.on("line", (line) => {
    try {
      const event = JSON.parse(line);
      if (event.type === "thread.started" && taskIdPattern.test(event.thread_id)) {
        if (journal.sessionId && event.thread_id !== journal.sessionId) { stop("process_exit"); return; }
        threadId = event.thread_id;
        void send();
      }
      if (event.type === "turn.started" || event.type === "item.completed") {
        const hadSession = Boolean(journal.sessionId);
        persistThread();
        if (!hadSession && journal.sessionId) void send();
      }
      if (event.type === "error" || event.type === "turn.failed") {
        const text = event.message ?? event.error?.message;
        diagnostic(text);
        if (usageLimit.test(String(text ?? ""))) stop("provider_limit");
      }
    } catch { stop("process_exit"); }
  });
  child.on("error", () => { reason ??= "process_exit"; });
  child.stdin.on("error", () => { reason ??= "process_exit"; });
  child.stdin.end(grant.resumeSession
    ? "Resume the same authorized task in this isolated worktree. " + grant.spec.instructions
    : grant.spec.instructions);
  const code = await new Promise((done) => child.once("close", done));
  clearInterval(heartbeat);
  clearTimeout(deadline);
  clearTimeout(killTimer);
  if (busy) await busy;
  persistThread();
  if (code !== 0 && diagnostics.length) {
    journal.diagnostics = diagnostics;
    save();
  }
  process.off("SIGTERM", interrupt);
  process.off("SIGINT", interrupt);
  return reason ?? (code === 0 ? null : "process_exit");
}

async function verify(worktree, revision) {
  const head = await execute("/usr/bin/git", ["rev-parse", "HEAD"], { cwd: worktree, timeout: 3000 });
  if (head.stdout.trim() !== revision) return false;
  const { stdout } = await execute("/usr/bin/git", ["status", "--porcelain=v1", "-uall"], { cwd: worktree, timeout: 3000 });
  if (stdout.trim() !== "?? RESULT.md") return false;
  const file = join(worktree, "RESULT.md");
  const stats = await lstat(file);
  return stats.isFile() && stats.size === Buffer.byteLength(pilotArtifact) && await readFile(file, "utf8") === pilotArtifact;
}

export async function requestGrant(claim, refresh, waitForStart, { now = Date.now, pause = delay } = {}) {
  const expiresAt = now() + 10 * 60_000;
  while (true) {
    try { return await claim(); }
    catch (error) {
      if (error.message !== "HTTP 409") {
        if (/^HTTP 4/.test(error.message)) throw error;
        await pause(500);
        return claim();
      }
      if (!waitForStart || now() >= expiresAt) throw error;
      await pause(12_000);
      await refresh();
    }
  }
}

export async function workerMain(configPath, taskId, { reportOnly = false, waitForStart = false } = {}) {
  const config = JSON.parse(await readFile(configPath, "utf8"));
  const url = new URL(config.origin);
  if (url.protocol !== "https:" || !url.hostname.endsWith(".ts.net") || url.origin !== config.origin ||
      !hex.test(config.token) || !taskIdPattern.test(taskId ?? "") ||
      ![config.codexHome, config.collectorModule, config.codex, config.root, config.repository].every(isAbsolute) ||
      taskId !== config.allowedTaskId || !Array.isArray(config.mcpServers) ||
      config.mcpServers.some((name) => typeof name !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(name)) ||
      !/^[0-9a-f]{40}$/.test(config.baseRevision))
    throw new Error("Local Worker configuration or task binding invalid");
  const root = await realpath(config.root);
  const repo = await realpath(config.repository);
  if (!repo.startsWith(root + sep)) throw new Error("Pilot Git repository outside approved root");
  mkdirSync(join(root, "worktrees"), { recursive: true, mode: 0o700 });
  const free = acquire(join(root, "worker.lock"));
  try {
    const call = (action, value) => readJson(new URL("/api/worker/" + action, url), {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + config.token },
      body: JSON.stringify(value),
    });
    const path = scopedPath(root, taskId + ".json");
    const journal = readableJournal(path) ?? {};
    const save = () => writeJournal(path, journal);
    await checkRuntime(config, repo);
    const localPool = await verifiedPool(config);
    if (localPool !== config.poolId) throw new Error("Local Codex instance no longer matches the approved pool");
    const heartbeat = (state) => call("heartbeat", { taskId, poolId: localPool, modelTier: "standard", state });
    await heartbeat("idle");
    if (reportOnly) return;
    if (journal.undelivered) {
      try { await call("finish", journal.undelivered); }
      catch { throw new Error("Unresolved prior execution; reconcile its receipt before running"); }
      delete journal.undelivered;
      save();
    }
    const requestId = randomUUID();
    const grant = await requestGrant(() => call("claim", { taskId, requestId }), async () => {
      if (await verifiedPool(config) !== localPool) throw new Error("The approved subscription binding changed while waiting");
      await heartbeat("idle");
    }, waitForStart);
    const leaseId = grant.lease.id;
    const spec = grant.spec;
    const checkpoint = (sessionId) => call("checkpoint", { taskId, leaseId, sessionId });
    let reason = null;
    let verified = false;
    try {
      if (spec.project !== "ai-farm-pilot" || spec.deviceId !== "mac" || spec.poolId !== config.poolId ||
          spec.modelTier !== "standard" || spec.maxCostUsd !== 0 || !spec.tools.includes("write-worktree") ||
          digest(spec.instructions) !== config.instructionsHash) throw new Error("Unexpected task grant");
      const worktree = scopedPath(root, "worktrees/" + taskId);
      if (grant.resumeSession) {
        if (journal.sessionId !== grant.resumeSession || await realpath(worktree) !== worktree ||
            !hasRollout(config.codexHome, grant.resumeSession)) {
          reason = "session_missing";
          throw new Error("Resume requires the same durable session and worktree");
        }
      } else {
        if (journal.sessionId || journal.starting) throw new Error("Previous runtime cannot be silently repeated");
        await execute("/usr/bin/git", ["-C", repo, "worktree", "add", "--detach", worktree, config.baseRevision],
          { timeout: 5000, maxBuffer: 50_000 });
      }
      journal.starting = true;
      save();
      if ((await checkpoint(journal.sessionId)).stop) throw new Error("Lease stopped before launch");
      await heartbeat("active");
      reason = await runCodex(config, worktree, grant, journal, checkpoint, save);
      if (!reason) verified = await verify(worktree, config.baseRevision);
    } catch {
      reason ??= "workspace_check";
    }
    journal.undelivered = { taskId, leaseId, sessionId: journal.sessionId,
      outcome: reason ? "interrupted" : "finished", reason, verified, artifact: verified ? pilotArtifact : null };
    save();
    await call("finish", journal.undelivered);
    delete journal.undelivered;
    save();
    await heartbeat("idle");
    console.log(verified ? "Pilot artifact verified and submitted." : "Pilot stopped; consult the task history.");
  } finally { free(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  workerMain(process.argv[2], process.argv[3], {
    reportOnly: process.argv[4] === "--report-only", waitForStart: process.argv[4] === "--wait-for-start",
  }).catch((error) => {
    console.error(error.message.startsWith("HTTP ") ? "Private Worker request rejected: " + error.message : error.message);
    process.exitCode = 1;
  });

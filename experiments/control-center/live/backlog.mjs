import { createHash, randomUUID } from "node:crypto";

export const pilotArtifact = "AI Farm execution pilot verified.\n";
const leaseLengthMs = 45_000;
export const taskIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const tiers = ["standard", "advanced"];
const priorities = ["urgent", "normal", "low", "burn"];
const slug = /^[a-z0-9][a-z0-9_.-]{0,63}$/;
const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const instructionHash = (text) => createHash("sha256").update(text.trim().split(/\s+/u).join(" ")).digest("hex").slice(0, 16);
const expires = (task, now) => task.lease && Date.parse(task.lease.expiresAt) <= now;

export function createBacklog(db, RequestError, now = Date.now) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS backlog_task (id TEXT PRIMARY KEY, document TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS backlog_event (
      seq INTEGER PRIMARY KEY, task TEXT NOT NULL, at TEXT NOT NULL, actor TEXT NOT NULL,
      action TEXT NOT NULL, detail TEXT
    );
    CREATE INDEX IF NOT EXISTS backlog_event_task ON backlog_event(task,seq);
  `);
  const get = db.prepare("SELECT document FROM backlog_task WHERE id=?");
  const all = db.prepare("SELECT document FROM backlog_task ORDER BY rowid DESC");
  const insert = db.prepare("INSERT INTO backlog_task VALUES (?,?)");
  const update = db.prepare("UPDATE backlog_task SET document=? WHERE id=?");
  const addEvent = db.prepare("INSERT INTO backlog_event(task,at,actor,action,detail) VALUES (?,?,?,?,?)");
  const events = db.prepare("SELECT at,actor,action,detail FROM backlog_event WHERE task=? ORDER BY seq DESC LIMIT 100");
  const stamp = () => new Date(now()).toISOString();
  const fail = (code, message) => { throw new RequestError(code, message); };
  const requireState = (task, states) => {
    if (!states.includes(task.state)) fail(409, "任务状态已变更，请刷新");
  };
  const fetch = (id) => {
    const row = get.get(id);
    if (!row) fail(404, "找不到任务");
    return JSON.parse(row.document);
  };
  const commit = (run) => {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = run();
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  };
  const record = (task, actor, action, detail = null) => {
    addEvent.run(task.id, stamp(), actor, action, detail === null ? null : JSON.stringify(detail));
  };
  const snapshots = () => all.all().map(({ document }) => JSON.parse(document));
  const pending = (task) => task.spec.dependsOn.filter((id) => !fetch(id).acceptedAt);
  const liveStart = (task) => task.startRequestedAt && now() - Date.parse(task.startRequestedAt) < 600_000;
  const project = (task) => ({
    ...task, startRequestedAt: liveStart(task) ? task.startRequestedAt : null, execution: task.execution && Object.fromEntries(Object.entries(task.execution)
      .filter(([key]) => key !== "finishedLease")),
    lease: task.lease && { worker: task.lease.worker, expiresAt: task.lease.expiresAt },
    state: expires(task, now()) ? "interrupted" : task.state, blockedBy: pending(task),
  });

  function fields(body) {
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const instructions = typeof body?.instructions === "string" ? body.instructions.trim() : "";
    const project = body?.project;
    const priority = body?.priority ?? "normal";
    const modelTier = body?.modelTier ?? "standard";
    const deviceId = body?.deviceId ?? null;
    const poolId = body?.poolId ?? null;
    const dependsOn = body?.dependsOn ?? [];
    const tools = body?.tools ?? [];
    const authorizationScope = typeof body?.authorizationScope === "string" ? body.authorizationScope.trim() : "";
    const acceptance = typeof body?.acceptance === "string" ? body.acceptance.trim() : "";
    const estimatedUsagePercent = body?.estimatedUsagePercent ?? null;
    const maxCostUsd = body?.maxCostUsd ?? 0;
    const recovery = body?.recovery ?? "manual";
    const notBefore = body?.notBefore ?? null;
    const durationSeconds = body?.durationSeconds ?? 300;
    if (!title || title.length > 120 || !instructions || instructions.length > 12_000 || !slug.test(project ?? "") ||
        !priorities.includes(priority) || !tiers.includes(modelTier) ||
        (deviceId !== null && !["mac", "windows"].includes(deviceId)) ||
        (poolId !== null && (typeof poolId !== "string" || !/^[0-9a-f]{14}$/.test(poolId))) ||
        !Array.isArray(dependsOn) || dependsOn.length > 12 || dependsOn.some((id) => !taskIdPattern.test(id)) ||
        !Array.isArray(tools) || tools.length > 8 || tools.some((tool) => !["git", "write-worktree"].includes(tool)) ||
        !authorizationScope || authorizationScope.length > 1000 || !acceptance || acceptance.length > 2000 ||
        (estimatedUsagePercent !== null && (!Number.isFinite(estimatedUsagePercent) || estimatedUsagePercent <= 0 || estimatedUsagePercent > 100)) ||
        !Number.isFinite(maxCostUsd) || maxCostUsd < 0 || maxCostUsd > 100 ||
        !["manual", "same-session"].includes(recovery) || (notBefore !== null && !Number.isFinite(Date.parse(notBefore))) ||
        !Number.isInteger(durationSeconds) || durationSeconds < 30 || durationSeconds > 600)
      fail(422, "请核对任务说明、项目、额度、授权范围及验收条件");
    return { title, instructions, project, priority, deviceId, poolId, modelTier, dependsOn: [...new Set(dependsOn)],
      tools: [...new Set(tools)], authorizationScope, acceptance, estimatedUsagePercent, maxCostUsd,
      recovery, interruptible: body.interruptible !== false, durationSeconds,
      notBefore: notBefore === null ? null : new Date(notBefore).toISOString() };
  }

  function verifyDependencies(id, dependencies) {
    const queue = [...dependencies];
    const visited = new Set();
    while (queue.length) {
      const dependency = queue.pop();
      if (dependency === id) fail(422, "任务依赖会形成循环");
      if (visited.has(dependency)) continue;
      visited.add(dependency);
      queue.push(...fetch(dependency).spec.dependsOn);
    }
  }

  function save(task, action, actor, detail) {
    task.revision++;
    task.updatedAt = stamp();
    update.run(JSON.stringify(task), task.id);
    record(task, actor, action, detail);
    return project(task);
  }

  return {
    list({ includeArchived = false } = {}) {
      return snapshots().filter((task) => includeArchived || task.state !== "archived").map(project);
    },
    policyTasks() {
      const observedAt = stamp();
      return snapshots().filter((task) => task.state !== "archived" || task.acceptedAt)
        .map((raw) => {
          const task = project(raw);
          const { spec } = task;
          return { id: task.id, state: task.state === "ready" ? "pending" : task.state,
            authorized: Boolean(task.authorization) || Boolean(task.acceptedAt),
            observedAt, createdAt: task.createdAt, blockedBy: task.blockedBy, claimedBy: task.lease?.worker,
            budgetRemaining: spec.maxCostUsd, manualWhenActive: Boolean(task.startRequestedAt && task.manualWhenActive), instructionHash: instructionHash(spec.instructions),
            project: spec.project, priority: spec.priority, poolId: spec.poolId, deviceId: spec.deviceId,
            tools: spec.tools, maxCostUsd: spec.maxCostUsd,
            modelTier: spec.modelTier, notBefore: spec.notBefore, estimatedUsagePercent: spec.estimatedUsagePercent };
        });
    },
    get(id) {
      return { ...project(fetch(id)), history: events.all(id).map(({ detail, ...event }) => ({
        ...event, detail: detail ? JSON.parse(detail) : null,
      })) };
    },
    create(body, actor) {
      const spec = fields(body);
      const id = body.requestId ?? randomUUID();
      if (typeof id !== "string" || !taskIdPattern.test(id)) fail(422, "请求 ID 无效");
      return commit(() => {
        const existing = get.get(id);
        if (existing) {
          const task = JSON.parse(existing.document);
          if (task.createdBy !== actor || digest(task.spec) !== digest(spec)) fail(409, "请求 ID 已被使用");
          return project(task);
        }
        verifyDependencies(id, spec.dependsOn);
        const task = { id, spec, state: "draft", revision: 1,
          createdAt: stamp(), updatedAt: stamp(), createdBy: actor, authorization: null, lease: null, execution: null, handoff: null };
        insert.run(task.id, JSON.stringify(task));
        record(task, actor, "created");
        return project(task);
      });
    },
    existingGrant(id, requestId, worker) {
      const task = fetch(id);
      if (task.lease?.worker === worker.id && task.lease?.requestId === requestId &&
          task.state === "running" && !expires(task, now()))
        return { lease: task.lease, spec: task.spec, resumeSession: task.lease.resumeSession };
      return null;
    },
    claim(id, revision, requestId, worker) {
      return commit(() => {
        const task = fetch(id);
        requireState(task, ["ready"]);
        if (task.revision !== revision || !liveStart(task) || !task.authorization ||
            task.authorization.specHash !== digest(task.spec) || pending(task).length ||
            (task.handoff && task.handoff.worker !== worker.id)) fail(409, "任务授权、依赖或接手者已变更");
        if (snapshots().some((other) => other.id !== task.id && other.lease &&
            (other.lease.worker === worker.id || other.spec.poolId === task.spec.poolId)))
          fail(409, "已有执行租约，需先处理运行或中断事项");
        if (task.spec.recovery === "same-session" && task.execution?.sessionId && task.execution.worker !== worker.id)
          fail(409, "原会话只可在原 Worker 恢复");
        const attempt = (task.execution?.attempt ?? 0) + 1;
        const resumeSession = task.spec.recovery === "same-session" ? task.execution?.sessionId ?? null : null;
        const deadlineAt = new Date(now() + task.spec.durationSeconds * 1000).toISOString();
        task.lease = { worker: worker.id, requestId, id: randomUUID(), resumeSession, deadlineAt,
          expiresAt: new Date(Math.min(Date.parse(deadlineAt), now() + leaseLengthMs)).toISOString() };
        task.execution = { attempt, worker: worker.id, sessionId: resumeSession, verification: null, artifact: null };
        task.state = "running";
        save(task, "claim", worker.id, { attempt, resumed: Boolean(resumeSession) });
        return { lease: task.lease, spec: task.spec, resumeSession };
      });
    },
    workerCheckpoint(id, leaseId, worker, body) {
      return commit(() => {
        const task = fetch(id);
        if (task.lease?.id !== leaseId || task.lease.worker !== worker.id || expires(task, now()))
          fail(409, "执行租约已失效");
        if (task.state === "pausing") return { stop: true };
        requireState(task, ["running"]);
        if (body.sessionId != null) {
          if (!taskIdPattern.test(body.sessionId) || (task.execution.sessionId && body.sessionId !== task.execution.sessionId))
            fail(409, "会话 checkpoint 与租约不匹配");
          if (!task.execution.sessionId) {
            task.execution.sessionId = body.sessionId;
            record(task, worker.id, "session_checkpoint");
          }
        }
        if (Date.parse(task.lease.deadlineAt) <= now()) return { stop: true };
        task.lease.expiresAt = new Date(Math.min(Date.parse(task.lease.deadlineAt), now() + leaseLengthMs)).toISOString();
        update.run(JSON.stringify(task), id);
        return { stop: false, expiresAt: task.lease.expiresAt };
      });
    },
    workerFinish(id, leaseId, worker, body) {
      return commit(() => {
        const task = fetch(id);
        if (task.execution?.finishedLease === leaseId && task.execution.worker === worker.id) return project(task);
        if (task.lease?.id !== leaseId || task.lease.worker !== worker.id ||
            (expires(task, now()) && body.outcome === "finished"))
          fail(409, "执行租约已失效");
        if (!["finished", "interrupted"].includes(body.outcome)) fail(422, "未知的退出状态");
        if (body.sessionId != null && (!taskIdPattern.test(body.sessionId) ||
            (task.execution.sessionId && task.execution.sessionId !== body.sessionId)))
          fail(409, "会话结果与租约不匹配");
        const pass = task.state === "running" && body.outcome === "finished" &&
          (task.execution.sessionId || body.sessionId) && body.artifact === pilotArtifact && body.verified === true;
        task.state = task.state === "pausing" ? "paused" : body.outcome === "finished" ? "review" : "interrupted";
        task.authorization = null;
        task.startRequestedAt = null;
        task.lease = null;
        const reason = ["provider_limit", "network", "timeout", "operator_stop", "process_exit", "workspace_check", "session_missing"].includes(body.reason)
          ? body.reason : null;
        task.execution = { ...task.execution, sessionId: task.execution.sessionId || body.sessionId || null,
          finishedLease: leaseId, verification: pass ? "pass" : "fail",
          artifact: body.artifact === pilotArtifact ? body.artifact : null, reason, finishedAt: stamp() };
        return save(task, task.state === "review" ? "submitted" : "interrupted", worker.id, { reason, verified: Boolean(pass) });
      });
    },
    action(id, action, body, actor) {
      return commit(() => {
        const task = fetch(id);
        if (body?.revision !== task.revision) fail(409, "任务已更新，请刷新后重新操作");
        const interrupted = expires(task, now());
        const effective = interrupted ? "interrupted" : task.state;
        let detail;
        switch (action) {
          case "edit": {
            requireState(task, ["draft", "paused", "ready"]);
            if (liveStart(task) || task.lease || task.execution?.sessionId)
              fail(409, "请暂停启动请求，已建会话的任务需要保留原规格");
            const updated = fields(body);
            verifyDependencies(id, updated.dependsOn);
            task.spec = updated;
            task.state = "draft";
            task.authorization = null;
            task.startRequestedAt = null;
            break;
          }
          case "authorize":
            requireState(task, ["draft", "ready"]);
            if (body.confirm !== true) fail(422, "请确认当前任务的指令与授权范围");
            task.authorization = { actor, at: stamp(), specHash: digest(task.spec), id: randomUUID() };
            task.state = "ready";
            task.startRequestedAt = null;
            break;
          case "start":
            requireState(task, ["ready"]);
            if (body.confirm !== true || !task.authorization || !task.spec.deviceId || !task.spec.poolId)
              fail(422, "需确认具体任务并指定设备与额度池");
            if (pending(task).length) fail(409, "依赖任务尚未通过验收");
            task.startRequestedAt = stamp();
            task.manualWhenActive = body.allowWhileActive === true;
            break;
          case "pause":
            if (!["draft", "ready", "running", "interrupted"].includes(effective))
              fail(409, "任务当前无法暂停");
            if (effective === "running" && !task.spec.interruptible) fail(409, "该任务只允许在运行结束后暂停");
            task.state = effective === "running" ? "pausing" : "paused";
            task.authorization = null;
            task.startRequestedAt = null;
            if (interrupted) task.lease = null;
            break;
          case "resume":
          case "handoff":
            if (!["paused", "interrupted", "ready"].includes(effective)) fail(409, "请先停止正在运行的任务");
            if (action === "handoff") {
              const next = typeof body.worker === "string" ? body.worker.trim() : "";
              const note = typeof body.note === "string" ? body.note.trim() : "";
              if (!slug.test(next) || note.length > 1500) fail(422, "请填写接手者及交接说明");
              task.handoff = { worker: next, note, at: stamp() };
              detail = task.handoff;
            }
            task.lease = null;
            task.state = "draft";
            task.authorization = null;
            task.startRequestedAt = null;
            break;
          case "accept":
          case "reject": {
            requireState(task, ["review"]);
            const note = typeof body.note === "string" ? body.note.trim() : "";
            if (action === "accept" && task.execution?.verification !== "pass") fail(409, "确定性检查未通过");
            if (note.length > 1500) fail(422, "验收记录过长");
            task.state = action === "accept" ? "accepted" : "paused";
            if (action === "accept") task.acceptedAt = stamp();
            if (action === "reject") task.execution = null;
            detail = { note };
            break;
          }
          case "archive":
            requireState(task, ["draft", "paused", "accepted"]);
            task.state = "archived";
            task.authorization = null;
            break;
          default:
            fail(404, "不支持此任务操作");
        }
        return save(task, action, actor, detail);
      });
    },
  };
}

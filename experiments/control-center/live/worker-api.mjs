import { createHash, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { taskIdPattern } from "./backlog.mjs";
import { RequestError } from "./store.mjs";

const hash = (value) => createHash("sha256").update(value).digest();
const poolPattern = /^[0-9a-f]{14}$/;
const worker = { id: "mac-pilot", deviceId: "mac", project: "ai-farm-pilot" };
const heartbeatKey = "worker/" + worker.id;
const leaseTtl = 90_000;

export function matchesWorker(task, binding) {
  return Boolean(binding && task.id === binding.taskId && task.project === worker.project && task.deviceId === worker.deviceId &&
    task.poolId === binding.poolId && task.modelTier === binding.modelTier &&
    task.tools.includes("write-worktree") && task.maxCostUsd === 0);
}

export async function createWorkerApi(keyDirectory, store, evaluate, now = Date.now) {
  let expected;
  if (keyDirectory) {
    try {
      const secret = (await readFile(join(keyDirectory, "execution-mac.token"), "utf8")).trim();
      if (!/^[0-9a-f]{64}$/.test(secret)) throw new Error("Invalid execution Worker key");
      expected = hash("Bearer " + secret);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }

  const status = () => {
    if (!expected) return null;
    const sample = store.collectorSnapshot(heartbeatKey);
    return sample && now() - Date.parse(sample.observedAt) < leaseTtl ? sample : null;
  };
  const same = (token) => expected && typeof token === "string" && timingSafeEqual(expected, hash(token));

  return {
    enabled: Boolean(expected),
    status,
    authorize(auth) {
      if (!same(auth)) throw new RequestError(401, "Worker 未授权");
    },
    async handle(action, body) {
      if (action === "heartbeat") {
        if (typeof body?.taskId !== "string" || !taskIdPattern.test(body.taskId) ||
            !poolPattern.test(body?.poolId ?? "") || !["standard", "advanced"].includes(body?.modelTier) ||
            !["idle", "active"].includes(body?.state))
          throw new RequestError(422, "Worker 活动或额度池无效");
        const binding = { ...worker, taskId: body.taskId, poolId: body.poolId, modelTier: body.modelTier, state: body.state,
          scope: "managed-worker", observedAt: new Date(now()).toISOString() };
        store.saveCollectorSnapshot(heartbeatKey, binding);
        return { ok: true };
      }
      const id = body?.taskId;
      if (typeof id !== "string" || !taskIdPattern.test(id)) throw new RequestError(422, "任务 ID 无效");
      if (action === "claim") {
        if (typeof body.requestId !== "string" || !taskIdPattern.test(body.requestId)) throw new RequestError(422, "领取请求 ID 无效");
        const task = store.backlog.get(id);
        if (["accepted", "archived"].includes(task.state)) throw new RequestError(410, "该任务已关闭");
        const binding = status();
        if (binding?.state !== "idle" || !matchesWorker({ id, ...task.spec }, binding))
          throw new RequestError(409, "Worker 的项目、模型能力或额度池与任务不匹配");
        const grant = store.backlog.existingGrant(id, body.requestId, worker);
        if (grant) return grant;
        if (!task.startRequestedAt || !task.authorization)
          throw new RequestError(409, "等待网页授权和启动此任务");
        const result = await evaluate();
        const suggestion = result.recommendations.find((item) => item.id === id);
        if (suggestion?.decision !== "allow")
          throw new RequestError(409, "策略暂缓此任务 · " + (suggestion?.reasons.join(", ") || "missing_decision"));
        return store.backlog.claim(id, task.revision, body.requestId, worker);
      }
      if (typeof body.leaseId !== "string" || !taskIdPattern.test(body.leaseId)) throw new RequestError(422, "执行租约无效");
      if (action === "checkpoint") return store.backlog.workerCheckpoint(id, body.leaseId, worker, body);
      if (action === "finish") return store.backlog.workerFinish(id, body.leaseId, worker, body);
      throw new RequestError(404, "Worker 接口不存在");
    },
  };
}

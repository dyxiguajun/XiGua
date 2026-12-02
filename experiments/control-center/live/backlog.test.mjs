import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createBacklog } from "./backlog.mjs";
import { RequestError } from "./store.mjs";
import { requestGrant } from "./pilot-worker.mjs";
import { fromActivityWatch } from "./report-user-activity.mjs";

const spec = { title: "检查隔离仓库", instructions: "在隔离项目中更新说明", project: "ai-farm-pilot",
  acceptance: "文件符合要求", authorizationScope: "仅该项目的独立 Worktree" };

test("backlog retries, authorization revisions, dependencies and durable history", () => {
  const db = new DatabaseSync(":memory:");
  try {
    const b = createBacklog(db, RequestError);
    const actor = "operator";
    const body = { ...spec, requestId: "5de26051-51bb-4fbf-8c21-5098a5732584" };
    const task = b.create(body, actor);
    assert.equal(b.create(body, actor).id, task.id);
    assert.equal(b.list().length, 1);
    assert.throws(() => b.create({ ...body, instructions: "changed" }, actor), { status: 409 });
    assert.throws(() => b.action(task.id, "authorize", { revision: 1 }, actor), { status: 422 });
    assert.equal(b.action(task.id, "authorize", { revision: 1, confirm: true }, actor).state, "ready");
    assert.throws(() => b.action(task.id, "pause", { revision: 1 }, actor), { status: 409 });
    const second = b.create({ ...spec, dependsOn: [task.id, task.id] }, actor);
    assert.deepEqual(second.blockedBy, [task.id]);
    assert.throws(() => b.action(task.id, "accept", { revision: 2 }, actor), { status: 409 });
    assert.equal(b.action(task.id, "pause", { revision: 2 }, actor).authorization, null);
    assert.equal(b.action(task.id, "resume", { revision: 3 }, actor).state, "draft");
    assert.equal(b.action(task.id, "archive", { revision: 4 }, actor).state, "archived");
    assert.equal(b.list().length, 1);
    assert.deepEqual(b.get(task.id).history.map((event) => event.action), ["archive", "resume", "pause", "authorize", "created"]);
    assert.equal(b.policyTasks()[0].instructions, undefined);
  } finally { db.close(); }
});

test("editing prevents circular dependencies and invalidates the prior grant", () => {
  const db = new DatabaseSync(":memory:");
  try {
    const b = createBacklog(db, RequestError);
    const first = b.create(spec, "owner");
    const second = b.create({ ...spec, dependsOn: [first.id] }, "owner");
    const granted = b.action(first.id, "authorize", { revision: first.revision, confirm: true }, "owner");
    assert.throws(() => b.action(first.id, "edit", { ...spec, revision: granted.revision, dependsOn: [second.id] }, "owner"),
      { status: 422 });
    assert.ok(b.get(first.id).authorization);
    const edited = b.action(first.id, "edit", { ...spec, revision: granted.revision, priority: "urgent" }, "owner");
    assert.equal(edited.state, "draft");
    assert.equal(edited.authorization, null);
    assert.equal(edited.spec.priority, "urgent");
  } finally { db.close(); }
});

test("ActivityWatch projection exposes a coarse, fresh AFK state", () => {
  const now = Date.parse("2026-12-02T12:00:00Z");
  const event = { timestamp: "2026-12-02T11:47:00Z", duration: 780,
    data: { status: "afk", privateWindow: "sensitive" } };
  const result = fromActivityWatch(event, now);
  assert.equal(result.state, "idle");
  assert.equal(result.privateWindow, undefined);
  assert.equal(fromActivityWatch({ ...event, duration: 730 }, now), null);
});

test("pilot execution fence, checkpoints, operator interruption and same-session recovery", () => {
  const db = new DatabaseSync(":memory:");
  try {
    let now = Date.parse("2026-12-02T11:50:00Z");
    const b = createBacklog(db, RequestError, () => now);
    const mac = { id: "mac-pilot" };
    const stranger = { id: "other-pilot" };
    const sessionId = "824d4668-2eb3-41f0-a309-8aae2baa9524";
    const draft = b.create({ ...spec, recovery: "same-session", deviceId: "mac", poolId: "0123456789abcd" }, "owner");
    const ready = b.action(draft.id, "authorize", { revision: draft.revision, confirm: true }, "owner");
    assert.throws(() => b.claim(draft.id, ready.revision, "r1", mac), { status: 409 });
    const started = b.action(draft.id, "start", { revision: ready.revision, confirm: true, allowWhileActive: true }, "owner");
    const grant = b.claim(draft.id, started.revision, "r1", mac);
    assert.equal(b.existingGrant(draft.id, "r1", mac).lease.id, grant.lease.id);
    assert.equal(b.existingGrant(draft.id, "r1", stranger), null);
    assert.throws(() => b.claim(draft.id, started.revision, "race", stranger), { status: 409 });
    assert.throws(() => b.workerCheckpoint(draft.id, grant.lease.id, stranger, { sessionId }), { status: 409 });
    assert.equal(b.workerCheckpoint(draft.id, grant.lease.id, mac, { sessionId }).stop, false);
    const running = b.get(draft.id);
    assert.equal(running.lease.id, undefined);
    b.action(draft.id, "pause", { revision: running.revision }, "owner");
    assert.equal(b.workerCheckpoint(draft.id, grant.lease.id, mac, {}).stop, true);
    const interrupted = b.workerFinish(draft.id, grant.lease.id, mac, { outcome: "interrupted", reason: "operator_stop", sessionId });
    assert.equal(interrupted.state, "paused");
    assert.equal(b.workerFinish(draft.id, grant.lease.id, mac, { outcome: "interrupted" }).revision, interrupted.revision);
    const reset = b.action(draft.id, "resume", { revision: interrupted.revision }, "owner");
    const authorized = b.action(draft.id, "authorize", { revision: reset.revision, confirm: true }, "owner");
    const requested = b.action(draft.id, "start", { revision: authorized.revision, confirm: true }, "owner");
    assert.throws(() => b.claim(draft.id, requested.revision, "r2", stranger), { status: 409 });
    const resumed = b.claim(draft.id, requested.revision, "r2", mac);
    assert.equal(resumed.resumeSession, sessionId);
    assert.notEqual(resumed.lease.id, grant.lease.id);
    now += 46_000;
    assert.equal(b.get(draft.id).state, "interrupted");
    assert.throws(() => b.workerFinish(draft.id, resumed.lease.id, mac, { outcome: "finished" }), { status: 409 });
  } finally { db.close(); }
});

test("local readiness polling is opt-in and waits for an explicitly authorized grant", async () => {
  let claims = 0;
  let probes = 0;
  let time = 0;
  const claim = async () => {
    if (++claims < 3) throw new Error("HTTP 409");
    return { lease: "authorized" };
  };
  const refresh = async () => { probes++; };
  await assert.rejects(requestGrant(claim, refresh, false), { message: "HTTP 409" });
  assert.equal(probes, 0);
  const result = await requestGrant(claim, refresh, true, {
    now: () => time, pause: async (interval) => { time += interval; },
  });
  assert.deepEqual(result, { lease: "authorized" });
  assert.equal(probes, 1);
  await assert.rejects(requestGrant(async () => { throw new Error("HTTP 401"); }, refresh, true), { message: "HTTP 401" });
});

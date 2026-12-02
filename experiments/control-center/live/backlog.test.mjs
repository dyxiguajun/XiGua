import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { createBacklog } from "./backlog.mjs";
import { RequestError } from "./store.mjs";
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

test("ActivityWatch projection exposes a coarse, fresh AFK state", () => {
  const now = Date.parse("2026-12-02T12:00:00Z");
  const event = { timestamp: "2026-12-02T11:47:00Z", duration: 780,
    data: { status: "afk", privateWindow: "sensitive" } };
  const result = fromActivityWatch(event, now);
  assert.equal(result.state, "idle");
  assert.equal(result.privateWindow, undefined);
  assert.equal(fromActivityWatch({ ...event, duration: 730 }, now), null);
});

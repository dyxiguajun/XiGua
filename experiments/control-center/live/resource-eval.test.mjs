import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { assessReply, assessmentPlan, runAssessment } from "./resource-eval.mjs";

test("deterministic capability assertions reject an error inside HTTP success", () => {
  assert.deepEqual(assessReply("chat", "text-pong", { error: { message: "not billed" },
    choices: [{ message: { content: "PONG" } }] }), { pass: false, reason: "protocol_error" });
  assert.equal(assessReply("responses", "structured-json", { status: "incomplete", output: [] }).pass, false);
  assert.equal(assessReply("messages", "tool-shape", { content: [
    { type: "tool_use", name: "check_sum", input: { total: 12, unexpected: true } },
  ] }).pass, false);
  const input = { model: "fixture", acknowledgeCost: true, requestLimit: 1, maxCostUsd: 0 };
  const resource = { model: "fixture", models: ["fixture"], billing: "prepaid", authorizationScope: "local fixture", protocol: "messages" };
  assert.throws(() => assessmentPlan(input, resource), { status: 409 });
  assert.throws(() => assessmentPlan({ ...input, protocol: "messages" }, { ...resource, billing: "metered" }), { status: 409 });
});

test("Chat Completions, Responses and Messages use controlled one-shot requests", async () => {
  const attempts = [];
  const server = createServer(async (request, reply) => {
    const parts = [];
    for await (const part of request) parts.push(part);
    const body = JSON.parse(Buffer.concat(parts));
    attempts.push([request.url, body]);
    const data = {
      "/v1/chat/completions": { model: "claimed-a", choices: [{ message: { content: "PONG" } }],
        usage: { prompt_tokens: 5, completion_tokens: 1 } },
      "/v1/responses": { status: "completed", model: "claimed-b", output: [{ type: "message",
        content: [{ type: "output_text", text: '{"total":12,"verified":true}' }] }] },
      "/v1/messages": { type: "message", model: "claimed-c", content: [{ type: "tool_use", name: "check_sum", input: { total: 12 } }] },
    };
    reply.end(JSON.stringify(data[request.url]));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const env = { FARM_GATEWAY_PORT: String(server.address().port) };
    const values = await Promise.all([["chat", "text-pong"], ["responses", "structured-json"], ["messages", "tool-shape"]]
      .map(([protocol, suite]) => runAssessment(env, { model: "fixture", protocol, suite })));
    assert.deepEqual(values.map((v) => [v.outcome, v.identity]), Array(3).fill(["pass", "unverified"]));
    assert.equal(values[0].reportedModel, "claimed-a");
    assert.deepEqual(values[0].tokens, { input: 5, output: 1 });
    assert.deepEqual(attempts.map(([path]) => path).sort(), ["/v1/chat/completions", "/v1/messages", "/v1/responses"]);
    assert.ok(attempts.every(([, body]) => body.stream === false && (body.max_tokens ?? body.max_output_tokens) <= 64));
    assert.equal(attempts.find(([path]) => path === "/v1/responses")[1].store, false);
  } finally { server.close(); }
});

import { gatewayRequest } from "./sources.mjs";
import { RequestError } from "./store.mjs";

export const evalProtocols = ["chat", "responses", "messages"];
export const evalSuites = ["text-pong", "structured-json", "tool-shape"];
const route = { chat: "/v1/chat/completions", responses: "/v1/responses", messages: "/v1/messages" };
const prompt = {
  "text-pong": "Reply with exactly the word PONG.",
  "structured-json": 'Return only this JSON object without Markdown: {"verified":true,"total":12}.',
  "tool-shape": 'Call the test tool check_sum exactly once with total=12. Do not include any other text.',
};
const parameters = { type: "object", properties: { total: { type: "integer" } }, required: ["total"], additionalProperties: false };
const toolName = "check_sum";
const maxTokens = 64;

function makeRequest(protocol, model, suite) {
  const messages = [{ role: "user", content: prompt[suite] }];
  const tool = { name: toolName, description: "Record the fixed synthetic total", parameters };
  const tools = suite === "tool-shape";
  if (protocol === "responses") return {
    model, input: messages, max_output_tokens: maxTokens, stream: false, store: false,
    ...(tools ? { tools: [{ type: "function", ...tool }], tool_choice: { type: "function", name: toolName } } : {}),
  };
  if (protocol === "messages") return {
    model, messages, max_tokens: maxTokens, stream: false,
    ...(tools ? { tools: [{ name: toolName, description: tool.description, input_schema: parameters }],
      tool_choice: { type: "tool", name: toolName } } : {}),
  };
  return {
    model, messages, max_tokens: suite === "text-pong" ? 16 : maxTokens, stream: false,
    ...(tools ? { tools: [{ type: "function", function: tool }], tool_choice: { type: "function", function: { name: toolName } } } : {}),
  };
}

function output(protocol, reply) {
  if (reply?.error || reply?.type === "error") return null;
  if (protocol === "chat") {
    const message = reply?.choices?.[0]?.message;
    if (!message || (message.tool_calls != null && !Array.isArray(message.tool_calls))) return null;
    return { text: message.content, calls: (message.tool_calls ?? []).map((call) => call?.function) };
  }
  if (protocol === "messages") {
    if (!Array.isArray(reply?.content)) return null;
    return {
      text: reply.content.filter((part) => part.type === "text").map((part) => part.text).join(""),
      calls: reply.content.filter((part) => part.type === "tool_use").map((part) => ({ name: part.name, arguments: part.input })),
    };
  }
  if (!Array.isArray(reply?.output) || reply.status !== "completed") return null;
  return {
    text: reply.output.filter((item) => item.type === "message").flatMap((message) => message.content ?? [])
      .filter((part) => part.type === "output_text").map((part) => part.text).join(""),
    calls: reply.output.filter((item) => item.type === "function_call"),
  };
}

export function assessReply(protocol, suite, reply) {
  const envelope = output(protocol, reply);
  if (!envelope) return { pass: false, reason: "protocol_error" };
  const text = typeof envelope.text === "string" ? envelope.text.trim() : "";
  let pass = false;
  try {
    if (suite === "text-pong") pass = text === "PONG" && !envelope.calls.length;
    else if (suite === "structured-json") {
      const parsed = JSON.parse(text);
      pass = Boolean(parsed && Object.keys(parsed).length === 2 && parsed.verified === true &&
        parsed.total === 12 && !envelope.calls.length);
    } else if (suite === "tool-shape") {
      const call = envelope.calls[0];
      const args = typeof call?.arguments === "string" ? JSON.parse(call.arguments) : call?.arguments;
      pass = Boolean(!text && envelope.calls.length === 1 && call?.name === toolName &&
        args && Object.keys(args).length === 1 && args.total === 12);
    }
  } catch { /* failed assertion */ }
  return { pass, reason: pass ? "assertion_passed" : "assertion_failed" };
}

export function assessmentPlan(body, resource) {
  const protocol = body?.protocol ?? "chat";
  const suite = body?.suite ?? "text-pong";
  if (!evalProtocols.includes(protocol) || !evalSuites.includes(suite) || body?.acknowledgeCost !== true ||
      body?.requestLimit !== 1 || body?.maxCostUsd !== 0)
    throw new RequestError(422, "请确认协议、测试项、单次请求与零额外费用预算");
  if (resource.billing !== "prepaid" || !resource.authorizationScope)
    throw new RequestError(409, "该资源尚未确认预付或零额外费用及其授权范围");
  if (resource.protocol && resource.protocol !== "auto" && resource.protocol !== protocol)
    throw new RequestError(409, "所选协议不在本资源的登记范围");
  if (!resource.models.includes(body.model))
    throw new RequestError(409, "所选模型未在近期网关目录中出现");
  return { model: body.model, protocol, suite };
}

export async function runAssessment(env, { model, protocol, suite }) {
  const at = new Date().toISOString();
  const started = performance.now();
  try {
    const reply = await gatewayRequest(env, route[protocol], makeRequest(protocol, model, suite));
    const result = assessReply(protocol, suite, reply);
    const reportedModel = typeof reply?.model === "string" ? reply.model.slice(0, 120) : null;
    const usage = reply?.usage;
    const tokens = {
      input: usage?.input_tokens ?? usage?.prompt_tokens,
      output: usage?.output_tokens ?? usage?.completion_tokens,
    };
    for (const key of Object.keys(tokens)) if (!Number.isSafeInteger(tokens[key]) || tokens[key] < 0) tokens[key] = null;
    return { at, model, protocol, type: suite, outcome: result.pass ? "pass" : "failed", reason: result.reason,
      reportedModel, identity: "unverified", requests: 1, incrementalCostLimitUsd: 0, tokens,
      latencyMs: Math.round(performance.now() - started) };
  } catch {
    return { at, model, protocol, type: suite, outcome: "failed", reason: "gateway_error",
      reportedModel: null, identity: "unverified", requests: 1, incrementalCostLimitUsd: 0,
      latencyMs: Math.round(performance.now() - started) };
  }
}

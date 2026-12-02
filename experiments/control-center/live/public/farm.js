import { radarUI } from "./radar-ui.js";
import { quotaShadowUI } from "./quota-shadow-ui.js";
import { backlogUI } from "./backlog-ui.js";

const get = (id) => document.getElementById(id);
const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
};
const line = (text) => el("p", text, "empty");
const sourceLabels = { connected: "已连接", stale: "上次快照", unavailable: "暂不可用", disabled: "未配置", ready: "待导入" };
const sessionLabels = { active: "运行中", running: "运行中", idle: "空闲", notLoaded: "历史记录", error: "异常",
  systemError: "异常", loading: "载入中", closed: "已关闭", unknown: "未知" };
const kindLabels = { api: "API", subscription: "订阅", trial: "免费资源或试用", license: "软件许可", compute: "算力" };
const resourceLabels = { pending: "已获取", active: "已激活", paused: "已停用", retired: "已退役" };
const healthLabels = { unchecked: "未检查", listed: "已取得模型列表", empty: "模型列表为空", unavailable: "网关不可用" };
const verificationLabels = { stale: "待来源刷新", historical: "历史资料", partial: "部分核实", unverified: "待核实", declared: "登记日期" };
const fmtDate = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" });
const fmtSample = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "short", day: "numeric",
  hour: "2-digit", minute: "2-digit", second: "2-digit", timeZoneName: "short" });
const fmtDay = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" });
const fmtNumber = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });
const dateTime = (value) => value ? fmtDate.format(new Date(value)) : "未知";
const percent = (n) => fmtNumber.format(n) + "%";
const active = (session) => ["running", "active"].includes(session.status);
const tag = (state, good) => el("span", state, "state" + (good ? " good" : ""));
let snapshot;
let loading;
let notice;
let catalogRequest = 0;
let clockOffset = 0;

async function request(path, body) {
  const options = { headers: { "X-XiGua-Farm": "v1" } };
  if (body !== undefined) {
    options.method = "POST";
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  const response = await fetch(path, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "请求失败");
  return result;
}

function note(text) {
  notice = text;
  renderSources();
}

function renderSources() {
  if (!snapshot) {
    get("connection").textContent = notice || "正在连接本机数据源…";
    return;
  }
  const sources = [["Codex", "codex"], ["Paseo", "paseo"], ["额度", "progress"], ["Vikunja", "vikunja"]];
  sources.push(["Windows", "windows"], ["macOS", "mac"]);
  const summary = sources.filter(([, key]) => snapshot.sources[key] && snapshot.sources[key].status !== "disabled")
    .map(([name, key]) => name + " " + sourceLabels[snapshot.sources[key].status]).join(" · ");
  get("connection").textContent = notice ? notice + "　·　" + summary : summary;
}

function renderView() {
  const key = location.hash.slice(1);
  const selected = ["overview", "timeline", "energy", "backlog"].includes(key) ? key : "overview";
  for (const view of document.querySelectorAll(".view")) view.hidden = view.id !== selected;
  if (selected === "energy") {
    void radar.load().catch((error) => note(error.message));
    void shadow.load();
  }
  if (selected === "backlog") void backlog.load();
  for (const link of document.querySelectorAll("[data-view]")) {
    if (link.dataset.view === selected) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}

function renderDevices() {
  const devices = snapshot.devices ?? [];
  get("device-section").hidden = !devices.length;
  get("devices").replaceChildren(...devices.map((device) => {
    const card = el("article", null, "quota-card device-card");
    card.dataset.device = device.id;
    card.dataset.sampledAt = device.sampledAt ?? "";
    card.dataset.staleAfter = device.staleAfterSeconds;
    const heading = el("div", null, "section-title");
    const badge = el("span", null, "state");
    badge.dataset.freshness = "";
    heading.append(el("h3", device.label), badge);
    const sample = el("p", null, "details");
    if (device.sampledAt) {
      const time = el("time", fmtSample.format(new Date(device.sampledAt)));
      time.dateTime = device.sampledAt;
      const age = el("span");
      age.dataset.sampleAge = "";
      sample.append("最后成功采样 ", time, " · ", age);
    } else sample.textContent = "尚未收到成功采样";
    card.append(heading, sample, el("p", "每 " + device.intervalSeconds + " 秒上报 · " +
      fmtNumber.format(device.staleAfterSeconds / 60) + " 分钟后过期", "meta"));
    return card;
  }));
}

function tickDevices() {
  for (const card of get("devices").children) {
    const badge = card.querySelector("[data-freshness]");
    const seconds = Math.max(0, Math.floor((Date.now() + clockOffset - Date.parse(card.dataset.sampledAt)) / 1000));
    const stale = seconds >= Number(card.dataset.staleAfter);
    const label = !card.dataset.sampledAt ? "等待采样" : stale ? "数据已过期" : "数据新鲜";
    if (badge.textContent !== label) {
      badge.textContent = label;
      badge.classList.toggle("stale", stale);
      badge.classList.toggle("good", label === "数据新鲜");
    }
    const age = card.querySelector("[data-sample-age]");
    if (age) {
      const units = [[Math.floor(seconds / 86400), " 天 "], [Math.floor(seconds / 3600) % 24, " 小时 "],
        [Math.floor(seconds / 60) % 60, " 分 "], [seconds % 60, " 秒前"]];
      age.textContent = units.filter(([amount, unit]) => amount || unit === " 秒前").map(([amount, unit]) => amount + unit).join("");
    }
  }
}

function quotaTrend(samples, intervalSeconds) {
  const unique = new Map();
  for (const point of samples) {
    const at = Date.parse(point.at);
    if (Number.isFinite(at) && Number.isFinite(point.used) && point.used >= 0 && point.used <= 100) {
      unique.set(at, { at, used: point.used, resetsAt: point.resetsAt });
    }
  }
  const points = [...unique.values()].sort((a, b) => a.at - b.at).slice(-48);
  if (points.length < 2) return el('p', '累计两次采样后显示趋势', 'meta');
  const start = points[0].at;
  const last = points.at(-1);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 320 54');
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '54');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `已用额度趋势，最近 ${points.length} 次真实采样，当前 ${last.used}%`);
  svg.dataset.lastSample = new Date(last.at).toISOString();
  const path = document.createElementNS(ns, 'path');
  const commands = [];
  for (const [index, point] of points.entries()) {
    const x = 2 + 316 * (point.at - start) / (last.at - start);
    const y = 52 - .50 * point.used;
    const previous = points[index - 1];
    const gap = !previous || point.at - previous.at > intervalSeconds * 3000 || point.resetsAt !== previous.resetsAt;
    commands.push(gap ? `M ${x} ${y}` : `H ${x} V ${y}`);
    const dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('cx', x); dot.setAttribute('cy', y);
    dot.setAttribute('r', point === last ? '2' : '1'); dot.setAttribute('fill', 'currentColor');
    svg.append(dot);
  }
  path.setAttribute('d', commands.join(' ')); path.setAttribute('fill','none');
  path.setAttribute('stroke','currentColor'); path.setAttribute('stroke-width','1.5');
  svg.prepend(path);
  return svg;
}

function quotaCard(window, expanded) {
  const remaining = 100 - window.used;
  const title = window.minutes ? window.group + " · " + (window.minutes % 60 ? window.minutes + " 分钟" : window.minutes / 60 + " 小时") : window.group;
  const card = el("article", null, "quota-card");
  const provenance = window.device ? el("p", window.device + (window.stale ? " · 已过期，保留上次读数" : "") + " · 采样 " + fmtSample.format(new Date(window.measurement)), "meta") : null;
  const meter = el("meter");
  meter.min = 0;
  meter.max = 100;
  meter.value = remaining;
  meter.setAttribute("aria-label", title + "剩余额度");
  const details = el("p", null, "details");
  if (window.resetsAt) {
    const time = el("time");
    time.dateTime = window.resetsAt;
    time.dataset.countdown = "";
    details.append("重置于 " + dateTime(window.resetsAt) + " · ", time);
  } else details.textContent = "重置时间未知";
  card.append(el("h3", title));
  if (provenance) card.append(provenance);
  card.append(el("strong", percent(remaining) + " 剩余", "quota-value"), meter, details);
  if (window.history.length) {
    const list = el("ul", null, "history");
    window.history.slice().reverse().forEach((point) => {
      const cycle = point.resetsAt !== window.resetsAt ? " · 先前窗口" : "";
      list.append(el("li", dateTime(point.at) + " · 已用 " + percent(point.used) + cycle));
    });
    const history = el("details");
    history.dataset.window = window.id;
    history.open = expanded.has(window.id);
    history.append(el("summary", "本机历史采样（" + window.history.length + "）"), list);
    const cadence = snapshot.devices?.find(device => device.id === window.device)?.intervalSeconds ?? 60;
    card.append(quotaTrend(window.history, cadence), history);
  }
  return card;
}

function tick() {
  tickDevices();
  for (const time of document.querySelectorAll("time[data-countdown]")) {
    const s = Math.ceil((Date.parse(time.dateTime) - Date.now()) / 1000);
    if (s <= 0) {
      time.textContent = "等待来源更新";
      continue;
    }
    const days = Math.floor(s / 86400);
    time.textContent = [days ? days + " 天 " : "", Math.floor(s / 3600) % 24 + " 时 ",
      Math.floor(s / 60) % 60 + " 分 ", s % 60 + " 秒"].join("");
  }
}

function renderSessions() {
  if (!snapshot) return;
  const filter = get("session-filter").value;
  const data = snapshot.sessions.filter((entry) => filter === "all" || (filter === "running") === active(entry));
  const container = get("sessions");
  if (!data.length) {
    container.replaceChildren(line(filter === "running" ? "当前数据源未报告运行中的会话。" : "没有匹配的会话。"));
    return;
  }
  const table = el("table");
  const head = table.createTHead().insertRow();
  for (const label of ["会话", "状态", "设备 / 项目", "最近更新"]) {
    const cell = el("th", label);
    cell.scope = "col";
    head.append(cell);
  }
  const body = table.createTBody();
  for (const session of data) {
    const row = body.insertRow();
    const label = row.insertCell();
    label.append(el("strong", session.name), el("div", session.source === session.provider ? session.provider : session.source + " · " + session.provider, "meta"));
    const status = row.insertCell();
    status.append(tag(sessionLabels[session.status] ?? session.status, active(session)));
    row.insertCell().textContent = session.device + " / " + session.project;
    row.insertCell().textContent = dateTime(session.updatedAt);
  }
  container.replaceChildren(table);
}

function calendarDay(value, timezone) {
  if (!timezone) return fmtDay.format(value);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(value);
}

function renderEvents() {
  if (!snapshot) return;
  const now = new Date();
  const range = get("event-filter").value;
  const through = new Date(now);
  through.setDate(now.getDate() + Number(range));
  const events = snapshot.events.filter((event) => {
    if (range === "all") return true;
    if (event.at) return range === "past" ? Date.parse(event.at) < now : Date.parse(event.at) >= now && Date.parse(event.at) <= through;
    const today = calendarDay(now, event.timezone);
    return range === "past" ? event.day < today : event.day >= today && event.day <= calendarDay(through, event.timezone);
  });
  events.sort((a, b) => (a.day || a.at).localeCompare(b.day || b.at));
  get("events").replaceChildren(...(events.length ? events.map((event) => {
    const row = el("article", null, "event");
    const copy = el("div");
    copy.append(el("h3", event.title), el("p", [event.kind, event.source, verificationLabels[event.verification]].filter(Boolean).join(" · "), "meta"));
    const time = el("time", event.day || dateTime(event.at));
    time.dateTime = event.day || event.at;
    if (event.timezone) time.title = event.timezone;
    row.append(copy, time);
    return row;
  }) : [line("此范围内没有时间事件。")]));
  get("timeline-state").textContent = "Progress " + sourceLabels[snapshot.sources.lifecycle.status] +
    " · Vikunja " + sourceLabels[snapshot.sources.vikunja.status] + " · 导入文件提供事项计划，处理历史在 Progress 查看";
  get("import").disabled = snapshot.sources.lifecycle.status === "disabled";
}

function actionButton(label, handler) {
  const button = el("button", label);
  button.type = "button";
  button.addEventListener("click", async () => {
    button.disabled = true;
    try { await handler(); }
    catch (error) { note(error.message); }
    finally { button.disabled = false; }
  });
  return button;
}

async function showCatalog(provider) {
  const panel = get("catalog-panel");
  panel.hidden = false;
  const catalog = get("catalog");
  catalog.replaceChildren(line("正在查询 Models.dev…"));
  const id = ++catalogRequest;
  panel.scrollIntoView({ block: "nearest" });
  try {
    const result = await request("/api/catalog?provider=" + encodeURIComponent(provider));
    if (catalogRequest !== id) return;
    if (!result.provider) {
      catalog.replaceChildren(line("Models.dev 没有此供应商标识。"));
      return;
    }
    const list = el("ul");
    result.models.forEach((model) => list.append(el("li", (model.name || model.id) + " · " + model.id +
      (model.tools ? " · 目录标注支持工具" : ""))));
    catalog.replaceChildren(el("h3", result.provider), el("p", "Models.dev " + (result.stale ? "缓存目录" : "公开目录") +
      " · 这些是供应商目录声明，实际能力待验证。", "meta"), list);
  } catch (error) {
    if (catalogRequest === id) catalog.replaceChildren(line(error.message));
  }
}

function setRegistration(candidate) {
  const form = get("register");
  form.elements.radarId.value = candidate?.id ?? "";
  form.elements.acquired.checked = false;
  form.elements.acquired.required = Boolean(candidate);
  get("radar-registration").hidden = !candidate;
  if (!candidate) return;
  get("radar-origin").textContent = "来自候选目录 · " + candidate.name + "。到期日请按实际取得的资源填写。";
  form.elements.name.value = candidate.name;
  form.elements.provider.value = candidate.provider.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);
  form.elements.kind.value = ({ "llm-api": "api", "cloud-compute": "compute", license: "license" })[candidate.category] ?? "subscription";
  form.elements.expires.value = "";
  form.elements.connection.value = "record";
  form.elements.authorized.checked = false;
  form.elements.protocol.value = "auto";
  form.elements.billing.value = "unknown";
  form.elements.authorizationScope.value = "";
  form.elements.quotaNote.value = "";
  get("gateway-field").hidden = form.elements.kind.value !== "api";
  form.elements.name.focus();
}

const backlog = backlogUI({ get, el, request, dateTime });
const shadow = quotaShadowUI({ get, el, request, dateTime, percent, tag });

const radar = radarUI({ get, el, line, request, actionButton, note,
  registered: () => snapshot?.resources ?? [], prepareRegistration: setRegistration });

const protocolNames = { auto: "协议待识别", chat: "Chat Completions", responses: "Responses", messages: "Messages" };
const suiteNames = { "text-pong": "文本调用", "structured-json": "结构化 JSON", "tool-shape": "工具调用格式" };
const billingNames = { unknown: "费用待确认", prepaid: "预付或无额外费用", metered: "按量计费" };

function capabilityForm(resource) {
  const form = el("form");
  const model = el("select");
  for (const name of resource.models) {
    const option = el("option", name);
    option.value = name;
    model.add(option);
  }
  const modelLabel = el("label", "验证模型");
  modelLabel.append(model);
  const protocol = el("select");
  for (const name of resource.protocol && resource.protocol !== "auto" ? [resource.protocol] : ["chat", "responses", "messages"])
    protocol.add(new Option(protocolNames[name], name));
  const protocolLabel = el("label", "调用协议");
  protocolLabel.append(protocol);
  const suite = el("select");
  for (const [name, text] of Object.entries(suiteNames)) suite.add(new Option(text, name));
  const suiteLabel = el("label", "验证能力");
  suiteLabel.append(suite);
  const confirmation = el("input");
  confirmation.type = "checkbox";
  confirmation.required = true;
  const label = el("label", null, "checkbox");
  label.append(confirmation, "允许 1 次请求，额外费用上限 0 美元，可能消耗已授权额度");
  const submit = el("button", "运行一次能力鉴定");
  submit.type = "submit";
  form.append(modelLabel, protocolLabel, suiteLabel, label, submit);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    submit.disabled = true;
    try {
      const result = await request("/api/resources/" + resource.id + "/capability", {
        model: model.value, protocol: protocol.value, suite: suite.value, acknowledgeCost: confirmation.checked, requestLimit: 1, maxCostUsd: 0,
      });
      await refresh();
      renderResources();
      note(result.capability.outcome === "pass" ? "本次能力鉴定通过。" : "本次能力鉴定未通过。");
    } catch (error) { note(error.message); }
    finally { submit.disabled = false; }
  });
  return form;
}

function revalidationForm(resource, run) {
  const form = el("form");
  const period = el("input");
  period.type = "date";
  period.value = resource.expires ?? "";
  const periodLabel = el("label", "新的到期日期");
  periodLabel.append(period);
  const billing = el("select");
  for (const [value, name] of Object.entries(billingNames)) billing.add(new Option(name, value));
  billing.value = resource.billing ?? "unknown";
  const billingLabel = el("label", "费用方式");
  billingLabel.append(billing);
  const scope = el("input");
  scope.value = resource.authorizationScope ?? "";
  scope.maxLength = 600;
  const scopeLabel = el("label", "使用授权范围");
  scopeLabel.append(scope);
  const confirm = el("input");
  confirm.type = "checkbox";
  confirm.required = true;
  const check = el("label", "确认有效期、费用和授权");
  check.prepend(confirm);
  const submit = el("button", "恢复并重新验证");
  submit.type = "submit";
  form.append(periodLabel, billingLabel, scopeLabel, check, submit);
  form.onsubmit = async (event) => {
    event.preventDefault();
    submit.disabled = true;
    try { await run("revalidate", { confirm: confirm.checked, expires: period.value, billing: billing.value, authorizationScope: scope.value }); }
    catch (error) { note(error.message); }
    finally { submit.disabled = false; }
  };
  return form;
}

function renderResources() {
  const container = get("resources");
  if (!snapshot.resources.length) container.replaceChildren(line("还没有登记资源。"));
  else container.replaceChildren(...snapshot.resources.map((resource) => {
    const item = el("article", null, "resource");
    const header = el("div", null, "section-title");
    header.append(el("h3", resource.name), tag(resource.expired ? "已到期" : resourceLabels[resource.status], resource.status === "active" && !resource.expired));
    const info = [kindLabels[resource.kind], resource.provider, resource.expires ? resource.expires + " 到期" : null];
    if (resource.radarId) info.push("来自 Radar");
    if (resource.kind === "api") info.push(resource.verified ? "已验证模型发现" : healthLabels[resource.health]);
    if (resource.callable) info.push("文本实际可调用");
    if (resource.kind === "api") info.push(protocolNames[resource.protocol ?? "auto"], billingNames[resource.billing ?? "unknown"]);
    item.append(header, el("p", info.filter(Boolean).join(" · "), "meta"));
    if (resource.quotaNote) item.append(el("p", "额度 · " + resource.quotaNote, "details"));
    if (resource.authorizationScope) item.append(el("p", "授权 · " + resource.authorizationScope, "details"));
    if (resource.observedProtocols?.length) item.append(el("p", "已识别协议 · " +
      resource.observedProtocols.map((value) => protocolNames[value] ?? value).join("、"), "meta"));
    if (resource.checkedAt) item.append(el("p", "最近检查 " + dateTime(resource.checkedAt), "meta"));
    if (resource.models.length) item.append(el("p", "网关报告（渠道归属未核验） " + resource.models.join("、"), "details"));
    const toolbar = el("div", null, "status-tools");
    const run = async (action, data = {}) => {
      await request("/api/resources/" + resource.id + "/" + action, data);
      await refresh();
      renderResources();
      note(action === "probe" ? "模型列表检查完成。" : "资源状态已更新。");
    };
    toolbar.append(actionButton("目录", () => showCatalog(resource.provider)));
    if (resource.connection === "gateway" && !["paused", "retired"].includes(resource.status) && !resource.expired && snapshot.gatewayConfigured)
      toolbar.append(actionButton("检查模型列表", () => run("probe")));
    if (resource.status === "pending" && !resource.expired) toolbar.append(actionButton("标记启用", () => run("activate")));
    if (resource.status === "active" && !resource.expired) toolbar.append(actionButton("停用", () => run("pause")));
    if (resource.status !== "retired") toolbar.append(actionButton("退役", () => run("retire")));
    item.append(toolbar);
    const recheck = el("details");
    recheck.append(el("summary", "更新授权与重新验证"), revalidationForm(resource, run));
    item.append(recheck);
    for (const evidence of resource.evidence ?? []) item.append(el("p",
      (suiteNames[evidence.type] ?? "能力实测") + " · " + evidence.model + " · " +
      (evidence.outcome === "pass" ? "通过" : "未通过") + " · " + dateTime(evidence.at) +
      (evidence.reportedModel ? " · 响应声明 " + evidence.reportedModel + "（身份未核验）" : ""), "meta"));
    if (snapshot.gatewayEvaluationEnabled && resource.connection === "gateway" && resource.status === "active" && resource.verified &&
        resource.billing === "prepaid" && resource.authorizationScope) item.append(capabilityForm(resource));
    return item;
  }));
  get("gateway-state").textContent = snapshot.gatewayConfigured ? "本地网关已配置" : "本地网关未配置";
  get("register").elements.connection.options[1].disabled = !snapshot.gatewayConfigured;
}

async function refresh() {
  if (loading) return loading;
  get("refresh").disabled = true;
  loading = (async () => {
    try {
      if (location.hash === "#energy") void shadow.load();
      if (location.hash === "#backlog" && !get("backlog-items").contains(document.activeElement)) void backlog.load();
      snapshot = await request("/api/dashboard");
      clockOffset = Number.isFinite(snapshot.serverTime) ? snapshot.serverTime - Date.now() : 0;
      renderSources();
      renderDevices();
      const counts = [[snapshot.sessions.filter(active).length, "运行中"], [snapshot.sessions.length, "已读取会话"],
        [snapshot.resources.filter((r) => r.status === "active").length, "已启用资源"]];
      get("metrics").replaceChildren(...counts.map(([value, label]) => {
        const metric = el("div", null, "metric");
        metric.append(el("strong", value), el("span", label));
        return metric;
      }));
      get("quota-at").textContent = snapshot.quotaObservedAt ? "采样 " + dateTime(snapshot.quotaObservedAt) : "";
      const expanded = new Set([...document.querySelectorAll("#quota details[open]")].map((node) => node.dataset.window));
      get("quota").replaceChildren(...(snapshot.windows.length ? snapshot.windows.map((window) => quotaCard(window, expanded)) :
        [line("当前没有可用额度。请检查已授权设备的采集状态。") ]));
      renderSessions();
      renderEvents();
      if (!get("resources").contains(document.activeElement)) renderResources();
      tick();
    } catch (error) {
      note(error.message);
    } finally {
      loading = null;
      get("refresh").disabled = false;
    }
  })();
  return loading;
}

get("register").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const body = Object.fromEntries(new FormData(form));
  body.authorized = form.elements.authorized.checked;
  if (body.radarId) body.acquired = form.elements.acquired.checked;
  else delete body.radarId;
  const submit = form.querySelector("button");
  submit.disabled = true;
  try {
    await request("/api/resources", body);
    form.reset();
    setRegistration(null);
    get("gateway-field").hidden = false;
    await refresh();
    radar.render();
    note("已记录取得的资源。");
  } catch (error) { note(error.message); }
  finally { submit.disabled = false; }
});
get("radar-detach").addEventListener("click", () => setRegistration(null));
get("register").elements.kind.addEventListener("change", (event) => {
  get("gateway-field").hidden = event.target.value !== "api";
});
get("import").addEventListener("click", () => get("progress-file").click());
get("progress-file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 512_000) throw new Error("文件太大。");
    const result = await request("/api/progress/import", JSON.parse(await file.text()));
    await refresh();
    note("已读取 " + result.count + " 项 Progress 事项。");
  } catch (error) { note(error.message); }
  finally { event.target.value = ""; }
});
get("close-catalog").addEventListener("click", () => {
  ++catalogRequest;
  get("catalog-panel").hidden = true;
});
get("refresh").addEventListener("click", () => { notice = null; void refresh(); });
get("session-filter").addEventListener("change", renderSessions);
get("event-filter").addEventListener("change", renderEvents);
window.addEventListener("hashchange", renderView);
renderView();
void refresh();
setInterval(() => { if (!document.hidden) void refresh(); }, 30_000);
setInterval(tick, 1000);

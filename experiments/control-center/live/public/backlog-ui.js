import { reasons } from "./quota-shadow-ui.js";

const states = { draft: "草稿", ready: "已授权", running: "执行中", pausing: "正在暂停",
  paused: "已暂停", interrupted: "已中断", review: "待验收", accepted: "已验收", archived: "已归档" };
const events = { created: "创建", edit: "修改规格", start: "请求启动", session_checkpoint: "保存会话", authorize: "授权", pause: "暂停", resume: "准备恢复", handoff: "交接",
  accept: "通过验收", reject: "退回", archive: "归档", claim: "领取", submitted: "提交成果", interrupted: "执行中断" };
const decisions = { allow: "建议派发", wait: "等待", reserve: "保留额度", reject: "拒绝派发" };

export function backlogUI({ get, el, request, dateTime }) {
  const form = get("backlog-form");
  const message = (text) => { get("backlog-status").textContent = text; };
  let pending;
  let requestId = crypto.randomUUID();
  let editing = null;
  const submit = form.querySelector("button[type=submit]");
  const reset = () => {
    editing = null;
    requestId = crypto.randomUUID();
    form.reset();
    get("backlog-cancel-edit").hidden = true;
    submit.textContent = "保存草稿";
  };
  const edit = (task) => {
    editing = { id: task.id, revision: task.revision };
    for (const [key, value] of Object.entries(task.spec)) {
      const field = form.elements[key];
      if (field && !["dependsOn", "notBefore", "interruptible"].includes(key))
        field.value = value ?? "";
    }
    form.elements.dependsOn.value = task.spec.dependsOn.join(", ");
    form.elements.interruptible.checked = task.spec.interruptible;
    form.elements.write.checked = task.spec.tools.includes("write-worktree");
    if (task.spec.notBefore) {
      const time = new Date(task.spec.notBefore);
      form.elements.notBefore.value = new Date(time.getTime() - time.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
    } else form.elements.notBefore.value = "";
    get("backlog-cancel-edit").hidden = false;
    submit.textContent = "保存规格";
    form.elements.title.focus();
  };

  function card(task, suggestion, executionEnabled) {
    const item = el("article", null, "quota-card");
    const heading = el("div", null, "section-title");
    heading.append(el("h3", task.spec.title), el("span", states[task.state] ?? task.state, "state"));
    item.append(heading, el("p", task.spec.project + " · " + task.id, "meta"));
    if (suggestion) item.append(el("p", decisions[suggestion.decision] + " · " + suggestion.reasons.map((reason) => reasons[reason] ?? reason).join("、"), "details"));
    if (suggestion?.resourceMatches?.length) item.append(el("p", "符合所需能力的资源 · " +
      suggestion.resourceMatches.map((item) => item.resourceName + " / " + item.model).join("、"), "details"));
    if (task.blockedBy.length) item.append(el("p", "等待 " + task.blockedBy.length + " 项依赖验收", "details"));
    const detail = el("details");
    detail.append(el("summary", "任务说明与历史"),
      el("pre", task.spec.instructions),
      el("p", "授权范围 · " + task.spec.authorizationScope),
      el("p", "验收条件 · " + task.spec.acceptance));
    detail.addEventListener("toggle", async () => {
      if (!detail.open || detail.dataset.loaded) return;
      try {
        const data = await request("/api/backlog/" + task.id);
        const list = el("ul");
        for (const event of data.history) list.append(el("li",
          dateTime(event.at) + " · " + (events[event.action] ?? event.action)));
        if (data.execution?.artifact) detail.append(el("pre", data.execution.artifact));
        detail.append(list);
        detail.dataset.loaded = "1";
      } catch (error) { message(error.message); }
    });
    const actions = el("div", null, "toolbar");
    const add = (label, action, extra) => {
      const button = el("button", label);
      button.type = "button";
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          await request("/api/backlog/" + task.id + "/" + action, { revision: task.revision, ...extra() });
          message(label + "已完成");
          await load();
        } catch (error) { message(error.message); }
        finally { button.disabled = false; }
      });
      actions.append(button);
    };
    if (["draft", "paused", "ready"].includes(task.state) && !task.startRequestedAt && !task.execution?.sessionId) {
      const button = el("button", "编辑规格");
      button.type = "button";
      button.onclick = () => edit(task);
      actions.append(button);
    }
    if (task.state === "draft") {
      const label = el("label", "确认完整指令、权限与预算");
      const confirm = el("input");
      confirm.type = "checkbox";
      label.prepend(confirm);
      actions.append(label);
      add("授权此任务", "authorize", () => ({ confirm: confirm.checked }));
    }
    if (executionEnabled && task.state === "ready" && !task.startRequestedAt) {
      const label = el("label", "确认启动具体任务");
      const confirm = el("input");
      confirm.type = "checkbox";
      label.prepend(confirm);
      const activeLabel = el("label", "有人使用设备时也允许此任务运行");
      const allowWhileActive = el("input");
      allowWhileActive.type = "checkbox";
      activeLabel.prepend(allowWhileActive);
      actions.append(label, activeLabel);
      add("启动此任务", "start", () => ({ confirm: confirm.checked, allowWhileActive: allowWhileActive.checked }));
    } else if (task.state === "ready" && task.startRequestedAt) {
      item.append(el("p", "启动请求已登记，等待额度、活动与 Worker 校验。", "details"));
    }
    if (["draft", "ready", "running", "interrupted"].includes(task.state)) add("暂停", "pause", () => ({}));
    if (["paused", "interrupted"].includes(task.state)) add("恢复为草稿", "resume", () => ({}));
    if (["paused", "interrupted", "ready"].includes(task.state)) {
      const target = el("input");
      target.placeholder = "接手 Worker 标识";
      target.setAttribute("aria-label", "接手 Worker 标识");
      actions.append(target);
      add("交接", "handoff", () => ({ worker: target.value }));
    }
    if (task.state === "review") {
      add("通过验收", "accept", () => ({}));
      add("退回", "reject", () => ({}));
    }
    if (["draft", "paused", "accepted"].includes(task.state)) add("归档", "archive", () => ({}));
    item.append(detail, actions);
    return item;
  }

  async function load() {
    pending ??= Promise.all([request("/api/backlog"), request("/api/quota-shadow").catch(() => null)])
      .then(([data, shadow]) => {
        get("backlog-mode").textContent = data.executionEnabled ? "具体任务授权后可启动 Worker。" : "自动执行已关闭。";
        const select = form.elements.poolId;
        const selected = select.value;
        select.replaceChildren(new Option("待选", ""), ...(shadow?.pools ?? []).map((pool, index) =>
          new Option("额度池 " + (index + 1) + " · " + (pool.deviceIds ?? []).join("/") + " · " +
            pool.windows.map((window) => window.minutes ? window.minutes / 60 + "h" : "期限未知").join(" / "), pool.id)));
        select.value = [...select.options].some((item) => item.value === selected) ? selected : "";
        const suggestions = new Map((shadow?.recommendations ?? []).map((item) => [item.id, item]));
        get("backlog-items").replaceChildren(...(data.tasks.length ? data.tasks.map((task) => card(task, suggestions.get(task.id), data.executionEnabled)) :
          [el("p", "暂无任务。", "empty")]));
      }).catch((error) => message(error.message)).finally(() => { pending = undefined; });
    return pending;
  }
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    submit.disabled = true;
    try {
      const data = Object.fromEntries(new FormData(form));
      for (const key of ["maxCostUsd", "estimatedUsagePercent", "durationSeconds"])
        data[key] = data[key] === "" ? null : Number(data[key]);
      for (const key of ["deviceId", "poolId"]) data[key] ||= null;
      data.notBefore = data.notBefore ? new Date(data.notBefore).toISOString() : null;
      data.dependsOn = data.dependsOn.split(",").map((id) => id.trim()).filter(Boolean);
      data.tools = data.write ? ["git", "write-worktree"] : [];
      data.interruptible = form.elements.interruptible.checked;
      if (editing) await request("/api/backlog/" + editing.id + "/edit", { ...data, revision: editing.revision });
      else await request("/api/backlog", { ...data, requestId });
      message(editing ? "规格已保存，等待重新授权。" : "草稿已保存");
      reset();
      await load();
    } catch (error) { message(error.message); }
    finally { submit.disabled = false; }
  });
  get("backlog-cancel-edit").addEventListener("click", reset);
  get("backlog-refresh").addEventListener("click", () => void load());
  return { load };
}

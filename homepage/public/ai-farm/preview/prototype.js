"use strict";

const root = document.documentElement;
const themePicker = document.getElementById("theme");
const systemTheme = matchMedia("(prefers-color-scheme: dark)");
const themeKey = "aifarm-theme";
const themes = ["auto", "light", "dark"];

try {
  const saved = localStorage.getItem(themeKey);
  if (themes.includes(saved)) themePicker.value = saved;
} catch {
  // The preview also works when storage is disabled.
}

function applyTheme() {
  root.dataset.theme = themePicker.value === "auto" ? (systemTheme.matches ? "dark" : "light") : themePicker.value;
}

themePicker.addEventListener("change", () => {
  applyTheme();
  try {
    localStorage.setItem(themeKey, themePicker.value);
  } catch {
    // The current choice still applies for this page visit.
  }
});
systemTheme.addEventListener("change", applyTheme);
applyTheme();

const links = [...document.querySelectorAll(".nav a")];
function markLocation() {
  const location = links.some((link) => link.hash === window.location.hash) ? window.location.hash : "#overview";
  for (const link of links) {
    if (link.hash === location) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}
window.addEventListener("hashchange", markLocation);
markLocation();

const filters = [...document.querySelectorAll("[data-filter]")];
const tasks = [...document.querySelectorAll(".task")];
const filterStatus = document.getElementById("filter-status");
let activeFilter = "all";

function filterTasks() {
  let visibleCount = 0;
  for (const task of tasks) {
    task.hidden = activeFilter !== "all" && task.dataset.state !== activeFilter;
    if (!task.hidden) visibleCount += 1;
  }
  for (const filter of filters) {
    filter.setAttribute("aria-pressed", String(filter.dataset.filter === activeFilter));
  }
  filterStatus.textContent = visibleCount ? `显示 ${visibleCount} 条样例任务` : "暂无匹配任务";
}
for (const filter of filters) {
  filter.addEventListener("click", () => {
    activeFilter = filter.dataset.filter;
    filterTasks();
  });
}
filterTasks();

const dialog = document.getElementById("approval-dialog");
const review = document.getElementById("review");
const reset = document.getElementById("reset");
const approvalTask = document.getElementById("approval-task");
const approvalState = document.getElementById("approval-task-state");
const approvalEvent = document.getElementById("approval-event");
const badge = document.getElementById("approval-badge");
const title = document.getElementById("attention-title");
const description = document.getElementById("approval-description");
const announcement = document.getElementById("announcement");

review.addEventListener("click", () => {
  dialog.returnValue = "";
  dialog.showModal();
});
dialog.addEventListener("close", () => {
  const decision = dialog.returnValue;
  if (decision !== "approved" && decision !== "rejected") {
    review.focus();
    return;
  }
  const approved = decision === "approved";
  badge.textContent = approved ? "样例已批准" : "样例已拒绝";
  title.textContent = "审批决定已记录";
  description.textContent = approved ? "模拟回执已生成，任务等待 Worker 确认。" : "模拟回执已生成，写入请求已结束。";
  approvalTask.dataset.state = approved ? "active" : "closed";
  approvalState.className = approved ? "state state-active" : "state";
  approvalState.textContent = approved ? "待确认" : "已拒绝";
  approvalEvent.textContent = approved ? "最近事件 · 样例批准，等待回执" : "最近事件 · 样例拒绝";
  review.hidden = true;
  reset.hidden = false;
  announcement.textContent = badge.textContent;
  filterTasks();
  reset.focus();
});
reset.addEventListener("click", () => {
  badge.textContent = "1 项待审批";
  title.textContent = "允许修改临时工作树";
  description.textContent = "V-001 请求写入隔离仓库，以验证审批后恢复任务的流程。";
  approvalTask.dataset.state = "waiting";
  approvalState.className = "state state-warn";
  approvalState.textContent = "待审批";
  approvalEvent.textContent = "最近事件 · 收到工作树写入请求 · 14:06";
  review.hidden = false;
  reset.hidden = true;
  announcement.textContent = "审批样例已重置";
  filterTasks();
  review.focus();
});

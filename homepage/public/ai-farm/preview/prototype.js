"use strict";

const root = document.documentElement;
const themePicker = document.getElementById("theme");
const settings = document.getElementById("settings-dialog");
const systemTheme = matchMedia("(prefers-color-scheme: dark)");
const themeKey = "xigua-theme";
const themes = ["auto", "light", "dark"];

try {
  const saved = localStorage.getItem(themeKey) ?? localStorage.getItem("aifarm-theme");
  if (themes.includes(saved)) themePicker.value = saved;
} catch {
  // The appearance can still be changed for this visit.
}

function applyTheme() {
  const dark = themePicker.value === "dark" || (themePicker.value === "auto" && systemTheme.matches);
  root.dataset.theme = dark ? "dark" : "light";
}

function chooseTheme(value) {
  themePicker.value = value;
  applyTheme();
  try {
    localStorage.setItem(themeKey, value);
  } catch {
    // The current choice still applies for this page visit.
  }
}

themePicker.addEventListener("change", () => chooseTheme(themePicker.value));
systemTheme.addEventListener("change", applyTheme);
window.addEventListener("storage", (event) => {
  if (event.key !== themeKey && event.key !== null) return;
  themePicker.value = themes.includes(event.newValue) ? event.newValue : "auto";
  applyTheme();
});
document.getElementById("open-settings").addEventListener("click", () => settings.showModal());
applyTheme();

const clock = document.getElementById("clock");
const date = document.getElementById("date");
const formatTime = new Intl.DateTimeFormat("zh-CN", {
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});
const formatDate = new Intl.DateTimeFormat("zh-CN", { dateStyle: "full" });

function updateClock() {
  const now = new Date();
  clock.textContent = formatTime.format(now);
  clock.dateTime = now.toISOString();
  date.textContent = formatDate.format(now);
}
updateClock();
setInterval(updateClock, 1000);

const planLink = document.querySelector(".plan-link");
const planAnchors = ["#title", "#architecture", "#roadmap"];

function followOldPlanLink() {
  if (!planAnchors.includes(window.location.hash)) return;
  const planSection = new URL(planLink.href);
  planSection.hash = window.location.hash;
  window.location.replace(planSection);
}
window.addEventListener("hashchange", followOldPlanLink);
followOldPlanLink();

const taskFilter = document.getElementById("task-filter");
const tasks = [...document.querySelectorAll(".task")];
const emptyTasks = document.getElementById("task-empty");

function filterTasks() {
  const state = taskFilter.value;
  for (const task of tasks) task.hidden = state !== "all" && task.dataset.state !== state;
  emptyTasks.hidden = tasks.some((task) => !task.hidden);
}
taskFilter.addEventListener("change", filterTasks);
filterTasks();

const approvalDialog = document.getElementById("approval-dialog");

// Keep focus and the modal layer until the reverse motion has finished.
for (const dialog of [settings, approvalDialog]) {
  let closing = false;
  const close = async event => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !dialog.animate) return;
    event.preventDefault();
    if (closing) return;
    closing = true;
    const value = event.submitter?.value ?? "";
    const exit = dialog.animate([{ opacity: 0, transform: "translateY(8px) scale(.985)" }],
      { duration: 160, easing: "ease-in" });
    try { await exit.finished; } catch { /* The window may have lost visibility. */ }
    dialog.close(value);
    closing = false;
  };
  dialog.addEventListener("cancel", close);
  dialog.addEventListener("submit", close);
}
const approvalActions = document.getElementById("approval-actions");
const approve = document.getElementById("approve");
const review = document.getElementById("review");
const reject = document.getElementById("reject");
const reset = document.getElementById("reset");
const approvalTask = document.getElementById("approval-task");
const approvalState = document.getElementById("approval-task-state");
const approvalEvent = document.getElementById("approval-event");
const badge = document.getElementById("approval-badge");
const summary = document.getElementById("approval-summary");
const announcement = document.getElementById("announcement");
const initialSummary = summary.textContent;
const initialEvent = approvalEvent.textContent;

function recordDecision(approved) {
  badge.className = "pill " + (approved ? "pill-ok" : "pill-info");
  badge.textContent = approved ? "样例已批准" : "样例已拒绝";
  summary.textContent = approved
    ? "已生成模拟回执，样例任务等待 Worker 确认。"
    : "已结束样例请求。";
  approvalTask.dataset.state = approved ? "active" : "closed";
  approvalState.className = "pill pill-info";
  approvalState.textContent = approved ? "待确认" : "已拒绝";
  approvalEvent.textContent = summary.textContent;
  approvalActions.hidden = true;
  reset.hidden = false;
  announcement.textContent = badge.textContent;
  filterTasks();
  reset.focus();
}

approve.addEventListener("click", () => recordDecision(true));
reject.addEventListener("click", () => recordDecision(false));
review.addEventListener("click", () => {
  approvalDialog.returnValue = "";
  approvalDialog.showModal();
});
approvalDialog.addEventListener("close", () => {
  const decision = approvalDialog.returnValue;
  if (decision === "approved" || decision === "rejected") recordDecision(decision === "approved");
  else review.focus();
});

reset.addEventListener("click", () => {
  badge.className = "pill pill-warn";
  badge.textContent = "1 项";
  summary.textContent = initialSummary;
  approvalTask.dataset.state = "waiting";
  approvalState.className = "pill pill-warn";
  approvalState.textContent = "待审批";
  approvalEvent.textContent = initialEvent;
  approvalActions.hidden = false;
  reset.hidden = true;
  announcement.textContent = "已重置样例审批";
  filterTasks();
  review.focus();
});

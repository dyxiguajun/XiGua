"use strict";

const root = document.documentElement;
const themePicker = document.getElementById("theme");
const themeToggle = document.getElementById("theme-toggle");
const settings = document.getElementById("settings-dialog");
const systemTheme = matchMedia("(prefers-color-scheme: dark)");
const themeKey = "aifarm-theme";
const themes = ["auto", "light", "dark"];

try {
  const saved = localStorage.getItem(themeKey);
  if (themes.includes(saved)) themePicker.value = saved;
} catch {
  // The appearance can still be changed for this visit.
}

function applyTheme() {
  const dark = themePicker.value === "dark" || (themePicker.value === "auto" && systemTheme.matches);
  root.dataset.theme = dark ? "dark" : "light";
  themeToggle.setAttribute("aria-pressed", String(dark));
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
themeToggle.addEventListener("click", () => chooseTheme(root.dataset.theme === "dark" ? "light" : "dark"));
systemTheme.addEventListener("change", applyTheme);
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

const links = [...document.querySelectorAll(".float-nav a")];
const planLink = document.querySelector(".plan-link");
const planAnchors = ["#title", "#architecture", "#roadmap"];

function markLocation() {
  if (planAnchors.includes(window.location.hash)) {
    const planSection = new URL(planLink.href);
    planSection.hash = window.location.hash;
    window.location.replace(planSection);
    return;
  }
  const matchingLink = links.find((link) => link.hash === window.location.hash) ?? links[0];
  for (const link of links) {
    link.classList.toggle("active", link === matchingLink);
    if (link === matchingLink) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}
window.addEventListener("hashchange", markLocation);
markLocation();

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

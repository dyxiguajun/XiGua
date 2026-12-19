"use strict";

const settings = document.getElementById("settings-dialog");
const openSettingsBtn = document.getElementById("open-settings");
if (openSettingsBtn && !openSettingsBtn.hasAttribute("data-xg-settings-trigger") && settings) {
  openSettingsBtn.addEventListener("click", () => settings.showModal());
}

const clock = document.getElementById("clock");
const date = document.getElementById("date");
const formatTime = new Intl.DateTimeFormat("zh-CN", {
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const formatDate = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "short" });
let clockTimer;
let calendarDay;
let clockVisible = true;

function updateClock() {
  clearTimeout(clockTimer);
  if (document.hidden || !clockVisible) return;
  const now = new Date();
  const time = formatTime.format(now);
  if (clock.textContent !== time) {
    clock.textContent = time;
    clock.dateTime = time;
  }
  if (calendarDay !== now.toDateString()) {
    calendarDay = now.toDateString();
    date.textContent = formatDate.format(now);
  }
  clockTimer = setTimeout(updateClock, 60000 - now.getTime() % 60000);
}
document.addEventListener("visibilitychange", updateClock);
if ("IntersectionObserver" in window) {
  new IntersectionObserver(([entry]) => {
    clockVisible = entry.isIntersecting;
    updateClock();
  }).observe(clock);
}
updateClock();

const planLink = document.querySelector(".plan-link");
const planAnchors = ["#title", "#architecture", "#roadmap"];

function followOldPlanLink() {
  if (!planAnchors.includes(window.location.hash)) return;
  const planSection = new URL(planLink.href);
  planSection.search = window.location.search;
  planSection.hash = window.location.hash;
  window.location.replace(planSection);
}
window.addEventListener("hashchange", followOldPlanLink);
followOldPlanLink();

let motionRuntime = null;
const workspace = document.getElementById("workspace");
const motionUrl = new URL("../../assets/xigua-art/motion.js?v=1219", document.currentScript?.src || location.href).href;
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  import(motionUrl).then(mod => {
    motionRuntime = mod;
    mod.mountNullWave(workspace, { axis: "y", distance: 18 });
  }).catch(() => {});
}

const taskFilter = document.getElementById("task-filter");
const taskSlots = [...document.querySelectorAll(".task-slot")];
const emptyTasks = document.getElementById("task-empty");
const announcement = document.getElementById("announcement");

function filterTasks(animated = false) {
  const state = taskFilter.value;
  let visibleCount = 0;
  let staggerIndex = 0;
  for (const slot of taskSlots) {
    const task = slot.querySelector(".task") || slot;
    const match = state === "all" || task.dataset.state === state;
    slot.dataset.state = task.dataset.state;
    if (match) visibleCount++;
    if (animated && motionRuntime) {
      motionRuntime.transitionSlotVisibility(slot, match, { staggerIndex: match ? staggerIndex++ : 0 });
    } else {
      slot.hidden = !match;
      delete slot.dataset.xgSlotHidden;
    }
  }
  emptyTasks.hidden = visibleCount > 0;
  return visibleCount;
}
taskFilter.addEventListener("change", () => {
  announcement.textContent = `${taskFilter.selectedOptions[0].label}，共 ${filterTasks(true)} 项`;
});
filterTasks(false);

const approvalDialog = document.getElementById("approval-dialog");

// Keep focus and the modal layer until the reverse motion has finished.
for (const dialog of [settings, approvalDialog].filter(Boolean)) {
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

const approvalActionsReveal = document.getElementById("approval-actions-reveal");
const approvalActions = document.getElementById("approval-actions");
const resetReveal = document.getElementById("reset-reveal");
const approve = document.getElementById("approve");
const review = document.getElementById("review");
const reject = document.getElementById("reject");
const reset = document.getElementById("reset");
const approvalTask = document.getElementById("approval-task");
const approvalState = document.getElementById("approval-task-state");
const approvalEvent = document.getElementById("approval-event");
const badge = document.getElementById("approval-badge");
const summary = document.getElementById("approval-summary");
const initialSummary = summary.textContent;
const initialEvent = approvalEvent.textContent;
const initialBadge = badge.textContent;

function recordDecision(approved) {
  badge.className = "pill " + (approved ? "pill-ok" : "pill-info");
  badge.textContent = approved ? "样例已批准" : "样例已拒绝";
  summary.textContent = approved
    ? "已生成模拟回执，样例任务等待 Worker 确认。没有写入真实文件。"
    : "已结束样例请求，没有写入文件。可重置后重新体验审批。";
  approvalTask.dataset.state = approved ? "active" : "closed";
  approvalState.className = "pill pill-info";
  approvalState.textContent = approved ? "待确认" : "已拒绝";
  approvalEvent.textContent = approved ? "样例已批准 · 等待 Worker 确认" : "样例已拒绝 · 未写入文件";

  approvalActions.inert = true;
  if (approvalActionsReveal) delete approvalActionsReveal.dataset.open;
  else approvalActions.hidden = true;

  reset.hidden = false;
  reset.inert = false;
  requestAnimationFrame(() => {
    if (resetReveal) resetReveal.dataset.open = "true";
    motionRuntime?.playNullRig(resetReveal || reset, { axis: "y", distance: 12, fade: true });
  });

  announcement.textContent = badge.textContent;
  filterTasks(true);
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
  badge.textContent = initialBadge;
  summary.textContent = initialSummary;
  approvalTask.dataset.state = "waiting";
  approvalState.className = "pill pill-warn";
  approvalState.textContent = "待审批";
  approvalEvent.textContent = initialEvent;

  if (resetReveal) delete resetReveal.dataset.open;
  reset.inert = true;
  setTimeout(() => { if (!resetReveal?.dataset.open) reset.hidden = true; },
    matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 220);

  approvalActions.hidden = false;
  approvalActions.inert = false;
  requestAnimationFrame(() => {
    if (approvalActionsReveal) approvalActionsReveal.dataset.open = "true";
    motionRuntime?.playNullRig(approvalActionsReveal || approvalActions, { axis: "y", distance: 12, fade: true });
  });

  announcement.textContent = "已重置样例审批";
  filterTasks(true);
  review.focus();
});

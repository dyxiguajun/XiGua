"use strict";

const resetFormat = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "medium", timeStyle: "short",
});

function updateResetTimes() {
  const now = Date.now();
  for (const time of document.querySelectorAll("time[data-reset-at]")) {
    const target = Number(time.dataset.resetAt) * 1000;
    if (!Number.isFinite(target) || target <= 0) continue;
    const minutes = Math.ceil((target - now) / 60000);
    const result = minutes <= 0
      ? "重置时间已到 · 等待额度更新"
      : minutes >= 60
        ? `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分钟后重置`
        : `${minutes} 分钟后重置`;
    if (time.textContent !== result) time.textContent = result;
    time.dateTime = new Date(target).toISOString();
    time.title = resetFormat.format(target);
  }
}

updateResetTimes();
setInterval(updateResetTimes, 1000);

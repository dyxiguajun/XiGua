const minute = 60_000;
const copyText = {
  "zh-CN": { idle: "复制", success: "已复制", failure: "复制失败" },
  en: { idle: "Copy", success: "Copied", failure: "Copy failed" },
};

export function attachContact(panel, refreshPrint) {
  const clocks = [...panel.querySelectorAll("[data-contact-zone]")].map(row => ({
    row,
    timeZone: row.dataset.contactZone,
    time: row.querySelector("time"),
    date: row.querySelector(".contact-date"),
  }));
  const copyButton = panel.querySelector("[data-contact-copy]");
  const copyLabel = copyButton.querySelector(".contact-action");
  const copyStatus = copyButton.nextElementSibling;
  let active = false;
  let clockTimer;
  let copyTimer;
  let copyState = "idle";

  function updateClocks() {
    clearTimeout(clockTimer);
    if (!active || document.hidden) return;
    const now = new Date();
    const locale = document.documentElement.lang;
    for (const { row, timeZone, time, date } of clocks) {
      const hours = new Intl.DateTimeFormat(locale, {
        timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
      }).format(now);
      const day = new Intl.DateTimeFormat(locale, {
        timeZone, weekday: "short", month: "short", day: "numeric",
      }).format(now);
      if (time.textContent === hours && date.textContent === day) continue;
      time.dateTime = now.toISOString();
      time.textContent = hours;
      date.textContent = day;
      refreshPrint(row);
    }
    clockTimer = setTimeout(updateClocks, minute - Date.now() % minute);
  }

  function updateCopyLabel() {
    const labels = copyText[document.documentElement.lang] ?? copyText["zh-CN"];
    if (copyLabel.textContent !== labels[copyState]) {
      copyLabel.textContent = labels[copyState];
      refreshPrint(copyButton);
    }
    copyStatus.textContent = copyState === "idle" ? "" : labels[copyState];
  }

  copyButton.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(copyButton.querySelector(".contact-value").textContent.trim());
      copyState = "success";
    } catch {
      copyState = "failure";
    }
    updateCopyLabel();
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copyState = "idle";
      updateCopyLabel();
    }, 1600);
  });
  document.addEventListener("visibilitychange", updateClocks);
  window.addEventListener("pageshow", updateClocks);

  return {
    setActive(value) {
      if (active === value) return;
      active = value;
      updateClocks();
    },
    refreshLanguage() {
      updateClocks();
      updateCopyLabel();
    },
  };
}

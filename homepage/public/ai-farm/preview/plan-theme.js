// Both pages resolve the same preference before the wallpaper and shared shell load.
(() => {
  const key = "xigua-theme";
  const system = matchMedia("(prefers-color-scheme: dark)");
  let mode = "auto";
  let picker;

  function apply() {
    const dark = mode === "dark" || (mode === "auto" && system.matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    if (picker) picker.value = mode;
  }

  function restore() {
    try {
      const saved = localStorage.getItem(key) ?? localStorage.getItem("aifarm-theme");
      mode = saved === "light" || saved === "dark" ? saved : "auto";
    } catch { /* Keep the in-memory choice if storage is disabled. */ }
    apply();
  }

  restore();
  system.addEventListener("change", apply);
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) restore();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) restore();
  });
  document.addEventListener("DOMContentLoaded", () => {
    picker = document.getElementById("theme");
    if (!picker) return;
    picker.value = mode;
    picker.addEventListener("change", () => {
      mode = picker.value;
      apply();
      try { localStorage.setItem(key, mode); } catch { /* This visit only. */ }
    });
  }, { once: true });
})();

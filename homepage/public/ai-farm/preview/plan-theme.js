(() => {
  let mode;
  try { mode = localStorage.getItem("xigua-theme"); } catch {}
  const systemTheme = matchMedia("(prefers-color-scheme: dark)");
  const apply = () => {
    document.documentElement.dataset.theme = mode === "dark" || (mode !== "light" && systemTheme.matches) ? "dark" : "light";
  };
  apply();
  systemTheme.addEventListener("change", apply);
})();

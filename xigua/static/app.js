/* XiGua — small, dependency-free enhancements. */
(function () {
  "use strict";

  var root = document.documentElement;
  var THEME_KEY = "xigua-theme";
  const reader = document.querySelector("main#main");
  if (!reader) return;
  if (!document.body.classList.contains("page-home")) import("./xigua-art/scene.js").catch(() => {});

  /* The static blog and Vue homepage share the stored appearance preference. */
  var theme = document.getElementById("theme-select");
  if (theme) {
    var applyTheme = function (mode) {
      if (mode !== "light" && mode !== "dark") mode = "auto";
      theme.value = mode;
      if (mode === "auto") delete root.dataset.theme;
      else root.dataset.theme = mode;
    };
    applyTheme(root.dataset.theme || stored(THEME_KEY));
    theme.addEventListener("change", function () {
      applyTheme(theme.value);
      try {
        localStorage.setItem(THEME_KEY, theme.value);
      } catch (error) {}
    });
    window.addEventListener("storage", function (event) {
      if (event.key === THEME_KEY || event.key === null) applyTheme(event.newValue);
    });
    window.addEventListener("pageshow", event => {
      if (event.persisted) applyTheme(stored(THEME_KEY));
    });
  }

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const canMove = () => !reduced.matches && typeof Element.prototype.animate === "function";
  const densityKey = "xigua-blog-compact";
  const fontKey = "xigua-blog-type";
  const list = reader.querySelector("#post-list, .post-list-full");
  const article = reader.querySelector("article .prose, article.prose");
  const settings = document.createElement("dialog");

  function stored(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }

  function save(key, value) {
    try { localStorage.setItem(key, value); } catch { /* Keep the in-page choice. */ }
  }

  function button(label, className) {
    const node = document.createElement("button");
    node.type = "button";
    node.className = className;
    node.textContent = label;
    return node;
  }

  function applyPreferences() {
    const size = stored(fontKey);
    root.dataset.readingSize = ["large", "largest"].includes(size) ? size : "normal";
    setCompact(stored(densityKey) === "true");
    syncChoices();
  }

  function syncChoices() {
    for (const radio of settings.querySelectorAll("input")) {
      const value = radio.name === "scheme" ? theme.value : root.dataset.readingSize;
      radio.checked = radio.value === value;
    }
  }

  // The native select remains the source of truth, and the fallback without dialog support.
  function mountSettings() {
    const original = theme?.closest(".theme-control");
    if (!original || !settings.showModal) return;
    const trigger = button("阅读设置", original.className);
    trigger.setAttribute("aria-haspopup", "dialog");
    const icon = original.querySelector("svg");
    if (icon) trigger.prepend(icon.cloneNode(true));
    settings.className = "reading-settings";
    settings.setAttribute("aria-labelledby", "reading-settings-title");
    settings.innerHTML = '<form method="dialog"><h2 id="reading-settings-title">阅读设置</h2>' +
      '<button type="submit" autofocus aria-label="关闭阅读设置">×</button></form>';

    function choices(name, label, options) {
      const group = document.createElement("fieldset");
      const legend = document.createElement("legend");
      legend.textContent = label;
      group.append(legend);
      for (const [value, caption] of options) {
        const item = document.createElement("label");
        const radio = document.createElement("input");
        Object.assign(radio, { type: "radio", name, value });
        const text = document.createElement("span");
        text.textContent = caption;
        item.append(radio, text);
        group.append(item);
      }
      settings.append(group);
    }
    choices("scheme", "外观", Array.from(theme.options, option => [option.value, option.text]));
    choices("size", "正文字号", [["normal", "标准"], ["large", "较大"], ["largest", "大号"]]);
    settings.addEventListener("change", ({ target }) => {
      if (target.name === "scheme") {
        theme.value = target.value;
        theme.dispatchEvent(new Event("change"));
      } else if (target.name === "size") {
        root.dataset.readingSize = target.value;
        save(fontKey, target.value);
      }
    });

    trigger.addEventListener("click", () => {
      syncChoices();
      settings.showModal();
      enterRows(settings.querySelectorAll("fieldset"));
    });
    settings.addEventListener("click", event => {
      if (event.target !== settings) return;
      const { left, top, right, bottom } = settings.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) settings.close();
    });
    settings.addEventListener("close", () => trigger.focus({ preventScroll: true }));
    window.addEventListener("pagehide", () => settings.close());
    document.body.append(settings);
    original.hidden = true;
    original.after(trigger);
  }

  // Keep a single search form on both templates. Never claim to search other pages.
  const density = button("紧凑模式", "density-switch");
  density.setAttribute("role", "switch");
  density.append(Object.assign(document.createElement("span"), { className: "switch-track" }));
  function setCompact(compact) {
    list?.classList.toggle("compact", compact);
    density.setAttribute("aria-checked", String(compact));
  }
  density.addEventListener("click", () => {
    const compact = !list.classList.contains("compact");
    list.classList.add("density-adjusted");
    setCompact(compact);
    save(densityKey, String(compact));
  });

  function mountSearch() {
    if (!list) return;
    const items = Array.from(list.querySelectorAll(".post-item"));
    if (!items.length) return;
    const form = reader.querySelector("form.search-wrap");
    if (!form) return;
    const search = form.querySelector("input[type=search]");
    const clear = form.querySelector(".clear-search");
    const hint = form.querySelector(".search-hint");
    const count = reader.querySelector("#search-count");
    if (!search || !count || !clear) return;
    form.classList.add("enhanced");
    const meta = document.createElement("div");
    meta.className = "catalogue-meta";
    meta.append(count, density);
    form.after(meta);
    count.hidden = false;
    const empty = reader.querySelector("#no-results");
    if (!empty) return;
    const normalize = text => text.normalize("NFKC").toLowerCase();
    const corpus = items.map(item => {
      const parts = item.querySelectorAll(".post-item-link :is(h2, h3, p, .tags)");
      return normalize(item.dataset.search || Array.from(parts, node => node.textContent).join(" ") || item.textContent);
    });
    const update = writeLocation => {
      if (writeLocation) list.classList.add("filtering");
      const query = search.value.trim();
      const terms = normalize(query).split(/\s+/).filter(Boolean);
      let visible = 0;
      items.forEach((item, index) => {
        const match = terms.every(term => corpus[index].includes(term));
        if (match) visible += 1;
        if (item.hidden !== !match) item.hidden = !match;
        if (item.inert !== !match) item.inert = !match; // Never tab into a card while it is fading out.
      });
      if (empty.hidden !== (visible !== 0)) empty.hidden = visible !== 0;
      if (clear.hidden !== !search.value) clear.hidden = !search.value;
      if (hint && hint.hidden === clear.hidden) hint.hidden = !clear.hidden;
      const label = (query ? "本页匹配 " : "本页共 ") + visible + " 篇";
      if (count.textContent !== label) count.textContent = label;
      if (!writeLocation || location.protocol === "file:") return;
      const url = new URL(location.href);
      if (query) url.searchParams.set("q", query);
      else url.searchParams.delete("q");
      // History writes may be throttled by the browser; local filtering still works.
      try {
        if (url.href !== location.href) history.replaceState(history.state, "", url);
      } catch {}
    };
    const restore = () => {
      search.value = new URLSearchParams(location.search).get("q") || "";
      update(false);
    };
    restore();
    window.addEventListener("pageshow", event => { if (event.persisted) restore(); });
    search.addEventListener("input", event => { if (!event.isComposing) update(true); });
    search.addEventListener("compositionend", () => update(true));
    form.addEventListener("submit", event => {
      event.preventDefault();
      update(true);
    });
    form.addEventListener("reset", event => {
      event.preventDefault();
      search.value = "";
      update(true);
      search.focus();
    });
    document.addEventListener("keydown", event => {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey ||
          document.querySelector("dialog[open]")) return;
      if (event.key === "/" && !event.target.closest("input, textarea, select, [contenteditable]")) {
        event.preventDefault();
        search.focus();
      } else if (event.key === "Escape" && document.activeElement === search) {
        event.preventDefault();
        if (search.value) form.reset();
        else search.blur();
      }
    });
  }

  function mountArticle() {
    if (!article) return;
    const back = reader.querySelector(".post-header .back-link");
    if (back) {
      // Restore the actual list and its local search, not an arbitrary referrer.
      const index = new URL(back.href);
      const from = document.referrer && new URL(document.referrer);
      if (from && from.origin === location.origin && [index.pathname, index.pathname + "index.html"].includes(from.pathname)) {
        back.href = from.href;
      }
    }
    let progress = document.querySelector(".progress-bar");
    if (!progress) {
      progress = document.createElement("div");
      progress.className = "progress-bar";
      progress.setAttribute("aria-hidden", "true");
      document.body.append(progress);
    }
    progress.classList.add("active");
    const update = () => {
      const end = article.getBoundingClientRect().bottom + scrollY - innerHeight;
      const ratio = end > 0 ? Math.min(1, Math.max(0, scrollY / end)) : 1;
      progress.style.transform = `scaleX(${ratio})`;
    };
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    if (window.ResizeObserver) new ResizeObserver(update).observe(reader);
    update();

    // Keep the action outside the source text and its horizontal scroll area.
    for (const pre of article.querySelectorAll("pre")) {
      const copy = button("复制", "copy-code");
      copy.setAttribute("aria-live", "polite");
      const block = document.createElement("div");
      block.className = "code-block";
      pre.before(block);
      block.append(copy, pre);
      let timer;
      copy.addEventListener("click", async () => {
        if (copy.hasAttribute("aria-busy")) return;
        copy.setAttribute("aria-busy", "true");
        clearTimeout(timer);
        try {
          await navigator.clipboard.writeText(pre.textContent);
          copy.textContent = "已复制";
        } catch {
          const range = document.createRange();
          range.selectNodeContents(pre);
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
          copy.textContent = "请手动复制";
        } finally {
          copy.removeAttribute("aria-busy");
          timer = setTimeout(() => { copy.textContent = "复制"; }, 2000);
        }
      });
    }
  }

  // Animate only the rows on screen. Cards own their press transform independently.
  const active = new Set();
  function enterRows(rows) {
    if (!canMove()) return;
    const onScreen = [];
    for (const row of rows) {
      const bounds = row.getBoundingClientRect();
      if (bounds.top > innerHeight) break;
      if (bounds.height && bounds.bottom >= 0) onScreen.push(row);
    }
    const styles = getComputedStyle(root);
    const duration = parseFloat(styles.getPropertyValue("--xigua-motion-enter")) || 360;
    const stagger = parseFloat(styles.getPropertyValue("--xigua-motion-stagger")) || 45;
    const easing = styles.getPropertyValue("--xigua-ease-out").trim() || "ease-out";
    onScreen.forEach((row, index) => {
      const motion = row.animate([
        { opacity: 0, translate: "0 12px" },
        { opacity: 1, translate: "0 0" },
      ], { duration, delay: Math.min(index, 6) * stagger, fill: "backwards", easing });
      active.add(motion);
      motion.onfinish = motion.oncancel = () => active.delete(motion);
    });
  }
  function stopMotion() {
    for (const motion of active) motion.cancel();
    active.clear();
  }
  reduced.addEventListener("change", stopMotion);
  window.addEventListener("pagehide", stopMotion);

  reader.addEventListener("pointerdown", event => {
    if (!canMove() || !event.isPrimary || event.button) return;
    const card = event.target.closest(".post-item-link, .post-nav-item, .tag-card");
    if (!card) return;
    const { left, top, width, height } = card.getBoundingClientRect();
    const x = (event.clientX - left) / width;
    const y = (event.clientY - top) / height;
    card.style.setProperty("--press-x", `${x * 100}%`);
    card.style.setProperty("--press-y", `${y * 100}%`);
    card.style.setProperty("--pitch", `${(0.5 - y) * 3}deg`);
    card.style.setProperty("--yaw", `${(x - 0.5) * 2}deg`);
  }, { passive: true });

  mountSettings();
  applyPreferences();
  window.addEventListener("storage", event => {
    if ([densityKey, fontKey, THEME_KEY, null].includes(event.key)) applyPreferences();
  });
  window.addEventListener("pageshow", event => { if (event.persisted) applyPreferences(); });
  mountArticle();

  mountSearch();
  enterRows(document.querySelectorAll(
    ".header-inner, .page-head, .blog-module, .post-item:not([hidden]), .empty:not([hidden]), .post, .tag-card, .not-found"
  ));
})();

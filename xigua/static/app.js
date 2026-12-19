/* XiGua — small, dependency-free enhancements. */
(function () {
  "use strict";

  var root = document.documentElement;
  var THEME_KEY = "xigua-theme";
  var LIQUID_KEY = "xigua-liquid-glass";
  var systemDark = window.matchMedia("(prefers-color-scheme: dark)");
  const reader = document.querySelector("main#main");
  const blog = reader && !document.body.classList.contains("blogdesk-admin");
  if (blog) import("./xigua-art/scene.js").catch(() => {});
  const asset = document.currentScript?.src;
  if (blog && asset && root.dataset.platform !== "android" && !reader.querySelector(".home-hero")) {
    root.dataset.xgSite = "blog";
    // Some synchronized pages predate the shared font, motion and color tokens.
    if (!document.querySelector('link[rel="stylesheet"][href*="assets/ui.css"]')) {
      const ui = document.createElement("link");
      ui.rel = "stylesheet";
      ui.href = new URL("./ui.css?v=1219", asset).href;
      document.head.prepend(ui);
    }
    const shell = document.createElement("script");
    shell.src = new URL("./xigua-art/shell.js?v=1219", asset).href;
    shell.dataset.site = "blog";
    shell.onerror = () => { delete root.dataset.xgSite; };
    document.head.append(shell);
  }

  // The shared rail owns the only optical lens; large reading surfaces use CSS.
  function applyLiquidGlass() {
    if (!blog) return;
    var enabled = false;
    try {
      enabled = localStorage.getItem(LIQUID_KEY) === "true";
    } catch (error) {}
    if (enabled) root.dataset.liquidGlass = root.dataset.theme || (systemDark.matches ? "dark" : "light");
    else delete root.dataset.liquidGlass;
  }

  /* The static blog and Vue homepage share the stored appearance preference. */
  var theme = document.getElementById("theme-select");
  // Earlier archives only shipped a two-state button. Use the same preference
  // source and dialog there as on the current templates.
  const oldToggle = blog && document.querySelector(".site-header .theme-toggle");
  if (!theme && oldToggle) {
    const label = document.createElement("label");
    label.className = "theme-control xigua-control";
    label.innerHTML = '<select id="theme-select" aria-label="外观"><option value="auto">跟随系统</option>' +
      '<option value="light">浅色</option><option value="dark">深色</option></select>';
    oldToggle.replaceWith(label);
    theme = label.querySelector("select");
  }
  if (theme) {
    var applyTheme = function (mode) {
      if (mode !== "light" && mode !== "dark") mode = "auto";
      theme.value = mode;
      if (mode === "auto") delete root.dataset.theme;
      else root.dataset.theme = mode;
      applyLiquidGlass();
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
  applyLiquidGlass();
  systemDark.addEventListener("change", applyLiquidGlass);
  window.addEventListener("pageshow", applyLiquidGlass);
  window.addEventListener("storage", function (event) {
    if (event.key === LIQUID_KEY || event.key === null) applyLiquidGlass();
  });

  // Admin also uses this script for appearance. Leave its controls and forms alone.
  if (!blog) return;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const canMove = () => !reduced.matches && typeof Element.prototype.animate === "function";
  const densityKey = "xigua-blog-compact";
  const fontKey = "xigua-blog-type";
  const base = asset ? new URL("../", asset) : new URL("/", location.href);
  const path = location.pathname.slice(base.pathname.length);
  const desk = document.body.classList.contains("blogdesk");
  const tags = path.startsWith("tags/");
  const standalone = !desk && (base.pathname !== "/" || location.hostname.endsWith(".github.io") || location.protocol === "file:");
  const list = reader.querySelector("#post-list, .post-list-full") || (tags ? reader.querySelector(".post-list") : null);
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

  // Normalize the two pre-rendered headers without regenerating account links,
  // logout forms, or anything in the authoring and administration interfaces.
  function mountSections() {
    const nav = document.querySelector(".site-header .site-nav");
    if (!nav || reader.querySelector(".home-hero")) return;
    nav.closest(".site-header").classList.add("reader-bar");
    nav.setAttribute("aria-label", "博客栏目");
    const links = Array.from(nav.querySelectorAll(":scope > a"));
    // A generated 404 can contain absolute canonical links even in a preview.
    const originalBase = nav.parentElement.querySelector(".brand")?.href || base;
    const linkTo = suffix => links.find(a => a.href === new URL(suffix, originalBase).href);
    const posting = linkTo("blog/community/desk/") || linkTo("blog/community/login/");
    const archive = !desk && path.startsWith("blog/") && path !== "blog/";
    const account = /^blog\/community\/(login|desk|edit|write|import)\//.test(path);
    const sections = [];
    function section(label, suffix, current, link = linkTo(suffix)) {
      const a = link || document.createElement("a");
      if (!link || link.origin !== base.origin) a.href = new URL(suffix, base).href;
      a.classList.add("xigua-control", "reader-section");
      a.textContent = label;
      if (current) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
      sections.push(a);
    }
    // A standalone static export has one catalogue and no Django endpoints.
    linkTo("")?.remove();
    section("博客", "blog/", path.startsWith("blog/") && !account && (standalone || !archive));
    if (!standalone) section("归档", "blog/index.html", archive, linkTo("blog/archive/") || linkTo("blog/index.html"));
    section("标签", "tags/", tags);
    section("订阅", "subscribe/", path.startsWith("subscribe/"));
    if (!standalone) {
      const title = posting?.textContent.trim() || "投稿";
      section("投稿", "blog/community/desk/", account, posting);
      const a = sections.at(-1);
      a.title = title;
      a.setAttribute("aria-label", title);
    }
    nav.prepend(...sections);
  }

  function applyPreferences() {
    const size = stored(fontKey);
    root.dataset.readingSize = ["large", "largest"].includes(size) ? size : "normal";
    setCompact(stored(densityKey) === "true");
    syncChoices();
  }

  function syncChoices() {
    for (const radio of settings.querySelectorAll('input[type="radio"]')) {
      const value = radio.name === "scheme" ? theme.value : root.dataset.readingSize;
      radio.checked = radio.value === value;
    }
    const glassBox = settings.querySelector("[data-reading-glass]");
    if (glassBox) glassBox.checked = window.xiguaShell ? window.xiguaShell.getGlass() : root.hasAttribute("data-liquid-glass");
  }

  // The native select remains the source of truth, and the fallback without dialog support.
  function mountSettings() {
    const original = theme?.closest(".theme-control");
    if (!original || !settings.showModal) return;
    const trigger = button("", original.className);
    trigger.title = "阅读设置";
    trigger.setAttribute("aria-label", trigger.title);
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.innerHTML = '<span aria-hidden="true" class="type-icon">Aa</span><span>阅读设置</span>';
    settings.className = "reading-settings";
    settings.setAttribute("aria-labelledby", "reading-settings-title");
    settings.innerHTML = '<form method="dialog" data-xg-rig><h2 id="reading-settings-title">阅读与外观</h2>' +
      '<button type="submit" autofocus aria-label="关闭阅读设置">×</button></form>';

    function choices(name, label, options) {
      const holder = document.createElement("div");
      holder.dataset.xgRig = "";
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
      holder.append(group);
      settings.append(holder);
    }
    choices("scheme", "外观", Array.from(theme.options, option => [option.value, option.text]));
    choices("size", "正文字号", [["normal", "标准"], ["large", "较大"], ["largest", "大号"]]);

    const glassHolder = document.createElement("div");
    glassHolder.className = "reading-glass-row";
    glassHolder.dataset.xgRig = "";
    glassHolder.innerHTML = '<label class="xg-switch-row"><span>Liquid Glass<small>跨站光学边缘与轻量折射材质</small></span>' +
      '<input type="checkbox" role="switch" class="xg-switch-input" aria-label="Liquid Glass" data-reading-glass></label>';
    settings.append(glassHolder);

    settings.addEventListener("change", ({ target }) => {
      if (target.name === "scheme") {
        theme.value = target.value;
        theme.dispatchEvent(new Event("change"));
      } else if (target.name === "size") {
        root.dataset.readingSize = target.value;
        save(fontKey, target.value);
      } else if (target.hasAttribute("data-reading-glass")) {
        if (window.xiguaShell) window.xiguaShell.setGlass(target.checked);
        else {
          save(LIQUID_KEY, target.checked ? "true" : "false");
          applyLiquidGlass();
        }
      }
    });

    trigger.addEventListener("click", () => {
      syncChoices();
      settings.showModal();
      enterRows(settings.querySelectorAll("[data-xg-rig]"), "x");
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
    const archive = list.querySelector(".archive-entry");
    const heading = reader.querySelector(".page-head");
    let form = reader.querySelector("form.search-wrap");
    if (!form?.querySelector("input[type=search]") || !form.querySelector(".clear-search")) {
      // The original archive has an unbound div.search-wrap. Replace it rather
      // than creating a second input with the same id and an inert keyboard hint.
      reader.querySelector(".search-wrap")?.remove();
      const panel = document.createElement("section");
      panel.className = "blog-module search-module";
      panel.innerHTML = '<form class="search-wrap" role="search">' +
        '<label class="sr-only" for="search">搜索本页文章</label>' +
        '<svg class="xigua-icon" aria-hidden="true"><use></use></svg>' +
        '<input id="search" type="search" name="q" autocomplete="off" spellcheck="false">' +
        '<button class="button clear-search" type="reset" hidden>清除</button>' +
        '<kbd class="search-hint" aria-hidden="true">/</kbd></form>';
      form = panel.querySelector("form");
      form.querySelector("use").setAttribute("href", new URL("assets/icons.svg#search", base).href);
      (list.closest("section") || list).before(panel);
    }
    const search = form.querySelector("input[type=search]");
    const clear = form.querySelector(".clear-search");
    const hint = form.querySelector(".search-hint");
    const count = reader.querySelector("#search-count") || document.createElement("p");
    count.id = "search-count";
    count.className = "search-count";
    count.setAttribute("role", "status");
    const panel = form.closest(".blog-module") || document.createElement("section");
    panel.classList.add("search-module");
    if (form.parentElement !== panel) {
      form.before(panel);
      panel.append(form);
    }
    const icon = panel.querySelector(".module-heading svg");
    if (icon) form.prepend(icon);
    form.classList.add("enhanced");
    const meta = document.createElement("div");
    meta.className = "catalogue-meta";
    meta.append(count, density);
    (list.closest(".feed-module") || list).before(meta);
    if (heading) {
      heading.classList.add("catalogue-head");
      heading.append(panel);
    }
    count.hidden = false;
    search.placeholder = tags ? "搜索本页标题或摘要" : desk && !archive ? "搜索本页文章标题" : "搜索标题、摘要或标签";
    search.setAttribute("aria-label", search.placeholder);
    search.setAttribute("aria-keyshortcuts", "/");
    search.enterKeyHint = "search";
    if (!list.id) list.id = "post-list";
    search.setAttribute("aria-controls", list.id);
    let empty = reader.querySelector("#no-results");
    if (!empty) {
      empty = document.createElement("p");
      empty.id = "no-results";
      empty.className = "empty";
      list.after(empty);
    }
    const reset = button("清除搜索", "button button-ghost");
    reset.addEventListener("click", () => form.reset());
    empty.replaceChildren("本页没有匹配的文章。", reset);
    const normalize = text => text.normalize("NFKC").toLowerCase();
    const corpus = items.map(item => {
      if (item.dataset.search) return normalize(item.dataset.search);
      const parts = item.querySelectorAll(".post-item-link :is(h2, h3, p, .tags)");
      return normalize(Array.from(parts, node => node.textContent).join(" ") || item.textContent);
    });
    const update = writeLocation => {
      if (writeLocation && items.length <= 20) list.classList.add("filtering");
      const query = search.value.trim();
      const terms = normalize(query).split(/\s+/).filter(Boolean);
      let visible = 0;
      items.forEach((item, index) => {
        const match = terms.every(term => corpus[index].includes(term));
        if (match) visible += 1;
        if (item.hidden === match) {
          item.hidden = !match;
          item.inert = !match; // Never tab into a card while it is fading out.
        }
      });
      empty.hidden = visible !== 0;
      clear.hidden = !search.value;
      if (hint) hint.hidden = !clear.hidden;
      count.textContent = query ? `本页匹配 ${visible} / ${items.length} 篇` : `本页共 ${visible} 篇`;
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
      if (search.value.trim()) list.querySelector(".post-item:not([hidden]) .post-item-link")?.focus();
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

  // Use the public index only for an empty public stream. Keep the server link
  // as a fallback, not an empty-state message above a nonempty catalogue.
  async function showArchive() {
    const response = await fetch("/search-index.json", { mode: "same-origin", credentials: "omit" });
    if (!response.ok) return;
    const entries = await response.json();
    if (!Array.isArray(entries)) return;
    const rows = [];
    for (const entry of entries) {
      if (typeof entry?.title !== "string" || !entry.title.trim() || typeof entry.path !== "string") continue;
      // Only accept one generated slug. Never follow the absolute URL in the index.
      if (!/^blog\/[\p{L}\p{N}_-]+\/$/u.test(entry.path) || /^blog\/(archive|community)\/$/i.test(entry.path)) continue;
      const row = document.createElement("li");
      row.className = "post-item archive-entry";
      const link = document.createElement("a");
      link.className = "post-item-link";
      link.href = "/" + entry.path;
      const meta = document.createElement("div");
      meta.className = "post-item-top";
      meta.append(Object.assign(document.createElement("span"), { className: "archive-label", textContent: "来自归档" }));
      if (typeof entry.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(entry.date)) {
        meta.append(Object.assign(document.createElement("time"), { dateTime: entry.date, textContent: entry.date }));
      }
      link.append(meta, Object.assign(document.createElement("h2"), { textContent: entry.title }));
      if (typeof entry.description === "string" && entry.description.trim()) {
        link.append(Object.assign(document.createElement("p"), { textContent: entry.description }));
      }
      if (Array.isArray(entry.tags)) {
        const chips = document.createElement("ul");
        chips.className = "tags";
        chips.setAttribute("aria-label", "文章标签");
        for (const tag of entry.tags) {
          if (typeof tag !== "string" || !tag.trim()) continue;
          chips.append(Object.assign(document.createElement("li"), { textContent: tag }));
        }
        if (chips.childElementCount) link.append(chips);
      }
      row.append(link);
      rows.push(row);
      if (rows.length > 20) break;
    }
    if (!rows.length) return;
    const notice = list.querySelector(".empty");
    if (rows.length > 20) {
      const more = notice.querySelector("a");
      more.textContent = "查看全部归档 →";
      more.className = "archive-more";
      list.after(more);
    }
    notice.replaceWith(...rows.slice(0, 20));
    mountSearch();
    enterRows(reader.querySelectorAll(".archive-entry:not([hidden])"));
  }

  // Current static posts include a native outline. Supply the same affordance
  // for older posts and long Blogdesk Markdown, without reparsing their HTML.
  function mountOutline(heading) {
    if (reader.querySelector("details.toc")) return;
    const sections = article.querySelectorAll("h2, h3");
    if (sections.length < 2) return;
    const toc = document.createElement("details");
    toc.className = "toc";
    const links = document.createElement("ul");
    let id = 0;
    for (const section of sections) {
      if (!section.id) {
        while (document.getElementById(`section-${++id}`)) { /* Avoid existing anchors. */ }
        section.id = `section-${id}`;
      }
      const a = document.createElement("a");
      a.href = `#${encodeURIComponent(section.id)}`;
      a.textContent = section.textContent;
      const li = document.createElement("li");
      li.append(a);
      links.append(li);
    }
    toc.append(Object.assign(document.createElement("summary"), { textContent: "本文目录" }), links);
    heading.after(toc);
  }

  function mountArticle() {
    if (!article) return;
    const isDynamic = article.matches("article.prose");
    const heading = reader.querySelector(".post-header, .page-head");
    if (!heading) return;
    if (isDynamic) {
      const post = document.createElement("div");
      post.className = "post";
      heading.before(post);
      heading.className = "post-header";
      article.classList.remove("blog-module");
      post.append(heading, article);
    }
    const back = heading.querySelector(".back-link") || document.createElement("a");
    // Only restore a local list (including its search and page), never an
    // arbitrary referrer or the originating write/login form.
    const from = document.referrer && new URL(document.referrer);
    const source = from && from.origin === location.origin && from.pathname.startsWith(base.pathname)
      ? from.pathname.slice(base.pathname.length) : "";
    const localList = /^(?:blog\/(?:index\.html|archive\/|community\/(?:desk\/)?)?|tags\/[^/]+\/(?:index\.html)?)$/.test(source);
    const target = localList ? source : isDynamic || standalone ? "blog/" : "blog/index.html";
    const label = target.startsWith("tags/") ? "标签" : target.endsWith("desk/") ? "我的投稿" :
      /(?:archive\/|index\.html)$/.test(target) ? "归档" : "博客";
    back.className = "back-link";
    back.href = localList ? from.href : new URL(target, base).href;
    back.textContent = `← 返回${label}`;
    heading.prepend(back);
    const footer = reader.querySelector(".post-footer-top");
    const more = footer?.querySelector("a") || document.createElement("a");
    more.href = back.href;
    more.textContent = back.textContent;
    if (!footer) {
      more.className = "button button-ghost return-list";
      article.after(more);
    }
    mountOutline(heading);

    const top = document.createElement("a");
    top.href = "#main";
    top.className = "reader-top";
    top.setAttribute("aria-label", "返回文章顶部");
    top.title = "返回文章顶部";
    top.hidden = true;
    reader.tabIndex = -1;
    reader.append(top);
    let progress = document.querySelector(".progress-bar");
    if (!progress) {
      progress = document.createElement("div");
      progress.className = "progress-bar";
      progress.setAttribute("aria-hidden", "true");
      document.body.append(progress);
    }
    progress.classList.add("active");

    // Keep the action outside the source text and its horizontal scroll area.
    for (const pre of article.querySelectorAll("pre")) {
      const copy = button("复制", "copy-code");
      copy.setAttribute("aria-live", "polite");
      const block = document.createElement("div");
      block.className = "code-block";
      pre.tabIndex = 0;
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
    // Measure on layout changes (including fonts, images and TOC expansion),
    // not on every scroll event. Never sample layout in the scroll path.
    let end, threshold;
    const update = () => {
      const y = scrollY;
      const ratio = end > 0 ? Math.min(1, Math.max(0, y / end)) : 1;
      progress.style.transform = `scaleX(${ratio})`;
      if (top.hidden !== (y < threshold)) top.hidden = y < threshold;
    };
    const measure = () => {
      end = article.getBoundingClientRect().bottom + scrollY - innerHeight;
      threshold = innerHeight * .7;
      progress.hidden = end <= 0;
      update();
    };
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", measure);
    if (window.ResizeObserver) new ResizeObserver(measure).observe(reader);
    else window.addEventListener("load", measure);
    measure();
  }

  var feedAddress = document.getElementById("feed-url");
  var copyFeed = document.getElementById("copy-feed");
  if (feedAddress && copyFeed) {
    var feedStatus = document.getElementById("feed-status");
    feedAddress.value = document.getElementById("raw-feed").href;
    copyFeed.hidden = false;
    copyFeed.addEventListener("click", async function () {
      try {
        await navigator.clipboard.writeText(feedAddress.value);
        feedStatus.hidden = false;
        feedStatus.textContent = "已复制订阅地址。";
      } catch (error) {
        feedAddress.focus();
        feedAddress.select();
        feedStatus.hidden = false;
        feedStatus.textContent = "已选中订阅地址，请手动复制。";
      }
    });
  }

  // AE-style parent-child null rig entrance: parent carriers absorb spring travel
  // while inner cards keep independent 3D press tilt and hover states.
  const active = new Set();
  function ensureNullCarrier(row) {
    if (row.hasAttribute("data-xg-rig") || row.matches("li.post-item")) return row;
    if (row.matches(".tag-card")) {
      let rig = row.parentElement;
      if (!rig || !rig.classList.contains("xg-null-rig")) {
        rig = document.createElement("div");
        rig.className = "xg-null-rig";
        rig.dataset.xgRig = "";
        row.before(rig);
        rig.append(row);
      }
      return rig;
    }
    return row;
  }
  function enterRows(rows, axis = "y") {
    if (!canMove()) return;
    const onScreen = [];
    for (const raw of rows) {
      const row = ensureNullCarrier(raw);
      const bounds = row.getBoundingClientRect();
      if (bounds.top > innerHeight) break;
      if (bounds.height && bounds.bottom >= 0) onScreen.push(row);
    }
    const styles = getComputedStyle(root);
    const duration = parseFloat(styles.getPropertyValue("--xigua-motion-enter")) || 360;
    const stagger = parseFloat(styles.getPropertyValue("--xigua-motion-stagger")) || 45;
    const easing = styles.getPropertyValue("--xigua-ease-flow").trim() || "cubic-bezier(0.25, 0.72, 0.28, 1)";
    const fromTranslate = axis === "x" ? "28px 0" : "0 14px";
    onScreen.forEach((row, index) => {
      const motion = row.animate([
        { opacity: 0, translate: fromTranslate },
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

  mountSections();
  mountSettings();
  applyPreferences();
  window.addEventListener("storage", event => {
    if ([densityKey, fontKey, THEME_KEY, null].includes(event.key)) applyPreferences();
  });
  window.addEventListener("pageshow", event => { if (event.persisted) applyPreferences(); });
  mountArticle();

  const stream = list?.closest(".blogdesk-main section");
  if (stream) {
    stream.classList.add("feed-module");
    if (!stream.querySelector(".blogdesk-actions")) {
      const title = reader.querySelector(".page-head h1");
      if (title) title.textContent = "新闻与博客";
      document.title = document.title.replace(/^博客/, "新闻与博客");
      const more = list.querySelector('.empty a[href="/blog/archive/"]');
      if (more) {
        more.parentElement.replaceChildren("往期文章", more);
        list.setAttribute("aria-busy", "true");
        showArchive().catch(() => {}).finally(() => list.removeAttribute("aria-busy"));
      } else mountSearch();
    }
  } else if (list || (!desk && path.startsWith("blog/") && !article)) {
    const title = reader.querySelector(".page-head h1");
    if (title && !tags) {
      title.textContent = standalone || path === "blog/" ? "新闻与博客" : "文章归档";
      document.title = document.title.replace(/^(新闻与博客|文章|博客)/, title.textContent);
      reader.querySelector(".page-head > a.button")?.remove();
    }
    if (list) {
      reader.querySelector(".page-head .muted")?.remove();
      mountSearch();
    } else {
      reader.querySelector(".blog-module:has(.search-wrap), .search-wrap")?.remove();
    }
  }
  enterRows(document.querySelectorAll(
    ".page-head, .topic-module, .post-item:not([hidden]), .empty:not([hidden]), .post-header, " +
    ".tag-card, .feed-actions, .not-found, .pagination"
  ));
})();

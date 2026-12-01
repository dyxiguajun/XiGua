/* XiGua — small, dependency-free enhancements. */
(function () {
  "use strict";

  var root = document.documentElement;
  var THEME_KEY = "xigua-theme";

  /* The static blog and Vue homepage share the stored appearance preference. */
  var theme = document.getElementById("theme-select");
  if (theme) {
    var applyTheme = function (mode) {
      if (mode !== "light" && mode !== "dark") mode = "auto";
      theme.value = mode;
      if (mode === "auto") delete root.dataset.theme;
      else root.dataset.theme = mode;
    };
    applyTheme(root.dataset.theme);
    theme.addEventListener("change", function () {
      applyTheme(theme.value);
      try {
        localStorage.setItem(THEME_KEY, theme.value);
      } catch (error) {}
    });
    window.addEventListener("storage", function (event) {
      if (event.key === THEME_KEY || event.key === null) applyTheme(event.newValue);
    });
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

  /* Reading progress --------------------------------------------------- */
  var progress = document.querySelector(".progress-bar");
  if (progress && document.body.classList.contains("page-post")) {
    var updateProgress = function () {
      var scrollable = document.documentElement.scrollHeight - window.innerHeight;
      var ratio = scrollable > 0 ? window.scrollY / scrollable : 0;
      progress.style.transform = "scaleX(" + Math.min(1, Math.max(0, ratio)) + ")";
    };
    window.addEventListener("scroll", updateProgress, { passive: true });
    window.addEventListener("resize", updateProgress);
    updateProgress();
  }

  /* Code block copy buttons -------------------------------------------- */
  document.querySelectorAll(".prose pre").forEach(function (pre) {
    var button = document.createElement("button");
    button.className = "copy-code";
    button.type = "button";
    button.textContent = "复制";
    button.addEventListener("click", function () {
      var code = pre.querySelector("code");
      var text = code ? code.innerText : pre.innerText;
      var done = function () {
        button.textContent = "已复制";
        window.setTimeout(function () {
          button.textContent = "复制";
        }, 1600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () {
          button.textContent = "失败";
        });
      } else {
        var area = document.createElement("textarea");
        area.value = text;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        try {
          document.execCommand("copy");
          done();
        } catch (error) {
          button.textContent = "失败";
        }
        document.body.removeChild(area);
      }
    });
    pre.appendChild(button);
  });

  /* Client-side search on the blog index ------------------------------- */
  var search = document.getElementById("search");
  var list = document.getElementById("post-list");
  if (search) {
    var form = search.form;
    var clear = form.querySelector(".clear-search");
    var count = document.getElementById("search-count");
    search.value = new URLSearchParams(window.location.search).get("q") || "";
    var items = list ? list.querySelectorAll(".post-item") : [];
    var empty = document.getElementById("no-results");

    var filter = function () {
      var query = search.value.trim().toLowerCase();
      var visible = 0;
      items.forEach(function (item) {
        var haystack = (item.dataset.search || item.textContent || "").toLowerCase();
        var match = !query || haystack.indexOf(query) !== -1;
        item.hidden = !match;
        if (match) visible += 1;
      });
      if (empty) empty.hidden = visible !== 0;
      clear.hidden = query === "";
      count.hidden = query === "";
      count.textContent = "找到 " + visible + " 篇文章";
    };

    var reset = function () {
      search.value = "";
      var url = new URL(window.location.href);
      url.searchParams.delete("q");
      window.history.replaceState(null, "", url);
      filter();
    };
    form.addEventListener("reset", function (event) {
      event.preventDefault();
      reset();
      search.focus();
    });
    search.addEventListener("input", filter);
    filter();

    document.addEventListener("keydown", function (event) {
      var target = event.target;
      var typing = target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable);
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "/" && !typing) {
        event.preventDefault();
        search.focus();
      } else if (event.key === "Escape" && document.activeElement === search) {
        reset();
        search.blur();
      }
    });
  }
})();

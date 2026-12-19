import { bindText } from "./locale.js?v=planar-1";

const media = new URL("./media/portfolio/", import.meta.url);
const asset = file => new URL(file, media).href;

function element(tag, className, key, chinese) {
  const node = document.createElement(tag);
  node.className = className;
  if (key) bindText(node, key, chinese);
  return node;
}

function control(name, key, chinese, action) {
  const button = element("button", "portfolio-lite-" + name, key, chinese);
  button.type = "button";
  button.addEventListener("click", action);
  return button;
}

function thumbnail(work, index, open) {
  const button = element("button", "portfolio-lite-tile");
  button.type = "button";
  button.dataset.work = work.id;
  button.setAttribute("aria-haspopup", "dialog");
  button.addEventListener("click", () => open(index));
  const frame = element("span", "portfolio-lite-thumb");
  const image = document.createElement("img");
  image.alt = "";
  image.loading = "lazy";
  image.decoding = "async";
  image.width = work.width;
  image.height = work.height;
  image.addEventListener("error", () => {
    image.hidden = true;
    frame.append(element("span", "portfolio-lite-missing", "portfolioPreviewError", "预览图不可用"));
  }, { once: true });
  image.src = asset(work.thumbnail);
  frame.append(image);
  const caption = element("span", "portfolio-lite-caption");
  const number = element("span", "portfolio-lite-index");
  number.textContent = String(index + 1).padStart(2, "0");
  caption.append(number, work.title);
  if (work.back) {
    button.dataset.hasBack = "";
    frame.append(element("span", "portfolio-lite-badge", "portfolioDoubleSided", "双面"));
  }
  button.append(frame, caption);
  return button;
}

const enter = { duration: 230, easing: "cubic-bezier(.2,.75,.25,1)" };
const rest = { transform: "none", opacity: 1 };
const lowered = { transform: "translateY(18px) scale(.975)", opacity: 0 };

function stopMotion(node) {
  for (const animation of node.getAnimations({ subtree: true })) animation.cancel();
}

// A close or another step can interrupt an entrance. Leave from the visible pose.
function depart(node, target, duration) {
  const { transform, opacity } = getComputedStyle(node);
  for (const animation of node.getAnimations()) animation.cancel();
  return node.animate([{ transform, opacity }, target], { duration, easing: "ease-in" });
}

// Move only the print inside the stable, focusable pointer target.
function attachViewer(dialog, motion, onClose) {
  const object = dialog.querySelector(".portfolio-focus-object");
  const card = object.querySelector(".portfolio-focus-card");
  const front = dialog.querySelector(".portfolio-focus-front");
  const back = dialog.querySelector(".portfolio-focus-back");
  const mark = dialog.querySelector(".portfolio-paper-mark");
  const title = dialog.querySelector("#portfolio-focus-title");
  const header = element("div", "portfolio-lite-header");
  const info = element("div", "portfolio-lite-info");
  const position = element("span", "portfolio-lite-index");
  const obverse = element("span", "portfolio-lite-side", "portfolioFront", "正面");
  const reverse = element("span", "portfolio-lite-side", "portfolioReverse", "背面");
  info.setAttribute("role", "status");
  info.append(position, title, obverse, reverse);
  header.append(info, control("close", "close", "关闭", close));
  dialog.prepend(header);
  const loading = element("span", "portfolio-lite-message", "portfolioLoading", "正在加载画作");
  const error = element("span", "portfolio-lite-message", "portfolioFullError", "原图加载失败");
  error.setAttribute("role", "status");
  object.after(loading, error);
  const actions = element("div", "portfolio-lite-actions");
  const flipButton = control("flip", "portfolioFlip", "翻面", flip);
  flipButton.id = "portfolio-lite-flip";
  actions.append(control("prev", "portfolioPrevious", "← 上一张", () => step(-1)),
    flipButton, control("next", "portfolioNext", "下一张 →", () => step(1)));
  dialog.append(actions);
  object.setAttribute("role", "button");
  object.setAttribute("aria-labelledby", flipButton.id);
  let works, index, origin, pending, closing;

  function showSide(isBack) {
    const work = works[index];
    const side = isBack ? "back" : "front";
    dialog.dataset.side = side;
    obverse.hidden = front.parentElement.hidden = isBack;
    reverse.hidden = back.parentElement.hidden = !isBack;
    front.setAttribute("aria-hidden", String(isBack));
    back.setAttribute("aria-hidden", String(!isBack));
    flipButton.setAttribute("aria-pressed", String(isBack));
    object.setAttribute("aria-pressed", String(isBack));
    const source = isBack ? work.back : work;
    const image = isBack ? back : front;
    error.hidden = true;
    loading.hidden = !source;
    image.hidden = true;
    if (!source) return;
    const url = asset(source.image);
    if (image.src === url && image.complete && image.naturalWidth) {
      image.hidden = false;
      loading.hidden = true;
      return;
    }
    image.alt = work.title;
    image.onload = () => {
      if (dialog.dataset.side !== side) return;
      image.hidden = false;
      loading.hidden = true;
    };
    image.onerror = () => {
      if (dialog.dataset.side !== side) return;
      loading.hidden = true;
      error.hidden = false;
      image.onerror = null;
      if (!isBack) image.src = asset(work.thumbnail);
    };
    image.src = url;
  }

  function clearImages() {
    // A pending reverse must not appear on the next work's blank paper.
    for (const image of [front, back]) {
      image.onload = image.onerror = null;
      image.removeAttribute("src");
    }
  }

  function display({ selected, isBack }) {
    if (index !== selected) {
      clearImages();
      index = selected;
      const work = works[index];
      title.textContent = work.title;
      position.textContent = String(index + 1) + " / " + works.length;
      object.style.setProperty("--work-aspect", work.width / work.height);
      mark.hidden = Boolean(work.back);
      back.parentElement.toggleAttribute("data-paper", !work.back);
    }
    showSide(isBack);
  }

  function show(items, selected) {
    stopMotion(dialog);
    pending = closing = index = undefined;
    works = items;
    origin = selected;
    display({ selected, isBack: false });
    dialog.showModal();
    if (motion.matches) return;
    dialog.animate([{ opacity: 0 }, { opacity: 1 }], enter);
    card.animate([lowered, rest], enter);
  }

  function close() {
    if (!dialog.open || closing) return;
    pending = undefined;
    if (motion.matches) return dialog.close();
    depart(card, lowered, 160);
    const fade = closing = depart(dialog, { opacity: 0 }, 160);
    fade.onfinish = () => {
      if (closing === fade) dialog.close();
    };
  }

  function flip() { step(0); }
  function step(delta) {
    if (closing || !dialog.open) return;
    // Accumulate rapid presses against the destination, not the departing print.
    const next = pending ?? { selected: index, isBack: dialog.dataset.side === "back" };
    next.selected = (next.selected + delta + works.length) % works.length;
    next.isBack = !delta && !next.isBack;
    if (pending) return;
    if (motion.matches) return display(next);
    pending = next;
    const edge = direction => ({
      transform: delta ? "translateX(" + direction * delta * 28 + "px)" : "scaleX(.12)",
      opacity: 0,
    });
    depart(card, edge(-1), 95).onfinish = () => {
      if (pending !== next || !dialog.open) return;
      pending = undefined;
      display(next);
      card.animate([edge(1), rest], { ...enter, duration: 170 });
    };
  }

  let start, swiped;
  object.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0) return;
    start = event;
    swiped = false;
    object.setPointerCapture(event.pointerId);
  });
  object.addEventListener("pointercancel", () => { start = undefined; });
  object.addEventListener("pointerup", event => {
    if (start?.pointerId !== event.pointerId) return;
    const distance = Math.abs(event.clientX - start.clientX);
    swiped = distance > 28 && distance > Math.abs(event.clientY - start.clientY);
    start = undefined;
    if (swiped) flip();
  });
  object.addEventListener("click", event => {
    // A swipe can also generate a click; keyboard/assistive clicks have detail 0.
    if (!swiped || !event.detail) flip();
  });
  object.addEventListener("keydown", event => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    if (!event.repeat) flip();
  });
  dialog.addEventListener("keydown", event => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    step(event.key === "ArrowLeft" ? -1 : 1);
  });
  dialog.addEventListener("click", event => {
    if (event.target === dialog) close();
  });
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    pending = closing = start = undefined;
    stopMotion(dialog);
    clearImages();
    onClose(origin);
  });
  motion.addEventListener("change", () => {
    if (!motion.matches || !dialog.open) return;
    stopMotion(dialog);
    if (closing) dialog.close();
    else if (pending) display(pending);
    pending = closing = undefined;
  });
  return show;
}

export function attachPortfolio(viewport, portfolio, motion) {
  const links = [...portfolio.querySelectorAll(".portfolio-nav a")];
  const zones = links.map(link => portfolio.querySelector(link.hash));
  const heading = portfolio.querySelector("#portfolio-image-title");
  const status = portfolio.querySelector(".portfolio-load");
  const error = element("p", "portfolio-lite-error", "portfolioLoadError", "画作加载失败");
  const retry = control("retry", "portfolioRetry", "重新加载", () => {
    heading.focus();
    void load();
  });
  error.setAttribute("role", "status");
  error.hidden = retry.hidden = true;
  const grid = element("div", "portfolio-lite-grid");
  const hint = element("p", "portfolio-lite-hint", "portfolioHint", "打开作品可查看正反面，也可用方向键浏览。");
  heading.classList.remove("portfolio-visually-hidden");
  portfolio.querySelector(".portfolio-lens").replaceWith(hint, grid);
  status.after(error, retry);
  let active = false, loading = false, selection = -1, revealPending = false;
  const dialog = portfolio.querySelector(".portfolio-focus");
  const show = attachViewer(dialog, motion, index => {
    if (active) grid.children[index].focus({ preventScroll: true });
  });

  // Reveal a single, bounded batch per visit, including on short viewports where
  // the cover initially pushes the whole grid below the fold.
  function revealTiles(bounds) {
    if (!grid.childElementCount || grid.getBoundingClientRect().top >= bounds.bottom) return;
    revealPending = false;
    const visible = [];
    for (const tile of grid.children) {
      const rect = tile.getBoundingClientRect();
      if (rect.top >= bounds.bottom || visible.length === 6) break;
      if (rect.bottom > bounds.top) visible.push(tile);
    }
    visible.forEach((tile, index) => {
      tile.animate([{ transform: "translateY(14px)", opacity: 0 }, rest], {
        ...enter, delay: index * 30, fill: "backwards",
      });
    });
  }

  motion.addEventListener("change", () => {
    if (!motion.matches) return;
    revealPending = false;
    stopMotion(grid);
  });
  grid.addEventListener("focusin", event => stopMotion(event.target));

  async function load() {
    if (loading || grid.childElementCount) return;
    loading = true;
    status.hidden = false;
    error.hidden = retry.hidden = true;
    try {
      const response = await fetch(asset("works.json"));
      if (!response.ok) throw new Error("Portfolio unavailable");
      const works = await response.json();
      if (!active) return;
      if (!Array.isArray(works) || !works.length) throw new Error("Empty portfolio");
      const open = index => show(works, index);
      grid.append(...works.map((work, index) => thumbnail(work, index, open)));
      heading.dataset.total = works.length;
      syncNavigation();
    } catch {
      error.hidden = retry.hidden = false;
    } finally {
      status.hidden = true;
      loading = false;
    }
  }

  grid.addEventListener("keydown", event => {
    const button = event.target.closest("button");
    if (!button || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    const index = Array.prototype.indexOf.call(grid.children, button);
    const columns = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
    const next = { ArrowLeft: index - 1, ArrowRight: index + 1, ArrowUp: index - columns,
      ArrowDown: index + columns, Home: 0, End: grid.childElementCount - 1 }[event.key];
    event.preventDefault();
    grid.children[next]?.focus();
  });

  function syncNavigation() {
    if (!active) return;
    const bounds = viewport.getBoundingClientRect();
    if (revealPending && !motion.matches) revealTiles(bounds);
    const marker = bounds.top + viewport.clientHeight * .38;
    const current = zones.reduce((last, zone, i) => zone.getBoundingClientRect().top <= marker ? i : last, -1);
    if (current === selection) return;
    links[selection]?.removeAttribute("aria-current");
    links[current]?.setAttribute("aria-current", "location");
    selection = current;
  }

  for (const link of [...links, portfolio.querySelector(".portfolio-explore")]) {
    link.addEventListener("click", event => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const zone = portfolio.querySelector(link.hash);
      const top = zone.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop;
      viewport.scrollTo({ top, behavior: motion.matches ? "instant" : "smooth" });
      const title = zone.querySelector("h3");
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
    });
  }

  function setActive(next) {
    if (active === next) return;
    active = next;
    grid.hidden = !active;
    if (active) {
      revealPending = !motion.matches;
      void load();
      syncNavigation();
      viewport.addEventListener("scroll", syncNavigation, { passive: true });
      window.addEventListener("resize", syncNavigation);
    } else {
      stopMotion(grid);
      viewport.removeEventListener("scroll", syncNavigation);
      window.removeEventListener("resize", syncNavigation);
      if (dialog.open) dialog.close();
    }
  }

  // The flat gallery has no intermediate globe to return to.
  return { setActive, returnToGlobe: () => false };
}

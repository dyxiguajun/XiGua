import { clamp } from "./geometry.js";
import { loadPortfolioWorks, makePortfolioLayout } from "./portfolio-art.js";
import { attachPortfolioViewer } from "./portfolio-viewer.js";

const mix = (a, b, progress) => a + (b - a) * progress;
const smooth = value => value * value * (3 - 2 * value);

const columnOffset = column => Math.abs(column % 2) * .5;
const COLUMN_SPEED_PX_PER_SECOND = 10;
const THUMBNAIL_FADE_MS = 240;

export function attachPortfolio(viewport, portfolio, motion) {
  const canvas = portfolio.querySelector(".portfolio-lens");
  const context = canvas.getContext("2d");
  const gallery = portfolio.querySelector("#portfolio-images");
  const galleryTitle = gallery.querySelector("#portfolio-image-title");
  const explore = portfolio.querySelector(".portfolio-explore");
  const stage = canvas.parentElement;
  const status = portfolio.querySelector(".portfolio-load");
  const dialog = portfolio.querySelector(".portfolio-focus");
  const viewer = attachPortfolioViewer(dialog, motion, () => {
    selectedCell = undefined;
    if (active) canvas.focus({ preventScroll: true });
    refresh();
  });
  const links = [...portfolio.querySelectorAll(".portfolio-nav a")];
  const zones = links.map(link => portfolio.querySelector(link.getAttribute("href")));
  const pointer = { x: 0, y: 0, presence: 0, inside: false };
  const pan = { x: 0, y: 0, toX: 0, toY: 0 };
  const thumbnailStarts = new WeakMap();
  let layout, loading, drawn = [];
  let active = false, frame = 0, last = 0, zoom = 0, columnTravel = 0;
  let width = 0, height = 0, dpr = 1;
  let drag, gridOverride = false;
  let selectedCell;

  function positionOf(element) {
    return element.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop;
  }

  function scrollTo(top) {
    viewport.scrollTo({ top, behavior: motion.matches ? "instant" : "smooth" });
  }

  function syncNavigation() {
    if (!active) return;
    const start = positionOf(gallery);
    const imageScroll = viewport.scrollTop - start;
    const end = Math.max(1, gallery.offsetHeight - stage.offsetHeight);
    if (imageScroll >= end * .65) gridOverride = false;
    document.documentElement.toggleAttribute("data-portfolio-grid", imageScroll >= 0
      && imageScroll < gallery.offsetHeight - viewport.clientHeight * .4 && (gridOverride || imageScroll > end * .65));
    const marker = viewport.scrollTop + viewport.clientHeight * .38;
    const selection = zones.reduce((current, zone, index) => positionOf(zone) <= marker ? index : current, -1);
    links.forEach((link, index) => {
      if (index === selection) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }

  function setActive(next) {
    if (active === next) return;
    active = next;
    if (!next) {
      cancelAnimationFrame(frame);
      frame = 0;
      pointer.inside = false;
      drag = undefined;
      gridOverride = false;
      document.documentElement.removeAttribute("data-portfolio-grid");
      viewer.hide();
      return;
    }
    zoom = 0;
    last = 0;
    if (!layout && !loading) {
      status.hidden = false;
      loading = loadPortfolioWorks(refresh).then(works => {
        layout = makePortfolioLayout(works);
        status.hidden = true;
        refresh();
      }).catch(() => {
        status.dataset.i18n = "portfolioLoadError";
        status.textContent = document.documentElement.lang === "en" ? "Artwork could not load." : "画作加载失败";
      }).finally(() => { loading = undefined; });
    }
    syncNavigation();
    refresh();
  }

  function returnToGlobe() {
    if (!document.documentElement.hasAttribute("data-portfolio-grid")) return false;
    gridOverride = false;
    scrollTo(positionOf(gallery));
    return true;
  }

  function expandGrid(tile) {
    gridOverride = true;
    pan.toX = -tile.i;
    pan.toY = -tile.j - offsetForColumn(tile.i);
    syncNavigation();
    scrollTo(positionOf(gallery) + gallery.offsetHeight - stage.offsetHeight);
  }

  function refresh() {
    if (active && !frame) frame = requestAnimationFrame(paint);
  }

  function offsetForColumn(column) {
    return columnOffset(column) + (column % 2 === 0 ? -columnTravel : columnTravel);
  }

  function syncSize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const resolution = Math.min(2, devicePixelRatio || 1);
    if (w === width && h === height && resolution === dpr) return;
    width = w;
    height = h;
    dpr = resolution;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }

  function drawBackdrop(cx, cy, radius) {
    context.fillStyle = "#0a09102b";
    context.fillRect(0, 0, width, height);
    if (zoom > .99) return;
    context.save();
    context.globalAlpha = 1 - zoom;
    const backdrop = context.createRadialGradient(cx, cy, radius * .1, cx, cy, radius * 1.18);
    backdrop.addColorStop(0, "#9b89bd22");
    backdrop.addColorStop(.79, "#5247620e");
    backdrop.addColorStop(1, "#53456d00");
    context.fillStyle = backdrop;
    context.fillRect(cx - radius * 1.18, cy - radius * 1.18, radius * 2.36, radius * 2.36);
    context.strokeStyle = "#c8b9e328";
    context.lineWidth = 1;
    for (const ring of [1, 1.045, 1.09]) {
      context.beginPath();
      context.arc(cx, cy, radius * ring, 0, Math.PI * 2);
      context.stroke();
    }
    const shadow = context.createRadialGradient(cx, cy + radius * 1.15, 0, cx, cy + radius * 1.15, radius * .76);
    shadow.addColorStop(0, "#040308d9");
    shadow.addColorStop(1, "#04030800");
    context.translate(cx, cy + radius * 1.15);
    context.scale(1, .14);
    context.translate(-cx, -cy - radius * 1.15);
    context.fillStyle = shadow;
    context.fillRect(cx - radius, cy + radius * .15, radius * 2, radius * 2);
    context.restore();
  }

  function drawTile(tile) {
    const { item, x, y, w, h, opacity, magnify } = tile;
    const radius = Math.min(9, h * .15, w * .09);
    const left = x - w / 2, top = y - h / 2;
    context.save();
    context.globalAlpha = opacity;
    context.beginPath();
    context.roundRect(left, top, w, h, radius);
    context.clip();
    context.drawImage(item.picture, left, top, w, h);
    context.restore();
    context.globalAlpha = opacity;
    context.strokeStyle = magnify > .28 ? "#ded2f2ab" : "#ede0fa39";
    context.lineWidth = magnify > .28 ? 1.3 : .8;
    context.beginPath();
    context.roundRect(left, top, w, h, radius);
    context.stroke();
    context.globalAlpha = 1;
  }

  function paint(now) {
    frame = 0;
    if (!active || document.hidden) return;
    const bounds = stage.getBoundingClientRect();
    if (bounds.bottom <= 0 || bounds.top >= viewport.clientHeight) {
      last = 0;
      return;
    }
    syncSize();
    if (!context || !width || !height || !layout) return;
    const elapsed = last ? (now - last) / 1000 : 0;
    const dt = last ? Math.min(.05, elapsed) : 1 / 60;
    last = now;
    const speed = motion.matches ? 1 : 1 - Math.exp(-dt / .095);
    const travel = Math.max(1, gallery.offsetHeight - stage.offsetHeight);
    const target = clamp((viewport.scrollTop - positionOf(gallery)) / travel);
    zoom = mix(zoom, target, speed);
    const flat = smooth(zoom);
    pointer.presence = mix(pointer.presence, pointer.inside && !drag && !motion.matches && !dialog.open ? 1 : 0, speed);
    pan.x = mix(pan.x, pan.toX, drag || motion.matches ? 1 : speed);
    pan.y = mix(pan.y, pan.toY, drag || motion.matches ? 1 : speed);

    const narrow = width < 680;
    const radius = Math.min(width * (narrow ? .43 : .32), height * (narrow ? .29 : .34));
    const lensStep = radius * .30, lensRow = lensStep * .79;
    const colStep = width / (narrow ? 2.4 : width < 1100 ? 3.5 : 4.6);
    const rowStep = Math.max(height * .25, colStep * .72);
    if (!motion.matches && !drag && !dialog.open) {
      const pixelsPerRow = mix(lensRow, rowStep, flat);
      columnTravel = (columnTravel + elapsed * COLUMN_SPEED_PX_PER_SECOND / pixelsPerRow) % layout.rows;
    }
    const cx = width / 2, cy = height * (narrow ? .56 : .51);
    const current = [];
    const originX = Math.round(-pan.x);
    const rimX = (pointer.x - cx) / Math.max(1, radius);
    const rimY = (pointer.y - cy) / Math.max(1, radius);
    const rimDistance = Math.hypot(rimX, rimY);
    const rim = smooth(clamp((rimDistance - .82) / .36)) * clamp((1.38 - rimDistance) / .23) * pointer.presence * (1 - flat);
    for (let i = originX - 7; i <= originX + 7; i++) {
      const u = i + pan.x;
      const columnY = pan.y + offsetForColumn(i);
      const originY = Math.round(-columnY);
      for (let j = originY - 8; j <= originY + 8; j++) {
        const v = j + columnY;
        const ax = (u - rimX * rim * .48) * lensStep;
        const ay = (v - rimY * rim * .48) * lensRow;
        const distance = Math.hypot(ax, ay);
        const angle = distance / Math.max(1, radius);
        const safeAngle = Math.min(1.61, angle);
        const scale = safeAngle ? Math.sin(safeAngle) / safeAngle : 1;
        const radial = Math.max(0, Math.cos(safeAngle)) / scale;
        const ux = distance ? ax / distance : 0, uy = distance ? ay / distance : 0;
        const lensAlpha = smooth(clamp((1.57 - angle) / .52));
        const gx = u * colStep, gy = v * rowStep;
        const edgeX = Math.min(cx + gx, width - cx - gx) / colStep;
        const edgeY = Math.min(cy + gy, height - cy - gy) / rowStep;
        const gridAlpha = smooth(clamp((Math.min(edgeX, edgeY) + .3) / .78));
        const edgeAlpha = mix(lensAlpha, gridAlpha, flat);
        if (edgeAlpha < .008) continue;
        const item = layout.at(i, j);
        if (!item?.picture.naturalWidth) continue;
        if (!thumbnailStarts.has(item)) thumbnailStarts.set(item, now);
        const reveal = motion.matches ? 1 : smooth(clamp((now - thumbnailStarts.get(item)) / THUMBNAIL_FADE_MS));
        const opacity = edgeAlpha * reveal;
        if (opacity < .008) continue;
        const ratio = item.width / item.height;
        const baseLensW = Math.min(lensStep * .86, lensRow * .92 * ratio);
        const baseGridW = Math.min(colStep * .78, rowStep * .78 * ratio);
        let x = cx + mix(ax * scale, gx, flat);
        let y = cy + mix(ay * scale, gy, flat);
        const distanceToPointer = Math.hypot(x - pointer.x, y - pointer.y);
        const falloff = mix(lensStep * 1.25, colStep * .55, flat);
        const magnify = Math.exp(-((distanceToPointer / falloff) ** 2)) * pointer.presence;
        const grow = magnify * mix(.55, .16, flat);
        x += (x - pointer.x) * grow * .38;
        y += (y - pointer.y) * grow * .38;
        const w = mix(baseLensW * scale * (1 - (1 - radial) * ux * ux), baseGridW, flat) * (1 + grow);
        const h = mix(baseLensW / ratio * scale * (1 - (1 - radial) * uy * uy), baseGridW / ratio, flat) * (1 + grow);
        if (w < 1 || h < 1) continue;
        current.push({ item, i, j, x, y, w, h, opacity, magnify, depth: Math.cos(safeAngle) * (1 - flat) + magnify * 4 });
      }
    }
    current.sort((a, b) => a.depth - b.depth);
    drawn = current;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    drawBackdrop(cx, cy, radius);
    for (const tile of current) {
      if (tile.i !== selectedCell?.i || tile.j !== selectedCell?.j) drawTile(tile);
    }
    const hovered = pointer.inside && !drag ? hit(pointer.x, pointer.y) : undefined;
    canvas.toggleAttribute("data-hot", Boolean(hovered));
    if (!motion.matches || Math.abs(zoom - target) > .002) refresh();
  }

  function hit(x, y) {
    return drawn.findLast(tile => tile.opacity > .24
      && Math.abs(x - tile.x) <= tile.w / 2 && Math.abs(y - tile.y) <= tile.h / 2);
  }

  function select(tile) {
    if (!tile || dialog.open) return;
    if (zoom < .76) {
      if (!gridOverride) expandGrid(tile);
      return;
    }
    selectedCell = tile;
    viewer.show(tile.item, tileRect(tile), () => {
      const current = drawn.find(({ i, j }) => i === tile.i && j === tile.j);
      return tileRect(current ?? tile);
    });
  }

  function tileRect(tile) {
    const box = canvas.getBoundingClientRect();
    return {
      left: box.left + tile.x - tile.w / 2,
      top: box.top + tile.y - tile.h / 2,
      width: tile.w,
      height: tile.h,
    };
  }

  function position(event) {
    const bounds = canvas.getBoundingClientRect();
    pointer.x = event.clientX - bounds.left;
    pointer.y = event.clientY - bounds.top;
  }
  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    position(event);
    drag = { id: event.pointerId, x: pointer.x, y: pointer.y, panX: pan.x, panY: pan.y, moved: false };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", event => {
    position(event);
    pointer.inside = event.pointerType === "mouse";
    if (drag?.id === event.pointerId) {
      const dx = pointer.x - drag.x, dy = pointer.y - drag.y;
      if (Math.hypot(dx, dy) > 5) drag.moved = true;
      if (drag.moved) {
        canvas.setAttribute("data-drag", "");
        const lens = Math.min(width * .36, height * .33) * .3;
        pan.toX = drag.panX + dx / mix(lens, width / 4, zoom);
        pan.toY = drag.panY + dy / mix(lens * .79, height * .28, zoom);
      }
    }
    refresh();
  });
  canvas.addEventListener("pointerleave", () => { pointer.inside = false; refresh(); });
  canvas.addEventListener("pointerup", event => {
    if (drag?.id !== event.pointerId) return;
    position(event);
    if (!drag.moved) select(hit(pointer.x, pointer.y));
    drag = undefined;
    canvas.removeAttribute("data-drag");
    refresh();
  });
  canvas.addEventListener("pointercancel", () => {
    drag = undefined;
    canvas.removeAttribute("data-drag");
  });
  canvas.addEventListener("wheel", event => {
    if (zoom < .75 || (!event.shiftKey && Math.abs(event.deltaX) <= Math.abs(event.deltaY))) return;
    event.preventDefault();
    pan.toX -= (event.shiftKey ? event.deltaY || event.deltaX : event.deltaX) / Math.max(1, width / 4);
    refresh();
  }, { passive: false });
  canvas.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      select(hit(width / 2, height * (width < 680 ? .56 : .51)) ?? drawn.at(-1));
      return;
    }
    const direction = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key];
    if (!direction) return;
    event.preventDefault();
    pan.toX += direction[0];
    pan.toY += direction[1];
    refresh();
  });
  function jumpToZone(event, zone) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    scrollTo(positionOf(zone));
    return true;
  }
  links.forEach((link, i) => link.addEventListener("click", event => jumpToZone(event, zones[i])));
  explore.addEventListener("click", event => {
    if (jumpToZone(event, gallery)) galleryTitle.focus({ preventScroll: true });
  });
  viewport.addEventListener("scroll", () => { syncNavigation(); refresh(); }, { passive: true });
  window.addEventListener("resize", refresh, { passive: true });
  document.addEventListener("visibilitychange", () => {
    last = 0;
    refresh();
  });
  motion.addEventListener("change", refresh);
  return { setActive, returnToGlobe };
}

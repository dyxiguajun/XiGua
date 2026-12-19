import { stepSpring } from "./motion.js";
import { saveAboutMode } from "../assets/about-mode.js";
import { playSettingsRows } from "../assets/settings-entrance.js?v=studio-edge";

const DRAWER_DURATION = 360;
const DRAWER_EASE = "cubic-bezier(.23,1,.32,1)";
const OUTSIDE = "translateX(calc(100% + 72px - var(--studio-edge)))";
const ROW_DISTANCE = 56;
const ROW_FADE_LIMIT = .76;
const BACKDROP_EXIT = 250;

export function attachStudio({ motion, currentLanguage, changeLanguage, getGraphics }) {
  const root = document.documentElement;
  const drawer = document.querySelector(".facet-studio");
  const trigger = document.querySelector(".facet-studio-toggle");
  const glow = drawer.querySelector(".studio-pointer-glow");
  const hover = matchMedia("(hover: hover) and (pointer: fine)");
  const mobile = matchMedia("(width <= 700px), (pointer: coarse) and (height <= 600px) and (width <= 950px)");
  const sliders = [...drawer.querySelectorAll('input[type="range"]')];
  const rows = [...drawer.querySelectorAll("[data-settings-motion-row]")]
    .map(element => ({ element, value: 0, velocity: 0 }));
  let animation;
  let rowEntrance;
  let closing = false;
  let rowFrame = 0;
  let finishRows;
  const pose = Array.from({ length: 3 }, () => ({ value: 0, velocity: 0, target: 0 }));
  let hoverFrame = 0;
  let lastHoverTime = 0;

  for (const option of drawer.querySelectorAll('input[name="language"]')) {
    option.checked = option.value === currentLanguage;
  }

  const lite = root.dataset.aboutMode === "lite";
  const lowPower = drawer.querySelector("#studio-low-power");
  lowPower.checked = lite;
  lowPower.addEventListener("change", () => {
    // Only an explicit toggle changes the preference. A stale deep-link override
    // must not silently undo the choice, even if storage is unavailable.
    const choice = lowPower.checked ? "lite" : "standard";
    const url = new URL(location.href);
    if (saveAboutMode(choice)) url.searchParams.delete("mode");
    else url.searchParams.set("mode", choice);
    if (url.href === location.href) location.reload();
    else location.replace(url.href);
  });

  const surface = lite ? root : drawer;
  function syncGraphics(graphics = getGraphics()) {
    for (const input of sliders) {
      const value = input.valueAsNumber;
      input.parentElement.querySelector("output").value = value.toFixed(2);
      surface.style.setProperty(`--sample-${input.name}`, value);
      graphics?.setMaterial(input.name, value);
    }
  }

  function resetHover() {
    cancelAnimationFrame(hoverFrame);
    hoverFrame = 0;
    for (const axis of pose) axis.value = axis.velocity = axis.target = 0;
    delete drawer.dataset.pointerGlow;
    drawer.style.removeProperty("transform");
  }

  function drawHover(now) {
    hoverFrame = 0;
    const dt = Math.min(.032, Math.max(0, (now - lastHoverTime) / 1000));
    lastHoverTime = now;
    for (const axis of pose) stepSpring(axis, axis.target, dt);
    const settled = pose.every(axis => Math.abs(axis.target - axis.value) < .012 && Math.abs(axis.velocity) < .05);
    if (settled && !drawer.hasAttribute("data-pointer-glow")) {
      resetHover();
      return;
    }
    if (settled) {
      for (const axis of pose) {
        axis.value = axis.target;
        axis.velocity = 0;
      }
    }
    const [x, y, lift] = pose.map(axis => axis.value);
    drawer.style.transform = `perspective(1100px) translateZ(${lift}px) rotateX(${x}deg) rotateY(${y}deg)`;
    if (!settled) hoverFrame = requestAnimationFrame(drawHover);
  }

  function aimHover(x, y, lift) {
    pose[0].target = x;
    pose[1].target = y;
    pose[2].target = lift;
    if (hoverFrame) return;
    lastHoverTime = performance.now();
    hoverFrame = requestAnimationFrame(drawHover);
  }

  function releaseHover() {
    if (!drawer.hasAttribute("data-pointer-glow")) return;
    delete drawer.dataset.pointerGlow;
    aimHover(0, 0, 0);
  }

  function cancelRowEntrance() {
    rowEntrance?.cancel();
    rowEntrance = undefined;
  }

  function endRows() {
    cancelRowEntrance();
    cancelAnimationFrame(rowFrame);
    rowFrame = 0;
    for (const row of rows) {
      row.value = row.velocity = 0;
      row.element.style.removeProperty("transform");
      row.element.style.removeProperty("opacity");
    }
    finishRows?.();
    finishRows = undefined;
  }

  function setRowPose(row) {
    row.element.style.transform = `translate3d(${row.value * ROW_DISTANCE}px, 0, 0)`;
    row.element.style.opacity = Math.min(1, Math.max(0, 1 - row.value / ROW_FADE_LIMIT));
  }

  function exitRows() {
    const positions = rows.map(({ element }) => {
      const { transform } = getComputedStyle(element);
      return transform === "none" ? 0 : new DOMMatrixReadOnly(transform).m41;
    });
    cancelRowEntrance();
    rows.forEach((row, index) => {
      row.value = positions[index] / ROW_DISTANCE;
      row.velocity = 0;
      setRowPose(row);
    });
    const started = performance.now();
    let previous = started;

    return new Promise(resolve => {
      finishRows = resolve;
      function draw(now) {
        const frameTime = Math.max(0, Math.min(32, now - previous));
        previous = now;
        for (const row of rows) {
          stepSpring(row, 1, frameTime * .0009);
          setRowPose(row);
        }
        if (now - started < BACKDROP_EXIT || rows.some(row => row.value < ROW_FADE_LIMIT)) {
          rowFrame = requestAnimationFrame(draw);
        } else {
          rowFrame = 0;
          finishRows = undefined;
          resolve();
        }
      }
      rowFrame = requestAnimationFrame(draw);
    });
  }

  drawer.addEventListener("pointermove", event => {
    if (lite || mobile.matches || !hover.matches || motion.matches || event.pointerType !== "mouse" || event.buttons
      || !drawer.open || closing || animation?.playState === "running") return;
    const { offsetHeight, scrollTop } = drawer;
    const width = glow.parentElement.offsetWidth;
    const { top } = getComputedStyle(drawer);
    const x = event.clientX - (innerWidth - drawer.offsetWidth);
    const y = event.clientY - parseFloat(top);
    if (x < 0 || x > width || y < 0 || y > offsetHeight) {
      releaseHover();
      return;
    }
    const tipX = (2 * y / offsetHeight - 1) * 3.5;
    const tipY = (2 * x / width - 1) * 4.5;
    glow.style.transform = `translate3d(${x}px, ${y + scrollTop}px, 0)`;
    drawer.dataset.pointerGlow = "";
    aimHover(tipX, tipY, 9);
  });
  drawer.addEventListener("pointerleave", releaseHover);
  hover.addEventListener("change", resetHover);

  function open(event) {
    if (drawer.open) return;
    drawer.showModal();
    drawer.scrollTop = 0;
    trigger.setAttribute("aria-expanded", "true");
    root.dataset.studioOpen = "";
    syncGraphics();
    if (lite && !motion.matches) {
      animation = drawer.animate([
        { transform: "translateX(56px)", opacity: 0 },
        { transform: "translateX(0)", opacity: 1 },
      ], { id: "planar-studio-in", duration: 260, easing: DRAWER_EASE });
      rowEntrance = playSettingsRows(drawer, { distance: 34 });
    } else if (!motion.matches && event.detail > 0) {
      rowEntrance = playSettingsRows(drawer, { distance: drawer.offsetWidth });
    }
  }

  async function close(byPointer = true) {
    if (!drawer.open || closing) return;
    closing = true;
    delete root.dataset.studioOpen;
    if (mobile.matches && !lite) {
      if (!motion.matches && byPointer) await exitRows();
      else endRows();
    } else if (!motion.matches) {
      rowEntrance?.pause();
      const { transform, opacity } = getComputedStyle(drawer);
      resetHover();
      animation?.cancel();
      animation = drawer.animate(
        [{ transform, opacity }, { transform: lite ? "translateX(48px)" : OUTSIDE, opacity: lite ? 0 : .35 }],
        { duration: lite ? 180 : DRAWER_DURATION, easing: DRAWER_EASE, fill: "forwards" },
      );
      try { await animation.finished; } catch { /* Finish closing when motion preferences change. */ }
    }
    drawer.close();
  }

  trigger.addEventListener("click", open);
  drawer.addEventListener("keydown", event => {
    if (event.key !== "Tab" || closing || !rowEntrance) return;
    rowEntrance.finish();
    drawer.scrollLeft = 0;
  });
  drawer.querySelector("[data-close-studio]").addEventListener("click", event => void close(event.detail > 0));
  drawer.addEventListener("cancel", event => {
    event.preventDefault();
    void close(false);
  });
  drawer.addEventListener("click", event => {
    if (event.target !== drawer) return;
    const rect = drawer.getBoundingClientRect();
    const { paddingRight, paddingLeft } = getComputedStyle(drawer);
    const rightGutter = mobile.matches ? 0 : parseFloat(paddingRight) - parseFloat(paddingLeft);
    if (event.clientX < rect.left || event.clientX > rect.right - rightGutter
      || event.clientY < rect.top || event.clientY > rect.bottom) void close();
  });
  drawer.addEventListener("close", () => {
    if (drawer.open) return;
    endRows();
    animation?.cancel();
    animation = undefined;
    closing = false;
    resetHover();
    delete root.dataset.studioOpen;
    trigger.setAttribute("aria-expanded", "false");
    trigger.focus({ preventScroll: true });
  });
  drawer.addEventListener("input", event => {
    if (sliders.includes(event.target)) syncGraphics();
  });
  drawer.addEventListener("change", event => {
    if (event.target.matches('input[name="language"]:checked')) changeLanguage(event.target.value);
  });
  motion.addEventListener("change", () => {
    if (!motion.matches) return;
    endRows();
    resetHover();
    animation?.finish();
  });
  mobile.addEventListener("change", () => {
    endRows();
    resetHover();
    if (closing) animation?.finish();
    else animation?.cancel();
  });
  return { syncGraphics };
}


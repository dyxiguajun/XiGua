import { stepSpring } from "./motion.js";

const DRAWER_DURATION = 360;
const DRAWER_EASE = "cubic-bezier(.23,1,.32,1)";
const OUTSIDE = "translateX(calc(100% + 72px))";
const ROW_DISTANCE = 56;
const ROW_FADE_LIMIT = .76;
const ROW_DELAYS = [0, 48, 104, 166, 234];
const BACKDROP_EXIT = 250;

export function attachStudio({ motion, currentLanguage, changeLanguage, getGraphics }) {
  const root = document.documentElement;
  const drawer = document.querySelector(".facet-studio");
  const trigger = document.querySelector(".facet-studio-toggle");
  const glow = drawer.querySelector(".studio-pointer-glow");
  const hover = matchMedia("(hover: hover) and (pointer: fine)");
  const mobile = matchMedia("(width <= 700px), (pointer: coarse) and (height <= 600px) and (width <= 950px)");
  const sliders = [...drawer.querySelectorAll('input[type="range"]')];
  const rows = [...drawer.querySelectorAll(".studio-header, .studio-fields:not(.studio-language) > legend, .studio-range, .studio-language")]
    .map((element, index) => ({ element, delay: ROW_DELAYS[index] ?? ROW_DELAYS.at(-1), value: 0, velocity: 0 }));
  let animation;
  let closing = false;
  let rowFrame = 0;
  let finishRows;
  const pose = Array.from({ length: 3 }, () => ({ value: 0, velocity: 0, target: 0 }));
  let hoverFrame = 0;
  let lastHoverTime = 0;

  for (const option of drawer.querySelectorAll('input[name="language"]')) {
    option.checked = option.value === currentLanguage;
  }

  function syncGraphics(graphics = getGraphics()) {
    for (const input of sliders) {
      const value = input.valueAsNumber;
      input.parentElement.querySelector("output").value = value.toFixed(2);
      drawer.style.setProperty(`--sample-${input.name}`, value);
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

  function endRows() {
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

  function moveRows(opening) {
    cancelAnimationFrame(rowFrame);
    finishRows?.();
    const target = opening ? 0 : 1;
    const started = performance.now();
    let previous = started;
    let elapsed = 0;
    if (opening) {
      for (const row of rows) {
        row.value = 1;
        row.velocity = 0;
        setRowPose(row);
      }
    }

    return new Promise(resolve => {
      finishRows = resolve;
      function draw(now) {
        const frameTime = Math.max(0, Math.min(32, now - previous));
        elapsed += frameTime;
        previous = now;
        let settled = true;
        for (const row of rows) {
          const age = elapsed - (opening ? row.delay : 0);
          if (age > 0) {
            stepSpring(row, target, Math.min(frameTime, age) * .0009);
            setRowPose(row);
          }
          const finished = opening
            ? age > 0 && Math.abs(row.value) < .005 && Math.abs(row.velocity) < .05
            : row.value >= ROW_FADE_LIMIT;
          settled &&= finished;
        }
        if (!settled || (!opening && now - started < BACKDROP_EXIT)) {
          rowFrame = requestAnimationFrame(draw);
        } else if (opening) {
          endRows();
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
    if (mobile.matches || !hover.matches || motion.matches || event.pointerType !== "mouse" || event.buttons
      || !drawer.open || closing || animation?.playState === "running") return;
    const { offsetWidth, offsetHeight, scrollTop } = drawer;
    const { right, top } = getComputedStyle(drawer);
    const x = event.clientX - (innerWidth - parseFloat(right) - offsetWidth);
    const y = event.clientY - parseFloat(top);
    if (x < 0 || x > offsetWidth || y < 0 || y > offsetHeight) {
      releaseHover();
      return;
    }
    const tipX = (2 * y / offsetHeight - 1) * 3.5;
    const tipY = (2 * x / offsetWidth - 1) * 4.5;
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
    if (mobile.matches) {
      if (!motion.matches && event.detail > 0) void moveRows(true);
    } else if (!motion.matches) {
      animation = drawer.animate(
        [{ transform: OUTSIDE, opacity: .35 }, { transform: "none", opacity: 1 }],
        { delay: 45, duration: DRAWER_DURATION, easing: DRAWER_EASE, fill: "backwards" },
      );
    }
  }

  async function close(byPointer = true) {
    if (!drawer.open || closing) return;
    closing = true;
    delete root.dataset.studioOpen;
    if (mobile.matches) {
      if (!motion.matches && byPointer) await moveRows(false);
      else endRows();
    } else if (!motion.matches) {
      const { transform, opacity } = getComputedStyle(drawer);
      resetHover();
      animation?.cancel();
      animation = drawer.animate(
        [{ transform, opacity }, { transform: OUTSIDE, opacity: .35 }],
        { duration: DRAWER_DURATION, easing: DRAWER_EASE, fill: "forwards" },
      );
      try { await animation.finished; } catch { /* Finish closing when motion preferences change. */ }
    }
    drawer.close();
  }

  trigger.addEventListener("click", open);
  drawer.querySelector("[data-close-studio]").addEventListener("click", event => void close(event.detail > 0));
  drawer.addEventListener("cancel", event => {
    event.preventDefault();
    void close(false);
  });
  drawer.addEventListener("click", event => {
    if (event.target !== drawer) return;
    const rect = drawer.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right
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


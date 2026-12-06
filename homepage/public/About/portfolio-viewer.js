import { stepSpring } from "./motion.js";

const ease = "cubic-bezier(.23,1,.32,1)";
const springState = () => ({ value: 0, velocity: 0, target: 0 });

export function attachPortfolioViewer(dialog, motion, onClose) {
  const object = dialog.querySelector(".portfolio-focus-object");
  const card = dialog.querySelector(".portfolio-focus-card");
  const front = card.querySelector(".portfolio-focus-front");
  const back = card.querySelector(".portfolio-focus-back");
  const paperMark = card.querySelector(".portfolio-paper-mark");
  const title = dialog.querySelector("#portfolio-focus-title");
  const reverseTitle = card.querySelector(".portfolio-focus-face--back .portfolio-focus-caption");
  const turn = springState(), pitch = springState(), yaw = springState();
  let item, origin, drag, flight, frame = 0, last = 0, closing = false;

  function paint(now) {
    frame = 0;
    const dt = Math.max(0, Math.min(.032, (now - last) / 1000));
    last = now;
    const axes = [turn, pitch, yaw];
    const settled = axes.every(axis => Math.abs(axis.value - axis.target) < .02 && Math.abs(axis.velocity) < .05);
    for (const axis of axes) {
      if (settled || motion.matches) {
        axis.value = axis.target;
        axis.velocity = 0;
      } else stepSpring(axis, axis.target, dt);
    }
    card.style.transform = `rotateX(${pitch.value}deg) rotateY(${turn.value + yaw.value}deg)`;
    if (!settled && !motion.matches) schedule();
  }

  function schedule() {
    if (!dialog.open || closing || frame) return;
    if (!last) last = performance.now();
    frame = requestAnimationFrame(paint);
  }

  function poseFor(rect, landing = false) {
    const box = object.getBoundingClientRect();
    const x = rect.left + rect.width / 2 - (box.left + box.width / 2);
    const y = rect.top + rect.height / 2 - (box.top + box.height / 2);
    const depth = landing ? "-4px" : "-40px";
    const pitch = landing ? 0 : -13;
    return `translate3d(${x}px,${y}px,${depth}) rotateX(${pitch}deg) scale(${rect.width / box.width},${rect.height / box.height})`;
  }

  function show(work, rect, getLandingRect = () => rect) {
    if (dialog.open) return;
    item = work;
    origin = getLandingRect;
    title.textContent = reverseTitle.textContent = work.title;
    object.style.removeProperty("--art-light-x");
    object.style.removeProperty("--art-light-y");
    object.style.setProperty("--work-aspect", work.width / work.height);
    front.alt = work.title;
    front.setAttribute("aria-hidden", "false");
    front.src = work.picture.src;
    const full = new Image();
    full.onload = () => { if (item === work) front.src = full.src; };
    full.src = work.image;
    back.hidden = !work.back;
    back.setAttribute("aria-hidden", "true");
    paperMark.hidden = Boolean(work.back);
    reverseTitle.hidden = !work.back;
    back.parentElement.toggleAttribute("data-paper", !work.back);
    if (work.back) {
      back.alt = document.documentElement.lang === "en" ? `${work.title}, reverse` : `${work.title}背面`;
      back.src = work.back.image;
    }

    for (const axis of [turn, pitch, yaw]) axis.value = axis.velocity = axis.target = 0;
    card.style.removeProperty("transform");
    dialog.showModal();
    if (!motion.matches) {
      flight = object.animate([{ transform: poseFor(rect) }, { transform: "none" }],
        { duration: 440, easing: ease });
    }
  }

  async function dismiss() {
    if (!dialog.open || closing) return;
    closing = true;
    if (!motion.matches && origin) {
      const currentTransform = getComputedStyle(object).transform;
      const angle = turn.value + yaw.value;
      const frontAngle = Math.round(angle / 360) * 360;
      cancelAnimationFrame(frame);
      frame = 0;
      flight?.cancel();
      dialog.setAttribute("data-returning", "");
      const timing = { duration: 360, easing: "cubic-bezier(.4,0,.2,1)", fill: "forwards" };
      const rotation = card.animate([
        { transform: `rotateX(${pitch.value}deg) rotateY(${angle}deg)` },
        { transform: `rotateX(0deg) rotateY(${frontAngle}deg)` },
      ], timing);
      flight = object.animate([
        { transform: currentTransform },
        { transform: poseFor(origin(), true) },
      ], timing);
      await flight.finished.catch(() => {});
      rotation.cancel();
    }
    if (dialog.open) dialog.close();
  }

  function flipTo(angle) {
    turn.target = angle;
    const reverse = Math.abs(Math.round(angle / 180)) % 2 === 1;
    front.setAttribute("aria-hidden", String(reverse));
    back.setAttribute("aria-hidden", String(!reverse));
    schedule();
  }

  object.addEventListener("pointerdown", event => {
    if (!item || event.button !== 0 || closing || drag) return;
    const mouse = event.pointerType === "mouse";
    drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      pitchTravel: Math.max(1, document.documentElement.clientHeight * .24),
      face: turn.target,
      threshold: mouse ? document.documentElement.clientWidth * .46 : 24,
      mouse,
    };
    object.setPointerCapture(event.pointerId);
    pitch.target = yaw.target = 0;
  });
  object.addEventListener("pointermove", event => {
    if (closing) return;
    const box = object.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
    const y = Math.max(0, Math.min(1, (event.clientY - box.top) / box.height));
    object.style.setProperty("--art-light-x", `${x * 100}%`);
    object.style.setProperty("--art-light-y", `${y * 100}%`);
    if (drag?.id === event.pointerId) {
      const distance = event.clientX - drag.x;
      const angle = drag.mouse ? Math.max(-180, Math.min(180, 90 * distance / drag.threshold)) : distance * .85;
      if (!motion.matches) {
        turn.target = drag.face + angle;
        const vertical = event.clientY - drag.y;
        pitch.target = 28 * Math.tanh(vertical / drag.pitchTravel);
      }
    } else if (event.pointerType === "mouse" && !motion.matches) {
      pitch.target = 5 * (y * 2 - 1);
      yaw.target = 7 * (x * 2 - 1);
    }
    schedule();
  });
  object.addEventListener("pointerup", event => {
    if (drag?.id !== event.pointerId) return;
    const distance = event.clientX - drag.x;
    const face = Math.abs(distance) >= drag.threshold ? drag.face + Math.sign(distance) * 180 : drag.face;
    drag = undefined;
    pitch.target = 0;
    flipTo(face);
  });
  function cancelDrag(event) {
    if (drag?.id !== event.pointerId) return;
    const face = drag.face;
    drag = undefined;
    pitch.target = 0;
    flipTo(face);
  }
  object.addEventListener("pointercancel", cancelDrag);
  object.addEventListener("lostpointercapture", cancelDrag);
  object.addEventListener("pointerleave", () => {
    if (drag) return;
    pitch.target = yaw.target = 0;
    schedule();
  });
  object.addEventListener("keydown", event => {
    if (closing || drag || event.repeat || !["Enter", " "].includes(event.key)) return;
    event.preventDefault();
    flipTo(turn.target + 180);
  });
  dialog.addEventListener("cancel", event => { event.preventDefault(); void dismiss(); });
  dialog.addEventListener("click", event => {
    if (event.target === dialog) void dismiss();
  });
  dialog.addEventListener("close", () => {
    flight?.cancel();
    cancelAnimationFrame(frame);
    frame = last = 0;
    drag = item = origin = undefined;
    closing = false;
    dialog.removeAttribute("data-returning");
    onClose();
  });
  return { show, hide: () => { if (dialog.open) dialog.close(); } };
}

function stopEntrance(row) {
  for (const animation of row.getAnimations({ subtree: true })) {
    if (animation.id === "settings-row-spring") animation.pause();
  }
}

export function prepareSettingsRowExit(row) {
  stopEntrance(row);
  row.style.top = `${row.offsetTop}px`;
  row.inert = true;
}

export function dropDeletedSettingsRow(row) {
  if (!row) return;
  animateSettingsRowFall(row);
  row.dataset.settingsRowDeleted = "";
}

function snapshotStyles(source, copy) {
  const computed = getComputedStyle(source);
  for (const property of computed) {
    if (!/^(--|animation|transition)/.test(property)) {
      copy.style.setProperty(property, computed.getPropertyValue(property));
    }
  }
}

function fallLayer(dialog) {
  const layer = dialog.querySelector(":scope > [data-settings-fall-layer]") ?? document.createElement("div");
  if (!layer.isConnected) {
    layer.dataset.settingsFallLayer = "";
    layer.inert = true;
    layer.setAttribute("aria-hidden", "true");
    Object.assign(layer.style, { position: "fixed", inset: "0", overflow: "clip", pointerEvents: "none", zIndex: "3" });
    dialog.append(layer);
  }
  return layer;
}

export function animateSettingsRowFall(row, { original = false } = {}) {
  const dialog = row.closest("dialog[open]");
  const preference = matchMedia("(prefers-reduced-motion: reduce)");
  if (!dialog || preference.matches) return;
  const bounds = row.getBoundingClientRect();
  if (!bounds.width || !bounds.height || bounds.top >= innerHeight || bounds.bottom <= 0) return;
  const scrollBounds = row.closest(".settings-content")?.getBoundingClientRect();
  const clipTop = Math.max(0, (scrollBounds?.top ?? 0) - bounds.top);
  const clipBottom = Math.max(0, bounds.bottom - (scrollBounds?.bottom ?? innerHeight));
  if (clipTop + clipBottom >= bounds.height) return;

  // A caller disposing its card can transfer the actual element to the fall layer.
  // Others keep their mounted source and animate an inert snapshot as before.
  const ghost = original ? row : row.cloneNode(true);
  snapshotStyles(row, ghost);
  const originals = row.querySelectorAll("*");
  ghost.querySelectorAll("*").forEach((element, index) => snapshotStyles(originals[index], element));
  ghost.inert = true;
  ghost.setAttribute("aria-hidden", "true");
  if (original) {
    for (const animation of ghost.getAnimations({ subtree: true })) {
      if (animation.id === "settings-row-spring") animation.cancel();
    }
  } else {
    ghost.removeAttribute("id");
    for (const element of ghost.querySelectorAll("[id]")) element.removeAttribute("id");
  }
  Object.assign(ghost.style, {
    position: "absolute",
    inset: `${bounds.top}px auto auto ${bounds.left}px`,
    boxSizing: "border-box",
    width: `${bounds.width}px`,
    height: `${bounds.height}px`,
    minWidth: "0",
    minHeight: "0",
    maxWidth: "none",
    maxHeight: "none",
    margin: "0",
    transform: "none",
    translate: "none",
    rotate: "none",
    scale: "none",
    transformOrigin: "center",
    listStyle: "none",
    pointerEvents: "none",
    zIndex: "3",
  });
  const layer = fallLayer(dialog);
  layer.append(ghost);
  const reveal = clipTop || clipBottom
    ? ghost.animate([{ clipPath: `inset(${clipTop}px 0 ${clipBottom}px)` }, { clipPath: "inset(0)" }],
      { duration: 160, easing: "ease-out" })
    : undefined;

  const horizontalVelocity = (Math.random() - 0.5) * 340;
  const verticalVelocity = (Math.random() - 0.7) * 200;
  const spin = (Math.random() < 0.5 ? -1 : 1) * (7 + Math.random() * 9);
  const gravity = 4200;
  const distance = innerHeight - bounds.top + bounds.height + bounds.width * 0.2;
  const duration = (Math.sqrt(verticalVelocity ** 2 + 2 * gravity * distance) - verticalVelocity) / gravity;
  const frames = Array.from({ length: 17 }, (_, index) => {
    const progress = index / 16;
    const t = progress * duration;
    const x = horizontalVelocity * t;
    const y = verticalVelocity * t + gravity * t ** 2 / 2;
    return { transform: `translate(${x}px, ${y}px) rotate(${spin * progress}deg)` };
  });
  const fall = ghost.animate(frames, { id: "settings-row-fall", duration: duration * 1000, fill: "forwards" });
  const cleanup = () => {
    dialog.removeEventListener("close", cleanup);
    preference.removeEventListener("change", cleanup);
    ghost.remove();
    if (!layer.firstElementChild) layer.remove();
    reveal?.cancel();
    fall.cancel();
  };
  dialog.addEventListener("close", cleanup, { once: true });
  preference.addEventListener("change", cleanup, { once: true });
  fall.finished.then(cleanup, cleanup);
}

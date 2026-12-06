import { stepSpring } from "./motion.js";

const poses = [
  [.52, .46, 1, -8, 9, -3],
  [.23, .22, .76, 13, -16, -7],
  [.79, .23, .82, -12, 17, 5],
  [.23, .77, .86, 10, 16, 5],
  [.77, .75, .74, 11, -16, -6],
];
const repeats = [[0, 0], [-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const mix = (start, end, amount) => start + (end - start) * amount;
const smooth = amount => amount * amount * (3 - 2 * amount);
const wrap = (value, period) => ((value % period) + period) % period;
const spring = () => ({ value: 0, velocity: 0, target: 0 });
const between = (min, max) => mix(min, max, Math.random());
const FALL_MS = 840;

function randomCell(seed, x, y, index) {
  let value = seed ^ Math.imul(x + 1, 1597334677) ^ Math.imul(y + 1, 3812015801) ^ Math.imul(index + 1, 2246822519);
  return (min, max) => {
    value = (Math.imul(value, 1664525) + 1013904223) | 0;
    return mix(min, max, (value >>> 0) / 4294967296);
  };
}

function makeFace(row, reverse = false) {
  const face = document.createElement("span");
  face.className = reverse ? "friend-universe-face friend-universe-face--back" : "friend-universe-face";
  if (!reverse) face.append(row.querySelector(".friend-link-avatar").cloneNode(true));
  const copy = document.createElement("span");
  copy.className = "friend-universe-copy";
  const title = document.createElement("span");
  title.className = "friend-universe-name";
  const detail = document.createElement("span");
  detail.className = reverse ? "friend-universe-description" : "friend-universe-url";
  copy.append(title, detail);
  face.append(copy);
  return { face, title, detail };
}

export function attachFriendUniverse(viewport, panel, motion) {
  const desktop = matchMedia("(min-width: 701px) and (pointer: fine)");
  const track = panel.querySelector(".friend-universe-track");
  const stage = track.querySelector(".friend-universe");
  const field = stage.querySelector(".friend-universe-field");
  const haze = stage.querySelector(".friend-universe-haze");
  const list = panel.querySelector(".facet-friend-links");
  const tools = stage.querySelector(".friend-universe-tools");
  const flip = tools.querySelector("[data-friend-flip]");
  const visit = stage.querySelector("[data-friend-visit]");
  const close = tools.querySelector("[data-friend-close]");
  const jump = stage.querySelector(".friend-list-jump");
  const cardByButton = new WeakMap();
  const groups = [...list.querySelectorAll(".friend-link-row")].map((row, index) => ({
    row, index,
    cards: repeats.map(([repeatX, repeatY]) => makeCard(row, repeatX, repeatY)),
    landing: null,
  }));

  let active = false, frame = 0, firstPaintTimer = 0, last = 0, time = 0;
  let selected, returning, hovered, drag, ignoreClickUntil = 0, focusAtList = false, progress = 0;
  let panX = 0, panY = 0, targetX = 0, targetY = 0;
  let sheets = [], atmosphere, exit, seed = 0, entryElapsed = 0;
  const turn = spring(), pitch = spring(), yaw = spring();
  const cameraX = spring(), cameraY = spring();

  function makeCard(row, repeatX, repeatY) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "friend-universe-card";
    const shell = document.createElement("span");
    shell.className = "friend-universe-card-flip";
    shell.setAttribute("aria-hidden", "true");
    const front = makeFace(row);
    const rear = makeFace(row, true);
    shell.append(front.face, rear.face);
    button.append(shell);
    field.append(button);
    const card = { button, shell, row, front, rear, repeatX, repeatY, focus: 0, hover: 0 };
    cardByButton.set(button, card);
    button.addEventListener("click", () => reveal(card));
    return card;
  }

  function syncLanguage() {
    const english = document.documentElement.lang === "en";
    jump.textContent = english ? "List ↓" : "列表 ↓";
    close.textContent = english ? "Back to cards" : "返回卡片";
    flip.textContent = english ? "Flip" : "翻转";
    visit.setAttribute("aria-label", english ? "Visit site" : "访问网站");
    for (const { row, cards } of groups) {
      const name = row.querySelector(".friend-link-name").textContent;
      const url = row.querySelector(".friend-link-domain").textContent;
      for (const { button, front, rear } of cards) {
        front.title.textContent = rear.title.textContent = name;
        front.detail.textContent = url;
        rear.detail.textContent = row.dataset.description || (english ? "No description yet." : "暂无简介");
        button.setAttribute("aria-label", `${name} · ${url}`);
      }
    }
  }

  function setFace(angle) {
    turn.target = angle;
    flip.setAttribute("aria-pressed", String(Math.abs(Math.round(angle / 180)) % 2 === 1));
    selected?.button.toggleAttribute("data-flipped", Math.abs(Math.round(angle / 180)) % 2 === 1);
    refresh();
  }

  function reveal(card) {
    if (selected || progress > .12 || performance.now() < ignoreClickUntil) return;
    for (const axis of [turn, pitch, yaw]) axis.value = axis.velocity = axis.target = 0;
    returning = undefined;
    selected = card;
    card.button.setAttribute("data-focused-card", "");
    targetX = panX;
    targetY = panY;
    cameraX.velocity = cameraY.velocity = 0;
    stage.setAttribute("data-focused", "");
    tools.hidden = false;
    const href = card.row.getAttribute("href");
    visit.hidden = !href;
    if (href) visit.setAttribute("href", href);
    else visit.removeAttribute("href");
    setFace(0);
    flip.focus({ preventScroll: true });
  }

  function dismiss(restoreFocus = true) {
    if (!selected) return;
    const { button } = selected;
    setFace(Math.round(turn.value / 360) * 360);
    pitch.target = yaw.target = 0;
    returning = selected;
    selected = undefined;
    button.removeAttribute("data-focused-card");
    button.removeAttribute("data-flipped");
    stage.removeAttribute("data-focused");
    tools.hidden = true;
    visit.hidden = true;
    if (restoreFocus) button.focus({ preventScroll: true });
    refresh();
  }

  function refresh() {
    if ((active || exit) && desktop.matches && !frame) frame = requestAnimationFrame(paint);
  }

  function paint(now, initial = false) {
    frame = 0;
    if (exit) {
      paintFall(now);
      return;
    }
    if (!active || !desktop.matches || (document.hidden && !initial)) {
      last = 0;
      return;
    }
    const width = stage.clientWidth, height = stage.clientHeight;
    if (!width || !height) return;
    const travel = Math.max(1, track.offsetHeight - height);
    const previousProgress = progress;
    progress = viewport.scrollTop >= travel - 1 ? 1 : clamp(viewport.scrollTop / travel, 0, 1);
    if (previousProgress === 0 && progress > 0) {
      targetX = panX;
      targetY = panY;
      cameraX.velocity = cameraY.velocity = 0;
    }
    const assembled = progress === 1;
    const returnAmount = smooth(progress);
    const rowOpacity = Number(assembled);
    const dt = last ? Math.min(.05, (now - last) / 1000) : 1 / 60;
    const response = motion.matches ? 1 : 1 - Math.exp(-dt / .10);
    entryElapsed = initial ? 2 : Math.min(2, entryElapsed + dt);
    const entryTime = motion.matches ? 2 : entryElapsed;
    const flight = smooth(clamp(entryTime / 1.75, 0, 1));
    const revealEdges = smooth(clamp((entryTime - 1.42) / .58, 0, 1));
    last = now;
    if (!motion.matches && !selected && !returning && progress === 0) time += dt;

    if (progress > .08 && selected) dismiss(false);
    for (const axis of [turn, pitch, yaw]) {
      if (motion.matches) axis.value = axis.target;
      else stepSpring(axis, axis.target, dt);
    }
    stage.toggleAttribute("data-list", progress > .72);
    stage.toggleAttribute("data-dragging", Boolean(drag?.moved && !drag.card));
    list.inert = !assembled;
    stage.inert = assembled;
    if (assembled && focusAtList) {
      focusAtList = false;
      list.querySelector("a[href]")?.focus({ preventScroll: true });
    }
    jump.hidden = progress > .65 || Boolean(selected);
    panel.style.setProperty("--friend-row-opacity", rowOpacity);
    haze.style.opacity = (1 - returnAmount) * .95;
    const previousX = panX, previousY = panY;
    panX = motion.matches ? (cameraX.value = targetX) : stepSpring(cameraX, targetX, dt);
    panY = motion.matches ? (cameraY.value = targetY) : stepSpring(cameraY, targetY, dt);
    const wideField = smooth(clamp((Math.sqrt(width * height) - 1250) / 590, 0, 1));
    const fieldWidth = Math.min(mix(330, 372, wideField), width * .25, height * .43);
    const focusWidth = Math.min(540, width * .64, height * 1.02);
    const periodX = width * mix(.74, .66, wideField);
    const periodY = height * mix(.70, .63, wideField);
    const worldX = panX + time * 16, worldY = panY + time * 7;
    const column = Math.floor((width / 2 - worldX) / periodX);
    const line = Math.floor((height / 2 - worldY) / periodY);
    const rowWidth = list.offsetWidth;
    const listOffset = list.offsetTop - track.offsetTop - travel;
    const stageTop = viewport.offsetTop + stage.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
    const hasGlass = document.documentElement.hasAttribute("data-webgl");
    sheets = [];
    atmosphere = {
      time, flight: motion.matches ? 0 : flight,
      rush: motion.matches || progress > 0 ? 0 : (1 - flight) ** 1.4,
      opacity: (1 - returnAmount) * mix(.82, .63, flight),
      panX: panX / width * 2, panY: -panY / height * 2,
    };

    for (const group of groups) {
      const { row, cards, index } = group;
      for (const card of cards) {
        if (progress === 0 || !card.drift) {
          const cellX = column + wrap(card.repeatX - column + 1, 3) - 1;
          const cellY = line + wrap(card.repeatY - line + 1, 3) - 1;
          if (card.drift?.cellX !== cellX || card.drift?.cellY !== cellY) {
            const random = randomCell(seed, cellX, cellY, index);
            const slot = wrap(index + Math.floor(randomCell(seed, cellX, cellY, -1)(0, poses.length)), poses.length);
            const [x, y, scale, pitch, yaw, roll] = poses[slot];
            card.drift = { cellX, cellY, x: clamp(x + random(-.19, .19), .06, .94),
              y: clamp(y + random(-.17, .17), .06, .94), size: scale * random(.54, 1.24),
              pitch: pitch + random(-10, 10), yaw: yaw + random(-13, 13), roll: roll + random(-10, 10),
              phase: random(0, Math.PI * 2), pace: random(.24, .96), swayX: random(12, 46), swayY: random(9, 37),
              entryDelay: random(0, .42), entryDuration: random(.78, 1.44),
              parallaxX: 0, parallaxY: 0 };
          }
        }
        const drift = card.drift;
        const layerResponse = mix(.52, 1.42, clamp((drift.size - .43) / .8, 0, 1));
        const settleParallax = progress === 0 && !selected ? Math.exp(-dt * .35) : 1;
        drift.parallaxX = clamp((drift.parallaxX + (panX - previousX) * (layerResponse - 1)) * settleParallax, -width * .24, width * .24);
        drift.parallaxY = clamp((drift.parallaxY + (panY - previousY) * (layerResponse - 1)) * settleParallax, -height * .22, height * .22);
        card.sway = drift.phase + time * drift.pace;
        card.x = worldX + periodX * (drift.cellX + drift.x) + Math.sin(card.sway) * drift.swayX + drift.parallaxX;
        card.y = worldY + periodY * (drift.cellY + drift.y) + Math.cos(card.sway * .81) * drift.swayY + drift.parallaxY;
      }
      const centerDistance = card => Math.hypot((card.x - width / 2) / width, (card.y - height / 2) / height);
      const closest = cards.reduce((nearest, card) => centerDistance(card) < centerDistance(nearest) ? card : nearest);
      if (progress === 0 || !group.landing) group.landing = closest;
      const itemY = listOffset + row.parentElement.offsetTop + row.parentElement.offsetHeight / 2;
      const rowHeight = row.parentElement.offsetHeight;

      for (const card of cards) {
        const { button, shell } = card;
        const focused = selected === card;
        const landing = card === group.landing;
        const settle = landing ? returnAmount : 0;
        card.focus = mix(card.focus, Number(focused), response);
        card.hover = mix(card.hover, Number(hovered === card && !drag), response);
        const itemBox = assembled && landing ? row.parentElement.getBoundingClientRect() : null;
        const arrival = smooth(clamp((entryTime - card.drift.entryDelay) / card.drift.entryDuration, 0, 1));
        const entry = motion.matches || selected ? 1 : mix(arrival, 1, returnAmount);
        const push = mix(.24, 1, entry);
        const inboundX = width / 2 + (card.x - width / 2) * push;
        const inboundY = height / 2 + (card.y - height / 2) * push;
        const centerX = itemBox ? itemBox.left + itemBox.width / 2 : mix(mix(inboundX, width / 2, card.focus), width / 2, settle);
        const centerY = itemBox ? itemBox.top - stageTop + itemBox.height / 2 : mix(mix(inboundY, height * .47, card.focus), itemY, settle);
        const cardWidth = mix(fieldWidth * card.drift.size * (1 + .045 * card.hover), focusWidth, card.focus);
        const inboundScale = mix(.36, 1, entry);
        const w = mix(cardWidth * inboundScale, rowWidth, settle);
        const h = mix(cardWidth * 9 / 16 * inboundScale, rowHeight, settle);
        const fontSize = mix(cardWidth * inboundScale / 16, 14.4, settle);
        const idle = (1 - settle) * (1 - card.focus);
        const rollAngle = (card.drift.roll + Math.sin(card.sway * .55) * 4) * idle;
        const roll = rollAngle * Math.PI / 180;
        const cos = Math.abs(Math.cos(roll)), sin = Math.abs(Math.sin(roll));
        // Allow for the bevel and perspective so the model is ready before its edge crosses the window.
        const pad = 12 + w * .08;
        const halfWidth = (w * cos + h * sin) / 2 + pad;
        const halfHeight = (w * sin + h * cos) / 2 + pad;
        const screenY = centerY + stageTop;
        const outside = Math.max(-centerX - halfWidth, centerX - width - halfWidth,
          -screenY - halfHeight, screenY - height - halfHeight);
        let detail = 0;
        if (focused || returning === card) detail = 1;
        else if (outside <= 0) {
          const edge = Math.min(card.x / width, 1 - card.x / width, card.y / height, 1 - card.y / height);
          const interior = smooth(clamp((edge - .03) / .14, 0, 1));
          const duringFlyIn = interior * smooth(clamp((arrival - .49) / .47, 0, 1));
          detail = mix(duringFlyIn, 1, Math.max(settle, revealEdges));
        }
        const isAccessible = !selected && card === closest && detail > .28;
        button.tabIndex = isAccessible ? 0 : -1;
        button.setAttribute("aria-hidden", String(!isAccessible && !focused));
        const focusAmount = (selected ?? returning)?.focus ?? 0;
        const opacity = (landing ? 1 : 1 - smooth(clamp(progress * 3, 0, 1)))
          * (focused || returning === card ? 1 : mix(1, .34, focusAmount)) * entry;
        const intersectsAfterEntry = card.x + cardWidth / 2 > -48 && card.x - cardWidth / 2 < width + 48
          && card.y + cardWidth * 9 / 32 > -48 && card.y - cardWidth * 9 / 32 < height + 48;
        const visible = opacity > .005 && outside < 48
          && (entry >= .995 || focused || returning === card || settle > 0 || intersectsAfterEntry);
        button.style.visibility = visible && !assembled && (!hasGlass || detail > .08) ? "visible" : "hidden";
        button.toggleAttribute("data-friend-flat", detail < .28);
        if (!visible) continue;
        const pitchAngle = (card.drift.pitch + Math.sin(card.sway * .71) * 6 + (card.lightY ?? 0) * 8 * card.hover) * idle;
        const yawAngle = (card.drift.yaw + Math.cos(card.sway * .59) * 8 - (card.lightX ?? 0) * 10 * card.hover) * idle;
        const facePitch = pitch.value * card.focus;
        const turnAngle = focused || returning === card ? turn.value + yaw.value : 0;
        const lift = card.focus * 42 + card.hover * 11 + idle * ((card.drift.size - 1) * 170 + wideField * 38);
        button.style.width = `${w}px`;
        button.style.height = `${h}px`;
        button.style.fontSize = `${fontSize}px`;
        button.style.opacity = opacity;
        const depth = focused ? 1000 : lift - (1 - entry) * 150;
        button.style.zIndex = Math.round(400 + depth * 2);
        button.style.transform = `translate3d(${centerX - w / 2}px, ${centerY - h / 2}px, 0) rotateX(${pitchAngle}deg) rotateY(${yawAngle}deg) rotateZ(${rollAngle}deg)`;
        shell.style.transform = `rotateX(${facePitch}deg) rotateY(${turnAngle}deg)`;
        const foreground = selected ?? returning;
        const behindFocus = foreground && foreground !== card && Math.abs(centerX - width / 2) < (focusWidth + w) / 2
          && Math.abs(centerY - height * .47) < focusWidth * 9 / 32 + h / 2;
        shell.style.opacity = behindFocus ? 1 - foreground.focus : 1;
        const previewArrow = focused && card.row.hasAttribute("href") ? smooth(clamp((card.focus - .35) / .65, 0, 1)) : 0;
        if (focused) {
          visit.style.left = `${centerX + w / 2 - 35}px`;
          visit.style.top = `${centerY + h / 2 - 30}px`;
          visit.style.setProperty("--friend-visit-opacity", previewArrow);
        }
        sheets.push({ card, x: centerX, y: screenY, w, h, fontSize, opacity, detail, roll: rollAngle, rowArt: settle > .82,
          rowArrow: smooth(clamp((progress - .83) / .17, 0, 1)), previewArrow, assembled, depth,
          pitch: pitchAngle + facePitch, yaw: yawAngle + turnAngle, hover: card.hover,
          lift, focused });
      }
    }
    if (returning && (assembled || returning.focus < .004)) returning = undefined;
    if (!assembled && !motion.matches) refresh();
  }

  function startExit() {
    if (!desktop.matches || motion.matches || !active) return false;
    const box = stage.getBoundingClientRect();
    const visible = sheets.length ? sheets : groups.map(({ row, landing, cards }) => {
      const rect = row.parentElement.getBoundingClientRect();
      return { card: landing ?? cards[0], x: rect.left + rect.width / 2, y: rect.top + rect.height / 2,
        w: rect.width, h: rect.height, fontSize: 14.4, rowArt: true, rowArrow: 1, opacity: 1, detail: 1, pitch: 0, yaw: 0, roll: 0, lift: 0 };
    });
    exit = {
      start: performance.now(), box,
      pieces: visible.map(sheet => ({ ...sheet, vx: between(-240, 240), vy: between(-160, 135),
        vp: between(-100, 100), vyaw: between(-125, 125), vr: between(-100, 100) })),
    };
    panel.style.setProperty("--friend-row-opacity", 0);
    list.inert = true;
    jump.hidden = true;
    dismiss(false);
    cancelAnimationFrame(frame);
    paint(performance.now(), true);
    return true;
  }

  function paintFall(now) {
    const { start, box, pieces } = exit;
    const elapsed = Math.max(0, now - start);
    const t = Math.min(elapsed, FALL_MS) / 1000;
    const fade = 1 - smooth(clamp((elapsed - 400) / (FALL_MS - 400), 0, 1));
    if (atmosphere) atmosphere.opacity = fade * .38;
    const gravity = 2100 + box.height * 1.65;
    haze.style.opacity = fade * .95;
    sheets = pieces.map(piece => {
      const { button, shell } = piece.card;
      const x = piece.x + piece.vx * t;
      const y = piece.y + piece.vy * t + .5 * gravity * t * t;
      const pitch = piece.pitch + piece.vp * t;
      const yaw = piece.yaw + piece.vyaw * t;
      const roll = piece.roll + piece.vr * t;
      const opacity = y - piece.h / 2 > box.bottom + 32 ? 0 : piece.opacity * fade;
      button.style.visibility = opacity > .005 && (piece.detail > .08 || !document.documentElement.hasAttribute("data-webgl"))
        ? "visible" : "hidden";
      button.style.width = `${piece.w}px`;
      button.style.height = `${piece.h}px`;
      button.style.fontSize = `${piece.fontSize}px`;
      button.style.opacity = opacity;
      button.style.transform = `translate3d(${x - box.left - piece.w / 2}px, ${y - box.top - piece.h / 2}px, 0) rotateX(${pitch}deg) rotateY(${yaw}deg) rotateZ(${roll}deg)`;
      shell.style.transform = "";
      return { ...piece, x, y, pitch, yaw, roll, opacity, hover: 0, focused: false };
    }).filter(piece => piece.opacity > .005);
    if (elapsed < FALL_MS) refresh();
    else exit = undefined;
  }

  function setActive(next) {
    if (next === active) return;
    active = next;
    if (!active) {
      if (exit) return;
      clearTimeout(firstPaintTimer);
      cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
      sheets = [];
      atmosphere = undefined;
      drag = hovered = undefined;
      focusAtList = false;
      dismiss(false);
      returning = undefined;
      return;
    }
    exit = undefined;
    entryElapsed = 0;
    seed = (Math.random() * 0xffffffff) | 0;
    for (const group of groups) {
      group.landing = null;
      for (const card of group.cards) {
        card.drift = undefined;
        card.focus = card.hover = 0;
      }
    }
    returning = hovered = drag = undefined;
    targetX = panX = targetY = panY = time = 0;
    cameraX.value = cameraY.value = cameraX.velocity = cameraY.velocity = 0;
    syncLanguage();
    syncMode();
  }

  function syncMode() {
    panel.toggleAttribute("data-friend-desktop", desktop.matches);
    cancelAnimationFrame(frame);
    clearTimeout(firstPaintTimer);
    frame = 0;
    if (!desktop.matches) {
      last = 0;
      sheets = [];
      atmosphere = undefined;
      dismiss(false);
      list.inert = false;
      stage.inert = true;
      panel.style.removeProperty("--friend-row-opacity");
    } else if (active) {
      refresh();
      // Keep a still pose available on canvases that suspend animation frames.
      firstPaintTimer = setTimeout(() => {
        if (active && !entryElapsed) {
          cancelAnimationFrame(frame);
          paint(performance.now(), true);
        }
      }, 120);
    }
  }

  stage.addEventListener("pointerdown", event => {
    if (event.button !== 0 || progress > .12 || event.target.closest("button.friend-list-jump, .friend-universe-tools, .friend-universe-visit")) return;
    const card = cardByButton.get(event.target.closest(".friend-universe-card"));
    if (selected && selected !== card) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, panX, panY, moved: false,
      card: selected, startingFace: turn.target };
  });

  stage.addEventListener("pointermove", event => {
    const card = cardByButton.get(event.target.closest(".friend-universe-card"));
    hovered = event.pointerType === "mouse" && (!selected || selected === card) ? card : undefined;
    if (hovered) {
      const box = hovered.button.getBoundingClientRect();
      const x = clamp((event.clientX - box.left) / box.width, 0, 1);
      const y = clamp((event.clientY - box.top) / box.height, 0, 1);
      hovered.lightX = x * 2 - 1;
      hovered.lightY = y * 2 - 1;
      if (selected && !drag && !motion.matches) {
        pitch.target = hovered.lightY * 5;
        yaw.target = hovered.lightX * 7;
      }
    }
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    if (!drag.moved) stage.setPointerCapture(event.pointerId);
    drag.moved = true;
    if (drag.card) {
      if (!motion.matches) {
        turn.target = drag.startingFace + clamp(dx * .55, -180, 180);
        pitch.target = 28 * Math.tanh(dy / 140);
        yaw.target = 0;
      }
    } else {
      targetX = drag.panX + dx;
      targetY = drag.panY + dy;
    }
    refresh();
  });

  function stopDrag(event) {
    if (drag?.id !== event.pointerId) return;
    if (drag.moved) {
      ignoreClickUntil = performance.now() + 150;
      if (!drag.card && !motion.matches && event.type === "pointerup") {
        targetX += clamp(cameraX.velocity * .18, -180, 180);
        targetY += clamp(cameraY.velocity * .18, -145, 145);
      }
    }
    if (drag.card) {
      const distance = event.clientX - drag.x;
      const flipped = event.type === "pointerup" && Math.abs(distance) >= 145;
      setFace(drag.startingFace + (flipped ? Math.sign(distance) * 180 : 0));
      pitch.target = yaw.target = 0;
    }
    drag = undefined;
    stage.removeAttribute("data-dragging");
  }

  stage.addEventListener("pointerup", stopDrag);
  stage.addEventListener("pointercancel", stopDrag);
  stage.addEventListener("lostpointercapture", stopDrag);
  stage.addEventListener("pointerleave", () => {
    hovered = undefined;
    if (!drag) pitch.target = yaw.target = 0;
  });
  stage.addEventListener("click", event => {
    if (performance.now() < ignoreClickUntil) return;
    if (selected && !event.target.closest(".friend-universe-card, .friend-universe-tools, .friend-universe-visit")) dismiss();
  });
  flip.addEventListener("click", () => { if (selected) setFace(turn.target + 180); });
  close.addEventListener("click", () => dismiss());
  stage.addEventListener("keydown", event => {
    if (event.key === "Escape" && selected) dismiss();
  });
  jump.addEventListener("click", event => {
    const top = track.offsetHeight - stage.offsetHeight;
    focusAtList = event.detail === 0;
    viewport.scrollTo({ top, behavior: motion.matches ? "instant" : "smooth" });
    refresh();
  });

  desktop.addEventListener("change", syncMode);
  viewport.addEventListener("scroll", refresh, { passive: true });
  window.addEventListener("resize", refresh, { passive: true });
  document.addEventListener("visibilitychange", refresh);
  motion.addEventListener("change", refresh);
  return { setActive, syncLanguage, startExit, usesUniverse: () => desktop.matches,
    getSheets: () => sheets, getAtmosphere: () => atmosphere };
}

import { stepSpring } from "./motion.js?v=list-rig";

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
const FALL_BANDS = 5;
const TOP_FALL_MS = 1800;
const FALL_BAND_STEP_MS = 180;
const ATMOSPHERE_FALL_MS = 1250;
// The visual guide covers 99% of the remaining distance in the 280 ms panel timing.
const SNAP_DECAY = Math.log(100) / .28;

function fallPiece(piece, width, height) {
  const band = clamp(Math.floor(piece.y / height * FALL_BANDS), 0, FALL_BANDS - 1);
  // Allow for the widest projected silhouette as the glass tumbles.
  const extent = Math.hypot(piece.w, piece.h) * .65 + 24;
  const drift = Math.min(240, width * .2);
  return {
    ...piece, extent, drop: height + 2 * extent, duration: TOP_FALL_MS - band * FALL_BAND_STEP_MS,
    vx: between(-drift, drift), vy: between(-160, 135),
    vp: between(-100, 100), vyaw: between(-125, 125), vr: between(-100, 100),
  };
}

function inFallViewport(piece, x, y, width, height) {
  const { extent } = piece;
  return x + extent >= 0 && x - extent <= width && y + extent >= 0 && y - extent <= height;
}

function fallPose(piece, elapsed) {
  const t = elapsed / piece.duration;
  return {
    x: piece.x + piece.vx * t,
    y: piece.y + piece.vy * t + piece.drop * t * t,
    pitch: piece.pitch + piece.vp * t,
    yaw: piece.yaw + piece.vyaw * t,
    roll: piece.roll + piece.vr * t,
  };
}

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
  const tags = row.querySelector(".friend-link-tags");
  if (tags) copy.append(tags.cloneNode(true));
  face.append(copy);
  return { face, title, detail };
}

export function attachFriendUniverse(viewport, panel, motion) {
  const desktop = matchMedia("(min-width: 701px) and (pointer: fine)");
  const track = panel.querySelector(".friend-universe-track");
  const stage = track.querySelector(".friend-universe");
  const field = stage.querySelector(".friend-universe-field");
  const haze = stage.querySelector(".friend-universe-haze");
  const listLayout = panel.querySelector("[data-friend-list-layout]");
  const list = listLayout.querySelector(".facet-friend-links");
  const info = listLayout.querySelector("[data-friend-info]");
  const infoRows = [...info.querySelectorAll(".friend-info-card")];
  function sizeListEnd() {
    const lastRow = list.lastElementChild;
    if (!lastRow || !usesUniverse() || panel.hidden) return;
    const row = lastRow.getBoundingClientRect();
    listLayout.style.setProperty("--friend-last-row-size", `${row.height}px`);
    // A short viewport can scroll within this final snap area to read both cards.
    const tail = info.getBoundingClientRect().bottom - row.bottom;
    listLayout.style.setProperty("--friend-tail-size", `${tail}px`);
  }
  const listEndObserver = new ResizeObserver(sizeListEnd);
  listEndObserver.observe(list);
  listEndObserver.observe(info);
  const infoGuides = infoRows.map((row, index) => ({ row, start: .5 + index * .1 }));
  function showInfo(ready, scrollPhase = 1, settled = true, viewportBottom = 0) {
    info.inert = !ready || !settled;
    info.toggleAttribute("data-info-ready", ready);
    for (const { row, start } of infoGuides) {
      const phase = smooth(clamp((scrollPhase - start) / (1 - start), 0, 1));
      row.toggleAttribute("data-info-arrived", ready && phase > 0);
      const distance = phase === 1 ? 0 : Math.max(row.offsetHeight, viewportBottom - row.offsetTop + 36);
      row.style.setProperty("--friend-info-offset", `${distance * (1 - phase)}px`);
    }
  }
  const tools = stage.querySelector(".friend-universe-tools");
  const flip = tools.querySelector("[data-friend-flip]");
  const visit = stage.querySelector("[data-friend-visit]");
  const close = tools.querySelector("[data-friend-close]");
  const jump = stage.querySelector(".friend-list-jump");
  const cardByButton = new WeakMap();
  let groups = buildGroups([...list.querySelectorAll(".friend-link-row")]);

  let active = false, frame = 0, firstPaintTimer = 0, last = 0, time = 0;
  let selected, returning, hovered, drag, ignoreClickUntil = 0, focusAtList = false, progress = 0;
  let panX = 0, panY = 0, targetX = 0, targetY = 0;
  let sheets = [], atmosphere, exit, seed = 0, entryElapsed = 0;
  const turn = spring(), pitch = spring(), yaw = spring();
  const listGuide = spring();
  const landingOffset = spring();
  const fallingInfo = new Map();
  let followingList = false, listOffset = 0, sampledScroll = 0, snapPosition = 0;
  const cameraX = spring(), cameraY = spring();

  function moveList(offset, scroll = viewport.scrollTop) {
    sampledScroll = scroll;
    if (offset === listOffset) return;
    listOffset = offset;
    listLayout.style.setProperty("--friend-list-offset", `${offset}px`);
  }

  function buildGroups(rows) {
    return rows.map((row, index) => ({
      row, index,
      cards: repeats.map(([repeatX, repeatY]) => makeCard(row, repeatX, repeatY)),
      landing: null,
    }));
  }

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
    const tags = Array.from(row.querySelectorAll(".friend-link-tag"), tag => tag.textContent);
    const card = { button, shell, row, front, rear, tags, repeatX, repeatY, focusGuide: spring(), hoverGuide: spring(), focus: 0, hover: 0 };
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

  let lastPaint;
  function flushFrame(now) {
    if (!frame || lastPaint === now) return;
    cancelAnimationFrame(frame);
    paint(now);
  }

  function paint(now, initial = false) {
    frame = 0;
    lastPaint = now;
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
    const scroll = viewport.scrollTop;
    const previousProgress = progress;
    const dt = last ? Math.min(.05, (now - last) / 1000) : 1 / 60;
    const scrollTarget = scroll >= travel - 1 ? 1 : clamp(scroll / travel, 0, 1);
    if (initial || motion.matches) {
      listGuide.value = scrollTarget;
      listGuide.velocity = 0;
    } else {
      const returning = scrollTarget < listGuide.value;
      stepSpring(listGuide, scrollTarget, dt, returning ? 42 : 120, returning ? 13 : 22);
      if (Math.abs(listGuide.value - scrollTarget) < .001 && Math.abs(listGuide.velocity) < .012) {
        listGuide.value = scrollTarget;
        listGuide.velocity = 0;
      }
    }
    progress = clamp(listGuide.value, 0, 1);
    if (previousProgress === 0 && progress > 0) {
      targetX = panX;
      targetY = panY;
      cameraX.velocity = cameraY.velocity = 0;
    }
    const stageTop = stage.getBoundingClientRect().top;
    const viewportTop = viewport.getBoundingClientRect().top;
    // Native scroll chooses the stop. The motion guides follow from their current pose.
    const snapTarget = Math.max(0, scroll - travel);
    const remaining = snapTarget - snapPosition;
    snapPosition = initial || motion.matches || Math.abs(remaining) < .35
      ? snapTarget : snapPosition + remaining * (1 - Math.exp(-SNAP_DECAY * dt));
    const offsetTarget = stageTop - viewportTop + snapTarget - snapPosition;
    if (initial || motion.matches || followingList) {
      landingOffset.value = offsetTarget;
      landingOffset.velocity = 0;
    } else {
      stepSpring(landingOffset, offsetTarget, dt, 90, 19);
    }
    const assembled = progress === 1 && Math.abs(landingOffset.value - offsetTarget) < .5;
    followingList = assembled;
    if (assembled) landingOffset.value = offsetTarget;
    const stageGuideY = viewportTop + landingOffset.value;
    moveList(stageGuideY - stageTop - Math.max(0, travel - scroll), scroll);
    const returnAmount = smooth(progress);
    const rowOpacity = Number(assembled);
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
    if (motion.matches) showInfo(assembled);
    else showInfo(progress > .5, progress, assembled, height + travel - listLayout.offsetTop);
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
      const itemBox = row.parentElement.getBoundingClientRect();
      const itemY = itemBox.top - stageGuideY + itemBox.height / 2 + listOffset;
      const rowHeight = row.parentElement.offsetHeight;

      for (const card of cards) {
        const { button, shell } = card;
        const focused = selected === card;
        const landing = card === group.landing;
        const settle = landing ? returnAmount : 0;
        card.focus = motion.matches ? Number(focused) : clamp(stepSpring(card.focusGuide, Number(focused), dt, focused ? 120 : 48, focused ? 22 : 14), 0, 1);
        const hoverTarget = Number(hovered === card && !drag);
        card.hover = motion.matches ? hoverTarget : clamp(stepSpring(card.hoverGuide, hoverTarget, dt, 135, 23), 0, 1);
        const arrival = smooth(clamp((entryTime - card.drift.entryDelay) / card.drift.entryDuration, 0, 1));
        const entry = motion.matches || selected ? 1 : mix(arrival, 1, returnAmount);
        const push = mix(.24, 1, entry);
        const inboundX = width / 2 + (card.x - width / 2) * push;
        const inboundY = height / 2 + (card.y - height / 2) * push;
        const centerX = mix(mix(inboundX, width / 2, card.focus), itemBox.left + itemBox.width / 2, settle);
        const centerY = mix(mix(inboundY, height * .47, card.focus), itemY, settle);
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
        const screenY = centerY + stageGuideY;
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
        button.style.transform = `translate3d(${centerX - w / 2}px, ${screenY - stageTop - h / 2}px, 0) rotateX(${pitchAngle}deg) rotateY(${yawAngle}deg) rotateZ(${rollAngle}deg)`;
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
        sheets.push({ card, x: centerX, y: screenY, w, h, fontSize, opacity, detail, roll: rollAngle, layoutProgress: settle,
          rowArrow: smooth(clamp((progress - .83) / .17, 0, 1)), previewArrow, assembled, depth,
          pitch: pitchAngle + facePitch, yaw: yawAngle + turnAngle, hover: card.hover,
          lift, focused, scrollOffset: assembled ? listOffset : 0 });
      }
    }
    if (returning && (assembled || returning.focus < .004)) returning = undefined;
    if ((!assembled || progress !== scrollTarget || snapPosition !== snapTarget) && !motion.matches) refresh();
  }

  function startExit() {
    if (!desktop.matches || motion.matches || !active) return false;
    const box = stage.getBoundingClientRect();
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    const onscreen = piece => piece.opacity > .005 && inFallViewport(piece, piece.x, piece.y, width, height);
    const visible = sheets.length ? sheets : groups.map(({ row, landing, cards }) => {
      const rect = row.parentElement.getBoundingClientRect();
      return { card: landing ?? cards[0], x: rect.left + rect.width / 2, y: rect.top + rect.height / 2,
        w: rect.width, h: rect.height, fontSize: 14.4, layoutProgress: 1, rowArrow: 1, opacity: 1, detail: 1, pitch: 0, yaw: 0, roll: 0, lift: 0 };
    });
    const infoPieces = infoRows.filter(row => row.hasAttribute("data-info-arrived")).map(row => {
      const { left, top, width: w, height: h } = row.getBoundingClientRect();
      return fallPiece({ row, x: left + w / 2, y: top + h / 2, w, h, pitch: 0, yaw: 0, roll: 0, opacity: 1 }, width, height);
    }).filter(onscreen);
    exit = {
      start: performance.now(), box,
      pieces: visible.map(sheet => fallPiece(sheet, width, height)).filter(onscreen),
      infoPieces, hazeOpacity: Number(haze.style.opacity), starOpacity: atmosphere?.opacity ?? 0,
    };
    document.documentElement.setAttribute("data-friend-fall", "");
    panel.style.setProperty("--friend-row-opacity", 0);
    list.inert = true;
    stage.inert = true;
    info.inert = true;
    const drawn = new Set(exit.pieces.map(piece => piece.card));
    for (const { cards } of groups) {
      for (const card of cards) if (!drawn.has(card)) card.button.style.visibility = "hidden";
    }
    for (const row of infoRows) row.toggleAttribute("data-fall-hidden", !infoPieces.some(piece => piece.row === row));
    jump.hidden = true;
    dismiss(false);
    cancelAnimationFrame(frame);
    paint(performance.now(), true);
    return true;
  }

  function paintFall(now) {
    const { start, box, hazeOpacity, starOpacity } = exit;
    const elapsed = Math.max(0, now - start);
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    const fade = 1 - smooth(clamp((elapsed - 400) / (ATMOSPHERE_FALL_MS - 400), 0, 1));
    if (atmosphere) atmosphere.opacity = fade * starOpacity;
    haze.style.opacity = fade * hazeOpacity;
    const hasGlass = document.documentElement.hasAttribute("data-webgl");
    sheets = [];
    exit.pieces = exit.pieces.filter(piece => {
      const { button, shell } = piece.card;
      const pose = fallPose(piece, elapsed);
      const visible = inFallViewport(piece, pose.x, pose.y, width, height);
      if (!visible) {
        button.style.visibility = "hidden";
        return false;
      }
      if (!hasGlass) {
        const { x, y, pitch, yaw, roll } = pose;
        button.style.visibility = "visible";
        button.style.width = `${piece.w}px`;
        button.style.height = `${piece.h}px`;
        button.style.fontSize = `${piece.fontSize}px`;
        button.style.opacity = piece.opacity;
        button.style.transform = `translate3d(${x - box.left - piece.w / 2}px, ${y - box.top - piece.h / 2}px, 0) rotateX(${pitch}deg) rotateY(${yaw}deg) rotateZ(${roll}deg)`;
        shell.style.transform = "";
      } else {
        button.style.visibility = "hidden";
      }
      sheets.push({ ...piece, ...pose, hover: 0, focused: false, previewArrow: 0, scrollOffset: 0 });
      return true;
    });
    fallingInfo.clear();
    exit.infoPieces = exit.infoPieces.filter(piece => {
      const { row } = piece;
      const pose = fallPose(piece, elapsed);
      if (!inFallViewport(piece, pose.x, pose.y, width, height)) {
        row.setAttribute("data-fall-hidden", "");
        return false;
      }
      const dx = pose.x - piece.x;
      const dy = pose.y - piece.y;
      fallingInfo.set(row, { ...pose, x: dx, y: dy });
      if (!hasGlass) {
        row.style.translate = `${dx}px calc(${dy}px + var(--friend-list-offset, 0px) + var(--friend-info-offset, 0px))`;
        row.style.rotate = `${pose.roll}deg`;
      }
      return true;
    });
    if (sheets.length || fallingInfo.size || fade * Math.max(hazeOpacity, starOpacity) > .005) refresh();
    else cancelExit();
  }

  function cancelExit() {
    if (!exit) return;
    cancelAnimationFrame(frame);
    frame = 0;
    for (const { card } of exit.pieces) card.button.style.visibility = "hidden";
    for (const row of infoRows) {
      row.removeAttribute("data-fall-hidden");
      row.style.removeProperty("translate");
      row.style.removeProperty("rotate");
    }
    showInfo(false);
    moveList(0);
    sheets = [];
    fallingInfo.clear();
    atmosphere = undefined;
    haze.style.opacity = "0";
    exit = undefined;
    document.documentElement.removeAttribute("data-friend-fall");
  }

  function setActive(next) {
    if (next === active) return;
    active = next;
    if (!active) {
      if (exit) return;
      showInfo(false);
      moveList(0);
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
    cancelExit();
    followingList = false;
    snapPosition = Math.max(0, viewport.scrollTop - (track.offsetHeight - stage.offsetHeight));
    landingOffset.value = landingOffset.velocity = 0;
    listGuide.value = listGuide.velocity = 0;
    entryElapsed = 0;
    seed = (Math.random() * 0xffffffff) | 0;
    for (const group of groups) {
      group.landing = null;
      for (const card of group.cards) {
        card.drift = undefined;
        card.focusGuide = spring();
        card.hoverGuide = spring();
        card.focus = card.hover = 0;
      }
    }
    returning = hovered = drag = undefined;
    targetX = panX = targetY = panY = time = 0;
    cameraX.value = cameraY.value = cameraX.velocity = cameraY.velocity = 0;
    syncLanguage();
    syncMode();
  }

  function replaceRows(rows) {
    const wasActive = active;
    const hadFocus = stage.contains(document.activeElement);
    cancelExit();
    setActive(false);
    stage.removeAttribute("data-dragging");
    for (const { cards } of groups) {
      for (const card of cards) card.button.remove();
    }
    groups = buildGroups(rows);
    if (wasActive) setActive(true);
    else syncMode();
    if (hadFocus) panel.focus({ preventScroll: true });
  }

  function usesUniverse() {
    return groups.length > 0 && desktop.matches;
  }

  function syncMode() {
    panel.toggleAttribute("data-friend-desktop", usesUniverse());
    sizeListEnd();
    cancelAnimationFrame(frame);
    clearTimeout(firstPaintTimer);
    frame = 0;
    if (!usesUniverse()) {
      cancelExit();
      moveList(0);
      last = 0;
      sheets = [];
      atmosphere = undefined;
      dismiss(false);
      list.inert = false;
      stage.inert = true;
      showInfo(active);
      panel.style.removeProperty("--friend-row-opacity");
    } else if (active || exit) {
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
        targetX += clamp(cameraX.velocity * .21, -210, 210);
        targetY += clamp(cameraY.velocity * .21, -169, 169);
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
  return { setActive, replaceRows, syncLanguage, startExit, cancelExit, usesUniverse, infoRows, flushFrame,
    getListOffset: scroll => listOffset + scroll - sampledScroll, getSheets: () => sheets, getAtmosphere: () => atmosphere,
    getFallingInfo: () => exit ? fallingInfo : null };
}

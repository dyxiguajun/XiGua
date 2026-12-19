import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { centerOf, clamp, clipCellToDisk, groupTriangleCorners, homography, insetPolygon, interpolateTriangleCorners, liveCells } from "./geometry.js";
import { createPrint } from "./print.js?v=friend-copy";
import { MAX_SHARD_FLIGHT_SPEED, randomFlightTiming, stepSpring as spring } from "./motion.js";
import { createFriendStars } from "./friend-stars.js?v=firefly-glow";
import { createFriendBillboards } from "./friend-billboards.js";
import { loadFriendAvatar } from "./friend-directory.js?v=friend-depth";

const RADIANS = Math.PI / 180;
const VIEW_ANGLE = 30;
const FLIGHT = .72;
const STAGGER = .03;
const ARRIVAL_FLIGHT = .68;
const ARRIVAL_STAGGER = .07;
const ARRIVAL_CRACK = .30;
const PORTRAIT_ARRIVAL_FLIGHT = .79;
const LANDSCAPE_ARRIVAL_FLIGHT = .86;
const CLEARCOAT_ROUGHNESS = .12;
const SPECULAR_INTENSITY = .7;
const FRAME = 1 / 45;
const SCROLL_LAYER = 3;
const FRIEND_AVATAR_X = 22;
const FRIEND_AVATAR_Y = 66;
const FRIEND_AVATAR_SIZE = 48;
const PORTRAIT_CAPTION_EDGES = [[2, 1], [2, 1], [2, 1], [3, 2], [2, 1]];

function roundedShape(points, radius) {
  const shape = new THREE.Shape();
  const corners = points.map((point, i) => {
    const prev = points[(i + points.length - 1) % points.length];
    const next = points[(i + 1) % points.length];
    const before = Math.hypot(prev[0] - point[0], prev[1] - point[1]);
    const after = Math.hypot(next[0] - point[0], next[1] - point[1]);
    const trim = Math.min(radius, .29 * before, .29 * after);
    const toward = (target, distance) => point.map((v, axis) => v + (target[axis] - v) * trim / distance);
    return [toward(prev, before), point, toward(next, after)];
  });
  shape.moveTo(...corners[0][0]);
  for (const [start, corner, end] of corners) {
    shape.lineTo(...start);
    shape.quadraticCurveTo(...corner, ...end);
  }
  shape.closePath();
  return shape;
}

function glassMaterial(glow) {
  const material = new THREE.MeshPhysicalMaterial({
    color: 0x17171b, roughness: .36, clearcoat: .7,
    clearcoatRoughness: CLEARCOAT_ROUGHNESS, specularIntensity: SPECULAR_INTENSITY,
    iridescence: glow ? .55 : .35, iridescenceIOR: 1.3, iridescenceThicknessRange: [250, 650],
  });
  if (glow) {
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, glow);
      shader.vertexShader = "varying vec3 facetWorld;\n" + shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nfacetWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );
      shader.fragmentShader = `varying vec3 facetWorld;
        uniform vec3 facetPointer;
        uniform float facetGlow;
        uniform float facetRadius;
        ` + shader.fragmentShader.replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
          float edgeDistance = distance(facetWorld, facetPointer) / facetRadius;
          totalEmissiveRadiance += vec3(.42, .37, .62) * .16 * facetGlow * exp(-1.6 * edgeDistance * edgeDistance);
        `);
    };
  }
  return material;
}

function inkTexture() {
  const texture = new THREE.CanvasTexture(document.createElement("canvas"));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

function newPiece(parent, glow, texture, order, button) {
  const node = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.BufferGeometry(), glassMaterial(glow));
  const ink = texture && new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({
    map: texture, transparent: true, alphaTest: .025, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  const rim = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({
    color: 0xc2beea, opacity: .22, transparent: true, depthWrite: false, toneMapped: false,
  }));
  glass.userData.pieceOrder = order;
  rim.renderOrder = 2;
  node.add(glass, rim);
  if (ink) { ink.renderOrder = 3; node.add(ink); }
  let photo;
  if (button) {
    const image = button.querySelector("img");
    const map = new THREE.Texture(image);
    map.colorSpace = THREE.SRGBColorSpace;
    map.minFilter = THREE.LinearFilter;
    map.generateMipmaps = false;
    photo = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({
      map, transparent: true, depthWrite: false, toneMapped: false,
      opacity: Number(getComputedStyle(button).getPropertyValue("--photo-opacity")),
    }));
    photo.renderOrder = 1;
    photo.visible = false;
    node.add(photo);
  }
  parent.add(node);
  const axis = new THREE.Vector3(Math.sin(order * 1.7) + .2, Math.cos(order * 1.19), .45).normalize();
  return {
    node, glass, rim, ink, photo, photoOpacity: photo?.material.opacity, button, order, axis,
    home: new THREE.Vector3(), projectedCenter: new THREE.Vector3(),
    lift: { value: 0, velocity: 0 }, tipX: { value: 0, velocity: 0 }, tipY: { value: 0, velocity: 0 },
  };
}

function replaceGeometry(mesh, geometry) {
  mesh.geometry.dispose();
  mesh.geometry = geometry;
}

function mapPhoto(photo, face, z, frame, cx, cy) {
  const map = photo.material.map;
  if (!map.version) return;
  const image = map.image;
  const geometry = face.clone();
  const { left, top, width, height, alignX, alignY } = frame;
  const ratio = width * image.naturalHeight / (height * image.naturalWidth);
  const uScale = Math.min(1, ratio);
  const vScale = Math.min(1, 1 / ratio);
  const uOffset = (1 - uScale) * alignX;
  const vOffset = (1 - vScale) * (1 - alignY);
  const { uv, position } = geometry.attributes;
  for (let i = 0; i < uv.count; i++) {
    const u = (position.getX(i) + cx - left) / width;
    const v = 1 - (cy - position.getY(i) - top) / height;
    uv.setXY(i, uOffset + u * uScale, vOffset + v * vScale);
  }
  geometry.translate(0, 0, z);
  replaceGeometry(photo, geometry);
  photo.visible = true;
}

function shapePiece(piece, points, rect, depth, bevel, radius, detailed = piece.order === -1, captionEdge = piece.captionEdge) {
  const [cx, cy] = centerOf(points);
  piece.projectedCenter.set(cx, cy, 0);
  piece.facePoints = points;
  const localPoints = points.map(([x, y]) => [x - cx, cy - y]);
  const segments = detailed ? 12 : 6;
  const outline = roundedShape(localPoints, radius);
  const volume = new THREE.ExtrudeGeometry(outline, {
    depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel,
    bevelSegments: detailed ? 5 : 3, curveSegments: segments, steps: 1,
  });
  volume.translate(0, 0, -depth);
  replaceGeometry(piece.glass, volume);
  const edge = outline.getPoints(segments).map(p => new THREE.Vector3(p.x, p.y, bevel + .075));
  replaceGeometry(piece.rim, new THREE.BufferGeometry().setFromPoints(edge.slice(0, -1)));
  if (piece.button || piece.order < 0) {
    piece.hitOutline = outline.getPoints(2).slice(0, -1).map(p => new THREE.Vector3(p.x, p.y, bevel));
  }
  if (piece.ink) {
    const face = new THREE.ShapeGeometry(outline, segments);
    const inkX = cx - (rect.inkLeft ?? 0);
    const inkY = cy - (rect.inkTop ?? 0);
    if (piece.photo) mapPhoto(piece.photo, face, bevel + .1, piece.photoFrame, inkX, inkY);
    const { uv, position } = face.attributes;
    if (captionEdge) {
      // Sample the horizontal caption texture in coordinates aligned to the live seam.
      const [[ax, ay], [bx, by]] = captionEdge;
      const length = Math.hypot(bx - ax, by - ay);
      const tx = (bx - ax) / length;
      const ty = (by - ay) / length;
      const fit = Math.min(1, length * (piece.portraitCaption ? .92 : .86) / Math.max(1, piece.print.captionWidth));
      for (let i = 0; i < uv.count; i++) {
        const x = position.getX(i) + inkX - (ax + bx) / 2;
        const y = inkY - position.getY(i) - (ay + by) / 2;
        uv.setXY(i, .5 + (x * tx + y * ty) / (rect.width * fit), 1 - (y * tx - x * ty) / rect.height);
      }
    } else {
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, (position.getX(i) + inkX) / rect.width, 1 - (inkY - position.getY(i)) / rect.height);
      }
    }
    face.translate(0, 0, bevel + .22);
    replaceGeometry(piece.ink, face);
  }
}

export function startGlass(elements, initiallyPaper, onLoss, fromHome = false, initialView = "") {
  const { canvas, transitionGlass, shell, nav, panel, back, shards, studioDialog,
    paper: paperRegion, stripRows, storyPanel, friendUniverse, backGlass, scrollGlass } = elements;
  const touchLayout = matchMedia("(any-pointer: coarse)").matches;
  let keepNavigation = initialView === "friend-links";
  let stripView = initialView;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  const scene = new THREE.Scene();
  scene.environmentIntensity = .42;
  const camera = new THREE.PerspectiveCamera(VIEW_ANGLE, 1, 1, 20000);
  const room = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(room, .035);
  scene.environment = environment.texture;
  room.dispose();
  pmrem.dispose();

  const key = new THREE.DirectionalLight(0xe3e8ff, 1.65);
  key.position.set(-4, 6, 8);
  const fill = new THREE.DirectionalLight(0xb8acf5, .37);
  fill.position.set(5, -2, 4);
  const ambient = new THREE.AmbientLight(0xc9c9dd, .33);
  for (const light of [key, fill, ambient]) {
    light.layers.enable(1);
    light.layers.enable(SCROLL_LAYER);
  }
  scene.add(key, fill, ambient);

  const slab = new THREE.Group();
  scene.add(slab);
  const glow = {
    facetPointer: { value: new THREE.Vector3() },
    facetGlow: { value: 0 },
    facetRadius: { value: 300 },
  };
  const navTexture = inkTexture();
  const navPrint = createPrint(nav, navTexture);
  const navPiece = newPiece(slab, glow, navTexture, 0);
  // The live face geometry masks its own caption as the glass moves and deforms.
  const cells = shards.map((button, i) => {
    const texture = inkTexture();
    const piece = newPiece(slab, glow, texture, i + 1, button);
    piece.arrival = randomFlightTiming();
    piece.crackPose = {
      outward: new THREE.Vector3(),
      hinge: new THREE.Vector3(),
      delay: .044 * Math.random(),
      tilt: .43 + .19 * Math.random(),
      roll: .14 * (Math.random() - .5),
      setback: .047 + .037 * Math.random(),
    };
    piece.followsSeam = ["portfolio", "open-source"].includes(button.dataset.section);
    piece.print = createPrint(panel, texture, [button.querySelector(".facet-shard-label")]);
    return piece;
  });
  const pieces = [navPiece, ...cells];
  const arrivalLength = ARRIVAL_FLIGHT + ARRIVAL_STAGGER * (pieces.length - 1);
  const detailLength = FLIGHT + STAGGER * (pieces.length - 1);
  const pickable = pieces.map(piece => piece.glass);
  let stripOrder = pieces.length;
  function createStrip(row) {
    const texture = inkTexture();
    const piece = newPiece(slab, glow, texture, stripOrder++);
    piece.node.traverse(object => object.layers.set(SCROLL_LAYER));
    piece.node.visible = false;
    piece.glass.material.transparent = true;
    return { row, piece, print: createPrint(row, texture), bounds: null };
  }
  const stripGroups = new Map([...stripRows].map(([view, rows]) => [view, rows.map(createStrip)]));
  const dirtyStripPrints = new WeakSet();
  const infoStrips = friendUniverse.infoRows.map(row => ({ ...createStrip(row), info: true }));
  let strips = [...stripGroups.values()].flat().concat(infoStrips);
  const friendSheets = [];
  // Keep the four corner arcs rigid while the straight edges change length.
  const cornerTemplate = { order: 0, projectedCenter: new THREE.Vector3(),
    glass: { geometry: new THREE.BufferGeometry() }, rim: { geometry: new THREE.BufferGeometry() } };
  shapePiece(cornerTemplate, [[0, 0], [64, 0], [64, 64], [0, 64]], null, 13, 2.6, 12);
  let friendWarmed = false;
  const stars = createFriendStars();
  const billboards = createFriendBillboards(45);
  scene.add(stars.points);
  scene.add(billboards.mesh);
  let focusedFriend;
  const friendPrints = new Map();
  const friendAvatars = new WeakMap();

  function friendAvatar(row) {
    const bundled = row.querySelector("img[data-local-friend-avatar]");
    if (bundled) return bundled.complete && bundled.naturalWidth ? bundled : undefined;
    if (!friendAvatars.has(row)) {
      friendAvatars.set(row, undefined);
      const id = row.parentElement.dataset.friendId;
      if (id) {
        void loadFriendAvatar(id, listeners.signal).then(avatar => {
          if (avatar && listeners.signal.aborted) avatar.close();
          else friendAvatars.set(row, avatar);
        }).catch(() => {});
      }
    }
    return friendAvatars.get(row);
  }

  const friendArrow = inkTexture();
  const arrowCanvas = friendArrow.image;
  arrowCanvas.width = arrowCanvas.height = 44;
  const arrowPen = arrowCanvas.getContext("2d");
  arrowPen.strokeStyle = "#c8bce8";
  arrowPen.lineWidth = 3.5;
  arrowPen.lineCap = "round";
  arrowPen.lineJoin = "round";
  arrowPen.beginPath();
  arrowPen.moveTo(10, 22);
  arrowPen.lineTo(33, 22);
  arrowPen.moveTo(24, 13);
  arrowPen.lineTo(33, 22);
  arrowPen.lineTo(24, 31);
  arrowPen.stroke();
  friendArrow.needsUpdate = true;

  function drawFriendAvatar(context, avatar, x, y, size) {
    const cx = x + size / 2;
    const cy = y + size / 2;
    context.save();
    context.beginPath();
    context.arc(cx, cy, size / 2, 0, Math.PI * 2);
    context.clip();
    if (avatar) {
      const width = avatar.naturalWidth ?? avatar.width;
      const height = avatar.naturalHeight ?? avatar.height;
      const crop = Math.min(width, height);
      context.drawImage(avatar, (width - crop) / 2, (height - crop) / 2, crop, crop, x, y, size, size);
    } else {
      context.fillStyle = "#746c88";
      context.fillRect(x, y, size, size);
      context.fillStyle = "#bdb4d3";
      context.beginPath();
      context.arc(cx, cy - size * .125, size * .146, 0, Math.PI * 2);
      context.arc(cx, cy + size / 3, size * .27, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  function friendRowInk(row, copies, avatar) {
    const width = row.offsetWidth;
    const height = row.offsetHeight;
    const cached = copies[1];
    if (cached?.width === width && cached.height === height && cached.avatar === avatar) return cached.texture;
    const texture = cached?.texture ?? inkTexture();
    const print = cached?.print ?? createPrint(row, texture);
    print.measure();
    const bounds = row.getBoundingClientRect();
    const portrait = row.querySelector(".friend-link-avatar").getBoundingClientRect();
    const context = texture.image.getContext("2d");
    context.setTransform(texture.image.width / width, 0, 0, texture.image.height / height, 0, 0);
    drawFriendAvatar(context, avatar, portrait.left - bounds.left, portrait.top - bounds.top, portrait.width);
    texture.needsUpdate = true;
    texture.userData.rowSize = { width, height };
    const box = (element, tight = false) => {
      if (!element) return null;
      let rect = element.getBoundingClientRect();
      if (tight && element.textContent) {
        const range = document.createRange();
        range.selectNodeContents(element);
        rect = range.getBoundingClientRect();
      }
      return { x: rect.left - bounds.left, y: rect.top - bounds.top, w: rect.width, h: rect.height };
    };
    texture.userData.elements = {
      avatar: box(row.querySelector(".friend-link-avatar")),
      title: box(row.querySelector(".friend-link-name"), true),
      detail: box(row.querySelector(".friend-link-description"), true),
      tags: [...row.querySelectorAll(".friend-link-tag")].map(tag => box(tag)),
      arrow: box(row.querySelector(".friend-link-arrow")),
    };
    copies[1] = { texture, print, width, height, avatar };
    return texture;
  }

  function friendInk(card, reverse, rowArt) {
    let copies = friendPrints.get(card.row);
    if (!copies) friendPrints.set(card.row, copies = []);
    const copy = reverse ? card.rear : card.front;
    const avatar = reverse ? undefined : friendAvatar(card.row);
    if (rowArt && !reverse && card.row.offsetWidth) return friendRowInk(card.row, copies, avatar);
    const title = copy.title.textContent;
    const subtitle = copy.detail.textContent;
    const tags = card.tags;
    const stamp = JSON.stringify([title, subtitle, tags, Boolean(avatar)]);
    const side = reverse ? 2 : 0;
    const width = 320;
    let print = copies[side];
    if (print?.stamp === stamp) return print.texture;
    if (!print) {
      const texture = inkTexture();
      texture.image.width = width * 2;
      texture.image.height = 360;
      copies[side] = print = { texture, stamp: "" };
    }
    const { texture } = print;
    const context = texture.image.getContext("2d");
    context.setTransform(2, 0, 0, 2, 0, 0);
    context.clearRect(0, 0, width, 180);
    if (!reverse) drawFriendAvatar(context, avatar, FRIEND_AVATAR_X, FRIEND_AVATAR_Y, FRIEND_AVATAR_SIZE);
    const x = reverse ? 22 : 86;
    context.font = "650 20px Inter, system-ui, sans-serif";
    const lines = [""];
    for (const character of title) {
      if (context.measureText(lines.at(-1) + character).width > width - 14 - x) lines.push("");
      lines[lines.length - 1] += character;
    }
    const letters = lines.slice(0, 2);
    const titleLineHeight = 24;
    const subtitleLineHeight = 18;
    const copyHeight = letters.length * titleLineHeight + subtitleLineHeight;
    const top = (180 - copyHeight) / 2;
    context.fillStyle = "#f4efff";
    letters.forEach((text, index) => context.fillText(text, x, top + index * titleLineHeight + 19));
    context.font = "400 16px Inter, system-ui, sans-serif";
    context.fillStyle = "#d1c2e9";
    context.fillText(subtitle || "", x, top + copyHeight - 4, width - 14 - x);
    context.font = "400 12px Inter, system-ui, sans-serif";
    let tagX = x;
    let tagY = top + copyHeight + 4;
    const tagHeight = 19;
    const right = width - 14;
    for (const tag of tags) {
      const chipWidth = Math.min(context.measureText(tag).width + 14, right - x);
      if (tagX + chipWidth > right) {
        tagX = x;
        tagY += tagHeight + 5;
      }
      if (tagY + tagHeight > 175) break;
      context.fillStyle = "#514563";
      context.beginPath();
      context.roundRect(tagX, tagY, chipWidth, tagHeight, tagHeight / 2);
      context.fill();
      context.fillStyle = "#e4d9f5";
      context.fillText(tag, tagX + 7, tagY + (tagHeight + 9) / 2, chipWidth - 14);
      tagX += chipWidth + 5;
    }
    texture.needsUpdate = true;
    print.stamp = stamp;
    return texture;
  }
  // Touch scrolling moves the actual cards instead of synchronizing meshes with a compositor scroll.
  const storyCards = touchLayout ? [] : Array.from(storyPanel.querySelectorAll("[data-story-glass]"), card => ({
    card, piece: newPiece(slab, glow, null, stripOrder++), width: 0, height: 0,
  }));
  const storyAccents = touchLayout ? [] : [-1, 1, 1].map((side, index) => ({
    side, piece: newPiece(slab, glow, null, 30 + index), angle: index * 1.8,
  }));
  const storyPath = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-.04, -.13, -.17), new THREE.Vector3(.08, .1, -.24),
    new THREE.Vector3(-.07, .13, -.09), new THREE.Vector3(.06, -.08, -.28),
    new THREE.Vector3(-.02, .04, -.13),
  ]);
  const storyPathPoint = new THREE.Vector3();
  for (const { piece } of [...storyCards, ...storyAccents]) {
    piece.node.visible = false;
    piece.glass.material.transparent = true;
  }
  for (const { piece } of storyCards) piece.node.traverse(object => object.layers.set(SCROLL_LAYER));
  const sliver = newPiece(scene, null, null, -1);
  const backGlassContext = backGlass.getContext("2d");
  const scrollGlassContext = scrollGlass.getContext("2d");
  const transitionGlassContext = transitionGlass?.getContext("2d");
  let backGlassBounds;

  const mouse = new THREE.Vector2(-2, -2);
  const raycast = new THREE.Raycaster();
  raycast.layers.enable(SCROLL_LAYER);
  const glassPlane = new THREE.Plane();
  const rayPoint = new THREE.Vector3();
  const slabPoint = new THREE.Vector3();
  const slabNormal = new THREE.Vector3();
  const tipPoint = new THREE.Vector3();
  const friendPlane = new THREE.Group();
  scene.add(friendPlane);
  const friendOrigin = new THREE.Vector3();
  const planePitch = { value: 0, velocity: 0 };
  const planeYaw = { value: 0, velocity: 0 };
  for (const strip of infoStrips) {
    strip.scrollGuide = new THREE.Group();
    strip.arrivalGuide = new THREE.Group();
    friendPlane.add(strip.scrollGuide);
    strip.scrollGuide.add(strip.arrivalGuide);
    strip.arrivalGuide.add(strip.piece.node);
  }
  const hitPoint = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const tumble = new THREE.Quaternion();
  let pointerPresent = false, paper = initiallyPaper, destroyed = false, frame;
  let touchPointer;
  let leavingHome = false;
  let phase = initiallyPaper ? "rest" : fromHome ? "ready" : "in";
  let onArrivalComplete;
  let phaseAt = performance.now() / 1000;
  let last = phaseAt, rebuilt = phaseAt, hovering = -1;
  let cutTime = 0, wakeAt = -Infinity, sliverResetAt = -Infinity;
  let detailMorph;
  let restoredFaces;
  const landingPlane = new THREE.Plane();
  const landingRay = new THREE.Ray();
  const landingPoint = new THREE.Vector3();
  const landingOrigin = new THREE.Vector3();
  const landingRotation = new THREE.Quaternion();
  const landingInverse = new THREE.Quaternion();
  let flightStart = pieces.map(() => 1);
  let sliverAmount = initiallyPaper ? 1 : 0, sliverStart = sliverAmount;
  let scale = 1, width = 1, height = 1, shellBounds, panelBounds, navBounds, dirty = true, inkDirty = false;
  let stripsDirty = true;
  let roughness = .36, iridescence = .55, hoverFade = 0, sliverHover = 0;
  let textOpacity = 1;
  const pointer = [-2, -2];

  function localHome(piece, rect) {
    piece.home.set(rect.left + piece.projectedCenter.x - shellBounds.left - shellBounds.width / 2,
      shellBounds.top + shellBounds.height / 2 - rect.top - piece.projectedCenter.y, 0);
  }

  function rebuild(seconds) {
    const portrait = height >= width;
    const paths = liveCells(panelBounds.width, panelBounds.height, portrait, cutTime, pointer, hoverFade);
    const settling = restoredFaces ? THREE.MathUtils.smoothstep(seconds - wakeAt, 0, .48) : 1;
    const onPlate = phase === "arrival" || phase === "plate-out" || phase === "ready";
    const diskPaths = onPlate && liveCells(panelBounds.width, panelBounds.height, portrait, null, pointer, 0);
    const elapsed = seconds - phaseAt;
    const sharedOutline = phase === "arrival" ? plateLayout(navPiece, elapsed) : undefined;
    cells.forEach((piece, i) => {
      const amount = onPlate ? sharedOutline ?? plateLayout(piece, elapsed) : 1;
      const shape = diskPaths ? diskPaths[i].map(([x, y], j) => [
        THREE.MathUtils.lerp(x, paths[i][j][0], amount),
        THREE.MathUtils.lerp(y, paths[i][j][1], amount),
      ]) : paths[i];
      const points = clipCellToDisk(shape, panelBounds.width, panelBounds.height, amount);
      let face = insetPolygon(points, 9.6 * scale);
      const restored = restoredFaces?.[i];
      if (settling < 1 && restored?.length === face.length) {
        face = face.map(([x, y], j) => [
          THREE.MathUtils.lerp(restored[j][0], x, settling),
          THREE.MathUtils.lerp(restored[j][1], y, settling),
        ]);
      }
      if (portrait || piece.followsSeam) {
        const seamFace = points === shape ? face : insetPolygon(shape, 9.6 * scale);
        piece.captionEdge = piece.portraitCaption
          ? piece.portraitCaption.map(index => seamFace[index])
          : [seamFace.at(-1), seamFace[0]];
      } else {
        piece.captionEdge = undefined;
      }
      shapePiece(piece, face, panelBounds, 13 * scale, 2.6 * scale, 20 * scale);
      localHome(piece, panelBounds);
    });
    if (settling === 1) restoredFaces = undefined;
  }

  function measure(time) {
    stripsDirty = true;
    const canvasWidth = canvas.clientWidth;
    const canvasHeight = canvas.clientHeight;
    if (width !== canvasWidth || height !== canvasHeight) restoredFaces = undefined;
    width = canvasWidth;
    height = canvasHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, touchLayout ? 1.5 : 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.position.z = height / (2 * Math.tan(VIEW_ANGLE * RADIANS / 2));
    camera.near = camera.position.z * .12;
    camera.far = camera.position.z * 4;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const visibleShell = shell.getBoundingClientRect();
    const visiblePanel = panel.parentElement.getBoundingClientRect();
    // Keep the scene in its original coordinates while the canvas itself slides.
    const left = shell.offsetLeft - scrollX;
    shellBounds = { left, top: visibleShell.top, width: visibleShell.width, height: visibleShell.height };
    panelBounds = {
      left: visiblePanel.left + left - visibleShell.left,
      top: visiblePanel.top,
      width: visiblePanel.width,
      height: visiblePanel.height,
    };
    navBounds = { left: shellBounds.left, top: shellBounds.top, width: nav.offsetWidth, height: nav.offsetHeight };
    scale = shellBounds.width / 1730;
    glow.facetRadius.value = 300 * scale;
    slab.position.set(shellBounds.left + shellBounds.width / 2 - width / 2,
      height / 2 - shellBounds.top - shellBounds.height / 2, 0);
    navPrint.measure();
    const portrait = height >= width;
    liveCells(panelBounds.width, panelBounds.height, portrait, null, pointer, 0).forEach((points, i) => {
      const piece = cells[i];
      const [diskX, diskY] = centerOf(clipCellToDisk(points, panelBounds.width, panelBounds.height, 0));
      const { outward, hinge } = piece.crackPose;
      outward.set(diskX / panelBounds.width - .5, .5 - diskY / panelBounds.height, 0).normalize();
      hinge.set(outward.y, -outward.x, 0);
      piece.portraitCaption = portrait ? PORTRAIT_CAPTION_EDGES[i] : undefined;
      piece.print.measure(insetPolygon(points, 9.6 * scale), portrait || piece.followsSeam);
      const xs = points.map(point => point[0]);
      const ys = points.map(point => point[1]);
      const pad = panelBounds.width * .035;
      const left = Math.min(...xs) - pad;
      const top = Math.min(...ys) - pad;
      const { objectPosition } = getComputedStyle(piece.photo.material.map.image);
      const [alignX, alignY] = objectPosition.split(" ").map(value => parseFloat(value) / 100);
      piece.photoFrame = {
        left, top, width: Math.max(...xs) + pad - left, height: Math.max(...ys) + pad - top,
        alignX, alignY,
      };
    });

    const inset = 2.6 * scale;
    shapePiece(navPiece, [[inset, inset], [navBounds.width - inset, inset],
      [navBounds.width - inset, navBounds.height - inset], [inset, navBounds.height - inset]],
    navBounds, 13 * scale, inset, 20 * scale);
    localHome(navPiece, navBounds);
    storyAccents.forEach(({ piece }, i) => {
      const size = Math.max(58, Math.min(width * (.105 + .026 * i), 235));
      shapePiece(piece, [[0, size * .22], [size * .63, 0], [size, size * .43],
        [size * .73, size * .91], [size * .19, size]], null, 13 * scale, 2.6 * scale, 14 * scale);
    });
    rebuild(time);
    rebuilt = time;

    const mobile = width <= 700;
    const sliverPoints = mobile
      ? [[.068, .085], [.302, .049], [.353, .112]]
      : [[.147, .243], [.252, .169], [.287, .277]];
    const k = Math.max(.34, width / 1918);
    shapePiece(sliver, sliverPoints.map(([x, y]) => [x * width, y * height]), null, 11 * k, 2.3 * k, 15 * k);
    const pad = 25 + 10 * k;
    const backLeft = Math.max(0, Math.floor(Math.min(...sliverPoints.map(([x]) => x * width)) - pad));
    const top = Math.max(0, Math.floor(Math.min(...sliverPoints.map(([, y]) => y * height)) - pad));
    const right = Math.min(width, Math.ceil(Math.max(...sliverPoints.map(([x]) => x * width)) + pad));
    const bottom = Math.min(height, Math.ceil(Math.max(...sliverPoints.map(([, y]) => y * height)) + pad));
    backGlassBounds = { left: backLeft, top, width: right - backLeft, height: bottom - top };
    const dpr = renderer.getPixelRatio();
    backGlass.width = Math.round(backGlassBounds.width * dpr);
    backGlass.height = Math.round(backGlassBounds.height * dpr);
    Object.assign(backGlass.style, {
      left: `${backLeft}px`, top: `${top}px`,
      width: `${backGlassBounds.width}px`, height: `${backGlassBounds.height}px`,
    });
    sliver.home.set(sliver.projectedCenter.x - width / 2, height / 2 - sliver.projectedCenter.y, 0);
    dirty = false;
  }

  function screen(point) {
    point.project(camera);
    return [(.5 + point.x / 2) * width, (.5 - point.y / 2) * height];
  }

  function projectedCorners(piece) {
    piece.node.updateWorldMatrix(true, false);
    const [cx, cy] = piece.projectedCenter;
    return piece.facePoints.map(([x, y]) =>
      screen(hitPoint.set(x - cx, cy - y, 0).applyMatrix4(piece.node.matrixWorld)));
  }

  function transitionBounds(piece) {
    const points = projectedCorners(piece);
    const padding = 18 + 14 * scale;
    const xs = points.map(point => point[0]);
    const ys = points.map(point => point[1]);
    const left = Math.max(0, Math.floor(Math.min(...xs) - padding));
    const top = Math.max(0, Math.floor(Math.min(...ys) - padding));
    const right = Math.min(width, Math.ceil(Math.max(...xs) + padding));
    const bottom = Math.min(height, Math.ceil(Math.max(...ys) + padding));
    return { left, top, width: right - left, height: bottom - top };
  }

  function startDetailMorph(piece, opening) {
    if (opening) {
      sliver.node.position.copy(sliver.home);
      sliver.node.rotation.set(0, 0, 0);
      sliver.node.scale.setScalar(1);
    } else {
      piece.node.position.copy(piece.home);
      piece.node.rotation.set(0, 0, 0);
      piece.node.scale.setScalar(1);
    }
    const corners = projectedCorners(piece);
    const groups = groupTriangleCorners(corners, projectedCorners(sliver));
    const groupedCorners = groups.flatMap(group => group.corners);
    const captionIndices = piece.portraitCaption?.map(index => groupedCorners.indexOf(corners[index]));
    detailMorph = {
      piece, groups, opening, captionIndices, panelPoints: piece.facePoints,
      panelCenter: piece.projectedCenter.clone(),
      worldHome: piece.node.getWorldPosition(new THREE.Vector3()),
      worldRotation: piece.node.getWorldQuaternion(new THREE.Quaternion()),
    };
    scene.add(piece.node);
    sliver.node.visible = false;
    delete back.dataset.morphReady;
  }

  function morphCaptionEdge(points, left = 0, top = 0) {
    const { captionIndices, panelPoints } = detailMorph;
    if (!captionIndices || points.length !== panelPoints.length) return undefined;
    return captionIndices.map(index => [points[index][0] - left, points[index][1] - top]);
  }

  function drawReturningShape(points, amount, depth, bevel, radius) {
    const { piece, panelCenter, worldHome, worldRotation } = detailMorph;
    const [cx, cy] = centerOf(points);
    const settle = THREE.MathUtils.smoothstep(amount, .55, 1);
    landingOrigin.set(cx - width / 2, height / 2 - cy, 0).lerp(worldHome, settle);
    landingRotation.identity().slerp(worldRotation, settle);
    landingInverse.copy(landingRotation).invert();
    landingPlane.setFromNormalAndCoplanarPoint(
      landingPoint.set(0, 0, 1).applyQuaternion(landingRotation), landingOrigin,
    );
    landingRay.origin.copy(camera.position);
    const face = points.map(([x, y]) => {
      landingRay.direction.set(x - width / 2, height / 2 - y, 0).sub(camera.position).normalize();
      landingRay.intersectPlane(landingPlane, landingPoint);
      landingPoint.sub(landingOrigin).applyQuaternion(landingInverse);
      return [panelCenter.x + landingPoint.x, panelCenter.y - landingPoint.y];
    });
    shapePiece(piece, face, panelBounds, depth, bevel, radius, true, morphCaptionEdge(face));
    piece.node.position.set(piece.projectedCenter.x - panelCenter.x, panelCenter.y - piece.projectedCenter.y, 0)
      .applyQuaternion(landingRotation).add(landingOrigin);
    piece.node.quaternion.copy(landingRotation);
  }

  function drawDetailMorph(elapsed) {
    const { piece, groups, opening } = detailMorph;
    const progress = clamp(elapsed / .76);
    const amount = progress * progress * (3 - 2 * progress);
    const backness = opening ? amount : 1 - amount;
    transitionGlass?.style.setProperty("--facet-shadow-strength", backness);
    if (opening && backness > .83 && !back.hasAttribute("data-morph-ready")) {
      positionBackLabel();
      back.dataset.morphReady = "";
    }
    if (opening && backness >= .999) {
      // Keep the destination pose visible through the handoff to idle motion.
      sliver.node.visible = true;
      piece.node.visible = false;
      return;
    }
    const points = interpolateTriangleCorners(groups, backness);
    const k = Math.max(.34, width / 1918);
    const depth = THREE.MathUtils.lerp(13 * scale, 11 * k, backness);
    const bevel = THREE.MathUtils.lerp(2.6 * scale, 2.3 * k, backness);
    const radius = THREE.MathUtils.lerp(20 * scale, 15 * k, backness);
    if (opening) {
      const rect = { ...panelBounds, inkLeft: panelBounds.left, inkTop: panelBounds.top };
      shapePiece(piece, points, rect, depth, bevel, radius, true, morphCaptionEdge(points, rect.inkLeft, rect.inkTop));
      piece.node.position.set(piece.projectedCenter.x - width / 2, height / 2 - piece.projectedCenter.y, 0);
      piece.node.rotation.set(0, 0, (piece.home.x < 0 ? -1 : 1) * .14 * Math.sin(Math.PI * amount));
    } else {
      drawReturningShape(points, amount, depth, bevel, radius);
    }
    piece.node.scale.setScalar(1);
    piece.node.visible = true;
    const visibleInk = 1 - THREE.MathUtils.smoothstep(backness, .08, .38);
    piece.photo.material.opacity = piece.photoOpacity * visibleInk;
    piece.ink.material.opacity = visibleInk * textOpacity;
    const glass = piece.glass.material;
    const target = sliver.glass.material;
    glass.roughness = THREE.MathUtils.lerp(roughness, target.roughness, backness);
    glass.iridescence = THREE.MathUtils.lerp(iridescence, target.iridescence, backness);
    glass.envMapIntensity = 1;
    piece.rim.material.opacity = THREE.MathUtils.lerp(.22, sliver.rim.material.opacity, backness);
    piece.rim.material.color.setHSL(.69, .32, .80).lerp(sliver.rim.material.color, backness);
  }

  function finishDetailMorph(now) {
    if (!detailMorph) return;
    const { piece, panelPoints } = detailMorph;
    slab.add(piece.node);
    shapePiece(piece, panelPoints, panelBounds, 13 * scale, 2.6 * scale, 20 * scale);
    localHome(piece, panelBounds);
    detailMorph = undefined;
    transitionGlass?.style.removeProperty("--facet-shadow-strength");
    sliverResetAt = now;
  }

  function restartIdle(now) {
    hovering = -1;
    hoverFade = 0;
    pointer[0] = pointer[1] = -2;
    wakeAt = now;
    for (const piece of pieces) {
      for (const state of [piece.lift, piece.tipX, piece.tipY]) {
        state.value = state.velocity = 0;
      }
    }
  }

  function projectCopy(element, rect, mesh, x, y, property = "transform", depth = 2.6 * scale) {
    const points = [[x, y], [x + rect.width, y], [x + rect.width, y - rect.height], [x, y - rect.height]];
    const corners = points.map(([px, py]) => {
      const [sx, sy] = screen(mesh.localToWorld(new THREE.Vector3(px, py, depth)));
      return [sx - rect.left, sy - rect.top];
    });
    element.style.setProperty(property, homography(corners, rect.width, rect.height));
  }

  function projectShard(piece) {
    const vertices = piece.hitOutline.map(vertex => {
      const [x, y] = screen(hitPoint.copy(vertex).applyMatrix4(piece.node.matrixWorld));
      return `${x.toFixed(1)}px ${y.toFixed(1)}px`;
    });
    piece.button.style.setProperty("--projected-shard", `polygon(${vertices.join(",")})`);
    piece.button.style.zIndex = hovering === piece.order ? "1" : "";
  }

  function pick(targets = pickable) {
    hovering = -1;
    if (!pointerPresent) return;
    raycast.setFromCamera(mouse, camera);
    const hit = raycast.intersectObjects(targets, false)[0];
    if (hit) {
      hovering = hit.object.userData.pieceOrder;
      tipPoint.copy(hit.point);
    }
    slab.getWorldQuaternion(quaternion);
    slabNormal.set(0, 0, 1).applyQuaternion(quaternion);
    glassPlane.setFromNormalAndCoplanarPoint(slabNormal, slab.position);
    if (raycast.ray.intersectPlane(glassPlane, rayPoint)) {
      glow.facetPointer.value.copy(rayPoint);
      slabPoint.copy(rayPoint);
      slab.worldToLocal(slabPoint);
      pointer[0] = (slabPoint.x + shellBounds.width / 2 + shellBounds.left - panelBounds.left) / panelBounds.width;
      pointer[1] = (shellBounds.height / 2 - slabPoint.y + shellBounds.top - panelBounds.top) / panelBounds.height;
    }
  }

  function flightProgress(piece, elapsed) {
    if (keepNavigation && piece === navPiece && !leavingHome) return 0;
    if (phase === "ready") return 1;
    if (phase === "rest") return paper || leavingHome ? 1 : 0;
    const unit = clamp((elapsed - piece.order * STAGGER) / FLIGHT);
    const start = flightStart[piece.order];
    return phase === "out" ? THREE.MathUtils.lerp(start, 1, unit)
      : start * (1 - unit) ** 2;
  }

  function plateProgress(piece, elapsed) {
    if (phase === "arrival") {
      const delay = piece.arrival?.delay ?? 0;
      const speed = piece.arrival?.speed ?? MAX_SHARD_FLIGHT_SPEED;
      return clamp((elapsed - ARRIVAL_CRACK - ARRIVAL_STAGGER - delay) * speed / expansionDuration());
    }
    return clamp((elapsed - piece.order * ARRIVAL_STAGGER) / ARRIVAL_FLIGHT);
  }

  function expansionDuration() { return height >= width ? PORTRAIT_ARRIVAL_FLIGHT : LANDSCAPE_ARRIVAL_FLIGHT; }
  function arrivalDuration() {
    const duration = expansionDuration();
    let lastFlight = 0;
    for (const { arrival } of cells) {
      lastFlight = Math.max(lastFlight, arrival.delay + duration / arrival.speed);
    }
    return ARRIVAL_CRACK + ARRIVAL_STAGGER + lastFlight;
  }

  function plateLayout(piece, elapsed) {
    if (phase === "ready") return 0;
    const progress = plateProgress(piece, elapsed);
    if (phase === "plate-out") return 1 - progress ** 2;
    // A common guide keeps the seams apart while each piece follows its own clock.
    const guide = plateProgress(navPiece, elapsed);
    const blend = .7 * THREE.MathUtils.smoothstep(progress, 0, .19);
    const spread = THREE.MathUtils.lerp(progress, guide, blend);
    return 1 - (1 - spread ** 1.4) ** 2.6;
  }

  function tiltCrackedPiece(piece, elapsed, diameter, remaining) {
    const { outward, hinge, delay, tilt, roll, setback } = piece.crackPose;
    // A tangent hinge tips the outer lip toward the camera as the inner edge recedes.
    const opening = THREE.MathUtils.smoothstep(elapsed - delay, 0, ARRIVAL_CRACK + .11);
    const carry = opening * remaining;
    piece.node.position.addScaledVector(outward, diameter * .043 * carry);
    piece.node.position.z -= diameter * setback * carry;
    piece.node.rotateOnAxis(hinge, tilt * carry);
    piece.node.rotateZ(roll * carry);
    piece.glass.material.roughness = THREE.MathUtils.lerp(roughness, Math.max(roughness, .72), carry);
    piece.glass.material.clearcoatRoughness = THREE.MathUtils.lerp(CLEARCOAT_ROUGHNESS, .73, carry);
    piece.glass.material.specularIntensity = SPECULAR_INTENSITY * (1 - .72 * carry);
    piece.glass.material.envMapIntensity *= 1 - .6 * carry;
    piece.rim.material.opacity += .18 * carry;
  }

  function moveBetweenPlateAndPanel(piece, elapsed) {
    const progress = plateProgress(piece, elapsed);
    const leaving = phase === "plate-out";
    const remaining = 1 - plateLayout(piece, elapsed);
    const diameter = clamp(width * .22, 128, 176);
    const rect = piece === navPiece ? navBounds : panelBounds;
    const depth = 1.22;
    const crack = phase === "arrival" && piece.crackPose
      ? 1 - (1 - clamp(elapsed / ARRIVAL_CRACK)) ** 3
      : 0;
    if (!leaving) {
      // Keep each shard on its original route and leave room for adjacent arrivals.
      const x = (rect.left + piece.projectedCenter.x - panelBounds.left) / panelBounds.width - .5;
      const y = .5 - (rect.top + piece.projectedCenter.y - panelBounds.top) / panelBounds.height;
      const seedSize = diameter * depth;
      const gap = 1 - crack * (.17 * remaining + .09 * Math.sin(Math.PI * progress));
      piece.node.position.set(
        THREE.MathUtils.lerp(piece.home.x, x * seedSize - slab.position.x, remaining),
        THREE.MathUtils.lerp(piece.home.y, y * seedSize - slab.position.y, remaining),
        -camera.position.z * (depth - 1) * remaining,
      );
      piece.node.rotation.set(0, 0, 0);
      piece.node.scale.set(
        THREE.MathUtils.lerp(1, seedSize / panelBounds.width, remaining) * gap,
        THREE.MathUtils.lerp(1, seedSize / panelBounds.height, remaining) * gap,
        THREE.MathUtils.lerp(1, .18, remaining),
      );
      piece.node.visible = piece !== navPiece || progress > .02;
      if (crack) tiltCrackedPiece(piece, elapsed, diameter, remaining);
      return;
    }
    const seedX = (piece.projectedCenter.x / rect.width - .5) * diameter * depth - slab.position.x;
    const seedY = (piece === navPiece ? .58 : .5 - piece.projectedCenter.y / rect.height) * diameter * depth - slab.position.y;
    const side = piece.home.x < 0 ? -1 : 1;
    const arc = leaving ? (1 - progress) * progress ** 2 : 0;
    piece.node.position.x = THREE.MathUtils.lerp(piece.home.x, seedX, remaining) + side * width * .21 * arc;
    piece.node.position.y = THREE.MathUtils.lerp(piece.home.y, seedY, remaining) - height * .46 * arc;
    piece.node.position.z = -camera.position.z * (depth - 1) * remaining;
    const turn = Math.sin(Math.PI * remaining);
    piece.node.rotation.set(-.43 * turn, side * .39 * turn, side * .2 * turn);
    piece.node.scale.set(
      THREE.MathUtils.lerp(1, diameter * depth / rect.width, remaining),
      THREE.MathUtils.lerp(1, diameter * depth / panelBounds.height, remaining),
      THREE.MathUtils.lerp(1, .18, remaining),
    );
    piece.node.visible = piece !== navPiece || (leaving ? progress < .98 : progress > .02);
  }

  function applyGlassFinish(piece, lift = 0, tip = 0) {
    piece.glass.material.iridescence = THREE.MathUtils.lerp(iridescence, 1, lift);
    piece.glass.material.roughness = roughness;
    piece.glass.material.clearcoatRoughness = CLEARCOAT_ROUGHNESS;
    piece.glass.material.specularIntensity = SPECULAR_INTENSITY;
    piece.glass.material.envMapIntensity = 1 + .9 * lift;
    piece.rim.material.opacity = .22 + .25 * lift;
    piece.rim.material.color.setHSL(.69 + .09 * tip, .32 + .2 * lift, .80);
  }

  function hoverPose(piece, dt, raised, strength = 1, localPoint) {
    if (raised && !localPoint) piece.node.worldToLocal(tipPoint);
    const point = localPoint ?? tipPoint;
    const isNav = piece === navPiece;
    const cap = isNav ? 6 : 50;
    const tipAmount = (isNav ? .15 : 1) * strength;
    const z = spring(piece.lift, raised ? cap * scale * strength : 0, dt);
    const x = spring(piece.tipX, raised ? clamp(-point.y / (120 * scale), -.24, .24) * tipAmount : 0, dt);
    const y = spring(piece.tipY, raised ? clamp(point.x / (150 * scale), -.24, .24) * tipAmount : 0, dt);
    applyGlassFinish(piece, clamp(z / (cap * scale)), y);
    return { x, y, z };
  }

  function updateStrips(group) {
    if (!group?.[0]?.row.offsetWidth) return;
    const reflow = stripsDirty || group.some(strip => !strip.bounds);
    for (const strip of group) {
      const { row, piece, print } = strip;
      if (reflow) {
        strip.bounds = detailLayout(row);
        const { width: w, height: h } = strip.bounds;
        shapePiece(piece, [[0, 0], [w, 0], [w, h], [0, h]], strip.bounds, 13 * scale, 2.6 * scale, 12 * scale);
        localHome(piece, strip.bounds);
      }
      if (dirtyStripPrints.delete(row) || reflow) print.measure();
    }
    stripsDirty = false;
  }

  function drawStrips(dt, activeGroup, fallingInfo, scroll) {
    const listOffset = friendUniverse.getListOffset(scroll);
    for (const strip of strips) {
      const { row, piece, bounds, info } = strip;
      const fall = fallingInfo?.get(row);
      const active = activeGroup?.includes(strip) && (!fallingInfo || fall);
      const style = active ? getComputedStyle(row) : null;
      const flight = style && !info ? Number(style.getPropertyValue("--strip-flight")) : 0;
      const opacity = style ? Number(style.opacity) * (info ? 1 : Number(style.getPropertyValue("--friend-row-opacity") || 1)) : 0;
      const baseTop = bounds ? bounds.top - scroll : 0;
      const infoOffset = style && info
        ? (parseFloat(style.getPropertyValue("--friend-info-offset")) || 0) + (fall?.y ?? 0)
        : 0;
      const top = baseTop + (info ? listOffset + infoOffset : 0);
      const onscreen = bounds && top + bounds.height > -48 && top < height + 48;
      piece.node.visible = opacity > .001 && Boolean(bounds) && (onscreen || flight !== 0);
      if (!piece.node.visible) {
        if (!active && row.style.transform) row.style.removeProperty("transform");
        continue;
      }
      const side = Number(row.style.getPropertyValue("--strip-side"));
      const raised = !fall && paper && Math.abs(info ? infoOffset : flight) < .02 && hovering === piece.order;
      const { x, y, z } = hoverPose(piece, dt, raised, .8);
      piece.node.position.copy(piece.home);
      if (info) piece.node.position.add(slab.position);
      piece.node.position.x += flight * (info ? 0 : side * Math.min(width * .46, 540));
      if (info) {
        strip.scrollGuide.position.y = -listOffset;
        strip.arrivalGuide.position.set(fall?.x ?? 0, -infoOffset, 0);
      }
      piece.node.position.y += scroll - (info ? 0 : flight * height * 1.12);
      piece.node.position.z = z - (info ? 0 : flight * height * .2);
      piece.node.rotation.set(x + (info ? 0 : flight * 24 * RADIANS), y - flight * side * 16 * RADIANS, 0);
      if (fall) piece.node.rotation.set(x - fall.pitch * RADIANS, y + fall.yaw * RADIANS, -fall.roll * RADIANS);
      piece.glass.material.opacity = opacity;
      piece.glass.material.depthWrite = opacity >= .995;
      piece.rim.material.opacity *= opacity;
      piece.ink.material.opacity = opacity * textOpacity;
      const rect = { ...bounds, top: baseTop };
      projectCopy(row, rect, piece.node, -piece.projectedCenter.x, piece.projectedCenter.y);
    }
  }

  function friendLayer(material, depth) {
    const compile = material.onBeforeCompile;
    material.onBeforeCompile = function (program, renderer) {
      compile.call(this, program, renderer);
      Object.assign(program.uniforms, depth);
      program.vertexShader = "varying float friendViewZ;\n" + program.vertexShader.replace(
        "#include <project_vertex>", "#include <project_vertex>\nfriendViewZ = mvPosition.z;",
      );
      program.fragmentShader = "varying float friendViewZ;\nuniform float friendCenter, friendBand, friendSpan;\n" +
        program.fragmentShader.replace(/}\s*$/, `
          gl_FragDepth = friendBand - friendSpan * clamp((friendViewZ - friendCenter) / 320., -1., 1.);
        }`);
    };
  }

  // Draw each shared mark once, on one front surface, at its interpolated local anchor.
  function movingFront(card) {
    const { row, front } = card.card;
    const atlas = friendInk(card.card, false, true);
    const parts = atlas.userData.elements;
    if (!parts) return atlas;
    const t = card.layoutProgress ?? 0;
    if (t === 1) return atlas;
    const copies = friendPrints.get(row);
    const slot = t === 0 ? 3 : 4;
    const cache = copies[slot] ??= { texture: inkTexture() };
    const texture = cache.texture;
    const w = t === 0 ? 320 : card.w, h = t === 0 ? 180 : card.h;
    const key = [t, w, h, atlas.version, front.detail.textContent].join("|");
    if (cache.key === key) return texture;
    cache.key = key;
    const { width, height } = atlas.userData.rowSize;
    const canvas = texture.image;
    const px = Math.ceil((t === 0 ? 320 : Math.max(width, 320)) * 1.5);
    const py = Math.ceil(Math.max(height, 180) * 1.5);
    if (canvas.width !== px || canvas.height !== py) {
      texture.dispose();
      canvas.width = px; canvas.height = py;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(px / w, 0, 0, py / h, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const sx = atlas.image.width / width, sy = atlas.image.height / height;
    const mix = (a, b) => THREE.MathUtils.lerp(a, b, t);
    const field = t === 0 ? 1 : card.fontSize / 20;
    function stamp(box, x, y, scale) {
      if (!box || box.w <= 0 || box.h <= 0) return;
      ctx.drawImage(atlas.image, box.x * sx, box.y * sy, box.w * sx, box.h * sy,
        x, y, box.w * scale, box.h * scale);
    }
    function translate(box, x, y, size) {
      stamp(box, mix(x, box.x), mix(y, box.y), mix(size, 1));
    }
    const portrait = parts.avatar;
    translate(portrait, 22 * field, (h - 48 * field) / 2, 48 * field / portrait.w);
    const title = parts.title;
    const titleScale = Math.min(20 / 14.4, 216 / Math.max(1, title.w)) * field;
    const left = 86 * field;
    const titleY = (h - title.h * titleScale - 20 * field) / 2;
    translate(title, left, titleY, titleScale);

    const subtitle = front.detail.textContent;
    const description = row.querySelector(".friend-link-description")?.textContent || "";
    const detail = parts.detail;
    const fieldY = titleY + title.h * titleScale + 2 * field;
    const x = mix(left, detail?.x ?? title.x), y = mix(fieldY, detail?.y ?? title.y + title.h);
    const textSize = mix(16 * field, 11.52);
    const change = subtitle === description ? 1 : THREE.MathUtils.smoothstep(t, .25, .80);
    if (change < 1) {
      ctx.globalAlpha = 1 - change;
      ctx.font = `400 ${textSize}px Inter, system-ui, sans-serif`;
      ctx.textBaseline = "top";
      ctx.fillStyle = "#d1c2e9";
      ctx.fillText(subtitle, x, y, Math.max(1, w - x - 14 * field));
    }
    ctx.globalAlpha = change;
    stamp(detail, x, y, textSize / 11.52);
    ctx.globalAlpha = 1;

    let tagX = left, tagY = fieldY + 21 * field;
    for (const tag of parts.tags) {
      const size = Math.min(12 / 11.52, 216 / Math.max(tag.w, 1)) * field;
      if (tagX > left && tagX + tag.w * size > w - 14 * field) {
        tagX = left; tagY += 22 * field;
      }
      translate(tag, tagX, tagY, size);
      tagX += tag.w * size + 5 * field;
    }
    ctx.globalAlpha = THREE.MathUtils.smoothstep(t, .8, 1);
    if (parts.arrow) stamp(parts.arrow, w - (width - parts.arrow.x), (h - parts.arrow.h) / 2, 1);
    ctx.globalAlpha = 1;
    texture.needsUpdate = true;
    return texture;
  }

  function makeFriendSheet() {
    const pose = new THREE.Group();
    const size = new THREE.Group();
    const tiltGuide = new THREE.Group();
    const scrollGuide = new THREE.Group();
    scene.add(tiltGuide);
    tiltGuide.add(scrollGuide);
    scrollGuide.add(pose);
    pose.add(size);
    const piece = newPiece(size, glow, null, stripOrder++);
    piece.tiltGuide = tiltGuide;
    piece.scrollGuide = scrollGuide;
    piece.poseGuide = pose;
    piece.sizeGuide = size;
    piece.glass.material.transparent = true;
    piece.friendInk = [false, true].map(reverse => {
      const material = new THREE.MeshBasicMaterial({ map: friendArrow,
        transparent: true, alphaTest: .04, depthWrite: false, toneMapped: false });
      const face = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
      face.renderOrder = 3;
      face.position.z = reverse ? -15.95 : 2.95;
      if (reverse) face.rotation.y = Math.PI;
      piece.node.add(face);
      return face;
    });
    piece.friendArrow = new THREE.Mesh(new THREE.PlaneGeometry(22, 22), new THREE.MeshBasicMaterial({
      map: friendArrow, transparent: true, alphaTest: .04, depthWrite: false, toneMapped: false,
    }));
    piece.friendArrow.renderOrder = 3;
    piece.friendArrow.position.z = 2.95;
    piece.node.add(piece.friendArrow);
    // Give every surface on this board the same depth band, preserving its own bevel and ink depth.
    piece.friendDepth = { friendCenter: { value: 0 }, friendBand: { value: 0 }, friendSpan: { value: 0 } };
    for (const mesh of piece.node.children) friendLayer(mesh.material, piece.friendDepth);
    piece.node.visible = false;
    friendSheets.push(piece);
    return piece;
  }

  function setFriendShape(piece, w, h) {
    if (piece.friendWidth === w && piece.friendHeight === h) return;
    for (const part of ["glass", "rim"]) {
      const template = cornerTemplate[part].geometry;
      if (!piece.friendWidth) {
        piece[part].geometry.dispose();
        piece[part].geometry = template.clone();
      }
      const geometry = piece[part].geometry;
      const source = template.attributes.position;
      const target = geometry.attributes.position;
      for (let i = 0; i < source.count; i++) {
        const x = source.getX(i), y = source.getY(i);
        target.setXY(i, x + Math.sign(x) * (w - 64) / 2, y + Math.sign(y) * (h - 64) / 2);
      }
      target.needsUpdate = true;
      geometry.computeBoundingSphere();
    }
    piece.projectedCenter.set(w / 2, h / 2, 0);
    piece.facePoints = [[0, 0], [w, 0], [w, h], [0, h]];
    piece.friendWidth = w;
    piece.friendHeight = h;
  }

  function warmFriendEntrance() {
    if (friendWarmed || destroyed || touchLayout) return;
    friendWarmed = true;
    const piece = friendSheets[0] ?? makeFriendSheet();
    setFriendShape(piece, 320, 180);
    const group = new THREE.Group();
    const samples = [piece.node.clone(), stars.points.clone(), billboards.mesh.clone()];
    for (const sample of samples) {
      sample.visible = true;
      group.add(sample);
    }
    void renderer.compileAsync(group, camera, scene).catch(() => {});
  }

  function drawFriendSheets(cards, dt, canHoverRow, scroll, exiting) {
    focusedFriend = undefined;
    const assembled = cards.some(card => card.assembled);
    const hoveredRow = assembled && canHoverRow
      ? document.elementFromPoint((mouse.x + 1) * width / 2, (1 - mouse.y) * height / 2)?.closest(".friend-link-row")
      : null;
    const activeRow = assembled && paper
      ? hoveredRow ?? paperRegion.querySelector(".facet-friend-links:not([inert]) .friend-link-row:focus-visible")
      : null;
    const entries = cards.map(card => {
      const zoom = 1 - card.lift / camera.position.z;
      const origin = card.assembled
        ? friendOrigin.set((card.x - width / 2) * zoom, (height / 2 - card.y) * zoom, 0)
          .applyMatrix4(friendPlane.matrixWorld).z
        : card.depth ?? card.lift;
      return { card, zoom, origin, layer: 0 };
    });
    const front = activeRow ? Math.max(...entries.map(entry => entry.origin)) + 1 : 0;
    const depthOf = ({ card, origin }) => card.assembled && card.card.row === activeRow ? front : origin;
    const sorted = entries.toSorted((a, b) => depthOf(a) - depthOf(b));
    sorted.forEach((entry, layer) => { entry.layer = layer; });
    const band = .42 / Math.max(1, entries.length);
    // Keep the list's spring state on its row as the drawing order changes.
    let solidCount = 0;
    (assembled ? entries : sorted).forEach(({ card, zoom, layer }) => {
      const depthBand = .84 - band * layer;
      const detail = card.detail ?? 1;
      const opacity = card.opacity * detail;
      if (detail < .995) billboards.add(card, depthBand + band * .46, width, height, camera.position.z);
      if (opacity < .035) return;
      const index = solidCount++;
      let piece = friendSheets[index];
      if (!piece) piece = makeFriendSheet();
      const modelScale = Math.min(1, card.h / 32, card.w / 32);
      const baseWidth = card.w / modelScale, baseHeight = card.h / modelScale;
      setFriendShape(piece, baseWidth, baseHeight);
      const alignment = card.layoutProgress ?? 0;
      piece.tiltGuide.rotation.set(friendPlane.rotation.x * alignment, friendPlane.rotation.y * alignment, 0);
      const parent = card.assembled ? friendPlane : piece.tiltGuide;
      if (piece.scrollGuide.parent !== parent) parent.add(piece.scrollGuide);
      const scrollOffset = card.scrollOffset ?? 0;
      const lift = card.assembled ? 0 : card.lift;
      const scrollsWithList = Boolean(card.assembled && paper && !exiting);
      if (piece.node.layers.isEnabled(SCROLL_LAYER) !== scrollsWithList) {
        piece.node.traverse(object => object.layers.set(scrollsWithList ? SCROLL_LAYER : 0));
      }
      piece.node.visible = true;
      piece.scrollGuide.position.y = -scrollOffset * zoom;
      piece.poseGuide.position.set((card.x - width / 2) * zoom, (height / 2 - card.y + scrollOffset) * zoom, lift);
      piece.sizeGuide.scale.set(card.w / baseWidth * zoom, card.h / baseHeight * zoom, Math.min(1.2, card.w / baseWidth));
      piece.poseGuide.rotation.set(-card.pitch * RADIANS, card.yaw * RADIANS, -card.roll * RADIANS);
      const row = card.card.row;
      if (piece.hoverRow !== row) {
        for (const axis of [piece.lift, piece.tipX, piece.tipY]) axis.value = axis.velocity = 0;
        piece.node.position.z = 0;
        piece.node.rotation.set(0, 0, 0);
        piece.hoverRow = row;
      }
      let localPoint;
      if (card.assembled && hoveredRow === row) {
        raycast.setFromCamera(mouse, camera);
        piece.node.updateWorldMatrix(true, true);
        const hit = raycast.intersectObject(piece.glass, false)[0];
        if (hit) localPoint = piece.sizeGuide.worldToLocal(hit.point);
      }
      // Keep the hover pose under the shared plane and the existing flight and size guides.
      const { x, y, z } = hoverPose(piece, dt, Boolean(localPoint), .8, localPoint);
      piece.node.rotation.set(x, y, 0);
      piece.node.position.z = z;
      if (card.assembled && paper) {
        const rect = detailLayout(row, scroll);
        projectCopy(row, rect, piece.node, -baseWidth / 2, baseHeight / 2, "--friend-row-projection", 2.95);
        row.style.setProperty("--friend-row-order", String(layer + 1));
      } else if (card.assembled) {
        piece.node.updateWorldMatrix(true, false);
      } else {
        applyGlassFinish(piece, Math.max(card.hover * .7, card.focused ? .48 : 0), card.yaw * RADIANS);
      }
      const center = card.assembled ? piece.node.matrixWorld.elements[14] : lift;
      piece.friendDepth.friendCenter.value = center - camera.position.z;
      piece.friendDepth.friendBand.value = depthBand;
      piece.friendDepth.friendSpan.value = band * .43;
      const focused = card.focused || card.previewArrow > 0;
      if (focused) focusedFriend = piece;
      piece.glass.material.opacity = opacity;
      piece.glass.material.depthWrite = opacity > .15;
      piece.rim.material.opacity *= opacity;
      piece.friendInk.forEach((ink, index) => {
        ink.material.opacity = opacity;
        if (index === 0) {
          ink.material.map = movingFront(card);
          ink.scale.set(baseWidth, baseHeight, 1);
          return;
        }
        ink.material.map = friendInk(card.card, true, false);
        // Keep one screen-space scale for the whole print, even while its glass changes aspect ratio.
        const { image, userData: { rowSize } } = ink.material.map;
        const sourceWidth = rowSize?.width ?? image.width / 2;
        const sourceHeight = rowSize?.height ?? image.height / 2;
        const glyphScale = Math.min(card.fontSize / (rowSize ? 14.4 : 20),
          card.w / sourceWidth, card.h / sourceHeight);
        const printWidth = sourceWidth * glyphScale;
        const printHeight = sourceHeight * glyphScale;
        const inkWidth = printWidth * baseWidth / card.w;
        ink.scale.set(inkWidth, printHeight * baseHeight / card.h, 1);
        ink.position.x = (index ? 1 : -1) * (baseWidth - inkWidth) / 2;
      });
      const preview = card.previewArrow ?? 0;
      const reverse = preview > 0 && Math.cos(card.yaw * RADIANS) < 0;
      const arrow = preview;
      piece.friendArrow.visible = arrow > 0;
      piece.friendArrow.material.opacity = opacity * arrow;
      piece.friendArrow.scale.set(baseWidth / card.w, baseHeight / card.h, 1);
      piece.friendArrow.rotation.y = reverse ? Math.PI : 0;
      piece.friendArrow.position.x = (reverse ? -1 : 1) * (baseWidth / 2 - 34 * baseWidth / card.w);
      piece.friendArrow.position.y = preview > 0 ? -baseHeight / 2 + 30 * baseHeight / card.h : 0;
      piece.friendArrow.position.z = reverse ? -15.95 : 2.95;
    });
    for (let index = solidCount; index < friendSheets.length; index++) friendSheets[index].node.visible = false;
    billboards.flush();
  }

  function detailLayout(item, scroll = 0) {
    let left = paperRegion.offsetLeft;
    let top = paperRegion.offsetTop - scroll;
    for (let element = item; element && element !== paperRegion; element = element.offsetParent) {
      left += element.offsetLeft;
      top += element.offsetTop;
    }
    return { left, top, width: item.offsetWidth, height: item.offsetHeight };
  }

  function drawStory(dt, active, scroll) {
    const opacity = active ? Number(getComputedStyle(paperRegion).opacity) : 0;
    for (const item of storyCards) {
      const { card, piece } = item;
      const rect = active ? detailLayout(card, scroll) : null;
      piece.node.visible = opacity > .001 && rect.width > 0
        && rect.top < height + 100 && rect.top + rect.height > -100;
      if (!piece.node.visible) {
        if (card.hasAttribute("data-physical")) {
          card.removeAttribute("data-physical");
          card.style.removeProperty("transform");
        }
        continue;
      }
      const { width: w, height: h } = rect;
      if (w !== item.width || h !== item.height) {
        item.width = w;
        item.height = h;
        const cut = Math.min(25, h * .09, w * .06);
        shapePiece(piece, [[0, cut], [cut, 0], [w - cut * 1.6, 0], [w, cut],
          [w, h - cut], [w - cut, h], [cut * 1.5, h], [0, h - cut]], null,
        13 * scale, 2.6 * scale, 14 * scale);
      }
      const edge = THREE.MathUtils.smoothstep(rect.top, height * .38, height);
      const travel = clamp((rect.top + h / 2 - height / 2) / height, -1, 1);
      const { x, y, z } = hoverPose(piece, dt, hovering === piece.order, .12);
      localHome(piece, rect);
      piece.node.position.copy(piece.home);
      piece.node.position.y -= edge * 24;
      piece.node.position.z = -12 - edge * 74 + z;
      piece.node.rotation.set(x + edge * .14, y - travel * .047, 0);
      piece.glass.material.opacity = 1;
      piece.glass.material.depthWrite = true;
      card.setAttribute("data-physical", "");
      projectCopy(card, rect, piece.node, -piece.projectedCenter.x, piece.projectedCenter.y);
    }
    if (opacity > .001) {
      const progress = clamp(scroll / Math.max(1, paperRegion.scrollHeight - paperRegion.clientHeight));
      storyPath.getPointAt(progress, storyPathPoint);
    }
    for (const { piece, side, angle } of storyAccents) {
      piece.node.visible = opacity > .001;
      if (!piece.node.visible) continue;
      piece.node.position.set(side * width * (.39 + storyPathPoint.x) - slab.position.x,
        height * (storyPathPoint.y + Math.sin(angle) * .31) - slab.position.y,
        height * (storyPathPoint.z - angle * .025));
      piece.node.rotation.set(storyPathPoint.y + angle * .08, side * (storyPathPoint.x + .28), angle + storyPathPoint.x * 2);
      applyGlassFinish(piece);
      piece.glass.material.opacity = .68 * opacity;
      piece.glass.material.depthWrite = false;
      piece.rim.material.opacity *= opacity * .7;
    }
  }

  function drawPiece(piece, dt, elapsed) {
    if (phase === "ready") {
      piece.node.visible = false;
      return;
    }
    if (detailMorph?.piece === piece) {
      drawDetailMorph(elapsed);
      return;
    }
    const raised = phase === "rest" && !leavingHome && hovering === piece.order
      && (!paper || (keepNavigation && piece === navPiece));
    const { x, y, z } = hoverPose(piece, dt, raised, touchPointer === undefined ? 1 : 1.5);
    piece.node.position.copy(piece.home);
    const onPlate = phase === "arrival" || phase === "plate-out";
    if (onPlate) {
      moveBetweenPlateAndPanel(piece, elapsed);
    } else {
      const flying = flightProgress(piece, elapsed);
      piece.node.scale.setScalar(1);
      const side = piece.home.x >= 0 ? 1 : -1;
      piece.node.position.x += flying * side * width * (.08 + .018 * piece.order);
      piece.node.position.y += height * (.045 * flying - 1.32 * flying ** 2);
      piece.node.position.z = z + scale * (95 + piece.order * 13) * flying;
      piece.node.rotation.set(x, y, 0);
      tumble.setFromAxisAngle(piece.axis, flying * (1.25 + piece.order * .16));
      piece.node.quaternion.multiply(tumble);
      piece.node.visible = flying < .999;
    }
    const ink = onPlate ? THREE.MathUtils.smoothstep(plateLayout(piece, elapsed), .12, .68) : 1;
    if (piece.photo) piece.photo.material.opacity = piece.photoOpacity * ink;
    if (piece.ink) piece.ink.material.opacity = ink * textOpacity;
  }

  function drawSliver(now, elapsed, dt) {
    if (keepNavigation) {
      sliver.node.visible = false;
      sliverAmount = 0;
      return;
    }
    if (leavingHome || detailMorph) return;
    sliverAmount = phase === "out" ? THREE.MathUtils.lerp(sliverStart, 1, clamp((elapsed - .30) / .34))
      : phase === "in" ? sliverStart * (1 - clamp(elapsed / .25)) : paper ? 1 : 0;
    sliver.node.visible = sliverAmount > .01;
    sliver.node.scale.setScalar(1 - (1 - sliverAmount) ** 3);
    if (!sliver.node.visible) return;
    const hover = pointerPresent && (back.matches(":hover") || raycast.intersectObject(sliver.glass, false).length);
    sliverHover += ((hover ? 1 : 0) - sliverHover) * (1 - Math.exp(-dt * 11));
    sliver.node.position.copy(sliver.home);
    const settle = THREE.MathUtils.smoothstep(now - sliverResetAt, 0, .4);
    sliver.node.rotation.set(settle * (.08 + Math.sin(now * 2 * Math.PI) * .03 + .045 * sliverHover),
      settle * (-.16 + Math.sin(now * 5.7 + 1.2) * .038 + .14 * sliverHover), 0);
    positionBackLabel();
  }

  function positionBackLabel() {
    sliver.node.updateMatrixWorld();
    const [x, y] = screen(sliver.node.localToWorld(new THREE.Vector3(0, 0, 3)));
    back.style.setProperty("--back-x", `${x}px`);
    back.style.setProperty("--back-y", `${y}px`);
  }

  function drawScrollingGlass(scroll) {
    const visible = strips.some(({ piece }) => piece.node.visible)
      || storyCards.some(({ piece }) => piece.node.visible)
      || friendSheets.some(({ node }) => node.visible && node.layers.isEnabled(SCROLL_LAYER));
    if (!visible) {
      scrollGlass.hidden = true;
      return;
    }

    const surface = scrollGlass.parentElement;
    const left = surface.getBoundingClientRect().left;
    const top = paperRegion.getBoundingClientRect().top + paperRegion.clientTop;
    const viewWidth = Math.min(surface.clientWidth, width - left);
    const viewHeight = Math.min(paperRegion.clientHeight, height - top);
    scrollGlass.hidden = viewWidth <= 0 || viewHeight <= 0;
    if (scrollGlass.hidden) return;

    const dpr = renderer.getPixelRatio();
    const x = Math.round(left * dpr);
    const y = Math.round(top * dpr);
    const w = Math.min(Math.round(viewWidth * dpr), canvas.width - x);
    const h = Math.min(Math.round(viewHeight * dpr), canvas.height - y);
    if (scrollGlass.width !== w || scrollGlass.height !== h) {
      scrollGlass.width = w;
      scrollGlass.height = h;
    }
    scrollGlass.style.width = `${viewWidth}px`;
    scrollGlass.style.height = `${viewHeight}px`;
    // The sampled image and HTML advance by the same native scroll delta between renders.
    scrollGlass.style.transform = `translate3d(0, ${scroll}px, 0)`;
    camera.layers.set(SCROLL_LAYER);
    renderer.render(scene, camera);
    scrollGlassContext.globalCompositeOperation = "copy";
    scrollGlassContext.drawImage(canvas, x, y, w, h, 0, 0, w, h);
    camera.layers.set(0);
  }

  function renderFrame(detailOpen) {
    const foregroundNav = keepNavigation && stripView === "friend-links" && friendUniverse.usesUniverse() && navPiece.node.visible;
    const moving = transitionGlassContext && (detailMorph?.piece.node.visible ? detailMorph.piece : foregroundNav ? navPiece : undefined);
    const parked = !moving && detailOpen && sliver.node.visible && backGlassContext ? sliver : undefined;
    const foreground = moving ? [moving] : parked ? [parked] : [];
    if (moving === navPiece && focusedFriend) foreground.push(focusedFriend);
    transitionGlass?.toggleAttribute("hidden", !moving);
    transitionGlass?.toggleAttribute("data-friend-nav-layer", moving === navPiece);
    backGlass.hidden = !parked;
    if (!foreground.length) {
      renderer.render(scene, camera);
      return;
    }
    if (moving && (transitionGlass.width !== canvas.width || transitionGlass.height !== canvas.height)) {
      transitionGlass.width = canvas.width;
      transitionGlass.height = canvas.height;
    }
    const context = moving ? transitionGlassContext : backGlassContext;
    const bounds = moving ? foreground.map(transitionBounds) : [backGlassBounds];
    const left = Math.min(...bounds.map(box => box.left));
    const top = Math.min(...bounds.map(box => box.top));
    const w = Math.max(...bounds.map(box => box.left + box.width)) - left;
    const h = Math.max(...bounds.map(box => box.top + box.height)) - top;
    const dpr = renderer.getPixelRatio();
    const x = Math.round(left * dpr);
    const y = Math.round(top * dpr);
    const copyWidth = Math.round((left + w) * dpr) - x;
    const copyHeight = Math.round((top + h) * dpr) - y;
    const navOnTop = moving === navPiece && bounds.length > 1
      && bounds[0].top + bounds[0].height > bounds[1].top;
    // Render the selected piece with the same lighting and its own depth buffer.
    for (const piece of foreground) piece.node.traverse(object => object.layers.set(1));
    camera.layers.set(1);
    context.clearRect(0, 0, context.canvas.width, context.canvas.height);
    if (copyWidth > 0 && copyHeight > 0) {
      renderer.setScissor(x / dpr, (canvas.height - y - copyHeight) / dpr, copyWidth / dpr, copyHeight / dpr);
      renderer.setScissorTest(true);
      if (navOnTop) navPiece.node.traverse(object => object.layers.set(2));
      renderer.render(scene, camera);
      if (navOnTop) {
        navPiece.node.traverse(object => object.layers.set(1));
        focusedFriend.node.traverse(object => object.layers.set(2));
        renderer.autoClear = false;
        renderer.clearDepth();
        renderer.render(scene, camera);
        renderer.autoClear = true;
      }
      context.drawImage(canvas, x, y, copyWidth, copyHeight,
        moving ? x : 0, moving ? y : 0, moving ? copyWidth : backGlass.width, moving ? copyHeight : backGlass.height);
      renderer.setScissorTest(false);
    }
    camera.layers.set(0);
    renderer.render(scene, camera);
    for (const piece of foreground) piece.node.traverse(object => object.layers.set(0));
  }

  function tick(ms) {
    if (destroyed || document.hidden) return;
    const now = ms / 1000;
    const dt = Math.min(.032, Math.max(0, now - last));
    const elapsed = now - phaseAt;
    last = now;
    if (dirty) measure(now);
    const arriving = phase === "arrival";
    const arrivalFinished = arriving && elapsed >= arrivalDuration();
    const detailFinished = (phase === "in" || phase === "out") && elapsed >= detailLength;
    if (arrivalFinished || detailFinished) {
      const returning = phase === "in";
      finishDetailMorph(now);
      if (returning) {
        if (!touchLayout) restoredFaces = cells.map(piece => piece.facePoints);
        keepNavigation = false;
      }
      phase = "rest";
      restartIdle(now);
    }
    const idleHero = phase === "rest" && !paper && !leavingHome;
    const animateSeams = idleHero && !touchLayout;
    if (animateSeams) cutTime += dt * THREE.MathUtils.smoothstep(now - wakeAt, 0, .48);
    const friendDesktop = stripView === "friend-links" && friendUniverse.usesUniverse();
    friendUniverse.flushFrame(ms);
    const scroll = paperRegion.scrollTop;
    const fallingInfo = friendUniverse.getFallingInfo();
    const activeGroup = leavingHome ? undefined : fallingInfo
      ? fallingInfo.size ? infoStrips : undefined : friendDesktop
      ? paper && infoStrips[0]?.row.closest("[data-info-ready]") ? infoStrips : undefined
      : paper || phase === "in" ? stripGroups.get(stripView) : undefined;
    const stripsOpen = paper && Boolean(activeGroup);
    const storyOpen = !touchLayout && paper && !storyPanel.hidden && !leavingHome;
    if (activeGroup) updateStrips(activeGroup);
    const movingPointer = (idleHero || stripsOpen || storyOpen || (friendDesktop && paper)) && pointerPresent && !studioDialog.open;
    const wake = THREE.MathUtils.smoothstep(now - wakeAt, 0, .48);
    const blend = detailMorph && !detailMorph.opening ? 0 : 1 - Math.exp(-dt / .3);
    slab.rotation.y += (((movingPointer ? mouse.x * 7 * wake : 0) - 1.2) * RADIANS - slab.rotation.y) * blend;
    slab.rotation.x += (((movingPointer ? -mouse.y * 5.5 * wake : 0) + .8) * RADIANS - slab.rotation.x) * blend;
    scene.updateMatrixWorld(true);

    const showingFriends = fallingInfo || (friendDesktop && document.documentElement.hasAttribute("data-friend-view"));
    const floatingCards = showingFriends ? friendUniverse.getSheets() : [];
    stars.update(showingFriends
      ? friendUniverse.getAtmosphere() : null, width / height, renderer.getPixelRatio());
    const tiltList = friendDesktop && paper && movingPointer && touchPointer === undefined;
    friendPlane.rotation.set(
      spring(planePitch, tiltList ? -mouse.y * .065 : 0, dt),
      spring(planeYaw, tiltList ? mouse.x * .085 : 0, dt), 0,
    );
    friendPlane.updateMatrixWorld();
    drawFriendSheets(floatingCards, dt, tiltList, scroll, Boolean(fallingInfo));
    if (movingPointer && (touchPointer !== undefined || wake > .3)) {
      const detailPieces = storyOpen ? storyCards : stripsOpen ? activeGroup : undefined;
      const targets = detailPieces?.filter(({ piece }) => piece.node.visible).map(({ piece }) => piece.glass)
        ?? (friendDesktop ? [] : undefined);
      if (targets && keepNavigation) targets.unshift(navPiece.glass);
      pick(targets);
    }
    else {
      hovering = -1;
      if (pointerPresent) raycast.setFromCamera(mouse, camera);
    }
    hoverFade += ((movingPointer ? wake : 0) - hoverFade) * (1 - Math.exp(-dt * 7));
    glow.facetGlow.value = hoverFade;
    const plateMoving = (phase === "plate-out" && rebuilt < phaseAt + arrivalLength)
      || (phase === "arrival" && elapsed > ARRIVAL_CRACK + ARRIVAL_STAGGER);
    const geometryInterval = touchLayout ? 1 / 30 : FRAME;
    if (arrivalFinished || ((animateSeams || plateMoving) && now - rebuilt >= geometryInterval)) {
      rebuild(now);
      rebuilt = now - ((now - rebuilt) % geometryInterval);
    }
    if (inkDirty) {
      navPrint.draw();
      if (stripsOpen) for (const { print } of activeGroup) print.draw();
      inkDirty = false;
    }
    for (const piece of pieces) drawPiece(piece, dt, elapsed);
    drawSliver(now, elapsed, dt);
    scene.updateMatrixWorld(true);
    if (idleHero) {
      projectCopy(panel, panelBounds, slab, panelBounds.left - shellBounds.left - shellBounds.width / 2,
        shellBounds.top + shellBounds.height / 2 - panelBounds.top);
      cells.forEach(projectShard);
    }
    if (idleHero || keepNavigation || leavingHome) {
      projectCopy(nav, navBounds, navPiece.node, -navPiece.projectedCenter.x, navPiece.projectedCenter.y);
    }
    drawStrips(dt, activeGroup, fallingInfo, scroll);
    drawStory(dt, storyOpen, scroll);
    drawScrollingGlass(scroll);
    renderFrame((paper || phase === "in") && !keepNavigation && !leavingHome);
    if (arrivalFinished) {
      const complete = onArrivalComplete;
      onArrivalComplete = undefined;
      complete?.();
    }
    if (phase !== "ready") frame = requestAnimationFrame(tick);
  }

  const listeners = new AbortController();
  const { signal } = listeners;
  const stripResize = new ResizeObserver(() => { stripsDirty = true; });
  for (const { row } of strips) stripResize.observe(row);
  for (const { photo } of cells) {
    const map = photo.material.map;
    if (map.image.naturalWidth) map.needsUpdate = true;
  }
  function trackPointer(event) {
    pointerPresent = true;
    mouse.set(event.clientX / width * 2 - 1, 1 - event.clientY / height * 2);
  }
  function clearPointer() {
    pointerPresent = false;
    touchPointer = undefined;
  }
  window.addEventListener("pointerdown", event => {
    if (event.pointerType !== "touch" || !event.isPrimary || studioDialog.open) return;
    touchPointer = event.pointerId;
    trackPointer(event);
  }, { passive: true, signal });
  window.addEventListener("pointermove", event => {
    if (event.pointerType === "touch" && event.pointerId !== touchPointer) return;
    trackPointer(event);
  }, { passive: true, signal });
  function releaseTouch(event) {
    if (event.pointerId === touchPointer) clearPointer();
  }
  window.addEventListener("pointerup", releaseTouch, { passive: true, signal });
  window.addEventListener("pointercancel", releaseTouch, { passive: true, signal });
  document.addEventListener("pointerleave", clearPointer, { signal });
  window.addEventListener("blur", clearPointer, { signal });
  function layoutChanged() { dirty = true; }
  function printChanged() { inkDirty = true; }
  window.addEventListener("resize", layoutChanged, { signal });
  window.visualViewport?.addEventListener("resize", layoutChanged, { signal });
  window.addEventListener("scroll", layoutChanged, { passive: true, signal });
  shell.addEventListener("pointerover", printChanged, { signal });
  shell.addEventListener("pointerout", printChanged, { signal });
  shell.addEventListener("focusin", printChanged, { signal });
  shell.addEventListener("focusout", printChanged, { signal });
  paperRegion.addEventListener("pointerover", printChanged, { signal });
  paperRegion.addEventListener("pointerout", printChanged, { signal });
  paperRegion.addEventListener("focusin", printChanged, { signal });
  paperRegion.addEventListener("focusout", printChanged, { signal });
  document.addEventListener("visibilitychange", () => {
    cancelAnimationFrame(frame);
    if (!document.hidden && phase !== "ready") frame = requestAnimationFrame(tick);
  }, { signal });
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    onLoss();
  }, { once: true, signal });
  document.fonts.ready.then(() => { dirty = true; });
  tick(performance.now());

  function beginFlight(nextPhase) {
    const paused = phase === "ready";
    const now = performance.now() / 1000;
    flightStart = pieces.map(piece => flightProgress(piece, now - phaseAt));
    sliverStart = sliverAmount;
    onArrivalComplete = undefined;
    phase = nextPhase;
    phaseAt = now;
    if (paused) frame = requestAnimationFrame(tick);
  }

  return {
    detailFlightDuration: Math.round(detailLength * 1000),
    warmFriendEntrance,
    async prepareEntrance() {
      // Upload the first glass and ink buffers while the loading disc still covers the scene.
      if (phase !== "ready") return;
      // The frame loop skips hidden documents, but the first layout still has to be ready.
      if (dirty) measure(performance.now() / 1000);
      for (const piece of pieces) {
        moveBetweenPlateAndPanel(piece, 0);
        piece.node.visible = true;
        piece.ink.material.opacity = 0;
        if (piece.photo) piece.photo.material.opacity = 0;
      }
      await renderer.compileAsync(scene, camera);
      if (destroyed) return;
      renderer.render(scene, camera);
      navPiece.node.visible = false;
      renderer.render(scene, camera);
    },
    revealFromPlate(complete) {
      onArrivalComplete = complete;
      phase = "arrival";
      phaseAt = performance.now() / 1000;
      frame = requestAnimationFrame(tick);
    },
    setPaper(open, button, view) {
      finishDetailMorph(performance.now() / 1000);
      beginFlight(open ? "out" : "in");
      keepNavigation = view === "friend-links";
      stripView = view;
      stripsDirty = true;
      paper = open;
      const piece = cells.find(cell => cell.button === button);
      if (piece) startDetailMorph(piece, open);
      return Boolean(piece);
    },
    leaveForHome() {
      beginFlight("plate-out");
      leavingHome = true;
      return Math.ceil(arrivalLength * 1000);
    },
    restoreHero() {
      leavingHome = false;
      phase = "rest";
      dirty = true;
      restartIdle(performance.now() / 1000);
    },
    setMaterial(name, value) {
      if (name === "roughness") roughness = value;
      if (name === "iridescence") iridescence = value;
    },
    setTextOpacity(value) { textOpacity = value; },
    refreshLabels() { dirty = true; },
    refreshStripPrint(row) { dirtyStripPrints.add(row); },
    refreshFriendRows() {
      for (const { row, piece } of stripGroups.get("friend-links")) {
        stripResize.unobserve(row);
        piece.node.removeFromParent();
        piece.ink.material.map.dispose();
        for (const mesh of piece.node.children) {
          mesh.geometry.dispose();
          mesh.material.dispose();
        }
      }
      for (const copies of friendPrints.values()) {
        for (const copy of copies) copy?.texture.dispose();
      }
      friendPrints.clear();
      const group = stripRows.get("friend-links").map(createStrip);
      stripGroups.set("friend-links", group);
      strips = [...stripGroups.values()].flat().concat(infoStrips);
      for (const { row } of group) stripResize.observe(row);
      stripsDirty = true;
    },
    destroy() {
      destroyed = true;
      listeners.abort();
      stripResize.disconnect();
      cancelAnimationFrame(frame);
      const geometries = new Set();
      for (const piece of [...pieces, sliver, ...friendSheets, ...[...strips, ...storyCards, ...storyAccents].map(item => item.piece)]) {
        for (const mesh of piece.node.children) {
          geometries.add(mesh.geometry);
          mesh.material.dispose();
        }
        piece.photo?.material.map.dispose();
        piece.ink?.material.map.dispose();
        piece.button?.removeAttribute("style");
      }
      geometries.add(cornerTemplate.glass.geometry);
      geometries.add(cornerTemplate.rim.geometry);
      for (const geometry of geometries) geometry.dispose();
      environment.dispose();
      for (const copies of friendPrints.values()) for (const copy of copies) copy?.texture.dispose();
      friendArrow.dispose();
      stars.dispose();
      billboards.dispose();
      renderer.dispose();
      nav.style.transform = panel.style.transform = "";
      for (const { row } of strips) {
        row.style.removeProperty("transform");
        row.style.removeProperty("--friend-row-projection");
        row.style.removeProperty("--friend-row-order");
      }
      for (const { card } of storyCards) {
        card.removeAttribute("data-physical");
        card.style.removeProperty("transform");
      }
      backGlass.hidden = true;
      scrollGlass.hidden = true;
      scrollGlass.width = scrollGlass.height = 1;
      transitionGlass?.setAttribute("hidden", "");
      back.style.removeProperty("--back-x");
      back.style.removeProperty("--back-y");
      delete back.dataset.morphReady;
    },
  };
}

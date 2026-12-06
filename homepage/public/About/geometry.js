const LANDMARKS = {
  tl: [0, 0], tr: [1, 0], br: [1, 1], bl: [0, 1],
  ab: [.22, 0], bc: [.515, 0], ce: [.84, 0],
  ad: [.34, 1], de: [.865, 1],
  j0: [.385, .72], j1: [.48, .62], j2: [.716, .49],
};
const PORTRAIT_LANDMARKS = {
  ...LANDMARKS,
  ab: [.24, 0], bc: [.52, 0], ce: [.81, 0], de: [.82, 1],
  j0: [.36, .74], j1: [.49, .66], j2: [.72, .55],
};
const CELLS = [
  ["tl", "ab", "j0", "ad", "bl"],
  ["ab", "bc", "j1", "j0"],
  ["bc", "ce", "j2", "j1"],
  ["j0", "j1", "j2", "de", "ad"],
  ["ce", "tr", "br", "de", "j2"],
];
const movingKeys = ["ab", "bc", "ce", "ad", "de", "j0", "j1", "j2"];
export const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));

export function liveCells(width, height, transpose, seconds, pointer, influence) {
  const landmarks = transpose ? PORTRAIT_LANDMARKS : LANDMARKS;
  const points = Object.fromEntries(Object.entries(landmarks).map(([key, point]) => [key, [...point]]));
  movingKeys.forEach((key, i) => {
    if (seconds === null) return;
    const p = points[key];
    const isJunction = key[0] === "j";
    p[0] += .03 * Math.sin(seconds * 2 * Math.PI / (11 + i * 1.12) + i * 1.76);
    if (isJunction) p[1] += .05 * Math.sin(seconds * 2 * Math.PI / (19 - i * .67) + i * 2.24);
    const dx = p[0] - (transpose ? pointer[1] : pointer[0]);
    const dy = p[1] - (transpose ? pointer[0] : pointer[1]);
    const distance = Math.hypot(dx, dy);
    if (distance > .001 && distance < .6) {
      const push = influence * .05 * (1 - distance / .6) ** 2 / distance;
      p[0] += dx * push;
      if (isJunction) p[1] += dy * push;
    }
  });
  return CELLS.map(cell => cell.map(key => {
    const [x, y] = points[key];
    return transpose ? [y * width, x * height] : [x * width, y * height];
  }));
}

const diskEdges = Array.from({ length: 40 }, (_, i) => {
  const angle = i * 2 * Math.PI / 40;
  return [Math.cos(angle), Math.sin(angle)];
});

export function clipCellToDisk(points, width, height, amount) {
  if (amount >= 1) return points;
  const radius = .5 + .22 * amount;
  let clipped = points.map(([x, y]) => [x / width - .5, y / height - .5]);
  for (let i = 0; i < diskEdges.length && clipped.length; i++) {
    const [ax, ay] = diskEdges[i].map(value => value * radius);
    const [bx, by] = diskEdges[(i + 1) % diskEdges.length].map(value => value * radius);
    const side = ([x, y]) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    const input = clipped;
    clipped = [];
    let previous = input.at(-1);
    let previousSide = side(previous);
    for (const point of input) {
      const currentSide = side(point);
      if ((currentSide >= 0) !== (previousSide >= 0)) {
        const t = previousSide / (previousSide - currentSide);
        clipped.push(previous.map((v, axis) => v + (point[axis] - v) * t));
      }
      if (currentSide >= 0) clipped.push(point);
      previous = point;
      previousSide = currentSide;
    }
  }
  return clipped.filter(([x, y], i) => {
    const next = clipped[(i + 1) % clipped.length];
    return Math.hypot(x - next[0], y - next[1]) > .0002;
  }).map(([x, y]) => [(x + .5) * width, (y + .5) * height]);
}

export function insetPolygon(points, margin) {
  const count = points.length;
  const winding = Math.sign(points.reduce((area, [x, y], i) => {
    const next = points[(i + 1) % count];
    return area + x * next[1] - y * next[0];
  }, 0));
  function inward(a, b) {
    const length = Math.hypot(b[1] - a[1], b[0] - a[0]);
    return [(a[1] - b[1]) * winding / length, (b[0] - a[0]) * winding / length];
  }
  return points.map(([x, y], i) => {
    const a = inward(points[(i + count - 1) % count], points[i]);
    const b = inward(points[i], points[(i + 1) % count]);
    const distance = margin / Math.max(.24, 1 + a[0] * b[0] + a[1] * b[1]);
    return [x + (a[0] + b[0]) * distance, y + (a[1] + b[1]) * distance];
  });
}

export function centerOf(points) {
  return points.reduce(([x, y], point) => [x + point[0] / points.length, y + point[1] / points.length], [0, 0]);
}

// Pair consecutive corners with one triangle vertex, preserving the perimeter winding.
export function groupTriangleCorners(polygon, triangle) {
  const winding = points => Math.sign(points.reduce((area, [x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length];
    return area + x * ny - y * nx;
  }, 0));
  const vertices = winding(polygon) === winding(triangle) ? triangle : [...triangle].reverse();
  function normalized(points) {
    const [cx, cy] = centerOf(points);
    const radius = Math.max(...points.map(([x, y]) => Math.hypot(x - cx, y - cy)));
    return points.map(([x, y]) => [(x - cx) / radius, (y - cy) / radius]);
  }
  const source = normalized(polygon);
  const target = normalized(vertices);
  let best;
  let bestCost = Infinity;
  for (let start = 0; start < polygon.length; start++) {
    const ordered = polygon.map((_, i) => (start + i) % polygon.length);
    for (let first = 1; first < polygon.length - 1; first++) {
      for (let second = first + 1; second < polygon.length; second++) {
        const groups = [ordered.slice(0, first), ordered.slice(first, second), ordered.slice(second)];
        let cost = 0;
        groups.forEach((indices, group) => {
          const [tx, ty] = target[group];
          for (const i of indices) {
            const [x, y] = source[i];
            cost += (x - tx) ** 2 + (y - ty) ** 2;
          }
        });
        if (cost < bestCost) {
          bestCost = cost;
          best = groups;
        }
      }
    }
  }
  return best.map((indices, i) => {
    const corners = indices.map(index => polygon[index]);
    return { corners, center: centerOf(corners), vertex: vertices[i] };
  });
}

export function interpolateTriangleCorners(groups, amount) {
  // Finish grouping before landing, so the last stretch already has three corners.
  const merge = clamp((amount - .16) / .70);
  const spread = 1 - merge * merge * (3 - 2 * merge);
  return groups.flatMap(({ corners, center, vertex }) => {
    const x = center[0] + (vertex[0] - center[0]) * amount;
    const y = center[1] + (vertex[1] - center[1]) * amount;
    const radius = Math.max(...corners.map(point => Math.hypot(point[0] - center[0], point[1] - center[1])));
    if (radius * spread < .65) return [[x, y]];
    return corners.map(point => [x + (point[0] - center[0]) * spread, y + (point[1] - center[1]) * spread]);
  });
}

// Map a local CSS rectangle to the four projected corners of the glass.
export function homography(corners, width, height) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = corners;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(det) < .001) return "";
  const g = (dx3 * dy2 - dx2 * dy3) / det;
  const h = (dx1 * dy3 - dx3 * dy1) / det;
  return `matrix3d(${[
    (x1 - x0 + g * x1) / width, (y1 - y0 + g * y1) / width, 0, g / width,
    (x3 - x0 + h * x3) / height, (y3 - y0 + h * y3) / height, 0, h / height,
    0, 0, 1, 0, x0, y0, 0, 1,
  ].map(value => value.toFixed(7)).join(",")})`;
}

export function easeOutBack(t) {
  return 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2;
}

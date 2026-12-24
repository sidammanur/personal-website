/**
 * A small modelling kit: every part is a stack of extruded outlines, drawn with flat shading.
 * Pure functions, no DOM.
 */

const TAU = Math.PI * 2;

/* ---- outlines ---- */

/** @param {number} width @param {number} height @param {number} radius @param {number} [steps] per corner @returns {XY[]} */
export function roundedBox(width, height, radius, steps = 4) {
  const x = width / 2 - radius;
  const y = height / 2 - radius;
  /** @type {XY[]} */
  const points = [];
  for (const [cx, cy, start] of [[x, -y, -90], [x, y, 0], [-x, y, 90], [-x, -y, 180]]) {
    for (let i = 0; i <= steps; i++) {
      const angle = ((start + (90 * i) / steps) * Math.PI) / 180;
      points.push([cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)]);
    }
  }
  return points;
}

/** @param {number} radius @param {number} [sides] @returns {XY[]} */
export const circle = (radius, sides = 22) => Array.from({ length: sides }, (_, i) => {
  const angle = (i / sides) * TAU;
  return [radius * Math.cos(angle), radius * Math.sin(angle)];
});

/** @param {XY[]} outline @param {number} x @param {number} y @returns {XY[]} */
export const moved = (outline, x, y) => outline.map(([px, py]) => [px + x, py + y]);

/** A smooth closed curve through the points (Catmull-Rom). @param {XY[]} points @param {number} [steps] @returns {XY[]} */
export function smooth(points, steps = 5) {
  const count = points.length;
  /** @type {XY[]} */
  const out = [];
  for (let i = 0; i < count; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map((offset) => points[(i + offset + count) % count]);
    for (let step = 0; step < steps; step++) {
      const t = step / steps;
      const along = (axis) => 0.5 * (2 * b[axis] + (c[axis] - a[axis]) * t
        + (2 * a[axis] - 5 * b[axis] + 4 * c[axis] - d[axis]) * t ** 2
        + (3 * b[axis] - a[axis] - 3 * c[axis] + d[axis]) * t ** 3);
      out.push([along(0), along(1)]);
    }
  }
  return out;
}

/** Keep the part of an outline where `keep` is positive. @param {XY[]} outline @param {(p: XY) => number} keep @returns {XY[]} */
export function clip(outline, keep) {
  /** @type {XY[]} */
  const out = [];
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    const u = keep(a);
    const v = keep(b);
    if (u >= 0) out.push(a);
    if (u >= 0 !== v >= 0) {
      const t = u / (u - v);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  });
  return out;
}

/**
 * @param {XY[]} outline @param {number} z @param {number} height @param {string} color
 * @param {number} [bottomScale] @param {number} [topScale] @param {XY} [centre] what the scales shrink towards
 * @returns {Solid}
 */
export const extrude = (outline, z, height, color, bottomScale = 1, topScale = 1, centre = [0, 0]) => (
  { outline, z, height, color, bottomScale, topScale, centre });

/* ---- projection ---- */

/** The view looks down from 30 degrees above the horizon. */
const DEPTH_TO_SCREEN = 0.5;
const HEIGHT_TO_SCREEN = 0.866;

/**
 * Model to screen. The last two values are how near the point is and how high.
 * With `alongX`, outlines are extruded sideways instead of upwards.
 * @returns {Projected}
 */
function project(a, b, c, cos, sin, alongX) {
  const [x, y, z] = alongX ? [c, a, b] : [a, b, c];
  const depth = x * sin + y * cos;
  return [x * cos - y * sin, depth * DEPTH_TO_SCREEN - z * HEIGHT_TO_SCREEN, depth, z];
}

/** Twice the area on screen: positive when the face points at the viewer. @param {Projected[]} points */
export function signedArea(points) {
  let sum = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    sum += p[0] * q[1] - q[0] * p[1];
  });
  return sum;
}

const LIGHT = [-0.42, 0.3, 0.86];

/** Brightness from the angle between the face and the light. */
function shade(points) {
  const edge = (to) => [0, 2, 3].map((axis) => points[to][axis] - points[0][axis]);
  const third = Math.max(1, Math.floor(points.length / 3));
  const u = edge(third);
  const v = edge(Math.min(points.length - 1, 2 * third));
  const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const length = Math.hypot(...normal) || 1;
  const facing = normal.reduce((sum, n, i) => sum + n * LIGHT[i], 0) / length;
  return 0.52 + 0.55 * Math.max(0, facing);
}

const scaled = ({ outline, centre: [cx, cy] }, scale, shift = 0) => outline.map(([x, y]) => [cx + (x - cx) * scale, cy + (y - cy) * scale + shift]);

/** A coil, as short pieces of ribbon. Its far side shows through the gaps, so that's kept too, darker and first. */
function coilFaces(solid, turns, offset, project) {
  const ribbon = 0.09;
  const count = solid.outline.length;
  /** @type {Face[]} */
  const far = [];
  /** @type {Face[]} */
  const near = [];
  const climb = (solid.height - ribbon) / (turns * count);
  for (let i = 0; i < turns * count; i++) {
    const corner = (step, up) => project(...solid.outline[step % count], solid.z + offset + step * climb + up);
    const points = [corner(i, 0), corner(i + 1, 0), corner(i + 1, ribbon), corner(i, ribbon)];
    const area = signedArea(points);
    if (area > 1e-6) near.push({ points, light: shade(points) * 1.15, side: 0 });
    if (area < -1e-6) far.push({ points: points.reverse(), light: 0.45, side: 0 });
  }
  return [...far, ...near];
}

/** The faces of one solid that point at the viewer, far to near. @param {Placed} placed @param {number} yaw @param {boolean} alongX @returns {Face[]} */
export function buildFaces({ solid, offset, shift }, yaw, alongX) {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  if (solid.turns) return coilFaces(solid, solid.turns, offset, (x, y, z) => project(x, y, z, cos, sin, alongX));
  const ring = (scale, z) => scaled(solid, scale, shift).map(([x, y]) => project(x, y, z, cos, sin, alongX));
  const bottom = ring(solid.bottomScale, solid.z + offset);
  const top = ring(solid.topScale, solid.z + offset + solid.height);
  /** @type {Face[]} */
  const faces = [];
  const add = (points, side) => { if (signedArea(points) > 1e-6) faces.push({ points, light: shade(points), side }); };
  bottom.forEach((_, i) => {
    const next = (i + 1) % bottom.length;
    add([bottom[i], bottom[next], top[next], top[i]], i);
  });
  const nearness = (face) => face.points.reduce((sum, p) => sum + p[2], 0) / face.points.length;
  faces.sort((a, b) => nearness(a) - nearness(b));
  add([...bottom].reverse(), 4);
  add(top, 5);
  return faces;
}

/* ---- paint order ---- */

/** A solid's extent along the model's x, y and z. @param {Placed} placed @param {boolean} alongX */
function extent({ solid, offset, shift }, alongX) {
  const scale = Math.max(solid.bottomScale, solid.topScale);
  const points = scaled(solid, scale, shift);
  const range = (axis) => [Math.min(...points.map((p) => p[axis])), Math.max(...points.map((p) => p[axis]))];
  const rise = [solid.z + offset, solid.z + offset + solid.height];
  return alongX ? [rise, range(0), range(1)] : [range(0), range(1), rise];
}

const TOUCHING = 1e-6;

/**
 * Far to near. If two solids are apart along x, y or z, the one on the viewer's side of the gap goes later.
 * That's exact for boxes, where comparing the distance to each middle isn't: a space bar's middle can be
 * further away than a key that sits behind one of its ends.
 * @template {Placed} T @param {T[]} items @param {number} yaw @param {boolean} alongX @returns {T[]}
 */
export function paintOrder(items, yaw, alongX) {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const extents = items.map((item) => extent(item, alongX));
  const middle = extents.map(([x, y]) => ((x[0] + x[1]) * sin + (y[0] + y[1]) * cos) / 2);
  const towardsViewer = [sin, cos, 1];

  /** Negative when a goes first, positive when b does, 0 when it doesn't matter. */
  const compare = (a, b) => {
    /** @type {number[]} */
    const orders = [];
    for (const axis of [2, 1, 0]) {
      const direction = Math.abs(towardsViewer[axis]) < TOUCHING ? 0 : Math.sign(towardsViewer[axis]);
      if (extents[a][axis][1] <= extents[b][axis][0] + TOUCHING) orders.push(-direction);
      else if (extents[b][axis][1] <= extents[a][axis][0] + TOUCHING) orders.push(direction);
    }
    // If two gaps disagree, neither solid can cover the other. Picking one anyway can send the order in circles.
    if (orders.length) return orders.every((order) => order === orders[0]) ? orders[0] : 0;
    if (items[a].insideNext !== items[b].insideNext) return items[a].insideNext ? -1 : 1;
    return middle[a] - middle[b];
  };

  // Paint anything with nothing left behind it, furthest first.
  const behind = items.map(() => 0);
  const inFront = items.map(() => /** @type {number[]} */ ([]));
  for (let a = 0; a < items.length; a++) {
    for (let b = 0; b < a; b++) {
      const order = compare(a, b);
      if (order < 0) { inFront[a].push(b); behind[b]++; }
      if (order > 0) { inFront[b].push(a); behind[a]++; }
    }
  }
  const waiting = new Set(items.keys());
  /** @type {T[]} */
  const painted = [];
  while (waiting.size) {
    let next = -1;
    for (const i of waiting) {
      if (next < 0 || behind[i] < behind[next] || (behind[i] === behind[next] && middle[i] < middle[next])) next = i;
    }
    waiting.delete(next);
    painted.push(items[next]);
    for (const i of inFront[next]) behind[i]--;
  }
  return painted;
}

/** Orders only change when the view passes a quarter turn, so keep them. @type {WeakMap<ModelPart, Map<string, Placed[]>>} */
const orders = new WeakMap();

function orderWithin(part, index, yaw) {
  const cached = orders.get(part) ?? new Map();
  orders.set(part, cached);
  const key = `${Math.sign(Math.cos(yaw))},${Math.sign(Math.sin(yaw))}`;
  if (!cached.has(key)) {
    const items = part.solids.map((solid) => ({ solid, part: index, offset: 0 }));
    const isEdges = (item) => item.solid.look === 'edges';
    cached.set(key, [...paintOrder(items.filter((item) => !isEdges(item)), yaw, false), ...items.filter(isEdges)]);
  }
  return /** @type {Placed[]} */ (cached.get(key));
}

/** How far a solid has moved. @param {ModelPart} part @param {Solid} solid @param {number} apart */
export function liftOf(part, solid, apart) {
  const [from, to] = solid.during ?? [0, 1];
  return (solid.lift ?? part.lift) * Math.max(0, Math.min(1, (apart - from) / (to - from)));
}

/**
 * Everything to draw, far to near.
 * @param {Model} model @param {number} yaw @param {number} apart 0 is assembled, 1 is fully apart
 * @returns {{ part: number, solid: Solid, faces: Face[] }[]}
 */
export function arrange(model, yaw, apart) {
  const alongX = Boolean(model.alongX);
  /** @type {Placed[]} */
  let placed;
  if (alongX) {
    placed = paintOrder(model.parts.flatMap((part, index) => part.solids.map((solid) => (
      { solid, part: index, offset: liftOf(part, solid, apart), insideNext: part.insideNext }))), yaw, true);
  } else {
    // These are stacks, so the parts only need to go from the bottom up.
    const layers = model.parts.map((part, index) => orderWithin(part, index, yaw).map((item) => (
      { ...item, offset: liftOf(part, item.solid, apart), shift: (item.solid.spread ?? 0) * apart })));
    // Something on both sides of the next part has one piece behind it and one in front, so they're sorted together.
    model.parts.forEach((part, index) => {
      if (part.besideNext) layers.splice(index, 2, [], paintOrder([...layers[index], ...layers[index + 1]], yaw, false));
    });
    placed = (model.topDown ? layers.reverse() : layers).flat();
  }
  return placed.map((item) => ({ part: item.part, solid: item.solid, faces: buildFaces(item, yaw, alongX) }));
}

/** Screen bounds before scaling. @param {ReturnType<typeof arrange>} items */
export function boundsOf(items) {
  const bounds = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const { faces } of items) {
    for (const { points } of faces) {
      for (const [x, y] of points) {
        if (x < bounds.left) bounds.left = x;
        if (x > bounds.right) bounds.right = x;
        if (y < bounds.top) bounds.top = y;
        if (y > bounds.bottom) bounds.bottom = y;
      }
    }
  }
  return bounds;
}

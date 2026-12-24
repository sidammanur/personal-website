/**
 * The frame field: every spot has four directions, a quarter turn apart.
 * Pure functions, no DOM. Distances are in CSS pixels.
 */

const QUARTER = Math.PI / 2;
const BASE_ANGLE = 0.16;

/** Starting points, as fractions of the section. */
export const START_WIDE = [{ k: 1, x: 0.5, y: 0.34 }, { k: -1, x: 0.72, y: 0.24 }, { k: -1, x: 0.61, y: 0.74 }, { k: 1, x: 0.86, y: 0.62 }];
export const START_TALL = [{ k: 1, x: 0.2, y: 0.73 }, { k: -1, x: 0.64, y: 0.68 }, { k: -1, x: 0.36, y: 0.91 }, { k: 1, x: 0.82, y: 0.87 }];

/** @param {FieldPoint[]} points @param {number} width @param {number} height @returns {FieldPoint[]} */
export const toPixels = (points, width, height) => points.map((p) => ({ k: p.k, x: p.x * width, y: p.y * height }));

/** @param {FieldPoint[]} points @param {number} width @param {number} height @returns {FieldPoint[]} */
export const toFractions = (points, width, height) => points.map((p) => ({ k: p.k, x: p.x / width, y: p.y / height }));

/** One of the field's four directions at a spot. @param {FieldPoint[]} points @param {number} x @param {number} y */
export function fieldAngle(points, x, y) {
  let angle = BASE_ANGLE;
  for (const p of points) angle += (p.k / 4) * Math.atan2(y - p.y, x - p.x);
  return angle;
}

/** Of the four directions in `angle`, the one closest to `heading`. */
const closestDirection = (angle, heading) => angle + Math.round((heading - angle) / QUARTER) * QUARTER;

/**
 * The directions of the 4 - k heavy lines that leave a point.
 *
 * Right next to the point, the other points add a constant c, so the field at bearing f is c + (k/4) f.
 * A line leaves straight along f when the field there is f, give or take m quarter turns:
 * f = c + (k/4) f + m (pi/2), which gives f = (c + m pi/2) / (1 - k/4).
 *
 * @param {FieldPoint[]} points @param {number} index @returns {number[]}
 */
export function heavyDirections(points, index) {
  const { k, x, y } = points[index];
  const constant = fieldAngle(points.filter((_, i) => i !== index), x, y);
  const directions = [];
  for (let m = -12; m <= 12; m++) {
    const f = (constant + m * QUARTER) / (1 - k / 4);
    if (f > -Math.PI && f <= Math.PI) directions.push(f);
  }
  return directions;
}

/* ---- streamlines ---- */

const STEP = 5;
const HEAVY_START = 8;
const HEAVY_STEPS = 1200;
const THIN_STEPS = 700;
const POINT_RADIUS = 7;
/** A heavy line that goes under a point's dot ends there. Slipping past, it would run beside that point's own line. */
const DOT_RADIUS = 16;
/** Lines count as going the same way when |cos| of the angle between them is above this. */
const SAME_WAY = 0.72;
/** A line ignores its own last few samples when it checks for crowding. */
const OWN_TAIL = 24;

/** Samples hashed into square cells, so a spacing check only looks at nearby ones. */
class SampleGrid {
  constructor(width, cellSize) {
    this.cellSize = cellSize;
    this.columns = Math.ceil(width / cellSize) + 3;
    /** @type {Map<number, number[]>} flat runs of x, y, angle, line, index */
    this.cells = new Map();
  }

  cellAt(x, y) {
    return (Math.floor(y / this.cellSize) + 1) * this.columns + Math.floor(x / this.cellSize) + 1;
  }

  add(x, y, angle, line, index) {
    const cell = this.cellAt(x, y);
    const samples = this.cells.get(cell);
    if (samples) samples.push(x, y, angle, line, index);
    else this.cells.set(cell, [x, y, angle, line, index]);
  }

  /**
   * Is another line within `distance`, going the same way? With `ownOnly`, just look for the line itself.
   */
  crowded(x, y, angle, distance, line, index, ownOnly = false) {
    const cell = this.cellAt(x, y);
    for (let row = -1; row <= 1; row++) {
      for (let column = -1; column <= 1; column++) {
        const samples = this.cells.get(cell + row * this.columns + column);
        if (!samples) continue;
        for (let n = 0; n < samples.length; n += 5) {
          const own = samples[n + 3] === line;
          if (own ? Math.abs(samples[n + 4] - index) < OWN_TAIL : ownOnly) continue;
          const dx = samples[n] - x;
          const dy = samples[n + 1] - y;
          if (dx * dx + dy * dy > distance * distance) continue;
          if (Math.abs(Math.cos(samples[n + 2] - angle)) > SAME_WAY) return true;
        }
      }
    }
    return false;
  }
}

/**
 * Heavy lines from each point, then evenly spaced thin lines everywhere else.
 * @param {{ width: number, height: number, points: FieldPoint[], text: TextCorner | null, gap: number }} options
 * @returns {{ heavy: FieldSample[][], thin: FieldSample[][] }}
 */
export function traceField({ width, height, points, text, gap }) {
  const grid = new SampleGrid(width, gap);
  let nextLine = 0;

  const inside = (x, y) => x >= -4 && y >= -4 && x <= width + 4 && y <= height + 4
    && !(text && x < text.right && y < text.bottom);
  const pointAt = (x, y, radius) => points.find((p) => (p.x - x) ** 2 + (p.y - y) ** 2 < radius ** 2);

  /** Follow the field from a spot. `side` is +1 or -1, so both halves of a thin line share one numbering. */
  const follow = (x, y, angle, line, side, steps, distance, heavy) => {
    /** @type {FieldSample[]} */
    const samples = [];
    for (let i = 1; i < steps; i++) {
      // Midpoint rule: look half a step ahead, then take the whole step in that direction.
      const here = closestDirection(fieldAngle(points, x, y), angle);
      angle = closestDirection(fieldAngle(points, x + Math.cos(here) * STEP / 2, y + Math.sin(here) * STEP / 2), here);
      x += Math.cos(angle) * STEP;
      y += Math.sin(angle) * STEP;
      if (!inside(x, y)) break;
      const reached = i > 4 && pointAt(x, y, heavy ? DOT_RADIUS : POINT_RADIUS);
      if (reached) {
        if (heavy) samples.push([reached.x, reached.y, angle]);
        break;
      }
      // Heavy lines may run close to each other. Stopping one there would leave a stub in open space.
      if (grid.crowded(x, y, angle, distance, line, i * side, heavy)) break;
      grid.add(x, y, angle, line, i * side);
      samples.push([x, y, angle]);
    }
    return samples;
  };

  /** @type {FieldSample[][]} */
  const heavy = [];
  /** Where each heavy line that joins two points ends up. @type {{ from: number, to: number, middle: FieldSample }[]} */
  const joins = [];
  points.forEach((p, index) => {
    for (const direction of heavyDirections(points, index)) {
      const x = p.x + Math.cos(direction) * HEAVY_START;
      const y = p.y + Math.sin(direction) * HEAVY_START;
      const samples = follow(x, y, direction, nextLine++, 1, HEAVY_STEPS, gap * 0.25, true);
      if (samples.length <= 2) continue;
      const [endX, endY] = samples[samples.length - 1];
      const to = points.findIndex((q) => q.x === endX && q.y === endY);
      const middle = samples[samples.length >> 1];
      // Both ends of a join draw it. Keep the first, or they show as a double line.
      if (joins.some((j) => j.from === to && j.to === index && Math.hypot(j.middle[0] - middle[0], j.middle[1] - middle[1]) < gap)) continue;
      if (to >= 0) joins.push({ from: index, to, middle });
      heavy.push(samples);
    }
  });

  /** @type {FieldSample[][]} */
  const thin = [];
  const grow = (x, y, angle) => {
    if (!inside(x, y) || grid.crowded(x, y, angle, gap * 0.93, -1, 0)) return;
    const line = nextLine++;
    grid.add(x, y, angle, line, 0);
    const ahead = follow(x, y, angle, line, 1, THIN_STEPS, gap * 0.52, false);
    const behind = follow(x, y, angle + Math.PI, line, -1, THIN_STEPS, gap * 0.52, false);
    /** @type {FieldSample[]} */
    const samples = [...behind.reverse(), [x, y, angle], ...ahead];
    if (samples.length > 5) thin.push(samples);
  };

  // Try a new line one gap to each side of every line so far, and one across it.
  const seedAlong = (line) => {
    for (let i = 0; i < line.length; i += 3) {
      const [x, y, angle] = line[i];
      const sideX = Math.sin(angle) * gap;
      const sideY = Math.cos(angle) * gap;
      grow(x - sideX, y + sideY, angle);
      grow(x + sideX, y - sideY, angle);
      grow(x, y, angle + QUARTER);
    }
  };
  heavy.forEach(seedAlong);
  for (let n = 0; n < thin.length; n++) seedAlong(thin[n]);
  // Then fill any part those didn't reach.
  for (let y = gap; y < height; y += gap * 2) {
    for (let x = gap; x < width; x += gap * 2) {
      const angle = fieldAngle(points, x, y);
      grow(x, y, angle);
      grow(x, y, angle + QUARTER);
    }
  }
  return { heavy, thin };
}

/* ---- bending energy ---- */

const DISC_RADIUS = 16;
const DISTANCE_FLOOR = 20;

/**
 * The integral of the squared angle gradient, with a small disc cut out around each point.
 * Each point's own term is k^2 ln(1/disc), and each pair adds 2 k_i k_j ln(1/distance).
 * It is finite because the signs add up to zero. Opposite points attract and like points repel.
 * @param {FieldPoint[]} points
 */
export function bendingEnergy(points) {
  let sum = -points.length * Math.log(DISC_RADIUS);
  forEachPair(points, (a, b) => {
    sum -= 2 * a.k * b.k * Math.log(Math.max(DISTANCE_FLOOR, Math.hypot(a.x - b.x, a.y - b.y)));
  });
  return Math.max(0, (sum * Math.PI) / 8);
}

function forEachPair(points, visit) {
  for (let i = 0; i < points.length; i++) for (let j = 0; j < i; j++) visit(points[i], points[j]);
}

/** @param {FieldPoint[]} points */
export function closestPair(points) {
  let closest = Infinity;
  forEachPair(points, (a, b) => { closest = Math.min(closest, Math.hypot(a.x - b.x, a.y - b.y)); });
  return closest;
}

/* ---- where points may go ---- */

const EDGE = 40;
const BESIDE_TEXT = 40;
const BELOW_TEXT = 60;

/**
 * The nearest allowed spot: off the edges and out of the text.
 * @param {FieldPoint} point @param {FieldArea} area @returns {FieldPoint}
 */
export function clampPoint(point, { width, height, text }) {
  let x = Math.max(EDGE, Math.min(width - EDGE, point.x));
  let y = Math.max(EDGE, Math.min(height - EDGE, point.y));
  if (text) {
    const left = text.right + BESIDE_TEXT;
    const top = text.bottom + BELOW_TEXT;
    if (x < left && y < top) {
      const roomBeside = left <= width - EDGE;
      if (roomBeside && left - x < top - y) x = left;
      else y = Math.min(top, height - EDGE);
    }
  }
  return { k: point.k, x, y };
}

/* ---- the optimizer ---- */

const MAX_STEPS = 420;
const LONGEST_MOVE = 7;
const LARGEST_RATE = 1100;
const QUIET_CHANGE = 0.0015;
const QUIET_STEPS = 12;

/** Push apart any two points closer than the minimum distance. */
function separate(points, minDistance) {
  forEachPair(points, (a, b) => {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const distance = Math.hypot(dx, dy) || 1;
    if (distance >= minDistance) return;
    const push = (minDistance - distance) / 2 / distance;
    a.x += dx * push;
    a.y += dy * push;
    b.x -= dx * push;
    b.y -= dy * push;
  });
}

/** Move points to somewhere they're allowed to be. */
function settle(points, area) {
  let settled = points.map((p) => ({ ...p }));
  // Each fix can undo the other near an edge, so alternate until both hold.
  for (let round = 0; round < 40; round++) {
    for (let i = 0; i < 6; i++) separate(settled, area.minDistance);
    settled = settled.map((p) => clampPoint(p, area));
    if (closestPair(settled) >= area.minDistance - 0.5) break;
  }
  return settled;
}

/** The downhill direction of the energy for each point, up to a constant. */
function downhill(points) {
  return points.map((p) => {
    let x = 0;
    let y = 0;
    for (const other of points) {
      if (other === p) continue;
      const dx = p.x - other.x;
      const dy = p.y - other.y;
      const pull = (p.k * other.k) / (dx * dx + dy * dy + 1);
      x += pull * dx;
      y += pull * dy;
    }
    return { x, y };
  });
}

/**
 * Gradient descent, one step per call so it can be animated.
 * @param {FieldPoint[]} start @param {FieldArea} area
 * @returns {{ points: FieldPoint[], step: () => boolean }} step returns false once it has settled
 */
export function createOptimizer(start, area) {
  let quiet = 0;
  let steps = 0;
  const run = {
    points: start.map((p) => ({ ...p })),
    step() {
      const before = bendingEnergy(run.points);
      const force = downhill(run.points);
      const strongest = Math.max(...force.map((f) => Math.hypot(f.x, f.y))) || 1;
      const rate = Math.min(LARGEST_RATE, LONGEST_MOVE / strongest);
      run.points = settle(run.points.map((p, i) => ({ k: p.k, x: p.x + force[i].x * rate, y: p.y + force[i].y * rate })), area);
      steps++;
      quiet = Math.abs(before - bendingEnergy(run.points)) < QUIET_CHANGE ? quiet + 1 : 0;
      return quiet < QUIET_STEPS && steps < MAX_STEPS;
    },
  };
  return run;
}

/** Run the optimizer to the end. @param {FieldPoint[]} start @param {FieldArea} area @returns {FieldPoint[]} */
export function optimize(start, area) {
  const run = createOptimizer(start, area);
  while (run.step());
  return run.points;
}

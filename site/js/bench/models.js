/**
 * The six things that come apart. Lengths are in each model's own units.
 * `lift` is how far a part moves when the model is fully apart.
 * The words next to each one are in index.html. Its part names have to match the names here.
 */
import { circle, clip, extrude, moved, roundedBox, smooth } from './geometry.js';

const GOLD = '#E2BD72';
const PLUM = '#7A4A66';
const CREAM = '#EFE4D2';
const MOSS = '#7E8C62';
const WOOD = '#A8693F';
const COAL = '#4A4245';
const BRICK = '#B4503A';
const STEEL = '#A9A6A1';

/** @typedef {import('./geometry.js').Solid} Solid @typedef {import('./geometry.js').Model} Model @typedef {import('./geometry.js').XY} XY */

/** A box or disc with its middle at x, y. */
const boxAt = (x, y, width, height, radius, z, rise, color, steps = 4) => extrude(moved(roundedBox(width, height, radius, steps), x, y), z, rise, color);
const discAt = (x, y, radius, z, rise, color, sides = 22) => extrude(moved(circle(radius, sides), x, y), z, rise, color);

/* ---- keyboard ---- */

const repeat = (count, width = 1) => Array(count).fill(width);
/** Key widths, top row to bottom row. */
export const KEYBOARD_ROWS = [
  [...repeat(13), 2, 1],
  [1.5, ...repeat(12), 1.5, 1],
  [1.75, ...repeat(11), 2.25, 1],
  [2.25, ...repeat(10), 1.75, 1, 1],
  [1.25, 1.25, 1.25, 6.25, ...repeat(6)],
];

/** @returns {Model} */
function keyboard() {
  /** @type {Solid[]} */
  const keycaps = [];
  /** @type {Solid[]} */
  const switches = [];
  KEYBOARD_ROWS.forEach((row, rowIndex) => {
    let left = -8;
    row.forEach((width, column) => {
      const x = left + width / 2;
      const y = rowIndex - 2;
      const isAccent = (rowIndex === 0 && column === 0) || (rowIndex === 2 && column === 12); // escape and enter
      const color = isAccent ? GOLD : width > 1 && width < 6 ? PLUM : CREAM;
      keycaps.push(extrude(moved(roundedBox(width - 0.1, 0.9, 0.1, 1), x, y), 1.75, 0.5, color, 1, 0.84, [x, y]));
      switches.push(boxAt(x, y, 0.68, 0.68, 0.06, 1.4, 0.3, COAL, 1), boxAt(x, y, 0.24, 0.24, 0.04, 1.7, 0.2, BRICK, 1));
      left += width;
    });
  });
  return {
    yaw: -0.5,
    parts: [
      { name: 'case', lift: 0, solids: [extrude(roundedBox(17, 6.2, 0.5), 0, 0.95, PLUM), extrude(roundedBox(16.3, 5.4, 0.2), 0.95, 0.01, '#4E3042')] },
      { name: 'foam', lift: 1.6, solids: [extrude(roundedBox(16, 5.1, 0.1, 1), 1, 0.14, COAL)] },
      { name: 'pcb', lift: 3, solids: [extrude(roundedBox(16, 5.1, 0.1, 1), 1.14, 0.12, MOSS)] },
      { name: 'plate', lift: 4.4, solids: [extrude(roundedBox(16.1, 5.2, 0.1, 1), 1.28, 0.1, GOLD)] },
      { name: 'switches', lift: 6, solids: switches },
      { name: 'keycaps', lift: 8.4, solids: keycaps },
    ],
  };
}

/* ---- mouse ---- */

/** @returns {Model} */
function mouse() {
  const outline = smooth([
    [-3.1, 0], [-2.75, -1.35], [-1.4, -1.75], [0.3, -1.45], [1.9, -1.45], [2.9, -1.05],
    [3.15, 0], [2.9, 1.05], [1.9, 1.45], [0.3, 1.45], [-1.4, 1.75], [-2.75, 1.35],
  ], 4);
  const profile = [1, 0.985, 0.955, 0.9, 0.81, 0.66, 0.4];
  /** Thin slices that shrink towards the top. */
  const dome = (shape, color, slices) => Array.from({ length: slices }, (_, i) => (
    extrude(shape, 0.5 + i * 0.2, 0.2, color, profile[i], profile[i + 1])));
  const back = clip(outline, ([x]) => 0.35 - x);
  const front = clip(outline, ([x]) => x - 0.42);
  return {
    yaw: 0.62,
    parts: [
      { name: 'skates', lift: 0, solids: [discAt(2.2, 0, 0.42, 0, 0.06, CREAM), boxAt(-2, 0, 1.2, 1.7, 0.4, 0, 0.06, CREAM)] },
      { name: 'bottom shell', lift: 0.9, solids: [extrude(outline, 0.06, 0.4, COAL), extrude(outline, 0.46, 0.01, '#332C2F', 0.93, 0.93)] },
      { name: 'battery', lift: 1.9, solids: [boxAt(-1.5, 0, 1.5, 1.1, 0.15, 0.5, 0.28, GOLD)] },
      { name: 'board', lift: 3.4, solids: [boxAt(0.3, 0, 4.3, 1.9, 0.2, 0.8, 0.09, MOSS), boxAt(0.2, 0, 0.7, 0.7, 0.05, 0.89, 0.18, COAL)] },
      {
        name: 'switches and wheel',
        lift: 4.7,
        solids: [
          boxAt(1.9, -0.72, 0.75, 0.42, 0.04, 0.9, 0.35, BRICK),
          boxAt(1.7, 0, 0.95, 0.24, 0.12, 0.9, 0.75, STEEL),
          boxAt(1.9, 0.72, 0.75, 0.42, 0.04, 0.9, 0.35, BRICK),
        ],
      },
      {
        name: 'shell and buttons',
        lift: 7.3,
        solids: [
          ...dome(back, PLUM, 6),
          ...dome(clip(front, ([, y]) => -0.05 - y), CREAM, 5),
          ...dome(clip(front, ([, y]) => y - 0.05), CREAM, 5),
        ],
      },
    ],
  };
}

/* ---- guitar and bass ---- */

/** @type {XY[]} */
const GUITAR_BODY = [
  [-8.7, 0], [-8.35, -2.1], [-6.9, -2.75], [-5.4, -2.05], [-4.3, -1.8], [-3.1, -2.4], [-1.75, -2.45], [-1.5, -1.75], [-2.55, -0.85],
  [-2.75, 0], [-2.55, 0.85], [-1, 1.8], [-1.3, 2.5], [-3, 2.5], [-4.3, 1.9], [-5.4, 2.15], [-6.9, 2.8], [-8.35, 2.1],
];

/** @param {number} count @param {number} spacing @param {number} from @param {number} to */
const strings = (count, spacing, from, to) => Array.from({ length: count }, (_, i) => {
  const y = (i - (count - 1) / 2) * spacing;
  return extrude([[from, y - 0.02], [to, y * 0.8 - 0.02], [to, y * 0.8 + 0.02], [from, y + 0.02]], 1.5, 0.03, CREAM);
});

/** Neck, fretboard, frets and headstock. @param {number} length @param {number} halfWidth */
function neck(length, halfWidth) {
  const w = halfWidth;
  const nut = -2.9 + length;
  /** @type {XY[]} */
  const taper = [[-3.2, -w], [nut, -w * 0.82], [nut, w * 0.82], [-3.2, w]];
  const solids = [extrude(taper, 0.95, 0.28, WOOD), extrude(taper, 1.23, 0.08, '#5C3526')];
  // Each fret shortens the string by the twelfth root of two.
  for (let fret = 1; fret < 21; fret++) {
    const x = nut - length * 0.96 * (1 - 2 ** (-fret / 12)) * 1.38;
    if (x > -3.1) solids.push(extrude([[x, -w * 0.9], [x + 0.045, -w * 0.9], [x + 0.045, w * 0.9], [x, w * 0.9]], 1.31, 0.03, STEEL));
  }
  const headstock = smooth([
    [nut, -w * 0.8], [nut + 0.5, -w * 1.35], [nut + 2.3, -w * 1.3], [nut + 2.65, -w * 0.2],
    [nut + 2.3, w * 1.5], [nut + 0.5, w * 1.35], [nut, w * 0.8],
  ], 4);
  solids.push(extrude(headstock, 0.95, 0.24, WOOD));
  return solids;
}

/** @param {number} count @param {number} neckLength @param {number} halfWidth */
const tuners = (count, neckLength, halfWidth) => Array.from({ length: count }, (_, i) => {
  const x = -2.4 + neckLength + Math.floor(i / 2) * (count > 4 ? 0.7 : 1.05) + 0.2;
  const side = i % 2 ? 1 : -1;
  return [
    boxAt(x, side * halfWidth * 1.9, 0.3, 0.34, 0.08, 1, 0.16, GOLD, 2),
    discAt(x, side * halfWidth * 0.75, 0.13, 1.19, 0.3, STEEL, 12),
  ];
}).flat();

/** @returns {Model} */
function guitar() {
  const pickguard = smooth([
    [-7.6, 0.9], [-6.9, 2.3], [-5.4, 1.65], [-4.2, 1.45], [-2.4, 2], [-2.1, 1.5], [-2.9, 0.7], [-3, -1], [-3.4, -1.3], [-6, -0.9],
  ], 4);
  return {
    yaw: -0.42,
    labelBothSides: true,
    parts: [
      { name: 'body', lift: 0, solids: [extrude(smooth(GUITAR_BODY), 0, 0.9, BRICK)] },
      {
        name: 'pots and wiring',
        lift: 1.3,
        labelLeft: true,
        solids: [discAt(-7.1, 1.6, 0.3, 0.9, 0.3, STEEL, 14), discAt(-6.3, 1.85, 0.3, 0.9, 0.3, STEEL, 14), boxAt(-5.2, 1.4, 0.9, 0.3, 0.05, 0.9, 0.3, GOLD)],
      },
      { name: 'pickguard', lift: 2.5, solids: [extrude(pickguard, 0.92, 0.07, CREAM)] },
      { name: 'pickups', lift: 3.7, solids: [-6.3, -5.05, -3.8].map((x) => boxAt(x, 0, 0.5, 1.7, 0.2, 1, 0.26, COAL)) },
      {
        name: 'bridge',
        lift: 4.8,
        labelLeft: true,
        solids: [boxAt(-7.35, 0, 0.75, 1.7, 0.08, 1, 0.24, STEEL), ...[-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((i) => boxAt(-7.25, i * 0.26, 0.45, 0.2, 0.03, 1.24, 0.12, GOLD, 1))],
      },
      { name: 'neck and frets', lift: 5.9, solids: neck(9.6, 0.46) },
      { name: 'tuners and strings', lift: 7.4, solids: [...tuners(6, 9.6, 0.46), ...strings(6, 0.15, -7.2, 7.1)] },
    ],
  };
}

/** @returns {Model} */
function bass() {
  // The guitar's outline, slanted and a little narrower.
  const body = GUITAR_BODY.map(([x, y]) => /** @type {XY} */ ([x + y * 0.175, y * 0.95]));
  return {
    yaw: -0.42,
    labelBothSides: true,
    parts: [
      { name: 'body', lift: 0, solids: [extrude(smooth(body), 0, 0.95, WOOD)] },
      // Low enough that the preamp's line passes above it.
      { name: 'battery', lift: 0.7, labelLeft: true, solids: [boxAt(-7.6, -1.2, 0.95, 0.55, 0.06, 0.95, 0.3, GOLD)] },
      { name: 'preamp', lift: 2.9, labelLeft: true, solids: [boxAt(-5.9, 1.35, 1.8, 0.8, 0.06, 0.95, 0.12, MOSS), ...[-6.5, -5.9, -5.3].map((x) => discAt(x, 1.35, 0.22, 1.07, 0.3, STEEL, 14))] },
      {
        name: 'pickup',
        lift: 3.7,
        solids: [
          boxAt(-5.7, -0.1, 1.3, 1.75, 0.3, 1, 0.28, COAL),
          ...Array.from({ length: 8 }, (_, i) => discAt(-6 + Math.floor(i / 4) * 0.6, -0.68 + (i % 4) * 0.39, 0.13, 1.28, 0.06, STEEL, 12)),
        ],
      },
      {
        name: 'bridge',
        lift: 4.8,
        labelLeft: true,
        solids: [boxAt(-7.35, -0.1, 1.05, 1.7, 0.08, 1, 0.24, STEEL), ...[-1.5, -0.5, 0.5, 1.5].map((i) => boxAt(-7.2, i * 0.39 - 0.1, 0.5, 0.3, 0.03, 1.24, 0.14, GOLD, 1))],
      },
      { name: 'neck and frets', lift: 5.9, solids: neck(11, 0.5) },
      { name: 'tuners and strings', lift: 7.4, solids: [...tuners(4, 11, 0.5), ...strings(4, 0.24, -7.2, 8.4)] },
    ],
  };
}

/* ---- command blocks ---- */

/** Random shades for the pixels on a cube: 5 x 5 on each of 6 sides. */
export const PIXELS = 5;

/** @returns {Model} */
function commandBlocks() {
  let state = 5;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const cube = (x, color) => [{
    ...extrude([[-1.2, -1.2], [1.2, -1.2], [1.2, 1.2], [-1.2, 1.2]], x, 2.4, color),
    pixels: Array.from({ length: PIXELS * PIXELS * 6 }, () => 0.8 + random() * 0.36),
  }];
  return {
    yaw: 0.72,
    alongX: true,
    parts: [
      { name: 'trigger', lift: -4.2, solids: cube(-4.8, GOLD) },
      { name: 'particle trail', lift: -1.4, solids: cube(-2.4, PLUM) },
      { name: 'gravity pull', lift: 1.4, solids: cube(0, COAL) },
      { name: 'tnt chain', lift: 4.2, solids: cube(2.4, BRICK) },
    ],
  };
}

/* ---- mechanical pencil ---- */

/** @returns {Model} */
function pencil() {
  const knurl = (i) => (i % 2
    ? extrude(circle(0.8), 1.7 + i * 0.32, 0.32, '#C79B4B', 0.93, 1)
    : extrude(circle(0.8), 1.7 + i * 0.32, 0.32, GOLD, 1, 0.93));
  return {
    yaw: -0.38,
    alongX: true,
    parts: [
      { name: 'tip', lift: -5.6, solids: [extrude(circle(0.1, 12), -0.9, 0.9, COAL), extrude(circle(0.66), 0, 1.7, STEEL, 0.3, 1)] },
      { name: 'grip', lift: -3.7, solids: Array.from({ length: 9 }, (_, i) => knurl(i)) },
      { name: 'lead tube', lift: -0.9, insideNext: true, solids: [extrude(circle(0.3), 4.6, 3.6, CREAM), extrude(circle(0.42), 8.2, 0.4, BRICK)] },
      { name: 'barrel', lift: 1.7, solids: [extrude(circle(0.78), 4.6, 5.2, PLUM)] },
      { name: 'clip', lift: 3.5, solids: [extrude(circle(0.86), 9.8, 0.5, STEEL), extrude([[0.86, -0.16], [1.12, -0.16], [1.12, 0.16], [0.86, 0.16]], 7.2, 3.1, STEEL)] },
      { name: 'cap', lift: 5, solids: [extrude(circle(0.5), 10.3, 0.4, CREAM), extrude(circle(0.62), 10.7, 1, GOLD)] },
    ],
  };
}

/** In the order of the tabs. @type {Record<string, Model>} */
export const MODELS = {
  keyboard: keyboard(),
  mouse: mouse(),
  guitar: guitar(),
  bass: bass(),
  minecraft: commandBlocks(),
  'mechanical pencil': pencil(),
};

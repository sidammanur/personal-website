/**
 * The six things that come apart. Lengths are in each model's own units.
 * The words next to each one are in index.html. Its part names have to match the names here, and the drawing's labels turn gold for the ones it lists as mods.
 */
import { seededRandom } from '../chip/layout.js';
import { circle, clip, extrude, moved, roundedBox, smooth } from './geometry.js';

const GOLD = '#E2BD72';
const PLUM = '#7A4A66';
const CREAM = '#EFE4D2';
const MOSS = '#7E8C62';
const WOOD = '#A8693F';
const COAL = '#4A4245';
const BRICK = '#B4503A';
const STEEL = '#A9A6A1';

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

function keyboard() {
  /** @type {Solid[]} */
  const keycaps = [];
  /** @type {Solid[]} */
  const switches = [];
  /** @type {Solid[]} */
  const stabilizers = [];
  KEYBOARD_ROWS.forEach((row, rowIndex) => {
    let left = -8;
    row.forEach((width, column) => {
      const x = left + width / 2;
      const y = rowIndex - 2;
      const isAccent = (rowIndex === 0 && column === 0) || (rowIndex === 2 && column === 12); // escape and enter
      const color = isAccent ? GOLD : width > 1 && width < 6 ? PLUM : CREAM;
      keycaps.push(extrude(moved(roundedBox(width - 0.1, 0.9, 0.1, 1), x, y), 1.75, 0.5, color, 1, 0.84, [x, y]));
      switches.push(boxAt(x, y, 0.68, 0.68, 0.06, 1.4, 0.3, COAL, 1), boxAt(x, y, 0.24, 0.24, 0.04, 1.7, 0.2, BRICK, 1));
      if (width >= 2) {
        // A housing under each end of a long key, and the wire that makes them move together.
        const reach = width / 2 - 0.27;
        stabilizers.push(
          boxAt(x, y + 0.26, reach * 2, 0.08, 0.02, 1.4, 0.08, STEEL, 1),
          ...[-reach, reach].map((side) => boxAt(x + side, y, 0.34, 0.6, 0.05, 1.4, 0.34, CREAM, 1)),
        );
      }
      left += width;
    });
  });
  /** Strips of masking tape, side by side. */
  const tape = [-1.92, -0.64, 0.64, 1.92].map((y, i) => boxAt(0, y, 16, 1.26, 0.04, 0.98, 0.04, i % 2 ? '#D8C49C' : '#CDB88E', 1));
  return {
    yaw: -0.5,
    parts: [
      { name: 'case', lift: 0, solids: [extrude(roundedBox(17, 6.2, 0.5), 0, 0.95, PLUM), extrude(roundedBox(16.3, 5.4, 0.2), 0.95, 0.01, '#4E3042')] },
      { name: 'tape mod', lift: 1.2, solids: tape },
      { name: 'circuit board', lift: 2.3, solids: [extrude(roundedBox(16, 5.1, 0.1, 1), 1.03, 0.12, MOSS)] },
      { name: 'foam', lift: 3.4, solids: [extrude(roundedBox(16, 5.1, 0.1, 1), 1.15, 0.13, COAL)] },
      { name: 'plate', lift: 4.5, solids: [extrude(roundedBox(16.1, 5.2, 0.1, 1), 1.28, 0.1, GOLD)] },
      { name: 'stabilizers', lift: 5.4, solids: stabilizers },
      { name: 'switches', lift: 7.7, solids: switches },
      { name: 'keycaps', lift: 10, solids: keycaps },
    ],
  };
}

/* ---- mouse ---- */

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
  /** A pad that bulges out where a finger rests, just outside the shell. @param {1 | -1} side */
  const grip = (side) => {
    const pad = smooth([[0.5, 1.5], [1.2, 1.5], [2.3, 1.48], [2.55, 1.6], [2.1, 1.86], [1.3, 1.98], [0.6, 1.84], [0.44, 1.65]], 3);
    // Mirroring reverses the order of the points, so turn it back.
    const outlineOnSide = side > 0 ? pad : pad.map(([x, y]) => /** @type {XY} */ ([x, -y])).reverse();
    return { ...extrude(outlineOnSide, 0.47, 0.5, '#5D5357', 1, 0.94, [1.4, side * 1.2]), spread: side * 1.5 };
  };
  return {
    yaw: 0.62,
    parts: [
      { name: 'skates', lift: 0, solids: [discAt(2.2, 0, 0.42, 0, 0.06, CREAM), boxAt(-2, 0, 1.2, 1.7, 0.4, 0, 0.06, CREAM)] },
      { name: 'bottom shell', lift: 0.9, solids: [extrude(outline, 0.06, 0.4, COAL), extrude(outline, 0.46, 0.01, '#332C2F', 0.93, 0.93)] },
      { name: 'battery', lift: 1.9, solids: [boxAt(-1.5, 0, 1.5, 1.1, 0.15, 0.5, 0.28, GOLD)] },
      { name: 'board', lift: 3.4, solids: [boxAt(0.3, 0, 4.3, 1.9, 0.2, 0.8, 0.09, MOSS), boxAt(0.2, 0, 0.7, 0.7, 0.05, 0.89, 0.18, COAL)] },
      { name: 'scroll wheel', lift: 4.3, solids: [boxAt(1.7, 0, 0.95, 0.24, 0.12, 0.9, 0.75, STEEL)] },
      { name: 'switches', lift: 5.1, solids: [-0.72, 0.72].map((y) => boxAt(1.9, y, 0.75, 0.42, 0.04, 0.9, 0.35, BRICK)) },
      { name: 'grips', lift: 6.1, besideNext: true, solids: [grip(-1), grip(1)] },
      {
        name: 'shell',
        lift: 8,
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

const strings = (count, spacing, from, to) => Array.from({ length: count }, (_, i) => {
  const y = (i - (count - 1) / 2) * spacing;
  return extrude([[from, y - 0.02], [to, y * 0.8 - 0.02], [to, y * 0.8 + 0.02], [from, y + 0.02]], 1.5, 0.03, CREAM);
});

/** Neck, fretboard, frets and headstock. */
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

const tuners = (count, neckLength, halfWidth) => Array.from({ length: count }, (_, i) => {
  const x = -2.4 + neckLength + Math.floor(i / 2) * (count > 4 ? 0.7 : 1.05) + 0.2;
  const side = i % 2 ? 1 : -1;
  return [
    boxAt(x, side * halfWidth * 1.9, 0.3, 0.34, 0.08, 1, 0.16, GOLD, 2),
    discAt(x, side * halfWidth * 0.75, 0.13, 1.19, 0.3, STEEL, 12),
  ];
}).flat();

function guitar() {
  const pickguard = smooth([
    [-7.6, 0.9], [-6.9, 2.3], [-5.4, 1.65], [-4.2, 1.45], [-2.4, 2], [-2.1, 1.5], [-2.9, 0.7], [-3, -1], [-3.4, -1.3], [-6, -0.9],
  ], 4);
  return {
    yaw: -0.42,
    labelBothSides: true,
    parts: [
      { name: 'body', lift: 0, solids: [extrude(smooth(GUITAR_BODY), 0, 0.89, BRICK), boxAt(-7, -1.75, 1.4, 0.9, 0.1, 0.89, 0.01, '#332C2F')] },
      {
        name: 'hidden preamp',
        lift: 1.2,
        labelLeft: true,
        solids: /** @type {Solid[]} */ ([
          // The board waits for the cavity's cover to come off.
          { ...boxAt(-7, -1.75, 1.2, 0.7, 0.05, 0.9, 0.05, MOSS), during: [0.45, 1] },
          { ...boxAt(-7.2, -1.75, 0.4, 0.3, 0.03, 0.95, 0.02, COAL), during: [0.45, 1] },
          { ...boxAt(-6.7, -1.75, 0.2, 0.4, 0.03, 0.95, 0.02, GOLD), during: [0.45, 1] },
          { ...boxAt(-7, -1.75, 1.6, 1.1, 0.12, 0.97, 0.06, CREAM), lift: 2.6, during: [0, 0.45] },
        ]),
      },
      {
        name: 'pots and wiring',
        // Low, so its line passes below the control cavity.
        lift: 0.7,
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
      { name: 'preamp', lift: 2.5, labelLeft: true, solids: [boxAt(-5.6, 1.35, 2.4, 0.8, 0.06, 0.95, 0.12, MOSS), ...[-6.5, -5.9].map((x) => discAt(x, 1.35, 0.22, 1.07, 0.3, STEEL, 14))] },
      {
        name: 'pickup',
        lift: 4.2,
        solids: [
          boxAt(-5.7, -0.1, 1.3, 1.75, 0.3, 1, 0.28, COAL),
          ...Array.from({ length: 8 }, (_, i) => discAt(-6 + Math.floor(i / 4) * 0.6, -0.68 + (i % 4) * 0.39, 0.13, 1.28, 0.06, STEEL, 12)),
        ],
      },
      // It stands higher than the preamp's other knobs, because it's pulled up.
      { name: 'push-pull knob', lift: 5.6, solids: [discAt(-4.7, 1.35, 0.09, 1.07, 0.5, STEEL, 10), discAt(-4.7, 1.35, 0.24, 1.57, 0.32, GOLD, 14)] },
      {
        name: 'bridge',
        lift: 5.4,
        labelLeft: true,
        solids: [boxAt(-7.35, -0.1, 1.05, 1.7, 0.08, 1, 0.24, STEEL), ...[-1.5, -0.5, 0.5, 1.5].map((i) => boxAt(-7.2, i * 0.39 - 0.1, 0.5, 0.3, 0.03, 1.24, 0.14, GOLD, 1))],
      },
      { name: 'neck and frets', lift: 6.6, solids: neck(11, 0.5) },
      { name: 'tuners and strings', lift: 8, solids: [...tuners(4, 11, 0.5), ...strings(4, 0.24, -7.2, 8.4)] },
    ],
  };
}

/* ---- a column of ocean ---- */

const SURFACE = '#6F9A94';
const OPEN_WATER = '#44706F';
const DARK_WATER = '#203B40';
const SEABED = '#172427';
const SHADOW = '#0E171A';
const WIDE = 6;

/** Cubes one unit wide, stacked in layers that get darker with depth. */
function ocean() {
  const random = seededRandom(5);
  /** A slightly lighter or darker version of a color, so the cubes don't look like one block. */
  const varied = (hex) => {
    const shade = 0.93 + random() * 0.14;
    return `#${[1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * shade)).toString(16).padStart(2, '0')).join('')}`;
  };
  /** One level of cubes. A hollow one is only the outside ring, for where the inside is never seen. */
  const level = (z, color, hollow = false) => {
    /** @type {Solid[]} */
    const cubes = [];
    for (let x = 0; x < WIDE; x++) {
      for (let y = 0; y < WIDE; y++) {
        const outside = x === 0 || y === 0 || x === WIDE - 1 || y === WIDE - 1;
        if (outside || !hollow) cubes.push(block(x - 2.5, y - 2.5, 1, 1, z, 1, varied(color)));
      }
    }
    return cubes;
  };
  const block = (x, y, width, depth, z, height, color) => (
    extrude(moved([[-width / 2, -depth / 2], [width / 2, -depth / 2], [width / 2, depth / 2], [-width / 2, depth / 2]], x, y), z, height, color));
  /** @returns {Solid} */
  const edges = (z, height) => ({ ...block(0, 0, WIDE, WIDE, z, height, STEEL), look: 'edges' });
  /** @returns {Solid} */
  const light = (x) => ({ ...block(x, 1.16, 0.3, 0.12, 3.56, 0.26, SHADOW), look: 'light' });

  return {
    yaw: 0.72,
    topDown: true,
    opaque: true,
    parts: [
      { name: 'surface', lift: 8, solids: [...level(6, SURFACE), edges(6, 1)] },
      { name: 'open water', lift: 6, solids: [...level(4, OPEN_WATER, true), ...level(5, OPEN_WATER), edges(4, 2)] },
      {
        name: 'the dark',
        lift: 2,
        solids: [
          block(0, 0, 4, 4, 1, 0.1, SHADOW),
          ...[1, 2, 3].flatMap((z) => level(z, DARK_WATER, true)),
          // Something large, below the top of the walls, so the water above hides it until the layers part.
          block(0, 0, 3.6, 2.2, 1.1, 2, SHADOW),
          block(0.1, 0.05, 2.8, 2.1, 3.1, 0.8, SHADOW),
          light(-0.5),
          light(0.65),
          edges(1, 3),
        ],
      },
      { name: 'seabed', lift: 0, solids: [...level(0, SEABED), block(-1.5, 0.5, 1, 1, 1, 0.5, varied(SEABED)), block(0.5, -1.5, 1, 1, 1, 0.8, varied(SEABED)), edges(0, 1)] },
    ],
  };
}

/* ---- mechanical pencil ---- */

function pencil() {
  const knurl = (i) => (i % 2
    ? extrude(circle(0.8), 1.7 + i * 0.32, 0.32, '#C79B4B', 0.93, 1)
    : extrude(circle(0.8), 1.7 + i * 0.32, 0.32, GOLD, 1, 0.93));
  return {
    yaw: -0.38,
    alongX: true,
    parts: [
      { name: 'tip', lift: -6.2, solids: [extrude(circle(0.1, 12), -0.9, 0.9, COAL), extrude(circle(0.66), 0, 1.7, STEEL, 0.3, 1)] },
      { name: 'push-point nib', lift: -5.4, insideNext: true, solids: [{ ...extrude(circle(0.5, 20), 1.75, 1.5, STEEL), turns: 6 }] },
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
  minecraft: ocean(),
  'mechanical pencil': pencil(),
};

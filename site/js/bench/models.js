/**
 * The six things that come apart. Lengths are in each model's own units.
 * The words next to each one are in index.html. Its part names have to match the names here, and the drawing's labels turn gold for the ones it lists as mods.
 */
import { seededRandom } from '../chip/layout.js';
import { circle, extrude, moved, roundedBox } from './geometry.js';

const GOLD = '#E2BD72';
const PLUM = '#7A4A66';
const CREAM = '#EFE4D2';
const MOSS = '#7E8C62';
const COAL = '#4A4245';
const BRICK = '#B4503A';
const STEEL = '#A9A6A1';

/** A box with its middle at x, y. */
const boxAt = (x, y, width, height, radius, z, rise, color, steps = 4) => extrude(moved(roundedBox(width, height, radius, steps), x, y), z, rise, color);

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

/* ---- mouse, guitar and bass ---- */

/** Made in Blender, so only the names of the parts are here. @param {string} name @param {number} yaw @param {string[]} parts @returns {Model} */
const fromBlender = (name, yaw, parts) => ({ yaw, file: `models/${name}.glb`, parts: parts.map((part) => ({ name: part, lift: 0, solids: [] })) });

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
  mouse: fromBlender('mouse', 2.3, ['top shell', 'grips', 'scroll wheel', 'switches', 'board', 'battery', 'bottom shell', 'skates']),
  guitar: fromBlender('guitar', -0.42, ['tuners and strings', 'neck and frets', 'pickups', 'bridge', 'pickguard', 'pots and wiring', 'hidden preamp', 'battery', 'body']),
  bass: fromBlender('bass', -0.42, ['tuners and strings', 'neck and frets', 'pickup', 'bridge', 'push-pull knob', 'preamp', 'battery', 'body']),
  minecraft: ocean(),
  'mechanical pencil': pencil(),
};

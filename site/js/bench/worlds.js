/** The same square of world in three versions, made of plain blocks. y points up, and one block is one unit. */
import { seededRandom } from '../chip/layout.js';

const WIDE = 9;
const MIDDLE = (WIDE - 1) / 2;
const YAW = 0.72;

const PLUM = ['#8B5777', '#6F4460', '#553449'];
const GOLD = ['#E2BD72', '#C09A55', '#94743F'];
const CREAM = '#EFE4D2';

const SHALLOW = '#7DB9CB';
const WATER = '#5C9DB6';
const SAND = '#E6D3A0';
const GRASS = '#8A9C66';
const GRAVEL = '#9A938C';

const SURFACE = '#6F9A94';
const OPEN_WATER = '#44706F';
const DARK_WATER = '#203B40';
const SEABED = '#172427';
const SHADOW = '#0E171A';

/** @typedef {{ travel?: [number, number, number], during?: [number, number], size?: [number, number, number] }} Extra */

/** Collects blocks. Places are counted from the back corner, and sizes are in blocks. */
function builder(seed) {
  const random = seededRandom(seed);
  /** @type {Block[]} */
  const blocks = [];
  /** A slightly lighter or darker version of a color, so the blocks don't look like one slab. */
  const varied = (hex) => {
    const shade = 0.93 + random() * 0.14;
    return `#${[1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * shade)).toString(16).padStart(2, '0')).join('')}`;
  };
  /** @param {number} part @param {number} x @param {number} y @param {number} z @param {string} color @param {Extra} [extra] */
  const add = (part, x, y, z, color, { travel = [0, 0, 0], during = [0, 1], size = [1, 1, 1] } = {}) => {
    blocks.push({ part, at: [x - MIDDLE, y + size[1] / 2, z - MIDDLE], size, color: varied(color), travel, during });
  };
  /** One level, or only its outside ring where the middle is never seen. `color` can leave a spot out. */
  const level = (part, y, color, extra, hollow = false) => {
    for (let x = 0; x < WIDE; x++) {
      for (let z = 0; z < WIDE; z++) {
        const outside = x === 0 || z === 0 || x === WIDE - 1 || z === WIDE - 1;
        const found = typeof color === 'string' ? color : color(x, z);
        if (found && (outside || !hollow)) add(part, x, y, z, found, extra);
      }
    }
  };
  return { blocks, add, level };
}

/** Two floating islands and a bridge one block wide. */
function islands() {
  const { blocks, add } = builder(3);
  /** How far each row of the first island reaches, level by level from the top. The second one is its mirror image. */
  const levels = [[0, 2, 3, 3, 2, 2, 1, 0, 0], [0, 1, 2, 3, 2, 1, 0, 0, 0], [0, 0, 1, 2, 1, 0, 0, 0, 0]];
  const top = 5;
  for (const [part, colors, away] of /** @type {[number, string[], number][]} */ ([[0, PLUM, -1], [2, GOLD, 1]])) {
    const put = (x, y, z, color) => add(part, away < 0 ? x : WIDE - 1 - x, y, z, color, { travel: [away * 2.4, 0, 0], during: [0.6, 1] });
    levels.forEach((rows, down) => rows.forEach((reach, z) => { for (let x = 0; x < reach; x++) put(x, top - down, z, colors[down]); }));
    for (const [x, z] of [[0, 2], [1, 2], [0, 3]]) put(x, top + 1, z, colors[0]);
  }
  // The middle goes first, and falls the furthest.
  [4, 3, 5, 2, 6].forEach((x, turn) => {
    add(1, x, top, MIDDLE, CREAM, { travel: [0, -3.8 + Math.abs(x - MIDDLE) * 1.1, 0], during: [turn / 10, (turn + 2) / 10] });
  });
  return blocks;
}

/** A bright, simple ocean with a gravel floor and one sandy corner. */
function shallows() {
  const { blocks, add, level } = builder(8);
  /** @type {Extra} */
  const surface = { travel: [0, 5.4, 0] };
  /** @type {Extra} */
  const water = { travel: [0, 2.7, 0] };
  const beach = (size, sea) => (x, z) => (x + z <= size ? SAND : sea);
  level(2, 0, GRAVEL);
  for (const [x, z] of [[2, 5], [3, 5], [6, 2], [5, 6], [6, 6], [4, 3]]) add(2, x, 1, z, GRAVEL, { size: [1, 0.5, 1] });
  // The floor has bumps, so the water above it is hollow.
  level(1, 1, beach(5, WATER), water, true);
  level(1, 2, beach(4, WATER), water);
  level(0, 3, beach(3, SHALLOW), surface);
  for (const [x, z] of [[0, 0], [1, 0], [0, 1], [2, 0], [1, 1]]) add(0, x, 4, z, GRASS, surface);
  add(0, 0, 5, 0, GRASS, surface);
  return blocks;
}

/** Water that gets darker with depth, and something large in it. */
function deep() {
  const { blocks, add, level } = builder(5);
  /** @type {Extra} */
  const water = { travel: [0, 5, 0] };
  /** @type {[number, number, number]} */
  const dark = [0, 2, 0];
  level(3, 0, SEABED);
  for (const [x, z, high] of [[2, 5, 0.5], [5, 2, 0.8], [6, 6, 0.4]]) add(3, x, 1, z, SEABED, { size: [1, high, 1] });
  add(2, MIDDLE, 1, MIDDLE, SHADOW, { travel: dark, size: [7, 0.1, 7] });
  for (const y of [1, 2, 3, 4]) level(2, y, DARK_WATER, { travel: dark }, true);
  // It stays below the top of the walls, so the water above hides it until the layers part.
  add(2, MIDDLE, 1.1, MIDDLE, SHADOW, { travel: dark, size: [5.4, 3, 3.3] });
  add(2, MIDDLE + 0.1, 4.1, MIDDLE, SHADOW, { travel: dark, size: [4.2, 0.75, 3.1] });
  level(1, 5, OPEN_WATER, water, true);
  level(1, 6, OPEN_WATER, water, true);
  level(1, 7, OPEN_WATER, water);
  level(0, 8, SURFACE, { travel: [0, 7, 0] });
  return blocks;
}

/** Two small lights on the front of the shape. They belong to the third part. @type {Block[]} */
const LIGHTS = [-0.75, 0.95].map((x) => ({ part: 2, at: [x, 4.5, 1.6], size: [0.45, 0.36, 0.14], color: GOLD[0], travel: [0, 2, 0], during: [0, 1] }));

/** @type {Record<string, Model>} */
export const WORLDS = {
  '1.8.9': { yaw: YAW, still: 'models/minecraft-1.8.9.webp', parts: ['plum island', 'bridge', 'gold island'], blocks: islands() },
  1.12: { yaw: YAW, still: 'models/minecraft-1.12.webp', parts: ['surface', 'water', 'gravel'], blocks: shallows() },
  1.21: { yaw: YAW, still: 'models/minecraft-1.21.webp', parts: ['surface', 'open water', 'the dark', 'seabed'], blocks: deep(), lights: LIGHTS },
};

/** Where a block is when the model is this far apart, from 0 to 1. @param {Block} block @param {number} amount @returns {[number, number, number]} */
export function placeOf({ at, travel, during: [from, to] }, amount) {
  const along = Math.max(0, Math.min(1, (amount - from) / (to - from)));
  return [at[0] + travel[0] * along, at[1] + travel[1] * along, at[2] + travel[2] * along];
}

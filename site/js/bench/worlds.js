/** The three minecraft versions, made of plain blocks. y points up, and one block is one unit. This file builds 1.21. */
import { seededRandom } from '../chip/layout.js';
import { fight } from './fight.js';
import { horde } from './horde.js';

const WIDE = 9;
const MIDDLE = (WIDE - 1) / 2;
const YAW = 0.72;
const GOLD = '#E2BD72';

const SURFACE = '#6F9A94';
const OPEN_WATER = '#44706F';
const DARK_WATER = '#27464C';
const SEABED = '#2A3A3D';
const SHADOW = '#131E21';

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

/** Two small lights on the front of the shape, which go out near the pointer. They belong to the third part. @type {Lamp[]} */
const LIGHTS = [-0.75, 0.95].map((x) => ({ part: 2, at: [x, 4.5, 1.6], size: [0.45, 0.36, 0.14], color: GOLD, travel: [0, 2, 0], during: [0, 1], shy: true }));

/** @type {Record<string, Model>} */
export const WORLDS = {
  '1.8.9': { yaw: 0.34, still: 'models/minecraft-1.8.9.webp', parts: ['plum base', 'gold base', 'bridge'], opensAt: 0, scene: 'fight', ...fight() },
  1.12: { yaw: YAW, still: 'models/minecraft-1.12.webp', parts: ['the horde', 'walls', 'shelter', 'supplies'], opensAt: 0, scene: 'horde', night: true, ...horde() },
  1.21: { yaw: YAW, still: 'models/minecraft-1.21.webp', parts: ['surface', 'open water', 'the dark', 'seabed'], blocks: deep(), lights: LIGHTS },
};

/** Where a block is when the model is this far apart, from 0 to 1. @param {Block} block @param {number} amount @returns {[number, number, number]} */
export function placeOf({ at, travel, during: [from, to] }, amount) {
  const along = Math.max(0, Math.min(1, (amount - from) / (to - from)));
  return [at[0] + travel[0] * along, at[1] + travel[1] * along, at[2] + travel[2] * along];
}

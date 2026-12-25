/** Collects the blocks of one version. x and z are the middle of a block, and y is its bottom. */
import { seededRandom } from '../chip/layout.js';

/** Marks the ground. It has no name, and lines to names may cross it. */
export const GROUND = 254;

/** @typedef {{ travel?: Block['travel'], during?: Block['during'] }} Extra */

/** @param {number} seed */
export function builder(seed) {
  const random = seededRandom(seed);
  /** @type {Block[]} */
  const blocks = [];
  /** A slightly lighter or darker version of a color, so the blocks don't look like one slab. */
  const varied = (hex, spread = 0.14) => {
    const shade = 1 - spread / 2 + random() * spread;
    return `#${[1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * shade)).toString(16).padStart(2, '0')).join('')}`;
  };
  /** @param {number} part @param {number} x @param {number} y @param {number} z @param {Block['size']} size @param {string} color @param {Extra} [extra] */
  const box = (part, x, y, z, size, color, { travel = [0, 0, 0], during = [0, 1] } = {}) => {
    blocks.push({ part, at: [x, y + size[1] / 2, z], size, color: varied(color), travel, during });
  };
  /**
   * A figure made of a few blocks. They're measured from between its feet, facing +z.
   * @param {number} part @param {number} actor @param {Figure} figure @param {number} big how much to enlarge it @param {{ home: Block['at'], facing: number, away: Block['travel'], during: Block['during'] }} place
   */
  const figure = (part, actor, { pieces, joints }, big, { home, facing, away, during }) => {
    const sized = (/** @type {Block['at']} */ [a, b, c]) => /** @type {Block['at']} */ ([a * big, b * big, c * big]);
    for (const { at, size, color, limb } of pieces) {
      const local = sized(at);
      const [x, y, z] = local;
      blocks.push({
        part, actor, limb, local, joint: limb && sized(joints[limb]), size: sized(size), color: varied(color, 0.08), travel: away, during,
        at: [home[0] + x * Math.cos(facing) + z * Math.sin(facing), home[1] + y, home[2] - x * Math.sin(facing) + z * Math.cos(facing)],
      });
    }
  };
  return { blocks, box, figure, random };
}

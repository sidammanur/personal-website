/** How the blocks of one version become the blocks of the next: which goes where, and when. */

/** Each block takes this long, and the last one starts this much later than the first. In milliseconds. */
const FLIGHT = 420;
const WAVE = 430;
export const REBUILD_TIME = FLIGHT + WAVE;
const LIFT = 1.6;

/** Blocks move within their own column where they can. @param {Block} block */
const column = ({ at }) => `${Math.round(at[0])},${Math.round(at[2])}`;

/**
 * Give every new block one of the old ones to come from. Old blocks that aren't needed get null and shrink away.
 * @param {(Block | null)[]} slots what each block was, or null for one that's already gone
 * @param {Block[]} blocks
 * @returns {(Block | null)[]} what each one becomes. It's longer than `slots` if more blocks are needed
 */
export function pairUp(slots, blocks) {
  /** @type {Map<string, number[]>} */
  const columns = new Map();
  /** @type {number[]} */
  const spare = [];
  slots.forEach((block, i) => {
    if (block) columns.set(column(block), [...(columns.get(column(block)) ?? []), i]);
    else spare.push(i);
  });
  // Lowest first in every column, so blocks don't pass through each other.
  for (const list of columns.values()) list.sort((a, b) => /** @type {Block} */ (slots[a]).at[1] - /** @type {Block} */ (slots[b]).at[1]);
  /** @type {(Block | null)[]} */
  const next = slots.map(() => null);
  for (const block of [...blocks].sort((a, b) => a.at[1] - b.at[1])) {
    const slot = columns.get(column(block))?.shift() ?? spare.pop() ?? next.length;
    next[slot] = block;
  }
  return next;
}

/** How far along a block is, from 0 to 1. The wave starts at the back corner. @param {number} x @param {number} z @param {number} elapsed @param {number} [span] how far the corners are */
export function progressAt(x, z, elapsed, span = 8) {
  const wait = Math.max(0, Math.min(1, (x + z + span) / (span * 2))) * WAVE;
  return Math.max(0, Math.min(1, (elapsed - wait) / FLIGHT));
}

/** How high a block is lifted on the way. @param {number} progress */
export const liftAt = (progress) => Math.sin(Math.PI * progress) * LIFT;

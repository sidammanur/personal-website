/** Lights the traces near the pointer. No DOM. */

const GLOW_RADIUS = 180;
/** The nearest trace lights up from this far away, brightest beside the pointer. */
const REACH = 90;
const LIT_LENGTH = 70;
/** This close, the pointer is touching it, so it lights from end to end. */
const TOUCHING = 11;

/**
 * @param {Edge[]} edges @param {{ x: number, y: number }} pointer
 * @param {boolean} still with no motion the pointer lights nothing, and what was lit goes dark at once
 */
export function glow(edges, pointer, still) {
  let nearest = REACH;
  let chosen = -1;
  for (const edge of edges) {
    edge.near = Math.hypot(edge.midX - pointer.x, edge.midY - pointer.y);
    if (edge.near < nearest) { nearest = edge.near; chosen = edge.trace; }
  }
  for (const edge of edges) {
    if (still) { edge.heat = 0; continue; }
    let target = edge.near < GLOW_RADIUS ? (1 - edge.near / GLOW_RADIUS) ** 1.3 : 0;
    if (edge.trace === chosen) target = nearest < TOUCHING ? 1 : Math.max(target, 1 - (edge.near - nearest) / LIT_LENGTH);
    edge.heat += (target - edge.heat) * (target > edge.heat ? 0.3 : 0.06);
  }
}

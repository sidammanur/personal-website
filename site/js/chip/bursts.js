/** Bursts: a pulse lights a trace one dash at a time, then hops across jumps into others. */

export const MAX_PULSES = 46;
const DASH_MS = 26;
const HOP_MS = 45;
const MAX_HOPS = 7;
const PIN_CHANCE = 0.55;
const SIDE_HOP_CHANCE = 0.6;

/**
 * @typedef {{ trace: number, at: number, direction: 1 | -1, time: number, hops: number, seen: Set<number> }} Pulse
 * @param {{ traces: import('./layout.js').Trace[] }} layout
 * @param {() => number} random
 */
export function createBursts({ traces }, random) {
  /** @type {Pulse[]} */
  let pulses = [];
  let nextBurst = 0;
  const usable = traces.map((_, i) => i).filter((i) => traces[i].rest > 0 && traces[i].edges.length > 2);
  const pinned = usable.filter((i) => traces[i].pin);

  function begin(now) {
    const pool = random() < PIN_CHANCE && pinned.length ? pinned : usable;
    if (!pool.length || pulses.length >= MAX_PULSES) return;
    const trace = pool[Math.floor(random() * pool.length)];
    pulses.push({ trace, at: 0, direction: 1, time: now, hops: 0, seen: new Set([trace]) });
  }

  /** @param {number} now in milliseconds */
  function step(now) {
    if (now > nextBurst) {
      nextBurst = now + 260 + random() * 420;
      begin(now);
    }
    /** @type {Pulse[]} */
    const born = [];
    /** Cross a jump into another trace, and run both ways along it. */
    const hop = (jump, trace, at, pulse) => {
      const full = pulses.length + born.length + 2 > MAX_PULSES;
      if (pulse.hops >= MAX_HOPS || pulse.seen.has(trace) || full) return;
      jump.heat = 1;
      pulse.seen.add(trace);
      for (const direction of /** @type {const} */ ([1, -1])) {
        born.push({ trace, at, direction, time: now + HOP_MS, hops: pulse.hops + 1, seen: pulse.seen });
      }
    };
    /** Light the dashes that are due. Returns false once the pulse reaches the end of its trace. */
    const advance = (pulse) => {
      const trace = traces[pulse.trace];
      for (let due = Math.floor((now - pulse.time) / DASH_MS); due > 0; due--) {
        const edge = trace.edges[pulse.direction > 0 ? pulse.at : pulse.at - 1];
        if (!edge) {
          const jump = trace.jumps[pulse.direction > 0 ? 1 : 0];
          if (jump) hop(jump, jump.to, jump.at, pulse);
          return false;
        }
        edge.heat = 1;
        pulse.at += pulse.direction;
        pulse.time += DASH_MS;
        for (const jump of trace.arriving) {
          if (jump.at !== pulse.at || random() >= SIDE_HOP_CHANCE) continue;
          hop(jump, jump.from, jump.end ? traces[jump.from].points.length - 1 : 0, pulse);
        }
      }
      return true;
    };
    pulses = pulses.filter(advance).concat(born);
  }

  return { step, count: () => pulses.length };
}

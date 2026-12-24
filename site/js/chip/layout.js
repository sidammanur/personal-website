/**
 * Where everything around the chip goes: traces, pins, jumps, blocks and the six wires.
 * Pure functions, no DOM. The random numbers are seeded, so a given size always gives the same layout.
 *
 * @typedef {[x: number, y: number]} XY
 * @typedef {{ x: number, y: number, width: number, height: number }} Box
 * @typedef {{ x0: number, y0: number, x1: number, y1: number, midX: number, midY: number, trace: number,
 *   heat: number, brightest: number, rest: number, behindText: boolean, near: number }} Edge
 * @typedef {{ x0: number, y0: number, x1: number, y1: number, heat: number, rest: number,
 *   from: number, end: 0 | 1, to: number, at: number }} Jump  from one end of a trace to point `at` of another
 * @typedef {{ points: XY[], edges: Edge[], rest: number, phase: number, pin: XY | null,
 *   jumps: [Jump | null, Jump | null], arriving: Jump[] }} Trace
 * @typedef {{ points: XY[], heat: number, swing: number, phase: number }} Wire
 */

export const GRID = 20;
export const BLOCKS = [
  { name: 'woodgrain', color: '#6B4058' },
  { name: 'crashlens', color: '#57613F' },
  { name: 'frame fields', color: '#8A5A36' },
  { name: 'acpc', color: '#4C4448' },
  { name: 'cs club', color: '#73422F' },
  { name: 'honor society', color: '#5E5038' },
];

const RIGHT = 0;
const UP = 3;
const DIRECTIONS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const PIN_LENGTH = 9;
/** Space kept clear around the chip and its caption. */
const CHIP_MARGIN = 14;
const WIRE_SPACING = 8;
const WIRE_START = 14;

/** Park and Miller's generator. @param {number} seed */
export function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

/**
 * @param {{ width: number, height: number, chip: { x: number, y: number, size: number }, text: Box,
 *   captionBottom: number, lineEnds: { x: number, y: number }[] }} scene
 */
export function layoutChip(scene) {
  const { chip, text } = scene;
  const unit = chip.size / 100;
  /** @param {number} x @param {number} y @param {number} width @param {number} height  all in percent of the chip */
  const onChip = (x, y, width, height) => ({ x: chip.x + x * unit, y: chip.y + y * unit, width: width * unit, height: height * unit });

  const blocks = BLOCKS.map((block, i) => ({ ...block, ...onChip(7, 7 + i * 14.6, 46, 12.6), heat: 0 }));
  const beside = chip.x > text.x + 300;
  const wires = beside ? routeWires(blocks, scene) : [];
  return {
    chip,
    blocks,
    wires,
    ...routeTraces(scene, wires),
    memory: [onChip(59, 7, 16, 30), onChip(77, 7, 16, 30), onChip(59, 71, 34, 21.6)],
    cells: layoutCells(onChip(59, 42, 34, 24)),
  };
}

/**
 * Each wire goes right from its bullet, along its own vertical channel, then right into its block.
 * Wires going down take the channels nearest the chip first, wires going up take them last, so none cross.
 * @returns {Wire[]}
 */
function routeWires(blocks, { chip, lineEnds }) {
  return blocks.map((block, i) => {
    const startY = Math.round(lineEnds[i].y);
    const endY = Math.round(block.y + block.height / 2);
    const channel = endY >= startY ? i : blocks.length - 1 - i;
    const x = chip.x - GRID - channel * WIRE_SPACING;
    return { points: [[lineEnds[i].x + WIRE_START, startY], [x, startY], [x, endY], [block.x, endY]], heat: 0, swing: 0, phase: i * 1.7 };
  });
}

/** Little lit dashes on the chip, in rows like text. @param {Box} area */
function layoutCells(area) {
  const random = seededRandom(11);
  const cells = [];
  for (let y = area.y; y < area.y + area.height - 3; y += 7) {
    for (let x = area.x; x < area.x + area.width - 4;) {
      const width = Math.min(4 + random() * 16, area.x + area.width - x);
      cells.push({ x, y, width, tint: random() });
      x += width + 3;
    }
  }
  return cells;
}

/** @param {Wire[]} wires */
function routeTraces({ width, height, chip, text, captionBottom }, wires) {
  const random = seededRandom(7);
  const columns = Math.ceil(width / GRID);
  const rows = Math.ceil(height / GRID);
  const idOf = (x, y) => y * (columns + 1) + x;
  const used = new Uint8Array((columns + 1) * (rows + 1));
  const chipRight = chip.x + chip.size;
  const chipBottom = chip.y + chip.size;
  const wireYs = wires.flatMap((wire) => wire.points.map((p) => p[1]));
  const wiresTop = Math.min(text.y + 150, ...wireYs.map((y) => y - GRID));
  const wiresBottom = Math.max(text.y + text.height, ...wireYs.map((y) => y + GRID));

  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const x = column * GRID;
      const y = row * GRID;
      const inChip = x > chip.x - CHIP_MARGIN && x < chipRight + CHIP_MARGIN && y > chip.y - CHIP_MARGIN && y < captionBottom + CHIP_MARGIN;
      const inWires = wires.length > 0 && x > text.x + text.width && x < chip.x && y > wiresTop && y < wiresBottom;
      if (inChip || inWires) used[idOf(column, row)] = 1;
    }
  }

  /** @type {Trace[]} */
  const traces = [];
  /** Which trace, and which of its points, holds each grid spot. @type {Map<number, [trace: number, at: number]>} */
  const owner = new Map();
  const blocked = (x, y) => x < 0 || y < 0 || x > columns || y > rows || used[idOf(x, y)] === 1;

  /** Walk a trace from a grid spot, turning left or right after each run. */
  const walk = (x, y, direction, turns, firstRun, pin) => {
    if (blocked(x, y)) return;
    /** @type {XY[]} */
    const path = [[x, y]];
    used[idOf(x, y)] = 1;
    for (let turn = 0; turn < turns; turn++) {
      const length = turn || !firstRun ? 2 + Math.floor(random() * 8) : firstRun;
      for (let i = 0; i < length; i++) {
        const nextX = x + DIRECTIONS[direction][0];
        const nextY = y + DIRECTIONS[direction][1];
        if (blocked(nextX, nextY)) break;
        x = nextX;
        y = nextY;
        used[idOf(x, y)] = 1;
        path.push([x, y]);
      }
      direction = (direction + (random() < 0.5 ? 1 : 3)) % 4;
    }
    if (path.length < (pin ? 2 : 3)) {
      for (const [px, py] of path) used[idOf(px, py)] = 0;
      return;
    }
    const index = traces.length;
    path.forEach(([px, py], at) => owner.set(idOf(px, py), [index, at]));
    traces.push(buildTrace(path.map(([px, py]) => [px * GRID, py * GRID]), index, random() * 6.28, pin, chip, text));
  };

  // Pins first, so the chip really is wired into its surroundings. Every second one feeds a trace.
  const pins = { top: [], right: [] };
  const rowAbove = Math.floor((chip.y - 15) / GRID);
  const columnBeside = Math.ceil((chipRight + 15) / GRID);
  for (let x = Math.ceil((chip.x + 24) / GRID), n = 0; x * GRID < chipRight - 20; x++, n++) {
    pins.top.push(x * GRID);
    if (n % 2 === 0) walk(x, rowAbove, UP, 2 + Math.floor(random() * 3), 1 + ((n * 5) % 7), [x * GRID, chip.y - PIN_LENGTH]);
  }
  for (let y = Math.ceil((chip.y + 24) / GRID), n = 0; y * GRID < chipBottom - 20; y++, n++) {
    pins.right.push(y * GRID);
    if (n % 2 === 0) walk(columnBeside, y, RIGHT, 2 + Math.floor(random() * 3), 1 + ((n * 3) % 5), [chipRight + PIN_LENGTH, y * GRID]);
  }
  for (let n = 0; n < (columns * rows) / 2.5; n++) {
    walk(Math.floor(random() * (columns + 1)), Math.floor(random() * (rows + 1)), Math.floor(random() * 4), 2 + Math.floor(random() * 4), 0, null);
  }

  const jumps = connect(traces, owner, idOf, columns, rows, random);
  return { traces, jumps, pins, edges: traces.flatMap((trace) => trace.edges) };
}

/** @returns {Trace} */
function buildTrace(points, index, phase, pin, chip, text) {
  /** @type {Edge[]} */
  const edges = points.slice(1).map(([x1, y1], i) => {
    const [x0, y0] = points[i];
    const midX = (x0 + x1) / 2;
    const midY = (y0 + y1) / 2;
    const behindText = midX > text.x - 16 && midX < text.x + text.width + 6 && midY > text.y - 10 && midY < text.y + text.height + 10;
    const distance = Math.hypot(
      Math.max(chip.x - midX, 0, midX - chip.x - chip.size),
      Math.max(chip.y - midY, 0, midY - chip.y - chip.size),
    );
    return {
      x0, y0, x1, y1, midX, midY, trace: index, heat: 0, near: Infinity, behindText,
      brightest: behindText ? 0.3 : 1,
      rest: behindText ? 0 : Math.max(0.07, 0.5 - distance / 1200),
    };
  });
  // A trace that passes behind the text anywhere stays dark at rest, and bursts skip it.
  const rest = edges.some((e) => e.behindText) ? 0 : edges.reduce((sum, e) => sum + e.rest, 0) / edges.length;
  return { points, edges, rest, phase, pin, jumps: [null, null], arriving: [] };
}

/** Short dotted jumps from the end of one trace to the side of a neighbour. */
function connect(traces, owner, idOf, columns, rows, random) {
  /** @type {Jump[]} */
  const jumps = [];
  traces.forEach((trace, from) => {
    if (trace.rest <= 0) return;
    for (const end of /** @type {const} */ ([0, 1])) {
      if (trace.pin && end === 0) continue;
      const [endX, endY] = trace.points[end ? trace.points.length - 1 : 0];
      const options = DIRECTIONS
        .map(([dx, dy]) => [endX / GRID + dx, endY / GRID + dy])
        .filter(([x, y]) => x >= 0 && y >= 0 && x <= columns && y <= rows)
        .map(([x, y]) => ({ x, y, owner: owner.get(idOf(x, y)) }))
        .filter((o) => o.owner && o.owner[0] !== from && traces[o.owner[0]].rest > 0);
      if (!options.length) continue;
      const target = options[Math.floor(random() * options.length)];
      const [to, at] = target.owner;
      /** @type {Jump} */
      const jump = { x0: endX, y0: endY, x1: target.x * GRID, y1: target.y * GRID, heat: 0, rest: trace.rest, from, end, to, at };
      trace.jumps[end] = jump;
      traces[to].arriving.push(jump);
      jumps.push(jump);
    }
  });
  return jumps;
}

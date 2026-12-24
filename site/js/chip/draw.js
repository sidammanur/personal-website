/** Draws the chip, its traces and its wires. */

const GOLD = '#C79B4B';
const LIT = '#F0CF8B';
const BURST = '#F7DDA2';
const PLUM = '#21181D';
const CHIP = '#2E2228';
const LABEL = '#F7EFE3';
const MEMORY = ['#57613F', '#6B4058', '#4C4448'];
const MEMORY_GRID = 'rgba(240,231,218,.16)';
/** One dash per grid step: 14 on, 6 off, centred on the step. */
const DASH = [14, 6];

/**
 * @param {CanvasRenderingContext2D} context
 * @param {ReturnType<typeof import('./layout.js').layoutChip>} layout
 * @param {number} time in seconds
 * @param {boolean} still draw the resting state, for reduced motion
 */
export function drawChip(context, layout, time, still) {
  context.lineJoin = 'round';
  drawTraces(context, layout.traces, time, still);
  drawJumps(context, layout.jumps);
  drawLitEdges(context, layout.edges, time, still);
  drawBody(context, layout);
  drawCells(context, layout.cells, time, still);
  for (const wire of layout.wires) drawWire(context, wire, time, still);
  drawBlocks(context, layout);
}

function path(context, points) {
  context.beginPath();
  points.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
}

function dot(context, x, y, radius) {
  context.beginPath();
  context.arc(x, y, radius, 0, 7);
  context.fill();
}

function drawTraces(context, traces, time, still) {
  context.strokeStyle = context.fillStyle = GOLD;
  context.lineCap = 'butt';
  context.lineWidth = 1.2;
  context.lineDashOffset = -3;
  for (const trace of traces) {
    if (trace.rest <= 0) continue;
    const alpha = trace.rest * (still ? 1 : 0.8 + 0.2 * Math.sin(time * 1.7 + trace.phase));
    context.globalAlpha = alpha;
    context.setLineDash(DASH);
    path(context, trace.points);
    context.stroke();
    if (trace.pin) {
      context.setLineDash([]);
      context.globalAlpha = 0.8;
      path(context, [trace.pin, trace.points[0]]);
      context.stroke();
      context.globalAlpha = alpha;
    } else {
      dot(context, ...trace.points[0], 2.8);
    }
    dot(context, ...trace.points[trace.points.length - 1], 2.8);
  }
  context.setLineDash([]);
}

function drawJumps(context, jumps) {
  for (const jump of jumps) {
    const lit = jump.heat > 0.1;
    context.fillStyle = lit ? BURST : GOLD;
    context.globalAlpha = Math.max(jump.rest, jump.heat);
    for (const along of [0.35, 0.55, 0.75]) {
      dot(context, jump.x0 + (jump.x1 - jump.x0) * along, jump.y0 + (jump.y1 - jump.y0) * along, lit ? 1.7 : 1);
    }
  }
}

function drawLitEdges(context, edges, time, still) {
  context.strokeStyle = BURST;
  context.lineCap = 'round';
  context.lineWidth = 2;
  for (const edge of edges) {
    if (edge.heat < 0.02) continue;
    // Lit dashes shiver sideways a little.
    const shiver = still || edge.behindText ? 0 : Math.sin(time * 46 + edge.midX * 0.09 + edge.midY * 0.07) * 0.9 * edge.heat;
    const upright = edge.x0 === edge.x1;
    const shiftX = upright ? shiver : 0;
    const shiftY = upright ? 0 : shiver;
    const insetX = (edge.x1 - edge.x0) * 0.17;
    const insetY = (edge.y1 - edge.y0) * 0.17;
    context.globalAlpha = edge.heat * edge.brightest;
    path(context, [[edge.x0 + insetX + shiftX, edge.y0 + insetY + shiftY], [edge.x1 - insetX + shiftX, edge.y1 - insetY + shiftY]]);
    context.stroke();
  }
  context.globalAlpha = 1;
}

function drawBody(context, { chip, pins, blocks, memory }) {
  const { x, y, size } = chip;
  context.fillStyle = GOLD;
  for (const pin of pins.top) {
    context.fillRect(pin - 2, y - 9, 4, 9);
    context.fillRect(pin - 2, y + size, 4, 9);
  }
  for (const pin of pins.right) context.fillRect(x + size, pin - 2, 9, 4);
  for (const block of blocks) context.fillRect(x - 9, Math.round(block.y + block.height / 2) - 2, 9, 4);

  context.fillStyle = CHIP;
  context.fillRect(x, y, size, size);
  context.strokeStyle = GOLD;
  context.lineWidth = 1.5;
  context.strokeRect(x, y, size, size);
  const inset = size * 0.032;
  context.lineWidth = 1;
  context.globalAlpha = 0.4;
  context.strokeRect(x + inset, y + inset, size - 2 * inset, size - 2 * inset);
  context.globalAlpha = 1;

  context.strokeStyle = MEMORY_GRID;
  memory.forEach((bank, i) => {
    context.fillStyle = MEMORY[i];
    context.fillRect(bank.x, bank.y, bank.width, bank.height);
    context.beginPath();
    for (let gx = bank.x + 6; gx < bank.x + bank.width; gx += 6) { context.moveTo(gx, bank.y); context.lineTo(gx, bank.y + bank.height); }
    for (let gy = bank.y + 6; gy < bank.y + bank.height; gy += 6) { context.moveTo(bank.x, gy); context.lineTo(bank.x + bank.width, gy); }
    context.stroke();
  });
}

function drawCells(context, cells, time, still) {
  for (const cell of cells) {
    const lit = !still && Math.sin(time * 2.2 + cell.tint * 40) > 0.93;
    if (lit) context.fillStyle = LIT;
    else if (cell.tint < 0.2) context.fillStyle = '#8A5A36';
    else if (cell.tint < 0.4) context.fillStyle = '#6B4058';
    else context.fillStyle = '#54474D';
    context.fillRect(cell.x, cell.y, cell.width, 4);
  }
}

/** A wire swings like a string: each straight run bows sideways, still at both ends. */
function drawWire(context, wire, time, still) {
  const swing = still ? 0 : 0.55 + wire.swing * 5;
  const color = wire.heat > 0.4 ? LIT : GOLD;
  context.strokeStyle = context.fillStyle = color;
  context.globalAlpha = 0.75 + 0.25 * wire.heat;
  context.lineWidth = 1.3 + wire.heat * 1.2;
  context.lineCap = 'round';
  context.beginPath();
  context.moveTo(...wire.points[0]);
  wire.points.slice(1).forEach(([x1, y1], i) => {
    const [x0, y0] = wire.points[i];
    const length = Math.abs(x1 - x0) + Math.abs(y1 - y0);
    const pieces = Math.max(1, Math.round(length / 5));
    const upright = x0 === x1;
    const reach = swing * Math.min(1, length / 34) * Math.sin(time * 52 + wire.phase + i + 1);
    for (let piece = 1; piece <= pieces; piece++) {
      const along = piece / pieces;
      const bow = Math.sin(Math.PI * along) * reach;
      context.lineTo(x0 + (x1 - x0) * along + (upright ? bow : 0), y0 + (y1 - y0) * along + (upright ? 0 : bow));
    }
  });
  context.stroke();
  context.globalAlpha = 1;
  dot(context, ...wire.points[0], 3.5);
  const [tipX, tipY] = wire.points[3];
  path(context, [[tipX, tipY], [tipX - 9, tipY - 5.5], [tipX - 9, tipY + 5.5]]);
  context.closePath();
  context.fill();
}

function drawBlocks(context, { chip, blocks }) {
  context.textBaseline = 'middle';
  context.font = `500 ${chip.size < 340 ? 15 : 17}px 'Familjen Grotesk', sans-serif`;
  for (const block of blocks) {
    context.fillStyle = block.color;
    context.fillRect(block.x, block.y, block.width, block.height);
    context.globalAlpha = block.heat;
    context.fillStyle = LIT;
    context.fillRect(block.x, block.y, block.width, block.height);
    context.globalAlpha = 1;
    context.fillStyle = block.heat > 0.5 ? PLUM : LABEL;
    context.fillText(block.name, block.x + 12, block.y + block.height / 2 + 1);
  }
}

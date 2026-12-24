/** Draws a model, its labels and their leader lines. */
import { arrange, boundsOf } from './geometry.js';
import { PIXELS } from './models.js';

const CREAM = '#EFE4D2';
const LABEL = '#F0E7DA';
const LEADER = '#A9A98F';
const BACKGROUND = '#2A3027';
const LABEL_LINE = 24;
const DIMMED = 0.28;
const DIMMED_LABEL = 0.4;
/** Narrower than this, the list under the model does the labelling. */
const LEAST_FOR_LABELS = 560;

/** @typedef {{ part: number, name: string, left: number, top: number, right: number, bottom: number, leftY: number, rightY: number, labelLeft: boolean }} Tag */

const shades = new Map();
/** @param {string} hex @param {number} light */
function tint(hex, light) {
  const key = `${hex}${Math.round(light * 200)}`;
  let color = shades.get(key);
  if (!color) {
    const value = parseInt(hex.slice(1), 16);
    const channels = [value >> 16, (value >> 8) & 255, value & 255].map((c) => Math.min(255, Math.round(c * light)));
    color = `rgb(${channels.join()})`;
    shades.set(key, color);
  }
  return color;
}

/** How large the model can be and still fit at this angle, fully apart. */
function scaleToFit(model, yaw, width, height, labels) {
  const bounds = boundsOf(arrange(model, yaw, 1));
  const spareY = model.alongX ? 110 : 36;
  return Math.min((width - labels.before - labels.after - 24) / (bounds.right - bounds.left), (height - spareY) / (bounds.bottom - bounds.top));
}

/**
 * @param {CanvasRenderingContext2D} context
 * @param {{ model: import('./geometry.js').Model, yaw: number, apart: number, highlighted: number, width: number, height: number }} view
 * @returns {{ part: number, points: number[][] }[]} what was drawn, far to near, for finding what's under the pointer
 */
export function drawModel(context, { model, yaw, apart, highlighted, width, height }) {
  const labelled = width > LEAST_FOR_LABELS;
  const labels = { before: labelled && model.labelBothSides ? 150 : 0, after: labelled && !model.alongX ? 160 : 0 };
  // Sized for the opening angle, and smaller only where a turn would push it out of the frame.
  const scale = Math.min(scaleToFit(model, model.yaw, width, height, labels), scaleToFit(model, yaw, width, height, labels));
  const items = arrange(model, yaw, apart);
  const bounds = boundsOf(items);
  const originX = labels.before + (width - labels.before - labels.after) / 2 - (scale * (bounds.left + bounds.right)) / 2;
  const originY = height / 2 - (scale * (bounds.top + bounds.bottom)) / 2;

  /** @type {Tag[]} */
  const tags = model.parts.map((part, index) => ({
    part: index, name: part.name, labelLeft: Boolean(part.labelLeft), left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity, leftY: 0, rightY: 0,
  }));
  const drawn = [];
  context.lineJoin = 'round';
  context.lineWidth = 0.7;
  for (const { part, solid, faces } of items) {
    context.globalAlpha = highlighted >= 0 && highlighted !== part ? DIMMED : 1;
    const tag = tags[part];
    const plainEdges = solid.pixels || solid.outline.length > 9;
    for (const face of faces) {
      const points = face.points.map(([x, y]) => [originX + x * scale, originY + y * scale]);
      for (const [x, y] of points) {
        if (x > tag.right) { tag.right = x; tag.rightY = y; }
        if (x < tag.left) { tag.left = x; tag.leftY = y; }
        tag.top = Math.min(tag.top, y);
        tag.bottom = Math.max(tag.bottom, y);
      }
      polygon(context, points);
      context.fillStyle = tint(solid.color, face.light);
      context.fill();
      context.strokeStyle = plainEdges ? context.fillStyle : tint(solid.color, face.light * 0.8);
      context.stroke();
      if (solid.pixels) drawPixels(context, points, solid, face);
      drawn.push({ part, points });
    }
  }
  context.globalAlpha = 1;
  if (labelled && apart >= 0.35) {
    drawLabels(context, model, tags, highlighted, Math.min(1, (apart - 0.35) / 0.4), width, height, Math.cos(yaw) < 0);
  }
  return drawn;
}

function polygon(context, points) {
  context.beginPath();
  points.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
  context.closePath();
}

/** A grid of slightly different shades, darker around a light middle. */
function drawPixels(context, [a, b, c, d], solid, face) {
  const mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  const at = (u, v) => mix(mix(a, b, u), mix(d, c, u), v);
  const middle = (PIXELS - 1) / 2;
  for (let i = 0; i < PIXELS; i++) {
    for (let j = 0; j < PIXELS; j++) {
      const ring = Math.max(Math.abs(i - middle), Math.abs(j - middle));
      const shade = solid.pixels[face.side * PIXELS * PIXELS + i * PIXELS + j] * (ring === 1 ? 0.62 : 1);
      polygon(context, [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([u, v]) => at(u / PIXELS, v / PIXELS)));
      context.fillStyle = tint(ring === 0 ? CREAM : solid.color, face.light * shade);
      context.fill();
    }
  }
}

function drawLabels(context, model, tags, highlighted, opacity, width, height, turnedAround) {
  context.font = "500 17px 'Familjen Grotesk', sans-serif";
  context.textBaseline = 'middle';
  context.fillStyle = LABEL;

  const label = (tag, from, to, textX, textY, align) => {
    context.globalAlpha = opacity * (highlighted >= 0 && highlighted !== tag.part ? DIMMED_LABEL : 1);
    context.strokeStyle = LEADER;
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(from[0], from[1]);
    context.lineTo(to[0], to[1]);
    context.stroke();
    context.textAlign = align;
    // Turned some ways, a name lands on a part. An outline keeps it readable.
    context.strokeStyle = BACKGROUND;
    context.lineWidth = 4;
    context.strokeText(tag.name, textX, textY);
    context.fillText(tag.name, textX, textY);
  };

  if (model.alongX) labelAboveAndBelow();
  else if (model.labelBothSides) { labelSide(true); labelSide(false); } else labelColumn();
  context.globalAlpha = 1;
  context.textAlign = 'left';

  /** Alternate below and above, left to right. */
  function labelAboveAndBelow() {
    const ordered = [...tags].sort((a, b) => a.left - b.left);
    const lastEnd = [-Infinity, -Infinity];
    ordered.forEach((tag, i) => {
      const above = i % 2;
      const x = (tag.left + tag.right) / 2;
      const half = context.measureText(tag.name).width / 2;
      const y = Math.max(12, Math.min(height - 12, above ? tag.top - 28 : tag.bottom + 30));
      // Turned end on, the parts bunch up, so keep the names from running into each other.
      const textX = Math.max(lastEnd[above] + 12 + half, half + 2, Math.min(width - half - 2, x));
      lastEnd[above] = textX + half;
      label(tag, [x, above ? tag.top - 4 : tag.bottom + 4], [textX, above ? y + 11 : y - 11], textX, y, 'center');
    });
  }

  /** Beside each part, on its own side. The sides swap when the model is turned around. */
  function labelSide(left) {
    let y = -Infinity;
    tags.filter((tag) => (tag.labelLeft !== turnedAround) === left)
      .map((tag) => {
        const leftY = turnedAround ? tag.leftY : (tag.top + tag.bottom) / 2;
        return { ...tag, anchorY: left ? leftY : tag.rightY };
      })
      .sort((a, b) => a.anchorY - b.anchorY)
      .forEach((tag) => {
        y = Math.max(tag.anchorY, y + LABEL_LINE);
        const room = context.measureText(tag.name).width + 2;
        const x = left ? Math.max(room, Math.min(turnedAround ? Infinity : 136, tag.left - 24)) : Math.min(width - room, tag.right + 34);
        label(tag, [left ? tag.left - 3 : tag.right + 4, tag.anchorY], [left ? x + 7 : x - 7, y], x, y, left ? 'right' : 'left');
      });
  }

  /** One column to the right of everything. */
  function labelColumn() {
    const x = Math.min(width - 150, Math.max(...tags.map((tag) => tag.right)) + 22);
    let y = -Infinity;
    const placed = [...tags].sort((a, b) => a.rightY - b.rightY).map((tag) => {
      y = Math.max(tag.rightY, y + LABEL_LINE);
      return { tag, y };
    });
    const overflow = Math.max(0, y - (height - 14));
    for (const item of placed) {
      label(item.tag, [item.tag.right + 4, item.tag.rightY], [x - 8, item.y - overflow], x, item.y - overflow, 'left');
    }
  }
}

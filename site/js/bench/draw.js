/** Draws a model on a 2D canvas. */
import { arrange, boundsOf } from './geometry.js';
import { marginsFor } from './labels.js';

const LIGHT = '#C79B4B';
const BACKGROUND = '#2A3027';
const DIMMED = 0.28;

/** @param {string} a @param {string} b @param {number} amount how much of b */
function mix(a, b, amount) {
  const channel = (hex, i) => parseInt(hex.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(channel(a, i) + (channel(b, i) - channel(a, i)) * amount).toString(16).padStart(2, '0')).join('')}`;
}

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
 * @param {{ model: Model, yaw: number, apart: number, highlighted: number, width: number, height: number, edgeColor: string, lightLevel: number }} view
 * @returns {{ faces: { part: number, points: number[][] }[], lights: number[][], tags: ModelTag[] }} the faces drawn, far to near, where the lights are, and where each part is
 */
export function drawModel(context, { model, yaw, apart, highlighted, width, height, edgeColor, lightLevel }) {
  const labels = marginsFor(model, width);
  // Sized for the opening angle, and smaller only where a turn would push it out of the frame.
  const scale = Math.min(scaleToFit(model, model.yaw, width, height, labels), scaleToFit(model, yaw, width, height, labels));
  const items = arrange(model, yaw, apart);
  const bounds = boundsOf(items);
  const originX = labels.before + (width - labels.before - labels.after) / 2 - (scale * (bounds.left + bounds.right)) / 2;
  const originY = height / 2 - (scale * (bounds.top + bounds.bottom)) / 2;

  /** @type {ModelTag[]} */
  const tags = model.parts.map((part, index) => ({
    part: index, name: part.name, labelLeft: Boolean(part.labelLeft), left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity, leftY: 0, rightY: 0,
  }));
  const drawn = [];
  /** @type {number[][]} */
  const lights = [];
  context.lineJoin = 'round';
  context.lineWidth = 0.7;
  for (const { part, solid, faces } of items) {
    const dimmed = highlighted >= 0 && highlighted !== part;
    context.globalAlpha = dimmed && !model.opaque ? DIMMED : 1;
    let color = solid.look === 'light' ? mix(solid.color, LIGHT, lightLevel * 0.85) : solid.look === 'edges' ? edgeColor : solid.color;
    if (dimmed && model.opaque) color = mix(color, BACKGROUND, 0.65);
    const tag = tags[part];
    const plainEdges = solid.outline.length > 9;
    for (const face of faces) {
      const points = face.points.map(([x, y]) => /** @type {XY} */ ([originX + x * scale, originY + y * scale]));
      // A label points at what moves with its part, not at a cover that comes off separately.
      for (const [x, y] of solid.lift === undefined ? points : []) {
        if (x > tag.right) { tag.right = x; tag.rightY = y; }
        if (x < tag.left) { tag.left = x; tag.leftY = y; }
        tag.top = Math.min(tag.top, y);
        tag.bottom = Math.max(tag.bottom, y);
      }
      polygon(context, points);
      if (solid.look === 'edges') {
        context.strokeStyle = color;
        context.lineWidth = 1.5;
        context.stroke();
        context.lineWidth = 0.7;
        continue;
      }
      // A light shines the same from every side.
      const light = solid.look === 'light' ? 1 : face.light;
      context.fillStyle = tint(color, light);
      context.fill();
      context.strokeStyle = plainEdges ? context.fillStyle : tint(color, light * 0.8);
      context.stroke();
      if (solid.look === 'light') lights.push(points[0]);
      drawn.push({ part, points });
    }
  }
  context.globalAlpha = 1;
  return { faces: drawn, lights, tags };
}

function polygon(context, points) {
  context.beginPath();
  points.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
  context.closePath();
}

/** The names beside a model's parts, with their leader lines. They're real HTML over the canvas, so they can be focused. */

const SVG = 'http://www.w3.org/2000/svg';
const LINE = 24;
/** Narrower than this, there's no room for names, so the text under the model lists the parts instead. */
const LEAST_WIDTH = 560;

/** @param {number} width */
export const hasRoom = (width) => width > LEAST_WIDTH;

/** The space names need on each side of a model. @param {{ labelBothSides?: boolean, alongX?: boolean }} model @param {number} width */
export const marginsFor = (model, width) => ({
  before: hasRoom(width) && model.labelBothSides ? 150 : 0,
  after: hasRoom(width) && !model.alongX ? 160 : 0,
});

/**
 * Where each name and its line go.
 * @param {{ labelBothSides?: boolean, alongX?: boolean }} model
 * @param {ModelTag[]} tags where the parts are on screen
 * @param {{ width: number, height: number, turnedAround: boolean, measure: (name: string) => number }} view
 * @returns {PlacedLabel[]}
 */
export function placeLabels(model, tags, { width, height, turnedAround, measure }) {
  if (model.alongX) return aboveAndBelow();
  if (model.labelBothSides) return [...side(true), ...side(false)];
  return column();

  /** Alternate below and above, left to right. @returns {PlacedLabel[]} */
  function aboveAndBelow() {
    /** @type {{ x: number, y: number, half: number }[]} */
    const taken = [];
    return [...tags].sort((a, b) => a.left - b.left).map((tag, i) => {
      const above = i % 2;
      const x = (tag.left + tag.right) / 2;
      const half = measure(tag.name) / 2;
      const textX = Math.max(half + 2, Math.min(width - half - 2, x));
      const start = Math.max(12, Math.min(height - 12, above ? tag.top - 28 : tag.bottom + 30));
      // Turned end on, the parts bunch up. Move a name further out until it's clear of the others, or inwards if there's no room.
      const isFree = (y) => y >= 12 && y <= height - 12
        && taken.every((other) => Math.abs(other.y - y) >= LINE || Math.abs(other.x - textX) >= other.half + half + 12);
      const out = above ? -1 : 1;
      const steps = Array.from({ length: Math.ceil(height / 4) }, (_, step) => step * 4);
      const y = [...steps.map((d) => start + out * d), ...steps.map((d) => start - out * d)].find(isFree) ?? start;
      taken.push({ x: textX, y, half });
      return { part: tag.part, from: [x, above ? tag.top - 4 : tag.bottom + 4], to: [textX, above ? y + 11 : y - 11], x: textX, y, align: 'centre' };
    });
  }

  /** Beside each part, on its own side. The sides swap when the model is turned around. @returns {PlacedLabel[]} */
  function side(left) {
    let y = -Infinity;
    return tags.filter((tag) => (tag.labelLeft !== turnedAround) === left)
      .map((tag) => {
        const leftY = turnedAround ? tag.leftY : (tag.top + tag.bottom) / 2;
        return { ...tag, anchorY: left ? leftY : tag.rightY };
      })
      .sort((a, b) => a.anchorY - b.anchorY)
      .map((tag) => {
        y = Math.max(tag.anchorY, y + LINE);
        const room = measure(tag.name) + 2;
        const x = left ? Math.max(room, Math.min(turnedAround ? Infinity : 136, tag.left - 24)) : Math.min(width - room, tag.right + 34);
        return { part: tag.part, from: [left ? tag.left - 3 : tag.right + 4, tag.anchorY], to: [left ? x + 7 : x - 7, y], x, y, align: left ? 'right' : 'left' };
      });
  }

  /** One column to the right of everything. @returns {PlacedLabel[]} */
  function column() {
    const x = Math.min(width - 150, Math.max(...tags.map((tag) => tag.right)) + 22);
    let y = -Infinity;
    const placed = [...tags].sort((a, b) => a.rightY - b.rightY).map((tag) => {
      y = Math.max(tag.rightY, y + LINE);
      return { tag, y };
    });
    const overflow = Math.max(0, y - (height - 14));
    return placed.map((item) => (
      { part: item.tag.part, from: [item.tag.right + 4, item.tag.rightY], to: [x - 8, item.y - overflow], x, y: item.y - overflow, align: 'left' }));
  }
}

/**
 * @param {HTMLElement} root
 * @param {(part: number) => void} onPoint called with a part's index, or -1
 */
export function createLabels(root, onPoint) {
  const lines = document.createElementNS(SVG, 'svg');
  lines.setAttribute('aria-hidden', 'true');
  const ruler = /** @type {CanvasRenderingContext2D} */ (document.createElement('canvas').getContext('2d'));
  /** @type {HTMLElement[]} */
  let names = [];
  /** @type {SVGLineElement[]} */
  let leaders = [];

  return {
    /** Parts in the list get a button, because pointing at one lights its line. @param {string[]} parts @param {Set<string>} listed @param {boolean} gold */
    show(parts, listed, gold) {
      names = parts.map((name, part) => {
        const element = document.createElement(listed.has(name) ? 'button' : 'span');
        element.textContent = name;
        if (element instanceof HTMLButtonElement) {
          element.type = 'button';
          element.classList.toggle('modded', gold);
          linkToPart(element, part, onPoint);
        }
        return element;
      });
      leaders = parts.map(() => /** @type {SVGLineElement} */ (document.createElementNS(SVG, 'line')));
      lines.replaceChildren(...leaders);
      root.replaceChildren(lines, ...names);
    },
    hide() { root.hidden = true; },
    /**
     * @param {{ labelBothSides?: boolean, alongX?: boolean }} model @param {ModelTag[]} tags
     * @param {{ width: number, height: number, turnedAround: boolean, apart: number, highlighted: number }} view
     */
    place(model, tags, view) {
      // Names fade in once the parts have room between them.
      const opacity = tags.length && hasRoom(view.width) ? Math.max(0, Math.min(1, (view.apart - 0.35) / 0.4)) : 0;
      root.hidden = opacity === 0;
      if (!opacity) return;
      root.style.opacity = String(opacity);
      ruler.font = "500 17px 'Familjen Grotesk', sans-serif";
      for (const { part, from, to, x, y, align } of placeLabels(model, tags, { ...view, measure: (name) => ruler.measureText(name).width })) {
        const name = names[part];
        const dimmed = view.highlighted >= 0 && view.highlighted !== part;
        name.style.left = `${x}px`;
        name.style.top = `${y}px`;
        name.dataset.align = align;
        name.classList.toggle('dimmed', dimmed);
        name.classList.toggle('lit', view.highlighted === part);
        leaders[part].classList.toggle('dimmed', dimmed);
        [from[0], from[1], to[0], to[1]].forEach((value, i) => leaders[part].setAttribute(['x1', 'y1', 'x2', 'y2'][i], value.toFixed(1)));
      }
    },
  };
}

/** Pointing at, focusing or tapping an element picks out its part. @param {HTMLElement} element @param {number} part @param {(part: number) => void} onPoint */
export function linkToPart(element, part, onPoint) {
  for (const event of ['pointerenter', 'focusin', 'click']) element.addEventListener(event, () => onPoint(part));
  for (const event of ['pointerleave', 'focusout']) element.addEventListener(event, () => onPoint(-1));
}

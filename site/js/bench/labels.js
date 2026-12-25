/** The names beside a model's parts, with their leader lines. They're real HTML over the canvas, so they can be focused. */

const SVG = 'http://www.w3.org/2000/svg';
const LINE = 24;
/** Narrower than this, there's no room for names, so the text under the model lists the parts instead. */
const LEAST_WIDTH = 560;

/** @param {number} width */
export const hasRoom = (width) => width > LEAST_WIDTH;

/** The space names need on each side of a model. @param {{ file?: string, alongX?: boolean }} model @param {number} width */
export const marginsFor = (model, width) => {
  if (!hasRoom(width)) return { before: 0, after: 0 };
  if (model.file) return { before: 96, after: 96 };
  return { before: 0, after: model.alongX ? 0 : 160 };
};

/**
 * Where each name and its line go.
 * @param {{ alongX?: boolean }} model
 * @param {ModelTag[]} tags where the parts are on screen
 * @param {{ width: number, height: number, measure: (name: string) => number }} view
 * @returns {PlacedLabel[]}
 */
export function placeLabels(model, tags, { width, height, measure }) {
  return model.alongX ? aboveAndBelow() : column();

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

/** How long a line is at least, how tall a name is, and the clear space around it. */
const REACH = 26;
const TALL = 20;
const CLEAR = 5;
/** How far a name may slide along from the spot its line points at. */
const SLIDES = [0, -14, 14, -28, 28, -42, 42, -60, 60, -80, 80];

/** Do the lines from a to b and from c to d cross? @param {XY} a @param {XY} b @param {XY} c @param {XY} d */
function cross(a, b, c, d) {
  const turn = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
}

/**
 * Names for a 3D model. Each goes in empty space beside its part, and no line crosses another part, name or line.
 * A part that's boxed in on every side gets no name until it can be reached.
 * @param {string[]} names
 * @param {PartMap} map which part is seen at each spot
 * @param {{ width: number, height: number, measure: (name: string) => number, before?: Map<number, PlacedLabel> }} view
 *   `before` is where the names were last time, so they don't jump about while the model turns
 * @returns {PlacedLabel[]}
 */
export function placeAround(names, map, { width, height, measure, before = new Map() }) {
  const { cells, columns, rows, size } = map;
  // How many filled cells there are above and left of each spot, so any box can be checked at once.
  const filled = new Uint32Array((columns + 1) * (rows + 1));
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      filled[(y + 1) * (columns + 1) + x + 1] = Number(cells[y * columns + x] > 0) + filled[y * (columns + 1) + x + 1] + filled[(y + 1) * (columns + 1) + x] - filled[y * (columns + 1) + x];
    }
  }
  const isEmpty = (left, top, right, bottom) => {
    const at = (value, most) => Math.max(0, Math.min(most, value));
    const [x0, x1] = [at(Math.floor(left / size), columns), at(Math.ceil(right / size), columns)];
    const [y0, y1] = [at(Math.floor(top / size), rows), at(Math.ceil(bottom / size), rows)];
    return filled[y1 * (columns + 1) + x1] - filled[y0 * (columns + 1) + x1] - filled[y1 * (columns + 1) + x0] + filled[y0 * (columns + 1) + x0] === 0;
  };
  /** A line from the edge of a part may only pass through empty space. */
  const isClear = (from, to) => {
    const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / size);
    for (let i = 0; i <= steps; i++) {
      const x = Math.floor((from[0] + ((to[0] - from[0]) * i) / steps) / size);
      const y = Math.floor((from[1] + ((to[1] - from[1]) * i) / steps) / size);
      if (x >= 0 && y >= 0 && x < columns && y < rows && cells[y * columns + x]) return false;
    }
    return true;
  };

  /** The spots on each part that can be seen from outside, looking along a row or a column. @type {{ at: XY, way: XY }[][]} */
  const spots = names.map(() => []);
  const look = (x, y, stepX, stepY) => {
    while (x >= 0 && y >= 0 && x < columns && y < rows) {
      const part = cells[y * columns + x];
      if (part) {
        spots[part - 1]?.push({ at: [(x + 0.5 - stepX) * size, (y + 0.5 - stepY) * size], way: [-stepX, -stepY] });
        return;
      }
      x += stepX;
      y += stepY;
    }
  };
  for (let y = 0; y < rows; y++) { look(0, y, 1, 0); look(columns - 1, y, -1, 0); }
  for (let x = 0; x < columns; x++) { look(x, 0, 0, 1); look(x, rows - 1, 0, -1); }

  /** Every place a name could go, best first. */
  const options = names.map((name, part) => {
    const half = measure(name) / 2;
    const last = before.get(part);
    const middle = [0, 1].map((axis) => spots[part].reduce((sum, { at }) => sum + at[axis], 0) / spots[part].length);
    return spots[part].flatMap(({ at, way }) => SLIDES.flatMap((slide) => {
      const sideways = way[0] !== 0;
      const y = sideways ? at[1] + slide : at[1] + way[1] * (REACH + TALL / 2);
      let x = sideways ? at[0] + way[0] * (REACH + half) : at[0] + slide;
      const box = () => ({ left: x - half - CLEAR, right: x + half + CLEAR, top: y - TALL / 2 - 2, bottom: y + TALL / 2 + 2 });
      const inside = () => { const b = box(); return b.left >= 0 && b.right <= width && b.top >= 0 && b.bottom <= height; };
      while (sideways && inside() && !isEmpty(box().left, box().top, box().right, box().bottom)) x += way[0] * 10;
      const { left, right, top, bottom } = box();
      if (!inside() || !isEmpty(left, top, right, bottom)) return [];
      /** @type {XY} */
      const to = sideways ? [x - way[0] * (half + 6), y] : [x, y - way[1] * (TALL / 2)];
      const cost = Math.hypot(to[0] - at[0], to[1] - at[1]) + Math.abs(slide) * 0.6 + (sideways ? 0 : 24)
        + Math.hypot(at[0] - middle[0], at[1] - middle[1]) * 0.12 + (last ? Math.hypot(x - last.x, y - last.y) * 0.35 : 0);
      return [{ part, from: at, to, x, y, align: /** @type {const} */ ('centre'), box: box(), cost }];
    })).sort((a, b) => a.cost - b.cost);
  });

  // The hardest to place go first. If one is left out anyway, it goes to the front and everything is placed again.
  let order = names.map((_, part) => part).filter((part) => options[part].length).sort((a, b) => options[a].length - options[b].length);
  /** @type {(PlacedLabel & { box: { left: number, right: number, top: number, bottom: number } })[]} */
  let best = [];
  for (let attempt = 0; attempt < names.length; attempt++) {
    /** @type {typeof best} */
    const placed = [];
    const throughBox = (from, to, { left, right, top, bottom }) => (
      cross(from, to, [left, top], [right, bottom]) || cross(from, to, [left, bottom], [right, top]));
    let missing = -1;
    for (const part of order) {
      const choice = options[part].find((option) => (
        placed.every((other) => (
          (option.box.right <= other.box.left || other.box.right <= option.box.left || option.box.bottom <= other.box.top || other.box.bottom <= option.box.top)
          && !cross(option.from, option.to, other.from, other.to) && !throughBox(option.from, option.to, other.box) && !throughBox(other.from, other.to, option.box)))
        && isClear(option.from, option.to)));
      if (choice) placed.push(choice);
      else if (missing < 0) missing = part;
    }
    if (placed.length > best.length) best = placed;
    if (missing < 0) break;
    order = [missing, ...order.filter((part) => part !== missing)];
  }
  return best;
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
  /** Where a 3D model's names are now. @type {Map<number, PlacedLabel>} */
  let around = new Map();

  return {
    /** Parts in the list get a button, because pointing at one lights its line. @param {string[]} parts @param {Set<string>} listed @param {boolean} gold */
    show(parts, listed, gold) {
      around = new Map();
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
     * @param {{ alongX?: boolean }} model @param {ModelTag[]} tags
     * @param {{ width: number, height: number, apart: number, highlighted: number, map?: PartMap | null }} view a 3D model has a map instead of tags
     */
    place(model, tags, view) {
      // Names fade in once the parts have room between them.
      const opacity = (tags.length || view.map) && hasRoom(view.width) ? Math.max(0, Math.min(1, (view.apart - 0.35) / 0.4)) : 0;
      root.hidden = opacity === 0;
      if (!opacity) return;
      root.style.opacity = String(opacity);
      ruler.font = "500 17px 'Familjen Grotesk', sans-serif";
      const measure = (name) => ruler.measureText(name).width;
      const placed = view.map
        ? placeAround(names.map((name) => name.textContent ?? ''), view.map, { ...view, measure, before: around })
        : placeLabels(model, tags, { ...view, measure });
      if (view.map) around = new Map(placed.map((label) => [label.part, label]));
      const shown = new Set(placed.map(({ part }) => part));
      names.forEach((name, part) => { name.hidden = !shown.has(part); leaders[part].classList.toggle('gone', name.hidden); });
      for (const { part, from, to, x, y, align } of placed) {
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

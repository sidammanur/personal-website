/** The chip on the page: measuring, the animation loop, pointing, block links and the sound button. */
import { boxWithin, byId, prepareCanvas } from '../canvas.js';
import { createBursts } from './bursts.js';
import { drawChip } from './draw.js';
import { layoutChip } from './layout.js';
import { createSound } from './sound.js';

const FRAME_MS = 14;
const GLOW_RADIUS = 180;
const TRACE_RADIUS = 11;
const NOWHERE = -999;

/** Where the first line of a bullet really ends. @param {Element} item @param {Element} root */
function firstLineEnd(item, root) {
  const range = document.createRange();
  range.selectNodeContents(item);
  const boxes = [...range.getClientRects()].filter((box) => box.width > 1);
  const top = Math.min(...boxes.map((box) => box.top));
  const firstLine = boxes.filter((box) => box.top < top + 12);
  const outer = root.getBoundingClientRect();
  return {
    x: Math.max(...firstLine.map((box) => box.right)) - outer.left,
    y: (firstLine[0].top + firstLine[0].bottom) / 2 - outer.top,
  };
}

/** @param {MediaQueryList} reducedMotion */
export function startChip(reducedMotion) {
  const intro = /** @type {HTMLElement} */ (byId('intro'));
  const canvas = /** @type {HTMLCanvasElement} */ (byId('chip-canvas'));
  const chip = byId('chip');
  const text = byId('intro-text');
  const soundButton = byId('sound');
  const motionButton = byId('motion');
  const items = [0, 1, 2, 3, 4, 5].map((i) => /** @type {HTMLElement} */ (intro.querySelector(`[data-wire="${i}"]`)));
  const links = /** @type {HTMLAnchorElement[]} */ ([...chip.children]);
  const sound = createSound();

  /** @type {ReturnType<typeof layoutChip>} */
  let layout;
  /** @type {ReturnType<typeof createBursts>} */
  let bursts;
  let visible = false;
  let paused = false;
  let frame = 0;
  let lastFrame = 0;
  let active = -1;
  let pointer = { x: NOWHERE, y: NOWHERE };
  let overChip = false;

  /** Paused looks and acts just like reduced motion: pointing at things still lights them. */
  const resting = () => paused || reducedMotion.matches;

  function measure() {
    const box = boxWithin(chip, intro);
    const column = boxWithin(/** @type {Element} */ (chip.parentElement), intro);
    layout = layoutChip({
      width: intro.clientWidth,
      height: intro.clientHeight,
      chip: { x: Math.round(box.x), y: Math.round(box.y), size: Math.round(box.width) },
      captionBottom: column.y + column.height,
      text: boxWithin(text, intro),
      lineEnds: items.map((item) => firstLineEnd(item, intro)),
    });
    bursts = createBursts(layout, Math.random);
  }

  /** Light traces near the pointer, and the closest one from end to end. */
  function glow(still) {
    let nearest = TRACE_RADIUS;
    let chosen = -1;
    for (const edge of layout.edges) {
      edge.near = Math.hypot(edge.midX - pointer.x, edge.midY - pointer.y);
      if (edge.near < nearest) { nearest = edge.near; chosen = edge.trace; }
    }
    for (const edge of layout.edges) {
      const target = edge.trace === chosen ? 1 : edge.near < GLOW_RADIUS ? (1 - edge.near / GLOW_RADIUS) ** 1.3 : 0;
      edge.heat = still ? target : edge.heat + (target - edge.heat) * (target > edge.heat ? 0.3 : 0.06);
    }
  }

  function warm(parts, still) {
    parts.forEach((part, i) => {
      const target = i === active ? 1 : 0;
      part.heat = still ? target : part.heat + (target - part.heat) * 0.16;
    });
  }

  function render(now) {
    const still = resting();
    glow(still);
    if (!still) bursts.step(now);
    for (const jump of layout.jumps) jump.heat = still ? 0 : jump.heat * 0.93;
    warm(layout.wires, still);
    warm(layout.blocks, still);
    for (const wire of layout.wires) wire.swing *= 0.965;
    drawChip(prepareCanvas(canvas, intro.clientWidth, intro.clientHeight), layout, now / 1000, still);
  }

  function tick(now) {
    frame = 0;
    if (!visible) return;
    if (resting() || now - lastFrame >= FRAME_MS) {
      lastFrame = now;
      render(now);
    }
    if (!resting()) wake();
  }
  /** Ask for one more frame. At rest that's all that ever runs. */
  function wake() {
    if (!frame && visible) frame = requestAnimationFrame(tick);
  }

  /** Light one wire and its block, or none. @param {number} index */
  function light(index) {
    if (index === active) return;
    active = index;
    if (index >= 0) {
      if (layout.wires[index]) layout.wires[index].swing = 1;
      sound.pluck(index);
    }
    wake();
  }

  /** The block or wire under the pointer, or -1. */
  function wireAt(x, y) {
    const block = layout.blocks.findIndex((b) => x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height);
    if (block >= 0) return block;
    const between = (value, a, b) => value > Math.min(a, b) - 4 && value < Math.max(a, b) + 4;
    return layout.wires.findIndex((wire) => wire.points.some(([x1, y1], i) => {
      if (!i) return false;
      const [x0, y0] = wire.points[i - 1];
      return between(x, x0, x1) && between(y, y0, y1);
    }));
  }

  /** @param {PointerEvent} event */
  function point(event) {
    const box = intro.getBoundingClientRect();
    pointer = { x: event.clientX - box.left, y: event.clientY - box.top };
    const { x, y, size } = layout.chip;
    const near = pointer.x > x - 70 && pointer.x < x + size + 10 && pointer.y > y && pointer.y < y + size;
    if (near) light(wireAt(pointer.x, pointer.y));
    else if (overChip) light(-1);
    overChip = near;
    wake();
  }
  function leave() {
    pointer = { x: NOWHERE, y: NOWHERE };
    overChip = false;
    light(-1);
    wake();
  }
  intro.addEventListener('pointermove', point);
  intro.addEventListener('pointerdown', point);
  intro.addEventListener('pointerleave', leave);
  // A lifted finger isn't pointing at anything any more.
  intro.addEventListener('pointerup', (event) => { if (event.pointerType === 'touch') leave(); });
  intro.addEventListener('pointercancel', leave);

  items.forEach((item, i) => {
    item.addEventListener('pointerenter', () => light(i));
    item.addEventListener('pointerleave', () => light(-1));
    item.addEventListener('focusin', () => light(i));
    item.addEventListener('focusout', () => light(-1));
  });
  links.forEach((link, i) => {
    link.addEventListener('focus', () => light(i));
    link.addEventListener('blur', () => light(-1));
    // Rows on this page may already be in view, so flash the one that was meant.
    link.addEventListener('click', () => {
      const row = items.find((item) => item.id && link.hash === `#${item.id}`);
      if (!row) return;
      row.classList.remove('flash');
      void row.offsetWidth; // restart the animation
      row.classList.add('flash');
    });
  });

  motionButton.addEventListener('click', () => {
    paused = !paused;
    motionButton.textContent = paused ? 'play motion' : 'pause motion';
    wake();
  });

  soundButton.addEventListener('click', () => {
    const on = sound.toggle();
    // The label already says what a press will do, so aria-pressed would contradict it.
    soundButton.classList.toggle('sound-on', on);
    soundButton.textContent = on ? 'mute' : 'turn sound on';
    if (on) sound.pluck(0);
  });

  return {
    element: intro,
    layout() {
      measure();
      if (visible) render(performance.now());
    },
    /** @param {boolean} now */
    setVisible(now) {
      visible = now;
      sound.setAudible(now);
      wake();
    },
    motionChanged: wake,
  };
}

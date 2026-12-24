/** The frame field on the page: drawing, dragging and the button. */
import { boxWithin, byId, prepareCanvas } from '../canvas.js';
import { START_TALL, START_WIDE, bendingEnergy, clampPoint, createOptimizer, toFractions, toPixels, traceField } from './solve.js';

const HEAVY = { color: '#5B2F49', width: 2.6, alpha: 1 };
const THIN = { color: '#6E5548', width: 1, alpha: 0.55 };
/** Space between the text and the lines beside it. */
const TEXT_GAP = 34;
/** With less room than this beside the text, the lines start below it instead. */
const LEAST_BESIDE = 90;
/** The optimizer takes 60 steps a second, however fast the screen or the computer is. */
const STEP_MS = 1000 / 60;
/** The most time one frame can make up for, so a run doesn't jump after a long stall. */
const LONGEST_FRAME = 500;
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** @param {MediaQueryList} reducedMotion */
export function startField(reducedMotion) {
  const section = /** @type {HTMLElement} */ (byId('research'));
  const canvas = /** @type {HTMLCanvasElement} */ (byId('field-canvas'));
  const text = byId('field-text');
  const button = byId('optimize');
  const bend = byId('bend');
  const status = byId('field-status');
  const handles = /** @type {HTMLElement[]} */ ([...section.querySelectorAll('.point')]);
  const tall = matchMedia('(max-width: 859.98px)'); // same breakpoint as site.css

  let isTall = tall.matches;
  let points = isTall ? START_TALL : START_WIDE; // fractions of the section, so they survive a resize
  let solved = false;
  let visible = false;
  let stale = true;
  let frame = 0;
  let stepping = 0;
  let lastStep = 0;
  let stepsDue = 0;
  /** @type {ReturnType<typeof createOptimizer> | null} */
  let run = null;
  /** @type {FieldArea} */
  let area = { width: 0, height: 0, minDistance: 150, text: null };

  function measure() {
    const box = boxWithin(text, section);
    area = {
      width: section.clientWidth,
      height: section.clientHeight,
      minDistance: isTall ? 96 : 150,
      text: { right: box.x + box.width, bottom: box.y + box.height },
    };
  }

  const inPixels = () => toPixels(points, area.width, area.height);
  const setPixels = (moved) => { points = toFractions(moved, area.width, area.height); };

  function draw() {
    frame = 0;
    if (!visible) { stale = true; return; }
    stale = false;
    const { width, height } = area;
    const right = area.text ? area.text.right + TEXT_GAP : 0;
    const textBox = area.text && { right: width - right < LEAST_BESIDE ? width + 10 : right, bottom: area.text.bottom };
    const { heavy, thin } = traceField({ width, height, points: inPixels(), text: textBox, gap: isTall ? 17 : 22 });
    const context = prepareCanvas(canvas, width, height);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    for (const [lines, style] of /** @type {const} */ ([[thin, THIN], [heavy, HEAVY]])) {
      context.strokeStyle = style.color;
      context.lineWidth = style.width;
      context.globalAlpha = style.alpha;
      for (const line of lines) {
        context.beginPath();
        line.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
        context.stroke();
      }
    }
  }

  /** Move the handles and the number now, and redraw the lines on the next frame. */
  function update() {
    handles.forEach((handle, i) => {
      handle.style.left = `${points[i].x * 100}%`;
      handle.style.top = `${points[i].y * 100}%`;
    });
    bend.textContent = bendingEnergy(inPixels()).toFixed(2);
    button.textContent = solved ? 'put them back' : 'optimize it';
    if (!frame) frame = requestAnimationFrame(draw);
  }

  const announce = () => { status.textContent = `bending ${bend.textContent}`; };

  /** Take the steps that are due, unless the section is out of sight. @param {number} now */
  function animate(now) {
    stepping = 0;
    if (!run || !visible) { lastStep = 0; return; }
    stepsDue += lastStep ? Math.min(now - lastStep, LONGEST_FRAME) / STEP_MS : 1;
    lastStep = now;
    let more = true;
    for (; more && stepsDue >= 1; stepsDue--) more = run.step();
    setPixels(run.points);
    if (!more) finish();
    update();
    if (run) schedule();
  }
  /** Never more than one step waiting, or each extra click would speed it up. */
  function schedule() {
    if (!stepping) stepping = requestAnimationFrame(animate);
  }

  function finish() {
    run = null;
    solved = true;
    announceSoon();
  }
  const announceSoon = () => setTimeout(announce, 50);

  button.addEventListener('click', () => {
    if (solved) {
      solved = false;
      points = isTall ? START_TALL : START_WIDE;
      keepInBounds();
      update();
      announce();
      return;
    }
    run = createOptimizer(inPixels(), area);
    lastStep = stepsDue = 0;
    if (reducedMotion.matches) finishNow();
    else schedule();
  });

  function finishNow() {
    if (!run) return;
    while (run.step());
    setPixels(run.points);
    finish();
    update();
  }

  function keepInBounds() {
    setPixels(inPixels().map((p) => clampPoint(p, area)));
  }

  function movePoint(index, x, y) {
    run = null;
    solved = false;
    setPixels(inPixels().map((p, i) => (i === index ? clampPoint({ k: p.k, x, y }, area) : p)));
    update();
  }

  handles.forEach((handle, index) => {
    let dragging = false;
    handle.addEventListener('pointerdown', (event) => {
      if (event.button) return;
      dragging = true;
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener('pointermove', (event) => {
      if (!dragging) return;
      const box = section.getBoundingClientRect();
      movePoint(index, event.clientX - box.left, event.clientY - box.top);
    });
    const drop = () => { if (dragging) { dragging = false; announce(); } };
    handle.addEventListener('pointerup', drop);
    handle.addEventListener('pointercancel', drop);
    handle.addEventListener('keydown', (event) => {
      const direction = ARROWS[event.key];
      if (!direction) return;
      event.preventDefault();
      const point = inPixels()[index];
      movePoint(index, point.x + direction[0] * area.width * 0.015, point.y + direction[1] * area.height * 0.02);
      announce();
    });
  });

  return {
    element: section,
    layout() {
      const before = area;
      if (tall.matches !== isTall) {
        isTall = tall.matches;
        points = isTall ? START_TALL : START_WIDE;
        solved = false;
        run = null;
      }
      measure();
      if (run && (before.width !== area.width || before.height !== area.height)) run = createOptimizer(inPixels(), area);
      keepInBounds();
      update();
      if (visible) { cancelAnimationFrame(frame); draw(); }
    },
    /** @param {boolean} now */
    setVisible(now) {
      visible = now;
      if (!now) return;
      if (stale) draw();
      if (run) schedule();
    },
    motionChanged() { if (reducedMotion.matches) finishNow(); },
  };
}

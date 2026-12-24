/** The mod bench on the page: tabs, slider, turning and highlighting. */
import { byId, prepareCanvas } from '../canvas.js';
import { drawModel } from './draw.js';
import { MODELS } from './models.js';

const OPEN_DELAY = 250;
const OPEN_TIME = 1100;
const TURN_PER_PIXEL = 0.008;
const TURN_PER_KEY = 0.15;
const TURN = Math.PI * 2;

/** Is a point inside an outline? Counts the edges to its right. */
function contains(points, x, y) {
  let inside = false;
  points.forEach(([ax, ay], i) => {
    const [bx, by] = points[(i + 1) % points.length];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  });
  return inside;
}

/** @param {MediaQueryList} reducedMotion */
export function startBench(reducedMotion) {
  const stage = /** @type {HTMLElement} */ (byId('stage'));
  const canvas = /** @type {HTMLCanvasElement} */ (byId('bench-canvas'));
  const slider = /** @type {HTMLInputElement} */ (byId('apart'));
  const tabs = /** @type {HTMLButtonElement[]} */ ([...byId('tabs').children]);
  const texts = /** @type {HTMLElement[]} */ ([...byId('bench-text').children]);
  const names = Object.keys(MODELS);

  let current = 0;
  let yaw = MODELS[names[0]].yaw;
  let apart = reducedMotion.matches ? 1 : 0;
  let highlighted = -1;
  let visible = false;
  let opened = reducedMotion.matches;
  let openingSince = -1;
  let frame = 0;
  /** @type {ReturnType<typeof drawModel>} */
  let drawn = [];
  /** @type {{ x: number, yaw: number } | null} */
  let drag = null;

  const model = () => MODELS[names[current]];

  function render(now) {
    frame = 0;
    if (!visible) return;
    if (openingSince >= 0) {
      const progress = Math.max(0, Math.min(1, (now - openingSince - OPEN_DELAY) / OPEN_TIME));
      apart = 1 - (1 - progress) ** 3;
      slider.value = String(Math.round(apart * 100));
      if (progress < 1) wake();
      else openingSince = -1;
    }
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    drawn = drawModel(prepareCanvas(canvas, width, height), { model: model(), yaw, apart, highlighted, width, height });
  }
  function wake() {
    if (!frame && visible) frame = requestAnimationFrame(render);
  }

  function open() {
    opened = true;
    if (reducedMotion.matches) setApart(1);
    else { setApart(0); openingSince = performance.now(); }
  }
  function setApart(value) {
    openingSince = -1;
    apart = value;
    slider.value = String(Math.round(value * 100));
    wake();
  }

  function setYaw(value) {
    yaw = value;
    const degrees = Math.round((((value - model().yaw) % TURN + TURN) % TURN) * (180 / Math.PI)) % 360;
    canvas.setAttribute('aria-valuenow', String(degrees));
    canvas.setAttribute('aria-valuetext', `turned ${degrees} degrees`);
    wake();
  }

  function highlight(part) {
    if (part === highlighted) return;
    highlighted = part;
    [...texts[current].querySelectorAll('li')].forEach((item, i) => item.classList.toggle('lit', i === part));
    wake();
  }

  function choose(index) {
    highlight(-1);
    current = index;
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === index)));
    texts.forEach((text, i) => { text.hidden = i !== index; });
    canvas.setAttribute('aria-label', names[index] === 'minecraft' ? 'turn the command blocks' : `turn the ${names[index]}`);
    setYaw(model().yaw);
    open();
  }

  tabs.forEach((tab, i) => tab.addEventListener('click', () => choose(i)));
  texts.forEach((text) => text.querySelectorAll('li').forEach((item, i) => {
    item.addEventListener('pointerenter', () => highlight(i));
    item.addEventListener('pointerleave', () => highlight(-1));
  }));
  slider.addEventListener('input', () => { opened = true; setApart(Number(slider.value) / 100); });

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button) return;
    drag = { x: event.clientX, yaw };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (drag) { setYaw(drag.yaw + (event.clientX - drag.x) * TURN_PER_PIXEL); return; }
    const box = canvas.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    highlight(drawn.findLast((face) => contains(face.points, x, y))?.part ?? -1);
  });
  const drop = () => { drag = null; };
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);
  canvas.addEventListener('pointerleave', () => { if (!drag) highlight(-1); });
  canvas.addEventListener('keydown', (event) => {
    const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!direction) return;
    event.preventDefault();
    setYaw(yaw + direction * TURN_PER_KEY);
  });

  // Open the first model once a fair part of it can be seen.
  const firstLook = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    firstLook.disconnect();
    if (!opened) open();
  }, { threshold: 0.15 });
  firstLook.observe(stage);

  slider.value = String(apart * 100);
  setYaw(yaw);
  return {
    element: stage,
    layout() { if (visible) { cancelAnimationFrame(frame); render(performance.now()); } },
    /** @param {boolean} now */
    setVisible(now) {
      visible = now;
      wake();
    },
    motionChanged() { if (reducedMotion.matches) { opened = true; setApart(1); } },
  };
}

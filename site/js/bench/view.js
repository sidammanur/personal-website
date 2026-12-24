/** The mod bench on the page: tabs, slider, turning and highlighting. */
import { byId, prepareCanvas } from '../canvas.js';
import { drawModel } from './draw.js';
import { createLabels, hasRoom, linkToPart } from './labels.js';
import { MODELS } from './models.js';

/** The ocean's edge lines, until a version is picked. */
const EDGES = '#A9A6A1';
const OPEN_DELAY = 250;
const OPEN_TIME = 1100;
const TURN_PER_PIXEL = 0.008;
const TURN_PER_KEY = 0.15;
const TURN = Math.PI * 2;
/** The lights in the dark go out when the pointer is this close. */
const LIGHTS_OUT = 110;

/** Is a point inside an outline? Counts the edges to its right. */
function contains(points, x, y) {
  let inside = false;
  points.forEach(([ax, ay], i) => {
    const [bx, by] = points[(i + 1) % points.length];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  });
  return inside;
}

/** The 3D library is large, so it's only fetched along with the first model that needs it. */
const library = () => import('./scene.js');

/** @param {MediaQueryList} reducedMotion */
export function startBench(reducedMotion) {
  const stage = /** @type {HTMLElement} */ (byId('stage'));
  const canvas = /** @type {HTMLCanvasElement} */ (byId('bench-canvas'));
  const bench = /** @type {HTMLElement} */ (stage.closest('.bench'));
  const slider = /** @type {HTMLInputElement} */ (byId('apart'));
  const tabs = /** @type {HTMLButtonElement[]} */ ([...byId('tabs').children]);
  const texts = /** @type {HTMLElement[]} */ ([...byId('bench-text').children]);
  const names = Object.keys(MODELS);
  const versions = /** @type {HTMLElement} */ (byId('versions'));
  const versionNote = byId('version-note');
  const versionButtons = /** @type {HTMLButtonElement[]} */ ([...versions.querySelectorAll('button')]);

  let current = 0;
  let yaw = MODELS[names[0]].yaw;
  let apart = reducedMotion.matches ? 1 : 0;
  let highlighted = -1;
  let visible = false;
  let opened = reducedMotion.matches;
  let openingSince = -1;
  let frame = 0;
  /** @type {ReturnType<typeof drawModel>} */
  let drawn = { faces: [], lights: [], tags: [] };
  /** @type {{ x: number, y: number } | null} */
  let pointer = null;
  let lightLevel = 1;
  let edgeColor = EDGES;
  /** @type {{ x: number, yaw: number } | null} */
  let drag = null;

  const model = () => MODELS[names[current]];
  /** Models from Blender are drawn here, under the canvas that takes the pointer. */
  const solidCanvas = document.createElement('canvas');
  solidCanvas.setAttribute('aria-hidden', 'true');
  const still = document.createElement('img');
  still.className = 'still';
  still.hidden = true;
  stage.prepend(solidCanvas, still);
  /** @type {ReturnType<typeof import('./scene.js').createScene> | null} */
  let scene = null;
  let ready = true;
  let noWebGL = false;
  let choice = 0;
  const labels = createLabels(byId('labels'), highlight);
  /** Each list's lines, with the part each one is about. The order can differ from the model's. */
  const lists = texts.map((text, i) => [...text.querySelectorAll('li')].map((item) => (
    { item, part: MODELS[names[i]].parts.findIndex(({ name }) => name === item.querySelector('b')?.textContent) })));

  function render(now) {
    frame = 0;
    if (!visible || !ready) return;
    if (openingSince >= 0) {
      const progress = Math.max(0, Math.min(1, (now - openingSince - OPEN_DELAY) / OPEN_TIME));
      apart = 1 - (1 - progress) ** 3;
      slider.value = String(Math.round(apart * 100));
      if (progress < 1) wake();
      else openingSince = -1;
    }
    dimLights();
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    const context = prepareCanvas(canvas, width, height);
    solidCanvas.hidden = !model().file;
    if (model().file) {
      const tags = scene?.draw({ model: model(), yaw, apart, highlighted, width, height });
      drawn = { faces: [], lights: [], tags: tags ?? [] };
    } else drawn = drawModel(context, { model: model(), yaw, apart, highlighted, width, height, edgeColor, lightLevel });
    labels.place(model(), drawn.tags, { width, height, turnedAround: Math.cos(yaw) < 0, apart, highlighted });
  }
  /** Fade the lights out as the pointer gets close, and back once it leaves. */
  function dimLights() {
    const at = pointer;
    const close = at && !reducedMotion.matches && drawn.lights.some(([x, y]) => Math.hypot(x - at.x, y - at.y) < LIGHTS_OUT);
    const target = close ? 0 : 1;
    if (lightLevel === target) return;
    lightLevel = reducedMotion.matches || Math.abs(target - lightLevel) < 0.02 ? target : lightLevel + (target - lightLevel) * 0.16;
    wake();
  }
  function wake() {
    if (!frame && visible) frame = requestAnimationFrame(render);
  }

  /** Fetch what a model needs, then open it. Without WebGL there's a still picture instead. @param {Model} wanted */
  async function prepare(wanted) {
    const turn = ++choice;
    /** Another tab may be chosen while this one loads. Then it has to leave everything alone. */
    const current = () => turn === choice;
    const picture = Boolean(wanted.file) && noWebGL;
    ready = !wanted.file;
    if (ready) canvas.removeAttribute('aria-busy');
    if (wanted.file && !picture) {
      canvas.setAttribute('aria-busy', 'true');
      setApart(reducedMotion.matches ? 1 : 0);
      prepareCanvas(canvas, stage.clientWidth, stage.clientHeight);
      labels.hide();
      solidCanvas.hidden = true;
      try {
        if (!scene) {
          const { createScene } = await library();
          scene ??= createScene(solidCanvas, wake);
        }
        await scene.load(wanted);
      } catch (error) {
        console.warn('no 3D here, showing a picture instead:', error instanceof Error ? error.message : error);
        noWebGL ||= !scene;
        if (current()) showStill(wanted);
        return;
      }
      if (!current()) return;
      canvas.removeAttribute('aria-busy');
      ready = true;
    }
    if (picture) showStill(wanted);
    else open();
  }
  /** Nothing can turn or come apart in a picture, so those controls go. @param {Model} wanted */
  function showStill(wanted) {
    ready = false;
    still.src = (wanted.file ?? '').replace('.glb', '.webp');
    still.alt = `${names[current]}, taken apart`;
    setPictureOnly(true);
  }
  function setPictureOnly(only) {
    still.hidden = !only;
    canvas.hidden = only;
    solidCanvas.hidden = only || !model().file;
    /** @type {HTMLElement} */ (slider.parentElement).hidden = only;
    if (only) labels.hide();
    bench.classList.toggle('has-labels', !only && hasRoom(stage.clientWidth));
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
    for (const line of lists[current]) line.item.classList.toggle('lit', line.part === part);
    wake();
  }

  function showLabels() {
    const listed = new Set(lists[current].map(({ part }) => model().parts[part].name));
    labels.show(model().parts.map(({ name }) => name), listed, Boolean(texts[current].querySelector('.mods-done')));
  }

  function choose(index) {
    highlight(-1);
    current = index;
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === index)));
    texts.forEach((text, i) => { text.hidden = i !== index; });
    stage.classList.toggle('stage-flat', Boolean(model().alongX));
    showLabels();
    versions.hidden = names[index] !== 'minecraft';
    canvas.setAttribute('aria-label', names[index] === 'minecraft' ? 'turn the column of ocean' : `turn the ${names[index]}`);
    setYaw(model().yaw);
    setPictureOnly(false);
    prepare(model());
  }

  tabs.forEach((tab, i) => tab.addEventListener('click', () => choose(i)));
  lists.flat().forEach(({ item, part }) => {
    // The name becomes a button, so the keyboard can reach it. Without JavaScript it would do nothing.
    const button = document.createElement('button');
    button.type = 'button';
    button.append(...(item.querySelector('b')?.childNodes ?? []));
    item.querySelector('b')?.replaceChildren(button);
    linkToPart(item, part, highlight);
  });
  versionButtons.forEach((button) => button.addEventListener('click', () => {
    versionButtons.forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
    versionNote.textContent = button.dataset.note ?? '';
    edgeColor = getComputedStyle(button).getPropertyValue('--cube').trim();
    wake();
  }));
  slider.addEventListener('input', () => { opened = true; setApart(Number(slider.value) / 100); });

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button || drag) return;
    drag = { x: event.clientX, yaw };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    const box = canvas.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    pointer = { x, y };
    if (drawn.lights.length) wake();
    if (drag) setYaw(drag.yaw + (event.clientX - drag.x) * TURN_PER_PIXEL);
    else if (ready) highlight(model().file ? scene?.pick(x, y) ?? -1 : drawn.faces.findLast((face) => contains(face.points, x, y))?.part ?? -1);
  });
  const drop = () => { drag = null; };
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);
  canvas.addEventListener('pointerleave', () => {
    pointer = null;
    wake();
    if (!drag) highlight(-1);
  });
  canvas.addEventListener('keydown', (event) => {
    const direction = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (!direction) return;
    event.preventDefault();
    setYaw(yaw + direction * TURN_PER_KEY);
  });

  // Open the first model once a fair part of it can be seen.
  const firstLook = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    firstLook.disconnect();
    if (!opened) prepare(model());
  }, { threshold: 0.15 });
  firstLook.observe(stage);

  showLabels();
  slider.value = String(apart * 100);
  setYaw(yaw);
  return {
    element: stage,
    layout() {
      bench.classList.toggle('has-labels', still.hidden && hasRoom(stage.clientWidth));
      if (visible) { cancelAnimationFrame(frame); render(performance.now()); }
    },
    /** @param {boolean} now */
    setVisible(now) {
      visible = now;
      wake();
    },
    motionChanged() { if (reducedMotion.matches) { opened = true; setApart(1); } },
  };
}

/** The mod bench on the page: tabs, slider, turning, highlighting and versions. */
import { byId } from '../canvas.js';
import { createLabels, linkToPart } from './labels.js';
import { MODELS } from './models.js';
import { WORLDS } from './worlds.js';

const OPEN_DELAY = 250;
const OPEN_TIME = 1100;
const TURN_PER_PIXEL = 0.008;
const TURN_PER_KEY = 0.15;
const TURN = Math.PI * 2;
/** The lights in the dark go out when the pointer is this close. */
const LIGHTS_OUT = 110;

/** Something springy sinks in this fast, then bounces back once and settles. In milliseconds. */
const PRESS_DOWN = 110;
const PRESS_TIME = 620;
/** Moving less than this between pressing and letting go is a click, not a turn. */
const CLICK_ROOM = 5;

/** How far in it is, from 0 to 1, and a little below 0 on the bounce. @param {number} elapsed */
export function pressAt(elapsed) {
  if (elapsed <= 0 || elapsed >= PRESS_TIME) return 0;
  if (elapsed < PRESS_DOWN) return Math.sin((Math.PI / 2) * (elapsed / PRESS_DOWN));
  const back = (elapsed - PRESS_DOWN) / (PRESS_TIME - PRESS_DOWN);
  return Math.cos(back * Math.PI * 1.5) * (1 - back) ** 2;
}

/** The 3D library is large, so it's only fetched when the first model opens. */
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
  const versionStatus = byId('version-status');
  const versionButtons = /** @type {HTMLButtonElement[]} */ ([...versions.querySelectorAll('button')]);
  const versionTexts = /** @type {HTMLElement[]} */ ([...document.querySelectorAll('[data-version]')]);
  const versionNames = versionTexts.map((text) => text.dataset.version ?? '');

  let current = 0;
  let version = versionNames.findIndex((name) => WORLDS[name] === MODELS.minecraft);
  let yaw = MODELS[names[0]].yaw;
  let apart = reducedMotion.matches ? 1 : 0;
  let highlighted = -1;
  let visible = false;
  /** Has the slider been moved since this model was asked for? Then it stays where it was put. */
  let slid = false;
  let openingSince = -1;
  let frame = 0;
  /** Where the lights are. @type {XY[]} */
  let lights = [];
  let pressedAt = -Infinity;
  /** @type {{ x: number, y: number } | null} */
  let pointer = null;
  let lightLevel = 1;
  /** @type {{ pointer: number, x: number, yaw: number } | null} */
  let drag = null;

  const isWorld = () => names[current] === 'minecraft';
  const model = () => (isWorld() ? WORLDS[versionNames[version]] : MODELS[names[current]]);
  const text = () => (isWorld() ? versionTexts[version] : texts[current]);
  const still = document.createElement('img');
  still.className = 'still';
  still.hidden = true;
  stage.prepend(still);
  /** @type {ReturnType<typeof import('./scene.js').createScene> | null} */
  let scene = null;
  let ready = true;
  let noWebGL = false;
  let choice = 0;
  const labels = createLabels(byId('labels'), highlight);
  /** Each text's lines, with the part each one is about. The order can differ from the model's. @type {Map<HTMLElement, { item: HTMLLIElement, part: number }[]>} */
  const lists = new Map([
    ...names.map((name, i) => /** @type {const} */ ([texts[i], MODELS[name]])),
    ...versionNames.map((name, i) => /** @type {const} */ ([versionTexts[i], WORLDS[name]])),
  ].map(([element, { parts }]) => [element, [...element.querySelectorAll('li')].map((item) => (
    { item, part: parts.indexOf(item.querySelector('b')?.textContent ?? '') }))]));
  const lines = () => lists.get(text()) ?? [];

  function render(now) {
    frame = 0;
    if (!visible || !ready || !scene) return;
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
    const pressed = pressAt(now - pressedAt);
    if (now - pressedAt < PRESS_TIME) wake();
    const drawn = scene.draw({ model: model(), yaw, apart, highlighted, pressed, lightLevel, instant: reducedMotion.matches, now, width, height });
    lights = drawn.lights;
    if (drawn.moving) wake();
    labels.place({ width, height, apart, highlighted, map: drawn.map });
  }
  /** Fade the lights out as the pointer gets close, and back once it leaves. */
  function dimLights() {
    const at = pointer;
    const close = at && !reducedMotion.matches && lights.some(([x, y]) => Math.hypot(x - at.x, y - at.y) < LIGHTS_OUT);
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
    ready = false;
    slid = false;
    if (noWebGL) { showStill(); return; }
    canvas.setAttribute('aria-busy', 'true');
    setApart(reducedMotion.matches ? 1 : 0);
    labels.hide();
    scene?.clear();
    try {
      if (!scene) {
        const { createScene } = await library();
        scene ??= createScene(canvas, wake);
      }
      await scene.load(wanted);
    } catch (error) {
      console.warn('no 3D here, showing a picture instead:', error instanceof Error ? error.message : error);
      noWebGL ||= !scene;
      if (current()) showStill();
      return;
    }
    if (!current()) return;
    canvas.removeAttribute('aria-busy');
    ready = true;
    open();
  }
  /** Nothing can turn or come apart in a picture, so those controls go. */
  function showStill() {
    ready = false;
    still.src = model().still;
    still.alt = `${names[current]}${isWorld() ? ` ${versionNames[version]}` : ''}, taken apart`;
    setPictureOnly(true);
  }
  function setPictureOnly(only) {
    still.hidden = !only;
    canvas.hidden = only;
    /** @type {HTMLElement} */ (slider.parentElement).hidden = only;
    if (only) labels.hide();
    bench.classList.toggle('picture-only', only);
  }

  function open() {
    if (slid) wake();
    else if (reducedMotion.matches) setApart(1);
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
    for (const line of lines()) line.item.classList.toggle('lit', line.part === part);
    wake();
  }

  function showLabels() {
    const listed = new Set(lines().map(({ part }) => model().parts[part]));
    labels.show(model().parts, listed, Boolean(text().querySelector('.mods-done')));
  }

  function choose(index) {
    highlight(-1);
    pressedAt = -Infinity;
    lights = [];
    current = index;
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === index)));
    texts.forEach((element, i) => { element.hidden = i !== index; });
    stage.classList.toggle('stage-flat', Boolean(model().flat));
    showLabels();
    versions.hidden = !isWorld();
    canvas.setAttribute('aria-label', isWorld() ? 'turn the blocks' : `turn the ${names[index]}`);
    setYaw(model().yaw);
    setPictureOnly(false);
    prepare(model());
  }

  /** The slider and the turn stay where they are, so only the blocks change. @param {number} index */
  function chooseVersion(index) {
    if (index === version) return;
    highlight(-1);
    version = index;
    versionButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
    versionTexts.forEach((element, i) => { element.hidden = i !== index; });
    versionStatus.textContent = `${versionNames[index]}, ${versionButtons[index].querySelector('span')?.textContent}. ${versionTexts[index].querySelector('p')?.textContent}`;
    showLabels();
    labels.hide();
    if (noWebGL) showStill();
    wake();
  }

  /** Push the tip in, if the model has one and it's all together. */
  function press() {
    if (!ready || !model().springy || apart > 0.02 || reducedMotion.matches) return;
    pressedAt = performance.now();
    wake();
  }

  tabs.forEach((tab, i) => tab.addEventListener('click', () => choose(i)));
  for (const { item, part } of [...lists.values()].flat()) {
    // The name becomes a button, so the keyboard can reach it. Without JavaScript it would do nothing.
    const button = document.createElement('button');
    button.type = 'button';
    button.append(...(item.querySelector('b')?.childNodes ?? []));
    item.querySelector('b')?.replaceChildren(button);
    button.addEventListener('click', press);
    linkToPart(item, part, highlight);
  }
  versionButtons.forEach((button, i) => button.addEventListener('click', () => chooseVersion(i)));
  slider.addEventListener('input', () => { slid = true; setApart(Number(slider.value) / 100); });

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button || drag) return;
    drag = { pointer: event.pointerId, x: event.clientX, yaw };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    const box = canvas.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    pointer = { x, y };
    if (lights.length) wake();
    if (drag) { if (drag.pointer === event.pointerId) setYaw(drag.yaw + (event.clientX - drag.x) * TURN_PER_PIXEL); }
    else if (ready) highlight(scene?.pick(x, y) ?? -1);
  });
  /** A second finger doesn't end the first one's turn. @param {PointerEvent} event */
  const drop = (event) => { if (drag?.pointer === event.pointerId) drag = null; };
  canvas.addEventListener('pointerup', (event) => {
    const box = canvas.getBoundingClientRect();
    const clicked = ready && drag?.pointer === event.pointerId && Math.abs(event.clientX - drag.x) < CLICK_ROOM;
    const part = clicked ? model().parts[scene?.pick(event.clientX - box.left, event.clientY - box.top) ?? -1] : undefined;
    if (part && model().springy?.includes(part)) press();
    drop(event);
  });
  canvas.addEventListener('pointercancel', drop);
  canvas.addEventListener('pointerleave', () => {
    pointer = null;
    wake();
    if (!drag) highlight(-1);
  });
  canvas.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return; // those are the browser's, like going back
    if (model().springy && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      press();
      return;
    }
    const direction = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (!direction) return;
    event.preventDefault();
    setYaw(yaw + direction * TURN_PER_KEY);
  });

  // Open the first model once a fair part of it can be seen.
  const firstLook = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    firstLook.disconnect();
    if (!choice) prepare(model());
  }, { threshold: 0.15 });
  firstLook.observe(stage);

  showLabels();
  labels.hide(); // until the first model is drawn, there's nothing to put them beside
  slider.value = String(apart * 100);
  setYaw(yaw);
  return {
    element: stage,
    layout() {
      if (visible) { cancelAnimationFrame(frame); render(performance.now()); }
    },
    /** @param {boolean} now */
    setVisible(now) {
      visible = now;
      wake();
    },
    motionChanged() { if (reducedMotion.matches) setApart(1); },
  };
}

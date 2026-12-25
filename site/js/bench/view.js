/** The mod bench on the page: tabs, slider, turning, highlighting and versions. */
import { byId } from '../canvas.js';
import { createLabels, linkToPart } from './labels.js';
import { MODELS } from './models.js';
import { REBUILD_TIME } from './rebuild.js';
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
  const hint = byId('press-hint');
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
  /** The slider moving by itself. @type {{ since: number, from: number, to: number, time: number } | null} */
  let gliding = null;
  /** Who lands the next hit from the keyboard: plum first, then in turn. */
  let striker = 0;
  let frame = 0;
  /** Where the lights are. @type {XY[]} */
  let lights = [];
  let pressedAt = -Infinity;
  /** @type {{ x: number, y: number } | null} */
  let pointer = null;
  let lightLevel = 1;
  /** @type {{ pointer: number, x: number, yaw: number } | null} */
  let drag = null;

  /** Paused and reduced motion look the same: nothing moves by itself, and changes happen at once. */
  const holdStill = () => reducedMotion.matches || document.documentElement.classList.contains('paused');
  const opensAt = () => model().opensAt ?? 1;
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
    if (gliding) {
      const { since, from, to, time } = gliding;
      const progress = Math.max(0, Math.min(1, (now - since) / time));
      apart = to + (from - to) * (1 - progress) ** 3;
      slider.value = String(Math.round(apart * 100));
      if (progress < 1) wake();
      else gliding = null;
    }
    dimLights();
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    const pressed = pressAt(now - pressedAt);
    if (now - pressedAt < PRESS_TIME) wake();
    const drawn = scene.draw({ model: model(), yaw, apart, highlighted, pressed, lightLevel, still: holdStill(), now, width, height });
    lights = drawn.lights;
    if (drawn.moving) wake();
    labels.place({ width, height, apart, highlighted, map: drawn.map });
  }
  /** Fade the lights out as the pointer gets close, and back once it leaves. */
  function dimLights() {
    const at = pointer;
    const close = at && !holdStill() && lights.some(([x, y]) => Math.hypot(x - at.x, y - at.y) < LIGHTS_OUT);
    const target = close ? 0 : 1;
    if (lightLevel === target) return;
    lightLevel = holdStill() || Math.abs(target - lightLevel) < 0.02 ? target : lightLevel + (target - lightLevel) * 0.16;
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
    setApart(holdStill() ? opensAt() : 0);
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
    still.alt = `${names[current]}${isWorld() ? ` ${versionNames[version]}` : ''}${opensAt() ? ', taken apart' : ''}`;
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
    else if (holdStill()) setApart(opensAt());
    else { setApart(0); glide(opensAt(), OPEN_TIME, OPEN_DELAY); }
  }
  /** Move the slider without a hand on it. @param {number} to @param {number} time @param {number} [delay] */
  function glide(to, time, delay = 0) {
    if (holdStill()) { setApart(to); return; }
    gliding = { since: performance.now() + delay, from: apart, to, time };
    wake();
  }
  function setApart(value) {
    gliding = null;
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
    describe();
    setPictureOnly(false);
    prepare(model());
  }

  /** The turn stays as it is, and so does the slider once it's been moved. Until then each version shows its best side. @param {number} index */
  function chooseVersion(index) {
    if (index === version) return;
    highlight(-1);
    const turned = yaw - model().yaw;
    version = index;
    versionButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
    versionTexts.forEach((element, i) => { element.hidden = i !== index; });
    versionStatus.textContent = `${versionNames[index]}, ${versionButtons[index].querySelector('span')?.textContent}. ${versionTexts[index].querySelector('p')?.textContent}`;
    showLabels();
    labels.hide();
    setYaw(model().yaw + turned);
    describe();
    if (noWebGL) { showStill(); return; }
    if (!slid && ready) glide(opensAt(), REBUILD_TIME);
  }

  /** Tell screen readers what enter does here. */
  function describe() {
    hint.textContent = model().springy ? "press enter to push the tip in, once it's together" : model().scene === 'fight' ? "press enter to land a hit, once it's together" : '';
  }

  /** @param {number} by which fighter */
  function strike(by) {
    if (!ready || !scene?.strike(by, performance.now(), apart)) return;
    striker = 1 - by;
    wake();
  }

  /** Push the tip in, if the model has one and it's all together. */
  function press() {
    if (!ready || !model().springy || apart > 0.02 || holdStill()) return;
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
    // Held still, nothing follows the pointer, but a tap still counts.
    if (event.pointerType !== 'touch' && !holdStill() && scene?.notice([x, y], performance.now(), false)) wake();
    if (drag) { if (drag.pointer === event.pointerId) setYaw(drag.yaw + (event.clientX - drag.x) * TURN_PER_PIXEL); }
    else if (ready) {
      const part = scene?.pick(x, y) ?? -1;
      const fighter = apart <= 0.02 ? scene?.fighterAt(x, y) ?? -1 : -1;
      canvas.classList.toggle('pressable', fighter >= 0 || (apart <= 0.02 && Boolean(model().springy?.includes(model().parts[part]))));
      highlight(fighter >= 0 ? -1 : part);
    }
  });
  /** A second finger doesn't end the first one's turn. @param {PointerEvent} event */
  const drop = (event) => { if (drag?.pointer === event.pointerId) drag = null; };
  canvas.addEventListener('pointerup', (event) => {
    const box = canvas.getBoundingClientRect();
    const clicked = ready && drag?.pointer === event.pointerId && Math.abs(event.clientX - drag.x) < CLICK_ROOM;
    if (clicked) {
      /** @type {XY} */
      const at = [event.clientX - box.left, event.clientY - box.top];
      if (model().springy?.includes(model().parts[scene?.pick(...at) ?? -1])) press();
      const fighter = scene?.fighterAt(...at) ?? -1;
      if (fighter >= 0) strike(fighter);
      if (scene?.notice(at, performance.now(), true)) wake();
    }
    drop(event);
  });
  canvas.addEventListener('pointercancel', drop);
  canvas.addEventListener('pointerleave', () => {
    pointer = null;
    canvas.classList.remove('pressable');
    scene?.notice(null, performance.now(), false);
    wake();
    if (!drag) highlight(-1);
  });
  canvas.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return; // those are the browser's, like going back
    if ((model().springy || model().scene === 'fight') && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      if (event.repeat) return;
      if (model().springy) press();
      else strike(striker);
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
    motionChanged() {
      // Finish whatever the slider was doing. If it was resting, it stays put.
      if (holdStill() && gliding) setApart(gliding.to);
      else wake();
    },
  };
}

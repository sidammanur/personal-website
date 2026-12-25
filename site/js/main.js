/** Starts each part of the page, and tells it when to lay out and when to rest. */
import { startChip } from './chip/view.js';
import { byId } from './canvas.js';
import { startField } from './field/view.js';
import { startPreviews } from './previews.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
/** @type {(ReturnType<typeof startField> & { onScreen: boolean })[]} */
const parts = [];
/** @type {Map<HTMLElement, typeof parts[number]>} */
const partFor = new Map();

const refresh = (part) => part.setVisible(part.onScreen && !document.hidden);

// Observing a part also lays it out for the first time.
const sizes = new ResizeObserver((entries) => {
  for (const entry of entries) partFor.get(/** @type {HTMLElement} */ (entry.target))?.layout();
});

const screen = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    const part = partFor.get(/** @type {HTMLElement} */ (entry.target));
    if (!part) continue;
    part.onScreen = entry.isIntersecting;
    refresh(part);
  }
});

/** @param {(reducedMotion: MediaQueryList) => ReturnType<typeof startField>} start */
function add(start) {
  const part = { ...start(reducedMotion), onScreen: false };
  parts.push(part);
  partFor.set(part.element, part);
  sizes.observe(part.element);
  screen.observe(part.element);
}
add(startChip);
add(startField);
startPreviews();

// The models are further down and need the most code, so they're fetched when that section is close.
const nearby = new IntersectionObserver((entries) => {
  if (!entries.some((entry) => entry.isIntersecting)) return;
  nearby.disconnect();
  import('./bench/view.js').then(({ startBench }) => add(startBench));
}, { rootMargin: '500px' });
nearby.observe(byId('mods'));
document.addEventListener('visibilitychange', () => parts.forEach(refresh));
reducedMotion.addEventListener('change', () => parts.forEach((part) => part.motionChanged()));
document.addEventListener('motionpaused', () => parts.forEach((part) => part.motionChanged()));

// Text on the canvases needs the real font, and the wires need the real line ends.
Promise.all([400, 500, 600].map((weight) => document.fonts.load(`${weight} 17px 'Familjen Grotesk'`))).then(() => parts.forEach((part) => part.layout()), () => {});

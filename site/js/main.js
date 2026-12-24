/** Starts each part of the page, and tells it when to lay out and when to rest. */
import { startBench } from './bench/view.js';
import { startChip } from './chip/view.js';
import { startField } from './field/view.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const parts = [startChip, startField, startBench].map((start) => ({ ...start(reducedMotion), onScreen: false }));
const partFor = new Map(parts.map((part) => [part.element, part]));

const refresh = (part) => part.setVisible(part.onScreen && !document.hidden);

// Observing a part also lays it out for the first time.
const sizes = new ResizeObserver((entries) => {
  for (const entry of entries) partFor.get(/** @type {HTMLElement} */ (entry.target))?.layout();
});
parts.forEach((part) => sizes.observe(part.element));

const screen = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    const part = partFor.get(/** @type {HTMLElement} */ (entry.target));
    if (!part) continue;
    part.onScreen = entry.isIntersecting;
    refresh(part);
  }
});
parts.forEach((part) => screen.observe(part.element));
document.addEventListener('visibilitychange', () => parts.forEach(refresh));
reducedMotion.addEventListener('change', () => parts.forEach((part) => part.motionChanged()));

// Text on the canvases needs the real font, and the wires need the real line ends.
Promise.all([400, 500, 600].map((weight) => document.fonts.load(`${weight} 17px 'Familjen Grotesk'`))).then(() => parts.forEach((part) => part.layout()), () => {});

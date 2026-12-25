/** Draws the four cursors into site/img/cursors, at 1x and 2x. Run it with: npm run cursors */
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const SIZE = 32;
/** Where each cursor points: the needle's tip, and the middle of the ring. site/css/cursors.css names the same pixels. */
const TIP = 6.5;
const MIDDLE = 16.5;
/** A normal arrow's left side is upright and its right side slants at 45 degrees. The needle runs down the middle of that. */
const TILT = -25;
const DARK = '#21181d';
const GOLD = '#e2bd72';
const DEEP_GOLD = '#c79b4b';
const LIGHT = '#f7dda2';
const BRIGHT = '#fff6dc';

/** A slim test probe, 24 pixels long, pointing up from its tip at 0, 0. */
const needle = (tip) => `
  <path d="M-0.7 -0.7H0.7L1.5 8H-1.5Z" fill="${tip}"/>
  <path d="M-1.5 8H1.5L1.8 14H-1.8Z" fill="${GOLD}"/>
  <path d="M-2.5 14H2.5V23.1H-2.5Z" fill="${DEEP_GOLD}"/>
  <path d="M-2.5 14H-0.3V23.1H-2.5Z" fill="${GOLD}"/>`;
/** A gold ring. Open, it has a gap on each side, like a pair of jaws. */
const ring = (radius, gap) => {
  const around = 2 * Math.PI * radius;
  const dashes = gap ? `stroke-dasharray="${around / 2 - gap} ${gap}" stroke-dashoffset="${-gap / 2}"` : '';
  return `<circle r="${radius}" fill="none" stroke="${GOLD}" stroke-width="2.6" ${dashes}/>`;
};

const CURSORS = {
  probe: { at: TIP, tilt: TILT, shapes: needle(GOLD) },
  'probe-link': { at: TIP, tilt: TILT, shapes: needle(BRIGHT), glow: true },
  // Its outline has smaller gaps, so it wraps around the ends too.
  'ring-open': { at: MIDDLE, tilt: 0, shapes: ring(8.2, 5.6), behind: ring(8.2, 3.4) },
  'ring-closed': { at: MIDDLE, tilt: 0, shapes: ring(6.6, 0) },
};

/** Drawn twice. The copy behind is dark and a little larger, which makes the outline that shows on light backgrounds. */
const svg = ({ at, tilt, shapes, behind = shapes, glow = false }) => {
  const placed = (drawing) => `<g transform="translate(${at} ${at}) rotate(${tilt})">${drawing}</g>`;
  return `<style>
    body { margin: 0; }
    svg { display: block; }
    .edge path { fill: ${DARK}; stroke: ${DARK}; stroke-width: 2.2; stroke-linejoin: round; }
    .edge circle { stroke: ${DARK}; stroke-width: 4.8; }
  </style>
  <svg viewBox="0 0 ${SIZE} ${SIZE}" width="${SIZE}" height="${SIZE}">
    <radialGradient id="glow"><stop offset="0.15" stop-color="${LIGHT}" stop-opacity="0.95"/><stop offset="0.55" stop-color="${GOLD}" stop-opacity="0.5"/><stop offset="1" stop-color="${GOLD}" stop-opacity="0"/></radialGradient>
    ${glow ? `<circle cx="${at}" cy="${at}" r="6.4" fill="url(#glow)"/>` : ''}
    <g class="edge">${placed(behind)}</g>${placed(shapes)}</svg>`;
};

const folder = new URL('../site/img/cursors/', import.meta.url);
await mkdir(folder, { recursive: true });
const browser = await chromium.launch();
for (const scale of [1, 2]) {
  const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: scale });
  for (const [name, shapes] of Object.entries(CURSORS)) {
    await page.setContent(svg(shapes));
    await writeFile(new URL(`${name}${scale === 2 ? '@2x' : ''}.png`, folder), await page.screenshot({ omitBackground: true }));
  }
}
await browser.close();

/** Draws the four cursors into site/img/cursors, at 1x and 2x. Run it with: npm run cursors */
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const SIZE = 32;
/** The probe's tip, in the middle of a pixel. site/css/cursors.css names the same pixel. */
const TIP = 6.5;
const DARK = '#21181d';
const GOLD = '#e2bd72';
const DEEP_GOLD = '#c79b4b';
const LIGHT = '#f7dda2';

/** A spring-loaded probe, pointing up from its tip at 0, 0. Pressed, its needle slides into the barrel. */
const probe = (needle) => `
  <path d="M-0.6 -0.7H0.6L1 3V${needle}H-1V3Z" fill="${LIGHT}"/>
  <path d="M-1.9 ${needle}H1.9V${needle + 6}H-1.9Z" fill="${GOLD}"/>
  <path d="M-3 ${needle + 6}H3V28.5H-3Z" fill="${DEEP_GOLD}"/>
  <path d="M-3 ${needle + 6}H-0.6V28.5H-3Z" fill="${GOLD}"/>
  <path d="M-3 ${needle + 7.6}H3V${needle + 9}H-3Z" fill="${DARK}"/>`;
/** The pad the probe is touching. */
const pad = (fill) => `<circle r="3.9" fill="${fill}" stroke="${LIGHT}" stroke-width="1.5"/>`;
/** These don't turn with the probe. */
const ARROWS = `<path d="M7.6 17.4V25L2.6 21.2Z M22.4 4.6V12.2L27.4 8.4Z" fill="${LIGHT}"/>`;

const CURSORS = {
  probe: { turned: probe(10) },
  'probe-link': { turned: pad(DARK) + probe(10) },
  'probe-drag': { turned: probe(10), level: ARROWS },
  'probe-dragging': { turned: pad(DEEP_GOLD) + probe(5), level: ARROWS },
};

/** Drawn twice. The copy behind is dark and a little larger, which makes the outline that shows on light backgrounds. */
const svg = ({ turned, level = '' }) => {
  const drawing = `<g transform="translate(${TIP} ${TIP}) rotate(-45)">${turned}</g>${level}`;
  return `<style>
    body { margin: 0; }
    svg { display: block; }
    .edge * { fill: ${DARK}; stroke: ${DARK}; stroke-width: 2.2; stroke-linejoin: round; }
    .edge circle { stroke-width: 3.6; }
  </style>
  <svg viewBox="0 0 ${SIZE} ${SIZE}" width="${SIZE}" height="${SIZE}"><g class="edge">${drawing}</g>${drawing}</svg>`;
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

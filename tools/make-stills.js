/** Draws the pictures of the minecraft versions for browsers without WebGL, from the same blocks. Run `npm run stills`. */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';
import { WORLDS } from '../site/js/bench/worlds.js';

const SIZE = 1000;
const address = 'http://127.0.0.1:4173/';
const root = fileURLToPath(new URL('..', import.meta.url));
const running = await fetch(address).then(() => true, () => false);
const server = running ? null : spawn('node', ['tests/browser/server.js'], { cwd: root, stdio: 'ignore' });
while (!(await fetch(address).then(() => true, () => false))) await new Promise((done) => setTimeout(done, 100));

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE } });
  await page.goto(address);
  for (const [name, { still }] of Object.entries(WORLDS)) {
    const picture = await page.evaluate(async ({ version, size }) => {
      const [{ createScene }, worlds] = await Promise.all(['scene', 'worlds'].map((file) => import(`/js/bench/${file}.js`)));
      const model = worlds.WORLDS[version];
      const canvas = document.createElement('canvas');
      createScene(canvas, () => {}).draw({ model, yaw: model.yaw, apart: model.opensAt ?? 1, highlighted: -1, pressed: 0, lightLevel: 1, still: true, now: 0, width: size, height: size });
      return canvas.toDataURL('image/webp', 0.82);
    }, { version: name, size: SIZE });
    writeFileSync(`${root}site/${still}`, Buffer.from(picture.split(',')[1], 'base64'));
    console.log(still);
  }
} finally {
  await browser.close();
  server?.kill();
}

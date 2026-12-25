import { test as base, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/** Every test also fails on console errors, failed requests, or a request to another domain. */
const test = base.extend({
  problems: async ({}, use) => use([]),
  page: async ({ page, problems }, use) => {
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
    // Leaving a page while a model loads cancels the request, which isn't a failure.
    page.on('requestfailed', (request) => { if (!/abort|cancel/i.test(request.failure()?.errorText ?? '')) problems.push(`failed: ${request.failure()?.errorText} ${request.url()}`); });
    page.on('response', (response) => { if (response.status() >= 400) problems.push(`${response.status()}: ${response.url()}`); });
    page.on('request', (request) => { if (!/^(http:\/\/127\.0\.0\.1:4173\/|data:|blob:)/.test(request.url())) problems.push(`outside: ${request.url()}`); });
    // Keep each 3D picture after it's shown, so a test can read it.
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function get(kind, options) { return getContext.call(this, kind, kind === 'webgl2' ? { ...options, preserveDrawingBuffer: true } : options); };
    });
    await use(page);
    expect(problems).toEqual([]);
  },
});

const LINKS = [
  'https://github.com/sidammanur', 'https://www.linkedin.com/in/siddharth-ammanur/',
  'https://sidammanur.github.io/WoodGrain/', 'https://sidammanur.github.io/CrashLens/',
  'https://github.com/sidammanur/3DFrameFieldVisualization', 'https://tamuacpc.org/home',
];
const ROWS = [
  'woodgrain: a wire router for chips that share a package, in rust and lean',
  "crashlens: turns a dashcam clip into a 3d replay and a fault estimate under texas traffic law. won mlh's best use of gemini api at hacktx",
  'a smart dashcam to go with it',
  'frame field visualization: smoothing frame fields on 3d meshes and finding where they break down, at the university of houston, 2024 to 2026',
  'junior officer, aggie competitive programming club. i write problems and plan the curriculum. 2026 to now',
  'president, seven lakes computer science club, 2025 to 2026',
  'president, seven lakes computer science honor society, 2025 to 2026',
  'usaco gold, icpc regional qualifier, 4x hackathon winner',
  'digital logic, verilog, and lean 4',
];
const TABS = ['keyboard', 'mouse', 'guitar', 'bass', 'minecraft', 'mechanical pencil'];

const ready = async (page, path = '') => {
  await page.goto(path);
  await page.evaluate(() => document.fonts.ready);
  await drawn(page);
};
/** Wait until everything asked for so far has been drawn, however slow the machine is. */
const drawn = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
/** Go to the models, whose code only loads once they're close. */
const toBench = async (page) => {
  await page.locator('#mods').scrollIntoViewIfNeeded();
  await page.locator('#labels > *').first().waitFor({ state: 'attached' });
};
const bending = async (page) => Number(await page.locator('#bend').innerText());
const centre = async (locator) => { const b = await locator.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

test('everything loads', async ({ page }) => {
  await ready(page);
  await expect(page).toHaveTitle('Sidd Ammanur');
  expect(await page.evaluate(() => document.fonts.check("500 17px 'Familjen Grotesk'"))).toBe(true);
});

test('only fonts are kept by the browser, and every page has the security headers', async ({ request }) => {
  const headers = async (path) => (await request.get(path)).headers();
  for (const path of ['/', '/css/site.css', '/js/main.js', '/img/og.png', '/some/missing/page', '/fonts/familjen-grotesk-400.woff2']) {
    const found = await headers(path);
    expect(found['cache-control'], path).toBe(path.endsWith('.woff2') ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate');
    expect(found['content-security-policy'], path).toContain("default-src 'none'");
    expect(found['content-security-policy'], path).not.toMatch(/unsafe|http|\*/);
    expect(found['x-content-type-options'], path).toBe('nosniff');
    expect(found['referrer-policy'], path).toBe('strict-origin-when-cross-origin');
    expect(found['x-frame-options'], path).toBe('DENY');
  }
});

test('pages have no inline scripts or styles, which the policy would block', async ({ request }) => {
  // Playwright's own scripts get past the policy, so read the pages for anything it would block instead.
  for (const path of ['/', '/missing']) {
    const html = await (await request.get(path)).text();
    expect(html).not.toMatch(/<style|\sstyle=|\son[a-z]+="/);
    const inline = [...html.matchAll(/<script(?![^>]*\ssrc=)([^>]*)>/g)].map((m) => m[1].trim());
    expect(inline.filter((attributes) => attributes !== 'type="application/ld+json"')).toEqual([]);
  }
});

test('no sideways scrolling at any width', async ({ page }) => {
  await ready(page);
  for (const width of [320, 360, 390, 768, 900, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(80);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${width}`).toBeLessThanOrEqual(width);
  }
});

test('the intro fits a 1440 x 900 window', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await ready(page);
  expect((await page.locator('#intro').boundingBox()).height).toBeLessThanOrEqual(900);
});

test('each wire starts just after its line of text', async ({ page }) => {
  // Read the real pixels: the wire's dot is the first solid gold to the right of the line.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [900, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    await ready(page);
    const gaps = await page.evaluate(() => {
      const canvas = document.getElementById('chip-canvas');
      const ratio = canvas.width / canvas.clientWidth;
      const outer = canvas.getBoundingClientRect();
      const context = canvas.getContext('2d');
      return [...document.querySelectorAll('[data-wire]')].map((item) => {
        const range = document.createRange();
        range.selectNodeContents(item);
        const boxes = [...range.getClientRects()].filter((b) => b.width > 1);
        const top = Math.min(...boxes.map((b) => b.top));
        const line = boxes.filter((b) => b.top < top + 12);
        const right = Math.max(...line.map((b) => b.right)) - outer.left;
        const y = (line[0].top + line[0].bottom) / 2 - outer.top;
        const pixels = context.getImageData(Math.round(right * ratio), Math.round(y * ratio), Math.round(60 * ratio), 1).data;
        for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] > 200) return i / 4 / ratio;
        return Infinity;
      });
    });
    for (const gap of gaps) expect(gap, `${width}: ${gaps}`).toBeLessThan(24);
  }
});

test('field: drag, arrow keys, optimize and put back', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await ready(page);
  await page.locator('#research').scrollIntoViewIfNeeded();
  const start = await bending(page);
  const point = page.locator('.point').first();
  const from = await centre(point);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 90, from.y + 60, { steps: 5 });
  await page.mouse.up();
  const to = await centre(point);
  expect(Math.abs(to.x - from.x - 90)).toBeLessThan(2);
  const dragged = await bending(page);
  expect(dragged).not.toBe(start);

  await point.focus();
  await page.keyboard.press('ArrowRight');
  expect((await centre(point)).x).toBeGreaterThan(to.x + 5);

  const button = page.locator('#optimize');
  await button.click();
  await expect(button).toHaveText('put them back', { timeout: 20000 });
  expect(await bending(page)).toBeLessThan(dragged);
  await button.click();
  await expect(button).toHaveText('optimize it');
  expect(await bending(page)).toBeCloseTo(start, 2);
});

test('field: pressing the button again does not speed the run up', async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.requestAnimationFrame;
    window.stepsWaiting = 0;
    window.mostWaiting = 0;
    window.requestAnimationFrame = (callback) => {
      if (callback.name !== 'animate') return real(callback);
      window.mostWaiting = Math.max(window.mostWaiting, ++window.stepsWaiting);
      return real((now) => { window.stepsWaiting--; callback(now); });
    };
  });
  await ready(page);
  await page.locator('#research').scrollIntoViewIfNeeded();
  await page.evaluate(() => { for (let i = 0; i < 4; i++) document.getElementById('optimize').click(); });
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.mostWaiting)).toBe(1);
});

test('field: a run takes about as long on a slow machine', async ({ page }) => {
  // Hold every frame back a quarter of a second. At one step per frame this took 14 seconds.
  await page.addInitScript(() => {
    const real = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => real(() => setTimeout(() => callback(performance.now()), 250));
  });
  await ready(page);
  await page.locator('#research').scrollIntoViewIfNeeded();
  await page.locator('#optimize').click();
  await expect(page.locator('#optimize')).toHaveText('put them back', { timeout: 6000 });
});

test('field: moving a point stops a run', async ({ page }) => {
  await ready(page);
  await page.locator('#research').scrollIntoViewIfNeeded();
  await page.locator('#optimize').click();
  await page.waitForTimeout(100);
  await page.locator('.point').nth(1).focus();
  await page.keyboard.press('ArrowUp');
  const stopped = await bending(page);
  await page.waitForTimeout(300);
  expect(await bending(page)).toBe(stopped);
  await expect(page.locator('#optimize')).toHaveText('optimize it');
});

test("field: points can't be dragged over the text, even after a resize", async ({ page }) => {
  for (const width of [390, 768, 900, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await ready(page);
    const clear = async () => page.evaluate(() => {
      const text = document.getElementById('field-text').getBoundingClientRect();
      return [...document.querySelectorAll('.point span')].every((dot) => {
        const box = dot.getBoundingClientRect();
        return box.left >= text.right || box.top >= text.bottom;
      });
    });
    expect(await clear(), `start at ${width}`).toBe(true);
    const point = page.locator('.point').first();
    await point.scrollIntoViewIfNeeded();
    const at = await centre(point);
    const text = await page.locator('#field-text').boundingBox();
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(text.x + 100, Math.max(5, text.y + 200), { steps: 6 });
    await page.mouse.up();
    expect(await clear(), `dragged at ${width}`).toBe(true);
    await page.setViewportSize({ width: width === 1440 ? 1000 : width - 40, height: 900 });
    await page.waitForTimeout(80);
    expect(await clear(), `resized from ${width}`).toBe(true);
  }
});

test('bench: tabs, slider and turning', async ({ page }) => {
  await ready(page);
  await toBench(page);
  const slider = page.locator('#apart');
  await expect(slider).toHaveValue('100', { timeout: 5000 });
  const canvas = page.locator('#bench-canvas');
  for (const name of TABS) {
    const tab = page.locator('#tabs').getByRole('button', { name, exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#bench-text > :visible')).toHaveCount(1);
    await expect(page.locator(`[data-item="${name}"]`)).toBeVisible();
    await expect(slider).toHaveValue('100', { timeout: 5000 });
  }
  const picture = () => canvas.evaluate((c) => c.toDataURL());
  const before = await picture();
  await slider.fill('20');
  await expect.poll(picture).not.toBe(before);
  await canvas.focus();
  await page.keyboard.press('ArrowRight');
  await expect(canvas).toHaveAttribute('aria-valuenow', '9');
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + 100, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 100, { steps: 4 });
  await page.mouse.up();
  await expect(canvas).toHaveAttribute('aria-valuenow', '54');
});

test('bench: a mod is gold in the list and on the drawing, and each one lights the other', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ready(page);
  await toBench(page);
  const gold = 'rgb(226, 189, 114)';
  const lit = 'rgb(240, 207, 139)';
  for (const [item, mod, plain] of [['keyboard', 'tape mod', 'plate'], ['mouse', 'top shell', 'battery'], ['guitar', 'hidden preamp', 'body'], ['bass', 'push-pull knob', 'preamp'], ['mechanical pencil', 'push-point nib', 'tip']]) {
    await page.getByRole('button', { name: item, exact: true }).click();
    await page.mouse.move(2, 2);
    const line = page.locator(`[data-item="${item}"] li`).filter({ hasText: mod });
    const listed = line.getByRole('button');
    const label = page.locator('#labels').getByText(mod, { exact: true });
    await expect(label).toHaveCSS('color', gold);
    await expect(line.locator('b')).toHaveCSS('color', gold);
    await expect(page.locator('#labels').getByText(plain, { exact: true })).toHaveCSS('color', 'rgb(240, 231, 218)');
    for (const pick of [() => line.hover(), () => label.hover(), () => listed.focus(), () => label.focus()]) {
      await pick();
      await expect(line).toHaveClass('lit');
      await expect(label).toHaveCSS('color', lit);
      await page.mouse.move(2, 2);
      await page.evaluate(() => /** @type {HTMLElement} */ (document.activeElement).blur());
      await expect(line).not.toHaveClass('lit');
      await expect(label).toHaveCSS('color', gold);
    }
  }
});

// Blocking a file is a failed request, so this one uses the plain test.
base('nothing moves when the code for the models arrives', async ({ page }) => {
  await page.route('**/bench/view.js', (route) => route.abort());
  const heights = async () => {
    /** @type {number[]} */
    const found = [];
    for (const width of [390, 820, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('');
      await page.evaluate(() => document.fonts.ready);
      await page.locator('#mods').scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      found.push(await page.evaluate(() => document.documentElement.scrollHeight));
    }
    return found;
  };
  const without = await heights();
  await page.unroute('**/bench/view.js');
  expect(await heights()).toEqual(without);
});

test('bench: the other parts are listed only where the drawing has no names', async ({ page }) => {
  await ready(page);
  await toBench(page);
  for (const [width, labelled] of [[390, false], [600, false], [625, true], [820, true], [910, true], [925, false], [960, false], [970, true], [1440, true]]) {
    await page.setViewportSize({ width, height: 900 });
    await page.locator('#stage').scrollIntoViewIfNeeded();
    await expect(page.locator('#labels')).toBeVisible({ visible: labelled, timeout: 5000 });
    await expect(page.locator('[data-item="keyboard"] .also-inside')).toBeVisible({ visible: !labelled });
  }
});

/** A small copy of what the 3D canvas shows, and how much of it is filled. */
const solid = (page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => {
  const source = document.querySelector('#bench-canvas');
  const copy = document.createElement('canvas');
  copy.width = 90; copy.height = 60;
  const context = copy.getContext('2d');
  context.drawImage(source, 0, 0, 90, 60);
  const { data } = context.getImageData(0, 0, 90, 60);
  done({ picture: data.join(), filled: data.filter((v, i) => i % 4 === 3 && v > 200).length });
})));

test('bench: the mouse is a 3D model that turns, comes apart and lights up, and then rests', async ({ page }) => {
  await page.addInitScript(() => {
    window.draws = 0;
    for (const name of ['drawElements', 'drawElementsInstanced']) {
      const real = WebGL2RenderingContext.prototype[name];
      WebGL2RenderingContext.prototype[name] = function draw(...args) { window.draws++; return real.apply(this, args); };
    }
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  /** @type {string[]} */
  const fetched = [];
  page.on('request', (request) => fetched.push(new URL(request.url()).pathname));
  await ready(page);
  expect(fetched.filter((path) => /three|\.glb/.test(path))).toEqual([]);
  await toBench(page);
  await page.locator('#tabs').getByRole('button', { name: 'mouse' }).click();
  await expect(page.locator('#labels').getByText('top shell', { exact: true })).toBeVisible();
  // The keyboard is there too if it got to open first. Nothing else is fetched early.
  expect(fetched.filter((path) => path.endsWith('.glb') && path !== '/models/keyboard.glb')).toEqual(['/models/mouse.glb']);
  const apart = await solid(page);
  expect(apart.filled).toBeGreaterThan(300);
  await page.locator('#apart').fill('0');
  await expect.poll(async () => (await solid(page)).picture !== apart.picture).toBe(true);
  const whole = await solid(page);
  await page.locator('#bench-canvas').focus();
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await solid(page)).picture !== whole.picture).toBe(true);
  // Pointing at the middle of the drawing finds a part, and its line in the list.
  await page.locator('#apart').fill('100');
  await expect(page.locator('#labels').getByText('top shell', { exact: true })).toBeVisible();
  await drawn(page);
  // The first line runs from the shell to its name, so a little past its start is the shell.
  const spot = await page.locator('#labels line').first().evaluate((element) => {
    const at = (name) => Number(element.getAttribute(name));
    const box = element.ownerSVGElement.getBoundingClientRect();
    const length = Math.hypot(at('x1') - at('x2'), at('y1') - at('y2'));
    return { x: box.left + at('x1') + ((at('x1') - at('x2')) / length) * 40, y: box.top + at('y1') + ((at('y1') - at('y2')) / length) * 40 };
  });
  await page.mouse.move(spot.x, spot.y);
  await expect(page.locator('[data-item="mouse"] li').filter({ hasText: '3d printed, in place' })).toHaveClass('lit');
  await page.waitForTimeout(200);
  const before = await page.evaluate(() => window.draws);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.draws)).toBe(before);
});

test('bench: with reduced motion the first model is there without touching anything', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ready(page);
  await toBench(page);
  await expect.poll(async () => (await solid(page)).filled).toBeGreaterThan(300);
});

test('bench: no names show before the first model is drawn', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  /** @type {() => void} */
  let release = () => {};
  const held = new Promise((done) => { release = () => done(undefined); });
  await page.route('**/keyboard.glb', async (route) => { await held; await route.continue(); });
  await ready(page);
  await toBench(page);
  await drawn(page);
  await expect(page.locator('#labels')).toBeHidden();
  release();
  await expect(page.locator('#labels')).toBeVisible();
});

test('bench: a slider moved while a model loads stays where it was put', async ({ page }) => {
  /** @type {() => void} */
  let release = () => {};
  const held = new Promise((done) => { release = () => done(undefined); });
  await page.route('**/guitar.glb', async (route) => { await held; await route.continue(); });
  await ready(page);
  await toBench(page);
  const asked = page.waitForRequest('**/guitar.glb');
  await page.locator('#tabs').getByRole('button', { name: 'guitar' }).click();
  await asked;
  await page.locator('#apart').fill('40');
  release();
  await expect.poll(async () => (await solid(page)).filled).toBeGreaterThan(100);
  await page.waitForTimeout(400);
  await expect(page.locator('#apart')).toHaveValue('40');
});

test('bench: a model that arrives late does not disturb the tab chosen after it', async ({ page }) => {
  /** @type {() => void} */
  let release = () => {};
  const held = new Promise((done) => { release = () => done(undefined); });
  await page.route('**/mouse.glb', async (route) => { await held; await route.continue(); });
  await ready(page);
  await toBench(page);
  const slider = page.locator('#apart');
  await expect(slider).toHaveValue('100', { timeout: 5000 });
  const asked = page.waitForRequest('**/mouse.glb');
  await page.locator('#tabs').getByRole('button', { name: 'mouse' }).click();
  await expect(slider).toHaveValue('0');
  await asked;
  await page.locator('#tabs').getByRole('button', { name: 'keyboard' }).click();
  const arrived = page.waitForResponse('**/mouse.glb');
  release();
  await (await arrived).finished();
  await expect(slider).toHaveValue('100', { timeout: 5000 });
  // Still drawing, after the mouse has had time to finish loading.
  await page.waitForTimeout(500);
  const picture = () => page.locator('#bench-canvas').evaluate((c) => c.toDataURL());
  const before = await picture();
  await slider.fill('20');
  await expect.poll(picture).not.toBe(before);
});

test('bench: every part of the 3D models has a name, and no line crosses another name', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ready(page);
  await toBench(page);
  for (const [item, count] of [['keyboard', 8], ['mouse', 8], ['guitar', 9], ['bass', 8], ['minecraft', 4], ['mechanical pencil', 7]]) {
    await page.locator('#tabs').getByRole('button', { name: String(item), exact: true }).click();
    await expect(page.locator('#labels > :not(svg):visible')).toHaveCount(Number(count));
    await drawn(page);
    const crossed = await page.evaluate(() => {
      const root = document.getElementById('labels').getBoundingClientRect();
      const names = [...document.querySelectorAll('#labels > :not(svg)')].map((e) => ({ name: e.textContent, box: e.getBoundingClientRect() }));
      return [...document.querySelectorAll('#labels line')].flatMap((line, i) => names.filter(({ box }, j) => i !== j && Array.from({ length: 41 }, (_, k) => k / 40).some((t) => {
        const [x1, y1, x2, y2] = ['x1', 'y1', 'x2', 'y2'].map((key) => Number(line.getAttribute(key)));
        const [x, y] = [root.left + x1 + (x2 - x1) * t, root.top + y1 + (y2 - y1) * t];
        return x > box.left && x < box.right && y > box.top + 3 && y < box.bottom - 3;
      })).map(({ name }) => `${names[i].name} crosses ${name}`));
    });
    expect(crossed).toEqual([]);
  }
});

test('bench: without WebGL there is a picture instead, and no dead controls', async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function get(kind, options) { return /webgl/.test(kind) ? null : getContext.call(this, kind, options); };
    // three.js reports the failure itself, which is expected here.
    const error = console.error;
    console.error = (...args) => { if (!/WebGL/.test(String(args[0]))) error(...args); };
  });
  await ready(page);
  await toBench(page);
  await page.locator('#tabs').getByRole('button', { name: 'mouse' }).click();
  const picture = page.getByRole('img', { name: 'mouse, taken apart' });
  await expect(picture).toBeVisible();
  await expect.poll(() => picture.evaluate((image) => image.naturalWidth)).toBeGreaterThan(500);
  await expect(page.locator('#apart')).toBeHidden();
  await expect(page.locator('#bench-canvas')).toBeHidden();
  await expect(page.locator('[data-item="mouse"] .also-inside')).toBeVisible();
  await page.locator('#tabs').getByRole('button', { name: 'minecraft' }).click();
  for (const version of ['1.21', '1.8.9', '1.12']) {
    await page.locator('#versions').getByRole('button', { name: version }).click();
    const world = page.getByRole('img', { name: version === '1.21' ? 'minecraft 1.21, taken apart' : `minecraft ${version}`, exact: true });
    await expect.poll(() => world.evaluate((image) => image.naturalWidth)).toBeGreaterThan(500);
  }
});

const VERSIONS = [
  ['1.8.9', 'the pvp one', 'no cooldown between hits, so fights come down to timing, clicking and bridging fast.'],
  ['1.12', 'the zombie one', 'i modded this one into a zombie apocalypse. wall yourself in and see how long you last.'],
  ['1.21', 'the deep sea one', 'i made a deep sea horror mod, for when you want your world a little scarier and a bit more of a challenge.'],
];

test('minecraft: versions work by click and by keyboard, and leave the slider and the turn alone', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ready(page);
  await toBench(page);
  await expect(page.locator('#versions')).toBeHidden();
  await page.getByRole('button', { name: 'minecraft', exact: true }).click();
  await expect(page.locator('#versions [aria-pressed="true"]')).toHaveText(/^1\.21/);
  await expect(page.getByText('one patch of world, three versions.')).toBeVisible();
  await expect(page.locator('#labels').getByText('seabed')).toBeVisible();
  await page.locator('#apart').fill('70');
  await page.locator('#bench-canvas').focus();
  await page.keyboard.press('ArrowRight');
  let last = await solid(page);
  for (const [name, title, text] of VERSIONS) {
    const button = page.getByRole('button', { name: `${name} ${title}`, exact: true });
    if (name === '1.8.9') await button.click();
    else { await button.focus(); await page.keyboard.press('Enter'); }
    await expect(page.locator('[data-version]:visible')).toHaveCount(1);
    await expect(page.locator(`[data-version="${name}"] > p`)).toHaveText(text);
    await expect(page.locator('#version-status')).toHaveText(`${name}, ${title}. ${text}`);
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#versions [aria-pressed="true"]')).toHaveCount(1);
    // Gold only on the versions he modded.
    await expect(button).toHaveCSS('color', name === '1.8.9' ? 'rgb(240, 231, 218)' : 'rgb(240, 207, 139)');
    await expect(page.locator('#apart')).toHaveValue('70');
    await expect(page.locator('#bench-canvas')).toHaveAttribute('aria-valuenow', '9');
    await expect.poll(async () => (await solid(page)).picture !== last.picture).toBe(true);
    last = await solid(page);
  }
  await page.getByRole('button', { name: 'keyboard', exact: true }).click();
  await expect(page.locator('#versions')).toBeHidden();
});

test('minecraft: changing version very fast still ends on the right one', async ({ page }) => {
  await ready(page);
  await toBench(page);
  await page.getByRole('button', { name: 'minecraft', exact: true }).click();
  const slider = page.locator('#apart');
  await expect(slider).toHaveValue('100', { timeout: 5000 });
  await page.mouse.move(2, 2);
  /** The picture once nothing is moving. */
  const settled = async () => { await page.waitForTimeout(1300); return (await solid(page)).picture; };
  const choose = (name) => page.evaluate((wanted) => /** @type {HTMLElement} */ ([...document.querySelectorAll('#versions button')].find((b) => b.textContent.startsWith(wanted))).click(), name);
  // Not one of the versions that move by themselves, so two pictures can match.
  await choose('1.21');
  const expected = await settled();
  for (let i = 0; i < 25; i++) {
    await choose(['1.8.9', '1.12', '1.21'][i % 3]);
    await page.waitForTimeout(i % 4 * 30);
  }
  await choose('1.21');
  expect(await settled()).toBe(expected);
  await expect(slider).toHaveValue('100');
});

/** Open a version put together, with the pointer away. */
const toVersion = async (page, version) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await ready(page);
  await toBench(page);
  await page.getByRole('button', { name: 'minecraft', exact: true }).click();
  await page.locator('#versions').getByRole('button', { name: version }).click();
  await expect(page.locator('#apart')).toHaveValue('0', { timeout: 5000 });
  await page.locator('#stage').scrollIntoViewIfNeeded();
  await page.mouse.move(2, 2);
  await page.waitForTimeout(1200);
};
/** How many times the model is drawn in a while. @param {number} time */
const drawings = (page, time) => page.evaluate(async (wait) => {
  const { prototype } = WebGL2RenderingContext;
  const { clear } = prototype;
  let count = 0;
  prototype.clear = function counted(...args) { count++; return clear.apply(this, args); };
  await new Promise((done) => setTimeout(done, wait));
  prototype.clear = clear;
  return count;
}, time);

for (const version of ['1.8.9', '1.12']) {
  test(`minecraft ${version}: it moves by itself, but not when paused, off screen or with reduced motion`, async ({ page }) => {
    await toVersion(page, version);
    expect(await drawings(page, 600)).toBeGreaterThan(5);
    // Pressed from here, so the page doesn't scroll away.
    await page.locator('#motion').evaluate((button) => /** @type {HTMLElement} */ (button).click());
    await drawn(page);
    expect(await drawings(page, 500)).toBe(0);
    await page.locator('#motion').evaluate((button) => /** @type {HTMLElement} */ (button).click());
    expect(await drawings(page, 600)).toBeGreaterThan(5);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForTimeout(300);
    expect(await drawings(page, 500)).toBe(0);
    await page.locator('#stage').scrollIntoViewIfNeeded();
    await expect.poll(() => drawings(page, 300)).toBeGreaterThan(2);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await drawn(page);
    expect(await drawings(page, 500)).toBe(0);
    await expect(page.locator('#apart')).toHaveValue('0');
  });
}

test('minecraft 1.8.9: a big hit lands by click and by keyboard, even when held still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await toVersion(page, '1.8.9');
  const canvas = page.locator('#bench-canvas');
  await expect(canvas).toHaveAccessibleDescription("press enter to land a hit, once it's together");
  const picture = async () => (await solid(page)).picture;
  const rest = await picture();
  const lands = async (act) => {
    await act();
    await expect.poll(picture).not.toBe(rest);
    await expect.poll(picture, { timeout: 8000 }).toBe(rest);
  };
  await canvas.focus();
  await lands(() => page.keyboard.press('Enter'));
  await lands(() => page.keyboard.press('Space'));
  // The cursor changes over a fighter.
  const box = await canvas.boundingBox();
  let found = null;
  for (let y = 0.2; y < 0.7 && !found; y += 0.05) {
    for (let x = 0.3; x < 0.7 && !found; x += 0.03) {
      await page.mouse.move(box.x + box.width * x, box.y + box.height * y);
      if (await canvas.evaluate((c) => c.classList.contains('pressable'))) found = [box.x + box.width * x, box.y + box.height * y];
    }
  }
  expect(found).not.toBeNull();
  await lands(async () => { await page.mouse.click(found[0], found[1]); await page.mouse.move(2, 2); });
  // With the bridge gone there's nothing to fight on.
  await page.locator('#apart').fill('60');
  await drawn(page);
  const split = await picture();
  await canvas.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  expect(await picture()).toBe(split);
});

test('minecraft 1.12: the nearest ones turn toward a tap, then turn back', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await toVersion(page, '1.12');
  const picture = async () => (await solid(page)).picture;
  const rest = await picture();
  const box = await page.locator('#bench-canvas').boundingBox();
  await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.8);
  await page.mouse.move(2, 2);
  await expect.poll(picture).not.toBe(rest);
  await expect.poll(picture, { timeout: 8000 }).toBe(rest);
});

test('minecraft: the lights show only when apart, and go out near the pointer', async ({ page }) => {
  await ready(page);
  await toBench(page);
  await page.getByRole('button', { name: 'minecraft', exact: true }).click();
  await page.mouse.move(2, 2);
  await page.locator('#stage').scrollIntoViewIfNeeded();
  await expect(page.locator('#apart')).toHaveValue('100', { timeout: 5000 });
  /** Where the gold is, in CSS pixels. Nothing else in the column is that color. */
  const gold = () => page.locator('#bench-canvas').evaluate((source) => {
    const canvas = document.createElement('canvas');
    canvas.width = source.width; canvas.height = source.height;
    const context = canvas.getContext('2d');
    context.drawImage(source, 0, 0);
    const ratio = source.width / source.clientWidth;
    const { data, width } = context.getImageData(0, 0, canvas.width, canvas.height);
    let count = 0; let x = 0; let y = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] > 200 && data[i] > 150 && data[i] - data[i + 2] > 60) { count++; x += (i / 4) % width; y += Math.floor(i / 4 / width); }
    }
    return { count, x: x / count / ratio, y: y / count / ratio };
  });
  await drawn(page);
  const lit = await gold();
  expect(lit.count).toBeGreaterThan(10);
  const box = await page.locator('#bench-canvas').boundingBox();
  await page.mouse.move(box.x + lit.x + 60, box.y + lit.y);
  await expect.poll(async () => (await gold()).count).toBe(0);
  await page.mouse.move(box.x + 5, box.y + 5);
  await expect.poll(async () => (await gold()).count).toBeGreaterThan(10);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Off the model, so nothing is dimmed, but still close to the lights.
  await page.mouse.move(box.x + 5, box.y + 5);
  await page.waitForTimeout(300);
  expect((await gold()).count).toBeGreaterThan(10);
  await page.locator('#apart').fill('0');
  await expect.poll(async () => (await gold()).count).toBe(0);
  // Highlighting a layer must not give it away either.
  await page.locator('[data-version="1.21"] li').first().hover();
  await page.waitForTimeout(100);
  expect((await gold()).count).toBe(0);
});

test('mechanical pencil: the tip sinks in and bounces back, by click and by keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await ready(page);
  await toBench(page);
  await page.getByRole('button', { name: 'mechanical pencil', exact: true }).click();
  const slider = page.locator('#apart');
  await expect(slider).toHaveValue('100', { timeout: 5000 });
  await slider.fill('0');
  await page.mouse.move(2, 2);
  await drawn(page);
  /** How many different pictures there are over the next second, and whether it ends where it began. */
  const watch = () => page.locator('#bench-canvas').evaluate(async (canvas) => {
    const seen = [canvas.toDataURL()];
    const start = performance.now();
    while (performance.now() - start < 1000) {
      await new Promise(requestAnimationFrame);
      seen.push(canvas.toDataURL());
    }
    return { different: new Set(seen).size, back: seen[0] === seen.at(-1) };
  });
  /** Do something while watching. @param {() => Promise<unknown>} act */
  const during = async (act) => { const watching = watch(); await page.waitForTimeout(50); await act(); return watching; };
  const canvas = page.locator('#bench-canvas');
  await canvas.focus();
  expect(await during(() => page.keyboard.press('Enter'))).toEqual({ different: expect.any(Number), back: true });
  expect((await during(() => page.keyboard.press('Space'))).different).toBeGreaterThan(3);
  // The furthest left of what's drawn is the lead, so a little right of it is the tip.
  const tip = await canvas.evaluate((source) => {
    const copy = document.createElement('canvas');
    copy.width = source.width; copy.height = source.height;
    const context = copy.getContext('2d');
    context.drawImage(source, 0, 0);
    const { data, width, height } = context.getImageData(0, 0, copy.width, copy.height);
    const ratio = width / source.clientWidth;
    for (let x = 0; x < width; x++) {
      const rows = Array.from({ length: height }, (_, y) => y).filter((y) => data[(y * width + x) * 4 + 3] > 250);
      if (rows.length > 30 * ratio) return { x: x / ratio, y: rows[rows.length >> 1] / ratio };
    }
    return { x: 0, y: 0 };
  });
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + tip.x, box.y + tip.y);
  await page.waitForTimeout(100);
  const clicked = await during(() => page.mouse.click(box.x + tip.x, box.y + tip.y));
  expect(clicked.different).toBeGreaterThan(3);
  expect(clicked.back).toBe(true);
  // It stays the way it was left.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(slider).toHaveValue('0');
  await drawn(page);
  expect((await during(() => page.mouse.click(box.x + tip.x, box.y + tip.y))).different).toBe(1);
});

test('the cursor is a probe everywhere, except over text', async ({ page }) => {
  const cursorOf = (selector) => page.locator(selector).first().evaluate((element) => getComputedStyle(element).cursor);
  const uses = async (selector, image, fallback) => {
    const at = image.startsWith('ring') ? 16 : 6;
    const found = await cursorOf(selector);
    expect(found, selector).toMatch(new RegExp(`/img/cursors/${image}\\.png.* ${at} ${at}, ${fallback}$`));
    return found;
  };
  await ready(page);
  await toBench(page);
  await uses('html', 'probe', 'auto');
  for (const selector of ['.lead', '.name', '[data-wire="0"]', '.blurb']) expect(await cursorOf(selector)).toBe('text');
  for (const selector of ['.links a', '.chip-block', '.row a', '#sound', '#optimize', '.parts button']) await uses(selector, 'probe-link', 'pointer');
  for (const selector of ['.point', '#bench-canvas', '#apart']) await uses(selector, 'ring-open', 'grab');
  const point = page.locator('.point').first();
  await point.scrollIntoViewIfNeeded();
  const at = await centre(point);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await uses('.point', 'ring-closed', 'grabbing');
  await page.mouse.move(at.x + 40, at.y + 20, { steps: 3 });
  await uses('.point', 'ring-closed', 'grabbing');
  await page.mouse.up();
  await uses('.point', 'ring-open', 'grab');
});

test('the cursors point with the tip of the needle and the middle of the ring', async ({ page }) => {
  await ready(page);
  /** The solid gold pixels, in CSS pixels, and how see-through the pointed-at pixel is. */
  const read = (name, scale) => page.evaluate(async ({ url, scale: by }) => {
    const bitmap = await createImageBitmap(await (await fetch(url)).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    const gold = [];
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 150 && data[i + 3] > 230) gold.push([((i / 4) % bitmap.width + 0.5) / by, (Math.floor(i / 4 / bitmap.width) + 0.5) / by]);
    }
    return { size: [bitmap.width, bitmap.height], gold, middle: data[(16.5 * by * bitmap.width + 16.5 * by) * 4 + 3] };
  }, { url: `/img/cursors/${name}${scale === 2 ? '@2x' : ''}.png`, scale });
  for (const scale of [1, 2]) {
    for (const name of ['probe', 'probe-link']) {
      const { size, gold } = await read(name, scale);
      expect(size).toEqual([32 * scale, 32 * scale]);
      expect(gold.some(([x, y]) => Math.floor(x) === 6 && Math.floor(y) === 6), `${name} ${scale}x`).toBe(true);
    }
    // Nothing of the plain needle is higher or further left than its tip, and it's about 24 pixels long.
    const { gold } = await read('probe', scale);
    expect(Math.min(...gold.map(([x]) => x))).toBeGreaterThan(5.4);
    expect(Math.min(...gold.map(([, y]) => y))).toBeGreaterThan(5.4);
    const length = Math.max(...gold.map(([x, y]) => Math.hypot(x - 6.5, y - 6.5)));
    expect(length).toBeGreaterThan(21);
    expect(length).toBeLessThan(25);
    const [open, closed] = [await read('ring-open', scale), await read('ring-closed', scale)];
    const reach = ({ gold: ring }) => Math.max(...ring.map(([x, y]) => Math.hypot(x - 16.5, y - 16.5)));
    expect(reach(closed)).toBeLessThan(reach(open));
    for (const ring of [open, closed]) {
      expect(ring.size).toEqual([32 * scale, 32 * scale]);
      for (const axis of [0, 1]) expect((Math.min(...ring.gold.map((p) => p[axis])) + Math.max(...ring.gold.map((p) => p[axis]))) / 2).toBeCloseTo(16.5, 0);
    }
  }
});

test('a link says where it goes, once it has been pointed at or focused', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ready(page);
  const label = page.locator('.preview');
  await expect(label).toBeHidden();
  const code = 'code on github';
  for (const [selector, words] of [
    ['[data-wire="0"] a', 'live demo'], ['[data-wire="1"] a', 'live demo'], ['[data-wire="2"] a', code], ['[data-wire="3"] a', 'tamuacpc.org'],
    ...['#intro', '#contact'].flatMap((part) => [[`${part} a[href^="mailto:"]`, 'write me an email'], [`${part} .links a[href*="github"]`, 'github.com/sidammanur'], [`${part} .links a[href*="linkedin"]`, 'linkedin.com/in/siddharth-ammanur']]),
    ...['live demo', 'live demo', code, 'tamuacpc.org', 'jump to cs club', 'jump to honor society'].map((text, i) => [`.chip-block:nth-child(${i + 1})`, text]),
  ]) {
    const link = page.locator(selector);
    await link.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => document.documentElement.scrollHeight);
    // The bottom of the link is where the cursor hangs down the furthest.
    const box = await link.boundingBox();
    const at = { x: box.x + 5, y: box.y + box.height - 2 };
    await page.mouse.move(at.x, at.y);
    await expect(label, selector).toHaveText(words);
    await expect(label).toBeVisible();
    const shown = await label.boundingBox();
    const apart = (other) => shown.x >= other.x + other.width || other.x >= shown.x + shown.width || shown.y >= other.y + other.height || other.y >= shown.y + shown.height;
    expect(apart(box), `${selector} is covered`).toBe(true);
    expect(apart({ x: at.x, y: at.y, width: 14, height: 24 }), `${selector} is under the cursor`).toBe(true);
    expect(shown.x >= 0 && shown.y >= 0 && shown.x + shown.width <= 1440 && shown.y + shown.height <= 900, selector).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(before);
    await page.mouse.move(2, 2);
    await expect(label).toBeHidden();
    // A screen reader gets the words from the link's description, and the label is hidden from it.
    await expect(link).toHaveAccessibleDescription(words);
    expect(await link.getAttribute('title')).toBeNull();
  }
  await expect(label).toHaveAttribute('aria-hidden', 'true');
  expect(await page.locator('a[href]:not([aria-describedby])').count()).toBe(0);
});

test('link labels wait a moment, open from the keyboard, and close with Escape', async ({ page }) => {
  await ready(page);
  const label = page.locator('.preview');
  // Read in the page, so a slow machine can't blur the timing.
  const waited = await page.evaluate(() => new Promise((done) => {
    const start = performance.now();
    new MutationObserver(() => { if (!document.querySelector('.preview').hidden) done(performance.now() - start); }).observe(document.querySelector('.preview'), { attributes: true });
    document.querySelector('[data-wire="0"] a').dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse', clientY: 10 }));
  }));
  expect(waited).toBeGreaterThan(140);
  await page.keyboard.press('Escape');
  await expect(label).toBeHidden();
  await page.locator('#intro .links a').nth(1).focus();
  await page.keyboard.press('Escape');
  // Leave with the keyboard and come back, which works even where Tab skips links.
  await page.locator('#intro .links a').nth(0).focus();
  await expect(label).toHaveText('write me an email');
  await expect(label).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(label).toBeHidden();
  await expect(page.locator('#intro .links a').nth(0)).toBeFocused();
});

test('link labels stay on a narrow screen', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [390, 820]) {
    await page.setViewportSize({ width, height: 700 });
    await ready(page);
    for (const link of await page.locator('a[aria-describedby]').all()) {
      await link.focus();
      const label = page.locator('.preview');
      await expect(label).toBeVisible();
      const box = await label.boundingBox();
      expect(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= 700, `${width} ${await link.getAttribute('href')} ${JSON.stringify(box)}`).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test('sound turns on and off, and starts off every time', async ({ page }) => {
  await ready(page);
  const button = page.locator('#sound');
  await expect(button).toHaveText('turn sound on');
  await button.click();
  await expect(button).toHaveText('mute');
  await expect(button).toHaveCSS('background-color', 'rgb(226, 189, 114)');
  await button.click();
  await expect(button).toHaveText('turn sound on');
});

test('sound: fades in over about two seconds, never jumps, and never gets loud', async ({ page }) => {
  await ready(page);
  // Render the real sound graph faster than real time, and read the samples.
  const heard = await page.evaluate(async () => {
    const { buildSound, LOUDEST } = await import(new URL('js/chip/sound.js', location.href).href);
    const rate = 44100;
    /** Run steps, each at its own time in seconds, against silence. */
    const record = async (seconds, steps) => {
      const context = new OfflineAudioContext(1, rate * seconds, rate);
      const sound = buildSound(context);
      sound.setOn(true, 0);
      for (const [time, wire] of steps) sound.swell(wire, time);
      return (await context.startRendering()).getChannelData(0);
    };
    const peak = (samples, from, to) => samples.slice(from * rate, to * rate).reduce((most, v) => Math.max(most, Math.abs(v)), 0);
    const largestStep = (samples) => samples.reduce((most, v, i) => (i ? Math.max(most, Math.abs(v - samples[i - 1])) : most), 0);
    const hum = await record(6, []);
    // Cross all six wires over and over, a tenth of a second each, then rest.
    const crossing = await record(8, Array.from({ length: 40 }, (_, i) => [3 + i / 10, i < 39 ? i % 6 : -1]));
    const held = await record(8, [[3, 5], [6, -1]]);
    return {
      LOUDEST,
      hum: [[0, 0.1], [0.4, 0.5], [2, 2.5], [5, 6]].map(([a, b]) => peak(hum, a, b)),
      crossing: peak(crossing, 0, 8),
      held: [[2.9, 3], [3, 3.1], [5, 6], [6, 6.1], [7.5, 8]].map(([a, b]) => peak(held, a, b)),
      steps: [hum, crossing, held].map(largestStep),
    };
  });
  const [start, half, two, settled] = heard.hum;
  expect(start).toBeLessThan(settled * 0.2);
  expect(half).toBeLessThan(settled * 0.7);
  expect(two).toBeGreaterThan(settled * 0.9);
  const [before, justAfter, swollen, released, gone] = heard.held;
  expect(swollen).toBeGreaterThan(before * 1.3);
  expect(justAfter).toBeLessThan(before + (swollen - before) * 0.4);
  expect(released).toBeGreaterThan(swollen * 0.8);
  expect(gone).toBeLessThan(before * 1.1);
  expect(heard.crossing).toBeLessThanOrEqual(heard.LOUDEST);
  // A 440 Hz tone at these levels moves less than this between samples. A click would move far more.
  for (const step of heard.steps) expect(step).toBeLessThan(0.004);
});

test('sound: turning it on starts nothing but the hum', async ({ page }) => {
  await page.addInitScript(() => {
    window.started = [];
    for (const name of ['AudioBufferSourceNode', 'OscillatorNode']) {
      const real = window[name].prototype.start;
      window[name].prototype.start = function start(...args) { window.started.push(name); return real.apply(this, args); };
    }
  });
  await ready(page);
  await page.locator('#sound').click();
  await expect(page.locator('#sound')).toHaveText('mute');
  const started = await page.evaluate(() => window.started.length);
  expect(await page.evaluate(() => window.started.includes('AudioBufferSourceNode'))).toBe(false);
  await page.locator('[data-wire="1"]').hover();
  await page.locator('[data-wire="3"]').hover();
  expect(await page.evaluate(() => window.started.length)).toBe(started);
});

test('the chip stops moving when paused, still lights up, and starts again', async ({ page }) => {
  await ready(page);
  const button = page.locator('#motion');
  const chip = () => page.evaluate(() => document.getElementById('chip-canvas').toDataURL());
  const moves = async () => { const before = await chip(); await page.waitForTimeout(400); return await chip() !== before; };
  await expect(button).toHaveText('pause motion');
  expect(await moves()).toBe(true);
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(button).toHaveText('play motion');
  await drawn(page);
  expect(await moves()).toBe(false);
  const dark = await chip();
  await page.locator('[data-wire="1"]').hover();
  await expect.poll(async () => await chip() !== dark).toBe(true);
  await drawn(page);
  expect(await moves()).toBe(false);
  await button.click();
  await expect(button).toHaveText('pause motion');
  expect(await moves()).toBe(true);
});

test('the frame fields block opens the repo', async ({ page }) => {
  await ready(page);
  await expect(page.locator('.chip-block').nth(2)).toHaveAttribute('href', 'https://github.com/sidammanur/3DFrameFieldVisualization');
});

test('a wire swings like a string when pointed at, then settles, and holds still when paused', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await ready(page);
  // Only wires are drawn with round ends. This measures how far each one strays from a straight line.
  await page.evaluate(() => {
    const { prototype } = CanvasRenderingContext2D;
    const { beginPath, moveTo, lineTo, stroke } = prototype;
    let shape = [];
    window.furthest = 0;
    window.strokes = 0;
    prototype.beginPath = function begin() { shape = []; return beginPath.call(this); };
    prototype.moveTo = function move(x, y) { shape.push([x, y]); return moveTo.call(this, x, y); };
    prototype.lineTo = function line(x, y) { shape.push([x, y]); return lineTo.call(this, x, y); };
    prototype.stroke = function draw() {
      if (this.lineCap === 'round') {
        window.strokes++;
        // The first run is level, so any height it gains is swing.
        const level = shape.filter(([x]) => x < shape[0][0] + 40);
        window.furthest = Math.max(window.furthest, ...level.map(([, y]) => Math.abs(y - shape[0][1])));
      }
      return stroke.call(this);
    };
  });
  const swing = async (frames) => {
    await page.evaluate(() => { window.furthest = 0; window.strokes = 0; });
    await expect.poll(() => page.evaluate(() => window.strokes)).toBeGreaterThan(frames * 6);
    return page.evaluate(() => window.furthest);
  };
  await page.mouse.move(2, 2);
  expect(await swing(20)).toBeLessThan(0.6);
  const row = await page.locator('[data-wire="2"]').boundingBox();
  await page.evaluate(() => { window.furthest = 0; });
  await page.mouse.move(row.x + 20, row.y + 10);
  await expect.poll(() => page.evaluate(() => window.furthest)).toBeGreaterThan(1.5);
  await swing(150);
  expect(await swing(20)).toBeLessThan(0.7);
  await page.locator('#motion').click();
  await drawn(page);
  await page.evaluate(() => { window.furthest = 0; });
  await page.mouse.move(row.x + 20, row.y + 10);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.furthest)).toBe(0);
});

test('with reduced motion there is no pause button', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ready(page);
  await expect(page.locator('#motion')).toBeHidden();
  await expect(page.locator('#sound')).toBeVisible();
});

test('a block for a row on this page flashes that row', async ({ page }) => {
  await ready(page);
  await page.getByRole('link', { name: 'cs club' }).click();
  await expect(page.locator('#cs-club')).toHaveClass('flash');
  await expect(page).toHaveURL(/#cs-club$/);
});

test('reduced motion: nothing moves, and controls still work', async ({ page, problems }) => {
  // To take a picture in WebKit, Playwright adds a style of its own, which the site's policy blocks. Only that is excused.
  const picture = async () => {
    const before = problems.length;
    const image = await page.screenshot();
    const during = problems.splice(before);
    problems.push(...during.filter((text) => !text.startsWith('Refused to apply a stylesheet')));
    return image;
  };
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ready(page);
  await toBench(page);
  for (const id of ['#intro', '#research', '#mods']) {
    await page.locator(id).scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    const first = await picture();
    await page.waitForTimeout(1000);
    expect((await picture()).equals(first), id).toBe(true);
  }
  await expect(page.locator('#apart')).toHaveValue('100');
  await page.locator('#optimize').click();
  await expect(page.locator('#optimize')).toHaveText('put them back');
});

test('nothing draws while every part is off screen', async ({ page }) => {
  await ready(page);
  await toBench(page);
  await page.setViewportSize({ width: 1280, height: 200 });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(400);
  const calls = await page.evaluate(async () => {
    let count = 0;
    const real = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function clearRect(...args) { count++; return real.apply(this, args); };
    const clear = WebGL2RenderingContext.prototype.clear;
    WebGL2RenderingContext.prototype.clear = function count3D(...args) { count++; return clear.apply(this, args); };
    await new Promise((done) => setTimeout(done, 500));
    return count;
  });
  expect(calls).toBe(0);
});

test('axe finds no problems', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await ready(page);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  }
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('every link and row is there, and dead controls are not', async ({ page }) => {
    await page.goto('');
    for (const href of LINKS) await expect(page.locator(`a[href="${href}"]`).first()).toBeVisible();
    const emails = page.locator('a[href^="mailto:"]');
    await expect(emails).toHaveCount(2);
    for (const email of await emails.all()) expect(await email.getAttribute('href')).toBe(`mailto:${await email.innerText()}`);
    await expect(page.locator('.row li')).toHaveText(ROWS);
    await expect(page.locator('[data-item="keyboard"] li')).toHaveCount(4);
    await expect(page.locator('[data-item="keyboard"] .also-inside')).toBeVisible();
    await expect(page.locator('[data-item="keyboard"]')).toBeVisible();
    await expect(page.locator('button:visible')).toHaveCount(0);
    await expect(page.locator('input:visible')).toHaveCount(0);
  });
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test('traces go dark again after a tap', async ({ page }) => {
    await ready(page);
    await page.locator('#chip').scrollIntoViewIfNeeded();
    const box = await page.locator('#chip').boundingBox();
    const at = { x: box.x + box.width + 12, y: box.y + 100 };
    /** Traces lit near the tap. Bursts pass through too, but they don't stay. */
    const lit = () => page.locator('#chip-canvas').evaluate((canvas, { x, y }) => {
      const outer = canvas.getBoundingClientRect();
      const ratio = canvas.width / canvas.clientWidth;
      const { data } = canvas.getContext('2d').getImageData((x - outer.left - 8) * ratio, (y - outer.top - 60) * ratio, 26 * ratio, 120 * ratio);
      let count = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200 && data[i] > 235 && data[i + 1] > 205) count++;
      return count;
    }, at);
    await page.locator('#intro').dispatchEvent('pointerdown', { pointerType: 'touch', clientX: at.x, clientY: at.y });
    await expect.poll(lit).toBeGreaterThan(20);
    await page.touchscreen.tap(at.x, at.y);
    await expect.poll(lit).toBe(0);
  });

  test('one tap follows a link, with no label', async ({ page }) => {
    await ready(page);
    await page.evaluate(() => {
      window.labels = 0;
      new MutationObserver(() => { if (!document.querySelector('.preview').hidden) window.labels++; }).observe(document.querySelector('.preview'), { attributes: true });
    });
    await page.getByRole('link', { name: 'cs club' }).tap();
    await expect(page).toHaveURL(/#cs-club$/);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.labels)).toBe(0);
  });

  test('swiping up on a model scrolls the page, and swiping sideways turns the model', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'only Chromium can be sent a real swipe');
    await ready(page);
    await toBench(page);
    const canvas = page.locator('#bench-canvas');
    const devtools = await page.context().newCDPSession(page);
    const swipe = async (xDistance, yDistance) => {
      const box = await canvas.boundingBox();
      await devtools.send('Input.synthesizeScrollGesture', { x: box.x + box.width / 2, y: box.y + box.height / 2, xDistance, yDistance, gestureSourceType: 'touch', speed: 1200 });
    };
    for (const name of TABS) {
      await page.locator('#tabs').getByRole('button', { name, exact: true }).click();
      await expect(page.locator('#apart')).toHaveValue('100', { timeout: 5000 });
      await page.locator('#stage').evaluate((stage) => stage.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const from = await page.evaluate(() => scrollY);
      await swipe(0, 150);
      expect(from - await page.evaluate(() => scrollY), name).toBeGreaterThan(80);
      await expect(canvas).toHaveAttribute('aria-valuenow', '0');
      await page.locator('#stage').evaluate((stage) => stage.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const before = await page.evaluate(() => scrollY);
      await swipe(120, 0);
      expect(await page.evaluate(() => scrollY), name).toBe(before);
      await expect(canvas).not.toHaveAttribute('aria-valuenow', '0');
    }
  });

  test('cursors are left alone', async ({ page }) => {
    await ready(page);
    for (const [selector, cursor] of [['html', 'auto'], ['#sound', 'pointer'], ['.point', 'grab'], ['#bench-canvas', 'grab'], ['.lead', 'auto']]) {
      await expect(page.locator(selector).first()).toHaveCSS('cursor', cursor);
    }
  });
});

base('an unknown address gets the 404 page', async ({ page }) => {
  const response = await page.goto('/some/deep/page');
  expect(response.status()).toBe(404);
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(33, 24, 29)');
  expect(await page.evaluate(async () => (await document.fonts.load("21px 'Familjen Grotesk'")).length)).toBe(1);
  const link = page.getByRole('link', { name: 'go to the home page' });
  expect(await link.evaluate((element) => getComputedStyle(element).cursor)).toContain('/img/cursors/probe-link.png');
  await link.click();
  await expect(page).toHaveTitle('Sidd Ammanur');
});

import { test as base, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/** Every test also fails on console errors, failed requests, or a request to another domain. */
const test = base.extend({
  problems: async ({}, use) => use([]),
  page: async ({ page, problems }, use) => {
    page.on('pageerror', (error) => problems.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
    page.on('requestfailed', (request) => problems.push(`failed: ${request.url()}`));
    page.on('response', (response) => { if (response.status() >= 400) problems.push(`${response.status()}: ${response.url()}`); });
    page.on('request', (request) => { if (!/^(http:\/\/127\.0\.0\.1:4173\/|data:|blob:)/.test(request.url())) problems.push(`outside: ${request.url()}`); });
    await use(page);
    expect(problems).toEqual([]);
  },
});

const LINKS = [
  'https://github.com/sidammanur', 'https://www.linkedin.com/in/siddharth-ammanur/',
  'https://github.com/sidammanur/WoodGrain', 'https://sidammanur.github.io/CrashLens/',
  'https://github.com/sidammanur/3DFrameFieldVisualization', 'https://tamuacpc.org/home',
];
const ROWS = [
  'woodgrain: a wire router for chips that share a package, in rust and lean',
  "crashlens: turns a dashcam clip into a 3d replay and a fault estimate under texas traffic law. won mlh's best use of gemini api at hacktx, with richard huang and daniel deng",
  'a smart dashcam to go with it',
  'frame field visualization: smoothing frame fields on 3d meshes and finding where they break down, at the university of houston, 2024 to 2026',
  'junior officer, aggie competitive programming club. i write problems and plan the curriculum. 2026 to now',
  'president, seven lakes computer science club, 2025 to 2026',
  'president, seven lakes computer science honor society, 2025 to 2026',
  'usaco gold, icpc regional qualifier, uil computer science state champion',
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
  await page.locator('#stage').scrollIntoViewIfNeeded();
  const slider = page.locator('#apart');
  await expect(slider).toHaveValue('100', { timeout: 5000 });
  const canvas = page.locator('#bench-canvas');
  for (const name of TABS) {
    const tab = page.getByRole('button', { name, exact: true });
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

test('bench: pointing at a line in the list lights it', async ({ page }) => {
  await ready(page);
  const item = page.locator('[data-item="keyboard"] li').nth(2);
  await item.hover();
  await expect(item).toHaveClass('lit');
});

test('minecraft: version cubes work by click and by keyboard', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ready(page);
  await expect(page.locator('#versions')).toBeHidden();
  await page.getByRole('button', { name: 'minecraft', exact: true }).click();
  const picture = () => page.locator('#bench-canvas').evaluate((c) => c.toDataURL());
  const note = page.locator('#version-note');
  let last = await picture();
  for (const [name, text] of [
    ['1.8.9', 'from before attacks had a cooldown'], ['1.12', 'a favorite of big modpacks'],
    ['1.21', 'trial chambers and the mace'], ['26.1', 'the first one named after its year'],
  ]) {
    const button = page.getByRole('button', { name, exact: true });
    if (name === '1.8.9') await button.click();
    else { await button.focus(); await page.keyboard.press('Enter'); }
    await expect(note).toHaveText(text);
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#versions [aria-pressed="true"]')).toHaveCount(1);
    await expect.poll(picture).not.toBe(last);
    last = await picture();
  }
  await page.getByRole('button', { name: 'keyboard', exact: true }).click();
  await expect(page.locator('#versions')).toBeHidden();
});

test('minecraft: the lights show only when apart, and go out near the pointer', async ({ page }) => {
  await ready(page);
  await page.getByRole('button', { name: 'minecraft', exact: true }).click();
  await page.mouse.move(2, 2);
  await page.locator('#stage').scrollIntoViewIfNeeded();
  await expect(page.locator('#apart')).toHaveValue('100', { timeout: 5000 });
  /** Where the gold is, in CSS pixels. Nothing else in the column is that color. */
  const gold = () => page.locator('#bench-canvas').evaluate((canvas) => {
    const ratio = canvas.width / canvas.clientWidth;
    const { data, width } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    let count = 0; let x = 0; let y = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] > 200 && data[i] > 150 && data[i] - data[i + 2] > 60) { count++; x += (i / 4) % width; y += Math.floor(i / 4 / width); }
    }
    return { count, x: x / count / ratio, y: y / count / ratio };
  });
  const lit = await gold();
  expect(lit.count).toBeGreaterThan(10);
  const box = await page.locator('#bench-canvas').boundingBox();
  await page.mouse.move(box.x + lit.x + 60, box.y + lit.y);
  await expect.poll(async () => (await gold()).count).toBe(0);
  await page.mouse.move(box.x + 5, box.y + 5);
  await expect.poll(async () => (await gold()).count).toBeGreaterThan(10);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.mouse.move(box.x + lit.x + 60, box.y + lit.y);
  await page.waitForTimeout(300);
  expect((await gold()).count).toBeGreaterThan(10);
  await page.locator('#apart').fill('0');
  await expect.poll(async () => (await gold()).count).toBe(0);
  // Highlighting a layer must not give it away either.
  await page.locator('[data-item="minecraft"] li').first().hover();
  await page.waitForTimeout(100);
  expect((await gold()).count).toBe(0);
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

test('with reduced motion there is no pause button', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ready(page);
  await expect(page.locator('#motion')).toBeHidden();
  await expect(page.locator('#sound')).toBeVisible();
});

test('a block for a row on this page flashes that row', async ({ page }) => {
  await ready(page);
  await page.getByRole('link', { name: 'cs club, under leadership' }).click();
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
  await page.setViewportSize({ width: 1280, height: 200 });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(400);
  const calls = await page.evaluate(async () => {
    let count = 0;
    const real = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function clearRect(...args) { count++; return real.apply(this, args); };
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
    await expect(page.locator('[data-item="keyboard"] li')).toHaveCount(8);
    await expect(page.locator('[data-item="keyboard"]')).toBeVisible();
    await expect(page.locator('button:visible')).toHaveCount(0);
    await expect(page.locator('input:visible')).toHaveCount(0);
  });
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test('traces go dark again after a tap', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await ready(page);
    await page.locator('#chip').scrollIntoViewIfNeeded();
    const picture = () => page.locator('#chip-canvas').evaluate((c) => c.toDataURL());
    const before = await picture();
    const box = await page.locator('#chip').boundingBox();
    await page.touchscreen.tap(box.x + box.width + 20, box.y + 100);
    await page.waitForTimeout(150);
    expect(await picture()).toBe(before);
  });
});

base('an unknown address gets the 404 page', async ({ page }) => {
  const response = await page.goto('/some/deep/page');
  expect(response.status()).toBe(404);
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(33, 24, 29)');
  expect(await page.evaluate(async () => (await document.fonts.load("21px 'Familjen Grotesk'")).length)).toBe(1);
  await page.getByRole('link', { name: 'go to the home page' }).click();
  await expect(page).toHaveTitle('Sidd Ammanur');
});

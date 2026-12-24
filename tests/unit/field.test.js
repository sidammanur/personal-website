import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  START_WIDE, START_TALL, bendingEnergy, clampPoint, closestPair, fieldAngle, heavyDirections, optimize, toPixels, traceField,
} from '../../site/js/field/solve.js';

const WIDE = { width: 1440, height: 700, minDistance: 150, text: null };
const TALL = { width: 390, height: 1040, minDistance: 96, text: { right: 370, bottom: 500 } };
const WIDE_WITH_TEXT = { ...WIDE, text: { right: 530, bottom: 497 } };
const TABLET = { width: 768, height: 1040, minDistance: 96, text: { right: 465, bottom: 445 } };
const near = (a, b, tolerance) => assert.ok(Math.abs(a - b) <= tolerance, `${a} is not within ${tolerance} of ${b}`);

/** Small seeded generator, so a failure can be repeated. */
function seeded(seed) {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

test('matches the reference values', () => {
  for (const [area, start, before, after, pair] of [
    [WIDE, START_WIDE, 4.2922, 2.9716, 150], [TALL, START_TALL, 3.358, 2.2724, 96],
  ]) {
    const points = toPixels(start, area.width, area.height);
    near(bendingEnergy(points), before, 0.001);
    const solved = optimize(points, area);
    near(bendingEnergy(solved), after, 0.001);
    near(closestPair(solved), pair, 0.1);
  }
});

test('energy rises when an opposite pair moves apart on its own', () => {
  const points = toPixels(START_WIDE, 1440, 700);
  // Keep the other two far away so only this pair matters.
  const far = [{ k: 1, x: 500, y: 300 }, { k: -1, x: 600, y: 300 }, { k: 1, x: 90000, y: 0 }, { k: -1, x: 90000, y: 9000 }];
  const apart = far.map((p, i) => (i === 1 ? { ...p, x: 700 } : p));
  assert.ok(bendingEnergy(apart) > bendingEnergy(far));
  assert.equal(points.reduce((sum, p) => sum + p.k, 0), 0);
});

test('4 - k heavy lines leave each point, each along the field', () => {
  const points = toPixels(START_WIDE, 1440, 700);
  points.forEach((p, i) => {
    const directions = heavyDirections(points, i);
    assert.equal(directions.length, 4 - p.k);
    for (const d of directions) {
      const angle = fieldAngle(points, p.x + Math.cos(d) * 1e-4, p.y + Math.sin(d) * 1e-4);
      const quarterTurns = (d - angle) / (Math.PI / 2);
      near(quarterTurns, Math.round(quarterTurns), 1e-4);
    }
  });
});

test('circling a point turns the field by a quarter turn times k', () => {
  const points = toPixels(START_WIDE, 1440, 700);
  for (const p of points) {
    let turned = 0;
    let last = fieldAngle(points, p.x + 10, p.y);
    for (let i = 1; i <= 360; i++) {
      const t = (i / 360) * 2 * Math.PI;
      const angle = fieldAngle(points, p.x + 10 * Math.cos(t), p.y + 10 * Math.sin(t));
      const change = angle - last;
      turned += change - Math.round(change / (Math.PI / 2)) * (Math.PI / 2);
      last = angle;
    }
    near(turned, (p.k * Math.PI) / 2, 1e-6);
  }
});

for (const [name, area] of Object.entries({ WIDE, TALL, WIDE_WITH_TEXT, TABLET })) {
  test(`200 random starts never end higher or out of bounds: ${name}`, () => {
    const random = seeded(5);
    for (let done = 0; done < 200;) {
      const start = [1, -1, -1, 1].map((k) => ({ k, x: random() * area.width, y: random() * area.height }));
      const valid = start.every((p) => { const c = clampPoint(p, area); return c.x === p.x && c.y === p.y; });
      if (!valid || closestPair(start) < area.minDistance) continue;
      done++;
      const end = optimize(start, area);
      assert.ok(bendingEnergy(end) <= bendingEnergy(start) + 1e-9, `start ${JSON.stringify(start)}`);
      assert.ok(closestPair(end) >= area.minDistance - 1, `closest pair ${closestPair(end)}`);
      for (const p of end) assert.deepEqual(clampPoint(p, area), p);
    }
  });
}

test('points are kept out of the text and off the edges', () => {
  const p = clampPoint({ k: 1, x: 200, y: 200 }, WIDE_WITH_TEXT);
  assert.ok(p.x > 530 || p.y > 497);
  const tall = clampPoint({ k: 1, x: 385, y: 20 }, TALL);
  assert.equal(tall.x, 350);
  assert.ok(tall.y >= 540);
});

test('once optimized, no two heavy lines run side by side', () => {
  for (const width of [900, 1024, 1280, 1440, 1920]) {
    const area = { width, height: 700, minDistance: 150, text: { right: width * 0.39, bottom: 500 } };
    const points = optimize(toPixels(START_WIDE, area.width, area.height), area);
    const { heavy } = traceField({ ...area, points, gap: 20 });
    heavy.forEach((line, i) => heavy.slice(i + 1).forEach((other) => {
      const beside = line.filter(([x, y, angle]) => other.some(([ox, oy, turn]) => (
        Math.hypot(ox - x, oy - y) < 6 && Math.abs(Math.cos(turn - angle)) > 0.98)));
      assert.ok(beside.length < 12, `${width}: ${beside.length} samples side by side`);
    }));
  }
});

test('lines stay out of the text, and heavy lines never stop in open space', () => {
  for (const [area, start] of [[WIDE_WITH_TEXT, START_WIDE], [TALL, START_TALL], [TABLET, START_TALL],
    [{ ...TABLET, width: 860, height: 700 }, START_WIDE], [{ ...WIDE_WITH_TEXT, width: 1024 }, START_WIDE], [{ ...WIDE_WITH_TEXT, width: 1920 }, START_WIDE]]) {
    const points = toPixels(start, area.width, area.height).map((p) => clampPoint(p, area));
    const { heavy, thin } = traceField({ ...area, points, gap: 20 });
    for (const line of [...heavy, ...thin]) {
      for (const [x, y] of line) assert.ok(!(x < area.text.right && y < area.text.bottom), `line in text at ${x},${y}`);
    }
    // A line that joins two points is drawn once and counts for both.
    for (const p of points) {
      const near = ([x, y], reach) => Math.hypot(p.x - x, p.y - y) < reach;
      const lines = heavy.filter((line) => near(line[0], 16) || near(line.at(-1), 1));
      assert.ok(lines.length >= 4 - p.k, `${lines.length} lines at a ${4 - p.k}-way point in ${area.width}`);
    }
    for (const line of heavy) {
      const [x, y] = line.at(-1);
      const atEdge = x < 8 || y < 8 || x > area.width - 8 || y > area.height - 8;
      const atText = x < area.text.right + 48 && y < area.text.bottom + 14;
      const atPoint = points.some((p) => Math.hypot(p.x - x, p.y - y) < 14);
      assert.ok(atEdge || atText || atPoint, `stub at ${x},${y} in ${area.width}`);
    }
  }
});

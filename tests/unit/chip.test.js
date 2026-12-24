import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GRID, layoutChip } from '../../site/js/chip/layout.js';
import { createBursts, MAX_PULSES } from '../../site/js/chip/bursts.js';
import { STRINGS, pluckedString } from '../../site/js/chip/sound.js';

/** The intro at 1440 x 900, with the bullets starting at `rows`. */
const scene = (rows = [366, 399, 505, 579, 638, 671], extra = {}) => ({
  width: 1440, height: 900,
  chip: { x: 900, y: 195, size: 440 },
  captionBottom: 705,
  text: { x: 100, y: 92, width: 700, height: 716 },
  lineEnds: rows.map((y, i) => ({ x: 640 + ((i * 37) % 140), y })),
  ...extra,
});
const stacked = scene([0, 0, 0, 0, 0, 0], { width: 390, height: 1650, chip: { x: 20, y: 1200, size: 300 }, captionBottom: 1570, text: { x: 20, y: 44, width: 350, height: 1108 } });

const segments = (points) => points.slice(1).map((p, i) => [points[i], p]);
const touch = ([a, b], [c, d]) => Math.min(a[0], b[0]) <= Math.max(c[0], d[0]) && Math.min(c[0], d[0]) <= Math.max(a[0], b[0])
  && Math.min(a[1], b[1]) <= Math.max(c[1], d[1]) && Math.min(c[1], d[1]) <= Math.max(a[1], b[1]);

test('the same size gives the same layout', () => {
  assert.deepEqual(layoutChip(scene()), layoutChip(scene()));
});

test('no grid point is used twice, and every step is one grid square', () => {
  for (const s of [scene(), stacked]) {
    const used = new Set();
    const { traces } = layoutChip(s);
    assert.ok(traces.length > 20);
    for (const trace of traces) {
      for (const [x, y] of trace.points) {
        assert.ok(!used.has(`${x},${y}`), `${x},${y} used twice`);
        used.add(`${x},${y}`);
      }
      for (const [a, b] of segments(trace.points)) assert.equal(Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]), GRID);
    }
  }
});

test('traces stay out of the chip and away from the wires', () => {
  for (const s of [scene(), stacked]) {
    const { traces, wires } = layoutChip(s);
    const { x, y, size } = s.chip;
    for (const trace of traces) {
      for (const [px, py] of trace.points) assert.ok(!(px > x - 10 && px < x + size + 10 && py > y - 10 && py < y + size + 10), `${px},${py} in the chip`);
      // Behind the text a trace is invisible at rest, so only the open part matters.
      for (const segment of segments(trace.points).filter(([a]) => a[0] > s.text.x + s.text.width + 6)) {
        for (const wire of wires) for (const part of segments(wire.points)) assert.ok(!touch(segment, part), `trace meets a wire at ${segment[0]}`);
      }
    }
  }
});

test('every jump joins two different traces', () => {
  const { traces, jumps } = layoutChip(scene());
  assert.ok(jumps.length > 5);
  for (const jump of jumps) {
    assert.notEqual(jump.from, jump.to);
    assert.deepEqual(traces[jump.to].points[jump.at], [jump.x1, jump.y1]);
  }
});

test('traces are really wired to pins', () => {
  assert.ok(layoutChip(scene()).traces.filter((t) => t.pin).length > 12);
});

test('the six wires never cross, whatever the row heights', () => {
  for (const start of [100, 200, 300, 420, 560]) {
    for (const gap of [26, 33, 60, 95]) {
      const { wires } = layoutChip(scene([0, 1, 2, 3, 4, 5].map((i) => start + i * gap)));
      assert.equal(wires.length, 6);
      wires.forEach((a, i) => wires.slice(i + 1).forEach((b) => {
        for (const p of segments(a.points)) for (const q of segments(b.points)) assert.ok(!touch(p, q), `start ${start} gap ${gap}`);
      }));
    }
  }
});

test('bursts stay out from behind the text, and under the limit', () => {
  const layout = layoutChip(scene());
  let seed = 9;
  const bursts = createBursts(layout, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
  let most = 0;
  for (let now = 0; now < 60000; now += 16) {
    layout.edges.forEach((edge) => { edge.heat = 0; });
    bursts.step(now);
    most = Math.max(most, bursts.count());
    for (const edge of layout.edges) assert.ok(!(edge.heat && edge.behindText));
  }
  assert.ok(most > 4 && most <= MAX_PULSES, `${most} pulses`);
});

test('each string sounds within 1% of its note', () => {
  let seed = 3;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const rate of [44100, 48000]) {
    for (const frequency of STRINGS) {
      const samples = pluckedString(rate, frequency, 1, random);
      const expected = rate / frequency;
      const score = (lag) => { let sum = 0; for (let i = 8000; i < 20000; i++) sum += samples[i] * samples[i + lag]; return sum; };
      let best = 0;
      for (let lag = Math.floor(expected * 0.8); lag < expected * 1.2; lag++) if (!best || score(lag) > score(best)) best = lag;
      // Fit a parabola through the peak to get between samples.
      const [a, b, c] = [score(best - 1), score(best), score(best + 1)];
      const period = best + (a - c) / (2 * (a - 2 * b + c));
      assert.ok(Math.abs(period / expected - 1) < 0.01, `${frequency} Hz: ${period} against ${expected}`);
    }
  }
});

test('a string fades to silence instead of stopping with a click', () => {
  const samples = pluckedString(44100, 82.41, 1.8, Math.random);
  assert.ok(Math.abs(samples.at(-1)) < 0.001);
});

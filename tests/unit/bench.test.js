import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { arrange, buildFaces, extrude, paintOrder, roundedBox, signedArea } from '../../site/js/bench/geometry.js';
import { KEYBOARD_ROWS, MODELS } from '../../site/js/bench/models.js';

const TURNS = Array.from({ length: 24 }, (_, i) => (i / 24) * 2 * Math.PI);
const place = (solid, extra = {}) => ({ solid, part: 0, offset: 0, ...extra });

test('every face that is kept faces the viewer', () => {
  for (const [name, model] of Object.entries(MODELS)) {
    for (const yaw of TURNS) {
      for (const { faces } of arrange(model, yaw, 1)) {
        for (const face of faces) assert.ok(signedArea(face.points) > 0, name);
      }
    }
  }
});

test('hidden faces are dropped', () => {
  const box = extrude([[-1, -1], [1, -1], [1, 1], [-1, 1]], 0, 1, '#ffffff');
  // Seen from above at an angle, a box shows its top and two sides. Square on, it shows one side.
  assert.equal(buildFaces(place(box), 0.5, false).length, 3);
  assert.equal(buildFaces(place(box), 0, false).length, 2);
});

test('keyboard rows are all 16 units wide', () => {
  assert.equal(KEYBOARD_ROWS.length, 5);
  for (const row of KEYBOARD_ROWS) assert.equal(row.reduce((a, b) => a + b, 0), 16);
});

test('the lists on the page name the same parts as the models, in the same order', () => {
  const html = readFileSync(new URL('../../site/index.html', import.meta.url), 'utf8');
  const lists = [...html.matchAll(/data-item="([^"]+)"[\s\S]*?<\/ul>/g)];
  assert.deepEqual(lists.map((m) => m[1]), Object.keys(MODELS));
  for (const [block, name] of lists) {
    assert.deepEqual([...block.matchAll(/<li><b>([^<]+)<\/b>/g)].map((m) => m[1]), MODELS[name].parts.map((p) => p.name));
  }
});

test('nearer and higher things are painted later, from every side', () => {
  const at = (x, y, z = 0) => extrude(roundedBox(1, 1, 0.1).map(([a, b]) => [a + x, b + y]), z, 1, '#ffffff');
  const long = extrude(roundedBox(6, 1, 0.1), 0, 1, '#ffffff');
  const items = [place(long), place(at(-2.4, -1.2)), place(at(2.4, 1.2)), place(at(0, 0, 1))];
  for (const yaw of TURNS) {
    const order = paintOrder(items, yaw, false);
    const facing = Math.cos(yaw);
    if (Math.abs(facing) > 1e-9) {
      assert.equal(order.indexOf(items[1]) < order.indexOf(items[0]), facing > 0);
      assert.equal(order.indexOf(items[0]) < order.indexOf(items[2]), facing > 0);
    }
    assert.ok(order.indexOf(items[0]) < order.indexOf(items[3]));
  }
});

test('the lead tube is always painted before the barrel it slides into', () => {
  const model = MODELS['mechanical pencil'];
  const tube = model.parts.findIndex((p) => p.name === 'lead tube');
  const barrel = model.parts.findIndex((p) => p.name === 'barrel');
  for (const yaw of TURNS) {
    const order = arrange(model, yaw, 0).map((item) => item.part);
    assert.ok(order.indexOf(tube) < order.indexOf(barrel));
  }
});

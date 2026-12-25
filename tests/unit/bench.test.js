import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { placeAround } from '../../site/js/bench/labels.js';
import { MODELS } from '../../site/js/bench/models.js';
import { GROUND } from '../../site/js/bench/build.js';
import { HIT_TIME, duel } from '../../site/js/bench/fight.js';
import { noticing, shuffle } from '../../site/js/bench/horde.js';
import { REBUILD_TIME, pairUp, progressAt } from '../../site/js/bench/rebuild.js';
import { pressAt } from '../../site/js/bench/view.js';
import { WORLDS, placeOf } from '../../site/js/bench/worlds.js';

test('every part of a model is named on the page once, as a mod or as something else inside', () => {
  const html = readFileSync(new URL('../../site/index.html', import.meta.url), 'utf8');
  const items = html.split('data-item="').slice(1).map((text) => text.split('</section>')[0]);
  assert.deepEqual(items.map((text) => text.split('"')[0]), Object.keys(MODELS));
  for (const text of items) {
    const name = text.split('"')[0];
    const listed = [...text.matchAll(/<li><b>([^<]+)<\/b>/g)].map((m) => m[1]);
    const others = text.match(/also inside: ([^<]+)</)?.[1].split(', ') ?? [];
    assert.ok(listed.length > 0, name);
    assert.deepEqual([...listed, ...others].sort(), [...MODELS[name].parts].sort(), name);
  }
});

test('models from Blender hold every part, stay small, and need nothing decoded', () => {
  const files = Object.values(MODELS).filter(({ file }) => file);
  assert.ok(files.length > 0);
  for (const { file, parts } of files) {
    const data = readFileSync(new URL(`../../site/${file}`, import.meta.url));
    assert.ok(data.length < 300_000, `${file} is ${data.length} bytes`);
    const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());
    // Copies of a repeated piece sit below their part, and only the part has a name and a way to move.
    const things = gltf.scenes[0].nodes.map((i) => gltf.nodes[i]);
    assert.deepEqual([...new Set(things.map(({ extras }) => extras.part))].sort(), [...parts].sort());
    for (const { extras } of things) assert.equal(extras.apart.length, 3);
    // Sizes are in the file's own integers. As fractions they'd make every part too small to point at.
    for (const { type, min, max } of gltf.accessors.filter((a) => a.min)) {
      assert.equal(type, 'VEC3');
      assert.ok([...min, ...max].every(Number.isInteger) && Math.max(...[...min, ...max].map(Math.abs)) > 1000, `${file}: ${min} to ${max}`);
    }
    assert.equal(gltf.images, undefined);
    // Draco and Meshopt need WebAssembly, which the site's security policy blocks.
    assert.deepEqual(gltf.extensionsRequired, ['KHR_mesh_quantization']);
    assert.ok(existsSync(new URL(`../../site/${file.replace('.glb', '.webp')}`, import.meta.url)));
  }
});

/** A part map from a drawing where each letter is a part. */
const mapOf = (drawing, size) => ({ size, rows: drawing.length, columns: drawing[0].length, cells: Uint8Array.from(drawing.join(''), (c) => (c === '.' ? 0 : c.charCodeAt(0) - 96)) });

test('names go in empty space, and no line crosses another part', () => {
  const empty = '.'.repeat(60);
  const row = (text) => text.padStart(30 + Math.ceil(text.length / 2), '.').padEnd(60, '.');
  const map = mapOf([...Array(6).fill(empty), ...Array(6).fill(row('aaaaaaaaaaaa')), ...Array(4).fill(row('bbbbcccccccc')), ...Array(8).fill(row('cccccccccccc')), ...Array(6).fill(empty)], 10);
  const names = ['a', 'b', 'c'];
  const width = 600;
  const height = map.rows * 10;
  const placed = placeAround(names, map, { width, height, measure: () => 50 });
  assert.deepEqual(placed.map(({ part }) => part).sort(), [0, 1, 2]);
  const at = (x, y) => map.cells[Math.floor(y / 10) * map.columns + Math.floor(x / 10)] ?? 0;
  for (const { from, to, x, y } of placed) {
    for (let t = 0; t <= 1; t += 0.02) assert.equal(at(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t), 0);
    for (const dx of [-25, 0, 25]) for (const dy of [-9, 9]) assert.equal(at(x + dx, y + dy), 0);
    assert.ok(x >= 25 && x <= width - 25 && y >= 10 && y <= height - 10);
  }
});

test('a part with others all around it gets no name', () => {
  const map = mapOf(['....................', '......aaaaaaaa......', '......aabbbbaa......', '......aaaaaaaa......', '....................'], 30);
  assert.deepEqual(placeAround(['a', 'b'], map, { width: 600, height: 150, measure: () => 40 }).map(({ part }) => part), [0]);
});

test('the Blender files hold no pictures, and no paths or file names from a computer', () => {
  const folder = new URL('../../models/', import.meta.url);
  const files = readdirSync(folder);
  assert.deepEqual(files.filter((name) => !/^(scripts|.+\.blend|\.DS_Store)$/.test(name)), []);
  for (const name of files.filter((file) => file.endsWith('.blend'))) {
    const data = zstdDecompressSync(readFileSync(new URL(name, folder))).toString('latin1');
    assert.ok(data.startsWith('BLENDER') && data.length > 500_000, `${name} opened to ${data.length} characters`);
    assert.deepEqual(data.match(/\/Users\/|\/home\/|[A-Z]:\\Users|\.(png|jpe?g|heic|webp|exr|hdr)\b/gi) ?? [], [], name);
  }
});

/* ---- minecraft ---- */

const spot = (at) => at.map((v) => Math.round(v * 100)).join();

test('no two blocks fill the same spot, and every part has a name and a picture', () => {
  for (const [name, { blocks, parts, still }] of Object.entries(WORLDS)) {
    for (const amount of [0, 0.3, 0.7, 1]) {
      const whole = blocks.filter(({ size, actor }) => actor === undefined && size.every((side) => side === 1));
      assert.equal(new Set(whole.map((block) => spot(placeOf(block, amount)))).size, whole.length, `${name} at ${amount}`);
    }
    const named = new Set(blocks.map(({ part }) => part).filter((part) => part !== GROUND));
    assert.deepEqual([...named].sort(), parts.map((_, i) => i), name);
    assert.ok(existsSync(new URL(`../../site/${still}`, import.meta.url)), still);
  }
});

test('the bridge breaks from the middle after the fighters jump, and before the bases split', () => {
  const { blocks, actors } = WORLDS['1.8.9'];
  const bridge = blocks.filter(({ part }) => part === 2).sort((a, b) => a.during[0] - b.during[0]);
  assert.deepEqual(bridge.map(({ at }) => Math.abs(at[0])), [0, 1, 1, 2, 2, 3, 3]);
  assert.equal(new Set(bridge.map(({ during }) => during[0])).size, bridge.length);
  const bases = blocks.filter(({ part, actor }) => part !== 2 && actor === undefined);
  assert.ok(bases.every(({ during }) => during[0] >= Math.max(...bridge.map((block) => block.during[1]))));
  // Each fighter is off its block before that block goes.
  for (const { home, during } of actors) {
    const under = bridge.filter(({ at }) => Math.abs(at[0] - home[0]) < 0.6);
    assert.ok(under.length && under.every((block) => during[0] < block.during[0]));
  }
});

test('the fighters trade hits every few seconds, and only a big hit knocks one off', () => {
  const poses = [0, 1].map((side) => Array.from({ length: 1000 }, (_, i) => duel(side, { time: i * 10, still: false, hit: null })));
  for (const side of poses) {
    const lunges = side.filter(({ forward }, i) => i && forward > 0.4 && side[i - 1].forward <= 0.4).length;
    assert.ok(lunges >= 2 && lunges <= 4, `${lunges} lunges in ten seconds`);
    assert.ok(Math.min(...side.map(({ forward }) => forward)) < -0.5, 'gets knocked back');
    assert.ok(side.every(({ up, size, forward }) => up >= 0 && size === 1 && forward > -1));
  }
});

test('after a big hit the other one falls, comes back about a second later, and walks in again', () => {
  for (const by of [0, 1]) {
    const loser = (elapsed) => duel(1 - by, { time: 0, still: false, hit: { by, elapsed } });
    const winner = (elapsed) => duel(by, { time: 0, still: false, hit: { by, elapsed } });
    assert.ok(loser(900).up < -3);
    assert.equal(loser(1000).size, 0);
    assert.ok(loser(1300).size === 1 && loser(1300).forward < -3, 'on its own base');
    assert.ok(Math.abs(loser(HIT_TIME - 1).forward) < 0.1);
    for (let t = 0; t < HIT_TIME; t += 10) assert.ok(winner(t).size === 1 && winner(t).up === 0);
  }
});

test('held still, nothing moves by itself, but a hit still shows', () => {
  for (const side of [0, 1]) assert.deepEqual(duel(side, { time: 0, still: true, hit: null }), duel(side, { time: 9999, still: true, hit: null }));
  for (let i = 0; i < 10; i++) assert.deepEqual(shuffle(i, 1, { time: 0, still: true, apart: 0 }), shuffle(i, 1, { time: 9999, still: true, apart: 0 }));
  assert.ok(duel(1, { time: 0, still: true, hit: { by: 0, elapsed: 100 } }).forward < -3);
});

test('the horde comes from every side and stays outside the wall', () => {
  const { actors, blocks } = WORLDS['1.12'];
  assert.equal(actors.length, 10);
  const wall = Math.max(...blocks.filter(({ part }) => part === 1).map(({ at }) => at[0]));
  for (const [axis, sign] of [[0, -1], [0, 1], [2, -1], [2, 1]]) assert.ok(actors.some(({ home }) => home[axis] * sign > wall + 1));
  actors.forEach(({ home, facing, pace }, i) => {
    for (let time = 0; time < 40000; time += 50) {
      const { forward } = shuffle(i, pace, { time, still: false, apart: 0 });
      const [x, z] = [home[0] + Math.sin(facing) * forward, home[2] + Math.cos(facing) * forward];
      assert.ok(Math.max(Math.abs(x), Math.abs(z)) > wall + 0.7, `${i} at ${time}`);
    }
  });
});

test('only the nearest few notice something, nearest first', () => {
  assert.deepEqual(noticing([[0, 0], [1, 0], [20, 0], [3, 0], [2, 0], [4, 0]], { x: 0, z: 0 }), [0, 1, 4, 3]);
  assert.deepEqual(noticing([[20, 0]], { x: 0, z: 0 }), []);
});

test('each layer of the deep is darker than the one above, and what is in the dark stays below its walls', () => {
  const { blocks, lights } = WORLDS['1.21'];
  const brightness = (part) => {
    const cubes = blocks.filter((block) => block.part === part && block.size.every((side) => side === 1)).map(({ color }) => parseInt(color.slice(1), 16));
    return cubes.reduce((sum, c) => sum + (c >> 16) + ((c >> 8) & 255) + (c & 255), 0) / cubes.length;
  };
  for (const part of [1, 2, 3]) assert.ok(brightness(part) < brightness(part - 1));
  const top = ({ at, size }) => at[1] + size[1] / 2;
  const walls = Math.max(...blocks.filter(({ part, size }) => part === 2 && size[0] === 1).map(top));
  for (const thing of [...lights, ...blocks.filter(({ part, size }) => part === 2 && size[0] !== 1)]) assert.ok(top(thing) < walls);
});

test('every block of the next version comes from somewhere, however fast versions change', () => {
  /** @type {any[]} */
  let slots = [];
  const names = Object.keys(WORLDS);
  const most = names.reduce((sum, name) => sum + WORLDS[name].blocks.length, 0);
  for (let i = 0; i < 40; i++) {
    const { blocks } = WORLDS[names[(i * 7 + (i >> 2)) % names.length]];
    slots = pairUp(slots, blocks);
    const used = slots.filter(Boolean);
    assert.equal(used.length, blocks.length);
    assert.equal(new Set(used).size, blocks.length);
    assert.ok(slots.length <= most);
  }
});

test('the wave runs from one corner and is over in under a second', () => {
  assert.ok(REBUILD_TIME < 1000);
  assert.ok(progressAt(-4, -4, 200) > progressAt(0, 0, 200));
  for (const at of [-4, 0, 4]) {
    assert.equal(progressAt(at, at, 0), 0);
    assert.equal(progressAt(at, at, REBUILD_TIME), 1);
  }
});

test('the pencil tip sinks in and bounces back once', () => {
  const path = Array.from({ length: 80 }, (_, i) => pressAt(i * 10));
  assert.ok(Math.max(...path) > 0.95 && Math.min(...path) < -0.05);
  const crossings = path.filter((v, i) => i && v * path[i - 1] < 0).length;
  assert.equal(crossings, 1);
  assert.equal(path.at(-1), 0);
});

test('keys, switches and stabilizers share their shapes', () => {
  const data = readFileSync(new URL('../../site/models/keyboard.glb', import.meta.url));
  const { nodes } = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());
  const copies = (part) => {
    const { children } = nodes.find(({ extras }) => extras?.part === part);
    const meshes = children.map((i) => nodes[i].mesh);
    return [meshes.length, new Set(meshes).size];
  };
  assert.deepEqual(copies('switches'), [68, 1]);
  assert.deepEqual(copies('keycaps'), [68, 9]);
  // Two housings and a wire under each of the four long keys. Two of the keys are the same length.
  assert.deepEqual(copies('stabilizers'), [12, 4]);
});

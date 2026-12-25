import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { arrange, buildFaces, extrude, paintOrder, roundedBox, signedArea } from '../../site/js/bench/geometry.js';
import { placeAround } from '../../site/js/bench/labels.js';
import { KEYBOARD_ROWS, MODELS } from '../../site/js/bench/models.js';

const TURNS = Array.from({ length: 24 }, (_, i) => (i / 24) * 2 * Math.PI);
const place = (solid, extra = {}) => ({ solid, part: 0, offset: 0, ...extra });

test('every face that is kept faces the viewer', () => {
  for (const [name, model] of Object.entries(MODELS).filter(([, { file }]) => !file)) {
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

test('stabilizers sit under the long keys only', () => {
  const long = KEYBOARD_ROWS.flat().filter((width) => width >= 2).length;
  assert.equal(MODELS.keyboard.parts.find((p) => p.name === 'stabilizers').solids.length, long * 3);
});

test('every part of a model is named on the page once, as a mod or as something else inside', () => {
  const html = readFileSync(new URL('../../site/index.html', import.meta.url), 'utf8');
  const items = html.split('data-item="').slice(1).map((text) => text.split('class="versions"')[0]);
  assert.deepEqual(items.map((text) => text.split('"')[0]), Object.keys(MODELS));
  for (const text of items) {
    const name = text.split('"')[0];
    const listed = [...text.matchAll(/<li><b>([^<]+)<\/b>/g)].map((m) => m[1]);
    const others = text.match(/also inside: ([^<]+)</)?.[1].split(', ') ?? [];
    assert.ok(listed.length > 0, name);
    assert.deepEqual([...listed, ...others].sort(), MODELS[name].parts.map((p) => p.name).sort(), name);
  }
});

test('models from Blender hold every part, stay small, and need nothing decoded', () => {
  const files = Object.values(MODELS).filter(({ file }) => file);
  assert.ok(files.length > 0);
  for (const { file, parts } of files) {
    const data = readFileSync(new URL(`../../site/${file}`, import.meta.url));
    assert.ok(data.length < 300_000, `${file} is ${data.length} bytes`);
    const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());
    assert.deepEqual([...new Set(gltf.nodes.map((node) => node.extras.part))].sort(), parts.map(({ name }) => name).sort());
    for (const { extras } of gltf.nodes) assert.equal(extras.apart.length, 3);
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

test("the walls of the dark layer are painted after what's inside, from every side", () => {
  const dark = MODELS.minecraft.parts[2];
  // The floor and the large shape. Smaller parts can sit off to one side of a cube, where the order doesn't matter.
  const inside = dark.solids.filter((s) => s.outline.every(([x, y]) => Math.abs(x) <= 2 && Math.abs(y) <= 2)
    && Math.min(...s.outline.map(([x]) => x)) <= -1.8);
  assert.equal(inside.length, 2);
  for (let yaw = 0.1; yaw < Math.PI * 2; yaw += 0.3) {
    const towards = [Math.sign(Math.sin(yaw)), Math.sign(Math.cos(yaw))];
    const order = arrange(MODELS.minecraft, yaw, 0).map((item) => item.solid);
    const nearWalls = dark.solids.filter((s) => !s.look && s.height === 1
      && towards.some((sign, axis) => s.outline.every((p) => p[axis] * sign >= 2 - 1e-9))
      && !towards.some((sign, axis) => s.outline.every((p) => p[axis] * sign <= -2 + 1e-9)));
    assert.ok(nearWalls.length > 20);
    // Only what overlaps a cube in height has to come before it.
    for (const wall of nearWalls) {
      for (const thing of inside.filter((s) => s.z < wall.z + 1 && s.z + s.height > wall.z)) {
        assert.ok(order.indexOf(thing) < order.indexOf(wall), `yaw ${yaw}`);
      }
    }
  }
});

test('each layer of the ocean is darker than the one above', () => {
  const brightness = (part) => {
    const colors = part.solids.filter((s) => !s.look && s.outline.length === 4).map((s) => parseInt(s.color.slice(1), 16));
    return colors.reduce((sum, c) => sum + (c >> 16) + ((c >> 8) & 255) + (c & 255), 0) / colors.length;
  };
  const layers = MODELS.minecraft.parts.filter((p) => p.name !== 'the dark').map(brightness);
  const dark = brightness({ solids: MODELS.minecraft.parts[2].solids.filter((s) => s.height === 1) });
  assert.ok(layers[0] > layers[1] && layers[1] > dark && dark > layers[2]);
});

test('the ocean stacks with no gaps, and what is in the dark stays below its walls', () => {
  const spans = MODELS.minecraft.parts.map((p) => p.solids.find((s) => s.look === 'edges')).map((s) => [s.z, s.z + s.height]);
  for (let i = 1; i < spans.length; i++) assert.equal(spans[i][1], spans[i - 1][0]);
  const dark = MODELS.minecraft.parts[2];
  for (const solid of dark.solids) assert.ok(solid.z + solid.height <= spans[2][1]);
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

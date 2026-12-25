/** Draws the minecraft tab: every block is a copy of one cube. Changing version moves the same cubes into the new shape. */
import * as three from '../vendor/three.js';
import { REBUILD_TIME, liftAt, pairUp, progressAt } from './rebuild.js';
import { WORLDS, placeOf } from './worlds.js';

/** The bundle has no types. */
const {
  Color, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, RoundedBoxGeometry, Vector3,
} = /** @type {any} */ (three);

const BACKGROUND = new Color('#2a3027');
const GOLD = new Color('#e2bd72');
const UNLIT = new Color('#0e171a');
const DIMMED = 0.72;
/** Enough for any two versions at once, since one can still be leaving while the next arrives. */
const MOST = Object.values(WORLDS).reduce((sum, { blocks = [] }) => sum + blocks.length, 0);
const UPRIGHT = new Quaternion();
const ease = (t) => t * t * (3 - 2 * t);

/** Of many points, the ones that can be at the edge of the picture from some side. That's far fewer to measure. @param {{ x: number, y: number, z: number }[]} points */
function outside(points) {
  /** @type {Map<string, { reach: number, point: { x: number, y: number, z: number } }>} */
  const best = new Map();
  for (const point of points) {
    for (let i = 0; i < 32; i++) {
      const angle = (i / 32) * Math.PI * 2;
      const reach = point.x * Math.cos(angle) + point.z * Math.sin(angle);
      const key = `${point.y.toFixed(2)},${i}`;
      if (reach > (best.get(key)?.reach ?? -Infinity)) best.set(key, { reach, point });
    }
  }
  return [...new Set([...best.values()].map(({ point }) => point))];
}

export function createBlocks() {
  const root = new Group();
  const cube = new RoundedBoxGeometry(1, 1, 1, 1, 0.045);
  const mesh = new InstancedMesh(cube, new MeshStandardMaterial({ roughness: 0.75 }), MOST);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.setColorAt(0, GOLD);
  const parts = new InstancedBufferAttribute(new Float32Array(MOST), 1);
  cube.setAttribute('blockPart', parts);
  const lamps = [0, 1].map(() => new Mesh(cube, new MeshBasicMaterial({ toneMapped: false })));
  root.add(mesh, ...lamps);

  /** Each cube: what it's becoming, where it set off from, and how it looks now. @type {{ block: Block | null, color: any, from: any, now: any }[]} */
  let slots = [];
  /** @type {Model | null} */
  let world = null;
  /** How the view was framed last, and when the last change began. @type {Record<string, number> | null} */
  let framed = null;
  /** @type {Record<string, number> | null} */
  let before = null;
  let since = -Infinity;
  const look = () => ({ at: new Vector3(), size: new Vector3(), color: new Color() });
  const matrix = new Matrix4();
  const color = new Color();
  const target = new Vector3();
  /** Corners of the blocks, to measure the model with. @param {Model} model @param {number} amount */
  const corners = ({ blocks = [] }, amount) => blocks.flatMap((block) => {
    const [x, y, z] = placeOf(block, amount);
    const [w, h, d] = block.size.map((side) => side / 2);
    return [-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [-1, 1].map((c) => ({ x: x + a * w, y: y + b * h, z: z + c * d }))));
  });
  const wholes = Object.values(WORLDS).map((model) => outside(corners(model, 1)));

  return {
    root,
    meshes: [mesh],
    /** Start turning into a version. Called with the one already showing, it does nothing. @param {Model} model @param {number} now @param {boolean} instant */
    show(model, now, instant) {
      if (instant) since = -Infinity;
      if (model === world) return;
      const next = pairUp(slots.map(({ block }) => block), model.blocks ?? []);
      slots = next.slice(0, MOST).map((block, i) => {
        const slot = slots[i];
        const from = look();
        // It sets off from wherever it is, even halfway through the last change.
        if (slot && slot.now.size.x) { from.at.copy(slot.now.at); from.size.copy(slot.now.size); from.color.copy(slot.now.color); }
        else if (block) { from.at.set(...block.at); from.color.set(block.color); }
        return { block, from, now: look(), color: new Color(block?.color) };
      });
      before = framed;
      world = model;
      since = instant ? -Infinity : now;
    },
    moving: (now) => now - since < REBUILD_TIME,
    /** @param {{ apart: number, highlighted: number, lightLevel: number, now: number }} options */
    update({ apart, highlighted, lightLevel, now }) {
      slots.forEach(({ block, from, now: current, color: own }, i) => {
        if (block) target.set(...placeOf(block, apart));
        else target.copy(from.at);
        const progress = progressAt(block ? block.at[0] : target.x, block ? block.at[2] : target.z, now - since);
        const along = ease(progress);
        current.at.copy(from.at).lerp(target, along);
        current.at.y += progress < 1 ? liftAt(progress) : 0;
        if (block) current.size.copy(from.size).lerp(target.set(...block.size), along);
        else current.size.copy(from.size).multiplyScalar(1 - along);
        current.color.copy(from.color).lerp(block ? own : from.color, along);
        mesh.setMatrixAt(i, matrix.compose(current.at, UPRIGHT, current.size));
        const part = block?.part ?? -1;
        color.copy(current.color);
        if (highlighted >= 0) color.lerp(part === highlighted ? GOLD : BACKGROUND, part === highlighted ? 0.14 : DIMMED);
        mesh.setColorAt(i, color);
        parts.setX(i, part);
      });
      mesh.count = slots.length;
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = parts.needsUpdate = true;
      mesh.boundingSphere = null; // so pointing at a block uses where it is now
      lamps.forEach((lamp, i) => {
        const light = world?.lights?.[i];
        lamp.visible = Boolean(light) && now - since >= REBUILD_TIME;
        if (!light) return;
        lamp.position.set(...placeOf(light, apart));
        lamp.scale.set(...light.size);
        lamp.userData.part = light.part;
        const dimmed = highlighted >= 0 && highlighted !== light.part;
        lamp.material.color.copy(UNLIT).lerp(GOLD, lightLevel * (dimmed ? 1 - DIMMED : 1));
      });
    },
    /** Every version fully apart. They share one scale, so it reads as one place changing. */
    wholes: () => wholes,
    /** Measure this version, or a mix with how it was framed before while the blocks move. @param {(points: any[]) => Record<string, number>} frame @param {number} apart @param {number} now */
    blend(frame, apart, now) {
      const next = frame(corners(/** @type {Model} */ (world), apart));
      const along = ease(Math.min(1, (now - since) / REBUILD_TIME));
      const from = before;
      framed = !from || along === 1 ? next : Object.fromEntries(Object.entries(next).map(([key, value]) => [key, from[key] + (value - from[key]) * along]));
      return framed;
    },
    lights: () => lamps.filter((lamp) => lamp.visible).map((lamp) => lamp.position),
    /** @param {{ instanceId?: number }} hit */
    partOf: ({ instanceId = -1 }) => slots[instanceId]?.block?.part ?? -1,
  };
}

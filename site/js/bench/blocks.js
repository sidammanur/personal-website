/** Draws the minecraft tab: every block is a copy of one cube. Changing version moves the same cubes into the new shape. */
import * as three from '../vendor/three.js';
import { HIT_TIME, duel } from './fight.js';
import { noticing, shuffle } from './horde.js';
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
const LAMPS = Math.max(...Object.values(WORLDS).map(({ lights = [] }) => lights.length));
const RIGHT = new Vector3(1, 0, 0);
const UP = new Vector3(0, 1, 0);
/** A figure tumbles around its middle, this far above its feet. */
const WAIST = 1.3;
/** Fighters only fight while the bridge is whole. */
const TOGETHER = 0.02;
/** How long the horde looks at a spot someone tapped, and how fast it turns. In milliseconds. */
const ATTENTION = 3000;
const TURNING = 260;
const ease = (t) => t * t * (3 - 2 * t);

/** Of many points, the ones that can be at the edge of the picture from some side. That's far fewer to measure. @param {{ x: number, y: number, z: number }[]} points */
function outside(points) {
  /** @type {Map<string, { reach: number, point: { x: number, y: number, z: number } }>} */
  const best = new Map();
  for (const point of points) {
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2;
      const reach = point.x * Math.cos(angle) + point.z * Math.sin(angle);
      const key = `${point.y.toFixed(1)},${i}`;
      if (reach > (best.get(key)?.reach ?? -Infinity)) best.set(key, { reach, point });
    }
  }
  return [...new Set([...best.values()].map(({ point }) => point))];
}

/** Measures a version at any point of the slider. Blocks that move together are measured together. @param {Model} model */
function createRuler({ blocks = [] }) {
  /** @type {Map<string, Block[]>} */
  const groups = new Map();
  for (const block of blocks) {
    const key = [...block.travel, ...block.during].join();
    groups.set(key, [...(groups.get(key) ?? []), block]);
  }
  const edges = [...groups.values()].map((group) => ({
    first: group[0],
    points: outside(group.flatMap(({ at: [x, y, z], size }) => {
      const [w, h, d] = size.map((side) => side / 2);
      return [-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [-1, 1].map((c) => ({ x: x + a * w, y: y + b * h, z: z + c * d }))));
    })),
  }));
  let last = { amount: -1, points: /** @type {{ x: number, y: number, z: number }[]} */ ([]) };
  return (amount) => {
    if (amount !== last.amount) {
      last = {
        amount,
        points: edges.flatMap(({ first, points }) => {
          const [x, y, z] = placeOf(first, amount).map((value, axis) => value - first.at[axis]);
          return points.map((point) => ({ x: point.x + x, y: point.y + y, z: point.z + z }));
        }),
      };
    }
    return last.points;
  };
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
  const lamps = Array.from({ length: LAMPS }, () => new Mesh(cube, new MeshBasicMaterial({ toneMapped: false })));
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
  /** The furthest corner, which the wave runs to. */
  let span = 8;
  /** @type {Map<Model, ReturnType<typeof createRuler>>} */
  const rulers = new Map();
  /** The last big hit: who landed it, and when. @type {{ by: number, at: number } | null} */
  let hit = null;
  /** Where the horde is looking. @type {{ x: number, z: number, until: number } | null} */
  let noticed = null;
  /** How far each one has turned from facing the wall. @type {number[]} */
  let turned = [];
  let lastUpdate = 0;
  /** Where each figure is, and how it's held. @type {{ at: any, facing: any, pose: Pose }[]} */
  let figures = [];

  const look = () => ({ at: new Vector3(), size: new Vector3(), color: new Color(), turn: new Quaternion() });
  const matrix = new Matrix4();
  const color = new Color();
  const target = look();
  const swing = new Quaternion();
  const joint = new Vector3();

  /** Work out where every figure is. @param {number} apart @param {number} now @param {boolean} still */
  function pose(apart, now, still) {
    const { actors = [], scene } = /** @type {Model} */ (world);
    const time = now - Math.max(0, since);
    if (apart > TOGETHER || (hit && now - hit.at >= HIT_TIME)) hit = null;
    if (noticed && now > noticed.until) noticed = null;
    const between = Math.min(100, now - lastUpdate);
    lastUpdate = now;
    const poses = actors.map((actor, i) => (scene === 'fight'
      ? duel(i, { time, still: still || apart > 0.3, hit: hit && { by: hit.by, elapsed: now - hit.at } })
      : shuffle(i, actor.pace ?? 1, { time, still, apart })));
    const spots = actors.map(({ home, away, during, facing }, i) => {
      const along = Math.max(0, Math.min(1, (apart - during[0]) / (during[1] - during[0])));
      const { forward, side, up } = poses[i];
      // On the way to their bases the fighters jump, and stop fighting.
      const near = scene === 'fight' ? 1 - along : 1;
      const hop = scene === 'fight' ? Math.sin(Math.PI * along) * 1.7 : 0;
      return [
        home[0] + away[0] * along + (Math.sin(facing) * forward + Math.cos(facing) * side) * near,
        home[1] + away[1] * along + up * near + hop,
        // Falling, both go off the near side of the bridge.
        home[2] + away[2] * along + (Math.cos(facing) * forward + (scene === 'fight' ? side : -Math.sin(facing) * side)) * near,
      ];
    });
    const alert = scene === 'horde' && noticed ? noticing(spots.map(([x, , z]) => [x, z]), noticed) : [];
    figures = actors.map(({ facing }, i) => {
      const [x, y, z] = spots[i];
      const wanted = alert.includes(i) && noticed ? Math.atan2(noticed.x - x, noticed.z - z) - facing : 0;
      const short = Math.atan2(Math.sin(wanted - (turned[i] ?? 0)), Math.cos(wanted - (turned[i] ?? 0)));
      turned[i] = (turned[i] ?? 0) + short * (still ? 1 : 1 - Math.exp(-between / TURNING));
      return { at: new Vector3(x, y, z), facing: new Quaternion().setFromAxisAngle(UP, facing + turned[i] + poses[i].turn), pose: poses[i] };
    });
  }

  /** Where one block of a figure goes. @param {Block} block */
  function placeLimb({ actor = 0, local = [0, 0, 0], limb, joint: at = [0, 0, 0], size }) {
    const { at: feet, facing, pose: held } = figures[actor];
    target.at.set(...local);
    target.turn.identity();
    if (limb) {
      swing.setFromAxisAngle(RIGHT, limb === 'arm' ? held.arm : limb === 'left' ? held.stride : -held.stride);
      target.at.sub(joint.set(...at)).applyQuaternion(swing).add(joint);
      target.turn.copy(swing);
    }
    swing.setFromAxisAngle(RIGHT, held.lean);
    target.at.applyQuaternion(swing);
    target.turn.premultiply(swing);
    if (held.spin) {
      swing.setFromAxisAngle(RIGHT, held.spin);
      target.at.y -= WAIST;
      target.at.applyQuaternion(swing);
      target.at.y += WAIST;
      target.turn.premultiply(swing);
    }
    target.at.multiplyScalar(held.size).applyQuaternion(facing).add(feet);
    target.turn.premultiply(facing);
    target.size.set(...size).multiplyScalar(held.size);
  }

  return {
    root,
    /** What to draw in a part map. Every block knows its own part. @param {number} blocksPart */
    pieces: (blocksPart) => [{ meshes: [mesh], part: blocksPart }, ...lamps.filter((lamp) => lamp.visible).map((lamp) => ({ meshes: [lamp], part: lamp.userData.part }))],
    /** Start turning into a version. Called with the one already showing, it does nothing. @param {Model} model @param {number} now @param {boolean} instant */
    show(model, now, instant) {
      if (instant && now - since < REBUILD_TIME) since = now - REBUILD_TIME;
      if (model === world) return;
      const next = pairUp(slots.map(({ block }) => block), model.blocks ?? []);
      slots = next.slice(0, MOST).map((block, i) => {
        const slot = slots[i];
        const from = look();
        // It sets off from wherever it is, even halfway through the last change.
        if (slot && slot.now.size.x) { from.at.copy(slot.now.at); from.size.copy(slot.now.size); from.color.copy(slot.now.color); from.turn.copy(slot.now.turn); }
        else if (block) { from.at.set(...block.at); from.color.set(block.color); }
        return { block, from, now: look(), color: new Color(block?.color) };
      });
      before = framed;
      world = model;
      since = instant ? now - REBUILD_TIME : now;
      span = Math.max(...(model.blocks ?? []).map(({ at }) => Math.abs(at[0] + at[2])));
      hit = noticed = null;
      turned = [];
    },
    moving: (now) => now - since < REBUILD_TIME,
    /** Is there anything that moves by itself? */
    alive: () => Boolean(world?.actors),
    /** Is a hit still playing out? It ends even when everything else holds still. */
    busy: () => hit !== null || noticed !== null,
    /** @param {{ apart: number, highlighted: number, lightLevel: number, now: number, still: boolean }} options */
    update({ apart, highlighted, lightLevel, now, still }) {
      pose(apart, now, still);
      const elapsed = now - since;
      slots.forEach(({ block, from, now: current, color: own }, i) => {
        if (block?.actor !== undefined) placeLimb(block);
        else {
          target.turn.identity();
          if (block) { target.at.set(...placeOf(block, apart)); target.size.set(...block.size); }
          else { target.at.copy(from.at); target.size.set(0, 0, 0); }
        }
        const progress = elapsed >= REBUILD_TIME ? 1 : progressAt(block ? block.at[0] : from.at.x, block ? block.at[2] : from.at.z, elapsed, span);
        if (progress === 1) {
          current.at.copy(target.at);
          current.size.copy(target.size);
          current.turn.copy(target.turn);
          if (block) current.color.copy(own);
        } else {
          const along = ease(progress);
          current.at.copy(from.at).lerp(target.at, along);
          current.at.y += liftAt(progress);
          current.size.copy(from.size).lerp(target.size, along);
          current.turn.copy(from.turn).slerp(target.turn, along);
          current.color.copy(from.color).lerp(block ? own : from.color, along);
        }
        mesh.setMatrixAt(i, matrix.compose(current.at, current.turn, current.size));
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
        lamp.visible = Boolean(light) && elapsed >= REBUILD_TIME;
        if (!light) return;
        lamp.position.set(...placeOf(light, apart));
        lamp.scale.set(...light.size);
        lamp.userData = { part: light.part, shy: light.shy };
        const dimmed = highlighted >= 0 && highlighted !== light.part;
        lamp.material.color.set(light.color).lerp(UNLIT, 1 - (light.shy ? lightLevel : 1) * (dimmed ? 1 - DIMMED : 1));
      });
    },
    /** Measure this version, or a mix with how it was framed before while the blocks move. @param {(points: any[], model: Model) => Record<string, number>} frame @param {number} apart @param {number} now */
    blend(frame, apart, now) {
      const model = /** @type {Model} */ (world);
      if (!rulers.has(model)) rulers.set(model, createRuler(model));
      const next = frame(/** @type {ReturnType<typeof createRuler>} */ (rulers.get(model))(apart), model);
      const along = ease(Math.max(0, Math.min(1, (now - since) / REBUILD_TIME)));
      const from = before;
      framed = !from || along === 1 ? next : Object.fromEntries(Object.entries(next).map(([key, value]) => [key, from[key] + (value - from[key]) * along]));
      return framed;
    },
    /** Where the shy lights are. */
    lights: () => lamps.filter((lamp) => lamp.visible && lamp.userData.shy).map((lamp) => lamp.position),
    /** The middle of each fighter, or nothing if this version has none. */
    fighters: () => (world?.scene === 'fight' ? figures.map(({ at }) => at.clone().setY(at.y + WAIST)) : []),
    /** Land a big hit. It waits its turn if the last one isn't over. @param {number} by @param {number} now @param {number} apart */
    strike(by, now, apart) {
      if (world?.scene !== 'fight' || hit || apart > TOGETHER || now - since < REBUILD_TIME) return false;
      hit = { by, at: now };
      return true;
    },
    /** The height of the ground that can be looked at, or null if nothing here looks. */
    ground: () => (world?.scene === 'horde' ? /** @type {Actor[]} */ (world.actors)[0].home[1] : null),
    /** @param {{ x: number, z: number } | null} at @param {boolean} tapped a tap is over at once, so it's remembered for a while */
    notice(at, now, tapped) {
      if (at) noticed = { ...at, until: tapped ? now + ATTENTION : Infinity };
      else if (noticed?.until === Infinity) noticed = null;
    },
    /** @param {{ instanceId?: number }} hit */
    partOf({ instanceId = -1 }) {
      const block = slots[instanceId]?.block;
      // Pointing at a fighter is for hitting, and the ground has no name.
      if (!block || (world?.scene === 'fight' && block.actor !== undefined) || block.part >= (world?.parts.length ?? 0)) return -1;
      return block.part;
    },
  };
}

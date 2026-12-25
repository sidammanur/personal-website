/** 1.12: a boarded-up house at night, a wall around it, and a slow crowd coming from every side. */
import { GROUND, builder } from './build.js';

const GRASS = '#46523F';
const DIRT = '#5B4D48';
const STONE = '#7F7D86';
const WOOD = '#8C6B4F';
const BOARD = '#B08A5E';
const DARK_WOOD = '#54403A';
const ROOF = '#6A4659';
const TREE = '#5A4C49';
const WARM = '#FFC766';
const FLOOR_WOOD = '#DDAF6C';
const HATCH = '#5F6C70';

const HORDE = 0;
const WALLS = 1;
const SHELTER = 2;
const SUPPLIES = 3;

/** The top of the ground. What's under it stays hidden behind the edge. */
const TOP = 0.6;
const HALF = 7.5;
const BIG = 1.25;
const WALL = 4.5;
/** How far half a wall slides along. The other half goes twice as far. */
const PARTING = 1.3;

/** Where each one comes from: on the edge, on every side. The last number is how fast it shuffles. */
const CROWD = [[-3.4, 7.1, 1], [0.7, 7.3, 0.8], [4.2, 6.9, 1.15], [7.2, 3.4, 0.9], [7, -0.4, 1.1], [7.3, -4.2, 0.85], [2.6, -7.1, 1], [-2.2, -7.3, 0.9], [-7.2, -3, 1.1], [-7, 2.6, 0.95]];
/** How far they shuffle before the wall stops them. */
const REACH = 1.35;

/** Hunched, with no face, and one arm reaching further than the other. @param {number} i @returns {Figure} */
function shambler(i) {
  const skin = ['#94A270', '#83915F', '#A0AB7C'][i % 3];
  const cloth = ['#626B53', '#6E5C5E', '#566166'][(i * 2) % 3];
  const flip = i % 2 ? -1 : 1;
  return {
    joints: { arm: [0.42 * flip, 1.2, 0.1], left: [-0.19, 0.6, 0], right: [0.19, 0.6, 0] },
    pieces: [
      { at: [-0.19, 0.3, 0], size: [0.3, 0.6, 0.32], color: '#3F3B40', limb: 'left' },
      { at: [0.19, 0.3, 0], size: [0.3, 0.6, 0.32], color: '#3F3B40', limb: 'right' },
      { at: [0, 0.76, 0.02], size: [0.66, 0.36, 0.42], color: cloth },
      { at: [0, 1.1, 0.1], size: [0.78, 0.42, 0.48], color: cloth },
      { at: [0.05 * flip, 1.5, 0.3], size: [0.5, 0.46, 0.5], color: skin },
      { at: [0.45 * flip, 1.14, 0.42], size: [0.2, 0.22, 0.8], color: skin, limb: 'arm' },
      { at: [-0.45 * flip, 0.86, 0.14], size: [0.2, 0.76, 0.24], color: skin },
    ],
  };
}

/** @returns {Pick<Model, 'blocks' | 'lights' | 'actors'>} */
export function horde() {
  const { blocks, box, figure, random } = builder(11);
  /** @type {Lamp[]} */
  const lights = [];

  /* ground, with a hole for the hatch */
  const inHatch = (x, z) => x > 0.6 && x < 3.4 && z > 0.9 && z < 3;
  for (let x = -HALF; x <= HALF; x++) {
    for (let z = -HALF; z <= HALF; z++) {
      if (Math.abs(x) + Math.abs(z) > 13.4 || inHatch(x, z)) continue;
      // Light from the window falls on the ground in front of it.
      const lit = x > -2.8 && x < 0.2 && z > -0.2 && z < 2.2;
      const yard = Math.abs(x) < WALL && Math.abs(z) < WALL;
      box(GROUND, x, 0, z, [1, TOP, 1], lit ? (z < 1 ? '#B58A4F' : '#7F6748') : yard || random() < 0.12 ? DIRT : GRASS);
    }
  }

  /* dead trees at the edge */
  for (const [x, z, high] of [[-6.5, -6, 3.4], [6.3, -6.4, 2.8], [-6.4, 6, 2.5], [7.1, 5.4, 2.2]]) {
    box(GROUND, x, TOP, z, [0.42, high, 0.42], TREE);
    box(GROUND, x + 0.5, TOP + high * 0.62, z, [0.9, 0.2, 0.2], TREE);
    box(GROUND, x + 0.9, TOP + high * 0.62, z, [0.18, 0.8, 0.18], TREE);
    box(GROUND, x - 0.42, TOP + high * 0.8, z, [0.7, 0.18, 0.18], TREE);
    box(GROUND, x, TOP + high * 0.45, z + 0.45, [0.18, 0.18, 0.8], TREE);
  }

  /* house: five wide and four deep */
  const [left, right, back, front] = [-3.5, 0.5, -3.5, -0.5];
  const middle = (left + right) / 2;
  /** @type {import('./build.js').Extra} */
  const roof = { travel: [0, 3.3, 0], during: [0.4, 1] };
  for (let x = left; x <= right; x++) {
    for (let z = back; z <= front; z++) {
      if (x > left && x < right && z > back && z < front) { continue; }
      const window = x === -0.5 && z === front;
      const door = x === -2.5 && z === front;
      const corner = (x === left || x === right) && (z === back || z === front);
      for (const y of [0, 1]) {
        if (window && y === 1) continue;
        // The near walls come off with the roof from halfway up, so the room can be seen.
        const lifts = y === 1 && (z === front || x === right);
        box(SHELTER, x, TOP + y, z, [1, 1, 1], door || corner ? DARK_WOOD : WOOD, lifts ? roof : {});
      }
      box(SHELTER, x, TOP + 2, z, [1, 0.35, 1], corner ? DARK_WOOD : WOOD, roof);
    }
  }
  lights.push({ part: SHELTER, at: [-0.5, TOP + 1.5, front + 0.02], size: [0.94, 0.94, 0.9], color: WARM, travel: [0, 3.3, 0], during: [0.4, 1] });
  box(SHELTER, -0.5, TOP + 1.42, front + 0.5, [1.2, 0.14, 0.1], BOARD, roof);
  // Boards across the door and the other windows.
  for (const y of [0.35, 0.95, 1.55]) box(SHELTER, -2.5, TOP + y, front + 0.55, [1.35, 0.22, 0.1], BOARD, y > 0.9 ? roof : {});
  for (const z of [-1.5, -2.5]) for (const y of [1.05, 1.4, 1.75]) box(SHELTER, right + 0.55, TOP + y, z, [0.1, 0.22, 0.95 + (y === 1.2 ? 0.15 : 0)], BOARD, y > 0.9 ? roof : {});
  // Inside, everything is lit: the floor and the far walls, a bed, a table, and a lamp on it.
  lights.push({ part: SHELTER, at: [middle, TOP + 0.06, -2], size: [3.02, 0.1, 2.02], color: FLOOR_WOOD, travel: [0, 0, 0], during: [0, 1] });
  lights.push({ part: SHELTER, at: [middle, TOP + 1.05, back + 0.52], size: [3.02, 1.86, 0.06], color: '#B98650', travel: [0, 0, 0], during: [0, 1] });
  lights.push({ part: SHELTER, at: [left + 0.52, TOP + 1.05, -2], size: [0.06, 1.86, 2.02], color: '#A5743F', travel: [0, 0, 0], during: [0, 1] });
  box(SHELTER, -2.3, TOP + 0.12, -2.4, [0.8, 0.4, 1.1], '#A9543F');
  box(SHELTER, -2.3, TOP + 0.52, -2.75, [0.7, 0.14, 0.35], '#EFE4D2');
  box(SHELTER, -0.8, TOP + 0.12, -2.3, [0.8, 0.7, 0.8], DARK_WOOD);
  lights.push({ part: SHELTER, at: [-0.8, TOP + 1.05, -2.3], size: [0.38, 0.45, 0.38], color: WARM, travel: [0, 0, 0], during: [0, 1] });
  // The roof steps up to a ridge.
  [[5, 0.4], [3.4, 0.4], [1.7, 0.4]].forEach(([deep, high], step) => {
    for (let x = left; x <= right; x++) box(SHELTER, x, TOP + 2.35 + step * 0.4, (back + front) / 2, [1.06, high, deep], ROOF, roof);
  });
  box(SHELTER, middle + 1.3, TOP + 2.9, -2.9, [0.6, 1.3, 0.6], STONE, roof);

  /* lookout tower */
  const [towerX, towerZ] = [2.9, -2.9];
  for (const x of [-0.75, 0.75]) for (const z of [-0.75, 0.75]) box(SHELTER, towerX + x, TOP, towerZ + z, [0.24, 3.6, 0.24], DARK_WOOD);
  for (const y of [1.2, 2.4]) {
    box(SHELTER, towerX, TOP + y, towerZ + 0.75, [1.5, 0.16, 0.12], WOOD);
    box(SHELTER, towerX + 0.75, TOP + y, towerZ, [0.12, 0.16, 1.5], WOOD);
  }
  for (const x of [-0.8, 0, 0.8]) box(SHELTER, towerX + x, TOP + 3.6, towerZ, [0.8, 0.22, 2.4], WOOD);
  for (const side of [-1.1, 1.1]) {
    box(SHELTER, towerX + side, TOP + 3.82, towerZ, [0.16, 0.5, 2.4], BOARD);
    box(SHELTER, towerX, TOP + 3.82, towerZ + side, [2.1, 0.5, 0.16], BOARD);
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) box(SHELTER, towerX + x, TOP + 4.3, towerZ + z, [0.16, 1.1, 0.16], DARK_WOOD);
  box(SHELTER, towerX, TOP + 5.4, towerZ, [2.7, 0.25, 2.7], ROOF);
  box(SHELTER, towerX, TOP + 5.65, towerZ, [1.5, 0.25, 1.5], ROOF);

  /* the wall, rough stone with a gap patched in wood */
  for (let i = -WALL; i <= WALL; i++) {
    for (const [x, z, outX, outZ] of [[i, WALL, 0, 1], [i, -WALL, 0, -1], [WALL, i, 1, 0], [-WALL, i, -1, 0]]) {
      if (outX && Math.abs(i) === WALL) continue; // corners belong to the front and back
      // The two sides by the bunker split, and slide away from the corner in front of it.
      const slide = outX + outZ > 0 ? (i > 0 ? -PARTING : -PARTING * 2) : 0;
      const [slideX, slideZ] = outZ ? [slide, 0] : [0, slide];
      /** @type {import('./build.js').Extra} */
      const low = { travel: [outX * 1.1 + slideX, 0, outZ * 1.1 + slideZ], during: [0.15, 0.7] };
      /** @type {import('./build.js').Extra} */
      const high = { travel: [outX * 1.1 + slideX, 0.9, outZ * 1.1 + slideZ], during: [0.15, 0.7] };
      if (outZ === 1 && i > -4 && i < -1) {
        for (const [shift, tall] of [[-0.33, 1.5], [0, 1.2], [0.33, 1.65]]) box(WALLS, x + shift, TOP, z, [0.3, tall + random() * 0.2, 0.24], BOARD, low);
        continue;
      }
      box(WALLS, x, TOP, z, [1, 0.8, 0.9 + random() * 0.15], STONE, low);
      if (random() < 0.82) box(WALLS, x, TOP + 0.8, z, [1, 0.3 + random() * 0.4, 0.85], STONE, high);
    }
  }
  for (const y of [0.4, 1]) box(WALLS, -2.5, TOP + y, WALL + 0.2, [3.3, 0.2, 0.14], WOOD, { travel: [-PARTING * 2, 0, 1.1], during: [0.15, 0.7] });

  /* supplies: a small bunker under a hatch */
  /** @type {import('./build.js').Extra} */
  const rise = { travel: [0, 3.1, 0], during: [0.45, 1] };
  const [x, z] = [2, 2];
  box(SUPPLIES, x, TOP - 0.5, z, [3, 0.5, 2], HATCH, rise);
  box(SUPPLIES, x, TOP, z, [1.1, 0.08, 0.9], '#8A979B', rise);
  box(SUPPLIES, x, TOP - 2.8, z, [3, 0.25, 2], HATCH, rise);
  box(SUPPLIES, x, TOP - 2.55, z - 0.9, [3, 2.05, 0.2], HATCH, rise);
  box(SUPPLIES, x - 1.4, TOP - 2.55, z, [0.2, 2.05, 2], HATCH, rise);
  box(SUPPLIES, x, TOP - 1.55, z - 0.5, [2.6, 0.12, 0.7], DARK_WOOD, rise);
  for (const [dx, y, dz, size, color] of /** @type {[number, number, number, number, string][]} */ ([
    [-0.8, -2.55, 0.2, 0.75, BOARD], [0.1, -2.55, 0.35, 0.65, WOOD], [0.95, -2.55, 0.1, 0.8, BOARD],
    [-0.9, -1.43, -0.5, 0.4, '#B4503A'], [-0.35, -1.43, -0.5, 0.4, '#E2BD72'], [0.2, -1.43, -0.5, 0.4, '#7E8C62'], [0.95, -1.75, 0.15, 0.5, '#EFE4D2'],
  ])) box(SUPPLIES, x + dx, TOP + y, z + dz, [size, size, size], color, rise);
  lights.push({ part: SUPPLIES, at: [x + 0.8, TOP - 0.75, z + 0.2], size: [0.5, 0.2, 0.3], color: WARM, travel: [0, 3.1, 0], during: [0.45, 1] });

  /* the horde */
  const actors = CROWD.map(([atX, atZ, pace], i) => {
    const sideways = Math.abs(atX) > Math.abs(atZ);
    const facing = sideways ? (atX > 0 ? -Math.PI / 2 : Math.PI / 2) : (atZ > 0 ? Math.PI : 0);
    const far = Math.hypot(atX, atZ);
    /** @type {Actor} */
    const actor = { home: [atX, TOP, atZ], facing, away: [(atX / far) * 2, 0, (atZ / far) * 2], during: [0, 0.5], pace };
    figure(HORDE, i, shambler(i), BIG, actor);
    return actor;
  });
  return { blocks, lights, actors };
}

/* ---- how they move ---- */

const ease = (t) => t * t * (3 - 2 * t);

/**
 * A slow shuffle to the wall, a stumble back, and again. Apart, they only sway.
 * @param {number} i @param {number} pace @param {{ time: number, still: boolean, apart: number }} options
 * @returns {Pose}
 */
export function shuffle(i, pace, { time, still, apart }) {
  const steps = still ? i * 1.7 : (time / 520) * pace + i * 1.7;
  const cycle = still ? (i * 0.37) % 0.75 : ((time * pace) / 15000 + i * 0.37) % 1;
  const near = cycle < 0.86 ? cycle / 0.86 : 1 - ease((cycle - 0.86) / 0.14);
  const loose = 1 - Math.min(1, apart * 2.5);
  return {
    // Each step drags a little.
    forward: loose * (near * REACH + Math.sin(steps * 2) * 0.035),
    side: 0,
    up: 0,
    turn: Math.sin(steps) * 0.12,
    lean: 0.1 + Math.sin(steps * 0.5 + i) * 0.05,
    spin: 0,
    arm: -0.1 + Math.sin(steps * 0.7 + i) * 0.22,
    stride: Math.sin(steps) * (0.12 + 0.28 * loose),
    size: 1,
  };
}

/** Which ones notice something, nearest first. @param {[x: number, z: number][]} where @param {{ x: number, z: number }} at @returns {number[]} */
export function noticing(where, at) {
  return where.map(([x, z], i) => ({ i, far: Math.hypot(x - at.x, z - at.z) })).filter(({ far }) => far < 5).sort((a, b) => a.far - b.far).slice(0, 4).map(({ i }) => i);
}

/** 1.8.9: two sky bases with a bridge between them, and a fighter from each one meeting in the middle. */
import { builder } from './build.js';

/** The plum side, then the gold one. Each has its light, middle and dark color, and its glowing block. @type {{ colors: [string, string, string], glow: string }[]} */
const TEAMS = [
  { colors: ['#9A6485', '#7A4A69', '#573549'], glow: '#E79BCB' },
  { colors: ['#E2BD72', '#BE9750', '#8E6F3B'], glow: '#FFE08A' },
];
const CREAM = '#EFE4D2';
const STEEL = '#C9CBD0';
const DARK = '#3B3238';

/** The top of the bases and the bridge. It leaves room below for what falls. */
const FLOOR = 4;
/** Bigger than life, so the fight is the first thing seen. */
const BIG = 1.4;
/** Where the fighters stand, from the middle of the bridge and on their own base. */
const MEET = 1.3;
const HOME = 5;
/** The slider breaks the bridge first, then splits the bases. */
const JUMP = 0.16;
const SPLIT = /** @type {Block['during']} */ ([0.58, 1]);

/** A chunky game piece with a crest and a plain sword. @param {typeof TEAMS[number]} team @returns {Figure} */
const fighter = ({ colors: [light, middle, dark] }) => ({
  joints: { arm: [0.5, 1.18, 0], left: [-0.2, 0.55, 0], right: [0.2, 0.55, 0] },
  pieces: [
    { at: [-0.2, 0.28, 0], size: [0.32, 0.56, 0.36], color: DARK, limb: 'left' },
    { at: [0.2, 0.28, 0], size: [0.32, 0.56, 0.36], color: DARK, limb: 'right' },
    { at: [0, 0.68, 0], size: [0.92, 0.34, 0.6], color: dark },
    { at: [0, 1.08, 0], size: [0.78, 0.5, 0.5], color: middle },
    { at: [0, 1.32, 0], size: [1.06, 0.2, 0.62], color: light },
    { at: [0, 1.68, 0], size: [0.58, 0.54, 0.58], color: CREAM },
    { at: [0, 1.95, 0], size: [0.66, 0.16, 0.66], color: middle },
    { at: [0, 2.13, -0.04], size: [0.16, 0.24, 0.6], color: light },
    { at: [-0.5, 1, 0.06], size: [0.24, 0.56, 0.28], color: middle },
    { at: [0.5, 1, 0.1], size: [0.24, 0.54, 0.28], color: middle, limb: 'arm' },
    { at: [0.5, 0.8, 0.34], size: [0.42, 0.12, 0.12], color: DARK, limb: 'arm' },
    { at: [0.5, 0.8, 0.98], size: [0.1, 0.2, 1.2], color: STEEL, limb: 'arm' },
  ],
});

/** @returns {Pick<Model, 'blocks' | 'lights' | 'actors'>} */
export function fight() {
  const { blocks, box, figure } = builder(3);
  /** @type {Lamp[]} */
  const lights = [];
  TEAMS.forEach((team, part) => {
    const out = part ? 1 : -1;
    const [light, middle, dark] = team.colors;
    const base = { travel: /** @type {Block['travel']} */ ([out * 0.6, 0, 0]), during: SPLIT };
    const wall = { travel: /** @type {Block['travel']} */ ([out * 0.6, 2.3, 0]), during: SPLIT };
    const tower = { travel: /** @type {Block['travel']} */ ([out * 1.3, 3.4, 0]), during: SPLIT };
    // The base gets narrower underneath, like it was cut out of the ground.
    for (let x = 4; x <= 8; x++) {
      for (let z = -2; z <= 2; z++) {
        box(part, out * x, FLOOR - 1, z, [1, 1, 1], light, base);
        const inset = Math.abs(x - 6) + Math.abs(z);
        if (inset < 4 && Math.abs(z) < 2) box(part, out * x, FLOOR - 2, z, [1, 1, 1], middle, base);
        if (inset < 2) box(part, out * x, FLOOR - 3, z, [1, 1, 1], dark, base);
      }
    }
    // A low wall with a way through to the bridge.
    for (const z of [-2, -1, 1, 2]) box(part, out * 3.75, FLOOR, z, [0.5, z % 2 ? 0.6 : 0.95, 1], middle, wall);
    for (const x of [4.5, 5.5, 6.5, 7.5]) for (const z of [-2.25, 2.25]) box(part, out * x, FLOOR, z, [1, x % 2 === 0.5 ? 0.6 : 0.95, 0.5], middle, wall);
    // A short tower at the back.
    for (let y = 0; y < 3; y++) for (const x of [6.9, 7.9]) for (const z of [-1.5, -0.5]) box(part, out * x, FLOOR + y, z, [1, 1, 1], y === 2 ? light : middle, tower);
    box(part, out * 7.4, FLOOR + 3, -1, [2.5, 0.3, 2.5], dark, tower);
    for (const x of [6.4, 7.4, 8.4]) for (const z of [-2, 0]) box(part, out * x, FLOOR + 3.3, z, [0.5, 0.45, 0.5], light, tower);
    box(part, out * 7.4, FLOOR + 3.3, -1, [0.12, 1.5, 0.12], DARK, tower);
    box(part, out * 7.4 - out * 0.45, FLOOR + 4.15, -1, [0.8, 0.55, 0.08], light, tower);
    // The block to defend.
    box(part, out * 6.5, FLOOR, 1.05, [1.15, 0.25, 1.15], dark, base);
    lights.push({ part, at: [out * 6.5, FLOOR + 0.7, 1.05], size: [0.85, 0.85, 0.85], color: team.glow, ...base });
  });
  // The middle goes first, and falls the furthest.
  [0, -1, 1, -2, 2, -3, 3].forEach((x, turn) => {
    const from = 0.1 + turn * 0.055;
    box(2, x, FLOOR - 1, 0, [1, 1, 1], CREAM, { travel: [0, -2.9 + Math.abs(x) * 0.6, 0], during: [from, from + 0.12] });
  });
  const actors = TEAMS.map((team, part) => {
    const out = part ? 1 : -1;
    /** @type {Actor} */
    const actor = { home: [out * MEET, FLOOR, 0], facing: -out * (Math.PI / 2), away: [out * (HOME - MEET), 0, 0], during: [0, JUMP] };
    figure(part, part, fighter(team), BIG, actor);
    return actor;
  });
  return { blocks, lights, actors };
}

/* ---- how they move ---- */

/** Each side attacks once in this time. In milliseconds. */
const ROUND = 3400;
/** After a big hit: how long the fall takes, when they're back on their base, and when they're back in the middle. */
const FALL = 950;
const RETURN = 1050;
export const HIT_TIME = 2350;

const clamp = (t) => Math.max(0, Math.min(1, t));
const ease = (t) => t * t * (3 - 2 * t);

/** Quickly out and slower back, from 0 to 1. */
const lunge = (t) => (t < 0 ? 0 : t < 130 ? ease(t / 130) : 1 - ease(clamp((t - 130) / 330)));
const knock = (t) => (t < 0 ? 0 : t < 190 ? Math.sin((Math.PI / 2) * (t / 190)) : 1 - ease(clamp((t - 190) / 620)));

/** Sword up and ready, with one foot forward. */
const READY = { forward: 0, side: 0, up: 0, turn: 0, lean: 0.06, spin: 0, arm: -0.75, stride: 0.35, size: 1 };

/**
 * Where a fighter is, from where it stands. `forward` is towards the other one.
 * @param {number} side 0 for plum, 1 for gold
 * @param {{ time: number, still: boolean, hit: { by: number, elapsed: number } | null }} options
 * @returns {Pose}
 */
export function duel(side, { time, still, hit }) {
  const pose = { ...READY };
  if (hit && hit.elapsed >= 0 && hit.elapsed < HIT_TIME) {
    const { elapsed } = hit;
    if (hit.by === side) {
      const reach = still ? Number(elapsed < FALL) : lunge(elapsed * 0.6);
      return { ...pose, forward: reach * 0.75, lean: 0.06 + reach * 0.3, arm: -0.75 + reach * 1.15, stride: 0.35 + reach * 0.4 };
    }
    const back = MEET - HOME;
    if (still) return elapsed < HIT_TIME - 400 ? { ...pose, forward: back } : pose;
    const fallen = Math.max(0, elapsed - 90) / 1000;
    if (elapsed < FALL) {
      return { ...pose, forward: -2.4 * fallen, side: 3.4 * fallen, up: 6.5 * fallen - 13 * fallen ** 2, spin: -5.5 * fallen, arm: -2, stride: 0.8, size: clamp((FALL - elapsed) / 180) };
    }
    if (elapsed < RETURN) return { ...pose, forward: back, size: 0 };
    const landed = elapsed - RETURN;
    const walked = ease(clamp((landed - 260) / (HIT_TIME - RETURN - 260)));
    return { ...pose, forward: back * (1 - walked), up: 1.2 * (1 - clamp(landed / 220)) ** 2, size: clamp(landed / 180), stride: walked < 1 ? Math.sin(landed / 60) * 0.7 : 0.35 };
  }
  // The good pose to hold: plum mid-swing, gold leaning away.
  if (still) return side ? { ...pose, forward: -0.25, lean: -0.16, arm: -1.05 } : { ...pose, forward: 0.4, lean: 0.24, arm: -0.1, stride: 0.6 };
  const turn = (time + ROUND * 0.8) % ROUND;
  const mine = turn - (side * ROUND) / 2;
  const theirs = turn - ((1 - side) * ROUND) / 2;
  const reach = lunge(mine);
  const hurt = knock(theirs - 90);
  return {
    ...pose,
    forward: reach * 0.6 - hurt * 0.75 + Math.sin(time / 420 + side * 2) * 0.05,
    up: theirs > 90 && theirs < 330 ? Math.sin((Math.PI * (theirs - 90)) / 240) * 0.28 : 0,
    lean: 0.06 + reach * 0.26 - hurt * 0.24,
    arm: -0.75 + reach * 1.05 - hurt * 0.3 + Math.sin(time / 380 + side) * 0.05,
    stride: 0.35 + reach * 0.4 - hurt * 0.5,
  };
}

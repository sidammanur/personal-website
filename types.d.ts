/** Shapes shared by the scripts in site/js. Only the type checker reads this file, and it isn't published. */

type XY = [x: number, y: number];
interface Box { x: number; y: number; width: number; height: number }

/* ---- frame field ---- */

/** k is +1 for a three-way point and -1 for a five-way point. */
interface FieldPoint { k: number; x: number; y: number }
/** The text fills the top left corner down to here. */
interface TextCorner { right: number; bottom: number }
interface FieldArea { width: number; height: number; minDistance: number; text: TextCorner | null }
type FieldSample = [x: number, y: number, angle: number];

/* ---- chip ---- */

interface Edge {
  x0: number; y0: number; x1: number; y1: number; midX: number; midY: number;
  trace: number; heat: number; brightest: number; rest: number; behindText: boolean; near: number;
}
/** From one end of a trace to point `at` of another. */
interface Jump {
  x0: number; y0: number; x1: number; y1: number; heat: number; rest: number;
  from: number; end: 0 | 1; to: number; at: number;
}
interface Trace {
  points: XY[]; edges: Edge[]; rest: number; phase: number; pin: XY | null;
  jumps: [Jump | null, Jump | null]; arriving: Jump[];
}
interface Wire { points: XY[]; heat: number; swing: number; phase: number }
interface ChipBlock extends Box { name: string; color: string; heat: number }
interface ChipScene {
  width: number; height: number; chip: { x: number; y: number; size: number }; text: Box;
  buttonsBottom: number; lineEnds: { x: number; y: number }[];
}
interface Pulse { trace: number; at: number; direction: 1 | -1; time: number; hops: number; seen: Set<number> }

/* ---- mod bench ---- */

/** Lengths are in blocks, and y points up. `at` is the middle. */
interface Block {
  part: number; at: [x: number, y: number, z: number]; size: [width: number, height: number, depth: number]; color: string;
  /** How far it moves when the model is fully apart, and which stretch of the slider moves it. */
  travel: [x: number, y: number, z: number]; during: [from: number, to: number];
  /** Part of a figure: which one, where from between its feet, and the joint it swings on. */
  actor?: number; local?: Block['at']; limb?: Limb; joint?: Block['at'];
}
/** A block that glows. A shy one goes out near the pointer. */
interface Lamp extends Block { shy?: boolean }
type Limb = 'arm' | 'left' | 'right';
interface Figure {
  joints: Record<Limb, Block['at']>;
  pieces: { at: Block['at']; size: Block['size']; color: string; limb?: Limb }[];
}
/** Where a figure stands and which way it faces, and where it goes when the model comes apart. */
interface Actor { home: Block['at']; facing: number; away: Block['travel']; during: Block['during']; pace?: number }
/** How a figure is held right now, from where it stands. Angles are in radians. */
interface Pose {
  forward: number; side: number; up: number; turn: number; lean: number; spin: number; arm: number; stride: number; size: number;
}
interface Model {
  yaw: number;
  /** The names of its parts. */
  parts: string[];
  /** A picture for browsers without WebGL. */
  still: string;
  /** Made in Blender, or out of blocks. */
  file?: string; blocks?: Block[]; lights?: Lamp[]; actors?: Actor[];
  /** What its figures do. */
  scene?: 'fight' | 'horde';
  night?: boolean;
  /** Where the slider starts, from 0 to 1. Without this it's fully apart. */
  opensAt?: number;
  /** It lies on its side, so it needs less height on a phone. */
  flat?: boolean;
  /** Parts that sink in when they're clicked. */
  springy?: string[];
}
/** Which part is seen at each spot, row by row: its number plus one, or 0 where there's nothing. */
interface PartMap { cells: Uint8Array; columns: number; rows: number; size: number }
interface PlacedLabel { part: number; from: XY; to: XY; x: number; y: number }

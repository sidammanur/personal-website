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
}
interface Model {
  yaw: number;
  /** The names of its parts. */
  parts: string[];
  /** A picture for browsers without WebGL. */
  still: string;
  /** Made in Blender, or out of blocks. */
  file?: string; blocks?: Block[]; lights?: Block[];
  /** It lies on its side, so it needs less height on a phone. */
  flat?: boolean;
  /** Parts that sink in when they're clicked. */
  springy?: string[];
}
/** Which part is seen at each spot, row by row: its number plus one, or 0 where there's nothing. */
interface PartMap { cells: Uint8Array; columns: number; rows: number; size: number }
interface PlacedLabel { part: number; from: XY; to: XY; x: number; y: number }
